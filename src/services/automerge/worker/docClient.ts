/**
 * ADR-032 — the main-thread RPC client for the Automerge Web Worker.
 *
 * Owns the worker lifecycle + the typed request/response boundary:
 *   - lazy spawn + `ready` handshake (the worker's WASM top-level-await defers
 *     its message handler, so we wait for `{signal:'ready'}` before sending),
 *   - correlation-id request/response with a per-call timeout; a timed-out
 *     call's late reply is discarded by cid (never resolves a newer promise),
 *   - a worker `delta` is applied to the projection BEFORE the caller's promise
 *     resolves, so read-after-write is race-free,
 *   - worker perf samples are replayed through `perfTiming.record` (one shared
 *     telemetry buffer — the worker can't run the buffer itself),
 *   - failures route through ONE policy (`notifyFailure`): a NON-paging toast
 *     iff a user-action op (`USER_ACTION_METHODS`) is implicated, firehose-only
 *     `reportError` otherwise — EXCEPT the expected-degradation class
 *     (`CorruptPayloadError`, or a caller that opts out with `quiet`), which the
 *     caller classifies (recovery dispatches on the reconstructed
 *     `instanceof CorruptPayloadError`). Nothing here pages Slack — persistent
 *     save failure escalates via the debounced save-failure banner instead,
 *   - RPC deadlines are suspension-aware (`awaitWithSuspensionAwareDeadline`):
 *     time spent hidden/frozen doesn't count toward declaring the worker dead.
 *
 * Worker-death recovery + the inline fallback executor are seams here and
 * completed in Task #6 (`setInlineExecutor`, `setRehydrator`).
 */
import { exportFamilyKey } from '@/services/crypto/familyKeyService';
import { withTimeout } from '@/utils/timing';
import { deviceActorId } from '@/services/automerge/deviceActor';
import { acquireActorLease, releaseActorLease } from '@/services/automerge/actorLease';
import { ensureVisibilityTracking, wasHiddenSince } from '@/utils/visibilityTracker';
import { record as recordPerf } from '@/utils/perfTiming';
import { reportError } from '@/utils/errorReporter';
import { logEvent } from '@/services/telemetry/logEvent';
import { showToast } from '@/composables/useToast';
import { tr } from '@/services/translation/tr';
import { PayloadLoadError, isRemoteBlocker, LocalDocUnreadableError } from '@/types/sync';
// Type + `instanceof` only — never `guardLineage`, which the eslint rule
// correctly bans outside the worker. Reading a flag off a thrown error is
// not making a lineage decision.
import { PodLineageError } from '@/services/sync/podLineage';
import { noteDocumentRevocations } from '@/services/sync/documentRevocations';
import type { DriveConnection } from '@/types/models';
import { deviceMemoryScalar } from '@/utils/diagnostics';
import { getPlatform } from '@/services/sync/capabilities';
import {
  applyDelta,
  applyChunk,
  bumpDocVersion,
  resetProjection,
  markAuthoritative,
} from '../projection';
import {
  isRpcResponse,
  isWorkerSignal,
  reconstructError,
  DocWorkerError,
  WorkerCrashError,
  FENCE_GIVE_UP_MERGES,
  REBASE_DETAIL_UNKNOWN,
  type RpcRequest,
  type RpcResponse,
  type WorkerSignal,
  type MutationOp,
  type Heads,
  type CachePersistFailureDetail,
  type LineageBasis,
  type ExportedPayload,
  type CacheClearResult,
  type MergeOutcome,
  type DispatchReply,
  type InitAndLoadResult,
  type SnapshotLoadResult,
  type DocStats,
  type CacheReplay,
  type ProjectionDelta,
  type SetDataPolicyArgs,
  type SetDataPolicyResult,
  type PastPlanTokensResult,
  type HealReport,
  type MergeDriveMeta,
  type ConfirmedWrite,
  type ConfirmedWriteResult,
  type DriveFloorSnapshot,
  type FloorRecordRequest,
  type FloorRecordResult,
  emptyDataPolicy,
} from './protocol';
import type { ReconcileNote } from './reconcile';
import { ReadOnlyError, readWriteGate, setWriteGate, type WriteGateVerdict } from './writeGate';
import { refuseIfReadOnly, __resetReadOnlyRefusalForTesting } from './readOnlyRefusal';
import type { CollectionName } from '@/types/automerge';
import type { BeanpodFileV4 } from '@/types/syncFileV4';
import { bump as bumpOpenCycle } from '@/services/telemetry/openCycle';
import {
  clearStoresAuthoritative,
  inLoadPhase,
  noteDocWrite,
  noteLoadPhaseWrite,
} from '../loadMaintenance';
import { createChangeGate } from '@/services/telemetry/emitPolicy';

/** Minimal Worker surface — real `Worker` satisfies it; tests inject a fake. */
export interface DocWorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: ((e: unknown) => void) | null;
}

/** An inline executor runs the SAME op set on the main thread (fallback when the
 * worker can't spawn). Wired in Task #6 from the shared `docOps`/`applyAndProject`. */
export type InlineExecutor = (method: string, args: unknown) => Promise<DispatchReply>;

const READY_TIMEOUT_MS = 10_000;
const DEFAULT_RPC_TIMEOUT_MS = 45_000;
// Whole-doc load/save/merge ops run off-thread (the UI stays responsive), but on
// iOS Safari/JSC the WASM Automerge.load/merge floor can legitimately take tens of
// seconds on a large deep-history doc — so they get a generous stuck-worker ceiling
// instead of the 45 s mutation budget (which was killing a slow-but-progressing
// first load → the "doc-worker … timed out" lockout). Still BOUNDED: a genuinely
// hung worker surfaces a classified error at the ceiling.
// See docs/plans/2026-07-06-worker-ios-large-doc-load.md.
const HEAVY_RPC_TIMEOUT_MS = 120_000;

interface Pending {
  resolve: (r: RpcResponse) => void;
  method: string;
}

let worker: DocWorkerLike | null = null;
let readyPromise: Promise<'worker' | 'inline'> | null = null;
let nextCid = 1;
const pending = new Map<number, Pending>();

let workerFactory: () => DocWorkerLike = () =>
  new Worker(new URL('./docWorker.ts', import.meta.url), { type: 'module' }) as DocWorkerLike;
let inlineExecutor: InlineExecutor | null = null;
let mode: 'worker' | 'inline' = 'worker';

// Retained across a worker re-spawn so recovery needs no re-unlock.
let familyKey: CryptoKey | null = null;
/**
 * The family key as raw bytes — the WORKER WIRE FORMAT for `setKey`.
 *
 * ⚠️ WHY THIS EXISTS. A `CryptoKey` is structured-cloneable per spec, but iOS WKWebView throws
 * `DataCloneError` ("The object can not be cloned.") when one is posted to a worker. Production
 * saw it on two families across two builds. `postMessage` throws SYNCHRONOUSLY, so `setKey`
 * never lands, every later crypto op trips its `if (!familyKey)` guard, and the realm degrades
 * to running Automerge inline ON THE MAIN THREAD — which is the shape of a boot that stalls.
 *
 * ⚠️ CACHED RATHER THAN EXPORTED PER POST, because the re-spawn repost site is SYNCHRONOUS
 * (`postRaw`) and cannot await an export. Exporting once at `setFamilyKey` is also the only
 * point where a failure can be handled: `null` here means "fall back to posting the CryptoKey",
 * which is exactly today's behaviour.
 *
 * Cleared everywhere `familyKey` is, so a signed-out realm holds no key material.
 */
let familyKeyRaw: Uint8Array | null = null;
/**
 * The family `familyKey` belongs to (round 3). Posted WITH the key on every `setKey`, so the
 * worker can refuse to persist or export a document under another family's key, and can settle
 * the old family's pending persists before a cross-family swap. Cleared with the key.
 */
let familyKeyFamilyId: string | null = null;
/**
 * Bumped by `reset` (round 4). `setFamilyKey` captures it before its awaits and drops its post
 * when it moved: a key whose session was reset meanwhile (a failed cross-family decrypt with
 * nothing unlocked before) must not land in the worker after the reset cleared it.
 */
let keyGeneration = 0;

/**
 * The `setKey` args, in whichever form this realm can actually deliver.
 *
 * Raw bytes when we have them (clone-safe on every engine), the `CryptoKey` otherwise. ONE
 * helper rather than the ternary at three post sites, so a fourth caller cannot pick the form
 * that iOS rejects.
 */
function setKeyArgs():
  | { raw: Uint8Array; familyId: string | null }
  | { key: CryptoKey; familyId: string | null }
  | null {
  if (familyKeyRaw) return { raw: familyKeyRaw, familyId: familyKeyFamilyId };
  return familyKey ? { key: familyKey, familyId: familyKeyFamilyId } : null;
}
/**
 * The stable device actor, retained beside the key so there is ONE lifetime.
 *
 * Re-posted on every realm change (respawn, inline fallback), because a realm
 * that never received it mints a random actor per load and the churn resumes
 * silently — the failure is invisible for weeks and only shows up as a slowly
 * growing actor count in the pod.
 */
/**
 * Pin this device's Automerge actor? **NO — and this is deliberate.**
 *
 * ⚠️ THE INVARIANT A PINNED ACTOR NEEDS, WHICH THIS APP CANNOT PROVIDE:
 * a device's local document must NEVER regress below what it has already
 * published under that actor. Three shipped decisions make it regress as a
 * matter of course:
 *
 *   1. the app loads CACHE-FIRST, so a session starts from IndexedDB before
 *      Drive is consulted;
 *   2. the cache persist is DEBOUNCED, and its recovery path deliberately keeps
 *      only a PREFIX when an increment will not replay (`cache.ts`,
 *      `recovered: true`) — so the cached document can sit behind Drive;
 *   3. a worker respawn rehydrates from that same cache.
 *
 * So: open the app, the cached doc is a change or two behind Drive, the user
 * edits before the background merge lands, and that edit reuses a seq Drive
 * already holds under the same actor. Automerge then refuses the merge:
 *
 *   RangeError: error applying changes: duplicate seq 101 found for actor …
 *
 * and the save refuses with it. Reproduced in the field on the first real
 * two-session test, and by probe. It is not an edge case — it is the ordinary
 * path for anyone who edits shortly after opening.
 *
 * Before pinning, every `load()` minted a fresh random actor, so a collision
 * was impossible. That is the behaviour this constant restores.
 *
 * ⚠️ WHAT IS LOST, AND WHY THAT IS THE RIGHT TRADE: only the PREVENTIVE half of
 * #90 Tier 2 — actor-list growth, which is a slow burn measured in months.
 * COMPACTION (the remedial half, and the one that actually gets a large pod
 * onto a low-memory tablet) does not depend on this and is unaffected. A
 * blocked save is immediate; actor growth is not, and compaction resets it.
 *
 * ⚠️ BEFORE TURNING THIS BACK ON, one of these must be true: the cache can
 * never lag Drive, or a collision self-heals by replaying the divergent changes
 * onto a fresh actor (the same rebase machinery Tier 3 needs). Flipping it
 * without one of those reintroduces a save-blocking defect.
 *
 * ⚠️ AND RE-ENABLING REQUIRES THE LINEAGE SEQ IN THE COUNTER KEY (#117,
 * `counterFields.ts`): the device writer id is gone, so the actor is the WHOLE
 * writer segment of a Counter key. Keys are single-writer per lineage only
 * because every `load` mints a fresh actor, so a pinned device could re-create a
 * key the compaction fold ledger already holds and have its adjustment skipped
 * or counted twice.
 */
const ACTOR_PINNING_ENABLED = false;

let docActor: string | null = null;
/**
 * The served data policy (#117 Counter writes, #124 scalar strings), retained like `docActor` and re-posted
 * beside it on every realm the worker gets: `setFamilyKey`, the respawn re-drive and the inline
 * re-drive. `null` = no policy has reached this device yet; the worker then uses
 * `COUNTER_WRITES_DEFAULT`, and the scalar mint stays uninstalled (#124). Set by
 * `applyDataPolicy` from `registry/dataPolicy.ts`.
 *
 * ⚠️ NOT cleared by `reset()`. It is device state, not realm state: the fleet flags plus the
 * family list (`scalarFamilies`, every family whose family-scoped scalar value is on), and a
 * sign-out followed by a sign-in in the same page must still post it, because the registry
 * observer hands a value over only when it changes, so nothing would re-supply it. Keeping the
 * list across a family switch is safe because main never matches a family: the worker gates each
 * RPC against the family of the document it writes (`applyAndProject.gateScalarWriter`), and a
 * key or a policy post for another family cannot change that.
 */
let dataPolicy: SetDataPolicyArgs = emptyDataPolicy();
/** `data-policy posted` fires when the worker's verdict changes (plus a heartbeat), never per post. */
let policyPostedGate = createChangeGate();
let currentFamilyId: string | null = null;
let rehydrator: ((familyId: string) => Promise<void>) | null = null;
let needsRehydrate = false;

// A1: true ONLY while `spawn()` awaits the rehydrator (set/cleared in spawn()'s
// try/finally — toggled NOWHERE else). `readyPromise` deliberately conflates
// "worker ready" with "rehydrate complete" so every OTHER in-flight RPC blocks
// until the doc is reloaded from cache (the read-after-respawn barrier). But the
// rehydrator itself routes back through `requestCore → ensureReady()`, which would
// await that same still-pending `readyPromise` → circular deadlock. This flag lets
// ONLY the rehydrate RPC bypass `ensureReady()` and post directly, keeping every
// other caller blocked. Invariant: a leaked `true` would wedge every future RPC
// into the bypass, so it is confined to spawn()'s try/finally and asserted false
// by the reset-invariant test.
let rehydrating = false;
/**
 * The family whose cache the worker most recently reported EMPTY, or null.
 *
 * ⚠️ NOT A MIRROR OF THE WORKER'S `currentDoc`, and deliberately NOT MONOTONE.
 * The worker owns residency and answers it at the moment of the merge; this
 * records the LAST answer main was given about the CACHE, so that when the
 * worker refuses a merge for want of a document, main can say whether it already
 * knew the cache was empty. A monotone "was a document ever installed here"
 * reads true from a PREVIOUS session on the exact device this exists for — a
 * worker whose rehydrate resolved `{loaded:false}` after an earlier session had
 * loaded fine — and the correction below would never fire.
 *
 * Keyed by family id rather than a boolean so a missed clear cannot answer for
 * the wrong family. Read in exactly ONE place: `mergeRemoteEnvelope`'s catch.
 */
let cacheProvenEmptyFor: string | null = null;

/**
 * C12 (data-layer audit 2026-10-03): what main knows about writes the worker ACKNOWLEDGED.
 * `lastAckHeads` is the document's heads after the last `mutate` that changed it, and
 * `mutatesSinceFlush` counts such writes since the last completed `flush()` — the writes a
 * worker death can take with it, because the cache persist is debounced. A respawn's rehydrate
 * is checked against `lastAckHeads`.
 */
let lastAckHeads: Heads | null = null;
let mutatesSinceFlush = 0;

/**
 * C12: the projection mirror failed to apply a delta or chunk, so it may disagree with the
 * worker's document. Latched until a full re-push lands; one request in flight at a time.
 */
let projectionDirty = false;
let projectionRepushInFlight = false;
/**
 * Round 3: bumped by EVERY projection apply failure (delta or chunk). A re-push clears the
 * latch only when this did not move while it streamed, so a chunk of the re-push itself
 * failing leaves the projection marked dirty instead of claiming it is whole.
 */
let projectionFailureGen = 0;
/** Round 3: re-pushes this session, capped so a deterministic apply failure cannot loop. */
let projectionRepushes = 0;
let projectionRepushCapLogged = false;
const MAX_PROJECTION_REPUSHES = 3;

/** The worker reported this family's cache empty. */
function noteCacheProvenEmpty(familyId: string): void {
  cacheProvenEmptyFor = familyId;
}

