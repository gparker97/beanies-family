import { defineStore } from 'pinia';
import type {
  LineageBasis,
  CachePersistFailureDetail,
  SnapshotLoadResult,
} from '@/services/automerge/worker/protocol';
import { RECORD_REVOCATIONS_OP } from '@/services/automerge/worker/protocol';
import { decodeBaselinePayload, decodeHeadsFingerprint } from '@/services/sync/remoteBaseline';
import type { ChangeResult, ReadTicket } from '@/services/sync/remoteBaseline';
import { ref, computed, shallowRef, nextTick, watch, onScopeDispose, effectScope } from 'vue';
import {
  usePollWhileVisible,
  type PollWhileVisibleHandle,
} from '@/composables/usePollWhileVisible';
import { storeActionFailureCount } from '@/composables/useStoreActions';

// Import stores for auto-sync and reload
import { useAccountsStore } from './accountsStore';
import { useAssetsStore } from './assetsStore';
import { useFamilyStore } from './familyStore';
import { useGoalsStore } from './goalsStore';
import { useRecurringStore } from './recurringStore';
import { useTodoStore } from './todoStore';
import { useListStore } from './listStore';
import { useActivityStore } from './activityStore';
import { useVacationStore } from './vacationStore';
import { useBudgetStore } from './budgetStore';
import { useFavoritesStore } from './favoritesStore';
import { useSayingsStore } from './sayingsStore';
import { useMemberNotesStore } from './memberNotesStore';
import { useAllergiesStore } from './allergiesStore';
import { useMedicationsStore } from './medicationsStore';
import { useMilestonesStore } from './milestonesStore';
import { useRecipesStore } from './recipesStore';
import { useMealPlanStore } from './mealPlanStore';
import { useResponsibilityStore } from './responsibilityStore';
import { useChoreStore } from './choreStore';
import { useStarStore } from './starStore';
import { useEmergencyContactsStore } from './emergencyContactsStore';
import { useSettingsStore } from './settingsStore';
import { useFamilyContextStore } from './familyContextStore';
import { useAuthStore } from './authStore';
import { useTransactionsStore } from './transactionsStore';
import { useSyncHighlightStore } from './syncHighlightStore';
import {
  isLoaded as isProjectionLoaded,
  isAuthoritativeLoaded,
} from '@/services/automerge/projection';
import {
  beginLoadPhase,
  endLoadPhase,
  runLoadMaintenance,
  type ReleaseLoadMaintenance,
} from '@/services/automerge/loadMaintenance';
import * as settingsRepo from '@/services/automerge/repositories/settingsRepository';
import { getSyncCapabilities, canAutoSync, getPlatform } from '@/services/sync/capabilities';
import {
  beginDriveAuthRedirectIfNeeded,
  gateCreateDriveAuth,
} from '@/services/sync/connectStorage';
import type { RedirectMode } from '@/services/google/redirectState';
import { markFamilyJustCreated } from '@/utils/newFamilyFlag';
import { features } from '@/config/features';
import * as registry from '@/services/registry/registryService';
import { createRegistryOwnerSync } from '@/services/registry/registryOwnerSync';
import { realEmail } from '@/utils/email';
import { utf8ByteLength } from '@/utils/encoding';
import type { RegistryEntry } from '@/types/models';
import * as syncService from '@/services/sync/syncService';
import { GoogleDriveProvider } from '@/services/sync/providers/googleDriveProvider';
import { LocalStorageProvider } from '@/services/sync/providers/localProvider';
import {
  initializeAuth,
  requestAccessToken,
  getValidTokenSilent,
  onTokenPermanentlyExpired,
  onTokenAcquired,
  onAppUpdateRequired,
  fetchGoogleUserEmail,
  isSilentRefreshPending,
  isInteractiveOAuthPending,
  isTokenValid,
  isUserCancellation,
  whenRedirectAuthSettled,
  tryGetSilentToken,
  wasRefusedAsAppTooOld,
  getGoogleAccountEmail,
  getVerifiedGoogleAccountEmail,
} from '@/services/google/googleAuth';
import {
  registerDriveTokenMirror,
  reconcileDriveTokenWithDoc,
  tryReconnectSilently,
} from '@/services/google/driveTokenRecovery';
import { logTokenLifecycle } from '@/services/google/googleRevoke';
import { buildSilentRefreshAlertContext } from '@/services/google/silentRefreshAlertContext';
import { reportError } from '@/utils/errorReporter';
import { severityFor } from '@/utils/pagingPolicy';
import { cacheFailureCause } from '@/utils/cacheFailureCause';
import { useTranslationStore } from '@/stores/translationStore';
import { logEvent } from '@/services/telemetry/logEvent';
import { noteOpenPaint } from '@/services/telemetry/openPaint';
import { createSampler } from '@/services/telemetry/emitPolicy';
import { isDemoSession } from '@/utils/reviewDemo';
import {
  bump as bumpOpenCycle,
  noteSnapshot as noteOpenCycleSnapshot,
  endOpen,
  isFailOpenReason,
} from '@/services/telemetry/openCycle';
import type { OpenToken, OpenOutcome } from '@/services/telemetry/openCycle';
import { slackNotify, slackNotifyWithOutcome } from '@/utils/slackNotify';
import { getPlatformLabel, getDeviceLabel } from '@/utils/platformLabel';
import type { SaveFailureLevel } from '@/services/sync/syncService';
import { isSafetyCopyName } from '@/constants/compaction';
import {
  searchBeanpodFilesGlobal,
  getAppFolderId,
  getFileMetadata,
  DriveApiError,
} from '@/services/google/driveService';
import {
  POD_ACCESS_ERRORS,
  classifyDriveFailure,
  driveStatusOf,
  evaluatePodMetadata,
  type CanonicalCheckOutcome,
  type CanonicalCheckTrigger,
  type PodAccessErrorCode,
  type PodAccessFailure,
  type PodAccessResult,
  type PodFileMetadata,
} from '@/utils/podAccess';
import { clearQueue } from '@/services/sync/offlineQueue';
import { tail } from '@/utils/diagnostics';
import {
  createBeanpodV4,
  parseBeanpodV4,
  tryUnwrapFamilyKey,
  envelopeCapabilities,
  reEncryptEnvelope,
  UnlockFailedError,
} from '@/services/sync/fileSync';
import type { UIStringKey } from '@/services/translation/uiStrings';
import {
  applyRevokedKeys,
  ENVELOPE_KEY_DICTS,
  mergeEnvelopes,
  mergeRevokedKeys,
  memberHasKeyMaterial,
  credentialsRevokedByDocument,
  monotonicCreatedAt,
  revocationKey,
  revocationTombstonesForCredential,
  revocationTombstonesForMember,
  sameFamily,
  stampPastEpochs,
  withoutPayload,
} from '@/services/sync/envelopeMerge';
import { documentRevocationsFor } from '@/services/sync/documentRevocations';
import { summarizeRecoveryKits } from '@/services/auth/recoveryKit';
import type { EnvelopeTombstone } from '@/types/syncFileV4';
import {
  logRecoveryKitsExhausted,
  logRevokedCredentialRefused,
  logRevokedEntriesFiltered,
} from '@/services/sync/revocationLog';
import type { EnvelopeKeyDictField, OpeningCredential } from '@/services/sync/envelopeMerge';
import { generateFamilyKey } from '@/services/crypto/familyKeyService';
import { wrapFamilyKeyWithSecret } from '@/services/crypto/secretWrap';
import * as docClient from '@/services/automerge/worker/docClient';
import type { BeanpodFileV4, InviteKeyPackage, WrappedMemberKey } from '@/types/syncFileV4';
import type { StorageProvider, StorageProviderType } from '@/services/sync/storageProvider';
import { toISODateString } from '@/utils/date';
import { raceTimeout } from '@/utils/timing';
import { knownDeviceTimeZone } from '@/utils/timeZone';
import { clearAttribution, peekAttribution } from '@/utils/attributionStash';
import { currentCreateAttempt } from '@/utils/createAttemptState';
import { endCreateAttempt, trackOnboardingStep } from '@/services/telemetry/onboardingAttempt';
import {
  heardViaSlackLine,
  holdPodSetupLock,
  markPodSetupDone,
  markPodSetupPending,
  notePodSetupStep as notePodSetupStepFor,
  readPodSetupPending,
  setupReturnKind,
  setupSlackLine,
  withPodSetupLockIfAvailable,
  type LateSetupFinish,
  type PodSetupStep,
  type SetupReturnVia,
  type SetupSurveyOutcome,
} from '@/utils/podSetupPending';
import { track } from '@/services/analytics/plausible';
import { summariseAttribution, type Attribution } from '@beanies/brand/attribution';
import type { HeardViaId } from '@beanies/brand/heardVia';
import { measureAsync, record as recordPerf } from '@/utils/perfTiming';
import { deduplicateRecurringTransactions } from '@/services/recurring/recurringProcessor';
import {
  type CreatePodResult,
  type CreatePodFailureReason,
  type CriticalWriteState,
  type ResumeFromRegistryResult,
  type CompleteAutoLoadResult,
  PayloadLoadError,
  CacheInitError,
  type CacheInitLoss,
  isRemoteBlocker,
  PayloadTooLargeError,
  payloadErrorMessageKey,
  type RemoteBlocker,
  type PodBlockMessageKey,
  LocalDocUnreadableError,
} from '@/types/sync';

/**
 * Outcome of `migrateStorage`. `failed` means the move was rolled back and
 * the pod is still on its original storage; `recovery-needed` means the
 * rollback itself failed (rare — the original and destination both broke in
 * the same window) and the user should sign out and back in to recover.
 */
export type MigrateStorageResult =
  | { outcome: 'success'; dest: string }
  | { outcome: 'cancelled' }
  | { outcome: 'failed'; reason: string }
  | { outcome: 'recovery-needed'; reason: string };

/**
 * Presentation status for the sidebar SaveStatusIndicator. Distinct from the
 * store's `syncStatus` (see the `saveStatus` computed for the rationale).
 */
/**
 * What a durable save actually did. FOUR answers, and the difference between two of them is
 * load-bearing.
 *
 * ⚠️ `'timeout'` IS NOT `'failed'`. On a timeout the upload may still be in flight and may
 * well land; on `'failed'` it definitively did not. Callers that flatten the two tell people
 * their write was lost when it was merely slow — which is exactly what the device-approval
 * sheet did until 0.21.5, reporting "could not be saved" about ten seconds before the other
 * device got in.
 *
 * ⚠️ NEVER TEST THIS FOR TRUTHINESS. Every member is a non-empty string, so `if (!outcome)`
 * is always false and TypeScript will not warn you. Compare against `'saved'` explicitly, or
 * `switch` with `assertNever`. This is why `putEnvelopeEntry` was RENAMED when its return
 * type widened from `boolean`: the rename forces each call site to be rewritten rather than
 * silently mis-reading a truthy `'failed'`.
 */
export type DurableSaveOutcome = 'saved' | 'failed' | 'timeout' | 'unknown';

export type SaveStatus = 'saving' | 'critical' | 'degraded' | 'queued' | 'saved' | 'hidden';

/** Classified cause of a failed background/manual Drive read. */
export type BackgroundSyncErrorKind =
  | 'auth-transient'
  | 'decrypt'
  /** The remote must not be MERGED with this device's document. See `podLineage`. */
  | 'lineage'
  /**
   * THIS DEVICE'S OWN copy could not be read, so the remote was not adopted.
   * Distinct from `decrypt` (the remote failed) and from `lineage` (both
   * documents opened fine but their histories cannot be combined).
   */
  | 'local-unreadable'
  | 'network'
  | null;

/**
 * The result of a `backgroundSyncFromFile` call — returned so a caller (the
 * manual "Refresh All") can present the outcome, and logged by the store itself
 * for manual calls (MVO: the store owns classification + telemetry; the view
 * only maps this to a toast / reconnect surface).
 *   refreshed         — a read completed (or the #61 skip confirmed unchanged)
 *   auth-failed       — token expired/revoked, needs reconnect
 *   network-failed    — offline / transient network error
 *   decrypt-failed    — reached Drive but couldn't decrypt (password changed)
 *   skipped-in-flight — a sync was already running; this call did nothing
 */
export type RefreshOutcome =
  | 'refreshed'
  | 'auth-failed'
  | 'network-failed'
  | 'decrypt-failed'
  /** This device already established it cannot open the pod. See `podUnopenable`. */
  | 'skipped-unopenable'
  | 'skipped-in-flight';

/**
 * What an OPEN hands `backgroundSyncFromFile` (App.vue path 1a): its open-cycle token and the
 * release of the load-maintenance hold it took. They travel together, so only the open that
 * took the hold can end it, and it ends when THAT open's Drive read ends. The header Refresh,
 * the pod-unreadable retry and the config-heal pass none and release nothing.
 */
export interface OpenHandOff {
  token: OpenToken;
  releaseHold: ReleaseLoadMaintenance;
}

/**
 * Does a cache-init failure leave something of OURS to protect?
 *
 * ⚠️ TWO CELLS OF THIS MATRIX MOVED versus the `instanceof` test this replaced,
 * and naming them exactly is the cheapest way to stop a reader over-reading the
 * change. It is worth saying that an earlier version of this comment claimed
 * ONE, and the claim was false — the second cell was a data-loss path a review
 * caught and the suite did not. Both movements are toward the same answer the
 * `PayloadLoadError` arm has always given:
 *
 *   1. An OPEN-stage failure with no document resident — the cold boot behind a
 *      second tab — now ADOPTS. It used to refuse, latch, and raise a
 *      full-screen overlay whose only action reproduced the timeout.
 *   2. A LOAD-stage failure where the reseed PROVED the cache empty (it deleted
 *      the database) now ADOPTS. This device holds nothing, and refusing told
 *      the person their unsaved work was still here over a document that had
 *      been dropped and a cache that had been wiped — the same false sentence
 *      that already justified the `PayloadLoadError` arm.
 *
 * The cell that must NEVER move, and briefly did: a LOAD-stage failure whose
 * reseed was BLOCKED. `clearCache` closes the handle before deleting, so a
 * delete blocked by another tab leaves every `inc:*` row on disk. That still
 * refuses. So do an open-stage failure over a resident document, and an
 * unclassified failure.
 */
const CACHE_INIT_LOSS: Record<CacheInitLoss, boolean> = {
  'something-to-lose': true, // refuse, latch, offer the family file
  'nothing-to-lose': false, // adopt — there is nothing here to protect
};

/**
 * ⚠️ THE `unknown` ARM MUST FAIL SAFE. An RPC deadline or a worker crash carries
 * no worker-side error object, so nothing answered the question — and the
 * expensive mistake is adopting over a live document, not refusing over an empty
 * one. That arm is survivable only because the overlay it can reach now has a
 * working exit (`BLOCKER_OVERLAY_KEY['podLocalUnreadable.inline']` →
 * `resumeSetup.podLocalUnreadable`, whose Reload button resolves it). The
 * cold-boot case that had NO exit is removed by the `CacheInitError` arm above,
 * not by weakening this one.
 */
function CACHE_INIT_LOSS_REFUSES(e: unknown): boolean {
  if (e instanceof CacheInitError) return CACHE_INIT_LOSS[e.loss];
  // The worker already dropped the document AND cleared the whole cache DB
  // before rethrowing this class, precisely so a fresh remote load can re-seed.
  // Refusing would tell the user their unsaved work is safe when it demonstrably
  // is not, and dead-end the self-heal `App.vue` mandates.
  if (e instanceof PayloadLoadError) return false;
  return true;
}

export /**
 * Which banner a blocker belongs to.
 *
 * ⚠️ A TABLE OVER `inlineMessageKey`, NOT AN `instanceof` TERNARY, and it is
 * MODULE-LEVEL so it can be tested directly rather than through the store.
 *
 * It has exactly two callers by design — `notePodUnopenable` and
 * `mirrorServiceLatch`. Those two carried independent copies of
 * `err instanceof PodLineageError ? 'lineage' : 'decrypt'`, and because the 10s
 * poll's `.finally()` runs the second one immediately after the first, a new
 * blocker class added to only one of them was overwritten within the same tick:
 * a refusal whose banner never rendered, on the exact path the block travels.
 * `useRemoteFileOverLocalDocument`'s `finally` clobbers it the same way, so a
 * FAILED recovery also lost its banner.
 *
 * Keying on `inlineMessageKey` makes it a closed union, so a new blocker class
 * cannot compile until it says which banner it belongs to.
 */
const BLOCKER_BANNER_KIND = {
  'podTooLarge.inline': 'decrypt',
  'podCorrupted.inline': 'decrypt',
  'podCredentialStale.inline': 'decrypt',
  'podUnreadable.inline': 'decrypt',
  'podNewerVersion.inline': 'decrypt',
  'podOlderVersion.inline': 'decrypt',
  'podLineage.unsyncedInline': 'lineage',
  'podLineage.conflictInline': 'lineage',
  // ⚠️ `decrypt`, NOT `lineage`, AND THE DISTINCTION IS NOT COSMETIC. The
  // expression this table replaced was `err instanceof PodLineageError ?
  // 'lineage' : 'decrypt'`, so `RemoteMergeError` mapped here to `decrypt`;
  // filing it under `lineage` on the way into a table silently changed
  // behaviour. `RemoteMergeError.latches` returns `isActorCollision`, so the
  // ONLY merge error that ever raises a banner is an Automerge
  // `duplicate seq N found for actor …` — an actor-plumbing bug, not a
  // compaction. `LineageBanner` would have told that user their family file was
  // "updated on another device" and offered "Load Family File", which DISCARDS
  // this device's document. A false story plus data destruction as the remedy.
  'podMerge.failedInline': 'decrypt',
  'podLocalUnreadable.inline': 'local-unreadable',
} as const satisfies Record<PodBlockMessageKey, NonNullable<BackgroundSyncErrorKind>>;

export function blockerErrorKind(err: RemoteBlocker): NonNullable<BackgroundSyncErrorKind> {
  // ⚠️ A RUNTIME FALLBACK, EVEN THOUGH THE TABLE IS COMPILE-TIME EXHAUSTIVE.
  // `isRemoteBlocker` is deliberately DUCK-TYPED (`types/sync.ts` explains why:
  // a structural check picks up a new blocker class at every site at once), so
  // a value can satisfy it with an `inlineMessageKey` outside the union — an
  // error rebuilt from the wire by an older bundle, say. The lookup then yields
  // `undefined`, `clearPodUnopenable`'s `BLOCKER_KINDS.has(undefined)` can never
  // clear it, and the bar latches on a kind nothing recognises. `decrypt` is the
  // honest default: it is the generic "could not open your family data" banner.
  return BLOCKER_BANNER_KIND[err.inlineMessageKey] ?? 'decrypt';
}

/**
 * The kinds a BLOCKER can produce — derived from the table, so
 * `clearPodUnopenable` cannot fall behind it. `auth-transient` and `network` are
 * deliberately absent: they are owned by other paths, and clearing them there
 * would swallow a message that function knows nothing about.
 */
export const BLOCKER_KINDS: ReadonlySet<NonNullable<BackgroundSyncErrorKind>> = new Set(
  Object.values(BLOCKER_BANNER_KIND)
);

/**
 * Which blocker kinds have a banner that renders on EVERY route.
 *
 * It lives beside `BLOCKER_BANNER_KIND` on purpose: "which kind is this" and
 * "which surface owns it" are the same question asked twice, and answering them
 * in two files is how they drift.
 *
 * `BackgroundSyncBar` reads this to decide whether to stay quiet. Only `decrypt`
 * is here, and the two omissions are decisions rather than oversights:
 * `LineageBanner` and `LocalDocUnreadableBanner` are mounted INSIDE
 * `<div v-if="showLayout">`, so they render on no `noChrome` route — Login,
 * LoadPod, Join, CreatePod, OpenFromDrive, ShareTarget, SharedRecipe. Removing
 * their toast would take the only surface those two have on that whole route
 * class. `PodUnreadableBanner` is mounted outside the layout, which is what earns
 * it a place here.
 *
 * When either of those banners moves out of the layout, it is one entry in this
 * set — with the reason written next to it.
 */
export const BANNERED_BLOCKER_KINDS: ReadonlySet<NonNullable<BackgroundSyncErrorKind>> = new Set([
  'decrypt',
]);

/** The installed registry owner-sync observer's remover (one per app; see its install below). */
let removeOwnerSyncObserver: (() => void) | null = null;

/**
 * Durable-save bounds. Every one of these MUST stay below the earliest a queued Drive
 * TIMEOUT can return (`earliestQueuedTimeoutMs` in googleDriveProvider, 22 s today), or a
 * timed-out write that may have landed reads as "nothing reached Drive". Asserted in
 * `src/services/sync/__tests__/durableBounds.test.ts`; the doc for each lives at its use.
 */
export const POST_AUTH_SAVE_TIMEOUT_MS = 5000;
export const DURABLE_ROTATION_SAVE_TIMEOUT_MS = 12000;
export const CREDENTIAL_PUBLISH_TIMEOUT_MS = 20000;

/**
 * How long the "New family pod started!" Slack line waits for the step-1 registry write
 * (#125) so it can carry the device country. A bound, not a deadline: the wizard never
 * waits on it, and a slower write still logs its real outcome when it settles.
 */
const SIGNUP_START_SLACK_WAIT_MS = 5000;
/** How long "Start over" waits for its registry DELETE before signing out anyway (#125). */
const START_OVER_WAIT_MS = 5000;
/**
 * How long setup completion (#128) waits for its registry write before posting the Slack line
 * without the country / inferred band and entering the app. A bound, not a deadline: the write
 * keeps going and its real outcome is logged when it settles.
 */
const COMPLETE_SETUP_WAIT_MS = 5000;
/**
 * The longest later registry writes queue behind an in-flight setup-completion write (#128, see
 * `pendingRegistryWrite`). `registerFamily` has no fetch timeout of its own, so without this one
 * hung completion PUT would starve every later registry write for the rest of the session.
 */
const PENDING_REGISTRY_WRITE_MAX_MS = 15_000;

/**
 * One `registry` firehose line per outcome of a registry action (#125): `action` names the
 * action, `detail` the outcome, both allowlisted context keys. The two sign-up actions below
 * share it so their log shape cannot drift.
 */
function registryActionLog(action: string) {
  return (detail: string, level: 'debug' | 'info' | 'warn', error?: unknown) =>
    logEvent({
      level,
      surface: 'registry',
      message: `${action} ${detail}`,
      context: { action, detail },
      ...(error === undefined ? {} : { error }),
    });
}

/**
 * The trailing lines of both pod Slack posts ("started" and "created"), in one place so
 * the two cannot drift. The country (#125, derived by the registry from the device time
 * zone) is left out when the registry did not return one.
 */
function podSlackFooter(deviceCountry?: string | null): string {
  return (
    (deviceCountry ? `\n*Country:* ${deviceCountry}` : '') +
    `\n*Platform:* ${getPlatformLabel()}\n*Device:* ${getDeviceLabel()}`
  );
}

/**
 * The "Came from (inferred)" line of the pod-created Slack post (#125): the attribution the
 * registry inferred from the store-tap ledger for a native pod with no campaign tag. Bands
 * high and medium only (low is stored on the row, not posted), and empty when the fields
 * carry none of source / campaign / content. Never beside the deterministic "Came from"
 * line: the Lambda infers only when there is no tag.
 */
function inferredSlackLine(inferred?: registry.RegistryInferredAttribution | null): string {
  if (!inferred || (inferred.band !== 'high' && inferred.band !== 'medium')) return '';
  const summary = summariseAttribution(inferred.fields);
  return summary ? `\n*Came from (inferred, ${inferred.band}):* \`${summary}\`` : '';
}

export const useSyncStore = defineStore('sync', () => {
  // State
  const isInitialized = ref(false);
  const isConfigured = ref(false);
  // Silent-config-heal state (self-healing provider restore after IDB eviction).
  // `reconnecting` drives the Settings "reconnecting…" card + suppresses the
  // recovery overlay while a background heal is in flight; `configHealFailed`
  // flips true only on TOTAL failure (retries exhausted / no Drive home in the
  // registry), which surfaces the reconnect affordance. Both are reset in
  // `resetState`. See docs/plans/2026-07-15-native-data-connection-resilience.md.
  const reconnecting = ref(false);
  const configHealFailed = ref(false);
  const fileName = ref<string | null>(null);
  const isSyncing = ref(false);
  /** Mirror of `SyncServiceState.saveQueued`: a save attempt ended queued since the last landed save. */
  const isSaveQueued = ref(false);
  const error = ref<string | null>(null);
  const lastSync = ref<string | null>(null);
  const needsPermission = ref(false);
  const isMigratingStorage = ref(false);

  // Family key state — the unwrapped AES-GCM key for the active .beanpod envelope
  const familyKey = shallowRef<CryptoKey | null>(null);
  const envelope = shallowRef<BeanpodFileV4 | null>(null);

  // ─── Envelope replacement invariant ───────────────────────────────────
  // ALL non-additive writes to `envelope.value` MUST go through
  // `replaceEnvelope` or `clearEnvelope`. Direct `envelope.value = X`
  // assignments are an anti-pattern: they bypass the local-wins merge
  // in `preserveLocalKeyDicts` and silently drop any wrappedKeys /
  // inviteKeys / passkeyWrappedKeys the user just rotated locally —
  // the root cause of the welcome-gate sign-in divergence bug.
  //
  // Additive writes (envelope.wrappedKeys[id] = X done via spread inside
  // addMemberWrappedKey / addInvitePackage / addPasskeySecret) are safe
  // because they preserve all existing entries by construction.
  // ─────────────────────────────────────────────────────────────────────

  /**
   * Install a fetched envelope as the in-memory envelope, preserving any
   * local-only key entries (wrappedKeys / inviteKeys / passkeyWrappedKeys)
   * the fetched envelope doesn't have yet — e.g. a wrappedKey added in this
   * session but not yet pushed to Drive. Returns the merged envelope so
   * callers can pass the same reference onward.
   */
  function replaceEnvelope(incoming: BeanpodFileV4): BeanpodFileV4 {
    return replaceEnvelopeTracked(incoming).envelope;
  }

  /**
   * `replaceEnvelope`, also reporting whether the merged result must be PUBLISHED — this
   * side holds key entries or revocation tombstones the incoming file lacks, or the file
   * still carried revoked wraps (tracker #77; see `mergeEnvelopes`).
   */
  function replaceEnvelopeTracked(incoming: BeanpodFileV4): {
    envelope: BeanpodFileV4;
    needsPublish: boolean;
  } {
    // ⚠️ AUTHORITATIVE, not `envelope.value` (audit C2). A poll merge updates only
    // syncService's copy, so merging against the store ref silently dropped whatever that
    // merge had brought in — a peer's passkey, a peer's tombstone — on the next replace.
    const local = authoritativeEnvelope();
    if (local && !sameFamily(incoming, local)) {
      // `mergeEnvelopes` discards it (audit C3); say so, because reaching here means a
      // cross-family load did not clear the envelope first, which is the caller's bug.
      logEvent({
        level: 'warn',
        surface: 'sync-envelope',
        message: 'envelope from another family ignored at merge',
        context: { action: 'cross-family-local-ignored' },
      });
    }
    // R5.23: the document's revocation mirror, as the worker merge before this adoption read
    // it, joins the tombstone union, so a tombstone a stale envelope lost comes back.
    const {
      envelope: mergedFull,
      needsPublish,
      ...drops
    } = mergeEnvelopes(incoming, local, {
      documentRevocations: documentRevocationsFor(incoming.familyId),
    });
    logRevokedEntriesFiltered(drops, 'merge');
    logRecoveryKitsExhausted(mergedFull, 'merge');
    // Stripped: this is the long-lived copy, and nothing reads the payload back
    // off it (verified — the only readers are worker-side, fed a freshly-parsed
    // envelope, plus `reEncryptEnvelope`, which overwrites the field).
    const merged = withoutPayload(mergedFull);
    envelope.value = merged;
    syncService.setEnvelope(merged);
    return { envelope: merged, needsPublish };
  }

  /**
   * Hold a parsed-but-not-yet-decrypted file. The ONE writer of `pendingEncryptedFile`'s
   * non-null state (tracker #77): a device that has not merged this family yet unwraps
   * straight from the pending envelope (password, PIN, passkey, magic link, invite), and
   * never passes through `mergeEnvelopes`. So revoked wraps an OLD client re-published are
   * dropped here, or they would still open the pod on a fresh device.
   */
  function stagePendingFile(pending: NonNullable<(typeof pendingEncryptedFile)['value']>): void {
    const { envelope: clean, ...drops } = applyRevokedKeys(pending.envelope);
    logRevokedEntriesFiltered(drops, 'pending');
    logRecoveryKitsExhausted(clean, 'pending');
    pendingEncryptedFile.value = { ...pending, envelope: clean };
  }

  /** What both decrypts return when the document revokes the credential that opened the file. */
  const REVOKED_CREDENTIAL = {
    success: false,
    error: 'Credential revoked',
    errorKey: 'password.credentialRevoked',
    credentialRevoked: true,
  } as const;

  /**
   * Stale-file protection R5.23: THE sign-in refusal. A credential the DOCUMENT revokes is
   * refused even when the file's envelope lost the tombstone, so the wrap was there and opened.
   * Both decrypts of a staged file call it (`decryptPendingFile` for a password,
   * `decryptPendingFileWithKey` for every other credential, which must name its credential), so
   * no sign-in route can miss it.
   *
   * Called twice per decrypt, with the same question: BEFORE the key reaches the worker, which
   * refuses with nothing to undo whenever main already knows the document's revocations (an
   * unlocked session, a retry), and AFTER the worker merge, which is the moment a cold device
   * first learns them. Either way nothing has been adopted yet: no envelope, active family,
   * provider, cached key or session. On refusal it logs once and the guard forgets whatever the
   * worker took (`beginPendingDecrypt`'s `refuse`); the staged file stays, so the person can
   * still try a credential that stands.
   *
   * Returns the credentials still standing, or `null` when the document revokes every one.
   * Another member's revocation never blocks: only the credentials that opened this file are
   * asked about, and two members sharing a password are refused only when both are revoked.
   */
  async function admitOpeningCredentials(
    pending: NonNullable<(typeof pendingEncryptedFile)['value']>,
    famId: string | null,
    credentials: readonly OpeningCredential[],
    guard: ReturnType<typeof beginPendingDecrypt>
  ): Promise<OpeningCredential[] | null> {
    const revoked = credentialsRevokedByDocument(
      pending.envelope,
      credentials,
      documentRevocationsFor(famId || pending.envelope.familyId)
    );
    if (revoked.length === 0 || revoked.length < credentials.length) {
      return credentials.filter((c) => !revoked.includes(c));
    }
    const first = revoked[0];
    if (first?.kind === 'wrap') logRevokedCredentialRefused(first.field);
    await guard.refuse();
    return null;
  }

  /**
   * Prepare to decrypt a pending file (audit C3). When the file belongs to a DIFFERENT
   * family than the one this session holds (its envelope, or failing that its bound
   * provider), every save is HELD until the caller releases — after
   * `installPendingProvider` has bound the new family's provider, or on failure.
   *
   * Why the hold: the decrypt installs the new family's key and document in the worker
   * BEFORE the provider moves, so a debounced save firing in that window would serialise
   * family B's document and write it through family A's provider. `doSave` also refuses
   * an envelope/provider family mismatch, but the worker's document carries no family id
   * that check could compare, so the hold is what closes the window.
   *
   * Returns whether it was cross-family (the caller clears the old envelope before installing
   * the new one) and three steps (round 3):
   *  - `postKey(fk, famId)` posts the new key to the worker. Cross-family, it first AWAITS any
   *    save or merge already running (`syncService.whenIdle`), so nothing started under the old
   *    family reaches the worker after the swap; the hold epoch, advanced right before the
   *    swap, aborts a straggler anyway (and its save intent is re-armed on release).
   *  - `succeeded()` releases the hold once provider and envelope name the new family.
   *  - `finish()` (every exit): when the key was swapped and the decrypt did NOT succeed, the
   *    previous family is put back (key, cache and document, envelope, active family,
   *    provider) BEFORE the hold releases. If that restore fails the hold stays latched, the
   *    fatal overlay is raised and the page reloads, so neither family's document can be saved
   *    through the wrong file. When nothing was unlocked before (a locked cold boot loading
   *    another family from the login screen) there is nothing to restore: the worker is reset
   *    so the failed family's key and document do not linger, and the hold releases.
   */
  /** What a cross-family decrypt puts back when it fails past its key swap. */
  type PreviousFamily = {
    key: CryptoKey | null;
    familyId: string | null;
    envelope: BeanpodFileV4 | null;
    activeFamilyId: string | null;
    provider: ReturnType<typeof syncService.getProvider>;
    providerFamilyId: string | null;
  };

  function beginPendingDecrypt(pending: NonNullable<(typeof pendingEncryptedFile)['value']>): {
    crossFamily: boolean;
    postKey: (fk: CryptoKey, famId: string) => Promise<void>;
    succeeded: () => void;
    /**
     * The sign-in was refused after the key reached the worker (R5.23). Same family with no key
     * unlocked before (a cold boot, a fresh device): the worker forgets the key and the merged
     * document, so nothing of the refused open lingers. Same family already unlocked: the
     * session is someone's legitimate one, so nothing changes. Cross-family: `finish()` puts the
     * previous family back, as for any failure past the swap.
     */
    refuse: () => Promise<void>;
    finish: () => Promise<void>;
  } {
    const incoming = pending.envelope.familyId;
    const held = authoritativeEnvelope()?.familyId ?? syncService.getProviderFamilyId();
    const crossFamily = !!incoming && !!held && incoming !== held;
    if (!crossFamily) {
      const unlockedBefore = familyKey.value !== null;
      return {
        crossFamily: false,
        postKey: (fk, famId) => docClient.setFamilyKey(fk, famId),
        succeeded: () => {},
        refuse: async () => {
          if (unlockedBefore) return;
          try {
            await forgetUnlockedKey();
          } catch (e) {
            // The refusal stands (nothing was adopted); only the worker's copy may linger.
            reportError({
              surface: 'envelope-revocation',
              message: 'revoked sign-in refused; the worker could not forget the key',
              error: e,
              severity: 'warning',
              context: { action: 'revoked_credential_cleanup_failed' },
            });
          }
        },
        finish: async () => {},
      };
    }
    logEvent({
      level: 'info',
      surface: 'sync-envelope',
      message: 'cross-family decrypt: saves held, envelope will be cleared',
      context: { action: 'cross-family-decrypt' },
    });
    const release = syncService.holdSaves('cross-family-decrypt');
    const previous: PreviousFamily = {
      key: familyKey.value,
      familyId: held,
      envelope: envelope.value,
      activeFamilyId: useFamilyContextStore().activeFamilyId,
      provider: syncService.getProvider(),
      providerFamilyId: syncService.getProviderFamilyId(),
    };
    let keySwapped = false;
    let done = false;
    return {
      crossFamily: true,
      postKey: async (fk, famId) => {
        await syncService.whenIdle();
        // The swap itself: anything still running under the old family aborts from here.
        syncService.advanceHoldEpoch();
        keySwapped = true; // before the post: a throw inside it may already have swapped
        await docClient.setFamilyKey(fk, famId);
      },
      succeeded: () => {
        done = true;
        release();
      },
      refuse: async () => {}, // `finish()` restores the previous family
      finish: async () => {
        if (done) return;
        done = true;
        if (keySwapped && !(await restorePreviousFamily(previous))) return; // latched
        release();
      },
    };
  }

  /**
   * Put the session's family bindings back: the active family (the decrypt may have switched
   * to the failed family) and the provider (`installPendingProvider` may have bound its file).
   * Throws when the active family cannot be switched back.
   */
  async function restoreSessionBindings(prev: PreviousFamily): Promise<void> {
    // The provider first: it is bound to an explicit family, so it never depends on the switch
    // below, and a switch that throws must not leave the failed family's file bound.
    const bound = syncService.getProvider();
    if (prev.provider && bound !== prev.provider) {
      syncService.setProvider(prev.provider, prev.providerFamilyId);
    } else if (!prev.provider && bound) {
      // No provider before: whatever is bound now is the failed family's file. Unbind it in
      // memory only (its persisted config belongs to that family's next real sign-in).
      syncService.clearProvider();
    }
    const familyCtx = useFamilyContextStore();
    if (familyCtx.activeFamilyId !== prev.activeFamilyId) {
      if (!prev.activeFamilyId || !(await familyCtx.switchFamily(prev.activeFamilyId))) {
        throw new Error('previous active family could not be re-activated');
      }
    }
  }

  /**
   * Put the previous family back after a cross-family decrypt failed past its key swap
   * (round 3). Answers whether it worked; on failure it raises the fatal overlay and reloads,
   * and the caller keeps the save hold latched. Never throws.
   *
   * Nothing unlocked before (no previous key: a locked cold boot loading another family from
   * the login screen) is not a failure: the worker is reset so the failed family's key and
   * document do not linger, the bindings are put back best-effort, and the hold may release.
   */
  /**
   * Forget a family key that nothing had unlocked before this decrypt: syncService first (a
   * later save or merge would encrypt with it), then the worker's key, document and projection,
   * then main's ref. The family's encrypted cache is kept, as on every sign-out. Throws.
   */
  async function forgetUnlockedKey(): Promise<void> {
    syncService.clearFamilyKey();
    await docClient.reset();
    familyKey.value = null;
  }

  async function restorePreviousFamily(prev: PreviousFamily): Promise<boolean> {
    if (!prev.key) {
      let errorCode = 'ok';
      try {
        await forgetUnlockedKey();
        if (envelope.value !== prev.envelope) {
          envelope.value = prev.envelope;
          syncService.setEnvelope(prev.envelope); // the worker cache is closed: nothing persists
        }
        await restoreSessionBindings(prev);
      } catch (e) {
        errorCode = e instanceof Error ? e.name : 'unknown';
      }
      logEvent({
        level: errorCode === 'ok' ? 'info' : 'warn',
        surface: 'sync-envelope',
        message: 'cross-family decrypt failed with nothing unlocked before; worker reset',
        context: { action: 'cross-family-nothing-to-restore', error_code: errorCode },
      });
      return true;
    }
    try {
      if (!prev.familyId) throw new Error('no previous family to restore');
      await docClient.setFamilyKey(prev.key, prev.familyId);
      const res = await docClient.initAndLoadCache(prev.familyId);
      // A miss leaves the failed family's document installed: that is not a restore.
      if (!res.loaded) throw new Error('previous family cache did not load');
      // A failure past the family switch must not leave saves silently refused (provider and
      // active family disagreeing): switch back, or take the fatal route below.
      await restoreSessionBindings(prev);
      familyKey.value = prev.key;
      if (prev.envelope) {
        envelope.value = prev.envelope;
        syncService.setFamilyKey(prev.key, prev.envelope);
      }
      logEvent({
        level: 'info',
        surface: 'sync-envelope',
        message: 'cross-family decrypt failed; previous family restored',
        context: { action: 'cross-family-restored' },
      });
      return true;
    } catch (e) {
      reportError({
        surface: 'sync-envelope',
        message: 'cross-family decrypt failed and the previous family could not be restored',
        error: e,
        severity: 'critical',
        context: { action: 'cross-family-restore-failed' },
      });
      const { useFatalErrorStore } = await import('@/stores/fatalErrorStore');
      useFatalErrorStore().setFatal(
        useTranslationStore().t('error.unexpectedFailureHelp'),
        JSON.stringify({ action: 'cross-family-restore-failed' }),
        // Clearing would delete the only local copy of either family's unsaved work.
        { clearDataHelps: false }
      );
      try {
        window.location.reload();
      } catch (reloadErr) {
        console.error('[syncStore] reload after a failed cross-family restore failed', reloadErr);
      }
      return false;
    }
  }

  /** Null the envelope on sign-out / disconnect. */
  function clearEnvelope(): void {
    envelope.value = null;
    syncService.setEnvelope(null);
    // A new session must not inherit the previous family's "snapshot painted" state.
    snapshotPaintedThisSession.value = false;
    lastSnapshotResult.value = null;
  }

  /**
   * ⚠️ THE authoritative envelope. Not `envelope.value`.
   *
   * A sync updates syncService's copy and NOT this store's ref — `syncService.ts:1748`
   * does `setEnvelope(preserveLocalKeyDicts(remoteEnvelope, currentEnvelope))` with no
   * path back into the store. So immediately after any sync, `envelope.value` is a
   * PRE-MERGE snapshot. Building a new envelope from it and committing that overwrites
   * whatever the merge just brought in, including another member's freshly-arrived
   * passkey or wrapped key. That is not hypothetical: it is the shape of the rollback
   * defect this helper was written to make unrepresentable.
   *
   * Falls back to the store ref only for the window before syncService has been seeded.
   */
  function authoritativeEnvelope(): BeanpodFileV4 | null {
    return syncService.getEnvelope() ?? envelope.value;
  }

  /** The ONE place the in-memory envelope is published to both holders. */
  function commitEnvelope(env: BeanpodFileV4): void {
    envelope.value = env;
    syncService.setEnvelope(env); // also RPCs the worker to persist the envelope cache
  }

  type EnvelopeEntryOf<F extends EnvelopeKeyDictField> = NonNullable<BeanpodFileV4[F]>[string];

  /**
   * Apply a single key-dict entry change to `base`, immutably. `value === null` removes
   * the key. Returns the new envelope plus whatever was displaced, so a caller can undo
   * exactly its own change rather than restoring a whole snapshot.
   */
  function withEntry<F extends EnvelopeKeyDictField>(
    base: BeanpodFileV4,
    dict: F,
    key: string,
    value: EnvelopeEntryOf<F> | null
  ): { next: BeanpodFileV4; previous: EnvelopeEntryOf<F> | undefined } {
    const existing = base[dict] as Record<string, EnvelopeEntryOf<F>> | undefined;
    const previous = existing?.[key];
    let nextDict: Record<string, EnvelopeEntryOf<F>> | undefined;
    if (value === null) {
      if (!existing || previous === undefined) return { next: base, previous: undefined };
      nextDict = { ...existing };
      delete nextDict[key];
    } else {
      nextDict = { ...(existing ?? {}), [key]: value };
    }
    return { next: { ...base, [dict]: nextDict } as BeanpodFileV4, previous };
  }

  /**
   * Commit a single key-dict entry, in memory, immediately. The entry rides the next
   * save (`keyDictSize` counts a NEW key, so an added entry still triggers a publish).
   *
   * Correct when the artefact is also on screen — a recovery kit whose code the user is
   * reading — so a deferred publish costs nothing. When the user is being handed a
   * credential as their only way back in, use `publishEnvelopeEntry` instead: a wrap that
   * never reached the file is a dead credential.
   */
  function setEnvelopeEntry<F extends EnvelopeKeyDictField>(
    dict: F,
    key: string,
    value: EnvelopeEntryOf<F> | null
  ): { committed: boolean; previous: EnvelopeEntryOf<F> | undefined } {
    const base = authoritativeEnvelope();
    if (!base) return { committed: false, previous: undefined };
    const { next, previous } = withEntry(base, dict, key, stampMint(base, dict, key, value));
    commitEnvelope(next);
    return { committed: true, previous };
  }

  /**
   * Every stamp a mint gets, in order: `stampNewestWins` (past the entry it replaces), then
   * `stampPastEpochs` (stale-file protection R5.21: a `createdAt` on every member-attributed
   * wrap, strictly after the latest revocation epoch that names it, so a re-claim after an
   * unclaim survives the epoch). Both clamps log the same `clock-behind-peer` event; `detail`
   * tells the epoch clamp apart.
   */
  function stampMint<F extends EnvelopeKeyDictField>(
    base: BeanpodFileV4,
    dict: F,
    key: string,
    value: EnvelopeEntryOf<F> | null
  ): EnvelopeEntryOf<F> | null {
    const newest = stampNewestWins(base, dict, key, value);
    if (newest === null) return null;
    const { value: stamped, clamped } = stampPastEpochs(
      base,
      dict,
      key,
      newest as EnvelopeEntryOf<F> & { wrapped: string }
    );
    if (clamped) logEpochClamp(dict, 'mint stamped at or before a revocation epoch; clamped');
    return stamped;
  }

  /**
   * The `clock-behind-peer` warn for an epoch clamp (R5.21): a mint stamped past an epoch, or
   * an epoch stamped past an entry minted on a clock ahead of this one. `detail: 'epoch'` tells
   * it apart from the newest-wins clamp in `stampNewestWins`.
   */
  function logEpochClamp(kind: string, message: string): void {
    logEvent({
      level: 'warn',
      surface: 'sync-envelope',
      message,
      context: { action: 'clock-behind-peer', kind, detail: 'epoch' },
    });
  }

  /**
   * Clamp a mint into a `newest-wins` dict to `max(now, previous + 1ms)` (audit C12).
   *
   * The merge resolves a tie (or an older stamp) AGAINST the entry being minted, so a device
   * whose clock is behind the one that wrote the slot's current entry would publish a
   * replacement that loses the merge everywhere — a rotated link or approval that silently
   * un-happens. The callers already try to stamp past what they saw; this is the one
   * chokepoint that guarantees it, and the only place that can tell the firehose how often
   * a device's clock is behind a peer's.
   */
  function stampNewestWins<F extends EnvelopeKeyDictField>(
    base: BeanpodFileV4,
    dict: F,
    key: string,
    value: EnvelopeEntryOf<F> | null
  ): EnvelopeEntryOf<F> | null {
    // eslint-disable-next-line security/detect-object-injection -- dict is a registry key
    if (value === null || ENVELOPE_KEY_DICTS[dict].rule !== 'newest-wins') return value;
    const stamped = value as EnvelopeEntryOf<F> & { createdAt?: string };
    // eslint-disable-next-line security/detect-object-injection -- registry key, then the caller's entry key
    const previous = (base[dict] as Record<string, { createdAt?: string }> | undefined)?.[key];
    if (!previous?.createdAt || !stamped.createdAt) return value;
    if (stamped.createdAt > previous.createdAt) return value;
    const { createdAt } = monotonicCreatedAt(previous.createdAt, Date.parse(stamped.createdAt));
    logEvent({
      level: 'warn',
      surface: 'sync-envelope',
      message: 'mint stamped at or before the entry it replaces; clamped',
      context: { action: 'clock-behind-peer', kind: dict },
    });
    return { ...stamped, createdAt } as EnvelopeEntryOf<F>;
  }

  /**
   * Commit a key-dict entry AND publish it, reporting whether it reached the file.
   *
   * ⚠️ `keyDictSize` cannot carry this. Its publish signal is
   * `size(merged) > size(remote)` — a strict `>` on a COUNT — so an OVERWRITE at an
   * existing key leaves it unchanged. Every rotation and every revocation is invisible
   * to it, which is why this publishes explicitly rather than trusting the entry to ride.
   *
   * ⚠️ BOUNDED. This is awaited on the pod-creation critical path and again right after
   * a join commits. An unbounded sync there means a stalled Drive does not merely fail
   * the write, it holds up the whole flow behind it. On timeout this returns `'timeout'`
   * — NOT `'failed'` and NOT a falsy value, see the return type's warning — and the caller
   * degrades while the family gets on with creating their pod.
   *
   * ⚠️ Rollback re-reads the authoritative envelope. A merge may have run during the
   * publish attempt, so the undo is applied to what is current, touching ONLY our key —
   * never by restoring the snapshot we started from, which would discard whatever that
   * merge brought in (another member's passkey, say). That was a real defect; this is
   * the shape that makes it unrepresentable.
   */
  async function publishEnvelopeEntry<F extends EnvelopeKeyDictField>(opts: {
    dict: F;
    key: string;
    value: EnvelopeEntryOf<F> | null;
    /**
     * Defaults to `CREDENTIAL_PUBLISH_TIMEOUT_MS` (20s), NOT the 5s bookkeeping budget.
     * Override only when the SCREEN cannot afford to wait — the budget is a property of what
     * is behind the spinner, not of the write.
     */
    timeoutMs?: number;
    /**
     * ⚠️ MUST be false for a REVOCATION, and the default is wrong for one.
     *
     * Rollback restores whatever the key held before. For a mint that is correct: a wrap
     * that never reached the file is a dead credential and leaving it in the envelope makes
     * the Settings card claim a link is live. For a TOMBSTONE the same line restores the
     * live 7-day wrap it was written to kill — and `doSave` returns false for a merely
     * QUEUED write, so going offline while removing someone silently reinstates their
     * credential and the next sync publishes it. A tombstone must persist locally and ride
     * the next save whatever the publish did.
     */
    rollbackOnFailure?: boolean;
  }): Promise<DurableSaveOutcome> {
    const { committed, previous } = setEnvelopeEntry(opts.dict, opts.key, opts.value);
    if (!committed) throw new Error('No envelope loaded');

    // ⚠️ THE DEFAULT IS THE CREDENTIAL BUDGET, NOT THE BOOKKEEPING ONE. Publishing an entry
    // into an envelope KEY DICT is by definition a credential write — a full re-export,
    // re-encrypt and upload of the entire multi-MB envelope, with somebody waiting on it.
    // The 5s default was inherited from post-auth bookkeeping and produced the same false
    // failure on every caller that forgot to override it: the device-approval sheet said
    // "couldn't be saved" seconds before the other device got in, and `revokeMemberLink`
    // still fires a `severity: 'critical'` Slack page ("magic link now unrevocable") on a
    // tombstone that is probably in flight. Fixing the one caller that was noticed would
    // have left the one that pages on-call.
    const outcome = await syncNowDurable(opts.timeoutMs ?? CREDENTIAL_PUBLISH_TIMEOUT_MS);
    if (outcome === 'saved') return outcome;

    // ⚠️ 'timeout' IS NOT 'failed'. On a timeout the upload may still be in flight and may
    // well land, so we neither roll back (that could revert a write that succeeded) nor
    // claim success. The caller withholds the credential.
    //
    // ⚠️ KNOWN GAP, recorded rather than papered over: the staged entry stays in the
    // envelope, so `MagicLinkCard` — which derives its status from
    // `envelope.memberLinkKeys[memberId]` — will show a green "active until <date>" for a
    // token that was destroyed and never shown, and the next autosave may publish it and
    // kill the link the member actually holds. Closing this properly means publishing from
    // a candidate envelope and committing only on 'saved'; until then the 20s budget is
    // what makes a timeout rare, and this event is how we measure whether it is.
    logEvent({
      level: 'warn',
      surface: 'login-flow',
      message: 'envelope entry publish did not confirm',
      context: {
        action: 'envelope_entry_publish_unconfirmed',
        error_code: outcome,
        kind: opts.dict,
      },
    });

    // ⚠️ ONLY on a CLEAN failure. On 'timeout'/'unknown' the write may still be in
    // flight, and undoing it could itself revert a rotation that actually landed.
    if (outcome === 'failed' && opts.rollbackOnFailure !== false) {
      const after = authoritativeEnvelope();
      if (after) commitEnvelope(withEntry(after, opts.dict, opts.key, previous ?? null).next);
    }
    return outcome;
  }

  // Pending encrypted file — V4 envelope that needs password to unlock
  const pendingEncryptedFile = ref<{
    envelope: BeanpodFileV4;
    fileHandle?: FileSystemFileHandle;
    provider?: import('@/services/sync/storageProvider').StorageProvider;
    driveFileId?: string;
    driveFileName?: string;
    driveAccountEmail?: string;
  } | null>(null);

  // Single source of truth for "is a non-interruptible write in flight?".
  // Read by the router beforeEach guard (blocks navigation), App.vue's
  // beforeunload handler (returns truthy → native browser confirm), and the
  // SetupProgressModal visibility gate. See `src/types/sync.ts` for shape.
  const criticalWriteState = ref<CriticalWriteState>({ kind: 'idle' });

  // True while the create flow's post-write steps are on screen: the recovery kit,
  // add-members, the survey and the setup modal (#128 moved the survey after the
  // write). The pod is already written (podCreated=true) at this point, so the
  // router's ALREADY_AUTH guard would otherwise redirect /welcome?resume=setup →
  // /nook and skip those steps on iOS. A dedicated flag (NOT a criticalWriteState
  // variant — that would block ALL navigation) checked only in that guard. Set
  // when finalizePod succeeds; cleared only in ResumePodSetup's handleSetupComplete
  // and on its unmount. Not a completion latch (`completePodSetup` has its own).
  // See ResumePodSetup + router/index.ts.
  const membersStepActive = ref(false);

  // Google Drive state
  const storageProviderType = ref<StorageProviderType | null>(null);
  const providerAccountEmail = ref<string | null>(null);
  // The LIVE, OAuth-verified session account — distinct from the provider's
  // bound account (`providerAccountEmail`), which can be stale in a multi-account
  // setup. Settings shows THIS as "Signed in with" so the display is truthful.
  // Mirrored from the non-reactive `getVerifiedGoogleAccountEmail()` via
  // `refreshSessionAccountEmail()` at every seam where the verified email changes.
  const sessionAccountEmail = ref<string | null>(null);
  const isGoogleDriveConnected = computed(() => storageProviderType.value === 'google_drive');
  // Must be a ref, not a computed over `syncService.getProvider()` — that
  // function is a plain singleton read with no reactive deps, so any
  // computed built on it would stick at its first value and never update.
  // Kept in sync via `onStateChange` below.
  const driveFileId = ref<string | null>(null);
  const driveFolderId = computed(() => getAppFolderId());
  const showGoogleReconnect = ref(false);
  // Set SYNCHRONOUSLY the moment a cold-start reconnect escalation is scheduled (the
  // banner itself is on a ~4s defer to let wake events recover first). The post-init
  // health check reads this immediately, so an auth-masked cold-start 404 doesn't
  // false-fire the "your data is missing" recovery overlay + a critical page during
  // the defer window. Cleared when the banner shows, the token recovers, or on reset.
  const reconnectEscalationPending = ref(false);
  // Raised by a DEFERRED config-heal (post-init retry / Settings reconnect) when the
  // pod was re-homed but the family key was evicted too (needsPassword, no doc). App.vue
  // watches this and routes to the resume-setup password recovery — the store never
  // imports the router (MVO + avoids a build-breaking syncStore↔router lazy-page cycle).
  const needsResumeSetupNav = ref(false);
  const driveFileNotFound = ref(false);

  // Save failure state
  const saveFailureLevel = ref<'none' | 'warning' | 'critical'>('none');
  const lastSaveError = ref<string | null>(null);
  const showSaveFailureBanner = ref(false);
  // Consecutive save-failure count mirrored from syncService's per-attempt
  // channel (see the onSaveAttempt subscription below). Drives the sidebar
  // save-status indicator's one-retry debounce (amber only at >= 2).
  const consecutiveSaveFailures = ref(syncService.getConsecutiveSaveFailures());

  /**
   * The one piece of pod-access state. Set by `verifyPodAccess` /
   * `checkCanonicalPod`; cleared by `rebindPodFile`, `resetState` and an ok
   * `verifyPodAccess` (through `replacePodAccessError`); rendered by
   * exactly one component (`PodAccessBanner`). `LoadPodView` sets it and renders
   * nothing — two renderers for one condition drift, can appear simultaneously,
   * and double every future copy change.
   */
  const podAccessError = ref<PodAccessFailure | null>(null);

  /**
   * The proxy refused this build (stale-file protection R1), as the pod-access state says it.
   * Derived, never written: the save status and Settings' Family Data slab read it so neither
   * claims a save or offers a reconnect that cannot happen.
   */
  const appUpdateRequired = computed(() => podAccessError.value?.code === 'APP_TOO_OLD');

  // ─── Banner precedence, declared once ────────────────────────────────────
  //
  //   GoogleReconnectToast > PodAccessBanner > SaveFailureBanner > DurabilityBanner
  //
  // A pod-access failure is the ROOT CAUSE of any save failure it coexists with
  // (you cannot save to a file you can't reach), so it outranks the save banner —
  // showing both would report one problem twice and bury the actionable one.
  // The reconnect toast still wins: it owns the permanent-expiry recovery.
  const shouldShowPodAccessBanner = computed(
    () => podAccessError.value !== null && !showGoogleReconnect.value
  );

  // Banner is mutually exclusive with the GoogleReconnectToast (the canonical
  // surface for permanent expiry). When the toast is up, the toast handles
  // recovery — no need to also alarm with a top banner.
  const shouldShowSaveFailureBanner = computed(
    () =>
      showSaveFailureBanner.value && !showGoogleReconnect.value && !shouldShowPodAccessBanner.value
  );

  // ─── Deferred-action primitive (shared by save-failure-banner and cold-start escalation) ──
  //
  // Why a factory: there are two timer-based deferrals in this store with
  // identical semantics — schedule once, cancel on recovery, re-check
  // condition at fire time. Inlining each one diverges over time. One
  // primitive, two named consumers below.
  type DeferredAction = {
    schedule: (action: () => void) => void;
    cancel: () => void;
    readonly isScheduled: boolean;
  };

  function createDeferredAction(deferMs: number): DeferredAction {
    let timer: ReturnType<typeof setTimeout> | null = null;
    return {
      schedule(action) {
        if (timer) return; // idempotent — first schedule wins until cancel
        timer = setTimeout(() => {
          timer = null;
          try {
            action();
          } catch (e) {
            console.error('[syncStore] Deferred action threw', e);
            reportError({
              surface: 'syncStore-deferred-action',
              message: 'Deferred action threw',
              error: e instanceof Error ? e : new Error(String(e)),
            });
          }
        }, deferMs);
      },
      cancel() {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      },
      get isScheduled() {
        return timer !== null;
      },
    };
  }

  // Wake-time race window — saves can fail briefly while silent refresh is
  // settling. Defer the banner that long so fix #1 (saveNow on tokenAcquired)
  // can clear the failure before the user is alarmed. Tuned from
  // observed silent-refresh timings (~1-3s typically); see docs/plans/
  // 2026-05-07-quiet-save-failure-banner.md.
  const BANNER_DEFER_MS = 5000;
  const saveFailureBannerDefer = createDeferredAction(BANNER_DEFER_MS);

  // Cold-start reconnect window — when the boot-time background load fails
  // with `TokenExpiredError`, give wake-event-triggered refreshes (focus,
  // pageshow, online) a chance to land before alarming with the reconnect
  // banner. The `onTokenAcquired` self-heal handler below cancels this
  // timer on any successful acquisition. See docs/plans/
  // 2026-05-08-silent-refresh-regression.md.
  const COLD_START_RECONNECT_DEFER_MS = 4000;
  const coldStartReconnectDefer = createDeferredAction(COLD_START_RECONNECT_DEFER_MS);

  // Silent-config-heal retry (Layer 2). Bounded budget is the terminus — the
  // single-shot `configHealDefer` has no counter of its own. Re-armed on a
  // transient failure and poked by a dedicated `onTokenAcquired` subscriber
  // (`configHealTokenUnsub`) so a token that lands mid-retry unblocks the
  // Drive re-derivation. All of this is torn down in `resetState`.
  const CONFIG_HEAL_RETRY_BUDGET = 4;
  const CONFIG_HEAL_DEFER_MS = 4000;
  const configHealDefer = createDeferredAction(CONFIG_HEAL_DEFER_MS);
  let configHealAttempts = 0;
  let configHealInFlight = false;
  // Guards `verifyPodAccess` against overlapping runs (repeated `retry` taps).
  let verifyInFlight = false;
  // The canonical check runs at most once per family per session. It has two
  // triggers, App init's boot health check and `verifyPodAccess` (sign-in and every
  // banner `retry`), so an unguarded check would double the boot GET on a sign-in
  // and turn a retry loop into a registry request loop.
  let checkedCanonicalFor: string | null = null;

  /**
   * Re-arm the canonical-pod check.
   *
   * ⚠️ THE LATCH HAS TO BE CLEARED BY THE EVENTS THAT INVALIDATE IT, and it was
   * cleared only by `resetState`. The check runs at most once per family per
   * session (an unguarded one turns a retry loop into a registry request loop —
   * `verifyPodAccess` runs on every sign-in and every banner `retry`), so anything
   * that MOVES the family's pod leaves the guard latched on a stale answer for
   * the rest of the session. A storage migration is exactly that: after "Move
   * to Google Drive" the one check that catches a device writing to a copy
   * instead of the family's real file was silently disabled.
   *
   * Callers, one per invalidating event: `resetState` (sign-out / family switch),
   * `migrateStorage` and `rebindPodFile` (the pod moved), and
   * `replacePodAccessError` (a verify replacing a `CANONICAL_MISMATCH` that the
   * boot check raised, so the verify's own check re-derives it).
   *
   * A named function rather than four raw assignments to a module-level string,
   * because that is how a latch quietly stops being cleared.
   */
  function invalidateCanonicalCheck(): void {
    checkedCanonicalFor = null;
  }
  let configHealTotalFailureReported = false;
  let configHealTokenUnsub: (() => void) | null = null;

  // ─── Save-failure handling ───────────────────────────────────────────────
  //
  // `handleSaveFailureChange` runs only on LEVEL TRANSITIONS, so anything that
  // needs the failure current at a later moment reads `syncService.getLastSaveCause()`
  // then, rather than trusting the cause that crossed the threshold.

  // When the banner was last actually SHOWN (not suppressed); null otherwise. Drives
  // the `recovered` event, so time-to-recover and the recovery rate are measurable.
  let saveBannerShownAt: number | null = null;

  function currentSaveErrorCode(): string {
    return syncService.saveErrorCode(syncService.getLastSaveCause());
  }

  /** critical -> none: log `recovered` if the banner had been shown. */
  function noteBannerRecovered(prev: SaveFailureLevel, level: SaveFailureLevel): void {
    if (prev === 'critical' && level === 'none' && saveBannerShownAt !== null) {
      logEvent({
        level: 'info',
        surface: 'save-failure-banner',
        message: 'recovered',
        context: { perf_duration_ms: Date.now() - saveBannerShownAt },
      });
    }
    if (level !== 'critical') saveBannerShownAt = null;
  }

  // A banner raised while outranked (`showBannerWithTelemetry`'s suppressed path) has no
  // `saveBannerShownAt`, so when the toast or pod-access banner later clears and it
  // appears, stamp it here; otherwise that reveal logs no `shown` and no `recovered`.
  watch(shouldShowSaveFailureBanner, (visible, wasVisible) => {
    if (!visible || wasVisible) return;
    if (saveFailureLevel.value !== 'critical' || saveBannerShownAt !== null) return;
    saveBannerShownAt = Date.now();
    reportError({
      surface: 'save-failure-banner',
      severity: 'error',
      message: 'banner revealed after the surface outranking it cleared',
      context: { action: 'shown-revealed', error_code: currentSaveErrorCode() },
    });
  });

  function showBannerWithTelemetry(deferred: boolean): void {
    showSaveFailureBanner.value = true;
    if (!shouldShowSaveFailureBanner.value) {
      // Raised but outranked (banner precedence above): the toast or the pod-access
      // banner already owns this problem, so this is a decision, not an alarm.
      logEvent({
        level: 'warn',
        surface: 'save-failure-banner',
        message: 'banner suppressed',
        context: {
          action: showGoogleReconnect.value ? 'suppressed-reconnect' : 'suppressed-pod-access',
          error_code: currentSaveErrorCode(),
        },
      });
      return;
    }
    saveBannerShownAt = Date.now();
    // `error`, not `critical`: the banner is the user's own signal and carries its recovery.
    reportError({
      surface: 'save-failure-banner',
      severity: 'error',
      message: deferred
        ? 'banner shown after deferred recovery window'
        : 'banner shown immediately (no recovery in flight)',
      context: {
        action: deferred ? 'shown-deferred' : 'shown',
        error_code: currentSaveErrorCode(),
      },
    });
  }

  function handleSaveFailureChange(level: SaveFailureLevel, failError: string | null): void {
    const prev = saveFailureLevel.value;
    saveFailureBannerDefer.cancel();
    saveFailureLevel.value = level;
    lastSaveError.value = failError;

    noteBannerRecovered(prev, level);

    if (level !== 'critical') {
      showSaveFailureBanner.value = false;
      return;
    }

    // A silent refresh, a native browser-sheet trip or the web consent popup can
    // each clear the failure on their own; alarming mid-consent is noise.
    if (!isSilentRefreshPending() && !isInteractiveOAuthPending()) {
      showBannerWithTelemetry(false);
      return;
    }

    // Recovery in flight — give it a chance. If fix #1 clears the failure
    // (level returns to 'none' via recordSaveSuccess on a post-recovery
    // saveNow), the timer's re-check will skip the alarm.
    saveFailureBannerDefer.schedule(() => {
      if (saveFailureLevel.value !== 'critical') return;
      showBannerWithTelemetry(true);
    });
  }

  // Capabilities
  const capabilities = computed(() => getSyncCapabilities());
  const supportsAutoSync = computed(() => canAutoSync());
  // Drive needs both the OAuth client (`features.drive`, gates the API)
  // AND an OAuth proxy (gates token exchange / refresh). On cloud both are
  // true; on a Path-A self-host neither is set; on Path-B both must be set.
  const isGoogleDriveAvailable = computed(() => features.drive && features.oauthProxy);

  // Encryption is always on in V4 — backward compat computed
  const hasSessionPassword = computed(() => familyKey.value !== null);
  const hasPendingEncryptedFile = computed(() => pendingEncryptedFile.value !== null);

  /**
   * Every recovery kit on file, for the Manage Kits list (tracker #99). Reads
   * `envelope.value`, which a background sync can leave one commit stale (see
   * `authoritativeEnvelope`); that is fine for a list, and `revokeRecoveryKit` takes its
   * own count on the authoritative envelope, so the last-kit invariant never rests here.
   */
  const recoveryKits = computed(() =>
    envelope.value ? summarizeRecoveryKits(envelope.value) : []
  );
  const liveRecoveryKitCount = computed(
    () => recoveryKits.value.filter((k) => k.status === 'live').length
  );

  // Getters
  const syncStatus = computed(() => {
    if (!isConfigured.value) return 'not-configured';
    if (needsPermission.value) return 'needs-permission';
    if (isSyncing.value) return 'syncing';
    if (error.value) return 'error';
    return 'ready';
  });

  // Presentation status for the sidebar SaveStatusIndicator (row + popover +
  // hamburger dot). DISTINCT from `syncStatus` above: that answers "what sync
  // lifecycle state are we in?" for other consumers; this answers "what should
  // the quiet save indicator show?". Do not merge them — they drive different UI.
  //
  // Total function — always returns a SaveStatus, never undefined. The final
  // `'hidden'` covers both "no data file" AND the transient first-launch window
  // where the pod is configured but the first save hasn't completed (lastSync
  // still null, no failures) — so the presentation map is never indexed by a
  // missing key. `needsPermission` is intentionally NOT a distinct state: a
  // stale Drive permission surfaces through the ordinary failure escalation.
  const saveStatus = computed<SaveStatus>(() => {
    // FIRST: the proxy refused this build (R1), so nothing can reach Drive until the app is
    // updated. One failed save alone reads "saved" by design (the one-retry debounce below), and
    // nothing retries a refused save, so without this the row said "Saved" while every edit
    // stayed on this device. Read from the one pod-access state, never a flag of its own.
    if (appUpdateRequired.value) return 'critical';
    if (isSyncing.value) return 'saving';
    if (saveFailureLevel.value === 'critical') return 'critical';
    if (consecutiveSaveFailures.value >= 2) return 'degraded';
    if (isSaveQueued.value) return 'queued';
    if (isConfigured.value && lastSync.value) return 'saved';
    return 'hidden';
  });

  // Subscribe to sync service state changes
  syncService.onStateChange((state) => {
    isInitialized.value = state.isInitialized;
    isConfigured.value = state.isConfigured;
    fileName.value = state.fileName;
    isSyncing.value = state.isSyncing;
    isSaveQueued.value = state.saveQueued;
    storageProviderType.value = syncService.getProviderType();
    providerAccountEmail.value = syncService.getProvider()?.getAccountEmail() ?? null;
    refreshSessionAccountEmail();
    driveFileId.value = syncService.getProvider()?.getFileId() ?? null;
    error.value = state.lastError;
  });

  // Subscribe to save-complete
  syncService.onSaveComplete((timestamp) => {
    lastSync.value = timestamp;
    // A save just SUCCEEDED — proven access. Heal a stale account binding if the
    // live verified session differs from the provider/member binding (#62). The
    // returned "settled" flag is unused here (no poll to stop). Best-effort.
    void healAccountBindingIfNeeded('save');
  });

  // Subscribe to save failure level changes — see handleSaveFailureChange above.
  syncService.onSaveFailureChange(handleSaveFailureChange);

  // Mirror the per-attempt consecutive-failure count (drives `saveStatus`).
  syncService.onSaveAttempt((count) => {
    consecutiveSaveFailures.value = count;
  });

  // Single owner of save-status transition telemetry. Lives in the store — NOT
  // in SaveStatusIndicator.vue, which mounts twice (desktop sidebar + mobile
  // drawer) — so each transition is logged exactly once. Emits on the success
  // path too so degraded/recovery rates are measurable. `provider_type` and
  // `save_failure_level` are auto-injected by diagnosticContext.
  // A healthy save is two transitions (saving -> saved) and families save
  // constantly, so the routine pair was ~27% of the entire telemetry firehose
  // while carrying no diagnostic information — the interesting transitions are
  // the ones INTO and OUT OF trouble. Those are always emitted; the routine pair
  // is sampled, and since the sampler is deterministic 1-in-N the true rate is
  // still recoverable (multiply by N).
  const ROUTINE_SAVE_SAMPLE = 20;
  const sampleRoutineSave = createSampler(ROUTINE_SAVE_SAMPLE);
  watch(saveStatus, (next, prev) => {
    if (next === prev) return;
    const routine =
      (next === 'saving' || next === 'saved') &&
      consecutiveSaveFailures.value === 0 &&
      prev !== 'degraded' &&
      prev !== 'critical' &&
      prev !== 'queued';
    if (routine && !sampleRoutineSave()) return;
    logEvent({
      level: 'info',
      surface: 'save-status',
      message: 'save status transition',
      context: {
        save_status: next,
        consecutive_failures: consecutiveSaveFailures.value,
        // Marks a sampled routine event so a rate can be scaled correctly
        // rather than read as the raw count.
        detail: routine ? `sampled-1-in-${ROUTINE_SAVE_SAMPLE}` : 'full',
      },
    });
  });

  // Background sync state (cache-first loading)
  const isBackgroundSyncing = ref(false);
  /** Settles when the `backgroundSyncFromFile` read in flight ends; null when none is. */
  let backgroundSyncRun: Promise<void> | null = null;
  const backgroundSyncError = ref<string | null>(null);
  // True once the instant-open snapshot has painted cached data into the stores
  // this session (the user is looking at their data), regardless of whether the
  // authoritative Automerge doc rebuild then succeeded. App.vue's post-init health
  // check reads this to tell "blank screen, no doc = data unreachable (page it)"
  // apart from "data on screen from the snapshot, doc rebuild lagged/failed = a
  // degraded read-only state, not data loss (don't page)". Reset on sign-out /
  // disconnect via clearEnvelope.
  const snapshotPaintedThisSession = ref(false);
  /** This open's projection-snapshot answer (`hit`, or why it missed), for open telemetry.
   *  Null until an open asks for a snapshot; reset with the envelope. */
  const lastSnapshotResult = shallowRef<SnapshotLoadResult | null>(null);
  /** ISO time of the last committed Drive baseline this device holds (read with the snapshot),
   *  so the wall's status stamp has a time while the rebuild runs. Null on a brand new device. */
  const committedBaselineAt = computed(() => lastSnapshotResult.value?.baselineCheckedAt ?? null);
  /** Whether any loader failed during the last `reloadAllStores` (`storeActionFailureCount`). */
  let lastReloadLeftError = false;
  /**
   * Classifies why `backgroundSyncError` is set so consumers can pick an
   * appropriate UI response:
   * - `auth-transient`: token expired + silent refresh failed. The auth
   *   layer (`setupTokenExpiryHandler`) owns the user-facing escalation
   *   (reconnect banner on `invalid_grant`); the sync layer should stay
   *   quiet so the user sees one consistent signal, not two.
   * - `decrypt`: family key couldn't decrypt the remote payload (password
   *   may have changed). Surface to user.
   * - `network`: anything else — transient Drive 5xx, network blip, etc.
   *   Surface to user.
   */
  const backgroundSyncErrorKind = ref<BackgroundSyncErrorKind>(null);
  /**
   * Reactive MIRROR of `syncService.isRemoteBlocked()`, for the UI only.
   *
   * The authoritative latch lives in `syncService`, the layer that owns the
   * download: the store cannot see the local-file poll tick, and a second
   * source of truth here needed clearing from five different places and got it
   * wrong in three of them (`reloadAllStores` proves nothing about the remote,
   * and it runs on every tab wake). Every GUARD reads the service directly;
   * this ref exists so the sync bar can pick the right toast.
   */
  const podUnopenable = ref(false);
  /** The guards' authoritative read. Never the mirror. */
  const remoteUnreadable = () => syncService.isRemoteBlocked();

  /**
   * Match the message shapes produced by `TokenExpiredError` (in
   * `googleAuth.ts` and `googleDriveProvider.ts`) — both contain the
   * substring "silent refresh failed". When the auth layer flags this,
   * the reconnect banner (or auth-layer self-heal on next attempt) is
   * the right user-facing signal — not a sync toast.
   */
  function isAuthTransientSyncError(msg: string | null | undefined): boolean {
    return !!msg && /silent refresh failed/i.test(msg);
  }

  // Subscribe to cache persistence failure changes
  const cachePersistFailed = ref(false);
  // Private: nothing reads the raw detail, only the cause derived from it (#100).
  const cachePersistFailure = shallowRef<CachePersistFailureDetail | null>(null);
  syncService.onCacheFailureChange((failed, detail) => {
    cachePersistFailed.value = failed;
    cachePersistFailure.value = failed ? detail : null;
  });
  /** Why local saving stopped, for the banner and the Settings warning to pick copy. */
  const cachePersistCause = computed(() => cacheFailureCause(cachePersistFailure.value));

  // Register docService persist callback → triggers debounced save
  syncService.registerDocPersistCallback();

  /**
   * Initialize sync - restore file handle if available.
   */
  async function initialize(): Promise<void> {
    const restored = await syncService.initialize();

    if (restored) {
      const providerType = syncService.getProviderType();

      if (providerType === 'google_drive') {
        needsPermission.value = false;
        try {
          const ctx = useFamilyContextStore();
          if (ctx.activeFamilyId) {
            await initializeAuth(ctx.activeFamilyId);
          }
        } catch {
          console.warn('[syncStore] Failed to initialize Google auth');
        }
        setupTokenExpiryHandler();
      } else {
        const hasPermission = await syncService.hasPermission();
        needsPermission.value = !hasPermission;
      }
      return;
    }

    // Not restored — `syncService.initialize()` found no provider config in
    // IndexedDB OR the localStorage mirror (getProviderConfig reads both). If this
    // is an ESTABLISHED Drive-backed pod (`podCreated`), self-heal from the durable
    // remote registry instead of dropping the owner onto the unconfigured card.
    // The first attempt is awaited inline so a healthy heal completes before
    // App.vue's load pipeline runs; a transient failure re-arms silently (Layer 2).
    const ctx = useFamilyContextStore();
    const familyId = ctx.activeFamilyId;
    // No `isAuthenticated` gate: a registry miss (the discarded family) only warns now, and the gate
    // dropped a real heal once a sealed session expired (same-family sign-in skips `initialize()`).
    if (familyId && useAuthStore().podCreated) {
      // boot=true: App.vue's path-1b load runs right after this returns and owns the
      // load + resume-setup navigation, so the heal must not also load (double-fetch).
      await attemptSilentConfigHeal(familyId, true);
    }
  }

  /**
   * Request permission to access the sync file (user gesture required).
   * If permission is granted, automatically loads from file and sets up auto-sync.
   */
  /**
   * Ask for file permission and, if granted, load.
   *
   * Returns a RESULT, not a bare boolean. A bare `true` meant "granted", and
   * two of the three callers read it as "granted AND loaded" — driving the
   * login flow into a signed-in state with no document, and retrying an
   * allocation that had just failed. And the store must NOT raise the fatal
   * overlay itself: one caller is the warm Settings button, where a
   * `fixed inset-0 z-[300]` panel would cover an app that is painting fine.
   */
  async function requestPermission(): Promise<{
    granted: boolean;
    loaded: boolean;
    payloadError?: PayloadLoadError;
  }> {
    const granted = await syncService.requestPermission();
    needsPermission.value = !granted;
    if (!granted) return { granted: false, loaded: false };
    // An explicit user action — give the breaker its one half-open attempt.
    syncService.retryAfterRemoteBlock();

    try {
      const loadResult = await loadFromFile();
      if (loadResult.success) {
        setupAutoSync();
        return { granted: true, loaded: true };
      }
      return { granted: true, loaded: false };
    } catch (e) {
      // `loadFromFile` rethrows a payload failure so the caller can classify it.
      if (e instanceof PayloadLoadError) return { granted: true, loaded: false, payloadError: e };
      throw e;
    }
  }

  /**
   * Make `provider` the active storage backend: persist its config (which
   * also clears the opposite provider type's persisted config), install it
   * in the sync service, write the current encrypted envelope through it,
   * persist the UI-visible sync state, register the family, and wire up
   * auto-sync / token-expiry handling.
   *
   * Pure forward operation — throws on the first failing step and does NOT
   * roll back. The create-pod flows have nothing to roll back to; the
   * migration flow (`migrateStorage`) captures the previous provider and
   * re-installs it on failure.
   *
   * ⚠️ EXACTLY TWO CALLERS: `migrateStorage` and `restorePreviousProvider` (its
   * rollback). This comment used to say "shared by `migrateStorage` and the
   * create flow" and it was wrong — `createNewFile` does not come through here at
   * all, so nothing on this path can affect pod creation. The claim mattered:
   * the settings reorder below was described, in the code and in the CHANGELOG,
   * as fixing a false compaction refusal "straight after creating a pod", which
   * it cannot do.
   */
  async function installProvider(
    provider: StorageProvider,
    type: StorageProviderType
  ): Promise<void> {
    needsPermission.value = false;

    const ctx = useFamilyContextStore();
    if (ctx.activeFamilyId) {
      await provider.persist(ctx.activeFamilyId);
    }
    syncService.setProvider(provider);
    // `setProvider` fires `onStateChange` synchronously, which updates
    // `storageProviderType` / `fileName` — no need to set them here.

    isReloading = true;
    try {
      // FORCE: this is a deliberate write to a destination we just created/selected
      // (createNewFile / migrateStorage), so there is no peer data to conflict with.
      // A non-force syncNow would run the #61 change-check against the fresh file's
      // first-sight revision (no matching baseline yet) and false-block with "File
      // has newer data", reliably failing every migration (and it depended on a
      // clock quirk even pre-#61). We own this file; write our data to it.
      // ⚠️ BEFORE THE SAVE, NOT AFTER. Written afterwards this landed a
      // `setSettings` mutate — a whole-object replace, so it advances the heads
      // even for an identical value — PAST the sync baseline `syncNow(true)` had
      // just committed. A compaction attempted straight after MIGRATING STORAGE
      // then read not-level and refused with "some changes have not reached the
      // cloud yet", the same false refusal `lastSyncTimestamp` caused at the
      // other end of this file.
      //
      // ⚠️ MIGRATING, not creating: see this function's header. And this fixes
      // ONE writer of that class, not the class — four sibling `saveSettings`
      // calls in this file still write after a load commits a baseline. The real
      // fix is the one the investigation records: device-local sync bookkeeping
      // does not belong in the SHARED document at all. That is a schema change
      // and is deliberately not made here.
      //
      // These values depend only on the `provider` installed above, so there is
      // nothing to wait for: writing them first means the forced save CARRIES
      // them and the heads finish level with the baseline it commits.
      //
      // `preserveTimestamp` so it does not also churn `updatedAt`, matching every
      // other settings write on this path.
      await settingsRepo.saveSettings(
        {
          syncEnabled: true,
          syncFilePath: provider.getDisplayName(),
        },
        { preserveTimestamp: true }
      );

      // ⚠️ THE SETTINGS WRITE ABOVE ARMS A DEBOUNCED SAVE, AND NOTHING CANCELLED
      // IT. `saveSettings` is a mutate, so it runs
      // `localChangeHandler → triggerDebouncedSave` and queues a full save ~2s
      // out. `syncNow` calls `syncService.save()` DIRECTLY (not `saveNow`, which
      // cancels first), so on a several-MB pod over a slow link the debounce
      // fired during the forced upload, queued on the save mutex, and started a
      // second whole fetch-merge-decrypt-re-upload the instant the first landed.
      //
      // Safe to cancel, unlike the cases `cancelPendingSave`'s own contract warns
      // about: those drop an intent that nothing else will honour, whereas here
      // the forced save on the very next line writes the entire document
      // including the settings just written. Superseded, not lost.
      syncService.cancelPendingSave();

      const ok = await syncNow(true);
      if (!ok) {
        throw new Error(error.value || 'Could not write to the new storage location');
      }
    } finally {
      isReloading = false;
    }

    // Deliberate re-point (reached from createNewFile and migrateStorage).
    registerCurrentFamily(
      {
        provider: type,
        fileId: provider.getFileId(),
        displayPath: provider.getDisplayName(),
      },
      { pointerIntent: true }
    );

    if (type === 'google_drive') {
      setupTokenExpiryHandler();
    } else {
      setupAutoSync();
    }
  }

  /** Bounded post-auth save: `syncNow(true)` raced against a timeout so a slow/offline
   * Drive push can't wedge a login/rotation spinner. Returns true if it synced within
   * the bound; false (deferred) on timeout — the push rides the next auto-sync. The
   * single home for the `raceTimeout(syncNow(true), …)` pattern (was duplicated across
   * the login-completion sites + password rotation). */
  // `POST_AUTH_SAVE_TIMEOUT_MS` is a module constant above (exported for `durableBounds.test.ts`).
  /** Longer bound for the DURABLE password-rotation save: the user is shown a
   * "saving your new password…" spinner while this blocks, and on not-saved the
   * rotation fully rolls back (see authStore.rotateMemberPassword). Bigger than
   * the best-effort post-auth bound because here we are trading spinner time for
   * a hard durability guarantee, not merely avoiding a wedge. */
  // `DURABLE_ROTATION_SAVE_TIMEOUT_MS` is a module constant above (exported for `durableBounds.test.ts`).
  /**
   * Budget for publishing a credential the user is WAITING to be handed.
   *
   * ⚠️ NOT `POST_AUTH_SAVE_TIMEOUT_MS`. That constant is 5s and is sized for post-auth
   * bookkeeping. A magic-link publish is a different animal: a full document re-export and
   * re-encrypt in the worker, then an upload of the ENTIRE multi-MB envelope, which on the
   * join path queues behind the debounced save that `joinFamily` just armed. Five seconds
   * routinely expires before the upload has even started, and the joiner is told "your link
   * wasn't saved" on a connection that is working perfectly — the reported bug.
   *
   * 20s because `withRetry` alone can legitimately spend a full request deadline on one
   * attempt (`driveService` allows 15 s plus 1 s per 64 KiB of body, capped at 180 s). There is nothing behind this step: the whole
   * point of it is that the joiner waits for their link, so trading spinner time for a real
   * durability answer is the right trade. It stays BOUNDED so a stalled Drive degrades to
   * a Settings pointer instead of hanging the join forever.
   */
  // `CREDENTIAL_PUBLISH_TIMEOUT_MS` is a module constant above (exported for `durableBounds.test.ts`).

  /**
   * Three-state bounded save — the SINGLE implementation of the
   * `raceTimeout(syncNow(true), …)` pattern. Distinguishes the three outcomes the
   * transactional password-rotation path needs (`syncNowBounded` collapses them):
   *   - `'saved'`   — the Drive write confirmed.
   *   - `'failed'`  — a clean failure; the write did NOT complete (nothing reached Drive).
   *   - `'timeout'` — the bound elapsed; the non-cancellable write MAY still be in flight.
   *   - `'unknown'` — an unexpected rejection; the write may or may not have landed.
   *
   * ⚠️ `'unknown'` IS NEW (2026-09-08) AND IS NOT A SYNONYM FOR `'failed'`.
   *
   * The rejection arm used to report `'saved'`, and that was sound at the time:
   * `syncNow(true)` could only reject from the post-write `settingsRepo.saveSettings`
   * metadata write, since `save()`/`doSave` catch everything and return `false`. A
   * rejection therefore PROVED the Drive write had already succeeded.
   *
   * That metadata write is gone (it re-dirtied the document and false-refused
   * compaction; see `Settings.lastSyncTimestamp`), so `syncNow` should now never
   * reject at all, and if it does we have no evidence either way.
   *
   * Folding that into `'failed'` would be wrong in a way that matters: `'failed'`
   * means "nothing reached Drive", and the rotation caller relies on it to SKIP the
   * convergence re-save. An unknown-durability write that skips convergence can
   * leave Drive holding the new password while local reverted, which is the
   * cross-device lockout this whole three-state design exists to prevent. Callers
   * must treat `'unknown'` like `'timeout'`: the write may be out there, so
   * converge.
   */
  async function syncNowDurable(timeoutMs: number): Promise<DurableSaveOutcome> {
    try {
      const r = await raceTimeout(syncNow(true), timeoutMs);
      if (r === undefined) return 'timeout';
      return r ? 'saved' : 'failed';
    } catch (e) {
      reportError({
        surface: 'sync-now-durable',
        severity: 'error',
        message:
          'syncNow rejected unexpectedly — durability of the write is unknown, callers must converge',
        error: e,
      });
      return 'unknown';
    }
  }

  /** Bounded best-effort save → boolean. Thin wrapper over `syncNowDurable` so there
   * is exactly ONE implementation of the timeout + rejection handling.
   *
   * Only `'saved'` is true. An unexpected rejection is `'unknown'`, not `'saved'`
   * (it used to be the latter, on a premise that no longer holds — see
   * `syncNowDurable`), and for a best-effort caller "we do not know" and "it did
   * not happen" want the same conservative answer. */
  async function syncNowBounded(timeoutMs = POST_AUTH_SAVE_TIMEOUT_MS): Promise<boolean> {
    return (await syncNowDurable(timeoutMs)) === 'saved';
  }

  /**
   * Whether a durable save (Drive OR local file) is possible RIGHT NOW — the
   * pre-mutation gate for password rotation. Returns false only when durability is
   * CONFIDENTLY impossible: no write provider configured (cache-only family), or a
   * cloud provider while the browser reports offline. A local-file provider is
   * durable without network. An online cloud provider that then fails mid-write is
   * NOT pre-blocked here — it falls through to the durable-or-rollback path.
   */
  function canDurablySaveNow(): boolean {
    const providerType = syncService.getProviderType(); // 'google_drive' | 'local' | null
    if (!providerType) return false; // cache-only family: no durable target
    if (providerType === 'google_drive' && typeof navigator !== 'undefined' && !navigator.onLine) {
      return false; // cloud provider needs the network
    }
    return true;
  }

  /**
   * Sync now - save current data to file
   */
  async function syncNow(force = false): Promise<boolean> {
    if (!force) {
      // One change-comparator for the whole app (#61 C14): the file has newer data
      // only when it actually CHANGED relative to our baseline. `unknown` (a
      // transient provider error) does NOT block the save — matches today's
      // wall-clock check returning hasConflict:false on a null timestamp.
      const change = await syncService.remoteChanged();
      if (change.status === 'changed') {
        error.value = 'File has newer data. Load from file first or force sync.';
        return false;
      }
    }

    const success = await syncService.save();
    // ⚠️ NOTHING IS WRITTEN TO THE DOCUMENT HERE, and that is the point.
    // This used to persist `lastSyncTimestamp` right after `save()`. `save()`
    // commits the remote baseline as the exported heads; this write then
    // advanced the heads PAST that baseline with a fresh value every time, so
    // the compaction gate's very next `isFullySynced()` read dirty and refused
    // with "some changes have not reached the cloud yet" on a device that was
    // perfectly level. The 2s debounced save levelled it again moments later,
    // which is why compaction eventually succeeded after several tries.
    // The value was never read back; the UI reads the `lastSync` ref.
    return success;
  }

  /**
   * Force sync - save current data to file, overwriting any newer data
   */
  async function forceSyncNow(): Promise<boolean> {
    // The user's explicit Force Save is the ONE caller allowed to write over a torn LOCAL
    // pod file (audit C13); `syncService` decides the narrow class that qualifies.
    return syncService.save({ repairCorruptLocal: true });
  }

  /**
   * Replace the in-memory doc with a remote doc, merging any unsynced
   * changes from the local IndexedDB cache to prevent data loss.
   *
   * If the cache has changes not present in the remote doc (e.g. the
   * previous save to Drive failed), Automerge CRDT merge preserves both.
   * If the cache matches the remote, the merge is a no-op.
   *
   * Returns the heads of the bytes DRIVE HOLDS (#65) so the caller can commit the
   * open-guard baseline. It is the merge's `remoteHeads` — captured in the worker
   * from the UNMIGRATED decrypted remote — which the worker documents as the only
   * value a caller may record as the Drive baseline. It is sound here for exactly
   * the reason it is sound on the merging branch: it describes the REMOTE, not our
   * doc, so the cache changes this function may re-apply cannot taint it. Returning
   * `null` would not be "conservative" — it would clobber the durable fingerprint
   * (the commit is last-write-wins, C10b) and permanently disable #61's skip.
   */
  /**
   * The `pod-open-degrade` message, one constant per arm.
   *
   * ⚠️ CONSTANTS, and a table rather than a ternary. The message is the
   * (surface, message) dedup bucket key in `logEvent`, so it must not carry
   * per-pod detail — and it must not lie about what happened, because a
   * CloudWatch reader filters on it. The `unreadable` arm no longer adopts
   * anything; saying "adopting remote wholesale" there described the bug rather
   * than the fix.
   */
  const CACHE_ARM_MESSAGE = {
    hit: 'cache hit — merging',
    miss: 'cache empty — adopting remote wholesale',
    unreadable: 'cache unreadable — refusing the merge',
  } as const satisfies Record<'hit' | 'miss' | 'unreadable', string>;

  /**
   * Bind the just-decrypted file's provider to this family — or deliberately
   * DON'T, when the caller is restoring a backup into the family's existing pod.
   *
   * ⚠️ EXTRACTED FROM TWO BYTE-IDENTICAL COPIES (`decryptPendingFile` and
   * `decryptPendingFileWithKey`). The behaviour half of this change is one
   * boolean, and it had to be applied in both places or the guard would hold on
   * one login route and not the other.
   *
   * ⚠️ `keepCurrentPod` SUPPRESSES BOTH BRANCHES, and the Drive branch is the
   * one that is easy to miss. Restoring a pre-compaction safety copy FROM DRIVE
   * would otherwise `storeProviderConfig` the family onto the **safety copy's**
   * fileId and move the registry pointer behind it — the exact ADR-033 fork that
   * `rebindPodFile`'s `isSafetyCopyName` refusal exists to prevent, reached by a
   * different door. Suppressing only the local branch would have shipped a
   * Chromium/Firefox restore that forks the family onto its own backup.
   */
  async function installPendingProvider(
    pending: NonNullable<typeof pendingEncryptedFile.value>,
    activeFamilyId: string | null,
    keepCurrentPod: boolean
  ): Promise<void> {
    // ⚠️ THE FLAG IS ONLY HONOURED WHEN THERE IS A POD TO KEEP, AND ONLY WHEN THE
    // PICKED FILE BELONGS TO THE FAMILY THAT OWNS IT.
    //
    // Two ways to get this wrong, in opposite directions:
    //
    //  1. Honour it with NO pod. The Settings handlers are shared with the
    //     unconfigured "load existing data file" slab, where nothing is bound
    //     yet — skipping the install there opens the document with nowhere to
    //     save it.
    //
    //  2. Honour it for a file from a DIFFERENT family. This is the dangerous
    //     one and it is easy to miss, because the predicate looks local but is
    //     not: the provider it asks about belongs to whatever family was active
    //     a moment ago, while the family-identity block above has already
    //     switched us to the picked file's family. So "keep the current pod"
    //     would mean "keep family A's pod" while holding family B's document,
    //     and the next save writes B's data over A's file. The Drive list shows
    //     every `.beanpod` in the account, so picking a sibling family's pod is
    //     one tap away, not a contrived case.
    //
    // Hence the family check: the flag survives only if the pod we would be
    // keeping is this document's own.
    const providerFamilyId = syncService.getProviderFamilyId();
    const sameFamily = !!activeFamilyId && providerFamilyId === activeFamilyId;
    const hasPod = isConfigured.value && !!syncService.getProviderType() && sameFamily;
    if (keepCurrentPod && !hasPod) {
      logEvent({
        level: 'warn',
        surface: 'pod-access',
        message: 'restore could not keep the current pod — re-homing',
        context: {
          action: 'restore-kept-pod-ignored',
          error_code: sameFamily ? 'no-pod' : 'other-family',
        },
      });
      console.warn(
        '[syncStore] installPendingProvider: refusing to keep the current pod. ' +
          `configured=${isConfigured.value} providerType=${syncService.getProviderType()} ` +
          `providerFamily=${providerFamilyId} activeFamily=${activeFamilyId}. ` +
          'Binding the picked file instead — keeping a pod that belongs to another family ' +
          "would write this family's data over it."
      );
    }
    if (keepCurrentPod && hasPod) {
      // The document was replaced; the POD was not. The family keeps its
      // provider, its fileId, its Drive binding and its registry pointer, and
      // peers converge through the lineage generation the restore stamped —
      // rather than being abandoned on a file this device just walked away from.
      logEvent({
        level: 'info',
        surface: 'pod-access',
        message: 'restore kept the family on its existing pod',
        context: {
          action: 'restore-kept-pod',
          provider_type: syncService.getProviderType() ?? undefined,
        },
      });
      return;
    }

    // If loaded from Google Drive, persist the config
    if (pending.driveFileId && pending.driveFileName) {
      const { storeProviderConfig, clearFileHandleForFamily } =
        await import('@/services/sync/fileHandleStore');
      if (activeFamilyId) {
        await clearFileHandleForFamily(activeFamilyId);
        await storeProviderConfig(activeFamilyId, {
          type: 'google_drive',
          driveFileId: pending.driveFileId,
          driveFileName: pending.driveFileName,
          driveAccountEmail: pending.driveAccountEmail,
        });
      }
      // ⚠️ `driveAccountEmail` MAY BE ABSENT, and `fromExisting` has a fallback
      // this hand-rolled call was skipping — it resolves the signed-in account
      // when none is passed. Without it a restore could persist a provider
      // config with no account email, which is what the Drive-account row in
      // Settings and the token-reconciliation path both read.
      const provider = GoogleDriveProvider.fromExisting(
        pending.driveFileId,
        pending.driveFileName,
        pending.driveAccountEmail ?? undefined
      );
      syncService.setProvider(provider);
    }

    // If file was opened with a provider (local file picker), persist it
    if (pending.provider) {
      if (activeFamilyId) {
        await pending.provider.persist(activeFamilyId);
      }
      syncService.setProvider(pending.provider);
    }
  }

  async function replaceDocWithCacheRecovery(
    remoteEnvelope: BeanpodFileV4,
    familyId: string,
    /** The live family key. Threaded, never read off the ref — see the helper. */
    key: CryptoKey,
    /** The human pressed "Load Family File" (and confirmed, where a confirm is shown). See the basis below. */
    chosenByUser = false
  ): Promise<readonly string[] | null | typeof KEPT_LOCAL> {
    // Load THIS family's cache as the worker's doc, then CRDT-merge the remote in.
    // Merge is commutative, so cache∪remote == the old replace(remote)+merge(cache).
    //
    // CRITICAL (cross-family safety): only merge into a doc that belongs to THIS
    // family. On a cache MISS (or corrupt cache), `initAndLoadCache` returns
    // `{loaded:false}` and leaves whatever `currentDoc` the worker was holding —
    // which, if the previous family wasn't torn down (e.g. a trusted-device
    // sign-out that keeps the cache), is a DIFFERENT family's doc. Merging the
    // remote into it produces an A∪B doc that then gets persisted to B's cache and
    // uploaded to B's file — durable cross-family corruption. So on anything other
    // than a genuine cache hit, drop the doc first → `mergeRemoteEnvelope` takes
    // its `!currentDoc` full-adopt branch and installs a clean B. See the
    // cross-family teardown in `authStore.signOut` (defence-in-depth).
    let loadedFromCache = false;
    /**
     * The heads DRIVE HELD at our last durable baseline — the one fact the
     * worker cannot see, and all it needs from us.
     *
     * ⚠️ HEADS, not the fingerprint. `remoteBaseline.ts` is type-imported by
     * worker code and must stay value-free so those imports are erased; sending
     * a fingerprint would drag it into the worker bundle at runtime. Main
     * decodes, the worker compares. `null` means "we cannot prove what Drive
     * held", which the worker reads as `dirty` — the fail-safe direction.
     */
    let baselineHeads: string[] | null = null;
    /** The failure class, when the cache could not be read. See the event below. */
    let cacheErrorName: string | null = null;
    /**
     * The read failed AND this device's document is still in memory — so there
     * is something to lose and the merge must refuse. False for the corrupt /
     * stale-key classes, where the worker has already dropped the document and
     * cleared the cache, and adopting the remote is the repair.
     */
    let cacheReadFailedWithDocIntact = false;
    /** `<stage>/<loss>` when the worker answered; null otherwise. Diagnostics only. */
    let cacheInitDetail: string | null = null;
    try {
      const cacheResult = await docClient.initAndLoadCache(familyId);
      loadedFromCache = cacheResult?.loaded === true; // only a genuine HIT authorises a merge
      // Zero extra I/O: the baseline row came back in the SAME round-trip.
      if (loadedFromCache && cacheResult?.remoteBaseline) {
        baselineHeads = decodeHeadsFingerprint(
          decodeBaselinePayload(cacheResult.remoteBaseline.payload)?.headsFp ?? null
        );
      }
    } catch (e) {
      // An out-of-memory failure must NOT fall through to the adopt-remote path
      // below. `initAndLoadCache` deliberately KEPT the cache in that case; the
      // fall-through then sends `mergeRemoteEnvelope` a `no-local-document`
      // basis, whose full-adopt branch leaves `lastPersistedHeads` null (it used
      // to be a separate `dropDoc()` RPC; the intent now travels IN the request
      // so a respawn cannot lose it), so the next persist
      // writes a fresh BASE — which clears every increment the preserve branch
      // just protected. Any mutation not yet on Drive would be gone, silently,
      // on the one device that change exists to protect. Re-downloading the
      // (usually larger) remote to inflate it on a device that just ran out of
      // room is futile anyway, so surface it and let the caller show the honest
      // message.
      if (e instanceof PayloadLoadError && e.deviceCannotOpen) throw e;
      cacheErrorName =
        e instanceof CacheInitError ? e.cause : e instanceof Error ? e.name : 'UnknownError';
      // ⚠️ MAIN CLASSIFIES; IT DOES NOT MEASURE. This test used to be
      // `!(e instanceof PayloadLoadError)`, which was wrong in BOTH directions.
      // It refused over documents the worker had already dropped, and — the one
      // that stranded a user — it read a cold-boot cache-open deadline as "doc
      // intact", refused, latched the session, and raised a full-screen overlay
      // whose only action reproduced the timeout. The worker is the only layer
      // that can see both `currentDoc` and the cache handle, so the worker
      // answers the question and sends the verdict on `CacheInitError.loss`.
      cacheReadFailedWithDocIntact = CACHE_INIT_LOSS_REFUSES(e);
      if (e instanceof CacheInitError) cacheInitDetail = `${e.stage}/${e.loss}`;
      console.warn('[syncStore] Cache recovery failed — proceeding with remote only:', e);
    }

    // ⚠️ THE OUTCOME, WHICH NOTHING COUNTED. The FAILURE is already reported —
    // `surface()` firehoses any non-blocker worker rejection, and the RPC
    // teardown reports separately. What was invisible is what we then DID about
    // it: silently abandoning this device's document and adopting the remote
    // wholesale. Emitted on BOTH arms deliberately, because a rate needs a
    // denominator; a warn that only fires on failure cannot tell you whether
    // this is one unlucky tablet or the whole fleet.
    // ⚠️ THREE CONSTANT MESSAGES, ONE PER ARM — and the split is load-bearing,
    // not cosmetic. The message string is the (surface, message) dedup/limiter
    // bucket key, and after the refusal below the error arm no longer adopts
    // anything. Leaving one message for both non-hit arms would make the single
    // event that is supposed to make this decision filterable read as data loss
    // forever, on the exact arm where data is now being PROTECTED.
    //
    // Emitted on all three arms deliberately: a rate needs a denominator, and a
    // warn that only fires on failure cannot tell you whether this is one
    // unlucky tablet or the whole fleet.
    const cacheArm: 'hit' | 'miss' | 'unreadable' = loadedFromCache
      ? 'hit'
      : cacheErrorName
        ? 'unreadable'
        : 'miss';
    logEvent({
      level: loadedFromCache ? 'info' : 'warn',
      surface: 'pod-open-degrade',
      message: CACHE_ARM_MESSAGE[cacheArm],
      context: {
        action: 'cache-recovery',
        error_code: loadedFromCache ? 'hit' : (cacheErrorName ?? 'miss'),
        // Which half raised and what it decided — so a refusal and a wholesale
        // install are separable in CloudWatch without a repro. `null` on the hit
        // and miss arms, and on a failure the worker did not classify.
        detail: cacheInitDetail ?? undefined,
      },
    });

    // ⚠️ A FAILED READ IS NOT AN EMPTY DEVICE, and conflating the two is what
    // silently destroyed a peer's unsynced work.
    //
    // `{ kind: 'no-local-document' }` is an INSTRUCTION to the worker: install
    // the remote wholesale, without consulting the lineage guard
    // (`applyAndProject.ts:898`, `:919`). That is right for a device that
    // genuinely holds nothing — `applyAndProject.ts:855-859` explains why, and
    // a device whose cache truly missed must still be able to adopt a compacted
    // pod or it is stuck forever. It is catastrophically wrong for a device
    // whose document EXISTS but sat behind a blocked IndexedDB handle: that
    // device still has its unsaved work in memory, and it would be replaced with
    // no guard, no rebase, no banner and nothing in the firehose.
    //
    // Since `cd7d3dd7` bounded the cache open at 10s and dropped its retry, this
    // arm went from a rare hang to a routine ten-second overwrite — an IndexedDB
    // delete is blocked whenever another connection is open, i.e. whenever a
    // second tab exists.
    //
    // ⚠️ SKIPPED WHEN THE USER CHOSE THIS FILE. `user-file` never blocks
    // anywhere else (`podLineage.ts:161-178`), and the banner's own recovery
    // action re-enters here — refusing would make the one button offered to
    // resolve the block re-raise it. Same policy, not a new exception.
    if (!loadedFromCache && cacheReadFailedWithDocIntact && !chosenByUser) {
      logEvent({
        level: 'warn',
        surface: 'pod-lineage',
        message: "merge refused — this device's copy could not be read",
        context: { action: 'local-unreadable-refused', error_code: cacheErrorName },
      });
      console.warn(
        `[syncStore] Refusing to adopt the remote: this device's cache could not be read (${cacheErrorName}). ` +
          'The local document may hold unsaved work. Close other beanies tabs and reload.'
      );
      throw new LocalDocUnreadableError(cacheErrorName ?? 'UnknownError');
    }

    // ⚠️ THE LINEAGE GUARD NOW LIVES IN THE WORKER — see
    // `applyAndProject.mergeRemoteEnvelope`. It has to, because it is the only
    // place BOTH documents exist: comparing the two ENVELOPES (which is what
    // this call site used to do) compares metadata maintained on three tracks
    // independent of the document, so it read `same` while the documents
    // differed and permitted the merge it exists to prevent.
    //
    // All this site owes the worker is the one fact only IT knows: what Drive
    // held at our last durable baseline. `loadedFromCache` false means we have
    // no document of THIS family, which is a different question entirely.
    // ⚠️ AN ARGUMENT, NOT MODULE STATE. `user-file` never blocks and makes
    // `adopt` — wholesale replacement of this device's document — unconditional,
    // so it must travel with the ONE call a human authorised and expire with it.
    // It was briefly a module-level one-shot: a recovery that failed before
    // reaching a terminus (offline, a 404, an OOM rethrow — all of which return
    // above the consume) left the flag armed, and the next ordinary debounced
    // save spent it and discarded the document with no banner, no confirmation
    // and no toast. A parameter cannot go stale and cannot be stolen by a
    // concurrent read.
    const basis: LineageBasis = !loadedFromCache
      ? { kind: 'no-local-document' }
      : chosenByUser
        ? // The SAME heads the baseline arm would carry. `user-file` changes
          // what the guard is allowed to do, not what this device knows.
          { kind: 'user-file', heads: baselineHeads }
        : { kind: 'baseline', heads: baselineHeads };
    const merged = await docClient.mergeRemoteEnvelope(remoteEnvelope, familyId, basis);
    // Round 3 (C5a): the person chose the family file over a cache this device could not read.
    // The adopted document must become the new cache base, or (a cold load-stage failure CLOSED
    // the handle) the session runs cache-less for good and the unreadable cache is met again on
    // every open. Logged on both arms; a failure keeps the session usable (Drive is current).
    if (!loadedFromCache && cacheReadFailedWithDocIntact && chosenByUser) {
      // The reseed's OWN failure is the error code; the original cache cause goes in `detail`.
      let reseedError: string | null = null;
      const reseed = await Promise.resolve()
        .then(() => docClient.reseedCacheFromLiveDoc(familyId))
        .catch((e: unknown) => {
          reseedError = e instanceof Error ? e.name : 'unknown';
          return { reseeded: false };
        });
      logEvent({
        level: reseed.reseeded ? 'info' : 'warn',
        surface: 'pod-open-degrade',
        message: reseed.reseeded
          ? 'unreadable cache replaced by the chosen family file'
          : 'unreadable cache could not be replaced by the chosen family file',
        context: {
          action: 'cache-reseeded-user-choice',
          error_code: reseed.reseeded ? 'ok' : (reseedError ?? 'delete-blocked'),
          detail: `cause=${cacheErrorName ?? 'unknown'}${cacheInitDetail ? `/${cacheInitDetail}` : ''}`,
        },
      });
    }
    if (merged.action === 'kept-local') {
      keepLocalDocumentAndAdoptEnvelopeKeys(remoteEnvelope, key);
      // ⚠️ A DISTINCT SENTINEL, not `null`. `null` means "we merged but cannot
      // prove what Drive holds", and the caller reacts to it by committing a
      // baseline, learning the marker and reloading the stores — all three of
      // which are wrong here, and the reload CANCELS the publish this helper
      // just armed. The caller must be able to tell the two apart.
      return KEPT_LOCAL;
    }
    // Shared with the poll terminus: same level rule, same `replayed`/
    // `conflicts`. This is the path an offline peer takes when it comes back,
    // so it is the one a rebase soak reads.
    docClient.logMergeTerminus('open terminus', merged, familyId);
    // Clean up duplicate recurring transactions from the CRDT merge.
    await deduplicateRecurringTransactions();
    // Re-upload the converged doc only if local carried unsynced changes.
    if (merged.dirty) syncService.triggerDebouncedSave();
    // `?? null` — same fail-safe every other `remoteHeads` reader applies: a partial
    // worker double degrades to "unknown => read", never to a false skip.
    return merged.remoteHeads ?? null;
  }

  /**
   * Terminus 1 kept OUR document — distinct from "merged, heads unknown".
   *
   * A sentinel rather than a boolean out-param because the function's return is
   * already `readonly string[] | null` and `null` is load-bearing (it means
   * "cannot prove what Drive holds"). Conflating the two made the caller commit
   * a baseline for bytes it deliberately did not take.
   */
  const KEPT_LOCAL = Symbol('kept-local');

  /**
   * `kept-local`: our document is the NEWER lineage, so the worker touched
   * nothing and we keep ours.
   *
   * ⚠️ ADOPT THE ENVELOPE ANYWAY. Declining the remote's PAYLOAD is a different
   * decision from declining its KEY DICTS, and `replaceEnvelope` →
   * `preserveLocalKeyDicts` is the ONLY path by which a remote-only
   * `wrappedKeys` / `passkeyWrappedKeys` / `inviteKeys` entry reaches us.
   * Returning without it means the save we arm below writes the LOCAL envelope
   * over the remote and ERASES a member, passkey or invite another device
   * added — locking that person out.
   *
   * ⚠️ THE CALLER MUST RETURN IMMEDIATELY AFTER THIS, committing no Drive
   * baseline and learning no marker. Recording Drive's heads as a baseline our
   * document provably does not contain is a false skip — the class #65 exists
   * to prevent.
   */
  function keepLocalDocumentAndAdoptEnvelopeKeys(
    remoteEnvelope: BeanpodFileV4,
    // ⚠️ A PARAMETER, NOT `familyKey.value!`. Two of the three callers are
    // COLD-BOOT decrypt paths (`decryptPendingFile`,
    // `decryptPendingFileWithKey`) that post the just-unwrapped key to the
    // WORKER and only assign the store ref afterwards — so the ref was
    // provably null exactly where this helper runs, and the `!` handed
    // `syncService.setFamilyKey` an undefined key. The publish it arms then
    // cannot encrypt, and the one document holding the newer lineage never
    // reaches Drive. Every caller has the real key in hand; make it say so.
    key: CryptoKey
  ): void {
    const keptEnv = replaceEnvelope(remoteEnvelope);
    syncService.setFamilyKey(key, keptEnv);
    // Observability: `kept-local` is the rarest terminus in the whole guard and
    // the only one that publishes ACROSS a lineage boundary, so a silent one is
    // indistinguishable from a merge that quietly went the other way.
    logEvent({
      level: 'info',
      surface: 'pod-lineage',
      message: 'kept local document, adopted remote envelope keys',
      context: { action: 'kept-local', family_id: remoteEnvelope.familyId },
    });
    syncService.triggerDebouncedSave();
  }

  /**
   * Shared background-recovery hydrate (both background-sync paths use it so they
   * can't drift): post the existing key, worker-decrypt + CRDT-merge the pending
   * envelope, adopt the envelope, refresh stores, dedup, and re-upload only if the
   * merge left local unsynced changes (heads-derived `dirty`). Clears the pending
   * file. The caller does its own setupAutoSync/return.
   */
  async function hydrateFromEnvelope(env: BeanpodFileV4): Promise<void> {
    // Captured once, before the first await, and CHECKED — the three `!`s that
    // stood here asserted a ref that two callers reach without it. Failing with
    // a named error beats posting `undefined` as a CryptoKey, which surfaces
    // later as an unrelated decrypt failure on a path the user cannot act on.
    const key = familyKey.value;
    if (!key) {
      // ⚠️ REPORT BEFORE THROWING. Both callers gate on `familyKey.value`, so
      // this is unreachable today — but a plain `Error` is not a `RemoteBlocker`,
      // so if it ever did fire it would fall past their `isRemoteBlocker` arms
      // into the "family key doesn't work, try the cached one" fallback and route
      // the user to a credential re-prompt for a state no credential fixes, with
      // nothing in the firehose. Unreachable is not the same as silent.
      reportError({
        surface: 'pod-lineage',
        severity: 'error',
        message: 'hydrateFromEnvelope reached without a family key',
        context: { action: 'hydrate-no-key', family_id: env.familyId },
      });
      throw new Error('hydrateFromEnvelope: no family key');
    }
    await docClient.setFamilyKey(key, env.familyId);
    // ⚠️ THE GUARD RUNS IN THE WORKER (see terminus 1). This path has a LIVE
    // document and no baseline it can prove, so the honest basis is `baseline`
    // with unknown heads, which the worker reads as `dirty`. Against a newer
    // remote lineage the worker rebases from the compaction source when this
    // document holds it (ADR-036 addendum, 2026-12-02); otherwise it blocks and
    // the adopt happens at the next open, through terminus 1, which does have a
    // baseline. One adopt implementation, one instruction to the user.
    const merged = await docClient.mergeRemoteEnvelope(env, env.familyId, {
      kind: 'baseline',
      heads: null,
    });
    if (merged.action === 'kept-local') {
      keepLocalDocumentAndAdoptEnvelopeKeys(env, key);
      pendingEncryptedFile.value = null;
      return;
    }
    // Logged like the other three termini, so a rebase or adopt reached here is visible.
    docClient.logMergeTerminus('hydrate terminus', merged, env.familyId);
    const adopted = replaceEnvelope(env);
    syncService.setFamilyKey(key, adopted);
    pendingEncryptedFile.value = null;
    await reloadAllStores();
    const dupsRemoved = await deduplicateRecurringTransactions();
    if (dupsRemoved > 0) await reloadAllStores();
    if (merged.dirty) syncService.triggerDebouncedSave();
  }

  /**
   * The Drive-side housekeeping run at EVERY successful open terminus — the
   * authoritative load path AND the #61 open-guard SKIP path — so the two can
   * never drift (Requirement 12). The `google_drive` gate lives INSIDE, not at
   * the call sites, so a new line here cannot be forgotten on one path.
   * `markPodCreated` is included per its own contract (authStore): call it at
   * every terminus that reads a pod, or the user is stranded on the
   * create-recovery screen and `app.onboardingZombieState` false-fires.
   */
  async function runPostLoadDriveHousekeeping(): Promise<void> {
    if (syncService.getProviderType() === 'google_drive') {
      setupTokenExpiryHandler();
      updateProviderEmailAfterLoad();
      await reconcileDriveTokenForMember();
    }
    setupAutoSync();
    useAuthStore().markPodCreated();
    // LAST, once the open is fully set up. Not Drive-specific despite this function's
    // name: it is the single successful-open terminus (merge, open-guard skip, join/kit,
    // cached-key paths), so it is where the session's AUTHORITATIVE load of the pod is
    // known. Registry owner sync waits for it.
    const loadedFamilyId = useFamilyContextStore().activeFamilyId;
    if (loadedFamilyId) ownerSync.onAuthoritativeLoad(loadedFamilyId);
  }

  /**
   * Load data from the currently configured sync file.
   * For V4 files: parses envelope, tries to unlock with cached FK or password.
   * @param options.merge - If true, CRDT merge remote doc with local doc.
   */
  async function loadFromFile(
    options: {
      merge?: boolean;
      /**
       * The human chose THESE bytes over this device's document, having been
       * shown what is discarded. Two effects, both scoped to this one call:
       * the remote-blocked latch is bypassed (it is the thing being resolved),
       * and the lineage basis becomes `user-file`, which never blocks.
       */
      userChoseThisFile?: boolean;
      /**
       * The `remoteChanged()` answer that decided this read (requirement 14):
       * `load()` adopts it as its pending marker instead of probing Drive again.
       */
      probed?: ChangeResult;
    } = {}
  ): Promise<{
    success: boolean;
    needsPassword?: boolean;
    reason?: 'auth' | 'not-found' | 'error';
  }> {
    const merging = !!options.merge;
    const chosenByUser = !!options.userChoseThisFile;

    // Latched: this device has already established it cannot read the remote,
    // and every retry re-downloads megabytes to fail identically. This is the
    // door the login flow's "Try again" and `ensureStaged` use, so without it
    // that button was an unbounded re-download loop with a critical report per
    // press. Reported as a plain failure; the honest message is already on
    // screen from the attempt that latched.
    // THROW, never a bare `{success:false}`. A plain failure strips the payload
    // class from every consumer downstream: `requestPermission` returns
    // `{granted:true, loaded:false}` with no `payloadError` (so Settings' Reload
    // becomes a silent no-op), `LoadPodView` falls back to "check you picked the
    // right file", and App.vue's path 1b never reaches its `PayloadLoadError`
    // branch — landing instead on the generic overlay whose CTA is Clear Data,
    // which deletes the one copy of the edits this latch exists to protect.
    const blocked = remoteUnreadable();
    // ⚠️ The user's explicit choice is what RESOLVES this latch, so it must not
    // be refused by it. Scoped to this call: nothing else bypasses the breaker.
    if (blocked && !chosenByUser) throw blocked;

    // The single read chokepoint for the login flow (single-family auto-select +
    // FamilyPicker). On the post-consent redirect return the Google token may still
    // be mid-exchange; settle it (shared, once) before the first Drive read so a
    // "token still settling" transient isn't misread as a hard load failure. No-op
    // once settled / on native. See docs/plans/2026-07-07-ios-redirect-auth-race.md.
    await whenRedirectAuthSettled();

    // ⚠️ CANCEL, BUT REMEMBER (audit C12). The merge branch cancels the pending save for
    // a quiet window; every SUCCESS exit below re-arms whatever the merge left to publish,
    // but a failure exit (a read error, `auth`, `not-found`, `needsPassword`, a throw) used
    // to drop the intent outright, leaving a local edit with nothing scheduled to push it.
    // `finally` puts it back unless a success exit cleared the flag.
    let restorePendingSave = false;
    if (merging) {
      isReloading = true;
      restorePendingSave = syncService.cancelPendingSave();
    }

    // ⚠️ CAPTURE BEFORE `load()`. `load()` used to null `remoteBaseline` and
    // re-seed it with `headsFp: null` (since requirement 17 it leaves the
    // baseline alone, but the capture stays: it is the honest value either
    // way). Asking for the fingerprint AFTER the download then always
    // answered null → `docPushedAgainst(null)` → 'dirty' → the terminus-4 guard
    // could only ever BLOCK. The moment any device published a compaction,
    // every peer's poll threw, latched and stopped, and a manual Refresh looped
    // (the retry clears the latch, the next poll re-blocks) — the "no peer ever
    // adopts, so a compaction can never propagate" outcome `podLineage.ts`
    // warns about. The honest question is "as of the last thing we KNEW Drive
    // held, is our document ahead?", and that is this value, read here.
    const baselineFpBeforeLoad = syncService.getRemoteBaselineHeadsFp();
    // THIS call's read: its confirm and rollback settle it and no other (reads can overlap).
    const ticket: ReadTicket = { read: null };

    try {
      console.log('[syncStore.loadFromFile] calling syncService.load()...');
      const probed = options.probed;
      const text = await syncService.load(probed ? { probed, ticket } : { ticket });
      console.log('[syncStore.loadFromFile] load returned', text ? `${text.length} chars` : 'null');
      if (!text) {
        const lastError = syncService.getState().lastError;
        if (lastError?.startsWith('DriveApiError:404:')) {
          if (syncService.getProviderType() === 'google_drive') {
            // A Drive 404/403 means "not accessible to THIS caller" — an
            // expired/unauthenticated token yields the SAME 404 as a genuinely
            // missing file (Google masks permission-denied as not-found,
            // driveService.ts). When our token is invalid this is
            // auth-masked-as-404: surface the reconnect banner and return
            // 'auth', never the alarming `driveFileNotFound` "your data is
            // missing" state. Only flag a true missing file when the token IS
            // valid — self-correcting, since after reconnect a genuinely-gone
            // file 404s again WITH a valid token and is then flagged not-found.
            // (Root-caused 2026-07-15: a wife's long-idle iPhone lost its
            // refresh token, so a cold-load 404 showed the data-loss overlay.)
            if (!isTokenValid()) {
              scheduleColdStartReconnectEscalation(lastError);
              return { success: false, reason: 'auth' };
            }
            driveFileNotFound.value = true;
            showSaveFailureBanner.value = true;
            stopFilePolling();
          }
          return { success: false, reason: 'not-found' };
        }
        // Don't fire showGoogleReconnect here. Real auth failures are surfaced
        // by the expiry-callback chain (`setupTokenExpiryHandler`) — that's
        // the single place that should promote the user to a reconnect banner.
        // Other failures (transient network blip, 5xx, brief SW-activation
        // race) shouldn't show a "session expired" prompt — polling will
        // retry on its next cycle.
        if (syncService.getProviderType() === 'google_drive') {
          console.warn(
            '[syncStore.loadFromFile] Drive read returned no text — letting polling/retry recover. lastError:',
            lastError
          );
        }
        // Classify the failure so the sign-in flow (LoginPage.handleFamilySelected)
        // can offer a focused reconnect for an expired/absent token instead of the
        // generic provider+file picker. `isAuthTransientSyncError` is the single
        // matcher for the TokenExpiredError "silent refresh failed" message shape.
        return {
          success: false,
          reason: isAuthTransientSyncError(lastError) ? 'auth' : 'error',
        };
      }

      // `parseBeanpodV4` validates the version itself and throws a TYPED error
      // for a version this build does not know, so the now-deleted version-sniff
      // pre-call was a second full JSON.parse of the whole multi-megabyte file
      // purely to read one field, then thrown away.
      const remoteEnvelope = parseBeanpodV4(text);
      // Requirement 15: the fingerprint of the envelope Drive holds, for the confirm below.
      // Taken BEFORE the merge RPC, so no await sits between the merge and its commit.
      const driveEnvelopeFp = await syncService.envelopeFingerprintOrNull(remoteEnvelope);

      // If we already have a family key, the worker decrypts + merges/adopts.
      // Captured ONCE, here, where the ref is provably non-null: everything
      // below is `await`-separated, and a ref read after an await narrows to
      // nothing and can genuinely have changed (a family switch, a sign-out).
      const liveKey = familyKey.value;
      if (liveKey) {
        try {
          // FAIL-SAFE DEFAULTS. This block is shared by the merge AND replace
          // branches, and the replace branch goes through
          // `replaceDocWithCacheRecovery`, which returns nothing — so `changed`
          // is genuinely unknown there. Defaulting both to `true` means an
          // unknown outcome re-projects and re-uploads exactly as it does today;
          // only the merging branch, which has real heads-derived answers, is
          // allowed to narrow them to `false`.
          let changed = true;
          let dirty = true;
          // #65: the heads of the bytes DRIVE HOLDS, for the open-guard baseline.
          // Same fail-safe default as above but inverted in form: `null` means "we
          // cannot prove what Drive holds", which makes the next open decline to
          // skip.
          //
          // BOTH branches below now supply it. The replace branch used to leave it
          // null, reasoning that `replaceDocWithCacheRecovery` re-applies unsynced
          // cache changes so "our doc is knowably AHEAD of Drive and no fingerprint
          // may be claimed". That conflated two different facts and was a bug (see
          // PERFORMANCE.md §10): this fingerprint records what DRIVE holds, not what
          // our doc holds, and being ahead of Drive is precisely what #65's own
          // `unpushedLocalChangesCheck` already reports as `unpushed-local-changes`.
          // Because the commit at terminus 1 is last-write-wins (C10b) and EVERY
          // cold open takes the replace branch (every `loadFromFile()` call site
          // outside the poll paths passes no `merge`), the null also overwrote the
          // good fingerprint `doSave` had recorded — so the skip could never fire on
          // the open path at all. Measured in prod on R10: zero skips in 44h.
          let driveHeads: readonly string[] | null = null;
          if (merging) {
            // ⚠️ THE GUARD RUNS IN THE WORKER (see terminus 1). This branch
            // merged foreign bytes into the live document with NO guard at all
            // until 2026-09-05, and the poll paths reach it — so a compacted
            // pod arriving here was CRDT-merged across lineages. That is not a
            // coin flip: `Automerge.from` renumbers opIds, so for every
            // collection added by a later `migrateDoc` the OLD lineage wins
            // DETERMINISTICALLY (measured 60/60), silently reverting every
            // post-compaction edit and republishing the hybrid fleet-wide.
            //
            // `baselineFpBeforeLoad` is captured BEFORE `syncService.load()`,
            // which used to null the baseline and re-seed a null fingerprint —
            // reading it after the download could only ever answer "unknown",
            // which is `dirty`, which BLOCKS. That made the guard unable to ever
            // adopt, so no peer could take a compaction and none could
            // propagate.
            const mergeResult = await docClient.mergeRemoteEnvelope(
              remoteEnvelope,
              remoteEnvelope.familyId,
              { kind: 'baseline', heads: decodeHeadsFingerprint(baselineFpBeforeLoad) }
            );
            if (mergeResult.action === 'kept-local') {
              // Our unpublished compaction stands; the next save carries it up.
              keepLocalDocumentAndAdoptEnvelopeKeys(remoteEnvelope, liveKey);
              restorePendingSave = false; // the helper armed the publish
              return { success: true }; // commit NO baseline — see the helper
            }
            // ⚠️ THE POLL TERMINUS WAS SILENT, and it is the path a reconnecting
            // peer actually takes. Until now the app had exactly TWO
            // `logMergeTerminus` call sites — the open terminus and the save-path
            // one — so an `adopted` or `rebased` outcome HERE reached CloudWatch
            // as nothing at all. That is why a peer that silently dropped its
            // offline work produced no telemetry: the event that would have named
            // it was never emitted on this branch. Same level rule and the same
            // `replayed`/`conflicts` fields as the other two, so one filter reads
            // all three.
            docClient.logMergeTerminus('poll terminus', mergeResult, remoteEnvelope.familyId);
            // `?? true` is deliberate, not defensive noise: an absent field means
            // we do not KNOW the outcome, and both unknowns must resolve to the
            // safe direction — re-project rather than show stale data, re-upload
            // rather than drop a local change. (It also keeps older/partial test
            // doubles honest instead of silently disabling the reload.)
            changed = mergeResult.changed ?? true;
            dirty = mergeResult.dirty ?? true;
            // NOT `dirty ? null : mergeResult.heads`: `mergeRemoteEnvelope`'s adopt
            // branch hardcodes `dirty: false` while `migrateDoc` may have moved the
            // doc, so `heads` can be strictly ahead of Drive. `remoteHeads` is
            // captured from the unmigrated decrypted remote and is sound on both
            // branches.
            driveHeads = mergeResult.remoteHeads ?? null;
          } else {
            // Replace: adopt remote (+ recover any unsynced cache) to prevent loss.
            const famId = useFamilyContextStore().activeFamilyId;
            if (famId) {
              const recovered = await replaceDocWithCacheRecovery(
                remoteEnvelope,
                famId,
                liveKey,
                chosenByUser
              );
              if (recovered === KEPT_LOCAL) {
                // We hold the newer lineage. The helper adopted the remote's key
                // dicts and armed the publish; everything below would undo that —
                // `commitRemoteBaseline` nulls a good fingerprint (so
                // `isFullySynced` can never be true again), `reloadAllStores`
                // calls `cancelPendingSave`, and `confirmRemoteMerged` certifies
                // a baseline this document provably does not contain.
                restorePendingSave = false;
                return { success: true };
              }
              driveHeads = recovered;
            } else {
              // No cache to recover — adopt the remote wholesale.
              // This branch adopts Drive's document verbatim (nothing local survived
              // the drop), so `remoteHeads` is exactly as sound here as on the merging
              // branch. Discarding it would forfeit the next skip and log a WARN-level
              // fail-open on an open that converged perfectly.
              // ⚠️ `no-local-document`, NOT `user-file`. This is a
              // cross-family safety install: the worker may be holding a
              // DIFFERENT family's document, and there is nothing of THIS
              // family to preserve. Saying `user-file` would let a `same`
              // verdict return `merge`, CRDT-merging the remote into a foreign
              // family's document — durable cross-family corruption. Two
              // orthogonal questions, two arms.
              const adopted = await docClient.mergeRemoteEnvelope(
                remoteEnvelope,
                remoteEnvelope.familyId,
                { kind: 'no-local-document' }
              );
              driveHeads = adopted.remoteHeads ?? null;
            }
          }

          // Update envelope and ensure syncService has the family key.
          // `replaceEnvelope` merges in local-only key entries (rotate-key
          // writes that may not be on the fetched envelope yet) — see the
          // envelope-replacement invariant near the top of this file.
          const { envelope: merged, needsPublish: envelopeNeedsPublish } =
            replaceEnvelopeTracked(remoteEnvelope);
          // `liveKey`, not `familyKey.value!` — this is the terminus of the
          // NORMAL branch, reached after a multi-megabyte network read, and the
          // ref can genuinely have gone null in that window (a sign-out nulls it
          // AFTER `syncService.reset()`, so the assertion handed `setFamilyKey`
          // an undefined key, posted it to the worker, and re-seeded the
          // departed family's envelope over the one `reset()` had just cleared).
          // The other two branches were converted; this one was missed.
          syncService.setFamilyKey(liveKey, merged);

          // Terminus 1 (#61 C10): the worker's doc now provably contains the remote
          // state `syncService.load()` sampled BEFORE the download, so confirm it:
          // learn that marker and commit it as the durable open-guard baseline
          // (unless an overlapping save committed a newer one meanwhile).
          // Zero-network (a worker RPC).
          // ⚠️ HERE, STRAIGHT AFTER THE MERGE (requirement 17), not after the
          // reloads below: they are awaited and can throw, and a throw must not
          // roll back (in `finally`) a baseline that did merge. With Drive's envelope
          // fingerprint: when the merge left us holding key material the file lacks,
          // ours differs from it and the clean skip uploads.
          syncService.confirmRemoteMerged(ticket.read, driveHeads, driveEnvelopeFp);

          // `dirty` is derived purely from Automerge doc heads, so it can NEVER be
          // true for an envelope-only change. But a save publishes the envelope key
          // dicts too, and `replaceEnvelope` has just merged in any local-only
          // entries (a passkey enrolled while Drive was unreachable, a rotate-key
          // write). Those are documented as "riding the next successful save"
          // (PasskeySettings.vue, LoadPodView.vue), so the save trigger must
          // consider them or the passkey never reaches Drive and the member cannot
          // unlock the pod from another device. Revocations (#77) ride the same signal:
          // a count cannot see them, so `mergeEnvelopes` decides.
          const envelopeGainedLocalKeys = envelopeNeedsPublish;

          lastSync.value = toISODateString(new Date());

          if (changed) await reloadAllStores();

          if (merging) {
            // Runs unconditionally, NOT gated on `changed`. It is a read-mostly scan
            // that mutates only when it finds something, and it is the self-heal for
            // duplicates that already exist — including a dedup interrupted midway
            // (it deletes one row at a time). A warm-cache single-device user takes
            // this path with `changed === false` on every open, so gating it here
            // would mean those duplicates are never swept at all.
            const dupsRemoved = await deduplicateRecurringTransactions();
            if (dupsRemoved > 0) {
              await reloadAllStores();
            }

            // Re-upload when the converged doc still carries local changes the remote
            // lacks. This is a CONSISTENCY fix, not the write-coalescing the ADR-032
            // addendum forbids: `dirty === false` means local and remote already
            // agree, so the write would publish nothing. The other three save call
            // sites have always gated on `dirty`; this one was the outlier.
            //
            // `dupsRemoved` is NOT redundant with `dirty`, and this is subtle: the
            // dedup's own mutations DO arm a save via `localChangeHandler`, but
            // `reloadAllStores()` calls `syncService.cancelPendingSave()` — so the
            // reload two lines above silently discards it. Without this term the
            // deletions live only in the local doc + cache, Drive keeps the
            // duplicates, and every other device keeps showing them.
            if (dirty || dupsRemoved > 0 || envelopeGainedLocalKeys) {
              syncService.triggerDebouncedSave();
            }
          } else if (dirty || envelopeGainedLocalKeys) {
            // ⚠️ THE REPLACE BRANCH NEEDS THIS TOO — the third instance of one
            // bug. `replaceDocWithCacheRecovery` arms a publish when the merge
            // left us ahead of Drive (an adopt whose `migrateDoc` emitted a real
            // change is the common case), and `reloadAllStores()` twenty lines
            // above calls `cancelPendingSave()` and drops it. The re-arm below
            // it was written inside `if (merging)`, which is false on EVERY
            // cold open, so the delta never reached Drive and #65 reported
            // `unpushed-local-changes` on every open forever with nothing ever
            // repairing it. The same shape was fixed at the two cold-boot
            // decrypt paths; this is the one that was left.
            syncService.triggerDebouncedSave();
          }

          restorePendingSave = false; // the merge's own `dirty` arm decided above
          await runPostLoadDriveHousekeeping();
          return { success: true };
        } catch (e) {
          // A payload failure is NOT a credential problem, and swallowing it
          // here is what made the honest message unreachable on the path a
          // memory-limited tablet actually takes: this catch turned it into a
          // console.warn, then returned `needsPassword: true` — a lie, the key
          // was in hand — which routed the user to a password prompt for a
          // failure no password can fix, and pinned the multi-megabyte envelope
          // in `pendingEncryptedFile` on the way. Let it out; App.vue and the
          // resume flow both classify it.
          if (isRemoteBlocker(e)) {
            // ⚠️ THE OTHER HALF, and it is the one that loses other people's
            // data. `syncService.load()` holds this revision as a pending
            // marker; the rollback discards it AND nulls the baseline, so the
            // next change check reads rather than letting a save write a full
            // base over a remote this document could not take. (After the
            // confirm above the rollback is a no-op: what merged stays
            // committed.) Roll it back, and latch — this is the
            // Drive cohort's read path, which never goes through
            // `fetchAndMergeRemote` and so never armed the breaker.
            syncService.rollbackRemoteMarker(ticket.read);
            syncService.noteRemoteBlocked(e);
            throw e;
          }
          console.warn('[syncStore] Failed to decrypt with current FK, may need re-auth:', e);
        }
      }

      // No family key or decryption failed — store as pending
      const provider = syncService.getProvider();
      stagePendingFile({
        envelope: remoteEnvelope,
        driveFileId: provider?.getFileId() ?? undefined,
        driveFileName: provider?.getDisplayName(),
        driveAccountEmail: provider?.getAccountEmail() ?? undefined,
      });
      return { success: false, needsPassword: true };
    } finally {
      // ⚠️ TOTAL, not per-branch. `syncService.load()` samples the remote's
      // revision BEFORE the download into a pending marker, and only two of
      // this function's exits called confirm or rollback. A transient read
      // failure, an `auth` return, a `not-found` return or the `needsPassword`
      // return would otherwise leave that marker outstanding for a later
      // confirm to learn. Rolling back anything still pending at exit makes
      // every path safe by construction; `confirmRemoteMerged` has already
      // cleared it on the one path that earned it, so a throw after the
      // confirm leaves the committed baseline alone (requirement 17).
      syncService.rollbackRemoteMarker(ticket.read);
      if (merging && isReloading) {
        isReloading = false;
      }
      if (restorePendingSave) syncService.triggerDebouncedSave();
    }
  }

  /**
   * Open file picker to select a new file, load its data, and set it as sync target.
   */
  async function loadFromNewFile(): Promise<{
    success: boolean;
    needsPassword?: boolean;
    payloadError?: RemoteBlocker;
    /** The person dismissed the OS picker: say nothing. */
    cancelled?: true;
  }> {
    const result = await syncService.openAndLoadFile();

    if (result.needsPassword && result.envelope) {
      stagePendingFile({
        envelope: result.envelope,
        fileHandle: result.fileHandle,
        provider: result.provider,
      });
      return { success: false, needsPassword: true };
    }

    if (result.success) {
      needsPermission.value = false;
      lastSync.value = toISODateString(new Date());
      await reloadAllStores();
      await settingsRepo.saveSettings(
        {
          syncEnabled: true,
          syncFilePath: fileName.value ?? undefined,
        },
        { preserveTimestamp: true }
      );
      setupAutoSync();
    }
    // The classified failure travels; a bare `{ success: false }` here is how
    // picking an unreadable file showed the user NOTHING in Settings. So does
    // `cancelled`, or an ordinary Escape reads as a failure at every caller.
    return {
      success: result.success,
      payloadError: result.payloadError,
      ...(result.cancelled ? { cancelled: true as const } : {}),
    };
  }

  /**
   * Load a file that was dropped onto the drop zone (drag-and-drop).
   */
  async function loadFromDroppedFile(
    file: File,
    fileHandle?: FileSystemFileHandle
  ): Promise<{
    success: boolean;
    needsPassword?: boolean;
    payloadError?: RemoteBlocker;
    cancelled?: true;
  }> {
    const result = await syncService.loadDroppedFile(file, fileHandle);

    if (result.needsPassword && result.envelope) {
      stagePendingFile({
        envelope: result.envelope,
        fileHandle: result.fileHandle,
        provider: result.provider,
      });
      return { success: false, needsPassword: true };
    }

    if (result.success) {
      needsPermission.value = false;
      lastSync.value = toISODateString(new Date());
      await reloadAllStores();
      await settingsRepo.saveSettings(
        {
          syncEnabled: true,
          syncFilePath: fileName.value ?? undefined,
        },
        { preserveTimestamp: true }
      );
      setupAutoSync();
    }
    // The classified failure travels; a bare `{ success: false }` here is how
    // picking an unreadable file showed the user NOTHING in Settings. So does
    // `cancelled`, or an ordinary Escape reads as a failure at every caller.
    return {
      success: result.success,
      payloadError: result.payloadError,
      ...(result.cancelled ? { cancelled: true as const } : {}),
    };
  }

  /**
   * Unlock a pending encrypted file with a password.
   * This is the V4 equivalent of decryptPendingFile.
   *
   * The password is used to derive a member wrapping key, which unwraps the
   * family key. The family key then decrypts the Automerge binary payload.
   */
  async function decryptPendingFile(
    password: string,
    /**
     * ⚠️ CONSENT TRAVELS WITH THE CALL, FROM THE SITE THAT OBTAINED IT.
     *
     * `true` only from Settings → Family Data Options, whose confirmation reads
     * "This will replace all local data with the contents of the selected file
     * and set it as your data file." That sentence IS the `user-file` lineage
     * context, which never blocks and turns `ours-newer` into a wholesale adopt.
     *
     * It was briefly a `userChose` marker stored on `pendingEncryptedFile`, and
     * that was wrong twice over. `loadFromNewFile` has FOUR callers — Settings,
     * `LoadPodView`, `JoinPodView` and `manualImport` — and only the first
     * confirms anything, so the login-screen file picker armed a destructive
     * adopt with no dialog ever rendered. And a marker on the ref OUTLIVES the
     * flow that set it: `clearPendingEncryptedFile` has one call site in the
     * whole app, so a cancelled decrypt left it armed for the silent
     * trusted-device probe, the biometric unlock and the PIN path to spend — a
     * person answering "prove it's you", not "replace all my data". Same failure
     * as the module-level one-shot before it; storing it on a ref merely made
     * the lifetime longer.
     */
    opts: {
      userChoseThisFile?: boolean;
      /**
       * RESTORE, not move: replace the DOCUMENT from the picked file but leave
       * the family on its existing pod (provider, fileId, Drive binding,
       * registry pointer). Passed only from Settings' confirmed load-file
       * dialog, and only when this family actually HAS a pod — see
       * `installPendingProvider`, which enforces the same predicate.
       *
       * ⚠️ DELIBERATELY ABSENT FROM `decryptPendingFileWithKey`. That is the
       * passkey / biometric / trusted-device / PIN path, none of whose callers
       * is a restore surface; it has no `opts` bag on purpose (see its own
       * comment) and this must not become the reason to give it one.
       */
      keepCurrentPod?: boolean;
    } = {}
  ): Promise<{
    success: boolean;
    /**
     * DEVELOPER-FACING. May be a raw exception message, so it must never be rendered —
     * `errorKey` is for that. Kept because three callers BRANCH on it, two of them on the
     * exact literal `'Incorrect password'` (`SettingsPage.vue`, `syncStore` resume).
     */
    error?: string;
    /**
     * The translated message for THIS failure, when it was a credential failure.
     * Render this. Absent for failures that have no user-facing sentence of their own,
     * where the caller's own fallback applies.
     */
    errorKey?: UIStringKey;
    /** The document revokes the credential that opened the file (R5.23). Render `errorKey`. */
    credentialRevoked?: boolean;
    memberIds?: string[];
    /** True when the FAMILY RECOVERY PASSPHRASE (not a member password) unlocked the
     *  file — identity is NOT established; callers must route to a person pick/prove. */
    viaRecoveryPassphrase?: boolean;
    /**
     * Set when the envelope decrypted but the payload could not be loaded as a
     * usable Automerge doc. Lets the caller distinguish that from a wrong
     * password / network failure when picking the user-facing message.
     *
     * Carries the ERROR, not a flag per class: consumers branch on
     * `instanceof` (`CorruptPayloadError` = bad bytes, `PayloadTooLargeError` =
     * this device ran out of memory), so a future sibling needs no new field.
     *
     * ⚠️ `RemoteBlocker`, not `PayloadLoadError`. The lineage guard now throws
     * in the worker, so a `PodLineageError` reaches this path too — and when
     * this field was payload-only, a lineage block arrived with it UNSET, which
     * `LoadPodView` reads as a stale credential and answers by deleting the
     * device's cached family key. Every blocker answers `inlineMessageKey`;
     * only the payload family answers `keyMayBeWrong`, so that question stays
     * behind an `instanceof`.
     */
    payloadError?: RemoteBlocker;
  }> {
    const pending = pendingEncryptedFile.value;
    if (!pending) {
      return { success: false, error: 'No pending encrypted file' };
    }

    // Saves are held from here to `installPendingProvider` when this is another
    // family's file (audit C3); released in `finally` on every exit.
    let decryptGuard: ReturnType<typeof beginPendingDecrypt> | null = null;
    try {
      // Try to unwrap the family key using the password. memberIds is the
      // list of every member whose wrappedKey successfully unwrapped with
      // this password — typically 1, but >1 if multiple members happen to
      // share the same password. Callers must NOT assume the first id is
      // the authenticated user; they should use it for auto-sign-in only
      // when length === 1.
      const {
        familyKey: fk,
        memberIds,
        viaRecoveryPassphrase,
      } = await tryUnwrapFamilyKey(pending.envelope, password);

      // Captured before the adoption below switches the active family — the same
      // reason `SettingsPage` captures it before calling us. Afterwards there is
      // nothing left to compare against.
      const familyIdBeforeAdoption = useFamilyContextStore().activeFamilyId;

      // Hoisted above the post so the actor can be derived for the RIGHT family
      // — a pure move, no behaviour change.
      const famId = pending.envelope.familyId || useFamilyContextStore().activeFamilyId;
      // BEFORE the worker gets the new key: from this line the worker may hold the new
      // family's document while the old family's provider is still bound.
      decryptGuard = beginPendingDecrypt(pending);
      // R5.23: the members whose password wrap opened the file. The family recovery passphrase
      // opens none (`memberIds` is empty): it is no member's credential, and no revocation
      // names it.
      const opened: OpeningCredential[] = memberIds.map((id) => ({
        kind: 'wrap',
        field: 'wrappedKeys',
        key: id,
      }));
      if (!(await admitOpeningCredentials(pending, famId, opened, decryptGuard))) {
        return REVOKED_CREDENTIAL;
      }
      // Post the just-unwrapped key + the stable actor so it can decrypt + merge. Cross-family,
      // this first waits for any save or merge still running under the old family.
      await decryptGuard.postKey(fk, famId ?? '');

      // Adopt the payload (+ recover any unsynced cache) to prevent data loss.
      if (famId) {
        // The helper may arm a publish (kept-local, an adopt whose migration
        // emitted a change, or a rebase that replayed offline work). The
        // `reloadAllStores()` below cancels it and puts it back — see the
        // comment on that cancel. Nothing to track here.
        await replaceDocWithCacheRecovery(pending.envelope, famId, fk, !!opts.userChoseThisFile);
      } else {
        // ⚠️ `no-local-document`: no `familyId`, so nothing of this family is
        // installed and the lineage question is moot. Never `user-file` — that
        // would permit a merge into whatever document the worker holds.
        await docClient.mergeRemoteEnvelope(pending.envelope, pending.envelope.familyId, {
          kind: 'no-local-document',
        });
      }

      // R5.23, after the merge that hands main the document's revocation mirror.
      const standing = await admitOpeningCredentials(pending, famId, opened, decryptGuard);
      if (!standing) return REVOKED_CREDENTIAL;
      // Two members sharing a password, one of them revoked: only the other is "who you are".
      const liveMemberIds = standing.flatMap((c) => (c.kind === 'wrap' ? [c.key] : []));

      // Set the family key and envelope. `replaceEnvelope` is the safe path
      // (merges any local-only entries); at this point `envelope.value` is
      // typically null (fresh decrypt), so the merge is a no-op — but using
      // the uniform pattern keeps the invariant grep-checkable.
      // ⚠️ A DIFFERENT FAMILY'S ENVELOPE IS CLEARED FIRST (audit C3), so not one of its
      // wraps, invites or its recovery passphrase can be carried into this file.
      if (decryptGuard.crossFamily) clearEnvelope();
      familyKey.value = fk;
      const mergedEnvelope = replaceEnvelope(pending.envelope);
      syncService.setFamilyKey(fk, mergedEnvelope);

      // Adopt family identity — ensure the file's family is registered and active
      const { getActiveFamilyId } = await import('@/services/indexeddb/database');
      let activeFamilyId = getActiveFamilyId();
      const familyCtx = useFamilyContextStore();
      const fileFamilyId = pending.envelope.familyId;

      if (fileFamilyId) {
        // Register the family if it's not yet in the local registry
        const isKnown = familyCtx.allFamilies.some((f) => f.id === fileFamilyId);
        if (!isKnown) {
          await familyCtx.createFamilyWithId(
            fileFamilyId,
            pending.envelope.familyName ?? 'My Family'
          );
        } else if (fileFamilyId !== familyCtx.activeFamilyId) {
          await familyCtx.switchFamily(fileFamilyId);
        }
        activeFamilyId = fileFamilyId;
      } else if (activeFamilyId && activeFamilyId !== familyCtx.activeFamilyId) {
        await familyCtx.switchFamily(activeFamilyId);
      }

      // Bind Google Auth to this family. initializeAuth now performs the
      // guarded pending→family migration itself (single source of truth), so
      // no separate migratePendingRefreshToken call is needed here.
      if (activeFamilyId && pending.driveFileId) {
        await initializeAuth(activeFamilyId);
      }

      await installPendingProvider(pending, activeFamilyId, opts.keepCurrentPod === true);
      // Provider and envelope now name the same family: saves may run again.
      decryptGuard.succeeded();

      // Clear pending
      pendingEncryptedFile.value = null;
      needsPermission.value = false;
      lastSync.value = toISODateString(new Date());

      // The worker owns the cache: replaceDocWithCacheRecovery already opened the
      // cache DB + persisted the merged doc, and setFamilyKey seeded the envelope
      // cache — no main-thread persist needed here.

      // Update settings
      await settingsRepo.saveSettings(
        {
          syncEnabled: true,
          encryptionEnabled: true,
          syncFilePath: fileName.value ?? undefined,
        },
        { preserveTimestamp: true }
      );

      // Cache exported family key so auto-decrypt works after page refresh.
      // Force-cache when decrypting a pending file (user entered password on this device).
      // NON-FATAL (review R2-F1): the decrypt already succeeded and the pending file is
      // consumed — a cache failure (registry IDB blocked, v6-upgrade race, private
      // mode) must never fail the open, or LoadPodView's success:false handling would
      // destroy the still-valid trusted key. Same treatment as createNewFile step 7.
      try {
        const settingsStore = useSettingsStore();
        if (familyCtx.activeFamilyId && fk) {
          const exported = await getExportedFamilyKey();
          if (exported) {
            await settingsStore.cacheFamilyKey(exported, familyCtx.activeFamilyId, {
              force: true,
            });
          }
        }
      } catch (cacheErr) {
        reportError({
          surface: 'login-flow',
          message: 'cacheFamilyKey after decryptPendingFile failed (non-fatal)',
          error: cacheErr,
          severity: 'warning',
          context: { action: 'cache_after_decrypt_failed' },
        });
      }

      // ⚠️ IDENTITY BEFORE ROSTER. `reloadAllStores()` → `familyStore.loadMembers`
      // resolves who you are against the roster it just loaded, and on a
      // cross-family load the answer it finds is the PREVIOUS family's member:
      // present, authenticated, and absent from this pod. `resolveSessionMember`
      // correctly refuses to fall through to the owner (that IS the escalation it
      // exists to stop) and rejects the session — so the app rendered with every
      // permission false, no sidebar and no Family Data section, until the caller
      // signed in a tick later and a reload re-derived it.
      //
      // Binding it HERE, before the roster loads, means the rejection never fires
      // rather than firing and being repaired. `memberIds` is the answer to "who
      // are you here" and it is EARNED: it lists the members whose wrapped key
      // this password just opened. Its own contract is to be trusted only when
      // there is exactly one — more than one and we cannot say which person this
      // is, so we bind nobody and let the caller ask.
      const adoptedFamilyId = familyCtx.activeFamilyId;
      // ⚠️ A GENUINE SWITCH, NOT A FIRST LOAD. `familyIdBeforeAdoption` is null
      // on every cold-boot path — `LoadPodView`, the join flow, the login flow,
      // all of which reach this same function — so testing only "the id changed"
      // fired the bind for a device that had no previous family at all. Those
      // paths own identity through their own sign-in, and one of them
      // (`LoadPodView`) continues to a person picker when that sign-in FAILS,
      // which would have left this bind naming the member the sign-in just
      // refused. Only a switch AWAY from a family we were already in has a stale
      // binding to get ahead of.
      const switchedAwayFromAFamily =
        familyIdBeforeAdoption !== null && adoptedFamilyId !== familyIdBeforeAdoption;
      if (switchedAwayFromAFamily && liveMemberIds.length === 1) {
        const { useFamilyStore } = await import('@/stores/familyStore');
        useFamilyStore().preselectSessionMember(liveMemberIds[0]!);
      }

      // Reload all stores. It restores any publish the merge armed, so a
      // document this device alone holds still reaches Drive.
      await reloadAllStores();

      // Arm auto-sync
      setupAutoSync();

      return { success: true, memberIds: liveMemberIds, viaRecoveryPassphrase };
    } catch (e) {
      const errorMessage = (e as Error).message;
      // ⚠️ ANY BLOCKER. The lineage guard throws in the WORKER now, so a
      // `PodLineageError` reaches this password path too; without this arm it
      // latched nothing, surfaced nothing, and reported nothing.
      if (isRemoteBlocker(e)) {
        // ⚠️ DO NOT null `pendingEncryptedFile` here to release the payload.
        // It looks like an easy memory win and it breaks the UI that is on
        // screen at that exact moment: `LoadPodView` keeps its decrypt modal
        // open (it only closes on success) and every computed it binds reads
        // through this ref, so the family name, the member count and — the one
        // that matters — the recovery-kit escape hatch all vanish just as the
        // user needs them, and a retry renders the untranslated
        // 'No pending encrypted file'. The envelope is released normally when
        // the flow ends.
        notePodUnopenable(e);
        return { success: false, error: errorMessage, payloadError: e };
      }
      // `errorKey` is ADDED, never a repurposing of `error`. Three callers BRANCH on
      // `error`'s developer-facing string — `SettingsPage.vue` distinguishes a wrong
      // password by that exact literal, and `useJoinFlow`'s `asJoinDecryptError` reads it
      // — while only the two login surfaces RENDER it. Adding a field leaves all three
      // untouched and makes the render paths explicit.
      const errorKey = e instanceof UnlockFailedError ? e.messageKey : undefined;
      if (errorMessage.includes('Incorrect password') || e instanceof UnlockFailedError) {
        return {
          success: false,
          error: errorKey === 'password.decryptionError' ? 'Incorrect password' : errorMessage,
          errorKey,
        };
      }
      return { success: false, error: errorMessage };
    } finally {
      // Every exit releases a hold this call took (idempotent after the success path's), and
      // a failure past the key swap restores the previous family first (round 3).
      await decryptGuard?.finish();
    }
  }

  /**
   * Load data from the local persistence cache (IndexedDB).
   * Used as a fallback when the beanpod file needs permission on page refresh.
   * Imports the family key directly from a base64-encoded raw key.
   */
  /**
   * Best-effort (B): reconcile the bound member's Drive refresh token between
   * the local store and the encrypted beanpod, newer-`issuedAt` wins. Called
   * AFTER `reloadAllStores()` so `currentMember.googleAccountEmail` is resolvable.
   * Self-gates (no bound Drive account / no doc / no token → no-op) and never
   * throws into the load path. See `driveTokenRecovery`.
   */
  async function reconcileDriveTokenForMember(): Promise<void> {
    try {
      const email = useFamilyStore().currentMember?.googleAccountEmail;
      await reconcileDriveTokenWithDoc(email);
    } catch (e) {
      console.warn('[syncStore] Drive token reconcile skipped:', e);
    }
  }

  // ⚠️ Deliberately PAYLOAD-ONLY, unlike the remote paths. This decrypts THIS
  // device's local cache; there is no remote document to compare a lineage
  // against, so a `PodLineageError` cannot arise here and widening the type
  // would push a case its callers (App.vue's cache-corrupt self-heal) cannot
  // meaningfully answer.
  async function loadFromPersistenceCache(
    keyB64: string,
    activeFamilyId: string,
    options?: { preservePermissionState?: boolean; onEarlyPaint?: () => void }
  ): Promise<{ success: boolean; payloadError?: PayloadLoadError }> {
    let paintedFromSnapshot = false;
    let snapshotReloadClean = false;
    try {
      // Import family key directly from base64 (not password-derived), post it to
      // the worker, then open the cache DB + load the cached doc + envelope.
      const { importFamilyKey } = await import('@/services/crypto/familyKeyService');
      const { base64ToBuffer } = await import('@/utils/encoding');
      const fk = await importFamilyKey(new Uint8Array(base64ToBuffer(keyB64)));
      await docClient.setFamilyKey(fk, activeFamilyId);

      // ADR-032 FAST FIRST PAINT: post the projection-snapshot RPC FIRST (it decrypts
      // + streams the last projection in <1s, NO Automerge rebuild) and the
      // authoritative rebuild SECOND — both BEFORE any paint. The serial worker FIFO
      // then runs snapshot → rebuild, so a user mutation issued after the snapshot
      // paints necessarily enqueues THIRD (after the rebuild installs the doc), and
      // `requireDoc('mutate')` succeeds. The snapshot installs NO doc; the rebuild is
      // the sole source of truth. See docs/plans/2026-08-12-app-open-instant-projection-snapshot.md.
      const paintStart = performance.now();
      const snapPromise = docClient.loadProjectionSnapshot(activeFamilyId);
      const loadedPromise = docClient.initAndLoadCache(activeFamilyId);

      try {
        const snap = await snapPromise;
        lastSnapshotResult.value = snap;
        noteOpenCycleSnapshot(snap.hit); // no-op outside an open window
        if (snap.hit) {
          if (!options?.preservePermissionState) {
            isConfigured.value = true; // show the data UI now, from the snapshot
            needsPermission.value = true;
          }
          await reloadAllStores();
          noteOpenPaint({ kind: 'snapshot', snapshot: snap });
          snapshotReloadClean = !lastReloadLeftError;
          paintedFromSnapshot = true;
          snapshotPaintedThisSession.value = true; // user is now looking at cached data
          isBackgroundSyncing.value = true; // reuse the existing orange bar until authoritative
          recordPerf('snapshot.hydrate', performance.now() - paintStart);
          logEvent({ level: 'info', surface: 'open-snapshot', message: 'painted from snapshot' });
          // Release the caller's loading gate NOW — the stores hold the snapshot data.
          // Without this the view stays on the placeholder until the (slow) authoritative
          // rebuild below resolves, which is exactly the wait the snapshot exists to avoid.
          options?.onEarlyPaint?.();
        } else {
          logEvent({
            level: 'info',
            surface: 'open-snapshot',
            message: `snapshot miss (${snap.reason ?? 'unknown'}) — using rebuild`,
          });
        }
      } catch (e) {
        // The worker returns {hit:false} on any failure, so reaching here is unexpected.
        console.warn('[syncStore] snapshot fast-paint skipped:', e);
      }

      // AUTHORITATIVE rebuild result — the existing state-setup flow, unchanged.
      // Also carries the open-guard baseline row (#61 C-5), read in the SAME
      // round-trip as the cache so the two can never be out of step.
      const { loaded, remoteBaseline: baselineRow, projected } = await loadedPromise;
      const { envelope: cachedEnvelope } = await docClient.readEnvelope();
      if (!cachedEnvelope || !loaded) {
        if (paintedFromSnapshot) isBackgroundSyncing.value = false;
        return { success: false };
      }

      // Set up state. `replaceEnvelope` is the uniform entry point even
      // for cache loads where `envelope.value` is typically null and the
      // merge is a no-op.
      familyKey.value = fk;
      const cachedMerged = replaceEnvelope(cachedEnvelope);
      syncService.setFamilyKey(fk, cachedMerged);
      // Seed (NOT commit) the in-memory baseline from the row (#61 C-5): the
      // subsequent open-guard read decides skip vs read from this. Committing it
      // would re-write the row and refresh `checkedAt`, defeating the 1h bound.
      syncService.seedRemoteBaseline(baselineRow);
      if (!options?.preservePermissionState) {
        isConfigured.value = true; // Data is loaded — show configured UI
        needsPermission.value = true; // Still need file permission for future saves
      }
      lastSync.value = toISODateString(new Date());

      // Authoritative re-hydrate: the Pinia stores are a COPY of the projection taken
      // here, not a reactive binding, so this MUST run after the rebuild's overwrite —
      // and the bar clears only after it (never on the raw projection overwrite).
      // SKIPPED only when the worker did not repush (`projected === false`: the document has
      // the snapshot's heads and build, so the stores already show it) AND the snapshot reload
      // left no loader error (the second reload is that loader's retry). Maintenance still runs.
      const repaintSkipped = paintedFromSnapshot && projected === false && snapshotReloadClean;
      if (repaintSkipped) runLoadMaintenance('reload');
      else await reloadAllStores();
      noteOpenPaint({ kind: 'cache', snapshot: lastSnapshotResult.value });
      if (paintedFromSnapshot) {
        isBackgroundSyncing.value = false;
        logEvent({
          level: 'info',
          surface: 'open-snapshot',
          message: 'authoritative landed, snapshot superseded',
          context: { detail: `repaint=${repaintSkipped ? 'skipped' : 'full'}` },
        });
      }
      await reconcileDriveTokenForMember();
      // A real pod was loaded from cache — establish the podCreated invariant
      // (covers both the normal and preservePermissionState branches above).
      useAuthStore().markPodCreated();
      return { success: true };
    } catch (e) {
      if (paintedFromSnapshot) isBackgroundSyncing.value = false;
      console.warn('[syncStore] loadFromPersistenceCache failed:', e);
      if (e instanceof PayloadLoadError) {
        // Carry the class out. Flattened to a bare `{success:false}`, App.vue's
        // path 2 falls through to path 3, which calls `initDoc()` — a FRESH
        // EMPTY doc — while the cache DB is still open on this family because
        // the too-large branch deliberately did not clear it. The next mutation
        // then writes that empty doc as the BASE and deletes every preserved
        // increment. Flattening it is also a silent failure: the step, the byte
        // count and the whole telemetry trail die in a console.warn.
        return { success: false, payloadError: e };
      }
      return { success: false };
    }
  }

  /**
   * Clear the pending encrypted file (user cancelled)
   */
  function clearPendingEncryptedFile(): void {
    pendingEncryptedFile.value = null;
  }

  /**
   * Verify a freshly-written envelope: read it back from the provider, parse,
   * decrypt with the same family key, and ensure the resulting Automerge doc
   * materializes cleanly (the worker's `loadAndVerify` throws `CorruptPayloadError`
   * if the bytes are bad — Shaun-class corruption).
   *
   * Throws on any inconsistency. Caller classifies the failure as 'verify'.
   */
  async function verifyJustWritten(
    provider: StorageProvider,
    fk: CryptoKey,
    expectedFamilyId: string
  ): Promise<void> {
    const text = await provider.read();
    if (!text) {
      throw new Error('Verify failed: provider.read() returned empty after write');
    }
    const env = parseBeanpodV4(text);
    if (env.familyId !== expectedFamilyId) {
      throw new Error(
        `Verify failed: envelope familyId mismatch (read ${env.familyId}, expected ${expectedFamilyId})`
      );
    }
    // Worker decrypts + materialize-checks (current family key == fk, set during
    // create). Throws CorruptPayloadError on bad payload; caller classifies.
    void fk;
    await docClient.verifyEnvelope(env, { quiet: true });
  }

  /**
   * The signup platform for a registry write, or `null` when detection fails.
   *
   * Deliberately NOT defaulting to `'web'` on failure: `null` means "unknown"
   * and is excluded from platform breakdowns, whereas a `'web'` fallback would
   * quietly inflate web signups — the exact distortion #71 exists to remove.
   */
  function registrySignupPlatform(): 'web' | 'ios' | 'android' | null {
    try {
      return getPlatform();
    } catch {
      return null;
    }
  }

  /**
   * Build the registry write payload for the active family.
   *
   * Extracted (#71) because the two call sites below drifted apart field-by-field
   * and a new field added to one silently missed the other. Returns the payload
   * and NOTHING else: the callers also differ in `registerFamilyOrThrow` vs
   * `registerFamily`, and that throw/no-throw choice carries the recovery-anchor
   * invariant documented at `_registerCurrentFamilySync` — folding the call in
   * here would demote that invariant to a boolean parameter.
   */
  function buildRegistryPayload(
    overrides: Partial<Pick<RegistryEntry, 'provider' | 'fileId' | 'displayPath'>> = {},
    opts: {
      isLoginEvent?: boolean;
      isSignupEvent?: boolean;
      attribution?: Attribution | null;
      heardVia?: HeardViaId | null;
      /**
       * Only `registryOwnerSync`'s write sets this: an owner-sync write, sent for this reason.
       * See `ownerSync` / `ownerSyncReason` on the payload type.
       */
      ownerSync?: registry.RegistryOwnerSyncReason;
      /**
       * Only `registerSignupStart` sets this: the #125 step-1 write. See `signupStart` on
       * the payload type.
       */
      signupStart?: true;
    } = {}
  ): registry.RegistryWritePayload {
    const ctx = useFamilyContextStore();
    const authStore = useAuthStore();
    const provider = syncService.getProvider();
    // The family's own answer to "who owns this pod", read from the shared
    // document. `useFamilyStore()` is already used below for `memberCount`, so
    // this adds no coupling the payload did not already have.
    //
    // An owner-sync write names `soleOwner` (null unless exactly one member is
    // owner), the definition the owner sync judged by, so a two-owner merge
    // state can never be sent as a handover target. Every other write keeps
    // `owner` (the first owner): the Lambda keeps those fields write-once, so
    // there it only stamps a row that has none.
    const signupStart = opts.signupStart === true;
    const isSignupEvent = opts.isSignupEvent === true;
    const familyStoreForPayload = useFamilyStore();
    const rosterOwner = opts.ownerSync
      ? familyStoreForPayload.soleOwner
      : familyStoreForPayload.owner;
    // ─── NO POINTER WITHOUT A PROVIDER: OMIT, NEVER A FALLBACK ───────────
    //
    // With no installed provider and no deliberate re-point, this device does not know where
    // the pod lives, so the payload says NOTHING about it: the three pointer keys are left out
    // and the Lambda keeps the stored pointer. Sending the old `'local'` / `null` fallback is
    // how a Drive family's login register on a device whose Drive provider had not restored
    // rewrote the canonical pointer to local (accepted, because the owner was writing).
    //
    // Keyed on the PROVIDER OBJECT, not `storageProviderType`: the staged-pending-password
    // path sets the type to `'google_drive'` with no provider installed, and would otherwise
    // send `google_drive` with a null `fileId`, nulling the canonical file id. A genuine local
    // family has a provider installed (type `'local'`) and still sends `'local'`.
    const pointerOverridden =
      overrides.provider !== undefined ||
      overrides.fileId !== undefined ||
      overrides.displayPath !== undefined;
    let pointer: Partial<Pick<RegistryEntry, 'provider' | 'fileId' | 'displayPath'>> = {};
    if (!pointerOverridden && !provider) {
      registryActionLog('put')('pointer-omitted', 'info');
    } else {
      pointer = {
        provider: overrides.provider ?? provider?.type ?? storageProviderType.value ?? 'local',
        fileId: overrides.fileId ?? provider?.getFileId() ?? null,
        displayPath: overrides.displayPath ?? provider?.getDisplayName() ?? fileName.value ?? null,
      };
    }
    return {
      ...pointer,
      familyName: ctx.activeFamilyName ?? null,
      // ─── THE OWNER COMES FROM THE POD ROSTER, NOT FROM THIS SESSION ────
      //
      // These two fields used to be `authStore.currentUser`, i.e. whoever was
      // signed in on the device making the write. That is what let a member
      // device stamp itself owner on a row the registry had just lost, and it is
      // how greg's pod came to report an owner it never had. The roster is the
      // family's own answer to "who owns this", the same one every device
      // computes from the shared document, so every device now sends the SAME
      // value and no device can nominate itself.
      //
      // ⚠️ OWNERSHIP ONLY CHANGES ON AN `ownerSync` WRITE. On every other write
      // the Lambda keeps both fields write-once; only `registryOwnerSync` (the
      // registered owner's device, after the authoritative load) sends the flag
      // that lets them move (a transfer, an owner email edit).
      //
      // ⚠️ NULL WHEN THERE IS NO RESOLVABLE ROSTER OWNER (none; on an
      // owner-sync write, also more than one) — never a fallback to the
      // session. The Lambda preserves both fields when they arrive null or
      // absent (`existing.x || body.x || null`), so a device that cannot see the
      // roster (doc not loaded yet, a background write mid-boot) leaves the
      // stored values exactly as they were. Substituting the local session there
      // would reintroduce the whole defect on precisely the paths least able to
      // judge it.
      // ⚠️ THROUGH `realEmail`, AND THIS ONE IS THE DANGEROUS HALF. The server
      // latches `ownerEmail` write-once, so an empty string or a placeholder
      // (`…@temp.beanies.family`, `…@setup.local`) from a roster owner whose
      // email is not filled in yet would be permanent, and an empty one makes its
      // legacy pointer tier read `!existing.ownerEmail` as TRUE forever, falling
      // open for every writer. `realEmail` sends null for all of those (the
      // Lambda's `owner.mjs` twin re-applies the same rule).
      ownerEmail: realEmail(rosterOwner?.email),
      ownerMemberId: rosterOwner?.id || null,
      // WHO IS WRITING, and the only thing the server's pointer guard consults.
      // Distinct from the owner above from this release onward; identical to it
      // whenever the owner is the one at the keyboard.
      //
      // `?? null`, never left undefined: the server's compatibility fallback
      // tests PRESENCE, so an omitted field means "a client from before the
      // split" and would silently take the legacy path forever.
      writerMemberId: authStore.currentUser?.memberId ?? null,
      // The email half of the same question. The server's LEGACY pointer tier
      // (rows predating `ownerMemberId`) compares emails, and it must compare
      // this one — `ownerEmail` above is now the roster owner's, which every
      // device sends identically and which would therefore match for everyone.
      // `||`, NOT `??`, for the same reason as `ownerEmail` above — though on
      // THIS field it changes no server outcome today: `''` and `null` both fail
      // the server's `normEmail` check, so both refuse the pointer identically.
      // It is here for consistency and because `writerEmail` should never carry a
      // string that claims to be an address and is not. Three session-creation
      // paths set `email: ''` (passkey sign-in fills it only after the file
      // decrypts).
      writerEmail: authStore.currentUser?.email || null,
      // Null on an `ownerSync` write, which the Lambda reads as "keep the stored
      // value": that write is ownership-only and must not carry this device's
      // session opt-in (a consent) onto the row as a side effect.
      subscribeNewsletter: opts.ownerSync ? null : (authStore.newsletterOptIn ?? null),
      country: useSettingsStore().country ?? null,
      beanpodSizeKb: currentBeanpodSizeKb(),
      // Roster size from the decrypted doc — a bare count, never member data.
      // The envelope's wrappedKeys would undercount (unclaimed beans have none).
      memberCount: useFamilyStore().members.length || null,
      // Sent on every write, but the Lambda stamps it ONLY alongside
      // `isSignupEvent` and only when the field is still unset — so a later
      // login from another platform cannot move it. (This used to cite
      // `syncStore.disconnect()` as a live delete-and-recreate path; that
      // function was deleted on 2026-09-08 and the Lambda tombstones a DELETE
      // rather than dropping the row, so a recreate preserves the stamp.)
      signupPlatform: registrySignupPlatform(),
      // The campaign tag (#118). Write-once like `signupPlatform`: the Lambda stamps it only
      // on the step-1 and signup writes, on a row that has none, so only `registerSignupStart`
      // and `createNewFile` pass it and every other write sends `null`, which never clears it.
      attribution: opts.attribution ?? null,
      // The survey answer's stable id. #128 moved the survey after the pod write, so this
      // rides the setup-completion write instead of the signup one: the Lambda stamps it
      // write-once on any OWNER write that carries it. Only `completePodSetup` passes it;
      // every other write sends `null`, which never clears it.
      heardVia: opts.heardVia ?? null,
      // ONE MODE PER PAYLOAD. The Lambda decides `signupStart`, then `ownerSync`, then an
      // ordinary write, and judges a step-1 body by the step-1 rules alone. Forcing the other
      // flags false here keeps the wire saying exactly what the server will do with it.
      isLoginEvent: !signupStart && opts.isLoginEvent === true,
      isSignupEvent: !signupStart && isSignupEvent,
      ownerSync: !signupStart && !!opts.ownerSync,
      // Absent (dropped from the JSON) on every write but an owner sync.
      ownerSyncReason: signupStart ? undefined : opts.ownerSync,
      signupStart,
      // #125: only a signup write (step 1 or pod creation) carries the zone, from which the
      // Lambda derives `deviceCountry` write-once. Every other write sends null; the zone
      // itself is never stored.
      deviceTimeZone: signupStart || isSignupEvent ? knownDeviceTimeZone() : null,
      // #128: the open create attempt's id, so the registry row joins to that attempt's
      // firehose funnel. Sent on every write while an attempt is open (an in-memory read); the
      // Lambda stamps it write-once and only on the step-1 and signup writes, so a later write
      // can never move it. Absent from the JSON when no attempt is open.
      createAttemptId: currentCreateAttempt()?.id,
    };
  }

  /**
   * Awaited variant of `registerCurrentFamily` — used only by `createNewFile`,
   * which treats registry write as critical (it's the recovery anchor for the
   * resume-from-registry path). The public `registerCurrentFamily` keeps its
   * fire-and-forget contract for non-critical background syncs.
   */
  async function _registerCurrentFamilySync(
    attribution: Attribution | null
  ): Promise<registry.RegistryWriteResult> {
    const ctx = useFamilyContextStore();
    if (!ctx.activeFamilyId) {
      throw new Error('Cannot register family: no active family ID');
    }
    // `registerFamilyOrThrow` (not `registerFamily`) — the latter swallows
    // network failures by design (fire-and-forget for background syncs).
    // Pod creation NEEDS this write to surface as a failure so the recovery
    // anchor invariant holds: post-`markPodCreated`, the registry has fileId.
    const result = await registry.registerFamilyOrThrow(
      ctx.activeFamilyId,
      // Pod creation is the family's first login — and the write that stamps
      // `signupPlatform` and `attribution` (`heardVia` arrives later, on
      // `completePodSetup`'s write, #128).
      buildRegistryPayload({}, { isLoginEvent: true, isSignupEvent: true, attribution })
    );
    // A REFUSED POINTER IS A FAILED REGISTER (#125). The write landed but the row does not
    // point at the pod just written, so the recovery anchor this step exists for is missing.
    // It used to be ignored. Thrown, not reported: `createNewFile` fails at `register` (its
    // retryable step) and `finalizePod`'s `resumeSetup.register` report pages once with this
    // message; a second report here would page twice for one event.
    if (result?.pointerAccepted === false) {
      throw Object.assign(
        new Error(
          'registry refused the canonical pointer for a new pod (pointerAccepted: false); check the registry_owner_sync / pointer-refused lines for this family'
        ),
        { name: 'RegistryPointerRefused' }
      );
    }
    return result;
  }

  /**
   * #125: the step-1 registry write of the create wizard, plus the "New family pod
   * started!" Slack line that reports it. Writes a create-only row (owner, family name,
   * newsletter opt-in, platform, campaign tag, device country) so a sign-up that never
   * creates its pod is still reachable; the Lambda never touches an existing row.
   *
   * Best-effort by contract: never throws, never retries, and the wizard does not await
   * it. The Slack line waits at most `SIGNUP_START_SLACK_WAIT_MS` for the country, and the
   * outcome is logged from the write's own settlement, so a slow write still reports what
   * really happened. Called only from `CreatePodView.handleStep1Next`, never from `signUp`,
   * so the demo seed never reaches the registry.
   */
  async function registerSignupStart(): Promise<void> {
    const log = registryActionLog('signup-start');
    try {
      const ctx = useFamilyContextStore();
      const familyId = ctx.activeFamilyId;
      // `signUp` sets the active family before this runs, so no family here is a bug.
      if (!familyId) {
        log('no-family', 'warn');
        return;
      }
      // Registry off (self-host): nothing to write. Checked HERE because
      // `registerFamilyOrThrow` reports a disabled registry as an accepted write with no
      // `signupStart`, which would read as `unsupported` (the deploy-order tripwire).
      const write = features.registry
        ? registry.registerFamily(
            familyId,
            buildRegistryPayload({}, { signupStart: true, attribution: peekAttribution() })
          )
        : null;
      const result = write ? await raceTimeout(write, SIGNUP_START_SLACK_WAIT_MS) : undefined;
      slackNotify(
        `🫘 *New family pod started!*\n*Family:* ${ctx.activeFamilyName ?? ''}\n*Owner:* ${useAuthStore().currentUser?.displayName ?? ''}` +
          podSlackFooter(result?.deviceCountry)
      );
      if (!write) {
        log('disabled', 'info');
        return;
      }
      // `registerFamily` never rejects (a transport failure resolves null, logged there as
      // `put-failed`), so this awaits the real outcome even when the Slack wait gave up.
      const detail = registry.signupStartDetail(await write);
      log(detail, detail === 'created' || detail === 'exists' ? 'info' : 'warn');
    } catch (e) {
      log('failed', 'warn', e);
    }
  }

  /**
   * #125: "Start over" on the resume-setup screen. Asks the registry to tombstone this
   * family's step-1 row, which it does only when no pod was ever created for it: the
   * Lambda decides from the stored row, never from client state, so a real pod is safe
   * whatever this device believes. Never throws (`removeFamily` returns false on failure),
   * so start over is never blocked by it.
   */
  async function abandonSignupStart(): Promise<void> {
    const log = registryActionLog('start-over');
    try {
      const user = useAuthStore().currentUser;
      if (!user?.familyId) {
        log('no-family', 'warn');
        return;
      }
      // Bounded, like the step-1 write: `request()` has no timeout, so on a stalled uplink an
      // awaited DELETE would hold the sign-out (and the button) for the browser's whole fetch
      // lifetime. The Lambda decides from the stored row either way, so sign-out need not wait
      // for the answer; the real outcome is still logged when the write settles.
      // Registry off (self-host): nothing to tombstone, and `removeFamily` would answer true
      // without a request, which must not read as a tombstone below.
      if (!features.registry) {
        log('disabled', 'info');
        return;
      }
      let settled = false;
      // `ok` is transport-level: the DELETE was accepted. Which way the Lambda decided
      // (tombstoned, pod-exists, already-tombstoned) is on its `registry_start_over` line.
      // `removeFamily` never rejects by contract; the rejection branch is belt and braces so a
      // late failure can never surface as an unhandled rejection after the bound has passed.
      const outcome = registry
        .removeFamily(user.familyId, user.memberId, { neverFinishedOnly: true })
        .then(
          (ok) => log(ok ? 'ok' : 'failed', ok ? 'info' : 'warn'),
          (e: unknown) => log('failed', 'warn', e)
        )
        .finally(() => {
          settled = true;
        });
      await raceTimeout(outcome, START_OVER_WAIT_MS);
      if (!settled) log('timeout', 'warn');
    } catch (e) {
      log('failed', 'warn', e);
    }
  }

  /**
   * The family whose setup completion has started or finished in this session, or null. Its own
   * latch, deliberately NOT `membersStepActive`: that is a router-guard flag with three writers,
   * and overloading it as a completion latch would couple the two. Cleared by `resetState`
   * (sign-out), so a second family created after a sign-out completes normally, and by a late
   * attempt that did not send (deferred, skipped), so the next signed-in open retries. Per TAB:
   * across tabs the done record and the setup Web Lock do that job (`podSetupPending`).
   */
  let completedSetupFamilyId: string | null = null;

  /**
   * The wizard's hold on the family's setup lock (`holdPodSetupLock`), from the pod write in
   * `createNewFile` until the wizard's `completePodSetup` run settles (after its done record) or
   * `ResumePodSetup` unmounts with no completion running. While it is held, a late completion in
   * another tab skips (`wizard-active`).
   */
  let releaseSetupLockHold: (() => void) | null = null;

  /**
   * The `completePodSetup` call that owns the running completion, or null. Only that call lets
   * the lock go, when it settles: a skipped second call never does, and neither does the
   * unmount release while it runs. Cleared by `resetState`, so a call from before a sign-out
   * never touches a later family's hold.
   */
  let setupCompletionOwner: object | null = null;

  function dropSetupLockHold(): void {
    releaseSetupLockHold?.();
    releaseSetupLockHold = null;
  }

  /**
   * Let the wizard's setup lock go (`ResumePodSetup`'s unmount: a wizard left mid-setup must not
   * stop another tab's late completion). Does nothing while a completion is running: the call
   * that owns it lets the lock go when it settles. Safe with none held.
   */
  function releasePodSetupLock(): void {
    if (setupCompletionOwner) return;
    dropSetupLockHold();
  }

  /**
   * #128: the setup-completion registry write while it is still in flight (settled either way,
   * so it never rejects), or null.
   *
   * ⚠️ WHY REGISTRY WRITES QUEUE BEHIND IT. `completePodSetup` waits at most
   * `COMPLETE_SETUP_WAIT_MS` for that write so the person is never held at the door, then routes
   * into the app, where `handleSignedIn`'s login register fires at once. The Lambda's PUT is a
   * read-merge-write with a whole-item `PutItem`, conditioned only on the owner version: a login
   * PUT that READ the row before the completion write landed and WROTE after it would put back
   * the row it read, with `heardVia` and the re-scored `attributionInferred` gone. So every later
   * fire-and-forget write (`registerCurrentFamily`, the owner sync) waits for this one to settle
   * and then builds its payload, and the Lambda reads the row the completion wrote. Settles
   * after at most `PENDING_REGISTRY_WRITE_MAX_MS` even if the write hangs. Cleared on settle and
   * on sign-out (`resetState`); a write already queued behind it is bound to its family by
   * `afterPendingRegistryWrite`, so it never lands on another family's row. The late completion
   * (`finishPendingPodSetup`) cannot start its write synchronously (it waits for the setup Web
   * Lock first), so it puts a GATE here synchronously instead (`holdRegistryQueue`), released
   * when its completion write settles or when it decides not to write: `handleSignedIn`'s login
   * register, called right after it, queues behind that gate.
   */
  let pendingRegistryWrite: Promise<void> | null = null;

  /**
   * Gate the registry queue on `until`: every later registry write waits until it settles
   * (either way) or `PENDING_REGISTRY_WRITE_MAX_MS` passes, whichever comes first (a timeout is
   * logged). Returns the gate, which never rejects. The clear is chained FIRST, so it runs before
   * any write queued behind the gate, and only clears the gate if it is still this one. See
   * `pendingRegistryWrite`.
   */
  function gateRegistryQueue(until: Promise<unknown>): Promise<void> {
    const gate = raceTimeout(
      until.then(
        () => true,
        () => true
      ),
      PENDING_REGISTRY_WRITE_MAX_MS
    ).then((done) => {
      if (!done) registryActionLog('complete-setup')('queue-released-timeout', 'warn');
    });
    pendingRegistryWrite = gate;
    void gate.then(() => {
      if (pendingRegistryWrite === gate) pendingRegistryWrite = null;
    });
    return gate;
  }

  /**
   * Put a gate on the registry queue now, released by the returned function (idempotent) or
   * after `PENDING_REGISTRY_WRITE_MAX_MS`, whichever comes first. See `pendingRegistryWrite`.
   */
  function holdRegistryQueue(): () => void {
    let release: () => void = () => {};
    const released = new Promise<void>((r) => {
      release = r;
    });
    void gateRegistryQueue(released);
    return release;
  }

  /**
   * Everything the completion's registry write and Slack post need, captured SYNCHRONOUSLY at the
   * start (both paths), so a sign-out or a family switch during the awaits can never build the
   * post or the payload from another family's stores. `familyId` null only on the wizard path
   * with no active family (logged `no-family`; the post still goes out, as it always did).
   */
  interface PodSetupSnapshot {
    familyId: string | null;
    familyName: string;
    ownerName: string;
    storageLabel: string;
    membersAdded: number;
    registryBody: registry.RegistryWritePayload;
  }

  function capturePodSetupSnapshot(heardViaId: HeardViaId | null): PodSetupSnapshot {
    const ctx = useFamilyContextStore();
    const familyStoreInst = useFamilyStore();
    const providerType = syncService.getProviderType();
    return {
      familyId: ctx.activeFamilyId,
      familyName: ctx.activeFamilyName ?? '',
      ownerName: familyStoreInst.owner?.name ?? '',
      storageLabel:
        providerType === 'google_drive'
          ? 'Google Drive'
          : providerType === 'local'
            ? 'Local File'
            : '(unknown)',
      membersAdded: familyStoreInst.members.filter((m) => m.role !== 'owner').length,
      // `setupComplete` is transient (never stored, client or server). This is the one write
      // that sends it, so it is spread on here rather than added to the shared builder.
      registryBody: {
        ...buildRegistryPayload({}, { isLoginEvent: false, heardVia: heardViaId }),
        setupComplete: true,
      },
    };
  }

  /**
   * Start the completion registry write and make every later registry write queue behind it
   * (`pendingRegistryWrite`), for at most `PENDING_REGISTRY_WRITE_MAX_MS`. Returns the write
   * (which never rejects: `registerFamily` resolves null on failure, logged there) and its
   * bounded settle. Its real outcome is logged when it settles, even after the caller gave up.
   */
  function startCompletionWrite(
    familyId: string,
    body: registry.RegistryWritePayload
  ): { write: Promise<registry.RegistryWriteResult | null>; settled: Promise<void> } {
    const log = registryActionLog('complete-setup');
    const write = registry.registerFamily(familyId, body);
    const settled = gateRegistryQueue(write);
    void write.then((r) => log(r ? 'ok' : 'failed', r ? 'info' : 'warn'));
    return { write, settled };
  }

  /** Wait at most `COMPLETE_SETUP_WAIT_MS` for the completion write; `undefined` on a timeout. */
  async function awaitCompletionWrite(
    write: Promise<registry.RegistryWriteResult | null>
  ): Promise<registry.RegistryWriteResult | null | undefined> {
    const registered = await raceTimeout(write, COMPLETE_SETUP_WAIT_MS);
    if (registered === undefined) registryActionLog('complete-setup')('timeout', 'warn');
    return registered;
  }

  /** The "Family pod created!" Slack text, from the snapshot and THIS write's response only. */
  function podCreatedSlackText(
    snap: PodSetupSnapshot,
    survey: SetupSurveyOutcome,
    late: LateSetupFinish | undefined,
    cameFrom: string,
    registered: registry.RegistryWriteResult | null | undefined
  ): string {
    return (
      `🎉 *Family pod created!*\n*Family:* ${snap.familyName}\n*Owner:* ${snap.ownerName}\n*Storage:* ${snap.storageLabel}` +
      // Always present: "(skipped)" and "(not seen)" tell a skip and a survey never reached
      // apart from each other and from a missing line.
      heardViaSlackLine(survey) +
      // Only when setup finished on a later open: where they left and how they came back.
      setupSlackLine(late) +
      // One code span: the value charset admits `_` `~` `:`, which Slack would render
      // as italic / strike / emoji, and excludes the backtick, so nothing breaks out.
      // Omitted when the tag has none of source / campaign / content (ad ids only), and always
      // on the late path (see `sendLateCompletion`).
      (cameFrom ? `\n*Came from:* \`${cameFrom}\`` : '') +
      // From THIS write's response: the band after the Lambda re-scored it against the
      // survey answer.
      inferredSlackLine(registered?.attributionInferred) +
      `\n*Members added:* ${snap.membersAdded}` +
      podSlackFooter(registered?.deviceCountry)
    );
  }

  /**
   * The conversion: Plausible `pod_created`, then the funnel's `done` and the end of the create
   * attempt. The wizard's completion ends the open attempt, as always. A late one ends it only
   * when it is still the attempt that created this pod: another attempt open on this device (a
   * Create tap since) is not this pod's to end, and an expired one is already gone.
   */
  function countPodCreated(late: LateSetupFinish | undefined): void {
    track('pod_created');
    if (!late || (late.attemptId !== null && currentCreateAttempt()?.id === late.attemptId)) {
      trackOnboardingStep('done', 'submitted');
      endCreateAttempt('done');
    }
  }

  /**
   * #128: the create wizard's completion, run once after the kit, members and survey steps
   * (`ResumePodSetup.handleSetupComplete`). The "Family pod created!" Slack post moved here
   * from `createNewFile` so it can carry the survey answer and the member count.
   *
   *   0. Everything the write and the post need is captured synchronously first
   *      (`capturePodSetupSnapshot`).
   *   1. One registry write with `heardVia` (the Lambda stamps it write-once on an owner write
   *      and re-scores the inferred attribution against it) and the transient `setupComplete`,
   *      which asks the Lambda for the device country and the inferred band even when the
   *      survey was skipped. `memberCount` already rides every payload. `isLoginEvent: false`:
   *      `handleSignedIn` stays the sole `lastLoginAt` site. Bounded by
   *      `COMPLETE_SETUP_WAIT_MS` because `registerFamily` has no timeout of its own and the
   *      person is waiting to enter the app; the write's real outcome is logged when it
   *      settles either way.
   *   2. The Slack post (fire-and-forget: the person is never held at the door for it), built
   *      from the snapshot plus THIS write's response.
   *   3. `clearAttribution('consumed')`, now that the Slack line has the tag.
   *   4. The done record replaces the device marker (`markPodSetupDone`), so no other tab and no
   *      later open sends it again.
   *   5. Plausible `pod_created`, the `done` funnel step, and the end of the create attempt.
   *
   * Never throws and never blocks entry to the app: a registry failure is a `warning`, and
   * step 5 runs whatever happened before it (the pod already exists). Idempotent per family:
   * a second call in this tab returns early with an `onboarding` `complete-setup` `skipped`
   * line, and a completion another tab already sent (the done record) is skipped with
   * `done-elsewhere` and counts nothing, but still sends the survey answer to the registry
   * (`sendSurveyAfterLateCompletion`). The setup Web Lock this wizard held since the pod write
   * is released by the call that owns the run, after its done record; a skipped second call
   * never releases it. The demo seed never reaches this (it stops at `createNewFile`
   * with `suppressRemoteSideEffects`).
   *
   * The LATE completion (a setup left in the wizard, finished on a later open) does not come
   * through here: see `finishPendingPodSetup`, which shares steps 0, 1, 2 (awaited), 4 and 5.
   */
  async function completePodSetup({ survey }: { survey: SetupSurveyOutcome }): Promise<void> {
    const familyId = useFamilyContextStore().activeFamilyId;
    if (familyId && completedSetupFamilyId === familyId) {
      // Not this call's run: the setup lock is the owning call's to let go, after its done record.
      logEvent({
        level: 'info',
        surface: 'onboarding',
        message: 'complete-setup',
        context: { action: 'skipped', stage: 'wizard' },
      });
      return;
    }
    const owner = {};
    setupCompletionOwner = owner;
    try {
      if (familyId && readPodSetupPending(familyId).kind === 'done') {
        await sendSurveyAfterLateCompletion(familyId, survey);
        return;
      }
      await runWizardCompletion(familyId, survey);
    } finally {
      // Only the owning call, and only if no sign-out (`resetState`) took the hold meanwhile.
      if (setupCompletionOwner === owner) {
        setupCompletionOwner = null;
        dropSetupLockHold();
      }
    }
  }

  /**
   * The wizard finishing after another tab's late completion already sent it (possible only where
   * Web Locks are missing, since the wizard holds the setup lock from the pod write). The late
   * path sends `heardVia: null` (survey not seen), so the answer the person just gave still goes
   * to the registry in ONE completion write (the Lambda stamps it write-once); nothing else is
   * repeated: no Slack post, no conversion count, no second done record. The attribution stash is
   * consumed, as the wizard path does. Never throws.
   */
  async function sendSurveyAfterLateCompletion(
    familyId: string,
    survey: SetupSurveyOutcome
  ): Promise<void> {
    // Latched BEFORE the first await, so a concurrent second call is skipped too.
    completedSetupFamilyId = familyId;
    logEvent({
      level: 'info',
      surface: 'onboarding',
      message: 'complete-setup',
      context: { action: 'skipped', stage: 'wizard', detail: 'done-elsewhere' },
    });
    try {
      if (survey.kind === 'answered') {
        const snap = capturePodSetupSnapshot(survey.heardVia.id);
        await awaitCompletionWrite(startCompletionWrite(familyId, snap.registryBody).write);
      }
      clearAttribution('consumed');
    } catch (e) {
      reportError({
        surface: 'onboarding',
        message: `complete-setup survey write failed: ${e instanceof Error ? e.message : String(e)}`,
        error: e,
        severity: 'warning',
        context: { action: 'complete-setup', detail: 'failed', stage: 'wizard' },
      });
    }
  }

  async function runWizardCompletion(
    familyId: string | null,
    survey: SetupSurveyOutcome
  ): Promise<void> {
    // Latched BEFORE the first await, so a concurrent second call is skipped too.
    completedSetupFamilyId = familyId;
    try {
      // `null` for `skipped`: the Lambda accepts only a survey id here.
      const snap = capturePodSetupSnapshot(survey.kind === 'answered' ? survey.heardVia.id : null);
      let registered: registry.RegistryWriteResult | null | undefined;
      if (snap.familyId) {
        registered = await awaitCompletionWrite(
          startCompletionWrite(snap.familyId, snap.registryBody).write
        );
      } else {
        registryActionLog('complete-setup')('no-family', 'warn');
      }
      const attribution = peekAttribution();
      const cameFrom = attribution ? summariseAttribution(attribution) : '';
      slackNotify(podCreatedSlackText(snap, survey, undefined, cameFrom, registered));
      // The one count of completions, split wizard vs late (`stage`); `detail` is the survey
      // outcome. A late one also has its `late-complete` `sent` line, with the step and the way
      // back, so CloudWatch alone counts both paths and the late ones by step.
      logEvent({
        level: 'info',
        surface: 'onboarding',
        message: 'complete-setup',
        context: { action: 'sent', stage: 'wizard', detail: survey.kind },
      });
      // Consume once, now that the registry row (stamped at the signup write) and the Slack
      // line both have it.
      clearAttribution('consumed');
      // Only now, after the post: a throw above keeps the marker for the next open's retry.
      if (snap.familyId) markPodSetupDone(snap.familyId);
    } catch (e) {
      reportError({
        surface: 'onboarding',
        message: `complete-setup failed: ${e instanceof Error ? e.message : String(e)}`,
        error: e,
        severity: 'warning',
        context: { action: 'complete-setup', detail: 'failed', stage: 'wizard' },
      });
    }
    countPodCreated(undefined);
  }

  /**
   * Finish a setup left unfinished in the wizard, on a signed-in open (2026-11-16). Called from
   * the two places a signed-in family opens: App init's boot health check (a restored session)
   * and `LoginPage.handleSignedIn` (every fresh sign-in, with the method when the login flow
   * knows it).
   *
   * Sends the SAME completion (survey `not-seen`, with the Setup line) when this device holds a
   * `podSetupPending` marker for the active family AND the signed-in member is the one who
   * created the pod. The marker is only ever written on the creating owner's device
   * (`createNewFile`), so no other device can send it.
   *
   * ⚠️ IT CANNOT RACE THE WIZARD OR ANOTHER TAB:
   *   - in this tab, `membersStepActive` (true from the pod write until the wizard's completion)
   *     makes it a logged `wizard-active` skip, and the latch makes the wizard's own entry into
   *     the app a silent no-op;
   *   - across tabs (localStorage is shared, the latch is not), the send runs inside the
   *     family's setup Web Lock taken with `ifAvailable`: while the wizard holds it in another
   *     tab, or another tab's late send does, this is a `wizard-active` skip; inside the lock the
   *     marker is read again, and a done record written meanwhile is a `done-elsewhere` skip.
   *     Without Web Locks the send runs unlocked (the pre-lock behaviour), still behind the done
   *     record.
   *
   * ⚠️ IT CANNOT CLOBBER THE LOGIN REGISTER. Before anything async, it gates the registry queue
   * (`holdRegistryQueue`), so the caller's `ensureRegistered(true)`, called next, queues behind
   * the completion write exactly as on the wizard path.
   *
   * Never throws and never delays entry: the completion runs in the background. Returns true
   * when the completion took over the OPEN create attempt (the one the marker names), so
   * `handleSignedIn` leaves it for the completion to end as `done` instead of `superseded`.
   */
  function finishPendingPodSetup(via: SetupReturnVia): boolean {
    const kind = setupReturnKind(via);
    try {
      if (membersStepActive.value) return lateSkipped('wizard-active', kind);
      const familyId = useFamilyContextStore().activeFamilyId;
      const memberId = useAuthStore().currentUser?.memberId;
      if (!familyId || !memberId) return lateSkipped('no-session', kind);
      // Silent from here to the marker check: every ordinary open passes these lines (the
      // wizard's own entry into the app, a pod with no marker, one already completed).
      if (completedSetupFamilyId === familyId) return false;
      const read = readPodSetupPending(familyId);
      if (read.kind === 'missing' || read.kind === 'done') return false;
      if (read.kind !== 'ok') return lateSkipped(read.kind, kind); // corrupt | expired, removed
      const marker = read.value;
      // A shared device: someone else in the family signed in. Kept for the creator.
      if (marker.memberId !== memberId) return lateSkipped('other-member', kind);
      const ownsAttempt =
        marker.attemptId !== null && currentCreateAttempt()?.id === marker.attemptId;
      // All synchronous, before the first await: the snapshot, the latch, the registry gate.
      const snap = capturePodSetupSnapshot(null);
      completedSetupFamilyId = familyId;
      const releaseQueue = holdRegistryQueue();
      const late: LateSetupFinish = { leftAt: marker.step, via, attemptId: marker.attemptId };
      logEvent({
        level: 'info',
        surface: 'onboarding',
        message: 'late-complete',
        context: {
          action: 'started',
          detail: marker.step,
          kind,
          ...(marker.attemptId ? { create_attempt_id: marker.attemptId } : {}),
        },
      });
      void runLateCompletion(familyId, snap, late, releaseQueue);
      return ownsAttempt;
    } catch (e) {
      reportLateFailure(e, kind);
      return false;
    }
  }

  function lateSkipped(detail: string, kind: string): false {
    logEvent({
      level: 'info',
      surface: 'onboarding',
      message: 'late-complete',
      context: { action: 'skipped', detail, kind },
    });
    return false;
  }

  /**
   * The late completion's background half: inside the family's setup lock when it is free, else
   * a `wizard-active` skip. Never rejects. Whatever happens, the registry gate is released, and
   * the latch is dropped unless the completion was sent, so the next signed-in open retries.
   */
  async function runLateCompletion(
    familyId: string,
    snap: PodSetupSnapshot,
    late: LateSetupFinish,
    releaseQueue: () => void
  ): Promise<void> {
    const kind = setupReturnKind(late.via);
    // Set once the completion write has started: from then on the gate opens when THAT write
    // settles (bounded), never earlier, or a login register queued on the gate could read the
    // row before the completion write lands.
    const started: { settled: Promise<void> | null } = { settled: null };
    let sent = false;
    try {
      const run = await withPodSetupLockIfAvailable(familyId, () =>
        sendLateCompletion(familyId, snap, late, (settled) => {
          started.settled = settled;
        })
      );
      // Not granted: the wizard holds it in another tab (or another tab's late send does).
      if (!run.granted) lateSkipped('wizard-active', kind);
      else sent = run.value;
    } catch (e) {
      reportLateFailure(e, kind);
    } finally {
      if (started.settled) void started.settled.then(releaseQueue);
      else releaseQueue();
      if (!sent && completedSetupFamilyId === familyId) completedSetupFamilyId = null;
    }
  }

  /**
   * Send the late completion for the CAPTURED family (`snap`), even if the active family changed
   * during the awaits; only that family's marker is touched. True only when it was sent.
   *
   *   - The marker is read again first, inside the lock: a done record another tab wrote since
   *     is a `done-elsewhere` skip.
   *   - Offline before anything is sent: nothing is attempted, the marker is KEPT and
   *     `late-complete` `deferred` `offline` says so; the next signed-in open retries.
   *   - Sent means EITHER the registry completion write succeeded OR the Slack post was
   *     dispatched (or the webhook URL is not configured, the dev case), so a network that
   *     blocks the Slack webhook (a content blocker, a DNS filter) still counts it, as the
   *     wizard path always did. Only when BOTH failed is the marker kept (`deferred`
   *     `both-failed`) for the next open. The `complete-setup` `sent` line's `detail` says which
   *     got through (`registry:ok|failed|timeout+slack:<outcome>`); a failed write is also
   *     logged by the write itself (`registry` `complete-setup failed` / `timeout`). There is no
   *     second online check after a dispatched post: it could only cause a duplicate.
   *   - No "Came from" line and the attribution stash is neither read nor cleared: days later the
   *     stash holds the RETURN visit's tag (it is re-captured from the landing URL on every boot
   *     and cleared on sign-out), not the sign-up's. The registry row already carries the
   *     attribution stamped at sign-up, and the inferred line from this write still shows.
   *   - The conversion (`pod_created`, the funnel's `done`, the attempt end) counts only on a
   *     send, so a deferred or failed attempt and its retry count it once between them.
   */
  async function sendLateCompletion(
    familyId: string,
    snap: PodSetupSnapshot,
    late: LateSetupFinish,
    onWriteStarted: (settled: Promise<void>) => void
  ): Promise<boolean> {
    const kind = setupReturnKind(late.via);
    const deferred = (detail: 'offline' | 'both-failed'): false => {
      logEvent({
        level: 'info',
        surface: 'onboarding',
        message: 'late-complete',
        context: { action: 'deferred', detail, kind },
      });
      return false;
    };
    const again = readPodSetupPending(familyId);
    if (again.kind === 'done') return lateSkipped('done-elsewhere', kind);
    // Forgotten, corrupt or expired since the first read (the read logged the last two).
    if (again.kind !== 'ok') return false;
    if (isOffline()) return deferred('offline');
    try {
      const { write, settled } = startCompletionWrite(familyId, snap.registryBody);
      onWriteStarted(settled);
      const registered = await awaitCompletionWrite(write);
      const posted = await slackNotifyWithOutcome(
        podCreatedSlackText(snap, { kind: 'not-seen' }, late, '', registered)
      );
      // `registered`: a result on success, null on a failed write, undefined on the wait's timeout.
      const written = registered ? 'ok' : registered === null ? 'failed' : 'timeout';
      if (written !== 'ok' && posted.outcome === 'network_error') return deferred('both-failed');
      markPodSetupDone(familyId);
      logEvent({
        level: 'info',
        surface: 'onboarding',
        message: 'complete-setup',
        // The survey is always `not-seen` here (`stage: 'late'` says so); `detail` is what got
        // through, so a webhook blocked on this network is visible.
        context: {
          action: 'sent',
          stage: 'late',
          detail: `registry:${written}+slack:${posted.outcome}`,
        },
      });
      logEvent({
        level: 'info',
        surface: 'onboarding',
        message: 'late-complete',
        context: {
          action: 'sent',
          detail: late.leftAt,
          kind,
          // Explicit, for the join when the attempt itself has expired off the device.
          ...(late.attemptId ? { create_attempt_id: late.attemptId } : {}),
        },
      });
      countPodCreated(late);
      return true;
    } catch (e) {
      reportLateFailure(e, kind);
      return false;
    }
  }

  /** `navigator.onLine === false`; an unknown state counts as online (the send then says). */
  function isOffline(): boolean {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  function reportLateFailure(e: unknown, kind: string): void {
    reportError({
      surface: 'onboarding',
      message: `late-complete failed: ${e instanceof Error ? e.message : String(e)}`,
      error: e,
      severity: 'warning',
      context: { action: 'late-complete', detail: 'failed', kind },
    });
  }

  /**
   * The wizard's post-write step shown (kit, members, survey), recorded on the device marker so
   * a late completion says where the person left. A no-op with no marker. Never throws.
   */
  function notePodSetupStep(step: PodSetupStep): void {
    const familyId = useFamilyContextStore().activeFamilyId;
    if (familyId) notePodSetupStepFor(familyId, step);
  }

  /**
   * Cleanup after a failed `createNewFile`. Best-effort, never throws — the
   * caller's catch already has the originating error; this helper exists to
   * reduce the blast radius of the failure (don't leave a corrupt file under
   * its expected name where a future load attempt would pick it up).
   *
   * Steps:
   *   1. If we have a Drive fileId, rename it to `<name>.corrupt-<ts>` via
   *      `patchFileMetadata`. Rename failures log + report but don't propagate
   *      — the worst case is the corrupt file stays at its original name,
   *      still better than continuing as if the write succeeded.
   *   2. Clear in-memory state so a retry starts clean (no stale family key,
   *      no stale envelope, no pending file).
   *
   * The user-facing surface is the caller's responsibility — they have the
   * failure reason and can pick the right translated message. This keeps the
   * store layer free of UI concerns.
   */
  async function handleCreateFailure(partialFileId: string | null): Promise<void> {
    if (partialFileId && storageProviderType.value === 'google_drive') {
      try {
        const token = await requestAccessToken({ forceConsent: false });
        const { patchFileMetadata } = await import('@/services/google/driveService');
        const originalName = fileName.value ?? 'pod.beanpod';
        const corruptName = `${originalName}.corrupt-${Date.now()}`;
        await patchFileMetadata(token, partialFileId, { name: corruptName });
        console.warn(`[syncStore] Renamed partial pod file to ${corruptName}`);
      } catch (renameErr) {
        console.error('[syncStore] Failed to rename corrupt pod file:', renameErr);
        reportError({
          surface: 'createPod.renameFailed',
          message: 'Could not rename corrupt pod file during cleanup',
          error: renameErr instanceof Error ? renameErr : new Error(String(renameErr)),
          context: { fileId: partialFileId },
        });
      }
    }
    familyKey.value = null;
    clearEnvelope();
    pendingEncryptedFile.value = null;
  }

  /**
   * Map a thrown error from `createNewFile`'s critical section to the
   * `CreatePodFailureReason` tag we surface to the caller. The `step` argument
   * is the last marker the body crossed before throwing — set linearly through
   * the function body so classification is deterministic, not heuristic.
   */
  function classifyCreateFailure(step: CreatePodFailureReason, e: unknown): CreatePodFailureReason {
    // `verify` is also signalled by the typed `CorruptPayloadError` thrown
    // from the worker's `loadAndVerify` — if we see it anywhere, it's a verify
    // failure regardless of the step marker. (Defensive: the marker should
    // already be 'verify' by the time that throw happens.)
    // Either payload failure means the verify step failed. An OOM on a
    // just-created empty doc is effectively impossible, so a dedicated
    // CreatePodFailureReason would be unused surface area — the defensive
    // catch-all is the right answer here.
    if (e instanceof PayloadLoadError) return 'verify';
    return step;
  }

  /**
   * Create a new V4 beanpod file.
   *
   * Returns a `CreatePodResult` discriminated union: on success
   * `{ ok: true, kit }` — Phase 4: the pod is born PASSWORD-FREE, its only
   * envelope wrap is a freshly generated recovery kit's (generated internally
   * because the wrap needs the FK, which this function creates); the kit's
   * one-time code is returned for the wizard's mandatory display step and never
   * persisted. On failure `{ ok: false, reason, error }` where `reason` is the specific
   * failure mode the caller can branch on. The caller is responsible for
   * surfacing the failure to the user (it has translation context and can
   * pick the right per-reason message); this function does cleanup only.
   *
   * Ordering invariant — `markPodCreated()` is the point of no return and runs
   * ONLY after every preceding step succeeds, so the post-success state-
   * consistency invariant holds (see `docs/plans/`-equivalent or `src/types/sync.ts`):
   *   1. provider.write           (write)
   *   2. verifyJustWritten        (verify)  ← catches Shaun-class corruption
   *   3. await persistDoc         (persist) ← previously fire-and-forget
   *   4. await persistEnvelope    (persist) ← previously fire-and-forget
   *   5. await _registerCurrentFamilySync  (register) ← previously fire-and-forget
   *   6. markPodCreated (success)
   *
   * #128: the "Family pod created!" Slack post is NOT here any more. It moved to
   * `completePodSetup`, which runs after the kit, members and survey steps, so it can carry
   * the survey answer and the member count. A create left between this write and setup
   * completion (a reload, an app restart) posts on its next signed-in open on this device
   * instead, through the `podSetupPending` marker set below (`finishPendingPodSetup`).
   */
  async function createNewFile(
    _podFileName: string,
    memberId: string,
    familyId: string,
    familyName: string,
    /**
     * REVIEW-DEMO: demo/review seeding ONLY — skip every REMOTE interaction of
     * this create: the existing-pod registry LOOKUP (pre-write) and the registry
     * REGISTRATION (step 6). (The pod-created Slack ping lives in `completePodSetup`
     * since #128, which the demo seed never calls.)
     *
     * Skipping the lookup is safe HERE AND ONLY HERE: `signUp` minted this
     * familyId seconds earlier, so it cannot already have a pod.
     *
     * LOCAL writes (cache, envelope, cached family key, session) are deliberately
     * UNAFFECTED — the demo session should behave exactly like a real local one
     * on-device, and `signOutAndClearData` cleans all of it up. With ONE exception:
     * trust-on-create (step 7) is skipped, because a trusted reviewer device would keep
     * the demo pod through a plain sign-out.
     *
     * Set ONLY by `seedDemoFamily`. A real pod must ALWAYS register: the registry
     * entry is the recovery anchor for `ResumePodSetup`. Delete this parameter
     * when demo mode is retired.
     */
    opts?: { suppressRemoteSideEffects?: boolean }
  ): Promise<CreatePodResult> {
    // REVIEW-DEMO: read once so the call sites below can't diverge.
    const suppressRemote = opts?.suppressRemoteSideEffects === true;
    // The campaign tag (#118), read from the device stash for the signup registry write.
    // NOT consumed here: `completePodSetup` posts the Slack line that also needs it and
    // clears it then (#128). Demo mode sends nothing, so it reads nothing.
    const attribution = suppressRemote ? null : peekAttribution();
    // Re-entrancy guard. The UI shouldn't be able to call this twice
    // concurrently (the storage step disables its CTA while in flight), but
    // returning a typed reason instead of throwing makes any misuse loud and
    // testable rather than producing a silent race.
    if (criticalWriteState.value.kind !== 'idle') {
      return {
        ok: false,
        reason: 'concurrent-write',
        error: new Error(
          `createNewFile called while ${criticalWriteState.value.kind} is in flight`
        ),
      };
    }

    // Preconditions — `signUp()` should have left the doc initialized with the
    // owner member; refusing here keeps the failure visible BEFORE we write
    // anything to Drive, instead of producing an empty-doc envelope that the
    // user could land on `/nook` with.
    const familyStoreInst = useFamilyStore();
    const ownerMember = familyStoreInst.members.find((m) => m.id === memberId);
    if (!ownerMember) {
      return {
        ok: false,
        reason: 'precondition',
        error: new Error(
          `createNewFile precondition failed: owner member ${memberId} not in family store`
        ),
      };
    }

    // Fail-closed: the unified create flow builds the owner credential-less at
    // step 1 (`passwordHash` = the DEFERRED_PASSWORD_HASH sentinel, permanently —
    // kit-born families are password-free) and applies the real PIN hash via
    // `rehydrateOwnerDoc` on the finish surface BEFORE this runs. If the owner
    // still has no `pinHash`, the PIN step was skipped — writing the pod would
    // mint a family whose owner can never authenticate. Refuse the write
    // (structurally impossible to ship a credential-less pod) and report it
    // loudly. Subsumes the old password-sentinel check: sentinel + no pinHash is
    // exactly this refused state.
    if (!ownerMember.pinHash) {
      const err = new Error(
        `createNewFile refused: owner member ${memberId} has no pinHash (rehydrateOwnerDoc was not called before the write)`
      );
      reportError({
        surface: 'syncStore.deferredHashLeak',
        message: err.message,
        error: err,
        severity: 'critical',
      });
      return { ok: false, reason: 'precondition', error: err };
    }

    // Existing-pod guard (belt-and-braces above the Drive-only name-collision
    // check; also covers the local-file path). If the registry already holds a
    // `fileId` for this family, a real pod exists — creating would orphan it.
    // Scoped to `entry?.fileId` (NOT entry presence) so a genuinely-new family
    // (registered only later, at the `register` step below) is never blocked.
    // `lookupFamily` already returns null on any error / when the registry is
    // off, so this try/catch is defence-in-depth: a lookup failure must NOT
    // block a legitimate create — log and proceed (write/verify/register still
    // guard true collisions).
    let existingLookup: registry.RegistryLookup | null = null;
    // REVIEW-DEMO: skip this ENTIRE block for demo seeding — it is a live network
    // call and demo mode guarantees none. Safe here and only here: `signUp`
    // minted this familyId seconds ago, so it cannot already have a pod.
    if (!suppressRemote) {
      try {
        existingLookup = await registry.lookupFamilyResult(familyId);
        const existing = existingLookup.status === 'found' ? existingLookup.entry : null;
        if (existing?.fileId) {
          return {
            ok: false,
            reason: 'existing-pod',
            error: new Error(
              `createNewFile refused: registry already has a pod for family ${familyId} (fileId present)`
            ),
          };
        }
      } catch (e) {
        console.warn('[syncStore] createNewFile existing-pod lookup failed; proceeding:', e);
        reportError({
          surface: 'syncStore.createNewFile.lookupFailed',
          message: `existing-pod lookup failed before create (proceeding): ${(e as Error).message}`,
          error: e,
          severity: 'warning',
        });
      }
    }
    // DELIBERATE FAIL-OPEN, recorded so nobody "hardens" it without seeing the
    // trade: when the registry is unreachable we proceed with the create. Blocking
    // new-family creation during a registry outage would break onboarding for every
    // new user — far more common and more damaging than the narrow duplicate risk —
    // and `createNewFile` is one of the two creation paths that are explicitly
    // allowed. What changed is that the residual risk is now COUNTABLE.
    if (existingLookup?.status === 'unavailable') {
      logEvent({
        level: 'warn',
        surface: 'syncStore.createNewFile',
        message: 'existing-pod check unavailable — proceeding with create',
        context: { action: 'existing-pod-check-unavailable' },
      });
    }

    criticalWriteState.value = { kind: 'creating' };
    let step: CreatePodFailureReason = 'write';
    // ⚠️ GATES THE QUEUE CLEAR BELOW. Until THIS create's write has been attempted, anything in
    // the offline queue belongs to someone else's save.
    let writeAttempted = false;
    let partialFileId: string | null = null;

    try {
      // 1. Build the encrypted envelope (in-memory, no I/O). Phase 4: the
      // envelope's ONLY wrap at birth is the recovery kit's — full entropy,
      // offline-attack-proof; the owner's PIN is identity + device unlock,
      // never an envelope wrap. A kit-generation throw aborts here, BEFORE any
      // write, and surfaces through the mapped-error + cleanup path below.
      const fk = await generateFamilyKey();
      const { generateRecoveryKit } = await import('@/services/auth/recoveryKit');
      const kit = await generateRecoveryKit(fk);
      const wrappedKeys: Record<string, WrappedMemberKey> = {};
      // Note: the Automerge doc was initialized by `authStore.signUp()` (now in
      // the worker) before this function was called. We deliberately do NOT
      // re-init here — that would wipe the owner-member writes already in the doc.
      // Post the key to the worker, then have it encrypt the doc → payload; main
      // assembles the envelope (keys never leave main).
      await docClient.setFamilyKey(fk, familyId);
      const { payload, lineage } = await docClient.exportEncryptedPayload();
      const envelopeJson = createBeanpodV4(
        familyId,
        familyName,
        payload,
        // A create-time document has no lineage, so this derives 4.0; it is
        // passed rather than assumed so a future reuse over an existing
        // document cannot write a compacted payload labelled 4.0.
        lineage,
        wrappedKeys,
        {},
        {},
        {
          [kit.kitId]: kit.pkg,
        }
      );

      // 2. Write to provider. `getFileId()` is captured after write so the
      //    cleanup helper can target the correct file for rename on failure.
      const provider = syncService.getProvider();
      if (!provider) {
        // Same shape as the precondition failures above: refuse to advance
        // when a required dependency is missing rather than producing partial
        // state. Classified as 'write' because this is the write step's setup.
        throw new Error('createNewFile: syncService has no provider configured');
      }
      // ⚠️ THE DATA-LOSS BACKSTOP. `doSave()` refuses a cross-family write; this path calls
      // `provider.write()` DIRECTLY and did not. On native the in-memory provider survives the
      // Drive redirect (nothing unloads), so a provider bound to a previous family reached this
      // write on 2026-09-21 — and only a `drive.file` 404 stopped it overwriting that family's
      // pod with a brand-new envelope under a brand-new family key, unreadable by every device
      // holding the old one.
      //
      // Classified rather than thrown raw so the caller shows the storage step ("connect storage
      // again", which replaces the provider) instead of "check your connection".
      //
      // NO `reportError` here: `finalizePod` already reports every create failure at
      // `severity: 'critical'` with `surface: resumeSetup.<reason>`, and a second report would
      // page twice for one event.
      if (syncService.providerBelongsToAnotherFamily(familyId)) {
        step = 'provider-mismatch';
        throw new Error(
          `createNewFile refused: provider is bound to family ${syncService.getProviderFamilyId()} but this create is for ${familyId}`
        );
      }

      step = 'write';
      writeAttempted = true;
      const createAck = await provider.write(envelopeJson);
      // ⚠️ A QUEUED WRITE IS NOT A WRITE, AND THIS STEP MUST STOP HERE. The
      // provider catches a network failure, enqueues the bytes and RESOLVES —
      // so `createNewFile` ran on to record persisted bytes for a file nobody
      // received and then to `verifyJustWritten`, which read back nothing and
      // failed as `'verify'`. Creating a family offline was therefore reported
      // to the person as "the file we wrote back does not read correctly",
      // which reads as data corruption; the truth is "you are offline".
      //
      // `'write'` is an existing `CreatePodFailureReason`, and `step` is already
      // set to it — no new union member and no new copy.
      if (createAck?.queued === true) {
        throw new Error(
          'createNewFile: the pod write was queued offline and never left the device'
        );
      }
      // Capture size for the registry usage signal. This create write bypasses
      // syncService.doSave, so record it here — before step 'register' below —
      // so the create-path registration carries a real beanpodSizeKb, not null.
      syncService.recordPersistedBytes(utf8ByteLength(envelopeJson));
      partialFileId = provider.getFileId() ?? null;

      // 3. Verify the bytes we just wrote round-trip cleanly. Throws
      //    `CorruptPayloadError` (or generic Error for non-payload issues).
      step = 'verify';
      await verifyJustWritten(provider, fk, familyId);

      // 4. Commit in-memory state — we know the write is good. `replaceEnvelope`
      // is the uniform entry point; at this point `envelope.value` is null
      // (fresh pod creation), so the merge is a no-op.
      const env = parseBeanpodV4(envelopeJson);
      familyKey.value = fk;
      const mergedNew = replaceEnvelope(env);
      syncService.setFamilyKey(fk, mergedNew);

      // 5. Persist local cache (awaited so a cache failure surfaces as a real
      //    error before `markPodCreated`). The worker owns the cache: open the
      //    DB, flush the current doc, and persist the envelope.
      step = 'persist';
      // OPEN the cache DB without loading — the fresh owner doc is already
      // installed + verified. `initAndLoadCache` would LOAD any pre-existing cache
      // row (a prior/interrupted create for this familyId) OVER the owner doc,
      // then `flush()` would persist the stale doc + Drive-upload it over the good
      // file just written → data loss (ADR-032 F1).
      await docClient.openCache(familyId);
      await docClient.flush(); // persist the current doc to cache now
      await docClient.persistEnvelope(env);

      // 6. Register with the family registry (was fire-and-forget — now the
      //    recovery anchor for `ResumePodSetup`'s registry-first flow).
      step = 'register';
      // REVIEW-DEMO: never plant a synthetic family in the real registry.
      if (!suppressRemote) {
        await _registerCurrentFamilySync(attribution);
      }

      // 7. TRUST THE CREATING DEVICE — WITHOUT FAIL (2026-09-23, greg). The person
      //    who creates a family is on their own device; leaving it untrusted meant a
      //    plain "keep data" sign-out deleted the cached key and the PIN wrap, and a
      //    kit-born family whose kit was only ticked past was locked out for good.
      //    Pinned by createNewFile.test.ts ("MUST trust the creating device") — do not
      //    remove it without reversing that decision. `setDeviceTrust` never throws, so
      //    create can never fail because of trust. Skipped for the demo seed only.
      if (!suppressRemote) await useAuthStore().setDeviceTrust(true, 'create');

      //    Then cache the family key for auto-decrypt on reload — symmetric with
      //    what `decryptPendingFile` does for the load path. Without this,
      //    a hard reload (or an unexpected back-button interruption that
      //    survives the router guard) would land in a state where the
      //    provider config is persisted but the in-memory key is gone, and
      //    the user'd hit the "spilled beans" overlay with no way to
      //    auto-recover. `{force: true}`: the demo seed does not trust the
      //    device, and a failed trust write must still leave the create
      //    session reloadable.
      try {
        const exported = await getExportedFamilyKey();
        if (exported) {
          const settingsStoreInst = useSettingsStore();
          await settingsStoreInst.cacheFamilyKey(exported, familyId, { force: true });
        }
      } catch (cacheErr) {
        // Cache failure is non-fatal — the pod itself is fine, the user
        // just won't get the seamless reload. Report so we see if it
        // happens in the wild.
        console.warn('[syncStore] cacheFamilyKey after createNewFile failed:', cacheErr);
        reportError({
          surface: 'createPod.cacheFamilyKey',
          message: `Could not cache family key after pod creation: ${
            cacheErr instanceof Error ? cacheErr.message : String(cacheErr)
          }`,
          error: cacheErr instanceof Error ? cacheErr : new Error(String(cacheErr)),
          severity: 'warning',
        });
      }

      // 8. Point of no return. Auth invariant flips here and nowhere else
      //    in this function. From the caller's perspective, this is "your
      //    pod exists and the app is safe to enter".
      lastSync.value = toISODateString(new Date());
      useAuthStore().markPodCreated();
      // Brand-new family: flag it so the notifications watcher seeds the
      // what's-new read-state and DOESN'T pop a spotlight drawer for a user
      // who never not-had those features (2026-06-19). Decoupled one-shot flag
      // (no notificationsStore import here); consumed once in useNotifications.
      markFamilyJustCreated();
      // #128: no Slack post and no `clearAttribution` here; both moved to `completePodSetup`
      // (see the docblock above). The tag stays in the stash for that Slack line.
      // The pod exists and its setup is not complete until `completePodSetup` runs: mark it on
      // this device, so a reload or a restart before then still completes it on the next
      // signed-in open (`finishPendingPodSetup`). Only on the creating device, and never for the
      // demo seed, which never completes. Never throws.
      // The wizard's setup lock is requested FIRST, so no other tab can read the marker and win
      // the lock before the wizard does (see `finishPendingPodSetup`); held until the wizard's
      // `completePodSetup` run settles or `ResumePodSetup` unmounts (`releasePodSetupLock`).
      if (!suppressRemote) {
        dropSetupLockHold();
        releaseSetupLockHold = holdPodSetupLock(familyId);
        markPodSetupPending(familyId, memberId, currentCreateAttempt()?.id ?? null);
      }

      return { ok: true, kit: { kitId: kit.kitId, code: kit.code } };
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      const reason = classifyCreateFailure(step, err);
      console.error(`[syncStore] createNewFile failed at step '${step}':`, err);
      // Cleanup is best-effort and swallows its own errors; we always return
      // the originating reason + error so the caller can show a focused
      // user-facing message.
      await handleCreateFailure(partialFileId);
      // Drop any offline-queued save left by the failed write. `provider.write`
      // enqueues its envelope on a 401 / TokenExpired / 5xx / network error, and
      // that envelope is encrypted with the family key we are about to discard.
      // If it survives (the queue persists to sessionStorage and a NON-auth-gated
      // 'token-acquired'/'online' flush, or a post-reload 'startup', can fire it)
      // it would later overwrite a subsequently-created good pod with bytes no
      // cached key can decrypt — bricking the pod. During a create the only queued
      // content is this doomed create-write, so clearing on failure is safe and
      // closes the data-loss path for BOTH the auto-retry and the manual re-tap.
      //
      // ⚠️ ONLY ONCE THIS CREATE'S WRITE RAN can its envelope be in the queue. Before that — the
      // precondition, existing-pod and provider-mismatch refusals — the queue may hold ANOTHER
      // family's unsent save (the very provider the mismatch refused), and clearing it would
      // destroy that.
      if (writeAttempted) clearQueue();
      // Mirror to legacy error ref so any old callers still reading it see
      // the latest message; canonical signal is the returned discriminated
      // result.
      error.value = err.message;
      return { ok: false, reason, error: err };
    } finally {
      criticalWriteState.value = { kind: 'idle' };
    }
  }

  /**
   * Clear session key material
   */
  function clearSessionPassword(): void {
    familyKey.value = null;
    clearEnvelope();
  }

  /**
   * Export the current family key as base64 string.
   * Used for trusted device caching and passkey registration.
   */
  async function getExportedFamilyKey(): Promise<string | null> {
    if (!familyKey.value) return null;
    const { exportFamilyKey } = await import('@/services/crypto/familyKeyService');
    const { bufferToBase64 } = await import('@/utils/encoding');
    const raw = await exportFamilyKey(familyKey.value);
    return bufferToBase64(raw);
  }

  /**
   * Decrypt a pending file using a pre-obtained family key (skips password derivation).
   * Used by passkey/biometric flows that already have the family key.
   */
  /**
   * "A family key is in hand — open the pod with it."
   *
   * The tail shared by every route that obtains a family key outside the normal password
   * flow: the recovery kit today, device approval next. It decrypts the staged file,
   * classifies what went wrong, and — crucially — EMITS ON EVERY BRANCH, including
   * success.
   *
   * It exists because `LoadPodView.handleKitRedeem` had this sequence inline with two
   * terminal branches that emitted nothing: a decrypt failure after a kit that unwrapped
   * perfectly, and the handler's outer `catch`. Both are exactly the case worth seeing.
   *
   * ⚠️ TAKES THE FAMILY KEY AND NOTHING ELSE. An earlier draft threaded the login UI's
   * `RecoveryOpener` through here so the store could pass it on. It must not: `opener` is
   * consumed only by the VIEW's `finishLoaded`, which also calls `ensureDurableHome()` and
   * emits a component event. Threading a login-UI enum into a store action that never
   * reads it is the coupling that makes stores impossible to change later. The view keeps
   * the `reason` → `uiStrings` mapping and its own `finishLoaded` call.
   */
  async function openPodWithFamilyKey(
    familyKey: CryptoKey,
    /** The envelope entry that yielded `familyKey` (R5.23): a kit, an approval. */
    credential: OpeningCredential
  ): Promise<
    | { ok: true }
    | {
        ok: false;
        /** `revoked`: the document revokes `credential` (render `password.credentialRevoked`). */
        reason: 'no-pending' | 'payload' | 'decrypt' | 'revoked';
        payloadError?: RemoteBlocker;
      }
  > {
    if (!pendingEncryptedFile.value) {
      // A race, not a normal state — callers check `hasPendingEncryptedFile` first when
      // the pod being already open is a legitimate outcome for them.
      reportError({
        surface: 'login-flow',
        message: 'openPodWithFamilyKey called with no staged file',
        severity: 'warning',
        context: { action: 'open_with_key', error_code: 'no-pending' },
      });
      return { ok: false, reason: 'no-pending' };
    }

    const dec = await decryptPendingFileWithKey(familyKey, credential);
    if (!dec.success) {
      // A payload failure is NOT a wrong credential — the key unwrapped fine and it was
      // the pod that would not fit. Saying "wrong code" there would be a lie, which is
      // why the two are separate reasons rather than one. A revoked one is neither.
      const reason = dec.credentialRevoked
        ? ('revoked' as const)
        : dec.payloadError
          ? ('payload' as const)
          : ('decrypt' as const);
      logEvent({
        level: 'warn',
        surface: 'login-flow',
        message: 'open_with_family_key',
        context: { action: 'failed', error_code: reason },
      });
      return { ok: false, reason, ...(dec.payloadError ? { payloadError: dec.payloadError } : {}) };
    }

    // Emitted on the success path too, so an open *rate* is measurable rather than a
    // failure count.
    logEvent({
      level: 'info',
      surface: 'login-flow',
      message: 'open_with_family_key',
      context: { action: 'ok' },
    });
    return { ok: true };
  }

  async function decryptPendingFileWithKey(
    fk: CryptoKey,
    /**
     * What yielded `fk` (R5.23). REQUIRED, so every key route names its credential and none can
     * bypass the sign-in refusal: an envelope wrap (magic link, joining link, recovery kit,
     * device approval) is checked against the document's revocations; a key this device holds
     * (PIN, biometric, trusted device) is `{ kind: 'device' }`, which member removal governs
     * instead (see `OpeningCredential`).
     */
    credential: OpeningCredential
  ): Promise<{
    success: boolean;
    error?: string;
    /** The translated sentence for a refusal. Render this, never `error`. */
    errorKey?: UIStringKey;
    /** The document revokes `credential` (R5.23). */
    credentialRevoked?: boolean;
    payloadError?: RemoteBlocker;
  }> {
    const pending = pendingEncryptedFile.value;
    if (!pending) return { success: false, error: 'No pending file' };

    // See `decryptPendingFile`: saves held across a cross-family decrypt (audit C3).
    const decryptGuard = beginPendingDecrypt(pending);
    try {
      // Hoisted above the post so the actor can be derived for the RIGHT family
      // — a pure move, no behaviour change.
      const famId = pending.envelope.familyId || useFamilyContextStore().activeFamilyId;
      // R5.23 (`admitOpeningCredentials`): before the key reaches the worker, and again after
      // the merge below.
      if (!(await admitOpeningCredentials(pending, famId, [credential], decryptGuard))) {
        return REVOKED_CREDENTIAL;
      }
      // Post the key + the stable actor so it can decrypt + merge/adopt (cross-family: after
      // any in-flight save or merge settles, round 3).
      await decryptGuard.postKey(fk, famId ?? '');
      if (famId) {
        // The helper may arm a publish (kept-local, an adopt whose migration
        // emitted a change, or a rebase that replayed offline work). The
        // `reloadAllStores()` below cancels it and puts it back — see the
        // comment on that cancel. Nothing to track here.
        // ⚠️ NEVER `user-file` HERE, and deliberately no parameter to pass
        // one. This is the passkey / biometric / trusted-device / PIN path:
        // the human proved WHO THEY ARE. Nobody showed them a dialog about
        // replacing their data, so this path may not reach the context that
        // discards it.
        await replaceDocWithCacheRecovery(pending.envelope, famId, fk);
      } else {
        // ⚠️ `no-local-document`: no `familyId`, so nothing of this family is
        // installed and the lineage question is moot. Never `user-file` — that
        // would permit a merge into whatever document the worker holds.
        await docClient.mergeRemoteEnvelope(pending.envelope, pending.envelope.familyId, {
          kind: 'no-local-document',
        });
      }

      // R5.23, after the merge that hands main the document's revocation mirror.
      if (!(await admitOpeningCredentials(pending, famId, [credential], decryptGuard))) {
        return REVOKED_CREDENTIAL;
      }

      // A different family's envelope is cleared first (audit C3).
      if (decryptGuard.crossFamily) clearEnvelope();
      familyKey.value = fk;
      const decryptedMerged = replaceEnvelope(pending.envelope);
      syncService.setFamilyKey(fk, decryptedMerged);
      isConfigured.value = true;

      // Adopt family identity — ensure the file's family is registered and active
      const { getActiveFamilyId } = await import('@/services/indexeddb/database');
      let activeFamilyId = getActiveFamilyId();
      const familyCtx = useFamilyContextStore();
      const fileFamilyId = pending.envelope.familyId;

      if (fileFamilyId) {
        // Register the family if it's not yet in the local registry
        const isKnown = familyCtx.allFamilies.some((f) => f.id === fileFamilyId);
        if (!isKnown) {
          await familyCtx.createFamilyWithId(
            fileFamilyId,
            pending.envelope.familyName ?? 'My Family'
          );
        } else if (fileFamilyId !== familyCtx.activeFamilyId) {
          await familyCtx.switchFamily(fileFamilyId);
        }
        activeFamilyId = fileFamilyId;
      } else if (activeFamilyId && activeFamilyId !== familyCtx.activeFamilyId) {
        await familyCtx.switchFamily(activeFamilyId);
      }

      // Bind Google Auth to this family. initializeAuth now performs the
      // guarded pending→family migration itself (single source of truth), so
      // no separate migratePendingRefreshToken call is needed here.
      if (activeFamilyId && pending.driveFileId) {
        await initializeAuth(activeFamilyId);
      }

      await installPendingProvider(pending, activeFamilyId, false);
      decryptGuard.succeeded();

      // Clear pending
      pendingEncryptedFile.value = null;
      needsPermission.value = false;
      lastSync.value = toISODateString(new Date());

      // The worker owns the cache (opened + persisted by replaceDocWithCacheRecovery;
      // envelope cache seeded by setFamilyKey) — no main-thread persist needed.

      await settingsRepo.saveSettings(
        {
          syncEnabled: true,
          encryptionEnabled: true,
          syncFilePath: fileName.value ?? undefined,
        },
        { preserveTimestamp: true }
      );

      // Cache exported family key so auto-decrypt works after page refresh.
      // Force-cache during join/decrypt flow (driveFileId present) since the user
      // just proved a family secret on this device — it's clearly their personal device.
      // NON-FATAL (review R2-F1): see decryptPendingFile — a cache failure must never
      // fail an open that already succeeded.
      try {
        const settingsStore = useSettingsStore();
        if (familyCtx.activeFamilyId) {
          const exported = await getExportedFamilyKey();
          if (exported) {
            const forceCache = !!pending.driveFileId || !!pending.provider;
            await settingsStore.cacheFamilyKey(exported, familyCtx.activeFamilyId, {
              force: forceCache,
            });
          }
        }
      } catch (cacheErr) {
        reportError({
          surface: 'login-flow',
          message: 'cacheFamilyKey after decryptPendingFileWithKey failed (non-fatal)',
          error: cacheErr,
          severity: 'warning',
          context: { action: 'cache_after_decrypt_failed' },
        });
      }

      await reloadAllStores();

      // ⚠️ THE FULL HOUSEKEEPING, not a bare `setupAutoSync()` — this is the join/kit
      // terminus and it was the ONLY load terminus that skipped it. What a joiner was
      // therefore missing, for the life of the session:
      //   · `setupTokenExpiryHandler` — no self-recovery and no reconnect escalation when
      //     the access token dies, so an hour after joining Drive simply stops working
      //     with nothing on screen to explain it or offer a way back;
      //   · `reconcileDriveTokenForMember` — their refresh token is never mirrored into
      //     the `.beanpod`, so the family file never learns this member can reach Drive;
      //   · `updateProviderEmailAfterLoad` — the connected-account display stays blank.
      // It is a superset of what was here: it ends in `setupAutoSync()` and
      // `markPodCreated()` itself, the latter being the podCreated invariant that keeps a
      // joinee from being routed into "create recovery".
      await runPostLoadDriveHousekeeping();
      return { success: true };
    } catch (e) {
      // Carry the class out, exactly as `decryptPendingFile` does. This is the
      // BUSIER of the two: it backs the trusted-device auto-open, the PIN cold
      // path (the default sign-in since 0.13R2), kit redeem and the invite
      // join. Without it every one of those reads an out-of-memory failure as a
      // bad credential — and `LoadPodView.tryAutoDecrypt` responds by DELETING
      // the device's cached family key, which was perfectly valid.
      // ⚠️ ANY BLOCKER, not only a payload one. The lineage guard now throws in
      // the WORKER, so a `PodLineageError` arrives here on the PIN /
      // trusted-device / password cold-open path. Without this arm it latched
      // nothing (so the 10s poller kept re-downloading the whole pod), reached
      // no surface (so `LineageBanner` never rendered), reported nothing to
      // CloudWatch, and — worst — returned WITHOUT `payloadError`, which
      // `LoadPodView.tryAutoDecrypt` reads as a stale credential and responds to
      // by DELETING this device's perfectly good cached family key.
      if (isRemoteBlocker(e)) {
        notePodUnopenable(e);
        return { success: false, error: (e as Error).message, payloadError: e };
      }
      return { success: false, error: (e as Error).message };
    } finally {
      await decryptGuard.finish();
    }
  }

  /**
   * Wrap the family key for a member with their password and add the wrappedKey entry to
   * the envelope so the member can decrypt from any browser/device. The wrap (salt, cost,
   * recorded `iterations`) comes from the one helper, `wrapFamilyKeyWithSecret` (ADR-041).
   */
  async function wrapFamilyKeyForMember(memberId: string, password: string): Promise<void> {
    if (!familyKey.value) throw new Error('No family key loaded');
    await addMemberWrappedKey(memberId, await wrapFamilyKeyWithSecret(familyKey.value, password));
  }

  /**
   * Set (or remove) a member's wrapped-key envelope entry, then persist.
   * Passing `entry` assigns it; passing `undefined` DELETES the member's entry
   * — the transactional-rotation rollback (authStore.rotateMemberPassword) uses
   * the delete form to restore a member who had NO prior entry (first-time
   * password set), which must remove the entry rather than leave the new one.
   * The single write path for member wrapped keys (add + remove both persist
   * via the same setEnvelope RPC, keeping the worker cache in sync).
   */
  async function setMemberWrappedKey(
    memberId: string,
    entry: WrappedMemberKey | undefined
  ): Promise<void> {
    // ⚠️ AUTHORITATIVE, and through the entry helper (audit C2). This used to spread
    // `envelope.value`, which a poll merge never updates — so a rotation written just after
    // a background sync erased whatever that sync had brought in (a peer's passkey, a peer's
    // invite) and reinstated anything it had revoked.
    const base = authoritativeEnvelope();
    if (!base) throw new Error('No envelope loaded');
    // eslint-disable-next-line security/detect-object-injection -- memberId is the caller's member
    const previous = base.wrappedKeys?.[memberId];
    if (entry && previous?.wrapped && previous.wrapped !== entry.wrapped) {
      const restoredKey = revocationKey('wrappedKeys', memberId, entry.wrapped);
      if (restoredKey in (base.revokedKeys ?? {})) {
        // A ROLLBACK: the exact bytes being written were retired by this device's own
        // rotation a moment ago (`authStore.restoreCredential`). Wrap ciphertexts carry a
        // random IV, so identical bytes can only be a restore, never a fresh mint. Lift the
        // local tombstone, or the restored wrap is filtered out at the next merge and the
        // member is left with NO password wrap. If the rotation did land remotely, the
        // remote's copy of the tombstone wins the union again — that is the convergence
        // case `rotateMemberPassword` already pages on.
        liftLocalTombstone(restoredKey);
        logEvent({
          level: 'info',
          surface: 'sync-envelope',
          message: 'rotation rolled back; local tombstone for the restored wrap lifted',
          context: { action: 'rotation-tombstone-lifted', member_id_tail: memberId.slice(-8) },
        });
      } else {
        // ⚠️ TOMBSTONE THE OLD WRAP BEFORE WRITING THE NEW ONE. `wrappedKeys` merges
        // local-wins, so without this any other signed-in device still holding the old
        // wrap republishes it on its next save and the rotation silently un-happens — the
        // old password keeps opening the pod. VALUE-PINNED, so only that exact wrap dies
        // and the member's new one (and any later re-wrap) is untouched.
        // Envelope only (`mirror: false`): the rollback above must be able to lift it.
        revokeEnvelopeEntries(
          {
            [revocationKey('wrappedKeys', memberId, previous.wrapped)]: {
              revokedAt: new Date().toISOString(),
              wrapped: previous.wrapped,
            },
          },
          { mirror: false }
        );
      }
    }
    // The entry is passed through WHOLE (never rebuilt as `{ wrapped, salt }`), so every
    // field it carries survives, `iterations` included (ADR-041).
    setEnvelopeEntry('wrappedKeys', memberId, entry ?? null);
  }

  /**
   * Remove ONE tombstone from this device's envelope. Only for undoing this device's own
   * not-yet-confirmed rotation (`setMemberWrappedKey`); a tombstone a peer published comes
   * straight back with the next merge, by design.
   */
  function liftLocalTombstone(key: string): void {
    const base = authoritativeEnvelope();
    if (!base?.revokedKeys || !(key in base.revokedKeys)) return;
    const { [key]: _lifted, ...rest } = base.revokedKeys;
    commitEnvelope({ ...base, revokedKeys: rest });
  }

  /**
   * Add a wrapped key entry to the envelope for a new member (joinFamily flow).
   * Delegates to `setMemberWrappedKey` (one write path, DRY).
   */
  async function addMemberWrappedKey(memberId: string, entry: WrappedMemberKey): Promise<void> {
    await setMemberWrappedKey(memberId, entry);
  }

  /**
   * Add an invite key package to the envelope and persist.
   * Returns the token hash (storage key) so the caller can verify storage.
   */
  /**
   * Returns whether the invite key REACHED the durable file (R2-F15): a device link
   * with a 15-minute expiry is useless if the key is local-only — the mint UI needs
   * the truth to warn instead of handing out a dead QR. (In-memory + cache always
   * updated; a false return means "rides the next save".)
   */
  async function addInvitePackage(tokenHash: string, pkg: InviteKeyPackage): Promise<boolean> {
    // ⚠️ STAGING IS THE HELPER'S JOB TOO. This used to hand-roll the spread, assign
    // `envelope.value` and call `setEnvelope` itself, immediately before a raw publish —
    // which is `publishEnvelopeEntry`'s entire body, minus its rollback.
    //
    // ⚠️ BOUNDED, VIA THE SAME HELPER AS EVERY OTHER CREDENTIAL PUBLISH. This was a raw
    // `await syncNow(true)` with NO timeout — the one credential write in the app that never
    // got the memo, while `setMemberLinkWrap`, `publishDeviceApprovalWrap` and
    // `revokeMemberLink` all run through `publishEnvelopeEntry`. `publishEnvelopeEntry`'s own
    // docblock says an unbounded sync here "holds up the whole flow behind it", and it did:
    // greg watched a magic-link spinner run for 45 seconds with nothing logged and no way out
    // but a page reload.
    const outcome = await publishEnvelopeEntry({
      dict: 'inviteKeys',
      key: tokenHash,
      // The WHOLE package, never a hand rebuild: `iterations` (ADR-041) must ride along.
      value: pkg,
      /**
       * ⚠️ NEVER ROLL BACK AN INVITE KEY, and the DEFAULT here is wrong for one.
       *
       * Rolling back is right for a mint whose caller WITHHOLDS the credential on failure —
       * a dead wrap in the envelope would make the UI claim a live link. `mintDeviceLink`
       * does check. But `useInviteFlow.generateFreshInviteLink` does NOT: it discards this
       * return value and renders the link and its QR regardless. With rollback on, an
       * offline publish (`doSave` reports a merely QUEUED write as failed) would strip the
       * wrap locally as well as never sending it — so the key would exist NOWHERE while the
       * owner shared a URL that can never be redeemed, and `regenerateLinkForEmail`
       * short-circuits on the cached token and re-serves the same dead one.
       *
       * Left staged, it rides the next successful save. That self-heal is what the raw
       * `syncNow` this replaced happened to give for free, and it must not be lost along
       * with the unbounded wait that came with it.
       */
      rollbackOnFailure: false,
    });
    const saved = outcome === 'saved';
    if (!saved) {
      console.error(
        '[syncStore] addInvitePackage: publish not confirmed — invite key may not be on Drive'
      );
      logEvent({
        level: 'warn',
        surface: 'login-flow',
        message: 'invite key publish deferred — not yet on the durable file',
        context: { action: 'invite_key_publish_deferred', error_code: outcome },
      });
    }
    return saved;
  }

  /**
   * Persist a family-name rename to the DURABLE .beanpod envelope.
   *
   * The family name lives in the V4 envelope metadata (`familyName`), NOT in the
   * Automerge document — so an ordinary doc autosave never carries a rename, and
   * `reEncryptEnvelope` preserves the loaded envelope's `familyName` on every
   * save. Left alone, a rename only reaches the LOCAL registry (familyContext),
   * which a fresh load rebuilds from `envelope.familyName` (see syncService's
   * load path), so the new name is silently lost on a new device, a cleared
   * cache, or the in-memory review demo. This commits the rename onto the
   * AUTHORITATIVE envelope via `commitEnvelope` (which also pushes it to the
   * worker/service cache the durable save reads) and forces a save so the file
   * the NEXT load reads carries the new name.
   *
   * Returns whether the durable save succeeded. A `false` is non-fatal: the new
   * name is already staged in the service envelope, so the next successful save
   * (any doc change) will carry it. Never throws.
   */
  async function persistFamilyName(name: string): Promise<boolean> {
    // Authoritative, not `envelope.value` (audit C2): building the rename from the
    // pre-merge snapshot republished it over whatever a poll merge had just brought in.
    const base = authoritativeEnvelope();
    if (!base) {
      // No durable pod yet (pre-creation) or an in-memory review-demo session —
      // there is no file to persist into; the local registry update is all there is.
      logEvent({
        level: 'info',
        surface: 'family-rename',
        message: 'family rename: no envelope loaded, skipping durable persist',
        context: { action: 'persist-skip-no-envelope' },
      });
      return false;
    }
    if (base.familyName === name) return true;

    commitEnvelope({ ...base, familyName: name });
    const saved = await syncNow(true);
    // Mirror the new name into the remote registry so the account's family list
    // reflects it without waiting for the next login event. Best-effort (the call
    // is fire-and-forget and self-logs its own failures).
    registerCurrentFamily({}, { isLoginEvent: false });

    logEvent({
      level: saved ? 'info' : 'warn',
      surface: 'family-rename',
      message: saved
        ? 'family rename persisted to durable envelope'
        : 'family rename staged but durable save failed; will persist on the next save',
      context: { action: saved ? 'persist-ok' : 'persist-deferred' },
    });
    return saved;
  }

  /**
   * ⚠️ `disconnect()` WAS HERE AND IS DELETED (2026-09-08).
   *
   * It had no production caller and it called `registry.removeFamily`, i.e. it
   * deleted the family's SHARED registry row. Kept around, it was a loaded gun
   * pointed at the same defect that made greg's pod report an owner it never
   * had. It also carried the seventh and last `lastSyncTimestamp` write, which
   * the `?: never` tombstone on `Settings` cannot catch because it assigned
   * `undefined`; deleting this function is what removes it.
   *
   * If a real "disconnect this device from its file" action is ever needed, it
   * must NOT touch the remote registry row. Only the owner-gated full-family
   * deletion may do that. See docs/investigations/2026-09-08-compaction-fallout.md.
   */

  /**
   * Build the encrypted `.beanpod` envelope for a manual export.
   *
   * Deliberately does NOT deliver the file. Delivery toasts on failure, and a
   * Pinia store that can talk to the user is a boundary that is very hard to
   * re-close — so the store hands back bytes and its page (SettingsPage) calls
   * `deliverFile`, then `markExported()` only if a file actually landed.
   *
   * THROWS when there is no family key rather than setting `error.value` and
   * returning: the old shape was unsurfaced (nothing rendered `error.value` on
   * this path), so the export silently did nothing.
   */
  async function buildExportEnvelope(
    /**
     * `compactionBackup` is passed ONLY by the compaction flow: the
     * pre-compaction safety pair must be a 5.0 file even though its payload is
     * not yet compacted, or a pre-guard build could open it from a picker and
     * fork the family onto the backup. Every other export stays derived from
     * the document. See `beanpodVersionFor`.
     */
    opts?: { compactionBackup?: true }
  ): Promise<{ json: string; filename: string }> {
    if (!familyKey.value || !envelope.value) {
      throw new Error('No family key — cannot export');
    }
    // The worker encrypts the current doc → payload; main assembles the envelope.
    const { payload, lineage, hasCounters } = await docClient.exportEncryptedPayload();
    const date = new Date().toISOString().split('T')[0];
    return {
      // Round 3: `hasCounters` from the same export, so a Counter pod's backup stays 6.0.
      json: reEncryptEnvelope(envelope.value, payload, lineage, { ...opts, hasCounters }),
      filename: `my-family-${date}.beanpod`,
    };
  }

  /** Stamp the export timestamp. Called ONLY once a file genuinely landed. */
  function markExported(): void {
    lastSync.value = toISODateString(new Date());
  }

  /**
   * Manual import — opens picker, validates V4, prompts for password
   */
  async function manualImport(): Promise<{
    success: boolean;
    /** Developer-facing, for logs. The page renders a translated key, never this. */
    error?: string;
    needsPassword?: boolean;
    payloadError?: RemoteBlocker;
    cancelled?: true;
  }> {
    const result = await loadFromNewFile();
    if (result.cancelled) return { success: false, cancelled: true };
    if (result.needsPassword) {
      return { success: false, needsPassword: true, error: 'Encrypted file requires password' };
    }
    return { success: result.success, payloadError: result.payloadError };
  }

  // Guard: suppress auto-sync during store reloads
  let isReloading = false;

  /**
   * Reload all stores from the in-memory Automerge document.
   */
  async function reloadAllStores(): Promise<void> {
    // A doc is live and being projected into Pinia, so whatever latched
    // `podUnopenable` no longer holds. THE chokepoint: every successful open
    // reaches here (cold, cached, dropped, picked, decrypted, joined), and the
    // paths that must NOT clear it do not — `shouldSkipOpenRead()`'s branch
    // returns 'refreshed' having downloaded and materialized nothing, and an
    // earlier attempt to clear from `runPostLoadDriveHousekeeping` disarmed the
    // breaker there and let the poller straight back on.
    bumpOpenCycle('storeReload'); // no-op outside an open window
    // Captured at ENTRY: the flag can flip while a snapshot-phase reload is still awaiting,
    // and maintenance must never run on the snapshot copies that reload put in the stores.
    const maintenanceDue = isAuthoritativeLoaded();
    isReloading = true;
    // ⚠️ CANCEL, BUT REMEMBER. The cancel buys a quiet window for the
    // projection; it is not a decision that the pending publish was unwanted.
    // Three separate bugs came from conflating those: a kept-local publish, an
    // adopt whose migration emitted a real change, and the dedup's own
    // deletions were each armed by a merge and then silently dropped here, and
    // each was fixed by adding one more re-arm at one more call site — which
    // left the NEXT branch (the rebase, Stage 3) broken in the same way, its
    // rescued offline work sitting on one device with nothing to push it.
    // Restoring the intent here covers every branch, including ones not yet
    // written. A caller that genuinely means to abandon a save cancels BEFORE
    // calling this (`useRemoteFileOverLocalDocument`, `reloadIfFileChanged`),
    // so there is nothing left for this to find.
    const publishWasArmed = syncService.cancelPendingSave();

    const highlightStore = useSyncHighlightStore();
    if (isCrossDeviceReload) {
      highlightStore.snapshotBeforeReload();
    }

    try {
      const familyStoreInst = useFamilyStore();
      const accountsStore = useAccountsStore();
      const transactionsStore = useTransactionsStore();
      const assetsStore = useAssetsStore();
      const goalsStore = useGoalsStore();
      const settingsStore = useSettingsStore();
      const recurringStore = useRecurringStore();
      const todoStore = useTodoStore();
      const listStore = useListStore();
      const activityStore = useActivityStore();
      const vacationStore = useVacationStore();
      const budgetStore = useBudgetStore();
      const favoritesStoreInst = useFavoritesStore();
      const sayingsStoreInst = useSayingsStore();
      const memberNotesStoreInst = useMemberNotesStore();
      const allergiesStoreInst = useAllergiesStore();
      const medicationsStoreInst = useMedicationsStore();
      const milestonesStoreInst = useMilestonesStore();
      const recipesStoreInst = useRecipesStore();
      const mealPlanStoreInst = useMealPlanStore();
      const responsibilityStoreInst = useResponsibilityStore();
      const choreStoreInst = useChoreStore();
      // Created here on every device (#148): creating it registers the stars week close as load
      // maintenance, so a week is frozen even on a device that never opened a star page.
      const starStoreInst = useStarStore();
      const emergencyContactsStoreInst = useEmergencyContactsStore();

      // Snapshot permission state before reload for diagnostics
      const prevMember = familyStoreInst.currentMember;
      const prevMemberId = familyStoreInst.currentMemberId;

      // Timed: the full ~21-store re-projection out of Automerge, re-run after
      // every merge. `Promise.all` gives no real parallelism here (it's all
      // synchronous WASM materialization on one thread), so its wall-clock is
      // effectively main-thread-blocking time.
      const failuresBefore = storeActionFailureCount();
      lastReloadLeftError = true; // until the loaders resolve: a rejection counts as a failure
      beginLoadPhase(); // loaders are read-only; `docClient.mutate` reports a write in here
      await measureAsync('stores.reloadAll', () =>
        Promise.all([
          familyStoreInst.loadMembers(),
          accountsStore.loadAccounts(),
          transactionsStore.loadTransactions(),
          assetsStore.loadAssets(),
          goalsStore.loadGoals(),
          settingsStore.loadSettings(),
          recurringStore.loadRecurringItems(),
          todoStore.loadTodos(),
          listStore.loadLists(),
          activityStore.loadActivities(),
          vacationStore.loadVacations(),
          budgetStore.loadBudgets(),
          favoritesStoreInst.loadFavorites(),
          sayingsStoreInst.loadSayings(),
          memberNotesStoreInst.loadMemberNotes(),
          allergiesStoreInst.loadAllergies(),
          medicationsStoreInst.loadMedications(),
          milestonesStoreInst.loadMilestones(),
          recipesStoreInst.loadRecipes(),
          mealPlanStoreInst.loadMealPlans(),
          responsibilityStoreInst.load(),
          choreStoreInst.loadChores(),
          starStoreInst.loadStars(),
          emergencyContactsStoreInst.loadEmergencyContacts(),
        ])
      ).finally(endLoadPhase);

      // ANY loader failure, whatever ref it reports through (`error`, `cyclesError`, ...):
      // every loader runs through `wrapAsync`, which counts its failures.
      lastReloadLeftError = storeActionFailureCount() !== failuresBefore;

      // Diagnostic: detect permission changes after reload
      const newMember = familyStoreInst.currentMember;
      if (prevMember && prevMemberId === familyStoreInst.currentMemberId) {
        if (prevMember.canViewFinances !== newMember?.canViewFinances) {
          console.warn(
            '[reloadAllStores] canViewFinances changed during reload:',
            prevMember.canViewFinances,
            '→',
            newMember?.canViewFinances,
            'member:',
            prevMemberId,
            'crossDevice:',
            isCrossDeviceReload
          );
        }
      } else if (prevMemberId !== familyStoreInst.currentMemberId) {
        console.warn(
          '[reloadAllStores] currentMemberId changed during reload:',
          prevMemberId,
          '→',
          familyStoreInst.currentMemberId
        );
      }
    } finally {
      await nextTick();
      isReloading = false;
      // Put back what the cancel above took, once the projection has settled,
      // so the restored intent describes the post-reload state.
      // (Ordering is not load-bearing: `isReloading` gates only
      // `reloadIfFileChanged`'s early return, never `triggerDebouncedSave`.)
      if (publishWasArmed) syncService.triggerDebouncedSave();
    }

    if (isCrossDeviceReload) {
      useSyncHighlightStore().detectChanges();
    }
    // Load-time writers run now, on the authoritative store data (never awaited).
    if (maintenanceDue) runLoadMaintenance('reload');
  }

  /**
   * Try to decrypt a pending encrypted file using the cached family key.
   * Shared helper for loadFamilyData, reloadIfFileChanged, and backgroundSyncFromFile.
   * Returns true if decryption succeeded.
   */
  async function tryDecryptWithCachedKey(): Promise<
    boolean | { success: false; payloadError: RemoteBlocker }
  > {
    const familyCtx = useFamilyContextStore();
    const settingsStore = useSettingsStore();
    const famId = familyCtx.activeFamilyId;
    const cachedKeyB64 = famId ? await settingsStore.getCachedFamilyKey(famId) : null;
    if (!cachedKeyB64) return false;

    try {
      const { importFamilyKey } = await import('@/services/crypto/familyKeyService');
      const { base64ToBuffer } = await import('@/utils/encoding');
      const fk = await importFamilyKey(new Uint8Array(base64ToBuffer(cachedKeyB64)));
      // The trusted-device cache is a key this device holds, not an envelope wrap: member
      // removal governs it, not the document's tombstones (`OpeningCredential`).
      const result = await decryptPendingFileWithKey(fk, { kind: 'device' });
      // Carry the class out. This helper backs the MAIN cold-boot path (App.vue
      // path 1b's `needsPassword` branch), the background refresh and the
      // file-changed reload; returning a bare `false` sent all three to a
      // credential-recovery screen for a failure no credential can fix, and the
      // two refresh callers additionally cleared `pendingEncryptedFile`.
      if (result.payloadError) return { success: false, payloadError: result.payloadError };
      return result.success;
    } catch (e) {
      // Cached key invalid — caller handles fallback. Logged rather than
      // swallowed: this DELETES a credential, so "why did my trusted device
      // stop working?" has to be answerable from the firehose alone.
      logEvent({
        level: 'warn',
        surface: 'pod-load-failure',
        message: 'cached family key discarded after a failed decrypt',
        context: { action: 'cached-key-cleared' },
        error: e instanceof Error ? e : new Error(String(e)),
      });
      if (famId) await settingsStore.clearCachedFamilyKey(famId);
      return false;
    }
  }

  /**
   * Surface the reconnect banner if the boot-time data load is stuck on a
   * silent-refresh-failed `TokenExpiredError`. Deferred ~4s so wake events
   * (focus, pageshow, online) have a chance to land first; the
   * `onTokenAcquired` self-heal handler cancels the timer on any
   * successful acquisition.
   *
   * Boundary: only fires for Google Drive (the only provider with token
   * expiry semantics) and only when the banner isn't already up.
   *
   * NOTE: this is the ONLY writer that raises `showGoogleReconnect` on the read
   * path, and deliberately so — raising the banner from anywhere else (e.g. a
   * manual-refresh handler) trips the guard below and silently suppresses the
   * critical page, trading a real alerting signal for a faster banner.
   */
  function scheduleColdStartReconnectEscalation(lastErr: string | null): void {
    if (storageProviderType.value !== 'google_drive') return;
    if (showGoogleReconnect.value) return;
    // Synchronous signal for the post-init health check (suppresses the false
    // data-loss overlay/page during the defer window). Cleared when the defer
    // resolves (below) or the token recovers (onTokenAcquired).
    reconnectEscalationPending.value = true;
    coldStartReconnectDefer.schedule(() => {
      reconnectEscalationPending.value = false;
      if (isTokenValid()) return; // recovered via wake event; nothing to do
      if (showGoogleReconnect.value) return; // raced with the auth-layer escalation
      // ⚠️ THE LOAD FAILED BECAUSE THE PROXY REFUSED THIS BUILD (stale-file protection R1), not
      // because consent lapsed. The reconnect prompt would end in a code exchange refused the
      // same way, and this surface's report is about consent. `verifyPodAccess` is the one
      // writer of the pod-access banner and names this `APP_TOO_OLD` (the update action); it
      // logs the result itself, at the registry's non-paging severity.
      if (wasRefusedAsAppTooOld()) {
        void verifyPodAccess();
        return;
      }
      showGoogleReconnect.value = true;

      // Diagnostic context for the silent-refresh failure mode. Added
      // 2026-05-14 to disambiguate iOS PWA wake-race vs Lambda cold start vs
      // token revocation vs other transient causes. Builder is shared with
      // the `offline-queue-flush` surface (2026-05-20) — DRY single source.
      // Carries `refresh_token_age_ms` on the revocation path: a consistent
      // ~7d age implies an expiry clock, scattered ages imply Google's
      // per-client refresh-token cap evicting oldest-first.
      const ctx = buildSilentRefreshAlertContext();

      // Suppress ONLY the genuinely by-design case: a user who has never
      // connected Drive has no token to refresh, the banner is the designed
      // UX response, and there is nothing to investigate.
      //
      // Do NOT key this on `hadRefreshToken === false`. That flag cannot tell
      // the by-design case apart from a revocation: `performSilentRefresh`'s
      // permanent branch CLEARS the stored token, so every refresh after the
      // first one this session takes the `!currentRefreshToken` early return
      // and also reports `hadRefreshToken: false`. Keying on it suppressed a
      // week of real `invalid_grant` revocations (2026-07-09) — the cold-start
      // surface stayed silent while only `offline-queue-flush` paged, biasing
      // the sample and misdirecting two sessions of investigation.
      //
      // `error_code` carries the disambiguated reason (see SilentRefreshReason).
      if (ctx.error_code === 'silent-refresh:no-token-stored') {
        console.warn(
          '[syncStore] cold-start reconnect: no stored refresh token, banner shown ' +
            '(no auto-recovery possible; user must reconnect). ' +
            `lastError: ${lastErr ?? 'unknown'}, visibility: ${ctx.visibility_state}`
        );
        return;
      }

      reportError({
        surface: 'cold-start-reconnect-escalation',
        // The user is shown the reconnect prompt and recovers with one tap, so it
        // does not page (2026-10-15 paging policy); the rate stays in CloudWatch.
        severity: 'error',
        message:
          'Cold-start data load stuck on auth-transient (silent refresh failed); ' +
          `banner surfaced after ${COLD_START_RECONNECT_DEFER_MS}ms defer window. ` +
          `lastError: ${lastErr ?? 'unknown'}`,
        // The Slack renderer JSON-stringifies non-primitive context values at
        // display time. `redactContext` passes them through unchanged.
        context: ctx as unknown as Record<string, unknown>,
      });
    });
  }

  /**
   * Background sync from file after cache-first load.
   * Fetches fresh data from Drive, CRDT-merges into the live doc.
   * Non-blocking — UI remains interactive throughout.
   */
  async function backgroundSyncFromFile(
    open?: OpenHandOff,
    opts?: { manual?: boolean }
  ): Promise<RefreshOutcome> {
    const openToken = open?.token;
    // ⚠️ The latch gates the WORK, not just the timer. `AppHeader`'s Refresh
    // calls this directly and `useStaleTabRefresh` calls `reloadIfFileChanged`
    // directly, so a latch checked only inside `startFilePolling` let every tab
    // wake and every Refresh tap re-download the whole pod, re-hit the same
    // allocation and fire another critical page — one per wake, indefinitely,
    // because wakes are far outside the 60s dedup window.
    // A MANUAL refresh is the user asking again, which is the half-open state a
    // circuit breaker needs: clear the latch so exactly one attempt runs. An
    // automatic tick must never do this — that is the download storm the latch
    // exists to stop — and without it the latch was write-only, since both of
    // its automatic clear sites now sit behind the guards that read it.
    // ⚠️ AND IT MUST NOT DISARM THE BREAKER FOR AN ATTEMPT THAT WILL NOT RUN.
    // This used to sit above the in-flight check below, so a manual tap that
    // landed while a background sync happened to be running destroyed the latch
    // AND cleared the report throttle, then returned `skipped-in-flight` having
    // read nothing. The next automatic tick sailed through the guard it had just
    // disarmed, re-downloaded the whole pod, re-hit the same allocation and filed
    // a fresh critical report — the exact download storm the latch exists to
    // stop, reachable in one tap. Half-open the breaker only for an attempt that
    // is actually about to happen.
    if (isBackgroundSyncing.value && opts?.manual) {
      endOpen('open-complete', openToken, { detailSuffix: 'sync-already-in-flight' });
      releaseHoldAfterInFlightRead(open);
      logManualRefreshOutcome('skipped-in-flight');
      return 'skipped-in-flight';
    }
    if (opts?.manual) syncService.retryAfterRemoteBlock();
    if (remoteUnreadable()) {
      // Close the open cycle and log the outcome like every other terminal —
      // an early return above the try left the window open (so the cycle shipped
      // as `open-abandoned` with zero reads) and made this the one
      // `RefreshOutcome` with no manual-refresh telemetry at all.
      endOpen('open-complete', openToken);
      open?.releaseHold(); // path 1a's boot hold: no read will run
      if (opts?.manual) logManualRefreshOutcome('skipped-unopenable');
      return 'skipped-unopenable';
    }
    if (isBackgroundSyncing.value) {
      // A sync is already in flight. If an OPEN handed us its window, close it —
      // otherwise it stays open until the next `beginOpen` and is emitted as
      // `open-abandoned`. Callers without a token (header Refresh, deferred
      // config-heal) present none, so `endOpen` ignores them and the real open's
      // window survives. This call did NOT run a read, so it must NOT report
      // success (the false-success #69 targets) — the in-flight sync + progress
      // bar are the user's feedback.
      endOpen('open-complete', openToken, { detailSuffix: 'sync-already-in-flight' });
      releaseHoldAfterInFlightRead(open); // this call reads nothing: the in-flight read decides
      if (opts?.manual) logManualRefreshOutcome('skipped-in-flight');
      return 'skipped-in-flight';
    }
    // Classified at each terminal below; `finally` emits it once.
    let openOutcome: OpenOutcome = 'open-complete';
    // #61: the guard's classified reason, ridden to CloudWatch as `error_code`.
    let openFailReason: string | undefined;
    // The per-call refresh result, returned to the caller + logged for manual
    // calls. Defaults to 'refreshed'; failure terminals reassign it.
    let refreshResult: RefreshOutcome = 'refreshed';

    isBackgroundSyncing.value = true;
    backgroundSyncError.value = null;
    backgroundSyncErrorKind.value = null;
    let endRun!: () => void;
    backgroundSyncRun = new Promise<void>((resolve) => (endRun = resolve));

    try {
      // #61 OPEN GUARD: if the file's content (or, without a content id, its
      // revision within the 1h trust window) has not moved past the state we
      // durably cached, the whole open-path download + remoteLoad + merge +
      // reloads + ungated upload is waste — skip it. The envelope on this path
      // came from `loadFromPersistenceCache`'s `setFamilyKey` (cachedMerged) and
      // stays correct because an envelope-only change (peer key rotation / member
      // add) rewrites the file, which changes both its checksum and `version`, so
      // the guard reads (C21). Every uncertainty falls through to a normal read.
      // `probed` is the probe that decided a read, reused by the load (req. 14).
      const { skip, reason, probed } = await syncService.shouldSkipOpenRead();
      openFailReason = reason;
      if (skip) {
        openOutcome = 'open-skip';
        await runPostLoadDriveHousekeeping(); // same terminus as the load path (Req 12)
        return refreshResult; // 'refreshed' — the file is confirmed unchanged
      }
      // The guard fell open on UNCERTAINTY rather than by design — record it as
      // `open-fail-open` on a successful read (C7), so a rising fail-open rate is
      // visible without a repro. Which reasons are clean lives in `openCycle.ts`.
      const fellOpen = isFailOpenReason(reason);

      const loadResult = await loadFromFile({ merge: true, probed });

      if (loadResult.success) {
        clearPodUnopenable(); // a read really succeeded
        setupAutoSync();
        if (fellOpen) openOutcome = 'open-fail-open';
        return refreshResult;
      }

      if (loadResult.needsPassword) {
        // Try existing family key first (loadFromFile already tried, but pending may need it)
        if (familyKey.value && pendingEncryptedFile.value) {
          try {
            await hydrateFromEnvelope(pendingEncryptedFile.value.envelope);
            // A pod WAS decrypted+loaded on this branch, but it did NOT go through
            // loadFromFile's success terminus — so run the SAME housekeeping (incl.
            // markPodCreated + token-expiry wiring), not a bare setupAutoSync.
            await runPostLoadDriveHousekeeping();
            return refreshResult;
          } catch (e) {
            // ⚠️ `keyMayBeWrong` gates this. `hydrateFromEnvelope` decrypts the
            // REMOTE envelope with the in-memory family key, which is the
            // canonical key-mismatch site (a peer removed a member, or
            // re-encrypted). Latching on that would kill sync for the session
            // and tell the user their data is damaged, when falling through to
            // the cached key and "password may have changed" is the recoverable
            // path the code below already provides.
            // ANY blocker (payload, lineage, merge) — see `isRemoteBlocker`.
            // The `keyMayBeWrong` exemption below is payload-specific and stays
            // an `instanceof`; a lineage or merge block has no such recovery.
            if (isRemoteBlocker(e) && !(e instanceof PayloadLoadError && e.keyMayBeWrong)) {
              notePodUnopenable(e);
              // Classify the terminal too. Returning the initial 'refreshed'
              // with `openOutcome` still 'open-complete' reported a pod that
              // just failed to open as a SUCCESSFUL refresh: a green toast, an
              // info-level manual-refresh log, and a clean open cycle.
              openOutcome = 'open-failed';
              refreshResult = 'decrypt-failed';
              return refreshResult;
            }
            // Family key doesn't work — try cached key
          }
        }

        const success = await tryDecryptWithCachedKey();
        if (success === true) {
          await runPostLoadDriveHousekeeping();
          return refreshResult;
        }
        if (success !== false) {
          // A payload failure, not a credential one. "Password may have changed"
          // below would be a lie, and `pendingEncryptedFile.value = null` would
          // throw away the envelope.
          notePodUnopenable(success.payloadError);
          openOutcome = 'open-failed';
          refreshResult = 'decrypt-failed';
          return refreshResult;
        }

        // Can't decrypt — stale cached data is still usable. We reached Drive but
        // the shown data is behind (newer bytes we can't read) → 'stale'.
        backgroundSyncError.value = 'Could not refresh data — password may have changed';
        backgroundSyncErrorKind.value = 'decrypt';
        pendingEncryptedFile.value = null;
        openOutcome = 'open-failed';
        refreshResult = 'decrypt-failed';
        return refreshResult;
      }

      // Non-password failure (network, 404, auth-transient, etc.)
      const lastErr = syncService.getState().lastError;
      openOutcome = 'open-failed';
      // Trust `loadFromFile`'s own classification FIRST: an auth-masked 404 (an
      // expired token yields the same 404 as a missing file) carries
      // `reason: 'auth'` but a `DriveApiError:404:…` message, which the
      // `/silent refresh failed/i` string test cannot see. Without this the user
      // gets no reconnect and BackgroundSyncBar fires the generic toast it exists
      // to suppress on auth.
      if (loadResult.reason === 'auth' || isAuthTransientSyncError(lastErr)) {
        backgroundSyncError.value = lastErr ?? 'Token expired';
        backgroundSyncErrorKind.value = 'auth-transient';
        refreshResult = 'auth-failed';
        scheduleColdStartReconnectEscalation(lastErr);
      } else {
        backgroundSyncError.value = 'Could not refresh data from cloud';
        backgroundSyncErrorKind.value = 'network';
        refreshResult = 'network-failed';
      }
      return refreshResult;
    } catch (e) {
      openOutcome = 'open-failed';
      // A payload failure is NOT a network failure, and polling cannot fix it.
      // Left to the branches below it was filed as `network`, and the `finally`
      // then armed the 10s poller — which re-downloads the multi-megabyte file
      // and re-attempts the identical allocation every tick, swallowing each
      // failure in a console.warn. `payloadFailed` suppresses the poller.
      // ANY blocker, not just a payload one. A `PodLineageError` (terminus 4
      // now throws one) missed `notePodUnopenable` entirely, so `podUnopenable`
      // stayed false, the failure was filed as `network`, and the RAW English
      // "Pod lineage blocked: …" landed in the UI — untranslated, against the
      // CI-enforced i18n rule — while the honest recovery copy was unreachable.
      if (isRemoteBlocker(e)) {
        notePodUnopenable(e);
        refreshResult = 'network-failed';
        return refreshResult;
      }
      const msg = e instanceof Error ? e.message : 'Could not refresh data from cloud';
      backgroundSyncError.value = msg;
      const isAuth = isAuthTransientSyncError(msg);
      backgroundSyncErrorKind.value = isAuth ? 'auth-transient' : 'network';
      refreshResult = isAuth ? 'auth-failed' : 'network-failed';
      if (isAuth) scheduleColdStartReconnectEscalation(msg);
    } finally {
      isBackgroundSyncing.value = false;
      backgroundSyncRun = null;
      endRun(); // an open that found this read in flight ends its hold now
      // THIS open's Drive read is over (merged, skipped or failed): load maintenance held since
      // path 1a began now runs, on merged data, and its save cannot land inside the download.
      // Only the open that took the hold passes its release; a token-less call releases nothing.
      open?.releaseHold();
      // Always start polling — even on error, next poll may succeed. A payload
      // failure is filtered inside `startFilePolling` by the `podUnopenable`
      // latch, which is the only place that cannot be walked around.
      if (!filePollingTimer) {
        startDeferredPolling();
      }
      // Path 1a handed us the open-cycle terminal (see App.vue's loadFamilyData
      // wrapper). This `finally` is the single close point for EVERY outcome —
      // success, needs-password, network/auth failure, or a throw — with the
      // outcome classified at each terminal rather than reported as success.
      // Callers with no token (Refresh, config-heal) close nothing. The #61 guard
      // reason rides along as `error_code` (skip / fail-open / why it read).
      endOpen(openOutcome, openToken, { failOpenReason: openFailReason });
      // MVO: the store owns manual-refresh telemetry (not the view). `refreshResult`
      // is set before every return/at the catch, so it is accurate here.
      if (opts?.manual) logManualRefreshOutcome(refreshResult);
    }
    // Reached only when the try body fell through without returning (the
    // non-password/auth/network failure path) or after the catch.
    return refreshResult;
  }

  /**
   * An open found a read already in flight (a header Refresh or the config-heal started during
   * its rebuild): that read IS its Drive read, and its merge reload parks maintenance under the
   * open's hold, so the hold ends when that read ends. With none in flight (the snapshot-paint
   * bar is the only other setter of `isBackgroundSyncing`, and it is down before path 1a hands
   * off), there is nothing to wait for and the hold ends now.
   */
  function releaseHoldAfterInFlightRead(open: OpenHandOff | undefined): void {
    if (!open) return;
    if (backgroundSyncRun) void backgroundSyncRun.then(open.releaseHold);
    else open.releaseHold();
  }

  /** Emit the single manual-refresh outcome event (MVO: store-owned telemetry). */
  function logManualRefreshOutcome(outcome: RefreshOutcome): void {
    logEvent({
      level: outcome === 'refreshed' || outcome === 'skipped-in-flight' ? 'info' : 'warn',
      surface: 'manual-refresh',
      message: 'refresh-outcome',
      context: { action: outcome, provider_type: storageProviderType.value ?? undefined },
    });
  }

  // Track the stop handle so we never register duplicate watchers
  let autoSyncStopHandle: (() => void) | null = null;

  // File polling for cross-device sync detection. Visible tabs only (requirement 16): a
  // hidden tab issues no probe, and one probe goes out the moment it becomes visible again.
  const FILE_POLL_INTERVAL = 10_000;
  /** The running visible-only poller (`startFilePolling`), or null when polling is off. */
  let filePollingTimer: PollWhileVisibleHandle | null = null;
  let isCheckingFile = false;
  let isCrossDeviceReload = false;

  /**
   * Check if the sync file has been modified externally and reload if so.
   */
  async function reloadIfFileChanged(): Promise<boolean> {
    if (remoteUnreadable()) return false; // see backgroundSyncFromFile
    if (!isConfigured.value || needsPermission.value || isReloading || isCheckingFile) return false;

    isCheckingFile = true;
    // Cancelled below for the reload; restored on every exit that did not reload (C12).
    let armedBeforeReload = false;
    let reloaded = false;
    try {
      // #61 C14: reload only when the file actually CHANGED. `unknown` (transient
      // provider error) does NOT reload — a persistent error must not turn this
      // 10s poll into a read storm (matches today's null-timestamp → no reload).
      const change = await syncService.remoteChanged();
      // A genuine 404 (file deleted/moved) is classified `file-not-found`.
      // `remoteChanged` catches it, so it no longer reaches the catch below — surface
      // the "file missing" banner + stop polling HERE, mirroring the pre-#61 path
      // (only when the token is genuinely valid; an auth-masked 404 is the reconnect
      // path's job, and `remoteChanged` classifies that as `auth`, not this).
      if (change.status === 'unknown' && change.reason === 'file-not-found' && isTokenValid()) {
        driveFileNotFound.value = true;
        showSaveFailureBanner.value = true;
        stopFilePolling();
        return false;
      }
      if (change.status !== 'changed') return false;

      armedBeforeReload = syncService.cancelPendingSave();

      isCrossDeviceReload = true;
      try {
        // Requirement 14: the probe that said `changed` is the load's marker, so a
        // reload costs one metadata call, not two.
        const loadResult = await loadFromFile({ merge: true, probed: change });
        if (loadResult.success) {
          clearPodUnopenable(); // a read really succeeded
          reloaded = true;
          return true;
        }

        if (loadResult.needsPassword) {
          // Try existing family key first (should work unless key was rotated)
          if (familyKey.value && pendingEncryptedFile.value) {
            try {
              await hydrateFromEnvelope(pendingEncryptedFile.value.envelope);
              reloaded = true;
              return true;
            } catch (e) {
              // ⚠️ `keyMayBeWrong` gates this, exactly as in the twin in
              // `backgroundSyncFromFile`. `hydrateFromEnvelope` decrypts the
              // REMOTE envelope with the in-memory family key, so it is the
              // canonical key-rotation site, and the recoverable fallback
              // (`tryDecryptWithCachedKey` → re-prompt) is eight lines below.
              if (isRemoteBlocker(e)) {
                if (!(e instanceof PayloadLoadError && e.keyMayBeWrong)) {
                  notePodUnopenable(e);
                  return false;
                }
                // Recoverable (a rotated key). Never a comment-only handler:
                // falling through silently discarded the envelope below,
                // surfaced nothing, and left the 10s timer that called this
                // running — so the app re-downloaded and threw away the whole
                // pod every tick with nothing on screen. Stop the poll, keep the
                // envelope, and say it once.
                stopFilePolling();
                backgroundSyncError.value = useTranslationStore().t(payloadErrorMessageKey(e));
                backgroundSyncErrorKind.value = 'decrypt';
                return false;
              }
              // Family key doesn't work — try cached key
            }
          }

          // Try cached family key
          const success = await tryDecryptWithCachedKey();
          if (success === true) {
            reloaded = true;
            return true;
          }
          if (success !== false) {
            // A payload failure. Keep the envelope (nulling it breaks the
            // decrypt modal's computeds) and latch the poller off.
            notePodUnopenable(success.payloadError);
            return false;
          }

          pendingEncryptedFile.value = null;
        }

        return false;
      } finally {
        isCrossDeviceReload = false;
      }
    } catch (e) {
      if (isRemoteBlocker(e)) {
        // `loadFromFile({merge:true})` rethrows it. Same reasoning as above:
        // never silently re-poll a failure a poll cannot fix. `isRemoteBlocker`
        // rather than `instanceof PayloadLoadError`: a lineage block reduced to
        // a `console.warn` here left the user with a stopped poller and no
        // message at all.
        notePodUnopenable(e);
        return false;
      }
      if (e instanceof DriveApiError && e.status === 404) {
        // Auth-masked-as-404 on the background poll: an expired token yields the
        // same 404 as a missing file. Only flag `driveFileNotFound` when the
        // token is genuinely valid; an auth-transient is owned by the
        // reconnect/expiry path, not the "your file is missing" banner. Mirrors
        // the loadFromFile 404 guard above.
        if (isTokenValid()) {
          driveFileNotFound.value = true;
          showSaveFailureBanner.value = true;
          stopFilePolling();
        }
        return false;
      }
      console.warn('[syncStore] reloadIfFileChanged failed:', e);
      logEvent({
        level: 'warn',
        surface: 'sync-load',
        message: 'background reload failed',
        error: e instanceof Error ? e : undefined,
        context: {
          action: 'reload-failed',
          error_code: e instanceof Error ? e.name : 'unknown',
        },
      });
      return false;
    } finally {
      isCheckingFile = false;
      if (armedBeforeReload && !reloaded) syncService.triggerDebouncedSave();
    }
  }

  /**
   * Start polling the sync file for external changes.
   */
  /**
   * A background refresh could not open the pod.
   *
   * Deliberately NOT the fatal overlay. These paths run over a session that
   * already painted real data from the local cache, so a `fixed inset-0
   * z-[300]` panel whose only button re-runs the same failing cycle would cover
   * a working app seconds after it opened. The user keeps their data; the sync
   * bar says the copy on Drive could not be read.
   *
   * Latches `podUnopenable` so the 10s poller stops re-downloading megabytes to
   * fail identically, and reports once (the too-large half is already reported
   * by `docClient.surface()`; `reportPayloadFailure` knows that).
   */
  /**
   * Which inline message the current block chose — the banner's only sound way
   * to distinguish the two lineage verdicts. Null whenever nothing is blocked.
   */
  const podBlockMessageKey = ref<PodBlockMessageKey | null>(null);

  /**
   * Leave a mark on this member's own row saying this device could not open the
   * family file for want of memory, so whoever CAN compact it sees the file read
   * as due.
   *
   * ⚠️ IT LIVES HERE, NOT ON THE FATAL OVERLAY PATH, and the difference is the
   * whole feature. `surfacePayloadFatal` runs where the app has NO document —
   * that is its stated invariant — so a write from there hits `requireDoc` and
   * throws, `mutate` is a USER_ACTION method so `docClient` toasts, and
   * `wrapAsync` toasts again with the raw engine string. The "silently
   * swallowed" version put two error toasts and two firehose events on top of a
   * fatal overlay, on the one device already having the worst day. Here a
   * session is live and the document exists, so the write can actually land.
   *
   * ⚠️ A COLD-BOOT OUT-OF-MEMORY STILL CANNOT SELF-REPORT. There is no document
   * to write to and nothing to publish it with; that is a real limit of the
   * mechanism, not an oversight, and the size heuristic is what covers it.
   */
  function noteDeviceCannotOpen(): void {
    const me = useFamilyStore().currentMember;
    if (!me) return;
    const today = toISODateString(new Date()).slice(0, 10);
    if (me.podTooLargeSeenAt === today) return; // already said so today
    void useFamilyStore()
      .updateMemberCredentials(me.id, { podTooLargeSeenAt: today })
      .catch(() => {
        // Best effort. The message on screen is what matters; a missed mark
        // costs a heuristic, and the byte threshold still covers this family.
      });
  }

  /**
   * THE ONE WRITER of the three refs that describe a blocker on the sync bar.
   *
   * ⚠️ IT IS ONE FUNCTION BECAUSE IT WAS TWO, AND THE TWO DRIFTED. Both
   * `notePodUnopenable` and `mirrorServiceLatch` assigned these three refs from
   * their own copy of `err instanceof PodLineageError ? 'lineage' : 'decrypt'`,
   * and the 10-second poll's `.finally()` calls the second immediately after the
   * first. So a new blocker class taught to only one of them was overwritten
   * within the same tick: `podUnopenable` stayed true, the kind reverted to
   * `'decrypt'`, and that class's banner could never render on the exact path
   * its block travels. `useRemoteFileOverLocalDocument`'s `finally` re-mirrors
   * too, so a FAILED recovery lost its banner the same way.
   *
   * With one writer the duplication cannot come back by being edited in one
   * place, which is a stronger guarantee than a test that both places agree.
   */
  function describeBlockerOnBar(err: RemoteBlocker): void {
    // `.inlineMessageKey` is the `RemoteBlocker` member, so a new blocker class
    // has to answer this rather than inherit someone else's copy.
    backgroundSyncError.value = useTranslationStore().t(err.inlineMessageKey);
    backgroundSyncErrorKind.value = blockerErrorKind(err);
    // The KEY, not the rendered string. The banner has to tell an `adopt-remote`
    // block (recoverable by the user) from a `conflict` (not recoverable, and the
    // copy says so), and string-comparing translated prose would break the moment
    // anyone edits a word or switches language.
    podBlockMessageKey.value = err.inlineMessageKey;
  }

  function notePodUnopenable(err: RemoteBlocker): void {
    if (err instanceof PayloadLoadError && err.deviceCannotOpen) noteDeviceCannotOpen();
    // ⚠️ ARM THE SERVICE LATCH. Every guard reads `syncService`, and none of
    // these callers reach `fetchAndMergeRemote` — they call
    // `docClient.mergeRemoteEnvelope` directly — so without this the breaker was
    // dead code: `stopFilePolling()` below ran and the caller's own `finally`
    // re-armed the 10s timer straight through a guard that saw null.
    //
    // `noteRemoteUnreadable` also owns the report (once per class) and refuses
    // to latch a `keyMayBeWrong` failure, which is why this is a call rather
    // than a second copy of that logic.
    syncService.noteRemoteBlocked(err);
    // MIRROR the service's actual answer — do not assert it. `noteRemoteUnreadable`
    // declines to latch a `keyMayBeWrong` failure (a routine key rotation), so
    // asserting `true` here set the UI mirror and stopped the poller while the
    // authoritative latch stayed null — and the background refresh's own
    // `finally` then re-armed the 10s timer straight through a guard that saw
    // null, which is the download loop this whole mechanism exists to stop.
    podUnopenable.value = !!syncService.isRemoteBlocked();
    if (!podUnopenable.value) return; // recoverable: leave polling and the bar alone
    stopFilePolling();
    describeBlockerOnBar(err);
    // NOTE on repeats: the message is constant per class, so a second failure
    // assigns an identical string and `BackgroundSyncBar`'s watcher does not
    // re-fire. That is acceptable ONLY because a repeat cannot happen while the
    // latch holds — and `clearPodUnopenable` nulls this ref, so the next genuine
    // failure after a recovery does re-fire. Do not import `showToast` here to
    // force it: `@/composables/useToast` closes an import cycle with this store
    // and collapses its inferred type to `any` at every consumer.
  }

  /**
   * A read really succeeded, so drop the UI mirror. `syncService` clears the
   * authoritative latch itself (on a successful merge, on a provider swap —
   * which is what makes `rebindPodFile` a genuine repair — and on reset).
   */
  /**
   * Reconcile the UI mirror with `syncService`'s authoritative latch.
   *
   * Deliberately one-way and additive: it only ever turns the mirror ON.
   * Clearing stays with `clearPodUnopenable`, which also nulls the message so
   * the bar's watcher re-fires — reconciling a clear here would skip that.
   */
  function mirrorServiceLatch(): void {
    const blocker = syncService.isRemoteBlocked();
    if (!blocker) return;
    // ⚠️ THE CLASSIFICATION IS REFRESHED EVEN WHEN ALREADY LATCHED. Returning
    // early on `podUnopenable` left the kind and the message key describing
    // whichever blocker latched FIRST — so a decrypt failure followed by a
    // lineage block kept `'decrypt'`, and the lineage banner (which is the one
    // that asks the user to act) never rendered at all. Still one-way: nothing
    // here clears anything, so `clearPodUnopenable` remains the only exit.
    podUnopenable.value = true;
    describeBlockerOnBar(blocker);
    stopFilePolling();
  }

  /**
   * The lineage banner's one action, "Load Family File".
   *
   * ⚠️ THIS EXISTS BECAUSE A RELOAD CANNOT RESOLVE THE BLOCK. It re-opens the
   * SAME cached document against the SAME baseline, so the guard blocks again,
   * and saving is refused on any remote blocker by design. Discarding this
   * device's unsynced document is the only exit.
   *
   * Destructive, so the CALLER obtains consent: `LineageBanner` through its
   * message (which names the loss), `LocalDocUnreadableBanner` through a danger
   * confirm. Everything this device holds that never reached the family file is
   * dropped in favour of the family file.
   */
  async function useRemoteFileOverLocalDocument(): Promise<boolean> {
    logEvent({
      level: 'warn',
      surface: 'pod-lineage',
      message: 'user chose the remote pod file over the local document',
      context: { action: 'user-file-recovery' },
    });
    // ⚠️ CANCEL THE PENDING SAVE FIRST. A save armed while the block was up
    // would otherwise run its own `fetchAndMergeRemote` concurrently with this
    // read — two merges racing over one document. Nothing needs that save: the
    // whole point of this action is that we are giving up the local document.
    syncService.cancelPendingSave();
    // ⚠️ AND `isReloading`, so the OTHER readers stand off. `reloadIfFileChanged`
    // (the 10s poll and the stale-tab wake) and `backgroundSyncFromFile` both
    // gate on it; a plain `loadFromFile()` does not set it, so a poll landing
    // inside this multi-megabyte read used to proceed in parallel.
    isReloading = true;
    // ⚠️ THE LATCH IS NOT CLEARED UP FRONT. It used to be, so that
    // `loadFromFile` would not refuse — and every failure path then returned
    // with the banner already gone. The bypass now travels as an argument on
    // this one call, so the latch stays armed until something actually
    // succeeds, and a failure leaves the user exactly where they were.
    try {
      const result = await loadFromFile({ userChoseThisFile: true });
      if (!result.success) {
        recoveryFailed(result.reason ?? 'unknown');
        return false;
      }
      // Only now: the read landed, so the state it described is gone.
      syncService.retryAfterRemoteBlock();
      clearPodUnopenable();
      return true;
    } catch (e) {
      // ⚠️ CATCH, not just `finally`. `loadFromFile` THROWS by design on a
      // remote blocker and rethrows an out-of-memory failure — on the very
      // device cohort this tier exists for, where this adopt is the largest
      // allocation in the app. Without this the failure reaches nobody.
      recoveryFailed(e instanceof Error ? e.name : 'unknown', e);
      return false;
    } finally {
      isReloading = false;
      // ⚠️ RESTART THE POLLER ON EVERY EXIT, not just the happy one.
      // `notePodUnopenable` stopped it when the block latched, and nothing else
      // starts it again: `clearPodUnopenable` only clears flags and
      // `setupAutoSync` early-returns on an established session. Restoring it
      // only on success left a failed recovery with the poller dead for the rest
      // of the session — the same half-apply this function already fixed once.
      resumeFilePolling();
      // And reconcile the banner with the authoritative latch. On failure the
      // latch never moved, so this simply puts the warning back on screen.
      mirrorServiceLatch();
    }
  }

  /**
   * One report for both failure shapes, so they can never diverge.
   *
   * ⚠️ SEVERITY BY CODE. `critical` pages `#beanies-errors`, and a plain
   * offline failure — whose own toast says "check your connection and try
   * again" — must not. Only a failure that leaves the family unable to act
   * earns the page.
   */
  function recoveryFailed(code: string, error?: unknown): void {
    const transient = code === 'auth' || code === 'error' || code === 'not-found';
    reportError({
      surface: 'pod-lineage',
      severity: transient ? 'warning' : 'critical',
      message: 'adopting the remote pod file after a lineage block failed',
      error,
      context: { action: 'user-file-recovery-failed', error_code: code },
    });
  }

  function clearPodUnopenable(): void {
    podUnopenable.value = false;
    // Null the message too, so the NEXT failure re-fires the bar's watcher
    // instead of assigning an identical string to itself.
    //
    // ⚠️ EVERY BLOCKER KIND, DERIVED FROM THE TABLE — never a hand-written list.
    // This was `'decrypt' || 'lineage'`, and `'lineage'` had to be added after
    // the bar's message was found never to clear after a lineage block. A third
    // blocker kind added to `BackgroundSyncErrorKind` without being added here
    // repeats that bug exactly: `podUnopenable` goes false so the banner
    // disappears and any test asserting "the banner is gone" passes, while the
    // stale kind and an identical message string survive and the watcher stays
    // silent on the next genuine failure. The two non-blocker kinds
    // (`auth-transient`, `network`) are owned by other code paths and must be
    // left alone, so the set is derived rather than listed.
    const kind = backgroundSyncErrorKind.value;
    if (kind !== null && BLOCKER_KINDS.has(kind)) {
      backgroundSyncError.value = null;
      backgroundSyncErrorKind.value = null;
    }
    podBlockMessageKey.value = null;
  }

  function startFilePolling(): void {
    if (filePollingTimer) return;
    // ⚠️ THE circuit breaker, and it has to live HERE.
    //
    // A per-call `payloadFailed` flag only gates STARTING a poller, so it was a
    // no-op whenever the timer was already running, and three external callers
    // (`useStaleTabRefresh`'s tab-wake `resumeFilePolling`, App.vue's
    // `startDeferredPolling`, the header Refresh) re-armed the one that
    // `stopFilePolling()` had just cleared. Every restart re-downloads the
    // multi-megabyte file, re-hits the same allocation and fires another
    // critical report — the "forever" loop this was supposed to kill.
    //
    // This is the single site that creates the interval, so the latch cannot be
    // walked around — and `backgroundSyncFromFile` / `reloadIfFileChanged`
    // check it on entry too, because `AppHeader`'s Refresh and
    // `useStaleTabRefresh` call those directly rather than through the timer.
    // The latch itself is `syncService`'s; see `remoteUnreadable()`.
    if (remoteUnreadable()) return;
    // In its own DETACHED scope, as the local-file poll does (`syncService`): created
    // inside a component's setup, the poller would otherwise stop when that component
    // unmounts, and `stop()` below disposes everything it made. It also probes once on
    // creation (accepted: `isCheckingFile` single-flights it).
    const scope = effectScope(true);
    const poller = scope.run(() =>
      usePollWhileVisible(pollFileOnce, FILE_POLL_INTERVAL, {
        fireImmediatelyOnVisible: true,
        surface: 'drive-poll',
      })
    );
    filePollingTimer = {
      stop: () => {
        poller?.stop();
        scope.stop();
      },
    };
  }

  /** One Drive poll: reload if the file changed, then mirror the service's latch. */
  function pollFileOnce(): Promise<void> {
    return (
      reloadIfFileChanged()
        // ⚠️ MIRROR WHAT THE SERVICE DECIDED. `syncService` arms the breaker on
        // paths this store never sees — its own local-file poll and the pre-save
        // merge — and `podUnopenable` (the only thing `BackgroundSyncBar` reads)
        // was written in exactly ONE place, inside `notePodUnopenable`. So a
        // latch armed down there stopped polling SILENTLY: no bar, no message,
        // and a read-only session never learned the pod could not be read.
        .finally(() => {
          // ⚠️ INSIDE the try, and AFTER the catch. Chained as
          // `.catch(console.warn).finally(...)` a throw out of the mirror (an
          // unavailable Pinia, say) escaped as an unhandled rejection every
          // 10 seconds, past the handler meant to contain it.
          try {
            mirrorServiceLatch();
          } catch (e) {
            console.warn('[syncStore] mirrorServiceLatch threw', e);
          }
        })
        .then(() => undefined, console.warn)
    );
  }

  function stopFilePolling(): void {
    if (filePollingTimer) {
      filePollingTimer.stop();
      filePollingTimer = null;
    }
  }

  function pauseFilePolling(): void {
    stopFilePolling();
  }

  function resumeFilePolling(): void {
    if (isConfigured.value && !needsPermission.value && autoSyncStopHandle && !pollingDeferred) {
      startFilePolling();
    }
  }

  // When true, setupAutoSync marks itself ready but defers file polling
  // until startDeferredPolling() is called. Prevents the reload cascade
  // during init (load maintenance creates mutations → file polling
  // detects "change" → triggers reload → more mutations → loop).
  let pollingDeferred = false;

  function deferPolling(): void {
    pollingDeferred = true;
  }

  function startDeferredPolling(): void {
    pollingDeferred = false;
    if (autoSyncStopHandle && !filePollingTimer) {
      startFilePolling();
    }
  }

  /**
   * Setup auto-sync.
   * In V4, the docService persist callback drives saves automatically.
   * We only need file polling for cross-device sync detection.
   */
  function setupAutoSync(): void {
    if (!supportsAutoSync.value) return;
    if (autoSyncStopHandle) return;

    // Mark as set up (the actual save triggering comes from docService's persist callback)
    autoSyncStopHandle = () => {};

    // If polling is deferred (during init), skip starting it now —
    // startDeferredPolling() will start it once init is complete.
    if (!pollingDeferred) {
      startFilePolling();
    }
  }

  /**
   * Settings "Clear Data" deletes the local copy and reloads without going through
   * `resetState`, and the queue marker lives in sessionStorage, which a reload keeps. The
   * person has already been asked about unsaved work, so the marker ends with the copy;
   * left behind it reported unsaved work for a family this device no longer holds (L4).
   */
  function endQueuedSaveSession(): void {
    clearQueue({ endSession: true });
  }

  /**
   * Reset all sync state (used on sign-out)
   */
  function resetState() {
    // The service clears its own latch in `reset()`; the mirror has to follow or
    // it outlives a sign-out and a family switch.
    clearPodUnopenable();
    completedSetupFamilyId = null;
    pendingRegistryWrite = null;
    setupCompletionOwner = null;
    dropSetupLockHold();
    if (autoSyncStopHandle) {
      autoSyncStopHandle();
      autoSyncStopHandle = null;
    }
    stopFilePolling();
    saveFailureBannerDefer.cancel();
    saveBannerShownAt = null;
    coldStartReconnectDefer.cancel();
    reconnectEscalationPending.value = false;
    needsResumeSetupNav.value = false;
    // Silent-config-heal teardown — cancel the retry timer, drop its dedicated
    // token subscriber, reset the budget/flags + the once-per-family total-failure
    // guard so a different family can heal cleanly on next sign-in.
    configHealDefer.cancel();
    if (configHealTokenUnsub) {
      configHealTokenUnsub();
      configHealTokenUnsub = null;
    }
    configHealAttempts = 0;
    configHealInFlight = false;
    verifyInFlight = false;
    invalidateCanonicalCheck();
    ownerSync.reset();
    podAccessError.value = null;
    configHealTotalFailureReported = false;
    reconnecting.value = false;
    configHealFailed.value = false;
    syncService.reset();
    useSyncHighlightStore().clearHighlights();
    isInitialized.value = false;
    isConfigured.value = false;
    fileName.value = null;
    isSyncing.value = false;
    error.value = null;
    lastSync.value = null;
    // Clear the read-error classification too: `setProvider` fires the state
    // callback SYNCHRONOUSLY, so a surviving error from the previous family
    // would otherwise leak into the next one before its first read starts.
    backgroundSyncError.value = null;
    backgroundSyncErrorKind.value = null;
    needsPermission.value = false;
    familyKey.value = null;
    clearEnvelope();
    storageProviderType.value = null;
    providerAccountEmail.value = null;
    showGoogleReconnect.value = false;
    driveFileNotFound.value = false;
    saveFailureLevel.value = 'none';
    lastSaveError.value = null;
    showSaveFailureBanner.value = false;
    pendingEncryptedFile.value = null;
    // The session ends: a save still in flight (a sign-out's timed-out final save) cannot
    // write the marker back once it fails (L4). Clear Data ends it via `endQueuedSaveSession`.
    clearQueue({ endSession: true });
  }

  function clearError(): void {
    error.value = null;
  }

  /**
   * Handle successful Google Drive reconnection.
   */
  async function handleGoogleReconnected(): Promise<void> {
    if (driveFileNotFound.value) return;

    showGoogleReconnect.value = false;
    showSaveFailureBanner.value = false;
    syncService.resetSaveFailures();
    saveFailureLevel.value = 'none';
    lastSaveError.value = null;

    await reloadIfFileChanged();
    setupAutoSync();
    syncService.triggerDebouncedSave();
  }

  // --- Google Drive actions ---

  /**
   * Verify that the just-loaded family has a durable, writable home — and report
   * when it doesn't. Called ONCE by `LoadPodView` after every successful load.
   *
   * ## This function MUTATES NOTHING
   *
   * It replaces `establishDurableHomeAfterLoad`, which "established" a home by
   * minting a fresh `.beanpod` on the signed-in account's Drive whenever the
   * loaded file wasn't `ownedByMe`. For every non-owner family member that is the
   * normal state — the family's file is owned by the inviter and shared with edit
   * access — so the old guard silently forked exactly the people it was meant to
   * protect, seeding the copy with the live document so it looked identical. See
   * `docs/plans/2026-08-10-never-fork-a-family-pod.md`.
   *
   * The rule now: a family's pod binding is established once, by an explicit user
   * action, and is never changed by the app. This function may REPORT a problem;
   * it may never RESOLVE one by creating or switching files. Recovery is always a
   * user's choice, and every offered recovery restores access to the ORIGINAL
   * file (see `POD_ACCESS_ERRORS`).
   *
   * Writability is `capabilities/canEdit`. Ownership is never consulted.
   */
  async function verifyPodAccess(): Promise<PodAccessResult> {
    // Repeated `retry` taps must not race conflicting state onto the banner.
    // Report what we currently believe rather than a bare `{ ok: true }` — a
    // concurrent call learning "fine" while a check is still running would be a
    // small lie of exactly the kind this whole change exists to remove.
    if (verifyInFlight) return podAccessError.value ?? { ok: true };
    verifyInFlight = true;
    try {
      const checked = await runPodAccessCheck();
      // The state written, not the check's own answer: an ok check cannot clear a refusal that
      // landed while it was in flight (see `replacePodAccessError`).
      const result = replacePodAccessError(checked.ok ? null : checked);
      logPodAccessResult(result);
      // Fire-and-forget: a network round-trip the user must never wait on, and
      // which must never throw into the load path.
      if (result.ok) void checkCanonicalPod('pod-access');
      return result;
    } catch (e) {
      // A throw here must never block the user reaching already-decrypted data.
      console.error('[syncStore.verifyPodAccess] unexpected failure:', e);
      const result: PodAccessFailure = { ok: false, code: 'VERIFY_UNAVAILABLE' };
      replacePodAccessError(result);
      logPodAccessResult(result, e);
      return result;
    } finally {
      verifyInFlight = false;
    }
  }

  /**
   * `verifyPodAccess`'s only way to replace the banner state.
   *
   * ⚠️ A `CANONICAL_MISMATCH` CAN BE RAISED BEFORE ANY VERIFY RUNS. The boot
   * health check runs the canonical check without `verifyPodAccess`, so a later
   * verify (a sign-in, a banner reconnect) may be the thing that replaces it. The
   * latch would then keep the check from ever raising it again, and a critical
   * banner would vanish for the rest of the session. Re-arming the latch here
   * means the verify's own ok-path check re-derives the mismatch from a fresh
   * registry answer, or correctly leaves it cleared if the registry was repaired.
   *
   * ⚠️ AN OK RESULT CANNOT CLEAR AN ACTIVE REFUSAL (R1, L2). `onAppUpdateRequired` fires once
   * per session, and its verify returns early while another is in flight. That one may already
   * hold a token the proxy issued before refusing, so its metadata read succeeds and would write
   * `null`: no banner and no critical save status while every save is refused. The auth layer's
   * latch is consulted HERE, the one writer every clear goes through (`verifyPodAccess`,
   * `rebindPodFile`), and only for a Drive home, the one the proxy's tokens serve. A failure
   * result is left as it is: its banner's retry re-runs the check, which reads the latch itself.
   * Returns the state written.
   */
  function replacePodAccessError(next: PodAccessFailure | null): PodAccessResult {
    const settled: PodAccessFailure | null =
      next === null && wasRefusedAsAppTooOld() && syncService.getProviderType() === 'google_drive'
        ? { ok: false, code: 'APP_TOO_OLD' }
        : next;
    if (podAccessError.value?.code === 'CANONICAL_MISMATCH') invalidateCanonicalCheck();
    podAccessError.value = settled;
    return settled ?? { ok: true };
  }

  /** The decision itself, split out so `verifyPodAccess` owns only state + logging. */
  async function runPodAccessCheck(): Promise<PodAccessResult> {
    const ctx = useFamilyContextStore();
    const activeFamilyId = ctx.activeFamilyId;

    const provider = syncService.getProvider();
    // Family-scoped, not a bare non-null: a stale provider from a previously
    // active family must not read as this family's home.
    if (!provider || syncService.getProviderFamilyId() !== activeFamilyId) {
      return { ok: false, code: 'NO_HOME' };
    }

    const providerType = syncService.getProviderType();
    if (providerType !== 'google_drive') {
      // A local FSA / native provider WE installed for this family is a genuine
      // own home; there is no remote permission model to check.
      return { ok: true };
    }

    const fileId = provider.getFileId();
    if (!fileId) return { ok: false, code: 'NO_HOME' };

    // `tryGetSilentToken` — NEVER `requestAccessToken`. A background durability
    // check must not be able to pop a consent dialog in the middle of a load.
    const token = await tryGetSilentToken();
    // ⚠️ A MISSING TOKEN IS NOT ALWAYS AN EXPIRED CONSENT. When the OAuth proxy refused THIS
    // BUILD (stale-file protection R1), a reconnect would end in a code exchange refused the same
    // way, so the banner offers the update instead. `wasRefusedAsAppTooOld` is the auth layer's
    // per-session refusal latch, cleared by a new session or any token acquisition.
    if (!token)
      return { ok: false, code: wasRefusedAsAppTooOld() ? 'APP_TOO_OLD' : 'CONSENT_EXPIRED' };

    try {
      // `capabilities/canEdit` is NESTED in the response — see `evaluatePodMetadata`.
      const meta = await getFileMetadata(token, fileId, 'capabilities/canEdit,trashed');
      const failure = evaluatePodMetadata(meta as PodFileMetadata);
      return failure ? { ok: false, code: failure } : { ok: true };
    } catch (e) {
      return { ok: false, code: classifyDriveFailure(e), error: e };
    }
  }

  /**
   * Is the file we're writing to actually the one the family shares? And, in the
   * same GET, the session's one read of the family registry.
   *
   * ⚠️ THIS IS THE PER-SESSION REGISTRY READ, NOT ONLY A CANONICAL CHECK. Every
   * observer on `registryService` is fed by its lookup: `entitlementStore` (the
   * plan) and `dataPolicy` (the #117 Counter-write switch) rely on it for
   * EVERY provider, local included. Narrowing it to Drive families would silently
   * stop plan and Counter-policy delivery everywhere else.
   *
   * Two triggers (`CanonicalCheckTrigger`): App init's boot health check, which
   * every successful open reaches, cache-first included; and `verifyPodAccess`,
   * which runs on sign-in and every banner `retry`. Until 2026-10-05 only the
   * second existed, so a returning device never read the registry at all
   * (`docs/plans/2026-10-05-boot-registry-check.md`).
   *
   * Fail-open in every uncertain case. `lookupFamilyResult` distinguishes "no such
   * row" from "couldn't ask" precisely so a registry hiccup can't accuse a user of
   * working on a copy. Runs at most once per family per session (the latch).
   *
   * Owns only logging; `runCanonicalCheck` decides, and returns where it stopped,
   * so every exit is reported by the one `canonical-check` event below.
   */
  async function checkCanonicalPod(trigger: CanonicalCheckTrigger): Promise<void> {
    try {
      const outcome = await runCanonicalCheck();
      // `latched` is a sign-in after a boot check, or a banner retry: the check
      // working as intended, and noise if logged.
      if (outcome === 'latched') return;
      logEvent({
        level: 'info',
        surface: 'canonical-check',
        message: 'session registry check',
        context: { action: outcome, detail: trigger },
      });
    } catch (e) {
      // The one intentional swallow in this path — and it still logs.
      console.warn('[syncStore.checkCanonicalPod] canonical check failed:', e);
      logEvent({
        level: 'warn',
        surface: 'pod-access',
        message: 'canonical pod check failed',
        context: { action: 'canonical-check-failed', detail: trigger },
        error: e,
      });
    }
  }

  /** The decision itself; returns the branch it stopped at. */
  async function runCanonicalCheck(): Promise<CanonicalCheckOutcome> {
    const ctx = useFamilyContextStore();
    const familyId = ctx.activeFamilyId;
    if (!familyId) return 'skipped-no-family';
    if (checkedCanonicalFor === familyId) return 'latched';
    const provider = syncService.getProvider();
    const providerType = syncService.getProviderType();
    // Family-scoped, as in `runPodAccessCheck`: the boot trigger does not pass
    // through verify's NO_HOME gate, and a stale provider from a previously active
    // family must never be compared against this family's registry row.
    if (!provider || !providerType || syncService.getProviderFamilyId() !== familyId) {
      return 'skipped-no-provider';
    }
    // ⚠️ THE LATCH IS SET AFTER THE PROVIDER GATE BUT BEFORE THE DRIVE ONE,
    // and that ordering is deliberate. The Drive-only early return used to sit
    // ABOVE this line, so a local family returned without latching. Moving the
    // gate below it (to make room for the provider-mismatch diagnostic) would
    // have latched for local families too — and since `checkedCanonicalFor` is
    // cleared only by the `invalidateCanonicalCheck` callers listed there, a family
    // that later ran "Move to Google Drive" would have the canonical check
    // silently disabled for the rest of the session, on exactly the surface
    // that catches a device writing to a copy. The diagnostic below runs for
    // every provider; the latch is what it costs, so it is taken here, once.
    //
    // ⚠️ AND WHAT IT COSTS, IN FULL, BESIDE THE LATCH IT COSTS IT FOR. The
    // diagnostic IS the registry lookup, so keeping the signal means one small
    // uncached GET per family per session on EVERY provider — local-file and
    // native families included, which previously made none. That is the price
    // of the only signal that would catch a re-homed family, and it is paid
    // knowingly. If it ever has to go, the alternative is folding the provider
    // check into the registry write a local family already performs; moving
    // this gate back above the latch is NOT the alternative — that is the hole
    // described above.
    //
    // ⚠️ THE OFFLINE GATE IS ABOVE THE LATCH, DELIBERATELY. Below it, a device
    // that happens to be offline at this moment latches as "checked" and the
    // lookup never runs again for the rest of the session — losing the signal
    // on precisely the devices most likely to have drifted.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'skipped-offline';
    checkedCanonicalFor = familyId;

    const lookup = await registry.lookupFamilyResult(familyId);
    // ⚠️ THE WORLD CAN MOVE DURING THE GET. A sign-out or family switch
    // (`resetState`), a storage migration or a `rebindPodFile` provider swap can
    // all land while the boot lookup is in flight. Acting on the answer then
    // would raise family A's mismatch in family B's session, and
    // `switchToCanonical` would rebind B onto A's file. Each of those events
    // clears the latch or swaps the provider, so either change means "stale".
    // Nothing is lost: the registry observers were fed inside the lookup.
    if (
      checkedCanonicalFor !== familyId ||
      ctx.activeFamilyId !== familyId ||
      syncService.getProvider() !== provider
    ) {
      return 'superseded';
    }
    if (lookup.status !== 'found') return lookup.status; // absent or unavailable → raise nothing
    const entry = lookup.entry;

    // ⚠️ DIAGNOSTIC ONLY, AND DELIBERATELY NOT A BANNER. The registry says the
    // family lives on one kind of storage and this device is on another —
    // which is exactly the stranding that used to happen when loading a file
    // silently re-homed a Drive family to a local one. `keepCurrentPod` should
    // now make it unreachable; this is how we would find out if it is not.
    //
    // It cannot become a `CANONICAL_MISMATCH` banner, because that banner's
    // recovery is `switchToCanonical` → `rebindPodFile(fileId)`, and a local
    // pointer has no fileId to rebind to. Offering a button that cannot work
    // is worse than saying nothing to the user and everything to the firehose.
    if (entry.provider && entry.provider !== providerType) {
      logEvent({
        level: 'warn',
        surface: 'pod-access',
        message: 'registry provider disagrees with this device',
        context: {
          action: 'canonical-provider-mismatch',
          error_code: entry.provider,
          provider_type: providerType,
        },
      });
    }

    // ⚠️ THE FILEID COMPARISON IS DRIVE-ONLY BY CONSTRUCTION, not by choice.
    // `RegistryEntry.fileId` is a Google Drive file id and
    // `StorageProvider.getFileId()` is null for a local provider, so on a
    // local family the two are always equal and the check below can never
    // fire. Comparing `displayPath` instead would false-positive on every
    // device whose local path differs — which is most of them — and then offer
    // a recovery that cannot act. So the banner path stays Drive-only, and the
    // provider mismatch above is what covers everything else.
    if (providerType !== 'google_drive') return 'found';
    if (entry.provider !== 'google_drive' || !entry.fileId) return 'found';
    if (entry.fileId === provider.getFileId()) return 'found';

    const result: PodAccessFailure = {
      ok: false,
      code: 'CANONICAL_MISMATCH',
      // View state, NOT telemetry — `switchToCanonical` needs the full fileId to
      // call `rebindPodFile`. `logPodAccessResult` never spreads `data` into a
      // report; it derives `file_id_tail` explicitly. `file_id` is not in
      // ALLOWED_CONTEXT_KEYS, but relying on the stripper is not a policy.
      data: {
        canonicalFileId: entry.fileId,
        canonicalName: entry.displayPath ?? `${entry.familyName ?? 'pod'}.beanpod`,
      },
    };
    podAccessError.value = result;
    logPodAccessResult(result);
    return 'mismatch';
  }

  /**
   * The ONE logging call site for pod access. Level/severity comes from the
   * registry's `impact` through `severityFor`, so "which codes page Slack" is data
   * in one table rather than a policy scattered across fifteen `reportError` calls.
   *
   * The success path logs too — deliberately. A failure-only event cannot tell you
   * a failure RATE, and not being able to measure the rate is why this bug went a
   * month without anyone knowing how many families it had reached.
   */
  function logPodAccessResult(result: PodAccessResult, thrown?: unknown): void {
    const provider_type = storageProviderType.value ?? undefined;
    if (result.ok) {
      logEvent({
        level: 'info',
        surface: 'pod-access',
        message: 'kept existing pod home',
        context: { action: 'kept-home', provider_type },
      });
      return;
    }
    const context = {
      action: result.code,
      provider_type,
      file_id_tail: tail(syncService.getProvider()?.getFileId() ?? null),
    };
    const pair = severityFor('pod-access', POD_ACCESS_ERRORS[result.code].impact);
    if (pair.severity === 'critical') {
      reportError({
        ...pair,
        message: `pod access failed: ${result.code}`,
        error: thrown ?? result.error,
        context,
      });
      return;
    }
    logEvent({
      level: 'warn',
      surface: 'pod-access',
      message: `pod access degraded: ${result.code}`,
      context,
      error: thrown ?? result.error,
    });
  }

  // --- Silent config heal: self-heal a lost provider config (Layer 1/2) ---

  /**
   * Install a provider WITHOUT the blind `syncNow()` upload that `installProvider`
   * does — used by the silent config heal, where the doc may not be loaded yet and
   * an upload would overwrite the real `.beanpod` with an empty envelope. Persist
   * + install + wire token/auto-sync only; the family is ALREADY registered (this
   * is a re-derivation, not a create), so `registerCurrentFamily` is intentionally
   * omitted. Mirrors `installProvider`'s leaf steps but never uploads. Keep in sync
   * with `installProvider` if its persist/setProvider wiring changes.
   */
  async function installProviderPersistOnly(
    provider: StorageProvider,
    type: StorageProviderType
  ): Promise<void> {
    needsPermission.value = false;
    const ctx = useFamilyContextStore();
    if (ctx.activeFamilyId) {
      await provider.persist(ctx.activeFamilyId);
    }
    syncService.setProvider(provider);
    if (type === 'google_drive') {
      setupTokenExpiryHandler();
    } else {
      setupAutoSync();
    }
  }

  /** Success terminal: config re-derived + persisted. On the BOOT path the caller
   *  (App.vue `loadFamilyData` path-1b, which runs right after `initialize()` returns)
   *  owns the load + the needsPassword→resume-setup navigation, so we must NOT also
   *  load here (that double-fetches Drive — path-1b's load is not covered by the
   *  `isBackgroundSyncing` guard). On a DEFERRED heal (a retry/Settings reconnect,
   *  after init) nothing else loads, so we load AND drive the resume-setup nav
   *  ourselves when the key was evicted too (needsPassword, no doc). */
  function configHealSucceeded(source: 'registry' | 'drive-search', boot: boolean): void {
    reconnecting.value = false;
    configHealFailed.value = false;
    configHealAttempts = 0;
    logEvent({
      level: 'warn',
      surface: 'sync-init-config-heal',
      message: 're-derived and re-persisted provider config',
      context: { action: source, provider_type: 'google_drive' },
    });
    if (boot) return; // App.vue path-1b loads + navigates on the boot path.
    void loadAfterDeferredHeal();
  }

  /** Deferred-heal load: decrypt with the cached key if present; if the key was
   *  evicted too (needsPassword, no doc), raise `needsResumeSetupNav` — App.vue
   *  owns the actual `router.replace('/welcome?resume=setup')` (MVO: the store
   *  orchestrates state, the view navigates; syncStore never imports the router,
   *  which would create a build-breaking cycle with the router's lazy pages). The
   *  boot path's App.vue navigation isn't running here, hence the reactive hand-off. */
  async function loadAfterDeferredHeal(): Promise<void> {
    try {
      await backgroundSyncFromFile();
      if (!isProjectionLoaded()) needsResumeSetupNav.value = true;
    } catch (e) {
      console.warn('[syncStore] deferred-heal load failed', e);
    }
  }

  /**
   * Terminal heal failure: surface the reconnect affordance (Layer 3). Two causes, told apart
   * because only one is a failure worth an `error` record:
   *  - `no-registry-home`: the registry has no Drive home to heal from (not found, a local pod,
   *    or a Drive entry with no fileId). Usually the family the person just discarded with
   *    Start over, or one that never finished onboarding. A `warn`, countable by rate.
   *  - `budget-exhausted`: a Drive home exists but could not be reinstalled within the retry
   *    budget. Reported ONCE at `error` (mirrors the `zombieStateReported` once-guard).
   */
  function configHealTotalFailure(
    registryProvider: string | null,
    hadFileId: boolean,
    cause: 'no-registry-home' | 'budget-exhausted'
  ): void {
    reconnecting.value = false;
    // A review-demo session runs entirely in memory: it never installs a durable
    // storage provider and never registers, so the config-heal has nothing to
    // rebuild and there is genuinely NOTHING to reconnect. Paging critical (and
    // raising the Layer-3 reconnect affordance) here is a false alarm — a reviewer
    // reload was repeatedly spamming #beanies-errors with a null-provider
    // "user must reconnect". No-op it for demo sessions; the demo keeps running on
    // its in-memory/cached state.
    if (isDemoSession.value) {
      logEvent({
        level: 'info',
        surface: 'sync-config-total-failure',
        message:
          'config-heal total failure suppressed for review-demo session (no durable storage)',
        context: { action: 'demo-suppressed' },
      });
      return;
    }
    configHealFailed.value = true;
    if (cause === 'no-registry-home') {
      logEvent({
        level: 'warn',
        // Same surface as the budget-exhausted report, so one filter holds every terminal outcome.
        surface: 'sync-config-total-failure',
        message: 'no registry home to heal from',
        context: {
          action: 'no-registry-home',
          registry_had_file_id: hadFileId,
          provider_type: registryProvider ?? undefined,
        },
      });
      return;
    }
    if (!configHealTotalFailureReported) {
      configHealTotalFailureReported = true;
      reportError({
        surface: 'sync-config-total-failure',
        severity: 'error',
        message: 'could not re-establish the data connection — user must reconnect',
        context: {
          provider_type: registryProvider ?? undefined,
          registry_had_file_id: hadFileId,
          token_valid: isTokenValid(),
        },
      });
    }
  }

  /** Re-arm the heal while the budget is unspent; otherwise it's a total failure. */
  function scheduleConfigHealRetry(familyId: string, errorCode: string): void {
    if (configHealAttempts >= CONFIG_HEAL_RETRY_BUDGET) {
      configHealTotalFailure('google_drive', true, 'budget-exhausted');
      return;
    }
    configHealAttempts += 1;
    reconnecting.value = true;
    logEvent({
      level: 'info',
      surface: 'sync-config-reconnect',
      message: 'config-heal re-arm',
      context: { action: 'rearm', error_code: errorCode },
    });
    // Poke on the next token acquisition (wake event → silent refresh) too.
    ensureConfigHealTokenSubscriber(familyId);
    configHealDefer.schedule(() => {
      void attemptSilentConfigHeal(familyId);
    });
  }

  function ensureConfigHealTokenSubscriber(familyId: string): void {
    if (configHealTokenUnsub) return;
    configHealTokenUnsub = onTokenAcquired(() => {
      if (reconnecting.value && configHealAttempts < CONFIG_HEAL_RETRY_BUDGET) {
        void attemptSilentConfigHeal(familyId);
      }
    });
  }

  /**
   * Self-heal a missing provider config for a Drive-backed family from the durable
   * remote registry — the core of the resilience fix. Returns true when a provider
   * was (re)installed this call. Idempotent, single in-flight, and NEVER calls
   * `createNewFile` (re-derivation is read/adopt only — the Shaun-class data-loss
   * guard). The inline localStorage-mirror tier is handled transparently inside
   * `getProviderConfig`, so reaching here means BOTH the IDB record and the mirror
   * were gone; only the network (registry/Drive) tier remains.
   */
  async function attemptSilentConfigHeal(familyId: string, boot = false): Promise<boolean> {
    // Idempotent: a valid provider for this family is already installed.
    if (syncService.getProviderFamilyId() === familyId && syncService.getProviderType()) {
      reconnecting.value = false;
      return true;
    }
    // Family-switch safety: a deferred retry / token-acquired poke captured `familyId`
    // in its closure, but installProviderPersistOnly binds via the CURRENT active
    // family. If the user switched families since the heal was armed, abort — never
    // bind family A's pod into family B's live session.
    if (useFamilyContextStore().activeFamilyId !== familyId) {
      reconnecting.value = false;
      return false;
    }
    if (configHealInFlight) return false;
    configHealInFlight = true;
    try {
      // `lookupFamilyResult`, not `lookupFamily`: the retry below is only correct
      // for a genuinely transient failure. The old code wrapped `lookupFamily` in
      // a try/catch, but that function never throws — it swallows everything to
      // `null` — so the retry path was unreachable and a registry outage became a
      // non-retryable dead end. The typed result restores the author's intent.
      const lookup = await registry.lookupFamilyResult(familyId);
      if (lookup.status === 'unavailable') {
        // Transient (offline / registry 5xx) → retry on a wake event.
        console.warn('[syncStore.attemptSilentConfigHeal] registry lookup unavailable');
        scheduleConfigHealRetry(familyId, 'registry-error');
        return false;
      }
      const entry: RegistryEntry | null = lookup.status === 'found' ? lookup.entry : null;

      if (!entry || entry.provider !== 'google_drive') {
        // Registry has no Drive home for this family (unknown, or a local pod we
        // can't re-derive remotely) → non-retryable. The user reconnects/loads
        // manually via the Layer-3 affordance.
        configHealTotalFailure(entry?.provider ?? null, !!entry?.fileId, 'no-registry-home');
        return false;
      }

      // Drive-backed. The registry fileId IS our registered home (written by
      // registerCurrentFamily) — rebuild + persist WITHOUT an upload. No token
      // needed to install; the subsequent load handles auth via the normal
      // auth-transient path.
      if (entry.fileId) {
        try {
          const name = entry.displayPath ?? `${entry.familyName ?? 'pod'}.beanpod`;
          await installProviderPersistOnly(
            GoogleDriveProvider.fromExisting(entry.fileId, name),
            'google_drive'
          );
          configHealSucceeded('registry', boot);
          return true;
        } catch (e) {
          console.warn(
            '[syncStore.attemptSilentConfigHeal] install from registry fileId failed',
            e
          );
          scheduleConfigHealRetry(familyId, 'install-failed');
          return false;
        }
      }

      // Drive-backed in the registry but NO fileId (anomalous — an established Drive
      // pod always has one via registerCurrentFamily). We must NOT guess a pod: a
      // Drive-wide `.beanpod` search + "first owned file" adopt could bind a DIFFERENT
      // family's pod as this family's storage, and the next save would overwrite it
      // (a multi-family user's other pod). Surface reconnect/total-failure and let the
      // user re-establish it explicitly — never auto-adopt an unverified file.
      configHealTotalFailure('google_drive', false, 'no-registry-home');
      return false;
    } finally {
      configHealInFlight = false;
    }
  }

  // --- Storage migration: move the active pod between local file and Google Drive ---

  /**
   * Build the destination provider for a migration. Returns `null` when the
   * user backs out of the picker / Google account chooser (a quiet
   * "never mind", not an error). Throws on a genuine failure.
   *
   * For Drive we pass `forceConsent: false` so a cached token is reused — on a
   * standalone PWA with no cached token this triggers redirect-auth from
   * inside `createNew` (the page navigates away; the user retries on return),
   * which avoids the redirect loop that `prompt=consent` would cause.
   */
  async function buildProviderForTarget(
    target: StorageProviderType
  ): Promise<StorageProvider | null> {
    if (target === 'local') {
      return LocalStorageProvider.fromSavePicker('my-family.beanpod');
    }
    try {
      return await GoogleDriveProvider.createNew(fileName.value ?? 'my-family.beanpod', {
        forceConsent: false,
      });
    } catch (e) {
      if (isUserCancellation(e)) return null;
      throw e;
    }
  }

  /**
   * Re-install the previous provider after a failed migration. Returns `true`
   * if recovery succeeded, `false` if the rollback itself failed (the caller
   * surfaces a "sign out and back in" message in that case). Telemetry for
   * the failure is left to the caller, which has the full from/to context.
   */
  async function restorePreviousProvider(
    provider: StorageProvider,
    type: StorageProviderType
  ): Promise<boolean> {
    try {
      await installProvider(provider, type);
      return true;
    } catch (e) {
      console.error('[syncStore.migrateStorage] rollback failed', e);
      return false;
    }
  }

  /**
   * Move the active pod's storage from local file to Google Drive (or vice
   * versa). The encrypted bytes are unchanged — same family key, same
   * envelope, no password prompt; only the storage location moves. The
   * source file is left intact as a backup.
   *
   * Owner-gating lives in the UI (the action row is owner-only); the guard
   * rails here just assert sane state. On any failure after the provider
   * swap begins, the previous provider is re-installed (`restorePreviousProvider`).
   * Returns a discriminated result; the caller renders the user-facing toast.
   */
  async function migrateStorage(target: StorageProviderType): Promise<MigrateStorageResult> {
    if (isMigratingStorage.value) return { outcome: 'cancelled' };
    isMigratingStorage.value = true;
    // The family's pod is about to move, so the once-per-session canonical
    // answer is about to be wrong. See `invalidateCanonicalCheck`.
    invalidateCanonicalCheck();

    const from = storageProviderType.value;
    let needsRollback = false;
    let previous: StorageProvider | null = null;

    try {
      if (!isConfigured.value) throw new Error('No pod is configured to move');
      if (!from) throw new Error('No active storage provider to move from');
      if (target === from) {
        throw new Error(
          `Pod is already saved to ${target === 'google_drive' ? 'Google Drive' : 'a local file'}`
        );
      }

      // Flush the source one last time so the file you're leaving stays a
      // valid, up-to-date backup. Non-forced: a real cross-device conflict
      // here means "don't migrate mid-write" — surface it and let the user retry.
      const flushed = await syncNow();
      if (!flushed) {
        throw new Error(
          'Could not save your pod to its current location before moving. If another device is syncing, wait a moment and try again.'
        );
      }

      // Build the destination. null = the user cancelled a picker/chooser.
      const newProvider = await buildProviderForTarget(target);
      if (!newProvider) return { outcome: 'cancelled' };

      // Swap. Capture the previous provider first so we can put it back.
      previous = syncService.getProvider();
      needsRollback = true;
      await installProvider(newProvider, target);
      needsRollback = false;

      reportError({
        surface: 'storage-migration-ok',
        severity: 'warning',
        message: `moved ${from} -> ${target}`,
        context: { from, to: target },
      });
      return { outcome: 'success', dest: newProvider.getDisplayName() };
    } catch (e) {
      let restored = true;
      if (needsRollback && previous && from) {
        restored = await restorePreviousProvider(previous, from);
      }
      const step = !needsRollback ? 'pre-swap' : restored ? 'install' : 'rollback';
      const reason = e instanceof Error ? e.message : String(e);
      reportError({
        surface: 'storage-migration-failed',
        severity: 'critical',
        message: reason,
        error: e,
        context: { from, to: target, step },
      });
      console.error('[syncStore.migrateStorage] failed', { from, to: target, step, error: e });
      return restored ? { outcome: 'failed', reason } : { outcome: 'recovery-needed', reason };
    } finally {
      isMigratingStorage.value = false;
    }
  }

  async function loadFromGoogleDrive(
    fileId: string,
    driveFileName: string,
    /**
     * `silent`: acquire the token without an interactive popup, throwing
     * `TokenExpiredError` instead.
     *
     * The Settings RESTORE path passes this. It lists silently (a popup does not
     * survive a Capacitor WebView), so acquiring interactively here would move
     * the dead end from the list to the tap: the picker renders, the user
     * chooses a file, and the popup fails inside the WebView with no route out.
     *
     * Sign-in and join do NOT pass it: they run `beginDriveAuthRedirect` first,
     * so an interactive acquisition there is both expected and reachable.
     */
    opts?: { silent?: boolean }
  ): Promise<{
    success: boolean;
    needsPassword?: boolean;
    reason?: 'auth' | 'not-found' | 'error';
    /** Structured HTTP status when the failure was a DriveApiError. Lets callers
     *  branch on 404/403 without substring-matching a localized message
     *  (2026-06-19, finding 7). */
    status?: number;
    payloadError?: RemoteBlocker;
  }> {
    // Defensive: clear any banner state left over from a prior session.
    // Sign-out should have done this via resetState(), but if we're here we
    // know the user has a fresh interactive token in hand — there's no
    // legitimate "session expired" state to display until something else
    // sets it again.
    //
    // ⚠️ ONLY WHEN THERE IS NO SESSION YET. That reasoning holds for the
    // sign-in and join callers this was written for, and is false for the one
    // added later: a RESTORE runs over a live session, and this wiped a
    // save-failure banner — and its reconnect / re-pick actions — before
    // reading a single byte. The natural response to "your saves are failing"
    // is to go and restore a backup, so the very users most likely to be
    // looking at that banner were the ones who lost it, and it stayed invisible
    // for the rest of the session whether the restore worked or not.
    //
    // `isConfigured` is the discriminator: a family already open has state on
    // screen that belongs to it, and clearing state this function did not set
    // is not this function's business.
    if (!isConfigured.value) {
      showGoogleReconnect.value = false;
      showSaveFailureBanner.value = false;
      saveFailureLevel.value = 'none';
      lastSaveError.value = null;
      error.value = null;
    }

    // Mark this as a critical load so the router beforeEach guard, the
    // beforeunload handler, and the SetupProgressModal can react. Setting
    // here covers every load entry point (Picker, /open, join flow,
    // resume-from-registry) without each one needing to remember.
    //
    // Re-entrancy: we don't refuse a second call (load is read-only and
    // idempotent — Drive returns the same bytes) but we do preserve a
    // pre-existing 'creating' state so we don't overwrite it. The finally
    // restores it. In practice the only realistic overlap is a sign-in
    // racing with a never-fired createNewFile, which isn't a real concern.
    const previousState = criticalWriteState.value;
    if (previousState.kind === 'idle') {
      criticalWriteState.value = { kind: 'loading' };
    }

    try {
      const token = opts?.silent ? await getValidTokenSilent() : await requestAccessToken();
      await fetchGoogleUserEmail(token);

      const provider = GoogleDriveProvider.fromExisting(fileId, driveFileName);
      const text = await provider.read();
      if (!text) {
        // ⚠️ NO RAW ENGLISH INTO `error`. It is mirrored into the pod's own
        // amber slab, so on the Settings restore path this painted an
        // untranslated developer string beside the translated `importError` —
        // two different messages for one failure. The caller classifies and
        // speaks; this reports the reason.
        console.warn('[syncStore.loadFromGoogleDrive] picked file is empty');
        return { success: false, reason: 'error' };
      }

      // Same as `fetchAndMergeRemote`: one parse, not two. See the note there.
      const env = parseBeanpodV4(text);

      const loadedInviteKeyCount = env.inviteKeys ? Object.keys(env.inviteKeys).length : 0;
      console.warn(
        '[syncStore] loadFromGoogleDrive: parsed envelope, inviteKeys:',
        loadedInviteKeyCount,
        loadedInviteKeyCount > 0
          ? 'hashes: ' +
              Object.keys(env.inviteKeys!)
                .map((h) => h.slice(0, 8) + '...')
                .join(', ')
          : '(none)'
      );

      // Store as pending — needs password
      stagePendingFile({
        envelope: env,
        driveFileId: fileId,
        driveFileName,
        driveAccountEmail: provider.getAccountEmail() ?? undefined,
      });
      storageProviderType.value = 'google_drive';
      return { success: false, needsPassword: true };
    } catch (e) {
      // A blocker carries its own copy; the raw exception string is for logs.
      const blocker = isRemoteBlocker(e) ? e : undefined;
      error.value = blocker
        ? useTranslationStore().t(blocker.inlineMessageKey)
        : (e as Error).message;
      // Classify a missing/inaccessible file structurally (not by message text):
      // loadFromGoogleDrive bypasses syncService.load(), so `error.value` holds
      // the RAW Drive message WITHOUT the `DriveApiError:404:` prefix that
      // syncService.load() would add. Mirrors the idiom used in the
      // reload-if-changed catch above. The reconnect flow branches on this
      // `reason` to fall back to the file picker when the known file is gone.
      // ⚠️ `'auth'` IS REACHABLE NOW, and was not before. The declared union has
      // always carried it, but nothing here produced it, so the Settings restore
      // could not tell "reconnect and retry" from "this file is broken" and sent
      // a plain token lapse to the generic import-failed dead end.
      //
      // ⚠️ ONE CLASSIFIER ANSWERS BOTH QUESTIONS. An earlier cut ran
      // `classifyDriveFailure` for the auth arm and then hand-rolled
      // `status === 404` for the not-found arm, INSIDE THE SAME TERNARY — the
      // exact "two answers to one question, guaranteed to drift" hazard the
      // helper was adopted to remove, reintroduced one line below the comment
      // that named it.
      //
      // The status is still reported (callers log it) but no longer decides
      // anything, and it is read duck-typed: `e instanceof DriveApiError` binds
      // this catch to a class identity that a mocked `driveService` does not
      // provide, which is the same trap `classifyDriveFailure` had to be freed
      // from. See `podAccess.driveStatusOf`.
      // The SAME helper the classifier uses, not a fourth-line copy of it four
      // lines below a comment pointing at it. Duplicating the read here is
      // exactly how "two answers to one question" starts again.
      const status = driveStatusOf(e) ?? undefined;
      const failure = classifyDriveFailure(e);
      const reason: 'auth' | 'not-found' | 'error' =
        failure === 'CONSENT_EXPIRED'
          ? 'auth'
          : failure === 'FILE_NOT_FOUND'
            ? 'not-found'
            : 'error';
      return { success: false, reason, status, payloadError: blocker };
    } finally {
      // Only restore to idle if WE set it — otherwise a caller that wrapped
      // us in their own critical section (e.g. a future orchestrator) keeps
      // their context. Defensive against future composition mistakes.
      if (previousState.kind === 'idle') {
        criticalWriteState.value = { kind: 'idle' };
      }
    }
  }

  /**
   * Resume-from-registry recovery — the orchestrator that makes
   * `ResumePodSetup` non-destructive.
   *
   * The DynamoDB family registry stores `fileId` per family (written by
   * `_registerCurrentFamilySync` inside every successful `createNewFile`).
   * On a fresh device — or after iOS Safari evicts the IndexedDB provider
   * config — `authStore.currentUser.familyId` is still set by the OAuth
   * identity, so we can look up the registry entry, find the user's existing
   * `.beanpod`, and fetch its encrypted envelope into `pendingEncryptedFile`.
   * The user then enters their password and `completeAutoLoad` finishes.
   *
   * Critically: this does NOT call `createNewFile`. The previous recovery
   * path did, generating a fresh family key and overwriting/duplicating the
   * user's real `.beanpod` with an empty envelope (the Shaun-class data loss
   * on 2026-05-15).
   *
   * Never throws — every failure mode is a typed result kind so the UI
   * (`ResumePodSetup`) can render a flat switch.
   */
  async function attemptResumeFromRegistry(): Promise<ResumeFromRegistryResult> {
    const ctx = useFamilyContextStore();
    const authStoreInst = useAuthStore();
    const familyId = ctx.activeFamilyId ?? authStoreInst.currentUser?.familyId ?? null;
    if (!familyId) {
      return { kind: 'no-registry-entry' };
    }

    let entry: RegistryEntry | null;
    try {
      entry = await registry.lookupFamily(familyId);
    } catch (e) {
      // `lookupFamily` is defensively coded to return null on any error, so
      // this catch is a belt-and-braces guard for future contract drift.
      return {
        kind: 'registry-error',
        error: e instanceof Error ? e : new Error(String(e)),
      };
    }

    if (!entry || !entry.fileId || entry.provider !== 'google_drive') {
      // Registry knows nothing about this family, or knows it as a local-file
      // pod (which we can't auto-load — the file picker is user-driven).
      // Either way the user picks storage manually in the fallback flow.
      return { kind: 'no-registry-entry' };
    }

    // iOS/PWA gesture-less popup guard (2026-06-19, finding 2): this probe runs
    // from ResumePodSetup.onMounted with NO user gesture. If the token has
    // lapsed, the inner loadFromGoogleDrive → requestAccessToken would open a
    // popup that iOS Safari blocks, dead-ending the resume. On a redirect
    // surface with no valid token, silently reconnect or kick off a full-page
    // redirect (page navigates away; we resume on return) instead.
    // On native the gate AWAITS the round trip rather than returning — nothing unloaded, so this
    // stack is still here and the probe continues (or reports) in place.
    const gate = await gateCreateDriveAuth(authStoreInst.currentUser?.email);
    if (gate.kind === 'redirecting') return { kind: 'redirecting' }; // web: the page is unloading
    if (gate.kind === 'failed') return { kind: 'drive-auth-failed', error: gate.error };

    // Fetch the encrypted envelope into `pendingEncryptedFile`. The inner
    // `loadFromGoogleDrive` already sets `criticalWriteState = 'loading'`
    // for its duration; we clear after so the user can interact with the
    // password form. `completeAutoLoad` re-sets it for the decrypt step.
    const loadResult = await loadFromGoogleDrive(
      entry.fileId,
      entry.displayPath ?? `${entry.familyName ?? 'pod'}.beanpod`
    );

    if (!loadResult.needsPassword) {
      // Either succeeded outright (impossible — V4 envelopes always need a
      // password) or hard-failed (network, token, 404, version). The
      // `error` ref carries the message set by loadFromGoogleDrive.
      return {
        kind: 'load-failed',
        error: new Error(error.value ?? 'Could not load pod file from Google Drive'),
      };
    }

    return {
      kind: 'auto-loadable',
      familyName: entry.familyName ?? 'your family',
      lastSaved: entry.updatedAt ?? null,
      fileId: entry.fileId,
    };
  }

  /**
   * Second half of resume-from-registry: the user submitted the password.
   * Unwrap → decrypt → materialize-check → replace state → markPodCreated.
   *
   * Returns a discriminated result so the UI can pick the right surface:
   * - `success` → route to `/nook`
   * - `wrong-password` → re-show the password form with an error
   * - `corrupted` → render the canonical fatal-error modal (`App.initError`)
   *   with diagnostics and a contact-support message; do NOT recreate.
   * - `network-error` → recoverable, show a retry button.
   */
  async function completeAutoLoad(password: string): Promise<CompleteAutoLoadResult> {
    const pending = pendingEncryptedFile.value;
    if (!pending) {
      return {
        kind: 'network-error',
        error: new Error('No pending pod envelope — fetch step did not run'),
      };
    }

    // A password can never open an envelope with no password wraps, and
    // `tryUnwrapFamilyKey` would throw `UnlockFailedError('no-candidates')` — which this
    // path used to map to a retrying network-error, i.e. a Try Again button over a
    // failure retrying can never fix.
    //
    // ⚠️ Keyed on `!password`, NOT on `envelopeNeedsRecovery`: that predicate is FALSE
    // for an envelope carrying no wraps AT ALL, so keying on it let exactly that file
    // fall through to the password path. `fileSync.ts` names this call site as one of
    // the three that must use the capability.
    if (!envelopeCapabilities(pending.envelope).password) {
      return { kind: 'needs-recovery' };
    }

    const previousState = criticalWriteState.value;
    if (previousState.kind === 'idle') {
      criticalWriteState.value = { kind: 'loading' };
    }

    /**
     * Split a payload failure into its result kind. A memory limit is NOT
     * corruption: telling the user their file is damaged when it is fine is
     * the lie this whole change exists to remove.
     */
    const payloadFailureResult = (err: PayloadLoadError): CompleteAutoLoadResult =>
      err instanceof PayloadTooLargeError
        ? {
            kind: 'too-large',
            fileId: pending.driveFileId ?? '',
            familyId: pending.envelope.familyId ?? '',
            error: err,
          }
        : {
            kind: 'corrupted',
            fileId: pending.driveFileId ?? '',
            familyId: pending.envelope.familyId ?? '',
            error: err,
          };

    try {
      const decryptResult = await decryptPendingFile(password);

      // THE live payload-failure path — `decryptPendingFile` catches and
      // RETURNS, so the catch below is only a contract-drift backstop.
      if (decryptResult.payloadError instanceof PayloadLoadError) {
        return payloadFailureResult(decryptResult.payloadError);
      }
      if (decryptResult.payloadError) {
        // A lineage or merge block: NOT a payload failure, so it must not be
        // shaped as `too-large`/`corrupt` (which would tell the user their data
        // may be damaged). It is already latched and surfaced by the store; here
        // it is simply a failed auto-load.
        return { kind: 'lineage-blocked', error: decryptResult.payloadError };
      }

      if (!decryptResult.success) {
        if (decryptResult.error === 'Incorrect password') {
          return { kind: 'wrong-password' };
        }
        return {
          kind: 'network-error',
          error: new Error(decryptResult.error ?? 'Could not decrypt pod file'),
        };
      }

      // Decrypt + state replacement + cache write all succeeded. Flip the
      // auth invariant — the user has a working pod again.
      useAuthStore().markPodCreated();
      return { kind: 'success' };
    } catch (e) {
      // `decryptPendingFile` catches its own errors and returns a result,
      // but defensively handle a future contract drift.
      const err = e instanceof Error ? e : new Error(String(e));
      if (err instanceof PayloadLoadError) {
        return payloadFailureResult(err);
      }
      return { kind: 'network-error', error: err };
    } finally {
      if (previousState.kind === 'idle') {
        criticalWriteState.value = { kind: 'idle' };
      }
    }
  }

  /**
   * Recover from a "file not found" state by re-binding the active session
   * to a freshly-picked .beanpod fileId. The expected scenario: the user
   * revoked and re-granted the app's OAuth grant in their Google account,
   * which wiped the per-file drive.file scope association. The file is
   * still in their Drive, but the running app's token can no longer read
   * it by ID. Picking the file via Google Picker re-grants drive.file
   * scope, and this method verifies the picked file decrypts with the
   * already-loaded family key and swaps the provider in-place.
   *
   * Requires an active session — `familyKey` and `envelope` must be in
   * memory. Returns `{ success: true }` on success; otherwise an error
   * string suitable for showing to the user. Never throws.
   */
  async function rebindPodFile(
    fileId: string,
    fileName_param: string
  ): Promise<{ ok: true } | { ok: false; code: PodAccessErrorCode }> {
    // ⚠️ REFUSE OUR OWN BACKUP. This is the shared repair behind four
    // `POD_ACCESS_ERRORS` codes and the save-failure banner, and its only
    // content gate is the family-id check below — which a safety copy passes
    // BY CONSTRUCTION, because it IS this family. Accepting one would persist
    // it as the provider and then move the REGISTRY POINTER to it
    // (`registerCurrentFamily`, below), so every other member would be healed
    // onto the backup. That is the ADR-033 fork this file exists to prevent,
    // reached by tapping the row above the right one in a picker.
    //
    // Restoring a backup deliberately is a different flow with a different
    // question: Settings → Family Data Options → Load another family data
    // file, which confirms "this will replace all local data" first.
    // ⚠️ AN UNKNOWN NAME IS A REFUSAL, NOT A PASS. `isSafetyCopyName('')` is false, so an empty
    // name walks straight through the guard below and the ADR-033 fork it exists to prevent is
    // reachable again. That is not hypothetical: the system-browser Picker returns file IDS ONLY
    // (Google's `picked_file_ids`), so every pick on that path arrives here with `''` unless the
    // caller resolved the real name first.
    //
    // FAIL CLOSED, IN THE OWNING LAYER. The guard is name-based; if the name is unknown the guard
    // cannot be evaluated, so the only safe answer is no. Putting it here rather than at the
    // picker call site means every present and future caller is covered, including one written
    // years from now by someone who has never read ADR-033.
    if (!fileName_param.trim()) {
      logEvent({
        level: 'warn',
        surface: 'pod-access',
        message: 'refused to rebind with no file name — the safety-copy guard cannot be evaluated',
        context: { action: 'rebind-refused-no-name', file_id_tail: tail(fileId) },
      });
      return { ok: false, code: 'FILE_NOT_FOUND' };
    }

    if (isSafetyCopyName(fileName_param)) {
      logEvent({
        level: 'warn',
        surface: 'pod-access',
        message: 'refused to rebind onto a compaction safety copy',
        context: { action: 'rebind-refused-safety-copy', file_id_tail: tail(fileId) },
      });
      return { ok: false, code: 'FILE_NOT_FOUND' };
    }
    // The supported repair for a latched pod — it must be allowed one attempt.
    syncService.retryAfterRemoteBlock();
    try {
      if (!familyKey.value || !envelope.value) {
        return { ok: false, code: 'NO_HOME' };
      }

      const provider = GoogleDriveProvider.fromExisting(fileId, fileName_param);
      const text = await provider.read();
      if (!text) {
        return { ok: false, code: 'FILE_NOT_FOUND' };
      }

      const env = parseBeanpodV4(text);
      if (env.familyId !== envelope.value.familyId) {
        // The property that makes this primitive safe to expose as the recovery
        // for five different error codes: it can bind ONLY a file that already
        // belongs to this family. It cannot create, and it cannot adopt a
        // stranger's pod.
        return { ok: false, code: 'FILE_NOT_FOUND' };
      }

      // Verify the family key still decrypts the file (worker; current key).
      await docClient.verifyEnvelope(env, { quiet: true });

      // Persist BEFORE setProvider, matching installProvider's ordering. Without
      // this the rebind survived only until the tab closed, and the next boot with
      // an evicted config re-entered the exact loop that caused the 2026-08-10
      // fork. `setProvider` alone is an in-memory swap.
      const ctx = useFamilyContextStore();
      if (ctx.activeFamilyId) {
        await provider.persist(ctx.activeFamilyId);
      }

      // Swap the provider so subsequent saves/polls use the new fileId.
      // `replaceEnvelope` is the uniform entry point even though this is a
      // recovery rebind where local-only entries from `envelope.value`
      // typically don't differ from `env`.
      syncService.setProvider(provider);
      // The family's pod just moved, so the once-per-session canonical answer is
      // stale (see `invalidateCanonicalCheck`). It also makes a boot check still in
      // flight drop its answer as `superseded` WITHOUT leaving the session marked
      // checked, so the next `verifyPodAccess` compares the new file.
      invalidateCanonicalCheck();
      const rebindMerged = replaceEnvelope(env);
      syncService.setFamilyKey(familyKey.value, rebindMerged);
      fileName.value = fileName_param;
      driveFileId.value = fileId;

      // ONE clearing site for every recovery banner's state, so the banners
      // can never disagree about whether recovery succeeded. This sits AFTER
      // `setProvider` on purpose: clearing at the top of the function erased the
      // honest "this pod could not be opened" banner on the four failure exits
      // above, which never reach `setProvider` and so leave the service latch
      // armed — the app looked repaired while every read and save still refused.
      clearPodUnopenable();
      driveFileNotFound.value = false;
      showSaveFailureBanner.value = false;
      replacePodAccessError(null); // the one clear, so it consults the refusal latch too
      error.value = null;
      syncService.resetSaveFailures();
      saveFailureLevel.value = 'none';
      lastSaveError.value = null;
      // Deliberate re-point: the owner repairs the registry here, and a member's
      // attempt is refused server-side and reported rather than silently dropped.
      registerCurrentFamily(
        { provider: 'google_drive', fileId, displayPath: fileName_param },
        { pointerIntent: true }
      );

      // NOTE: deliberately NO syncNow() here. A blind post-install upload is
      // exactly the mechanism that made the forked copy indistinguishable from
      // the original. The normal poll/merge/debounced-save cycle reconciles, so
      // this device's changes are carried across rather than discarded.
      startFilePolling();

      console.warn('[syncStore] rebindPodFile succeeded — swapped to', fileId, fileName_param);
      return { ok: true };
    } catch (e) {
      const code = classifyDriveFailure(e);
      console.warn('[syncStore] rebindPodFile failed:', (e as Error).message);
      // A failed rebind is reported through the registry impact; degraded codes warn, since
      // the picker can be retried.
      reportError({
        // From the registry's impact, not hardcoded: "please update beanies" must not page.
        ...severityFor('pod-access', POD_ACCESS_ERRORS[code].impact),
        message: 'rebind to the family pod file failed',
        error: e,
        context: {
          action: 'rebind-failed',
          error_code: code,
          file_id_tail: tail(fileId),
        },
      });
      return { ok: false, code };
    }
  }

  async function listGoogleDriveFiles(options?: {
    forceNewAccount?: boolean;
    /**
     * Acquire the token SILENTLY, throwing `TokenExpiredError` rather than
     * opening a consent popup. Used by the Settings restore picker, which runs
     * on native too: `requestAccessToken` is the desktop popup path
     * (`openBlankPopup`), and a popup does not survive a Capacitor WebView.
     * The caller routes the throw to the reconnect affordance instead, which
     * knows to use the redirect flow on native.
     */
    silent?: boolean;
  }): Promise<Array<{ fileId: string; name: string; modifiedTime: string }>> {
    const token = options?.silent
      ? await getValidTokenSilent()
      : await requestAccessToken({
          // ⚠️ `forceConsent`, not `chooseAccount`, so this does NOT show the account chooser —
          // it re-asks permission on the account already signed in. The name `forceNewAccount`
          // has therefore always overpromised. Left as-is to keep this path's behaviour
          // unchanged; `chooseAccount` is the flag to switch to when the Settings restore picker
          // is revisited.
          forceConsent: options?.forceNewAccount,
        });
    // Drive-wide search so we don't resolve (and potentially create) the
    // `beanies.family` folder at listing time. For joiners who will load
    // a shared `.beanpod` from someone else's Drive, this avoids eagerly
    // creating an empty folder on their own Drive. When the user actually
    // needs the folder — creating a new pod, uploading a photo —
    // getOrCreateAppFolder is called on-demand at the write site
    // (`GoogleDriveProvider.createNew` + photoStore upload paths).
    return searchBeanpodFilesGlobal(token);
  }

  /**
   * Begin a redirect/deep-link OAuth flow before a Drive read IFF the surface
   * needs one and no valid token is held. Thin delegate to
   * `connectStorage.beginDriveAuthRedirectIfNeeded` so `LoadPodView`'s whole
   * Drive surface stays store-mediated (MVO) rather than the view importing the
   * service helper directly. Returns `true` when redirecting (caller returns
   * early), `false` when a token is in hand / popup is fine. See ADR-029.
   */
  async function beginDriveAuthRedirect(
    returnPath: string,
    loginHint: string | undefined,
    mode: RedirectMode,
    opts?: { forceReauth?: boolean }
  ): Promise<boolean> {
    return beginDriveAuthRedirectIfNeeded(returnPath, loginHint, mode, opts);
  }

  let tokenExpiryUnsub: (() => void) | null = null;
  let tokenAcquiredUnsub: (() => void) | null = null;
  let appUpdateRequiredUnsub: (() => void) | null = null;

  /** Mirror the non-reactive verified session email into the reactive ref. */
  function refreshSessionAccountEmail(): void {
    sessionAccountEmail.value = getVerifiedGoogleAccountEmail();
  }

  /**
   * Reconcile stale provider AND member account bindings after a PROVEN Drive
   * access (a load/save just succeeded — proof the live session account can reach
   * the file). The provider binding (per-device IndexedDB) and the member binding
   * (shared Automerge doc) can be stale independently, so each is reconciled on
   * its own, both under the same gate: a Drive op succeeded AND a VERIFIED live
   * email exists. Each write is inequality-guarded, so a steady-state access
   * performs no IndexedDB or Automerge write.
   *
   * This is the ONE safe exception to finding 9's "never rebind A→B" (see
   * `GoogleDriveProvider.rebindProvenAccount`): success is proof the new account
   * is a legitimate accessor.
   *
   * Returns `true` when SETTLED (bindings already correct, just reconciled, or no
   * verified identity to act on). Returns `false` ONLY when there is no verified
   * email yet AND a retry could still converge — the load poll uses this to decide
   * whether to keep polling (the verified email often arrives late on a cached
   * resume). Best-effort: never throws.
   */
  async function healAccountBindingIfNeeded(trigger: 'load' | 'save'): Promise<boolean> {
    try {
      const provider = syncService.getProvider();
      if (!(provider instanceof GoogleDriveProvider)) return true;

      const verifiedEmail = getVerifiedGoogleAccountEmail();
      if (!verifiedEmail) {
        logEvent({
          level: 'info',
          surface: 'account-binding-heal',
          message: 'proven access but no verified session email yet — deferring',
          context: { action: 'noop-no-verified-email' },
        });
        return false; // keep polling on the load path; a later tick may converge
      }

      let providerChanged = false;
      let memberChanged = false;

      // Provider binding (per-device IndexedDB provider config).
      if (
        verifiedEmail !== provider.getAccountEmail() &&
        provider.rebindProvenAccount(verifiedEmail)
      ) {
        providerAccountEmail.value = verifiedEmail;
        refreshSessionAccountEmail();
        const ctx = useFamilyContextStore();
        if (ctx.activeFamilyId) await provider.persist(ctx.activeFamilyId);
        providerChanged = true;
      }

      // Member binding (shared Automerge doc) — reconciled independently: it can
      // be stale even when the provider binding is already correct.
      const memberId = useAuthStore().currentUser?.memberId;
      if (memberId) {
        const fam = useFamilyStore();
        const member = fam.members.find((m) => m.id === memberId);
        if (member && member.googleAccountEmail !== verifiedEmail) {
          await fam.updateMemberCredentials(memberId, { googleAccountEmail: verifiedEmail });
          memberChanged = true;
        }
      }

      logEvent({
        level: 'info',
        surface: 'account-binding-heal',
        message:
          providerChanged || memberChanged
            ? 'rebound stale account binding after proven access'
            : 'account binding already correct',
        context: { action: providerChanged || memberChanged ? 'changed' : 'noop-steady-state' },
      });
      return true;
    } catch (e) {
      reportError({
        surface: 'account-binding-heal',
        severity: 'warning',
        message: `account-binding heal failed (non-blocking, trigger=${trigger})`,
        error: e instanceof Error ? e : new Error(String(e)),
      });
      return true; // never spin the poll on a persistent failure
    }
  }

  /**
   * Post-load reconciliation poll. Runs after a successful Drive load because the
   * OAuth-verified session email frequently arrives LATE on a cached-token resume
   * — a single synchronous check would miss it. Each tick runs the proven-access
   * heal (learn/rebind the provider AND member bindings); clears once the heal
   * reports SETTLED or the attempts cap is hit. A re-entrancy guard prevents
   * overlapping ticks now that a tick can do async persist + updateMember work.
   */
  function updateProviderEmailAfterLoad(): void {
    let attempts = 0;
    let ticking = false;
    const interval = setInterval(() => {
      if (ticking) return; // don't overlap; the heal does async persist/updateMember
      ticking = true;
      void (async () => {
        try {
          attempts++;
          const settled = await healAccountBindingIfNeeded('load');
          if (settled || attempts >= 10) clearInterval(interval);
        } finally {
          ticking = false;
        }
      })();
    }, 500);
  }

  /**
   * Wires up the reconnect-banner state.
   *
   * - **Show on permanent failure only.** The banner appears when Google
   *   has revoked our refresh token (`invalid_grant`) — the only state
   *   the user can fix by re-authenticating. Transient failures (network
   *   blips, brief 5xx, mid-SW activation) do NOT surface the banner;
   *   the visibility-change wake listener and the next caller's
   *   `attemptSilentRefresh` will retry silently.
   *
   * - **Self-heal on any successful acquisition.** Whether the user
   *   manually reconnected, a silent refresh succeeded in the background,
   *   or a redirect-auth round-trip completed — if the banner is up,
   *   clear it. This makes the banner robust to any transient race we
   *   didn't catch upstream: the next time auth is healthy, the UI
   *   reflects that without user action.
   */
  // One-at-a-time guard for the silent self-recovery below.
  let selfRecoveryInFlight = false;
  // Longer than tryReconnectSilently's own retry budget (~22.5s) so a legitimate
  // recovery is never cut short, but bounded so the latch always releases.
  const SELF_RECOVERY_TIMEOUT_MS = 30_000;

  /**
   * Attempt a SILENT recovery from a permanent Google auth failure before the
   * reconnect banner is shown (#62). Adopts a fresh Drive refresh token another
   * device already mirrored into the .beanpod (`tryReconnectSilently`) — no
   * popup, no redirect, no interactive Google UI.
   *
   * Deferred to a macrotask on purpose: `onTokenPermanentlyExpired` fires
   * SYNCHRONOUSLY from inside the failing `performSilentRefresh`, while its
   * `attemptSilentRefresh` dedup (`pendingSilentRefresh`) is still set —
   * `tryReconnectSilently` re-enters `attemptSilentRefresh`, so running it inline
   * would await the very refresh that just failed (deadlock). The `setTimeout`
   * lets that unwind first. On success the existing `onTokenAcquired` handler
   * auto-clears everything; only on failure do we raise the banner.
   */
  function attemptSilentSelfRecovery(): void {
    if (selfRecoveryInFlight) return;
    selfRecoveryInFlight = true;
    setTimeout(() => {
      void (async () => {
        try {
          // Bounded so a hung `tryReconnectSilently` can never wedge the latch (and
          // thus disable recovery + the fallback banner) for the rest of the
          // session. `undefined` (timeout) is treated as "not recovered" → banner.
          const recovered = await raceTimeout(
            tryReconnectSilently(getGoogleAccountEmail()),
            SELF_RECOVERY_TIMEOUT_MS
          );
          logTokenLifecycle({
            grant: 'drive',
            op: 'recovery',
            outcome: recovered ? 'ok' : 'failed',
            trigger: 'recovery',
          });
          // recovered === true → `tryReconnectSilently` fired notifyTokenAcquired,
          // which already cleared any banner + refreshed state. Nothing to do.
          // A probe the proxy refused as too old (R1) raised the update banner instead, and a
          // reconnect would be refused the same way, as in the cold-start escalation.
          if (
            !recovered &&
            storageProviderType.value === 'google_drive' &&
            !wasRefusedAsAppTooOld()
          ) {
            showGoogleReconnect.value = true;
          }
        } catch (e) {
          // Never leave the user stuck silently — surface the prompt on any error.
          if (storageProviderType.value === 'google_drive') showGoogleReconnect.value = true;
          reportError({
            surface: 'google-self-recovery',
            severity: 'warning',
            message: 'silent self-recovery threw; showing reconnect banner',
            error: e instanceof Error ? e : new Error(String(e)),
          });
        } finally {
          selfRecoveryInFlight = false;
        }
      })();
    }, 0);
  }

  function setupTokenExpiryHandler(): void {
    // Drive is active here — register the best-effort refresh-token → beanpod
    // mirror (idempotent; only ever fires on an interactive token acquisition).
    registerDriveTokenMirror();
    if (!tokenExpiryUnsub) {
      tokenExpiryUnsub = onTokenPermanentlyExpired(() => {
        if (storageProviderType.value !== 'google_drive') return;
        // Self-recovery (#62): before surfacing the reconnect banner, try to heal
        // silently — adopt a fresh Drive token another device already mirrored into
        // the .beanpod. The banner shows ONLY if that yields nothing, so a healthy
        // multi-device user never sees a prompt they didn't need. See
        // attemptSilentSelfRecovery for why it is deferred.
        attemptSilentSelfRecovery();
      });
    }
    if (!appUpdateRequiredUnsub) {
      // The proxy refused THIS BUILD mid-session (stale-file protection R1): a save's refresh, the
      // poll's, or the scheduled pre-expiry one. Raise the update banner AT ONCE. Before, nothing
      // here learned of it: the failure read as auth-transient, the save status stayed "Saved" and
      // the banner waited for a cold start. `verifyPodAccess` is the one writer of the banner and
      // derives `APP_TOO_OLD` from the refusal itself (no second flag); the auth layer has already
      // logged the refusal once on `google-auth`, and the verify logs its result on `pod-access`.
      appUpdateRequiredUnsub = onAppUpdateRequired(() => {
        if (storageProviderType.value !== 'google_drive') return;
        // A reconnect ends in a code exchange the proxy refuses the same way, and the reconnect
        // toast outranks the pod-access banner, so the update banner must not sit behind it.
        showGoogleReconnect.value = false;
        void verifyPodAccess();
      });
    }
    if (!tokenAcquiredUnsub) {
      tokenAcquiredUnsub = onTokenAcquired(() => {
        // A token was just acquired → the verified session email may have changed.
        // Keep the "Signed in with" display truthful.
        refreshSessionAccountEmail();
        // Recovery via any path (wake event, popup, redirect) — cancel any
        // in-flight cold-start escalation before the banner ever appears.
        coldStartReconnectDefer.cancel();
        reconnectEscalationPending.value = false;
        // A token means the proxy accepts this build again (an operator lowered the floor, R1;
        // the acquisition also cleared the auth layer's refusal latch), so an `APP_TOO_OLD`
        // banner is now untrue. Re-derive it from the one decision rather than clearing it here.
        if (podAccessError.value?.code === 'APP_TOO_OLD') void verifyPodAccess();

        if (showGoogleReconnect.value) {
          handleGoogleReconnected().catch((e) => {
            console.warn('[syncStore] auto-clear of reconnect banner failed', e);
            reportError({
              surface: 'syncStore-reconnect-clear',
              message: 'auto-clear of reconnect banner failed',
              error: e instanceof Error ? e : new Error(String(e)),
            });
          });
          return;
        }
        // Token healthy. If the save-failure banner is up because saves failed
        // during a wake-time auth race, kick a save now: success → banner
        // auto-clears via recordSaveSuccess; failure → banner stays accurately
        // up. saveNow doesn't normally throw (internal try/catch routes
        // failures through recordSaveFailure); the catch here is defensive.
        if (saveFailureLevel.value === 'critical' && !driveFileNotFound.value) {
          syncService.saveNow().catch((e) => {
            console.error('[syncStore] post-token-acquired saveNow rejected unexpectedly', e);
            reportError({
              surface: 'syncStore',
              message: 'post-token-acquired saveNow rejected',
              error: e,
            });
          });
        }
      });
    }
  }

  // --- Passkey secret management (V4: stored in envelope's passkeyWrappedKeys) ---

  const passkeySecrets = ref<import('@/types/models').PasskeySecret[]>([]);

  /**
   * Effective passkey secrets: merge in-memory secrets with those from the
   * pending/loaded envelope. This ensures PRF unwrap works on login even
   * after a fresh session (when the in-memory ref is empty).
   */
  const effectivePasskeySecrets = computed<import('@/types/models').PasskeySecret[]>(() => {
    const fromRef = passkeySecrets.value;
    const env = pendingEncryptedFile.value?.envelope ?? envelope.value;
    if (!env?.passkeyWrappedKeys) return fromRef;

    const fromEnvelope: import('@/types/models').PasskeySecret[] = Object.entries(
      env.passkeyWrappedKeys
    ).map(([credentialId, wpk]) => ({
      credentialId,
      memberId: wpk.memberId ?? '', // Older envelopes may not have memberId
      wrappedFamilyKey: wpk.wrapped,
      hkdfSalt: wpk.hkdfSalt,
      createdAt: '' as import('@/types/models').ISODateString,
    }));

    // Merge: in-memory secrets take precedence (they have full metadata)
    const seen = new Set(fromRef.map((s) => s.credentialId));
    return [...fromRef, ...fromEnvelope.filter((s) => !seen.has(s.credentialId))];
  });

  function addPasskeySecret(secret: import('@/types/models').PasskeySecret): void {
    passkeySecrets.value = [
      ...passkeySecrets.value.filter((s) => s.credentialId !== secret.credentialId),
      secret,
    ];

    // Persist to envelope's passkeyWrappedKeys so it survives re-encryption.
    setEnvelopeEntry('passkeyWrappedKeys', secret.credentialId, {
      wrapped: secret.wrappedFamilyKey,
      hkdfSalt: secret.hkdfSalt,
      memberId: secret.memberId,
    });
  }

  /**
   * Store a recovery-kit wrap in the envelope (Phase 3). Mirrors addPasskeySecret's
   * write shape; the entry rides the next save (keyDictSize counts it, so an
   * offline-generated kit still triggers a publish).
   */
  function addRecoveryKey(
    kitId: string,
    pkg: import('@/types/syncFileV4').RecoveryKeyPackage
  ): void {
    setEnvelopeEntry('recoveryKeys', kitId, pkg);
  }

  /**
   * The `createdAt` of the entry a mint is about to REPLACE, if any.
   *
   * Exists so the caller can stamp monotonically: `pickNewerByCreatedAt` resolves an
   * exact tie to the incoming side, so without this a second mint in the same
   * millisecond — or a first mint on a device whose clock is behind the one that wrote
   * the existing entry — can lose the merge and leave the OLD link alive.
   */
  /**
   * Publish a device-approval wrap for a member (W4, the approver's side).
   *
   * ⚠️ `publishEnvelopeEntry`, NOT `setEnvelopeEntry`. This REPLACES the entry at an existing
   * key on every approval after the first, and `keyDictSize`'s publish signal is a strict
   * `>` on a COUNT — an in-place overwrite leaves it unchanged, so the write would sit in
   * memory and never reach Drive. The cold device polls the FILE, so a wrap that does not
   * land is a screen that waits forever.
   *
   * `rollbackOnFailure` stays at its default (true): this is a mint, not a tombstone. A
   * wrap that never reached the file is a dead credential, and leaving it behind would make
   * the approver's screen claim it let someone in when it did not.
   */
  async function publishDeviceApprovalWrap(
    memberId: string,
    pkg: import('@/types/syncFileV4').DeviceApprovalPackage
  ): Promise<DurableSaveOutcome> {
    return publishEnvelopeEntry({
      dict: 'deviceApprovalKeys',
      key: memberId,
      value: pkg,
    });
  }

  /**
   * The `createdAt` of the approval entry about to be replaced, if any.
   *
   * Same monotonic-stamp reason as `memberLinkCreatedAt`, and the same authority: read the
   * merged envelope, not the pre-merge snapshot, or an approval written right after a sync
   * can lose to what the merge just brought in.
   */
  function deviceApprovalCreatedAt(memberId: string): string | undefined {
    return authoritativeEnvelope()?.deviceApprovalKeys?.[memberId]?.createdAt;
  }

  function memberLinkCreatedAt(memberId: string): string | undefined {
    // Authoritative, not `envelope.value`: a mint right after a sync must stamp newer
    // than what the merge just brought in, not newer than our pre-merge snapshot.
    return authoritativeEnvelope()?.memberLinkKeys?.[memberId]?.createdAt;
  }

  /**
   * Store (or REPLACE) a member's magic-link wrap.
   *
   * ⚠️ Mirrors `addInvitePackage`, NOT `addRecoveryKey`. The difference is the whole
   * contract: `addRecoveryKey` is fire-and-forget and rides the next save, which is fine
   * for a kit whose code is printed on screen. A magic link whose wrap never reached the
   * durable file is a QR that cannot be redeemed — a dead link handed to someone as
   * their way back in. So this awaits the publish and RETURNS whether it landed, and the
   * caller must withhold the link when it did not (the R2-F15 rule `DeviceLinkCard`
   * already follows).
   *
   * ⚠️ `keyDictSize` does NOT cover this once the member already has an entry. That
   * signal is `keyDictSize(merged) > keyDictSize(remote)` — a strict `>` on a COUNT — and
   * an overwrite leaves the count identical. Every rotation and every revocation is
   * therefore invisible to it, which is exactly why the publish here is explicit rather
   * than left to ride.
   */
  async function setMemberLinkWrap(
    memberId: string,
    pkg: import('@/types/syncFileV4').MemberLinkKeyPackage,
    /**
     * ⚠️ PER CALL, because the right budget is a property of the SCREEN, not of the write.
     * The join step exists to hand over the link and has nothing behind it, so it can
     * afford the full 20s. The creation step's mint runs inside an UNCLOSABLE modal at the
     * end of a flow that already loses most of its starters, and the Settings re-mint has
     * nothing queued ahead of it — wedging either for 20s to gain a rarely-different answer
     * is a bad trade. Defaults to the rotation budget, which is what those two want.
     */
    timeoutMs: number = DURABLE_ROTATION_SAVE_TIMEOUT_MS
  ): Promise<boolean> {
    // ⚠️ `=== 'saved'` PRESERVES THIS CALLER'S EXACT PRIOR BEHAVIOUR, DELIBERATELY.
    // `publishEnvelopeEntry` now returns the outcome rather than a boolean, and every
    // non-empty string is truthy — so `if (!outcome)` would silently never fire.
    //
    // Unlike the approval and revoke paths, a magic-link mint treats an unconfirmed publish
    // as a failure ON PURPOSE: the caller WITHHOLDS the link, because a QR whose key is not
    // on Drive is a dead QR handed to someone who will try to use it. Withholding is the
    // conservative answer here; the KNOWN GAP above records the cost. Do not "unify" this
    // with the other two — it was changed to `!== 'failed'` by a careless edit once, and the
    // test at `syncStore.envelopeEntry.test.ts` caught it.
    const saved =
      (await publishEnvelopeEntry({
        dict: 'memberLinkKeys',
        key: memberId,
        value: pkg,
        timeoutMs,
      })) === 'saved';
    if (!saved) {
      // ⚠️ "MAY NOT BE", not "is NOT". This line used to assert the link was not on Drive,
      // which is false on a `'timeout'` — the upload may still be in flight and may well
      // land. Same false-failure the device-approval sheet was fixed for; the console is a
      // developer surface but it is still a claim, and this one sent someone looking for a
      // bug that had not happened.
      console.error(
        '[syncStore] setMemberLinkWrap: publish not confirmed — link may not be on Drive'
      );
      logEvent({
        level: 'warn',
        surface: 'login-flow',
        message: 'magic link publish deferred — not yet on the durable file',
        context: { action: 'magic_link_publish_deferred' },
      });
    }
    return saved;
  }

  /**
   * Revoke a member's magic link by OVERWRITING it with a package nothing can unwrap.
   *
   * Synchronous and crypto-free on purpose. It is called from `authStore`'s unclaim,
   * which is already async and already awaits + checks its own `syncNowBounded()` a few
   * lines later — so this must not start a second publish, and must not be an
   * unawaited promise inside a synchronous caller.
   *
   * ⚠️ NOT a delete. `envelopeMerge` is a union: a deletion does not propagate, so any
   * peer would resurrect the live wrap on its next sync. An overwrite does propagate,
   * under the dict's `newest-wins` rule. This is the FIRST envelope key material the app
   * can genuinely retire — see `retireMemberKeyMaterial`, whose own docstring covers the
   * material that still cannot be.
   *
   * Returns whether there was anything to revoke.
   */
  async function revokeMemberLink(memberId: string): Promise<boolean> {
    if (!authoritativeEnvelope()) return false;
    const observed = await observeRemote();
    const base = authoritativeEnvelope();
    if (!base) return false;
    // Stale-file protection R5.22: a magic link is re-minted in the same member-keyed slot, so
    // the builder writes a SLOT EPOCH (every link this member held until now, including an
    // older copy a stale file carries), committed here and published by the one save below.
    // The overwrite that follows stays for builds that do not read epochs.
    const { tombstones, epochClamped } = revocationTombstonesForCredential(
      base,
      'memberLinkKeys',
      memberId,
      { now: new Date().toISOString() }
    );
    if (epochClamped)
      logEpochClamp('memberLinkKeys', 'revocation epoch stamped past a newer entry');
    revokeEnvelopeEntries(tombstones);
    // ⚠️ NOT `=== 'saved'`. A `'timeout'` here is NOT a failed revocation: `rollbackOnFailure`
    // is false, so the tombstone stays staged and rides the next save — the revocation WILL
    // land. Collapsing it to a boolean made familyStore fire a `severity: 'critical'` Slack
    // page ("member removed while their magic link was still live — now unrevocable") for a
    // revocation that succeeded, paging on-call on a slow connection. This is the same
    // boolean-flattening defect that was fixed in the approval sheet; it lived on here.
    const published =
      (await publishEnvelopeEntry({
        dict: 'memberLinkKeys',
        key: memberId,
        // `base`, captured BEFORE the epoch dropped the live link: the overwrite must still be
        // stamped past that link, or an older build (newest-wins only) keeps the link.
        value: memberLinkTombstone(base, memberId),
        // ⚠️ NEVER roll this back. See the option's own docstring: the default would restore
        // the live wrap this tombstone exists to kill, and `doSave` reports a merely QUEUED
        // write as a failure — so revoking while offline would reinstate the credential.
        rollbackOnFailure: false,
      })) !== 'failed';

    // Never silent. These two failure shapes are the difference between "revoked" and
    // "we think we revoked", and only the firehose can tell anyone which happened.
    if (!observed || !published) {
      logEvent({
        level: 'warn',
        surface: 'login-flow',
        message: !published
          ? 'magic link tombstone did not reach the durable file'
          : 'magic link tombstone written without observing remote first',
        context: {
          action: 'magic_link_revoke_degraded',
          error_code: !published ? 'tombstone-publish-failed' : 'tombstone-unobserved',
        },
      });
    }
    return published;
  }

  /**
   * The observe half of a credential revocation: merge the remote in (and publish what we
   * hold) so the next stamp can be made newer than what is actually out there. See the
   * long note in `memberLinkTombstone` for why a wall clock alone is not enough.
   *
   * No try/catch: `syncNowDurable` classifies and logs internally and never rejects.
   * Credential budget, not the 5s post-auth one: this precedes a credential write, and 5s
   * routinely expires before a multi-MB upload has started.
   */
  async function observeRemote(): Promise<boolean> {
    return (await syncNowDurable(CREDENTIAL_PUBLISH_TIMEOUT_MS)) === 'saved';
  }

  /**
   * Stage a member's magic-link revocation in memory, WITHOUT publishing. For callers
   * that run their own single durable save afterwards (member removal, #77). Call
   * `observeRemote()` first, or the stamp may lose to a remote mint this device never saw.
   */
  function stageMemberLinkTombstone(memberId: string): { committed: boolean } {
    const base = authoritativeEnvelope();
    if (!base) return { committed: false };
    return {
      committed: setEnvelopeEntry('memberLinkKeys', memberId, memberLinkTombstone(base, memberId))
        .committed,
    };
  }

  /**
   * A magic-link package nothing can unwrap, stamped newer than whatever this device holds.
   */
  function memberLinkTombstone(
    base: BeanpodFileV4,
    memberId: string
  ): import('@/types/syncFileV4').MemberLinkKeyPackage {
    const existing = base.memberLinkKeys?.[memberId];

    // ⚠️ OBSERVE BEFORE STAMPING (the caller's job — `observeRemote`). This is the
    // correction to a fix that did not work.
    //
    // The previous version stamped `max(now, localEntry.createdAt + 1)` and called that
    // monotonic. It is monotonic only against an entry THIS DEVICE ALREADY HOLDS. Against
    // a remote entry we have never seen it is just our wall clock, and `mintMagicLinkPackage`
    // actively manufactures future-dated stamps (it too stamps strictly-newer-than-what-it-saw),
    // so a member minting on a device with a fast clock produces an entry that BEATS the
    // owner's tombstone under newest-wins. The owner is told the link is revoked; it is not.
    // Wall clocks cannot express causality, so the only sound fix is to look first: merge,
    // then stamp newer than what is actually out there.
    //
    // ⚠️ NOT a delete. `envelopeMerge` unions, so a deletion does not propagate and any
    // peer would resurrect the live wrap on its next sync. An overwrite DOES propagate,
    // under the dict's newest-wins rule. And it is written even when this device holds no
    // local entry: a member can mint on their own phone and publish while the owner still
    // holds an older envelope, and an early return would let that wrap union straight back.
    // (`wrapped: ''` is also what keeps `applyRevokedKeys` from ever filtering it out: an
    // OLD client, which ignores `revokedKeys`, only loses the merge to it if it stays.)
    //
    // Inlined rather than imported: a static import of `magicLink` here pulls
    // `inviteService` → `familyKeyService` into the eager boot graph and silently no-ops
    // the deliberate `await import(...)` sites elsewhere. It is a pure 6-line value —
    // a package nothing can unwrap.
    return {
      salt: '',
      wrapped: '',
      tokenHash: '',
      keyId: base.keyId,
      createdAt: new Date(
        Math.max(Date.now(), (Date.parse(existing?.createdAt ?? '') || 0) + 1)
      ).toISOString(),
      expiresAt: new Date(0).toISOString(),
    };
  }

  /** Store (or replace) the family recovery-passphrase wrap in the envelope (Phase 3). */
  function setRecoveryPassphraseWrap(
    pkg: import('@/types/syncFileV4').BeanpodFileV4['recoveryPassphrase'] & object
  ): void {
    // Authoritative, not `envelope.value` — see `authoritativeEnvelope`. Not routed through
    // `setEnvelopeEntry`: this is a SCALAR field, not a key dict.
    const base = authoritativeEnvelope();
    if (!base) return;
    // Newest-wins by `createdAt`, exactly like the newest-wins dicts: clamp past the wrap
    // this replaces, or a slow clock makes the change lose to the old passphrase (C12).
    const prev = base.recoveryPassphrase?.createdAt;
    let stamped = pkg;
    if (prev && pkg.createdAt && pkg.createdAt <= prev) {
      stamped = {
        ...pkg,
        createdAt: monotonicCreatedAt(prev, Date.parse(pkg.createdAt)).createdAt,
      };
      logEvent({
        level: 'warn',
        surface: 'sync-envelope',
        message: 'mint stamped at or before the entry it replaces; clamped',
        context: { action: 'clock-behind-peer', kind: 'recoveryPassphrase' },
      });
    }
    commitEnvelope({ ...base, recoveryPassphrase: stamped });
  }

  /**
   * THE one function that performs a revocation (tracker #77; stale-file protection R5.23):
   * record the tombstones in the envelope, drop what they name, and mirror them into the
   * encrypted document. IN MEMORY ONLY. Commit-only by design, like `setEnvelopeEntry`: the
   * caller runs its own single publish (member removal's durable save; unclaim's
   * `syncNowBounded`), so a removal is one save, not three. The tombstones themselves come from
   * the builders in `envelopeMerge.ts`, which pick the form by the kind of slot.
   *
   * Builds from `authoritativeEnvelope()`, never `envelope.value` (see that function). The
   * tombstones propagate because `mergeEnvelopes` unions them and filters on every merge —
   * a bare local delete would be restored by the next one.
   *
   * `mirror: false` only for a password rotation's supersession (`setMemberWrappedKey`): its
   * rollback lifts the tombstone from this envelope (`liftLocalTombstone`), and a grow-only
   * document map could not lift it again.
   *
   * `committed: false` means there was no envelope; the CALLER must report it. `filtered`
   * counts the entries this revocation dropped (by tombstone or epoch; expiry is not counted).
   */
  function revokeEnvelopeEntries(
    tombstones: Record<string, EnvelopeTombstone>,
    opts: { mirror?: boolean } = {}
  ): {
    committed: boolean;
    filtered: number;
  } {
    const base = authoritativeEnvelope();
    if (!base) return { committed: false, filtered: 0 };
    const {
      envelope: next,
      filtered,
      epochDropped,
    } = applyRevokedKeys({
      ...base,
      revokedKeys: mergeRevokedKeys(base.revokedKeys, tombstones),
    });
    commitEnvelope(next);
    if (opts.mirror !== false) mirrorRevocations(tombstones);
    return { committed: true, filtered: filtered + epochDropped };
  }

  /**
   * The document half of `revokeEnvelopeEntries` (R5.23). Not awaited on purpose: the envelope
   * half is already committed and is what the caller's save publishes, and the worker applies
   * this write before any later save serialises the document. A failure leaves the envelope's
   * tombstones as the only copy, which is exactly the behaviour before the mirror existed, so
   * it is reported and never thrown into the caller's flow. `system`: a revocation must land in
   * a read-only family too.
   */
  function mirrorRevocations(tombstones: Record<string, EnvelopeTombstone>): void {
    void Promise.resolve()
      .then(() =>
        docClient.mutate(
          { op: 'named', name: RECORD_REVOCATIONS_OP, args: { tombstones } },
          { system: true }
        )
      )
      .catch((e: unknown) => {
        reportError({
          surface: 'envelope-revocation',
          message: 'revocation mirror write failed; the envelope tombstones still apply',
          severity: 'warning',
          error: e,
          context: { action: 'revocation_mirror_failed', count: Object.keys(tombstones).length },
        });
      });
  }

  /**
   * Retire one recovery kit with a `recoveryKeys:<kitId>` slot tombstone (tracker #99):
   * observe → guard → tombstone → push, as one action with one push site.
   *
   * `observeRemote()` first, not for `createdAt` ordering (a slot tombstone kills the slot
   * whatever it holds) but so the LAST-KIT GUARD counts a freshly merged envelope: after a
   * background sync `envelope.value` is a pre-merge snapshot, so a guard on the store ref
   * would let this device retire kit Y after a peer had already retired X. The guard and
   * the tombstone read the same `authoritativeEnvelope()`, so they cannot disagree. The
   * guard is unconditional — the Replace flow calls this only after its new kit is
   * committed locally, so another live kit exists by then.
   *
   * ⚠️ WHAT THE GUARD DOES NOT CLOSE: the CONCURRENT race. Two devices each retiring "the
   * other" kit inside the same observe→push window both pass their guard, and the tombstone
   * union leaves no live kit. A per-device guard cannot see a tombstone that has not been
   * pushed yet, and this device's own commit still holds the peer's kit, so the exhausted
   * state is only ever visible at a MERGE: `logRecoveryKitsExhausted` fires from the merge
   * termini (`recovery_kits_exhausted`), and the outcome carries `observed` so a lock-out
   * report can tell a fresh count from a stale one.
   *
   * Pushed on the credential budget (`revokeMemberLink` precedent; the 5 s post-auth budget
   * reports a false failure on every envelope write). NEVER rolled back: a tombstone that
   * did not reach the file stays staged and rides the next save, so `'timeout'` and
   * `'unknown'` are in flight, not failures. Policy about WHO may call this lives in
   * `useRecoveryKitActions`; the store owns the data invariants only.
   */
  async function revokeRecoveryKit(
    kitId: string,
    revokedBy?: string
  ): Promise<
    | { committed: false; refusal: 'no_envelope' | 'last_kit' }
    | { committed: true; outcome: DurableSaveOutcome; observed: boolean; liveRemaining: number }
  > {
    if (!authoritativeEnvelope()) return { committed: false, refusal: 'no_envelope' };
    const observed = await observeRemote();
    const base = authoritativeEnvelope();
    if (!base) return { committed: false, refusal: 'no_envelope' };
    const otherLive = summarizeRecoveryKits(base).some(
      (k) => k.status === 'live' && k.kitId !== kitId
    );
    if (!otherLive) return { committed: false, refusal: 'last_kit' };
    // A kit id is single-use, so the builder writes the slot-wide `recoveryKeys:<kitId>` form.
    const { tombstones } = revocationTombstonesForCredential(base, 'recoveryKeys', kitId, {
      now: new Date().toISOString(),
      ...(revokedBy ? { revokedBy } : {}),
    });
    const { committed } = revokeEnvelopeEntries(tombstones);
    if (!committed) return { committed: false, refusal: 'no_envelope' };
    const outcome = await syncNowDurable(CREDENTIAL_PUBLISH_TIMEOUT_MS);
    // Counted AFTER the push on the authoritative envelope: the push may have merged a
    // peer's tombstone that `envelope.value` (one commit stale) does not show.
    const liveRemaining = summarizeRecoveryKits(authoritativeEnvelope() ?? {}).filter(
      (k) => k.status === 'live'
    ).length;
    return { committed: true, outcome, observed, liveRemaining };
  }

  /** Does the authoritative envelope hold any key material for this member? (#77) */
  function holdsKeyMaterialFor(memberId: string): boolean {
    const base = authoritativeEnvelope();
    return !!base && memberHasKeyMaterial(base, memberId);
  }

  /**
   * Revoke a member's family-key material in the envelope, durably across devices once the
   * caller's save lands (tracker #77).
   *
   *  - `'remove'`: the member is leaving for good — `member:<id>` (every attributed wrap,
   *    including ones this device never saw) plus every invite, which cannot be attributed.
   *  - `'unclaim'`: the member stays and may re-claim, so a MEMBER EPOCH (stale-file protection
   *    R5.21): every wrap attributed to them and minted before now, in every dict, including an
   *    older copy of the slot a stale file carries. The re-claim's new wrap is stamped after the
   *    epoch (`stampMint`) and survives. Plus, until the cutoff, the pre-epoch value-pinned
   *    tombstones for their current password and passkey wraps (see the builder).
   *
   * Also clears this session's in-memory `passkeySecrets` for the member, which matter
   * because `effectivePasskeySecrets` lets the in-memory ref WIN over the envelope.
   *
   * Passkey wraps with no `memberId` (older envelopes) cannot be attributed and are left
   * alone — deleting one could lock out whoever it does belong to — but they are counted.
   */
  function retireMemberKeyMaterial(
    memberId: string,
    mode: 'remove' | 'unclaim'
  ): {
    tombstonesWritten: number;
    entriesDropped: number;
    unattributedPasskeys: number;
    /**
     * Recovery kits with no `createdBy`, left live on a REMOVE because they cannot be tied
     * to the departing member (audit C10). Non-zero means the remover should be nudged to
     * review recovery kits / change the recovery passphrase. Always 0 on unclaim.
     */
    unattributedKits: number;
    passkeySecretsCleared: number;
    /** True when there was no envelope at all — nothing was even attempted. */
    noEnvelope: boolean;
  } {
    const before = passkeySecrets.value.length;
    passkeySecrets.value = passkeySecrets.value.filter((sec) => sec.memberId !== memberId);
    const passkeySecretsCleared = before - passkeySecrets.value.length;

    const base = authoritativeEnvelope();
    const empty = {
      tombstonesWritten: 0,
      entriesDropped: 0,
      unattributedPasskeys: 0,
      unattributedKits: 0,
    };
    if (!base) {
      reportError({
        surface: 'envelope-revocation',
        message: 'no envelope to record revocations in',
        severity: 'warning',
        context: { action: 'revoke_no_envelope', kind: mode, member_id_tail: memberId.slice(-8) },
      });
      return { ...empty, passkeySecretsCleared, noEnvelope: true };
    }

    const {
      tombstones,
      epochClamped,
      unattributedPasskeys,
      unattributedKits: kitsLeftLive,
    } = revocationTombstonesForMember(base, memberId, {
      mode,
      now: new Date().toISOString(),
    });
    if (epochClamped) logEpochClamp('member', 'revocation epoch stamped past a newer entry');
    // Only a removal retires kits, so only a removal has unattributed ones worth a nudge.
    const unattributedKits = mode === 'remove' ? (kitsLeftLive ?? 0) : 0;
    const tombstonesWritten = Object.keys(tombstones).length;
    const { filtered: entriesDropped } =
      tombstonesWritten > 0 ? revokeEnvelopeEntries(tombstones) : { filtered: 0 };
    logEvent({
      level: 'info',
      surface: 'envelope-revocation',
      message: 'entries_revoked',
      context: {
        action: 'entries_revoked',
        kind: mode,
        count: tombstonesWritten,
        detail: `dropped=${entriesDropped} unattributed_passkeys=${unattributedPasskeys} unattributed_kits=${unattributedKits}`,
        member_id_tail: memberId.slice(-8),
      },
    });
    return {
      tombstonesWritten,
      entriesDropped,
      unattributedPasskeys,
      unattributedKits,
      passkeySecretsCleared,
      noEnvelope: false,
    };
  }

  /**
   * Passkey removal (Settings, after `passkeyService.removePasskey` retired the credential on
   * this device): drop this session's secret for it AND revoke its envelope wrap (stale-file
   * protection R5.22). A credential id is single-use, so the builder writes the slot-wide
   * `passkeyWrappedKeys:<credId>` tombstone, which also blocks an older copy of the slot a stale
   * file carries; without it the wrap stayed in the file and kept opening the pod. Only when the
   * envelope holds a wrap for the credential (a native-keystore credential has none, and a
   * tombstone for it would sit in the grow-only set for nothing). Rides the next save.
   */
  function removePasskeySecretsForCredential(credentialId: string): void {
    passkeySecrets.value = passkeySecrets.value.filter((s) => s.credentialId !== credentialId);
    const base = authoritativeEnvelope();
    // eslint-disable-next-line security/detect-object-injection -- the credential id being removed
    const wrap = base?.passkeyWrappedKeys?.[credentialId];
    if (!base || !wrap?.wrapped) return;
    const { tombstones } = revocationTombstonesForCredential(
      base,
      'passkeyWrappedKeys',
      credentialId,
      { now: new Date().toISOString() }
    );
    const { filtered } = revokeEnvelopeEntries(tombstones);
    logEvent({
      level: 'info',
      surface: 'envelope-revocation',
      message: 'entries_revoked',
      context: {
        action: 'entries_revoked',
        kind: 'passkey_removed',
        count: Object.keys(tombstones).length,
        detail: `dropped=${filtered}`,
      },
    });
    syncService.triggerDebouncedSave();
  }

  function clearAllPasskeySecrets(): void {
    passkeySecrets.value = [];
  }

  /**
   * The most recently persisted-or-loaded .beanpod size, rounded to KB, or null
   * if nothing has been persisted/loaded yet this session (in which case the
   * registry omits the field and preserves any stored value). Single converter
   * for all registry payloads. The byte size is owned by syncService.
   */
  function currentBeanpodSizeKb(): number | null {
    const bytes = syncService.getLastPersistedBytes();
    return bytes == null ? null : Math.round(bytes / 1024);
  }

  /**
   * Register (or re-register) the current family in the cloud registry.
   * Fire-and-forget: always a single PUT with the current sync + owner state.
   * Write-once fields (createdAt, ownerEmail, subscribeNewsletter) are
   * preserved server-side, so all call sites can share one payload.
   *
   * `opts.isLoginEvent` marks a genuine login/resume so the server stamps
   * `lastLoginAt`. It MUST stay false for background/config writes (country
   * change, Drive connect) — otherwise `lastLoginAt` degrades into `updatedAt`.
   * Sent as an explicit boolean (not omitted) so the two-state contract is
   * self-documenting and doesn't lean on JSON dropping `undefined`.
   */
  function registerCurrentFamily(
    overrides: Partial<Pick<RegistryEntry, 'provider' | 'fileId' | 'displayPath'>> = {},
    opts: { isLoginEvent?: boolean; pointerIntent?: boolean } = {}
  ): void {
    const familyId = useFamilyContextStore().activeFamilyId;
    if (!familyId) return;
    // Everything, the payload included, is built when the write actually runs.
    void afterPendingRegistryWrite(familyId, () =>
      registerCurrentFamilyNow(familyId, overrides, opts)
    ).catch((e: unknown) => registryActionLog('put')('deferred-failed', 'warn', e));
  }

  /**
   * #128: run a registry write for `familyId` once no setup-completion write is in flight (see
   * `pendingRegistryWrite`). With none, `run` goes at once, synchronously. Otherwise it waits
   * for that write to settle, and stays bound to the family it was queued for: if the active
   * family changed in between (a sign-out and a sign-in as another family), it is dropped
   * rather than written onto the other family's row. Either way it never runs while
   * `familyId` is not the active family. Resolves `run`'s result, or null when dropped.
   * The ONE home for this rule: every fire-and-forget registry PUT goes through it.
   */
  function afterPendingRegistryWrite<T>(
    familyId: string,
    run: () => T | Promise<T>
  ): Promise<T | null> {
    const isActive = () => useFamilyContextStore().activeFamilyId === familyId;
    const pending = pendingRegistryWrite;
    if (!pending) return Promise.resolve(isActive() ? run() : null);
    const log = registryActionLog('put');
    log('deferred-behind-complete-setup', 'debug');
    return pending.then(() => {
      if (!isActive()) {
        log('deferred-family-changed', 'warn');
        return null;
      }
      return run();
    });
  }

  /** `registerCurrentFamily`'s body, run by `afterPendingRegistryWrite` for `familyId`. */
  function registerCurrentFamilyNow(
    familyId: string,
    overrides: Partial<Pick<RegistryEntry, 'provider' | 'fileId' | 'displayPath'>>,
    opts: { isLoginEvent?: boolean; pointerIntent?: boolean }
  ): void {
    // NO AMBIENT WRITE BEFORE THE POD EXISTS (#125). `signUp` sets the active family, so the
    // country watcher (the home-time-zone backfill) fires in the same tick as the un-awaited
    // step-1 write. If this PUT won that race the Lambda saw an empty key and an ordinary
    // write, stamped `createdAt` and a `local` pointer, and the step-1 write then answered
    // `exists`: the sign-up counted as a pod and the trial clock started at step 1. Nothing
    // here is lost by waiting: the pod-creation write carries every field this one would.
    // `podCreated` is true at every pod terminus (authStore.markPodCreated contract), so the
    // three deliberate re-point callers and the login register are untouched.
    if (!useAuthStore().podCreated) {
      // A deliberate re-point or a login register here is a bug by contract (every pod
      // terminus marks the pod first), so it is loud; the ambient watcher case is expected.
      const intent = opts.pointerIntent ? 'pointer' : opts.isLoginEvent ? 'login' : null;
      registryActionLog('put')(
        intent ? `skipped-pre-pod-${intent}` : 'skipped-pre-pod',
        intent ? 'warn' : 'debug'
      );
      return;
    }
    const payload = buildRegistryPayload(overrides, opts);
    registry
      .registerFamily(familyId, payload)
      .then((result) => {
        // The server refuses to move the canonical pointer for anyone but the
        // family's registered owner (see the guard in the registry Lambda). Two
        // very different populations hit that refusal, and conflating them is
        // how the original bug stayed invisible for a month:
        //
        //  - No intent (`ensureRegistered` on every login, the country watcher):
        //    they send pointer fields only because the payload is uniform. A
        //    refusal is the expected, boring case for every member device.
        //  - Intent (`installProvider` via migrateStorage, `rebindPodFile`): the
        //    caller deliberately meant to re-point. A refusal means the registry
        //    now disagrees with where the pod actually is, and
        //    `attemptSilentConfigHeal` will heal other members onto the stale
        //    pointer. That is data at risk.
        //
        // `result === null` means registerFamily swallowed a transport failure —
        // we learned nothing about the pointer, so we say nothing about it.
        if (!result || result.pointerAccepted) return;
        if (opts.pointerIntent) {
          reportError({
            surface: 'pod-access',
            severity: 'critical',
            message: 'registry refused a deliberate pointer write',
            context: {
              action: 'registry-pointer-write-refused',
              provider_type: storageProviderType.value ?? undefined,
              file_id_tail: tail(payload.fileId ?? null),
            },
          });
          return;
        }
        // Population counter for devices sitting on a forked pod — including
        // stale clients that will never ship the client-side fix.
        logEvent({
          level: 'info',
          surface: 'pod-access',
          message: 'registry ignored an ambient pointer write',
          context: {
            action: 'registry-pointer-write-ignored',
            provider_type: storageProviderType.value ?? undefined,
          },
        });
      })
      .catch((e: unknown) => {
        // Non-critical: registry is optional smoothness; saves proceed
        // regardless. Logged so the failure isn't silent.
        console.warn('[syncStore] registry.registerFamily failed (non-critical)', e);
      });
  }

  /**
   * Arm-and-register at a family entry point. `isLogin` distinguishes the
   * canonical login/resume site (LoginPage.handleSignedIn → true) from the
   * country watcher below (→ false), which must not move `lastLoginAt`.
   */
  function ensureRegistered(isLogin = false): void {
    registerCurrentFamily({}, { isLoginEvent: isLogin });
  }

  // Keep the registry's `country` field in sync with the family doc. Fires on
  // every Settings.country change (own edits + Automerge-synced changes from
  // other members). Fire-and-forget via the same non-critical path as every
  // other registry write. Before pod creation it reaches registerCurrentFamily (`signUp`
  // sets `activeFamilyId`) and is SKIPPED there by the `podCreated` gate (#125), so it can
  // never race the step-1 write. The Lambda's `createdAt` gate is the second layer, for a
  // write that still reaches a step-1 row (an old client, a curl): only the pod-creation
  // write stamps `createdAt` on such a row. Both layers are deliberate; keep both.
  const settingsStoreForCountry = useSettingsStore();
  watch(
    () => settingsStoreForCountry.country,
    (next, prev) => {
      if (next !== prev) ensureRegistered();
    }
  );

  // ─── Registry owner sync ─────────────────────────────────────────────────
  // Keeps the registry row's owner in line with the pod's after an owner email
  // edit or an ownership transfer. Decisions live in `registryOwnerSync`; these
  // are its inputs. See `~/projects/beanies-ops/docs/plans/2026-10-06-registry-owner-sync.md`.
  const familyStoreForOwner = useFamilyStore();

  const ownerSync = createRegistryOwnerSync({
    activeFamilyId: () => useFamilyContextStore().activeFamilyId,
    podOwner: () => familyStoreForOwner.soleOwner,
    me: () => useAuthStore().currentUser?.memberId ?? null,
    // Bound to the family the module judged: a family switch in between writes nothing.
    // Queued behind an in-flight setup-completion write, like `registerCurrentFamily` (see
    // `pendingRegistryWrite`): this is a whole-item PUT too.
    write: (familyId, reason) =>
      afterPendingRegistryWrite(familyId, () =>
        registry.registerFamily(familyId, buildRegistryPayload({}, { ownerSync: reason }))
      ),
    // Before a transfer's registry write, so the file names the new owner first. The
    // transfer's own debounced save is left armed (like every other durable-save caller):
    // a rare redundant upload is cheaper than a lost save if this one times out then fails.
    save: () => syncNowBounded(CREDENTIAL_PUBLISH_TIMEOUT_MS),
    log: (detail, level, extra) =>
      logEvent({
        level,
        surface: 'registry',
        message: `owner-sync ${detail}`,
        context: { action: 'owner-sync', detail, ...(extra?.kind ? { kind: extra.kind } : {}) },
        ...(extra?.error === undefined ? {} : { error: extra.error }),
      }),
  });
  // ONE observer per app, as in `entitlementStore`: a re-created store (each
  // Pinia in tests) replaces its predecessor's rather than stacking beside it,
  // and a disposed store takes its observer with it.
  removeOwnerSyncObserver?.();
  const removeMyOwnerSyncObserver = ownerSync.install();
  removeOwnerSyncObserver = removeMyOwnerSyncObserver;
  onScopeDispose(() => {
    removeMyOwnerSyncObserver();
    if (removeOwnerSyncObserver === removeMyOwnerSyncObserver) removeOwnerSyncObserver = null;
  });
  // A primitive key, so a members recompute that leaves the owner unchanged does
  // not re-fire: an owner email edit does, and so does a late sign-in.
  watch(
    () => {
      const o = familyStoreForOwner.soleOwner;
      return `${o?.id ?? ''}|${o?.email ?? ''}|${useAuthStore().currentUser?.memberId ?? ''}`;
    },
    () => ownerSync.onOwnerChange()
  );

  /**
   * `familyStore.transferOwnership`, after its mutate: save the transfer, then
   * hand the registry row to `toMemberId`. Never throws; logs its own outcome.
   */
  function onOwnershipTransferred(toMemberId: string): Promise<void> {
    // No registry (a self-host): nothing to hand over, and no GET would ever clear a marker.
    if (!features.registry) return Promise.resolve();
    return ownerSync.onOwnershipTransferred(toMemberId);
  }

  return {
    // State
    isInitialized,
    isConfigured,
    fileName,
    isSyncing,
    isMigratingStorage,
    error,
    lastSync,
    needsPermission,
    pendingEncryptedFile,
    familyKey,
    envelope,
    // Read through this, not `envelope`, wherever the answer feeds a WRITE: a poll merge
    // updates syncService's copy and never the ref (audit C2).
    authoritativeEnvelope,
    // Computed
    capabilities,
    supportsAutoSync,
    syncStatus,
    saveStatus,
    isSaveQueued,
    consecutiveSaveFailures,
    hasSessionPassword,
    hasPendingEncryptedFile,
    storageProviderType,
    providerAccountEmail,
    sessionAccountEmail,
    isGoogleDriveConnected,
    driveFileId,
    driveFolderId,
    isGoogleDriveAvailable,
    showGoogleReconnect,
    reconnectEscalationPending,
    needsResumeSetupNav,
    driveFileNotFound,
    reconnecting,
    configHealFailed,
    attemptSilentConfigHeal,
    criticalWriteState,
    membersStepActive,
    saveFailureLevel,
    lastSaveError,
    showSaveFailureBanner,
    shouldShowSaveFailureBanner,
    cachePersistFailed,
    cachePersistCause,
    isBackgroundSyncing,
    backgroundSyncError,
    snapshotPaintedThisSession,
    lastSnapshotResult,
    committedBaselineAt,
    backgroundSyncErrorKind,
    // Actions
    initialize,
    requestPermission,
    verifyPodAccess,
    checkCanonicalPod,
    podAccessError,
    appUpdateRequired,
    shouldShowPodAccessBanner,
    migrateStorage,
    syncNow,
    syncNowBounded,
    syncNowDurable,
    canDurablySaveNow,
    DURABLE_ROTATION_SAVE_TIMEOUT_MS,
    CREDENTIAL_PUBLISH_TIMEOUT_MS,
    forceSyncNow,
    loadFromFile,
    loadFromNewFile,
    loadFromDroppedFile,
    loadFromGoogleDrive,
    attemptResumeFromRegistry,
    completeAutoLoad,
    listGoogleDriveFiles,
    beginDriveAuthRedirect,
    rebindPodFile,
    decryptPendingFile,
    loadFromPersistenceCache,
    clearPendingEncryptedFile,
    createNewFile,
    registerSignupStart,
    completePodSetup,
    finishPendingPodSetup,
    notePodSetupStep,
    releasePodSetupLock,
    abandonSignupStart,
    clearSessionPassword,
    getExportedFamilyKey,
    decryptPendingFileWithKey,
    openPodWithFamilyKey,
    wrapFamilyKeyForMember,
    addMemberWrappedKey,
    setMemberWrappedKey,
    addInvitePackage,
    persistFamilyName,
    buildExportEnvelope,
    markExported,
    manualImport,
    reloadAllStores,
    setupAutoSync,
    deferPolling,
    startDeferredPolling,
    backgroundSyncFromFile,
    tryDecryptWithCachedKey,
    // Exported for `usePodCompaction`, which stamps the new lineage. Deliberately
    // the SAME mandated write path every other envelope change uses, so the
    // payload strip and the cache re-seed cannot be applied on one and missed
    // on the other.
    replaceEnvelope,
    podUnopenable,
    clearPodUnopenable,
    podBlockMessageKey,
    useRemoteFileOverLocalDocument,
    reloadIfFileChanged,
    handleGoogleReconnected,
    pauseFilePolling,
    resumeFilePolling,
    resetState,
    endQueuedSaveSession,
    clearError,
    ensureRegistered,
    onOwnershipTransferred,
    // Passkey secrets
    passkeySecrets,
    effectivePasskeySecrets,
    addPasskeySecret,
    addRecoveryKey,
    setRecoveryPassphraseWrap,
    retireMemberKeyMaterial,
    memberLinkCreatedAt,
    publishDeviceApprovalWrap,
    deviceApprovalCreatedAt,
    setMemberLinkWrap,
    revokeMemberLink,
    observeRemote,
    stageMemberLinkTombstone,
    revokeEnvelopeEntries,
    recoveryKits,
    liveRecoveryKitCount,
    revokeRecoveryKit,
    holdsKeyMaterialFor,
    removePasskeySecretsForCredential,
    clearAllPasskeySecrets,
  };
});
