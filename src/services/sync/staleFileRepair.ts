/**
 * Stale-file protection: the ONE main-thread coordinator (plan 2026-12-11, Structure rule 3).
 *
 * The worker cannot telemeter or reach Drive, so every merge outcome and every cache open's
 * heal report comes here through the one listener registered on `docClient`
 * (`setMergeOutcomeListener`, installed by `installStaleFileRepair()` in `bootstrap.ts`).
 * `docClient` stays a facade that imports nothing from Drive or the UI. This module is the
 * only main-thread place that:
 *  - hands the worker merge the Drive metadata read before the content (`driveMetaFor`);
 *  - logs the floor check, the heal and every repair event on surface `stale-file`;
 *  - answers whether Drive holds this device's copy (`driveHoldsDevice`, R2.11), for the three
 *    delete decisions (sign-out, Clear Data, eviction);
 *  - reads the release flag (`driveRestorePoints`) that gates the Drive stamp.
 *
 * The response to a stale file is always the same: the worker merges (a union, always safe)
 * and arms the republish; this module reports it. Nothing here refuses a file, skips the
 * lineage guard, or stores "behind": the per-session maps below are dedupe keys and labels.
 *
 * Seams for the later packages:
 *  - WP3 (restore): `setTargetNotHeldHandler`. A merge whose result does not hold the target
 *    heads calls it, single-flight per family; until WP3 registers one, the default logs
 *    `restore_unavailable`.
 *  - The notice: `setRepairNoticeSink` receives one `RepairNotice` per completed repair (a heal
 *    that wrote, a republish over a stale write, a restore) and per repair that fell short
 *    (`outcome: 'partial'`). `repairNotice.ts` is the sink: once per `eventId` per device.
 *    `stale-file` is a paging surface (`pagingPolicy.ts`).
 */
import { logEvent } from '@/services/telemetry/logEvent';
import { reportError } from '@/utils/errorReporter';
import { severityFor } from '@/utils/pagingPolicy';
import { isFlagEnabled } from '@/config/flags';
import { withTimeout } from '@/utils/timing';
import { BACKOFF_MAX_MS } from '@/utils/backoff';
import { onTokenAcquired } from '@/services/google/googleAuth';
import * as docClient from '@/services/automerge/worker/docClient';
import type { MergeOutcomeEvent } from '@/services/automerge/worker/docClient';
import type {
  DriveFloorSnapshot,
  HealReport,
  Heads,
  MergeDriveMeta,
  StaleFileCheck,
} from '@/services/automerge/worker/protocol';
import {
  lineageKeyOf,
  sameHeads,
  type DriveStamp,
  type StaleCause,
} from '@/services/automerge/worker/driveFloor';
import { driveMetaForPayload } from './providers/googleDriveProvider';
import type { BeanpodFileV4 } from '@/types/syncFileV4';
import type { PodLineage } from '@/types/models';

const SURFACE = 'stale-file';

// ─── Installation ─────────────────────────────────────────────────────────────

let installed = false;

/** Register this module as `docClient`'s merge-outcome listener. Idempotent. */
export function installStaleFileRepair(): void {
  if (installed) return;
  installed = true;
  docClient.setMergeOutcomeListener({ driveMetaFor, onOutcome });
}

/** The release flag, read here and nowhere else on main (plan, release gate). */
function stampEnabled(): boolean {
  return isFlagEnabled('driveRestorePoints');
}

// ─── Into the worker merge ──────────────────────────────────────────────────

/**
 * The Drive metadata read before the content read this envelope came from. The content id is
 * always passed (it becomes the floor's write marker); the stamp only while the release flag
 * is on, so with the flag off no stamp can influence a merge.
 */
export function driveMetaFor(envelope: BeanpodFileV4): MergeDriveMeta | undefined {
  const meta = driveMetaForPayload(envelope.encryptedPayload);
  if (!meta) return undefined;
  return stampEnabled() ? meta : { contentId: meta.contentId ?? null };
}

