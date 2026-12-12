/**
 * ADR-032 — the typed wire contract between the main thread (`docClient`) and
 * the Automerge Web Worker (`docWorker`). This file owns ONLY the message
 * envelope + error/delta shapes; it imports domain payload types rather than
 * re-declaring them so the wire can never drift from the entity model.
 *
 * Design:
 *   - Every request carries a correlation id (`cid`); every response echoes it.
 *   - Responses are generic (`result` + optional `delta`); the typed method
 *     wrappers live in `docClient`, keeping this contract small.
 *   - Unsolicited worker→main messages (ready / perf / log) carry NO `cid` and
 *     are distinguished by `signal`.
 *   - Typed errors survive `postMessage` via a name→{serialize,reconstruct}
 *     registry (structured-clone drops the class); unknown names fall back to a
 *     generic `DocWorkerError`.
 */
import type { CollectionName } from '@/types/automerge';
import {
  CorruptPayloadError,
  PayloadTooLargeError,
  LocalDocUnreadableError,
  CacheInitError,
  StaleBuildCounterError,
} from '@/types/sync';
import type { CacheInitStage, CacheInitLoss } from '@/types/sync';
import type { PayloadLoadError, PayloadLoadStep } from '@/types/sync';
import { PodLineageError, type LineageVerdict } from '@/services/sync/podLineage';
import type { PodLineage } from '@/types/models';
import type { ReconcileNote } from './reconcile';
import type { RemoteBaselineRow } from '@/services/sync/remoteBaseline';
import type { DocumentRevocations } from '@/services/sync/envelopeMerge';
// Type-only: erased on main, so the main bundle never pulls `counterFields`' Automerge import.
import type { CounterStats, CounterCollection } from './counterFields';
import type { DriveMeta, FloorCheckOutcome, FloorSubRecordKey, SubRecordWrite } from './driveFloor';

/** Automerge heads — the change-frontier hashes. Opaque to the main thread. */
export type Heads = string[];

/**
 * What `exportEncryptedPayload` hands main. ONE declaration, imported by both
 * the worker function and the `docClient` wrapper. The two sides used to
 * hand-write the same literal independently with nothing cross-checking them;
 * if the client learns `lineage` and the worker forgets to return it, the
 * destructure yields `undefined`, typed by a lying declaration, and every save
 * writes 4.0 for a compacted pod. A type here makes that a compile error.
 */
export interface ExportedPayload {
  payload: string;
  heads: Heads;
  /** The document's lineage at export; `null` for a never-compacted family. */
  lineage: PodLineage | null;
  /**
   * The document holds Counter keys or a fold ledger (#117): `beanpodVersionFor` writes 6.0.
   * Optional so an older worker double degrades to "no" (today's label), never a throw.
   */
  hasCounters?: boolean;
}

// ─── Projection deltas (worker → main, applied before an RPC resolves) ───────

/**
 * A change to apply to the main-thread projection mirror. Kept entity-level for
 * edits (O(1) surgical apply — no whole-collection re-clone) and `bulk` only for
 * first-load / merge, where the worker streams a collection in slices.
 */
export type ProjectionDelta =
  | { kind: 'upsert'; collection: CollectionName; id: string; entity: unknown }
  | { kind: 'remove'; collection: CollectionName; id: string }
  | { kind: 'settings'; settings: unknown }
  /** A slice of one collection. `reset` on the FIRST slice clears it first. */
  | { kind: 'bulk'; collection: CollectionName; reset: boolean; entities: Array<[string, unknown]> }
  /** Several deltas applied together (one batch op, or a multi-collection merge). */
  | { kind: 'multi'; deltas: ProjectionDelta[] };

/**
 * What the caller can tell the worker about ITS OWN document's standing.
 *
 * ⚠️ REQUIRED, and exhaustive, so a merge cannot be reached without stating one.
 * The old `adopt = false` boolean was a second entry point with a default, and a
 * default is a decision nobody made.
 *
 * ⚠️ `no-local-document` is NOT a lineage verdict. Three store paths force a
 * wholesale install because the worker may be holding a DIFFERENT family's
 * document. If they said `user-file`, a `same` verdict would return `merge` and
 * the remote would be CRDT-merged into a foreign family's document — durable
 * cross-family corruption. Two orthogonal questions, two arms.
 *
 * ⚠️ `heads`, never a fingerprint string: `remoteBaseline.ts` is type-imported
 * by worker code and must stay value-free so those imports are erased. Main
 * decodes; the worker compares heads.
 */
export type LineageBasis =
  | { kind: 'no-local-document' }
  /**
   * ⚠️ `user-file` CARRIES HEADS TOO, and omitting them made the whole
   * "an explicit choice should not be the destructive one" fix a no-op. The
   * worker needs a baseline to REBASE; with no heads on this arm the rebase was
   * structurally unreachable and every user-file open fell through to a
   * wholesale adopt — exactly the behaviour the policy change was meant to
   * replace. The producer had the heads in hand and threw them away.
   */
  | { kind: 'user-file'; heads: string[] | null }
  | { kind: 'baseline'; heads: string[] | null };

/**
 * What `mergeRemoteEnvelope` answers — THE contract, declared once.
 *
 * ⚠️ IT WAS HAND-COPIED FIVE TIMES: the worker's return annotation, `docClient`'s
 * declared return, a `MergeResult` local inside that same function,
 * `MergeTerminusOutcome`, and a `merged` local in `syncService`. Five places to
 * check when asking "what does a merge return?", and five chances to disagree — a
 * field added to the worker and forgotten in `syncService`'s copy is dropped
 * silently, because that copy is an annotation on a value that already has the
 * field. This is that declaration; the two deliberately-LOOSER views below name it.
 *
 * The optional fields are optional for a reason worth keeping: **the presence of
 * the field is itself the answer**. `replayed` only exists on a rebase, so a
 * consumer testing `replayed !== undefined` is asking "did a rebase happen?" —
 * which is why they are not defaulted to 0.
 */
