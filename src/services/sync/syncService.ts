/**
 * Sync Service — low-level sync engine with storage provider abstraction.
 *
 * V4 architecture: the Automerge document is the source of truth in memory.
 * This service handles reading/writing the encrypted .beanpod V4 envelope
 * to/from the storage provider (local file or Google Drive).
 *
 * The family key (AES-256-GCM) encrypts the payload — no more password-based
 * encryption at the sync layer. The syncStore manages the family key lifecycle.
 */

import { supportsFileSystemAccess, isNative } from './capabilities';
import {
  PayloadLoadError,
  RemoteMergeError,
  CorruptPayloadError,
  isRemoteBlocker,
  type RemoteBlocker,
} from '@/types/sync';
import { PodLineageError } from '@/services/sync/podLineage';
import type { LineageBasis, MergeOutcome } from '@/services/automerge/worker/protocol';
import { getFileHandle, verifyPermission, getProviderConfig } from './fileHandleStore';
import { GoogleDriveProvider } from './providers/googleDriveProvider';
import { parseBeanpodV4, reEncryptEnvelope, openFilePicker, beanpodVersionFor } from './fileSync';
import * as docClient from '@/services/automerge/worker/docClient';
import type { DriveConnection } from '@/types/models';
import type { CachePersistFailureDetail } from '@/services/automerge/worker/protocol';
import { logEvent } from '@/services/telemetry';
import { utf8ByteLength } from '@/utils/encoding';
import { bump as bumpOpenCycle } from '@/services/telemetry/openCycle';
import { getActiveFamilyId, clearUnpushedAtSignOutMarker } from '@/services/indexeddb/database';
import type { StorageProvider, StorageProviderType } from './storageProvider';
import { getAuxStore } from './storageProvider';
import {
  compareMarkers,
  type RemoteBaseline,
  type RemoteMarker,
  type ChangeResult,
  type ChangeStatus,
  encodeBaselinePayload,
  hasUnpushedChanges,
  headsFingerprint,
  decodeHeadsFingerprint,
  decideMergeConfirm,
  readStanding,
  type MergeConfirm,
  type PendingRead,
  type ReadTicket,
  baselineFromMarker,
  baselineFromRow,
  classifyWriteAdvance,
  decideOpenRead,
  describeChange,
  markerOf,
  unknownChange,
  type OpenReadInputs,
} from './remoteBaseline';
import { createChangeGate } from '@/services/telemetry/emitPolicy';
import { isChunkName } from './chunkNames';
import { LocalStorageProvider } from './providers/localProvider';
import { CapacitorFileProvider } from './providers/capacitorFileProvider';
import { DriveApiError } from '@/services/google/driveService';
import { TokenExpiredError } from '@/services/google/googleAuth';
import type { BeanpodFileV4 } from '@/types/syncFileV4';
import { envelopeFingerprint, mergeEnvelopes, withoutPayload } from './envelopeMerge';
import { documentRevocationsFor } from './documentRevocations';
import { cancelRestoreResumes, noteConfirmedWrite, writeStampFor } from './staleFileRepair';
import { noteSavedRevision } from './restorePoints';
import {
  evaluateCleanSkip,
  type CleanSkipDecision,
  type CleanSkipLocal,
  type CleanSkipTrigger,
} from './cleanSkip';
import { logRecoveryKitsExhausted, logRevokedEntriesFiltered } from './revocationLog';
import {
  enqueueOfflineSave,
  enqueueSeqNow,
  hasPendingSave,
  noteSaveLanded,
  setFlushProvider,
  setResaveHandler,
  type ResaveResult,
} from './offlineQueue';
import { classifyTransientFailure, type TransientFailure } from '@/utils/transientFailure';
import { createTrailingSingleFlight } from '@/utils/trailingSingleFlight';
import {
  usePollWhileVisible,
  type PollWhileVisibleHandle,
} from '@/composables/usePollWhileVisible';
import { effectScope } from 'vue';
import { reportError } from '@/utils/errorReporter';
import { isConflictFilename } from '@/utils/beanpodFilename';
import { showToast } from '@/composables/useToast';
import { useTranslationStore } from '@/stores/translationStore';
import { isPodFileName } from '@/constants/beanpodFile';

// Result type for openAndLoadFile
export interface OpenFileResult {
  success: boolean;
  envelope?: BeanpodFileV4;
  needsPassword?: boolean;
  fileHandle?: FileSystemFileHandle;
  provider?: StorageProvider;
  /**
   * The person dismissed the OS picker. NOT a failure: nothing to report, and
   * nothing to show. Without it a cancel is `{ success: false }` with no
   * `payloadError`, indistinguishable from a real failure, and every caller's
   * else-arm shows an error for an ordinary Escape.
   */
  cancelled?: true;
  /**
   * A classified failure the caller can RENDER (`t(payloadError.inlineMessageKey)`),
   * set when the file could be read but not accepted: a version from a newer
   * beanies, a torn file. Callers test this BEFORE the raw `lastError` mirror,
   * which carries a developer-facing string.
   */
  payloadError?: RemoteBlocker;
}

export interface SyncServiceState {
  isInitialized: boolean;
  isConfigured: boolean;
  fileName: string | null;
  isSyncing: boolean;
  lastError: string | null;
  /**
   * A save attempt has ended queued since the last landed save. Set only at `doSave`'s two
   * queued returns; cleared only by a landed save, `reset()` and `disconnect()` (a later
   * failed or aborted attempt leaves it as is).
   *
   * Deliberately NOT derived from `offlineQueue.hasPendingSave()`: that marker is cleared only
   * by a successful flush or `clearQueue()`, and an ordinary save that lands leaves it in place
   * until the next flush trigger, so a marker-driven UI would show "Waiting to Save" after a
   * save had landed. Do not simplify this into the marker without first making a landed save
   * clear the marker (with the `enqueueSeq` guard).
   */
  saveQueued: boolean;
}

// Debounce timer for auto-save
let saveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
const DEBOUNCE_MS = 2000;

// Single-flight save: at most ONE `doSave` in flight, and every caller arriving during it
// shares ONE trailing run that starts after it settles (#127). N concurrent callers used to
// run N full uploads of the same document, splitting a phone's uplink and guaranteeing the
// timeout. `saveFlight.pending()` is "the promise that means a save is running" for every
// reader below (`whenIdle`, the merge-arming guards, `scheduleRaceRemerge`), and it stays
// non-null for the whole of the trailing run so a guard asked from INSIDE that run is told
// the truth. See `trailingSingleFlight.ts` for the two-slot state machine and ADR-032
// (addendum 2026-10-06) for why coalescing REQUESTS respects the full-base invariant.
//
// ⚠️ No re-entrancy: `doSave` and anything it awaits must never await `save()`; the call
// would join the trailing slot, which waits for the very run awaiting it (a deadlock).
// Fire-and-forget paths (`triggerDebouncedSave`, `tryFlush`) are safe because they are not
// awaited inside `doSave`.
const saveFlight = createTrailingSingleFlight<SaveOptions, SaveResult>(
  (opts) => doSave(opts),
  (queued, incoming) => ({
    repairCorruptLocal: queued.repairCorruptLocal || incoming.repairCorruptLocal,
  }),
  (callers) =>
    logEvent({
      level: 'info',
      surface: 'sync-save',
      message: 'concurrent saves coalesced',
      context: { action: 'coalesced', count: callers },
    })
);

// Current storage provider (in-memory for session) and the family it belongs to
/**
 * THE remote-unreadable latch, and it lives HERE because this is the layer that
 * owns the download.
 *
 * Earlier attempts put it in `syncStore` (which cannot see the local-file poll
 * tick) and special-cased `doSave` (which only defended the first save). Both
 * doors lead through `fetchAndMergeRemote`, so one latch at this level closes
 * every one of them:
 *
 *   • `doSave` refuses rather than writing a base over a remote it never read;
 *   • the poll tick stops re-downloading megabytes to fail identically;
 *   • `syncStore` reads it through `isRemoteUnreadable()` instead of keeping a
 *     second copy that had to be cleared from five different places.
 *
 * Cleared by a read that actually merges, and by `resetState`.
 */
let remoteBlocked: RemoteBlocker | null = null;

/**
 * Is the remote pod off limits to this device? See `remoteBlocked`.
 *
 * Two reasons, one latch: the bytes could not be READ (a payload failure), or
 * they must not be MERGED (a lineage mismatch). Both want the same three
 * behaviours — refuse saves, stop the poll, report once — so they share the
 * mechanism rather than each having their own.
 */
export function isRemoteBlocked(): RemoteBlocker | null {
  return remoteBlocked;
}

export function noteRemoteUnreadable(err: PayloadLoadError): void {
  // ⚠️ `keyMayBeWrong` must NOT latch. At the decrypt step a wrong key and a
  // damaged ciphertext are indistinguishable (both are an AES-GCM tag
  // rejection), and the wrong-key half is RECOVERABLE — a peer rotating the
  // family key is routine. Latching it would refuse every save for the session,
  // stop polling, and page Slack, while the re-prompt path that fixes it sits
  // unreachable behind the latch.
  if (!err.latches) {
    // NOT a bare return. This class includes genuine corruption at the decrypt
    // step (a wrong key and damaged bytes are the same observation), so going
    // silent makes "the pod would not decrypt" unmeasurable fleet-wide — a real
    // corruption incident becomes indistinguishable from a key-rotation wave.
    // Only `critical` pages; `warning` still reaches CloudWatch, which is what
    // the goal actually required. Covers `parse` too — a torn read or a pod
    // from a newer build is worth COUNTING, never worth waking someone for.
    reportError({
      surface: 'pod-load-failure',
      message: `Remote pod not readable: Automerge ${err.step}`,
      error: err,
      severity: 'warning',
      context: {
        action: 'remote-decrypt-failed',
        error_code: err.step,
        // `version=<x>` for a newer-than-understood file, so a refusal is
        // distinguishable in CloudWatch from a torn read. In `detail`, never in
        // `message`, so the dedup bucket stays constant.
        ...(err.blockDetail ? { detail: err.blockDetail } : {}),
      },
    });
    return;
  }
  // Reported ONCE PER CLASS, not once per latch. `setLocalChangeHandler` wires a
  // debounced save to every keystroke-level mutation, so a per-attempt critical
  // (which forces an immediate flush) paged roughly once a minute. But keying it
  // on "was the latch empty" let a too-large failure — which deliberately does
  // not report, `docClient` owns that class — consume the flag and silence the
  // corrupt report for the whole session, which is the one that matters.
  const throttleKey = `${err.name}:${err.step}`;
  const alreadyReported = reportedBlockClasses.has(throttleKey);
  remoteBlocked = err;
  if (!alreadyReported && !err.deviceCannotOpen) {
    reportedBlockClasses.add(throttleKey);
    reportError({
      surface: 'pod-load-failure',
      message: `Remote pod unreadable: Automerge ${err.step}`,
      error: err,
      severity: 'critical',
      context: {
        action: 'remote-unreadable',
        error_code: err.step,
        perf_doc_bytes: err.payloadBytes ?? undefined,
      },
    });
  }
}

/**
 * The marker `load()` sampled BEFORE its download (C13), held HERE and only here
 * until the caller confirms the merge (requirement 17). It never touches
 * `remoteBaseline` early: stamping it there before the merge let a debounced
 * save that fired mid-download answer `unchanged`, skip its own read, and upload
 * a stale document without the worker's lineage guard running (2026-11-12). A
 * save in that window now compares against the PREVIOUS baseline and reads for
 * itself. `null` means no open read is outstanding.
 *
 * This is the NEWEST outstanding read; `openReads` holds every one. Reads can
 * overlap (the poll guards on `isReloading`/`isCheckingFile`, a background or
 * Refresh read on `isBackgroundSyncing`), so each read is its own handle and
 * a confirm or rollback acts only on the read it names (`readStanding`).
 */
let pendingMarker: PendingRead | null = null;
const openReads = new Set<PendingRead>();

/**
 * Mark a read settled and forget it. When it was the newest, the slot passes to the newest read
 * STILL OPEN (`openReads` keeps registration order), never to null while one is: a newer read
 * that failed must not leave an older one that then merges judged `superseded` by a read that no
 * longer exists (nothing committed, the baseline left null, a whole re-download on the next
 * poll). Committing that older read's OWN pre-read marker is sound: it predates its download,
 * so any later remote change still compares `changed`. An older read still never commits while
 * a newer one is outstanding, since the slot only ever moves to the newest open read.
 */
function settleRead(read: PendingRead): void {
  read.settled = true;
  openReads.delete(read);
  if (pendingMarker !== read) return;
  let newest: PendingRead | null = null;
  for (const open of openReads) newest = open;
  pendingMarker = newest;
}

/** A reset, provider change or unbind: no read in flight may touch the next baseline. */
function discardOpenReads(): void {
  for (const read of openReads) read.settled = true;
  openReads.clear();
  pendingMarker = null;
}

/**
 * Bumped by EVERY `commitRemoteBaseline` (both arms, writes and merges alike), so
 * a confirm can tell that something newer than its marker was committed while it
 * downloaded. Monotonic for the process; never reset.
 */
let baselineCommitSeq = 0;

/**
 * The caller merged the text `load()` returned for `read` (its ticket): learn
 * that read's marker and commit the baseline, unless a newer commit landed
 * meanwhile or a newer read is outstanding (then commit nothing; the baseline
 * stays older than the document, so the next probe reads again). Called
 * straight after the merge, so a later throw cannot roll back what did merge.
 *
 * `envelopeFp` is the fingerprint of the envelope DRIVE holds, as just merged
 * (`envelopeFingerprintOrNull` of the parsed remote, taken before the merge
 * RPC). Pass null only when it cannot be vouched for; null turns the clean skip
 * on tab hide off until a later commit records one.
 */
export function confirmRemoteMerged(
  read: PendingRead | null,
  driveHeads: readonly string[] | null,
  envelopeFp: string | null
): void {
  const standing = readStanding(read, pendingMarker);
  // Only the newest outstanding read decides; any other confirm is a no-op.
  const decision: MergeConfirm =
    standing === 'superseded'
      ? { kind: 'superseded' }
      : decideMergeConfirm(standing === 'own' ? read : null, baselineCommitSeq);
  if (read) settleRead(read);
  clearRemoteUnreadable();
  if (decision.kind === 'superseded' || decision.kind === 'no-read') {
    const context = { action: `confirm-${decision.kind}` };
    logEvent({ level: 'info', surface: 'sync-load', message: 'merge confirm skipped', context });
    return;
  }
  // A failed probe gives no revision to vouch for: null it, as `load()` used to.
  if (decision.kind === 'learn') learnRemoteMarker(decision.marker);
  else remoteBaseline = null;
  commitRemoteBaseline(driveHeads, envelopeFp);
}

/**
 * The caller could NOT merge what `load()` returned. Drop the baseline so the
 * next change check reads again instead of skipping — the safe direction, and
 * the one thing standing between an unreadable remote and a save that
 * overwrites it. Keyed on the caller's own outstanding read (even one whose
 * probe failed), which is when `load()` used to null the baseline itself. A
 * settled read (confirmed, rolled back, or discarded by a reset) is a no-op; a
 * superseded one still nulls the baseline but leaves the newer read pending.
 */
export function rollbackRemoteMarker(read: PendingRead | null): void {
  if (readStanding(read, pendingMarker) === 'settled' || !read) return;
  settleRead(read);
  remoteBaseline = null;
}

/** Which (class, step) pairs have already been reported for the current latch. */
const reportedBlockClasses = new Set<string>();

/**
 * A USER asked again — clear the breaker so one attempt can run.
 *
 * Without this the latch is write-only: both automatic clear sites now sit
 * BEHIND the head guards that consult it, so a `PayloadTooLargeError` — the
 * class most likely to be transient, a WASM allocation that failed because
 * another tab spiked memory and would succeed a minute later — permanently
 * disabled reads, saves and polling for the session, with no exit but sign-out.
 *
 * Deliberately only reachable from an explicit user action (manual Refresh,
 * Grant permission, a login retry, a file rebind), never from a timer: one
 * attempt per tap is the half-open state a circuit breaker needs, and an
 * automatic re-arm is the download storm the latch exists to stop.
 */
export function retryAfterRemoteBlock(): void {
  clearRemoteUnreadable();
}

/**
 * A LINEAGE mismatch latches the same breaker, for the same three reasons: the
 * remote must not be merged, retrying cannot change that, and the user needs to
 * be told once rather than every ten seconds.
 *
 * Reported at `warning`, not `critical`, for every verdict except `conflict`:
 * an `adopt-remote` block is the expected, recoverable outcome of a compaction
 * reaching a device with unsaved work, and paging a human for it would train
 * the alert to be ignored. A `conflict` genuinely needs someone to look.
 */
export function noteLineageBlocked(err: PodLineageError): void {
  const throttleKey = `PodLineageError:${err.verdict}`;
  const alreadyReported = reportedBlockClasses.has(throttleKey);
  remoteBlocked = err;
  if (alreadyReported) return;
  reportedBlockClasses.add(throttleKey);
  reportError({
    surface: 'pod-lineage',
    message: `Pod lineage blocked: ${err.verdict}`,
    error: err,
    severity: err.verdict === 'conflict' ? 'critical' : 'warning',
    context: { action: 'blocked', error_code: err.verdict },
  });
}

/**
 * A MERGE refusal latches the same breaker: the remote was read but could not
 * be combined, retrying will not change that, and the save path must refuse.
 *
 * Pages only for an actor collision (`duplicate seq`), which is an invariant
 * violation in the actor plumbing and needs a human; any other refusal is
 * reported at `error` so its RATE is measurable without training the alert to
 * be ignored by a wedged worker on a low-memory tablet.
 */
export function noteMergeFailed(err: RemoteMergeError): void {
  const throttleKey = `RemoteMergeError:${err.isActorCollision ? 'actor' : 'other'}`;
  const alreadyReported = reportedBlockClasses.has(throttleKey);
  // ⚠️ ONLY A GENUINE REFUSAL LATCHES. This class wraps everything that throws
  // after the remote was read — including a 120s worker RPC timeout and a
  // worker crash. Latching those stopped background sync for the whole session
  // behind "close your other tabs and contact support", with nothing to re-arm
  // it. The save still refuses either way; that is `doSave`'s job, not the
  // breaker's.
  if (err.latches) remoteBlocked = err;
  if (alreadyReported) return;
  reportedBlockClasses.add(throttleKey);
  reportError({
    surface: 'pod-merge',
    message: err.isActorCollision
      ? 'Remote pod merge refused: two realms share one actor'
      : 'Remote pod merge refused',
    error: err.cause instanceof Error ? err.cause : err,
    severity: err.isActorCollision ? 'critical' : 'error',
    context: { action: 'blocked', error_code: err.blockCode },
  });
}

/**
 * Arm the breaker for ANY blocker, dispatching to the class that owns the
 * policy (only `noteRemoteUnreadable` knows `keyMayBeWrong` must not latch;
 * only `noteMergeFailed` knows an actor collision pages).
 *
 * ONE dispatcher, because the three-way `instanceof` chain was already written
 * twice and a fourth blocker would have to find both copies.
 */
export function noteRemoteBlocked(err: RemoteBlocker): void {
  if (err instanceof PodLineageError) noteLineageBlocked(err);
  else if (err instanceof RemoteMergeError) noteMergeFailed(err);
  else if (err instanceof PayloadLoadError) noteRemoteUnreadable(err);
  else {
    // ⚠️ NO SILENT NO-OP. `isRemoteBlocker` admits anything that answers the
    // interface — that is the whole promise of using a member instead of an
    // `instanceof`, and `blockerDispatch.test.ts` asserts a duck-typed class
    // passes it. Without this arm, such an error refused every save (the gates
    // admit it) while arming NOTHING: no latch, no bar, no report, and the
    // 10s poller kept re-downloading. The generic path is the honest default.
    if (err.latches) remoteBlocked = err;
    const throttleKey = `${err.name}:${err.blockCode}`;
    if (reportedBlockClasses.has(throttleKey)) return;
    reportedBlockClasses.add(throttleKey);
    reportError({
      surface: 'pod-load-failure',
      message: `Remote pod blocked: ${err.name}`,
      error: err,
      severity: 'error',
      context: { action: 'blocked', error_code: err.blockCode },
    });
  }
}