/**
 * A document is now installed — whatever we knew about an empty cache is stale, and the
 * projection now mirrors an AUTHORITATIVE document (`markAuthoritative`), so pre-hydration
 * writes may proceed. Every doc-installing path routes through here AFTER its RPC resolves;
 * `loadProjectionSnapshot` deliberately does not (a snapshot installs no document).
 */
function noteDocInstalled(opts?: { keepAcks?: boolean }): void {
  cacheProvenEmptyFor = null;
  markAuthoritative();
  // Round 3 (C8 of the review): the acknowledged-write anchor describes the document that was
  // there BEFORE this install. After an adopt, a rebase or a cache load it names heads the new
  // document never had, so a later respawn reported a false `heads-regressed`. Only a plain
  // merge (the document only grew) keeps it.
  if (!opts?.keepAcks) {
    lastAckHeads = null;
    mutatesSinceFlush = 0;
  }
}

/**
 * The ONE writer of `currentFamilyId`, so the flags that describe "the document
 * we hold for that family" cannot fall out of step with it.
 */
function setCurrentFamily(familyId: string | null): void {
  // Covers the family switch AND sign-out (`reset()` routes through here).
  if (familyId !== currentFamilyId) {
    cacheProvenEmptyFor = null;
    cacheReplayedCleanFor = null;
  }
  currentFamilyId = familyId;
}

/**
 * The family whose cache the live document was built from, with NOTHING left behind: a clean
 * replay (no skipped row, no missing dep, no given-up fence, no re-seeded base). Only then does
 * a document pushed to the family file provably carry whatever an earlier session left
 * unpushed in that cache, which is what lets the save path drop the `unpushed-at-signout`
 * marker. Cleared on a family switch / sign-out, and by any later load that was not clean.
 */
let cacheReplayedCleanFor: string | null = null;

/** Does the live document hold everything this family's cache held? See above. */
export function documentHoldsCacheOf(familyId: string): boolean {
  return cacheReplayedCleanFor !== null && cacheReplayedCleanFor === familyId;
}

/** Notified when the worker's debounced cache persist fails (or recovers) — Task
 * #5 wires this to the persistent "local durability broken" banner. */
let cachePersistFailedHandler:
  ((failed: boolean, detail?: CachePersistFailureDetail) => void) | null = null;

/** Notified when another tab deleted this family's cache (#100). `bootstrap.ts`
 * wires it to `useSignOut.endSessionClearedElsewhere`. */
let cacheReleasedHandler: (() => void) | null = null;

/** Notified after every successful local `mutate` — syncService maps it to a
 * debounced Drive save (replaces the old `onDocPersistNeeded` fan-out; the worker
 * owns the cache persist internally, so this only drives the remote upload). */
let localChangeHandler: (() => void) | null = null;

// ─── Configuration seams (production wiring + tests) ─────────────────────────

/** Test/DI: override how the worker is created. */
export function setWorkerFactory(factory: () => DocWorkerLike): void {
  workerFactory = factory;
}
/** Task #6: the main-thread executor used when the worker is unavailable. */
export function setInlineExecutor(exec: InlineExecutor | null): void {
  inlineExecutor = exec;
}
/** Force the inline path (the `docWorker` kill-switch off, or a test harness).
 * Requires `setInlineExecutor` first. Skips ever spawning a worker. */
export function forceInlineMode(): void {
  mode = 'inline';
  readyPromise = Promise.resolve('inline');
}
/** Task #6: how to re-hydrate a freshly re-spawned worker from cache. */
export function setRehydrator(fn: ((familyId: string) => Promise<void>) | null): void {
  rehydrator = fn;
}
/** Task #5: observe worker cache-persist failures (durability banner). */
export function setCachePersistFailedHandler(
  fn: ((failed: boolean, detail?: CachePersistFailureDetail) => void) | null
): void {
  cachePersistFailedHandler = fn;
}
/** #100: observe "another tab deleted this family's cache" (ends this session). */
export function setCacheReleasedHandler(fn: (() => void) | null): void {
  cacheReleasedHandler = fn;
}
/** Task #5: called after every successful local mutate (→ debounced Drive save). */
export function setLocalChangeHandler(fn: (() => void) | null): void {
  localChangeHandler = fn;
}

// ─── Message routing ─────────────────────────────────────────────────────────

function onMessage(data: unknown): void {
  if (isWorkerSignal(data)) return receiveSignal(data);
  if (!isRpcResponse(data)) return; // ignore malformed
  const p = pending.get(data.cid);
  if (!p) {
    // ⚠️ C12: A LATE REPLY IS NOT NOTHING. A timed-out `mutate` that the worker finished anyway
    // DID change the document; dropping its delta left the projection without an edit the
    // worker holds (and no Drive save scheduled for it). Only a mutate reply carries a delta.
    if (data.ok && data.delta) {
      applyDeltaSafely(data.delta);
      logEvent({
        level: 'warn',
        surface: 'doc-worker-recovery',
        message: 'a mutate reply arrived after its call timed out; its delta was applied',
        context: { action: 'late-mutate-landed', recovery_method: 'late-reply' },
      });
      if (data.changed !== false) noteAcknowledgedWrite(data.heads);
      if (data.changed !== false) localChangeHandler?.();
    }
    return; // nothing awaits it any more
  }
  pending.delete(data.cid);
  // Apply the projection delta BEFORE resolving so read-after-write is safe.
  if (data.ok && data.delta) applyDeltaSafely(data.delta);
  p.resolve(data);
}

/** Apply one response delta; a failure is reported and latches a full re-push (C12). */
function applyDeltaSafely(delta: ProjectionDelta): void {
  try {
    applyDelta(delta);
  } catch (e) {
    // Post-cutover the projection is the sole main-thread read model — a delta
    // that fails to apply after a successful mutate silently diverges the UI
    // from the worker's doc, so this must telemeter, not just console.warn.
    reportError({
      surface: 'doc-worker-projection',
      message: 'applyDelta failed — projection may be stale',
      error: e,
      severity: 'error',
      context: { action: 'projection-apply-failed', kind: 'delta' },
    });
    requestProjectionRepush('delta');
  }
}

/**
 * Latch the projection dirty and ask the worker for a full re-push (C12), once at a time. The
 * latch clears when the re-push lands; a failed re-push is reported and leaves it set, so the
 * next apply failure asks again. Never throws.
 */
function requestProjectionRepush(cause: 'delta' | 'chunk' | 'heads-regressed'): void {
  projectionDirty = true;
  if (cause !== 'heads-regressed') projectionFailureGen++;
  if (projectionRepushInFlight) return;
  // Round 3: a per-entity apply failure that is DETERMINISTIC fails again on the re-push and on
  // every later mutate of that entity, so without a cap each edit re-streamed the whole
  // projection. Three consecutive unclean tries, then one report; the latch stays set. A clean
  // re-push resets the run, and `heads-regressed` (a document replaced under the projection, not
  // an apply failure) is never capped: it is the only repair for that state.
  const capped = cause !== 'heads-regressed';
  if (capped && projectionRepushes >= MAX_PROJECTION_REPUSHES) {
    if (!projectionRepushCapLogged) {
      projectionRepushCapLogged = true;
      reportError({
        surface: 'doc-worker-projection',
        message: 'projection re-push cap reached — projection may stay stale until reload',
        severity: 'error',
        context: { action: 'projection-repush-capped', kind: cause, count: projectionRepushes },
      });
    }
    return;
  }
  if (capped) projectionRepushes++;
  projectionRepushInFlight = true;
  const genAtStart = projectionFailureGen;
  void request<{ pushed: boolean }>('pushProjection', undefined, { quiet: true })
    .then((r) => {
      // Clean only if no chunk (or delta) failed while this re-push streamed.
      if (r?.pushed && projectionFailureGen === genAtStart) {
        projectionDirty = false;
        projectionRepushes = 0;
        projectionRepushCapLogged = false;
      }
      logEvent({
        level: 'info',
        surface: 'doc-worker-projection',
        message: 'full projection re-pushed',
        context: {
          action: 'projection-repush',
          kind: cause,
          error_code: !r?.pushed ? 'no-doc' : projectionDirty ? 'apply-failed' : 'ok',
        },
      });
    })
    .catch((e) => {
      reportError({
        surface: 'doc-worker-projection',
        message: 'full projection re-push failed — projection may be stale',
        error: e,
        severity: 'error',
        context: { action: 'projection-repush', kind: cause },
      });
    })
    .finally(() => {
      projectionRepushInFlight = false;
    });
}

/** Record a write the worker acknowledged as changing the document (C12). */
function noteAcknowledgedWrite(heads: Heads | undefined): void {
  if (heads) lastAckHeads = heads;
  mutatesSinceFlush++;
}

/** Test-only: is the projection latched dirty? */
export function __isProjectionDirtyForTesting(): boolean {
  return projectionDirty;
}

/**
 * The ONE place a worker signal is handled, for both realms: the worker's
 * `postMessage` lands here via `onMessage`, and the inline bridge calls it
 * directly (wired in `bootstrap.ts`). Exported for that reason only.
 */
export function receiveSignal(sig: WorkerSignal): void {
  switch (sig.signal) {
    case 'ready':
      break; // resolved via the handshake promise in spawn()
    case 'perf':
      recordPerf(sig.label, sig.durationMs, sig.ctx);
      break;
    case 'log':
      // eslint-disable-next-line no-console
      console[sig.level === 'debug' ? 'log' : sig.level](`[docWorker] ${sig.message}`);
      break;
    case 'projection':
      // A streamed first-load / merge chunk. Apply WITHOUT bumping (the chunks
      // arrive before the triggering RPC's response, so all land before the
      // promise resolves — the load/merge barrier); bump once on the final chunk.
      try {
        applyChunk(sig.delta);
        if (sig.final) bumpDocVersion();
      } catch (e) {
        reportError({
          surface: 'doc-worker-projection',
          message: 'applyChunk failed — projection may be stale',
          error: e,
          severity: 'error',
          context: { action: 'projection-apply-failed', kind: 'chunk' },
        });
        requestProjectionRepush('chunk');
      }
      break;
    case 'cache-persist-failed':
      cachePersistFailedHandler?.(sig.failed, sig.detail);
      break;
    case 'cache-released':
      if (cacheReleasedHandler) cacheReleasedHandler();
      else
        reportError({
          surface: 'cache-persist',
          message: 'cache released but no session handler is registered',
          severity: 'warning',
          context: { action: 'cache-released', error_code: 'no-handler' },
        });
      break;
  }
}

/** Tear down a dead/wedged worker so the next `ensureReady()` re-spawns. Drains
 * every in-flight call to a definite (quiet) `WorkerCrashError` rejection,
 * terminates the worker, and (for an active session) flags a rehydrate so the
 * fresh worker reloads the doc from cache before serving reads.
 *
 * Does NOT toast — the toast decision stays with each caller, which has the
 * context: `onWorkerError` (crash: toast iff there were in-flight calls) and the
 * `requestCore` timeout path (sibling/trigger toast per its accounting). Keeping
 * UI policy out of this lifecycle primitive is what lets both paths — and any
 * future one — share it. Idempotent (a second call with no worker is a no-op). */
function recoverDeadWorker(reason: string): void {
  if (mode === 'inline') return; // nothing to recover
  console.error(`[docClient] recovering dead worker — ${reason}`);
  // Reject every in-flight call so awaiting stores get a definite failure. The
  // WorkerCrashError class is `surface()`-quiet, so N drained calls never each
  // toast — the caller fires at most ONE consolidating toast for them.
  for (const [cid, p] of pending) {
    p.resolve({ cid, ok: false, error: { name: 'WorkerCrashError', message: reason } });
  }
  pending.clear();
  try {
    worker?.terminate();
  } catch {
    /* already dead */
  }
  worker = null;
  readyPromise = null;
  // Recover lazily on the next request: re-spawn + re-post key + re-hydrate.
  if (currentFamilyId) needsRehydrate = true;
}

function onWorkerError(err: unknown): void {
  const message = err instanceof Error ? err.message : 'worker crashed';
  console.error('[docClient] worker error — rejecting pending + scheduling recovery', err);
  // C12: EVERY death, idle or not. An idle crash used to be console-only, so a device whose
  // worker died between writes (taking the debounced persist with it) left nothing behind.
  logWorkerDeath('onerror', pending.size);
  // Surface the crash ONCE here (only when calls were actually awaiting — a crash
  // with no in-flight work self-heals on the next request's re-spawn, console-only).
  // Fired BEFORE the drain, since `recoverDeadWorker` empties `pending`. Every
  // drained call rejects with a quiet WorkerCrashError, so N in-flight RPCs → ONE
  // notification: a toast (non-paging) iff a user-action op was awaiting, else a
  // single firehose event (see notifyFailure).
  if (pending.size > 0) {
    notifyFailure(
      err instanceof Error ? err : new DocWorkerError(message),
      [...pending.values()].map((p) => p.method)
    );
  }
  recoverDeadWorker(message);
}

// ─── Spawn + handshake ───────────────────────────────────────────────────────

/** Enter inline mode + re-drive the inline realm from retained state. Critical
 * for the mid-session fall-through: the DEAD worker received `setKey`/the doc,
 * but the inline `applyAndProject` realm never did — without re-driving, every
 * crypto op throws `family key not set`. (First-unlock inline is already covered
 * by the normal setFamilyKey→request('setKey') flow; guard the key re-post
 * to the retained key so we don't double-post on that path.) */
async function enterInlineMode(reason: 'spawn-failed' | 'handshake-timeout'): Promise<void> {
  mode = 'inline';
  // C12: Automerge now runs on the MAIN THREAD for the rest of the session, the shape of a boot
  // that stalls on a large pod. It used to reach the console only.
  logEvent({
    level: 'warn',
    surface: 'doc-worker-recovery',
    message: 'doc worker unavailable — running inline on the main thread',
    context: { action: 'inline-fallback', recovery_method: reason },
  });
  if (!inlineExecutor) return; // not wired yet (bootstrap pending / tests)
  // ⚠️ ACTOR BEFORE KEY, and both before the rehydrator below: the rehydrator
  // LOADS the document, and an actor arriving after that has pinned nothing.
  if (docActor) {
    try {
      await inlineExecutor('setActor', { actor: docActor });
    } catch (e) {
      console.error('[docClient] inline setActor re-drive failed', e);
    }
  }
  // The data policy rides with the actor (both are retained realm state the dead worker had and
  // the inline realm does not). A fresh realm already holds the default, so "none" is skipped.
  if (hasDataPolicy()) {
    try {
      const reply = await inlineExecutor('setDataPolicy', {
        ...dataPolicy,
      } satisfies SetDataPolicyArgs);
      logPolicyPosted('inline', reply.result);
    } catch (e) {
      reportDataPolicyPostFailed('inline', e);
    }
  }
  if (familyKey) {
    try {
      await inlineExecutor('setKey', setKeyArgs() ?? { key: familyKey, familyId: null });
    } catch (e) {
      console.error('[docClient] inline setKey re-drive failed', e);
    }
  }
  if (needsRehydrate && currentFamilyId && rehydrator) {
    needsRehydrate = false;
    try {
      await rehydrator(currentFamilyId);
    } catch (e) {
      reportRehydrateFailure('inline', e);
    }
  }
}

/**
 * A rehydrate that failed, reported once from both places it can happen.
 *
 * ⚠️ THIS IS THE PATH THE CACHE HANG TRAVELS. A rehydrate that waits out the
 * heavy ceiling and then dies leaves the client holding NO document, and the two
 * call sites used to record that in `console.error` alone: nothing in CloudWatch,
 * on the one failure where you most need to know the device ended up empty.
 */
/**
 * One event per worker death (C12), on the success path of nothing: a rate needs every death.
 * `count` is the acknowledged writes since the last flush, i.e. what the death may have taken
 * if the debounced persist had not run.
 */
