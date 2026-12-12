/**
 * Restore points (stale-file protection R3.13 to R3.15, plan 2026-12-11 WP3), asserted on data:
 *  - the pin and prune decisions as pure tables, plus a randomized check that the prune can
 *    never name the head, the revision just pinned, or anything newer than a kept pin;
 *  - the pin routine against an emulated revision list (throttle, lag retry, 403/404 logged as
 *    `restore_points_unavailable`, never thrown);
 *  - the restore loop against an emulated provider and the real floor-row sub-record decision
 *    (`updateFloorSubRecord`) standing in for the worker's row: newest first, stops when held,
 *    exhausts as partial, payload only, bounded, once per event id, resumes after a reload,
 *    inert with the flag off, and a Drive error mid-restore leaves what was merged in place.
 * Every context key is checked against the allowlist.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ALLOWED_CONTEXT_KEYS } from '@/utils/diagnosticContext';
import { updateFloorSubRecord } from '@/services/automerge/worker/driveFloor';
import { DriveApiError, DriveFileNotFoundError } from '@/services/google/driveService';
import type { BeanpodFileV4 } from '@/types/syncFileV4';
import type { RevisionInfo, RevisionStore } from '../storageProvider';
import type { TargetNotHeldEvent } from '../staleFileRepair';

const m = vi.hoisted(() => ({
  flag: true,
  logEvent: vi.fn(),
  reportError: vi.fn(),
  noticeRepair: vi.fn(),
  setTargetNotHeldHandler: vi.fn(),
  scheduleRestoreResume: vi.fn(),
  floorRecord: vi.fn(),
  documentHoldsHeads: vi.fn(),
  mergeRemoteEnvelope: vi.fn(),
  mergeEnvelopes: vi.fn(),
  provider: null as unknown,
  providerFamilyId: null as string | null,
  saveNowDetailed: vi.fn(),
  order: [] as string[],
}));
vi.mock('@/config/flags', async (orig) => ({
  ...(await orig<typeof import('@/config/flags')>()),
  isFlagEnabled: (id: string) => (id === 'driveRestorePoints' ? m.flag : false),
}));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: (e: unknown) => m.logEvent(e) }));
vi.mock('@/utils/errorReporter', () => ({ reportError: (e: unknown) => m.reportError(e) }));
vi.mock('../staleFileRepair', () => ({
  noticeRepair: (n: unknown) => {
    m.order.push('notice');
    m.noticeRepair(n);
  },
  setTargetNotHeldHandler: (...a: unknown[]) => m.setTargetNotHeldHandler(...a),
  scheduleRestoreResume: (...a: unknown[]) => m.scheduleRestoreResume(...a),
}));
vi.mock('@/services/automerge/worker/docClient', () => ({
  floorRecord: (r: unknown) => m.floorRecord(r),
  documentHoldsHeads: (h: unknown) => m.documentHoldsHeads(h),
  mergeRemoteEnvelope: (...a: unknown[]) => m.mergeRemoteEnvelope(...a),
}));
vi.mock('../syncService', () => ({
  getProvider: () => m.provider,
  getProviderFamilyId: () => m.providerFamilyId,
  saveNowDetailed: () => m.saveNowDetailed(),
}));
vi.mock('../envelopeMerge', async (orig) => ({
  ...(await orig<typeof import('../envelopeMerge')>()),
  mergeEnvelopes: (...a: unknown[]) => m.mergeEnvelopes(...a),
}));

const rp = await import('../restorePoints');
const { ENVELOPE_KEY_DICTS } = await import('../envelopeMerge');
type RestoreEnv = import('../restorePoints').RestoreEnv;
type RecordIo = import('../restorePoints').RecordIo;

const FAM = 'fam-test-1';
const T1 = 'a'.repeat(64);
const HOUR = 60 * 60 * 1000;
const NOW = Date.parse('2026-12-01T12:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString();
const MB = 1024 * 1024;

beforeEach(() => {
  vi.clearAllMocks();
  m.flag = true;
  m.provider = null;
  m.providerFamilyId = null;
  m.order = [];
  rp.resetRestorePointsForTests();
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

const rev = (id: string, over: Partial<RevisionInfo> = {}): RevisionInfo => ({
  id,
  modifiedTime: iso(NOW - 48 * HOUR),
  keepForever: false,
  size: 1000,
  ...over,
});

const logged = () =>
  m.logEvent.mock.calls.map(
    ([e]) => e as { level: string; message: string; context: Record<string, unknown> }
  );
const messages = () => logged().map((e) => e.message);
const reported = () =>
  m.reportError.mock.calls.map(
    ([e]) => e as { severity: string; message: string; context: Record<string, unknown> }
  );

function expectAllowlisted(): void {
  for (const e of [...logged(), ...reported()]) {
    for (const k of Object.keys(e.context ?? {})) {
      expect(ALLOWED_CONTEXT_KEYS.has(k), `context key ${k}`).toBe(true);
    }
  }
}

/** The worker's floor-row sub-records, emulated with the real decision over one stored row. */
function rowRecords(opts: { fail?: 'io-failed' | 'no-family' } = {}) {
  const state = { payload: null as string | null, reads: 0 };
  const failed = () => ({ ok: false as const, reason: opts.fail!, errorCode: 'InvalidStateError' });
  const io: RecordIo = {
    read: async (_familyId, key) => {
      state.reads++;
      if (opts.fail) return failed();
      return { ok: true, value: updateFloorSubRecord(state.payload, key).value, written: false };
    },
    write: async (_familyId, key, next, expectedJson) => {
      if (opts.fail) return failed();
      const step = updateFloorSubRecord(state.payload, key, { next, expectedJson });
      if (step.payload !== null) state.payload = step.payload;
      return { ok: true, value: step.value, written: step.written };
    },
  };
  const repair = () => rp.decodeRepairRecord(updateFloorSubRecord(state.payload, 'repair').value);
  return { io, state, repair };
}

interface FakeRevision extends RevisionInfo {
  text?: string | null;
  readError?: unknown;
}

function envelopeText(id: string, over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: '4.0',
    familyId: FAM,
    familyName: 'Test Family',
    keyId: 'k1',
    wrappedKeys: {},
    passkeyWrappedKeys: {},
    inviteKeys: {},
    encryptedPayload: `payload-${id}`,
    ...over,
  });
}

