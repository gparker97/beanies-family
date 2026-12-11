<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import CurrencyAmount from '@/components/common/CurrencyAmount.vue';
import ActionButtons from '@/components/ui/ActionButtons.vue';
import BeanieAvatar from '@/components/ui/BeanieAvatar.vue';
import BeanieIcon from '@/components/ui/BeanieIcon.vue';
import EmptyStateIllustration from '@/components/ui/EmptyStateIllustration.vue';
import TogglePillGroup from '@/components/ui/TogglePillGroup.vue';
import SummaryStatCard from '@/components/dashboard/SummaryStatCard.vue';
import AccountModal from '@/components/accounts/AccountModal.vue';
import AccountViewModal from '@/components/accounts/AccountViewModal.vue';
import { useSounds } from '@/composables/useSounds';
import { useSyncHighlight } from '@/composables/useSyncHighlight';
import { useTranslation } from '@/composables/useTranslation';
import {
  useMemberInfo,
  getMemberAvatarUrl,
  markMemberAvatarError,
} from '@/composables/useMemberInfo';
import { usePrivacyMode } from '@/composables/usePrivacyMode';
import { useCurrencyDisplay } from '@/composables/useCurrencyDisplay';
import { getMemberAvatarVariant } from '@/composables/useMemberAvatar';
import { confirm as showConfirm } from '@/composables/useConfirm';
import { useQuickAddIntent } from '@/composables/useQuickAddIntent';
import { useDeepLinkParam } from '@/composables/useDeepLinkParam';
import { showToast } from '@/composables/useToast';
import { convertToBaseCurrency } from '@/utils/currency';
import { isLiabilityType } from '@/utils/finance';
import { useAccountsStore } from '@/stores/accountsStore';
import MemberChipFilter from '@/components/common/MemberChipFilter.vue';
import { useMemberFilterChips } from '@/composables/useMemberFilterChips';
import { useAdjustBalance } from '@/composables/useAdjustBalance';
import { useAssetsStore } from '@/stores/assetsStore';
import { useFamilyStore } from '@/stores/familyStore';
import { useSettingsStore } from '@/stores/settingsStore';
import type { Account, AccountType, CreateAccountInput, UpdateAccountInput } from '@/types/models';

const route = useRoute();
const router = useRouter();
const accountsStore = useAccountsStore();
const { saveWithAdjustment } = useAdjustBalance();
const assetsStore = useAssetsStore();
const familyStore = useFamilyStore();
const settingsStore = useSettingsStore();
const { t } = useTranslation();
const { getMemberName, getMemberColor } = useMemberInfo();
const { syncHighlightClass } = useSyncHighlight();
const { isAllActive, isMemberActive, onSelectAll, onSelectMember, activeMemberNames, isFiltered } =
  useMemberFilterChips();
const { playWhoosh } = useSounds();
const { isUnlocked } = usePrivacyMode();
const { formatInDisplayCurrency } = useCurrencyDisplay();

const showAddModal = ref(false);
const showEditModal = ref(false);
const showViewModal = ref(false);
const editingAccount = ref<Account | null>(null);
const viewingAccount = ref<Account | null>(null);
const groupBy = ref<'member' | 'category'>(
  route.query.groupBy === 'category' ? 'category' : 'member'
);
const addModalDefaults = ref<{ memberId?: string; type?: AccountType } | undefined>();

// Open edit modal from a deep link (?view=<id> — from Dashboard or global search).
// Robust to cold-start: only clears the param once the account is found, and
// retries when the store hydrates.
useDeepLinkParam({
  param: 'view',
  open: (id) => {
    const account = accountsStore.accounts.find((a) => a.id === id);
    if (!account) return false;
    openEditModal(account);
    return true;
  },
  ready: () => accountsStore.accounts.length,
});

const groupByOptions = computed(() => [
  { value: 'member', label: t('accounts.groupByMember') },
  { value: 'category', label: t('accounts.groupByCategory') },
]);