function logWorkerDeath(method: string, inFlight: number): void {
  logEvent({
    level: 'warn',
    surface: 'doc-worker-recovery',
    message: 'doc worker died',
    context: {
      action: 'worker-death',
      recovery_method: method,
      lost_siblings: inFlight > 0,
      count: mutatesSinceFlush,
    },
  });
}

/**
 * After a respawn's rehydrate: does the new worker's document hold the last write the old one
 * acknowledged? (C12.) A rehydrate reads the cache, and the cache persist is debounced, so a
 * death inside the debounce window loses writes the person already saw land. Reported at error
 * severity with the count, then the projection is re-pushed in full so the screen stops showing
 * data the document no longer holds. Never throws.
 */
async function checkRehydratedHeads(acked: Heads | null, count: number): Promise<void> {
  if (!acked || acked.length === 0) return;
  try {
    const { has, loaded } = await request<{ has: boolean; loaded: boolean }>(
      'hasHeads',
      { heads: acked },
      { quiet: true }
    );
    if (has) {
      logEvent({
        level: 'info',
        surface: 'doc-worker-recovery',
        message: 'rehydrated document holds every acknowledged write',
        context: { action: 'heads-intact', recovery_method: 'respawn', count },
      });
      return;
    }
    reportError({
      surface: 'doc-worker-recovery',
      message: 'rehydrated document is missing acknowledged writes',
      severity: 'error',
      context: {
        action: 'heads-regressed',
        recovery_method: 'respawn',
        count,
        error_code: loaded ? 'behind' : 'no-document',
      },
    });
    requestProjectionRepush('heads-regressed');
  } catch (e) {
    reportError({
      surface: 'doc-worker-recovery',
      message: 'could not compare the rehydrated document with the last acknowledged write',
      severity: 'warning',
      error: e,
      context: { action: 'heads-check-failed', recovery_method: 'respawn' },
    });
  }
}

function reportRehydrateFailure(where: 'respawn' | 'inline', e: unknown): void {
  console.error(`[docClient] re-hydrate after ${where} failed`, e);
  reportError({
    surface: 'doc-worker-recovery',
    message: `doc-worker re-hydrate after ${where} failed — the client holds no document`,
    severity: 'warning', // telemetry + console only; the next request re-drives it
    error: e,
    context: { action: 'rehydrate-failed', recovery_method: where },
  });
}

async function spawn(): Promise<'worker' | 'inline'> {
  let w: DocWorkerLike;
  try {
    w = workerFactory();
  } catch (e) {
    console.error('[docClient] worker spawn failed — falling back to inline', e);
    await enterInlineMode('spawn-failed');
    return 'inline';
  }
  const ready = new Promise<void>((resolve) => {
    w.onmessage = (e) => {
      if (isWorkerSignal(e.data) && (e.data as WorkerSignal).signal === 'ready') resolve();
      // A worker that was torn down speaks for nothing: its document is gone, so a late
      // reply from it must not touch the projection (C12 applies late replies, from the LIVE
      // worker only).
      if (worker !== w) return;
      onMessage(e.data);
    };
  });
  w.onerror = onWorkerError;
  worker = w;
  try {
    await withTimeout(ready, READY_TIMEOUT_MS, 'worker handshake timed out');
  } catch (e) {
    console.error('[docClient] worker never signalled ready — falling back to inline', e);
    try {
      w.terminate();
    } catch {
      /* noop */
    }
    worker = null;
    await enterInlineMode('handshake-timeout');
    return 'inline';
  }
  mode = 'worker';
  // Re-post the retained actor + key, then re-hydrate a freshly re-spawned
  // worker. ⚠️ ACTOR FIRST — the rehydrator below loads the document, so an
  // actor posted after it has pinned nothing.
  if (docActor) postRaw({ cid: nextCid++, method: 'setActor', args: { actor: docActor } });
  // The Counter policy beside the actor, before the rehydrate (a fresh worker holds the default).
  if (hasDataPolicy()) {
    const args: SetDataPolicyArgs = { ...dataPolicy };
    postRaw({ cid: nextCid++, method: 'setDataPolicy', args });
  }
  const keyArgs = setKeyArgs();
  if (keyArgs) postRaw({ cid: nextCid++, method: 'setKey', args: keyArgs });
  if (needsRehydrate && currentFamilyId && rehydrator) {
    needsRehydrate = false;
    // A1: the rehydrator routes back through requestCore → ensureReady(), which
    // would await this still-pending `readyPromise` → deadlock. `rehydrating`
    // lets its RPCs bypass ensureReady() and post directly. Set here, cleared in
    // `finally` on BOTH the success and throw paths (the invariant the reset test
    // guards) — toggled nowhere else.
    rehydrating = true;
    // Captured BEFORE the rehydrate: its `initAndLoadCache` is an install, which clears them.
    const acked = lastAckHeads;
    const ackedCount = mutatesSinceFlush;
    try {
      await rehydrator(currentFamilyId);
      // C12; inside the bypass, like the rehydrate's own RPCs
      await checkRehydratedHeads(acked, ackedCount);
    } catch (e) {
      reportRehydrateFailure('respawn', e);
    } finally {
      rehydrating = false;
    }
  }
  return 'worker';
}

function ensureReady(): Promise<'worker' | 'inline'> {
  if (mode === 'inline') return Promise.resolve('inline');
  if (!readyPromise) readyPromise = spawn();
  return readyPromise;
}

// ─── Method classification sets ──────────────────────────────────────────────
// Adding a worker method? Decide its membership in each of the five sets below
// explicitly (JSON_SAFE / HEAVY / ENVELOPE / RETRYABLE / USER_ACTION) — the
// axes are orthogonal and change for independent reasons.

// Methods whose `args` carry ONLY plain-JSON doc data (mutation ops, envelopes).
// We deep-plainify these before `postMessage` so a Vue reactive proxy (or any
// non-structured-cloneable wrapper) that slipped in can't crash the clone. NOT
// applied to setKey (CryptoKey) / loadSnapshot / applyChanges,
// whose args carry a CryptoKey or Uint8Array that must survive intact and are
// already clone-safe. Inline mode skips postMessage entirely, so this is
// worker-mode-only hardening.
const JSON_SAFE_METHODS = new Set([
  'mutate',
  'mergeRemoteEnvelope',
  'verifyEnvelope',
  'readDriveConnections',
  'persistEnvelope',
]);

// Whole-doc load/save/merge ops → the generous HEAVY_RPC_TIMEOUT_MS ceiling
// (see the constant). Kept as ONE Set (not threaded per call site) so adding a
// new whole-doc op is a single line here — it can't silently fall back to the
// tight 45 s budget and re-introduce the iOS large-doc lockout.
const HEAVY_METHODS = new Set([
  // A whole-doc rebuild + a whole-doc verify: heavier than a merge, not lighter.
  'compactDoc',
  'mergeRemoteEnvelope',
  'initAndLoadCache',
  'verifyEnvelope',
  // A whole-doc decrypt, same cost class as the verify above it.
  'readDriveConnections',
  'exportEncryptedPayload',
  'applyChanges',
  // Reads every change in the history (`getAllChanges`), the cost class of a save: a long
  // history on a slow phone must not be mistaken for a wedged worker.
  'findPastPlanTokens',
]);

// Of the JSON-safe methods, these carry a `.envelope` whose `encryptedPayload` is
// a large (~2.7 MB) base64 string — a proxy-free primitive Vue never wraps. We
// plainify only the SMALL envelope fields (wrappedKeys/inviteKeys/metadata) so the
// main thread doesn't JSON-round-trip megabytes per call. `mutate` is deliberately
// NOT here — its small entity payload needs full proxy-stripping.
const ENVELOPE_METHODS = new Set([
  'mergeRemoteEnvelope',
  'verifyEnvelope',
  'readDriveConnections',
  'persistEnvelope',
]);

/**
 * The subset of `ENVELOPE_METHODS` that actually needs the encrypted bytes.
 *
 * NOT `persistEnvelope`: the IndexedDB envelope cache deliberately stores a
 * STRIPPED envelope (it is a key-material carrier — the document comes from the
 * doc cache), so guarding it would reject the very call that keeps cold starts
 * fast. Getting this wrong once already meant no device that joined or resumed
 * a pod ever wrote an envelope row again, silently, because
 * `persistEnvelopeSafely` swallows the throw into a warning.
 */
const PAYLOAD_REQUIRED_METHODS = new Set([
  'mergeRemoteEnvelope',
  'verifyEnvelope',
  'readDriveConnections',
]);

/**
 * Reject a stripped envelope before it can reach the doc realm.
 *
 * A long-lived in-memory envelope carries no payload (`withoutPayload`). Passing
 * one to a method that decrypts would yield zero bytes, surface as a
 * `CorruptPayloadError`, and CLEAR THE USER'S CACHE — a silent, data-destroying
 * misuse. Fail loudly instead; this is a developer mistake, not a runtime state.
 *
 * Called from `requestCore`, NOT from `postRaw`: the inline executor never posts
 * a message, so a check living in `postRaw` would protect worker devices and
 * leave inline ones — disproportionately the low-memory devices this whole
 * change is about — completely unguarded.
 */
function assertEnvelopeHasPayload(method: string, args: unknown): void {
  if (!PAYLOAD_REQUIRED_METHODS.has(method)) return;
  const envelope = (args as { envelope?: { encryptedPayload?: unknown } } | null)?.envelope;
  if (!envelope || typeof envelope !== 'object') return;
  const payload = envelope.encryptedPayload;
  if (typeof payload !== 'string' || payload.length === 0) {
    throw new DocWorkerError(
      `'${method}' was given an envelope with no encryptedPayload — a long-lived ` +
        `or cached envelope was passed where freshly-parsed bytes are required.`,
      method
    );
  }
}

// Methods that are safe to transparently re-issue after a worker respawn: pure
// reads, idempotent CRDT merges, idempotent re-persists/teardowns. This is an
// ALLOWLIST, not a denylist, on purpose — a method must be affirmatively known-
// idempotent to auto-retry. `mutate` and `initDoc` are absent (a re-issue could
// double-apply a financial op); any FUTURE method is likewise non-retryable until
// explicitly vetted and added here. Forgetting to add a safe method costs a missed
// auto-heal (visible, recoverable); the opposite default would risk silent data
// corruption. Kept SEPARATE from HEAVY_METHODS/JSON_SAFE_METHODS — retry-safety,
// timeout tier, and clone-safety are orthogonal and change for independent reasons.
const RETRYABLE_METHODS = new Set([
  // ⚠️ `initAndLoadCache` IS DELIBERATELY ABSENT, and removing it was a fix.
  // It is the one method the retry buys nothing for on EITHER branch of
  // `handleRpcTimeout`. On the teardown branch the respawn's rehydrator IS
  // `initAndLoadCache` (`bootstrap.ts`), awaited inside `spawn()` before the
  // retry is even dispatched, so the retry is a literal duplicate of the work
  // `ensureReady()` just did. On the alive-but-busy branch the worker is
  // mid-WASM on a serial FIFO, so re-issuing a whole-doc rebuild queues a
  // second full load behind the first, competing for the one thread. Together
  // they turned one failed open into three runs and roughly six minutes of
  // spinner. Per this allowlist's own reasoning, removing a method is the safe
  // direction: the cost is a missed auto-heal, and there is no auto-heal here.
  'loadProjectionSnapshot',
  'openCache',
  'getHeads',
  'applyChanges',
  'exportEncryptedPayload',
  // ⚠️ RETRYABLE ONLY BECAUSE THE BASIS TRAVELS WITH THE REQUEST. A respawn
  // rehydrates a document from cache, so a replay meets DIFFERENT worker state
  // than the first attempt did — which is precisely why `no-local-document` is
  // an instruction rather than something the worker re-derives from
  // `!currentDoc`. The `baseline` heads are a fact about DRIVE, not about our
  // document, so they do not go stale on a replay; the worker re-reads our own
  // heads fresh each time it compares. Do NOT add a method whose meaning
  // depends on worker state the rehydrate can change underneath it.
  'mergeRemoteEnvelope',
  'verifyEnvelope',
  // A pure read that installs nothing and depends on no worker state beyond the
  // family key, which a respawn re-posts. Re-issuing it decrypts the same bytes
  // to the same answer.
  'readDriveConnections',
  'flush',
  'dropDoc',
  'reset',
  'clearCache',
  'persistEnvelope',
  'readEnvelope',
  'setKey',
  // Idempotent state post, exactly like `setKey` above: re-issuing it after a
  // respawn sets the same string. NOT in HEAVY / ENVELOPE / USER_ACTION, and
  // deliberately NOT in JSON_SAFE — its arg is a plain string, and that set
  // means "args that could carry a Vue proxy".
  'setActor',
  // #117/#124: the same shape as `setActor`, a retained state post. Re-issuing it sets the same
  // values, and its arg is a plain `{ counterWrites, scalarWrites, scalarFamilies }` of booleans
  // and a string array (not JSON_SAFE for the same reason).
  'setDataPolicy',
  // ⚠️ `compactDoc` is deliberately ABSENT. A transparent re-issue after a
  // respawn would re-compact a document that has already been replaced, so the
  // second run would verify a compaction against itself and install a doc whose
  // lineage the caller never stamped. Not JSON_SAFE or ENVELOPE either: it
  // takes no arguments.
  'collectReferencedPhotoIds',
  // A pure read that installs nothing. A respawn rehydrates a document from cache; the worker
  // checks the resident family against the one asked about on every call, the replay included.
  'findPastPlanTokens',
  'ping',
  // C12: a pure read, and an idempotent re-stream of the projection.
  'hasHeads',
  'pushProjection',
  // Stale-file protection R2.9 / R2.11. The floor read is a pure read. The write-terminus
  // raise is idempotent and refuses heads the document lacks, so a replay against a respawned
  // worker whose rehydrated document is behind records nothing it should not (unlike
  // `noteRemoteBaseline`, C17). Neither is JSON_SAFE (plain strings and arrays built here),
  // HEAVY (one row), ENVELOPE or USER_ACTION (no edit is in doubt; a failure is logged).
  'noteConfirmedWrite',
  'readDriveFloor',
  // Restore points (R3): one floor-row sub-record. A read is pure; a write is a compare-and-set
  // of a small record, so a replay whose first attempt landed finds the record changed and
  // writes nothing (the caller re-reads). Not JSON_SAFE (plain values built in
  // `restorePoints.ts`), HEAVY, ENVELOPE or USER_ACTION.
  'floorRecord',
]);

// Methods where a USER-VISIBLE edit is in doubt when they fail: the user tapped
// something and their change may not have applied. Only these ever toast — a
// failure of any other (background, self-healable) method is firehose-only via
// `notifyFailure`. Failure-direction of an omission: a missed method degrades to
// firehose-only (invisible to the user but recoverable + observable) — safe.
// Orthogonal to RETRYABLE (retry-safety) and HEAVY (timeout tier); membership
// changes independently.
// `compactDoc` is here because the user pressed a button and their data is in
// doubt if it fails — a silent firehose-only report would be the wrong shape.
const USER_ACTION_METHODS = new Set(['mutate', 'initDoc', 'compactDoc']);

// A liveness ping does no compute, so a live worker answers near-instantly — a
// short ceiling turns a reaped/wedged worker into a fast recovery on resume.
const PING_TIMEOUT_MS = 5_000;

// Suspension-aware deadline bounds (see awaitWithSuspensionAwareDeadline):
// visible-page re-arms are capped; hidden-now re-arms are exempt from the cap
// (an overnight-hidden tab must not burn extensions and reject while hidden)
// but everything is hard-bounded by the absolute wall-clock ceiling.
const MAX_DEADLINE_EXTENSIONS = 3;
const ABSOLUTE_DEADLINE_CEILING_MS = 10 * 60_000;

const plainify = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

