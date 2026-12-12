/**
 * The ONE "this delete would lose unsaved work" confirm (C6), and the cause it names
 * (2026-10-23): when the save run first did not land, the detail says why in one sentence,
 * and the decision event carries the cause as `error_code`.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import source from '../useDiscardUnsavedWork.ts?raw';
import type { SaveProbeCause, UnsavedWorkReport } from '@/services/auth/unsavedWork';

const h = vi.hoisted(() => ({
  confirm: vi.fn(async (_o?: unknown) => true),
  /** The radio pick a confirm with choices resolves to (null = the default). */
  pick: null as string | null,
  exportPod: vi.fn(async () => true),
  /** The native "did the backup really land?" answer (web answers true without asking). */
  backupLanded: vi.fn(async (_o?: unknown) => true),
  logEvent: vi.fn(),
  reportError: vi.fn(),
}));

vi.mock('@/composables/useConfirm', () => ({
  confirm: h.confirm,
  confirmChoice: async (o: { defaultChoice?: string }) =>
    (await h.confirm(o)) ? (h.pick ?? o.defaultChoice ?? null) : null,
}));
vi.mock('@/composables/usePodExport', () => ({
  usePodExport: () => ({ exportEncryptedPod: h.exportPod, confirmBackupLanded: h.backupLanded }),
}));
vi.mock('@/utils/errorReporter', () => ({ reportError: h.reportError }));
vi.mock('@/stores/translationStore', () => ({
  useTranslationStore: () => ({ t: (k: string) => k }),
}));
vi.mock('@/services/telemetry', () => ({ logEvent: h.logEvent }));

import { confirmDiscardUnsavedWork } from '@/composables/useDiscardUnsavedWork';

const report = (over: Partial<UnsavedWorkReport> = {}): UnsavedWorkReport => ({
  unsavedFamilies: 0,
  photoUploads: 0,
  remoteBlocked: false,
  unknown: false,
  saveFailure: null,
  ...over,
});

const lastConfirm = () => (h.confirm.mock.calls.at(-1) as unknown as [Record<string, unknown>])[0];

beforeEach(() => {
  vi.clearAllMocks();
  h.confirm.mockResolvedValue(true);
  h.exportPod.mockResolvedValue(true);
  h.backupLanded.mockResolvedValue(true);
  h.pick = null;
});

describe('confirmDiscardUnsavedWork: the cause sentence', () => {
  it.each([
    ['auth', 'auth.unsavedCauseAuth'],
    ['transient', 'auth.unsavedCauseOffline'],
    ['timeout', 'auth.unsavedCauseTimeout'],
    ['error', 'auth.unsavedCauseError'],
    ['no-home', 'auth.unsavedCauseNoHome'],
  ] as Array<[SaveProbeCause, string]>)(
    'a %s save failure appends %s, after what goes',
    async (cause, key) => {
      await confirmDiscardUnsavedWork(
        report({ unsavedFamilies: 1, saveFailure: cause }),
        'delete-family'
      );
      expect(lastConfirm().detail).toBe(`auth.unsavedFamilies.one ${key}`);
    }
  );

  it('names no cause when the save landed or none ran', async () => {
    await confirmDiscardUnsavedWork(report({ unsavedFamilies: 1 }), 'clear-data');
    expect(lastConfirm().detail).toBe('auth.unsavedFamilies.one');
  });

  it('a failed save with nothing at risk still never asks (when the confirm shows is unchanged)', async () => {
    expect(await confirmDiscardUnsavedWork(report({ saveFailure: 'auth' }), 'clear-data')).toBe(
      true
    );
    expect(h.confirm).not.toHaveBeenCalled();
  });

  it('a blocked file is the cause: no second "the save failed" sentence beside it', async () => {
    // A remote-blocked save refuses in the merge phase and classifies `error`; the blocked
    // sentence already says why, so the cause line would say the same thing twice.
    await confirmDiscardUnsavedWork(
      report({ remoteBlocked: true, unknown: true, saveFailure: 'error' }),
      'clear-data'
    );
    expect(lastConfirm().detail).toBe('auth.unsavedBlocked auth.unsavedUnknown');
  });

  it('keeps the could-not-check sentence beside the cause when the file is readable', async () => {
    await confirmDiscardUnsavedWork(report({ unknown: true, saveFailure: 'error' }), 'clear-data');
    expect(lastConfirm().detail).toBe('auth.unsavedUnknown auth.unsavedCauseError');
  });
});

