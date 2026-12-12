/**
 * Restore points (stale-file protection R3.13 to R3.15, plan 2026-12-11, WP3). Owned here and
 * nowhere else: the pin, the prune and the restore. Decisions are pure functions over plain
 * values (`decidePin`, `decidePrune`, `newestFirst`, `decideRestoreStart`); the rest is a thin
 * shell over the provider's revision API (`getRevisionStore`) and the worker.
 *
 * PIN (R3.13). After a confirmed save, at most once per 24 hours per device (a local "last
 * checked" time in the floor row, a throttle only), the file's revision list is read. Drive's
 * list is the only record of what is pinned, so the 24 hours are per FILE: when its newest
 * pinned revision is younger than 24 hours another device already pinned and only the throttle
 * moves. Otherwise the revision THIS save created is pinned, named by the `headRevisionId` on
 * this save's own ack; with no id on the ack nothing is pinned (never "whatever is newest",
 * which could be an old build's stale write).
 *
 * PRUNE (R3.13). Drive refuses to unpin a revision that is no longer the head (400
 * `illegalKeepForeverModification`, spike S1), so pins beyond the 40 newest are DELETED, which
 * is permanent. ⚠️ Deleting the head revision silently reverts the file's content to the
 * previous one (spike S1), so the deletable ids are a branded type that only `decidePrune`
 * mints, and it mints none without a fresh head read, never the head of that read, never the
 * newest entry of the list, never the revision just pinned, and never anything that is not
 * older than every pin it keeps.
 *
 * RESTORE (R3.14, R3.15). When a merge's result does not hold the target heads (floor plus
 * stamp), the coordinator (`staleFileRepair.ts`, the only place a restore starts) calls the
 * handler registered here. It lists the revisions, reverses them (Drive lists oldest first),
 * downloads newest first, and merges each revision's document PAYLOAD through the one worker
 * merge with the payload-only flag (the worker skips the floor check and raise and refuses
 * another lineage). A revision's key dicts never reach anything: the envelope sent to the
 * worker is rebuilt without them (`payloadOnlyEnvelope`), and this module adopts no envelope.
 * It stops when the target is held or the list is exhausted, then saves (each merge has
 * already healed, inside `mergeDocs`). Bounded in revisions, bytes and time; at most once per
 * event id (lineage plus missing heads), complete or partial, through a repair record in the
 * floor row that is resumed after a closed tab and capped at 3 attempts. An attempt that ends
 * `deferred` (Drive, token, worker or family unavailable) gives its count back and waits the
 * shared failure ladder instead (`deferRecord`), so transient failures never end an event.
 *
 * NOTICE LEDGER. The same record keeps what the person was told (`told`, `claimNotice`), for
 * every repair kind, so the notice and the restore's ended list cannot disagree.
 *
 * Release gate: everything here is inert while `driveRestorePoints` is off (no revision call,
 * nothing pinned, the restore handler only logs). It stays off in production until greg's S1
 * check with the app's own clients and a second account passes (plan, Order and release 5).
 */
import { isFlagEnabled } from '@/config/flags';
import { logEvent } from '@/services/telemetry/logEvent';
import { reportError } from '@/utils/errorReporter';
import { severityFor } from '@/utils/pagingPolicy';
import { classifyTransientFailure } from '@/utils/transientFailure';
import { delay } from '@/utils/timing';
import { BACKOFF_MAX_MS, nextBackoffMs } from '@/utils/backoff';
import * as perfTiming from '@/utils/perfTiming';
import * as docClient from '@/services/automerge/worker/docClient';
import type { FloorRecordResult, Heads } from '@/services/automerge/worker/protocol';
import type { FloorSubRecordKey, StaleCause } from '@/services/automerge/worker/driveFloor';
import { DriveApiError, DriveFileNotFoundError } from '@/services/google/driveService';
import { TokenExpiredError } from '@/services/google/googleAuth';
import type { BeanpodFileV4 } from '@/types/syncFileV4';
import {
  getRevisionStore,
  type RevisionInfo,
  type RevisionStore,
  type StorageProvider,
} from './storageProvider';
import { parseBeanpodV4 } from './fileSync';
import {
  noticeRepair,
  scheduleRestoreResume,
  setTargetNotHeldHandler,
  type ResumeOptions,
  type TargetNotHeldEvent,
} from './staleFileRepair';

const SURFACE = 'stale-file';

/** Pin at most once per this long per file (R3.13). */
export const PIN_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** Pins kept; older pinned revisions are deleted (R3.13). */
export const PINS_KEPT = 40;
/** A restore stops after this many revisions, bytes or milliseconds (R3.15). */
export const RESTORE_BOUNDS = {
  revisions: 30,
  bytes: 150 * 1024 * 1024,
  durationMs: 3 * 60_000,
} as const;
export type RestoreBounds = { revisions: number; bytes: number; durationMs: number };
/** Attempts per event before it is reported as `attempts_exhausted` (WP3 error paths). A
 *  deferred attempt does not count (`deferRecord`). */
export const RESTORE_MAX_ATTEMPTS = 3;
/** Ended event ids kept in the repair record. Repairs are rare; this outlasts any repeat. */
const ENDED_CAP = 20;
/** A revision named by an ack can lag the list by 0.4 to 0.8 s (spike S1): one pin retry. */
const PIN_NOT_FOUND_RETRY_MS = 1500;

/** The release flag, read here (and for the stamp in `staleFileRepair.ts`) and nowhere else. */
function enabled(): boolean {
  return isFlagEnabled('driveRestorePoints');
}

// ─── Pure decisions ───────────────────────────────────────────────────────────

export type PinDecision =
  /** The ack named no revision: nothing is pinned this time, and the throttle does not move. */
  | { kind: 'no-revision-id' }
  /** The file's newest pin is younger than 24 hours (another device, or an earlier save). */
  | { kind: 'pinned-recently' }
  | { kind: 'pin'; revisionId: string };

/** Pin this save's own revision, unless the FILE already has a pin from the last 24 hours. */
export function decidePin(input: {
  /** The file's revisions, oldest first, as listed. */
  revisions: readonly RevisionInfo[];
  /** The `headRevisionId` on THIS save's ack. */
  ackRevisionId: string | null | undefined;
  nowMs: number;
}): PinDecision {
  if (!input.ackRevisionId) return { kind: 'no-revision-id' };
  let newestPin: RevisionInfo | undefined;
  for (const r of input.revisions) if (r.keepForever) newestPin = r;
  const pinnedAt = newestPin?.modifiedTime ? Date.parse(newestPin.modifiedTime) : NaN;
  if (Number.isFinite(pinnedAt) && input.nowMs - pinnedAt < PIN_INTERVAL_MS) {
    return { kind: 'pinned-recently' };
  }
  return { kind: 'pin', revisionId: input.ackRevisionId };
}