function postRaw(req: RpcRequest): void {
  let args = req.args;
  if (args != null && JSON_SAFE_METHODS.has(req.method)) {
    const envelope = (args as { envelope?: Record<string, unknown> }).envelope;
    if (ENVELOPE_METHODS.has(req.method) && envelope && typeof envelope === 'object') {
      const { encryptedPayload, ...rest } = envelope;
      args = { ...(args as object), envelope: { ...(plainify(rest) as object), encryptedPayload } };
    } else {
      args = plainify(args);
    }
  }
  worker?.postMessage({ ...req, args });
}

// ─── Core request ────────────────────────────────────────────────────────────

export interface RequestOpts {
  /** Suppress the auto-toast; the caller classifies (expected-degradation paths). Also
   * suppresses the read-only gate's toast (the refusal itself still throws). */
  quiet?: boolean;
  /** #95: system bookkeeping, not a family-data edit (a sign-in stamp, the roster heal).
   * Passes the read-only write gate. Set ONLY where writes funnel, never at a call site that
   * a person's edit can reach. See `assertWritable`. */
  system?: boolean;
  timeoutMs?: number;
  /** A7: mark this call a pure liveness probe. On timeout it does NOT recover the
   * worker, report telemetry, or auto-retry — it just throws. Used ONLY by the
   * corroboration ping so the *outer* op that triggered it owns the recover+report
   * (with the real method, not 'ping') and the probe can't recurse into another ping. */
  probe?: boolean;
}

/** What `requestCore` hands its two wrappers. ONE declaration for every path that produces
 * it (inline, worker, the timeout retry), so `notes` cannot be carried on one and dropped on
 * another. */
interface CoreReply {
  result: unknown;
  changed?: boolean;
  notes?: ReconcileNote[];
  heads?: Heads;
}

/** Send one RPC (worker or inline) and return its `{result, changed, notes}`. Applies the
 * response delta to the projection before resolving (worker: via `handleResponse`;
 * inline: here). The single send/await/surface path shared by `request` (result
 * only) and `requestMutate` (result + the `changed` no-op flag + reconciler notes). */
async function requestCore(
  method: string,
  args: unknown,
  opts: RequestOpts,
  attempt = 1
): Promise<CoreReply> {
  // A1: the rehydrate RPCs are issued from INSIDE spawn()'s awaited rehydrator, so
  // they must NOT await `ensureReady()` — that awaits the very `readyPromise`
  // spawn() is still resolving → circular deadlock. Bypass the barrier for exactly
  // those calls and post directly (at this point mode==='worker' and worker is
  // non-null — spawn() is past its handshake). Every OTHER caller still blocks on
  // ensureReady() until rehydrate lands (the read-after-respawn barrier).
  // Before EITHER dispatch path, so worker and inline are guarded identically.
  assertEnvelopeHasPayload(method, args);

  const via = rehydrating && mode === 'worker' && worker ? 'worker' : await ensureReady();
  if (via === 'inline') {
    if (!inlineExecutor) {
      throw new DocWorkerError(
        `doc-worker unavailable and no inline fallback for '${method}'`,
        method
      );
    }
    // Route the inline throw through `surface()` as well. Without this the OOM
    // metric would be blind to inline mode — which is the fallback when the
    // worker cannot spawn, i.e. disproportionately the low-end devices this
    // whole change is about. `quiet: true` preserves today's inline behaviour
    // exactly (no toast); only classification and the single report are added.
    try {
      const { result, delta, changed, notes, heads } = await inlineExecutor(method, args);
      if (delta) applyDeltaSafely(delta);
      return { result, changed, notes, heads };
    } catch (e) {
      throw surface(e, method, true);
    }
  }

  const cid = nextCid++;
  const responsePromise = new Promise<RpcResponse>((resolve) => {
    pending.set(cid, { resolve, method });
  });
  try {
    postRaw({ cid, method, args });
  } catch (e) {
    // `postMessage` throws synchronously on a non-cloneable argument, and
    // `plainify` can throw on a cyclic one. The pending entry is registered by
    // then and nothing will ever resolve it: it would sit in the map for the
    // life of the session and — for a HEAVY method — keep `extendWhile`
    // extending every other op's deadline indefinitely. Drop it before
    // rethrowing.
    pending.delete(cid);
    throw surface(e, method, opts.quiet);
  }

  // Heavy whole-doc ops get the generous ceiling (HEAVY_METHODS); everything else
  // the tight mutation budget. An explicit opts.timeoutMs still overrides both.
  const timeoutMs =
    opts.timeoutMs ?? (HEAVY_METHODS.has(method) ? HEAVY_RPC_TIMEOUT_MS : DEFAULT_RPC_TIMEOUT_MS);
  // A LIGHT op queued behind a progressing HEAVY op (or a live in-flight `mutate`)
  // in the worker's serial FIFO isn't dead — extend its deadline instead of
  // rejecting. Excludes THIS call's own pending entry (it stays in `pending`
  // across extensions so late replies still resolve). NOT applied to the
  // liveness probe: its whole job is a prompt alive/dead verdict, and it still
  // gets the visibility extensions (a mid-probe backgrounding must not
  // false-confirm death) — only the busy-behind-sibling extension is skipped.
  const extendWhile =
    !opts.probe && !HEAVY_METHODS.has(method)
      ? () =>
          [...pending.entries()].some(
            ([id, p]) => id !== cid && (HEAVY_METHODS.has(p.method) || p.method === 'mutate')
          )
      : undefined;
  let res: RpcResponse;
  try {
    res = await awaitWithSuspensionAwareDeadline(responsePromise, timeoutMs, method, extendWhile);
  } catch (timeoutErr) {
    return handleRpcTimeout(timeoutErr, method, args, opts, attempt, cid);
  }
  if (res.ok)
    return { result: res.result, changed: res.changed, notes: res.notes, heads: res.heads };
  throw surface(reconstructError(res.error, method), method, opts.quiet);
}

/** Await an RPC response with a deadline that doesn't count suspended time.
 *
 * Wall-clock `setTimeout` keeps counting while a backgrounded/frozen page (and
 * its worker) are suspended — on resume the throttled timer fires immediately,
 * false-declaring a healthy worker dead. At each timer fire this loop decides
 * extend-vs-reject:
 *   - page hidden right now            → re-arm (exempt from the extension cap —
 *     an overnight-hidden tab must not burn extensions and reject while hidden);
 *   - page was hidden during the window (incl. armed-while-hidden, detected via
 *     the resume transition) → re-arm, counts toward MAX_DEADLINE_EXTENSIONS;
 *   - `extendWhile()` (light op queued behind heavy/mutate) → re-arm, counts.
 * Everything is hard-bounded by ABSOLUTE_DEADLINE_CEILING_MS from first arm, so
 * a pathological visibility state (e.g. `document.hidden` stuck true) becomes a
 * bounded, observable failure — never an infinitely-pending promise.
 *
 * Extension telemetry is capped per call: first occurrence per reason + one
 * settle summary carrying the total, so an overnight-pending RPC can't emit
 * hundreds of near-identical events.
 *
 * NOTE: `promise` (an RPC responsePromise) only ever RESOLVES — pending entries
 * are resolved (never rejected) even on drain — so a rejection out of this
 * helper is always a deadline rejection. */
async function awaitWithSuspensionAwareDeadline<T>(
  promise: Promise<T>,
  budgetMs: number,
  method: string,
  extendWhile?: () => boolean
): Promise<T> {
  const TIMED_OUT = Symbol('timed-out');
  // Register the lazy visibility listener BEFORE any hidden transition during this wait.
  ensureVisibilityTracking();
  const firstArmedAt = Date.now();
  let cappedExtensions = 0;
  let totalExtensions = 0;
  const reasonsLogged = new Set<string>();

  const settleSummary = (): void => {
    if (totalExtensions === 0) return;
    logEvent({
      level: 'info',
      surface: 'doc-worker-recovery',
      message: `doc-worker '${method}' deadline extensions settled (total ${totalExtensions})`,
      context: { recovery_method: method, recovery_attempt: totalExtensions },
    });
  };

  for (;;) {
    const armedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), budgetMs);
    });
    let settled: T | typeof TIMED_OUT;
    try {
      settled = await Promise.race([promise, timeout]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
    if (settled !== TIMED_OUT) {
      settleSummary();
      return settled;
    }

    // Timer fired — extend or reject.
    if (Date.now() - firstArmedAt >= ABSOLUTE_DEADLINE_CEILING_MS) {
      settleSummary();
      throw new Error(`doc-worker '${method}' exceeded absolute deadline`);
    }
    const hiddenNow = typeof document !== 'undefined' && document.hidden;
    let reason: 'hidden' | 'was-hidden' | 'busy-behind-heavy' | null = null;
    if (hiddenNow) reason = 'hidden';
    else if (wasHiddenSince(armedAt)) reason = 'was-hidden';
    else if (extendWhile?.()) reason = 'busy-behind-heavy';
    if (reason === null || (reason !== 'hidden' && cappedExtensions >= MAX_DEADLINE_EXTENSIONS)) {
      settleSummary();
      throw new Error(`doc-worker '${method}' timed out`);
    }
    if (reason !== 'hidden') cappedExtensions++;
    totalExtensions++;
    if (!reasonsLogged.has(reason)) {
      reasonsLogged.add(reason);
      logEvent({
        level: 'info',
        surface: 'doc-worker-recovery',
        message: `doc-worker '${method}' deadline extended (${reason})`,
        context: { recovery_method: method, recovery_attempt: totalExtensions },
      });
    }
  }
}

/** The ordered timeout-decision ladder, extracted from `requestCore`'s catch so
 * the happy path stays readable. Branch precedence:
 *   1. rehydrating   — reject only this call (recovery mid-spawn would re-enter);
 *   2. probe         — a pure liveness probe never recovers/reports/retries;
 *   3. in-flight backstop — a light op that exhausted its extensions while a
 *      heavy/mutate op is STILL in flight rejects WITHOUT probing: a live worker
 *      mid-WASM can't answer the 5 s ping (serial FIFO), so probing here would
 *      false-confirm death and tear down a progressing heavy op;
 *   4. corroboration — probe the worker; if it answers, the worker is alive-but-
 *      busy → transparently re-issue retryable methods, else reject quietly;
 *   5. teardown      — confirmed dead: recover, report (real method, A9 keys),
 *      then retry-or-reject with drained-sibling-aware notification.
 *
 * A timeout means the worker went silent WITHOUT firing `onerror` (an OS-reaped
 * mobile worker, or a FIFO wedged behind a hung whole-doc op). Nothing else
 * tears it down, so without this the client would re-post to the corpse forever
 * until the user force-quits. */
async function handleRpcTimeout(
  timeoutErr: unknown,
  method: string,
  args: unknown,
  opts: RequestOpts,
  attempt: number,
  cid: number
): Promise<CoreReply> {
  pending.delete(cid); // drop THIS call first…

  // A1: a rehydrate RPC that times out must reject ONLY itself. Calling
  // recoverDeadWorker mid-spawn would reset `readyPromise` / tear down the worker
  // we're still rehydrating and re-enter. spawn()'s own catch then logs + continues
  // (a genuinely wedged worker is caught by the next real RPC's normal timeout path).
  if (rehydrating) {
    throw surface(timeoutErr, method, opts.quiet);
  }

  // A7: a pure liveness probe (the corroboration ping below) never recovers, reports,
  // or retries — it just throws so its caller learns "worker dead" and owns the
  // recovery. This is also what stops a probe from recursing into another probe.
  if (opts.probe) {
    throw surface(timeoutErr, method, opts.quiet);
  }

  // A7: before declaring the worker dead, corroborate — UNLESS this IS a ping
  // (`checkWorkerLiveness`'s own probe; a ping timeout is already the death signal,
  // and re-pinging would recurse).
  if (method !== 'ping') {
    // Backstop to the extendWhile deadline extension: a light op that STILL
    // exhausted its extensions behind a heavy/mutate op rejects only itself —
    // see branch 3 in the ladder above. Firehose-only under notifyFailure.
    const heavyStillInFlight = [...pending.values()].some((p) => HEAVY_METHODS.has(p.method));
    const mutateStillInFlight = [...pending.values()].some((p) => p.method === 'mutate');
    if (!HEAVY_METHODS.has(method) && (heavyStillInFlight || mutateStillInFlight)) {
      throw surface(timeoutErr, method, opts.quiet); // reject just this call; leave the worker to finish
    }

    // Corroborate death with a fast liveness PROBE (a ping that never recovers/reports
    // on its own — see `opts.probe` above). If it answers, the worker is alive-but-busy
    // → false positive → transparently re-issue a retryable method on the live worker
    // (same `attempt` escalator as the respawn retry → at most one retry total), else
    // reject only this call, worker untouched. If the probe times out, the worker is
    // confirmed dead → fall through to the shared teardown below (which owns the
    // recover + report with THIS real method, so telemetry isn't reduced to 'ping').
    let pingAnswered = false;
    try {
      await request('ping', undefined, { quiet: true, timeoutMs: PING_TIMEOUT_MS, probe: true });
      pingAnswered = true;
    } catch {
      /* probe timed out → worker confirmed dead → fall through to teardown */
    }
    if (pingAnswered) {
      logEvent({
        level: 'info',
        surface: 'doc-worker-recovery',
        message: `doc-worker '${method}' timed out but a liveness ping answered — worker alive, not torn down`,
        context: { recovery_method: 'liveness-false-positive', recovery_attempt: attempt },
      });
      if (attempt === 1 && RETRYABLE_METHODS.has(method)) {
        return requestCore(method, args, opts, 2); // re-issue on the live worker
      }
      throw surface(timeoutErr, method, opts.quiet);
    }
    // else: fall through to the shared teardown path.
  }

  // Teardown path — reached by a genuine ping timeout (`checkWorkerLiveness`) OR a
  // non-ping op whose corroboration probe confirmed death. Capture the sibling
  // methods BEFORE the drain empties `pending` (they drive toast-vs-firehose
  // classification below), tear the worker down (idempotent), report once with
  // the renamed A9 keys carrying the REAL method, then retry-or-reject.
  const drainedMethods = [...pending.values()].map((p) => p.method);
  // ⚠️ DEFERRED, 2026-09-07 (plan A9): this probe cannot tell "wedged" from
  // "executing synchronous WASM", so a large-but-progressing load can be
  // declared dead and terminated mid-flight. The honest fix is a progress
  // signal posted from the worker around `loadCachedDoc`, which is a change to
  // the worker protocol and did not belong in a lockout hotfix. The cache-open
  // deadline removed the unbounded wait; this remains real.
  logWorkerDeath(`rpc-timeout:${method}`, drainedMethods.length + 1); // C12
  recoverDeadWorker(`rpc-timeout:${method}`); // drains siblings (quiet) + tears down → next request re-spawns
  reportError({
    surface: 'doc-worker-recovery',
    message: `doc-worker '${method}' timed out — worker recovered; next request re-spawns a fresh worker`,
    severity: 'warning', // telemetry + console only — never pages, never toasts
    context: {
      recovery_method: method,
      recovery_attempt: attempt,
      lost_siblings: drainedMethods.length > 0,
    },
  });
  if (attempt === 1 && RETRYABLE_METHODS.has(method)) {
    // This idempotent call heals transparently on the fresh worker. But any SIBLING
    // calls just drained can't be re-issued (we don't own their args/idempotency) and
    // a drained WorkerCrashError is quiet — so a concurrently-in-flight `mutate` would
    // otherwise vanish notification-less. Fire the ONE consolidating notification for
    // them (toast iff a user-action op was drained, firehose otherwise); do NOT throw,
    // because THIS call still heals.
    if (drainedMethods.length > 0) {
      notifyFailure(
        timeoutErr instanceof Error ? timeoutErr : new DocWorkerError(String(timeoutErr), method),
        drainedMethods
      );
    }
    return requestCore(method, args, opts, 2); // fresh ensureReady() re-spawns + rehydrates
  }
  // Non-retryable or retry exhausted: one classify-and-notify over the FULL
  // implicated set (this method + drained siblings) — a drained `mutate` behind
  // a failed background op still gets its toast; an all-background set degrades
  // to a single firehose event.
  throw surface(timeoutErr, method, opts.quiet, [method, ...drainedMethods]);
}

