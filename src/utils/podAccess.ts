/**
 * Pod-access failure taxonomy — pure. No Vue, no Pinia, no network.
 *
 * ## Why this exists
 *
 * Until 2026-08-10 the app answered "is this file my home?" with "do I own this
 * Drive file?". For every non-owner family member the answer is *no* — the shared
 * `.beanpod` is owned by the inviter — so the app silently minted them a private
 * copy and their data diverged from their family's with no visible symptom. See
 * `docs/plans/2026-08-10-never-fork-a-family-pod.md`.
 *
 * The binding rule that replaced it:
 *
 * > A family's pod binding is established once, by an explicit user action, and is
 * > never changed by the app. Verification may REPORT a problem; it may never
 * > RESOLVE one by creating or switching files.
 *
 * So every arm here is a *diagnosis* plus a recovery the user chooses. Nothing in
 * this module, and nothing that consumes it, may create a `.beanpod`. The only two
 * creation paths in the app are `createNewFile` (new family) and `migrateStorage`
 * (move storage) — both explicit, named user actions.
 *
 * ## Writability, not ownership
 *
 * `capabilities/canEdit` is the signal. A file shared with edit access is a
 * legitimate home regardless of who owns it. `ownedByMe` must never be consulted
 * on a load path again.
 */

// ⚠️ NO `DriveApiError` / `TokenExpiredError` IMPORT, DELIBERATELY. Importing
// either would drag this module's classification back onto class identities that
// 29 test mock factories do not provide — see `driveStatusOf` below.
import { PayloadLoadError, payloadErrorKind, type PayloadErrorKind } from '@/types/sync';
import type { StructuredErrorEntry } from '@/utils/structuredError';
import { isGoogleStorageQuotaReason, isGoogleThrottleReason } from '@/utils/googleApiError';
// A leaf module (no imports), so this keeps the no-class-identity rule above.
import { isAppUpdateRequired } from '@/services/google/refreshFailure';

export type PodAccessErrorCode =
  | 'OFFLINE'
  | 'PERMISSION_DENIED'
  | 'CONSENT_EXPIRED'
  | 'FILE_NOT_FOUND'
  | 'VERIFY_UNAVAILABLE'
  | 'CANONICAL_MISMATCH'
  | 'NO_HOME'
  // The file was saved by a NEWER beanies. One button fixes it: `updateApp`
  // updates the web app in place, or opens the store listing on native.
  | 'FILE_NEWER_VERSION'
  // The file was saved by a beanies OLDER than the oldest format this build
  // reads. No button in the app can fix it (unlike the newer case, where updating does) and
  // the opposite sentence: telling someone to update would send them looking for
  // a fix that does not exist. It reached `VERIFY_UNAVAILABLE` before, which is
  // a RETRYABLE warning, i.e. endless retry on a file no retry can open.
  | 'FILE_OLDER_VERSION'
  // THIS BUILD is too old: the OAuth proxy refused it a Drive token (HTTP 426
  // `app_update_required`, stale-file protection R1). Saving to Drive stops; the data on
  // this device stays readable and editable. `updateApp` is the one fix: a reconnect would be
  // refused the same way, so `reconnectAccount` must never be offered for it.
  | 'APP_TOO_OLD';

/**
 * The recovery actions. Every one restores access to the ORIGINAL file.
 *
 * ⚠️ `pickFamilyFileOtherAccount` EXISTS BECAUSE THE CHOOSER BECAME UNREACHABLE HERE.
 * `usePickBeanpodFile.pick` used to default to `forceConsent: true`, which wiped the cached
 * token and so, incidentally, made the user confirm an account on every one of these banners.
 * Flipping that default to the silent path fixed a redirect loop and removed the confirmation
 * with it — and the join card got a "sign in with a different account" link in exchange while
 * these two banners got nothing. The codes that offer `pickFamilyFile` deliberately do not
 * offer `reconnectAccount`, so a family whose pod broke BECAUSE the browser holds the wrong
 * Google session had no control anywhere on the banner that reaches Google's chooser. Pinning
 * the Picker to the cached token's account (drivePicker `setAuthUser`) then sealed that in:
 * the browser's own session can no longer surface the right account either.
 */
export type PodRecoveryAction =
  | 'retry'
  | 'reconnectAccount'
  | 'pickFamilyFile'
  | 'pickFamilyFileOtherAccount'
  | 'switchToCanonical'
  | 'updateApp';

export interface PodAccessEntry extends StructuredErrorEntry {
  recoveries: readonly PodRecoveryAction[];
}

