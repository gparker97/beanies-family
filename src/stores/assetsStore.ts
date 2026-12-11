import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { createMemberFiltered } from '@/composables/useMemberFiltered';
import { wrapAsync } from '@/composables/useStoreActions';
import { convertToBaseCurrency } from '@/utils/currency';
import * as assetRepo from '@/services/automerge/repositories/assetRepository';
import { syncEntityLinkedRecurringItem } from '@/utils/linkedRecurringItem';
import { useAccountsStore } from './accountsStore';
import { useRecurringStore } from './recurringStore';
import { trackFeature, withAppInitiatedWrites } from '@/services/analytics/plausible';
import { registerLoadMaintenance } from '@/services/automerge/loadMaintenance';
import { skipWhileReadOnly } from '@/services/automerge/worker/writeGate';
import type {
  Asset,
  CreateAssetInput,
  UpdateAssetInput,
  AccountType,
  CurrencyCode,
} from '@/types/models';

/** Whether `migrateLinkedLoanAccounts` has run this session (see its comment). */
let linkedLoanMigrationRan = false;

export const useAssetsStore = defineStore('assets', () => {
  // State
  const assets = ref<Asset[]>([]);
  const isLoading = ref(false);
  const error = ref<string | null>(null);

  // Getters
  // Total value of all assets (included in net worth), converted to base currency
  const totalAssetValue = computed(() =>
    assets.value
      .filter((a) => a.includeInNetWorth)
      .reduce((sum, a) => sum + convertToBaseCurrency(a.currentValue, a.currency), 0)
  );

  // Total purchase value of all assets, converted to base currency
  const totalPurchaseValue = computed(() =>
    assets.value.reduce((sum, a) => sum + convertToBaseCurrency(a.purchaseValue, a.currency), 0)
  );

  // Total outstanding loan balance for assets with loans (included in net worth)
  const totalLoanValue = computed(() =>
    assets.value
      .filter((a) => a.includeInNetWorth && a.loan?.hasLoan && a.loan?.outstandingBalance)
      .reduce((sum, a) => sum + convertToBaseCurrency(a.loan!.outstandingBalance!, a.currency), 0)
  );

  // Net asset value = total asset value - outstanding loans
  const netAssetValue = computed(() => totalAssetValue.value - totalLoanValue.value);

  // Total appreciation (current value - purchase value)
  const totalAppreciation = computed(() => {
    return assets.value.reduce((sum, a) => {
      const currentConverted = convertToBaseCurrency(a.currentValue, a.currency);
      const purchaseConverted = convertToBaseCurrency(a.purchaseValue, a.currency);
      return sum + (currentConverted - purchaseConverted);
    }, 0);
  });

  const assetsByType = computed(() => {
    const grouped = new Map<string, Asset[]>();
    for (const asset of assets.value) {
      const typeAssets = grouped.get(asset.type) || [];
      typeAssets.push(asset);
      grouped.set(asset.type, typeAssets);
    }
    return grouped;
  });

  const assetsByMember = computed(() => {
    const grouped = new Map<string, Asset[]>();
    for (const asset of assets.value) {
      const memberAssets = grouped.get(asset.memberId) || [];
      memberAssets.push(asset);
      grouped.set(asset.memberId, memberAssets);
    }
    return grouped;
  });

  // ========== FILTERED GETTERS (by global member filter) ==========

  // Assets filtered by global member filter
  const filteredAssets = createMemberFiltered(assets, (a) => a.memberId);

  // Filtered total asset value
  const filteredTotalAssetValue = computed(() =>
    filteredAssets.value
      .filter((a) => a.includeInNetWorth)
      .reduce((sum, a) => sum + convertToBaseCurrency(a.currentValue, a.currency), 0)
  );

  // Filtered total loan value
  const filteredTotalLoanValue = computed(() =>
    filteredAssets.value
      .filter((a) => a.includeInNetWorth && a.loan?.hasLoan && a.loan?.outstandingBalance)
      .reduce((sum, a) => sum + convertToBaseCurrency(a.loan!.outstandingBalance!, a.currency), 0)
  );

  // Filtered net asset value
  const filteredNetAssetValue = computed(
    () => filteredTotalAssetValue.value - filteredTotalLoanValue.value
  );

  // ── Linked loan account sync ──────────────────────────────────────────────
  async function syncLinkedLoanAccount(asset: Asset) {
    const accountsStore = useAccountsStore();
    const existing = accountsStore.accounts.find((a) => a.linkedAssetId === asset.id);

    if (asset.loan?.hasLoan && asset.loan.outstandingBalance) {
      const loanData = {
        name: `${asset.name} Loan`,
        type: 'loan' as AccountType,
        memberId: asset.memberId,
        currency: asset.currency,
        balance: asset.loan.outstandingBalance,
        institution: asset.loan.lender || '',
        isActive: true,
        includeInNetWorth: true,
        linkedAssetId: asset.id,
      };
      if (existing) {
        await accountsStore.updateAccount(existing.id, loanData);
      } else {
        await accountsStore.createAccount(loanData);
      }
    } else if (existing) {
      await accountsStore.deleteAccount(existing.id);
    }
  }

  async function syncLinkedRecurringPayment(asset: Asset) {
    const enabled = !!(
      asset.loan?.hasLoan &&
      asset.loan?.payFromAccountId &&
      asset.loan?.monthlyPayment
    );
    const newItemId = await syncEntityLinkedRecurringItem({
      enabled,
      existingItemId: asset.loan?.linkedRecurringItemId,
      accountId: asset.loan?.payFromAccountId,
      amount: asset.loan?.monthlyPayment ?? 0,
      currency: asset.currency as CurrencyCode,
      category: 'loan_payment',
      description: `${asset.name} Loan Payment`,
      loanId: asset.id,
      startDate: asset.loan?.loanStartDate,
    });
    // Persist linkedRecurringItemId if changed (use repo to avoid recursive updateAsset)
    if (newItemId !== asset.loan?.linkedRecurringItemId) {
      const updatedLoan = {
        ...asset.loan!,
        ...(newItemId ? { linkedRecurringItemId: newItemId } : {}),
      };
      if (!newItemId) delete (updatedLoan as any).linkedRecurringItemId;
      await assetRepo.updateAsset(asset.id, { loan: updatedLoan });
      // Update local state
      assets.value = assets.value.map((a) => (a.id === asset.id ? { ...a, loan: updatedLoan } : a));
    }
  }

  // One-time migration: create linked accounts for existing assets with loans
  //
  // Runs as load maintenance (`migrateLinkedLoansOnce`), so it fires on app open with no user
  // involved. The mirror accounts it creates must not report `feature_used` — a family with
  // three loan-bearing assets would otherwise emit three interactive events
  // before touching anything, and `account` adoption would track loan ownership
  // rather than account use.
  //
  // Gated to ONE run per session (`linkedLoanMigrationRan`, cleared by `resetState` so the
  // next family signed in on this tab gets its own run): it used to walk every asset on every
  // reload. A persisted one-shot settings flag is the follow-up; the settings model is outside
  // this change.
  async function migrateLinkedLoanAccounts() {
    const accountsStore = useAccountsStore();
    await withAppInitiatedWrites(async () => {
      for (const asset of assets.value) {
        if (asset.loan?.hasLoan && asset.loan.outstandingBalance) {
          const hasLinked = accountsStore.accounts.some((a) => a.linkedAssetId === asset.id);
          if (!hasLinked) {
            await syncLinkedLoanAccount(asset);
          }
        }
      }
    });
  }

  // Actions
  // READ-ONLY (2026-11-15): the linked-loan migration is load maintenance (below).
  async function loadAssets() {
    await wrapAsync(isLoading, error, async () => {
      assets.value = await assetRepo.getAllAssets();
    });
  }

  /** The load-maintenance task: the one-per-session linked-loan migration, run once the
   *  stores hold the authoritative document (assets AND accounts loaded). */
  async function migrateLinkedLoansOnce(): Promise<void> {
    if (linkedLoanMigrationRan) return;
    // Read-only (#95 R5.28): checked BEFORE the latch, so the migration runs on the next
    // writable load instead of being spent on writes the gate would refuse.
    if (skipWhileReadOnly('linked-loan-migration')) return;
    linkedLoanMigrationRan = true;
    await migrateLinkedLoanAccounts();
  }
  registerLoadMaintenance('linked-loan-migration', migrateLinkedLoansOnce);

  async function createAsset(input: CreateAssetInput): Promise<Asset | null> {
    const result = await wrapAsync(isLoading, error, async () => {
      const asset = await assetRepo.createAsset(input);
      // Immutable update: assign a new array so downstream computeds re-evaluate
      assets.value = [...assets.value, asset];
      return asset;
    });
    if (result) {
      await syncLinkedLoanAccount(result);
      await syncLinkedRecurringPayment(result);
    }
    return trackFeature(result ?? null, 'asset');
  }

  async function updateAsset(id: string, input: UpdateAssetInput): Promise<Asset | null> {
    const result = await wrapAsync(isLoading, error, async () => {
      const updated = await assetRepo.updateAsset(id, input);
      if (updated) {
        // Immutable update: assign a new array so downstream computeds re-evaluate
        assets.value = assets.value.map((a) => (a.id === id ? updated : a));
      }
      return updated;
    });
    if (result) {
      await syncLinkedLoanAccount(result);
      await syncLinkedRecurringPayment(result);
    }
    return result ?? null;
  }

  /** Update the local array from a worker-echoed asset WITHOUT re-writing the
   * doc — the doc was already mutated atomically (e.g. by the loan named op). */
  function applyEchoed(asset: Asset): void {
    assets.value = assets.value.map((a) => (a.id === asset.id ? asset : a));
  }

  /** Delete an asset with its linked loan account and linked recurring payment item in ONE
   * Automerge change (audit C7): three separate deletes could leave a mirror account behind. */
  async function deleteAsset(id: string): Promise<boolean> {
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        const accountsStore = useAccountsStore();
        const asset = assets.value.find((a) => a.id === id);
        const linkedAccountId = accountsStore.accounts.find((a) => a.linkedAssetId === id)?.id;
        const linkedRecurringItemId = asset?.loan?.linkedRecurringItemId;
        const success = await assetRepo.deleteAssetCascade(id, {
          accountId: linkedAccountId,
          recurringItemId: linkedRecurringItemId,
        });
        if (success) {
          assets.value = assets.value.filter((a) => a.id !== id);
          if (linkedAccountId) accountsStore.applyRemoved(linkedAccountId);
          // The batch's delta already removed the item from the projection; re-read it.
          if (linkedRecurringItemId) await useRecurringStore().loadRecurringItems();
        }
        return success;
      },
      { action: 'assetsStore:deleteAsset' }
    );
    return result ?? false;
  }

  function getAssetById(id: string): Asset | undefined {
    return assets.value.find((a) => a.id === id);
  }

  function getAssetsByMemberId(memberId: string): Asset[] {
    return assets.value.filter((a) => a.memberId === memberId);
  }

  function resetState() {
    assets.value = [];
    isLoading.value = false;
    error.value = null;
    linkedLoanMigrationRan = false;
  }

  return {
    // State
    assets,
    isLoading,
    error,
    // Getters
    totalAssetValue,
    totalPurchaseValue,
    totalLoanValue,
    netAssetValue,
    totalAppreciation,
    assetsByType,
    assetsByMember,
    // Filtered getters (by global member filter)
    filteredAssets,
    filteredTotalAssetValue,
    filteredTotalLoanValue,
    filteredNetAssetValue,
    // Actions
    loadAssets,
    createAsset,
    updateAsset,
    applyEchoed,
    deleteAsset,
    getAssetById,
    getAssetsByMemberId,
    resetState,
  };
});