async function request<T = unknown>(
  method: string,
  args?: unknown,
  opts: RequestOpts = {}
): Promise<T> {
  return (await requestCore(method, args, opts)).result as T;
}

/** `mutate`-only variant that also returns the worker's `changed` flag (default
 * `true` when absent) so the caller can skip the Drive-save trigger on a no-op, and
 * the reconciler's `notes` (default none). */
async function requestMutate<T>(
  op: MutationOp,
  opts: RequestOpts = {}
): Promise<{ result: T; changed: boolean; notes: ReconcileNote[]; heads?: Heads }> {
  const { result, changed, notes, heads } = await requestCore('mutate', op, opts);
  return { result: result as T, changed: changed ?? true, notes: notes ?? [], heads };
}

/**
 * Log what the worker's reconciler reported for one write (#117). The worker cannot
 * telemeter, so its findings ride the `mutate` response and are logged here, once, on main.
 *  - `next_duplicate_keys` (a caller sent one array key twice) and `reconcile_verify_failed`
 *    (Law 1 failed and the field was whole-assigned, today's write) are `warn`: a caller bug,
 *    or a reconciler bug caught and degraded. Both must be at zero in steady state.
 *  - `healed_duplicate_keys` is `info`: the expected aftermath of two devices inserting the
 *    same semantic key concurrently. Its rate says how often that happens.
 * `kind` is `<collection>.<field>` (e.g. `lists.items`, `settings.exchangeRates`), so one
 * allowlisted key isolates the collection.
 */
function logReconcileNotes(notes: readonly ReconcileNote[]): void {
  for (const note of notes) {
    logEvent({
      level: note.action === 'healed_duplicate_keys' ? 'info' : 'warn',
      surface: 'crdt-reconcile',
      message: note.action === 'healed_duplicate_keys' ? 'reconcile healed' : 'reconcile fallback',
      context: { action: note.action, kind: note.kind, count: note.count },
    });
  }
}

/** The single toast-vs-firehose policy for every docClient failure site
 * (`surface()`, `onWorkerError`, drained siblings). Toast — NON-paging — iff a
 * user-action op is implicated (the user's edit is in doubt); otherwise the
 * failure is background + self-healable → firehose-only. Nothing here ever
 * pages Slack: the single `critical` escalation for "data isn't saving" is the
 * debounced save-failure banner (syncStore), which carries real recovery CTAs. */
/**
 * Deliberate-teardown window (sign-out / clear-data). Ops that fail because the doc was
 * just reset are the EXPECTED consequence of the user leaving, not an edit in doubt —
 * toasting "we couldn't update your data" over the welcome gate reads as a scary defect
 * (observed 2026-08-28: an in-flight passkey-enrolment push straddling a sign-out).
 * During the window, user-action failures are downgraded to the firehose path; nothing
 * is swallowed. Cleared by the window elapsing or the next initDoc (a new session).
 */
let quietTeardownUntil = 0;
export function beginQuietTeardown(windowMs = 10_000): void {
  quietTeardownUntil = Date.now() + windowMs;
}

function notifyFailure(error: Error, methods: string[]): void {
  if (Date.now() < quietTeardownUntil) {
    reportError({
      surface: 'doc-worker',
      message: `op(s) '${methods.join(',')}' failed during sign-out teardown (expected drain)`,
      error,
      severity: 'warning', // firehose + console only — never a toast, never pages
    });
    return;
  }
  if (methods.some((m) => USER_ACTION_METHODS.has(m))) {
    // No `critical` flag — never pages. useToast auto-reports error toasts
    // (surface/error) at non-paging severity, so no separate reportError here
    // (it would double-report).
    showToast(
      'error',
      tr('docWorker.updateFailed', "We couldn't update your data"),
      error.message,
      {
        surface: 'doc-worker',
        error,
      }
    );
  } else {
    reportError({
      surface: 'doc-worker',
      message: `background op(s) '${methods.join(',')}' failed — self-heal pending`,
      error,
      severity: 'error', // firehose + console only — never pages
    });
  }
}

/** Turn a failure into a surfaced-or-quiet rejection. Returns the error to throw.
 * `implicatedMethods` widens the toast-vs-firehose classification beyond the
 * failing method itself (terminal teardown passes the drained siblings too). */
function surface(
  err: unknown,
  method: string,
  quiet?: boolean,
  implicatedMethods?: string[]
): Error {
  const error = err instanceof Error ? err : new DocWorkerError(String(err), method);
  // Expected-degradation classes stay quiet: PayloadLoadError (recovery
  // dispatches on it) + WorkerCrashError (already surfaced once at the crash site).
  // ⚠️ `isRemoteBlocker`, not a class list. A `PodLineageError` is now RAISED IN
  // THE WORKER (the guard moved there), so it arrives here too — and without
  // this it would fire a generic report AND toast on top of the one
  // `noteLineageBlocked` already owns. A strict SUPERSET of the old set
  // (`PayloadLoadError implements RemoteBlocker`), so nothing goes quiet.
  const expected = isRemoteBlocker(error) || error instanceof WorkerCrashError;
  if (!quiet && !expected) {
    notifyFailure(error, implicatedMethods ?? [method]);
  }
  // THE single emitter for an out-of-memory pod load. Every worker error and
  // (since the inline branch routes through here too) every inline error passes
  // this function exactly once, so an OOM cannot be reported twice or missed.
  //
  // Not `critical`: no data is lost and the file is intact, so paging a human
  // per occurrence would be noise. The message is CONSTANT per step — the size
  // rides in `perf_doc_bytes` — because `errorReporter` buckets its dedup on
  // (surface, normalizeMessage) and a per-pod byte figure would give every pod
  // its own bucket, defeating the throttle entirely.
  if (error instanceof PayloadLoadError && error.deviceCannotOpen) {
    reportError({
      surface: 'pod-load-memory',
      message: `Automerge ${error.step} ran out of memory loading a pod`,
      error,
      severity: 'error',
      context: {
        action: 'pod-load-oom',
        error_code: error.step,
        perf_doc_bytes: error.payloadBytes ?? undefined,
        os: getPlatform(),
        detail: deviceMemoryScalar() ?? undefined,
      },
    });
  }
  return error;
}

// ─── The read-only write gate (#95 Phase 3) ──────────────────────────────────

// The gate's shared pieces live in the `writeGate` leaf (see its header for why); this module
// is their public seam. `entitlementStore` installs the verdict via `setWriteGate` at init, the
// same inversion as `setLocalChangeHandler`, so nothing here imports a store.
export { ReadOnlyError, setWriteGate };
export type { WriteGateVerdict };

/**
 * Collections that are per-person bookkeeping, not family data: marking a notification read and
 * acknowledging a calendar overlap must keep working in a read-only family. Deliberately NOT
 * `familyMembers`: a sign-in stamp shares that collection with real member edits, so those
 * writes pass by `opts.system` at the one place they funnel instead.
 */
const SYSTEM_COLLECTIONS: ReadonlySet<CollectionName> = new Set<CollectionName>([
  'notificationReads',
  'overlapAcknowledgments',
  // Device credential plumbing, not family data (R5.30): each member's Drive refresh-token copy
  // and its account binding. Sign-in and Drive access must keep working in a read-only family,
  // and the boot-time token mirror must never raise an unprompted read-only toast. A member
  // removal's "drop the removed member's Drive token copy" step writes here too.
  'driveConnections',
]);

/** Named ops that always pass: the settings writes. `patchSettings` is every production
 * settings write (theme, language, text size, and the device sync bookkeeping that still lives
 * in the shared doc); `setSettings` is the seed-only whole write (`seedDocument`). */
const SYSTEM_NAMED_OPS: ReadonlySet<string> = new Set(['setSettings', 'patchSettings']);

/** The first collection (or named op) this op writes that is NOT system bookkeeping, walking
 * batches recursively; `null` when every part of it is system (an empty batch included). */
function gatedKind(op: MutationOp): string | null {
  switch (op.op) {
    case 'batch':
      for (const sub of op.ops) {
        const kind = gatedKind(sub);
        if (kind !== null) return kind;
      }
      return null;
    case 'named':
      return SYSTEM_NAMED_OPS.has(op.name) ? null : op.name;
    default:
      return SYSTEM_COLLECTIONS.has(op.collection) ? null : op.collection;
  }
}

/**
 * Refuse a family-data write while the family is read-only. Runs on the MAIN thread before
 * `requestMutate`, so the refusal never reaches the worker and never meets `surface()`.
 *
 * Passes: `opts.system`; no gate installed (tests, pre-store boot); a write made only of system
 * bookkeeping. Otherwise the verdict goes to `refuseIfReadOnly` (the one toast and event
 * implementation, shared with stores that refuse before any network call): when the gate says
 * `block`, an info toast (unless `opts.quiet`; the toast layer dedupes identical live toasts),
 * one `blocked` event, then `ReadOnlyError`. When it says only `wouldBlock` (dry-run): one
 * `would_block` event per kind per session, and the write proceeds. `system_bypass` is
 * deliberately not logged (noise).
 *
 * Merges, snapshots, compaction and migrations (`mergeRemoteEnvelope`, `applyChanges`,
 * `loadSnapshot`, `compactDoc`, `migrateDoc`) never call `mutate`, which is how a read-only
 * family still receives a peer's edits. Keep it that way: no gate there.
 */
function assertWritable(op: MutationOp, opts?: RequestOpts): void {
  if (opts?.system) return;
  const verdict = readWriteGate();
  if (!verdict || (!verdict.block && !verdict.wouldBlock)) return;
  const kind = gatedKind(op);
  if (kind === null) return;
  if (refuseIfReadOnly(kind, { quiet: opts?.quiet })) throw new ReadOnlyError(kind);
}

// ─── Typed method wrappers (mirror the retired docService/persistence API) ───

/** Post the family key to the worker (once at unlock; re-posted on re-spawn). */
export async function setFamilyKey(key: CryptoKey, familyId: string): Promise<void> {
  // `familyId` is REQUIRED, on the seam the key already uses. Deriving the actor
  // "beside" this call would mean five main-side call sites, five chances to
  // forget, and five places to remember forever; one required parameter is
  // compiler-enforced and a future sixth caller cannot omit it.
  familyKey = key;
  familyKeyFamilyId = familyId || null;
  const gen = keyGeneration;
  /** A `reset` landed during an await: this key belongs to a session that is gone. */
  const superseded = (step: string): boolean => {
    if (gen === keyGeneration) return false;
    logEvent({
      level: 'info',
      surface: 'doc-worker',
      message: 'family key post dropped: the session was reset meanwhile',
      context: { action: 'set-key-superseded', stage: step },
    });
    return true;
  };
  // Export ONCE, here, where a failure can still be handled. A non-extractable key (nothing
  // produces one today, but nothing stops a future path) leaves `familyKeyRaw` null and the
  // post falls back to the CryptoKey — today's behaviour, and correct everywhere but iOS.
  let raw: Uint8Array | null;
  try {
    raw = await exportFamilyKey(key);
  } catch (e) {
    raw = null;
    console.warn('[docClient] family key is not exportable; posting the CryptoKey instead', e);
  }
  if (superseded('export')) return;
  familyKeyRaw = raw;
  // ⚠️ ACTOR PINNING IS OFF. See `ACTOR_PINNING_ENABLED` below — it is one
  // constant, and everything it gates (the lease, the derivation, their tests)
  // is intact and ready for the day the invariant it needs actually holds.
  //
  // When on: only the realm holding the lease pins the device actor; every
  // other realm passes no actor and Automerge mints a random one. Neither call
  // throws — an actor-derivation or lease failure must never stop a pod opening.
  const actor =
    ACTOR_PINNING_ENABLED && (await acquireActorLease(familyId))
      ? await deviceActorId(familyId)
      : null;
  if (superseded('actor')) return;
  docActor = actor;
  // ⚠️ ACTOR BEFORE KEY: every doc-creating op is downstream of the key, so the
  // actor has to be in the realm before any of them can run.
  await request('setActor', { actor: docActor });
  if (superseded('set-actor')) return;
  // #117: the served Counter policy, right after the actor and before the key, so it is in the
  // realm before any write can reach `adjustField`. A failed post is reported and never stops a
  // pod opening: the worker then keeps its current value (the default on a fresh realm).
  await postDataPolicy('set-family-key');
  if (superseded('set-data-policy')) return;
  await request('setKey', setKeyArgs() ?? { key, familyId: familyKeyFamilyId });
}

/** Where a `setDataPolicy` post was attempted from, for the failure report. */
type DataPolicyPostStage = 'live' | 'set-family-key' | 'inline';

/** Has any policy reached this device? A fresh realm already holds the defaults, so none is skipped. */
function hasDataPolicy(): boolean {
  return (
    dataPolicy.counterWrites !== null ||
    dataPolicy.scalarWrites !== null ||
    dataPolicy.scalarFamilies.length > 0
  );
}

/**
 * A `setDataPolicy` post that failed. Reported, never thrown: the policy is a rollout switch,
 * and a failed post leaves the realm on its previous values (the defaults on a fresh one), which
 * is the safe side. `warning`, not `critical`: no user action failed and no data is at risk.
 */
function reportDataPolicyPostFailed(stage: DataPolicyPostStage, e: unknown): void {
  console.error(`[docClient] setDataPolicy post failed (${stage})`, e);
  reportError({
    surface: 'data-policy',
    message:
      'Data policy (counter / scalar writes) did not reach the doc worker; it keeps its previous values. ' +
      'Check the setDataPolicy re-drive (setFamilyKey, respawn, inline) in docClient.ts.',
    error: e,
    severity: 'warning',
    context: { action: 'post_failed', stage },
  });
}

/** Is `v` a `setDataPolicy` answer? An older worker answers nothing (`undefined` / `null`). */
function isPolicyResult(v: unknown): v is SetDataPolicyResult {
  if (v === null || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.scalarOn === 'boolean' &&
    typeof r.listOk === 'boolean' &&
    (r.family === null || typeof r.family === 'string')
  );
}

/**
 * #124: log the worker's own verdict after a policy post (`data-policy posted`), so CloudWatch
 * has worker truth per family mid-session, and a malformed list (`list_ok=0`, a warning) is
 * visible. Change-gated on `detail`, so a repeat post does not flood. An older worker answers
 * nothing: nothing is logged and nothing throws.
 */
function logPolicyPosted(stage: DataPolicyPostStage, result: unknown): void {
  if (!isPolicyResult(result)) return;
  // Before a document is named the verdict can only be "off, no family": every unlock on
  // every device would log it, and it says nothing. A malformed list is still reported.
  if (result.family === null && result.listOk) return;
  const detail =
    `scalar=${result.scalarOn ? 'on' : 'off'},family=${result.family ?? 'none'},` +
    `list_ok=${result.listOk ? 1 : 0}`;
  if (!policyPostedGate(detail)) return;
  logEvent({
    level: result.listOk ? 'info' : 'warn',
    surface: 'data-policy',
    message: 'policy posted to the doc realm',
    context: { action: 'posted', stage, detail },
  });
}

/**
 * Post the retained policy to the live realm. Never throws (see the reporter above). Resolves
 * `false` only when the post failed (already reported as `post_failed`).
 */
async function postDataPolicy(stage: DataPolicyPostStage): Promise<boolean> {
  const args: SetDataPolicyArgs = { ...dataPolicy };
  let result: unknown;
  try {
    result = await request('setDataPolicy', args, { quiet: true });
  } catch (e) {
    reportDataPolicyPostFailed(stage, e);
    return false;
  }
  logPolicyPosted(stage, result);
  return true;
}