/**
 * Single source of truth. `as const satisfies` makes a missing entry a build
 * error, so adding a code forces a message, a recovery, a severity (the banner
 * tint) and an impact (whether its `pod-access` report pages, through
 * `severityFor('pod-access', impact)`).
 *
 * `impact` is `'degraded'` for every code but `CANONICAL_MISMATCH`: a member
 * writing to a non-canonical pod is live data divergence; the rest (a revoked
 * share, an expired consent, a missing file, an old or new format) are shown to
 * the person with a recovery and do not need a human woken up.
 *
 * NOTE there is deliberately no "create a new file" recovery, and there must
 * never be one. If a future code has no usable recovery, give it `recoveries: []`
 * and let the prose carry the action — the precedent is
 * `FILE_OLDER_VERSION` and `JOIN_ERRORS.NO_UNCLAIMED_MEMBERS`. A button that
 * can't do the thing is worse than a sentence that tells the truth. (A file from
 * a NEWER beanies is the counter-case: `updateApp` can fix it, so it has the button.)
 */
export const POD_ACCESS_ERRORS = {
  OFFLINE: {
    messageKey: 'podAccess.error.offline',
    recoveries: ['retry'],
    severity: 'warning',
    impact: 'degraded',
  },
  PERMISSION_DENIED: {
    messageKey: 'podAccess.error.permissionDenied',
    recoveries: ['retry', 'pickFamilyFile', 'pickFamilyFileOtherAccount'],
    severity: 'critical',
    impact: 'degraded',
  },
  CONSENT_EXPIRED: {
    messageKey: 'podAccess.error.consentExpired',
    recoveries: ['reconnectAccount'],
    severity: 'critical',
    impact: 'degraded',
  },
  FILE_NOT_FOUND: {
    messageKey: 'podAccess.error.fileNotFound',
    recoveries: ['retry', 'pickFamilyFile', 'pickFamilyFileOtherAccount'],
    severity: 'critical',
    impact: 'degraded',
  },
  VERIFY_UNAVAILABLE: {
    messageKey: 'podAccess.error.verifyUnavailable',
    recoveries: ['retry'],
    severity: 'warning',
    impact: 'degraded',
  },
  CANONICAL_MISMATCH: {
    messageKey: 'podAccess.error.canonicalMismatch',
    recoveries: ['switchToCanonical', 'pickFamilyFile', 'pickFamilyFileOtherAccount'],
    severity: 'critical',
    impact: 'data-at-risk',
  },
  NO_HOME: {
    messageKey: 'podAccess.error.noHome',
    recoveries: ['pickFamilyFile', 'pickFamilyFileOtherAccount'],
    severity: 'critical',
    impact: 'degraded',
  },
  FILE_NEWER_VERSION: {
    messageKey: 'podAccess.error.newerVersion',
    recoveries: ['updateApp'],
    severity: 'warning',
    impact: 'degraded',
  },
  FILE_OLDER_VERSION: {
    messageKey: 'podOlderVersion.inline',
    recoveries: [],
    severity: 'warning',
    impact: 'degraded',
  },
  // The `FILE_NEWER_VERSION` shape: one button, `updateApp` (`runAppUpdateAction`, which never
  // rejects and reports its own failures). The banner stays up after a failed update so the
  // action can be retried.
  APP_TOO_OLD: {
    messageKey: 'podAccess.error.appTooOld',
    recoveries: ['updateApp'],
    severity: 'warning',
    impact: 'degraded',
  },
} as const satisfies Record<PodAccessErrorCode, PodAccessEntry>;

/**
 * Which payload kinds this classifier answers for itself, and which fall through
 * to the network/auth arms below.
 *
 * `null` is a deliberate answer, not an omission: a corrupt or too-large file is
 * NOT a version problem, and a stale credential is a `CONSENT_EXPIRED` question
 * the arms below are better placed to answer. Exhaustive over `PayloadErrorKind`,
 * so a seventh kind fails the build rather than silently taking `null`.
 */
const VERSION_CODE_FOR_KIND = {
  'needs-update': 'FILE_NEWER_VERSION',
  'too-old': 'FILE_OLDER_VERSION',
  'credential-stale': null,
  unreadable: null,
  'too-large': null,
  corrupt: null,
} as const satisfies Record<PayloadErrorKind, PodAccessErrorCode | null>;

/**
 * Classify a thrown Drive/auth failure.
 *
 * `driveService.ts` throws `DriveFileNotFoundError` for BOTH 403 and 404, so
 * `.status` — not the class — is the discriminator. Do not switch on `instanceof`
 * for the not-found case.
 *
 * Anything unrecognised lands on `VERIFY_UNAVAILABLE` (a retryable warning)
 * rather than a critical: no arm of the verification mutates anything, so failing
 * closed buys no safety and would only manufacture false pages.
 */
