<script setup lang="ts">
import { ref, computed, onMounted, watch, defineAsyncComponent } from 'vue';
import PasswordModal from '@/components/common/PasswordModal.vue';
import ExchangeRateSettings from '@/components/settings/ExchangeRateSettings.vue';
import SettingsAdminOnlyNotice from '@/components/settings/SettingsAdminOnlyNotice.vue';
import PasskeySettings from '@/components/settings/PasskeySettings.vue';
import PinSettings from '@/components/settings/PinSettings.vue';
import RecoverySettings from '@/components/settings/RecoverySettings.vue';
import MagicLinkCard from '@/components/settings/MagicLinkCard.vue';
import WallSetupCard from '@/components/settings/WallSetupCard.vue';
import PlanCard from '@/components/settings/PlanCard.vue';
import GoogleDisconnectCard from '@/components/settings/GoogleDisconnectCard.vue';
import ChangePasswordSettings from '@/components/settings/ChangePasswordSettings.vue';
import ProfileHeader from '@/components/settings/ProfileHeader.vue';
import SettingsCard from '@/components/settings/SettingsCard.vue';
import { openDiscord } from '@/utils/discord';
import { openStoreReview } from '@/utils/storeReview';
import SettingToggleRow from '@/components/settings/SettingToggleRow.vue';
import AiSettings from '@/components/settings/AiSettings.vue';
import CalendarSyncSettings from '@/components/settings/CalendarSyncSettings.vue';
import { useCalendarsCardSummary } from '@/composables/useCalendarsCardSummary';
import { useCalendarFileImports } from '@/composables/useCalendarFileImports';
import BeanieLabSection from '@/components/settings/BeanieLabSection.vue';
import RemindersSettings from '@/components/settings/RemindersSettings.vue';
import RegionHolidaysDrawer from '@/components/settings/RegionHolidaysDrawer.vue';
import ExitReasonSurvey from '@/components/settings/ExitReasonSurvey.vue';
import type { ExitReason } from '@beanies/brand/exitReason';
import BeanieBellIcon from '@/components/ui/BeanieBellIcon.vue';
import { useBeanieLab } from '@/composables/useBeanieLab';
import { isFlagEnabled } from '@/config/flags';
import {
  AI_SETTINGS_OPEN,
  CALENDAR_SYNC_OPEN,
  REGION_HOLIDAYS_OPEN,
  REMINDERS_OPEN,
  SECURITY_OPEN,
} from '@/constants/settingsDeepLinks';
import TransferOwnershipModal from '@/components/family/TransferOwnershipModal.vue';
import { BaseSelect, BaseButton, BaseInput } from '@/components/ui';
import BaseModal from '@/components/ui/BaseModal.vue';
import * as syncService from '@/services/sync/syncService';
import { getAuxStore } from '@/services/sync/storageProvider';
import { safetyCopyName } from '@/constants/compaction';
import InfoHintBadge from '@/components/ui/InfoHintBadge.vue';
import BeanieFormModal from '@/components/ui/BeanieFormModal.vue';
import BeanieIcon from '@/components/ui/BeanieIcon.vue';
import CloudProviderBadge from '@/components/ui/CloudProviderBadge.vue';
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue';

import { useRoute, useRouter } from 'vue-router';
import { useTranslation } from '@/composables/useTranslation';
import { getFullVersionLabel } from '@/utils/diagnosticContext';
import { alert as showAlert, confirm } from '@/composables/useConfirm';
import GoogleDriveFilePicker from '@/components/google/GoogleDriveFilePicker.vue';
import { usePodExport } from '@/composables/usePodExport';
import { usePodCompaction } from '@/composables/usePodCompaction';
import CompactionProgressModal from '@/components/settings/CompactionProgressModal.vue';
import { removeFamily } from '@/services/registry/registryService';
import { usePodHealth } from '@/composables/usePodHealth';
import { showToast } from '@/composables/useToast';
import { requireReauth, canStepUp } from '@/composables/useReauth';
import { reportError } from '@/utils/errorReporter';
import { logEvent } from '@/services/telemetry';
import type { StorageProviderType } from '@/services/sync/storageProvider';
import { useGoogleReconnect, reconnectSucceeded } from '@/composables/useGoogleReconnect';
import { classifyDriveFailure, POD_ACCESS_ERRORS } from '@/utils/podAccess';
import { runAppUpdateAction } from '@/utils/appUpdateAction';
import { useFamilyDataAccess } from '@/composables/useFamilyDataAccess';
import { usePWA } from '@/composables/usePWA';
import { useCurrencyOptions } from '@/composables/useCurrencyOptions';
import { CURRENCIES, getCurrencyInfo } from '@/constants/currencies';
import {
  list as projectionList,
  getSettings as getProjectionSettings,
} from '@/services/automerge/projection';
import { COLLECTION_NAMES } from '@/types/automerge';
import { payloadErrorMessageKey } from '@/types/sync';
import { reportPayloadFailure } from '@/utils/payloadFailureSurface';
import { deleteFamilyDatabase } from '@/services/indexeddb/database';
import { emitCacheKept } from '@/services/telemetry/loginFlowEvents';
import { confirmDiscardUnsavedWork } from '@/composables/useDiscardUnsavedWork';
import type { CacheFailureCause } from '@/utils/cacheFailureCause';
import type { UIStringKey } from '@/services/translation/uiStrings';
import { deliverFile } from '@/utils/deliverFile';
import { getProviderConfig } from '@/services/sync/fileHandleStore';
import { deleteFile } from '@/services/google/driveService';
import {
  getValidToken,
  isUserCancellation,
  shouldUseRedirectAuth,
} from '@/services/google/googleAuth';
import { getDeploymentBadge } from '@/config/features';
import { isPricingAvailable } from '@/services/billing/pricingGate';
import { usePermissions } from '@/composables/usePermissions';
import { useFamilyContextStore } from '@/stores/familyContextStore';
import { useAuthStore } from '@/stores/authStore';
import { useFamilyStore } from '@/stores/familyStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useSyncStore } from '@/stores/syncStore';
import { envelopeCapabilities, secretFieldFor } from '@/services/sync/fileSync';
import { useTranslationStore } from '@/stores/translationStore';
import { useBeanTips } from '@/composables/useBeanTips';
import { resetAllAppStores } from '@/utils/resetStores';
import { track } from '@/services/analytics/plausible';
import { useBreakpoint } from '@/composables/useBreakpoint';
import { useMonthGridPrefs } from '@/composables/useMonthGridPrefs';
import { PHONE_DENSITIES, type PhoneDensity } from '@/constants/calendarCaps';

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();
const familyContextStore = useFamilyContextStore();
const settingsStore = useSettingsStore();
const syncStore = useSyncStore();
/** The Settings copy for why local saving stopped (#100). */
const CACHE_WARNING_BY_CAUSE: Record<CacheFailureCause, UIStringKey> = {
  'other-tabs': 'settings.cachePersistWarning.otherTabs',
  storage: 'settings.cachePersistWarning.storage',
  unknown: 'settings.cachePersistWarning',
};
const translationStore = useTranslationStore();
const beanTips = useBeanTips();
const familyStore = useFamilyStore();
const { t } = useTranslation();
/** Product version + build marker (e.g. "v0.9 · 41f5353 · 19 Jun 2026") for the about footer. */
const fullVersionLabel = getFullVersionLabel();
const deploymentBadge = computed(() => getDeploymentBadge());
const { canInstall, isInstalled, installApp } = usePWA();
// `familyDataReachable` gates the Family Data card + modal: whoever can manage the pod,
// plus anyone whose pod settled on an empty roster (recovery needs no role, #85).
const { canManagePod, isOwner, familyDataReachable } = useFamilyDataAccess();

// Dev-only Feature Flags card (issue #31). Loaded via a DEV-gated dynamic import
// so the card AND its write transport are dead-code-eliminated from the prod
// bundle (same mechanism main.ts uses for the e2e dataBridge). In prod this is
// `undefined`, so the template `v-if` renders nothing.
// The beanie wall's only entry point. Flag-gated, so it is invisible until
// `beanieWall` is on; the card itself gates entry on the member having a PIN.
const showWallCard = computed(() => isFlagEnabled('beanieWall'));
// #95: the plan card (trial, active, read-only). Flag-gated like the wall card; the
// entitlement store behind it is NOT (App.vue instantiates it for everyone).
// Adults only: a child sees no plan card (the plan is a grown-up's to choose and manage).
const { isAdult } = usePermissions();
const showPlanCard = computed(() => isPricingAvailable() && isAdult.value);

const DevFlagsCard = import.meta.env.DEV
  ? defineAsyncComponent(() => import('@/components/settings/DevFeatureFlagsCard.vue'))
  : undefined;

// On iOS / installed PWAs, "Move to Google Drive" would route through the
// fragile popup OAuth path (the resume-via-redirect dance isn't wired for the
// migration flow yet — see STATUS pending block). Hide that direction there so
// users don't hit a broken popup. "Move to a local file" (Drive → local) is
// fine — no OAuth — so the row still shows when already on Drive.
const isRedirectAuthBrowser = shouldUseRedirectAuth();

// Current pod owner — surfaced inside the Family Data modal's Pod Ownership
// section so members can see who holds the super-admin role at a glance.
const currentOwnerName = computed(
  () => familyStore.members.find((m) => m.role === 'owner')?.name ?? null
);
const { isReconnecting, reconnectError, reconnect } = useGoogleReconnect();

// ── Modal state ──────────────────────────────────────────────────────────────
const showAppearance = ref(false);
const showCurrency = ref(false);
const showCountryHolidays = ref(false);
const showAccount = ref(false);
const showSecurity = ref(false);
const showFamilyData = ref(false);
const showDataManagement = ref(false);
const showTransferOwnership = ref(false);
const showAi = ref(false);
const showCalendarSync = ref(false);
const showReminders = ref(false);
// Magic beans (#133) and Calendars (#32/#34) are official Settings cards. Magic beans is
// gated on a reader flag being alive (useBeanieLab.aiAvailable, the single source of
// truth). Calendars is always available: the googleCalendarSync kill-switch only hides the
// Google rows inside the drawer, which still offers the file import. Neither depends on
// the Lab opt-in.
const { hasAnyLabFeature, aiAvailable } = useBeanieLab();
// File imports brought in so far (the Calendars card summarises them).
const { imports: calendarFileImports } = useCalendarFileImports();
const fileImportCount = computed(() => calendarFileImports.value.length);
const { description: calendarsDescription } = useCalendarsCardSummary(fileImportCount);

// ── Deep-link: open a specific card from a route query (e.g. ?open=family-data)
//    Generalizable — additional cards can opt in by extending the map below.
const cardOpenMap: Record<string, () => void> = {
  'family-data': () => {
    showFamilyData.value = true;
  },
  [AI_SETTINGS_OPEN]: () => {
    // Guarded: no-ops unless a reader flag (aiPhotoExtract / aiTravelExtract) is alive.
    if (aiAvailable.value) showAi.value = true;
  },
  [CALENDAR_SYNC_OPEN]: () => {
    // Always opens: with the Google kill-switch off the drawer still offers the file import.
    showCalendarSync.value = true;
  },
  [REMINDERS_OPEN]: () => {
    showReminders.value = true;
  },
  appearance: () => {
    showAppearance.value = true;
  },
  currency: () => {
    showCurrency.value = true;
  },
  [REGION_HOLIDAYS_OPEN]: () => {
    showCountryHolidays.value = true;
  },
  account: () => {
    showAccount.value = true;
  },
  [SECURITY_OPEN]: () => {
    showSecurity.value = true;
  },
  'data-management': () => {
    showDataManagement.value = true;
  },
};

function applyOpenQuery() {
  const open = route.query.open;
  if (typeof open !== 'string') return;
  const handler = cardOpenMap[open];
  if (!handler) return;
  handler();
  // Strip the query so a refresh / back-nav doesn't re-open the modal.
  router.replace({ path: route.path, query: {} });
}

onMounted(applyOpenQuery);
watch(() => route.query.open, applyOpenQuery);

// ── Family Data state ────────────────────────────────────────────────────────
const showClearConfirm = ref(false);
const importError = ref<string | null>(null);

/**
 * Close the Family Data drawer, and take the refusal with it.
 *
 * ⚠️ `importError` HAS NO OTHER RESET until the next pick begins. That did not
 * matter while its render site was unreachable; now that it renders, a refusal
 * from an hour ago would still be sitting under the section before anyone has
 * picked anything. `importSuccess` already self-clears on a timer; the failure
 * arm clears on the way out.
 */
function closeFamilyData(): void {
  showFamilyData.value = false;
  importError.value = null;
}
const importSuccess = ref(false);
const showDecryptFileModal = ref(false);
const encryptionError = ref<string | null>(null);
const isProcessingEncryption = ref(false);

/**
 * What the STAGED `.beanpod` can actually be opened with.
 *
 * This modal decrypts a file, so asking for a secret is legitimate — but it was
 * hard-coded to "Password" while the cold sign-in surface (`LoadPodView`) had long since
 * derived the wording from the envelope, so a passphrase-only family was told to type
 * the one credential they do not have. Same question as the cold screen, so it gets the
 * same answer from the same function.
 *
 * ⚠️ THIS NAMES THE FIELD; IT DOES NOT DECIDE WHETHER TO SHOW ONE. A kit-born family
 * cannot TYPE anything that opens their file, and Settings has no kit form — that is
 * `openDecryptModal`'s job, which refuses before this wording is ever reached.
 *
 * Null while nothing is staged, which `secretFieldFor` maps to the password wording that
 * was this modal's only behaviour before.
 */
const decryptCaps = computed(() => {
  const env = syncStore.pendingEncryptedFile?.envelope;
  return env ? envelopeCapabilities(env) : null;
});
const decryptSecretField = computed(() => secretFieldFor(decryptCaps.value));

/**
 * Open the decrypt modal, unless nothing typeable can open this file.
 *
 * ⚠️ `secretFieldFor` NAMES A TYPED SECRET; IT CANNOT NAME A KIT. A Phase-4 kit-born
 * family has no `wrappedKeys` and no `recoveryPassphrase`, so `coldCredentialSurface`
 * answers `kit` (or `none` for a truncated file) and there is no string that box could
 * be labelled with that would let them in. Rendering it anyway is the same impossible
 * offer this whole change exists to remove, just relabelled.
 *
 * Settings has no kit-redemption form — that lives on the cold sign-in screen
 * (`LoadPodView`) — so the honest move here is to say which credential the file needs
 * and send them there, rather than take a guess and fail. `loginFlow.recoveryOnlyBody`
 * is the same string `tryUnwrapFamilyKey` raises for `no-candidates`, so the message is
 * identical whether it is predicted here or discovered on submit.
 */
function openDecryptModal(): void {
  const caps = decryptCaps.value;
  if (!decryptSecretField.value.canType) {
    encryptionError.value = null;
    // ⚠️ THE STAGED FILE MUST BE RELEASED ON THIS PATH TOO. `clearPendingEncryptedFile`
    // is otherwise only reached from the modal's own close/finish handlers, and this
    // branch never opens the modal — so refusing here left `pendingEncryptedFile` armed
    // for the rest of the session, where the trusted-device probe, the biometric unlock
    // and the PIN path all read it (see the marker warning in `syncStore`).
    syncStore.clearPendingEncryptedFile();
    showToast('error', t('settings.decryptFailed'), t('loginFlow.recoveryOnlyBody'), {
      surface: 'settings-restore',
      context: {
        action: 'restore_needs_kit',
        // Which wraps the envelope actually carries — the whole diagnosis in one line.
        detail: caps
          ? `password=${caps.password} passphrase=${caps.passphrase} kit=${caps.kit}`
          : 'caps=unknown',
      },
    });
    return;
  }
  showDecryptFileModal.value = true;
}

// ── Delete Family state ────────────────────────────────────────────────────
const showDeleteFamilyConfirm = ref(false);
const deleteConfirmText = ref('');
const wantExport = ref(false);
const wantDeleteDrive = ref(false);
const isDeleting = ref(false);
/**
 * The drawer's required "why are you leaving?" answer (`ExitReasonSurvey`). It rides the registry
 * DELETE to the #beanies-leavers line. Cleared only by `resetDeleteFamilyState()`: it SURVIVES the
 * export-failure reopens for the same cause `wantExport` does (see the note there), because the
 * person is sent back to retry, and re-asking why they are leaving on a retry is a punishment.
 */
const exitReason = ref<ExitReason | null>(null);

// ── Currency ─────────────────────────────────────────────────────────────────
const { currencyOptions } = useCurrencyOptions();

const currencySearch = ref('');

const searchResults = computed(() => {
  const q = currencySearch.value.toLowerCase().trim();
  if (!q) return [];
  const preferred = new Set(settingsStore.preferredCurrencies || []);
  return CURRENCIES.filter(
    (c) =>
      !preferred.has(c.code) &&
      (c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q))
  );
});

const preferredCount = computed(() => (settingsStore.preferredCurrencies || []).length);