declare const prunable: unique symbol;
/** A revision id `decidePrune` has cleared for deletion. Nothing else can produce one. */
export type PrunableRevisionId = string & { readonly [prunable]: true };

/**
 * The pinned revisions to delete so that `keep` pins remain, counting the pin just made (it
 * may not be in the list yet, spike S1). The guard, all of it here:
 *  - no fresh head read (`headRevisionId` null): nothing;
 *  - never the fresh head, never the list's newest entry, never the revision just pinned;
 *  - only listed revisions, and only those older than every pin kept (so never newer than
 *    the newest pin kept).
 */
export function decidePrune(input: {
  /** The list read before the pin, oldest first. */
  revisions: readonly RevisionInfo[];
  justPinned: string;
  /** From a metadata read made after the pin; null when that read failed. */
  headRevisionId: string | null;
  keep?: number;
}): PrunableRevisionId[] {
  const keep = Math.max(1, input.keep ?? PINS_KEPT);
  const { revisions, justPinned, headRevisionId } = input;
  if (!headRevisionId) return [];
  const position = new Map(revisions.map((r, i) => [r.id, i]));
  const pins = revisions.filter((r) => r.keepForever || r.id === justPinned).map((r) => r.id);
  if (!position.has(justPinned)) pins.push(justPinned); // a lagging list: the newest pin
  if (pins.length <= keep) return [];
  const kept = pins.slice(-keep);
  const oldestKeptAt = position.get(kept[0]!) ?? Number.POSITIVE_INFINITY;
  const listNewest = revisions[revisions.length - 1]?.id;
  return pins.slice(0, pins.length - keep).filter((id) => {
    const at = position.get(id);
    return (
      at !== undefined &&
      at < oldestKeptAt &&
      id !== headRevisionId &&
      id !== listNewest &&
      id !== justPinned
    );
  }) as PrunableRevisionId[];
}

/** Drive lists revisions oldest first (spike S1); a restore tries them newest first. */
export function newestFirst(revisions: readonly RevisionInfo[]): RevisionInfo[] {
  return [...revisions].reverse();
}

/**
 * The revision's envelope as the worker merge may see it: the document payload and the fields
 * that identify it, and NO key material. Built from an allowlist, so a key dict added to the
 * format later is dropped here by default. Restore merges payloads only, never key dicts
 * (plan, Important Notes): a revision can predate a revocation.
 */
export function payloadOnlyEnvelope(env: BeanpodFileV4): BeanpodFileV4 {
  return {
    version: env.version,
    familyId: env.familyId,
    familyName: env.familyName,
    keyId: env.keyId,
    wrappedKeys: {},
    passkeyWrappedKeys: {},
    inviteKeys: {},
    encryptedPayload: env.encryptedPayload,
    ...(typeof env.writerVersion === 'string' ? { writerVersion: env.writerVersion } : {}),
  };
}

// ─── The repair record (the floor row's `repair` sub-record; its format is owned here) ───

export interface PendingRestore {
  eventId: string;
  /** The heads that must be held (floor plus stamp). */
  target: string[];
  cause: StaleCause;
  /**
   * Attempts that counted, the one running included: counted when an attempt starts (so an
   * attempt that never reports back, a closed tab or a crash mid-restore, still counts) and given
   * back when it ends `deferred`. Only these end an event as `attempts_exhausted`.
   */
  attempts: number;
  /** Attempts in a row that ended `deferred` (Drive, token, worker or family unavailable). */
  deferrals?: number;
  /** Epoch ms before which no attempt starts: the backoff after the last deferral. */
  notBefore?: number;
}

/** What the person was told about one event on this device (R6.24). */
export type NoticeOutcome = 'complete' | 'partial';

export interface ToldNotice {
  id: string;
  outcome: NoticeOutcome;
}

/**
 * The floor row's repair record (Structure rule 4: event id, attempts, done, notice shown). One
 * record holds both what the restore did and what the person was told, so the two cannot
 * disagree, and both go with the family database (`clearCache`, `deleteFamilyDatabase`).
 */
export interface RepairRecord {
  /** Event ids whose restore ended (complete or partial), oldest first: never run again. */
  ended: string[];
  /** The restore in progress, resumed from here after a closed tab. */
  pending: PendingRestore | null;
  /**
   * Notices shown on this device, oldest first (capped): a heal, a republish or a restore, so
   * events that never needed a restore are recorded too. A `partial` may follow a `complete`
   * for the same id; nothing follows a `partial`.
   */
  told: ToldNotice[];
}

const EMPTY_RECORD: RepairRecord = { ended: [], pending: null, told: [] };
const CAUSES: readonly StaleCause[] = ['stale_write', 'overwrite_race', 'no_evidence'];
/** Notices remembered per family. Repairs are rare; this outlasts any repeat of one event. */
export const NOTICE_CAP = 20;

const finiteOr = (x: unknown): number | undefined =>
  typeof x === 'number' && Number.isFinite(x) ? x : undefined;

function decodeTold(value: unknown): ToldNotice[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((x: unknown) => {
    const t = x as { id?: unknown; outcome?: unknown } | null;
    return t && typeof t.id === 'string' && (t.outcome === 'complete' || t.outcome === 'partial')
      ? [{ id: t.id, outcome: t.outcome }]
      : [];
  });
}

/** Decode a stored record; anything malformed reads as empty (fields this build does not know ride along). */
export function decodeRepairRecord(value: unknown): RepairRecord & Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...EMPTY_RECORD, told: [] };
  }
  const v = value as Record<string, unknown>;
  const ended = Array.isArray(v.ended)
    ? v.ended.filter((x): x is string => typeof x === 'string')
    : [];
  const p = v.pending as Record<string, unknown> | null | undefined;
  const deferrals = finiteOr(p?.deferrals);
  const notBefore = finiteOr(p?.notBefore);
  const pending =
    p &&
    typeof p === 'object' &&
    typeof p.eventId === 'string' &&
    Array.isArray(p.target) &&
    p.target.every((h) => typeof h === 'string') &&
    typeof p.attempts === 'number' &&
    CAUSES.includes(p.cause as StaleCause)
      ? {
          eventId: p.eventId,
          target: p.target as string[],
          cause: p.cause as StaleCause,
          attempts: p.attempts,
          ...(deferrals !== undefined ? { deferrals } : {}),
          ...(notBefore !== undefined ? { notBefore } : {}),
        }
      : null;
  return { ...v, ended, pending, told: decodeTold(v.told) };
}