/**
 * ⚠️ DUCK-TYPED, NOT `instanceof`, AND THAT IS THE POINT OF THIS PAIR.
 *
 * `classifyDriveFailure` is called from load and refresh paths all over the app,
 * including components whose tests replace `@/services/google/googleAuth`
 * wholesale. TWENTY-NINE of those factories export no `TokenExpiredError`, so
 * `e instanceof TokenExpiredError` evaluates `instanceof undefined` and dies with
 * "Right-hand side of instanceof is not callable" — thrown from a module the test
 * author never touched, in a test that has nothing to do with auth.
 *
 * That hazard was the stated reason for moving this classification OUT of
 * `syncStore` and into a shared helper. Moving it relocated the hazard rather
 * than removing it. Reading a `name` and a `status` removes it: neither depends
 * on a class identity surviving a mock factory. Same reasoning as
 * `isRemoteBlocker`, which CLAUDE.md records as duck-typed by design.
 */
/**
 * Was this Drive failure a THROTTLE rather than a refusal?
 *
 * Duck-typed on `.reason` for the same reason `driveStatusOf` is duck-typed on
 * `.status`: this module is imported by components whose tests replace the Drive
 * service wholesale, so `instanceof DriveApiError` would answer `false` for a
 * perfectly real error.
 */
export function isDriveThrottle(e: unknown): boolean {
  const reason = (e as { reason?: unknown } | null | undefined)?.reason;
  return typeof reason === 'string' && isGoogleThrottleReason(reason);
}

/**
 * Was this Drive failure a FULL DRIVE (`storageQuotaExceeded`)?
 *
 * Duck-typed on `.status` + `.reason` like `isDriveThrottle`, for the same
 * mock-factory reason. `driveService` raises it as a plain `DriveApiError`, never
 * a `DriveFileNotFoundError`, so a full Drive is not read as a missing file.
 */
export function isDriveStorageFull(e: unknown): boolean {
  if (driveStatusOf(e) !== 403) return false;
  const reason = (e as { reason?: unknown } | null | undefined)?.reason;
  return typeof reason === 'string' && isGoogleStorageQuotaReason(reason);
}

export function driveStatusOf(e: unknown): number | null {
  const status = (e as { status?: unknown } | null | undefined)?.status;
  return typeof status === 'number' ? status : null;
}

export function isTokenExpiredError(e: unknown): boolean {
  const err = e as { name?: unknown; message?: unknown } | null | undefined;
  if (err?.name === 'TokenExpiredError') return true;
  // The MESSAGE contract, not a second rule: `TokenExpiredError`'s own
  // doc-comment declares "the message must contain 'silent refresh failed'" and
  // `syncStore.isAuthTransientSyncError` already classifies on exactly that
  // regex. Accepting it here means a test double that forgets `name` — or the
  // explicit-message variant `googleDriveProvider.read()` throws — still
  // classifies, instead of silently degrading to VERIFY_UNAVAILABLE and sending
  // a token lapse to an endless retry.
  return typeof err?.message === 'string' && /silent refresh failed/i.test(err.message);
}

export function classifyDriveFailure(e: unknown): PodAccessErrorCode {
  // ⚠️ FIRST, above the `navigator.onLine` check. A typed, definite
  // classification must outrank ambient network state, or a connection blip
  // mid-read turns "update beanies" into "you are offline". Read through the
  // base-class member, never an `instanceof` of the subclass.
  // ⚠️ THROUGH `payloadErrorKind`, NOT A SECOND `instanceof` LADDER. Reading
  // `needsAppUpdate` directly was correct until a file from the PAST became its
  // own case: `needsAppUpdate` is false for it, so it fell past this line, past
  // the arms below, and landed on `VERIFY_UNAVAILABLE` — a retryable warning,
  // i.e. endless retry on a file no retry can open. `payloadErrorKind` already
  // answers this question exhaustively, and routing through it means a seventh
  // kind fails the BUILD here instead of taking a silent default.
  if (e instanceof PayloadLoadError) {
    const versionCode = VERSION_CODE_FOR_KIND[payloadErrorKind(e)];
    if (versionCode) return versionCode;
  }
  // ⚠️ ABOVE `navigator.onLine` AND ABOVE `isTokenExpiredError`. The OAuth proxy answered, so
  // "offline" is provably wrong; and the getters throw this as a `TokenExpiredError` (keeping
  // that class's contract), which the token arm below would send to a reconnect the proxy
  // refuses the same way. Message-matched, like the rest of this module's duck typing.
  if (isAppUpdateRequired(e)) return 'APP_TOO_OLD';
  // ⚠️ AN HTTP STATUS OUTRANKS `navigator.onLine`, AND THAT IS A PROOF, NOT A
  // PREFERENCE. Receiving a status means the request REACHED Google and Google
  // answered, so `onLine === false` is provably wrong in this branch. It used to
  // sit below, which mattered most for 401: the browser reporting offline
  // (routinely and wrongly, in Capacitor and Android WebViews) sent a real
  // consent expiry to `OFFLINE`, and every caller that branches on auth — the
  // Drive restore among them — fell through to a generic dead end instead of
  // offering the reconnect that fixes it.
  const status = driveStatusOf(e);
  if (status === 401) return 'CONSENT_EXPIRED';
  // ⚠️ ABOVE the 403 branch, and duck-typed like everything else here. Google
  // answers THROTTLING with 403, so without this a rate limit told a family at
  // `critical` severity that they lacked permission to their own `.beanpod` and
  // offered them `pickFamilyFile`, which can fork the pod. `VERIFY_UNAVAILABLE`
  // is the retryable warning, which is what a self-healing condition deserves.
  // A full Drive shares the arm: it is not a refusal either, and picking another
  // file cannot fix it. It heals when the family frees space, so it is retryable
  // too. (A dedicated pod-access "Drive full" code is a recorded follow-up.)
  if (status === 403 && (isDriveThrottle(e) || isDriveStorageFull(e))) return 'VERIFY_UNAVAILABLE';
  if (status === 403) return 'PERMISSION_DENIED';
  if (status === 404) return 'FILE_NOT_FOUND';

  // `typeof` guard so this module stays importable outside a DOM (worker/SSR/unit).
  //
  // Above `TokenExpiredError` DELIBERATELY, unlike the statuses. That error is
  // thrown when a silent refresh could not complete, and the ordinary reason it
  // could not is that the network was gone — so unlike a status it carries no
  // proof of connectivity, and when we genuinely are offline "you are offline" is
  // both true and the more useful of the two messages.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'OFFLINE';
  if (isTokenExpiredError(e)) return 'CONSENT_EXPIRED';
  return 'VERIFY_UNAVAILABLE'; // 408 timeout, 5xx, unknown — never silent
}