/**
 * The stamp for a save (R2.10): the exported document's lineage and heads, or `null` (flag
 * off, or the lineage did not arrive) for the plain upload, byte for byte as before.
 */
export function writeStampFor(
  heads: Heads | undefined,
  lineage: PodLineage | null | undefined
): DriveStamp | null {
  if (!stampEnabled()) return null;
  const key = lineageKeyOf(lineage);
  if (key === null || !heads || heads.length === 0) return null;
  return { lineage: key, heads: [...heads] };
}

// ─── Out of the worker merge ───────────────────────────────────────────────

/** Event ids already logged as `drive_behind_detected` this session (one log per event). */
const behindLogged = new Set<string>();
/**
 * Per family: Drive was found behind and no confirmed write has landed since (a label).
 * `restoreOwns`: the merge did not hold the target and a restore can run, so the restore, not
 * the republish, announces this event (F1: no calm notice while it may still fall short).
 */
const behindPending = new Map<
  string,
  { eventId: string; cause: StaleCause; restoreOwns: boolean }
>();
/** Restores in flight, per family (single-flight). */
const restoreInFlight = new Map<string, Promise<void>>();
const failedReported = new Set<string>();

/**
 * Can a restore run for a target this merge does not hold? WP3 registered one and the release
 * flag is on (the restore is inert with it off, `restorePoints.restoreForEvent`).
 */
function restorePossible(): boolean {
  return targetNotHeldHandler !== restoreUnavailable && stampEnabled();
}

/**
 * One stale-file incident yields one notice (R6.24). When a merge finds Drive behind, its event
 * id names the incident: a heal on the same merge is announced under it, and when a later notice
 * will close the incident (the restore, or the republish over a stale write), the heal's calm
 * notice is left to that one. A partial notice is never held back; the ledger lets it follow a
 * calm one for the same id (`repairNotice.ts`).
 */
interface NoticeIncident {
  eventId: string;
  /** The restore announces this event (complete or partial). */
  restoreOwns: boolean;
  /** A later notice closes the incident: the restore, or the republish over a stale write. */
  laterNotice: boolean;
}

function incidentOf(check: StaleFileCheck | undefined): NoticeIncident | undefined {
  if (!check?.driveBehind || !check.eventId) return undefined;
  const restoreOwns = !check.holdsTarget && restorePossible();
  const republishNotices = check.cause === 'stale_write' && !restoreOwns;
  return { eventId: check.eventId, restoreOwns, laterNotice: restoreOwns || republishNotices };
}

export function onOutcome(event: MergeOutcomeEvent): void {
  const incident = incidentOf(event.staleFile);
  noteHealReport(event.familyId, event.heal, incident);
  if (event.staleFile) noteStaleFileCheck(event, event.staleFile, incident);
  // R3.15: a restore left unfinished by a closed tab resumes from its stored record at load.
  if (event.source === 'cache-open' && event.familyId) resumePendingRestore(event.familyId);
}

