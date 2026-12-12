/**
 * The repair notice sink (R6.24, plan 2026-12-11 decision 2): one calm toast per completed
 * repair, once per event per device; the message that stays when a repair fell short; nothing
 * for a two-current-device race (the coordinator never hands one over).
 *
 * "Once per event per device" is kept in the repair record of the family's `drive-floor` row
 * (the same record the restore ends events in), emulated here with the real sub-record decision
 * (`updateFloorSubRecord`) over one stored row per family, so it goes with the family database
 * and needs no localStorage key of its own.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateFloorSubRecord } from '@/services/automerge/worker/driveFloor';
import type { FloorRecordRequest } from '@/services/automerge/worker/protocol';

const m = vi.hoisted(() => ({
  showToast: vi.fn(),
  logEvent: vi.fn(),
  reportError: vi.fn(),
  rows: new Map<string, string>(),
  rowFails: null as null | 'io-failed' | 'no-family',
}));
vi.mock('@/composables/useToast', () => ({ showToast: (...a: unknown[]) => m.showToast(...a) }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: (e: unknown) => m.logEvent(e) }));
vi.mock('@/utils/errorReporter', () => ({ reportError: (e: unknown) => m.reportError(e) }));
vi.mock('@/stores/translationStore', () => ({
  useTranslationStore: () => ({ t: (k: string) => `t:${k}` }),
}));
vi.mock('@/services/automerge/worker/docClient', () => ({
  setMergeOutcomeListener: vi.fn(),
  noteConfirmedWrite: vi.fn(),
  readDriveFloor: vi.fn(),
  // The worker's floor-row sub-record call, one stored row per family.
  floorRecord: async (req: FloorRecordRequest) => {
    if (m.rowFails) return { ok: false, reason: m.rowFails, errorCode: 'InvalidStateError' };
    const step = updateFloorSubRecord(m.rows.get(req.familyId) ?? null, req.key, req.write);
    if (step.payload !== null) m.rows.set(req.familyId, step.payload);
    return { ok: true, value: step.value, written: step.written };
  },
}));
vi.mock('@/services/sync/providers/googleDriveProvider', () => ({
  driveMetaForPayload: () => undefined,
}));
vi.mock('@/config/flags', () => ({ isFlagEnabled: () => false }));

const repair = await import('../staleFileRepair');
const notice = await import('../repairNotice');
const rp = await import('../restorePoints');

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  m.rows.clear();
  m.rowFails = null;
  notice.resetRepairNoticeForTests();
  rp.resetRestorePointsForTests();
  repair.resetStaleFileRepairForTests();
  notice.installRepairNotice();
});

const settled = () => notice.repairNoticesSettled();
const calm = (kind: 'heal' | 'republish' | 'restore', eventId = `ev-${kind}`, familyId = 'fam-1') =>
  repair.noticeRepair({ kind, familyId, eventId });
const partial = (eventId: string, familyId = 'fam-1') =>
  repair.noticeRepair({ kind: 'restore', outcome: 'partial', familyId, eventId });
const record = (familyId = 'fam-1') =>
  rp.decodeRepairRecord(updateFloorSubRecord(m.rows.get(familyId) ?? null, 'repair').value);
/** A reload: every in-memory ledger is gone; only the family's floor row survives. */
const reload = () => {
  notice.resetRepairNoticeForTests();
  rp.resetRestorePointsForTests();
};