/** Revisions r1..rN, oldest first, each a readable envelope. */
function revisions(n: number, over: (i: number) => Partial<FakeRevision> = () => ({})) {
  return Array.from({ length: n }, (_, k) => {
    const id = `r${k + 1}`;
    return { ...rev(id), text: envelopeText(id), ...over(k + 1) } as FakeRevision;
  });
}

function fakeStore(
  revs: FakeRevision[],
  opts: { head?: string | null; headError?: unknown; listError?: unknown } = {}
) {
  const calls = {
    list: 0,
    read: [] as string[],
    pin: [] as string[],
    delete: [] as string[],
    head: 0,
  };
  const pinErrors: unknown[] = [];
  const deleteErrors = new Map<string, unknown>();
  const store: RevisionStore = {
    list: async () => {
      calls.list++;
      if (opts.listError) throw opts.listError;
      return revs.map(({ id, modifiedTime, keepForever, size }) => ({
        id,
        modifiedTime,
        keepForever,
        size,
      }));
    },
    read: async (id) => {
      calls.read.push(id);
      const r = revs.find((x) => x.id === id);
      if (r?.readError) throw r.readError;
      return r?.text ?? null;
    },
    pin: async (id) => {
      calls.pin.push(id);
      if (pinErrors.length) throw pinErrors.shift();
    },
    delete: async (id) => {
      calls.delete.push(id);
      if (deleteErrors.has(id)) throw deleteErrors.get(id);
    },
    headRevisionId: async () => {
      calls.head++;
      if (opts.headError) throw opts.headError;
      return opts.head === undefined ? (revs[revs.length - 1]?.id ?? null) : opts.head;
    },
  };
  return { store, calls, pinErrors, deleteErrors };
}

/** A restore environment whose document holds the target once `holdsAfter` is merged. */
function restoreEnv(
  store: RevisionStore,
  opts: {
    holdsAfter?: string | null;
    heldAtStart?: boolean;
    clock?: { t: number };
    stillCurrent?: () => boolean;
    mergeError?: (env: BeanpodFileV4) => unknown;
    holdsError?: unknown;
    save?: () => Promise<boolean>;
  } = {}
) {
  const merged: BeanpodFileV4[] = [];
  let held = opts.heldAtStart === true;
  const clock = opts.clock ?? { t: NOW };
  const save = vi.fn(
    opts.save ??
      (async () => {
        m.order.push('save');
        return true;
      })
  );
  const env: RestoreEnv = {
    store,
    now: () => clock.t,
    stillCurrent: opts.stillCurrent ?? (() => true),
    merge: async (e) => {
      const err = opts.mergeError?.(e);
      if (err) throw err;
      merged.push(e);
      if (opts.holdsAfter && e.encryptedPayload === `payload-${opts.holdsAfter}`) held = true;
    },
    holds: async () => {
      if (opts.holdsError) throw opts.holdsError;
      return held;
    },
    save,
  };
  return { env, merged, save, clock };
}

const event = (over: Partial<TargetNotHeldEvent> = {}): TargetNotHeldEvent => ({
  familyId: FAM,
  eventId: 'none|00000000deadbeef',
  cause: 'stale_write',
  missing: 1,
  target: [T1],
  ...over,
});

const deps = (records: RecordIo, env: RestoreEnv | { unavailable: 'no-restore-points' }) => ({
  records,
  resolve: vi.fn(async () => env),
});

const ids = (merged: BeanpodFileV4[]) => merged.map((e) => e.encryptedPayload.slice(8));

// ─── The pin decision ─────────────────────────────────────────────────────────

describe('decidePin (R3.13)', () => {
  const pinnedAt = (h: number, id = 'p') =>
    rev(id, { keepForever: true, modifiedTime: iso(NOW - h * HOUR) });

  it.each([
    ['no id on the ack pins nothing', [pinnedAt(48)], null, { kind: 'no-revision-id' }],
    ['no id (undefined) pins nothing', [], undefined, { kind: 'no-revision-id' }],
    ['no pin yet: this save', [rev('r1')], 'r-mine', { kind: 'pin', revisionId: 'r-mine' }],
    [
      'the newest pin is 2 h old',
      [pinnedAt(30, 'a'), pinnedAt(2, 'b')],
      'r-mine',
      { kind: 'pinned-recently' },
    ],
    ['the newest pin is 25 h old', [pinnedAt(25)], 'r-mine', { kind: 'pin', revisionId: 'r-mine' }],
    [
      'an unreadable pin time does not block',
      [rev('p', { keepForever: true, modifiedTime: null })],
      'r-mine',
      { kind: 'pin', revisionId: 'r-mine' },
    ],
    [
      'a foreign stale write as head is never pinned: only this save’s own revision',
      [rev('r1'), rev('r-foreign', { modifiedTime: iso(NOW) })],
      'r-mine',
      { kind: 'pin', revisionId: 'r-mine' },
    ],
  ] as const)('%s', (_name, revisionsIn, ackRevisionId, expected) => {
    expect(rp.decidePin({ revisions: revisionsIn, ackRevisionId, nowMs: NOW })).toEqual(expected);
  });
});

// ─── The prune decision ───────────────────────────────────────────────────────