function noteStaleFileCheck(
  event: MergeOutcomeEvent,
  check: StaleFileCheck,
  incident: NoticeIncident | undefined
): void {
  const familyId = event.familyId;
  const stage = `${event.basis ?? 'unknown'}:${event.action ?? 'unknown'}`;
  const familyCtx = familyId ? { family_id: familyId } : {};
  if (check.floorIoFailed) {
    reportError({
      surface: SURFACE,
      message: 'floor_io_failed',
      severity: 'warning',
      context: {
        action: 'floor_io_failed',
        stage: check.floorIoFailed,
        error_code: check.floorErrorCode ?? 'unknown',
        ...familyCtx,
      },
    });
  }
  if (check.floorDiscarded) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'floor_discarded',
      context: { action: 'floor_discarded', detail: check.floorDiscarded, ...familyCtx },
    });
  }
  if (check.stampUnparseable) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'stamp_unparseable',
      context: { action: 'stamp_unparseable', stage, ...familyCtx },
    });
  }
  if (check.floorRaised) {
    // The success path, counted, so the detection RATE is measurable (Observability rule 6).
    logEvent({
      level: 'debug',
      surface: SURFACE,
      message: 'floor_raised',
      context: { action: 'floor_raised', stage, detail: check.floorRaised, ...familyCtx },
    });
  }
  if (!check.driveBehind) return;
  const cause = check.cause ?? 'no_evidence';
  const eventId = check.eventId ?? `${familyId ?? '?'}|unknown`;
  if (familyId) {
    behindPending.set(familyId, { eventId, cause, restoreOwns: incident?.restoreOwns ?? false });
  }
  if (!behindLogged.has(eventId)) {
    behindLogged.add(eventId);
    logEvent({
      // An old build overwrote newer data: a detection. A two-device race or an unproven
      // overwrite is ordinary sync (R7): info.
      level: cause === 'stale_write' ? 'warn' : 'info',
      surface: SURFACE,
      message: 'drive_behind_detected',
      context: {
        action: 'drive_behind_detected',
        kind: cause,
        stage,
        detail:
          `floor=${check.hadFloor ? 'yes' : 'no'},stamp=${check.hadStamp ? 'yes' : 'no'},` +
          `target=${check.holdsTarget ? 'held' : 'missing'},writer=${event.writerVersion ?? 'unknown'}`,
        count: check.missing,
        ...familyCtx,
      },
    });
  }
  if (!check.holdsTarget) {
    const target = check.target ?? [];
    startTargetNotHeld({ familyId, eventId, cause, missing: check.missing, target });
  }
}

// ─── The heal's report (R4; was `healReport.ts`, folded in here) ─────────────────

/**
 * Log one heal report. `undefined` (nothing found, or an older worker) logs nothing.
 *  - `heal_applied` (warn): one per displaced map healed (`kind` the map, `keys_restored`,
 *    `keys_conflicted`). An old build displaced data, so it is a detection.
 *  - `heal_skipped` (warn): whole arrays or entities replaced; reported, never healed (R4.18).
 *  - `heal_failed`: data at risk (`severityFor`), once per displacement per session.
 *  - `heal_scan_aborted` / `heal_scan_completed` / `heal_scan_gave_up`: the history scan.
 *  - `heal_ledger_failed`, `heal_retry_unrecorded` (warn): bookkeeping not written.
 * A heal that wrote is a completed repair (R6.24): one `RepairNotice` keyed on its event id, or
 * on the merge's incident id when the same merge found Drive behind (`incidentOf`), and left to
 * the incident's later notice when one will come. A heal that failed is one partial notice per
 * report, never held back.
 */