/**
 * Record the served data policy (#117 Counter writes, #124 scalar strings) and, in a live
 * session, deliver it.
 *
 * Called by `registry/dataPolicy.ts` once per boot (the persisted values, `null` for "never
 * served") and again whenever the EFFECTIVE value of any flag changes. The values are RETAINED so
 * `setFamilyKey` and both re-drives can post them; they are posted now ONLY when a family key is
 * set, because `request` spawns the worker and a signed-out boot must not spawn one (the worker is
 * first spawned at unlock). Per-flag `applied` logging lives in `dataPolicy.ts`. Never throws.
 *
 * Resolves `true` when the policy was posted, or retained with no family key yet (`setFamilyKey`
 * posts it); `false` when the live post failed (already reported as `post_failed`), so the caller
 * can hand it over again on its next registry GET.
 */
export async function applyDataPolicy(policy: SetDataPolicyArgs): Promise<boolean> {
  dataPolicy = { ...policy, scalarFamilies: [...policy.scalarFamilies] };
  if (!familyKey) return true;
  return postDataPolicy('live');
}

/**
 * Rebuild the document without its history. See `applyAndProject.compactDoc`.
 *
 * Installs the rebuilt document in the worker but persists NOTHING: the caller
 * decides whether the compaction goes ahead and flushes explicitly, so a failed
 * publish is recoverable rather than half-applied.
 */
export async function compactDoc(): Promise<{
  beforeBytes: number;
  afterBytes: number;
  changesBefore: number;
  changesAfter: number;
  actorsBefore: number;
  /** #117 writer flip: what the compaction did to the bounded fold ledger (pruned, normalised,
   *  name collisions). Optional: a worker from before the flip does not send it. */
  ledger?: { pruned: number; normalised: number; collisions: number };
}> {
  const { heads, ...stats } = (await request('compactDoc')) as {
    beforeBytes: number;
    afterBytes: number;
    changesBefore: number;
    changesAfter: number;
    actorsBefore: number;
    heads?: Heads;
    ledger?: { pruned: number; normalised: number; collisions: number };
  };
  // Round 3: a new lineage is installed. The anchor moves to it, or a respawn before the
  // caller's flush would compare against pre-compaction heads and report `heads-regressed`.
  lastAckHeads = heads ?? null;
  mutatesSinceFlush = 0;
  return stats;
}

/** Create a fresh empty document (create-family). Pushes the full projection. */
export async function initDoc(): Promise<{ loaded: true }> {
  // A fresh doc means a fresh session — restore normal toast policy immediately.
  quietTeardownUntil = 0;
  const res = await request<{ loaded: true }>('initDoc');
  noteDocInstalled();
  return res;
}

/** Init the worker cache + load the cached doc; pushes the full projection. Also
 * returns the open-guard baseline row (#61) read in the SAME round-trip, so the
 * cache and the baseline that describes it can never be read out of step (C5). */
export async function initAndLoadCache(familyId: string): Promise<InitAndLoadResult> {
  setCurrentFamily(familyId);
  cacheReplayedCleanFor = null; // a load that throws proves nothing
  const res = await request<InitAndLoadResult>('initAndLoadCache', { familyId });
  if (res.replay) logCacheReplay(res.replay, familyId);
  if (res.docStats) logDocLoad(res.docStats, familyId);
  // R4: the live merge's heal, or the pending scan's, to the stale-file coordinator.
  notifyMergeOutcome({ familyId, source: 'cache-open', heal: res.heal });
  const r = res.replay;
  cacheReplayedCleanFor =
    res.loaded &&
    r &&
    r.droppedIncrements === 0 &&
    r.missingDeps === 0 &&
    !r.fenceGaveUp &&
    !r.baseReseeded
      ? familyId
      : null;
  // Count only a reconstruction that actually HAPPENED. Counting the
  // `automerge.cacheLoad` perf label instead would over-count, because `time2`
  // emits from a `finally` — so a cache MISS (which does zero Automerge work) and
  // a failed load both look like reconstructions, and path1b's miss-then-adopt
  // would report rec=2 for one real rebuild. Routing through `request` covers the
  // inline-fallback realm as well as the worker.
  if (res.loaded) bumpOpenCycle('reconstruction');
  // The one fact main can hold about this family's cache, from the one call that
  // is told it. `bootstrap.ts`'s rehydrator routes through here, so it learns it
  // for free and needs no writer of its own. On `loaded` regardless of `res.projected`: a
  // skipped projection push (the snapshot on screen already shows this document) is still an
  // install, so the authoritative flag must still flip here.
  if (res.loaded) noteDocInstalled();
  else noteCacheProvenEmpty(familyId);
  return res;
}

/**
 * R8: one `doc-load` event per cache open, on the success path and unconditional (not subject to
 * the 250 ms perf floor), so op counts and load times are a per-family time series.
 *
 * `detail` is `scalar=on|off,family=<opened id>` (#124): `scalar` is the WORKER's own gate for the
 * family this open installed (`stats.scalarOn`), never the policy main retains, so a failed post
 * or an older worker truthfully reads `off`. `family` names the family OPENED, because
 * `family_id` is the ACTIVE family (the telemetry enricher overwrites it) and a join or recovery
 * open can differ. `held` (served ON, floor closed) is logged by `scalar-policy held` in
 * `registry/dataPolicy.ts`.
 */
function logDocLoad(stats: DocStats, familyId: string): void {
  logEvent({
    level: 'info',
    surface: 'doc-load',
    message: 'doc loaded',
    context: {
      action: 'loaded',
      perf_duration_ms: Math.round(stats.durationMs),
      perf_doc_bytes: stats.bytes,
      perf_doc_ops: stats.ops,
      perf_doc_changes: stats.changes,
      detail: `scalar=${stats.scalarOn ? 'on' : 'off'},family=${familyId}`,
      family_id: familyId,
    },
  });
}

/**
 * Report what a cache replay did (C5c, data-layer audit 2026-10-03). ON THE SUCCESS PATH TOO,
 * so the rate of damaged replays is measurable.
 *
 * Round 3: `critical` (Slack) only on the FIRST sighting of a DROPPED row (`newlyReported`,
 * which the worker keeps in a marker row; a skipped row is quarantined and never comes back).
 * Rows waiting on missing deps alone are `warn` (2026-10-15): the merge decides whether they
 * page. A row already reported, a replaced base (`corruptBaseReplaced`: the live document
 * became the cache, nothing was lost) and a stale-lineage cache are logged at `warn`, never
 * paged.
 */
function logCacheReplay(replay: CacheReplay, familyId: string): void {
  const detail =
    `recovered=${replay.recovered},dropped=${replay.droppedIncrements},` +
    `missing_deps=${replay.missingDeps},increments=${replay.incrementCount}` +
    (replay.quarantined ? `,quarantined=${replay.quarantined}` : '') +
    (replay.newlyReported !== undefined ? `,new=${replay.newlyReported}` : '') +
    (replay.fenceGaveUp ? ',fence_gave_up=true' : '') +
    (replay.corruptBaseReplaced ? ',corrupt_base_replaced=true' : '') +
    (replay.baseReseeded ? `,base_reseeded=${replay.baseReseeded}` : '') +
    (replay.quarantinedTotal ? `,quarantined_total=${replay.quarantinedTotal}` : '');
  const context = {
    action: 'cache-replay',
    count: replay.incrementCount,
    detail,
    family_id: familyId,
  };
  // Round 3: the worker's best-effort bookkeeping has no telemetry of its own; one event per open.
  if (replay.bookkeepingFailed?.length) {
    logEvent({
      level: 'warn',
      surface: 'cache-replay',
      message: 'cache replay bookkeeping step failed',
      context: {
        action: 'cache-bookkeeping-failed',
        count: replay.bookkeepingFailed.length,
        detail: replay.bookkeepingFailed.join(','),
        family_id: familyId,
      },
    });
  }
  if (replay.lineageStale) {
    const cacheNewer = replay.lineageDirection === 'cache-newer';
    logEvent({
      level: 'warn',
      surface: 'cache-replay',
      message: cacheNewer
        ? 'cache held a newer lineage; kept the live document and fenced base writes'
        : 'cache held another lineage; kept the live document and superseded the cache',
      context: {
        ...context,
        action: 'cache-lineage-stale',
        detail: `${replay.lineageDirection ?? 'live-newer'};${detail}`,
      },
    });
    return;
  }
  if (replay.fenceGaveUp) {
    // The decision itself, separately filterable from the damage report below.
    logEvent({
      level: 'warn',
      surface: 'cache-replay',
      message: 'missing-deps fence gave up; waiting rows quarantined and the base rewritten',
      context: { ...context, action: 'fence-gave-up' },
    });
  }
  const damaged = replay.droppedIncrements > 0 || replay.missingDeps > 0;
  const errorCode =
    replay.droppedIncrements > 0
      ? 'dropped-increments'
      : replay.missingDeps > 0
        ? 'missing-deps'
        : replay.baseReseeded
          ? 'base-reseeded'
          : 'corrupt-base-replaced';
  // An older worker that does not report `newlyReported` is treated as a first sighting.
  const newSighting = (replay.newlyReported ?? 1) > 0;
  // Pages only for a DROPPED row: an edit this cache held and could not apply may exist
  // nowhere else. Rows waiting on missing deps are kept and usually heal from the remote;
  // whether the remote actually has those deps is answered after the merge
  // (`fenceDepsAfterMerge`, `deps-missing-after-merge`), and that is where it pages.
  if (replay.droppedIncrements > 0 && newSighting) {
    reportError({
      surface: 'cache-replay',
      message: 'cache replay could not apply every increment',
      severity: 'critical',
      context: { ...context, error_code: errorCode },
    });
    return;
  }
  if (damaged || replay.corruptBaseReplaced) {
    logEvent({
      level: 'warn',
      surface: 'cache-replay',
      message:
        errorCode === 'missing-deps' && newSighting
          ? 'cache replay waiting on missing deps'
          : damaged
            ? 'cache replay still holds rows already reported'
            : 'cache base replaced from the live document',
      context: { ...context, error_code: errorCode },
    });
    return;
  }
  logEvent({ level: 'info', surface: 'cache-replay', message: 'cache replayed', context });
}

/**
 * Round 3 (C5a): after the person chose the family file over an unreadable cache, delete that
 * cache and re-seed it from the adopted document. Never throws for a blocked delete
 * (`reseeded: false`); the caller logs the outcome.
 */
export function reseedCacheFromLiveDoc(familyId: string): Promise<{ reseeded: boolean }> {
  return request('reseedCacheFromLiveDoc', { familyId }, { quiet: true });
}

/**
 * Display-only FAST-PAINT path: push the persisted projection snapshot (if present +
 * shape-compatible) so the UI paints in <1s, WITHOUT rebuilding the Automerge doc.
 * The streamed chunks are applied by the existing `projection` signal handler and
 * `docVersion` bumps on the final one — identical to `initAndLoadCache`'s push. Any
 * failure resolves `{ hit: false, reason }` (never throws); the caller falls back to
 * the authoritative rebuild. Installs no doc — the rebuild owns the source of truth.
 */
export async function loadProjectionSnapshot(familyId: string): Promise<SnapshotLoadResult> {
  setCurrentFamily(familyId);
  const result = await request<SnapshotLoadResult>('loadProjectionSnapshot', { familyId });
  // The worker cannot telemeter: its baseline-row read failure rides back on the result.
  if (result.baselineReadError) {
    logEvent({
      level: 'warn',
      surface: 'open-snapshot',
      message: 'baseline row read failed; the wall stamp has no time until the rebuild',
      context: { action: 'baseline-read-failed', error_code: result.baselineReadError },
    });
  }
  return result;
}

/** Open the family's cache DB WITHOUT loading a cached doc (create-family — the
 * fresh owner doc is already installed; loading a stale cache row would clobber
 * it). Sets `currentFamilyId` so a worker-death rehydrate targets this family. */
export async function openCache(familyId: string): Promise<{ loaded: false }> {
  setCurrentFamily(familyId);
  return request('openCache', { familyId });
}

/** Apply a declarative mutation; the response carries the entity + projection
 * delta. Fires the local-change handler (→ Drive save) after a write that actually
 * CHANGED the doc — a no-op (skipped `onMissing:'skip'` / a named op that wrote
 * nothing) leaves heads unchanged and schedules no save/persist (F10). */
export async function mutate<T = unknown>(op: MutationOp, opts?: RequestOpts): Promise<T> {
  assertWritable(op, opts);
  // A write while store loaders run is the 2026-11-15 class of bug (a loader that awaits a
  // write makes the snapshot paint wait for the whole rebuild). See `loadMaintenance.ts`.
  if (inLoadPhase()) noteLoadPhaseWrite(gatedKind(op) ?? op.op);
  const { result, changed, notes, heads } = await requestMutate<T>(op, opts);
  logReconcileNotes(notes);
  if (changed) {
    noteDocWrite();
    noteAcknowledgedWrite(heads);
    localChangeHandler?.();
  }
  return result;
}

/** Fire-and-forget a mutation whose result the caller doesn't await. Attaches a
 * `.catch` so a rejection can't become an unhandled promise rejection, and
 * `reportError`s it — critical because in INLINE mode a failed `mutate` never
 * routes through `surface()` (no toast), so this is the ONLY signal there. In
 * worker mode `surface()` has already toasted; the errorReporter bucket dedups. */
/**
 * The house detached-call idiom (#61 C5a): run a promise the caller doesn't
 * await, attach a `.catch` so a rejection can't become an unhandled promise
 * rejection, and `reportError` it — critical because in INLINE mode a failed RPC
 * never routes through `surface()` (no toast), so this is the ONLY signal there.
 * ONE place to fix so there is never a second naked `void call().catch(...)`.
 */
function fireAndForget(
  run: () => Promise<unknown>,
  surface: string,
  message: string,
  severity: 'warning' | 'error'
): void {
  void run().catch((e) => {
    reportError({ surface, message, error: e, severity });
  });
}

/** Fire-and-forget a mutation whose result the caller doesn't await. A read-only refusal
 * needs no special case: `fireAndForget`'s catch only calls `reportError`, which drops a
 * `ReadOnlyError` (the gate has already toasted and logged it). */
export function fireAndForgetMutate(op: MutationOp): void {
  fireAndForget(
    () => mutate(op),
    'doc-mutate-fire-forget',
    `fire-and-forget mutate '${op.op}' failed`,
    'error'
  );
}

/**
 * Learn a remote baseline in the worker (#61). Fire-and-forget: a lost baseline
 * costs one extra Drive read next open (the safe direction), so `severity:
 * 'warning'`.
 *
 * NOT added to RETRYABLE_METHODS / ENVELOPE_METHODS / HEAVY_METHODS /
 * USER_ACTION_METHODS, deliberately (C17):
 *  - not retryable: a respawned worker has no `currentDoc` and rebuilds from a
 *    cache that may be BEHIND this revision; re-issuing would seed a baseline
 *    against a doc not yet containing it (the C10 stale-forever bug, via auto-heal).
 *  - not envelope: it carries a bare opaque baseline string, no envelope.
 *  - not heavy: a variable set, not a megabyte payload.
 *  - not user-action: no user edit is in doubt; a failure is firehose-only.
 */
export function noteRemoteBaseline(payload: string): void {
  fireAndForget(
    () => request('noteRemoteBaseline', { payload }),
    'doc-baseline-fire-forget',
    'fire-and-forget noteRemoteBaseline failed',
    'warning'
  );
}

// ─── Stale-file protection: the one listener (Structure rule 3) ─────────────────

/**
 * What a merge (or a cache open) hands the stale-file coordinator. `docClient` stays a facade:
 * it imports nothing from Drive or the UI, and only carries the listener's Drive metadata onto
 * the merge request and the outcome back. `services/sync/staleFileRepair.ts` is the listener.
 */