describe('decidePrune (R3.13): never the head, never newer than the newest kept pin', () => {
  /** `n` pins p1..pN, oldest first, each followed by an unpinned revision. */
  const pinned = (n: number) =>
    Array.from({ length: n }, (_, k) => [
      rev(`p${k + 1}`, { keepForever: true }),
      rev(`u${k + 1}`),
    ]).flat();

  it.each([
    ['no fresh head read deletes nothing', pinned(45), 'p45', null, []],
    ['40 pins (the new one included) delete nothing', pinned(40), 'p40', 'p40', []],
    ['39 listed + a lagging new pin = 40: nothing', pinned(39), 'p-new', 'p-new', []],
    ['fewer than 40 deletes nothing', pinned(12), 'p12', 'u12', []],
    ['41 pins delete the oldest one', pinned(41), 'p41', 'u41', ['p1']],
    ['45 pins delete the oldest five', pinned(45), 'p45', 'u45', ['p1', 'p2', 'p3', 'p4', 'p5']],
    ['40 listed + a lagging new pin: the oldest goes', pinned(40), 'p-new', 'p-new', ['p1']],
  ] as const)('%s', (_name, revisionsIn, justPinned, head, expected) => {
    expect(rp.decidePrune({ revisions: revisionsIn, justPinned, headRevisionId: head })).toEqual(
      expected
    );
  });

  it('the head is never deleted, even when it is an old pin', () => {
    const list = pinned(41);
    expect(rp.decidePrune({ revisions: list, justPinned: 'p41', headRevisionId: 'p1' })).toEqual(
      []
    );
  });

  it('a pin listed after the newest kept pin is never a candidate', () => {
    // A just-pinned revision older than another listed pin (the list moved under us): the
    // listed newer pin is kept, and nothing at or after the oldest kept pin is touched.
    const list = [...pinned(41)];
    const out = rp.decidePrune({
      revisions: list,
      justPinned: 'u3',
      headRevisionId: 'u41',
      keep: 40,
    });
    const at = new Map(list.map((r, i) => [r.id, i]));
    const keptPins = list
      .filter((r) => r.keepForever || r.id === 'u3')
      .map((r) => r.id)
      .slice(-40);
    const oldestKept = Math.min(...keptPins.map((id) => at.get(id)!));
    for (const id of out) expect(at.get(id)!).toBeLessThan(oldestKept);
    expect(out).not.toContain('u3');
  });

  it('randomized: never the head, the list’s newest, the new pin, or anything not older than every kept pin', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let round = 0; round < 600; round++) {
      const n = 1 + Math.floor(rnd() * 30);
      const list = Array.from({ length: n }, (_, k) => rev(`x${k}`, { keepForever: rnd() < 0.6 }));
      const keep = 1 + Math.floor(rnd() * 6);
      const justPinned = rnd() < 0.5 ? list[n - 1]!.id : `new${round}`;
      const head = rnd() < 0.1 ? null : list[Math.floor(rnd() * n)]!.id;
      const out = rp.decidePrune({ revisions: list, justPinned, headRevisionId: head, keep });
      const at = new Map(list.map((r, i) => [r.id, i]));
      const pins = list.filter((r) => r.keepForever || r.id === justPinned).map((r) => r.id);
      if (!at.has(justPinned)) pins.push(justPinned);
      const kept = pins.slice(-keep);
      const oldestKeptAt = Math.min(...kept.map((id) => at.get(id) ?? Infinity));
      if (head === null) expect(out).toEqual([]);
      for (const id of out) {
        expect(id).not.toBe(head);
        expect(id).not.toBe(justPinned);
        expect(id).not.toBe(list[n - 1]!.id);
        expect(at.get(id)).toBeLessThan(oldestKeptAt);
        expect(list[at.get(id)!]!.keepForever).toBe(true);
      }
      // Never prunes below `keep` pins.
      expect(pins.length - out.length).toBeGreaterThanOrEqual(Math.min(keep, pins.length));
    }
  });
});

// ─── The pin routine ─────────────────────────────────────────────────────────

describe('pinAfterSave (R3.13)', () => {
  const pinEnv = (store: RevisionStore, records: RecordIo) => ({
    store,
    records,
    now: () => NOW,
    wait: vi.fn(async () => {}),
  });
  const throttle = (records: RecordIo) => records.read(FAM, 'pin');

  it('pins this save’s revision, moves the throttle, and counts the success', async () => {
    const { store, calls } = fakeStore([rev('r1'), rev('r2')]);
    const rec = rowRecords();
    await rp.pinAfterSave(pinEnv(store, rec.io), FAM, 'r2');
    expect(calls.pin).toEqual(['r2']);
    expect(calls.delete).toEqual([]);
    expect(await throttle(rec.io)).toMatchObject({ ok: true, value: { checkedAt: NOW } });
    expect(messages()).toContain('restore_point_pinned');
    expectAllowlisted();
  });

  it('within 24 hours of the last check: no revision call at all', async () => {
    const { store, calls } = fakeStore([rev('r1')]);
    const rec = rowRecords();
    await rec.io.write(FAM, 'pin', { checkedAt: NOW - 2 * HOUR }, null);
    await rp.pinAfterSave(pinEnv(store, rec.io), FAM, 'r1');
    expect(calls).toMatchObject({ list: 0, pin: [] });
  });

  it('a pin from another device in the last 24 hours: nothing pinned, the throttle moves', async () => {
    const { store, calls } = fakeStore([
      rev('r1', { keepForever: true, modifiedTime: iso(NOW - HOUR) }),
      rev('r2'),
    ]);
    const rec = rowRecords();
    await rp.pinAfterSave(pinEnv(store, rec.io), FAM, 'r2');
    expect(calls.pin).toEqual([]);
    expect(await throttle(rec.io)).toMatchObject({ ok: true, value: { checkedAt: NOW } });
  });

  it('no id on the ack: no list, no pin, no throttle', async () => {
    const { store, calls } = fakeStore([rev('r1')]);
    const rec = rowRecords();
    await rp.pinAfterSave(pinEnv(store, rec.io), FAM, null);
    expect(calls).toMatchObject({ list: 0, pin: [] });
    expect(rec.state.payload).toBeNull();
  });

  it('a 403 on the revision list is restore_points_unavailable (once), never thrown', async () => {
    const refused = new DriveFileNotFoundError('forbidden', 403, 'insufficientFilePermissions');
    const { store } = fakeStore([], { listError: refused });
    const rec = rowRecords();
    await expect(rp.pinAfterSave(pinEnv(store, rec.io), FAM, 'r1')).resolves.toBeUndefined();
    await rp.pinAfterSave(pinEnv(store, rec.io), FAM, 'r1');
    expect(messages().filter((x) => x === 'restore_points_unavailable')).toHaveLength(1);
    expect(logged().find((e) => e.message === 'restore_point_pin_failed')!.context).toMatchObject({
      stage: 'list',
      http_status: 403,
      error_code: 'insufficientFilePermissions',
    });
    expect(rec.state.payload).toBeNull(); // the next save asks again
    expectAllowlisted();
  });

  it('a revision not yet addressable (404) is pinned on one late retry', async () => {
    const { store, calls, pinErrors } = fakeStore([rev('r1')]);
    pinErrors.push(new DriveFileNotFoundError('not found', 404));
    const env = pinEnv(store, rowRecords().io);
    await rp.pinAfterSave(env, FAM, 'r1');
    expect(calls.pin).toEqual(['r1', 'r1']);
    expect(env.wait).toHaveBeenCalledWith(1500);
    expect(messages()).toContain('restore_point_pinned');
  });

  it('41 pins: the oldest is deleted after a fresh head read; never the head', async () => {
    const list = [
      ...Array.from({ length: 40 }, (_, k) => rev(`p${k + 1}`, { keepForever: true })),
      rev('r-new'),
    ];
    const { store, calls } = fakeStore(list, { head: 'r-new' });
    await rp.pinAfterSave(pinEnv(store, rowRecords().io), FAM, 'r-new');
    expect(calls.head).toBe(1);
    expect(calls.delete).toEqual(['p1']);
    expect(logged().find((e) => e.message === 'restore_points_pruned')!.context).toMatchObject({
      count: 1,
    });
    expectAllowlisted();
  });

  it('the head cannot be read: nothing is deleted', async () => {
    const list = [
      ...Array.from({ length: 41 }, (_, k) => rev(`p${k + 1}`, { keepForever: true })),
      rev('r-new'),
    ];
    const { store, calls } = fakeStore(list, { headError: new TypeError('Failed to fetch') });
    await rp.pinAfterSave(pinEnv(store, rowRecords().io), FAM, 'r-new');
    expect(calls.delete).toEqual([]);
    expect(logged().find((e) => e.message === 'restore_point_prune_failed')!.context).toMatchObject(
      { stage: 'head' }
    );
  });

  it('one failed delete is logged once and the rest still go', async () => {
    const list = [
      ...Array.from({ length: 42 }, (_, k) => rev(`p${k + 1}`, { keepForever: true })),
      rev('r-new'),
    ];
    const { store, calls, deleteErrors } = fakeStore(list, { head: 'r-new' });
    deleteErrors.set('p1', new DriveApiError('server', 503));
    await rp.pinAfterSave(pinEnv(store, rowRecords().io), FAM, 'r-new');
    expect(calls.delete).toEqual(['p1', 'p2', 'p3']);
    expect(messages().filter((x) => x === 'restore_point_prune_failed')).toHaveLength(1);
    expect(logged().find((e) => e.message === 'restore_points_pruned')!.context.count).toBe(2);
  });
});