/**
 * Size of a document as the worker found it on open or on a remote install (R8, `doc-load`).
 * `bytes` is the DECRYPTED length (never base64), `ops`/`changes` come from `Automerge.stats`,
 * `durationMs` is the decrypt + load time. Main logs it; the worker cannot telemeter.
 */
export interface DocStats {
  ops: number;
  changes: number;
  bytes: number;
  durationMs: number;
  /**
   * #124: the worker's own scalar-writer gate for the family this cache open installed
   * (`scalarWritesOn` over the policy the realm holds). Set only by `initAndLoadCache`; absent
   * from an older worker, which `doc-load` reports as `off`.
   */
  scalarOn?: boolean;
}

export interface MergeOutcome {
  action: 'merged' | 'adopted' | 'kept-local' | 'rebased';
  /** Present on `adopted` and `rebased`: the installed remote's size (R8). */
  docStats?: DocStats;
  heads: Heads;
  dirty: boolean;
  changed: boolean;
  remoteHeads: Heads;
  /** How many ops a rebase replayed. Absent on every other action. */
  replayed?: number;
  /** Fields both sides wrote that could not be merged; the saved value stayed. */
  conflicts?: number;
  /**
   * The policy asked for a rebase and it could not run, so this outcome is a
   * fallback rather than the policy's own answer. Diagnostic only — nothing
   * branches on it. `user-file` adopts only; every other context throws.
   */
  rebaseUnavailable?: true;
  /** Why the rebase could not run and what each baseline looked like (`formatRebaseUnavailable`). */
  rebaseUnavailableDetail?: string;
  /** Which baseline a rebase was composed against, and in which mode. `rebased` only. */
  rebaseBaseline?: RebaseBaselineSource;
  rebaseBaselineMode?: RebaseBaselineMode;
  /**
   * A compaction-source rebase persists at once, bounded; this says the persist had not
   * settled when the bound ran out (it keeps running). `rebased` only, absent when it settled.
   */
  rebasePersistPending?: true;
  /**
   * A RESTORE (`ours-newer` × `user-file` adopt) carried this device's `removedMembers`
   * tombstones into the chosen file and deleted the matching member rows (C10), so a restore
   * cannot un-remove a member. Absent when it changed nothing.
   */
  removedMembers?: { carried: number; rowsDeleted: number };
  /**
   * Root keys (`COLLECTION_NAMES` + `settings`) holding more than one concurrent value after
   * this operation, and how many of those it introduced (#117, plan F; `countRootConflicts`).
   * A root conflict hides the losing map's entities and persists forever, so only `added > 0`
   * is news: it raises the terminus to `warn`, and on a merge it is also when the worker
   * pushed a full projection instead of deltas. Present on every action the worker returns;
   * optional so the deliberately looser views (`MergeTerminusOutcome`) can omit it.
   */
  rootConflicts?: { total: number; added: number };
  /**
   * The Counter map's shape after this operation (#117 Phase 2, `counterStats`): live keys,
   * keys two writers shared (`conflicts`, a bug, raises the terminus to `warn`), keys this build
   * cannot read (`malformed`, info only: they persist until compaction) and the fold ledger's
   * size. Present on every action the worker returns; optional for the looser views.
   */
  counterStats?: CounterStats;
  /** What the rebase's Counter pass did (#117 writer flip). `rebased` only. */
  counterRebase?: CounterRebase;
  /**
   * The cache replay left rows waiting on missing deps (the base fence is up), and this was the
   * session's first remote merge into that document: did the remote supply them (`delivered`)
   * or are they still missing (`missing`, logged as `deps-missing-after-merge`)? `merged`
   * only, and absent when unfenced or already answered this open (2026-10-15).
   */
  fenceDepsAfterMerge?: 'missing' | 'delivered';
  /**
   * Beside `fenceDepsAfterMerge`: the consecutive sessions that merged a remote and still
   * missed the deps, this one included (0 after `delivered`). A first `missing` may only mean
   * the remote is behind a device that has not pushed yet, so main pages only once this
   * reaches `FENCE_GIVE_UP_MERGES`, the point where the next open gives the fence up.
   */
  fenceMerges?: number;
  /**
   * The document's revocation mirror after this operation (stale-file protection R5.23; read by
   * `worker/revocationsMirror.documentRevocations`). The `docClient` facade hands it to
   * `services/sync/documentRevocations.ts`, and the envelope adoption that follows the merge
   * unions it into `revokedKeys`. Present on every action the worker returns; optional for the
   * looser views and test doubles, where its absence means "the envelope's tombstones alone".
   */
  revocations?: DocumentRevocations;
  /**
   * What the heal of displaced maps did on this operation (stale-file protection R4.16 to
   * R4.19, `worker/healDisplaced.ts`): the merge-time heal on `merged`, the install history
   * scan on `adopted`. Absent when the heal found nothing to report.
   */
  heal?: HealReport;
  /**
   * The Drive floor check on this merge (stale-file protection R2.10, `worker/driveFloor.ts`):
   * was the remote behind what Drive is known to have held, does the merged document now hold
   * that target, and what happened to the floor. Absent on `kept-local` (the remote was not
   * merged), when no family database is open for this family, and from an older worker.
   */
  staleFile?: StaleFileCheck;
}

/**
 * What the merge terminus found about Drive's file against the floor and the stamp (R2.10).
 * Declared once, beside the check that builds it (`driveFloor.ts`).
 */
export type StaleFileCheck = FloorCheckOutcome;

/**
 * The Drive metadata read BEFORE the content read this envelope came from (R2.10's ordering
 * rule): the stamp it carried and the content id then. Attached to a merge request by the
 * `docClient` facade; never threaded through callers.
 */
export type MergeDriveMeta = DriveMeta;