const accountTypes = computed(() => [
  { value: 'checking' as AccountType, label: t('accounts.type.checking') },
  { value: 'savings' as AccountType, label: t('accounts.type.savings') },
  { value: 'credit_card' as AccountType, label: t('accounts.type.credit_card') },
  { value: 'investment' as AccountType, label: t('accounts.type.investment') },
  { value: 'crypto' as AccountType, label: t('accounts.type.crypto') },
  { value: 'retirement_401k' as AccountType, label: t('accounts.type.retirement_401k') },
  { value: 'retirement_ira' as AccountType, label: t('accounts.type.retirement_ira') },
  { value: 'retirement_roth_ira' as AccountType, label: t('accounts.type.retirement_roth_ira') },
  { value: 'retirement_bene_ira' as AccountType, label: t('accounts.type.retirement_bene_ira') },
  { value: 'retirement_kids_ira' as AccountType, label: t('accounts.type.retirement_kids_ira') },
  { value: 'retirement' as AccountType, label: t('accounts.type.retirement') },
  { value: 'education_529' as AccountType, label: t('accounts.type.education_529') },
  { value: 'education_savings' as AccountType, label: t('accounts.type.education_savings') },
  { value: 'cash' as AccountType, label: t('accounts.type.cash') },
  { value: 'loan' as AccountType, label: t('accounts.type.loan') },
  { value: 'other' as AccountType, label: t('accounts.type.other') },
]);

const typeOrder: AccountType[] = [
  'checking',
  'savings',
  'investment',
  'crypto',
  'retirement_401k',
  'retirement_ira',
  'retirement_roth_ira',
  'retirement_bene_ira',
  'retirement_kids_ira',
  'retirement',
  'education_529',
  'education_savings',
  'credit_card',
  'loan',
  'cash',
  'other',
];

// Uses filtered data based on global member filter
const accounts = computed(() => accountsStore.filteredAccounts);

// Summary card values
const baseCurrency = computed(() => settingsStore.baseCurrency);
const totalAssets = computed(() => accountsStore.filteredTotalAssets);
const totalLiabilities = computed(() => accountsStore.filteredTotalLiabilities);

// Subtitle counts — humans only (pets don't own accounts).
const subtitleText = computed(() =>
  t('accounts.subtitleCounts')
    .replace('{members}', String(familyStore.humans.length))
    .replace('{accounts}', String(accounts.value.length))
);

// Hero breakdown computeds
const assetBreakdown = computed(() => {
  const eligible = accounts.value.filter(
    (a) => a.isActive && a.includeInNetWorth && a.type !== 'credit_card' && a.type !== 'loan'
  );
  return {
    cash: eligible
      .filter((a) => ['checking', 'savings', 'cash'].includes(a.type))
      .reduce((s, a) => s + convertToBaseCurrency(a.balance, a.currency), 0),
    investments: eligible
      .filter((a) =>
        [
          'investment',
          'crypto',
          'retirement_401k',
          'retirement_ira',
          'retirement_roth_ira',
          'retirement_bene_ira',
          'retirement_kids_ira',
          'retirement',
          'education_529',
          'education_savings',
        ].includes(a.type)
      )
      .reduce((s, a) => s + convertToBaseCurrency(a.balance, a.currency), 0),
  };
});

const liabilityBreakdown = computed(() => {
  const eligible = accounts.value.filter((a) => a.isActive && a.includeInNetWorth);
  return {
    creditCards: eligible
      .filter((a) => a.type === 'credit_card')
      .reduce((s, a) => s + convertToBaseCurrency(a.balance, a.currency), 0),
    loans: eligible
      .filter((a) => a.type === 'loan')
      .reduce((s, a) => s + convertToBaseCurrency(a.balance, a.currency), 0),
  };
});

// Unified sections for both member and category views
interface AccountSection {
  key: string;
  label: string;
  accounts: Account[];
  addDefaults: { memberId?: string; type?: AccountType };
  header: { kind: 'member'; memberId: string } | { kind: 'category'; accountType: AccountType };
}