function clearRemoteUnreadable(): void {
  remoteBlocked = null;
  reportedBlockClasses.clear();
}

let currentProvider: StorageProvider | null = null;
let currentProviderFamilyId: string | null = null;

// Family key + envelope — set by syncStore after unlock
let currentFamilyKey: CryptoKey | null = null;
let currentEnvelope: BeanpodFileV4 | null = null;
let noKeyWarnedOnce = false;

/**
 * A save was asked for while no family key was installed (audit C12). The intent is real
 * (an edit before unlock, a cold-start autosave), and dropping it on the floor meant the
 * edit waited for some unrelated later change to reach the file. `setFamilyKey` re-arms it.
 */
let saveDeferred = false;

function noteSaveDeferredNoKey(where: 'save' | 'autosave' | 'save-now' | 'flush'): void {
  if (saveDeferred) return;
  saveDeferred = true;
  logEvent({
    level: 'info',
    surface: 'sync-save',
    message: 'save deferred until a family key is installed',
    context: { action: 'save-deferred-no-key', detail: where },
  });
}

/**
 * Save holds (audit C3). While any hold is live no save may run: a cross-family decrypt
 * installs the NEW family's key and document in the worker while the OLD family's provider
 * is still bound, and a debounced save landing in that window would write one household's
 * document into the other's file. A save asked for during a hold is remembered and re-armed
 * when the last hold releases (by then provider and envelope agree again). Tokens, not a
 * counter, so `reset()` can drop every hold without a late release going negative.
 */
const saveHolds = new Set<symbol>();
let heldSaveIntent = false;
/**
 * Round 3: bumped by `advanceHoldEpoch`, in the step right BEFORE the worker's key is swapped
 * (not when the hold is taken). `doSave` and the remote merge capture it at entry and re-check
 * it after every await, so work that STRADDLES the swap aborts instead of exporting or merging
 * whatever the worker then holds, while a save that began under the old family and finishes
 * before the swap completes under that family.
 */
let holdEpoch = 0;
/** From a key swap taken under a hold until the last hold releases: no new merge may start. */
let keySwappedUnderHold = false;
/** Round 3: pre-save / poll merges in flight, so `whenIdle` can wait for them too. */
const remoteMergesInFlight = new Set<Promise<unknown>>();
/** Round 3: how long `whenIdle` waits before giving up (the epoch still aborts a straggler). */
const WHEN_IDLE_TIMEOUT_MS = 15_000;

/**
 * Hold every save until the returned release runs. Cancels (and remembers) an armed
 * debounced save. Release is idempotent.
 */
export function holdSaves(reason: string): () => void {
  const token = Symbol(reason);
  saveHolds.add(token);
  if (cancelPendingSave()) heldSaveIntent = true;
  logEvent({
    level: 'info',
    surface: 'sync-save',
    message: 'saves held',
    context: { action: 'saves-held', detail: reason },
  });
  return () => {
    if (!saveHolds.delete(token)) return;
    if (saveHolds.size > 0) return;
    keySwappedUnderHold = false;
    if (!heldSaveIntent) return;
    heldSaveIntent = false;
    triggerDebouncedSave();
  };
}

/**
 * Mark the worker key swap (round 3). The cross-family decrypt calls it AFTER `whenIdle` and
 * immediately before posting the other family's key, so anything still running under the old
 * family aborts at its next await (a save's intent is re-armed by `release`).
 */
export function advanceHoldEpoch(): void {
  holdEpoch++;
  if (saveHolds.size > 0) keySwappedUnderHold = true;
}

/**
 * Resolve once no save and no remote merge is running (round 3). The cross-family decrypt calls
 * it AFTER taking its hold and BEFORE posting the other family's key to the worker, so nothing
 * started under the old family can reach the worker after the swap. Bounded: a wedged write
 * cannot hold a sign-in hostage, and the hold epoch makes any straggler abort at its next
 * await. Never throws; the outcome is logged on both arms so a rate is measurable.
 */
export async function whenIdle(): Promise<void> {
  const work = [saveFlight.pending(), ...remoteMergesInFlight].filter(
    Boolean
  ) as Promise<unknown>[];
  if (work.length === 0) return;
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settled = await Promise.race([
    Promise.allSettled(work).then(() => true),
    new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), WHEN_IDLE_TIMEOUT_MS);
    }),
  ]);
  if (timer) clearTimeout(timer);
  logEvent({
    level: settled ? 'info' : 'warn',
    surface: 'sync-save',
    message: settled ? 'in-flight sync work settled' : 'in-flight sync work did not settle in time',
    context: {
      action: 'await-idle',
      error_code: settled ? 'ok' : 'timeout',
      count: work.length,
      detail: `ms=${Date.now() - start}`,
    },
  });
}

/** A typed refusal from the save path. The message reaches `lastError`; `code` is for logs. */
export type SaveRefusalCode = 'family-mismatch';
export class SaveRefusedError extends Error {
  readonly code: SaveRefusalCode;
  constructor(code: SaveRefusalCode, message: string) {
    super(message);
    // Literal: the prod build minifies class names.
    this.name = 'SaveRefusedError';
    this.code = code;
  }
}
/**
 * The last `version=…,seq=…` this device wrote, so `pod-version` is emitted on
 * TRANSITION only. A family saves constantly; a per-save event would be a large
 * fraction of the firehose carrying one constant. On transition it answers the
 * two questions that matter: when did this family become 5.0, and is any device
 * writing `version=4.0` while a `seq` is present, which `beanpodVersionFor`
 * makes impossible and which is therefore the alarm for a `lineage` dropped
 * across the worker boundary.
 */
let lastVersionDetail: string | null = null;

// Open-guard baseline (#61): the in-memory marker for the current file. Collapses
// the old `lastKnownFileTimestamp` into ONE object (C9): `revision` (namespaced,
// the authoritative change basis), `modifiedTime` (the fallback basis for
// providers with no revision), and `checkedAt` (the trust clock — seeded from the
// persisted row on open, so the 1-hour bound survives a reload). `reset()` nulls
// it. Only `revision` + `checkedAt` are ever persisted (via the worker).
let remoteBaseline: RemoteBaseline | null = null;

// Change-probe degradation tracking (see `remoteChanged`). The 10s poll
// (`syncStore.FILE_POLL_INTERVAL`) re-probes 6x/min, so a token that dies while
// a tab sits open would otherwise emit one identical warn PER TICK — hundreds a
// day for a single family, and past the 50/surface/min client rate limit, which
// silently truncates them and makes the true failure count unknowable. We log
// the TRANSITION instead, and carry the attempt count on recovery.
//
// This is the SOLE firehose trace of a poll that cannot authorize Drive: the
// read-freshness work that also logged it from `reloadIfFileChanged`
// (`sync-read-freshness` / `poll-auth-stale`) was rolled back on 2026-08-24, and
// that path now returns silently on any non-'changed' result. Do not thin this
// pair further without replacing the coverage somewhere.
let probeFailureReason: string | null = null;
let probeFailureCount = 0;
// UTF-8 byte length of the last .beanpod string we persisted or loaded. Used as
// a coarse (KB-rounded, client-side) usage signal in the family registry. Not
// content — the string is an encrypted envelope. Populated by recordPersistedBytes().
let lastPersistedBytes: number | null = null;

// Change-log chunk transport (ADR-032 Plan B) was RETIRED 2026-07-15 — the
// compacted base is authoritative on every save (see the compaction-primary pivot,
// docs/plans/2026-07-15-compaction-primary-retire-change-chunks.md). Residue of old
// `changes/` chunk files is cleaned up best-effort once per session (see doPull).
// `residueCleanedFamilies` gates that to one attempt per family per session.
// NOTE: never cleared on family-switch/sign-out — "once per session" must survive a
// family switch, or every switch re-triggers a Drive-list storm.
const residueCleanedFamilies = new Set<string>();

/**
 * Best-effort one-time cleanup of retired change-log chunk residue
 * (`changes/*.beanchanges`) from a family's Drive folder. Fired detached from the
 * first read of a session, once per family, UNGATED by the docWorker flag (residue
 * exists regardless of the kill-switch). Never blocks or fails a save/load — a Drive
 * error is swallowed + logged. TEMPORARY: remove with `chunkNames.ts` once the
 * `chunk-residue-cleanup` `deleted` breadcrumb has drained fleet-wide.
 */
async function cleanupChunkResidueOnce(): Promise<void> {
  const familyId = getActiveFamilyId();
  const provider = currentProvider;
  if (!familyId || !provider) return;
  if (residueCleanedFamilies.has(familyId)) return;
  residueCleanedFamilies.add(familyId); // claim the slot SYNCHRONOUSLY (pre-await)
  const aux = getAuxStore(provider); // capture the handle SYNCHRONOUSLY (pre-await)
  if (!aux) return;
  try {
    const chunks = (await aux.list()).filter(isChunkName);
    if (chunks.length === 0) {
      logEvent({
        level: 'info',
        surface: 'chunk-residue-cleanup',
        message: 'no chunk residue to clean',
        context: { action: 'skipped' },
      });
      return;
    }
    for (const name of chunks) await aux.delete(name);
    logEvent({
      level: 'info',
      surface: 'chunk-residue-cleanup',
      message: `deleted ${chunks.length} retired chunk file(s)`,
      context: { action: 'deleted' },
    });
  } catch (e) {
    // Non-fatal: the base is authoritative; residue is inert and retried next session.
    console.warn(
      '[syncService] chunk-residue cleanup failed (non-fatal; base is authoritative; residue retried next session):',
      e
    );
    logEvent({
      level: 'info',
      surface: 'chunk-residue-cleanup',
      message: 'chunk residue cleanup failed',
      context: { action: 'failed', error_code: e instanceof Error ? e.name : 'unknown' },
    });
  }
}

// Poll-while-visible watcher for providers that opt in via
// supportsLocalPolling(). Lifecycle is tied to the active provider — started
// when a polling-capable provider becomes active, stopped when it's swapped
// out or cleared. Implementation lives in `startPollingIfApplicable` /
// `stopPolling` below; the effectScope is detached because syncService is
// a plain module, not a Vue component.
let pollScope: ReturnType<typeof effectScope> | null = null;
let pollHandle: PollWhileVisibleHandle | null = null;
const LOCAL_FILE_POLL_MS = 15_000;

function stopPolling(): void {
  if (pollHandle) {
    pollHandle.stop();
    pollHandle = null;
  }
  if (pollScope) {
    pollScope.stop();
    pollScope = null;
  }
}

/**
 * If the just-set provider opts into polling (via supportsLocalPolling()),
 * spin up a `usePollWhileVisible` watcher tied to it. Each tick calls
 * `fetchAndMergeRemote()`, which is a no-op when nothing has changed —
 * the per-tick cost is one OS-metadata read (FSA `getLastModified`).
 *
 * Re-entrant safe: stops any existing watcher first, so callers don't
 * have to coordinate.
 */
function startPollingIfApplicable(provider: StorageProvider | null): void {
  stopPolling();
  if (!provider?.supportsLocalPolling?.()) return;
  // One-time: if the file the user just opened looks like a cloud-storage
  // conflict copy (Dropbox / OneDrive / Drive desktop / iCloud), surface it
  // as a toast so they understand why merging behaviour might be unusual.
  // Wrapped in try/catch — the poll watcher's lifecycle takes priority over
  // a cosmetic notification.
  try {
    notifyIfConflictFile(provider);
  } catch (e) {
    console.warn('[syncService] conflict-filename notify threw', e);
  }
  pollScope = effectScope(true);
  pollScope.run(() => {
    pollHandle = usePollWhileVisible(
      async () => {
        // A remote this device cannot read will not become readable on the next
        // tick, and each attempt re-reads the whole multi-megabyte file to fail
        // identically. This is the LOCAL-FILE cohort's door into that loop —
        // `syncStore`'s latch cannot see it, because this layer owns the
        // download and the store never runs.
        if (remoteBlocked) return;
        try {
          await fetchAndMergeRemote();
        } catch (e) {
          // fetchAndMergeRemote can throw on decrypt failures, parse errors,
          // permission revoked mid-poll, etc. The poll loop must keep running
          // (transient errors recover on the next tick) but the failure must
          // not be silent.
          console.warn('[syncService] poll-tick fetchAndMergeRemote threw', e);
          // A payload failure is already latched + reported once by
          // `noteRemoteUnreadable`; a second `warning` here would file it as a
          // poll hiccup on a surface no pod-load filter reads.
          // Already latched + reported once by the note* functions; a second
          // `warning` here files it as a poll hiccup on a surface no pod-load
          // filter reads. `isRemoteBlocker`, not `instanceof PayloadLoadError`:
          // a lineage or merge block is just as much "already handled".
          if (isRemoteBlocker(e)) return;
          reportError({
            surface: 'local-file-polling',
            message: 'poll-tick merge threw',
            error: e,
            severity: 'warning',
            context: { action: 'poll' },
          });
        }
      },
      LOCAL_FILE_POLL_MS,
      { fireImmediatelyOnVisible: true, surface: 'local-file-polling' }
    );
  });
}

function notifyIfConflictFile(provider: StorageProvider): void {
  const verdict = isConflictFilename(provider.getDisplayName());
  if (!verdict.isConflict) return;
  const tStore = useTranslationStore();
  showToast('warning', tStore.t('storage.localFileConflictDetected'), provider.getDisplayName(), {
    surface: 'local-file-conflict-detected',
  });
}

// When true, mergeDoc → schedulePersist → triggerDebouncedSave is suppressed
// (we're already inside doSave, so scheduling another save would be redundant)
const suppressAutoSave = false;

// Callbacks for state changes
type StateCallback = (state: SyncServiceState) => void;
const stateCallbacks: StateCallback[] = [];

// Callbacks for save completion (timestamp updates)
type SaveCompleteCallback = (timestamp: string) => void;
const saveCompleteCallbacks: SaveCompleteCallback[] = [];

// --- Save failure tracking ---
export type SaveFailureLevel = 'none' | 'warning' | 'critical';
type SaveFailureCallback = (level: SaveFailureLevel, error: string | null) => void;
const saveFailureCallbacks: SaveFailureCallback[] = [];

// Per-attempt save notification (drives the sidebar SaveStatusIndicator).
// Fires on EVERY save outcome carrying the fresh `consecutiveFailures` count.
// Deliberately SEPARATE from `onStateChange`: doSave() calls
// updateState({ isSyncing: false }) — which fires onStateChange — BEFORE
// recordSaveSuccess/recordSaveFailure mutate the count, so an onStateChange
// subscriber would read the *previous* count. This channel fires from inside
// recordSaveSuccess/recordSaveFailure with the updated value. Do NOT consolidate
// it into onStateChange or the count goes stale (off-by-one).
type SaveAttemptCallback = (consecutiveFailures: number) => void;
const saveAttemptCallbacks: SaveAttemptCallback[] = [];

let consecutiveFailures = 0;
let lastSaveError: string | null = null;
// The thrown value behind `lastSaveError`, kept so a subscriber can classify the failure that is
// current when it asks (the transition callback only names the one that crossed the threshold).
let lastSaveCause: unknown = null;
/**
 * Why a `doSave` did not land, in the classes a person can act on: `auth` (Google disconnected
 * or consent expired, in the read OR the write phase), `transient` (offline, slow or a Google
 * blip; the intent was queued), `no-provider` (no storage provider installed, e.g. Drive could
 * not restore after a disconnect), `deferred` (a save hold, or the provider/family changed
 * under the save; the intent is re-armed, nothing was lost) and `error` (anything else).
 *
 * ⚠️ NOT `lastSaveCause`. A queued save returns `false` WITHOUT `recordSaveFailure`, so the
 * twin is null or stale exactly when the save did not land for a transient reason.
 *
 * ⚠️ RETURNED WITH THE RESULT (`SaveResult`), NEVER READ FROM MODULE STATE. `save()` is a
 * trailing single flight, so a follower starts the moment the awaited save settles; a module
 * variable published "at the end" was one microtask from being blanked before the awaiter read
 * it. `pendingOutcome` below is written by `doSaveRun`'s terminals during ONE run (runs never
 * overlap) and read by `doSave` into that run's own result before it returns.
 */
export type SaveOutcome = 'auth' | 'transient' | 'error' | 'no-provider' | 'deferred';
export interface SaveResult {
  saved: boolean;
  /** Null when saved, or when there was simply nothing to save (no key / envelope). */
  outcome: SaveOutcome | null;
}
let pendingOutcome: SaveOutcome | null = null;
let saveFailureLevel: SaveFailureLevel = 'none';

function updateSaveFailureLevel(): void {
  const prev = saveFailureLevel;
  if (consecutiveFailures === 0) {
    saveFailureLevel = 'none';
  } else if (consecutiveFailures < 3) {
    saveFailureLevel = 'warning';
  } else {
    saveFailureLevel = 'critical';
  }
  if (saveFailureLevel !== prev) {
    saveFailureCallbacks.forEach((cb) => cb(saveFailureLevel, lastSaveError));
  }
}

/**
 * Notify per-attempt subscribers of the current consecutive-failure count.
 * Each subscriber is dispatched inside try/catch so a throwing consumer can
 * never break the save path (unlike the older `saveFailureCallbacks.forEach`).
 */
function notifySaveAttempt(): void {
  saveAttemptCallbacks.forEach((cb) => {
    try {
      cb(consecutiveFailures);
    } catch (err) {
      console.error('[syncService] save-attempt subscriber threw', err);
    }
  });
}

function recordSaveSuccess(): void {
  consecutiveFailures = 0;
  lastSaveError = null;
  lastSaveCause = null;
  updateSaveFailureLevel();
  notifySaveAttempt();
}

function recordSaveFailure(error: string, cause?: unknown): void {
  consecutiveFailures++;
  lastSaveError = error;
  lastSaveCause = cause ?? null;
  updateSaveFailureLevel();
  notifySaveAttempt();
}

/** Get the current save failure level. */
export function getSaveFailureLevel(): SaveFailureLevel {
  return saveFailureLevel;
}

/** Get the last save error message. */
export function getLastSaveError(): string | null {
  return lastSaveError;
}

/** Get the thrown value behind the last save failure (null after a success or reset). */
export function getLastSaveCause(): unknown {
  return lastSaveCause;
}

/**
 * The `error_code` a failed save is classified by: the remote blocker's code, else the error's
 * class name. Shared by the `sync-save` event and the store's banner telemetry.
 */
export function saveErrorCode(e: unknown): string {
  return isRemoteBlocker(e) ? e.blockCode : e instanceof Error ? e.name : 'unknown';
}

/** Reset save failure state (call after successful reconnect). */
export function resetSaveFailures(): void {
  consecutiveFailures = 0;
  lastSaveError = null;
  lastSaveCause = null;
  updateSaveFailureLevel();
  notifySaveAttempt();
}

/** Current consecutive save-failure count (0 = last attempt succeeded). */
export function getConsecutiveSaveFailures(): number {
  return consecutiveFailures;
}

/**
 * Subscribe to per-save-attempt outcomes. The callback receives the fresh
 * consecutive-failure count on every success/failure. Returns an unsubscribe fn.
 */
export function onSaveAttempt(callback: SaveAttemptCallback): () => void {
  saveAttemptCallbacks.push(callback);
  return () => {
    const index = saveAttemptCallbacks.indexOf(callback);
    if (index > -1) saveAttemptCallbacks.splice(index, 1);
  };
}

/** Subscribe to save failure level changes. Returns unsubscribe function. */
export function onSaveFailureChange(callback: SaveFailureCallback): () => void {
  saveFailureCallbacks.push(callback);
  return () => {
    const index = saveFailureCallbacks.indexOf(callback);
    if (index > -1) saveFailureCallbacks.splice(index, 1);
  };
}

// --- Cache persistence failure tracking ---
let cachePersistFailed = false;
/** `detail` names which write failed and why (null on recovery / reset), so the
 * UI can say "close your other tabs" instead of hedging (#100). */
type CacheFailureCallback = (failed: boolean, detail: CachePersistFailureDetail | null) => void;
const cacheFailureCallbacks: CacheFailureCallback[] = [];