/** A confirmed Drive write, for the write terminus's floor raise (R2.9). */
export interface ConfirmedWrite {
  familyId: string;
  /** The heads the uploaded document was exported at. */
  heads: Heads;
  /** Its lineage (`driveFloor.lineageKeyOf`). */
  lineage: string;
  /** The write ack's content id, when the provider returned one. */
  contentId: string | null;
}

/** What the write-terminus raise did (logged by the coordinator). */
export interface ConfirmedWriteResult {
  outcome: 'raised' | 'reset' | 'unchanged' | 'refused';
  /** Why nothing was raised: the document lacks the heads, no heads, another family is open
   *  (or none), or the row write failed. */
  reason?: 'heads-not-held' | 'no-heads' | 'no-family' | 'write-failed';
  errorCode?: string;
}

/**
 * One read (and optional compare-and-set write) of a floor-row sub-record: the coordinator's
 * repair record or the pin throttle (Structure rule 4). The content is owned by
 * `services/sync/restorePoints.ts`; the worker only stores it, in the one floor-row
 * transaction, so two tabs cannot both claim one restore.
 */
export interface FloorRecordRequest {
  familyId: string;
  key: FloorSubRecordKey;
  write?: SubRecordWrite;
}

export type FloorRecordResult =
  /** `value`: the sub-record after the call; `written`: this call's write landed. */
  | { ok: true; value: unknown; written: boolean }
  /** Another family's database is open (or none), or the row read/write failed. */
  | { ok: false; reason: 'no-family' | 'io-failed'; errorCode?: string };

/**
 * The floor and the live document, for `driveHoldsDevice()` (R2.11). `facts` is null when no
 * floor is recorded. `state` says why there is nothing to compare: no live document of this
 * family in the worker, or a floor read that failed (both answer "unknown", which keeps).
 */
export interface DriveFloorSnapshot {
  state: 'ok' | 'no-document' | 'unreadable';
  /** The live document's family (null when none is installed). */
  familyId: string | null;
  facts: { lineage: string; heads: string[]; marker: string | null } | null;
  localHeads: Heads;
  localLineage: string | null;
  errorCode?: string;
}

/**
 * One displaced map the heal repaired or examined (`map` is the key name, `settings`, `loan`,
 * `aiApiKeys`, never an id). `keysConflicted` counts keys both sides changed: the winner kept.
 */
export interface HealApplied {
  map: string;
  keysRestored: number;
  keysConflicted: number;
}

/** A whole-array or whole-entity replacement found by the detector: reported, never healed. */
export interface HealSkipped {
  /** The array's field name (`todos.assigneeIds`) or the entity's collection; never an id. */
  map: string;
  reason: 'array' | 'entity';
}

/** A displaced map whose heal threw. Not ledgered, so the pending scan retries it. */
export interface HealFailed {
  map: string;
  errorCode: string;
  /** The displacement's ledger id: main dedupes the report on it (once per session). Never logged. */
  displacementId: string;
}

/**
 * The heal's report (stale-file protection R4). `wrote` is what the repair toast (WP6) keys on:
 * at least one value was restored, and `eventId` (the first such displacement's ledger id) is
 * the same on every device that heals it, so one toast per event. `ledgerFailed` counts heals
 * whose ledger entry could not be written (the heal itself stands; a repeat is harmless).
 */
export interface HealReport {
  wrote: boolean;
  eventId?: string;
  applied: HealApplied[];
  skipped: HealSkipped[];
  failed: HealFailed[];
  ledgerFailed: number;
  /** A retry was due but its pending record could not be written or cleared (`healPending.ts`). */
  retryUnrecorded?: true;
  /** Present when a history scan ran (install or pending retry). */
  scan?: {
    changes: number;
    decoded: number;
    durationMs: number;
    /** Stopped at its time bound; the decode step resumes on the next open. */
    aborted: boolean;
    /** The retry cap was reached: the scan is no longer attempted for this cache. */
    gaveUp?: boolean;
  };
}

/**
 * The named op that writes the document's revocation mirror (`worker/revocationsMirror.ts`).
 * Here so main can name it without importing the worker module, which imports Automerge.
 */
export const RECORD_REVOCATIONS_OP = 'recordRevocations';

/**
 * Sessions that merged a remote and STILL missed the deps before the next open gives the
 * missing-deps fence up (round 3): fenced twice, given up on the third open. An offline or cold
 * open (no merge) never counts, so a device that simply has not reached Drive keeps its rows.
 * Here, not in the worker, so main's paging threshold and the worker's give-up cannot drift.
 */
export const FENCE_GIVE_UP_MERGES = 2;

/**
 * Why the rebase composer refused to replay at all; the merge then takes the rebase-unavailable
 * path (block, or adopt under `user-file`). ONE union for the composer, the worker's merge, the
 * lineage error and `docClient.noteRebaseUnavailable`:
 *  - `'transactions'` (C8): a transaction lost a write, so its balance effects must not cross.
 *  - `'ledger-window'` (#117 writer flip, plan §C): the peer is more than `LEDGER_WINDOW`
 *    generations behind the target and holds Counter keys, so a pruned ledger entry would read
 *    as "never folded" and its growth would be double-counted. Ledger mode only.
 */
export type RebaseBlock = 'transactions' | 'ledger-window';

/**
 * Why a requested rebase did not run: the composer's refusals (`RebaseBlock`), the second
 * baseline's two fences (`unprovable-shift`, `document-behind-baseline`), no baseline at all,
 * and the machinery failures. Each array is the single source for its union, for
 * `formatRebaseUnavailable` and for its test.
 */
export const REBASE_UNAVAILABLE_REASONS = [
  'transactions',
  'ledger-window',
  'unprovable-shift',
  'no-usable-baseline',
  'document-behind-baseline',
  'cannot-compose',
  'migrate-threw',
  'compose-threw',
  'apply-threw',
] as const;
export type RebaseUnavailableReason = (typeof REBASE_UNAVAILABLE_REASONS)[number];