/** What a detection (or a resume at load) asks of the record. */
export type RestoreRequest = { eventId: string; target: string[]; cause: StaleCause } | 'resume';

export type RestoreStart =
  | { kind: 'ended' }
  | { kind: 'nothing-pending' }
  /** The last attempt was deferred and its backoff has not run out (no Drive call now). */
  | { kind: 'waiting'; until: number }
  | { kind: 'exhausted'; pending: PendingRestore; next: RepairRecord }
  | { kind: 'start'; pending: PendingRestore; next: RepairRecord };

/**
 * Is a deferred attempt still backing off at `nowMs`? A `notBefore` further ahead than the
 * longest backoff means the wall clock moved back since it was written: never wait on that.
 */
function backingOff(pending: PendingRestore, nowMs: number | undefined): boolean {
  const until = pending.notBefore;
  if (until === undefined || nowMs === undefined) return false;
  return nowMs < until && until - nowMs <= BACKOFF_MAX_MS;
}

/**
 * Once per event id: an ended event is never run again; a pending one resumes with one more
 * attempt, up to `maxAttempts`, after which it ends as `attempts_exhausted`; a new event
 * becomes the pending one (a different missing set supersedes an unfinished one). A deferred
 * attempt gave its count back (`deferRecord`), so transient failures never exhaust an event;
 * they are bounded in time instead: no attempt starts before the backoff `notBefore`.
 */
export function decideRestoreStart(
  record: RepairRecord,
  request: RestoreRequest,
  opts: { nowMs?: number; maxAttempts?: number } = {}
): RestoreStart {
  const maxAttempts = opts.maxAttempts ?? RESTORE_MAX_ATTEMPTS;
  const prior = record.pending;
  let base: PendingRestore;
  if (request === 'resume') {
    if (!prior) return { kind: 'nothing-pending' };
    if (record.ended.includes(prior.eventId)) return { kind: 'ended' };
    base = prior;
  } else {
    if (record.ended.includes(request.eventId)) return { kind: 'ended' };
    const same = prior?.eventId === request.eventId ? prior : null;
    base = {
      ...same,
      eventId: request.eventId,
      target: request.target.length > 0 ? [...request.target] : [...(same?.target ?? [])],
      cause: request.cause,
      attempts: same?.attempts ?? 0,
    };
  }
  if (backingOff(base, opts.nowMs)) return { kind: 'waiting', until: base.notBefore! };
  if (base.attempts >= maxAttempts) {
    return { kind: 'exhausted', pending: base, next: endRecord(record, base.eventId) };
  }
  const pending = { ...base, attempts: base.attempts + 1 };
  return { kind: 'start', pending, next: { ...record, pending } };
}

/**
 * The record once `eventId`'s attempt ended `deferred`: the attempt is given back, and the next
 * one waits the shared failure ladder (`nextBackoffMs`: 5, 10, 20, 40, then 60 minutes), so a
 * run of transient failures can neither spin nor end the event. `null` when `eventId` is no
 * longer the pending one (it ended, or a new event superseded it): nothing to give back.
 */
export function deferRecord(
  record: RepairRecord,
  eventId: string,
  nowMs: number
): RepairRecord | null {
  const p = record.pending;
  if (!p || p.eventId !== eventId) return null;
  const deferrals = (p.deferrals ?? 0) + 1;
  return {
    ...record,
    pending: {
      ...p,
      attempts: Math.max(0, p.attempts - 1),
      deferrals,
      notBefore: nowMs + nextBackoffMs(deferrals),
    },
  };
}

/** The record once `eventId` has ended: remembered (capped), and no longer pending. */
export function endRecord(record: RepairRecord, eventId: string): RepairRecord {
  return {
    ...record,
    ended: [...record.ended.filter((id) => id !== eventId), eventId].slice(-ENDED_CAP),
    pending: record.pending?.eventId === eventId ? null : record.pending,
  };
}

/**
 * The told list once the person is told `outcome` for `eventId`, or `null` when they need not
 * be: told this id already, unless this is a `partial` after a `complete` (a restore that fell
 * short must always be able to follow, and override, an earlier calm notice for its event).
 */
export function tellList(
  told: readonly ToldNotice[],
  eventId: string,
  outcome: NoticeOutcome
): ToldNotice[] | null {
  const before = told.find((t) => t.id === eventId);
  if (before && (before.outcome === 'partial' || outcome === 'complete')) return null;
  return [...told.filter((t) => t.id !== eventId), { id: eventId, outcome }].slice(-NOTICE_CAP);
}

/** The pin throttle (the floor row's `pin` sub-record). */
function throttleOf(value: unknown): number | null {
  const at = (value as { checkedAt?: unknown } | null)?.checkedAt;
  return typeof at === 'number' && Number.isFinite(at) ? at : null;
}

// ─── Error classification (a revision failure never reaches a save) ──────────────────────

type RevisionFailure = 'unavailable' | 'auth' | 'transient' | 'other';

/**
 * - `unavailable`: 403 or 404 under the app's scope (`DriveFileNotFoundError`): the revision
 *   API is not open to this client, or the revision is gone;
 * - `auth`: no token, or a 401 a silent refresh could not fix;
 * - `transient`: offline, timeout, 5xx, throttle or a full Drive;
 * - `other`: anything else.
 */
export function classifyRevisionFailure(e: unknown): RevisionFailure {
  if (e instanceof TokenExpiredError) return 'auth';
  if (e instanceof DriveApiError && e.status === 401) return 'auth';
  if (e instanceof DriveFileNotFoundError) return 'unavailable';
  if (classifyTransientFailure(e)) return 'transient';
  if (e instanceof DriveApiError && (e.status === 429 || e.status === 403)) return 'transient';
  return 'other';
}

function namedError(name: string): Error {
  const e = new Error(name);
  e.name = name;
  return e;
}

function errorCodeOf(e: unknown): string {
  if (e instanceof DriveApiError && e.reason) return e.reason;
  return e instanceof Error && e.name ? e.name : 'unknown';
}