const sections = computed<AccountSection[]>(() => {
  if (groupBy.value === 'member') {
    // Humans only — pets can't own accounts. The .some() filter would
    // hide pets anyway (no pet has accounts), but explicit is clearer.
    return familyStore.humans
      .filter((m) => accounts.value.some((a) => a.memberId === m.id))
      .map((m) => ({
        key: m.id,
        label: m.name,
        accounts: accounts.value.filter((a) => a.memberId === m.id),
        addDefaults: { memberId: m.id },
        header: { kind: 'member' as const, memberId: m.id },
      }));
  }
  return typeOrder
    .filter((type) => accounts.value.some((a) => a.type === type))
    .map((type) => ({
      key: type,
      label: getAccountTypeLabel(type),
      accounts: accounts.value.filter((a) => a.type === type),
      addDefaults: { type },
      header: { kind: 'category' as const, accountType: type },
    }));
});

// Helpers
function getLinkedAssetName(assetId: string): string {
  return assetsStore.getAssetById(assetId)?.name || '—';
}

function getAccountTypeLabel(type: AccountType): string {
  return accountTypes.value.find((t) => t.value === type)?.label || type;
}

function getAccountTypeConfig(type: AccountType): {
  bgColor: string;
  iconColor: string;
  darkBgColor: string;
} {
  const configs: Record<AccountType, { bgColor: string; iconColor: string; darkBgColor: string }> =
    {
      checking: {
        bgColor: 'bg-sky-silk-100',
        iconColor: 'text-primary-600 dark:text-accent-lift',
        darkBgColor: 'dark:bg-primary-900/30',
      },
      savings: {
        bgColor: 'bg-green-100',
        iconColor: 'text-green-600 dark:text-success-lift',
        darkBgColor: 'dark:bg-green-900/30',
      },
      credit_card: {
        bgColor: 'bg-orange-100',
        iconColor: 'text-orange-600 dark:text-terracotta-lift',
        darkBgColor: 'dark:bg-orange-900/30',
      },
      investment: {
        bgColor: 'bg-purple-100',
        iconColor: 'text-purple-600 dark:text-purple-lift',
        darkBgColor: 'dark:bg-purple-900/30',
      },
      crypto: {
        bgColor: 'bg-amber-100',
        iconColor: 'text-amber-600 dark:text-terracotta-lift',
        darkBgColor: 'dark:bg-amber-900/30',
      },
      retirement_401k: {
        bgColor: 'bg-indigo-100',
        iconColor: 'text-indigo-600 dark:text-silk-lift',
        darkBgColor: 'dark:bg-indigo-900/30',
      },
      retirement_ira: {
        bgColor: 'bg-indigo-100',
        iconColor: 'text-indigo-600 dark:text-silk-lift',
        darkBgColor: 'dark:bg-indigo-900/30',
      },
      retirement_roth_ira: {
        bgColor: 'bg-indigo-100',
        iconColor: 'text-indigo-600 dark:text-silk-lift',
        darkBgColor: 'dark:bg-indigo-900/30',
      },
      retirement_bene_ira: {
        bgColor: 'bg-indigo-100',
        iconColor: 'text-indigo-600 dark:text-silk-lift',
        darkBgColor: 'dark:bg-indigo-900/30',
      },
      retirement_kids_ira: {
        bgColor: 'bg-indigo-100',
        iconColor: 'text-indigo-600 dark:text-silk-lift',
        darkBgColor: 'dark:bg-indigo-900/30',
      },
      retirement: {
        bgColor: 'bg-indigo-100',
        iconColor: 'text-indigo-600 dark:text-silk-lift',
        darkBgColor: 'dark:bg-indigo-900/30',
      },
      education_529: {
        bgColor: 'bg-teal-100',
        iconColor: 'text-teal-600 dark:text-silk-lift',
        darkBgColor: 'dark:bg-teal-900/30',
      },
      education_savings: {
        bgColor: 'bg-teal-100',
        iconColor: 'text-teal-600 dark:text-silk-lift',
        darkBgColor: 'dark:bg-teal-900/30',
      },
      cash: {
        bgColor: 'bg-emerald-100',
        iconColor: 'text-emerald-600 dark:text-success-lift',
        darkBgColor: 'dark:bg-emerald-900/30',
      },
      loan: {
        bgColor: 'bg-red-100',
        iconColor: 'text-red-600 dark:text-danger-lift',
        darkBgColor: 'dark:bg-red-900/30',
      },
      other: {
        bgColor: 'bg-gray-100',
        iconColor: 'text-gray-600 dark:text-ink-soft',
        darkBgColor: 'dark:bg-surface-overlay',
      },
    };
  return configs[type] || configs.other;
}