/** The committed (Drive) baseline the caller sent, as the rebase found it. */
export const COMMITTED_BASELINE_STATES = ['usable', 'missing', 'empty', 'not-in-history'] as const;
export type CommittedBaselineState = (typeof COMMITTED_BASELINE_STATES)[number];

/** The target's compaction source (`podLineage.fromHeads`), as the rebase found it. */
export const SOURCE_BASELINE_STATES = [
  'usable',
  'absent',
  'not-in-history',
  'restore-generation',
] as const;
export type SourceBaselineState = (typeof SOURCE_BASELINE_STATES)[number];

/** Which baseline a rebase was composed against. */
export type RebaseBaselineSource = 'committed' | 'compaction-source';

/**
 * What a rebase may do with its baseline (`selectRebaseBaseline`):
 *  - `replay`: the committed baseline, today's behaviour;
 *  - `idempotent-replay`: the compaction source with no committed baseline; refuses a shift;
 *  - `level-only`: the compaction source where a replay may already have happened (a committed
 *    baseline this history lacks, or a cache already on a newer lineage); takes the target only
 *    when there is nothing to replay.
 */
export type RebaseBaselineMode = 'replay' | 'idempotent-replay' | 'level-only';

/** What `noteRebaseUnavailable` logs when the worker gave no detail (never omitted). */
export const REBASE_DETAIL_UNKNOWN = 'reason=unknown';

/**
 * The one shape of the `pod-rebase` "rebase unavailable" `detail`. Fixed enums only, and short
 * enough for the 200-character `detail` cap whatever the combination. `cacheAhead` appends
 * `,cache=ahead`: the cache was on a newer lineage, which forces a source baseline level-only.
 */
export function formatRebaseUnavailable(
  reason: RebaseUnavailableReason,
  committed: CommittedBaselineState,
  sourceState: SourceBaselineState,
  cacheAhead?: boolean
): string {
  return `reason=${reason},committed=${committed},source=${sourceState}${cacheAhead ? ',cache=ahead' : ''}`;
}

/**
 * The rebase's Counter pass, as one object so the next figure is a field, not a property at
 * four sites (#117 writer flip, plan §B). Reported on the `rebased` terminus.
 */
export interface CounterRebase {
  /** `carry` ops replayed (one per canonical key with growth), of `replayed`. */
  carries: number;
  /** Foreign carries that met an existing register on the target and stood down. */
  superseded: number;
  /** Which knowledge the growth was computed against (`CounterRebaseMode`). */
  mode: CounterRebaseMode;
  /** The peer held every `fromHeads` change, so its foreign keys read the ledger too. */
  fresh: boolean;
}

/**
 * Which knowledge a rebase's Counter pass subtracted (#117 writer flip, plan Requirements 4, 6):
 *  - `ledger`: every key against the target's fold ledger (a fresh peer);
 *  - `ledger+baseline`: own keys against the ledger, foreign keys against this peer's own
 *    baseline (a non-fresh peer, whose foreign copies may be stale in either direction);
 *  - `baseline`: every key against this peer's own baseline (the peer predates a restore).
 */
export type CounterRebaseMode = 'ledger' | 'ledger+baseline' | 'baseline';

/** What a cache replay did (C5c, data-layer audit 2026-10-03). Main logs it as `cache-replay`. */
export interface CacheReplay {
  /** Anything was skipped or left pending: `droppedIncrements > 0 || missingDeps > 0`. */
  recovered: boolean;
  /** Increment rows that would not decrypt, unframe or apply. Kept on disk, never replayed. */
  droppedIncrements: number;
  /** Change hashes the replayed document depends on and does not hold (`getMissingDeps`). */
  missingDeps: number;
  /** Increment rows read. */
  incrementCount: number;
  /**
   * The cache's BASE was proven corrupt under a live same-family document, so the cache was
   * deleted and re-seeded from that document (C5e). Absent otherwise.
   */
  corruptBaseReplaced?: true;
  /**
   * Round 3: the cache held another LINEAGE than the live same-family document, so it was not
   * merged in; the live document was kept. Main logs `cache-lineage-stale`.
   */
  lineageStale?: true;
  /**
   * Which way the stale lineage went: `live-newer` superseded the cache; `cache-newer` kept it
   * (no row deleted) and fenced this realm's base writes until the live document adopts the
   * cache's lineage through a remote merge.
   */
  lineageDirection?: 'live-newer' | 'cache-newer';
  /** Quarantined rows (`qinc:*`) on disk after this open, when there are any. */
  quarantinedTotal?: number;
  /** Best-effort bookkeeping steps that failed this open (`<step>:<error name>`). Logged by main. */
  bookkeepingFailed?: string[];
  /** Round 3 (C5a): the base would not decrypt on 3 consecutive opens and was re-seeded. */
  baseReseeded?: 'repeated-decrypt-failure';
  /**
   * Round 3: rows reported for the FIRST time this open (newly quarantined, or newly seen
   * waiting on missing deps). Only these page; a row already reported is logged, not paged.
   */
  newlyReported?: number;
  /** Round 3: increment rows moved out of replay (`qinc:*`) this open. */
  quarantined?: number;
  /**
   * Round 3: the missing-deps fence gave up (two sessions merged a remote and still missed the
   * deps) and the base was rewritten.
   */
  fenceGaveUp?: true;
}