function togglePreferredCurrency(code: string) {
  const current = settingsStore.preferredCurrencies || [];
  if (current.includes(code as any)) {
    settingsStore.setPreferredCurrencies(current.filter((c) => c !== code));
  } else {
    if (current.length >= 4) return;
    settingsStore.setPreferredCurrencies([...current, code as string]);
  }
}

// ── Theme / Toggles ──────────────────────────────────────────────────────────
const themeOptions = computed(() => [
  { value: 'light', label: t('settings.theme.light') },
  { value: 'dark', label: t('settings.theme.dark') },
  { value: 'system', label: t('settings.theme.system') },
]);

const textSizeOptions = computed(() => [
  { value: 'normal', label: t('settings.textSize.normal') },
  { value: 'large', label: t('settings.textSize.large') },
]);

// The phone month grid's density (#141). Device-local like theme and text size, and only
// shown on a phone: a desktop user never sees a setting that does nothing there. This
// instance is the page's own; the planner owns another, and the two routes are never
// mounted together (see `useMonthGridPrefs`).
const { isMobile } = useBreakpoint();
const monthGridPrefs = useMonthGridPrefs();
const phoneDensityOptions = computed(() =>
  PHONE_DENSITIES.map((d) => ({ value: d, label: t(`planner.monthGrid.${d}`) }))
);
function updatePhoneDensity(value: string | number): void {
  // `setPref` validates against the spec at runtime and logs `invalid_pref_value`.
  monthGridPrefs.setPref(
    { name: 'phoneDensity', value: String(value) as PhoneDensity },
    'settings'
  );
}

/**
 * Family week start (pod managers only). The setter toasts and reports a failed save once,
 * then re-throws so a caller can revert; the select reads the store value, so it already
 * shows the old day. Nothing more to show here: the rejection is only marked as handled.
 */
async function updateWeekStartDay(value: string | number): Promise<void> {
  try {
    await settingsStore.setWeekStartDay(Number(value) as 0 | 1);
  } catch {
    // Already toasted and reported by the store (`persistAiSetting`); no second toast.
    logEvent({
      level: 'debug',
      surface: 'settings',
      message: 'week-start-save-handled',
      context: { action: 'settings', kind: 'week-start' },
    });
  }
}

const showRatesWarning = ref(false);
const pendingCurrency = ref<string | null>(null);
const isFetchingRates = ref(false);
const ratesFetchError = ref<string | null>(null);

async function updateCurrency(value: string | number) {
  const hasRates = settingsStore.exchangeRates && settingsStore.exchangeRates.length > 0;
  if (!hasRates && value !== settingsStore.baseCurrency) {
    pendingCurrency.value = value as string;
    ratesFetchError.value = null;
    showRatesWarning.value = true;
    return;
  }
  await settingsStore.setBaseCurrency(value as string);
}

async function handleFetchAndSwitch() {
  isFetchingRates.value = true;
  ratesFetchError.value = null;
  try {
    const { forceUpdateRates } = await import('@/services/exchangeRate');
    const result = await forceUpdateRates();
    if (result.success) {
      await settingsStore.loadGlobalSettings();
      await settingsStore.loadSettings();
      if (pendingCurrency.value) {
        await settingsStore.setBaseCurrency(pendingCurrency.value);
      }
      showRatesWarning.value = false;
      pendingCurrency.value = null;
    } else {
      ratesFetchError.value = result.error ?? t('settings.ratesFetchFailed');
    }
  } catch {
    ratesFetchError.value = t('settings.ratesFetchFailed');
  } finally {
    isFetchingRates.value = false;
  }
}

function handleSwitchWithoutRates() {
  if (pendingCurrency.value) {
    settingsStore.setBaseCurrency(pendingCurrency.value);
  }
  showRatesWarning.value = false;
  pendingCurrency.value = null;
}

async function updateTheme(value: string | number) {
  await settingsStore.setTheme(value as 'light' | 'dark' | 'system');
}

async function updateTextSize(value: string | number) {
  await settingsStore.setTextSize(value as 'normal' | 'large');
}

// ── Family Data handlers ─────────────────────────────────────────────────────

const isSwitchingAccount = ref(false);

async function handleSettingsReconnect() {
  // Pre-fill Google's chooser with the expected account when known so
  // multi-account users land on the right one by default.
  // `reconnectSucceeded`, never the bare value: on every redirect surface
  // (native, iOS, installed PWA) `reconnect` returns `'redirecting'`, meaning the
  // page is on its way to Google and nothing has been acquired. Treating that as
  // success clears the reconnect banner and fires a Drive read plus a full pod
  // upload on the still-dead token, mid-navigation.
  const outcome = await reconnect(syncStore.providerAccountEmail ?? undefined);
  if (reconnectSucceeded(outcome)) await syncStore.handleGoogleReconnected();
}

/**
 * Switch the Google account this member is bound to. Forces a consent
 * screen so the user can pick a different account; the resulting email
 * is treated as the new ground truth and written to the member's
 * googleAccountEmail (via the assertion subscriber).
 *
 * Cancellation contract: if the user dismisses Google's chooser, we
 * disarm the pending-switch flag (so the next legitimate token
 * acquisition isn't silently overwritten) and stay on the previous
 * account. The IDB refresh token is preserved on entry — wiping the
 * in-memory tokens is enough to reach an interactive flow, while keeping
 * the IDB token means file polling can silently recover from any cancel
 * without spamming the chooser on every tick.
 *
 * ⚠️ `chooseAccount`, NOT `forceConsent`, and the previous wording here was simply wrong:
 * it claimed `forceConsent` "is enough to force the chooser". `forceConsent` maps to
 * `prompt=consent`, which re-asks permission on the account ALREADY signed in and SUPPRESSES
 * the chooser — so this control handed the user back the same account, on desktop and on iOS
 * alike (the redirect arm passed no prompt at all and defaulted to `consent` too). Same
 * inversion the join flow hit; fixed there first, and this call site was missed.
 */
async function handleSwitchGoogleAccount() {
  isSwitchingAccount.value = true;
  const { armAccountSwitch, disarmAccountSwitch } =
    await import('@/services/auth/googleAccountAssertion');
  try {
    const { requestAccessToken, shouldUseRedirectAuth, startRedirectAuth } =
      await import('@/services/google/googleAuth');

    armAccountSwitch();

    if (shouldUseRedirectAuth()) {
      await startRedirectAuth(
        `${window.location.pathname}${window.location.search}`,
        undefined,
        'reconnect',
        // Both values: `select_account` for the chooser, `consent` because Google returns a
        // refresh_token only when consent is asked for, and switching accounts without offline
        // access costs a consent screen on every later cold start.
        { prompt: 'select_account consent' }
      );
      return; // page navigates away
    }
    await requestAccessToken({ chooseAccount: true });
    await syncStore.handleGoogleReconnected();
  } catch (e) {
    // Cancellation is a deliberate user action — disarm the switch flag
    // so the next token acquisition isn't poisoned, then quietly return
    // without an error alert.
    disarmAccountSwitch();
    if (isUserCancellation(e)) {
      console.warn('[SettingsPage] switch-account cancelled by user');
      return;
    }
    console.warn('[SettingsPage] switch-account failed:', e);
    await showAlert({
      title: 'settings.familyData.switchAccount',
      message: 'settings.familyData.switchAccountFailed',
    });
  } finally {
    isSwitchingAccount.value = false;
  }
}

async function handleForceSave() {
  await syncStore.forceSyncNow();
}

async function handleResumeSetup() {
  showFamilyData.value = false;
  await router.push({ path: '/welcome', query: { resume: 'setup' } });
}

/**
 * Recover an established owner's lost Drive data-file connection: re-derive the
 * provider config from the durable registry (silent), and if that can't fully
 * restore (token/registry unavailable), fall through to the interactive
 * resume-setup recovery. Replaces the dead "resume setup" button for a
 * `podCreated` owner (which the router bounces to /nook).
 */
async function handleDriveReconnect() {
  const familyId = useFamilyContextStore().activeFamilyId;
  if (!familyId) {
    console.warn(
      '[SettingsPage] reconnect refused: no active family id (Family Data card shown by ' +
        'recoveryNeeded while familyContextStore.activeFamilyId is null; check familyContext hydration)'
    );
    logEvent({
      level: 'warn',
      surface: 'settings-drive-reconnect',
      message: 'reconnect refused: no active family',
      context: { action: 'unconfigured-card', error_code: 'no-family-id' },
    });
    // A user action failed: say so, and point at the action that still works.
    showToast('warning', t('settings.reconnectNoFamily'), undefined, {
      surface: 'settings-drive-reconnect',
    });
    return;
  }
  logEvent({
    level: 'info',
    surface: 'settings-drive-reconnect',
    message: 'user-initiated reconnect from unconfigured card',
    context: { action: 'unconfigured-card' },
  });
  await syncStore.attemptSilentConfigHeal(familyId);
  if (!syncStore.isConfigured) {
    // Silent heal couldn't complete (token/registry) — hand to the interactive
    // registry-resume recovery (fetch envelope + password).
    showFamilyData.value = false;
    await router.push({ path: '/welcome', query: { resume: 'setup' } });
  }
}

async function handleRequestPermission() {
  const result = await syncStore.requestPermission();
  // Clear first: this ref is also the "Encryption Error" panel's visibility, and
  // an early return on success left a stale red panel pinned to the corner for
  // the rest of the session.
  encryptionError.value = null;
  if (!result.payloadError) return;
  // A WARM surface: the app is painting real data behind this button, so the
  // full-screen recovery overlay would be the wrong shape entirely. A TOAST,
  // not `encryptionError` — that slot renders a hard-coded "Encryption Error"
  // heading in Alert Red, and telling a user their data is damaged in red is
  // the exact defect this whole change exists to remove (and the CIG reserves
  // red for destructive confirmations and hard validation errors).
  showToast('warning', t(payloadErrorMessageKey(result.payloadError)), undefined, {
    surface: 'pod-load-failure',
  });
  // Settings had no payload reporter at all, so the corrupt half here reached
  // CloudWatch with zero events.
  reportPayloadFailure(result.payloadError, {
    source: 'reload',
    fileId: syncStore.driveFileId ?? null,
    familyId: useFamilyContextStore().activeFamilyId,
  });
}

// Move the pod's storage between local file and Google Drive. Owner-only
// (the action row is gated on `isOwner`). The store does the work + the
// failure telemetry; we render the user-facing toast here.
async function handleMigrateStorage() {
  const toDrive = syncStore.storageProviderType === 'local';
  const target: StorageProviderType = toDrive ? 'google_drive' : 'local';
  const ok = await confirm({
    variant: 'info', // Heritage Orange — routine action, not destructive
    title: toDrive
      ? 'settings.familyData.migrate.confirmTitleToDrive'
      : 'settings.familyData.migrate.confirmTitleToLocal',
    message: toDrive
      ? 'settings.familyData.migrate.confirmBodyToDrive'
      : 'settings.familyData.migrate.confirmBodyToLocal',
    confirmLabel: 'settings.familyData.migrate.confirmAction',
  });
  if (!ok) return;

  const source = syncStore.fileName ?? '';
  const result = await syncStore.migrateStorage(target);
  switch (result.outcome) {
    case 'success':
      showToast(
        'success',
        t('settings.familyData.migrate.successTitle'),
        t('settings.familyData.migrate.successBody')
          .replace('{source}', source)
          .replace('{dest}', result.dest)
      );
      break;
    case 'cancelled':
      showToast(
        'info',
        t('settings.familyData.migrate.cancelledTitle'),
        t('settings.familyData.migrate.cancelledBody').replace('{source}', source)
      );
      break;
    case 'failed':
      // `silent` — migrateStorage already reported this to #beanies-errors
      // with full from/to/step context; let the toast double-ping and you
      // get two alerts for one failure.
      showToast(
        'error',
        t('settings.familyData.migrate.failedTitle'),
        t('settings.familyData.migrate.failedBody')
          .replace('{reason}', result.reason)
          .replace('{source}', source),
        { silent: true }
      );
      break;
    case 'recovery-needed':
      showToast(
        'error',
        t('settings.familyData.migrate.recoveryNeededTitle'),
        t('settings.familyData.migrate.recoveryNeededBody'),
        { silent: true }
      );
      break;
  }
}

/**
 * Does this family already have a data file?
 *
 * ⚠️ ONE PREDICATE, TWO CONSEQUENCES, AND THEY MUST NOT DISAGREE. The same
 * handlers serve the UNCONFIGURED slab ("load existing data file" — a first
 * load, which binds the picked file) and the CONFIGURED one ("restore from a
 * file" — which must leave the family on the pod it already has). It decides
 * BOTH the confirmation wording and the `keepCurrentPod` argument, so the dialog
 * can never promise one thing while the code does the other. Passing
 * `keepCurrentPod` on a first load would open the document with nowhere to save
 * it; `installPendingProvider` enforces the same rule as a backstop.
 */
/**
 * Three states, not two — and the third is the one that bit us.
 *
 *  - `first-load`  — nothing configured. The picked file BECOMES the family's
 *                    data file. `keepCurrentPod` must be false or the document
 *                    opens with nowhere to save.
 *  - `connected`   — a pod is bound and we can see it. A restore replaces the
 *                    DATA and leaves the pod alone.
 *  - `disconnected`— ⚠️ `isConfigured` is TRUE but no provider is installed.
 *                    `loadFromPersistenceCache` produces exactly this: the
 *                    cache-only state after a config eviction, which is the
 *                    state a person is MOST likely to be restoring from. A
 *                    two-valued predicate called it `first-load`, showed the
 *                    "this becomes your data file" wording, and re-homed a Drive
 *                    family onto the backup — the ADR-033 fork `keepCurrentPod`
 *                    exists to prevent, reached by the cohort most in need of a
 *                    restore. We cannot see where this family's pod is, so we
 *                    must not move it: refuse and ask them to reconnect first.
 */
const podBinding = computed<'first-load' | 'connected' | 'disconnected'>(() => {
  if (!syncStore.isConfigured) return 'first-load';
  return syncStore.storageProviderType ? 'connected' : 'disconnected';
});

const hasPod = computed(() => podBinding.value === 'connected');

/** Our own .beanpod chooser for the restore flow — never the Google Picker. */
const showDriveRestorePicker = ref(false);
const isDriveRestoreLoading = ref(false);
const driveRestoreFiles = ref<Array<{ fileId: string; name: string; modifiedTime: string }>>([]);

/**
 * Can this family's data file live in Google Drive, so a restore has two places
 * to look?
 *
 * ⚠️ NO `!isNative()` (removed 2026-09-08). The gate that stood here was added in
 * `02c2e347` because the restore was going to use the Google Picker, which is
 * unreliable in the iOS WebView (ADR-026). In the SAME commit the mechanism was
 * swapped to `GoogleDriveFilePicker` — REST `files.list` plus a plain BaseModal,
 * no gapi, no third-party iframe — which works fine in a WebView. The guard
 * outlived its reason, and the comment above it contradicted the line below it.
 *
 * The effect was that a native-only user could not recover their family from
 * Drive at all: the one place a family's data actually lives.
 */
const canRestoreFromDrive = computed(
  () => hasPod.value && syncStore.storageProviderType === 'google_drive'
);

/**
 * @param source Where the user said the file is. NEVER inferred: a guess sent a
 *   Drive family into Google's consent screen with no way back to a local file.
 */
/**
 * Guards the whole restore flow, dialog included.
 *
 * ⚠️ THE DELETED `showLoadFileConfirm` REF WAS THE IMPLICIT RE-ENTRANCY GUARD.
 * It was set on click and cleared on confirm, so the confirm button vanished
 * and only one destructive flow could run. With a `confirm()` promise there is
 * nothing on screen to disable: a second click opens a second dialog, and
 * `useConfirm`'s module-level singleton holds ONE `resolve`, so the second call
 * overwrites the first and that click is swallowed for good. Two accepted
 * dialogs then race two loads onto one `pendingEncryptedFile`.
 */
const restoreBusy = ref(false);

async function handleLoadFromFileClick(source: 'google_drive' | 'local') {
  if (restoreBusy.value) return;
  restoreBusy.value = true;
  try {
    await runLoadFromFile(source);
  } finally {
    restoreBusy.value = false;
  }
}