export function noteHealReport(
  familyId: string | null | undefined,
  report: HealReport | undefined,
  incident?: NoticeIncident
): void {
  if (!report) return;
  for (const a of report.applied) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'heal_applied',
      context: {
        action: 'heal_applied',
        kind: a.map,
        keys_restored: a.keysRestored,
        keys_conflicted: a.keysConflicted,
      },
    });
  }
  const skipped = new Map<string, { map: string; reason: string; count: number }>();
  for (const s of report.skipped) {
    const key = `${s.map}|${s.reason}`;
    const seen = skipped.get(key);
    if (seen) seen.count++;
    else skipped.set(key, { map: s.map, reason: s.reason, count: 1 });
  }
  for (const s of skipped.values()) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'heal_skipped',
      context: { action: 'heal_skipped', kind: s.map, detail: s.reason, count: s.count },
    });
  }
  let failedId: string | undefined;
  for (const f of report.failed) {
    const once = `${familyId ?? '?'}:${f.displacementId}`;
    if (failedReported.has(once)) continue;
    failedReported.add(once);
    failedId ??= f.displacementId;
    reportError({
      ...severityFor(SURFACE, 'data-at-risk'),
      message: 'heal_failed',
      context: { action: 'heal_failed', kind: f.map, error_code: f.errorCode },
    });
  }
  if (failedId !== undefined) {
    // Values stay displaced: the message that stays until dismissed (R6.24), once per report.
    noticeRepair({
      kind: 'heal',
      outcome: 'partial',
      familyId: familyId ?? null,
      eventId: incident?.eventId ?? failedId,
    });
  }
  if (report.ledgerFailed) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'heal_ledger_failed',
      context: { action: 'heal_ledger_failed', count: report.ledgerFailed },
    });
  }
  if (report.retryUnrecorded) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'heal_retry_unrecorded',
      context: { action: 'heal_retry_unrecorded' },
    });
  }
  if (report.wrote && report.eventId && failedId === undefined && !incident?.laterNotice) {
    noticeRepair({
      kind: 'heal',
      familyId: familyId ?? null,
      eventId: incident?.eventId ?? report.eventId,
    });
  }
  const scan = report.scan;
  if (!scan) return;
  logEvent({
    level: scan.aborted ? 'warn' : 'info',
    surface: SURFACE,
    message: scan.aborted ? 'heal_scan_aborted' : 'heal_scan_completed',
    context: {
      action: scan.aborted ? 'heal_scan_aborted' : 'heal_scan_completed',
      perf_duration_ms: scan.durationMs,
      perf_doc_changes: scan.changes,
      count: scan.decoded,
    },
  });
  if (scan.gaveUp) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'heal_scan_gave_up',
      context: { action: 'heal_scan_gave_up' },
    });
  }
}

// ─── Seams: WP6 repair notices, WP3 restore ─────────────────────────────────

/** One completed repair (R6.24). WP6 shows one calm toast per `eventId` per device. */
export interface RepairNotice {
  kind: 'heal' | 'republish' | 'restore';
  /** Absent means complete. `partial`: the repair fell short, so the notice stays until dismissed. */
  outcome?: 'partial';
  familyId: string | null;
  eventId: string;
}

let repairNoticeSink: ((notice: RepairNotice) => void) | null = null;

/** WP6 registers the toast here. Without a sink a repair is logged and shows nothing. */
export function setRepairNoticeSink(sink: ((notice: RepairNotice) => void) | null): void {
  repairNoticeSink = sink;
}

/** Hand one repair to the sink: complete, or (`outcome: 'partial'`) one that fell short. */
export function noticeRepair(notice: RepairNotice): void {
  try {
    repairNoticeSink?.(notice);
  } catch (e) {
    reportError({
      surface: SURFACE,
      message: 'repair notice failed',
      severity: 'error',
      error: e,
      context: { action: 'repair_notice_failed', kind: notice.kind },
    });
  }
}

/** A merge whose result does not hold every target head (Drive held more than we can see). */
export interface TargetNotHeldEvent {
  familyId: string | null;
  eventId: string;
  cause: StaleCause;
  missing: number;
  /** The target heads the merged document lacks some of (what a restore must bring back). */
  target: string[];
}

const loggedUnavailable = new Set<string>();

/** Until WP3 registers the restore: say so, once per event. The local copy stays as merged. */
function restoreUnavailable(event: TargetNotHeldEvent): void {
  if (loggedUnavailable.has(event.eventId)) return;
  loggedUnavailable.add(event.eventId);
  logEvent({
    level: 'warn',
    surface: SURFACE,
    message: 'restore_unavailable',
    context: {
      action: 'restore_unavailable',
      kind: event.cause,
      count: event.missing,
      ...(event.familyId ? { family_id: event.familyId } : {}),
    },
  });
}

let targetNotHeldHandler: (event: TargetNotHeldEvent) => Promise<void> | void = restoreUnavailable;

/**
 * `early`: start inside the deferral backoff (a token was just acquired, the likeliest cure for
 * what deferred it). The backoff itself is the record's (`restorePoints.decideRestoreStart`).
 */