/** What `initAndLoadCache` answers. `replay` is present whenever a cache was read. */
export interface InitAndLoadResult {
  loaded: boolean;
  remoteBaseline: RemoteBaselineRow | null;
  replay?: CacheReplay;
  /** Present whenever a cache was read (not on a miss or the empty-cache reseed). */
  docStats?: DocStats;
  /**
   * Set on the cache-install path (no live document). `false`: the worker did NOT push the full
   * projection, because the snapshot `loadProjectionSnapshot` pushed just before, for this
   * family, was built from a document with the same heads by this same build, so the main
   * projection already shows exactly this document. `true`: it pushed. Absent on every other
   * path (a miss, a merge into a live document, an older worker). Test it as
   * `projected === false`; anything else means the projection was rewritten or is unknown.
   * A skipped push still installed the document: `docClient` marks it authoritative as usual.
   */
  projected?: boolean;
  /**
   * The heal's report (stale-file protection R4): the merge-time heal of the live-document merge,
   * or the pending history scan an earlier failed heal or aborted scan left for this open.
   * Absent when nothing was found.
   */
  heal?: HealReport;
}

/** Why `loadProjectionSnapshot` painted nothing (main logs it as `snap=miss-<reason>`). */
export type SnapshotMissReason =
  /** No snapshot row for this family. */
  | 'absent'
  /** Another `SNAPSHOT_MANUAL_REV`, or a payload that is not a snapshot's shape. */
  | 'version'
  /** A delta names a collection this build does not know; refused before any chunk is pushed. */
  | 'collections'
  /** The row would not open, decrypt or parse, or the push threw. */
  | 'error';

/** What `loadProjectionSnapshot` answers. `reason` is set whenever `hit` is false. */
export interface SnapshotLoadResult {
  hit: boolean;
  reason?: SnapshotMissReason;
  /** ISO time of the last committed Drive baseline in this cache (the wall stamp's time while the
   *  rebuild runs); absent when the device has none. */
  baselineCheckedAt?: string;
  /** The error name when reading that baseline row failed (the paint is unaffected); the
   *  main thread logs it once per open. */
  baselineReadError?: string;
}

/**
 * What `findPastPlanTokens` answers (#95 WP2, `planTokenHistory`): the values `settings.planToken`
 * has held in the resident document's history. ONE declaration for the worker and `docClient`.
 */
export interface PastPlanTokensResult {
  /** `false`: the resident document is not the family asked about, so nothing was read. */
  familyMatch: boolean;
  /** Distinct values, newest first, capped. Candidates for a server check, and secrets. */
  tokens: string[];
  /** Changes in the history the scan read (0 when nothing was read). */
  changes: number;
  /** How long the scan took in the worker, in ms. */
  durationMs: number;
}

// ─── Mutation ops (main → worker; the `changeDoc` closures, made declarative) ─

export type MutationOp =
  | { op: 'set'; collection: CollectionName; id: string; entity: unknown }
  | {
      op: 'patch';
      collection: CollectionName;
      id: string;
      patch: Record<string, unknown>;
      deleteKeys?: string[];
      /** Stamped onto the entity ONLY when the patch actually wrote something (#117), so an
       *  all-unchanged patch leaves the heads untouched and reports `changed: false`. */
      updatedAt?: string;
      /**
       * The snapshot `patch` was derived from (#117, ADR-039): for each patched key, the value
       * the caller read before building the new one. The worker reconciles three-way, writing
       * only the caller's own changes (`patch` vs `base`) and leaving anything the document
       * changed meanwhile (a merged peer edit, a queued write) alone. A key absent from a
       * supplied `base` is additive: it inserts and overwrites, never deletes. Omitted
       * entirely, the document itself is the base (the target becomes `patch` in place).
       * Never widens what a write touches: only the keys of `patch` are walked.
       * A patch to a `COUNTER_FIELDS` field (#117 Phase 2) WITHOUT a base is applied raw (not
       * unfolded) and is reserved for the worker's rebase composer.
       */
      base?: Record<string, unknown>;
      /** Behavior when `collection[id]` is absent (default `'throw'`):
       *  - `'throw'`  — reject (a real entity should exist; a genuine bug).
       *  - `'create'` — init `collection[id] = {}` then apply (the two-level
       *                 `notificationReads[memberId]` sub-map, whose member slice
       *                 may not exist yet).
       *  - `'skip'`   — no-op, echo `undefined` (tolerates the concurrent-delete
       *                 TOCTOU race; the caller leaves a breadcrumb). */
      onMissing?: 'throw' | 'create' | 'skip';
    }
  | { op: 'delete'; collection: CollectionName; id: string }
  /** Relative read-modify-write done atomically INSIDE one worker `changeDoc`.
   * `onMissing:'skip'` no-ops (echoes `undefined`) on the concurrent-delete race
   * instead of throwing. `updatedAt`, when supplied, is stamped onto the entity
   * (mirrors `patch`) so a cascade balance change advances the entity timestamp. */
  | {
      op: 'increment';
      collection: CollectionName;
      id: string;
      field: string;
      delta: number;
      updatedAt?: string;
      onMissing?: 'throw' | 'skip';
    }
  /**
   * WORKER-INTERNAL (like the rebase's base-less raw `patch`): one rebase CARRY (#117 writer
   * flip, plan §B; `counterGrowthOps`). Puts `minor` (integer minor units at the scale `name`
   * carries) as the plain-integer carry register `name` (`carryKeyFor`) on entity
   * `(collection, id)`. Never an increment and never a `Counter`: a register is put-only, so an
   * accidental `.increment` on it is a TypeError rather than probe e' corruption. THE REGISTER
   * RULE: when the target already holds `name`, an `exact` carry (the peer's own actor key)
   * OVERWRITES it and a foreign one is skipped and counted (`carrySuperseded`). An absent
   * entity is skipped (the compactor deleted it). Main never sends one.
   */
  | {
      op: 'carry';
      collection: CounterCollection;
      id: string;
      name: string;
      minor: number;
      exact: boolean;
    }
  | { op: 'batch'; ops: MutationOp[] }
  /** Named handlers whose domain logic lives in the worker (e.g. photo attach). */
  | { op: 'named'; name: string; args: Record<string, unknown> };

/**
 * The args of the `patchSettings` named op: a per-key, three-way merge into the settings
 * singleton (#95, #117). A `type`, not an `interface`, so it is assignable to the named op's
 * `Record<string, unknown>` args.
 */