async function runLoadFromFile(source: 'google_drive' | 'local') {
  // ⚠️ REFUSE BEFORE READING ANYTHING. Replacing the family's data while we
  // cannot see which file is the family's would either strand every peer on the
  // old pod or point the family at a backup. Both are worse than not starting.
  if (podBinding.value === 'disconnected') {
    importError.value = t('settings.restoreNeedsConnection');
    console.warn(
      '[SettingsPage] restore refused: the family is configured but no storage provider is ' +
        'installed (cache-only / evicted config). Reconnect storage first.'
    );
    logEvent({
      level: 'warn',
      surface: 'pod-access',
      message: 'restore refused — no storage provider installed',
      context: { action: 'restore-refused', error_code: 'no-provider' },
    });
    return;
  }
  // ONE `confirm()` call, replacing two hand-rolled yellow slabs bound to one
  // shared ref. `ConfirmModal` is globally mounted and already supports the
  // caution tone this needs.
  // ⚠️ ONE PREDICATE, THREE CONSEQUENCES. `hasPod` chooses the title, the body
  // AND `keepCurrentPod` (below), so the sentence a person agrees to and the
  // thing that then happens are one decision, read in one place. The title used
  // to be hard-coded, so a FIRST load was headed "Restore your family's data
  // from a file" above a body saying the picked file BECOMES your data file.
  const ok = await confirm({
    title: hasPod.value ? 'settings.switchDataFile' : 'settings.useAsDataFileTitle',
    message: hasPod.value ? 'settings.switchFileConfirmation' : 'settings.loadFileConfirmation',
    confirmLabel: 'settings.yesLoadFile',
    // ⚠️ `danger` IN EVERY ARM, and the conditional version was the bug. The
    // restore arm was painted `info` on the strength of "Nothing is deleted" —
    // but choosing a file yourself is the `user-file` lineage context, and the
    // policy table maps BOTH `ours-newer` and `conflict` under it to `adopt`:
    // wholesale replacement of this device's document.
    //
    // And it cannot be made conditional correctly, which is why it is not.
    // NOTHING available at confirm time knows which policy arm the load will
    // take — the verdict comes from comparing lineages inside a file that has
    // not been decrypted yet. A variant that is only sometimes honest is worse
    // than one that is always cautious, and every arm of this flow replaces or
    // rewrites the device's document.
    variant: 'danger',
  });
  if (!ok) return;
  await handleLoadFromFileConfirmed(source);
}

/**
 * The Drive arm of the restore picker.
 *
 * ⚠️ IT USES OUR OWN FILE LIST, NOT THE GOOGLE PICKER, and that is a
 * correctness decision rather than a styling one.
 *
 * The Google Picker is a third-party iframe that renders its own modals. When
 * Google rejects the developer key it puts up "There was an error! The API
 * developer key is invalid." — a dialog with no close control of its own, which
 * covered the app until the Picker gave up 10-15 seconds later. It also needs a
 * second credential (`VITE_GOOGLE_API_KEY`) nothing else on this path needs, and
 * it lists whatever its query matches rather than what we know is loadable.
 *
 * `GoogleDriveFilePicker` is the component the SIGN-IN screen already uses for
 * exactly this question: it lists the `.beanpod` files `searchBeanpodFilesGlobal`
 * found, in our own modal, with our own loading and empty states. A non-beanpod
 * file cannot be chosen because it is never listed. Same question, same answer,
 * one implementation.
 */
async function openDriveRestorePicker(): Promise<void> {
  importError.value = null;
  showDriveRestorePicker.value = true;
  isDriveRestoreLoading.value = true;
  try {
    // `silent`: this path now runs on native too (the `!isNative()` gate above is
    // gone), and `requestAccessToken` is the desktop POPUP path, which does not
    // survive a Capacitor WebView. An expired token routes to the reconnect
    // affordance below instead, which uses the redirect flow on native.
    driveRestoreFiles.value = await syncStore.listGoogleDriveFiles({ silent: true });
  } catch (e) {
    showDriveRestorePicker.value = false;
    // ⚠️ `classifyDriveFailure`, NOT `instanceof TokenExpiredError`.
    // `getValidTokenSilent` returns the cached token whenever `isTokenValid()` —
    // a purely LOCAL expiry check — so a grant revoked on another device does
    // not throw `TokenExpiredError` at all. It throws `DriveApiError(401)` from
    // the listing request, which an `instanceof` check misses entirely, landing
    // the one case that most needs a reconnect on the generic "could not list
    // your files". `classifyDriveFailure` already maps both to CONSENT_EXPIRED.
    if (classifyDriveFailure(e) === 'CONSENT_EXPIRED') {
      console.warn('[SettingsPage] Drive restore needs a reconnect', e);
      logEvent({
        level: 'info',
        surface: 'pod-load-failure',
        message: 'drive restore listing needs reconnect',
        context: { action: 'list-needs-reconnect' },
      });
      // `loginHint`: without it `tryReconnectSilently` bails at its
      // `if (!boundEmail) return false` and the beanpod-mirrored token recovery
      // never runs, so the user is pushed to a consent screen we could have
      // avoided. Line ~357 of this file already does this correctly.
      const outcome = await reconnect(syncStore.providerAccountEmail ?? undefined);
      // ⚠️ WEB ONLY NOW. On native `reconnect` awaits the round trip and resolves
      // `reconnected`/`failed`, so a dismissed sheet reaches the failure arm below with a message
      // rather than leaving Settings showing a raw developer string. This arm is the web reload.
      if (outcome === 'redirecting') {
        // ⚠️ NO `clearError()` HERE, unlike the READ ladder below. This path never
        // painted `syncStore.error` — the listing failure surfaces through
        // `importError` — so clearing would destroy an unrelated live
        // save-failure slab and the recovery buttons it hosts.
        logEvent({
          level: 'info',
          surface: 'pod-load-failure',
          message: 'drive restore LISTING reconnect redirected to Google',
          // `list-` prefixed throughout this ladder so a CloudWatch filter can
          // tell "the file LIST needed a reconnect" from "the file READ did".
          context: { action: 'list-reconnect-redirecting' },
        });
        return;
      }
      const reconnected = reconnectSucceeded(outcome);
      if (reconnected) {
        // Re-arm autosync and clear the banner, exactly as this page's own
        // `handleSettingsReconnect` does; a reconnect that leaves the banner up
        // reads as a reconnect that failed.
        await syncStore.handleGoogleReconnected();
      }
      // ⚠️ NO AUTOMATIC RE-LIST. An earlier cut called `openDriveRestorePicker()`
      // again from here, which is a tight infinite loop in the exact case this
      // branch was written for: when the grant is revoked ELSEWHERE the local
      // token still passes `isTokenValid()`, so `tryReconnectSilently` returns
      // true at its first line without acquiring anything, and we come straight
      // back here — one Drive 401 per turn, forever, with the spinner never
      // released. On native it also re-opens the OAuth window each pass and
      // rewrites the PKCE stash, invalidating the consent screen the user is
      // actually looking at.
      //
      // So: tell the user what happened and let THEM press the button again.
      // One click is a small price for a loop that cannot happen.
      logEvent({
        level: reconnected ? 'info' : 'warn',
        surface: 'pod-load-failure',
        message: reconnected ? 'drive restore reconnected' : 'drive restore reconnect failed',
        // The success arm too, so the reconnect success RATE is measurable —
        // an event that only fires on failure cannot give you one.
        context: { action: reconnected ? 'list-reconnect-ok' : 'list-reconnect-failed' },
      });
      if (reconnected) {
        // ⚠️ NOT `importError`. That renders in an Alert Red slab, and Red is
        // reserved for destructive confirmations and hard validation errors, so
        // painting a SUCCESS sentence there says the opposite of what it means.
        showToast('success', t('settings.reconnectedTryAgain'));
        return;
      }
      // `drivePickerAuth`, not `drivePickerFailed`: this flow deliberately never
      // uses the Google Picker (see the header above), and the accurate string
      // already exists and says the actionable thing — reconnect your account.
      importError.value = t('settings.drivePickerAuth');
      return;
    }
    importError.value = t('settings.drivePickerFailed');
    console.warn('[SettingsPage] could not list Drive .beanpod files for restore', e);
    logEvent({
      level: 'warn',
      surface: 'pod-load-failure',
      message: 'restore file list failed',
      context: { action: 'picker-failed', error_code: 'list-failed' },
    });
  } finally {
    isDriveRestoreLoading.value = false;
  }
}

/** The user picked a file from OUR list. Same tail as the local arm. */
async function handleDriveRestoreSelected(payload: {
  fileId: string;
  fileName: string;
}): Promise<void> {
  showDriveRestorePicker.value = false;
  logEvent({
    level: 'info',
    surface: 'pod-lineage',
    message: 'restore started',
    context: { action: 'restore-started', provider_type: 'google_drive' },
  });
  // `silent`: the listing above ran silently because a popup does not survive a
  // Capacitor WebView. Acquiring interactively here would just move the dead end
  // from the list to the tap. `reason: 'auth'` comes back if the token lapsed
  // between listing and choosing, and the arm below routes it to reconnect.
  const result = await syncStore.loadFromGoogleDrive(payload.fileId, payload.fileName, {
    silent: true,
  });

  // `loadFromGoogleDrive` did not produce `'auth'` until 2026-09-09 — the union
  // declared it but nothing returned it — so an earlier cut of this branch was
  // dead code and the token lapse `{ silent: true }` introduces went to the
  // generic import-failed dead end. It now covers both a `TokenExpiredError` and
  // a 401 from a grant revoked on another device.
  if (result.reason === 'auth') {
    showDriveRestorePicker.value = false;
    console.warn('[SettingsPage] restore needs a reconnect before the file can be read');
    logEvent({
      level: 'info',
      surface: 'pod-load-failure',
      message: 'drive restore read needs reconnect',
      context: { action: 'restore-needs-reconnect' },
    });
    const outcome = await reconnect(syncStore.providerAccountEmail ?? undefined);

    // ⚠️ THE REDIRECT ARM USED TO RETURN ABOVE THE `clearError()` BELOW, so it was the ONE path
    // that kept the raw exception string the clear exists to remove — and it emitted nothing.
    // WEB ONLY now: on native `reconnect` awaits the trip, so a dismissed sheet lands on the
    // failure arm with a message instead of on a Settings page showing `DriveApiError:401:…`.
    if (outcome === 'redirecting') {
      syncStore.clearError();
      logEvent({
        level: 'info',
        surface: 'pod-load-failure',
        message: 'drive restore reconnect redirected to Google',
        context: { action: 'reconnect-redirecting' },
      });
      return;
    }

    const reconnected = reconnectSucceeded(outcome);
    if (reconnected) await syncStore.handleGoogleReconnected();
    logEvent({
      level: reconnected ? 'info' : 'warn',
      surface: 'pod-load-failure',
      message: reconnected ? 'drive restore reconnected' : 'drive restore reconnect failed',
      context: { action: reconnected ? 'reconnect-ok' : 'reconnect-failed' },
    });

    if (reconnected) {
      // `loadFromGoogleDrive`'s catch put the raw exception message into
      // `syncStore.error`, which renders as its own amber slab. On THIS arm it is
      // stale — the thing it describes has just been fixed — so leaving it would
      // show a failure and a success at once.
      syncStore.clearError();
      showToast('success', t('settings.reconnectedTryAgain'));
      return;
    }

    // ⚠️ FOUR REVIEW ROUNDS PULLED THIS ARM AROUND. Writing the whole argument
    // down, because each fix looked right and three of them were not.
    //
    //   Round 3: do not clear — the amber slab hosts Reconnect Drive and Force
    //            Save, so clearing it removes the control the copy names.
    //   Round 4: you MUST clear — `syncStore.error` mirrors the service's raw
    //            `lastError`, an untranslated exception string that can carry two
    //            email addresses.
    //   Round 5: clearing still deletes the buttons.
    //   Round 6: writing a TRANSLATED sentence into that slab does not survive.
    //            `syncService.onStateChange` assigns `error.value = lastError` on
    //            every one of `updateState`'s call sites, and the service still
    //            holds the raw string — so the very next save, including the one
    //            Force Save starts from inside that slab, either blanks it
    //            mid-press or repaints the developer string.
    //
    // So the slab is the wrong home for this sentence, full stop. `importError`
    // has its own render site directly beneath the restore buttons — added,
    // per the comment further down this file, precisely BECAUSE a refused file's
    // sentence surfacing in the pod's sync-failure slab beside Force Save was
    // itself a bug. Force Save uploads the in-memory document to Drive, which is
    // the wrong direction for a user mid-restore.
    //
    // The recovery is not lost with the slab: the Restore button that started
    // this flow is still on screen, which is what "try the restore again" means.
    syncStore.clearError();
    importError.value = t('settings.drivePickerAuth');
    return;
  }

  if (result.needsPassword) {
    openDecryptModal();
    return;
  }
  if (result.success) {
    importSuccess.value = true;
    setTimeout(() => {
      importSuccess.value = false;
    }, 3000);
    return;
  }
  // Every remaining arm speaks; nothing returns silently.
  importError.value = result.payloadError
    ? t(result.payloadError.inlineMessageKey)
    : t(result.reason === 'not-found' ? 'settings.restoreFileNotFound' : 'settings.importFailed');
  console.warn(
    `[SettingsPage] restore source could not be read: reason=${result.reason} status=${result.status}`
  );
  logEvent({
    level: 'warn',
    surface: 'pod-lineage',
    message: 'restore failed',
    context: { action: 'restore-failed', error_code: result.reason ?? 'error' },
  });
}

async function handleLoadFromFileConfirmed(source: 'google_drive' | 'local' = 'local') {
  importError.value = null;

  // ⚠️ THE SOURCE IS THE USER'S, NEVER INFERRED. An earlier cut derived it from
  // the provider and the platform, which sent a Drive family into Google's
  // consent screen with no way to say the file was on this device — and, when
  // the family had no provider at all, sent a FIRST LOAD to the Google Picker,
  // a surface this change was never asked to touch. Two buttons, one argument.
  if (source === 'google_drive') {
    await openDriveRestorePicker();
    return;
  }
  const result = await syncStore.loadFromNewFile();

  // Dismissing the OS picker is not a failure and must say nothing.
  if (result.cancelled) return;

  if (result.needsPassword) {
    openDecryptModal();
    return;
  }

  if (result.success) {
    importSuccess.value = true;
    setTimeout(() => {
      importSuccess.value = false;
    }, 3000);
  } else if (result.payloadError) {
    // A file from a newer beanies, or a torn one. This arm did not exist: the
    // person picked a file and nothing happened at all.
    importError.value = t(result.payloadError.inlineMessageKey);
  } else {
    // ⚠️ NEVER `syncStore.error` HERE. It mirrors the service's raw `lastError`,
    // which on this path is an untranslated exception string.
    importError.value = t('settings.importFailed');
  }
}

async function handleDecryptFile(password: string) {
  isProcessingEncryption.value = true;
  encryptionError.value = null;
  // Captured BEFORE the decrypt: the adoption below switches the active family,
  // so afterwards there is nothing left to compare against.
  const familyIdBeforeDecrypt = familyContextStore.activeFamilyId;

  // ⚠️ THE ONE CONFIRMED SITE. Both buttons that reach here go through
  // `handleLoadFromFileClick` → a dialog that says "This will replace all local
  // data with the contents of the selected file". That is what authorises the
  // `user-file` lineage context, and it is passed from here rather than stored,
  // so no other flow can inherit it.
  const result = await syncStore.decryptPendingFile(password, {
    userChoseThisFile: true,
    // ⚠️ RESTORE, NOT MOVE — and only when there is a pod to keep. The same
    // `hasPod` predicate chose the confirmation wording the user just agreed to,
    // so the sentence and the behaviour are one decision. On a first load this
    // is false and the picked file becomes the family's data file, exactly as
    // before.
    keepCurrentPod: hasPod.value,
  });

  isProcessingEncryption.value = false;

  if (result.success) {
    // ⚠️ A FILE FROM ANOTHER FAMILY IS A FAMILY SWITCH, AND THE SESSION HAS TO
    // FOLLOW IT. `decryptPendingFile` adopts the file's family (createFamilyWithId
    // / switchFamily), but `switchFamily` only activates the record — it does not
    // re-bind WHO you are in that family. So `familyStore.currentMember` stayed
    // null while the new roster loaded, and `usePermissions` treats an absent
    // `currentMember` over a LOADED roster as a rejection (deliberately — #80):
    // `isOwner` false, `canManagePod` false, and the app rendered with no sidebar
    // and no Family Data section, as if the person had no rights at all. A reload
    // fixed it because the binding is re-derived on boot.
    //
    // `memberIds` is exactly the answer to "who are you here": the members whose
    // wrapped key this password opened. Its contract says to auto-sign-in ONLY
    // when there is one, which is what `LoadPodView` does; this path ignored it.
    const switchedFamily = familyContextStore.activeFamilyId !== familyIdBeforeDecrypt;
    const unambiguousMemberId =
      result.memberIds && result.memberIds.length === 1 ? result.memberIds[0] : null;
    if (switchedFamily && unambiguousMemberId) {
      const signedIn = await authStore.signIn(unambiguousMemberId, password);
      if (!signedIn.success) {
        // ⚠️ THE MODAL CLOSES, AND THE PENDING FILE IS ALREADY GONE. This used to
        // `return` into a still-open, still-submittable password form over a
        // CONSUMED `pendingEncryptedFile` — so a retry rendered the untranslated
        // "No pending encrypted file" ON TOP of the one instruction that told the
        // person what to do, and closing the modal erased it instead. The load
        // SUCCEEDED; only the session did not, and that is a sign-in, not a
        // decrypt. Say it where it survives.
        console.warn('[SettingsPage] loaded another family but could not bind a member', signedIn);
        finishDecryptWith(t('settings.loadedOtherFamilyNeedsSignIn'));
        return;
      }
    } else if (switchedFamily) {
      // More than one member shares this password (or none was reported), so we
      // cannot say who you are without asking — and guessing would hand someone
      // another member's permissions. Say so rather than render a crippled app.
      finishDecryptWith(t('settings.loadedOtherFamilyNeedsSignIn'));
      return;
    }
    showDecryptFileModal.value = false;
    importSuccess.value = true;
    setTimeout(() => {
      importSuccess.value = false;
    }, 3000);
  } else if (result.payloadError) {
    // A memory limit or a damaged payload, not a wrong password. Re-prompting
    // would loop. Same classification the login and join flows use.
    encryptionError.value = t(result.payloadError.inlineMessageKey);
  } else {
    // ⚠️ PREFER `result.errorKey`. `decryptPendingFile` carries an `UnlockFailedError`'s
    // `messageKey` out on this field precisely so callers can tell the two unlock
    // failures apart, and `syncStore` notes that three callers branch on it. This one did
    // not, so it collapsed both into wording derived from `result.error` — and the
    // `no-candidates` case (nothing in this envelope can open it, so it needs the
    // recovery kit) was reported as a flat "could not decrypt". A family that had the
    // answer was told only that it had failed.
    //
    // `result.error` stays the fallback but is never rendered raw: it is a
    // developer-facing string that can be a bare exception message, and a non-English
    // user would get a wall of English.
    encryptionError.value = t(
      result.errorKey ??
        (result.error === 'Incorrect password'
          ? 'password.decryptionError'
          : 'settings.decryptFailed')
    );
  }
}