function getMemberForAccount(memberId: string) {
  return familyStore.members.find((m) => m.id === memberId);
}

function sectionMemberTotal(section: AccountSection): number {
  return section.accounts.reduce(
    (s, a) => s + convertToBaseCurrency(a.balance, a.currency) * (isLiabilityType(a.type) ? -1 : 1),
    0
  );
}

// Modal handlers
function openAddWithDefaults(defaults?: { memberId?: string; type?: AccountType }) {
  addModalDefaults.value = defaults;
  editingAccount.value = null;
  showAddModal.value = true;
}

// Quick-add FAB → open blank Add Account modal.
useQuickAddIntent((action) => {
  if (action === 'add-account') openAddWithDefaults();
});

/**
 * A loan account mirroring a LIVE asset is owned by the Assets page (edit, view and delete
 * redirect there). An orphan mirror, whose asset is gone, is an ordinary account again:
 * otherwise nothing could ever edit or delete it.
 */
function ownedByAsset(account: Pick<Account, 'linkedAssetId'> | undefined): boolean {
  return !!account?.linkedAssetId && !!assetsStore.getAssetById(account.linkedAssetId);
}

function openEditModal(account: Account) {
  if (ownedByAsset(account)) {
    showToast('info', t('accounts.editOnAssetsPage'));
    router.push('/assets');
    return;
  }
  // Close the view modal first if it was the entry point — keeps only one
  // drawer on screen and ensures the edit form takes focus cleanly.
  showViewModal.value = false;
  viewingAccount.value = null;
  editingAccount.value = account;
  showEditModal.value = true;
}

function closeEditModal() {
  showEditModal.value = false;
  editingAccount.value = null;
}

function openViewModal(account: Account) {
  // Linked-to-asset accounts redirect to the Assets page (same behaviour as
  // opening edit) — the Assets page owns the full view for those.
  if (ownedByAsset(account)) {
    showToast('info', t('accounts.editOnAssetsPage'));
    router.push('/assets');
    return;
  }
  viewingAccount.value = account;
  showViewModal.value = true;
}

function closeViewModal() {
  showViewModal.value = false;
  viewingAccount.value = null;
}

async function handleAccountSave(
  data: CreateAccountInput | { id: string; data: UpdateAccountInput }
) {
  // Close only on a real save (#95 R5.31): a refused write keeps the modal and what was typed.
  if ('id' in data) {
    // Route through useAdjustBalance so manual balance edits leave an audit
    // trail. Non-balance edits (name / institution / member) emit no adjustment row.
    if (!(await saveWithAdjustment(data.id, data.data)).success) return;
    closeEditModal();
  } else {
    if (!(await accountsStore.createAccount(data))) return;
    showAddModal.value = false;
  }
}

async function handleAccountDelete(id: string) {
  closeEditModal();
  await deleteAccount(id);
}

async function deleteAccount(id: string) {
  // A linked loan account mirrors its asset's loan and is deleted WITH the asset (one change,
  // `assetsStore.deleteAsset`): deleting it alone would leave the asset's loan with no mirror.
  // Same redirect as edit/view, but ONLY while that asset exists (`ownedByAsset`).
  if (ownedByAsset(accountsStore.getAccountById(id))) {
    showToast('info', t('accounts.editOnAssetsPage'));
    router.push('/assets');
    return;
  }
  if (
    await showConfirm({ title: 'confirm.deleteAccountTitle', message: 'accounts.deleteConfirm' })
  ) {
    await accountsStore.deleteAccount(id);
    playWhoosh();
  }
}
</script>