/** The cause the UI currently shows; compared so a new cause re-notifies subscribers. */
let lastFailureDetail: CachePersistFailureDetail | null = null;
const sameDetail = (a: CachePersistFailureDetail, b: CachePersistFailureDetail | null): boolean =>
  !!b && a.kind === b.kind && a.errorName === b.errorName;

function setCachePersistFailed(
  failed: boolean,
  detail?: CachePersistFailureDetail,
  opts?: { silent?: boolean }
): void {
  if (failed && cachePersistFailed && detail && !sameDetail(detail, lastFailureDetail)) {
    // Still failing, but for a DIFFERENT reason (#100): the banner's advice depends on
    // the cause, so subscribers hear it. Not a new episode, so not a second failure
    // report; an info event keeps what the person was shown traceable in CloudWatch.
    lastFailureDetail = detail;
    cacheFailureCallbacks.forEach((cb) => cb(true, detail));
    if (!opts?.silent) {
      logEvent({
        level: 'info',
        surface: 'cache-persist',
        message: 'cache-persist cause changed',
        context: { cache_persist_kind: detail.kind, cache_persist_error: detail.errorName },
      });
    }
    return;
  }
  if (cachePersistFailed !== failed) {
    cachePersistFailed = failed;
    lastFailureDetail = failed ? (detail ?? null) : null;
    cacheFailureCallbacks.forEach((cb) => cb(failed, lastFailureDetail));
    // Telemetry is edge-triggered (once per episode/recovery) and covers both the
    // worker + inline paths at this one site. `silent` lets a lifecycle reset() clear
    // the banner WITHOUT firehosing a false "recovered" event for an abandoned episode.
    if (!opts?.silent) emitCachePersistTelemetry(failed, detail);
  }
}

/** Single home for the cache-persist telemetry policy. Reached only on an edge
 * transition (see the `!==` guard above), so it fires once per real episode/recovery.
 * `reportError({severity:'warning'})` mirrors into the CloudWatch firehose at `warn`
 * with NO Slack page (errorReporter.ts) — that IS the failure event, so we do NOT add
 * a second logEvent for it. The recovery is an `info` event, so it uses logEvent.
 * family_id / web_storage / provider_type / browser ride along automatically via
 * enrichAndRedact. See docs/plans/2026-07-13-cache-persist-durability-signal.md. */
function emitCachePersistTelemetry(failed: boolean, detail?: CachePersistFailureDetail): void {
  if (failed) {
    reportError({
      surface: 'cache-persist',
      message: 'Local durability cache write failed (persistent)',
      severity: 'warning',
      context: { cache_persist_kind: detail?.kind, cache_persist_error: detail?.errorName },
    });
  } else {
    logEvent({ level: 'info', surface: 'cache-persist', message: 'cache-persist recovered' });
  }
}

export function isCachePersistFailed(): boolean {
  return cachePersistFailed;
}

export function onCacheFailureChange(callback: CacheFailureCallback): () => void {
  cacheFailureCallbacks.push(callback);
  return () => {
    const idx = cacheFailureCallbacks.indexOf(callback);
    if (idx > -1) cacheFailureCallbacks.splice(idx, 1);
  };
}

// Current state
let state: SyncServiceState = {
  isInitialized: false,
  isConfigured: false,
  fileName: null,
  isSyncing: false,
  lastError: null,
  saveQueued: false,
};

function updateState(updates: Partial<SyncServiceState>): void {
  state = { ...state, ...updates };
  stateCallbacks.forEach((cb) => cb(state));
}

/**
 * Subscribe to state changes
 */
export function onStateChange(callback: StateCallback): () => void {
  stateCallbacks.push(callback);
  return () => {
    const index = stateCallbacks.indexOf(callback);
    if (index > -1) {
      stateCallbacks.splice(index, 1);
    }
  };
}

/**
 * Get current sync service state
 */
export function getState(): SyncServiceState {
  return { ...state };
}

/**
 * Record the byte size of a .beanpod envelope we just persisted or loaded. Single write
 * path for `lastPersistedBytes`; callers measure with `utf8ByteLength` so every one records
 * the same (true on-disk) unit, and a caller that already measured it passes that number.
 */
export function recordPersistedBytes(bytes: number): void {
  lastPersistedBytes = bytes;
}

/**
 * The byte size of the most recently persisted-or-loaded .beanpod, or null if
 * nothing has been persisted/loaded this session. Read-only companion to
 * `recordPersistedBytes` — consumed by the registry write to report an
 * approximate data-volume usage signal.
 */
export function getLastPersistedBytes(): number | null {
  return lastPersistedBytes;
}

/**
 * Register a callback invoked after every successful save with the file's timestamp.
 */
export function onSaveComplete(callback: SaveCompleteCallback): () => void {
  saveCompleteCallbacks.push(callback);
  return () => {
    const index = saveCompleteCallbacks.indexOf(callback);
    if (index > -1) saveCompleteCallbacks.splice(index, 1);
  };
}

/**
 * Get the current storage provider type, or null if none configured
 */
export function getProviderType(): StorageProviderType | null {
  return currentProvider?.type ?? null;
}

/**
 * Get the current storage provider
 */
export function getProvider(): StorageProvider | null {
  return currentProvider;
}

/**
 * The family id the current provider was installed for, or `null` when no
 * provider is set. Lets callers distinguish "a provider is set for THIS family"
 * from "a stale provider from a previously-active family is still around" —
 * used by the syncStore re-home guard (establishDurableHomeAfterLoad) so a
 * just-loaded family is never skipped because of a leftover provider.
 */
export function getProviderFamilyId(): string | null {
  return currentProvider ? currentProviderFamilyId : null;
}

/**
 * True when a provider is installed AND it was bound to a family other than `familyId`.
 *
 * ⚠️ THE CREATE-PATH TWIN OF `doSave()`'s CROSS-FAMILY GUARD BELOW, and it exists because
 * `createNewFile` calls `provider.write()` DIRECTLY and therefore skips that guard entirely. On
 * native the in-memory provider survives the Drive redirect (nothing unloads), so a provider bound
 * to a previously-active family reached a create write on 2026-09-21 — and only a `drive.file` 404
 * stopped it overwriting that family's pod with a new envelope under a new family key.
 *
 * ⚠️ A `null` BINDING PASSES, deliberately, matching `doSave()`'s shape exactly. `null` means "not
 * yet known", not "foreign": `setProvider` binds from `getActiveFamilyId()` at call time, and a
 * provider installed before `signUp` activates the family has no binding yet. Making this stricter
 * than its twin would refuse legitimate installs while catching nothing extra — every stale
 * provider that can actually reach a create write IS family-bound (a boot-restored config binds
 * via `persist(familyId)`).
 *
 * Callers must pass a REAL family id. An empty string is a caller bug — `finalizePod` refuses
 * before it reaches here rather than leaning on this predicate's reading of `''`.
 */
export function providerBelongsToAnotherFamily(familyId: string): boolean {
  return !!currentProvider && !!currentProviderFamilyId && currentProviderFamilyId !== familyId;
}

/**
 * Set the storage provider directly (used by Google Drive flow).
 *
 * `familyId`: the family the caller is installing this provider FOR, when it knows it. The create
 * seams pass the id they later compare against (`ResumePodSetup.createFamilyId`), because after a
 * failed `switchFamily` the database's active id can still be the PREVIOUS family — which made
 * `providerBelongsToAnotherFamily` refuse the provider it had just bound, forever. Omitted (the
 * default for every other caller) it binds from the active family exactly as before.
 */
export function setProvider(provider: StorageProvider, familyId?: string | null): void {
  // A different (or re-bound) file may well be readable. This is what makes
  // `rebindPodFile` — the supported repair for an unreadable pod — actually
  // repair it, without the store needing a clearing hook of its own.
  clearRemoteUnreadable();
  discardOpenReads(); // see `reset()`
  currentProvider = provider;
  currentProviderFamilyId = familyId ?? getActiveFamilyId();
  // #61: a new provider means a DIFFERENT file (migrate to Drive, rebind pod
  // file, local→Drive) whose `version` sequence is independent of the old one.
  // The in-memory baseline described the OLD file, so it must not survive: a
  // stale/absent baseline against the new file's first-sight revision would
  // classify it 'changed' and (a) false-block `installProvider`'s non-force
  // `syncNow()` with "File has newer data", reliably failing every Drive-targeted
  // migration, and (b) risk a coincidental revision match granting a wrong skip.
  // The durable per-file row is re-established by the next successful load/write
  // terminus; nulling the in-memory basis forces that read.
  remoteBaseline = null;
  // This is the single write-intent install seam, so it OWNS offline-queue
  // flush registration (2026-06-19, finding 11). Provider builds (createNew /
  // fromExisting) no longer self-register, so read-only resume/recovery paths
  // that build a provider WITHOUT calling setProvider never become a flush
  // target and can't write stale queued bytes into a file they only inspected.
  setFlushProvider(provider);
  // ⚠️ REGISTERED TOGETHER WITH THE PROVIDER, ALWAYS. The queue no longer holds
  // bytes to write; resuming means re-running THIS save, which reads the
  // remote, merges it and consults the lineage guard. A flush target without a
  // resave handler cannot write anything, by design — see `flushQueue`.
  setResaveHandler(resaveQueued);
  startPollingIfApplicable(provider);
  updateState({
    isConfigured: true,
    fileName: provider.getDisplayName(),
    lastError: null,
  });
}

/**
 * Unbind the in-memory provider WITHOUT touching its persisted config (round 4). The
 * cross-family restore uses it when the session had no provider before a failed decrypt bound
 * the other family's file: polling stops and nothing can save into that file, while the
 * family's own provider config stays on disk for its next real sign-in. `disconnect` is the
 * user-facing unbind and also forgets the config.
 */
export function clearProvider(): void {
  cancelPendingSave();
  stopPolling();
  clearRemoteUnreadable();
  discardOpenReads();
  currentProvider = null;
  currentProviderFamilyId = null;
  remoteBaseline = null;
  updateState({ isConfigured: false, fileName: null, lastError: null });
}

/**
 * Seed the worker's envelope cache, quietly. Envelope-cache persistence is a
 * cold-start-unlock convenience, not a critical write — a failure must NOT fire
 * the critical doc-worker toast (so it's `{quiet}`), but it also must NOT vanish
 * silently: a swallowed failure means a later cold start has no cached envelope
 * and can't unlock, with no breadcrumb. Classify + log at warning.
 */
function persistEnvelopeSafely(envelope: BeanpodFileV4): void {
  void docClient.persistEnvelope(envelope, { quiet: true }).catch((e) => {
    reportError({
      surface: 'doc-worker-envelope-cache',
      message:
        'Failed to persist the envelope cache — a cold-start unlock may need the file/password',
      error: e,
      severity: 'warning',
    });
  });
}

/**
 * Set the family key and envelope for the current session.
 * Called by syncStore after successful unlock.
 */
export function setFamilyKey(familyKey: CryptoKey, envelope: BeanpodFileV4): void {
  currentFamilyKey = familyKey;
  noKeyWarnedOnce = false; // Reset so future skips can warn again
  // Post the key + the stable device actor to the worker (once at unlock).
  // The envelope's familyId is the authority here — it is the pod being opened,
  // which is not necessarily the family that was active a moment ago.
  void docClient.setFamilyKey(familyKey, envelope.familyId);
  // Route through `setEnvelope` rather than assigning `currentEnvelope` here:
  // that keeps ONE write path for the in-memory envelope, so the payload strip
  // (and the cache seed) cannot be applied on one path and missed on the other.
  setEnvelope(envelope);
  // A save that arrived before any key existed is put back now (audit C12). Debounced,
  // and still subject to every guard in `doSave` (holds, family match, the merge).
  if (saveDeferred) {
    saveDeferred = false;
    logEvent({
      level: 'info',
      surface: 'sync-save',
      message: 'deferred save re-armed by the family key',
      context: { action: 'save-deferred-rearmed' },
    });
    triggerDebouncedSave();
  }
}

/**
 * Forget the family key (round 4): the cross-family restore with nothing unlocked before must
 * not leave the failed family's key behind for a later save or merge to encrypt with.
 */
export function clearFamilyKey(): void {
  currentFamilyKey = null;
  noKeyWarnedOnce = false;
}

/**
 * Get the current family key (if set).
 */
export function getFamilyKey(): CryptoKey | null {
  return currentFamilyKey;
}

/**
 * Check if a family key and envelope are set (ready to save).
 */
export function hasFamilyKey(): boolean {
  return !!currentFamilyKey && !!currentEnvelope;
}

/**
 * Get the current envelope (if set).
 */
export function getEnvelope(): BeanpodFileV4 | null {
  return currentEnvelope;
}

/**
 * Update the current envelope (e.g. after adding a new wrapped key). Accepts
 * null to allow the store's `clearEnvelope` to null us out on sign-out
 * without an `as unknown` cast.
 */
export function setEnvelope(envelope: BeanpodFileV4 | null): void {
  // Long-lived: no payload. See `withoutPayload`. Applied here rather than at
  // the callers because this is the single write path for `currentEnvelope`.
  currentEnvelope = envelope ? withoutPayload(envelope) : null;
  // Keep the worker's envelope cache in sync (every currentEnvelope mutation
  // funnels here) so a cold start unlocks after a peer key-add / rotation.
  if (currentEnvelope) persistEnvelopeSafely(currentEnvelope);
}

/**
 * Get the current session file handle (for reading encrypted blob during passkey registration).
 */
export function getSessionFileHandle(): FileSystemFileHandle | null {
  if (currentProvider instanceof LocalStorageProvider) {
    return currentProvider.getHandle();
  }
  return null;
}

/**
 * Reset the sync service state.
 */
export function reset(): void {
  // ⚠️ THE TRANSITION MEMORY IS PER FAMILY. Left set, a switch to a second
  // family suppresses its first `pod-version` whenever the derived string
  // matches, which is the common case (`version=4.0,seq=none`) and also the one
  // that matters (two families both at 5.0, seq 1).
  lastVersionDetail = null;
  // A different pod entirely — neither the latch nor an unearned marker may
  // follow. A `pendingMarker` surviving a family switch would let a later
  // rollback null a baseline that was legitimately earned minutes ago, after
  // which every poll, save and open does a full multi-megabyte read forever.
  clearRemoteUnreadable();
  discardOpenReads();
  cancelPendingSave();
  stopPolling();
  // A deferred restore's wake-up belongs to this family's session (L3): the next family's
  // cache open resumes its own.
  cancelRestoreResumes();
  currentProvider = null;
  currentProviderFamilyId = null;
  currentFamilyKey = null;
  currentEnvelope = null;
  noKeyWarnedOnce = false;
  // Per family, like everything else here: a deferred save, a held intent or a pending
  // race re-merge must not follow a sign-out or a switch into the next family.
  saveDeferred = false;
  saveHolds.clear();
  heldSaveIntent = false;
  keySwappedUnderHold = false;
  raceRemergeArmed = false;
  raceConfirmAdvance = null;
  remoteMergesInFlight.clear();
  remoteBaseline = null;
  lastPersistedBytes = null;
  probeFailureReason = null;
  probeFailureCount = 0;
  changeProbeGate = createChangeGate(); // a new session's first probe always speaks
  cleanSkipDeclineGate = createChangeGate();
  envelopeFpFailureLogged = false;
  resetSaveFailures();
  // Clear the durability banner on teardown, but SILENTLY — a logout / family-switch
  // is not a recovery; emitting "cache-persist recovered" here would corrupt the metric.
  setCachePersistFailed(false, undefined, { silent: true });
  updateState({
    isInitialized: false,
    isConfigured: false,
    fileName: null,
    isSyncing: false,
    lastError: null,
    saveQueued: false,
  });
}

// ─── Open-guard change detection (#61) ───────────────────────────────────────

/**
 * Probe the current provider's marker in ONE round-trip. Uses `getRemoteMarker`
 * when the provider implements it (Drive), else falls back to `getLastModified`
 * in this ONE place. May throw an auth error — `remoteChanged` catches it.
 */
async function probeRemoteMarker(): Promise<RemoteMarker> {
  if (!currentProvider) return { revision: null, modifiedTime: null };
  if (currentProvider.getRemoteMarker) {
    return currentProvider.getRemoteMarker();
  }
  const modifiedTime = await currentProvider.getLastModified();
  return { revision: null, modifiedTime };
}

/**
 * Has the remote file changed relative to our in-memory baseline? The I/O shell
 * over the pure `compareMarkers` (#61 C14). Owns the probe + every failure
 * classification: any throw (auth/transient) degrades to `unknown` and is NEVER
 * rethrown. The caller decides whether unknown means read; a real auth error
 * re-surfaces from the subsequent `provider.read()` into the existing
 * classification, so nothing is swallowed.
 */
export async function remoteChanged(): Promise<ChangeResult> {
  // Sampled BEFORE the probe await, as `load()` does, so a probe reused by a load
  // (requirement 14) is superseded by any commit that landed while it was out.
  const commitSeqAtProbe = baselineCommitSeq;
  try {
    const probe = await probeRemoteMarker();
    // Recovery is an OUTCOME, and outcomes ship on the success path too (CLAUDE.md
    // observability rule 6) — without this, a degradation has a start and no end,
    // and its rate/duration can never be measured. Duration is the gap between
    // this event and its warn twin; `consecutive_failures` is the exact attempt
    // count, which is why neither needs a new (store-declared) context key.
    if (probeFailureReason !== null) {
      logEvent({
        level: 'info',
        surface: 'sync-change-detect',
        message: 'remote change-probe recovered — change detection restored',
        context: {
          action: 'remote-changed-recovered',
          error_code: probeFailureReason,
          consecutive_failures: probeFailureCount,
        },
      });
      probeFailureReason = null;
      probeFailureCount = 0;
    }
    const result = compareMarkers(remoteBaseline, probe);
    // Requirement 11: equal content, drifted `version`. Move ONLY the in-memory
    // revision (not `learnRemoteMarker`, which would reset `checkedAt` and null
    // `headsFp`), so a later write-advance check measures from where Drive is.
    if (result.adoptRevision !== null && remoteBaseline) {
      remoteBaseline.revision = result.adoptRevision;
    }
    if (result.status !== 'unknown') probeCommitSeqs.set(result, commitSeqAtProbe);
    logChangeProbe(result);
    return result;
  } catch (e) {
    // Distinguish a MISSING file (404) from an AUTH failure (401 / expired token):
    // the poll path surfaces the former as the "file missing" banner + stops
    // polling, but must NOT do that for a transient auth blip.
    const isNotFound = e instanceof DriveApiError && e.status === 404;
    const isAuth =
      e instanceof TokenExpiredError || (e instanceof DriveApiError && e.status === 401);
    const reason = isNotFound
      ? 'file-not-found'
      : isAuth
        ? 'auth'
        : `provider-error:${e instanceof Error ? e.name : 'unknown'}`;
    console.warn(
      `[syncService.remoteChanged] marker probe failed (${reason}); treating remote as unknown — a reading caller re-raises any real error from provider.read():`,
      e
    );
    // Observability (MANDATORY): the poll callers early-return on 'unknown', so a
    // persistent probe failure would otherwise degrade change detection to unknown
    // with ZERO firehose trace. Emit it so the degradation is triageable + alertable.
    //
    // Logged ONCE per degradation, not once per 10s tick: a repeated identical warn
    // is not extra information, and at 6/min it both costs real CloudWatch spend per
    // active family and trips the 50/surface/min rate limit, which drops events
    // without telling you. A CHANGE of reason (auth -> provider-error) is a genuinely
    // different failure and re-arms, so a reclassification is never hidden. The
    // recovery event above closes every warn emitted here.
    const isNewDegradation = probeFailureReason !== reason;
    probeFailureReason = reason;
    probeFailureCount = isNewDegradation ? 1 : probeFailureCount + 1;
    if (isNewDegradation) {
      logEvent({
        level: 'warn',
        surface: 'sync-change-detect',
        message: `remote change-probe failed — change detection degraded to unknown (${reason})`,
        error: e instanceof Error ? e : undefined,
        context: { action: 'remote-changed-unknown', error_code: reason },
      });
    }
    return unknownChange(reason);
  }
}