/**
 * A pod-access failure, ready to render.
 *
 * `data` is VIEW STATE, NOT TELEMETRY. `canonicalFileId` is a full Drive file id
 * because `switchToCanonical` needs it to call `rebindPodFile`. Never spread
 * `data` into a `logEvent`/`reportError` context — derive `file_id_tail`
 * explicitly. (`file_id` isn't in `ALLOWED_CONTEXT_KEYS` so the redactor would
 * strip it with a warning, but relying on the stripper is not a policy.)
 */
export interface PodAccessFailure {
  ok: false;
  code: PodAccessErrorCode;
  error?: unknown;
  data?: { canonicalFileId: string; canonicalName: string };
}

export type PodAccessResult = { ok: true } | PodAccessFailure;

/**
 * What started a `syncStore.checkCanonicalPod` run: App init's boot health check,
 * or `verifyPodAccess` (sign-in and banner retries). Rides `detail` on the
 * `canonical-check` event.
 */
export type CanonicalCheckTrigger = 'boot' | 'pod-access';

/**
 * Where a canonical check stopped; rides `action` on the `canonical-check` event.
 * `latched` (already checked this session) is the one outcome never logged.
 */
export type CanonicalCheckOutcome =
  | 'skipped-no-family'
  | 'latched'
  | 'skipped-no-provider'
  | 'skipped-offline'
  | 'superseded'
  | 'absent'
  | 'unavailable'
  | 'found'
  | 'mismatch';

/** Shape of the `getFileMetadata(…, 'capabilities/canEdit,trashed')` response. */
export interface PodFileMetadata {
  /**
   * ⚠️ `capabilities/canEdit` is a NESTED Drive field. The response is
   * `{ capabilities: { canEdit: true }, trashed: false }` — reading a flat
   * `meta.canEdit` yields `undefined` on every healthy file, a silent and
   * universal false positive. The type is shaped to make that mistake impossible.
   */
  capabilities?: { canEdit?: boolean };
  trashed?: boolean;
}

/**
 * Decide whether a successfully-fetched metadata response means "this is a
 * usable home". Returns `null` when everything is fine.
 *
 * Unreadable metadata (neither field present — an unexpected shape, a proxy
 * mangling the response) is `VERIFY_UNAVAILABLE`, not `PERMISSION_DENIED`:
 * we genuinely do not know, and guessing "denied" would page for a parse
 * problem.
 */
export function evaluatePodMetadata(meta: PodFileMetadata | null): PodAccessErrorCode | null {
  if (!meta) return 'VERIFY_UNAVAILABLE';
  if (meta.trashed === true) return 'FILE_NOT_FOUND';
  if (meta.capabilities?.canEdit === false) return 'PERMISSION_DENIED';
  // Require an explicit `true`. Anything else — the field absent, the response a
  // flat `{canEdit}` shape, a proxy having mangled it — means we did not verify
  // writability, and "we didn't check" must never read as "it's fine". Treating
  // undefined as healthy is exactly the silent false positive this whole change
  // exists to eliminate.
  if (meta.capabilities?.canEdit !== true) return 'VERIFY_UNAVAILABLE';
  return null;
}