<template>
  <div class="space-y-6">
    <!-- Page Header -->
    <div class="flex items-center justify-between">
      <p class="dark:text-ink-soft text-sm text-gray-500">
        {{ subtitleText }}
      </p>
      <button
        type="button"
        class="font-outfit from-primary-500 to-terracotta-400 inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-gradient-to-r px-5 py-2.5 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(241,93,34,0.2)] transition-all hover:shadow-[0_6px_16px_rgba(241,93,34,0.3)]"
        @click="openAddWithDefaults()"
      >
        {{ t('accounts.addAccount') }}
      </button>
    </div>

    <!-- Member chip filter (scopes accounts list to a single family member) -->
    <div>
      <MemberChipFilter
        :is-all-active="isAllActive"
        :is-member-active="isMemberActive"
        @select-all="onSelectAll"
        @select-member="onSelectMember"
      />
      <p v-if="isFiltered" class="text-secondary-500/70 dark:text-ink-soft mt-1 text-xs">
        {{ t('filter.filteredTo').replace('{names}', activeMemberNames.join(', ')) }}
      </p>
    </div>

    <!-- Hero Section: 2:1 layout -->
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <!-- Total Assets (wide) -->
      <SummaryStatCard
        :label="t('common.totalAssets')"
        :amount="totalAssets"
        :currency="baseCurrency"
        :hint="t('hints.accountsAssets')"
        tint="slate"
        dark
        class="lg:col-span-2"
      >
        <template #icon>
          <BeanieIcon name="arrow-up" size="md" class="text-white" />
        </template>
        <!-- Asset breakdown -->
        <div v-if="isUnlocked" class="mt-3 grid grid-cols-2 gap-4 border-t border-white/10 pt-3">
          <div>
            <div class="font-outfit text-xs font-semibold uppercase opacity-40">
              {{ t('accounts.assetClass.cash') }}
            </div>
            <div class="font-outfit mt-0.5 text-sm font-semibold">
              {{ formatInDisplayCurrency(assetBreakdown.cash, baseCurrency) }}
            </div>
          </div>
          <div>
            <div class="font-outfit text-xs font-semibold uppercase opacity-40">
              {{ t('accounts.assetClass.investments') }}
            </div>
            <div class="font-outfit mt-0.5 text-sm font-semibold">
              {{ formatInDisplayCurrency(assetBreakdown.investments, baseCurrency) }}
            </div>
          </div>
        </div>
      </SummaryStatCard>

      <!-- Total Liabilities -->
      <SummaryStatCard
        :label="t('common.totalLiabilities')"
        :amount="totalLiabilities"
        :currency="baseCurrency"
        :hint="t('hints.accountsLiabilities')"
        tint="orange"
      >
        <template #icon>
          <BeanieIcon name="arrow-down" size="md" class="text-primary-500" />
        </template>
        <!-- Liability breakdown -->
        <div
          v-if="isUnlocked"
          class="dark:border-line mt-3 space-y-2 border-t border-gray-100 pt-3"
        >
          <div class="flex items-center justify-between">
            <span class="dark:text-ink-soft text-xs text-gray-500">
              {{ t('accounts.liabilityClass.creditCards') }}
            </span>
            <span class="font-outfit dark:text-ink-soft text-xs font-semibold text-gray-700">
              {{ formatInDisplayCurrency(liabilityBreakdown.creditCards, baseCurrency) }}
            </span>
          </div>
          <div class="flex items-center justify-between">
            <span class="dark:text-ink-soft text-xs text-gray-500">
              {{ t('accounts.liabilityClass.loans') }}
            </span>
            <span class="font-outfit dark:text-ink-soft text-xs font-semibold text-gray-700">
              {{ formatInDisplayCurrency(liabilityBreakdown.loans, baseCurrency) }}
            </span>
          </div>
        </div>
      </SummaryStatCard>
    </div>

    <!-- Group By Toggle -->
    <div class="flex items-center gap-3">
      <TogglePillGroup v-model="groupBy" :options="groupByOptions" />
    </div>

    <!-- Empty State -->
    <div v-if="accounts.length === 0" class="py-16 text-center">
      <EmptyStateIllustration variant="accounts" class="mb-6" />
      <h3 class="dark:text-ink text-lg font-medium text-gray-900">
        {{ t('accounts.noAccounts') }}
      </h3>
      <p class="dark:text-ink-soft mt-1 mb-4 text-gray-500">{{ t('accounts.getStarted') }}</p>
      <button
        type="button"
        class="font-outfit from-primary-500 to-terracotta-400 inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-gradient-to-r px-5 py-2.5 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(241,93,34,0.2)] transition-all hover:shadow-[0_6px_16px_rgba(241,93,34,0.3)]"
        @click="openAddWithDefaults()"
      >
        {{ t('accounts.addAccount') }}
      </button>
    </div>

    <!-- Unified Sections Loop -->
    <div v-else class="space-y-8">
      <div v-for="section in sections" :key="section.key">
        <!-- Section Header: Member view -->
        <div v-if="section.header.kind === 'member'" class="mb-4 flex items-center justify-between">
          <div class="flex items-center gap-3">
            <BeanieAvatar
              v-if="getMemberForAccount(section.header.memberId)"
              :variant="getMemberAvatarVariant(getMemberForAccount(section.header.memberId)!)"
              :color="getMemberColor(section.header.memberId)"
              :photo-url="getMemberAvatarUrl(getMemberForAccount(section.header.memberId)!)"
              size="sm"
              @photo-error="markMemberAvatarError(getMemberForAccount(section.header.memberId)!)"
            />
            <h2 class="font-outfit text-secondary-500 dark:text-ink text-lg font-semibold">
              {{ section.label }}
            </h2>
            <span class="dark:text-ink-soft text-sm text-gray-500"
              >({{ section.accounts.length }})</span
            >
          </div>
          <span
            v-if="isUnlocked"
            class="font-outfit text-secondary-500 dark:text-ink-soft text-sm font-semibold"
          >
            {{ formatInDisplayCurrency(sectionMemberTotal(section), baseCurrency) }}
          </span>
        </div>

        <!-- Section Header: Category view -->
        <div v-else class="mb-4 flex items-center gap-3">
          <div
            class="flex h-8 w-8 items-center justify-center rounded-lg"
            :class="[
              getAccountTypeConfig(section.header.accountType).bgColor,
              getAccountTypeConfig(section.header.accountType).darkBgColor,
            ]"
          >
            <BeanieIcon
              :name="`account-${section.header.accountType}`"
              size="sm"
              :class="getAccountTypeConfig(section.header.accountType).iconColor"
            />
          </div>
          <h2 class="nook-section-label text-secondary-500 dark:text-ink-soft">
            {{ section.label }}
          </h2>
          <span class="dark:text-ink-soft text-sm text-gray-500"
            >({{ section.accounts.length }})</span
          >
        </div>

        <!-- Account Cards Grid -->
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="account in section.accounts"
            :key="account.id"
            data-testid="account-card"
            class="dark:bg-surface-raised cursor-pointer rounded-[var(--sq)] bg-white p-5 shadow-[var(--card-shadow)] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--card-hover-shadow)]"
            :class="[
              { 'opacity-60': !account.isActive },
              { 'border-l-primary-500 border-l-4': isLiabilityType(account.type) },
              syncHighlightClass(account.id),
            ]"
            @click="openViewModal(account)"
          >
            <!-- Card Header -->
            <div class="mb-4 flex items-start justify-between">
              <div class="flex items-center gap-3">
                <!-- Account Type Icon -->
                <div
                  class="flex h-[42px] w-[42px] items-center justify-center rounded-[14px]"
                  :class="[
                    getAccountTypeConfig(account.type).bgColor,
                    getAccountTypeConfig(account.type).darkBgColor,
                  ]"
                >
                  <BeanieIcon
                    :name="`account-${account.type}`"
                    size="lg"
                    :class="getAccountTypeConfig(account.type).iconColor"
                  />
                </div>
                <div>
                  <h3 class="dark:text-ink font-semibold text-gray-900">{{ account.name }}</h3>
                  <p v-if="account.institution" class="dark:text-ink-soft text-sm text-gray-500">
                    {{ account.institution
                    }}<span v-if="account.institutionCountry">
                      &middot; {{ account.institutionCountry }}</span
                    >
                  </p>
                  <p
                    v-if="account.linkedAssetId"
                    class="text-primary-500 dark:text-accent-lift text-xs"
                  >
                    {{
                      t('accounts.linkedTo').replace(
                        '{asset}',
                        getLinkedAssetName(account.linkedAssetId)
                      )
                    }}
                  </p>
                </div>
              </div>

              <!-- Action Menu -->
              <ActionButtons
                edit-test-id="edit-account-btn"
                @click.stop
                @edit="openEditModal(account)"
                @delete="deleteAccount(account.id)"
              />
            </div>

            <!-- Balance Display -->
            <div class="mb-4">
              <p class="dark:text-ink-soft mb-1 text-xs tracking-wide text-gray-500 uppercase">
                {{ t('form.balance') }}
              </p>
              <div class="font-outfit text-2xl font-extrabold">
                <CurrencyAmount
                  :amount="account.balance"
                  :currency="account.currency"
                  :type="isLiabilityType(account.type) ? 'expense' : 'income'"
                  size="xl"
                />
              </div>
            </div>

            <!-- Card Footer -->
            <div
              class="dark:border-line flex items-center justify-between border-t border-gray-100 pt-3"
            >
              <!-- Left: Owner avatar (category view) or type badge (member view) -->
              <div class="flex items-center gap-2">
                <template v-if="groupBy === 'category'">
                  <BeanieAvatar
                    v-if="getMemberForAccount(account.memberId)"
                    :variant="getMemberAvatarVariant(getMemberForAccount(account.memberId)!)"
                    :color="getMemberColor(account.memberId)"
                    :photo-url="getMemberAvatarUrl(getMemberForAccount(account.memberId)!)"
                    size="xs"
                    @photo-error="markMemberAvatarError(getMemberForAccount(account.memberId)!)"
                  />
                  <span class="dark:text-ink-soft text-sm text-gray-600">{{
                    getMemberName(account.memberId)
                  }}</span>
                </template>
                <template v-else>
                  <span
                    class="rounded-full px-2 py-0.5 text-xs font-medium"
                    :class="[
                      getAccountTypeConfig(account.type).bgColor,
                      getAccountTypeConfig(account.type).darkBgColor,
                      getAccountTypeConfig(account.type).iconColor,
                    ]"
                  >
                    {{ getAccountTypeLabel(account.type) }}
                  </span>
                </template>
              </div>

              <!-- Status Indicators -->
              <div class="flex items-center gap-2">
                <span
                  v-if="!account.isActive"
                  class="dark:bg-surface-overlay dark:text-ink-soft rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500"
                >
                  {{ t('status.inactive') }}
                </span>
                <span
                  v-if="!account.includeInNetWorth"
                  class="dark:text-terracotta-lift rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-600 dark:bg-amber-900/30"
                  :title="t('status.excluded')"
                >
                  {{ t('status.excluded') }}
                </span>
              </div>
            </div>
          </div>

          <!-- "+ Add an Account" dashed card -->
          <button
            type="button"
            data-testid="add-account-card"
            class="hover:border-primary-300 hover:text-primary-500 dark:hover:border-primary-500 dark:hover:text-accent-lift dark:border-line-strong dark:text-ink-faint flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-[var(--sq)] border-2 border-dashed border-gray-200 bg-transparent p-5 text-gray-400 transition-colors"
            @click="openAddWithDefaults(section.addDefaults)"
          >
            <BeanieIcon name="plus" size="lg" />
            <span class="font-outfit text-sm font-semibold">
              {{ t('accounts.addAnAccount') }}
            </span>
          </button>
        </div>
      </div>
    </div>

    <!-- Add Account Modal -->
    <AccountModal
      :open="showAddModal"
      :defaults="addModalDefaults"
      @close="showAddModal = false"
      @save="handleAccountSave"
      @delete="handleAccountDelete"
    />

    <!-- Edit Account Modal -->
    <AccountModal
      :open="showEditModal"
      :account="editingAccount"
      @close="closeEditModal"
      @save="handleAccountSave"
      @delete="handleAccountDelete"
    />

    <!-- View Account Modal (read-only drawer with activity log) -->
    <AccountViewModal
      :open="showViewModal"
      :account="viewingAccount"
      @close="closeViewModal"
      @open-edit="openEditModal"
    />
  </div>
</template>