export type ResumeOptions = { early?: boolean };
type PendingRestoreResumer = (familyId: string, opts?: ResumeOptions) => Promise<void> | void;

/** Continues a stored, unfinished restore for one family (registered with the handler). */
let pendingRestoreResumer: PendingRestoreResumer | null = null;

/**
 * WP3 registers the restore here (`null` puts the default back), and with it `resume`, which
 * this coordinator calls at each cache open so a restore a closed tab left unfinished
 * continues from its stored record (R3.15), and when a deferred one's backoff runs out
 * (`scheduleRestoreResume`). All of them run under the same single flight per family.
 */
export function setTargetNotHeldHandler(
  handler: ((event: TargetNotHeldEvent) => Promise<void> | void) | null,
  resume?: PendingRestoreResumer
): void {
  targetNotHeldHandler = handler ?? restoreUnavailable;
  pendingRestoreResumer = handler ? (resume ?? null) : null;
}

// ─── The deferred restore's wake-up (L3) ─────────────────────────────────────

/**
 * Per family, the ONE timer that resumes a deferred restore at its `notBefore`. Without it the
 * only triggers were a later merge re-detecting the event and a cache open, so on a device that
 * stays open (the wall tablet) a restore deferred by a passing Drive failure might never resume.
 * One per family, not per event: the record holds one pending restore, and the resume reads it.
 */
const resumeTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** The existing reconnect hook, held only while a resume waits (no listener of our own). */
let resumeTokenUnsub: (() => void) | null = null;
/** Past `notBefore`, so a timer that fires a hair early is never answered "still waiting". */
const RESUME_MARGIN_MS = 1_000;

/**
 * Wake the family's deferred restore at `atMs` (epoch ms, the record's `notBefore`); a later call
 * replaces the timer. Called by the restore when an attempt defers or finds the backoff still
 * running. Inert with the release flag off or no resume registered.
 */
export function scheduleRestoreResume(familyId: string, atMs: number): void {
  if (!stampEnabled() || !pendingRestoreResumer) return;
  clearResumeTimer(familyId);
  // Capped at the ladder's longest step, as the record's own clock-moved-back guard is.
  const wait = Math.min(BACKOFF_MAX_MS, Math.max(0, atMs - Date.now())) + RESUME_MARGIN_MS;
  resumeTimers.set(
    familyId,
    setTimeout(() => {
      clearResumeTimer(familyId);
      resumePendingRestore(familyId);
    }, wait)
  );
  syncResumeTokenHook();
}

/** Drop every waiting resume: a family change, a sign-out (`syncService.reset`), a test reset. */
export function cancelRestoreResumes(): void {
  for (const familyId of [...resumeTimers.keys()]) clearResumeTimer(familyId);
}

function clearResumeTimer(familyId: string): void {
  const timer = resumeTimers.get(familyId);
  if (timer === undefined) return;
  clearTimeout(timer);
  resumeTimers.delete(familyId);
  syncResumeTokenHook();
}

/**
 * Subscribe to token acquisition while any resume waits, and only then. A token acquired (a
 * reconnect, the wake refresh, the app back online and refreshing) resumes every waiting restore
 * at once, inside its backoff: Drive or the token being unreachable is what deferred it.
 */
function syncResumeTokenHook(): void {
  if (resumeTimers.size > 0 && !resumeTokenUnsub) {
    resumeTokenUnsub = onTokenAcquired(() => {
      for (const [familyId, timer] of [...resumeTimers]) {
        clearTimeout(timer);
        resumeTimers.delete(familyId);
        resumePendingRestore(familyId, { early: true });
      }
      // Released after the acquisition's own subscriber loop: unsubscribing inside it would
      // shift the array that loop is walking and skip the next subscriber.
      queueMicrotask(syncResumeTokenHook);
    });
  } else if (resumeTimers.size === 0 && resumeTokenUnsub) {
    resumeTokenUnsub();
    resumeTokenUnsub = null;
  }
}