/**
 * The file loaded; the SESSION did not settle. Close the decrypt modal and put
 * the message somewhere it will actually be seen.
 *
 * ⚠️ ONE WRITER for both switched-family exits. They used to `return` with an
 * error string into a modal that stays open over a `pendingEncryptedFile` the
 * decrypt already consumed, so the two ways out of that screen were "retry and
 * get told there is no pending file" and "close and lose the instruction". The
 * data is loaded and safe either way — the only outstanding action is a sign-in.
 *
 * ⚠️ A TOAST, NOT ONLY `importError`, AND THAT IS THE WHOLE POINT OF THIS
 * FUNCTION. `importError`'s two render sites live inside the Family Data drawer,
 * which is `v-if="familyDataReachable"` (`canManagePod || recoveryNeeded`) — and
 * both are FALSE in exactly the case that brings us here: no member could be bound,
 * so the roster load rejected the session (`canManagePod` false), and the decrypted
 * file's roster IS loaded (`recoveryNeeded` false, it only covers an empty roster),
 * so the drawer still unmounts underneath us. Writing only there would
 * have relocated the "refusal with no render site" defect this whole change set
 * exists to remove, rather than fixing it. `importError` is still set, because it
 * is the durable carrier on the paths where the section IS still mounted; the
 * toast is the one that always renders.
 */
function finishDecryptWith(message: string) {
  showDecryptFileModal.value = false;
  syncStore.clearPendingEncryptedFile();
  encryptionError.value = null;
  importError.value = message;
  showToast('error', message);
}

function handleDecryptModalClose() {
  showDecryptFileModal.value = false;
  syncStore.clearPendingEncryptedFile();
  encryptionError.value = null;
}

function formatLastSync(timestamp: string | null): string {
  if (!timestamp) return t('settings.lastSyncNever');
  const date = new Date(timestamp);
  return date.toLocaleString();
}

// ── Data Management handlers ─────────────────────────────────────────────────
/**
 * In-flight guards for the two export buttons.
 *
 * Every other delivery call site already has one (`isExportingPdf`,
 * `exportingFormat`, `isSaving`, `isDeleting`); these two did not, and on
 * native the prepare phase is now multi-second. The seam serialises concurrent
 * native deliveries so a double-tap can no longer corrupt one, but queuing two
 * share sheets for one tap-tap is still wrong — so the button says busy.
 */
// The busy flag now lives with the export logic; aliased so the two template
// bindings keep reading the same name.
const { isExporting: isExportingBeanpod, exportEncryptedPod, confirmBackupLanded } = usePodExport();
const {
  busy: isCompacting,
  compact: compactPod,
  progressOpen: compactionProgressOpen,
  progressStep: compactionStep,
  progressPhase: compactionPhase,
  progressStats: compactionStats,
  progressFailure: compactionFailure,
  dismissProgress: dismissCompactionProgress,
  /**
   * The people the completion panel asks the family to go and update.
   *
   * ⚠️ THE ARRAY, NOT THE JOINED STRING. This was `olderVersionNames` — the
   * comma-joined sentence the old toast interpolated — split back apart on
   * `','`, which turned a member called "Nana, Mum's side" into two people. The
   * unsplit array is right here; `usePodHealth` builds the string FROM it.
   *
   * ⚠️ The alias is required, not cosmetic: `olderVersion` is also destructured
   * from `usePodHealth()` a few lines below.
   */
  olderVersion: compactionBehind,
} = usePodCompaction();
const { canCompactPod, compactionIsDue, someoneCannotOpenIt, olderVersion, olderVersionNotice } =
  usePodHealth();
/**
 * Does this family's storage keep the automatic copy beside the pod?
 *
 * Only a provider with a full aux store can (Drive today); a local-file or
 * native family gets the manual export gate alone. The note has to say which,
 * or a family consents to a one-way migration on a guarantee the code did not
 * give them.
 */
const podKeepsSiblingCopy = computed(() => {
  // ⚠️ READ THE REACTIVE REF FIRST. `syncService.getProvider()` is plain module
  // state, so a computed over it alone has NO dependency: Vue evaluates it once
  // and never again. Moving a family Drive → local left the note still
  // promising a copy beside the pod that a local provider cannot write — the
  // family consenting to a one-way migration on a guarantee the code had
  // stopped giving. `storageProviderType` changes on every provider swap.
  // Read into a value the result actually depends on, rather than `void`-ing
  // it: a bare expression statement reads as dead code, and a terser build with
  // `pure_getters` would drop it and silently freeze this computed again.
  const providerType = syncStore.storageProviderType;
  const provider = syncService.getProvider();
  return !!providerType && !!provider && !!getAuxStore(provider);
});
const isExportingJson = ref(false);

async function handleManualExport() {
  // The body moved to `usePodExport` so the compaction flow shares this exact
  // gate rather than a second copy of it.
  await exportEncryptedPod();
}

async function handleManualImport() {
  importError.value = null;
  importSuccess.value = false;
  const result = await syncStore.manualImport();
  if (result.cancelled) return;
  if (result.success) {
    importSuccess.value = true;
    setTimeout(() => {
      importSuccess.value = false;
    }, 3000);
  } else {
    // The store's `error` is a developer string for logs; the page renders a
    // key, with the classified failure first.
    importError.value = result.payloadError
      ? t(result.payloadError.inlineMessageKey)
      : result.needsPassword
        ? t('settings.importNeedsPassword')
        : t('settings.importFailed');
  }
}

/**
 * Build the readable-JSON export. Pure — no I/O, no delivery — so it is unit
 * testable without a DOM and so the delivery policy lives in exactly one place.
 */
function buildReadableExportJson(): { json: string; filename: string } {
  // Derived from `COLLECTION_NAMES`, never hand-listed — the same rule
  // `dataBridge.ts` states for the same reason. The hand-written list this
  // replaces held 10 of 29 collections, so the cookbook, medications,
  // allergies, milestones, photos, lists and emergency contacts were all
  // missing. That was survivable while this was merely "Export as JSON"; it is
  // not survivable now the same function is the backup that authorises
  // deleting the family. `COLLECTION_NAME_SEED` is `Record<CollectionName, 0>`,
  // so a new collection is exported the moment it exists or the build fails.
  const data: Record<string, unknown> = {};
  for (const key of COLLECTION_NAMES) {
    data[key] = projectionList(key);
  }
  data.settings = getProjectionSettings();

  const date = new Date().toISOString().split('T')[0];
  return {
    json: JSON.stringify(data, null, 2),
    filename: `beanies-export-${date}.json`,
  };
}

/**
 * Deliver the readable-JSON export. Returns whether a file actually landed, so
 * the delete-family gate can refuse to destroy anything when it did not.
 */
async function exportReadableJson(opts?: {
  errorUi?: 'toast' | 'caller';
  critical?: boolean;
}): Promise<boolean> {
  const { json, filename } = buildReadableExportJson();
  const result = await deliverFile({
    blob: new Blob([json], { type: 'application/json' }),
    filename,
    mimeType: 'application/json',
    title: t('settings.exportAsJson'),
    kind: 'readable-json',
    // A save, not a share — see the note in `handleManualExport`. It also keeps
    // the delete-family gate off `navigator.share`, which needs transient
    // activation that a large `JSON.stringify` can outlive.
    preferDownload: true,
    errorUi: opts?.errorUi,
    critical: opts?.critical,
  });
  return result.delivered;
}

/**
 * Template handler. MUST take zero parameters — it is bound directly to
 * `@click`, so any parameter would receive a `PointerEvent`.
 */
function handleExportAsJson(): void {
  // `void` with no catch was an unhandled rejection waiting to happen:
  // `JSON.stringify` throws `RangeError` on a very large family, and
  // `deliverFile` touches the translation store on its failure branch. Either
  // one left the button doing nothing, with no toast and nothing reported —
  // which is precisely the class of silent failure this work exists to close.
  // Its twin, `handleManualExport`, has always been wrapped.
  if (isExportingJson.value) return;
  isExportingJson.value = true;
  exportReadableJson()
    .catch((e: unknown) => {
      showToast('error', t('fileDelivery.failed'), t('fileDelivery.failedHelp'), {
        surface: 'file-delivery',
        error: e,
        context: { action: 'delivery-failed', kind: 'readable-json', stage: 'source' },
      });
    })
    .finally(() => {
      isExportingJson.value = false;
    });
}

async function handleClearData() {
  // #80: a fresh PIN before wiping. Also the first error handling this destructive action
  // has ever had — any throw previously left the confirm panel open with no message and
  // no reload, i.e. a silent failure sitting directly on "delete everything".
  // Gated only when a step-up is actually possible. This is the recovery escape hatch:
  // people reach for it when the pod is broken, which is the same state where there may
  // be no resolved member or no credential to prove with. Failing closed here would trap
  // them. Low stakes anyway — this clears LOCAL data; the .beanpod on Drive survives.
  if (canStepUp() && !(await requireReauth())) return;
  // C6: "save first", then ask before deleting anything that could not be saved. This
  // used to delete the cache with no save at all, so a pending or failed autosave went
  // with it. Never throws; an unmeasurable answer reads as at-risk, and the confirm lets
  // the person discard, so the escape hatch above is never trapped.
  const unsaved = await authStore.measureUnsavedWork({ save: true, scope: 'active' });
  if (!(await confirmDiscardUnsavedWork(unsaved, 'clear-data'))) return;
  // null = no active family, so no cache to delete (not "kept").
  let cacheDeleted: boolean | null = null;
  try {
    // The same teardown-and-force-save the sign-out tiers open with (C6).
    await authStore.teardownForLocalClear();
    await settingsStore.clearCachedFamilyKey();
    await settingsStore.setTrustedDevice(false);
    // Re-arm the trust question (setTrustedDevice marks it answered): the next person to
    // sign in on this wiped device must be asked (2026-09-23, "always ask").
    await settingsStore.resetTrustedDevicePrompt();
    const familyId = useFamilyContextStore().activeFamilyId;
    if (familyId) {
      cacheDeleted = (await deleteFamilyDatabase(familyId)).deleted;
    }
    // The reload below keeps sessionStorage, so the queued-save marker would outlive the
    // copy it describes and report unsaved work on a device that holds none.
    syncStore.endQueuedSaveSession();
  } catch (e) {
    showToast('error', t('settings.clearDataFailed'));
    reportError({
      surface: 'settings-clear-data',
      message: 'clear all data failed',
      error: e,
      severity: 'error',
      context: { action: 'clear_data_failed' },
    });
    return;
  }
  showClearConfirm.value = false;
  // Another tab or window still held the cache (#100). The reload below is what
  // restores a working app, and it would wipe any toast, so the outcome is shown
  // in an awaited alert first. `requireReauth()` has resolved, so the one-resolve
  // `useConfirm` singleton is free.
  if (cacheDeleted === false) {
    emitCacheKept('clear-data');
    await showAlert({ title: 'auth.cacheKeptTitle', message: 'auth.cacheKept' });
  }
  window.location.reload();
}

function resetDeleteFamilyState() {
  deleteConfirmText.value = '';
  wantExport.value = false;
  wantDeleteDrive.value = false;
  isDeleting.value = false;
  exitReason.value = null;
}

/**
 * Open the delete drawer and count it: `exit-survey shown` here and `answered` just before the
 * reason is sent give the drawer's abandonment rate. Only this explicit open logs; the
 * export-failure reopens set `showDeleteFamilyConfirm` directly (one `shown` per intent).
 */
function openDeleteFamilyConfirm() {
  showDeleteFamilyConfirm.value = true;
  logEvent({
    level: 'info',
    surface: 'exit-survey',
    message: 'shown',
    context: { action: 'shown' },
  });
}

/**
 * The registry options carrying the exit reason, logging `exit-survey answered` as it goes.
 * Called exactly once per deletion, at whichever `removeFamily` call runs (the two arms are
 * exclusive), so `answered` means the reason was actually sent: every cancel and the
 * export-failure reopens return before any arm, and the retry taps again. Only the id reaches
 * the firehose; the free text goes to Slack alone.
 *
 * A null reason here is unreachable through the UI (the Delete button is gated on it). If it
 * happens anyway the deletion proceeds with no reason, which the Lambda tolerates: a survey
 * never blocks a deletion, and a reason is never invented for the Slack line.
 */
function exitReasonOpts(reason: ExitReason | null): { reason?: ExitReason } {
  if (!reason) {
    reportError({
      surface: 'exit-survey',
      severity: 'warning',
      message: 'delete tapped with no exit reason; sending none',
    });
    return {};
  }
  logEvent({
    level: 'info',
    surface: 'exit-survey',
    message: 'answered',
    context: { action: 'answered', detail: reason.id, kind: reason.text ? 'with-text' : 'no-text' },
  });
  return { reason };
}

function handleDeleteFamilyConfirmClose() {
  showDeleteFamilyConfirm.value = false;
  resetDeleteFamilyState();
}

/**
 * Prove identity, then destroy the family.
 *
 * ⚠️ A HARD GATE, deliberately unlike its neighbour `handleClearData`, which guards on
 * `canStepUp()`. That one is the RECOVERY escape hatch: it clears LOCAL data, the
 * `.beanpod` on Drive survives, and people reach for it precisely when the pod is broken
 * and a credential may be unresolvable — so failing closed there would trap them. This
 * destroys the Drive file, the registry row and every member's copy. `useReauth`'s own
 * docblock reserves the `canStepUp()` skip for recovery paths and keeps the irreversible
 * actions hard-gated; this is one of those. A member with no credential at all reaches
 * `ReauthChallenge`'s no-credential state and is told to set a PIN, which is the correct
 * outcome for an action that cannot be undone.
 *
 * WHAT THIS REPLACED, so it is not reintroduced: a bespoke `PasswordModal` that verified
 * by calling `tryUnwrapFamilyKey(envelope, password)`. That was broken both ways. A PIN is
 * never an envelope wrap (`authStore.ts` — 10⁶ offline guesses), so for a PIN-led family
 * `wrappedKeys` is empty, `tryUnwrapFamilyKey` threw `no-candidates` for EVERY input, and
 * delete-family was unreachable. And the check sat behind `if (envelope)` with no `else`,
 * so a null envelope skipped it entirely and any non-empty string deleted the family. The
 * entered secret was only ever an identity check and was discarded, so nothing downstream
 * lost anything by moving to the canonical gate.
 */
