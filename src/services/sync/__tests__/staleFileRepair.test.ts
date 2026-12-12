/**
 * The stale-file coordinator (`staleFileRepair.ts`, plan 2026-12-11 Structure rule 3):
 *  - the heal's worker report as structured `stale-file` events (moved from `healReport.ts`);
 *  - the merge's floor check: `drive_behind_detected` once per event, its level by cause, the
 *    target-not-held seam (single-flight), and the republish that completes the repair;
 *  - `driveHoldsDevice()` (R2.11): the pure truth table and the shell's "unknown keeps";
 *  - the release flag gating the stamp both ways.
 * Every context key is checked against the allowlist.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DriveFloorSnapshot, HealReport } from '@/services/automerge/worker/protocol';
import { ALLOWED_CONTEXT_KEYS } from '@/utils/diagnosticContext';

const m = vi.hoisted(() => ({
  logEvent: vi.fn(),
  reportError: vi.fn(),
  flag: true,
  readDriveFloor: vi.fn(),
  noteConfirmedWrite: vi.fn(),
  setMergeOutcomeListener: vi.fn(),
  driveMetaForPayload: vi.fn(),
  provider: null as null | { getRemoteMarker?: () => Promise<{ contentId?: string | null }> },
  tokenCallbacks: [] as Array<() => void>,
}));
vi.mock('@/services/google/googleAuth', () => ({
  onTokenAcquired: (cb: () => void) => {
    m.tokenCallbacks.push(cb);
    return () => {
      m.tokenCallbacks = m.tokenCallbacks.filter((c) => c !== cb);
    };
  },
}));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: (e: unknown) => m.logEvent(e) }));
vi.mock('@/utils/errorReporter', () => ({ reportError: (e: unknown) => m.reportError(e) }));
vi.mock('@/config/flags', () => ({ isFlagEnabled: () => m.flag }));
vi.mock('@/services/automerge/worker/docClient', () => ({
  readDriveFloor: () => m.readDriveFloor(),
  noteConfirmedWrite: (w: unknown) => m.noteConfirmedWrite(w),
  setMergeOutcomeListener: (l: unknown) => m.setMergeOutcomeListener(l),
}));
vi.mock('@/services/sync/providers/googleDriveProvider', () => ({
  driveMetaForPayload: (p: unknown) => m.driveMetaForPayload(p),
}));
vi.mock('@/services/sync/syncService', () => ({ getProvider: () => m.provider }));

const repair = await import('../staleFileRepair');
const { noteHealReport } = repair;

const empty = (): HealReport => ({
  wrote: false,
  applied: [],
  skipped: [],
  failed: [],
  ledgerFailed: 0,
});

beforeEach(() => {
  vi.clearAllMocks();
  m.flag = true;
  m.provider = null;
  m.tokenCallbacks = [];
  repair.resetStaleFileRepairForTests();
});

const logEvent = m.logEvent;
const reportError = m.reportError;

describe('noteHealReport', () => {
  it('logs nothing for no report', () => {
    noteHealReport('fam-1', undefined);
    expect(logEvent).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it('one heal_applied per map, skips grouped, the scan on the success path too', () => {
    noteHealReport('fam-1', {
      ...empty(),
      wrote: true,
      eventId: 'x',
      applied: [{ map: 'settings', keysRestored: 2, keysConflicted: 1 }],
      skipped: [
        { map: 'assets.photoIds', reason: 'array' },
        { map: 'assets.photoIds', reason: 'array' },
        { map: 'assets', reason: 'entity' },
      ],
      scan: { changes: 900, decoded: 12, durationMs: 41, aborted: false },
    });
    const events = logEvent.mock.calls.map(([e]) => e as { message: string; context: object });
    expect(events.map((e) => e.message)).toEqual([
      'heal_applied',
      'heal_skipped',
      'heal_skipped',
      'heal_scan_completed',
    ]);
    expect(events[0]).toMatchObject({
      level: 'warn',
      surface: 'stale-file',
      context: { kind: 'settings', keys_restored: 2, keys_conflicted: 1 },
    });
    expect(events[1]!.context).toMatchObject({
      kind: 'assets.photoIds',
      detail: 'array',
      count: 2,
    });
    expect(events[3]).toMatchObject({
      level: 'info',
      context: { perf_duration_ms: 41, perf_doc_changes: 900, count: 12 },
    });
    for (const e of events) {
      for (const key of Object.keys(e.context)) expect(ALLOWED_CONTEXT_KEYS.has(key)).toBe(true);
    }
  });

  it('a failed heal is reported once per displacement per session; bookkeeping failures warn', () => {
    const report: HealReport = {
      ...empty(),
      failed: [{ map: 'settings', errorCode: 'RangeError', displacementId: 'd1' }],
      ledgerFailed: 1,
      retryUnrecorded: true,
      scan: { changes: 10, decoded: 10, durationMs: 2000, aborted: true, gaveUp: true },
    };
    noteHealReport('fam-1', report);
    noteHealReport('fam-1', report);
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(reportError.mock.calls[0]![0]).toMatchObject({
      message: 'heal_failed',
      context: { action: 'heal_failed', kind: 'settings', error_code: 'RangeError' },
    });
    expect(logEvent.mock.calls.map(([e]) => (e as { message: string }).message)).toEqual([
      'heal_ledger_failed',
      'heal_retry_unrecorded',
      'heal_scan_aborted',
      'heal_scan_gave_up',
      'heal_ledger_failed',
      'heal_retry_unrecorded',
      'heal_scan_aborted',
      'heal_scan_gave_up',
    ]);
  });
});

const H1 = '1'.repeat(64);
const H2 = '2'.repeat(64);
const contextsOf = (fn: ReturnType<typeof vi.fn>) =>
  fn.mock.calls.map(([e]) => (e as { context?: object }).context ?? {});
const messages = () => logEvent.mock.calls.map(([e]) => (e as { message: string }).message);

function expectAllowlisted(): void {
  for (const ctx of [...contextsOf(logEvent), ...contextsOf(reportError)]) {
    for (const key of Object.keys(ctx)) expect(ALLOWED_CONTEXT_KEYS.has(key)).toBe(true);
  }
}

const behind = (over: object = {}) => ({
  familyId: 'fam-1',
  source: 'merge' as const,
  action: 'merged' as const,
  basis: 'baseline' as const,
  writerVersion: '1.7.0',
  staleFile: {
    driveBehind: true,
    holdsTarget: true,
    cause: 'stale_write' as const,
    eventId: 'none|00000000aaaaaaaa',
    missing: 1,
    hadFloor: true,
    hadStamp: true,
    ...over,
  },
});

describe('the merge outcome (R2.10)', () => {
  it('drive_behind_detected once per event: warn for a stale write, info for a race', () => {
    repair.onOutcome(behind());
    repair.onOutcome(behind());
    repair.onOutcome(behind({ cause: 'overwrite_race', eventId: 'none|race' }));
    const detected = logEvent.mock.calls
      .map(([e]) => e as { level: string; message: string; context: Record<string, unknown> })
      .filter((e) => e.message === 'drive_behind_detected');
    expect(detected.map((e) => e.level)).toEqual(['warn', 'info']);
    expect(detected[0]!.context).toMatchObject({
      kind: 'stale_write',
      stage: 'baseline:merged',
      detail: 'floor=yes,stamp=yes,target=held,writer=1.7.0',
      count: 1,
      family_id: 'fam-1',
    });
    expectAllowlisted();
  });

  it('a raise is counted (debug); a floor I/O failure is reported, never silent', () => {
    repair.onOutcome(
      behind({
        driveBehind: false,
        cause: undefined,
        floorRaised: 'raised',
        floorIoFailed: 'write',
        floorErrorCode: 'QuotaExceededError',
      })
    );
    expect(messages()).toContain('floor_raised');
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'floor_io_failed',
        severity: 'warning',
        context: expect.objectContaining({ stage: 'write', error_code: 'QuotaExceededError' }),
      })
    );
    expectAllowlisted();
  });

  it('the target not held goes to the restore seam, single-flight per family', async () => {
    let release!: () => void;
    const handler = vi.fn((_e: unknown) => new Promise<void>((r) => (release = r)));
    repair.setTargetNotHeldHandler(handler);
    repair.onOutcome(behind({ holdsTarget: false }));
    repair.onOutcome(behind({ holdsTarget: false, eventId: 'none|second' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0]![0]).toMatchObject({ familyId: 'fam-1', cause: 'stale_write' });
    release();
    await new Promise((r) => setTimeout(r, 0));
    repair.onOutcome(behind({ holdsTarget: false, eventId: 'none|third' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('without WP3 the seam says restore_unavailable, once per event', async () => {
    repair.onOutcome(behind({ holdsTarget: false }));
    await new Promise((r) => setTimeout(r, 0));
    repair.onOutcome(behind({ holdsTarget: false }));
    await new Promise((r) => setTimeout(r, 0));
    expect(messages().filter((x) => x === 'restore_unavailable')).toHaveLength(1);
    expectAllowlisted();
  });

  it('the restore is handed the target heads the merged document lacks (R3.14)', async () => {
    const handler = vi.fn();
    repair.setTargetNotHeldHandler(handler);
    repair.onOutcome(behind({ holdsTarget: false, target: [H1] }));
    await new Promise((r) => setTimeout(r, 0));
    expect(handler.mock.calls[0]![0]).toMatchObject({ target: [H1], missing: 1 });
  });

  it('a cache open resumes a stored restore (R3.15), under the same single flight', async () => {
    const tick = () => new Promise((r) => setTimeout(r, 0));
    let release!: () => void;
    const handler = vi.fn((_e: unknown) => new Promise<void>((r) => (release = r)));
    const resume = vi.fn();
    repair.setTargetNotHeldHandler(handler, resume);
    const open = { familyId: 'fam-1', source: 'cache-open' } as never;
    repair.onOutcome(behind({ holdsTarget: false }));
    repair.onOutcome(open);
    await tick();
    expect(resume).not.toHaveBeenCalled(); // a restore is already running for this family
    release();
    await tick();
    repair.onOutcome(open);
    await tick();
    expect(resume).toHaveBeenCalledWith('fam-1');
    repair.onOutcome({ ...behind(), source: 'merge' }); // only a cache open resumes
    await tick();
    expect(resume).toHaveBeenCalledTimes(1);
    repair.setTargetNotHeldHandler(null); // the default handler has no resume
    repair.onOutcome(open);
    await tick();
    expect(resume).toHaveBeenCalledTimes(1);
  });

  // L3 (second review, 2026-12-12): a deferred restore stored `notBefore` and nothing woke it.
  describe('the deferred restore resumes on its own (L3)', () => {
    const MIN = 60_000;

    afterEach(() => {
      vi.useRealTimers();
    });

    it('resumes at its notBefore, one timer per family (a later deferral replaces it)', async () => {
      vi.useFakeTimers();
      const resume = vi.fn();
      repair.setTargetNotHeldHandler(vi.fn(), resume);
      repair.scheduleRestoreResume('fam-1', Date.now() + 5 * MIN);
      repair.scheduleRestoreResume('fam-1', Date.now() + 6 * MIN);

      await vi.advanceTimersByTimeAsync(5 * MIN + 2_000);
      expect(resume).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(MIN);
      expect(resume).toHaveBeenCalledTimes(1);
      expect(resume).toHaveBeenCalledWith('fam-1');
      expect(m.tokenCallbacks).toHaveLength(0); // nothing waits: the token hook is released
    });

    it('a family change or sign-out cancels it, and it is inert with the flag off', async () => {
      vi.useFakeTimers();
      const resume = vi.fn();
      repair.setTargetNotHeldHandler(vi.fn(), resume);
      repair.scheduleRestoreResume('fam-1', Date.now() + MIN);
      repair.cancelRestoreResumes();
      expect(m.tokenCallbacks).toHaveLength(0);
      m.flag = false;
      repair.scheduleRestoreResume('fam-1', Date.now() + MIN);

      await vi.advanceTimersByTimeAsync(120 * MIN);
      expect(resume).not.toHaveBeenCalled();
    });

    it('a token acquired while it waits resumes it early, once, under the single flight', async () => {
      vi.useFakeTimers();
      const resume = vi.fn();
      repair.setTargetNotHeldHandler(vi.fn(), resume);
      repair.scheduleRestoreResume('fam-1', Date.now() + 30 * MIN);

      expect(m.tokenCallbacks).toHaveLength(1); // the existing reconnect hook, no new listener
      m.tokenCallbacks.forEach((cb) => cb());
      await vi.advanceTimersByTimeAsync(0);
      expect(resume).toHaveBeenCalledWith('fam-1', { early: true });

      await vi.advanceTimersByTimeAsync(31 * MIN); // the timer was spent with it
      expect(resume).toHaveBeenCalledTimes(1);
      expect(m.tokenCallbacks).toHaveLength(0);
    });
  });

  it('a resume that throws is reported as a warning, never silent', async () => {
    repair.setTargetNotHeldHandler(vi.fn(), () => {
      throw new Error('resume broke');
    });
    repair.onOutcome({ familyId: 'fam-1', source: 'cache-open' } as never);
    await new Promise((r) => setTimeout(r, 0));
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'restore_resume_failed', severity: 'warning' })
    );
    expectAllowlisted();
  });
});

describe('the write terminus and the repair notice (R2.9, R6.24 seam)', () => {
  const write = { familyId: 'fam-1', heads: [H1], lineage: null, contentId: 'md5:a' };
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('a republish over a stale write completes one repair; a race shows nothing (R7)', async () => {
    const notices: unknown[] = [];
    repair.setRepairNoticeSink((n) => notices.push(n));
    m.noteConfirmedWrite.mockResolvedValue({ outcome: 'raised' });
    repair.onOutcome(behind());
    repair.noteConfirmedWrite(write);
    await settle();
    expect(m.noteConfirmedWrite).toHaveBeenCalledWith({
      familyId: 'fam-1',
      heads: [H1],
      lineage: 'none',
      contentId: 'md5:a',
    });
    expect(messages()).toContain('republished_over_stale_write');
    expect(notices).toEqual([
      { kind: 'republish', familyId: 'fam-1', eventId: 'none|00000000aaaaaaaa' },
    ]);

    repair.onOutcome(behind({ cause: 'overwrite_race', eventId: 'none|race' }));
    repair.noteConfirmedWrite(write);
    await settle();
    expect(messages()).toContain('drive_behind_republished');
    expect(notices).toHaveLength(1);
    expectAllowlisted();
  });

  it('a heal that wrote is a repair notice keyed on its event id', () => {
    const notices: unknown[] = [];
    repair.setRepairNoticeSink((n) => notices.push(n));
    noteHealReport('fam-1', { ...empty(), wrote: true, eventId: 'd-1' });
    expect(notices).toEqual([{ kind: 'heal', familyId: 'fam-1', eventId: 'd-1' }]);
  });

  it('F1: while a restore owns the event, the republish after the merge shows no complete notice', async () => {
    const notices: unknown[] = [];
    repair.setRepairNoticeSink((n) => notices.push(n));
    let release!: () => void;
    repair.setTargetNotHeldHandler(() => new Promise<void>((r) => (release = r)));
    m.noteConfirmedWrite.mockResolvedValue({ outcome: 'raised' });
    repair.onOutcome(behind({ holdsTarget: false, target: [H1] }));
    repair.noteConfirmedWrite(write); // the ordinary dirty save after the merge lands first
    await settle();
    expect(messages()).toContain('republished_over_stale_write'); // still logged
    expect(notices).toEqual([]); // the restore announces this event, complete or partial
    release();
    await settle();
  });

  it('F1: with no restore possible (flag off) the republish over a stale write still notices', async () => {
    m.flag = false;
    const notices: unknown[] = [];
    repair.setRepairNoticeSink((n) => notices.push(n));
    repair.setTargetNotHeldHandler(vi.fn());
    m.noteConfirmedWrite.mockResolvedValue({ outcome: 'raised' });
    repair.onOutcome(behind({ holdsTarget: false, target: [H1] }));
    repair.noteConfirmedWrite(write);
    await settle();
    expect(notices).toEqual([
      { kind: 'republish', familyId: 'fam-1', eventId: 'none|00000000aaaaaaaa' },
    ]);
  });

  it('B3: a heal and the republish of one stale write yield one notice, under the floor event id', async () => {
    const notices: unknown[] = [];
    repair.setRepairNoticeSink((n) => notices.push(n));
    m.noteConfirmedWrite.mockResolvedValue({ outcome: 'raised' });
    repair.onOutcome({ ...behind(), heal: { ...empty(), wrote: true, eventId: 'd-1' } });
    expect(notices).toEqual([]); // the republish will close this incident
    repair.noteConfirmedWrite(write);
    await settle();
    expect(notices).toEqual([
      { kind: 'republish', familyId: 'fam-1', eventId: 'none|00000000aaaaaaaa' },
    ]);
  });

  it('B3: a heal on a merge behind for no repair cause is one heal notice under the floor event id', () => {
    const notices: unknown[] = [];
    repair.setRepairNoticeSink((n) => notices.push(n));
    repair.onOutcome({
      ...behind({ cause: 'no_evidence' }),
      heal: { ...empty(), wrote: true, eventId: 'd-1' },
    });
    expect(notices).toEqual([
      { kind: 'heal', familyId: 'fam-1', eventId: 'none|00000000aaaaaaaa' },
    ]);
  });

  it('B3: a heal on a merge whose target a restore must bring back leaves the notice to the restore', async () => {
    const notices: unknown[] = [];
    repair.setRepairNoticeSink((n) => notices.push(n));
    repair.setTargetNotHeldHandler(vi.fn());
    repair.onOutcome({
      ...behind({ holdsTarget: false, target: [H1] }),
      heal: { ...empty(), wrote: true, eventId: 'd-1' },
    });
    await settle();
    expect(notices).toEqual([]);
  });

  it('B3: a failed heal on that merge is one partial notice under the same event id', () => {
    const notices: unknown[] = [];
    repair.setRepairNoticeSink((n) => notices.push(n));
    repair.onOutcome({
      ...behind(),
      heal: {
        ...empty(),
        wrote: true,
        eventId: 'd-1',
        failed: [
          { map: 'settings', errorCode: 'RangeError', displacementId: 'd-2' },
          { map: 'assets.loan', errorCode: 'RangeError', displacementId: 'd-3' },
        ],
      },
    });
    expect(notices).toEqual([
      { kind: 'heal', outcome: 'partial', familyId: 'fam-1', eventId: 'none|00000000aaaaaaaa' },
    ]);
  });

  it('never throws into the save: a rejected raise is reported', async () => {
    m.noteConfirmedWrite.mockRejectedValue(new Error('worker gone'));
    expect(() => repair.noteConfirmedWrite(write)).not.toThrow();
    await settle();
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'floor_io_failed', severity: 'warning' })
    );
  });

  it('an unknown lineage or no heads raises nothing, and says why', () => {
    repair.noteConfirmedWrite({ ...write, lineage: undefined });
    expect(m.noteConfirmedWrite).not.toHaveBeenCalled();
    expect(contextsOf(logEvent)).toContainEqual(
      expect.objectContaining({ action: 'floor_raise_skipped', detail: 'no-lineage' })
    );
  });
});

describe('the release flag (stamp gated both ways)', () => {
  const envelope = { encryptedPayload: 'p' } as never;

  it('off: no stamp written, and only the content id reaches the merge', () => {
    m.flag = false;
    m.driveMetaForPayload.mockReturnValue({
      stamp: { lineage: 'none', heads: [H1] },
      contentId: 'md5:a',
    });
    expect(repair.writeStampFor([H1], null)).toBeNull();
    expect(repair.driveMetaFor(envelope)).toEqual({ contentId: 'md5:a' });
  });

  it('on: the stamp is the exported lineage and heads; an unknown lineage is no stamp', () => {
    m.driveMetaForPayload.mockReturnValue({ stamp: 'unparseable', contentId: 'md5:a' });
    expect(repair.writeStampFor([H1], { id: 'L', seq: 2 } as never)).toEqual({
      lineage: 'L:2',
      heads: [H1],
    });
    expect(repair.writeStampFor([H1], undefined)).toBeNull();
    expect(repair.driveMetaFor(envelope)).toEqual({ stamp: 'unparseable', contentId: 'md5:a' });
  });
});

describe('driveHoldsDevice (R2.11)', () => {
  const snap = (over: Partial<DriveFloorSnapshot> = {}): DriveFloorSnapshot => ({
    state: 'ok',
    familyId: 'fam-1',
    facts: { lineage: 'none', heads: [H1], marker: 'md5:a' },
    localHeads: [H1],
    localLineage: 'none',
    ...over,
  });

  it.each([
    ['marker equal, heads equal', snap(), { contentId: 'md5:a' }, true, 'drive_holds'],
    ['marker different', snap(), { contentId: 'md5:b' }, false, 'drive_changed'],
    ['marker missing on Drive', snap(), { contentId: null }, false, 'unreachable'],
    [
      'no marker recorded',
      snap({ facts: { lineage: 'none', heads: [H1], marker: null } }),
      { contentId: 'md5:a' },
      false,
      'not_recorded',
    ],
    ['provider with no marker: the heads half alone', snap(), 'no-marker', true, 'drive_holds'],
    [
      'provider with no marker, local ahead',
      snap({ localHeads: [H2] }),
      'no-marker',
      false,
      'local_ahead',
    ],
    ['no floor recorded', snap({ facts: null }), { contentId: 'md5:a' }, false, 'not_recorded'],
    [
      'another lineage',
      snap({ localLineage: 'L:1' }),
      { contentId: 'md5:a' },
      false,
      'local_ahead',
    ],
    ['Drive unreachable', snap(), 'unreachable', false, 'unreachable'],
    [
      'the record unreadable',
      snap({ state: 'unreadable', facts: null }),
      { contentId: 'md5:a' },
      false,
      'floor_unreadable',
    ],
    [
      'no live document',
      snap({ state: 'no-document', facts: null }),
      'no-marker',
      false,
      'no_document',
    ],
  ] as const)('%s', (_n, snapshot, marker, holds, reason) => {
    expect(repair.decideHoldsDevice({ snapshot, marker })).toEqual({ holds, reason });
  });

  it('a keep while Drive is known behind says so', () => {
    expect(
      repair.decideHoldsDevice({
        snapshot: snap(),
        marker: { contentId: 'md5:b' },
        driveBehind: true,
      })
    ).toEqual({ holds: false, reason: 'drive_behind' });
  });

  it('asks Drive only when the heads half passes, and keeps on every unknown', async () => {
    const getRemoteMarker = vi.fn(async () => ({ contentId: 'md5:a' }));
    m.provider = { getRemoteMarker };
    m.readDriveFloor.mockResolvedValue(snap({ localHeads: [H2] }));
    expect(await repair.driveHoldsDevice()).toEqual({ holds: false, reason: 'local_ahead' });
    expect(getRemoteMarker).not.toHaveBeenCalled();

    m.readDriveFloor.mockResolvedValue(snap());
    expect(await repair.driveHoldsDevice()).toEqual({ holds: true, reason: 'drive_holds' });

    getRemoteMarker.mockRejectedValueOnce(new Error('offline'));
    expect(await repair.driveHoldsDevice()).toEqual({ holds: false, reason: 'unreachable' });

    m.readDriveFloor.mockRejectedValue(new Error('worker wedged'));
    expect(await repair.driveHoldsDevice()).toEqual({ holds: false, reason: 'floor_unreadable' });
    expect(contextsOf(logEvent)).toContainEqual(
      expect.objectContaining({ action: 'keep_local_copy', detail: 'floor_unreadable' })
    );
    expectAllowlisted();
  });

  it('a provider with no remote marker answers from the heads alone', async () => {
    m.provider = {};
    m.readDriveFloor.mockResolvedValue(snap());
    expect(await repair.driveHoldsDevice()).toEqual({ holds: true, reason: 'drive_holds' });
  });

  it('install registers the one listener, once', () => {
    repair.installStaleFileRepair();
    repair.installStaleFileRepair();
    expect(m.setMergeOutcomeListener).toHaveBeenCalledTimes(1);
  });
});
