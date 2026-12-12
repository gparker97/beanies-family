/**
 * The ONE "this delete would lose unsaved work" confirm (C6, 2026-10-03). Its own module,
 * free of the router and the sign-out state, so Settings and the family picker can use it
 * without pulling in the sign-out orchestration.
 */
import { confirm, confirmChoice } from '@/composables/useConfirm';
import { fillTemplate } from '@/utils/fillTemplate';
import {
  hasUnsavedWork,
  type SaveProbeCause,
  type UnsavedWorkReport,
} from '@/services/auth/unsavedWork';
import type { HoldsReason } from '@/services/sync/staleFileRepair';
import { useTranslationStore } from '@/stores/translationStore';
import { logEvent } from '@/services/telemetry';
import { reportError } from '@/utils/errorReporter';
import { severityFor } from '@/utils/pagingPolicy';
import type { UIStringKey } from '@/services/translation/uiStrings';

/**
 * Where a destructive delete was about to run, for the decision log and the copy. `sign-out`
 * is the untrusted keep-data sign-out, which asks about its queued photos only (round 3).
 * `disconnect-google` is not a delete itself, but revoking the grant leaves this device
 * unable to save, so what has not landed is lost the same way.
 */
export type DiscardSite =
  | 'sign-out'
  | 'sign-out-clear'
  | 'clear-data'
  | 'forget-family'
  | 'delete-family'
  | 'disconnect-google';

const MESSAGE_FOR_SITE = {
  'sign-out': 'auth.unsavedPhotosSignOutMessage',
  'sign-out-clear': 'auth.unsavedMessage',
  'clear-data': 'auth.unsavedMessage',
  'forget-family': 'auth.unsavedForgetMessage',
  'delete-family': 'auth.unsavedMessage',
  'disconnect-google': 'auth.unsavedDisconnectMessage',
} as const satisfies Record<DiscardSite, string>;

/**
 * Why the pre-delete save did not land, as one sentence. The auth sentence carries the
 * Reconnect instruction; the banner itself is raised by the token-expiry chain in the sync
 * store, never from here (a second writer of `showGoogleReconnect` suppresses its page).
 */
const CAUSE_SENTENCE = {
  auth: 'auth.unsavedCauseAuth',
  transient: 'auth.unsavedCauseOffline',
  timeout: 'auth.unsavedCauseTimeout',
  error: 'auth.unsavedCauseError',
  'no-home': 'auth.unsavedCauseNoHome',
  // A held or aborted save re-arms itself: the same "give it a moment" as a slow one.
  deferred: 'auth.unsavedCauseTimeout',
} as const satisfies Record<SaveProbeCause, string>;

/**
 * Why `driveHoldsDevice()` kept the live copy (stale-file protection R2.11), as one sentence.
 * `null` where another line already says it: `local_ahead` is the plain "unsaved changes"
 * line, and an unreadable record or a missing document is the "could not check" line.
 */
const KEEP_REASON_SENTENCE = {
  drive_holds: null,
  drive_behind: 'auth.unsavedReasonDriveBehind',
  local_ahead: null,
  drive_changed: 'auth.unsavedReasonDriveChanged',
  not_recorded: 'auth.unsavedReasonNotRecorded',
  unreachable: 'auth.unsavedReasonUnreachable',
  floor_unreadable: 'auth.unsavedUnknown',
  no_document: 'auth.unsavedUnknown',
} as const satisfies Record<HoldsReason, UIStringKey | null>;

/** Clear Data's two ways through (R2.11): a backup first, or straight to the discard. */
const EXPORT_THEN_DISCARD = 'export-then-discard';
const DISCARD_ONLY = 'discard';

/**
 * The ONE "this delete would lose unsaved work" decision (C6), shared by the sign-out
 * clear tier, Settings Clear Data and forget family (and offered to delete family).
 * Resolves `true` when there is nothing at risk or the person chose to discard it, and
 * `false` when they kept it. Never deletes anything itself; never throws.
 *
 * The detail names WHAT goes (families with unsaved changes, photos waiting to upload, an
 * unreadable family data file, or "could not check") and, when the save run first did not
 * land, WHY (`report.saveFailure`), so the choice is an informed one.
 * Every decision is logged: the at-risk rate and the discard rate are what tell us whether
 * people are losing work at this door.
 */