async function handleDeleteFamilyClick() {
  const familyId = familyContextStore.activeFamilyId;
  if (!familyId) return;
  // Re-entrancy guard. The gate is `await`ed while the button stays on screen, and
  // `requireReauth` refuses a second concurrent call by resolving false — which would
  // land here as an ordinary refusal and file a spurious `cancelled` against the step-up
  // gate's outcome telemetry. Disabling the button is the honest fix: a deletion IS in
  // flight from the moment we start asking who you are.
  if (isDeleting.value) return;
  isDeleting.value = true;

  if (
    !(await requireReauth({
      titleKey: 'settings.deleteFamily',
      reasonKey: 'settings.deleteFamilyAuthDesc',
    }))
  ) {
    // Not an error: a cancel, a wrong PIN run out of attempts, or no credential at all.
    // `useReauth` records the outcome and explains itself on screen, so the only thing
    // owed here is releasing the button and leaving the confirm modal exactly as it was.
    isDeleting.value = false;
    return;
  }

  // Unsaved work is never deleted silently (audit C6): measure after one bounded save and
  // ask by name before anything is removed.
  if (
    !(await confirmDiscardUnsavedWork(
      await authStore.measureUnsavedWork({ save: true, scope: 'active' }),
      'delete-family'
    ))
  ) {
    isDeleting.value = false;
    return;
  }

  // Snapshot past the gates: the drawer closes below, and the reason sent must be the one the
  // person confirmed with, whatever happens to the ref while the deletion runs.
  const reason = exitReason.value;
  showDeleteFamilyConfirm.value = false;

  try {
    // 1. Export if requested — and REFUSE to delete anything if it did not
    //    actually produce a file. This step was previously fire-and-forget, so
    //    on native (where delivery was a guaranteed no-op) a user could tick
    //    "export my data first", receive nothing, and lose everything.
    //    `delivered` is false for a CANCELLED share too, which is deliberate:
    //    dismissing the sheet means no backup exists either.
    if (wantExport.value) {
      const exported = await exportReadableJson({ errorUi: 'caller', critical: true });
      if (!exported) {
        showToast(
          'error',
          t('settings.deleteFamilyExportFailed'),
          t('settings.deleteFamilyExportFailedHelp'),
          // `exportReadableJson` already fired the single critical report;
          // reporting again here would be two incidents for one failure.
          { silent: true }
        );
        // Deliberately NOT `resetDeleteFamilyState()`: that unticks "export my
        // data first", and the toast above tells the user to retry the export
        // or untick it themselves. Someone following that advice would have
        // found the box already cleared, confirmed again, and lost everything
        // with no gate and no backup. Only the typed confirmation is cleared
        // (`exitReason` survives too, for the same cause).
        deleteConfirmText.value = '';
        isDeleting.value = false;
        showDeleteFamilyConfirm.value = true;
        return;
      }

      // ⚠️ On native, `delivered` is NOT proof the file was saved, and it
      // cannot be made into proof. `SharePlugin.java:59` resolves the call
      // unless the chooser returned RESULT_CANCELED *and* `stopped` is false —
      // and `handleOnStop()` sets `stopped` the moment the chosen app comes to
      // the foreground. So picking Gmail and then discarding the draft resolves
      // exactly like saving to Files does. The OS simply does not tell us.
      //
      // Since the very next lines are irreversible, the only honest gate is a
      // human one: ask. On web the anchor download is deterministic
      // (`preferDownload` above keeps it off `navigator.share`), so there is
      // nothing to ask about and the flow is unchanged.
      if (
        !(await confirmBackupLanded({
          message: 'settings.deleteFamilyExportCheckMsg',
          variant: 'danger',
        }))
      ) {
        deleteConfirmText.value = '';
        isDeleting.value = false;
        showDeleteFamilyConfirm.value = true;
        return;
      }
    }

    // Did we actually DELETE the pod file? The registry row is that file's
    // canonical pointer, so the row may only go when the file provably has.
    //
    // ⚠️ DEFAULTS FALSE AND IS SET IN EXACTLY ONE PLACE: after `deleteFile`
    // returns. Two earlier cuts inferred it instead, and both inferences were
    // wrong in a way that deletes the row while the pod is alive:
    //   - `wantDeleteDrive` (intent) — a delete that 403s left the file up.
    //   - `isGoogleDriveConnected` (session state) — false in the cache-only /
    //     evicted-config state, so a family that simply had no provider
    //     installed this session had its row removed with the pod untouched.
    // And a genuine LOCAL family's `.beanpod` also survives, because
    // `deleteLocalFamily` clears file handles and cannot delete a file on disk.
    //
    // The asymmetry is deliberate. A surviving row is an ops nuisance and is
    // recoverable; a row deleted under a live pod is recreated by the next
    // device to write and stamps THAT member as owner, permanently. So when we
    // cannot prove the file is gone, the row stays and we say so.
    let podFileDeleted = false;

    // Everything the user ASKED to be removed that we cannot say was removed.
    // Distinct from what merely SURVIVES — see `keptByChoice` below. The farewell
    // asserted "deleted from all systems" unconditionally, including on paths
    // that deliberately keep the row, and the firehose said nothing at all, so a
    // report of "my file is still there" could not be triaged without the device.
    const kept: string[] = [];

    /**
     * The user KEPT their family data file — the default, since the Drive-delete
     * checkbox is opt-in and is never rendered at all for a local-file family.
     *
     * ⚠️ A THIRD STATE, because the farewell has now been wrong in both other
     * directions. Claiming "deleted from all systems" is false here: the pod and
     * its registry row both survive. Claiming "not everything could be removed"
     * is alarming and also false: nothing failed, this is what they chose.
     */
    let keptByChoice = false;

    // 2. Delete Drive file if requested
    if (wantDeleteDrive.value) {
      // ⚠️ THE SAFETY COPY GOES FIRST. `deleteAux` resolves the copy's folder by
      // reading the POD'S OWN `parents`, so deleting the pod first makes that
      // lookup 404 and the copy silently survives — a family who asked for
      // erasure keeping a complete, key-openable second copy of everything in
      // Drive. Ordering is the whole fix.
      try {
        const provider = syncService.getProvider();
        const aux = provider ? getAuxStore(provider) : null;
        if (aux && provider) await aux.delete(safetyCopyName(provider.getDisplayName()));
      } catch (e) {
        // Never silent: this is a privacy outcome, not a convenience.
        reportError({
          surface: 'pod-compaction',
          // ⚠️ `critical`, not `warning`. A family that ticked "delete the
          // encrypted .beanpod" and kept a complete, key-openable copy in Drive
          // is data at risk by any reading — and the farewell screen then tells
          // them it is gone. `warning` reaches the firehose and pages nobody.
          severity: 'critical',
          message: 'safety copy survived a family deletion',
          error: e,
          context: { action: 'delete-family', error_code: 'safety-copy-delete-failed' },
        });
        // ⚠️ AND IT MUST REACH THE FAREWELL. This arm's own comment already said
        // "the farewell screen then tells them it is gone" — which stayed true
        // through the three-message rewrite, because reporting `critical` is not
        // the same as telling the person in front of the screen.
        kept.push('safety-copy');
      }
      try {
        const config = await getProviderConfig(familyId);
        if (config?.type === 'google_drive' && config.driveFileId) {
          const token = await getValidToken();
          await deleteFile(token, config.driveFileId);
          // The ONLY place this is set. The delete returned, so the file is gone.
          podFileDeleted = true;
        }
        // ⚠️ NO `else` ARM SETTING THE FLAG. An earlier cut set it here on the
        // reasoning that a missing binding means no file is bound.
        // `getProviderConfig` never throws — it catches an IndexedDB read
        // failure, falls back to the localStorage mirror, and returns null when
        // that is absent too (private window, cleared site data, iOS storage
        // eviction). So "no config" is usually "we cannot read the config", not
        // "there is no file", and treating it as the latter removed the row with
        // the pod untouched.
        //
        // But SILENCE here was not correct, and that is the part this fixes. The
        // user asked for erasure; on this branch their encrypted pod is still in
        // Drive and the farewell used to tell them otherwise, with nothing in
        // CloudWatch to find it by. Keeping the row is the decision; saying so is
        // the obligation.
        else {
          logEvent({
            level: 'warn',
            surface: 'pod-access',
            message: 'pod file kept during a family deletion — no readable Drive binding',
            context: {
              action: 'delete-family',
              error_code: config ? 'provider-not-drive' : 'provider-config-unreadable',
            },
          });
        }
      } catch (e) {
        // Same class as the safety copy above, and it was console-only while
        // its neighbour reported. The user is about to be told their data is
        // gone; if the file survived, someone has to be able to find out.
        reportError({
          surface: 'pod-access',
          severity: 'critical',
          message: 'the pod file survived a family deletion',
          error: e,
          context: { action: 'delete-family', error_code: 'pod-delete-failed' },
        });
      }
      // The user ASKED for the pod to go and we cannot say that it did.
      if (!podFileDeleted) kept.push('pod-file');
    }

    // 3. Remove the SHARED registry row — ONLY when the pod file is going too.
    //
    //    ⚠️ GATED ON `podFileDeleted` — see its declaration above for the two
    //    inferences that were tried first and the reason neither is safe.
    //
    //    The
    //    registry row is the family's canonical pointer AT A LIVE FILE. If the
    //    user keeps the `.beanpod` (the default: the checkbox is opt-in and is
    //    not even rendered for a local-file family), the family still exists and
    //    other members' devices are still bound to it. Deleting the row then is
    //    the SAME defect this change removed from `deleteLocalFamily`: the next
    //    member device to write recreates the row, and the Lambda's write-once
    //    owner fields stamp whoever wrote first as the owner. Ungated, the
    //    default path here reintroduced it at a new caller.
    //
    //    Ordering: before the auth teardown, so the row goes while the session
    //    that decided to remove it is still the one making the request. (The
    //    endpoint authorises with a build-time API key, not a session, so this
    //    is intent, not a hard requirement — an earlier version of this comment
    //    claimed otherwise.)
    //
    //    Surfaced at `critical`, matching both sibling arms above: below
    //    `critical` nothing pages and nothing renders, and the user is about to
    //    be told their family is gone from everywhere.
    if (podFileDeleted) {
      // The signed-in member, so the server can tell an owner-initiated deletion
      // from any other. It only warns today; the rate of that warn is what
      // decides when it may start refusing.
      const registryRemoved = await removeFamily(
        familyId,
        authStore.currentUser?.memberId ?? null,
        exitReasonOpts(reason)
      );
      if (!registryRemoved) {
        kept.push('registry-row');
        reportError({
          surface: 'registry',
          severity: 'critical',
          message: 'the registry row survived a family deletion',
          context: { action: 'delete-family', error_code: 'registry-delete-failed' },
        });
      }
    } else {
      // ⚠️ COUNTED, BUT NOT REPORTED AS A FAILURE, and the distinction is the
      // whole point. This is the DEFAULT path: the Drive checkbox is opt-in and
      // for a local-file family is never even rendered, so an ordinary Delete
      // Family reaches here. The user chose to keep their family data file, and
      // the row is that file's pointer — so nothing went wrong and there is
      // nothing for them to do.
      //
      // An earlier cut pushed this into `kept`, which meant every ordinary
      // deletion ended with "Not everything could be removed for you — get in
      // touch", at the single most trust-sensitive moment in the app, for a
      // state the user had asked for. And `warn` on the default path is the
      // opposite of a usable alerting signal.
      // Only when the file survives BY CHOICE. If the user asked for the Drive
      // delete and it did not happen, `kept` already carries `pod-file` and this
      // is a failure, not a preference — `keptByChoice` would otherwise make the
      // two indistinguishable in both the copy and the firehose.
      keptByChoice = !wantDeleteDrive.value;
      logEvent({
        level: 'info',
        surface: 'registry',
        message: 'registry row kept during a family deletion — the pod file survives',
        context: { action: 'delete-family', error_code: 'registry-kept-file-survives' },
      });
      // Tell the registry the family left this device with its file kept, so the departure
      // is announced server-side. The Lambda writes NOTHING in this mode (no tombstone, row
      // and pointer untouched). Its result changes neither `kept` nor `keptByChoice`: nothing
      // the person asked for depends on it, and a refused or failed notice is already logged
      // by `removeFamily` (warn, `detail: 'keep-file'`; it never throws, and it is bounded
      // inside, so a stalled connection cannot hold the deletion on a notice nothing depends on).
      await removeFamily(familyId, authStore.currentUser?.memberId ?? null, {
        keepFile: true,
        ...exitReasonOpts(reason),
      });
    }

    // 4. Delete local family (IndexedDB, passkeys, file handles, local registry).
    //    Its failure also has to reach the farewell — see step 2's arms.
    //    The boolean matters: `familyContextStore.deleteLocalFamily` catches every
    //    throw and returns false, so discarding it let a failed IndexedDB or
    //    passkey teardown sail through to the farewell screen with the members,
    //    the passkeys and the cached family key still on the device.
    const local = await familyContextStore.deleteLocalFamily(familyId);
    if (!local || !local.deleted) {
      // ⚠️ INTO `kept` TOO. Every one of the three farewell messages opens with
      // "Your family has been removed from this device" — which is exactly the
      // sentence this failure falsifies. Paging the team is not the same as
      // telling the person reading the screen.
      //
      // Two different failures (#100): `null` = the local teardown threw (critical:
      // members, passkeys and the cached key may still be here); `deleted: false` =
      // everything else went, but another tab still held the encrypted cache.
      kept.push('local-data');
      reportError({
        surface: 'pod-access',
        severity: local ? 'warning' : 'critical',
        message: 'local family data survived a family deletion',
        context: {
          action: 'delete-family',
          error_code: local ? 'cache-kept-other-tabs' : 'local-delete-failed',
        },
      });
      if (local) emitCacheKept('delete-family');
    }

    // 5. Auth teardown. Its `cacheDeleted` is deliberately not read: step 4 already
    //    deleted (or queued) this family's cache and recorded the outcome once.
    await authStore.signOutAndClearData();

    // 6. Track deletion — BEFORE the store reset, not after. `resetAllAppStores`
    // calls `clearDemoSession()`, which sets `isDemoSession` false, so a call
    // placed after it sails straight past `track()`'s demo guard: an App Store
    // or Play reviewer exercising Delete Family in the demo pod would emit a
    // real `family_deleted` into the production property.
    track('family_deleted');

    // 7. Reset all Pinia stores
    resetAllAppStores();

    // 7. Farewell
    // ⚠️ DO NOT SAY "deleted from all systems" WHEN IT WAS NOT. The unconditional
    // message was false on every path that keeps the row — which is the default
    // one — and false again whenever the Drive delete could not run. A farewell
    // that lies about a deletion is the worst place in the app to be wrong, and
    // it left the user with nothing to act on.
    if (kept.length) {
      logEvent({
        level: 'warn',
        surface: 'registry',
        message: 'family deletion could not remove everything it was asked to',
        // `error_code` carries WHICH, structured and queryable — never
        // interpolated into `message` (CLAUDE.md § Observability rule 4).
        // `count` carries the breadth; `error_code` names the FIRST survivor so
        // an exact-match filter still finds it. A joined string made
        // `error_code = "pod-file"` miss every combined case.
        context: {
          action: 'delete-family',
          error_code: kept[0] ?? 'unknown',
          count: kept.length,
        },
      });
    }
    // Three outcomes, three sentences. `kept` (something asked for did not
    // happen) outranks `keptByChoice` (the user kept their file), which outranks
    // the absolute claim — which is now only made when it is actually true.
    await showAlert({
      title: 'settings.deleteFamilyFarewellTitle',
      message: kept.length
        ? 'settings.deleteFamilyFarewellPartialMsg'
        : keptByChoice
          ? 'settings.deleteFamilyFarewellKeptFileMsg'
          : 'settings.deleteFamilyFarewellMsg',
      // A goodbye is the one dialog in Settings that is purely emotional — nothing is being
      // decided, the work is already done — so it gets the mascot rather than an icon tile.
      // `family_hugging` is this app's warm-family medallion (onboarding, announcements, share,
      // export), which reads as the farewell hug the copy describes. NOT `covering_eyes`, which
      // the theme skill reserves for privacy and encryption; borrowing it here would blunt that
      // meaning everywhere it is doing real work.
      mascotSrc: '/brand/beanies_family_hugging_transparent_512x512.png',
    });

    // 7. Redirect
    router.replace('/welcome');
  } catch (e) {
    // A deletion that dies half-way must not present as a button that simply
    // stopped: the family may now be in a partial state and the user needs to
    // know to go and look.
    console.error('[deleteFamily] Deletion failed:', e);
    showToast('error', t('settings.deleteFamilyFailed'), t('settings.deleteFamilyFailedHelp'), {
      surface: 'delete-family',
      error: e,
      context: { action: 'delete_family_failed' },
      critical: true,
    });
    isDeleting.value = false;
  }
}
</script>