function httpOf(e: unknown): { http_status?: number } {
  return e instanceof DriveApiError ? { http_status: e.status } : {};
}

const unavailableLogged = new Set<string>();

/** A 403/404 on the revision API: restore points are not available to this client. Once per family per session. */
function logRestorePointsUnavailable(familyId: string, stage: string, e: unknown): void {
  if (unavailableLogged.has(familyId)) return;
  unavailableLogged.add(familyId);
  logEvent({
    level: 'warn',
    surface: SURFACE,
    message: 'restore_points_unavailable',
    error: e instanceof Error ? e : undefined,
    context: {
      action: 'restore_points_unavailable',
      stage,
      error_code: errorCodeOf(e),
      ...httpOf(e),
      family_id: familyId,
    },
  });
}

// ─── The floor-row records, through the worker (Structure rule 4) ───────────────────────

export interface RecordIo {
  read(familyId: string, key: FloorSubRecordKey): Promise<FloorRecordResult>;
  write(
    familyId: string,
    key: FloorSubRecordKey,
    next: unknown,
    expectedJson: string | null
  ): Promise<FloorRecordResult>;
}

async function recordCall(fn: () => Promise<FloorRecordResult>): Promise<FloorRecordResult> {
  try {
    return await fn();
  } catch (e) {
    return { ok: false, reason: 'io-failed', errorCode: errorCodeOf(e) };
  }
}

export const workerRecords: RecordIo = {
  read: (familyId, key) => recordCall(() => docClient.floorRecord({ familyId, key })),
  write: (familyId, key, next, expectedJson) =>
    recordCall(() => docClient.floorRecord({ familyId, key, write: { next, expectedJson } })),
};

// ─── PIN and PRUNE ────────────────────────────────────────────────────────────

export interface PinEnv {
  store: RevisionStore;
  records: RecordIo;
  now(): number;
  wait(ms: number): Promise<void>;
}

const pinsInFlight = new Map<string, Promise<void>>();

/**
 * After a confirmed save (never a queued one): the pin routine, fire-and-forget. Never delays
 * or fails the save. Inert while the flag is off, and for a provider with no revision history.
 */
export function noteSavedRevision(write: {
  provider: StorageProvider;
  familyId: string | null | undefined;
  headRevisionId: string | null | undefined;
}): void {
  if (!enabled()) return;
  const store = getRevisionStore(write.provider);
  const familyId = write.familyId ?? null;
  if (!store || !familyId || pinsInFlight.has(familyId)) return;
  const env: PinEnv = { store, records: workerRecords, now: () => Date.now(), wait: delay };
  const run = pinAfterSave(env, familyId, write.headRevisionId ?? null)
    .catch((e: unknown) => {
      reportError({
        surface: SURFACE,
        message: 'restore_point_pin_failed',
        severity: 'warning',
        error: e,
        context: {
          action: 'restore_point_pin_failed',
          stage: 'unexpected',
          error_code: errorCodeOf(e),
          family_id: familyId,
        },
      });
    })
    .finally(() => pinsInFlight.delete(familyId));
  pinsInFlight.set(familyId, run);
}

function logPinFailure(
  message: 'restore_point_pin_failed' | 'restore_point_prune_failed',
  familyId: string,
  stage: string,
  e: unknown
): void {
  if (classifyRevisionFailure(e) === 'unavailable') logRestorePointsUnavailable(familyId, stage, e);
  logEvent({
    level: 'warn',
    surface: SURFACE,
    message,
    error: e instanceof Error ? e : undefined,
    context: {
      action: message,
      stage,
      error_code: errorCodeOf(e),
      ...httpOf(e),
      family_id: familyId,
    },
  });
}

/** The pin routine (R3.13, WP3): throttle, list, pin this save's revision, prune. */
export async function pinAfterSave(
  env: PinEnv,
  familyId: string,
  ackRevisionId: string | null
): Promise<void> {
  const ctx = { family_id: familyId };
  if (!ackRevisionId) {
    logEvent({
      level: 'debug',
      surface: SURFACE,
      message: 'restore_point_skipped',
      context: { action: 'restore_point_skipped', detail: 'no-revision-id', ...ctx },
    });
    return;
  }
  const now = env.now();
  const throttle = await env.records.read(familyId, 'pin');
  if (!throttle.ok) {
    // Without the throttle every save would list revisions: skip until it can be kept.
    if (throttle.reason === 'io-failed') {
      logEvent({
        level: 'warn',
        surface: SURFACE,
        message: 'restore_point_pin_failed',
        context: {
          action: 'restore_point_pin_failed',
          stage: 'throttle',
          error_code: throttle.errorCode ?? 'unknown',
          ...ctx,
        },
      });
    }
    return;
  }
  const checkedAt = throttleOf(throttle.value);
  if (checkedAt !== null && checkedAt <= now && now - checkedAt < PIN_INTERVAL_MS) return;

  let revisions: RevisionInfo[];
  try {
    revisions = await env.store.list();
  } catch (e) {
    logPinFailure('restore_point_pin_failed', familyId, 'list', e);
    return; // the throttle does not move: the next save tries again
  }
  const decision = decidePin({ revisions, ackRevisionId, nowMs: now });
  if (decision.kind !== 'pin') {
    await writeThrottle(env.records, familyId, now);
    logEvent({
      level: 'debug',
      surface: SURFACE,
      message: 'restore_point_skipped',
      context: { action: 'restore_point_skipped', detail: decision.kind, ...ctx },
    });
    return;
  }
  try {
    await pinWithLagRetry(env, decision.revisionId);
  } catch (e) {
    logPinFailure('restore_point_pin_failed', familyId, 'pin', e);
    return;
  }
  await writeThrottle(env.records, familyId, now);
  // The success path, counted, so a "no pin for 7 days" alarm can read it (Observability).
  logEvent({
    level: 'debug',
    surface: SURFACE,
    message: 'restore_point_pinned',
    context: { action: 'restore_point_pinned', count: revisions.length, ...ctx },
  });
  await pruneAfterPin(env, familyId, revisions, decision.revisionId);
}

/** Move the local "last checked" time. A failed write only means the next save asks again. */
async function writeThrottle(records: RecordIo, familyId: string, now: number): Promise<void> {
  const w = await records.write(familyId, 'pin', { checkedAt: now }, null);
  if (w.ok) return;
  logEvent({
    level: 'warn',
    surface: SURFACE,
    message: 'restore_record_failed',
    context: {
      action: 'restore_record_failed',
      stage: 'pin-throttle',
      error_code: w.errorCode ?? w.reason,
      family_id: familyId,
    },
  });
}