export type PatchSettingsArgs = {
  /** The fields to write. Reconciled per key against `base` (arrays per item). */
  patch: Record<string, unknown>;
  /** Fields to clear. Each counts as a write only when the field exists. */
  deleteKeys?: string[];
  /** Seeds a document that has no settings object yet; ignored once one exists. */
  defaults?: Record<string, unknown>;
  /** The snapshot `patch` was derived from (see the `patch` op's `base`). Omitted: the
   *  document's own settings are the base. */
  base?: Record<string, unknown>;
  /** Stamped onto the settings ONLY when the op wrote something. */
  updatedAt?: string;
};

// ─── Envelope ────────────────────────────────────────────────────────────────

/**
 * `setDataPolicy` (#117 Counter writes, #124 scalar strings): the served data policy, retained by
 * `docClient` and re-posted with `setActor` at the same three sites. A `null` flag means no policy
 * has ever reached this device for it; the worker falls back to `COUNTER_WRITES_DEFAULT` / no mint.
 *
 * `scalarFamilies` (#124 per-family canary): the family ids whose family-scoped scalar value is
 * EFFECTIVELY on (served `scalarWritesFamily: true` and the update floor open). The worker stores
 * the scalar half and decides per RPC, against the family of the document being written
 * (`scalarWritesOn`); main never matches a family. An older main sends no list, which the worker
 * reads as `[]`: fail closed both ways.
 */
export type SetDataPolicyArgs = {
  counterWrites: boolean | null;
  scalarWrites: boolean | null;
  scalarFamilies: string[];
};

/**
 * No policy has reached this device or realm: every flag `null`, no family listed. THE empty
 * policy for main (`docClient`, `registry/dataPolicy.ts`) and the worker alike. A factory, so no
 * holder can share (and mutate) one array.
 */
export function emptyDataPolicy(): SetDataPolicyArgs {
  return { counterWrites: null, scalarWrites: null, scalarFamilies: [] };
}

/** THE shape check for a family list: an array of non-empty strings. */
export function isFamilyIdList(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((id) => typeof id === 'string' && id !== '');
}

/**
 * What `setDataPolicy` answers (#124): the worker's own verdict right after storing the policy.
 * `scalarOn` is `scalarWritesOn` for the resident family (`family`, `null` = none named yet);
 * `listOk` is `false` when `scalarFamilies` was malformed and replaced by `[]`. An older worker
 * answers nothing.
 */
export interface SetDataPolicyResult {
  scalarOn: boolean;
  family: string | null;
  listOk: boolean;
}

/** The scalar half of the policy, as the worker stores it. */
export interface ScalarPolicy {
  scalarWrites: boolean | null;
  scalarFamilies: readonly string[];
}

/**
 * THE scalar-writer predicate (#124), used ONLY by the worker's gate: on when the fleet flag is
 * on, or when `familyId` (the family the RPC writes for; `null` = unknown, which never matches)
 * is on the list. Pure, so `doc-load`'s `scalarOn` and the gate cannot disagree.
 */
export function scalarWritesOn(policy: ScalarPolicy, familyId: string | null): boolean {
  return (
    policy.scalarWrites === true || (familyId !== null && policy.scalarFamilies.includes(familyId))
  );
}

/** A request from main → worker. `method` names the handler; `args` is its input. */
export interface RpcRequest {
  cid: number;
  method: string;
  args?: unknown;
}

/** A successful response. `delta` (when present) is applied to the projection
 * BEFORE the caller's promise resolves, so read-after-write is race-free. */
export interface RpcOk {
  cid: number;
  ok: true;
  result?: unknown;
  delta?: ProjectionDelta;
  /** `mutate` only: did the op actually change the doc? A no-op (a skipped
   * `onMissing:'skip'`, or a named op that wrote nothing) leaves heads unchanged;
   * `docClient.mutate` then skips the Drive-save trigger. Absent ⇒ treated as
   * changed (the safe default for every non-mutate response). */
  changed?: boolean;
  /** `mutate` only: what the reconciler found worth reporting (#117). The worker cannot
   * telemeter, so its findings ride the response and `docClient.mutate` logs them. Absent
   * when there is nothing to report. */
  notes?: ReconcileNote[];
  /** `mutate` only: the document's heads after the write (C12), so main can tell a respawn's
   * rehydrate that lost an acknowledged write. */
  heads?: Heads;
}

/** What one dispatched RPC hands back before the envelope wraps it: `RpcOk` minus the
 * correlation fields. ONE declaration shared by `dispatch`, the worker loop, the inline
 * bridge and `docClient`'s executor type, so a new response field cannot be carried on one
 * path and dropped on another. */
export type DispatchReply = Omit<RpcOk, 'cid' | 'ok'>;

export interface RpcErr {
  cid: number;
  ok: false;
  error: SerializedError;
}

export type RpcResponse = RpcOk | RpcErr;

/** Which cache OPERATION failed + its error class — small triage detail carried on
 * a `cache-persist-failed: true` signal so a durability failure is diagnosable
 * blind (see docs/plans/2026-07-13-cache-persist-durability-signal.md). Only the
 * failing error's `name`, or a fixed sentinel where the failure has no `Error`
 * (a blocked delete), crosses the postMessage boundary — PII-free, no stack, no
 * message.
 *
 * `'open'` is not a write: it means the cache DB itself could not be opened or
 * re-seeded, so nothing will persist for the rest of the session. Widening this
 * union is safe — verified 2026-09-07 that NO exhaustive `switch` or `Record`
 * anywhere in the tree is keyed on `kind`; every consumer either passes it
 * through or reads only the boolean beside it. */
export interface CachePersistFailureDetail {
  kind: 'base' | 'increment' | 'open';
  errorName: string;
}