describe('confirmDiscardUnsavedWork: disconnect-google', () => {
  it('uses the disconnect copy', async () => {
    await confirmDiscardUnsavedWork(
      report({ unsavedFamilies: 1, saveFailure: 'auth' }),
      'disconnect-google'
    );
    expect(lastConfirm()).toMatchObject({
      title: 'auth.unsavedTitle',
      message: 'auth.unsavedDisconnectMessage',
      variant: 'danger',
    });
  });

  it.each([
    [true, 'unsaved_discard_confirmed'],
    [false, 'unsaved_discard_declined'],
  ])('the decision event (discard=%s) carries the cause as error_code', async (discard, action) => {
    h.confirm.mockResolvedValueOnce(discard);
    await confirmDiscardUnsavedWork(
      report({ unsavedFamilies: 1, saveFailure: 'transient' }),
      'disconnect-google'
    );
    expect(h.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'sign-out',
        context: expect.objectContaining({
          action,
          kind: 'disconnect-google',
          error_code: 'transient',
        }),
      })
    );
  });

  it('a decision with no cause logs no error_code', async () => {
    await confirmDiscardUnsavedWork(report({ photoUploads: 1 }), 'sign-out');
    const ctx = (
      h.logEvent.mock.calls.at(-1) as unknown as [{ context: Record<string, unknown> }]
    )[0].context;
    expect(ctx.error_code).toBeUndefined();
  });
});

describe('useDiscardUnsavedWork stays free of the stores (plan Requirement 3)', () => {
  it('imports no sync/auth store and never writes the reconnect banner', () => {
    // A second writer of `showGoogleReconnect` trips the store's `suppressed-reconnect` guard
    // and silently suppresses the critical page; the expiry chain raises the banner.
    expect(source).not.toMatch(/@\/stores\/(?!translationStore)/);
    expect(source).not.toMatch(/showGoogleReconnect(\.value)?\s*=(?!=)/);
  });
});

describe('confirmDiscardUnsavedWork: why the copy was kept (R2.11)', () => {
  it.each([
    ['drive_behind', 'auth.unsavedReasonDriveBehind'],
    ['drive_changed', 'auth.unsavedReasonDriveChanged'],
    ['not_recorded', 'auth.unsavedReasonNotRecorded'],
    ['unreachable', 'auth.unsavedReasonUnreachable'],
  ] as const)('%s names %s', async (keepReason, key) => {
    await confirmDiscardUnsavedWork(report({ unsavedFamilies: 1, keepReason }), 'sign-out-clear');
    expect(lastConfirm().detail).toBe(`auth.unsavedFamilies.one ${key}`);
  });

  it('a save failure already names the cause, except that Drive is behind', async () => {
    await confirmDiscardUnsavedWork(
      report({ unsavedFamilies: 1, saveFailure: 'transient', keepReason: 'unreachable' }),
      'sign-out-clear'
    );
    expect(lastConfirm().detail).toBe('auth.unsavedFamilies.one auth.unsavedCauseOffline');
    await confirmDiscardUnsavedWork(
      report({ unsavedFamilies: 1, saveFailure: 'transient', keepReason: 'drive_behind' }),
      'sign-out-clear'
    );
    expect(lastConfirm().detail).toBe(
      'auth.unsavedFamilies.one auth.unsavedCauseOffline auth.unsavedReasonDriveBehind'
    );
  });

  it('discarding while Drive is behind is data at risk; a backup first is not', async () => {
    await confirmDiscardUnsavedWork(
      report({ unsavedFamilies: 1, keepReason: 'drive_behind' }),
      'sign-out-clear'
    );
    expect(h.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'stale-file',
        context: expect.objectContaining({
          action: 'unsaved_discard_confirmed',
          detail: 'drive_behind',
        }),
      })
    );
    h.reportError.mockClear();
    await confirmDiscardUnsavedWork(
      report({ unsavedFamilies: 1, keepReason: 'drive_behind' }),
      'clear-data'
    );
    expect(h.exportPod).toHaveBeenCalledTimes(1);
    expect(h.reportError).not.toHaveBeenCalled();
  });
});