/**
 * The baseline-commit counter at the moment each answered probe started, keyed
 * on the result object, so `load({ probed })` can reuse a probe the caller
 * already made (requirement 14) with the same supersede check as its own.
 */
const probeCommitSeqs = new WeakMap<ChangeResult, number>();

// Change-gated: the 10s poll probes 6x/min, and an identical answer adds nothing.
let changeProbeGate = createChangeGate();

/** `change-probe`: which basis decided, and how far `version` drifted under equal content. */
function logChangeProbe(result: ChangeResult): void {
  const detail = describeChange(result);
  if (!changeProbeGate(detail)) return;
  const context = { action: 'change-probe', detail };
  logEvent({ level: 'info', surface: 'sync-change-detect', message: 'change probe', context });
}

/**
 * The ONLY place that decides an open-path Drive read may be SKIPPED (#61 C14).
 * Composes `remoteChanged()` with the trust window. `unknown` READS here (a
 * one-shot per open; a spurious read costs one download) — unlike the polls,
 * which never read on unknown. Returns a classified reason on every non-skip so
 * the guard can emit it as `open-fail-open` telemetry.
 */
/**
 * Does our doc hold changes Drive has never received (#65)? Returns the
 * classified decline, or `null` when nothing blocks a skip.
 *
 * Extracted so `shouldSkipOpenRead` stays a flat ladder of guard clauses rather
 * than growing a try-block in its middle: this owns the one piece of I/O in the
 * local-check phase and its failure classification, the ladder owns the decision.
 *
 * WHY PROBE HERE, and not reuse heads read earlier in the open: the obvious
 * optimization is to have `initAndLoadCache` return the loaded doc's heads
 * alongside the baseline row, saving this round-trip. It is UNSAFE. Those heads
 * are captured at cache-load time, and `reloadAllStores()` calls
 * `cancelPendingSave()` between then and here — a documented state in which a
 * local mutation exists with no armed save. A stale value in that window
 * compares EQUAL to the baseline and yields a false skip: the unsafe direction,
 * and the exact bug class #65 exists to close. Ask at the moment the answer is
 * used.
 */
/**
 * Can this device PROVE its document holds nothing the remote has not seen?
 *
 * The context the lineage guard needs, answered by the #65 comparison that
 * already exists rather than a second heads probe. Unknown counts as `dirty` —
 * a null baseline, or a failed probe — which is the same fail-safe direction
 * `unpushedLocalChangesCheck` already documents: the cost of a wrong `dirty` is
 * a refusal the user can clear; the cost of a wrong `clean` is a peer's work.
 */
/**
 * Is this device provably current AND clean against the remote?
 *
 * The precondition a compaction needs: it publishes a document no peer can
 * merge with, so publishing one that is missing a peer's edits would strand
 * them permanently. Both halves are checks that already exist — the #61 change
 * probe and the #65 unpushed-changes comparison — so there is no third notion
 * of "in sync" to keep in step.
 */
export type SyncLevel =
  /** Heads match the bytes on Drive. Safe to compact. */
  | 'level'
  /** The remote moved under us; merge before doing anything one-way. */
  | 'remote-moved'
  /** We hold changes Drive has not got yet. */
  | 'unpushed'
  /**
   * The probe FAILED, so we do not know. Distinct from `unpushed` and the
   * distinction is not pedantic: the old boolean collapsed all three, so a
   * transient 401 or a Drive 5xx was reported to the user as "some changes have
   * not reached the cloud yet", which is a statement about their data that we
   * had no evidence for.
   */
  | 'cannot-verify';

/**
 * How level is this device with the bytes on Drive?
 *
 * Replaced `isFullySynced(): Promise<boolean>` on 2026-09-08. One caller, and a
 * boolean could not tell it why, so every refusal borrowed the same wrong copy.
 */
export async function syncLevel(): Promise<SyncLevel> {
  const change = await remoteChanged();
  if (change.status === 'unknown') return 'cannot-verify';
  if (change.status !== 'unchanged') return 'remote-moved';

  // ⚠️ The REASON, not `docPushedAgainst`'s boolean. That helper collapses three
  // different answers into `'dirty'`: real unpushed changes, an unknown baseline
  // (a null fingerprint — every device's first open after the #65 upgrade, every
  // legacy `ver:` baseline), and a failed heads probe (a wedged worker, which is
  // exactly the low-memory device compaction exists for). Collapsing them here
  // would report two "we cannot tell" states to the user as "some changes have
  // not reached the cloud yet" — a positive claim about their data on a failed
  // probe, which is the entire reason `cannot-verify` was added.
  //
  // `docPushedAgainst` keeps the boolean for its own caller, where "do not know"
  // correctly means "read anyway".
  const check = await unpushedLocalChangesCheck(remoteBaseline?.headsFp ?? null);
  if (check === null) return 'level';
  return check.reason === 'unpushed-local-changes' ? 'unpushed' : 'cannot-verify';
}

/**
 * The Drive-baseline fingerprint this module holds, for a caller that needs the
 * lineage CONTEXT but does not own the baseline (terminus 4 in `syncStore`).
 * Exposed rather than duplicated: the baseline is module state here and a
 * second copy in the store would drift the first time either side changed.
 */
export function getRemoteBaselineHeadsFp(): string | null {
  return remoteBaseline?.headsFp ?? null;
}

export async function docPushedAgainst(baselineFp: string | null): Promise<'clean' | 'dirty'> {
  return (await unpushedLocalChangesCheck(baselineFp)) === null ? 'clean' : 'dirty';
}

async function unpushedLocalChangesCheck(
  baselineFp: string | null
): Promise<{ skip: false; reason: string } | null> {
  // Cheapest first, same discipline as the ladder that calls this: with no recorded
  // fingerprint the answer is already decided (we cannot prove the doc is on Drive),
  // so the worker round-trip would be computed and thrown away. This is the common
  // path on every device's first open after the #65 upgrade.
  if (baselineFp === null) return { skip: false, reason: 'baseline-heads-unknown' };
  let currentFp: string;
  try {
    // `quiet` — this function classifies the failure itself; without it
    // `docClient.surface()` would ALSO fire a `doc-worker` reportError, giving
    // two events for one benign degradation.
    //
    // `probe` — and this is the load-bearing one. Without it the call inherits the
    // 45s default budget AND the full recovery path: on a wedged-but-live worker it
    // would tear the worker down, drain every sibling RPC (including a user `mutate`),
    // fire a `doc-worker-recovery` report that `quiet` does NOT suppress, and retry
    // itself. All to answer a question whose worst honest answer is "read anyway".
    // `probe` makes it throw and get out of the way; whatever op reads next owns the
    // real recovery, with its own method name on the report.
    const { heads } = await docClient.getHeads({ quiet: true, probe: true });
    currentFp = headsFingerprint(heads);
  } catch (e) {
    console.warn(
      '[syncService.shouldSkipOpenRead] doc-heads probe failed — open-guard fell back to a full read; ' +
        'check the worker RPC log. No data at risk (an extra download, not a lost edit):',
      e
    );
    // Observability (MANDATORY): `quiet`+`probe` deliberately suppress docClient's
    // own report, so without this the error's name/message/stack never leave the
    // device. The endOpen reason alone is not coverage — it is a bare string, and
    // it is dropped entirely on the tokenless re-entries (header Refresh, deferred
    // config-heal). Same shape as `remoteChanged`'s degradation event below.
    logEvent({
      level: 'warn',
      surface: 'sync-change-detect',
      message: 'doc-heads probe failed — open-guard fell back to a full read',
      error: e instanceof Error ? e : undefined,
      context: { action: 'heads-probe-failed', error_code: 'heads-probe-failed' },
    });
    return { skip: false, reason: 'heads-probe-failed' };
  }
  if (!hasUnpushedChanges(baselineFp, currentFp)) return null;
  return { skip: false, reason: 'unpushed-local-changes' };
}

/**
 * The I/O shell over the pure `decideOpenRead` ladder (requirement 13): it asks
 * for the heads check or the probe, in the order the ladder wants them, and
 * nothing else. `probed` is the probe that decided a read, for
 * `load({ probed })` to reuse instead of probing again (requirement 14).
 */
export async function shouldSkipOpenRead(): Promise<{
  skip: boolean;
  reason: string;
  probed?: ChangeResult;
}> {
  const inputs: OpenReadInputs = { baseline: null, nowMs: Date.now() };
  for (;;) {
    inputs.baseline = remoteBaseline; // live, as each rung of the old ladder read it
    const step = decideOpenRead(inputs);
    if (step.kind === 'skip') return { skip: true, reason: step.reason };
    if (step.kind === 'read')
      return { skip: false, reason: step.reason, probed: step.probed ?? undefined };
    if (step.kind === 'probe') inputs.change = await remoteChanged();
    else
      inputs.headsBlock =
        (await unpushedLocalChangesCheck(remoteBaseline?.headsFp ?? null))?.reason ?? null;
  }
}

/**
 * Learn a marker in memory (#61 C10) — a READ-TIME fact: the probe sampled
 * strictly before a download, or our own write's ack. Does NOT persist;
 * committing to the durable baseline happens at the three termini via
 * `commitRemoteBaseline`, where the worker's doc provably contains that state.
 */
function learnRemoteMarker(marker: RemoteMarker): void {
  // #65: a marker probe knows the REVISION (and content id), never the heads
  // behind it: `headsFp` starts null, the safe direction (unknown => never skip),
  // and a terminus that follows fills it in. (`load()`'s pre-read probe no longer
  // comes through here until its merge is confirmed: requirement 17.)
  remoteBaseline = baselineFromMarker(marker, new Date().toISOString());
}

/**
 * Seed the in-memory baseline from the persisted row on open (#61 C-5), WITHOUT
 * re-committing it — routing this through `commitRemoteBaseline` would re-write
 * the row and refresh `checkedAt`, silently defeating the 1-hour trust bound.
 * This is the easiest mistake to make in the design; keep it a plain setter.
 */
export function seedRemoteBaseline(row: { payload: string; checkedAt: string } | null): void {
  // #65: the row's payload is opaque to the worker; `remoteBaseline.ts` owns the
  // format. An undecodable payload degrades to "no baseline" => the guard reads.
  remoteBaseline = baselineFromRow(row);
}

/**
 * Commit the current in-memory baseline durably (#61 C10). Called from EXACTLY
 * three termini where the worker's `currentDoc` provably contains the remote
 * state: after `loadFromFile`'s merge succeeds (via `confirmRemoteMerged`), after
 * `fetchAndMergeRemote`'s merge resolves, and after `doSave`'s write resolves. A
 * no-op when there is no revision (never persist an mtime). Fire-and-forget
 * through the worker; the FIFO orders it after the already-resolved merge. It is
 * an unconditional last-write-wins set (C10b) — correctness is from WHERE it is
 * called, never from comparing revisions. Every call bumps `baselineCommitSeq`.
 *
 * `envelopeFp` is stored into the row (`e`) and the in-memory baseline as given
 * (requirement 15): at a write terminus, the fingerprint of the envelope as
 * held at the write (`envelopeToWrite`, never the re-encrypted file); at a merge
 * terminus, the fingerprint of the envelope Drive holds, as just merged. Both
 * are computed before the write or merge RPC, so no await sits between the
 * acknowledgement and this commit. Null only when it cannot be vouched for (a
 * hash that threw, a re-probed malformed acknowledgement), which turns the
 * clean skip on tab hide off until a later commit records one. The content id
 * (`c`) rides the in-memory baseline, which the learn before each commit set.
 */
export function commitRemoteBaseline(
  driveHeads: readonly string[] | null,
  envelopeFp: string | null
): void {
  baselineCommitSeq++;
  // ⚠️ THE IN-MEMORY VALUE IS THE RIGHT KEY, AND A REVIEW ROUND SAID OTHERWISE.
  // The objection: a Drive family whose in-memory baseline has been nulled takes
  // the revision-less arm and writes `revision: null` over a durable row that
  // had one. True, and it is the FAIL-SAFE direction — `shouldSkipOpenRead`
  // gates on `revision !== null`, so the cost is one extra Drive read after a
  // reload, never a false skip. The proposed remedy (key it on whether the
  // PROVIDER can produce a revision) does not help: if the in-memory baseline is
  // null we do not KNOW the revision, so the branch would either write null
  // anyway or skip the write — and skipping is exactly the bug the long comment
  // below records fixing, which cost local-file families the rebase path
  // entirely. There is no third answer. Keep the key, keep the cost, say so.
  const revision = remoteBaseline?.revision ?? null;
  if (revision === null) {
    // ⚠️ NO REVISION IS NOT NO BASELINE. Only `GoogleDriveProvider` implements
    // `getRemoteMarker`, so every local-file family reached this early return
    // and never recorded a heads fingerprint. `docPushedAgainst(null)` then
    // answered `dirty` forever, which meant `isFullySynced()` could never be
    // true — compaction refused with "not synced" on a pod that was perfectly
    // synced — and the lineage context was permanently `dirty`, so those
    // families would BLOCK where they should adopt.
    //
    // The revision is only needed for the change PROBE (and for the encoded
    // payload the worker persists). The fingerprint is provable without it, and
    // it is the half these two callers actually read.
    // ⚠️ SYMMETRIC WITH THE REVISION BRANCH BELOW, including the null case.
    // That branch assigns `headsFp` unconditionally so a null `driveHeads`
    // CLEARS it — "cannot prove what Drive holds ⇒ never skip". Skipping the
    // assignment here instead left a fingerprint proven against an OLDER remote
    // standing, which is the false-skip this whole mechanism exists to prevent.
    const fpOnly = driveHeads === null ? null : headsFingerprint(driveHeads);
    // No revision => no content id either (`decodeBaselinePayload` drops one on a
    // revision-less row): a content id is only ever trusted beside its revision.
    const row = { revision: null, headsFp: fpOnly, contentId: null, envelopeFp };
    if (remoteBaseline) {
      Object.assign(remoteBaseline, { headsFp: fpOnly, contentId: null, envelopeFp });
    } else if (fpOnly !== null) {
      // No `checkedAt` of our own invention: a trust window nothing probed
      // would be a claim we cannot support. `decideOpenRead` reads a baseline
      // with neither a revision nor a content id, so this row can only ever feed
      // the lineage context and `isFullySynced`, which is exactly what it is for.
      remoteBaseline = { ...row, modifiedTime: null, checkedAt: null };
    }
    // ⚠️ AND PERSIST IT. This branch used to `return` here, so a provider with
    // no revision — a local file, the Capacitor filesystem — never wrote a
    // durable baseline row at all. The IN-MEMORY baseline above kept the lineage
    // context correct for the rest of the session, which is why this looked
    // fine; but after any reload `initAndLoadCache` returned no `remoteBaseline`,
    // the open terminus got `heads: null`, and `rebaseOntoRemote` was never even
    // attempted (`applyAndProject.ts` requires non-null heads). A peer on a
    // local-file family could therefore only ever be BLOCKED by a compaction,
    // never rebased — on half the platforms this app runs on.
    //
    // `revision` stays null in the row, so `shouldSkipOpenRead`'s
    // `revision === null` gate still refuses to skip a read. The row carries the
    // heads and nothing else, which is precisely what the rebase needs.
    // ⚠️ WRITTEN UNCONDITIONALLY, INCLUDING WHEN `fpOnly` IS NULL. Guarding on
    // non-null looked harmless and was fail-UNSAFE: a later commit that cannot
    // prove what the remote holds correctly nulls the in-memory fingerprint,
    // but a guarded write would leave the PREVIOUS fingerprint on disk. After a
    // reload `seedRemoteBaseline` reinstates that stale value, the open terminus
    // then claims a baseline this device explicitly could not prove, and the
    // lineage verdict is computed against an older remote — the exact false
    // claim the symmetric in-memory null above exists to prevent. Writing the
    // null keeps the durable row and the in-memory one saying the same thing.
    docClient.noteRemoteBaseline(encodeBaselinePayload(row));
    return;
  }
  // #65: `driveHeads` MUST be the heads of the content DRIVE HOLDS at `revision`
  // — the unmigrated decrypted remote doc at a merge terminus, or the serialized
  // bytes at the write terminus. NEVER `currentDoc`'s heads, which can be ahead
  // of Drive and would produce a false skip. It is a REQUIRED parameter so that
  // any future terminus is forced by the compiler to answer the question rather
  // than over-claiming by omission; `null` means "cannot prove" => never skip.
  const headsFp = driveHeads === null ? null : headsFingerprint(driveHeads);
  // Keep the in-memory baseline in step with the durable row. `backgroundSyncFromFile`
  // (and so the guard) runs MORE THAN ONCE per process — header Refresh and the
  // deferred config-heal both re-enter it — so without this write-back every
  // post-save open would see `headsFp === null` and report `baseline-heads-unknown`
  // forever, polluting the metric. Only `headsFp` is touched: refreshing `checkedAt`
  // here would silently extend the trust window, which is the design's easiest
  // mistake (see `seedRemoteBaseline`).
  // (`remoteBaseline` is non-null here: `revision` was read from it.)
  const base = remoteBaseline as RemoteBaseline;
  base.headsFp = headsFp;
  base.envelopeFp = envelopeFp;
  docClient.noteRemoteBaseline(encodeBaselinePayload(base));
}

/**
 * Initialize the sync service - try to restore file handle from storage.
 */
export async function initialize(): Promise<boolean> {
  // Already initialized with valid session for this family — skip destructive re-init
  const activeFamilyId = getActiveFamilyId();
  if (
    currentFamilyKey &&
    currentEnvelope &&
    currentProvider &&
    currentProviderFamilyId === activeFamilyId
  ) {
    return state.isConfigured;
  }

  reset();

  if (!getActiveFamilyId()) {
    console.warn('[syncService] No active family — skipping sync initialization');
    logEvent({
      level: 'warn',
      surface: 'sync-init-no-family',
      message: 'No active family at sync init — provider restore skipped',
    });
    updateState({
      isInitialized: true,
      isConfigured: false,
      lastError: null,
    });
    return false;
  }

  // Check for persisted provider config (Google Drive or local)
  const familyId = getActiveFamilyId();
  if (familyId) {
    try {
      const config = await getProviderConfig(familyId);
      console.warn('[syncService] Provider config for', familyId, ':', config?.type ?? 'none');
      logEvent({
        level: 'info',
        surface: 'sync-init-restore',
        message: 'Provider-config restore at sync init',
        context: { provider_type: config?.type ?? null, had_config: !!config },
      });
      if (config?.type === 'google_drive' && config.driveFileId && config.driveFileName) {
        currentProvider = GoogleDriveProvider.fromExisting(
          config.driveFileId,
          config.driveFileName,
          config.driveAccountEmail
        );
        currentProviderFamilyId = familyId;
        // Cold-boot restore of the configured Drive provider is write-intent
        // (the app saves to it), so register it as the offline-queue flush
        // target. `fromExisting` no longer self-registers (finding 11); this
        // init path sets currentProvider directly instead of via setProvider,
        // so it must register explicitly.
        setFlushProvider(currentProvider);
        setResaveHandler(resaveQueued);
        startPollingIfApplicable(currentProvider);
        updateState({
          isInitialized: true,
          isConfigured: true,
          fileName: config.driveFileName,
          lastError: null,
        });
        return true;
      }
      // Native (Capacitor) local file restores from the persisted path (no
      // FileSystemFileHandle on native — that's the web provider's mechanism).
      // See ADR-029.
      if (config?.type === 'local' && config.localPath && isNative()) {
        currentProvider = CapacitorFileProvider.fromPath(config.localPath);
        currentProviderFamilyId = familyId;
        startPollingIfApplicable(currentProvider);
        updateState({
          isInitialized: true,
          isConfigured: true,
          fileName: currentProvider.getDisplayName(),
          lastError: null,
        });
        return true;
      }
    } catch (e) {
      console.warn('Failed to restore provider config:', e);
    }
  }

  // Try to restore a local file handle (File System Access API)
  if (supportsFileSystemAccess()) {
    try {
      const handle = await getFileHandle();
      console.warn(
        '[syncService] Local file handle for',
        familyId,
        ':',
        handle ? handle.name : 'none'
      );
      if (handle) {
        currentProvider = LocalStorageProvider.fromHandle(handle);
        currentProviderFamilyId = getActiveFamilyId();
        startPollingIfApplicable(currentProvider);
        updateState({
          isInitialized: true,
          isConfigured: true,
          fileName: handle.name,
          lastError: null,
        });
        return true;
      }
    } catch (e) {
      console.warn('Failed to restore file handle:', e);
    }
  }

  updateState({
    isInitialized: true,
    isConfigured: false,
    lastError: null,
  });
  return false;
}