/** Outcome of a cache-DB delete. `deleted: false` means the delete was still
 *  blocked by another connection at the deadline (`CACHE_DELETE_TIMEOUT_MS`) and
 *  the encrypted cache is still on disk.
 *
 *  ⚠️ AN OBJECT, NOT A BARE BOOLEAN. This value crosses four layers and a
 *  postMessage boundary; `await docClient.clearCache(id)` returning `true` reads
 *  as "did what?" at every one of them, and a bool is the signature that quietly
 *  acquires a second meaning later. A future field joins the object instead of
 *  forcing a fifth signature change. */
export interface CacheClearResult {
  deleted: boolean;
}

/** Unsolicited worker → main messages (no correlation id). */
export type WorkerSignal =
  | { signal: 'ready' }
  | { signal: 'perf'; label: string; durationMs: number; ctx?: Record<string, number> }
  | { signal: 'log'; level: 'debug' | 'info' | 'warn' | 'error'; message: string }
  /**
   * A streamed projection chunk for a first-load / remote-merge. The worker
   * posts these across successive messages (one per collection slice) BEFORE the
   * triggering RPC's response, so each is applied on the main thread as its own
   * task (no single long task) and all land before the promise resolves (the
   * load/merge barrier). `final` marks the last chunk — `docClient` bumps
   * `docVersion` once then, not per-chunk. See ADR-032.
   */
  | { signal: 'projection'; delta: ProjectionDelta; final: boolean }
  /**
   * The worker's debounced cache persist failed (or recovered). Main maps this
   * to the persistent "local durability broken" banner — the worker owns the
   * cache post-migration, so this replaces the old main-thread
   * `setCachePersistFailed` coupling. See ADR-032 (Persist/Drive split).
   */
  | { signal: 'cache-persist-failed'; failed: boolean; detail?: CachePersistFailureDetail }
  /**
   * Another context (usually another tab) deleted this family's cache, and the
   * worker has closed its connection so that delete could finish (#100). Main
   * ends this tab's session: the person asked for the family's data to leave
   * this browser, and this tab must not keep showing it or writing it back.
   * No payload: the one other `versionchange` cause (an upgrade) never leaves
   * the worker realm.
   */
  | { signal: 'cache-released' };

/** Type guards for routing an inbound worker message. */
export function isRpcResponse(m: unknown): m is RpcResponse {
  return typeof m === 'object' && m !== null && typeof (m as RpcResponse).cid === 'number';
}
export function isWorkerSignal(m: unknown): m is WorkerSignal {
  return typeof m === 'object' && m !== null && typeof (m as WorkerSignal).signal === 'string';
}

// ─── Typed error transport ───────────────────────────────────────────────────

/** A wire-safe error: plain fields only, plus a discriminant for reconstruction. */
export interface SerializedError {
  name: string;
  message: string;
  /** Extra allowlisted fields for typed errors (e.g. CorruptPayloadError.step). */
  data?: Record<string, unknown>;
}

/** Generic error for any worker failure that isn't a registered typed error. */
export class DocWorkerError extends Error {
  readonly op?: string;
  constructor(message: string, op?: string) {
    super(message);
    this.name = 'DocWorkerError';
    this.op = op;
  }
}

/**
 * The worker crashed while calls were in flight. `onWorkerError` rejects EVERY
 * pending call with this — so it's classified as an expected-degradation in
 * `surface()` (like `CorruptPayloadError`) and stays QUIET per-call: the crash is
 * surfaced exactly ONCE at the crash site, not once per drained pending RPC.
 * Awaiting callers still reject (only the duplicate toasts are suppressed).
 */
export class WorkerCrashError extends DocWorkerError {
  constructor(message: string, op?: string) {
    super(message, op);
    this.name = 'WorkerCrashError';
  }
}

/**
 * The worker refused a call because no document is loaded yet (or any more): a lifecycle
 * state, not a fault of the caller's args. Typed so main can classify it by class
 * (`recurringProcessor` treats it as infrastructure, never as a strike against an item)
 * instead of matching message text. Extends `DocWorkerError`, so every existing generic
 * catch still sees it.
 */
export class NoDocumentLoadedError extends DocWorkerError {
  constructor(message: string, op?: string) {
    super(message, op);
    this.name = 'NoDocumentLoadedError';
  }
}

interface ErrorCodec {
  serialize: (err: unknown) => Record<string, unknown> | undefined;
  reconstruct: (message: string, data: Record<string, unknown> | undefined) => Error;
}

/**
 * name → codec. Register a typed error once; new typed errors are a one-line
 * add, not new plumbing. Reconstruction preserves the class so downstream
 * `instanceof` checks (e.g. the CorruptPayloadError recovery dispatch) keep
 * working across the boundary.
 */
type PayloadErrorCtor = new (
  message: string,
  step: PayloadLoadStep,
  familyId: string | null,
  payloadBytes: number | null
) => PayloadLoadError;

/**
 * One codec for every `PayloadLoadError` subclass — they share a constructor
 * shape, so a second hand-written codec would be the same six lines waiting to
 * drift on the next field.
 */
const payloadCodec = (Ctor: PayloadErrorCtor): ErrorCodec => ({
  serialize: (err) =>
    err instanceof Ctor
      ? { step: err.step, familyId: err.familyId, payloadBytes: err.payloadBytes }
      : undefined,
  reconstruct: (message, data) =>
    new Ctor(
      message,
      (data?.step as PayloadLoadStep) ?? 'load',
      (data?.familyId as string | null) ?? null,
      (data?.payloadBytes as number | null) ?? null
    ),
});

/**
 * `PodLineageError`'s own codec — its constructor shape is (verdict, message),
 * not the payload family's (message, step, familyId, bytes), so it cannot reuse
 * `payloadCodec`.
 */