/** A revision just named by an ack may not be addressable yet (spike S1): one late retry. */
async function pinWithLagRetry(env: PinEnv, revisionId: string): Promise<void> {
  try {
    await env.store.pin(revisionId);
  } catch (e) {
    if (!(e instanceof DriveApiError && e.status === 404)) throw e;
    await env.wait(PIN_NOT_FOUND_RETRY_MS);
    await env.store.pin(revisionId);
  }
}

async function pruneAfterPin(
  env: PinEnv,
  familyId: string,
  revisions: RevisionInfo[],
  justPinned: string
): Promise<void> {
  // Cheap first: without more than `PINS_KEPT` pins there is nothing to delete and no reason
  // to read the head. `decidePrune` is still the only source of deletable ids.
  const pinned = revisions.filter((r) => r.keepForever && r.id !== justPinned).length + 1;
  if (pinned <= PINS_KEPT) return;
  let headRevisionId: string | null;
  try {
    headRevisionId = await env.store.headRevisionId();
  } catch (e) {
    logPinFailure('restore_point_prune_failed', familyId, 'head', e);
    return; // the guard cannot be checked: delete nothing this time
  }
  if (!headRevisionId) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'restore_point_prune_failed',
      context: {
        action: 'restore_point_prune_failed',
        stage: 'head',
        detail: 'no-head',
        family_id: familyId,
      },
    });
    return;
  }
  const doomed = decidePrune({ revisions, justPinned, headRevisionId });
  await deletePrunable(env.store, familyId, doomed);
}

/** The ONLY caller of `RevisionStore.delete`, and it takes only ids `decidePrune` minted. */
async function deletePrunable(
  store: RevisionStore,
  familyId: string,
  ids: readonly PrunableRevisionId[]
): Promise<void> {
  let deleted = 0;
  let failureLogged = false;
  for (const id of ids) {
    try {
      await store.delete(id);
      deleted++;
    } catch (e) {
      // Retried at the next pin; one log per prune.
      if (!failureLogged) logPinFailure('restore_point_prune_failed', familyId, 'delete', e);
      failureLogged = true;
    }
  }
  if (deleted > 0) {
    logEvent({
      level: 'debug',
      surface: SURFACE,
      message: 'restore_points_pruned',
      context: { action: 'restore_points_pruned', count: deleted, family_id: familyId },
    });
  }
}

// ─── RESTORE ───────────────────────────────────────────────────────────────────

/** What one restore attempt needs; the production values are `liveRestoreEnv`. */
export interface RestoreEnv {
  store: RevisionStore;
  now(): number;
  /** The provider and family the restore started with are still the active ones. */
  stillCurrent(): boolean;
  /** The worker merge with the payload-only flag (never an envelope adoption). */
  merge(envelope: BeanpodFileV4): Promise<void>;
  /** The live document holds every head in `target`. */
  holds(target: Heads): Promise<boolean>;
  /** The ordinary save; true when it landed. */
  save(): Promise<boolean>;
  bounds?: RestoreBounds;
}

export type RestoreEnvResolution =
  RestoreEnv | { unavailable: 'no-provider' | 'no-restore-points' };

/** Where the repair record lives, and how to reach the family's provider. */
export interface RestoreDeps {
  records: RecordIo;
  resolve(familyId: string): Promise<RestoreEnvResolution>;
}

export type RestoreReason =
  | 'held'
  | 'already_held'
  | 'exhausted'
  | 'bound_count'
  | 'bound_bytes'
  | 'bound_time'
  | 'list_refused'
  | 'no_revisions'
  | 'drive_unreachable'
  | 'family_changed'
  | 'worker_unavailable';

export interface RestoreRun {
  /** complete: the target is held. partial: stopped short. failed: nothing could be tried.
   *  deferred: interrupted by something transient; the record stays pending. */
  status: 'complete' | 'partial' | 'failed' | 'deferred';
  reason: RestoreReason;
  tried: number;
  skipped: number;
  bytes: number;
  durationMs: number;
  errorCode?: string;
  httpStatus?: number;
}

/**
 * One restore attempt over the revision list: newest first, payload only, until the target is
 * held, a bound is hit or the list is exhausted. Never throws. A failure on one revision
 * (gone, unreadable, another family or lineage, a bad decrypt) skips it; a transient Drive or
 * token failure, or a family switch, defers the whole attempt (nothing merged is undone: each
 * merge is a union).
 */
export async function runRestore(
  env: RestoreEnv,
  familyId: string,
  target: Heads
): Promise<RestoreRun> {
  const bounds = env.bounds ?? RESTORE_BOUNDS;
  const start = env.now();
  const run: RestoreRun = {
    status: 'partial',
    reason: 'exhausted',
    tried: 0,
    skipped: 0,
    bytes: 0,
    durationMs: 0,
  };
  const finish = (status: RestoreRun['status'], reason: RestoreReason, e?: unknown) => {
    run.status = status;
    run.reason = reason;
    run.durationMs = Math.max(0, env.now() - start);
    if (e !== undefined && run.errorCode === undefined) {
      run.errorCode = errorCodeOf(e);
      if (e instanceof DriveApiError) run.httpStatus = e.status;
    }
    return run;
  };
  const held = async (): Promise<boolean | 'error'> => {
    try {
      return await env.holds(target);
    } catch {
      return 'error';
    }
  };

  const before = await held();
  if (before === 'error') return finish('deferred', 'worker_unavailable');
  if (before) return finish('complete', 'already_held');

  let revisions: RevisionInfo[];
  try {
    revisions = await env.store.list();
  } catch (e) {
    const kind = classifyRevisionFailure(e);
    if (kind === 'unavailable') logRestorePointsUnavailable(familyId, 'list', e);
    return kind === 'auth' || kind === 'transient'
      ? finish('deferred', 'drive_unreachable', e)
      : finish('failed', 'list_refused', e);
  }
  if (revisions.length === 0) return finish('failed', 'no_revisions');

  const skip = (e: unknown) => {
    run.skipped++;
    if (run.errorCode === undefined) {
      run.errorCode = errorCodeOf(e);
      if (e instanceof DriveApiError) run.httpStatus = e.status;
    }
  };
  for (const rev of newestFirst(revisions)) {
    if (!env.stillCurrent()) return finish('deferred', 'family_changed');
    if (run.tried >= bounds.revisions) return finish('partial', 'bound_count');
    if (env.now() - start >= bounds.durationMs) return finish('partial', 'bound_time');
    if (rev.size !== null && run.bytes + rev.size > bounds.bytes) {
      return finish('partial', 'bound_bytes');
    }
    run.tried++;
    let text: string | null;
    try {
      text = await env.store.read(rev.id);
    } catch (e) {
      const kind = classifyRevisionFailure(e);
      if (kind === 'auth' || kind === 'transient')
        return finish('deferred', 'drive_unreachable', e);
      skip(e); // gone (pruned by another device) or refused: try the next one
      continue;
    }
    if (!text) {
      skip(namedError('EmptyRevision'));
      continue;
    }
    run.bytes += rev.size ?? text.length;
    let envelope: BeanpodFileV4;
    try {
      envelope = parseBeanpodV4(text);
    } catch (e) {
      skip(e); // unreadable, or a format version this build does not know
      continue;
    }
    if (envelope.familyId !== familyId) {
      skip(namedError('OtherFamilyRevision'));
      continue;
    }
    if (!env.stillCurrent()) return finish('deferred', 'family_changed');
    try {
      await env.merge(payloadOnlyEnvelope(envelope));
    } catch (e) {
      skip(e); // another lineage, a bad decrypt: one bad revision never ends the restore
      continue;
    }
    const now = await held();
    if (now === 'error') return finish('deferred', 'worker_unavailable');
    if (now) return finish('complete', 'held');
    if (run.bytes >= bounds.bytes) return finish('partial', 'bound_bytes');
  }
  return finish('partial', 'exhausted');
}