/**
 * Request permission to use the stored file handle (user gesture required)
 */
export async function requestPermission(): Promise<boolean> {
  if (!currentProvider) {
    updateState({ lastError: 'No file configured' });
    return false;
  }

  try {
    const granted = await currentProvider.requestAccess();
    if (!granted) {
      updateState({ lastError: 'Permission denied' });
      return false;
    }
    updateState({ lastError: null });
    return true;
  } catch (e) {
    updateState({ lastError: (e as Error).message });
    return false;
  }
}

/**
 * Open file picker to select/create a sync file (user gesture required)
 */
export async function selectSyncFile(): Promise<boolean> {
  if (!supportsFileSystemAccess()) {
    updateState({ lastError: 'File System Access API not supported' });
    return false;
  }

  try {
    const provider = await LocalStorageProvider.fromSavePicker();
    if (!provider) return false;

    const familyId = getActiveFamilyId();
    if (familyId) {
      await provider.persist(familyId);
    }
    // A breaker armed against the PREVIOUS file must not survive a rebind to a
    // different one (`setProvider` clears it for the same reason).
    clearRemoteUnreadable();
    currentProvider = provider;
    currentProviderFamilyId = familyId;
    startPollingIfApplicable(provider);

    updateState({
      isConfigured: true,
      fileName: provider.getDisplayName(),
      lastError: null,
    });

    return true;
  } catch (e) {
    if ((e as Error).name === 'AbortError') {
      return false;
    }
    updateState({ lastError: (e as Error).message });
    return false;
  }
}

/**
 * Configure a native (Capacitor) app-private local file as the sync target —
 * the native counterpart to `selectSyncFile`. There's no save picker on native,
 * so the location is app-managed (`Directory.Data`); the file itself is created
 * on the first write (syncStore.createNewFile). Persists the path for cold-boot
 * restore. See ADR-029.
 */
export async function selectNativeLocalFile(baseName = 'my-family'): Promise<boolean> {
  try {
    // B3: namespace the app-managed filename by familyId so a restored backup of
    // family B (named identically to an existing local family A) can NEVER clobber
    // A's local pod. Cold-boot restore is config-based (`initialize` reads the exact
    // persisted `localPath`), so existing pods keep working via their stored config —
    // this only changes the name minted for a NEW file. Fall back to the bare name
    // when familyId is unknown (no regression).
    const familyId = getActiveFamilyId();
    const fileName = familyId ? `${baseName}-${familyId}.beanpod` : `${baseName}.beanpod`;
    const provider = new CapacitorFileProvider(fileName);
    if (familyId) {
      await provider.persist(familyId);
    }
    // A breaker armed against the PREVIOUS file must not survive a rebind to a
    // different one (`setProvider` clears it for the same reason).
    clearRemoteUnreadable();
    currentProvider = provider;
    currentProviderFamilyId = familyId;
    startPollingIfApplicable(provider);
    updateState({
      isConfigured: true,
      fileName: provider.getDisplayName(),
      lastError: null,
    });
    return true;
  } catch (e) {
    updateState({ lastError: (e as Error).message });
    return false;
  }
}

/**
 * Save the current Automerge document to the sync file.
 * Encrypts with the family key and writes the V4 envelope.
 */
export interface SaveOptions {
  /**
   * Force Save on a LOCAL provider whose file is corrupt (audit C13). A torn local write
   * makes every pre-save read fail as `CorruptPayloadError`, and the refusal then blocks
   * the one save that would repair the file. With this set — and only from the user's
   * explicit Force Save — that single class is written over. Never a lineage or merge
   * block, never a wrong-key failure (`keyMayBeWrong`), never Drive.
   */
  repairCorruptLocal?: boolean;
}

/**
 * Single-flight (#127): an idle call starts `doSave` synchronously; a call made while a save
 * is in flight joins ONE trailing run that starts after it settles (options merged,
 * `repairCorruptLocal` OR-ed) and resolves with THAT run's boolean. Every caller is covered
 * by a run whose read-merge and export start after the call, so nothing a caller asked to
 * publish is skipped; only requests that would have exported identical-or-older state are
 * folded. Never await `save()` from inside `doSave` (see `saveFlight`).
 */
export function save(opts: SaveOptions = {}): Promise<boolean> {
  // One boolean promise PER flight promise: concurrent callers coalesced onto the same run
  // must still receive the identical promise (`savePathGuards` pins `second === third`), so
  // the mapping is memoised on the flight's promise rather than created per call.
  const run = saveDetailed(opts);
  let mapped = savedOf.get(run);
  if (!mapped) {
    mapped = run.then((r) => r.saved);
    savedOf.set(run, mapped);
  }
  return mapped;
}
const savedOf = new WeakMap<Promise<SaveResult>, Promise<boolean>>();

/**
 * The offline queue's resave (registered with the flush target): the ordinary `save()`, or
 * `'no-key'` when there is no family key to save with yet (a cold start before unlock, or a
 * family whose data this device no longer holds). That is a deferral the queue records at info
 * (L4), never a declined resave: `setFamilyKey` re-arms the save noted here, and its landing
 * clears the marker.
 */
function resaveQueued(): Promise<ResaveResult> {
  if (!currentFamilyKey || !currentEnvelope) {
    noteSaveDeferredNoKey('flush');
    return Promise.resolve('no-key');
  }
  return save();
}

/** `save()` with the reason it did not land (see `SaveOutcome`). Same single flight. */
export function saveDetailed(opts: SaveOptions = {}): Promise<SaveResult> {
  return saveFlight.call(opts);
}

/**
 * Fetch remote file and merge into local doc if it has changed. Called by
 * doSave() before writing (Drive race protection) AND by the local-file
 * polling watcher (catches edits synced down by another device's cloud-
 * storage client). Provider opts in via `supportsLocalPolling()` returning
 * true; absent or false means "this provider doesn't participate".
 */
interface FetchMergeOptions {
  /**
   * SAVE PATH ONLY (audit C4): a change probe that cannot answer (`unknown`) means "must
   * read". The poll paths keep the old meaning — skip — so a persistent provider error
   * cannot turn a 10s poll into a read storm; but the save path writes the WHOLE file
   * next, and a write over a remote nobody read is a blind save that loses whatever a
   * peer wrote since our last read.
   */
  readOnUnknown?: boolean;
}

interface FetchMergeResult {
  /**
   * The revision the change probe sampled before any read (`null` when there was no probe
   * or no revision). `doSave` compares its write ack against it to detect a write that
   * raced another writer.
   */
  probeRevision: string | null;
  /**
   * What that probe answered (`null` when there was none). The race re-merge of
   * an own-bytes write reads it to say which way the race went (requirement 12).
   */
  probeStatus: ChangeStatus | null;
}

const NO_PROBE: FetchMergeResult = { probeRevision: null, probeStatus: null };

/** The result for a run that probed. */
const probedResult = (change: ChangeResult): FetchMergeResult => ({
  probeRevision: change.revision,
  probeStatus: change.status,
});

function fetchAndMergeRemote(opts: FetchMergeOptions = {}): Promise<FetchMergeResult> {
  const run = fetchAndMergeRemoteOnce(opts);
  remoteMergesInFlight.add(run);
  void run.then(
    () => remoteMergesInFlight.delete(run),
    () => remoteMergesInFlight.delete(run)
  );
  return run;
}

async function fetchAndMergeRemoteOnce(opts: FetchMergeOptions): Promise<FetchMergeResult> {
  // Latched: re-reading cannot help and is expensive. `setLocalChangeHandler`
  // wires a debounced save to every keystroke-level mutation, so without this a
  // typing user on the device this change targets caused a multi-megabyte read
  // + parse + decrypt + failed WASM allocation roughly every two seconds,
  // indefinitely. Throwing (rather than returning) keeps `doSave`'s refusal
  // intact — a silent return would let the save through.
  if (remoteBlocked) throw remoteBlocked;
  // Round 3: a merge decrypts with the WORKER's key, which a held cross-family decrypt swaps.
  // It keeps reading until that swap (so a save that began under the old family completes
  // under it); once the key has moved, nothing merges until the hold lifts.
  if (keySwappedUnderHold) return NO_PROBE;
  const epochAtEntry = holdEpoch;
  if (!currentProvider) return NO_PROBE;
  // Drive's save path always calls this (legacy direct call); the polling
  // watcher only activates for providers that opt in. Both paths converge
  // here. The capability check guards against future providers that
  // shouldn't merge (e.g. a one-shot import-only provider).
  const polls = currentProvider.supportsLocalPolling?.();
  const isDrive = currentProvider.type === 'google_drive';
  if (!isDrive && !polls) return NO_PROBE;
  if (!currentFamilyKey || !currentEnvelope) return NO_PROBE;
  // C1, moved up to ENTRY: every await below can straddle a sign-out or a family switch,
  // and nothing read through one provider may be installed into another's session.
  const providerAtRead = currentProvider;

  // Change-log chunk transport was RETIRED 2026-07-15 — every save writes the full
  // compacted base, so it already carries every peer's edits; we go straight to the
  // whole-doc fast-path + merge below (no chunk read). Best-effort cleanup of any
  // old `changes/` residue rides this once-per-session first-read seam (detached).
  void cleanupChunkResidueOnce();

  // Fast path: read iff the remote actually changed (revision basis on Drive,
  // mtime fallback elsewhere) — one comparator for the whole app (#61 C14). On a
  // POLL path `unknown` deliberately does NOT read: a persistent provider error
  // must not turn the 10s poll into a read storm (C14 caller table). The SAVE path
  // passes `readOnUnknown` and reads: it is about to overwrite the whole file.
  const change = await remoteChanged();
  if (currentProvider !== providerAtRead) return NO_PROBE; // switched mid-probe
  if (change.status === 'unchanged') return probedResult(change);
  if (change.status === 'unknown' && !opts.readOnUnknown) return NO_PROBE;
  // Requirement 17: an open's read is still downloading, and this save compared
  // against the PREVIOUS baseline, so it reads and merges (through the lineage
  // guard) for itself. One duplicate download in a rare overlap, by design.
  if (opts.readOnUnknown && openReads.size > 0) {
    const context = { action: 'read-overlap' };
    logEvent({ level: 'info', surface: 'sync-save', message: 'save read during open', context });
  }

  // Remote has newer data — fetch, decrypt, and merge. INVARIANT (ADR-032 addendum):
  // the base is the sole source of a peer's edits (change-chunks retired 2026-07-15).
  // This whole-doc read + merge is how every peer's changes reach us — do not gate or
  // skip it on the assumption a delta layer will carry them.
  bumpOpenCycle('driveRead'); // the poll/save-path whole-file read — also counted
  // A read FAILURE propagates, unwrapped, so its class (auth, 404, network) reaches the
  // caller's classifier intact. On the save path it refuses the write (audit C4).
  const text = await providerAtRead.read();
  if (currentProvider !== providerAtRead) return NO_PROBE; // switched mid-read
  if (!text) return probedResult(change);

  // ⚠️ CLASSIFIED, not bare. A torn upload or a pod written by a newer app
  // version throws here — AFTER the bytes were read — and a plain `Error`
  // reaches `doSave`'s "save local anyway" branch, which then replaces that
  // remote with this device's base and certifies the result as the baseline.
  let remoteEnvelope: BeanpodFileV4;
  try {
    remoteEnvelope = parseBeanpodV4(text);
  } catch (e) {
    // A TYPED throw passes through untouched (the idiom `payloadFailure`
    // already uses): a file from a newer beanies is `UnsupportedBeanpodVersion`
    // with `needsAppUpdate`, and relabelling it as corruption would route
    // "update beanies" into the damaged-data copy.
    const err =
      e instanceof PayloadLoadError
        ? e
        : new CorruptPayloadError(
            e instanceof Error ? e.message : String(e),
            'parse',
            currentEnvelope?.familyId ?? null
          );
    noteRemoteUnreadable(err);
    throw err;
  }

  // ⚠️ THE FILE BEHIND THIS PROVIDER BELONGS TO ANOTHER FAMILY (audit C3). Merging it would
  // CRDT-merge one household's document into another's, and `mergeEnvelopes` would then
  // discard our envelope as foreign and install theirs. Refuse; the save path refuses the
  // write with it, so neither file is touched.
  if (currentEnvelope && remoteEnvelope.familyId !== currentEnvelope.familyId) {
    logEvent({
      level: 'error',
      surface: 'sync-save',
      message: 'remote file belongs to a different family than this session',
      context: { action: 'family-mismatch', stage: 'remote-read' },
    });
    throw new SaveRefusedError(
      'family-mismatch',
      'The bound file belongs to a different family; refusing to merge or write it'
    );
  }

  // Requirement 15: the fingerprint of the envelope DRIVE HOLDS, for the merge terminus
  // below. Taken HERE, before the merge RPC, so no await sits between the merge and its
  // commit. Drive's envelope, not ours after the merge: when the merge left us holding
  // key material the file lacks, the two differ and the clean skip uploads, as it must.
  const driveEnvelopeFp = await envelopeFingerprintOrNull(remoteEnvelope);
  if (currentProvider !== providerAtRead) return NO_PROBE; // switched mid-hash

  // ⚠️ LINEAGE GUARD (terminus 3), and this is the one that makes a compaction
  // able to SPREAD. A peer's first post-compaction sync arrives right here, so
  // if this only ever merged-or-threw, every peer in the fleet would latch and
  // none would ever adopt.
  //
  // The basis is the #65 baseline this module already holds — no extra probe.
  // ⚠️ HEADS, not the fingerprint: `remoteBaseline.ts` is type-imported by the
  // worker and must stay value-free, so main decodes and the worker compares.
  //
  // ⚠️ NEVER `user-file` HERE. This is the unattended poll/pre-save path, and
  // `user-file` never blocks — it makes `adopt` (wholesale replacement of the
  // local document) unconditional. The one decision that earns it is a human
  // pressing "Load Family File" having been shown the loss, and that travels as
  // a PARAMETER on the call it belongs to, not as module state a later,
  // unattended read could pick up. It used to be a one-shot flag: a recovery
  // that failed before reaching a terminus left it armed, and the next ordinary
  // save spent it and discarded the document with no banner and no confirmation.
  const basis: LineageBasis = {
    kind: 'baseline',
    heads: decodeHeadsFingerprint(remoteBaseline?.headsFp ?? null),
  };
  // Round 3: the read took time; a key swap taken meanwhile wins over this merge.
  if (holdEpoch !== epochAtEntry) return NO_PROBE;

  // The worker decrypts, runs the LINEAGE GUARD (the only place both documents
  // exist), then merges or adopts, and returns which it did. `adopted` returns
  // the SAME shape as `merged`, so the baseline commit, `setEnvelope`, the latch
  // clear and the `if (dirty)` tail below are all unchanged.
  // ⚠️ A DELIBERATELY LOOSER VIEW of `MergeOutcome` (`worker/protocol.ts`), which
  // is the source of truth for the shape. It is NOT a hand-copy any more, but it
  // does keep `remoteHeads` NULLABLE where the contract says `Heads`, and that is
  // a decision rather than drift: `commitRemoteBaseline(remoteHeads ?? null)`
  // below is the documented fail-safe idiom shared with `syncStore` — an absent
  // field means "we do not KNOW what Drive holds", which must resolve to "read
  // again", never to a false skip. Picking the contract's non-null `Heads` would
  // make that `??` provably dead and silently delete the fail-safe.
  let merged: Pick<MergeOutcome, 'action' | 'dirty' | 'replayed' | 'conflicts'> & {
    remoteHeads: string[] | null;
  };
  try {
    merged = await docClient.mergeRemoteEnvelope(remoteEnvelope, remoteEnvelope.familyId, basis);
  } catch (e) {
    // ⚠️ THE MARKER MUST NOT BE LEARNED FOR A REMOTE WE COULD NOT READ.
    //
    // It used to be learned above, BEFORE the merge. So a payload failure here
    // left the in-memory baseline claiming this revision, the next
    // `remoteChanged()` answered 'unchanged', `fetchAndMergeRemote` returned
    // early WITHOUT throwing — and the save that followed sailed past its own
    // refusal and overwrote the remote anyway. The refusal defended exactly one
    // save. Learning it only on success is what makes that guard mean anything.
    // ⚠️ BLOCKER FIRST, BEFORE ANY WRAPPING. The lineage guard now throws in
    // the WORKER, so its `PodLineageError` arrives HERE rather than at a call
    // site this function wraps itself. Without this arm it would fall into the
    // `RemoteMergeError` wrap below, `backgroundSyncErrorKind` would read
    // `'decrypt'` instead of `'lineage'`, and the banner that is the entire
    // reason this guard is visible would never fire. Moving a throw moves its
    // classification; every catch between the worker and the user is part of
    // that change.
    if (isRemoteBlocker(e)) {
      noteRemoteBlocked(e);
      throw e;
    }
    // Anything else here fired AFTER the bytes were read: the download, the
    // decrypt and the load all succeeded and the MERGE refused. That is not a
    // transport failure, so it must not reach `doSave`'s "save local anyway"
    // branch — which would write a base that provably lacks the remote's
    // changes over it. Wrap it into the blocker the save path refuses on.
    const blocked = e instanceof RemoteMergeError ? e : new RemoteMergeError(e);
    noteMergeFailed(blocked);
    throw blocked;
  }
  // A sign-out or switch landed during the multi-second merge. Nothing below may run: the
  // envelope adoption would install this file's keys into the next family's session.
  if (currentProvider !== providerAtRead) {
    logEvent({
      level: 'warn',
      surface: 'sync-save',
      message: 'provider changed during the pre-save merge; result discarded',
      context: { action: 'aborted-provider-changed', stage: 'merge' },
    });
    return NO_PROBE;
  }
  /**
   * Adopt the remote's KEY DICTS while leaving the payload decision to the
   * caller. Both termini below do exactly this and for the same reason — it is
   * the ONLY path by which a remote-only wrapped key, passkey or invite reaches
   * this device — so it is written once: a second copy drifting would lock a
   * family member out on whichever branch was not updated.
   */
  const adoptRemoteEnvelopeKeys = (): boolean => {
    // R5.23: the document's revocation mirror, which the worker merge above just handed to
    // `documentRevocations`, joins the tombstone union.
    const {
      envelope: adopted,
      needsPublish,
      ...drops
    } = mergeEnvelopes(remoteEnvelope, currentEnvelope, {
      documentRevocations: documentRevocationsFor(remoteEnvelope.familyId),
    });
    logRevokedEntriesFiltered(drops, 'merge');
    logRecoveryKitsExhausted(adopted, 'merge');
    setEnvelope(adopted);
    return needsPublish;
  };

  if (merged.action === 'kept-local') {
    // Our document is the NEWER lineage. Take the remote's KEY DICTS — declining
    // its payload is a different decision from declining its keys, and this is
    // the only path by which a remote-only wrapped key reaches us — then return
    // WITHOUT learning the marker or committing a baseline. Recording Drive's
    // heads for bytes we deliberately did not take is a false skip.
    adoptRemoteEnvelopeKeys();
    // ⚠️ ARM THE PUBLISH, OR THIS BRANCH NEVER ENDS. Declining the marker and
    // the baseline is right, but it also means `remoteChanged()` keeps
    // answering "changed" — so the 10s poll re-downloads the whole pod, decides
    // kept-local again, and repeats, forever, on a device that is by definition
    // holding a compaction nobody else has. Publishing is the ONLY thing that
    // resolves the disagreement, and once it lands the remote IS our lineage
    // and the next poll is an ordinary no-op merge. Debounced, so a burst of
    // polls still yields one upload.
    logEvent({
      level: 'info',
      surface: 'pod-lineage',
      message: 'kept local document on the poll path; publishing it',
      context: { action: 'kept-local', family_id: remoteEnvelope.familyId },
    });
    // ⚠️ `saveFlight.pending()`, NOT `state.isSyncing`. `doSave` calls this very
    // function as its pre-save merge and goes on to upload our document anyway,
    // so arming here would queue a second identical upload — but `isSyncing` is
    // also set for every READ (`load`, `openAndLoadFile`, `loadFromNewFile`), so
    // testing it suppressed the publish whenever a poll landed inside the
    // store's own 10s read. `pending()` is the promise that means exactly
    // "a save is running" (in-flight OR the promoted trailing run), which is
    // what this guard is about.
    if (!saveFlight.pending()) triggerDebouncedSave();
    return probedResult(change);
  }
  const { dirty, remoteHeads } = merged;

  // ⚠️ THE SUCCESS PATH HAS TO SPEAK, OR PROPAGATION IS UNMEASURABLE. This is
  // THE route by which a compaction reaches a peer, and it emitted nothing on
  // `adopted` or `merged` — so "did the fleet take it?" was answerable only by
  // the ABSENCE of blocks, which is exactly the failure-rate blindness the
  // observability rules forbid (an event that only fires on failure cannot tell
  // you the rate). `adopted` here also means we replaced a document that was
  // RESIDENT, which is the one fact that would expose a wrong `clean`
  // derivation losing edits. Two constant messages, so the 50/surface/min
  // limiter buckets them apart from each other and from the blocks.
  // ⚠️ ITS OWN LABEL. `where` is the (surface, message) bucket key for the
  // 50/surface/min limiter, so sharing 'poll terminus' with `syncStore`'s site
  // put the two in one bucket — which defeats the point of having a third.
  docClient.logMergeTerminus('background poll terminus', merged, remoteEnvelope.familyId);

  // Learn the marker we sampled BEFORE this read (C13/C10). If a peer wrote in the
  // gap between the probe and the read, this records the OLDER revision → the next
  // open re-reads (the safe direction), never a stale skip.
  // C1 applies to THIS too, now that it sits after the merge await rather than
  // before it: a family switch landing mid-merge would otherwise stamp family
  // A's revision into family B's module-level baseline, and Drive revisions are
  // small per-file counters, so a collision is plausible — after which B's
  // remote reads as 'unchanged', is never read, and the next save writes over
  // it. `commitRemoteBaseline` below has always been guarded for exactly this.
  if (currentProvider === providerAtRead) {
    learnRemoteMarker(markerOf(change));
    // A remote we could not read a moment ago has now been read and merged.
    clearRemoteUnreadable();
  }

  // Local-wins merge of the three key dicts (wrappedKeys / inviteKeys /
  // passkeyWrappedKeys) — the local side is the just-mutated state about to
  // be pushed. `setEnvelope` also RPCs the worker to re-persist the envelope
  // cache (keeps cold-start unlock working after a peer key-add/rotation).
  const envelopeNeedsPublish = adoptRemoteEnvelopeKeys();
  // Terminus 2 (C10): the worker's doc now provably contains this remote state —
  // but only commit if no family switch landed mid read+merge (C1).
  // #65: `remoteHeads` is the heads of the bytes Drive holds (captured pre-migrate,
  // pre-merge). `?? null` mirrors this file's fail-safe-default discipline — a
  // partial test double degrades to "unknown => read", never to a false skip.
  if (currentProvider === providerAtRead) {
    commitRemoteBaseline(remoteHeads ?? null, driveEnvelopeFp);
  }

  // The poll path's ONLY re-upload trigger: re-push a converged doc that still
  // carries local unsynced changes (heads-derived dirty), without ping-ponging
  // on a no-op/remote-ahead merge.
  //
  // Plus the envelope's own signal (#77): a revocation tombstone the file lacks, or a
  // file an old client re-polluted with revoked wraps, is invisible to the heads-derived
  // `dirty`, and without this the file keeps the wraps until some unrelated edit.
  // `saveFlight.pending()`, for the reason given on the kept-local branch above: `doSave`
  // runs this very merge before its own upload.
  if (dirty) triggerDebouncedSave();
  else if (envelopeNeedsPublish && !saveFlight.pending()) triggerDebouncedSave();
  return probedResult(change);
}