const lineageCodec: ErrorCodec = {
  serialize: (err) =>
    err instanceof PodLineageError
      ? {
          verdict: err.verdict,
          rebaseUnavailable: err.rebaseUnavailable,
          remoteMovedAfterCompaction: err.remoteMovedAfterCompaction,
          unavailableDetail: err.unavailableDetail,
        }
      : undefined,
  reconstruct: (message, data) => {
    const err = new PodLineageError((data?.verdict as LineageVerdict) ?? 'conflict', message);
    // ⚠️ ONLY SET IT WHEN TRUE. Assigning `undefined` still MINTS the own
    // property, so `'rebaseUnavailable' in err` and `{...err}` would both
    // report it on every ordinary block. Nothing reads it that way today, and
    // `toBeUndefined()` cannot tell absent from present-and-undefined — so the
    // test would not catch the day something does.
    if (data?.rebaseUnavailable === true) err.rebaseUnavailable = true;
    if (data?.remoteMovedAfterCompaction === true) err.remoteMovedAfterCompaction = true;
    if (typeof data?.unavailableDetail === 'string') err.unavailableDetail = data.unavailableDetail;
    return err;
  },
};

const ERROR_REGISTRY: Record<string, ErrorCodec> = {
  // ⚠️ Keys are LITERAL strings, never `Ctor.name`: the prod build minifies and
  // a mangled key would never match `serializeError`'s `err.name`, silently
  // degrading every typed error to a generic DocWorkerError on main.
  CorruptPayloadError: payloadCodec(CorruptPayloadError),
  PayloadTooLargeError: payloadCodec(PayloadTooLargeError),
  // Reconstruct to the real class so `surface()`'s `instanceof WorkerCrashError`
  // check (crash-toast dedup) works when a drained pending call rejects.
  WorkerCrashError: {
    serialize: () => undefined,
    reconstruct: (message) => new WorkerCrashError(message),
  },
  PodLineageError: lineageCodec,
  // Without this entry the refusal arrives as a generic `DocWorkerError` and
  // `recurringProcessor` counts a not-yet-loaded worker as a cascade strike.
  NoDocumentLoadedError: {
    serialize: () => undefined,
    reconstruct: (message) => new NoDocumentLoadedError(message),
  },
  // ⚠️ REQUIRED NOW THAT THE REFUSAL IS THROWN IN THE WORKER. Without an entry
  // here the class arrives on main as a generic `DocWorkerError`, `blockCode`
  // and `inlineMessageKey` are gone, `isRemoteBlocker` returns false, and every
  // latch, banner and save-refusal that dispatches on it silently stops seeing
  // it — the refusal would protect the document and then say nothing, which is
  // the exact failure this whole change set exists to eliminate.
  //
  // Its constructor takes the failure class, and the message is rebuilt from it,
  // so `cause` is what has to survive the wire.
  LocalDocUnreadableError: {
    serialize: (err) => (err instanceof LocalDocUnreadableError ? { cause: err.cause } : undefined),
    reconstruct: (_message, data) =>
      new LocalDocUnreadableError(typeof data?.cause === 'string' ? data.cause : 'unknown'),
  },
  // ⚠️ WITHOUT THIS ENTRY THE VERDICT IS THE FIELD THAT GETS STRIPPED. The class
  // would arrive on main as a generic `DocWorkerError`, `loss` would read
  // `undefined`, and `replaceDocWithCacheRecovery`'s table lookup would land on
  // the fail-safe "refuse" arm for EVERY cache-init failure — reinstating the
  // cold-boot lockout this class exists to remove, while type-checking clean.
  CacheInitError: {
    serialize: (err) =>
      err instanceof CacheInitError
        ? { stage: err.stage, loss: err.loss, cause: err.cause }
        : undefined,
    reconstruct: (_message, data) =>
      new CacheInitError(
        // Fail SAFE on a malformed wire value: an unrecognised `loss` must mean
        // "something to lose" (refuse) rather than silently authorising a
        // wholesale install. The stage default is diagnostic only.
        data?.stage === 'load' ? 'load' : ('open' as CacheInitStage),
        (data?.loss === 'nothing-to-lose'
          ? 'nothing-to-lose'
          : 'something-to-lose') as CacheInitLoss,
        typeof data?.cause === 'string' ? data.cause : 'unknown'
      ),
  },
  // #117 Phase 2: a compaction refused over a newer build's Counter field. Without this entry
  // it arrives on main as a `DocWorkerError` and `usePodCompaction` reports it as a corrupt
  // rebuild, when the honest answer is "update the app".
  StaleBuildCounterError: {
    serialize: (err) =>
      err instanceof StaleBuildCounterError
        ? { collection: err.collection, field: err.field }
        : undefined,
    reconstruct: (_message, data) =>
      new StaleBuildCounterError(
        typeof data?.collection === 'string' ? data.collection : 'unknown',
        typeof data?.field === 'string' ? data.field : 'unknown'
      ),
  },
};

/** Convert any thrown value into a wire-safe `SerializedError`. Never throws. */
export function serializeError(err: unknown): SerializedError {
  const name = err instanceof Error && err.name ? err.name : 'Error';
  const message = err instanceof Error ? err.message : String(err);
  const codec = ERROR_REGISTRY[name];
  return { name, message, data: codec?.serialize(err) };
}

/**
 * Rebuild an Error from the wire. Registered typed errors reconstruct to their
 * real class (so `instanceof` works); everything else becomes a `DocWorkerError`
 * carrying the original name in its message.
 */
export function reconstructError(se: SerializedError, op?: string): Error {
  const codec = ERROR_REGISTRY[se.name];
  if (codec) return codec.reconstruct(se.message, se.data);
  const e = new DocWorkerError(se.name === 'Error' ? se.message : `${se.name}: ${se.message}`, op);
  return e;
}

/** Test-only: register an extra codec (kept out of the frozen default set). */
export function __registerErrorCodecForTesting(name: string, codec: ErrorCodec): void {
  ERROR_REGISTRY[name] = codec;
}