const unavailableEvents = new Set<string>();
/** Restores ended this session, for when the repair record cannot be stored. */
const endedThisSession = new Set<string>();

function logRestoreUnavailable(event: TargetNotHeldEvent, detail: string): void {
  if (unavailableEvents.has(event.eventId)) return;
  unavailableEvents.add(event.eventId);
  logEvent({
    level: 'warn',
    surface: SURFACE,
    message: 'restore_unavailable',
    context: {
      action: 'restore_unavailable',
      kind: event.cause,
      detail,
      count: event.missing,
      ...(event.familyId ? { family_id: event.familyId } : {}),
    },
  });
}

/** The production environment for `familyId`, or why there is none. */
export async function liveRestoreEnv(familyId: string): Promise<RestoreEnvResolution> {
  // Lazy: `syncService` imports this module (the pin call after a confirmed save).
  const sync = await import('./syncService');
  const provider = sync.getProvider();
  const bound = sync.getProviderFamilyId();
  if (!provider || (bound !== null && bound !== familyId)) return { unavailable: 'no-provider' };
  const store = getRevisionStore(provider);
  if (!store) return { unavailable: 'no-restore-points' };
  return {
    store,
    now: () => Date.now(),
    stillCurrent: () => {
      const b = sync.getProviderFamilyId();
      return sync.getProvider() === provider && (b === null || b === familyId);
    },
    merge: async (envelope) => {
      // The basis only matters past the payload-only lineage check (same lineage => merge).
      await docClient.mergeRemoteEnvelope(
        envelope,
        familyId,
        { kind: 'baseline', heads: null },
        { quiet: true },
        true
      );
    },
    holds: (target) => docClient.documentHoldsHeads(target),
    save: async () => (await sync.saveNowDetailed()).saved,
  };
}

const liveDeps: RestoreDeps = { records: workerRecords, resolve: liveRestoreEnv };

/**
 * The handler the coordinator calls when a merge's result does not hold the target (R3.14).
 * Never throws for an expected failure; each outcome is logged and announced here.
 */
export async function restoreForEvent(
  event: TargetNotHeldEvent,
  deps: RestoreDeps = liveDeps
): Promise<void> {
  if (!enabled()) return logRestoreUnavailable(event, 'flag-off');
  if (!event.familyId) return logRestoreUnavailable(event, 'no-family');
  if (event.target.length === 0) return logRestoreUnavailable(event, 'no-target');
  // Every later merge of the same file re-detects the same event: no worker call for it.
  if (endedThisSession.has(event.eventId)) return;
  const env = await deps.resolve(event.familyId);
  // A provider with no revision history (the local file, the memory provider): no restore points.
  if ('unavailable' in env) return logRestoreUnavailable(event, env.unavailable);
  await claimAndRun(env, deps.records, event.familyId, {
    eventId: event.eventId,
    target: event.target,
    cause: event.cause,
  });
}

/**
 * Continue a restore whose record is still pending: at a cache open, after a closed tab (R3.15),
 * and when a deferral's backoff runs out or a token arrives (`early`, L3, `scheduleRestoreResume`).
 */
export async function resumePendingRestore(
  familyId: string,
  deps: RestoreDeps = liveDeps,
  opts: ResumeOptions = {}
): Promise<void> {
  if (!enabled()) return;
  const read = await deps.records.read(familyId, 'repair');
  if (!read.ok || !decodeRepairRecord(read.value).pending) return; // nothing to resume
  const env = await deps.resolve(familyId);
  if ('unavailable' in env) {
    // Not counted as an attempt: the next detection, or the next open, resumes it.
    logEvent({
      level: 'debug',
      surface: SURFACE,
      message: 'restore_resume_waiting',
      context: { action: 'restore_resume_waiting', detail: env.unavailable, family_id: familyId },
    });
    return;
  }
  await claimAndRun(env, deps.records, familyId, 'resume', opts.early === true);
}

type Claim =
  | { kind: 'run'; pending: PendingRestore; stored: boolean }
  | { kind: 'exhausted'; pending: PendingRestore }
  | { kind: 'none'; detail: 'ended' | 'nothing-pending' | 'contended' | 'no-family' }
  /** Still backing off until `until` (epoch ms): the resume is armed for then. */
  | { kind: 'none'; detail: 'waiting'; until: number };

/**
 * Claim the attempt in the repair record with a compare-and-set, so two tabs of one device
 * cannot both run (or both announce) one event. A record that cannot be stored (`io-failed`)
 * does not stop a restore for a detected event: it runs with a per-session guard instead.
 */