function resumePendingRestore(familyId: string, opts?: ResumeOptions): void {
  const resume = pendingRestoreResumer;
  if (!resume || restoreInFlight.has(familyId)) return; // single-flight per family
  const run = Promise.resolve()
    .then(() => (opts ? resume(familyId, opts) : resume(familyId)))
    .catch((e: unknown) => {
      // The resume reports its own outcomes; a throw here is a defect in it, not lost data
      // (the record stays pending and the next detection or load tries again).
      reportError({
        surface: SURFACE,
        message: 'restore_resume_failed',
        severity: 'warning',
        error: e,
        context: { action: 'restore_resume_failed', family_id: familyId },
      });
    })
    .finally(() => restoreInFlight.delete(familyId));
  restoreInFlight.set(familyId, run);
}

function startTargetNotHeld(event: TargetNotHeldEvent): void {
  const key = event.familyId ?? '?';
  if (restoreInFlight.has(key)) return; // single-flight per family
  const run = Promise.resolve()
    .then(() => targetNotHeldHandler(event))
    .catch((e: unknown) => {
      reportError({
        ...severityFor(SURFACE, 'data-at-risk'),
        message: 'restore_failed',
        error: e,
        context: { action: 'restore_failed', kind: event.cause, detail: 'handler-threw' },
      });
      noticeRepair({
        kind: 'restore',
        outcome: 'partial',
        familyId: event.familyId,
        eventId: event.eventId,
      });
    })
    .finally(() => restoreInFlight.delete(key));
  restoreInFlight.set(key, run);
}

// ─── The write terminus (R2.9) ──────────────────────────────────────────────

/**
 * A save landed (never call this for a queued write): raise the Drive floor in the worker to
 * the exported heads and record the ack's content id. Fire-and-forget: it must never delay or
 * fail the save that called it. A republish that lands after Drive was found behind completes
 * that repair.
 */
export function noteConfirmedWrite(write: {
  familyId: string | null | undefined;
  heads: Heads | undefined;
  lineage: PodLineage | null | undefined;
  contentId: string | null | undefined;
}): void {
  const lineage = lineageKeyOf(write.lineage);
  const familyId = write.familyId ?? null;
  if (!familyId || lineage === null || !write.heads || write.heads.length === 0) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'floor_raise_skipped',
      context: {
        action: 'floor_raise_skipped',
        stage: 'write',
        detail: !familyId ? 'no-family' : lineage === null ? 'no-lineage' : 'no-heads',
      },
    });
    return;
  }
  const familyCtx = { family_id: familyId };
  let pending: Promise<void>;
  try {
    pending = docClient
      .noteConfirmedWrite({
        familyId,
        heads: [...write.heads],
        lineage,
        contentId: write.contentId ?? null,
      })
      .then((r) => {
        if (r.outcome === 'refused') {
          if (r.reason === 'write-failed') {
            reportError({
              surface: SURFACE,
              message: 'floor_io_failed',
              severity: 'warning',
              context: {
                action: 'floor_io_failed',
                stage: 'write-terminus',
                error_code: r.errorCode ?? 'unknown',
                ...familyCtx,
              },
            });
          } else {
            logEvent({
              level: 'info',
              surface: SURFACE,
              message: 'floor_raise_refused',
              context: {
                action: 'floor_raise_refused',
                detail: r.reason ?? 'unknown',
                ...familyCtx,
              },
            });
          }
          return;
        }
        logEvent({
          level: 'debug',
          surface: SURFACE,
          message: 'floor_raised',
          context: { action: 'floor_raised', stage: 'write', detail: r.outcome, ...familyCtx },
        });
        noteRepublished(familyId);
      });
  } catch (e) {
    pending = Promise.reject(e);
  }
  pending.catch((e: unknown) => {
    reportError({
      surface: SURFACE,
      message: 'floor_io_failed',
      severity: 'warning',
      error: e,
      context: {
        action: 'floor_io_failed',
        stage: 'write-terminus',
        error_code: e instanceof Error ? e.name : 'unknown',
        ...familyCtx,
      },
    });
  });
}