/**
 * Internal save implementation
 */
/**
 * How a pre-save READ failure is handled (audit C4). Never a write.
 *
 * `transient` comes from the SAME classifier `GoogleDriveProvider.write` queues on
 * (`classifyTransientFailure`), so a read and a write of the same failure class always
 * agree: a timeout (our 15 s time-to-first-byte deadline, or the platform's), a 5xx or a
 * genuine 408 that survived the provider's retries, or the fetch never reaching the
 * server. These used to disagree about 408, which made a slow link a counted failure.
 */
type ReadFailureClass =
  | { kind: 'transient'; reason: TransientFailure; httpStatus?: number }
  | { kind: 'auth'; httpStatus?: number }
  | { kind: 'error'; errorCode: string; httpStatus?: number };

function classifyReadFailure(e: unknown): ReadFailureClass {
  const httpStatus = e instanceof DriveApiError ? e.status : undefined;
  if (e instanceof TokenExpiredError || httpStatus === 401) {
    return { kind: 'auth', httpStatus };
  }
  const reason = classifyTransientFailure(e);
  if (reason) return { kind: 'transient', reason, httpStatus };
  return { kind: 'error', errorCode: e instanceof Error ? e.name : 'unknown', httpStatus };
}

async function doSave(opts: SaveOptions = {}): Promise<SaveResult> {
  pendingOutcome = null;
  const saved = await doSaveRun(opts);
  return { saved, outcome: saved ? null : pendingOutcome };
}

async function doSaveRun(opts: SaveOptions = {}): Promise<boolean> {
  // Snapshot the offline-queue tick BEFORE any await: a landed save satisfies every marker
  // queued before it started, and `noteSaveLanded` clears the marker only if the tick is
  // unchanged (a marker queued DURING this save is newer work, or this save's own read
  // failure, and stays).
  const queueSeqAtEntry = enqueueSeqNow();
  // ⚠️ CAPTURED ONCE, HERE (audit C3/C4). Every await below can straddle a sign-out or a
  // family switch (`reset()` explicitly abandons an in-flight save), so everything after
  // an await is checked against these and the save ABORTS — no write, no latch, no failure
  // count — rather than writing one family's bytes through another family's provider.
  const provider = currentProvider;
  if (!provider) {
    // The Unshaken state (2026-10-22): the Drive provider could not restore after a revoke, so
    // nothing can save. A cause of its own, so the unsaved-work confirm can say so.
    pendingOutcome = 'no-provider';
    updateState({ lastError: 'No file configured' });
    return false;
  }

  const envelopeAtEntry = currentEnvelope;
  if (!currentFamilyKey || !envelopeAtEntry) {
    console.warn('[syncService] save() blocked: no family key or envelope set');
    noteSaveDeferredNoKey('save');
    return false;
  }
  const familyId = envelopeAtEntry.familyId;

  if (saveHolds.size > 0) {
    // Not a failure and not dropped: remembered, and re-armed when the hold releases.
    heldSaveIntent = true;
    pendingOutcome = 'deferred';
    logEvent({
      level: 'info',
      surface: 'sync-save',
      message: 'save requested during a save hold; deferred',
      context: { action: 'save-held' },
    });
    return false;
  }

  // Guard: ensure provider belongs to the active family
  const activeFamilyId = getActiveFamilyId();
  if (currentProviderFamilyId && activeFamilyId && currentProviderFamilyId !== activeFamilyId) {
    console.warn(
      `[syncService] save() blocked: provider belongs to family ${currentProviderFamilyId} but active family is ${activeFamilyId}`
    );
    pendingOutcome = 'deferred';
    return false;
  }

  /** Same provider, same family as at entry, and no save hold taken since (round 3). */
  const epochAtEntry = holdEpoch;
  const stillCurrent = (): boolean =>
    currentProvider === provider &&
    currentEnvelope?.familyId === familyId &&
    holdEpoch === epochAtEntry;
  const abort = (stage: string): false => {
    pendingOutcome = 'deferred';
    updateState({ isSyncing: false });
    // A key swap under a hold is not a lost save: the intent is remembered, and `release`
    // re-arms it once provider and envelope agree again (round 3).
    const byEpoch = holdEpoch !== epochAtEntry;
    if (byEpoch) {
      if (saveHolds.size > 0) heldSaveIntent = true;
      else triggerDebouncedSave();
    }
    logEvent({
      level: 'warn',
      surface: 'sync-save',
      message: 'provider or family changed during the save; aborted without writing',
      context: {
        action: 'aborted-provider-changed',
        stage,
        ...(byEpoch ? { detail: 'abort-held' } : {}),
      },
    });
    return false;
  };
  /** Which phase a failure came from, for the one failure event in the catch below. */
  // An object, not a `let`: control-flow narrowing does not follow assignments into the
  // catch, and a narrowed `let` would make the read arm below unreachable to the compiler.
  const at: { phase: 'merge' | 'read' | 'write'; bytes?: number; writeStartMs?: number } = {
    phase: 'merge',
  };
  /**
   * Perf context for the events that describe the write: empty until the write started, then
   * the file size and the whole `provider.write` call (incl. in-provider retries and backoff).
   */
  const writePerf = (): { perf_doc_bytes?: number; perf_duration_ms?: number } =>
    at.writeStartMs === undefined
      ? {}
      : {
          perf_doc_bytes: at.bytes,
          perf_duration_ms: Math.round(performance.now() - at.writeStartMs),
        };

  updateState({ isSyncing: true, lastError: null });

  try {
    // ⚠️ THE ENVELOPE'S FAMILY MUST BE THE PROVIDER'S (audit C3). The active-family check
    // above compares the PROVIDER with the registry's active id, which a cross-family
    // decrypt moves only after it has installed the new family's key and envelope — so in
    // that window the envelope said family B, the provider and the active id both said A,
    // and a write would put B's pod into A's file. A `null` binding passes, as everywhere.
    if (currentProviderFamilyId && familyId !== currentProviderFamilyId) {
      throw new SaveRefusedError(
        'family-mismatch',
        'Refusing to save: the loaded family does not own the bound file'
      );
    }

    // Only the web (handle-based) LocalStorageProvider needs a file-permission
    // check before writing. CapacitorFileProvider (native, app-private path-based
    // storage) has no FileSystemFileHandle and needs no permission gate — gating
    // on `instanceof` (not `type === 'local'`, which both providers share) skips
    // it natively and avoids calling the handle-only getHandle(). See ADR-029.
    if (provider instanceof LocalStorageProvider) {
      const permissionGranted = await verifyPermission(provider.getHandle(), 'readwrite');
      if (!stillCurrent()) return abort('permission');
      if (!permissionGranted) {
        console.warn('[syncService] doSave: file permission denied — save skipped');
        updateState({ isSyncing: false, lastError: 'Permission denied' });
        logEvent({
          level: 'warn',
          surface: 'sync-save',
          message: 'save skipped: file permission denied',
          context: { action: 'permission-denied', provider_type: provider.type },
        });
        return false;
      }
    }

    // Fetch-merge-save: merge any remote changes before writing to prevent overwrites.
    //
    // ⚠️ NO "SAVE LOCAL ANYWAY" ANY MORE (audit C4). Every failure here REFUSES the write.
    // A read that failed after the probe said `changed` (or could not say) means a remote
    // nobody has seen, and Drive has no write precondition: the upload below would replace
    // it, and a peer's envelope-only write (a join's wrap, an invite) never comes back on
    // its own. Transport failures keep the intent in the offline queue exactly as a failed
    // WRITE does, so the reconnect re-runs this save, read first.
    let probeRevision: string | null = null;
    try {
      try {
        ({ probeRevision } = await fetchAndMergeRemote({ readOnUnknown: true }));
      } catch (e) {
        // The user's Force Save over a TORN LOCAL file (audit C13): the "remote" is this
        // device's own unreadable copy, so writing the document over it IS the repair.
        // Exactly one class qualifies; everything else falls to the refusal below.
        const repairable =
          opts.repairCorruptLocal === true &&
          provider.type === 'local' &&
          e instanceof CorruptPayloadError &&
          !e.keyMayBeWrong;
        if (!repairable) throw e;
        clearRemoteUnreadable();
        logEvent({
          level: 'warn',
          surface: 'sync-save',
          message: 'Force Save writing over a corrupt local pod file',
          context: { action: 'force-save-over-corrupt-local', error_code: e.step },
        });
      }
    } catch (e) {
      // ⚠️ ONE EXCEPTION, AND IT IS THE WHOLE REASON THIS BRANCH EXISTS.
      //
      // "Save local anyway" is right when the merge failed for a transport
      // reason: the remote is still there, and the next save re-merges. It is
      // catastrophic when the remote could not be READ INTO MEMORY, because
      // the write below replaces the whole file with a base built from a doc
      // that provably does not contain it — silently destroying every peer edit
      // that lived only in the remote copy, and then certifying the result as
      // the new baseline.
      //
      // This became reachable when the payload paths stopped raising the fatal
      // overlay: before that the user could not generate mutations, so no
      // debounced save could fire. Keeping the session usable means the save
      // path has to refuse instead.
      if (isRemoteBlocker(e)) {
        // ⚠️ ANY blocker, not a list of classes. A `PodLineageError` reaching
        // here (the terminus-3 guard throws OUTSIDE the try below it) used to
        // fall through to "save local anyway", which writes this device's
        // PRE-COMPACTION document — and an envelope with no `podLineage` — over
        // the compacted remote, undoing the compaction for the whole family.
        console.error(
          '[syncService] doSave: remote unreadable or unmergeable — refusing to overwrite it',
          e
        );
        // THROW, do not `return false`. A bare false skips the catch below,
        // which is the only caller of `recordSaveFailure` — the mechanism that
        // increments the failure count, raises the save-failure banner and
        // drives the sidebar indicator. Without it a whole session of edits
        // went unsaved with nothing on screen, and `forceSaveWithTimeout` read
        // the false as "nothing to save" and let sign-out delete the local DB.
        // Arm the breaker for a blocker that reached us unlatched. The
        // terminus-3 lineage guard throws before `fetchAndMergeRemote`'s own
        // try, so nothing had latched it; without this the next tick repeats
        // the whole download.
        if (e instanceof PodLineageError && !isRemoteBlocked()) noteLineageBlocked(e);
        throw e;
      }
      if (e instanceof SaveRefusedError) throw e;
      // A READ failure. Abort quietly if the session moved underneath it: the failure
      // belongs to a provider this save no longer serves.
      if (!stillCurrent()) return abort('read');
      at.phase = 'read';
      const cls = classifyReadFailure(e);
      console.warn(
        `[syncService] doSave: pre-save read failed (${cls.kind}) — refusing a blind write`,
        e
      );
      if (cls.kind === 'transient') {
        // Offline, slow or a Google blip: the same contract as a queued WRITE. The intent
        // goes in the queue with its class and this is not counted as a failure (nobody is
        // shown a red banner for a slow or absent connection); the next trigger re-runs
        // this save, read first. A `timeout` marker still escalates through the flush
        // streak (`offlineQueue` `'timeout-requeued'`).
        enqueueOfflineSave(cls.reason);
        pendingOutcome = 'transient';
        updateState({ isSyncing: false, saveQueued: true });
        logEvent({
          level: 'info',
          surface: 'sync-save',
          message: 'pre-save read failed offline; write refused and queued',
          context: {
            action: 'read-failed-queued',
            error_code: cls.reason,
            ...(cls.httpStatus !== undefined ? { http_status: cls.httpStatus } : {}),
            provider_type: provider.type,
          },
        });
        return false;
      }
      // Auth: queued too (the token-acquired trigger flushes it) AND counted, exactly like
      // an auth-rejected write, so the reconnect banner can appear.
      if (cls.kind === 'auth') enqueueOfflineSave('auth');
      throw e;
    }
    if (!stillCurrent()) return abort('merge');

    // Re-encrypt the Automerge doc with the family key and update the envelope
    const inviteKeyCount = currentEnvelope?.inviteKeys
      ? Object.keys(currentEnvelope.inviteKeys).length
      : 0;
    if (inviteKeyCount > 0) {
      console.warn('[syncService] doSave: writing envelope with', inviteKeyCount, 'invite key(s)');
    }
    // The worker serializes + encrypts the doc → base64 payload; main assembles
    // the envelope (keys never leave main for the upload path).
    // #65: `exportedHeads` are the heads of EXACTLY these serialized bytes — the
    // only sound Drive-baseline value on the write path.
    const {
      payload,
      heads: exportedHeads,
      lineage,
      hasCounters,
    } = await docClient.exportEncryptedPayload();
    if (!stillCurrent()) return abort('export');
    // The envelope as it stands NOW (same family, checked just above): the merge may have
    // adopted a peer's keys into it, and writing the entry snapshot would drop them.
    const envelopeToWrite = currentEnvelope as BeanpodFileV4;
    const fileContent = reEncryptEnvelope(envelopeToWrite, payload, lineage, { hasCounters });
    // Requirement 15: the fingerprint of the envelope AS HELD (its canonical text is taken in
    // this same tick, so it describes exactly these bytes), never of `fileContent`:
    // `reEncryptEnvelope` restamps `version` and `writerVersion`, and the written file's
    // fingerprint would never match ours again after an app update. Before the write, so no
    // await sits between the acknowledgement and its commit.
    const envelopeFp = await envelopeFingerprintOrNull(envelopeToWrite);
    if (!stillCurrent()) return abort('fingerprint');
    const fileBytes = utf8ByteLength(fileContent);
    at.bytes = fileBytes;
    // The writer says which version it ACTUALLY chose. Calling the pure
    // derivation a second time is not a second implementation: the logic has
    // one home, and a second call cannot disagree with the first.
    // ⚠️ `undefined` AND `null` ARE DIFFERENT ANSWERS HERE, and that difference
    // IS the alarm. `null` is the worker saying "this document has no lineage"
    // (a never-compacted family, the overwhelmingly common case). `undefined`
    // can only mean the field did not arrive at all — the worker stopped
    // returning it, or a boundary dropped it — and THAT is the silent failure
    // this event exists to catch, because `beanpodVersionFor(undefined)` then
    // derives 4.0 for a document that may well be compacted. Deriving both
    // halves from the same optional (the first cut) made `version=4.0` occur
    // exactly when `seq=none`, so the stated alarm could never fire.
    const seqDetail = lineage === undefined ? 'missing' : lineage === null ? 'none' : lineage.seq;
    const versionDetail = `version=${beanpodVersionFor(lineage ?? null, { hasCounters })},seq=${seqDetail}`;

    // INVARIANT (ADR-032 addendum, 2026-07-15): every save writes the FULL compacted
    // base. Change-log/delta chunks were retired on the strength of this — the base
    // is the sole authoritative, always-current copy every peer reads. Do NOT
    // coalesce, skip, or reduce the frequency of this write without first
    // re-introducing a delta mechanism AND re-deriving the convergence argument,
    // or a peer can silently miss another device's edits.
    //
    // Single-flight `save()` (ADR-032 addendum 2026-10-06, #127) is consistent with
    // this: it coalesces concurrent save REQUESTS, never edits. Every caller is covered
    // by a run whose read-merge and export START after the call, so every edit made
    // before any `save()` call is in a published full base no later than before; the
    // only runs folded are ones that would have exported identical-or-older state.
    // A dirty-skip (not uploading at all) remains forbidden.
    bumpOpenCycle('driveWrite'); // counted per attempt; no-op outside an open window
    // Capture BEFORE the awaits below. `currentProvider` is a nullable module var
    // that `reset()` / `disconnect()` clear with no serialization against an
    // in-flight save — sign-out explicitly abandons a still-running `doSave`. If the
    // catch handler dereferenced it after that, the handler itself would throw and
    // turn a write that actually reached Drive into a reported save failure.
    // C1: capture the provider we write THROUGH. A sign-out / family-switch can
    // null or swap `currentProvider` during this multi-second write; committing our
    // baseline into the NEW family's state afterwards would poison it (the module
    // baseline is family-untagged). Learn/commit ONLY while the active provider is
    // still the one we wrote through.
    const providerAtWrite: StorageProvider = provider;
    const providerTypeForDiag = providerAtWrite.type;
    const familyIdAtWrite = familyId;
    // Round 4: a key swap can land inside the write too (the hold epoch moves BEFORE the worker
    // is handed the other family's key). The write landed, but its marker and baseline describe
    // the old family: never learn or commit them into what is now another family's worker.
    const epochAtWrite = holdEpoch;
    /** The provider we wrote through is still active and no key swap landed since. */
    const writeStillCurrent = (): boolean =>
      currentProvider === providerAtWrite && holdEpoch === epochAtWrite;
    at.phase = 'write';
    // C14b: the write returns its own resulting revision IN the response. Narrow
    // the `WriteAck | void` union explicitly at this ONE site.
    at.writeStartMs = performance.now();
    // R2.10: the stamp rides with the content (null, the plain upload, while the flag is off).
    const ack = await providerAtWrite.write(fileContent, writeStampFor(exportedHeads, lineage));
    // ⚠️ AFTER THE ACK, NOT BEFORE. Emitting beside the derivation logged a
    // version that had not landed, and committed the transition memo with it —
    // so a failed first post-compaction save reported a 5.0 write that never
    // happened AND silenced the one that eventually did.
    //
    // ⚠️ A QUEUED WRITE IS NOT A SAVE. The provider catches a network failure,
    // enqueues the bytes and returns — so without this the function ran on to
    // `recordSaveSuccess()` and stamped a fresh "Last Saved" for a write that
    // never left the device. An offline user was told their work was on Drive.
    //
    // Return `false` (a save that did not land) rather than throwing: the queue
    // holds the intent, the reconnect re-runs this save through the normal path,
    // and there is nothing here for a person to act on yet.
    if (ack?.queued === true) {
      // The provider queues only on a transient failure (`queuedReason: TransientFailure`).
      pendingOutcome = 'transient';
      updateState({ isSyncing: false, saveQueued: true });
      logEvent({
        level: 'info',
        surface: 'sync-save',
        message: 'save queued offline — not recorded as saved',
        context: {
          action: 'save-queued',
          provider_type: providerTypeForDiag,
          detail: ack.queuedReason,
          ...writePerf(),
        },
      });
      return false;
    }
    // ⚠️ BELOW THE QUEUE GATE, AND THAT ORDERING IS THE FIX. Both of these
    // describe a write that LANDED, and both were being run for writes that
    // merely went into the offline queue. `noteWrittenVersion` is a ONE-SHOT
    // memo — it early-returns on a repeated `detail` — so a queued write spent
    // the version transition, and the real save that followed on reconnect
    // emitted nothing: the single event that says "this family is now writing
    // 5.0 files" was consumed by a write that never left the device. And
    // `recordPersistedBytes` reported bytes to the registry usage signal for a
    // file nobody received.
    //
    // The family id is still the one captured BEFORE the write
    // (`familyIdAtWrite`): `currentEnvelope` is module state that `reset()`
    // nulls, the write takes seconds, and a sign-out landing inside it would
    // make this a TypeError on the SUCCESS path — reported by `doSave`'s catch
    // as a failed save for a write that actually landed, with no baseline
    // committed. Same hazard C1 guards for the provider below.
    noteWrittenVersion(versionDetail, familyIdAtWrite);
    recordPersistedBytes(fileBytes); // capture size for the registry usage signal
    // R2.9: the write terminus. A landed write raises the Drive floor (the worker refuses
    // another family's database, or heads its document lacks).
    noteConfirmedWrite({
      familyId: familyIdAtWrite,
      heads: exportedHeads,
      lineage,
      contentId: ack?.contentId,
    });
    // R3.13: a restore point, at most daily, from THIS save's own revision (fire-and-forget;
    // inert while the flag is off or the provider keeps no revisions).
    noteSavedRevision({
      provider: providerAtWrite,
      familyId: familyIdAtWrite,
      headRevisionId: ack?.headRevisionId,
    });

    // ⚠️ DID ANOTHER WRITER LAND INSIDE OUR WINDOW? (audit C4) Drive has no write
    // precondition, so a peer's upload between our probe and our write is overwritten with
    // neither side knowing. Our own write moves `version` by one; more means something else
    // landed in between. The overwritten bytes cannot be read back from the file, so this
    // does not pretend to recover them: it refuses to certify a baseline it cannot vouch
    // for and re-merges once, which publishes again only if the re-read shows we lack
    // something. The peer still holds its edit and re-pushes it on its next save.
    // Requirement 12: Drive also advances `version` on its own, so an advance above one
    // with a content id on the ack is `own-bytes`: certified like a clean write, and the
    // re-merge's probe then settles it on content for the price of one metadata call.
    const write = classifyWriteAdvance(probeRevision, ack ?? null);

    if (!writeStillCurrent()) {
      // A family switch or a key swap landed mid-write — do not touch the baseline (C1).
    } else if (write.kind === 'raced') {
      logEvent({
        level: 'warn',
        surface: 'sync-save',
        message: 'write raced another writer; re-merging',
        context: {
          action: 'write-raced',
          provider_type: providerTypeForDiag,
          detail: `advance=${write.advance}`,
          ...writePerf(),
        },
      });
      // Round 3: the baseline is LEFT AS IT WAS (the probe's revision), not nulled. Not
      // `learnRemoteMarker(ack)` either: that would make the re-merge's probe answer
      // 'unchanged' and skip the very read it exists for. The old revision differs from the
      // file's, so the re-merge reads, compares the remote's heads with ours in the worker,
      // and only then commits a baseline (its merge terminus) or publishes (dirty). Nulling
      // here made every open until then a full read and dropped the persisted row for nothing.
      scheduleRaceRemerge(providerAtWrite);
    } else if (write.kind !== 'no-ack') {
      // Round 3: the success-path counterpart of `write-raced`, so the race RATE is measurable.
      // An own-bytes write logs it from its re-merge, once the probe says which way it went.
      if (write.kind === 'clean') {
        const detail = `advance=${write.advance ?? 'unknown'}`;
        const context = { action: 'write-advance', provider_type: providerTypeForDiag, detail };
        logEvent({
          level: 'info',
          surface: 'sync-save',
          message: 'write landed',
          context: { ...context, ...writePerf() },
        });
      }
      // Terminus 3 (C10): the file IS what we just wrote. Learn our own write's
      // revision (and content id) and commit — for Drive this REPLACES the old
      // post-write metadata read, removing one network round-trip per save.
      learnRemoteMarker(write.marker);
      // `?? null` is the same fail-safe every other call site applies: an older or
      // partial worker double omits `heads`, and `headsFingerprint(undefined)`
      // would throw HERE — after the upload already landed — converting a
      // successful save into a reported failure that advances the save-failure
      // escalation ladder.
      commitRemoteBaseline(exportedHeads ?? null, envelopeFp);
      noteCachePushed(familyIdAtWrite);
      if (write.kind === 'own-bytes') scheduleRaceRemerge(providerAtWrite, write.advance);
    } else if (providerAtWrite.getRemoteMarker) {
      // Drive write whose ack body was unparseable: RE-PROBE the real revision
      // rather than nulling the basis. Nulling would re-download our own 2-3MB
      // write on the next poll AND false-block a non-force syncNow with "File has
      // newer data". One extra metadata call, only on a rare malformed 2xx.
      try {
        const marker = await providerAtWrite.getRemoteMarker();
        if (writeStillCurrent()) {
          // Requirement 13: and NO content id, for the same reason as the null heads
          // below. A content id here could make a later probe answer `unchanged` on
          // bytes a peer wrote in the gap; without one the probe compares `version`.
          learnRemoteMarker({ ...marker, contentId: null });
          // NOT `exportedHeads`. This revision was probed AFTER our write, so a peer
          // may have written in the gap — pairing their revision with our heads would
          // certify a (revision, heads) pair that never existed on Drive, and the next
          // in-window open would skip past their edits. `null` costs one extra read,
          // which is what every other uncertain branch of this design costs. No envelope
          // fingerprint either, for the same reason: the clean skip stays off until a
          // commit we can vouch for.
          commitRemoteBaseline(null, null);
        }
      } catch (e) {
        console.warn(
          '[syncService] doSave: post-write marker re-probe failed — baseline not advanced (next open re-reads):',
          e
        );
        logEvent({
          level: 'warn',
          surface: 'sync-save',
          message: 'post-write marker re-probe failed — baseline not advanced',
          error: e instanceof Error ? e : undefined,
          context: { action: 'post-write-probe-failed', detail: providerTypeForDiag },
        });
      }
    } else {
      // Non-Drive provider (no revision): refresh the in-memory MTIME basis ONLY —
      // stops a local-file poll re-reading its own write. Never a persisted baseline.
      // The write itself landed, and a local/native file IS the family file, so the
      // cache it replayed is pushed: clear the marker here as the Drive branch does.
      noteCachePushed(familyIdAtWrite);
      try {
        const postWriteTimestamp = await providerAtWrite.getLastModified();
        if (postWriteTimestamp && writeStillCurrent()) {
          learnRemoteMarker({ revision: null, modifiedTime: postWriteTimestamp });
        }
      } catch (e) {
        console.warn(
          '[syncService] doSave: post-write getLastModified fallback failed — next save may re-fetch our own write; check token/network:',
          e
        );
        logEvent({
          level: 'warn',
          surface: 'sync-save',
          message: 'post-write mtime fallback failed — next save may re-fetch',
          error: e,
          context: { action: 'post-write-timestamp-failed', detail: providerTypeForDiag },
        });
      }
    }

    updateState({ isSyncing: false, lastError: null, saveQueued: false });
    noteSaveLanded(queueSeqAtEntry);

    // Track save success
    recordSaveSuccess();

    // Notify subscribers of save timestamp
    const timestamp = new Date().toISOString();
    saveCompleteCallbacks.forEach((cb) => cb(timestamp));

    return true;
  } catch (e) {
    const errorMsg = (e as Error).message;
    updateState({ isSyncing: false, lastError: errorMsg });
    recordSaveFailure(errorMsg, e);
    // `auth` by ERROR CLASS in either phase: the Drive provider throws `TokenExpiredError` from
    // the WRITE phase too (`writeWithAuthRetry`, a 401 whose silent refresh failed), and that is
    // the auth case the confirm's "reconnect Google" sentence exists for. `transient` only from a
    // read (a transient read returned above, so here it means the classifier saw a network-shaped
    // error); a thrown write failure of any other class is `error`, never "offline".
    const cls = classifyReadFailure(e);
    pendingOutcome = cls.kind === 'auth' ? 'auth' : at.phase === 'read' ? cls.kind : 'error';
    // ONE event per failed save, classified by phase, so a single `sync-save` filter
    // gives the refusal and failure rates (audit C4/C12).
    const httpStatus = e instanceof DriveApiError ? e.status : undefined;
    const action =
      e instanceof SaveRefusedError
        ? e.code
        : isRemoteBlocker(e)
          ? 'refused-remote-blocked'
          : at.phase === 'read'
            ? 'refused-read-failed'
            : at.phase === 'merge'
              ? 'merge-failed'
              : 'write-failed';
    logEvent({
      level: 'warn',
      surface: 'sync-save',
      message: 'save failed',
      error: e instanceof Error ? e : undefined,
      context: {
        action,
        error_code: saveErrorCode(e),
        ...(httpStatus !== undefined ? { http_status: httpStatus } : {}),
        provider_type: provider.type,
        ...writePerf(),
      },
    });
    return false;
  }
}