async function claim(
  records: RecordIo,
  familyId: string,
  request: RestoreRequest,
  nowMs: number,
  early = false
): Promise<Claim> {
  for (let round = 0; round < 2; round++) {
    const read = await records.read(familyId, 'repair');
    if (!read.ok) return noRecord(read, familyId, request, nowMs);
    // `early` starts inside the backoff: no clock means `decideRestoreStart` never waits.
    const d = decideRestoreStart(decodeRepairRecord(read.value), request, {
      nowMs: early ? undefined : nowMs,
    });
    if (d.kind === 'waiting') return { kind: 'none', detail: 'waiting', until: d.until };
    if (d.kind === 'ended' || d.kind === 'nothing-pending') {
      return { kind: 'none', detail: d.kind };
    }
    const w = await records.write(familyId, 'repair', d.next, JSON.stringify(read.value ?? null));
    if (!w.ok) return noRecord(w, familyId, request, nowMs);
    if (!w.written) continue; // another tab moved the record: decide again on what it wrote
    return d.kind === 'start'
      ? { kind: 'run', pending: d.pending, stored: true }
      : { kind: 'exhausted', pending: d.pending };
  }
  return { kind: 'none', detail: 'contended' };
}

/** Per event: the deferral backoff, for when the repair record cannot be stored. */
const deferredThisSession = new Map<string, PendingRestore>();

function noRecord(
  failed: Extract<FloorRecordResult, { ok: false }>,
  familyId: string,
  request: RestoreRequest,
  nowMs: number
): Claim {
  // Another family's database is open (this restore is not for the open family), or a
  // resume found nothing it can read: nothing to do.
  if (failed.reason === 'no-family' || request === 'resume') {
    return { kind: 'none', detail: 'no-family' };
  }
  logEvent({
    level: 'warn',
    surface: SURFACE,
    message: 'restore_record_failed',
    context: {
      action: 'restore_record_failed',
      stage: 'claim',
      error_code: failed.errorCode ?? 'unknown',
      family_id: familyId,
    },
  });
  if (endedThisSession.has(request.eventId)) return { kind: 'none', detail: 'ended' };
  // The same backoff as the stored record, kept for this session only.
  const prior = deferredThisSession.get(request.eventId);
  const d = decideRestoreStart({ ended: [], pending: prior ?? null, told: [] }, request, {
    nowMs,
  });
  if (d.kind === 'waiting') return { kind: 'none', detail: 'waiting', until: d.until };
  const pending = d.kind === 'start' ? d.pending : { ...request, attempts: 1 };
  return { kind: 'run', pending, stored: false };
}

async function claimAndRun(
  env: RestoreEnv,
  records: RecordIo,
  familyId: string,
  request: RestoreRequest,
  early = false
): Promise<void> {
  const claimed = await claim(records, familyId, request, env.now(), early);
  if (claimed.kind === 'none') {
    // Backing off (a reload inside it, or a re-detection): nothing else wakes it on a device that
    // stays open, so the coordinator arms its one timer for when the backoff runs out (L3).
    if (claimed.detail === 'waiting') scheduleRestoreResume(familyId, claimed.until);
    logEvent({
      level: 'debug',
      surface: SURFACE,
      message: 'restore_skipped',
      context: { action: 'restore_skipped', detail: claimed.detail, family_id: familyId },
    });
    return;
  }
  const { pending } = claimed;
  const ctx = { kind: pending.cause, recovery_attempt: pending.attempts, family_id: familyId };
  if (claimed.kind === 'exhausted') {
    // The record already reads ended. The data may have come back by an ordinary merge since.
    endedThisSession.add(pending.eventId);
    const heldNow = await env.holds(pending.target).catch(() => false);
    if (heldNow) {
      logEvent({
        level: 'warn',
        surface: SURFACE,
        message: 'restore_completed',
        context: { action: 'restore_completed', detail: 'already_held', stage: 'no-save', ...ctx },
      });
      return;
    }
    reportError({
      ...severityFor(SURFACE, 'data-at-risk'),
      message: 'restore_failed',
      context: { action: 'restore_failed', detail: 'attempts_exhausted', ...ctx },
    });
    noticeRepair({ kind: 'restore', outcome: 'partial', familyId, eventId: pending.eventId });
    return;
  }
  logEvent({
    level: 'info',
    surface: SURFACE,
    message: 'restore_started',
    context: {
      action: 'restore_started',
      stage: request === 'resume' ? 'resume' : 'detected',
      ...ctx,
    },
  });
  const run = await runRestore(env, familyId, pending.target);
  const facts = {
    count: run.tried,
    revisions_skipped: run.skipped,
    perf_doc_bytes: run.bytes,
    perf_duration_ms: run.durationMs,
    // The plan's `reason`: `partial` for any stop short of the target (which stop rides
    // `stage`), else the specific outcome (`held`, `list_refused`, `no_revisions`, ...).
    detail: run.status === 'partial' ? 'partial' : run.reason,
    ...(run.errorCode ? { error_code: run.errorCode } : {}),
    ...(run.httpStatus !== undefined ? { http_status: run.httpStatus } : {}),
    ...ctx,
  };
  if (run.status === 'deferred') {
    // The record stays pending and the attempt is given back: a transient failure never ends
    // the event. The coordinator's timer resumes it once the backoff has run out (L3), or a
    // token acquired, a detection or an open does first.
    const deferred = await deferClaim(records, familyId, pending, env.now(), claimed.stored);
    if (deferred.notBefore !== undefined) scheduleRestoreResume(familyId, deferred.notBefore);
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'restore_deferred',
      context: {
        action: 'restore_deferred',
        ...facts,
        stage: `deferral=${deferred.deferrals ?? 0},retry_min=${retryMinutes(deferred, env.now())}`,
      },
    });
    return;
  }
  const complete = run.status === 'complete';
  // Nothing was brought back when the target was already held: no notice and no save.
  const restoredSomething = run.reason !== 'already_held';
  if (restoredSomething) {
    // Announce first: the save below republishes, and its own notice for this event id must
    // not be the one the person sees when the restore fell short (the toast is once per id).
    noticeRepair({
      kind: 'restore',
      ...(complete ? {} : { outcome: 'partial' as const }),
      familyId,
      eventId: pending.eventId,
    });
  }
  // Keep everything merged (a union) and publish it. A save failure takes the ordinary
  // save-failure path; the restored data is in the local document either way.
  const saved = run.status === 'failed' || !restoredSomething ? null : await saveQuietly(env);
  const saveStage = saved === null ? 'no-save' : saved ? 'saved' : 'save-not-landed';
  const stage = run.status === 'partial' ? `${saveStage}:${run.reason}` : saveStage;
  await endClaim(records, familyId, pending.eventId, claimed.stored);
  perfTiming.record('stale-file.restore', run.durationMs, {
    perf_doc_bytes: run.bytes,
    perf_entity_count: run.tried,
  });
  if (complete) {
    // A completed repair is a warning on the firehose, never a page.
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'restore_completed',
      context: { action: 'restore_completed', stage, ...facts },
    });
  } else {
    reportError({
      ...severityFor(SURFACE, 'data-at-risk'),
      message: 'restore_failed',
      context: { action: 'restore_failed', stage, ...facts },
    });
  }
}