<template>
  <div class="space-y-6">
    <!-- ── Profile Header ──────────────────────────────────────────────── -->
    <ProfileHeader />

    <!-- ── Your beanies Plan (#95): above the quick-settings grid, where a paying family looks
         first (greg, 2026-10-01). Hosted builds with the flag on; never a self-host. -->
    <PlanCard v-if="showPlanCard" />

    <!-- ── Settings Card Grid ──────────────────────────────────────────── -->
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <!-- Your Account first — most common self-serve action (password,
           passkeys, sign-out). Moved out of "Security & Privacy" so the
           change-password path is discoverable in two clicks. -->
      <SettingsCard
        icon="👤"
        :title="t('settings.card.account')"
        :description="t('settings.card.accountDesc')"
        icon-bg="var(--tint-orange-8)"
        @click="showAccount = true"
      />
      <SettingsCard
        icon="🎨"
        :title="t('settings.card.appearance')"
        :description="t('settings.card.appearanceDesc')"
        icon-bg="var(--tint-slate-05)"
        @click="showAppearance = true"
      />
      <SettingsCard
        icon="💱"
        :title="t('settings.card.currency')"
        :description="t('settings.card.currencyDesc')"
        icon-bg="var(--tint-silk-20)"
        @click="showCurrency = true"
      />
      <SettingsCard
        icon="🌍"
        :title="t('settings.card.countryHolidays')"
        :description="t('settings.card.countryHolidaysDesc')"
        icon-bg="var(--tint-silk-20)"
        @click="showCountryHolidays = true"
      />
      <SettingsCard
        icon="📅"
        :title="t('settings.card.calendarSync')"
        :description="calendarsDescription"
        icon-bg="var(--tint-silk-20)"
        @click="showCalendarSync = true"
      />
      <SettingsCard
        v-if="aiAvailable"
        :title="t('settings.card.ai')"
        :description="t('settings.card.aiDesc')"
        data-testid="settings-card-magic-beans"
        @click="showAi = true"
      >
        <template #icon>
          <span
            class="from-primary-500 to-terracotta-400 flex h-full w-full items-center justify-center rounded-[14px] bg-gradient-to-br text-white"
            aria-hidden="true"
            >✨</span
          >
        </template>
      </SettingsCard>
      <SettingsCard
        v-if="canManagePod"
        icon="📤"
        :title="t('settings.card.dataManagement')"
        :description="t('settings.card.dataManagementDesc')"
        icon-bg="var(--tint-slate-05)"
        @click="showDataManagement = true"
      />
      <SettingsCard
        v-if="familyDataReachable"
        icon="💾"
        :title="t('settings.card.familyData')"
        :description="t('settings.card.familyDataDesc')"
        icon-bg="var(--tint-silk-20)"
        @click="showFamilyData = true"
      />
      <SettingsCard
        icon="👨‍👩‍👧"
        :title="t('settings.card.familyMembers')"
        :description="t('settings.card.familyMembersDesc')"
        icon-bg="var(--tint-orange-8)"
        @click="router.push('/family')"
      />
      <SettingsCard
        icon="🔒"
        :title="t('settings.card.security')"
        :description="t('settings.card.securityDesc')"
        icon-bg="var(--tint-orange-8)"
        @click="showSecurity = true"
      />
      <SettingsCard
        :title="t('settings.card.reminders')"
        :description="t('settings.card.remindersDesc')"
        icon-bg="var(--tint-orange-8)"
        icon-color="var(--heritage-orange)"
        @click="showReminders = true"
      >
        <template #icon><BeanieBellIcon :size="24" /></template>
      </SettingsCard>
    </div>

    <!-- ── Install App Banner ──────────────────────────────────────────── -->
    <div
      v-if="canInstall || isInstalled"
      class="dark:bg-surface-raised flex items-center justify-between rounded-3xl bg-white p-5 shadow-[var(--card-shadow)]"
    >
      <div>
        <p class="font-outfit dark:text-ink text-sm font-bold text-slate-700">
          {{ t('settings.installApp') }}
        </p>
        <p class="dark:text-ink-faint text-xs text-slate-400">
          {{ isInstalled ? t('settings.appInstalled') : t('settings.installAppDesc') }}
        </p>
      </div>
      <BaseButton
        v-if="canInstall && !isInstalled"
        variant="primary"
        size="sm"
        @click="installApp()"
      >
        {{ t('settings.installAppButton') }}
      </BaseButton>
      <span
        v-else-if="isInstalled"
        class="dark:text-success-lift inline-flex items-center rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-800 dark:bg-green-900/30"
      >
        &#x2713;
      </span>
    </div>

    <!-- ── Beanie Wall: a feature with its own settings drawer, so it sits with the cards,
         above the quick toggles. -->
    <WallSetupCard v-if="showWallCard" />
    <!-- ── Quick Toggles ───────────────────────────────────────────────── -->
    <div>
      <p
        class="font-outfit dark:text-ink-faint mb-4 text-xs font-bold tracking-[0.1em] text-[var(--deep-slate)]/35 uppercase"
      >
        {{ t('settings.quickToggles') }}
      </p>
      <div
        class="dark:bg-surface-raised rounded-[var(--sq)] bg-white px-6 shadow-[0_2px_12px_rgba(44,62,80,0.04)]"
      >
        <SettingToggleRow
          divider
          :title="t('settings.darkMode')"
          :hint="t('settings.darkModeDescription')"
          :model-value="settingsStore.theme === 'dark'"
          @update:model-value="settingsStore.setTheme($event ? 'dark' : 'light')"
        />
        <SettingToggleRow
          divider
          testid="beanie-mode-toggle"
          :title="t('settings.beanieMode')"
          :hint="t('settings.beanieModeDescription')"
          :model-value="settingsStore.beanieMode"
          :disabled="!translationStore.isEnglish"
          @update:model-value="settingsStore.setBeanieMode($event)"
        >
          <p
            v-if="!translationStore.isEnglish"
            class="dark:text-terracotta-lift text-xs text-amber-600"
          >
            {{ t('settings.beanieModeDisabled') }}
          </p>
        </SettingToggleRow>
        <SettingToggleRow
          divider
          testid="sound-toggle"
          :title="t('settings.soundEffects')"
          :hint="t('settings.soundEffectsDescription')"
          :model-value="settingsStore.soundEnabled"
          @update:model-value="settingsStore.setSoundEnabled($event)"
        />
        <!-- (#133) The "ask before reading photos" consent toggle now lives in the
             flag-gated beanies AI settings card (AiSettings.vue), consolidating the
             whole AI surface in one place. -->
        <!-- Daily Tips — one bell entry per day; mute keeps existing tips
             readable, just stops new ones (see TipBody/useBeanTips). -->
        <SettingToggleRow
          divider
          testid="daily-tips-toggle"
          :title="t('settings.dailyTips')"
          :hint="t('settings.dailyTipsDescription')"
          :model-value="beanTips.tipsEnabled.value"
          @update:model-value="(v) => (v ? beanTips.enableTips() : beanTips.muteAllTips())"
        />
        <!-- #45: periodic feedback prompt. ON = prompt enabled (maps to feedbackOptOut = !v).
             The store toasts + reverts on failure, so the handler can swallow. -->
        <SettingToggleRow
          divider
          testid="feedback-prompt-toggle"
          :title="t('feedback.settings.toggleLabel')"
          :hint="t('feedback.settings.toggleHint')"
          :model-value="!settingsStore.feedbackOptOut"
          @update:model-value="(v) => settingsStore.setFeedbackOptOut(!v).catch(() => {})"
        />
        <!-- Store review: a plain action row (same typography as SettingToggleRow). -->
        <button
          type="button"
          data-testid="store-review-row"
          class="flex w-full items-center justify-between gap-3 py-3.5 text-left"
          @click="openStoreReview('settings')"
        >
          <span>
            <span
              class="font-outfit dark:text-ink block text-sm font-semibold text-[var(--deep-slate)]"
            >
              {{ t('storeReview.title') }}
            </span>
            <span class="dark:text-ink-faint text-secondary-400 block text-xs leading-snug">
              {{ t('storeReview.reason') }}
            </span>
          </span>
          <span
            class="font-outfit text-primary-500 dark:text-accent-lift flex-shrink-0 text-sm font-semibold"
          >
            {{ t('storeReview.rate') }}
          </span>
        </button>
      </div>
    </div>

    <!-- ── The Beanie Lab (per-device opt-in to experimental features) ──────
         Quiet + collapsed by default; currently houses no features (magic beans and
         Google Calendar graduated to ordinary cards). Mount-gated on
         hasAnyLabFeature so the section disappears (no empty header/glyph/toggle)
         when zero Lab features are available — the Lab stays conceptually
         permanent, this is just a display-time emptiness guard (#35). -->
    <BeanieLabSection v-if="hasAnyLabFeature" />

    <!-- ── Feature Flags (dev-only, owner/admin) ───────────────────────────
         DevFlagsCard is undefined in prod (DEV-gated dynamic import above), so
         this renders nothing and ships no flag-editing code to users. -->

    <component :is="DevFlagsCard" v-if="DevFlagsCard && (isOwner || canManagePod)" />

    <!-- ── Discord CTA ─────────────────────────────────────────────────────
         Deliberately NOT a settings card: joining a community is an invitation,
         not a preference to configure, and a card gave it the same weight as
         "Currency & Rates".

         Sky Silk panel rather than an orange banner — Silk is the brand's calm/
         welcome colour, so the invitation reads warm instead of shouty, and the
         Deep Slate copy sits on it at full contrast. (The first attempt put
         white text on a gradient fading to `var(--terracotta)`, a token that
         does not exist — it resolved to transparent and the text vanished into
         the page. Colour here comes from real tokens only.)

         Orange is reserved for the one action pill, per the CIG. The whole panel
         is a single <button> so there's one tab stop and one accessible name;
         the pill is presentational. -->
    <button
      type="button"
      class="group dark:bg-surface-raised relative w-full cursor-pointer overflow-hidden rounded-[var(--sq)] bg-[var(--tint-silk-20)] p-5 text-left ring-1 ring-[var(--deep-slate)]/5 transition-all duration-200 hover:-translate-y-px hover:shadow-[0_6px_24px_rgba(44,62,80,0.08)] focus-visible:ring-2 focus-visible:ring-[var(--heritage-orange)] focus-visible:outline-none motion-reduce:transform-none motion-reduce:transition-none dark:ring-white/5"
      @click="openDiscord('settings')"
    >
      <!-- A line of beanies, already holding hands — the community you're being
           invited into. Decorative, low-contrast, and behind the copy. -->
      <img
        src="/brand/beanies_celebrating_line_transparent_560x225.png"
        alt=""
        aria-hidden="true"
        class="pointer-events-none absolute -right-6 -bottom-3 h-24 w-auto opacity-15 select-none dark:opacity-10"
      />
      <div class="relative flex items-center gap-4">
        <span
          class="flex h-11 w-11 flex-none items-center justify-center rounded-[14px] bg-white/70 text-xl shadow-[0_1px_4px_rgba(44,62,80,0.06)] dark:bg-white/10"
          aria-hidden="true"
          >💬</span
        >
        <span class="min-w-0 flex-1">
          <span
            class="font-outfit dark:text-ink block text-sm font-bold text-[var(--deep-slate)]"
            >{{ t('settings.discordCta') }}</span
          >
          <span class="dark:text-ink-soft mt-0.5 block text-xs text-[var(--deep-slate)]/55">{{
            t('settings.discordCtaDesc')
          }}</span>
        </span>
        <span
          class="font-outfit flex-none rounded-[14px] bg-[var(--heritage-orange)] px-4 py-2.5 text-xs font-bold text-white shadow-[0_2px_8px_rgba(241,93,34,0.25)] transition-transform group-hover:scale-[1.03] motion-reduce:transform-none"
          >{{ t('settings.discordCtaAction') }}</span
        >
      </div>
    </button>

    <!-- ── About Footer ────────────────────────────────────────────────── -->
    <div class="dark:text-ink-faint px-2 pb-4 text-center text-xs text-slate-400">
      <p>
        <span class="opacity-60">🫘</span>
        <strong class="dark:text-ink-soft text-slate-500">{{ t('settings.appName') }}</strong>
        · {{ fullVersionLabel }}
      </p>
      <p class="mt-1"><span class="opacity-60">🔒</span> {{ t('settings.privacyNote') }}</p>
      <p class="mt-1">
        <span class="opacity-60">{{ deploymentBadge.icon }}</span>
        {{ t(deploymentBadge.labelKey) }}
        <a
          v-if="deploymentBadge.docsUrl"
          :href="deploymentBadge.docsUrl"
          target="_blank"
          rel="noopener"
          class="ml-1 underline-offset-2 hover:underline"
          >{{ t('selfHost.learnMore') }}</a
        >
      </p>
    </div>

    <!-- ══════════════════════════════════════════════════════════════════ -->
    <!-- ── MODALS ────────────────────────────────────────────────────── -->
    <!-- ══════════════════════════════════════════════════════════════════ -->

    <!-- ── Reminders drawer (#55) — device-scoped OS notification prefs ─── -->
    <RemindersSettings :open="showReminders" @close="showReminders = false" />

    <!-- ── Magic beans drawer — mount-gated on aiAvailable (a reader flag is alive). -->
    <AiSettings v-if="aiAvailable" :open="showAi" @close="showAi = false" />
    <!-- ── Calendars drawer (official) — always mounted; the googleCalendarSync flag
         (kill-switch) only hides its Google rows, independent of the Lab. -->
    <CalendarSyncSettings :open="showCalendarSync" @close="showCalendarSync = false" />

    <!-- ── Exchange Rates Warning Modal ─────────────────────────────────── -->
    <BaseModal :open="showRatesWarning" size="sm" layer="overlay" @close="showRatesWarning = false">
      <div class="p-5">
        <div class="mb-3 flex items-center gap-2">
          <svg
            class="h-5 w-5 flex-shrink-0 text-amber-500"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z"
            />
          </svg>
          <h3 class="font-outfit dark:text-ink text-base font-bold text-gray-900">
            {{ t('settings.baseCurrency') }}
          </h3>
        </div>
        <p class="dark:text-ink-soft mb-4 text-sm leading-relaxed text-gray-600">
          {{ t('settings.noRatesWarning') }}
        </p>
        <div
          v-if="ratesFetchError"
          class="dark:text-danger-lift mb-3 rounded-lg bg-red-50 p-2 text-xs text-red-700 dark:bg-red-900/20"
        >
          {{ ratesFetchError }}
        </div>
        <div class="flex gap-2">
          <BaseButton
            class="flex-1"
            size="sm"
            :loading="isFetchingRates"
            @click="handleFetchAndSwitch"
          >
            {{ t('settings.fetchRatesNow') }}
          </BaseButton>
          <BaseButton
            variant="ghost"
            size="sm"
            class="flex-1"
            :disabled="isFetchingRates"
            @click="handleSwitchWithoutRates"
          >
            {{ t('settings.switchAnyway') }}
          </BaseButton>
        </div>
      </div>
    </BaseModal>

    <!-- ── Appearance Modal ────────────────────────────────────────────── -->
    <BeanieFormModal
      variant="drawer"
      :open="showAppearance"
      :title="t('settings.card.appearance')"
      icon="🎨"
      icon-bg="var(--tint-slate-05)"
      works-when-read-only
      :save-label="t('action.close')"
      @close="showAppearance = false"
      @save="showAppearance = false"
    >
      <BaseSelect
        :model-value="settingsStore.theme"
        :options="themeOptions"
        :label="t('settings.theme')"
        :hint="t('settings.themeHint')"
        @update:model-value="updateTheme"
      />

      <BaseSelect
        :model-value="settingsStore.textSize"
        :options="textSizeOptions"
        :label="t('settings.textSize')"
        :hint="t('settings.textSizeHint')"
        @update:model-value="updateTextSize"
      />

      <BaseSelect
        v-if="isMobile"
        :model-value="monthGridPrefs.values.value.phoneDensity"
        :options="phoneDensityOptions"
        :label="t('settings.phoneMonthDensity')"
        :hint="t('settings.phoneMonthDensityHint')"
        @update:model-value="updatePhoneDensity"
      />

      <BaseSelect
        :model-value="String(settingsStore.weekStartDay)"
        :options="[
          { value: '1', label: t('settings.weekStart.monday') },
          { value: '0', label: t('settings.weekStart.sunday') },
        ]"
        :label="t('settings.weekStart')"
        :hint="t('settings.weekStartHint')"
        :disabled="!canManagePod"
        @update:model-value="updateWeekStartDay"
      />
      <!-- Week-start is family-shared config (unlike theme/text-size above) — admins only. -->
      <SettingsAdminOnlyNotice v-if="!canManagePod" />
    </BeanieFormModal>

    <!-- ── Currency & Rates Modal ──────────────────────────────────────── -->
    <BeanieFormModal
      variant="drawer"
      :open="showCurrency"
      :title="t('settings.card.currency')"
      icon="💱"
      icon-bg="var(--tint-silk-20)"
      size="wide"
      works-when-read-only
      :save-label="t('action.close')"
      @close="showCurrency = false"
      @save="showCurrency = false"
    >
      <SettingsAdminOnlyNotice v-if="!canManagePod" class="mb-1" />

      <BaseSelect
        :model-value="settingsStore.baseCurrency"
        :options="currencyOptions"
        :label="t('settings.baseCurrency')"
        :hint="t('settings.baseCurrencyHint')"
        :disabled="!canManagePod"
        @update:model-value="updateCurrency"
      />

      <!-- Preferred Currencies -->
      <div>
        <label class="dark:text-ink-soft mb-1 block text-sm font-medium text-gray-700">
          {{ t('settings.preferredCurrencies') }}
        </label>
        <p class="dark:text-ink-soft mb-2 text-xs text-gray-500">
          {{ t('settings.preferredCurrenciesHint') }}
        </p>

        <!-- Selected currency chips -->
        <div v-if="preferredCount > 0" class="mb-3 flex flex-wrap gap-1.5">
          <span
            v-for="code in settingsStore.preferredCurrencies"
            :key="code"
            class="font-outfit inline-flex items-center gap-1.5 rounded-full border-2 border-[#F15D22] bg-[rgba(241,93,34,0.08)] px-3 py-1.5 text-xs font-semibold text-[#F15D22] dark:bg-[rgba(241,93,34,0.15)]"
          >
            <span class="text-sm leading-none">{{ getCurrencyInfo(code)?.symbol }}</span>
            {{ code }}
            <button
              type="button"
              :disabled="!canManagePod"
              class="ml-0.5 cursor-pointer opacity-60 transition-opacity hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-40"
              @click="togglePreferredCurrency(code)"
            >
              &times;
            </button>
          </span>
        </div>

        <!-- Search to add — admins only (read-only members still see the chips above) -->
        <div v-if="canManagePod && preferredCount < 4" class="relative">
          <input
            v-model="currencySearch"
            type="text"
            class="font-outfit dark:border-line-strong dark:bg-surface-overlay dark:text-ink dark:placeholder-ink-faint w-full rounded-xl border border-gray-200 bg-white py-2 pr-3 pl-9 text-base text-gray-700 placeholder-gray-400 transition-colors outline-none focus:border-[#F15D22]/40 focus:ring-2 focus:ring-[#F15D22]/10"
            :placeholder="t('settings.searchCurrencies')"
          />
          <svg
            class="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            stroke-width="2"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>

          <!-- Search results dropdown -->
          <div
            v-if="currencySearch.trim().length > 0 && searchResults.length > 0"
            class="dark:border-line-strong dark:bg-surface-overlay absolute top-full left-0 z-10 mt-1.5 max-h-[200px] w-full overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg"
          >
            <button
              v-for="curr in searchResults"
              :key="curr.code"
              type="button"
              class="font-outfit dark:hover:bg-surface-hover flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors hover:bg-[rgba(241,93,34,0.04)]"
              @click="
                togglePreferredCurrency(curr.code);
                currencySearch = '';
              "
            >
              <span
                class="dark:bg-surface-hover flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-gray-100 text-base"
              >
                {{ curr.symbol }}
              </span>
              <div>
                <span class="dark:text-ink font-semibold text-gray-800">{{ curr.code }}</span>
                <span class="dark:text-ink-soft ml-1.5 text-gray-400">{{ curr.name }}</span>
              </div>
            </button>
          </div>

          <!-- No results -->
          <div
            v-if="currencySearch.trim().length > 0 && searchResults.length === 0"
            class="dark:border-line-strong dark:bg-surface-overlay absolute top-full left-0 z-10 mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-4 text-center shadow-lg"
          >
            <p class="dark:text-ink-faint text-xs text-gray-400">{{ t('empty.noResults') }}</p>
          </div>
        </div>

        <!-- Selection count -->
        <p class="dark:text-ink-faint mt-2 text-xs text-gray-400">
          {{ t('settings.preferredSelectedCount').replace('{count}', String(preferredCount)) }}
        </p>
      </div>

      <!-- Exchange Rates (inline, no BaseCard wrapper) -->
      <div class="dark:border-line border-t border-gray-200 pt-4">
        <ExchangeRateSettings :standalone="false" :read-only="!canManagePod" />
      </div>
    </BeanieFormModal>

    <!-- ── Region & Holidays Modal ─────────────────────────────────────── -->
    <RegionHolidaysDrawer :open="showCountryHolidays" @close="showCountryHolidays = false" />

    <!-- ── Your Account Modal ─────────────────────────────────────────────
         The "this is me" surface: password, passkeys, sign-out lives.
         Separated from Security & Privacy (which is system-level: encryption,
         device trust) so the change-password path is two clicks deep.
    ────────────────────────────────────────────────────────────────────── -->
    <BeanieFormModal
      v-if="authStore.isAuthenticated"
      variant="drawer"
      :open="showAccount"
      :title="t('settings.accountModal.title')"
      icon="👤"
      icon-bg="var(--tint-orange-8)"
      size="wide"
      works-when-read-only
      :save-label="t('action.close')"
      @close="showAccount = false"
      @save="showAccount = false"
    >
      <ChangePasswordSettings />
      <PinSettings class="mt-4" />
      <PasskeySettings class="mt-4" />
    </BeanieFormModal>

    <!-- ── Security & Recovery Modal ─────────────────────────────────────
         Family/device-level protection: device trust, the family recovery
         kit + passphrase, and the emergency Google disconnect. Personal
         sign-in methods (password/PIN/biometric) live in Account & Sign-In
         above — "who am I" vs "how is this family and device protected".
    ────────────────────────────────────────────────────────────────────── -->
    <BeanieFormModal
      v-if="authStore.isAuthenticated"
      variant="drawer"
      :open="showSecurity"
      :title="t('settings.card.security')"
      icon="🔒"
      icon-bg="var(--tint-orange-8)"
      size="wide"
      works-when-read-only
      :save-label="t('action.close')"
      @close="showSecurity = false"
      @save="showSecurity = false"
    >
      <!-- Trusted device toggle -->
      <div
        class="dark:border-line flex items-center justify-between rounded-lg border border-gray-200 p-4"
      >
        <div>
          <p class="dark:text-ink font-medium text-gray-900">
            {{ t('trust.settingsLabel') }}
          </p>
          <p class="dark:text-ink-soft text-sm text-gray-500">
            {{ t('trust.settingsDesc') }}
          </p>
        </div>
        <ToggleSwitch
          :model-value="settingsStore.isTrustedDevice"
          @update:model-value="authStore.setDeviceTrust($event, 'settings')"
        />
      </div>

      <RecoverySettings class="mt-4" />
      <MagicLinkCard class="mt-4" />
      <GoogleDisconnectCard class="mt-4" />
    </BeanieFormModal>

    <!-- ── Family Data Modal ───────────────────────────────────────────── -->
    <BeanieFormModal
      v-if="familyDataReachable"
      variant="drawer"
      :open="showFamilyData"
      :title="t('settings.familyDataOptions')"
      icon="💾"
      icon-bg="var(--tint-silk-20)"
      size="wide"
      works-when-read-only
      :save-label="t('action.close')"
      @close="closeFamilyData"
      @save="closeFamilyData"
    >
      <p class="dark:text-ink-soft text-sm text-gray-500">
        {{ t('settings.familyDataDescription') }}
      </p>

      <!-- Modern browsers with File System Access API -->
      <div v-if="syncStore.supportsAutoSync">
        <!-- Not configured state -->
        <div v-if="!syncStore.isConfigured" class="py-6 text-center">
          <img
            src="/brand/beanies_covering_eyes_transparent_512x512.png"
            alt=""
            class="mx-auto mb-4 h-12 w-12"
          />

          <!-- Reconnecting: a lost data-file connection is being re-established
               silently from the registry (never flash the "save your data" copy). -->
          <template v-if="syncStore.reconnecting">
            <p class="dark:text-ink mb-2 font-medium text-gray-900">
              {{ t('settings.dataReconnecting') }}
            </p>
            <p class="dark:text-ink-soft mb-4 text-sm text-gray-500">
              {{ t('settings.dataReconnectingDesc') }}
            </p>
          </template>

          <template v-else>
            <p class="dark:text-ink mb-2 font-medium text-gray-900">
              {{ t('settings.saveDataToFile') }}
            </p>
            <p class="dark:text-ink-soft mb-4 text-sm text-gray-500">
              {{ t('settings.createOrLoadDataFile') }}
            </p>
            <div class="flex flex-col gap-3">
              <!-- Established owner whose Drive connection was lost: reconnect +
                   reload their existing pod (NOT the dead resume-setup button). -->
              <BaseButton v-if="authStore.podCreated" @click="handleDriveReconnect">
                {{ t('settings.reconnectAndReload') }}
              </BaseButton>
              <BaseButton v-else @click="handleResumeSetup">
                {{ t('settings.resumeSetup') }}
              </BaseButton>
              <BaseButton variant="secondary" @click="handleLoadFromFileClick('local')">
                {{ t('settings.loadExistingDataFile') }}
              </BaseButton>
            </div>
          </template>
        </div>

        <!-- Configured state -->
        <div v-else class="space-y-4">
          <div
            v-if="syncStore.needsPermission"
            class="rounded-lg bg-yellow-50 p-4 dark:bg-yellow-900/20"
          >
            <p class="dark:text-terracotta-lift mb-3 text-sm text-yellow-800">
              {{ t('settings.grantPermissionPrompt') }}
            </p>
            <BaseButton variant="primary" @click="handleRequestPermission">
              {{ t('settings.grantPermission') }}
            </BaseButton>
          </div>

          <!-- Management: never for a recovery-only viewer (#85). `familyDataReachable`
               lets anyone in while the pod is degraded, so this branch re-checks the role
               rather than trusting the status alone. -->
          <div v-else-if="canManagePod">
            <!-- My Family's Data -->
            <div
              class="dark:border-line flex items-center justify-between border-b border-gray-200 py-3"
            >
              <div class="min-w-0 flex-1">
                <p class="dark:text-ink font-medium text-gray-900">
                  {{ t('settings.myFamilyData') }}
                </p>
                <CloudProviderBadge
                  :provider-type="syncStore.storageProviderType"
                  :file-name="syncStore.fileName"
                  :account-email="syncStore.sessionAccountEmail ?? syncStore.providerAccountEmail"
                  size="md"
                />
                <p
                  v-if="syncStore.isGoogleDriveConnected"
                  class="dark:text-ink-faint mt-0.5 text-xs text-gray-400"
                >
                  {{ t('googleDrive.savedTo') }}
                </p>
              </div>
              <div class="flex items-center gap-2">
                <span
                  class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
                  :class="{
                    'dark:text-success-lift bg-green-100 text-green-800 dark:bg-green-900/30':
                      syncStore.syncStatus === 'ready',
                    'bg-sky-silk-100 text-secondary-500 dark:bg-primary-900/30 dark:text-accent-lift':
                      syncStore.syncStatus === 'syncing',
                    'dark:text-danger-lift bg-red-100 text-red-800 dark:bg-red-900/30':
                      syncStore.syncStatus === 'error',
                  }"
                >
                  {{
                    syncStore.syncStatus === 'syncing'
                      ? t('settings.saving')
                      : syncStore.syncStatus === 'error'
                        ? t('settings.error')
                        : t('settings.saved')
                  }}
                </span>
              </div>
            </div>

            <!-- Google Drive info -->
            <div
              v-if="syncStore.isGoogleDriveConnected"
              class="dark:border-line flex items-center justify-between border-b border-gray-200 py-3"
            >
              <p class="dark:text-ink-soft text-sm text-gray-500">
                {{ t('googleDrive.fileLocation') }}
              </p>
              <a
                :href="
                  syncStore.driveFolderId
                    ? `https://drive.google.com/drive/folders/${syncStore.driveFolderId}`
                    : 'https://drive.google.com'
                "
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
              >
                {{ t('googleDrive.openInDrive') }}
                <svg class="h-3 w-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                  />
                </svg>
              </a>
            </div>

            <!-- Signed-in Google account + switch -->
            <div
              v-if="
                syncStore.isGoogleDriveConnected &&
                (syncStore.sessionAccountEmail ?? syncStore.providerAccountEmail)
              "
              class="dark:border-line flex items-center justify-between border-b border-gray-200 py-3"
            >
              <div class="min-w-0 flex-1">
                <p class="dark:text-ink-soft text-sm text-gray-500">
                  {{ t('settings.familyData.signedInAs') }}
                </p>
                <p class="dark:text-ink truncate text-sm font-medium text-gray-900">
                  {{ syncStore.sessionAccountEmail ?? syncStore.providerAccountEmail }}
                </p>
              </div>
              <BaseButton
                variant="secondary"
                size="sm"
                :loading="isSwitchingAccount"
                @click="handleSwitchGoogleAccount"
              >
                {{ t('settings.familyData.switchAccount') }}
              </BaseButton>
            </div>

            <!-- Last Saved -->
            <div
              class="dark:border-line flex items-center justify-between border-b border-gray-200 py-3"
            >
              <div>
                <p class="dark:text-ink font-medium text-gray-900">
                  {{ t('settings.lastSaved') }}
                </p>
                <p class="dark:text-ink-soft text-sm text-gray-500">
                  {{ formatLastSync(syncStore.lastSync) }}
                </p>
              </div>
            </div>

            <!-- Move storage (owner only; "Move to Google Drive" is hidden on
                 iOS / PWAs where the OAuth would hit the fragile popup path) -->
            <div
              v-if="
                isOwner && !(syncStore.storageProviderType === 'local' && isRedirectAuthBrowser)
              "
              class="dark:border-line flex items-center justify-between border-b border-gray-200 py-3"
            >
              <div>
                <p class="dark:text-ink font-medium text-gray-900">
                  {{
                    syncStore.storageProviderType === 'local'
                      ? t('settings.familyData.migrate.moveToGoogleDrive')
                      : t('settings.familyData.migrate.moveToLocalFile')
                  }}
                </p>
                <p class="dark:text-ink-soft text-sm text-gray-500">
                  {{
                    syncStore.storageProviderType === 'local'
                      ? t('settings.familyData.migrate.moveToGoogleDriveDesc')
                      : t('settings.familyData.migrate.moveToLocalFileDesc')
                  }}
                </p>
              </div>
              <BaseButton
                variant="secondary"
                size="sm"
                :loading="syncStore.isMigratingStorage"
                @click="handleMigrateStorage"
              >
                {{ t('action.move') }}
              </BaseButton>
            </div>

            <!-- Load another file -->
            <div class="flex items-center justify-between py-3">
              <div>
                <p class="dark:text-ink font-medium text-gray-900">
                  {{ t('settings.loadAnotherDataFile') }}
                </p>
                <p class="dark:text-ink-soft text-sm text-gray-500">
                  {{ t('settings.switchDataFile') }}
                </p>
              </div>
              <!-- ⚠️ THE SOURCE IS CHOSEN, NEVER GUESSED. One "Browse" button that
                   picked the source itself sent a Drive family straight into the
                   Google consent screen with no way to say "actually, the file
                   is on this device" — and when the Picker then failed, the copy
                   told them to choose a local file through a control that did
                   not exist. Two buttons, both always available on a Drive
                   family. A local family keeps the single local button, because
                   there is no second place its data could be. -->
              <div class="flex flex-wrap justify-end gap-2">
                <BaseButton
                  v-if="canRestoreFromDrive"
                  variant="secondary"
                  size="sm"
                  :loading="syncStore.isSyncing || restoreBusy"
                  :disabled="restoreBusy"
                  @click="handleLoadFromFileClick('google_drive')"
                >
                  {{ t('settings.browseDrive') }}
                </BaseButton>
                <BaseButton
                  variant="secondary"
                  size="sm"
                  :loading="syncStore.isSyncing || restoreBusy"
                  :disabled="restoreBusy"
                  @click="handleLoadFromFileClick('local')"
                >
                  {{ canRestoreFromDrive ? t('settings.browseDevice') : t('settings.browse') }}
                </BaseButton>
              </div>
            </div>

            <!-- Our own .beanpod chooser (the sign-in screen's component), not
                 the Google Picker: it lists only files this app can actually
                 load, in our own modal, with a close control that works. -->
            <GoogleDriveFilePicker
              :open="showDriveRestorePicker"
              :files="driveRestoreFiles"
              :is-loading="isDriveRestoreLoading"
              @close="showDriveRestorePicker = false"
              @select="handleDriveRestoreSelected"
              @refresh="openDriveRestorePicker"
            />

            <!-- Error display. ⚠️ A BUILD THE PROXY REFUSED (APP_TOO_OLD, R1) IS ITS OWN STATE:
                 the raw proxy text and a Reconnect (whose code exchange is refused the same way)
                 gave way to the pod-access banner's own translated message and update action, and
                 a reconnect that met the refusal lands here too once the store raises it. -->
            <div
              v-if="syncStore.error || syncStore.appUpdateRequired"
              class="mt-4 rounded-lg bg-amber-50 p-3 dark:bg-amber-900/20"
            >
              <p class="dark:text-terracotta-lift text-sm text-amber-800">
                {{
                  syncStore.appUpdateRequired
                    ? t(POD_ACCESS_ERRORS.APP_TOO_OLD.messageKey)
                    : syncStore.error
                }}
              </p>
              <div v-if="syncStore.appUpdateRequired" class="mt-2 flex gap-2">
                <BaseButton variant="primary" size="sm" @click="runAppUpdateAction()">
                  {{ t('podAccess.recovery.updateApp') }}
                </BaseButton>
              </div>
              <div v-else class="mt-2 flex gap-2">
                <BaseButton
                  v-if="syncStore.isGoogleDriveConnected"
                  variant="primary"
                  size="sm"
                  :loading="isReconnecting"
                  @click="handleSettingsReconnect"
                >
                  {{ t('settings.reconnectDrive') }}
                </BaseButton>
                <BaseButton variant="secondary" size="sm" @click="handleForceSave">
                  {{ t('settings.forceSave') }}
                </BaseButton>
              </div>
              <p
                v-if="reconnectError && !syncStore.appUpdateRequired"
                class="dark:text-terracotta-lift mt-2 text-xs text-amber-700"
              >
                {{ t('googleDrive.reconnectFailed') }}: {{ reconnectError }}
              </p>
            </div>

            <!-- Cache persist warning -->
            <div
              v-if="syncStore.cachePersistFailed"
              class="mt-2 rounded-lg bg-amber-50 p-3 dark:bg-amber-900/20"
            >
              <p class="dark:text-terracotta-lift text-sm text-amber-700">
                {{ t(CACHE_WARNING_BY_CAUSE[syncStore.cachePersistCause]) }}
              </p>
            </div>

            <!-- Success message -->
            <div v-if="importSuccess" class="mt-4 rounded-lg bg-green-50 p-3 dark:bg-green-900/20">
              <p class="dark:text-success-lift text-sm text-green-600">
                {{ t('settings.dataLoadedSuccess') }}
              </p>
            </div>

            <!-- Family key status -->
            <div class="dark:border-line mt-4 border-t border-gray-200 pt-4">
              <div class="flex items-center gap-3">
                <div
                  class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-[14px] bg-green-100 dark:bg-green-900/30"
                >
                  <BeanieIcon name="lock" size="md" class="dark:text-success-lift text-green-600" />
                </div>
                <div>
                  <p class="dark:text-ink font-medium text-gray-900">
                    {{ t('settings.familyKeyStatus') }}
                    <span
                      class="dark:text-success-lift ml-2 inline-flex items-center rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-800 dark:bg-green-900/30"
                    >
                      {{ t('settings.familyKeyActive') }}
                    </span>
                  </p>
                  <p class="dark:text-ink-soft text-sm text-gray-500">
                    {{ t('settings.familyKeyDescription') }}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
        <!-- ⚠️ ONE SITE, COVERING BOTH SUB-STATES. The two buttons that reach
             `handleLoadFromFileConfirmed` live in different sibling divs, and
             the not-configured one has no slab of any kind — which is the state
             a locked-out person is in. `importError` had exactly one render
             site, inside a `v-else` that can never render, so a refused file
             said nothing here at all and the sentence surfaced instead in the
             pod's sync-failure slab, beside a Force Save button. Two copies of
             this markup would work and would be the same duplication that
             produced the bug. -->
        <div v-if="importError" class="mt-4 rounded-lg bg-red-50 p-3 dark:bg-red-900/20">
          <p class="dark:text-danger-lift text-sm text-red-600">{{ importError }}</p>
        </div>
      </div>

      <!-- Fallback for older browsers -->
      <div v-else class="space-y-4">
        <p class="dark:text-ink-soft mb-4 text-sm text-gray-500">
          {{ t('settings.noAutoSyncWarning') }}
        </p>
        <div
          class="dark:border-line flex items-center justify-between border-b border-gray-200 py-3"
        >
          <div>
            <p class="dark:text-ink font-medium text-gray-900">
              {{ t('settings.downloadYourData') }}
            </p>
            <p class="dark:text-ink-soft text-sm text-gray-500">
              {{ t('settings.downloadDataDescription') }}
            </p>
          </div>
          <BaseButton
            variant="secondary"
            size="sm"
            :disabled="isExportingBeanpod"
            @click="handleManualExport"
          >
            {{ t('action.download') }}
          </BaseButton>
        </div>
        <div class="flex items-center justify-between py-3">
          <div>
            <p class="dark:text-ink font-medium text-gray-900">
              {{ t('settings.loadDataFile') }}
            </p>
            <p class="dark:text-ink-soft text-sm text-gray-500">
              {{ t('settings.loadDataFileDescription') }}
            </p>
          </div>
          <BaseButton variant="secondary" size="sm" @click="handleManualImport">
            {{ t('action.load') }}
          </BaseButton>
        </div>

        <div v-if="importError" class="rounded-lg bg-red-50 p-3 dark:bg-red-900/20">
          <p class="dark:text-danger-lift text-sm text-red-600">{{ importError }}</p>
        </div>
        <div v-if="importSuccess" class="rounded-lg bg-green-50 p-3 dark:bg-green-900/20">
          <p class="dark:text-success-lift text-sm text-green-600">
            {{ t('settings.dataLoadedSuccess') }}
          </p>
        </div>
      </div>

      <!-- ── Pod Ownership ───────────────────────────────────────────────
           Owner-only. Rare action (once-per-pod-lifetime), so it lives
           inside Family Data rather than getting its own Settings tile.
           Members never see this section at all. -->
      <div v-if="isOwner" class="dark:border-line mt-6 border-t border-gray-200 pt-4">
        <h3 class="font-outfit dark:text-ink mb-3 text-base font-semibold text-gray-900">
          👑 {{ t('settings.podOwnershipSection') }}
        </h3>
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="dark:text-ink-soft text-xs text-gray-500">
              {{ t('settings.currentOwner') }}
            </p>
            <p class="dark:text-ink truncate font-medium text-gray-900">
              {{ currentOwnerName ?? '—' }}
            </p>
            <p class="dark:text-ink-soft mt-1 text-xs text-gray-500">
              {{ t('settings.transferOwnershipDesc') }}
            </p>
          </div>
          <BaseButton
            variant="secondary"
            size="sm"
            class="flex-shrink-0"
            @click="showTransferOwnership = true"
          >
            {{ t('settings.transferOwnershipAction') }}
          </BaseButton>
        </div>
      </div>

      <!-- ── Compact the family file (pod compaction) ────────────────────
           Owner-only, dev-flagged, and its OWN section — not a row beside
           Transfer Ownership, where a one-way, family-wide migration read as a
           tidy-up next to a link that restarts onboarding.

           The long "why does this record exist at all" explanation sits behind
           the existing `?` badge (`InfoHintBadge`, as on Reminders and Todos),
           because the headline here is that compacting is SAFE. What the person
           must actually DO stays outside the popover, in the standing notice.

           Heritage Orange for that notice, never Alert Red — nothing is being
           destroyed at this point. Red belongs to the final confirm, which
           legitimately is destructive. -->
      <div
        v-if="isFlagEnabled('podCompaction') && canCompactPod"
        class="dark:border-line mt-6 border-t border-gray-200 pt-4"
      >
        <h3
          class="font-outfit dark:text-ink mb-1 flex items-center gap-1.5 text-base font-semibold text-gray-900"
        >
          {{ t('settings.compactSection') }}
          <InfoHintBadge
            :items="[
              t('compaction.why.record'),
              t('compaction.why.settled'),
              t('compaction.why.older'),
              t('compaction.why.devices'),
            ]"
          />
        </h3>
        <p class="dark:text-ink-soft mb-3 text-xs text-gray-500">
          {{ t('settings.compactSectionDesc') }}
        </p>

        <!-- The DUE note: the only thing in this section that ever says "yes,
             now". Everything else describes a capability; this says the file has
             actually grown enough to matter, or that a device has already failed
             to open it — a real failure outranking the size heuristic. Sky Silk,
             not Heritage Orange: it is information, not a caution. -->
        <div
          v-if="compactionIsDue"
          class="dark:border-silk-lift/40 dark:bg-silk-lift/10 mb-3 rounded-xl border border-sky-200 bg-sky-50 p-3"
        >
          <!-- ⚠️ `ink-soft`, matching the caution below. `ink` made the merely
               informational note LOUDER on dark (10.70) than the one warning
               that unsynced work is at stake (7.70) — the hierarchy inverted. -->
          <p class="dark:text-ink-soft text-xs leading-relaxed text-sky-900">
            {{
              someoneCannotOpenIt
                ? t('compaction.dueBecauseFailed')
                : t('compaction.dueBecauseLarge')
            }}
          </p>
        </div>

        <!-- ONE caution slab, two messages, never both. While the soak gate is
             unsatisfied the answer to "why can't I" outranks the advice for
             when you can — and stacking two orange slabs would bury the one
             that matters. Naming who beanies is waiting on HERE, rather than in
             a toast after the button is pressed, is the point: nobody should
             have to attempt a one-way family-wide migration to discover they
             cannot do it yet.

             The `v-else` is the standing caution. Stage 3's rebase now replays
             an offline device's work onto the compacted file, so the common
             case is silent — but a rebase that cannot run safely still falls
             back to the block, and then that device is asked to give its
             changes up. The notice describes the fallback, because that is the
             case a human has to act on. -->
        <div
          class="dark:border-accent-lift/40 dark:bg-accent-lift/10 mb-3 flex gap-2 rounded-xl border border-orange-200 bg-orange-50 p-3"
        >
          <BeanieIcon
            name="exclamation-circle"
            class="text-primary-500 dark:text-accent-lift mt-0.5 h-4 w-4 flex-shrink-0"
            aria-hidden="true"
          />
          <p
            v-if="olderVersion.length"
            class="dark:text-ink-soft text-xs leading-relaxed text-orange-900"
          >
            {{ olderVersionNotice }}
          </p>
          <p v-else class="dark:text-ink-soft text-xs leading-relaxed text-orange-900">
            {{ t('compaction.bringDevicesOnline') }}
          </p>
        </div>

        <BaseButton
          variant="primary"
          size="sm"
          :disabled="isCompacting"
          data-testid="compact-pod"
          @click="compactPod"
        >
          {{ t('settings.compactPod') }}
        </BaseButton>
        <p class="dark:text-ink-faint mt-2 text-xs text-gray-500">
          {{
            t(podKeepsSiblingCopy ? 'compaction.safetyCopyNote' : 'compaction.safetyCopyNoteManual')
          }}
        </p>
      </div>

      <!-- ── Restart Onboarding ──────────────────────────────────────────
           Lives in Family Data so it doesn't crowd the Appearance drawer
           with a one-off action. Visible to anyone who can manage the pod
           (the drawer's own v-if). -->
      <div class="dark:border-line mt-6 border-t border-gray-200 pt-4">
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0 flex-1">
            <p class="dark:text-ink font-medium text-gray-900">
              {{ t('onboarding.restartOnboarding') }}
            </p>
            <p class="dark:text-ink-soft text-xs text-gray-500">
              {{ t('onboarding.restartOnboardingDescription') }}
            </p>
          </div>
          <BaseButton
            variant="secondary"
            size="sm"
            class="flex-shrink-0"
            data-testid="restart-onboarding"
            @click="
              settingsStore.setOnboardingCompleted(false).then(() => {
                showFamilyData = false;
                router.push('/nook');
              })
            "
          >
            {{ t('onboarding.restartButton') }}
          </BaseButton>
        </div>
      </div>
    </BeanieFormModal>

    <!-- ── Data Management Modal ───────────────────────────────────────── -->
    <BeanieFormModal
      v-if="canManagePod"
      variant="drawer"
      :open="showDataManagement"
      :title="t('settings.dataManagement')"
      icon="📤"
      icon-bg="var(--tint-slate-05)"
      works-when-read-only
      :save-label="t('action.close')"
      @close="showDataManagement = false"
      @save="showDataManagement = false"
    >
      <div class="dark:border-line flex items-center justify-between border-b border-gray-200 py-3">
        <div>
          <p class="dark:text-ink font-medium text-gray-900">
            {{ t('settings.exportData') }}
          </p>
          <p class="dark:text-ink-soft text-sm text-gray-500">
            {{ t('settings.exportDataDescription') }}
          </p>
        </div>
        <BaseButton
          variant="ghost"
          size="sm"
          :disabled="isExportingBeanpod"
          @click="handleManualExport"
        >
          {{ t('action.export') }}
        </BaseButton>
      </div>
      <div class="dark:border-line flex items-center justify-between border-b border-gray-200 py-3">
        <div>
          <p class="dark:text-ink font-medium text-gray-900">
            {{ t('settings.exportAsJson') }}
          </p>
          <p class="dark:text-ink-soft text-sm text-gray-500">
            {{ t('settings.exportAsJsonDesc') }}
          </p>
        </div>
        <BaseButton
          variant="ghost"
          size="sm"
          :disabled="isExportingJson"
          @click="handleExportAsJson"
        >
          {{ t('action.export') }}
        </BaseButton>
      </div>
      <div class="flex items-center justify-between py-3">
        <div>
          <p class="dark:text-ink font-medium text-gray-900">
            {{ t('settings.clearAllData') }}
          </p>
          <p class="dark:text-ink-soft text-sm text-gray-500">
            {{ t('settings.clearAllDataDescription') }}
          </p>
        </div>
        <BaseButton variant="danger" size="sm" @click="showClearConfirm = true">
          {{ t('settings.clearData') }}
        </BaseButton>
      </div>

      <div v-if="showClearConfirm" class="rounded-lg bg-red-50 p-4 dark:bg-red-900/20">
        <p class="dark:text-danger-lift mb-3 text-sm text-red-800">
          {{ t('settings.clearDataConfirmation') }}
        </p>
        <div class="flex gap-2">
          <BaseButton variant="danger" size="sm" @click="handleClearData">
            {{ t('settings.yesDeleteEverything') }}
          </BaseButton>
          <BaseButton variant="ghost" size="sm" @click="showClearConfirm = false">
            {{ t('action.cancel') }}
          </BaseButton>
        </div>
      </div>

      <!-- ── Danger Zone: Delete Family ──────────────────────────────── -->
      <div class="mt-6 rounded-lg border-2 border-[#F15D22]/40 p-4">
        <div class="flex items-center justify-between">
          <div>
            <p class="dark:text-ink font-medium text-gray-900">
              {{ t('settings.deleteFamily') }}
            </p>
            <p class="dark:text-ink-soft text-sm text-gray-500">
              {{ t('settings.deleteFamilyDesc') }}
            </p>
          </div>
          <BaseButton variant="danger" size="sm" @click="openDeleteFamilyConfirm">
            {{ t('settings.deleteFamily') }}
          </BaseButton>
        </div>
      </div>
    </BeanieFormModal>

    <!-- ── Delete Family Confirmation Drawer ───────────────────────────── -->
    <BeanieFormModal
      variant="drawer"
      :open="showDeleteFamilyConfirm"
      :title="t('settings.deleteFamily')"
      icon="⚠️"
      icon-bg="var(--color-heritage-orange)"
      works-when-read-only
      :save-label="t('action.close')"
      @close="handleDeleteFamilyConfirmClose"
      @save="handleDeleteFamilyConfirmClose"
    >
      <div class="space-y-4">
        <div class="rounded-lg bg-[#F15D22]/10 p-4">
          <p class="dark:text-ink text-sm text-gray-800">
            {{ t('settings.deleteFamilyWarning') }}
          </p>
        </div>

        <ExitReasonSurvey v-model="exitReason" />

        <label class="flex cursor-pointer items-start gap-3">
          <input
            v-model="wantExport"
            type="checkbox"
            class="dark:text-accent-lift dark:border-line-strong mt-0.5 h-4 w-4 rounded border-gray-300 text-[#F15D22] focus:ring-[#F15D22]"
          />
          <span class="dark:text-ink-soft text-sm text-gray-700">
            {{ t('settings.deleteFamilyExport') }}
          </span>
        </label>

        <label
          v-if="syncStore.isGoogleDriveConnected"
          class="flex cursor-pointer items-start gap-3"
        >
          <input
            v-model="wantDeleteDrive"
            type="checkbox"
            class="dark:text-accent-lift dark:border-line-strong mt-0.5 h-4 w-4 rounded border-gray-300 text-[#F15D22] focus:ring-[#F15D22]"
          />
          <span class="dark:text-ink-soft text-sm text-gray-700">
            {{ t('settings.deleteFamilyDriveDelete') }}
          </span>
        </label>

        <div>
          <BaseInput
            v-model="deleteConfirmText"
            :label="t('settings.deleteFamilyTypeConfirm')"
            placeholder="delete"
            autocomplete="off"
          />
        </div>

        <BaseButton
          variant="danger"
          class="w-full"
          :disabled="deleteConfirmText.toLowerCase() !== 'delete' || !exitReason || isDeleting"
          @click="handleDeleteFamilyClick"
        >
          {{ t('settings.deleteFamily') }}
        </BaseButton>
      </div>
    </BeanieFormModal>

    <!-- ── Decrypt File Password Modal ─────────────────────────────────── -->
    <!-- ⚠️ `:external-error` IS THE FIX FOR A MESSAGE NOBODY COULD SEE. The
         failure was written to `encryptionError`, which renders as a
         `fixed bottom-4` toast with NO z-index — so while this modal is open
         (z-50 and up) the message was painted UNDERNEATH it. A person picked a
         file, waited, watched the button re-enable and was told nothing. Same
         defect as the refusal fixed in 564b0662: the render site existed and
         was unreachable. `PasswordModal` already had `externalError`, which
         renders inside the dialog the person is looking at; it was never
         wired. -->
    <PasswordModal
      :open="showDecryptFileModal"
      :title="t('password.unlockFileTitle')"
      :description="t('password.unlockFileDescription')"
      :confirm-label="t('password.decryptAndLoad')"
      :secret-label="t(decryptSecretField.label)"
      :secret-placeholder="t(decryptSecretField.placeholder)"
      :secret-required="t(decryptSecretField.required)"
      :secret-autocomplete="decryptSecretField.autocomplete"
      :external-error="encryptionError"
      @close="handleDecryptModalClose"
      @confirm="handleDecryptFile"
    />

    <!-- ── Compaction progress ─────────────────────────────────────────── -->
    <CompactionProgressModal
      :open="compactionProgressOpen"
      :step="compactionStep"
      :phase="compactionPhase"
      :stats="compactionStats"
      :failure="compactionFailure"
      :behind="compactionBehind"
      @close="dismissCompactionProgress"
      @retry="compactPod"
    />

    <!-- ── Transfer Ownership ──────────────────────────────────────────── -->
    <TransferOwnershipModal :open="showTransferOwnership" @close="showTransferOwnership = false" />
  </div>
</template>
