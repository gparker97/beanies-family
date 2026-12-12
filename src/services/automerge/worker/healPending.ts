/**
 * The heal's retry trigger (stale-file protection R4, the WP4 open point).
 *
 * WHY. A heal that throws is rolled back and NOT ledgered, but re-merging the same file adds no
 * change, and the merge-time detector reads only what a merge ADDS: it would never see that
 * displacement again. So a failure leaves a PENDING history scan in this family's cache (a meta
 * record), and the next open runs it: the same detector and healer over every change
 * (`healHistory`). The scan finds every displacement the history holds; the ledger turns the
 * ones already healed into no-ops, so the one that failed is the one that gets written. A
 * history scan that stops at its time bound leaves the same record, with the cursor its decode
 * step resumes from (restarted from the beginning when a heal in it failed).
 *
 * The record is per cache, not per document: a cleared cache drops it, and that device's next
 * open installs from Drive, which runs the install scan anyway.
 *
 * BOUNDED. At most `HEAL_SCAN_MAX_ATTEMPTS` retry scans that do not finish clean; the last one
 * reports `gaveUp` and the record stays, so no further scan runs on this cache. Best-effort like
 * every meta row: a failed write is reported as `retryUnrecorded` (it costs a retry, never data).
 */
import type * as Automerge from '@automerge/automerge';
import type { FamilyDocument } from '@/types/automerge';
import * as cache from './cache';
import { healHistory, type HistoryScanOptions, type ScanCursor } from './healDisplaced';
import type { HealReport } from './protocol';

type Doc = Automerge.Doc<FamilyDocument>;

export const HEAL_SCAN_MAX_ATTEMPTS = 3;
const RECORD = 'heal-scan';

/** The pending scan: retry scans already made, and where the decode step resumes. */
export interface PendingHealScan {
  attempts: number;
  from: ScanCursor | null;
}

/** One history scan, run synchronously, and the pending record it was run for. */
export interface HealScanRun {
  doc: Doc;
  report: HealReport;
  next: ScanCursor | null;
  pending: PendingHealScan | null;
}

function parsePending(payload: string | null): PendingHealScan | null {
  if (payload === null) return null;
  try {
    const raw = JSON.parse(payload) as { attempts?: unknown; at?: unknown; anchor?: unknown };
    const attempts = typeof raw.attempts === 'number' ? raw.attempts : 0;
    const from =
      typeof raw.at === 'number' && typeof raw.anchor === 'number'
        ? { at: raw.at, anchor: raw.anchor }
        : null;
    return { attempts, from };
  } catch {
    return { attempts: 0, from: null }; // unreadable: retry from the beginning
  }
}

async function writePending(pending: PendingHealScan, report: HealReport): Promise<void> {
  try {
    await cache.writeMetaRecord(
      RECORD,
      JSON.stringify({ attempts: pending.attempts, ...(pending.from ?? {}) })
    );
  } catch {
    report.retryUnrecorded = true;
  }
}

/**
 * The pending scan for this open, read BEFORE the document is installed (the scan itself then
 * runs synchronously with the install). `null`: none, or the attempts are spent.
 */
export async function readPendingHealScan(): Promise<PendingHealScan | null> {
  let pending: PendingHealScan | null;
  try {
    pending = parsePending(await cache.readMetaRecord(RECORD));
  } catch {
    return null; // a closed or failing cache: nothing to retry from here
  }
  return pending && pending.attempts < HEAL_SCAN_MAX_ATTEMPTS ? pending : null;
}

/** Run the history scan for a wholesale install (`pending` null) or a pending retry. */
export function runHealScan(
  doc: Doc,
  pending: PendingHealScan | null,
  opts: Omit<HistoryScanOptions, 'from'> = {}
): HealScanRun {
  const scanned = healHistory(doc, { ...opts, from: pending?.from ?? null });
  return { ...scanned, pending };
}

/** After a scan: clear the record when it finished clean, else record what is left. */
export async function settleHealScan(run: HealScanRun): Promise<void> {
  const { report, next, pending } = run;
  if (!report.failed.length && !next) {
    await cache.clearMetaRecord(RECORD).catch(() => {
      report.retryUnrecorded = true;
    });
    return;
  }
  const attempts = pending ? pending.attempts + 1 : 0;
  if (pending && attempts >= HEAL_SCAN_MAX_ATTEMPTS && report.scan) report.scan.gaveUp = true;
  await writePending({ attempts, from: report.failed.length ? null : next }, report);
}

/** After a merge-time heal: a failed heal leaves a full scan pending for the next open. */
export async function noteMergeHealFailed(report: HealReport | undefined): Promise<void> {
  if (!report?.failed.length) return;
  let prior: PendingHealScan | null = null;
  try {
    prior = parsePending(await cache.readMetaRecord(RECORD));
  } catch {
    prior = null;
  }
  await writePending({ attempts: prior?.attempts ?? 0, from: null }, report);
}