export interface MergeOutcomeEvent {
  familyId: string | null;
  source: 'merge' | 'cache-open';
  /** The heal's report (both sources). */
  heal?: HealReport;
  /** Merge only: the action, the floor check, and what the caller proved (`basis`). */
  action?: MergeOutcome['action'];
  staleFile?: MergeOutcome['staleFile'];
  basis?: LineageBasis['kind'];
  /** Merge only: the app version that wrote the remote file, when it says. */
  writerVersion?: string;
}

export interface MergeOutcomeListener {
  /** The Drive metadata read before the content read this envelope came from, if known. */
  driveMetaFor(envelope: BeanpodFileV4): MergeDriveMeta | undefined;
  onOutcome(event: MergeOutcomeEvent): void;
}

let mergeOutcomeListener: MergeOutcomeListener | null = null;

/** Register (or clear) the one listener. The `setCacheReleasedListener` pattern. */
export function setMergeOutcomeListener(listener: MergeOutcomeListener | null): void {
  mergeOutcomeListener = listener;
}

function mergeEvent(
  res: MergeOutcome,
  familyId: string | null,
  envelope: BeanpodFileV4,
  basis: LineageBasis['kind']
): MergeOutcomeEvent {
  return {
    familyId,
    source: 'merge',
    action: res.action,
    basis,
    ...(res.heal ? { heal: res.heal } : {}),
    ...(res.staleFile ? { staleFile: res.staleFile } : {}),
    ...(typeof envelope.writerVersion === 'string'
      ? { writerVersion: envelope.writerVersion }
      : {}),
  };
}

/** A listener failure must never fail the merge it observes; it is reported instead. */
function notifyMergeOutcome(event: MergeOutcomeEvent): void {
  try {
    mergeOutcomeListener?.onOutcome(event);
  } catch (e) {
    reportListenerFailure('onOutcome', e);
  }
}

function driveMetaFor(envelope: BeanpodFileV4): MergeDriveMeta | undefined {
  try {
    return mergeOutcomeListener?.driveMetaFor(envelope);
  } catch (e) {
    // No metadata is "no evidence", the state of every non-Drive read.
    reportListenerFailure('driveMetaFor', e);
    return undefined;
  }
}

function reportListenerFailure(stage: string, e: unknown): void {
  reportError({
    surface: 'stale-file',
    message: 'merge outcome listener failed',
    severity: 'error',
    error: e,
    context: { action: 'listener_failed', stage },
  });
}

/**
 * The write terminus (R2.9): raise the Drive floor after a confirmed write. Retryable: a
 * respawned worker that has not caught up refuses heads it does not hold, so a replay cannot
 * record more than the document contains.
 */
export async function noteConfirmedWrite(write: ConfirmedWrite): Promise<ConfirmedWriteResult> {
  return request<ConfirmedWriteResult>('noteConfirmedWrite', { write }, { quiet: true });
}

/** The floor and the live document, for `driveHoldsDevice()` (R2.11). A pure read. */
export async function readDriveFloor(): Promise<DriveFloorSnapshot> {
  // `probe`: fail fast on a wedged worker, like `docPushedAgainst`'s heads probe. The worst
  // honest answer is "unknown", which keeps the copy.
  return request<DriveFloorSnapshot>('readDriveFloor', {}, { quiet: true, probe: true });
}

/** One floor-row sub-record, read or compare-and-set (restore points, Structure rule 4). */
export async function floorRecord(req: FloorRecordRequest): Promise<FloorRecordResult> {
  return request<FloorRecordResult>('floorRecord', { req }, { quiet: true });
}

/** Does the live document contain every change in `heads`? (A restore's target check, R3.14.) */
export async function documentHoldsHeads(heads: Heads): Promise<boolean> {
  if (heads.length === 0) return true;
  const { has } = await request<{ has: boolean; loaded: boolean }>(
    'hasHeads',
    { heads: [...heads] },
    { quiet: true }
  );
  return has;
}

/**
 * Decrypt + merge a fetched remote envelope. Returns heads plus two distinct
 * heads-derived booleans: `dirty` (local holds changes to push BACK to the file)
 * and `changed` (our doc moved, so consumers' projections are stale). See the
 * worker-side doc-comment — conflating them causes either a lost upload or a
 * pointless ~21-store re-projection.
 */
export async function mergeRemoteEnvelope(
  envelope: BeanpodFileV4,
  familyId: string | null,
  /**
   * ⚠️ REQUIRED. What this caller can prove about its OWN document — the worker
   * owns the lineage decision and cannot make it without this. There is no
   * default, because a default is a decision nobody made, and the boolean it
   * replaced (`adopt`) was a second entry point that could be forgotten.
   */
  basis: LineageBasis,
  opts?: RequestOpts,
  /**
   * A restore point's revision (stale-file protection R3.14; only `restorePoints.ts` sets it).
   * The worker merges the payload and skips the floor check and raise; no Drive metadata is
   * attached; the docless re-issue below never turns it into a wholesale install.
   */
  payloadOnly = false
  // ⚠️ `MergeOutcome` from `protocol.ts`, the ONE declaration. The worker returns
  // it and this is the only boundary it crosses, so a second copy here could only
  // ever drift.
): Promise<MergeOutcome> {
  // ⚠️ NO PRE-CHECK HERE ANY MORE, AND ITS REMOVAL IS THE FIX.
  //
  // A `rehydrateFailed` latch used to be tested at this point. It could not
  // work: this runs BEFORE `request()` → `ensureReady()` → `spawn()`, and
  // `spawn()` is where the rehydrate happens and where the latch would be set —
  // so on the very sequence it was written for (worker dies, respawn's rehydrate
  // fails, merge proceeds) the flag was still false when it was read. The
  // retryable re-issue went through `requestCore` and skipped this wrapper
  // entirely, and a rehydrate that RESOLVED empty never set it at all.
  //
  // The worker now REFUSES a merge it was not told to install wholesale when it
  // holds no document (`applyAndProject.mergeRemoteEnvelope`). That is the one
  // place the fact is actually known, it is checked at the moment of the merge
  // rather than before it, and it covers all three docless routes instead of one.
  let res: MergeOutcome;
  // R2.10: the Drive metadata read before this content, from the stale-file coordinator.
  const meta = payloadOnly ? undefined : driveMetaFor(envelope);
  try {
    res = await request<MergeOutcome>(
      'mergeRemoteEnvelope',
      { envelope, familyId, basis, meta, ...(payloadOnly ? { payloadOnly: true } : {}) },
      opts
    );
  } catch (err) {
    // ⚠️ THE OTHER HALF OF THE SAME SIGNAL. A rebase that could not run either
    // adopts (`user-file`) or throws (everything else), so reporting only the
    // resolved side would leave the COMMON case dark. Rethrown untouched — this
    // observes, it does not handle.
    if (err instanceof PodLineageError && err.rebaseUnavailable) {
      noteRebaseUnavailable(familyId, 'blocked', err.unavailableDetail);
    }
    // C1: a compaction refused to publish over peer edits made on the old lineage after it.
    // Its own event, so "compaction blocked by a moved remote" is countable apart from the
    // lineage block the user sees (which is identical either way).
    if (err instanceof PodLineageError && err.remoteMovedAfterCompaction) {
      logEvent({
        level: 'warn',
        surface: 'pod-lineage',
        message: 'compacted document not published: the remote moved after the compaction',
        context: {
          action: 'remote-moved-after-compaction',
          error_code: err.verdict,
          ...(familyId ? { family_id: familyId } : {}),
        },
      });
    }
    // ⚠️ MAIN NEVER ASSERTS ABSENCE; IT ONLY CORROBORATES THE WORKER'S.
    //
    // The worker refuses a merge it was not told to install wholesale when it
    // holds no document. That refusal is correct and stays exactly as written.
    // But a worker whose respawn rehydrate resolved EMPTY meets it on every
    // `baseline` call — three of them (`hydrateFromEnvelope`, `loadFromFile`'s
    // merging branch, and the poll) — so the device latches for the rest of the
    // session where it used to self-heal. Main is the only layer that remembers
    // being TOLD the cache was empty, and it survives the respawn that lost the
    // worker's own memory of it, so main re-states the instruction ONCE.
    //
    // The tempting simplification is to compute the basis at the call site:
    // `cacheProvenEmptyFor === familyId ? {kind:'no-local-document'} : ...`. It
    // is strictly worse. That sends the wholesale-install instruction on MAIN'S
    // BELIEF ALONE, so a stale value while the worker genuinely holds this
    // family's document destroys a resident document with no guard, no rebase
    // and no banner — the exact failure this whole change set exists to stop.
    // Overriding only AFTER a proven `worker-holds-no-document` means main never
    // claims the document is absent, it only agrees.
    //
    // BOUNDED TO ONE, and never recursive: the re-issue is a single `request`
    // that is not itself substituted. `mergeRemoteEnvelope` is in
    // `RETRYABLE_METHODS`, so the worst case is two dispatches each with their
    // own single respawn replay — stated here so nobody has to derive it.
    if (
      !payloadOnly &&
      err instanceof LocalDocUnreadableError &&
      err.cause === 'worker-holds-no-document' &&
      cacheProvenEmptyFor === familyId &&
      basis.kind !== 'no-local-document'
    ) {
      logEvent({
        level: 'warn',
        surface: 'pod-lineage',
        message: 'merge re-issued as a wholesale install — main had been told this cache was empty',
        context: { action: 'no-local-document-corroborated', family_id: familyId },
      });
      res = await request<MergeOutcome>(
        'mergeRemoteEnvelope',
        {
          envelope,
          familyId,
          basis: { kind: 'no-local-document' } satisfies LineageBasis,
          meta,
        },
        opts
      );
      if (res.rebaseUnavailable)
        noteRebaseUnavailable(familyId, res.action, res.rebaseUnavailableDetail);
      noteRemovedMembersCarried(res, familyId);
      noteFenceDepsAfterMerge(res, familyId);
      noteDocumentRevocations(familyId ?? envelope.familyId, res.revocations);
      notifyMergeOutcome(
        mergeEvent(res, familyId ?? envelope.familyId, envelope, 'no-local-document')
      );
      noteDocInstalled();
      bumpOpenCycle('reconstruction');
      return res;
    }
    throw err;
  }
  if (res.rebaseUnavailable) {
    noteRebaseUnavailable(familyId, res.action, res.rebaseUnavailableDetail);
  }
  if (res.rebasePersistPending) noteRebasePersistPending(familyId);
  noteRemovedMembersCarried(res, familyId);
  noteFenceDepsAfterMerge(res, familyId);
  // R5.23: the document's revocation mirror, for the envelope adoption that follows.
  noteDocumentRevocations(familyId ?? envelope.familyId, res.revocations);
  // R2.10 / R4: the floor check and the heal, to the one stale-file coordinator.
  notifyMergeOutcome(mergeEvent(res, familyId ?? envelope.familyId, envelope, basis.kind));
  // The worker installed a document for this family, so whatever we knew about
  // an empty cache is stale. (`kept-local` too: it kept a document it holds.) A plain merge or
  // a kept-local leaves every acknowledged write in the document, so the anchor stays.
  noteDocInstalled({ keepAcks: res.action === 'merged' || res.action === 'kept-local' });
  // Resolved ⇒ the remote was decrypted and Automerge-loaded. A throw (corrupt
  // payload, worker timeout) is NOT a reconstruction and must not be counted.
  bumpOpenCycle('reconstruction');
  return res;
}

/**
 * What a merge terminus needs to report. A DELIBERATELY LOOSER view of
 * `MergeOutcome` (`protocol.ts`), which is the source of truth for the shape.
 *
 * ⚠️ EXACTLY THESE KEYS, all but `action` optional. Callers pass fresh object
 * literals (see `docClient.test.ts`), so widening the `Pick` to `heads`/`dirty`/
 * `changed`/`remoteHeads` would break them — and the terminus genuinely does not need them.
 * `carried`/`carryFailed` are excluded for a second reason: the carry is reported
 * from `mergeRemoteEnvelope`'s own wrapper (`finishMerge`), so every caller is
 * covered by construction rather than by whether it happens to log a terminus.
 */
export type MergeTerminusOutcome = Pick<
  MergeOutcome,
  | 'action'
  | 'replayed'
  | 'conflicts'
  | 'rootConflicts'
  | 'counterStats'
  | 'counterRebase'
  | 'docStats'
  | 'rebaseBaseline'
  | 'rebaseBaselineMode'
>;

/**
 * Report where a merge ended up. ONE implementation, both termini.
 *
 * ⚠️ THE TWO TERMINI DRIFTED, and the one that drifted is the one that matters
 * most. The poll terminus carried `replayed`/`conflicts` and escalated to
 * `warn` when the replay dropped a write; the OPEN terminus — the path an
 * offline peer actually takes when it comes back and gets rebased — logged a
 * bare `info` with neither field. So the case the soak exists to measure was
 * the case that reported nothing. Two copies of one question is how that
 * happens; there is now one.
 *
 * `where` separates the buckets for the 50/surface/min limiter, which keys on
 * (surface, message).
 */
export function logMergeTerminus(
  where: string,
  outcome: MergeTerminusOutcome,
  familyId: string | null
): void {
  // ⚠️ ON THE SUCCESS PATH TOO, so the RATE is measurable and not just the
  // failures. `replayed=`/`conflicts=` appear only on a rebase, so their presence
  // is itself the answer to "did a rebase happen".
  const parts: string[] = [];
  if (outcome.action === 'rebased') {
    // #117 writer flip: what the Counter pass did. `counter_carries` is one per canonical key
    // with growth; `carry_superseded` foreign carries that met an existing register;
    // `rebase_mode` is `ledger` (fresh: every key against the fold ledger), `ledger+baseline`
    // (not fresh: foreign keys against this peer's own baseline) or `baseline` (the restore
    // rule); `none` only from a worker that reported no Counter pass. Present on every rebase
    // (a measured zero), never defaulted away.
    const r = outcome.counterRebase;
    parts.push(
      `replayed=${outcome.replayed ?? 0}`,
      `conflicts=${outcome.conflicts ?? 0}`,
      `counter_carries=${r?.carries ?? 0}`,
      `carry_superseded=${r?.superseded ?? 0}`,
      `rebase_mode=${r?.mode ?? 'none'}`,
      `fresh=${r?.fresh ? 1 : 0}`
    );
  }
  // #117 plan F: root conflicts on every action the worker reported them for. A
  // root conflict hides one map's entities and never goes away, so `total` alone
  // would warn on every poll forever for an affected family; only `added` (this
  // merge introduced one, and the worker pushed a full projection for it) is news.
  const rootAdded = outcome.rootConflicts?.added ?? 0;
  if (outcome.rootConflicts) {
    parts.push(`root_conflicts=${outcome.rootConflicts.total}`, `added=${rootAdded}`);
  }
  // #117 Phase 2: the Counter map's shape on every action. `counter_keys` is growth between
  // compactions, `ledger_keys` the bounded fold ledger and `ledger_oldest` its oldest fold
  // generation (`none` when empty). `counter_conflicts` means two writers shared an INCREMENT
  // key, which construction forbids: a bug, so `warn`. `carry_conflicts` (two peers put one
  // carry register without having merged each other) is the documented residual: `info`.
  // `counter_malformed` (a key this build cannot read, e.g. a newer build's field) stays `info`:
  // the key persists until compaction, so a warn would fire on every poll for the whole
  // mixed-fleet window. Findable by grep on `counter_malformed=`.
  const counterConflicts = outcome.counterStats?.conflicts ?? 0;
  if (outcome.counterStats) {
    const c = outcome.counterStats;
    parts.push(
      `counter_keys=${c.keys}`,
      `counter_conflicts=${c.conflicts}`,
      `carry_conflicts=${c.carryConflicts}`,
      `counter_malformed=${c.malformed}`,
      `ledger_keys=${c.ledgerKeys}`,
      `ledger_oldest=${c.ledgerOldest ?? 'none'}`
    );
  }
  logEvent({
    // A rebase that dropped a write is not routine: `conflicts` counts edits the
    // replay could not carry, so a family that lost something is findable
    // without a repro. Nor is a merge that created a root conflict, nor a shared Counter key.
    level: outcome.conflicts || rootAdded > 0 || counterConflicts > 0 ? 'warn' : 'info',
    surface: 'pod-lineage',
    message: `${where} ${outcome.action}`,
    context: {
      action: outcome.action,
      ...(outcome.docStats
        ? { perf_doc_ops: outcome.docStats.ops, perf_doc_changes: outcome.docStats.changes }
        : {}),
      ...(familyId ? { family_id: familyId } : {}),
      ...(parts.length > 0 ? { detail: parts.join(',') } : {}),
      // Which baseline a rebase used, on its own key: `detail` is already past its cap.
      ...(outcome.action === 'rebased' ? { kind: rebaseBaselineKind(outcome) } : {}),
    },
  });
}