describe('repair notice sink', () => {
  it.each(['heal', 'republish', 'restore'] as const)('a %s shows one calm toast', async (kind) => {
    calm(kind);
    await settled();
    expect(m.showToast).toHaveBeenCalledTimes(1);
    // info: auto-dismisses and never auto-reports (only `error` toasts do).
    expect(m.showToast).toHaveBeenCalledWith(
      'info',
      't:staleFile.repaired.title',
      't:staleFile.repaired.message'
    );
  });

  it('F6: the same event id twice shows once, across a reload, kept in the floor row (no localStorage)', async () => {
    calm('heal', 'ev-1');
    calm('heal', 'ev-1');
    await settled();
    expect(m.showToast).toHaveBeenCalledTimes(1);
    reload();
    calm('heal', 'ev-1');
    await settled();
    expect(m.showToast).toHaveBeenCalledTimes(1);
    calm('heal', 'ev-2');
    await settled();
    expect(m.showToast).toHaveBeenCalledTimes(2);
    expect(record().told).toEqual([
      { id: 'ev-1', outcome: 'complete' },
      { id: 'ev-2', outcome: 'complete' },
    ]);
    expect(localStorage.length).toBe(0);
  });

  it('F6: the ledger and the restore share one record; a restore claim keeps what was told', async () => {
    calm('republish', 'ev-1');
    await settled();
    const d = rp.decideRestoreStart(record(), {
      eventId: 'ev-2',
      target: ['a'.repeat(64)],
      cause: 'stale_write',
    });
    expect(d).toMatchObject({ kind: 'start', next: { told: [{ id: 'ev-1' }] } });
    expect(rp.endRecord(record(), 'ev-2').told).toEqual(record().told);
  });

  it('F6: the ledger goes with the family database (a cleared row tells again)', async () => {
    calm('heal', 'ev-1');
    await settled();
    m.rows.delete('fam-1'); // clearCache / deleteFamilyDatabase take the row
    reload();
    calm('heal', 'ev-1');
    await settled();
    expect(m.showToast).toHaveBeenCalledTimes(2);
  });

  it('a different family has its own record', async () => {
    calm('heal', 'ev-1', 'fam-1');
    calm('heal', 'ev-1', 'fam-2');
    await settled();
    expect(m.showToast).toHaveBeenCalledTimes(2);
    expect(record('fam-2').told).toEqual([{ id: 'ev-1', outcome: 'complete' }]);
  });

  it('a two-current-device race shows nothing', async () => {
    const race = {
      driveBehind: true,
      holdsTarget: true,
      cause: 'overwrite_race' as const,
      eventId: 'none|race',
    };
    repair.onOutcome({ familyId: 'fam-1', staleFile: race } as never);
    await settled();
    expect(m.showToast).not.toHaveBeenCalled();
  });

  it('a partial repair stays until dismissed: a silent error toast, once per event', async () => {
    partial('ev-p');
    partial('ev-p');
    await settled();
    expect(m.showToast).toHaveBeenCalledTimes(1);
    expect(m.showToast).toHaveBeenCalledWith(
      'error',
      't:staleFile.partial.title',
      't:staleFile.partial.message',
      { silent: true }
    );
  });

  it('F1: a partial always follows (and overrides) an earlier complete for the same id; nothing follows a partial', async () => {
    calm('republish', 'ev-1');
    partial('ev-1');
    calm('heal', 'ev-1');
    partial('ev-1');
    await settled();
    expect(m.showToast.mock.calls.map((c) => c[0])).toEqual(['info', 'error']);
    expect(record().told).toEqual([{ id: 'ev-1', outcome: 'partial' }]);
    reload();
    partial('ev-1');
    calm('restore', 'ev-1');
    await settled();
    expect(m.showToast).toHaveBeenCalledTimes(2);
  });

  it('F1: a complete told in another tab (the row) still lets this tab show the partial', async () => {
    calm('republish', 'ev-1');
    await settled();
    reload(); // a second tab: no memory of the first, the same row
    partial('ev-1');
    await settled();
    expect(m.showToast.mock.calls.map((c) => c[0])).toEqual(['info', 'error']);
  });

  it('a failed heal is a partial notice and pages critical on the stale-file surface', async () => {
    repair.noteHealReport('fam-1', {
      wrote: false,
      applied: [],
      skipped: [],
      failed: [{ map: 'settings', errorCode: 'RangeError', displacementId: 'd-1' }],
      ledgerFailed: 0,
    });
    await settled();
    expect(m.reportError).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'critical', surface: 'stale-file' })
    );
    expect(m.showToast).toHaveBeenCalledWith(
      'error',
      't:staleFile.partial.title',
      expect.any(String),
      { silent: true }
    );
  });

  it.each(['io-failed', 'no-family'] as const)(
    'a row that answers %s: still once per event this session, and the override still holds',
    async (fail) => {
      m.rowFails = fail;
      calm('heal', 'ev-1');
      calm('heal', 'ev-1');
      partial('ev-1');
      partial('ev-1');
      await settled();
      expect(m.showToast.mock.calls.map((c) => c[0])).toEqual(['info', 'error']);
      expect(m.logEvent).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'repair_notice_unrecorded' })
      );
    }
  );

  it('no family: the session decides, once per event', async () => {
    repair.noticeRepair({ kind: 'heal', familyId: null, eventId: 'ev-1' });
    repair.noticeRepair({ kind: 'heal', familyId: null, eventId: 'ev-1' });
    await settled();
    expect(m.showToast).toHaveBeenCalledTimes(1);
    expect(m.rows.size).toBe(0);
  });

  it('keeps the cap: the oldest told id drops out', async () => {
    for (let i = 0; i < rp.NOTICE_CAP + 5; i++) calm('heal', `ev-${i}`);
    await settled();
    expect(record().told).toHaveLength(rp.NOTICE_CAP);
    expect(record().told[0]!.id).toBe('ev-5');
    expect(m.showToast).toHaveBeenCalledTimes(rp.NOTICE_CAP + 5);
  });
});