/**
 * A write landed and was certified (terminus 3) from a document that replayed this family's
 * cache cleanly, so whatever an earlier session left unpushed in that cache is now in the
 * family file: drop the `unpushed-at-signout` marker, or a later "forget family" warns about
 * work that has since been pushed. Best-effort and never throws: a landed save must never be
 * reported as failed over a marker (round 3).
 */
function noteCachePushed(familyId: string): void {
  try {
    if (!docClient.documentHoldsCacheOf(familyId)) return;
    clearUnpushedAtSignOutMarker(familyId);
  } catch (e) {
    logEvent({
      level: 'warn',
      surface: 'sync-save',
      message: 'unpushed-at-signout marker not cleared after a save',
      error: e instanceof Error ? e : undefined,
      context: {
        action: 'marker-clear-failed',
        error_code: e instanceof Error ? e.name : 'unknown',
      },
    });
  }
}

/** One race re-merge at a time; cleared by `reset()`. */
let raceRemergeArmed = false;
/** The `version` advance an own-bytes write waits for the re-merge to confirm, or null. */
let raceConfirmAdvance: number | null = null;

/**
 * Re-read and merge once after a raced write (the `write-raced` branch of `doSave`).
 * Runs the ordinary merge, which arms a publish only when the re-read leaves us dirty — so
 * a false positive (a metadata change bumping `version`) costs one read, never a loop of
 * writes. Waits behind a running save; dropped if the provider changed meanwhile.
 *
 * `confirmAdvance` (requirement 12): an own-bytes write already committed its ack, so the
 * merge's probe compares content and reads only when a peer wrote after us; the outcome is
 * logged as `write-advance` with `confirmed=own-bytes|peer-after`.
 */
function scheduleRaceRemerge(
  provider: StorageProvider,
  confirmAdvance: number | null = null
): void {
  if (confirmAdvance !== null) raceConfirmAdvance = confirmAdvance;
  if (raceRemergeArmed) return;
  raceRemergeArmed = true;
  setTimeout(() => {
    void (async () => {
      try {
        const inFlight = saveFlight.pending();
        if (inFlight) await inFlight.catch(() => false);
        if (currentProvider !== provider || !raceRemergeArmed) return;
        const merged = await fetchAndMergeRemote({ readOnUnknown: true });
        logWriteConfirmed(merged.probeStatus);
      } catch (e) {
        // Blockers latch and report themselves; anything else is logged here.
        if (!isRemoteBlocker(e)) {
          logEvent({
            level: 'warn',
            surface: 'sync-save',
            message: 'race re-merge failed',
            error: e instanceof Error ? e : undefined,
            context: {
              action: 'race-remerge-failed',
              error_code: e instanceof Error ? e.name : 'unknown',
            },
          });
        }
      } finally {
        raceRemergeArmed = false;
        raceConfirmAdvance = null;
      }
    })();
  }, 0);
}

/** An own-bytes write's `write-advance`, once its re-merge probe has answered. */
function logWriteConfirmed(probeStatus: ChangeStatus | null): void {
  if (raceConfirmAdvance === null) return;
  // Drive still holds our upload => own bytes; other bytes => a peer wrote after us.
  const confirmed =
    probeStatus === 'unchanged'
      ? 'own-bytes'
      : probeStatus === 'changed'
        ? 'peer-after'
        : 'unverified';
  const context = {
    action: 'write-advance',
    detail: `advance=${raceConfirmAdvance};confirmed=${confirmed}`,
  };
  logEvent({ level: 'info', surface: 'sync-save', message: 'write landed', context });
}

/**
 * Load the raw file content from the storage provider.
 * Returns the raw text, or null if the file is empty/missing.
 *
 * `probed` (requirement 14): the `remoteChanged()` answer that decided this read
 * (the poll's `changed`, the open guard's probe). It becomes the pending marker
 * with the commit counter IT sampled, so the load does not probe Drive again.
 * Anything not answered by `remoteChanged()` in this module is re-probed.
 *
 * `ticket`: receives the read this call registers. The caller settles exactly
 * that read with `confirmRemoteMerged(ticket.read, ...)` or
 * `rollbackRemoteMarker(ticket.read)`, so an overlapping read can never
 * consume it. A read nobody settles stays outstanding until the next reset.
 */
export async function load(
  opts: { probed?: ChangeResult; ticket?: ReadTicket } = {}
): Promise<string | null> {
  if (!currentProvider) {
    updateState({ lastError: 'No file configured' });
    return null;
  }

  updateState({ isSyncing: true, lastError: null });
  const providerTypeAtLoad = currentProvider.type;

  try {
    // Only the web (handle-based) LocalStorageProvider needs a permission check
    // before reading; CapacitorFileProvider (native) has no handle and skips it
    // (see doSave). Gating on `instanceof` avoids the handle-only getHandle().
    if (currentProvider instanceof LocalStorageProvider) {
      const localProvider = currentProvider;
      const hasPermission = await verifyPermission(localProvider.getHandle(), 'read');
      if (!hasPermission) {
        updateState({ isSyncing: false, lastError: 'Permission denied' });
        return null;
      }
    }

    const providerTypeForDiag = currentProvider.type; // see doSave — capture before the awaits
    // C13: sample the marker STRICTLY BEFORE the download, inside this same try so
    // the NotFoundError/404 classification below still governs. A committed baseline
    // can then only ever describe content we actually merged — a peer write landing
    // AFTER this probe advances the counter, so the NEXT open reads (safe). This
    // ordering is LOAD-BEARING: it looks like a harmless reorder and it is not.
    // Non-throwing: a probe failure leaves `pending.marker` null (=> the confirm
    // commits no revision) and must NOT fail the load; the read proceeds and
    // re-raises any real auth error.
    //
    // ⚠️ REQUIREMENT 17: the marker goes into `pendingMarker` ONLY, and
    // `remoteBaseline` is left exactly as it was. Learning it here (as this did
    // until 2026-11-15) made a debounced save firing mid-download answer
    // 'unchanged' and upload a stale document without the lineage guard running.
    // The store calls `confirmRemoteMerged()` straight after its merge, or
    // `rollbackRemoteMarker()` on every other exit, each with THIS read's ticket.
    // The commit counter is sampled BEFORE the probe await, so a commit landing
    // during the probe also supersedes.
    const reusedSeq = opts.probed ? probeCommitSeqs.get(opts.probed) : undefined;
    if (opts.probed) probeCommitSeqs.delete(opts.probed); // one load per probe
    const pending: PendingRead = { marker: null, commitSeq: reusedSeq ?? baselineCommitSeq };
    pendingMarker = pending; // the newest read: an older one still in flight is superseded
    openReads.add(pending);
    if (opts.ticket) opts.ticket.read = pending;
    try {
      pending.marker =
        opts.probed && reusedSeq !== undefined ? markerOf(opts.probed) : await probeRemoteMarker();
    } catch (e) {
      // Not the load's failure: the read below proceeds and re-raises any real error.
      console.warn(
        '[syncService] load: pre-read marker probe failed — no change-detection baseline, callers do a full read; check Drive token/network:',
        e
      );
      logEvent({
        level: 'warn',
        surface: 'sync-load',
        message: 'pre-read marker probe failed — no change-detection baseline',
        error: e,
        context: { action: 'pre-read-probe-failed', detail: providerTypeForDiag },
      });
    }

    bumpOpenCycle('driveRead'); // counted per attempt; no-op outside an open window
    const text = await currentProvider.read();

    if (!text) {
      updateState({ isSyncing: false, lastError: null });
      return null;
    }
    recordPersistedBytes(utf8ByteLength(text)); // capture size for the registry usage signal

    updateState({ isSyncing: false, lastError: null });
    return text;
  } catch (e) {
    // Every exit is logged (audit C12): a load failure used to leave only `lastError`,
    // which nothing outside the session can read.
    const httpStatus = e instanceof DriveApiError ? e.status : undefined;
    const logLoadFailure = (action: string): void =>
      logEvent({
        level: 'warn',
        surface: 'sync-load',
        message: 'pod read failed',
        error: e instanceof Error ? e : undefined,
        context: {
          action,
          error_code: e instanceof Error ? e.name : 'unknown',
          ...(httpStatus !== undefined ? { http_status: httpStatus } : {}),
          ...(providerTypeAtLoad ? { provider_type: providerTypeAtLoad } : {}),
        },
      });
    // ⚠️ THE TYPED ERROR, not a message substring. The File System Access read throws a
    // `NotFoundError` DOMException for a file that is gone — an EMPTY pod, not a failure.
    // The `message.includes('JSON')` that sat beside it matched nothing the read path
    // throws (it returns raw text; parsing happens later, with its own typed errors) and
    // could only ever turn an unrelated error whose text mentioned JSON into a silent
    // "no file".
    if (e instanceof Error && e.name === 'NotFoundError') {
      logLoadFailure('read-not-found');
      updateState({ isSyncing: false, lastError: null });
      return null;
    }
    if (e instanceof DriveApiError && e.status === 404) {
      logLoadFailure('read-not-found');
      updateState({ isSyncing: false, lastError: `DriveApiError:404:${(e as Error).message}` });
      return null;
    }
    logLoadFailure('read-failed');
    updateState({ isSyncing: false, lastError: (e as Error).message });
    return null;
  }
}