/** Drive holds this device's copy again after it was found behind: the republish landed. */
function noteRepublished(familyId: string): void {
  const behind = behindPending.get(familyId);
  if (!behind) return;
  behindPending.delete(familyId);
  const overStale = behind.cause === 'stale_write';
  logEvent({
    level: 'info',
    surface: SURFACE,
    message: overStale ? 'republished_over_stale_write' : 'drive_behind_republished',
    context: {
      action: overStale ? 'republished_over_stale_write' : 'drive_behind_republished',
      kind: behind.cause,
      family_id: familyId,
    },
  });
  // A republish over a stale write is a repair (R6.24); a two-device race is ordinary sync
  // and shows nothing (R7). While a restore owns the event, the restore announces it: a calm
  // notice here could be followed by the restore falling short (F1).
  if (overStale && !behind.restoreOwns) {
    noticeRepair({ kind: 'republish', familyId, eventId: behind.eventId });
  }
}

// ─── driveHoldsDevice() (R2.11) ─────────────────────────────────────────────

export type HoldsReason =
  | 'drive_holds'
  | 'drive_behind'
  | 'local_ahead'
  | 'drive_changed'
  | 'not_recorded'
  | 'unreachable'
  | 'floor_unreadable'
  | 'no_document';

export interface HoldsAnswer {
  holds: boolean;
  reason: HoldsReason;
}

/** What the provider's metadata read answered, just now. */
export type MarkerProbe =
  | { contentId: string | null }
  /** The provider has no remote marker (local file, Capacitor file, memory). */
  | 'no-marker'
  /** No provider, or the read failed. */
  | 'unreachable';

/** The heads half: answered from the floor and the live document alone, or "ask Drive". */
export function decideFromFloor(snapshot: DriveFloorSnapshot): HoldsAnswer | 'ask-drive' {
  if (snapshot.state === 'no-document') return { holds: false, reason: 'no_document' };
  if (snapshot.state === 'unreadable') return { holds: false, reason: 'floor_unreadable' };
  const f = snapshot.facts;
  if (!f) return { holds: false, reason: 'not_recorded' };
  if (f.lineage !== snapshot.localLineage || !sameHeads(f.heads, snapshot.localHeads)) {
    return { holds: false, reason: 'local_ahead' };
  }
  return 'ask-drive';
}

/**
 * THE keep-or-delete decision (pure). True only when the local heads equal the floor heads
 * and a metadata read made just now shows Drive's content is the floor's write marker. A
 * provider with no remote marker answers from the heads half alone, the strength
 * `docPushedAgainst` had. Everything unknown keeps. `driveBehind` only relabels a keep: the
 * last merge found Drive behind and no write has landed since.
 */
export function decideHoldsDevice(input: {
  snapshot: DriveFloorSnapshot;
  marker: MarkerProbe;
  driveBehind?: boolean;
}): HoldsAnswer {
  const answer = ((): HoldsAnswer => {
    const heads = decideFromFloor(input.snapshot);
    if (heads !== 'ask-drive') return heads;
    const m = input.marker;
    if (m === 'no-marker') return { holds: true, reason: 'drive_holds' };
    if (m === 'unreachable' || m.contentId === null) return { holds: false, reason: 'unreachable' };
    const recorded = input.snapshot.facts?.marker ?? null;
    if (recorded === null) return { holds: false, reason: 'not_recorded' };
    if (m.contentId !== recorded) return { holds: false, reason: 'drive_changed' };
    return { holds: true, reason: 'drive_holds' };
  })();
  const relabel =
    !answer.holds &&
    input.driveBehind === true &&
    answer.reason !== 'no_document' &&
    answer.reason !== 'floor_unreadable';
  return relabel ? { holds: false, reason: 'drive_behind' } : answer;
}