export async function confirmDiscardUnsavedWork(
  report: UnsavedWorkReport,
  site: DiscardSite
): Promise<boolean> {
  if (!hasUnsavedWork(report)) return true;
  const { t } = useTranslationStore();
  const parts: string[] = [];
  if (report.unsavedFamilies > 0) {
    parts.push(
      fillTemplate(
        t(report.unsavedFamilies === 1 ? 'auth.unsavedFamilies.one' : 'auth.unsavedFamilies.other'),
        { count: String(report.unsavedFamilies) }
      )
    );
  }
  if (report.photoUploads > 0) {
    parts.push(
      fillTemplate(
        t(report.photoUploads === 1 ? 'auth.unsavedPhotos.one' : 'auth.unsavedPhotos.other'),
        { count: String(report.photoUploads) }
      )
    );
  }
  if (report.remoteBlocked) parts.push(t('auth.unsavedBlocked'));
  if (report.unknown) parts.push(t('auth.unsavedUnknown'));
  // The blocked sentence already IS the cause (the save refused on the latched file); a second
  // "the save failed" line for the same event would say it twice.
  if (report.saveFailure && !report.remoteBlocked) {
    parts.push(t(CAUSE_SENTENCE[report.saveFailure]));
  }
  // Why the copy was kept (R2.11). A save failure's sentence already names the cause, except
  // that Drive is behind, which is always said.
  const reasonKey = report.keepReason ? KEEP_REASON_SENTENCE[report.keepReason] : null;
  if (
    reasonKey &&
    (report.keepReason === 'drive_behind' || !report.saveFailure) &&
    !(reasonKey === 'auth.unsavedUnknown' && report.unknown)
  ) {
    parts.push(t(reasonKey));
  }
  // Clear Data offers "export, then discard" as the escape (R2.11): a device that cannot
  // prove Drive has everything (offline, Drive behind) still gets a way through that keeps a
  // copy. A backup that did not land asks again rather than discarding.
  const offerExport = site === 'clear-data';
  const choices = offerExport
    ? [
        { id: EXPORT_THEN_DISCARD, label: t('auth.unsavedExportThenDiscard') },
        { id: DISCARD_ONLY, label: t('auth.unsavedDiscardWithoutBackup') },
      ]
    : undefined;
  const options = {
    title: 'auth.unsavedTitle',
    message: MESSAGE_FOR_SITE[site],
    detail: parts.join(' '),
    detailTone: 'caution',
    variant: 'danger',
    confirmLabel: 'auth.unsavedDiscard',
    cancelLabel: 'auth.unsavedKeep',
  } as const;
  let discard = false;
  // True only when a backup is known to have landed: delivered AND, on native, confirmed by the
  // person. Set on the one exit that proves it, so an earlier unconfirmed export can never carry
  // over into a later "discard without a backup" and skip the data-at-risk report below.
  let backupLanded = false;
  for (;;) {
    const choice = choices
      ? await confirmChoice({ ...options, choices, defaultChoice: EXPORT_THEN_DISCARD })
      : (await confirm(options))
        ? DISCARD_ONLY
        : null;
    if (choice === null) break;
    if (choice !== EXPORT_THEN_DISCARD) {
      discard = true;
      break;
    }
    // `exportEncryptedPod` reports its own failures (toast and log); `false` = nothing landed.
    // Imported here, not at the top: it pulls in the sync store, which this module keeps out
    // of its static graph (Requirement 3) for the sites that never offer the export.
    const { usePodExport } = await import('@/composables/usePodExport');
    const podExport = usePodExport();
    const exported = await podExport.exportEncryptedPod();
    // ⚠️ ON NATIVE A DELIVERED SHARE IS NOT PROOF A FILE LANDED: Android resolves an abandoned
    // share as success (see `usePodExport`). The discard is irreversible, so ask the same human
    // question the delete-family flow asks, naming what Clear Data deletes. "No" returns to the
    // confirm. On web the download is deterministic and this answers true without asking.
    const landed =
      exported &&
      (await podExport.confirmBackupLanded({
        message: 'auth.unsavedExportCheckMsg',
        variant: 'danger',
      }));
    logEvent({
      level: landed ? 'info' : 'warn',
      surface: 'sign-out',
      message: landed
        ? 'backup exported before a discard'
        : exported
          ? 'backup before a discard not confirmed as saved'
          : 'backup before a discard did not land',
      context: {
        action: landed
          ? 'unsaved_export_landed'
          : exported
            ? 'unsaved_export_unconfirmed'
            : 'unsaved_export_failed',
        kind: site,
      },
    });
    if (landed) {
      backupLanded = true;
      discard = true;
      break;
    }
  }
  if (discard && report.keepReason === 'drive_behind' && !backupLanded) {
    // Drive is missing this device's changes and the person chose to drop the only copy: data
    // at risk (Observability, "critical vs telemetry"). Pages: `stale-file` is a paging surface (pagingPolicy.ts).
    reportError({
      ...severityFor('stale-file', 'data-at-risk'),
      message: 'unsaved_discard_confirmed while Drive is behind',
      context: { action: 'unsaved_discard_confirmed', kind: site, detail: 'drive_behind' },
    });
  }
  logEvent({
    level: discard ? 'warn' : 'info',
    surface: site === 'forget-family' ? 'family-context' : 'sign-out',
    message: discard ? 'person chose to discard unsaved work' : 'person kept unsaved work',
    context: {
      action: discard ? 'unsaved_discard_confirmed' : 'unsaved_discard_declined',
      kind: site,
      file_count: report.photoUploads,
      error_code: report.saveFailure ?? undefined,
      ...(report.keepReason ? { detail: report.keepReason } : {}),
    },
  });
  return discard;
}