describe('noteSavedRevision: inert with the flag off or without a revision history', () => {
  const driveLike = () => {
    const p = {
      type: 'google-drive',
      listRevisions: vi.fn(async () => [rev('r1')]),
      readRevision: vi.fn(),
      pinRevision: vi.fn(async () => {}),
      deleteRevision: vi.fn(),
      getHeadRevisionId: vi.fn(async () => 'r1'),
    };
    return p;
  };

  it('flag off: no revision call and no worker call', async () => {
    m.flag = false;
    const p = driveLike();
    rp.noteSavedRevision({ provider: p as never, familyId: FAM, headRevisionId: 'r1' });
    await new Promise((r) => setTimeout(r, 0));
    expect(p.listRevisions).not.toHaveBeenCalled();
    expect(m.floorRecord).not.toHaveBeenCalled();
  });

  it('a provider with no revision history (local file, memory): nothing', async () => {
    rp.noteSavedRevision({
      provider: { type: 'local' } as never,
      familyId: FAM,
      headRevisionId: 'r1',
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(m.floorRecord).not.toHaveBeenCalled();
  });

  it('flag on, Drive: the throttle is read from the floor row, then the pin', async () => {
    m.floorRecord.mockResolvedValue({ ok: true, value: null, written: true });
    const p = driveLike();
    rp.noteSavedRevision({ provider: p as never, familyId: FAM, headRevisionId: 'r1' });
    await vi.waitFor(() => expect(p.pinRevision).toHaveBeenCalledWith('r1'));
    expect(m.floorRecord).toHaveBeenCalledWith({ familyId: FAM, key: 'pin' });
  });
});

// ─── The restore loop ─────────────────────────────────────────────────────────

describe('runRestore (R3.14, R3.15)', () => {
  it('merges newest first and stops when the target is held', async () => {
    const { store, calls } = fakeStore(revisions(5));
    const { env, merged } = restoreEnv(store, { holdsAfter: 'r3' });
    const run = await rp.runRestore(env, FAM, [T1]);
    expect(ids(merged)).toEqual(['r5', 'r4', 'r3']);
    expect(calls.read).toEqual(['r5', 'r4', 'r3']);
    expect(run).toMatchObject({
      status: 'complete',
      reason: 'held',
      tried: 3,
      skipped: 0,
      bytes: 3000,
    });
  });

  it('exhausts the list and reports partial', async () => {
    const { store } = fakeStore(revisions(4));
    const { env, merged } = restoreEnv(store, { holdsAfter: null });
    const run = await rp.runRestore(env, FAM, [T1]);
    expect(ids(merged)).toEqual(['r4', 'r3', 'r2', 'r1']);
    expect(run).toMatchObject({ status: 'partial', reason: 'exhausted', tried: 4 });
  });

  it('already held: complete, nothing listed', async () => {
    const { store, calls } = fakeStore(revisions(3));
    const { env } = restoreEnv(store, { heldAtStart: true });
    expect(await rp.runRestore(env, FAM, [T1])).toMatchObject({
      status: 'complete',
      reason: 'already_held',
      tried: 0,
    });
    expect(calls.list).toBe(0);
  });

  it('bounded in revisions', async () => {
    const { store } = fakeStore(revisions(45));
    const { env } = restoreEnv(store);
    expect(await rp.runRestore(env, FAM, [T1])).toMatchObject({
      status: 'partial',
      reason: 'bound_count',
      tried: rp.RESTORE_BOUNDS.revisions,
    });
  });

  it('bounded in bytes, before downloading a revision that would cross the bound', async () => {
    const { store, calls } = fakeStore(revisions(5, () => ({ size: 60 * MB })));
    const { env } = restoreEnv(store);
    const run = await rp.runRestore(env, FAM, [T1]);
    expect(run).toMatchObject({
      status: 'partial',
      reason: 'bound_bytes',
      tried: 2,
      bytes: 120 * MB,
    });
    expect(calls.read).toEqual(['r5', 'r4']);
  });

  it('bounded in time', async () => {
    const clock = { t: NOW };
    const { store } = fakeStore(revisions(10));
    const base = store.read;
    store.read = async (id) => {
      clock.t += 70_000;
      return base(id);
    };
    const { env } = restoreEnv(store, { clock });
    expect(await rp.runRestore(env, FAM, [T1])).toMatchObject({
      status: 'partial',
      reason: 'bound_time',
      tried: 3,
    });
  });

  it('a bad revision is skipped, never the end: gone, other family, unreadable, another lineage', async () => {
    const revs = revisions(5, (i) =>
      i === 5
        ? { readError: new DriveFileNotFoundError('gone', 404) }
        : i === 4
          ? { text: envelopeText('r4', { familyId: 'another-family' }) }
          : i === 3
            ? { text: '{not json' }
            : {}
    );
    const lineageRefusal = Object.assign(new Error('lineage'), { name: 'PodLineageError' });
    const { store } = fakeStore(revs);
    const { env, merged } = restoreEnv(store, {
      holdsAfter: 'r1',
      mergeError: (e) => (e.encryptedPayload === 'payload-r2' ? lineageRefusal : null),
    });
    const run = await rp.runRestore(env, FAM, [T1]);
    expect(ids(merged)).toEqual(['r1']);
    expect(run).toMatchObject({
      status: 'complete',
      tried: 5,
      skipped: 4,
      errorCode: 'DriveFileNotFoundError',
      httpStatus: 404,
    });
  });

  it('a Drive error mid-restore defers and leaves what was merged in place', async () => {
    const { store } = fakeStore(
      revisions(4, (i) => (i === 3 ? { readError: new DriveApiError('backend', 503) } : {}))
    );
    const { env, merged } = restoreEnv(store);
    const run = await rp.runRestore(env, FAM, [T1]);
    expect(ids(merged)).toEqual(['r4']); // a union: nothing is undone
    expect(run).toMatchObject({
      status: 'deferred',
      reason: 'drive_unreachable',
      tried: 2,
      httpStatus: 503,
    });
  });

  it('the list: refused fails, offline defers, empty fails', async () => {
    const refused = fakeStore([], { listError: new DriveFileNotFoundError('forbidden', 403) });
    expect(await rp.runRestore(restoreEnv(refused.store).env, FAM, [T1])).toMatchObject({
      status: 'failed',
      reason: 'list_refused',
    });
    expect(messages()).toContain('restore_points_unavailable');
    const offline = fakeStore([], { listError: new TypeError('Failed to fetch') });
    expect(await rp.runRestore(restoreEnv(offline.store).env, FAM, [T1])).toMatchObject({
      status: 'deferred',
      reason: 'drive_unreachable',
    });
    expect(await rp.runRestore(restoreEnv(fakeStore([]).store).env, FAM, [T1])).toMatchObject({
      status: 'failed',
      reason: 'no_revisions',
    });
  });

  it('a family switch or an unreachable worker defers', async () => {
    let current = true;
    const { store } = fakeStore(revisions(3));
    const base = store.read;
    store.read = async (id) => {
      current = false;
      return base(id);
    };
    const switched = restoreEnv(store, { stillCurrent: () => current });
    expect(await rp.runRestore(switched.env, FAM, [T1])).toMatchObject({
      status: 'deferred',
      reason: 'family_changed',
    });
    expect(switched.merged).toEqual([]);
    const dead = restoreEnv(fakeStore(revisions(1)).store, { holdsError: new Error('worker') });
    expect(await rp.runRestore(dead.env, FAM, [T1])).toMatchObject({
      status: 'deferred',
      reason: 'worker_unavailable',
    });
  });
});

describe('payload only (Important Notes): a revision never brings key material back', () => {
  const revoked = {
    wrappedKeys: { 'member-revoked': { salt: 's', wrapped: 'w' } },
    passkeyWrappedKeys: { cred: { memberId: 'member-revoked' } },
    inviteKeys: { tok: { wrapped: 'x' } },
    recoveryKeys: { r: { wrapped: 'x' } },
    memberLinkKeys: { 'member-revoked': { wrapped: 'x' } },
    deviceApprovalKeys: { d: { wrapped: 'x' } },
    recoveryPassphrase: { salt: 's', wrapped: 'old', createdAt: '2026-01-01T00:00:00.000Z' },
    revokedKeys: {},
    writerVersion: '1.6.0',
  };

  it('the merge sees the payload and no key dict; no envelope is merged or adopted', async () => {
    const { store } = fakeStore(revisions(1, () => ({ text: envelopeText('r1', revoked) })));
    const { env, merged } = restoreEnv(store, { holdsAfter: 'r1' });
    await rp.runRestore(env, FAM, [T1]);
    expect(merged).toHaveLength(1);
    const sent = merged[0]! as unknown as Record<string, unknown>;
    const carried = new Map(Object.entries(sent));
    for (const dict of Object.keys(ENVELOPE_KEY_DICTS)) {
      const value = carried.get(dict);
      expect(value === undefined || Object.keys(value as object).length === 0, dict).toBe(true);
    }
    expect(sent.recoveryPassphrase).toBeUndefined();
    expect(sent.revokedKeys).toBeUndefined();
    expect(sent).toMatchObject({
      familyId: FAM,
      encryptedPayload: 'payload-r1',
      writerVersion: '1.6.0',
    });
    expect(m.mergeEnvelopes).not.toHaveBeenCalled();
  });

  it('the live merge is the worker merge with the payload-only flag', async () => {
    m.provider = {
      type: 'google-drive',
      listRevisions: vi.fn(),
      readRevision: vi.fn(),
      pinRevision: vi.fn(),
      deleteRevision: vi.fn(),
      getHeadRevisionId: vi.fn(),
    };
    m.providerFamilyId = FAM;
    m.saveNowDetailed.mockResolvedValue({ saved: true, outcome: 'saved' });
    m.documentHoldsHeads.mockResolvedValue(true);
    const env = await rp.liveRestoreEnv(FAM);
    if ('unavailable' in env) throw new Error('expected an environment');
    const e = JSON.parse(envelopeText('r1')) as BeanpodFileV4;
    await env.merge(e);
    expect(m.mergeRemoteEnvelope).toHaveBeenCalledWith(
      e,
      FAM,
      { kind: 'baseline', heads: null },
      { quiet: true },
      true
    );
    expect(await env.holds([T1])).toBe(true);
    expect(m.documentHoldsHeads).toHaveBeenCalledWith([T1]);
    expect(await env.save()).toBe(true);
    m.providerFamilyId = 'another-family';
    expect(env.stillCurrent()).toBe(false);
  });

  it('a provider with no revision history has no restore points', async () => {
    m.provider = { type: 'local' };
    m.providerFamilyId = FAM;
    expect(await rp.liveRestoreEnv(FAM)).toEqual({ unavailable: 'no-restore-points' });
    m.providerFamilyId = 'another-family';
    expect(await rp.liveRestoreEnv(FAM)).toEqual({ unavailable: 'no-provider' });
  });
});

// ─── The handler: record, once per event, resume, telemetry, notices ─────────

describe('restoreForEvent and resumePendingRestore', () => {
  it('complete: announced (before the save), saved, ended in the record, a warning not a page', async () => {
    const rec = rowRecords();
    const { store } = fakeStore(revisions(3));
    const { env, save } = restoreEnv(store, { holdsAfter: 'r2' });
    await rp.restoreForEvent(event(), deps(rec.io, env));
    expect(m.noticeRepair).toHaveBeenCalledWith({
      kind: 'restore',
      familyId: FAM,
      eventId: event().eventId,
    });
    expect(m.order).toEqual(['notice', 'save']);
    expect(save).toHaveBeenCalledTimes(1);
    expect(rec.repair()).toMatchObject({ ended: [event().eventId], pending: null });
    expect(logged().find((e) => e.message === 'restore_started')!.context).toMatchObject({
      stage: 'detected',
      kind: 'stale_write',
      recovery_attempt: 1,
    });
    const done = logged().find((e) => e.message === 'restore_completed')!;
    expect(done.level).toBe('warn');
    expect(done.context).toMatchObject({
      count: 2,
      revisions_skipped: 0,
      perf_doc_bytes: 2000,
      detail: 'held',
      stage: 'saved',
      family_id: FAM,
    });
    expect(typeof done.context.perf_duration_ms).toBe('number');
    expect(m.reportError).not.toHaveBeenCalled();
    expectAllowlisted();
  });

  it('partial: announced as partial, kept and saved, restore_failed pages', async () => {
    const rec = rowRecords();
    const { store } = fakeStore(revisions(2));
    const { env, save } = restoreEnv(store);
    await rp.restoreForEvent(event(), deps(rec.io, env));
    expect(m.noticeRepair).toHaveBeenCalledWith({
      kind: 'restore',
      outcome: 'partial',
      familyId: FAM,
      eventId: event().eventId,
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(reported()).toEqual([
      expect.objectContaining({
        severity: 'critical',
        message: 'restore_failed',
        context: expect.objectContaining({
          detail: 'partial',
          stage: 'saved:exhausted',
          count: 2,
        }),
      }),
    ]);
    expect(rec.repair().ended).toEqual([event().eventId]);
    expectAllowlisted();
  });

  it('failed (the list refused): announced as partial, no save, restore_failed pages', async () => {
    const rec = rowRecords();
    const { store } = fakeStore([], { listError: new DriveFileNotFoundError('forbidden', 403) });
    const { env, save } = restoreEnv(store);
    await rp.restoreForEvent(event(), deps(rec.io, env));
    expect(m.noticeRepair).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'partial' }));
    expect(save).not.toHaveBeenCalled();
    expect(reported()[0]!.context).toMatchObject({
      detail: 'list_refused',
      stage: 'no-save',
      http_status: 403,
    });
  });

  it('once per event id, including after a reload', async () => {
    const rec = rowRecords();
    const { store, calls } = fakeStore(revisions(2));
    const { env } = restoreEnv(store, { holdsAfter: 'r2' });
    const d = deps(rec.io, env);
    await rp.restoreForEvent(event(), d);
    const readsAfterFirst = rec.state.reads;
    await rp.restoreForEvent(event(), d); // this session: not even a record read
    expect(rec.state.reads).toBe(readsAfterFirst);
    rp.resetRestorePointsForTests(); // a reload: only the floor row survives
    await rp.restoreForEvent(event(), d);
    expect(calls.list).toBe(1);
    expect(m.noticeRepair).toHaveBeenCalledTimes(1);
    expect(
      logged()
        .filter((e) => e.message === 'restore_skipped')
        .map((e) => e.context.detail)
    ).toEqual(['ended']);
  });

  it('a different missing set is a new event and runs', async () => {
    const rec = rowRecords();
    const first = fakeStore(revisions(2));
    await rp.restoreForEvent(
      event(),
      deps(rec.io, restoreEnv(first.store, { holdsAfter: 'r2' }).env)
    );
    const second = fakeStore(revisions(2));
    const env = restoreEnv(second.store, { holdsAfter: 'r1' }).env;
    await rp.restoreForEvent(event({ eventId: 'none|00000000cafef00d' }), deps(rec.io, env));
    expect([first.calls.list, second.calls.list]).toEqual([1, 1]);
    expect(rec.repair().ended).toEqual([event().eventId, 'none|00000000cafef00d']);
  });

  it('resumes from the stored record after a reload, once the deferral backoff has run out', async () => {
    const rec = rowRecords();
    const offline = fakeStore(
      revisions(3, (i) => (i === 3 ? { readError: new TypeError('Failed to fetch') } : {}))
    );
    await rp.restoreForEvent(event(), deps(rec.io, restoreEnv(offline.store).env));
    expect(messages()).toContain('restore_deferred');
    expect(m.noticeRepair).not.toHaveBeenCalled(); // nothing is announced for a deferral
    // F2: the deferred attempt is given back, and the next one waits 5 minutes.
    expect(rec.repair().pending).toEqual({
      eventId: event().eventId,
      target: [T1],
      cause: 'stale_write',
      attempts: 0,
      deferrals: 1,
      notBefore: NOW + 5 * 60_000,
    });
    expect(logged().find((e) => e.message === 'restore_deferred')!.context.stage).toBe(
      'deferral=1,retry_min=5'
    );

    rp.resetRestorePointsForTests(); // the tab closed; a new session opens the cache
    vi.clearAllMocks();
    const healthy = fakeStore(revisions(3));
    const soon = restoreEnv(healthy.store, { holdsAfter: 'r2', clock: { t: NOW + 60_000 } });
    await rp.resumePendingRestore(FAM, deps(rec.io, soon.env));
    expect(healthy.calls.list).toBe(0); // still backing off: no Drive call
    expect(logged().find((e) => e.message === 'restore_skipped')!.context.detail).toBe('waiting');

    const { env } = restoreEnv(healthy.store, { holdsAfter: 'r2', clock: { t: NOW + 6 * 60_000 } });
    await rp.resumePendingRestore(FAM, deps(rec.io, env));
    expect(logged().find((e) => e.message === 'restore_started')!.context).toMatchObject({
      stage: 'resume',
      recovery_attempt: 1,
    });
    expect(m.noticeRepair).toHaveBeenCalledWith({
      kind: 'restore',
      familyId: FAM,
      eventId: event().eventId,
    });
    expect(rec.repair()).toMatchObject({ pending: null, ended: [event().eventId] });
  });

  // L3 (second review, 2026-12-12): a deferral stored `notBefore` and nothing woke the restore at
  // it, so on a device that stays open (no reload, no new detection) it could wait forever.
  it('L3: a deferral arms the resume for its notBefore, and so does a resume still backing off', async () => {
    const rec = rowRecords();
    const offline = fakeStore([], { listError: new TypeError('Failed to fetch') });
    await rp.restoreForEvent(event(), deps(rec.io, restoreEnv(offline.store).env));
    expect(m.scheduleRestoreResume).toHaveBeenCalledWith(FAM, NOW + 5 * 60_000);

    rp.resetRestorePointsForTests(); // a reload inside the backoff: the cache open resumes
    vi.clearAllMocks();
    const soon = restoreEnv(offline.store, { clock: { t: NOW + 60_000 } });
    await rp.resumePendingRestore(FAM, deps(rec.io, soon.env));
    expect(offline.calls.list).toBe(1); // still backing off: no Drive call
    expect(m.scheduleRestoreResume).toHaveBeenCalledWith(FAM, NOW + 5 * 60_000);
  });

  it('L3: an early resume (a token was acquired) starts inside the backoff', async () => {
    const rec = rowRecords();
    const offline = fakeStore([], { listError: new TypeError('Failed to fetch') });
    await rp.restoreForEvent(event(), deps(rec.io, restoreEnv(offline.store).env));

    const healthy = fakeStore(revisions(3));
    const soon = restoreEnv(healthy.store, { holdsAfter: 'r2', clock: { t: NOW + 60_000 } });
    await rp.resumePendingRestore(FAM, deps(rec.io, soon.env), { early: true });

    expect(healthy.calls.list).toBe(1);
    expect(rec.repair()).toMatchObject({ pending: null, ended: [event().eventId] });
  });

  it('nothing pending: the resume does nothing and never resolves a provider', async () => {
    const rec = rowRecords();
    const d = deps(rec.io, restoreEnv(fakeStore([]).store).env);
    await rp.resumePendingRestore(FAM, d);
    expect(d.resolve).not.toHaveBeenCalled();
  });

  it('F2: deferred runs never exhaust the event; each backs off on the shared ladder instead', async () => {
    const rec = rowRecords();
    const offline = fakeStore([], { listError: new DriveApiError('backend error', 503) });
    const clock = { t: NOW };
    const d = deps(rec.io, restoreEnv(offline.store, { clock }).env);
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) {
      await rp.restoreForEvent(event(), d);
      await rp.restoreForEvent(event(), d); // the next poll's re-detection: inside the backoff
      const pending = rec.repair().pending!;
      waits.push((pending.notBefore! - clock.t) / 60_000);
      clock.t = pending.notBefore! + 1;
    }
    expect(offline.calls.list).toBe(6); // one Drive call per backoff window, never a spin
    expect(waits).toEqual([5, 10, 20, 40, 60, 60]);
    expect(rec.repair().pending).toMatchObject({ attempts: 0, deferrals: 6 });
    expect(rec.repair().ended).toEqual([]);
    expect(reported()).toEqual([]); // never attempts_exhausted, never a page for a deferral
    expect(m.noticeRepair).not.toHaveBeenCalled();
    expectAllowlisted();
  });

  it('attempts that never reported back (a closed tab mid-restore) still end at the cap', async () => {
    const rec = rowRecords();
    const pending = { eventId: event().eventId, target: [T1], cause: 'stale_write', attempts: 3 };
    await rec.io.write(FAM, 'repair', { ended: [], pending }, null);
    const offline = fakeStore([], { listError: new TypeError('Failed to fetch') });
    await rp.resumePendingRestore(FAM, deps(rec.io, restoreEnv(offline.store).env));
    expect(offline.calls.list).toBe(0);
    expect(reported()).toEqual([
      expect.objectContaining({
        severity: 'critical',
        message: 'restore_failed',
        context: expect.objectContaining({ detail: 'attempts_exhausted', recovery_attempt: 3 }),
      }),
    ]);
    expect(m.noticeRepair).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'partial' }));
    expect(rec.repair()).toMatchObject({ pending: null, ended: [event().eventId] });
    expectAllowlisted();
  });

  it('F2: a deferral the record cannot store still backs off for the session', async () => {
    const rec = rowRecords({ fail: 'io-failed' });
    const offline = fakeStore([], { listError: new TypeError('Failed to fetch') });
    const clock = { t: NOW };
    const d = deps(rec.io, restoreEnv(offline.store, { clock }).env);
    await rp.restoreForEvent(event(), d);
    await rp.restoreForEvent(event(), d);
    expect(offline.calls.list).toBe(1);
    clock.t = NOW + 5 * 60_000 + 1;
    await rp.restoreForEvent(event(), d);
    expect(offline.calls.list).toBe(2);
    expect(reported()).toEqual([]);
  });

  it('flag off: nothing is read, resolved or merged; the detection is logged once', async () => {
    m.flag = false;
    const rec = rowRecords();
    const { env, merged } = restoreEnv(fakeStore(revisions(2)).store);
    const d = deps(rec.io, env);
    await rp.restoreForEvent(event(), d);
    await rp.restoreForEvent(event(), d);
    await rp.resumePendingRestore(FAM, d);
    expect(d.resolve).not.toHaveBeenCalled();
    expect(rec.state.reads).toBe(0);
    expect(merged).toEqual([]);
    const unavailable = logged().filter((e) => e.message === 'restore_unavailable');
    expect(unavailable).toHaveLength(1);
    expect(unavailable[0]!.context).toMatchObject({ detail: 'flag-off' });
    expectAllowlisted();
  });

  it('no restore points (a non-Drive provider): logged once per event, nothing claimed', async () => {
    const rec = rowRecords();
    const d = deps(rec.io, { unavailable: 'no-restore-points' });
    await rp.restoreForEvent(event(), d);
    await rp.restoreForEvent(event(), d);
    expect(
      logged()
        .filter((e) => e.message === 'restore_unavailable')
        .map((e) => e.context.detail)
    ).toEqual(['no-restore-points']);
    expect(rec.state.payload).toBeNull();
  });

  it('a record that cannot be stored does not stop the restore; the session guard holds it to once', async () => {
    const rec = rowRecords({ fail: 'io-failed' });
    const { store, calls } = fakeStore(revisions(2));
    const { env } = restoreEnv(store, { holdsAfter: 'r2' });
    const d = deps(rec.io, env);
    await rp.restoreForEvent(event(), d);
    await rp.restoreForEvent(event(), d);
    expect(calls.list).toBe(1);
    expect(messages()).toContain('restore_record_failed');
    expect(m.noticeRepair).toHaveBeenCalledTimes(1);
  });

  it('another family’s database is open: nothing runs', async () => {
    const rec = rowRecords({ fail: 'no-family' });
    const { store, calls } = fakeStore(revisions(2));
    await rp.restoreForEvent(event(), deps(rec.io, restoreEnv(store).env));
    expect(calls.list).toBe(0);
    expect(logged().find((e) => e.message === 'restore_skipped')!.context.detail).toBe('no-family');
  });

  it('a save that throws is noted; the restore still ends', async () => {
    const rec = rowRecords();
    const { store } = fakeStore(revisions(1));
    const { env } = restoreEnv(store, {
      holdsAfter: 'r1',
      save: async () => {
        throw new Error('save broke');
      },
    });
    await rp.restoreForEvent(event(), deps(rec.io, env));
    expect(messages()).toContain('restore_save_failed');
    expect(logged().find((e) => e.message === 'restore_completed')!.context.stage).toBe(
      'save-not-landed'
    );
    expect(rec.repair().ended).toEqual([event().eventId]);
  });
});