/**
 * Does Drive hold everything in this device's live copy (R2.11)? The one predicate for the
 * three delete decisions (sign-out, Clear Data, eviction). Reads nothing from the remote
 * baseline, so a baseline clear cannot change its answer. Never throws: anything unknown is
 * a keep, which shows the existing unsaved-work confirm with the reason.
 */
export async function driveHoldsDevice(): Promise<HoldsAnswer> {
  let snapshot: DriveFloorSnapshot;
  try {
    snapshot = await docClient.readDriveFloor();
  } catch (e) {
    return keepLocal({ holds: false, reason: 'floor_unreadable' }, null, e);
  }
  const familyId = snapshot.familyId;
  const heads = decideFromFloor(snapshot);
  const marker: MarkerProbe = heads === 'ask-drive' ? await probeMarker(familyId) : 'unreachable';
  const answer = decideHoldsDevice({
    snapshot,
    marker,
    driveBehind: !!familyId && behindPending.has(familyId),
  });
  if (answer.holds) {
    logEvent({
      level: 'debug',
      surface: SURFACE,
      message: 'drive_holds_device',
      context: { action: 'drive_holds_device', ...(familyId ? { family_id: familyId } : {}) },
    });
    return answer;
  }
  return keepLocal(answer, familyId, undefined, snapshot.errorCode);
}

function keepLocal(
  answer: HoldsAnswer,
  familyId: string | null,
  error?: unknown,
  errorCode?: string
): HoldsAnswer {
  logEvent({
    level: answer.reason === 'drive_behind' || error ? 'warn' : 'info',
    surface: SURFACE,
    message: 'keep_local_copy',
    ...(error instanceof Error ? { error } : {}),
    context: {
      action: 'keep_local_copy',
      detail: answer.reason,
      ...(errorCode || error
        ? { error_code: errorCode ?? (error instanceof Error ? error.name : 'unknown') }
        : {}),
      ...(familyId ? { family_id: familyId } : {}),
    },
  });
  return answer;
}

/**
 * A delete decision waits this long for Drive's answer, then keeps the copy (`unreachable`):
 * sign-out and Clear Data must not hang on a stalled network.
 */
const HOLDS_PROBE_TIMEOUT_MS = 5_000;

/** The provider's existing metadata read, now. Imported lazily: `syncService` imports this module. */
async function probeMarker(familyId: string | null): Promise<MarkerProbe> {
  try {
    const { getProvider } = await import('./syncService');
    const provider = getProvider();
    if (!provider) return 'unreachable';
    if (!provider.getRemoteMarker) return 'no-marker';
    const marker = await withTimeout(
      provider.getRemoteMarker(),
      HOLDS_PROBE_TIMEOUT_MS,
      `Drive marker read still pending after ${HOLDS_PROBE_TIMEOUT_MS}ms`,
      'HoldsProbeTimeoutError'
    );
    return { contentId: marker.contentId ?? null };
  } catch (e) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'holds_probe_failed',
      error: e instanceof Error ? e : undefined,
      context: {
        action: 'holds_probe_failed',
        error_code: e instanceof Error ? e.name : 'unknown',
        ...(familyId ? { family_id: familyId } : {}),
      },
    });
    return 'unreachable';
  }
}

/** Tests only: forget every per-session dedupe, label and registration. */
export function resetStaleFileRepairForTests(): void {
  behindLogged.clear();
  behindPending.clear();
  restoreInFlight.clear();
  failedReported.clear();
  loggedUnavailable.clear();
  repairNoticeSink = null;
  targetNotHeldHandler = restoreUnavailable;
  pendingRestoreResumer = null;
  cancelRestoreResumes();
  installed = false;
}