/**
 * Read the family's mirrored Drive refresh tokens straight from the REMOTE
 * `.beanpod`, merging nothing.
 *
 * WHY THIS EXISTS. A device can be in a state where it reads Drive perfectly
 * well but must not MERGE what it reads — a lineage mismatch after a compaction
 * is exactly that state, and it LATCHES for the session. Its local Drive token
 * may meanwhile be dead, and the doc copy it would normally self-heal from is in
 * the document it is refusing to merge. Without this the only way out is a
 * consent screen, which is the storm this whole work exists to stop.
 *
 * WHAT IT DELIBERATELY IS NOT. Not a general "read the remote document" helper.
 * It yields credentials for one collection and nothing else, so it cannot be
 * mistaken for — or quietly grown into — a second sync path sitting next to the
 * one that is refusing to run. See `docClient.readDriveConnections`.
 *
 * It reads through the provider DIRECTLY rather than through `load()`: `load()`
 * samples and rewrites the change-detection marker and mutates `isSyncing` /
 * `lastError`, so routing a side-channel read through it would let a token
 * lookup move the sync baseline and paint the pod's error slab.
 *
 * `null` means COULD NOT READ (no provider, no key, network, a payload this
 * build cannot parse); `[]` means read fine and the family mirrors nothing. The
 * caller needs that difference — one is a degradation worth counting, the other
 * is an ordinary answer.
 *
 * Never throws. The Drive provider acquires its token with `getValidTokenSilent`
 * on every path, so this can never surface a consent screen of its own; that is
 * a property of the provider, not something re-asserted here.
 */
export async function readRemoteDriveConnections(): Promise<DriveConnection[] | null> {
  // ⚠️ GOOGLE DRIVE ONLY, and the guard is not defensive tidiness. This is a
  // GOOGLE-TOKEN side channel: without the check it would call `read()` on
  // whatever provider happens to be installed, including the LOCAL file
  // provider. A local read whose OS handle has gone stale or unpermissioned is
  // classified `clearHandle: true`, which WIPES the family's file-handle binding
  // — a token lookup destroying the user's link to their own pod. This
  // function's whole reason for existing is a mirrored Drive credential, so a
  // non-Drive provider has nothing here worth the risk.
  if (currentProvider?.type !== 'google_drive' || !hasFamilyKey()) return null;
  try {
    const text = await currentProvider.read();
    if (!text) return null;
    const envelope = parseBeanpodV4(text);
    // `quiet`: a failure here is a missed self-heal the caller already counts,
    // not a doc-worker incident, and this runs while the pod is latched — the
    // one moment the user is least served by another error surface.
    const { connections } = await docClient.readDriveConnections(envelope, { quiet: true });
    return connections;
  } catch (e) {
    // Classified and counted, never console-only. `info`, not `warn`: the
    // expected reason is a wholly dead credential, which is an ordinary state
    // for the device this runs on and the caller already emits
    // `remote-read-unavailable` for it. What would be invisible otherwise is a
    // read failing for some OTHER reason — an unparseable payload, a Drive 5xx —
    // and `error_code` is what separates the two.
    logEvent({
      level: 'info',
      surface: 'drive-token-silent-reconnect',
      message: 'remote beanpod read failed during token recovery',
      // A DIFFERENT `action` from the caller's `remote-read-unavailable`, which
      // fires for the same attempt: sharing it would double-count the exact
      // ratio step 3 is judged on. This one says WHY the read could not run.
      context: {
        action: 'remote-read-threw',
        error_code: e instanceof Error ? e.name : 'unknown',
      },
      error: e instanceof Error ? e : undefined,
    });
    return null;
  }
}

/**
 * Open file picker to select an existing sync file, read it, and configure as sync target.
 */
/**
 * ONE failure shape for the three file readers.
 *
 * A blocker (a file from a NEWER beanies, a torn read) travels out as
 * `payloadError` and **only** as `payloadError`. It is deliberately NOT mirrored
 * into `lastError`.
 *
 * ⚠️ THIS COMMENT USED TO SAY THE OPPOSITE, and the code it described made a
 * refusal read as a success. `lastError` is the POD's error channel: it is
 * mirrored into `syncStore.error` and rendered by the sync-failure slab, which
 * carries **Reconnect Drive** and **Force Save** buttons. Putting "this file was
 * saved by a newer beanies" there, over a family that is still open and
 * unchanged, offered to force-save your way out of a file that was never loaded.
 * A refused PICK is not a broken POD.
 *
 * The consequence, and the contract every reader owes: **a `payloadError` arm
 * must come BEFORE the `syncStore.error` arm**, because for exactly the files
 * that most need a sentence, `syncStore.error` is now empty. The non-blocker arm
 * below still sets `lastError`, which is what keeps a torn or non-JSON file
 * speaking.
 */
function openFileFailure(e: unknown): OpenFileResult {
  if (isRemoteBlocker(e)) {
    // ⚠️ `lastError: null`, NOT omitted. A stale sentence from an earlier
    // attempt is still mirrored into `syncStore.error` and would render the
    // amber slab behind the refusal. Same reasoning as the `AbortError` arm.
    // `isSyncing: false` is load-bearing too: dropping it wedges the picker.
    updateState({ isSyncing: false, lastError: null });
    // ⚠️ THE PICKER SURFACES WERE DARK. Only the poll, the rebind and the
    // Drive join reached the firehose, so "a person picked a file this build
    // cannot read" was unmeasurable on the three paths a person actually uses.
    // `warning`, never a page: updating an app is not an incident.
    reportError({
      surface: 'pod-load-failure',
      message: `Picked file not readable: ${e.blockCode}`,
      error: e,
      severity: 'warning',
      context: {
        action: 'picked-file-unreadable',
        error_code: e.blockCode,
        ...(e.blockDetail ? { detail: e.blockDetail } : {}),
      },
    });
    return { success: false, payloadError: e };
  }
  updateState({ isSyncing: false, lastError: (e as Error).message });
  return { success: false };
}

export async function openAndLoadFile(): Promise<OpenFileResult> {
  // ⚠️ CANCEL, BUT PUT IT BACK (audit C12). The cancel buys a quiet window while the
  // picker is open; it is not a decision that the current family's pending save was
  // unwanted. Every exit here leaves the session exactly as it was — a cancelled pick, an
  // empty or unreadable file, or a picked file still waiting for its password (which the
  // person may abandon) — so its pending save comes back. A later cross-family decrypt is
  // covered by `holdSaves`, and `doSave` refuses a family/provider mismatch regardless.
  const armed = cancelPendingSave();
  const result = supportsFileSystemAccess()
    ? await openAndLoadFileWithPicker()
    : await openAndLoadFileFallback();
  if (armed) triggerDebouncedSave();
  return result;
}

async function openAndLoadFileWithPicker(): Promise<OpenFileResult> {
  try {
    const handles = await window.showOpenFilePicker({ multiple: false });
    const handle = handles[0];
    if (!handle) return { success: false };

    const provider = LocalStorageProvider.fromHandle(handle);
    updateState({ isSyncing: true, lastError: null });

    const text = await provider.read();
    if (!text) {
      updateState({ isSyncing: false, lastError: 'File is empty' });
      return { success: false };
    }

    // `parseBeanpodV4` validates the version itself and throws a typed error
    // for a newer file; the old pre-call that sniffed the version first was a
    // second full JSON.parse of the whole multi-megabyte file to read one field.
    const envelope = parseBeanpodV4(text);
    updateState({ isSyncing: false, lastError: null });
    return { success: false, needsPassword: true, fileHandle: handle, provider, envelope };
  } catch (e) {
    if ((e as Error).name === 'AbortError') {
      // `lastError: null` too: a stale string from a previous attempt is
      // mirrored into `syncStore.error` and would render behind the cancel.
      updateState({ isSyncing: false, lastError: null });
      return { success: false, cancelled: true };
    }
    return openFileFailure(e);
  }
}

/**
 * Fallback for openAndLoadFile when File System Access API is not available
 */
async function openAndLoadFileFallback(): Promise<OpenFileResult> {
  try {
    const file = await openFilePicker();
    // ⚠️ THIS IS THE DISMISSAL PATH ON EVERY SHIPPING PLATFORM. The File System
    // Access branch above needs `showOpenFilePicker`, which is Chromium desktop
    // only; iOS, Android and Safari all route here, and `openFilePicker`
    // resolves `null` from its `oncancel`. Marking only the other branch fixed
    // the red "import failed" for developers and nobody else.
    if (!file) {
      updateState({ isSyncing: false, lastError: null });
      return { success: false, cancelled: true };
    }

    if (!isPodFileName(file.name)) {
      updateState({ isSyncing: false, lastError: 'Please select a .beanpod or .json file' });
      return { success: false };
    }

    updateState({ isSyncing: true, lastError: null });
    const text = await file.text();

    if (!text.trim()) {
      updateState({ isSyncing: false, lastError: 'File is empty' });
      return { success: false };
    }

    const envelope = parseBeanpodV4(text);
    updateState({ isSyncing: false, lastError: null });
    return { success: false, needsPassword: true, envelope };
  } catch (e) {
    return openFileFailure(e);
  }
}

/**
 * Load a file that was dropped onto the drop zone (drag-and-drop).
 */
export async function loadDroppedFile(
  file: File,
  fileHandle?: FileSystemFileHandle
): Promise<OpenFileResult> {
  // Same contract as `openAndLoadFile`: the cancelled save is restored on every exit.
  const armed = cancelPendingSave();
  const result = await loadDroppedFileInner(file, fileHandle);
  if (armed) triggerDebouncedSave();
  return result;
}

async function loadDroppedFileInner(
  file: File,
  fileHandle?: FileSystemFileHandle
): Promise<OpenFileResult> {
  try {
    updateState({ isSyncing: true, lastError: null });
    const text = await file.text();

    if (!text.trim()) {
      updateState({ isSyncing: false, lastError: 'File is empty' });
      return { success: false };
    }

    const envelope = parseBeanpodV4(text);
    const provider = fileHandle ? LocalStorageProvider.fromHandle(fileHandle) : undefined;
    updateState({ isSyncing: false, lastError: null });
    return { success: false, needsPassword: true, fileHandle, provider, envelope };
  } catch (e) {
    return openFileFailure(e);
  }
}

/**
 * Register the docService persist callback to trigger debounced saves.
 * Called once at startup by syncStore.
 *
 * Also updates the local IndexedDB persistence cache on every change,
 * ensuring the cache is always fresh for fast startup on page refresh.
 */
export function registerDocPersistCallback(): void {
  // ADR-032: the worker now owns the cache persist (debounced internally after
  // every mutate/merge). Main only needs to (a) schedule the debounced Drive
  // save after each local change, and (b) surface worker cache-persist failures
  // to the durability banner. The old onDocPersistNeeded fan-out + main-thread
  // persistDoc/persistEnvelope/isCacheReady are gone.
  docClient.setLocalChangeHandler(() => triggerDebouncedSave());
  // Covers BOTH realms: the inline bridge routes its signals through
  // `docClient.receiveSignal` too (#100), so there is no second handler to wire.
  docClient.setCachePersistFailedHandler(setCachePersistFailed);
}

/**
 * Trigger a debounced save (for auto-sync).
 */
export function triggerDebouncedSave(): void {
  // When merging inside doSave(), suppress redundant save scheduling
  if (suppressAutoSave) return;
  // Held (a cross-family decrypt is mid-flight): remember, re-arm on release.
  if (saveHolds.size > 0) {
    heldSaveIntent = true;
    return;
  }

  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
  }

  saveDebounceTimer = setTimeout(() => {
    saveDebounceTimer = null;
    if (!currentFamilyKey || !currentEnvelope) {
      // Only log once to avoid console spam during init
      if (!noKeyWarnedOnce) {
        console.warn('[syncService] Auto-save skipped: no family key or envelope');
        noKeyWarnedOnce = true;
      }
      noteSaveDeferredNoKey('autosave');
      return;
    }
    save().catch((err) => {
      console.warn('[syncService] Auto-save failed:', err);
      recordSaveFailure((err as Error).message ?? 'Auto-save failed', err);
    });
  }, DEBOUNCE_MS);
}

/**
 * `saveNow` options. `skipIfClean` is for the tab-hide and `beforeunload` callers ONLY
 * (requirement 15): every other caller (sign-out, compaction, manual sync, the debounced
 * autosave, token recovery) uploads exactly as before.
 */
export type SaveNowOptions =
  { skipIfClean?: false } | { skipIfClean: true; trigger: CleanSkipTrigger };

/**
 * Cancel any pending debounced save and perform an immediate save.
 */
export async function saveNow(opts: SaveNowOptions = {}): Promise<boolean> {
  return (await saveNowDetailed(opts)).saved;
}

/** `saveNow()` with the reason it did not land; the unsaved-work probe's entry point. */
export async function saveNowDetailed(opts: SaveNowOptions = {}): Promise<SaveResult> {
  // The cancel's RETURN is the clean skip's debounce input: read after it, the timer is
  // always gone, and an armed save would be silently dropped.
  const debouncePending = cancelPendingSave();
  if (!currentFamilyKey || !currentEnvelope) {
    if (!noKeyWarnedOnce) {
      console.warn('[syncService] saveNow skipped: no family key or envelope');
      noKeyWarnedOnce = true;
    }
    noteSaveDeferredNoKey('save-now');
    return { saved: false, outcome: null };
  }
  // Decided BEFORE `saveFlight.call`, so the flag never enters the `SaveOptions` merge.
  if (opts.skipIfClean && (await skipCleanSave(debouncePending, opts.trigger))) {
    return { saved: true, outcome: null }; // Drive already holds everything we have
  }
  return saveDetailed();
}

/** Requirement 15: may this hide/unload save upload nothing? Logs the verdict. */
async function skipCleanSave(
  debouncePending: boolean,
  trigger: CleanSkipTrigger
): Promise<boolean> {
  const verdict = await evaluateCleanSkip(cleanSkipLocal(debouncePending), {
    // A failed heads probe answers `dirty`, which uploads.
    headsClean: async () => (await docPushedAgainst(remoteBaseline?.headsFp ?? null)) === 'clean',
    currentEnvelopeFp: () => envelopeFingerprintOrNull(currentEnvelope),
  });
  logCleanSkip(verdict, trigger);
  return verdict.skip;
}

/** The clean skip's local facts, read from module state in one tick. */
function cleanSkipLocal(debouncePending: boolean): CleanSkipLocal {
  return {
    debouncePending,
    saveInFlight: saveFlight.pending() !== null,
    mergeInFlight: remoteMergesInFlight.size > 0,
    savesHeld: saveHolds.size > 0 || heldSaveIntent,
    offlineQueued: hasPendingSave() || state.saveQueued,
    lastSaveFailed: consecutiveFailures > 0,
    remoteBlocked: remoteBlocked !== null,
    baselineEnvelopeFp: remoteBaseline?.envelopeFp ?? null,
  };
}

// Change-gated: a tab that hides every minute for the same reason says it once.
let cleanSkipDeclineGate = createChangeGate();

/** `sync-save` `skipped-clean` on every skip (the rate); a decline names its reason. */
function logCleanSkip(verdict: CleanSkipDecision, trigger: CleanSkipTrigger): void {
  const detail = verdict.skip
    ? `trigger=${trigger}`
    : `trigger=${trigger};reason=${verdict.reason}`;
  if (!verdict.skip && !cleanSkipDeclineGate(detail)) return;
  const action = verdict.skip ? 'skipped-clean' : 'skip-declined';
  const message = verdict.skip ? 'save skipped: Drive holds everything' : 'clean skip declined';
  logEvent({ level: 'info', surface: 'sync-save', message, context: { action, detail } });
}

let envelopeFpFailureLogged = false;

/**
 * Requirement 15: the envelope fingerprint for a baseline commit or the clean skip, or
 * null when it cannot be taken (null => the skip declines with `no-envelope-fp`). Callers
 * take it BEFORE an upload or a merge RPC, never between one and its baseline commit.
 */
export async function envelopeFingerprintOrNull(env: BeanpodFileV4 | null): Promise<string | null> {
  if (!env) return null;
  try {
    return await envelopeFingerprint(env);
  } catch (e) {
    if (!envelopeFpFailureLogged) {
      envelopeFpFailureLogged = true; // once per session: it fails the same way every time
      const error = e instanceof Error ? e : undefined;
      const context = { action: 'envelope-fp-failed' };
      logEvent({
        level: 'warn',
        surface: 'sync-save',
        message: 'envelope fingerprint failed',
        error,
        context,
      });
    }
    return null;
  }
}

/**
 * Cancel any pending debounced save.
 *
 * Returns whether one was actually cancelled, so a caller that cancels only to
 * get a quiet window can put the intent back afterwards. That return is not a
 * convenience: a publish armed by a merge and then dropped by an unrelated
 * reload has been fixed as a fresh bug three separate times (see
 * `reloadAllStores`), because "did anything need saving" was re-derived at each
 * call site from whichever branch that site happened to know about. Reading it
 * from the timer makes the answer true for every branch, including ones written
 * later. Cancelling and asking are the SAME call on purpose — two calls can
 * disagree if a save is armed between them.
 */
/**
 * Report the version this device ACTUALLY wrote, on transition only.
 *
 * The plan's central invariant has no other signal: a compacted document
 * written as 4.0 looks healthy to the whole fleet, because a guarded peer
 * parses it, reads `adopt-remote` and adopts. Transition-gated because a family
 * saves constantly and a per-save event would be a large fraction of the
 * firehose carrying one constant; `seq=missing` is the alarm (see the
 * derivation site).
 */
function noteWrittenVersion(detail: string, familyId: string | null | undefined): void {
  if (detail === lastVersionDetail) return;
  lastVersionDetail = detail;
  logEvent({
    level: 'info',
    surface: 'pod-version',
    message: 'pod written at version',
    context: { action: 'wrote', detail, ...(familyId ? { family_id: familyId } : {}) },
  });
}

export function cancelPendingSave(): boolean {
  if (!saveDebounceTimer) return false;
  clearTimeout(saveDebounceTimer);
  saveDebounceTimer = null;
  return true;
}

/**
 * Flush any pending debounced save immediately.
 */
export async function flushPendingSave(): Promise<void> {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
    if (!currentFamilyKey || !currentEnvelope) {
      console.warn('[syncService] Flush skipped: no family key or envelope');
      noteSaveDeferredNoKey('flush');
      return;
    }
    await save();
  }
}

/**
 * Disconnect from sync file
 */
export async function disconnect(): Promise<void> {
  cancelPendingSave();
  stopPolling();
  if (currentProvider) {
    const familyId = getActiveFamilyId();
    if (familyId) {
      await currentProvider.clearPersisted(familyId);
    }
    await currentProvider.disconnect();
  }
  currentProvider = null;
  currentProviderFamilyId = null;
  currentFamilyKey = null;
  currentEnvelope = null;
  // Same reason `reset()` and `setProvider()` do it: a baseline describing the OLD
  // file must not survive an unbind, or a coincidental revision match could grant a
  // skip against a file this service is no longer bound to. #65 widens the leak —
  // the surviving object also carries `headsFp` and a live `checkedAt`.
  remoteBaseline = null;
  // Requirement 17: the confirm LEARNS the pending marker, so an open read of the
  // OLD file must not survive into the next one.
  discardOpenReads();
  // ⚠️ AND THE BREAKER. It describes a file this service is no longer bound to,
  // and nothing else cleared it: `selectSyncFile`/`selectNativeLocalFile` assign
  // `currentProvider` directly, so a latch armed on the OLD pod survived a
  // disconnect and a rebind to a DIFFERENT one — after which `createNewFile` ->
  // `syncNow(true)` -> `doSave` threw the stale blocker, `loadFromFile` threw it
  // at entry, and only a page reload cleared it.
  clearRemoteUnreadable();
  updateState({
    isConfigured: false,
    fileName: null,
    lastError: null,
    saveQueued: false,
  });
}

/**
 * Check if sync is configured and has permission
 */
export async function hasPermission(): Promise<boolean> {
  if (!currentProvider) {
    return false;
  }
  return currentProvider.isReady();
}