describe('decideRestoreStart and the record format', () => {
  const req = { eventId: 'e1', target: [T1], cause: 'stale_write' as const };

  it.each([
    ['a new event starts as attempt 1', { ended: [], pending: null }, req, 'start', 1],
    ['an ended event never runs again', { ended: ['e1'], pending: null }, req, 'ended', null],
    [
      'the same pending event resumes with one more attempt',
      { ended: [], pending: { ...req, attempts: 1 } },
      req,
      'start',
      2,
    ],
    [
      'a pending event at the cap is exhausted',
      { ended: [], pending: { ...req, attempts: 3 } },
      'resume',
      'exhausted',
      3,
    ],
    [
      'nothing pending: nothing to resume',
      { ended: [], pending: null },
      'resume',
      'nothing-pending',
      null,
    ],
    [
      'a new event supersedes another pending one',
      { ended: [], pending: { ...req, eventId: 'e0', attempts: 2 } },
      req,
      'start',
      1,
    ],
  ] as const)('%s', (_name, record, request, kind, attempts) => {
    const d = rp.decideRestoreStart(record as never, request as never);
    expect(d.kind).toBe(kind);
    if (attempts !== null)
      expect((d as { pending: { attempts: number } }).pending.attempts).toBe(attempts);
  });

  it('F2: a deferred event waits out its backoff; a clock moved back never waits', () => {
    const backingOff = {
      ended: [],
      pending: { ...req, attempts: 0, deferrals: 2, notBefore: NOW + 10 * 60_000 },
      told: [],
    };
    expect(rp.decideRestoreStart(backingOff, req, { nowMs: NOW })).toEqual({
      kind: 'waiting',
      until: NOW + 10 * 60_000,
    });
    expect(rp.decideRestoreStart(backingOff, 'resume', { nowMs: NOW }).kind).toBe('waiting');
    const ran = rp.decideRestoreStart(backingOff, req, { nowMs: NOW + 10 * 60_000 });
    expect(ran).toMatchObject({ kind: 'start', pending: { attempts: 1, deferrals: 2 } });
    // `notBefore` beyond the longest backoff: the wall clock went back since it was written.
    expect(rp.decideRestoreStart(backingOff, req, { nowMs: NOW - 2 * HOUR }).kind).toBe('start');
  });

  it('F2: deferRecord gives the attempt back and steps the ladder; a stale event id is a no-op', () => {
    const started = { ended: [], pending: { ...req, attempts: 1 }, told: [] };
    const once = rp.deferRecord(started, 'e1', NOW)!;
    expect(once.pending).toEqual({
      ...req,
      attempts: 0,
      deferrals: 1,
      notBefore: NOW + 5 * 60_000,
    });
    expect(rp.deferRecord(once, 'e1', NOW)!.pending).toMatchObject({
      attempts: 0,
      deferrals: 2,
      notBefore: NOW + 10 * 60_000,
    });
    expect(rp.deferRecord(started, 'e-other', NOW)).toBeNull();
    expect(rp.deferRecord({ ended: [], pending: null, told: [] }, 'e1', NOW)).toBeNull();
  });

  it.each([
    ['a new id is told', [], 'complete', [{ id: 'e1', outcome: 'complete' }]],
    ['a complete is not told twice', [{ id: 'e1', outcome: 'complete' }], 'complete', null],
    [
      'a partial follows and overrides a complete',
      [{ id: 'e1', outcome: 'complete' }],
      'partial',
      [{ id: 'e1', outcome: 'partial' }],
    ],
    ['nothing follows a partial', [{ id: 'e1', outcome: 'partial' }], 'complete', null],
    ['a partial is not told twice', [{ id: 'e1', outcome: 'partial' }], 'partial', null],
  ] as const)('tellList: %s', (_name, told, outcome, expected) => {
    expect(rp.tellList(told as never, 'e1', outcome)).toEqual(expected);
  });

  it('a malformed record reads as empty; unknown fields ride through a write', () => {
    expect(rp.decodeRepairRecord('junk')).toEqual({ ended: [], pending: null, told: [] });
    expect(rp.decodeRepairRecord({ told: [{ id: 1 }, { id: 'e', outcome: 'x' }] }).told).toEqual(
      []
    );
    expect(rp.decodeRepairRecord({ pending: { eventId: 1 } })).toMatchObject({
      ended: [],
      pending: null,
    });
    const d = rp.decideRestoreStart(
      rp.decodeRepairRecord({ ended: [], pending: null, future: 7 }),
      req
    );
    expect(d).toMatchObject({ kind: 'start', next: { future: 7 } });
  });

  it('the ended list is bounded', () => {
    let r = { ended: [] as string[], pending: null, told: [] };
    for (let i = 0; i < 30; i++) r = rp.endRecord(r, `e${i}`) as typeof r;
    expect(r.ended).toHaveLength(20);
    expect(r.ended[19]).toBe('e29');
  });
});

describe('installRestorePoints', () => {
  it('registers the restore and the resume with the coordinator', () => {
    rp.installRestorePoints();
    expect(m.setTargetNotHeldHandler).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function)
    );
  });
});