/** The rebased terminus's `kind`: never a fabricated default when the worker did not say.
 *  `baseline-src-level` is a level-only take (nothing replayed, a replay may already have run). */
function rebaseBaselineKind(
  outcome: MergeTerminusOutcome
): 'baseline-own' | 'baseline-src' | 'baseline-src-level' | 'baseline-unknown' {
  if (outcome.rebaseBaseline === 'committed') return 'baseline-own';
  if (outcome.rebaseBaseline === 'compaction-source') {
    return outcome.rebaseBaselineMode === 'level-only' ? 'baseline-src-level' : 'baseline-src';
  }
  return 'baseline-unknown';
}

/**
 * The rebase was asked for and could not run.
 *
 * ⚠️ THIS IS THE SOAK'S DECIDING SIGNAL, and it has to be a `logEvent`. It was
 * a `sink.perf('automerge.rebaseUnavailable', 1)` — a 1ms sample, and
 * `perfTiming.record` escalates to telemetry only at/above 250ms, so it reached
 * the console and nothing else. Without it, "the rebase machinery is broken"
 * and "the guard correctly refused" are indistinguishable in CloudWatch and
 * there is no evidence on which to enable compaction.
 *
 * `warn`, not `error`: nothing failed for the user — the peer got the same
 * outcome it would have got before the rebase existed. It is a degradation of a
 * safety net, which is exactly what a soak wants to count.
 */
function noteRebaseUnavailable(
  familyId: string | null,
  outcome: string,
  /**
   * Why the rebase did not run and what each baseline looked like, exactly as the worker's
   * `formatRebaseUnavailable` wrote it (`reason=…,committed=…,source=…`). Logged as given, or
   * `REBASE_DETAIL_UNKNOWN` when absent, never omitted.
   */
  detail?: string
): void {
  logEvent({
    level: 'warn',
    surface: 'pod-rebase',
    message: 'rebase unavailable',
    context: {
      action: 'rebase-unavailable',
      error_code: outcome,
      detail: detail ?? REBASE_DETAIL_UNKNOWN,
      ...(familyId ? { family_id: familyId } : {}),
    },
  });
}

/**
 * A compaction-source rebase installed, but its immediate (bounded) cache persist had not settled
 * when the bound ran out. It keeps running; until it lands, a force-kill can still leave the
 * cache on the pre-rebase document. The re-open is fenced to level-only only when the committed
 * baseline is not in that document's history or the cache is ahead; with a missing baseline it
 * is an `idempotent-replay`, the accepted residual.
 */
function noteRebasePersistPending(familyId: string | null): void {
  logEvent({
    level: 'warn',
    surface: 'pod-rebase',
    message: 'rebase persist did not settle',
    context: {
      action: 'rebase-persist-pending',
      ...(familyId ? { family_id: familyId } : {}),
    },
  });
}

/** C10: a restore carried removed-member tombstones (and deleted the rows) into the chosen
 *  file. Its own event, so "a restore would have un-removed a member" is countable. */
function noteRemovedMembersCarried(res: MergeOutcome, familyId: string | null): void {
  if (!res.removedMembers) return;
  logEvent({
    level: 'info',
    surface: 'pod-lineage',
    message: 'restore kept removed members removed',
    context: {
      action: 'removed-members-carried',
      count: res.removedMembers.carried,
      detail: `rows_deleted=${res.removedMembers.rowsDeleted}`,
      ...(familyId ? { family_id: familyId } : {}),
    },
  });
}

/**
 * The second half of a missing-deps cache replay (2026-10-15). `logCacheReplay` only warns for
 * rows waiting on missing deps, because the remote usually has them; the first merge of the
 * session answers whether it did. Still missing after it means the waiting edits rest on
 * changes neither this cache nor the family file holds YET: on the first such session the
 * remote may simply be behind another device that holds the deps and has not pushed, so that
 * warns. It pages only once FENCE_GIVE_UP_MERGES sessions in a row have missed, the point at
 * which the next open gives the fence up. Delivered is the success-path counter that makes
 * the rate measurable.
 */
function noteFenceDepsAfterMerge(res: MergeOutcome, familyId: string | null): void {
  if (!res.fenceDepsAfterMerge) return;
  const familyCtx = familyId ? { family_id: familyId } : {};
  const merges = res.fenceMerges ?? 0;
  const detail = `deps=${res.fenceDepsAfterMerge},merges=${merges}`;
  if (res.fenceDepsAfterMerge === 'missing') {
    const context = { action: 'deps-missing-after-merge', detail, ...familyCtx };
    const message = 'cache replay deps still missing after remote merge';
    if (merges >= FENCE_GIVE_UP_MERGES) {
      reportError({ surface: 'cache-replay', severity: 'critical', message, context });
    } else {
      logEvent({ level: 'warn', surface: 'cache-replay', message, context });
    }
    return;
  }
  logEvent({
    level: 'info',
    surface: 'cache-replay',
    message: 'cache replay deps delivered by remote merge',
    context: { action: 'deps-delivered-by-merge', detail, ...familyCtx },
  });
}

/** Serialize + encrypt the current doc; main assembles the envelope + uploads.
 * `heads` are the heads of exactly the serialized doc (#65) — commit them as the
 * Drive baseline once the write is acked. */
export function exportEncryptedPayload(): Promise<ExportedPayload> {
  return request('exportEncryptedPayload');
}

/** Verify a fetched/round-tripped envelope decrypts + materializes (no install).
 * Rejects with `CorruptPayloadError` if not. Pass `{quiet}` on classify-locally paths. */
export function verifyEnvelope(envelope: BeanpodFileV4, opts?: RequestOpts): Promise<{ ok: true }> {
  return request('verifyEnvelope', { envelope }, opts);
}

/**
 * Read ONLY the Drive connections out of a fetched envelope — decrypt, take one
 * collection, discard the document.
 *
 * The narrow return type is deliberate: this is called on a device whose pod is
 * lineage-BLOCKED, right next to the merge path it must not take. See the
 * worker-side doc comment before widening it.
 */
export function readDriveConnections(
  envelope: BeanpodFileV4,
  opts?: RequestOpts
): Promise<{ connections: DriveConnection[] }> {
  return request('readDriveConnections', { envelope }, opts);
}

/** DEV/E2E-only: load a raw (unencrypted) Automerge binary as the doc. */
export async function loadSnapshot(binary: Uint8Array): Promise<{ loaded: true }> {
  const res = await request<{ loaded: true }>('loadSnapshot', { binary });
  noteDocInstalled();
  return res;
}
/** DEV/E2E-only: serialize the doc to a raw (unencrypted) binary. */
export function exportSnapshot(): Promise<{ binary: Uint8Array }> {
  return request('exportSnapshot');
}

/** Current doc heads. Also the canonical read-RPC probe the worker-death/recovery
 * test-suite drives (`docClient.test.ts`).
 *
 * Production caller since #65: `syncService`'s open-guard, which asks whether our
 * doc holds changes Drive never received. That caller MUST pass `{quiet: true}` —
 * it classifies the failure itself (`heads-probe-failed`) and a second
 * `doc-worker` report for one benign, self-healing degradation would be noise on
 * a paging-adjacent surface. */
export function getHeads(opts?: RequestOpts): Promise<{ heads: Heads }> {
  return request('getHeads', undefined, opts);
}

/** Gather every photoId referenced across registered collections (for `gcOrphans`).
 * Pass `{quiet:true}` — a `collect`-hook throw is the fail-safe abort, not a toast. */
export function collectReferencedPhotoIds(opts?: RequestOpts): Promise<{ ids: string[] }> {
  return request('collectReferencedPhotoIds', undefined, opts);
}

/**
 * The values `settings.planToken` has held in `familyId`'s document history, newest first: the
 * last source of `planTokenRecovery` (#95 WP2). Read in the worker, off the main thread; the
 * caller asks once per family per session and confirms every value with the billing server
 * before writing one. `familyMatch: false` when the resident document is another family's.
 * Pass `{quiet: true}`: the caller classifies a failure.
 */
export function findPastPlanTokens(
  familyId: string,
  opts?: RequestOpts
): Promise<PastPlanTokensResult> {
  return request('findPastPlanTokens', { familyId }, opts);
}
export function applyChanges(changes: Uint8Array[]): Promise<{ heads: Heads; landed: boolean }> {
  return request('applyChanges', { changes });
}

/** Re-persist the envelope cache after a main-thread `currentEnvelope` change.
 * Envelope-cache persistence is a degradation (a cold-start unlock convenience),
 * not a critical write — pass `{quiet:true}` so a failure doesn't fire the
 * misleading critical "We couldn't update your data" toast; the caller classifies
 * + logs it instead (see `syncService.persistEnvelopeSafely`). */
export function persistEnvelope(envelope: BeanpodFileV4, opts?: RequestOpts): Promise<void> {
  return request('persistEnvelope', { envelope }, opts);
}
export function readEnvelope(): Promise<{ envelope: BeanpodFileV4 | null }> {
  return request('readEnvelope');
}

/** Force an immediate cache persist (backgrounding flush). */
export async function flush(): Promise<void> {
  const before = mutatesSinceFlush;
  await request('flush');
  // Only what was acknowledged BEFORE the flush is now persisted (C12).
  mutatesSinceFlush = Math.max(0, mutatesSinceFlush - before);
}

/** Probe worker liveness; recover if it doesn't answer promptly. A no-op unless
 * we're in worker mode, a worker is actually spawned, AND there's an active session
 * (`currentFamilyId` set) — so it never spawns a worker just to ping, and never fires
 * signed-out or in tests without a worker. Called on foreground (`visibilitychange`
 * → visible) so a backgrounded mobile PWA whose worker the OS reaped self-heals on
 * resume instead of stranding the user's first tap on a 45 s timeout. */
export async function checkWorkerLiveness(): Promise<void> {
  if (mode === 'inline' || !worker || !currentFamilyId) return;
  try {
    await request('ping', undefined, { quiet: true, timeoutMs: PING_TIMEOUT_MS });
  } catch (err) {
    // A ping timeout already ran recoverDeadWorker AND telemetered the recovery
    // (severity 'warning') inside requestCore, so we do NOT re-report it here (that
    // would double-count). A non-timeout probe failure isn't expected (dispatch
    // 'ping' can't throw), but log it so it can never be fully silent.
    console.warn('[docClient] liveness probe failed — worker recovered on next request', err);
  }
}
/**
 * Drop the current doc but keep the key + cache. Does NOT clear the projection
 * (the merge repopulates it).
 *
 * ⚠️ NO LONGER THE WAY TO ASK FOR A WHOLESALE ADOPT, and no production path
 * calls it for that any more. `mergeRemoteEnvelope` takes a `LineageBasis`, and
 * `{ kind: 'no-local-document' }` states the intent IN the request — which
 * survives a worker respawn, whereas a preceding `dropDoc()` RPC does not: the
 * rehydrate installs a document again and the replayed merge would find one.
 * Say it with the basis; this remains only for teardown-shaped callers.
 */
export function dropDoc(): Promise<void> {
  return request('dropDoc');
}

/** Drop the in-memory doc + projection (sign-out); does NOT delete the cache. */
export async function reset(): Promise<void> {
  // reset() during the quiet window is the teardown itself; nothing to change here —
  // the next initDoc (below) re-arms normal toast policy.
  setCurrentFamily(null);
  keyGeneration++;
  familyKey = null;
  familyKeyRaw = null;
  familyKeyFamilyId = null;
  docActor = null;
  lastAckHeads = null;
  mutatesSinceFlush = 0;
  projectionRepushes = 0;
  projectionRepushCapLogged = false;
  releaseActorLease();
  await request('reset');
  // Clear the main-thread mirror too — a worker-only reset would leave a stale
  // projection readable across a family-switch (cross-session data bleed).
  resetProjection();
  clearStoresAuthoritative();
}
/**
 * Close + delete the encrypted cache DB (sign-out / clear data / forget family),
 * and say whether it is actually gone.
 *
 * ⚠️ RETURNS THE OUTCOME, and every caller acts on it (#100). It used to stay
 * `Promise<void>` so the sign-out path never learned, and "sign out and clear
 * data" told people their data had left the browser when it had not. This is
 * still the ONE log site for the worker-level outcome, so callers must not log
 * it again; they decide what the person is told.
 *
 * The worker now waits for the delete (bounded), and every peer connection,
 * including a stale late-open, answers `versionchange` by closing. So
 * `deleted: false` means exactly one thing: still blocked at the deadline.
 */
export async function clearCache(familyId: string): Promise<CacheClearResult> {
  const result = (await request('clearCache', { familyId })) as CacheClearResult | undefined;
  resetProjection();
  clearStoresAuthoritative();
  if (result?.deleted === true) {
    // The success-path counter, so the blocked RATE is measurable.
    logEvent({
      level: 'info',
      surface: 'cache-persist',
      message: 'cache deleted',
      context: { action: 'clear-cache' },
    });
    return { deleted: true };
  }
  if (result?.deleted === false) {
    logEvent({
      level: 'warn',
      surface: 'cache-persist',
      message: 'cache delete still blocked at the deadline',
      // A stated privacy invariant, not a nicety: the encrypted cache is still
      // on disk after the person asked for it to go.
      context: { action: 'clear-cache', error_code: 'delete-blocked' },
    });
    return { deleted: false };
  }
  // An older worker bundle mid-deploy answers `{}`. Unknown is NOT clean:
  // over-reporting is the safe direction for a privacy claim.
  logEvent({
    level: 'warn',
    surface: 'cache-persist',
    message: 'cache delete returned no result',
    context: { action: 'clear-cache', error_code: 'unknown-result' },
  });
  return { deleted: false };
}

/** Test-only: the retry allowlist, so its membership is assertable. */
export const __RETRYABLE_METHODS_FOR_TESTING: ReadonlySet<string> = RETRYABLE_METHODS;

/** Test-only: tear down all client state between cases. */
export function __resetDocClientForTesting(): void {
  try {
    worker?.terminate();
  } catch {
    /* noop */
  }
  worker = null;
  readyPromise = null;
  pending.clear();
  nextCid = 1;
  mode = 'worker';
  familyKey = null;
  familyKeyRaw = null;
  familyKeyFamilyId = null;
  docActor = null;
  dataPolicy = emptyDataPolicy();
  policyPostedGate = createChangeGate();
  releaseActorLease();
  currentFamilyId = null;
  cacheProvenEmptyFor = null;
  cacheReplayedCleanFor = null;
  lastAckHeads = null;
  mutatesSinceFlush = 0;
  projectionDirty = false;
  projectionRepushInFlight = false;
  projectionFailureGen = 0;
  projectionRepushes = 0;
  projectionRepushCapLogged = false;
  needsRehydrate = false;
  rehydrating = false;
  inlineExecutor = null;
  rehydrator = null;
  cachePersistFailedHandler = null;
  cacheReleasedHandler = null;
  localChangeHandler = null;
  setWriteGate(null);
  __resetReadOnlyRefusalForTesting();
}
