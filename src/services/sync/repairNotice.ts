/**
 * The family's notice after a stale-file repair (stale-file protection R6.24, ADR-052).
 *
 * `staleFileRepair.ts` is the one coordinator and hands every completed or fell-short repair to
 * the sink registered here. This module is the sink and nothing more: it asks whether the
 * person has already been told about this event, and shows the toast.
 *
 *  - A repair that put everything back (a heal that wrote a value, a restore, a republish over
 *    a stale write) is a calm `info` toast that auto-dismisses.
 *  - A repair that fell short (`outcome: 'partial'`) is an `error` toast with `silent: true`:
 *    error toasts are the only ones that stay until dismissed (`useToast.ts`), and `silent` skips
 *    the automatic reporter because the coordinator already reported the failure as critical.
 *  - Once per event per device. The event id is the repair's own fingerprint (lineage plus the
 *    missing heads, or the displacement), the same on every device, so two devices each tell
 *    their own person once. What was told is kept in the repair record of the family's
 *    `drive-floor` row (`restorePoints.claimNotice`), the record the restore ends events in, so
 *    the two cannot disagree, and it goes with the family database. A `partial` may follow an
 *    earlier calm notice for the same id (a restore that fell short); nothing follows a partial.
 *  - Notices are handled one at a time, in the order they arrive, so a calm notice and the
 *    partial that overrides it are told in that order.
 *  - A two-current-device race never reaches here (the coordinator treats it as ordinary sync).
 */
import { showToast } from '@/composables/useToast';
import { useTranslationStore } from '@/stores/translationStore';
import { logEvent } from '@/services/telemetry/logEvent';
import { reportError } from '@/utils/errorReporter';
import { setRepairNoticeSink, type RepairNotice } from './staleFileRepair';
import { claimNotice } from './restorePoints';

const SURFACE = 'stale-file';

/** Show the notice for one repair, once per event id per device (a partial may follow a calm one). */
export async function showRepairNotice(notice: RepairNotice): Promise<void> {
  const partial = notice.outcome === 'partial';
  const tell = await claimNotice(notice.familyId, notice.eventId, partial ? 'partial' : 'complete');
  if (!tell) return;
  const t = useTranslationStore().t;
  logEvent({
    level: 'info',
    surface: SURFACE,
    message: 'repair_notice_shown',
    context: {
      action: 'repair_notice_shown',
      kind: notice.kind,
      detail: partial ? 'partial' : 'complete',
    },
  });
  if (partial) {
    // Stays until dismissed; `silent` because the coordinator reported it as critical already.
    showToast('error', t('staleFile.partial.title'), t('staleFile.partial.message'), {
      silent: true,
    });
    return;
  }
  showToast('info', t('staleFile.repaired.title'), t('staleFile.repaired.message'));
}

/** The notices in arrival order, one at a time. */
let queue: Promise<void> = Promise.resolve();

function enqueue(notice: RepairNotice): void {
  queue = queue
    .then(() => showRepairNotice(notice))
    .catch((e: unknown) => {
      reportError({
        surface: SURFACE,
        message: 'repair notice failed',
        severity: 'error',
        error: e,
        context: { action: 'repair_notice_failed', kind: notice.kind },
      });
    });
}

/** Register the sink. Called once at startup (`main.ts`). */
export function installRepairNotice(): void {
  setRepairNoticeSink(enqueue);
}

/** Tests: resolves once every notice handed over so far has been handled. */
export function repairNoticesSettled(): Promise<void> {
  return queue;
}

export function resetRepairNoticeForTests(): void {
  queue = Promise.resolve();
}