async function saveQuietly(env: RestoreEnv): Promise<boolean> {
  try {
    return await env.save();
  } catch (e) {
    // The save path reports its own failures; this only notes the restore's save did not land.
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'restore_save_failed',
      error: e instanceof Error ? e : undefined,
      context: { action: 'restore_save_failed', error_code: errorCodeOf(e) },
    });
    return false;
  }
}

/** Mark the event ended in the record (complete or partial): never run or announced again. */
async function endClaim(
  records: RecordIo,
  familyId: string,
  eventId: string,
  stored: boolean
): Promise<void> {
  endedThisSession.add(eventId);
  if (!stored) return; // the record could not be stored: the session guard stands in
  for (let round = 0; round < 2; round++) {
    const read = await records.read(familyId, 'repair');
    if (!read.ok) break;
    const next = endRecord(decodeRepairRecord(read.value), eventId);
    const w = await records.write(familyId, 'repair', next, JSON.stringify(read.value ?? null));
    if (w.ok && w.written) return;
    if (!w.ok) break;
  }
  logEvent({
    level: 'warn',
    surface: SURFACE,
    message: 'restore_record_failed',
    context: { action: 'restore_record_failed', stage: 'end', family_id: familyId },
  });
}

/**
 * Give a deferred attempt back and start its backoff (`deferRecord`), in the stored record or,
 * when it could not be stored, in this session's stand-in. Returns the pending restore as it
 * now stands (the deferral count and `notBefore`, for the log).
 */
async function deferClaim(
  records: RecordIo,
  familyId: string,
  pending: PendingRestore,
  nowMs: number,
  stored: boolean
): Promise<PendingRestore> {
  const local = (): PendingRestore => {
    const next = deferRecord({ ended: [], pending, told: [] }, pending.eventId, nowMs)!.pending!;
    deferredThisSession.set(pending.eventId, next);
    return next;
  };
  if (!stored) return local();
  let failure = 'contended';
  for (let round = 0; round < 2; round++) {
    const read = await records.read(familyId, 'repair');
    if (!read.ok) {
      failure = read.errorCode ?? read.reason;
      break;
    }
    const next = deferRecord(decodeRepairRecord(read.value), pending.eventId, nowMs);
    if (!next) return pending; // it ended or was superseded meanwhile: nothing to give back
    const w = await records.write(familyId, 'repair', next, JSON.stringify(read.value ?? null));
    if (w.ok && w.written) return next.pending!;
    if (!w.ok) {
      failure = w.errorCode ?? w.reason;
      break;
    }
  }
  // Not given back in the record (another family is open, or the row failed): this session
  // still backs off, and the stored count keeps this attempt.
  logEvent({
    level: 'warn',
    surface: SURFACE,
    message: 'restore_record_failed',
    context: {
      action: 'restore_record_failed',
      stage: 'defer',
      error_code: failure,
      family_id: familyId,
    },
  });
  return local();
}

function retryMinutes(pending: PendingRestore, nowMs: number): number {
  return pending.notBefore === undefined
    ? 0
    : Math.max(0, Math.round((pending.notBefore - nowMs) / 60_000));
}

// ─── The notice ledger (the repair record's `told`; read by `repairNotice.ts`) ────────────

/** Per family: notices told this session, the stand-in when the record cannot be read. */
const toldThisSession = new Map<string, ToldNotice[]>();

/** Record `eventId` as told in this session's stand-in; false when it need not be told. */
function tellSession(familyKey: string, eventId: string, outcome: NoticeOutcome): boolean {
  const next = tellList(toldThisSession.get(familyKey) ?? [], eventId, outcome);
  if (!next) return false;
  toldThisSession.set(familyKey, next);
  return true;
}

/**
 * Should the person be told `outcome` for `eventId` now? Records it in the family's repair
 * record (compare-and-set, so two tabs tell once) and answers true only for the caller that
 * recorded it. The ledger is the same record the restore ends events in, so a restore that
 * fell short can always follow an earlier calm notice for its event (`tellList`). When the
 * record cannot be read or written (no family, another family's database, a failed row), this
 * session's stand-in decides: still once per event per session.
 */
export async function claimNotice(
  familyId: string | null,
  eventId: string,
  outcome: NoticeOutcome,
  records: RecordIo = workerRecords
): Promise<boolean> {
  const familyKey = familyId ?? '_';
  // Already told this session at this outcome or more: the record says the same, no read.
  if (!tellList(toldThisSession.get(familyKey) ?? [], eventId, outcome)) return false;
  if (familyId) {
    for (let round = 0; round < 2; round++) {
      const read = await records.read(familyId, 'repair');
      if (!read.ok) break;
      const record = decodeRepairRecord(read.value);
      const told = tellList(record.told, eventId, outcome);
      if (!told) {
        const before = record.told.find((t) => t.id === eventId)!;
        tellSession(familyKey, eventId, before.outcome);
        return false;
      }
      const w = await records.write(
        familyId,
        'repair',
        { ...record, told },
        JSON.stringify(read.value ?? null)
      );
      if (!w.ok) break;
      if (w.written) {
        toldThisSession.set(familyKey, told);
        return true;
      }
      // Another tab moved the record: decide again on what it wrote.
    }
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'repair_notice_unrecorded',
      context: { action: 'repair_notice_unrecorded', family_id: familyId },
    });
  }
  return tellSession(familyKey, eventId, outcome);
}

// ─── Installation ─────────────────────────────────────────────────────────────

/** Register the restore with the one coordinator (`bootstrap.ts`). Idempotent. */
export function installRestorePoints(): void {
  setTargetNotHeldHandler(
    (event) => restoreForEvent(event),
    (familyId, opts) => resumePendingRestore(familyId, liveDeps, opts)
  );
}

/** Tests only. */
export function resetRestorePointsForTests(): void {
  pinsInFlight.clear();
  unavailableLogged.clear();
  unavailableEvents.clear();
  endedThisSession.clear();
  deferredThisSession.clear();
  toldThisSession.clear();
}