describe('Clear Data: export, then discard (R2.11)', () => {
  const unsaved = () => report({ unsavedFamilies: 1, keepReason: 'unreachable' });

  it('offers the backup first by default; only Clear Data offers it', async () => {
    expect(await confirmDiscardUnsavedWork(unsaved(), 'clear-data')).toBe(true);
    expect(lastConfirm()).toMatchObject({
      choices: [
        { id: 'export-then-discard', label: 'auth.unsavedExportThenDiscard' },
        { id: 'discard', label: 'auth.unsavedDiscardWithoutBackup' },
      ],
      defaultChoice: 'export-then-discard',
    });
    expect(h.exportPod).toHaveBeenCalledTimes(1);
    await confirmDiscardUnsavedWork(unsaved(), 'sign-out-clear');
    expect(lastConfirm().choices).toBeUndefined();
  });

  it('a backup that did not land asks again instead of discarding', async () => {
    h.exportPod.mockResolvedValueOnce(false);
    h.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await confirmDiscardUnsavedWork(unsaved(), 'clear-data')).toBe(false);
    expect(h.confirm).toHaveBeenCalledTimes(2);
    expect(h.backupLanded).not.toHaveBeenCalled(); // nothing was delivered to ask about
  });

  // F5 (review, 2026-12-12): on native `exportEncryptedPod` is true once the share sheet
  // resolves, and Android resolves an abandoned share as success. The irreversible discard now
  // waits for the person to say the file is really there, as the delete-family flow does.
  it('asks whether a delivered backup really landed, naming what Clear Data deletes', async () => {
    expect(await confirmDiscardUnsavedWork(unsaved(), 'clear-data')).toBe(true);
    expect(h.backupLanded).toHaveBeenCalledWith({
      message: 'auth.unsavedExportCheckMsg',
      variant: 'danger',
    });
  });

  it('a backup the person does not confirm returns to the confirm instead of discarding', async () => {
    h.backupLanded.mockResolvedValueOnce(false);
    h.confirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await confirmDiscardUnsavedWork(unsaved(), 'clear-data')).toBe(false);
    expect(h.confirm).toHaveBeenCalledTimes(2);
    expect(h.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({ action: 'unsaved_export_unconfirmed' }),
      })
    );
  });

  it('discarding after an unconfirmed backup while Drive is behind is still data at risk', async () => {
    h.backupLanded.mockResolvedValueOnce(false);
    // First pass: export, then discard (the default). Second pass: discard without a backup.
    h.confirm.mockResolvedValueOnce(true).mockImplementationOnce(async () => {
      h.pick = 'discard';
      return true;
    });
    expect(
      await confirmDiscardUnsavedWork(
        report({ unsavedFamilies: 1, keepReason: 'drive_behind' }),
        'clear-data'
      )
    ).toBe(true);
    expect(h.exportPod).toHaveBeenCalledTimes(1);
    expect(h.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'stale-file',
        context: expect.objectContaining({ action: 'unsaved_discard_confirmed' }),
      })
    );
  });

  it('discard without a backup skips the export', async () => {
    h.pick = 'discard';
    expect(await confirmDiscardUnsavedWork(unsaved(), 'clear-data')).toBe(true);
    expect(h.exportPod).not.toHaveBeenCalled();
  });
});
