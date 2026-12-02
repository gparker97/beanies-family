import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { reactive, isReactive } from 'vue';
import { CorruptPayloadError, PayloadTooLargeError } from '@/types/sync';
import { PodLineageError, lineageBlockError } from '@/services/sync/podLineage';
import {
  emptyDataPolicy as emptyPolicy,
  serializeError,
  formatRebaseUnavailable,
  type RpcRequest,
} from '../protocol';
import { generateFamilyKey } from '@/services/crypto/familyKeyService';

vi.mock('@/composables/useToast', () => ({ showToast: vi.fn() }));
vi.mock('@/utils/perfTiming', () => ({ record: vi.fn() }));
vi.mock('../../projection', () => ({
  applyDelta: vi.fn(),
  resetProjection: vi.fn(),
  markAuthoritative: vi.fn(),
}));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));
// Stub the visibility tracker (not the DOM): default = never hidden, so the
// suspension-aware deadline behaves exactly like a plain timeout unless a test
// overrides the implementation (see the suspension-aware describe below).
vi.mock('@/utils/visibilityTracker', () => ({
  ensureVisibilityTracking: vi.fn(),
  wasHiddenSince: vi.fn(() => false),
  getHiddenDurationMs: vi.fn(() => null),
}));

import { showToast } from '@/composables/useToast';
import { wasHiddenSince } from '@/utils/visibilityTracker';
import { record } from '@/utils/perfTiming';
import { applyDelta } from '../../projection';
import { reportError } from '@/utils/errorReporter';
import { logEvent } from '@/services/telemetry/logEvent';
import {
  setWorkerFactory,
  setRehydrator,
  __resetDocClientForTesting,
  __RETRYABLE_METHODS_FOR_TESTING,
  getHeads,
  mutate,
  fireAndForgetMutate,
  mergeRemoteEnvelope,
  logMergeTerminus,
  setLocalChangeHandler,
  checkWorkerLiveness,
  initAndLoadCache,
  setInlineExecutor,
  forceInlineMode,
  clearCache,
  setCacheReleasedHandler,
  setCachePersistFailedHandler,
  receiveSignal,
  setFamilyKey,
  applyDataPolicy,
  type DocWorkerLike,
} from '../docClient';

type Responder = (req: RpcRequest) => Record<string, unknown> | null;

class FakeWorker implements DocWorkerLike {
  private _on: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  posted: RpcRequest[] = [];
  responder: Responder = () => null;
  get onmessage() {
    return this._on;
  }
  set onmessage(fn) {
    this._on = fn;
    if (fn) queueMicrotask(() => this.emit({ signal: 'ready' }));
  }
  postMessage(m: unknown) {
    const req = m as RpcRequest;
    this.posted.push(req);
    const r = this.responder(req);
    if (r) queueMicrotask(() => this.emit(r));
  }
  terminate() {}
  emit(data: unknown) {
    this._on?.({ data });
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0));

function useWorker(responder: Responder): FakeWorker {
  const fw = new FakeWorker();
  fw.responder = responder;
  setWorkerFactory(() => fw);
  return fw;
}

/** Factory that hands out a FRESH worker per spawn (recovery re-spawns), so a
 * test can make the first worker die and the second heal. `created` records every
 * worker the client actually spawned. The last responder is reused if the client
 * spawns more than provided. */
function useWorkers(responders: Responder[]): { created: FakeWorker[] } {
  const created: FakeWorker[] = [];
  let i = 0;
  setWorkerFactory(() => {
    const fw = new FakeWorker();
    fw.responder = responders[Math.min(i, responders.length - 1)]!;
    i += 1;
    created.push(fw);
    return fw;
  });
  return { created };
}

const okHeads: Responder = (req) =>
  req.method === 'getHeads' ? { cid: req.cid, ok: true, result: { heads: ['h'] } } : null;
const never: Responder = () => null;

describe('docClient', () => {
  beforeEach(() => {
    __resetDocClientForTesting();
    vi.clearAllMocks();
  });

  it('handshakes then resolves a request with its result', async () => {
    useWorker((req) =>
      req.method === 'getHeads' ? { cid: req.cid, ok: true, result: { heads: ['h1'] } } : null
    );
    await expect(getHeads()).resolves.toEqual({ heads: ['h1'] });
  });

  it('applies the projection delta and returns the result', async () => {
    const delta = { kind: 'upsert', collection: 'transactions', id: 't1', entity: { id: 't1' } };
    useWorker((req) =>
      req.method === 'mutate'
        ? { cid: req.cid, ok: true, result: { entity: { id: 't1' } }, delta }
        : null
    );
    const r = await mutate({
      op: 'set',
      collection: 'transactions',
      id: 't1',
      entity: { id: 't1' },
    });
    expect(applyDelta).toHaveBeenCalledWith(delta);
    expect(r).toEqual({ entity: { id: 't1' } });
  });

  it('fires the local-change handler only when the mutate changed the doc (F10)', async () => {
    const onChange = vi.fn();
    setLocalChangeHandler(onChange);
    // Worker echoes `changed` based on the op id.
    useWorker((req) => {
      if (req.method !== 'mutate') return null;
      const op = req.args as { id: string };
      return { cid: req.cid, ok: true, result: {}, changed: op.id === 'real' };
    });

    // A no-op (changed:false) schedules NO Drive save.
    await mutate({ op: 'set', collection: 'todos', id: 'noop', entity: { id: 'noop' } });
    expect(onChange).not.toHaveBeenCalled();

    // A real change schedules the save.
    await mutate({ op: 'set', collection: 'todos', id: 'real', entity: { id: 'real' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('logs reconciler notes from the mutate response: warn for a fallback, info for a heal (#117)', async () => {
    useWorker((req) =>
      req.method === 'mutate'
        ? {
            cid: req.cid,
            ok: true,
            result: {},
            changed: true,
            notes: [
              { action: 'next_duplicate_keys', kind: 'lists.items', count: 2 },
              { action: 'healed_duplicate_keys', kind: 'vacations.ideas', count: 1 },
            ],
          }
        : null
    );
    await mutate({ op: 'patch', collection: 'lists', id: 'L', patch: { items: [] } });
    const events = vi
      .mocked(logEvent)
      .mock.calls.map(([e]) => e)
      .filter((e) => e.surface === 'crdt-reconcile');
    expect(events).toEqual([
      expect.objectContaining({
        level: 'warn',
        message: 'reconcile fallback',
        context: { action: 'next_duplicate_keys', kind: 'lists.items', count: 2 },
      }),
      expect.objectContaining({
        level: 'info',
        context: { action: 'healed_duplicate_keys', kind: 'vacations.ideas', count: 1 },
      }),
    ]);
  });

  it('carries reconciler notes on the inline path too (#117)', async () => {
    setInlineExecutor(async () => ({
      result: {},
      changed: true,
      notes: [{ action: 'reconcile_verify_failed', kind: 'settings.exchangeRates', count: 1 }],
    }));
    forceInlineMode();
    await mutate({ op: 'named', name: 'patchSettings', args: { patch: {} } });
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'warn',
        surface: 'crdt-reconcile',
        context: { action: 'reconcile_verify_failed', kind: 'settings.exchangeRates', count: 1 },
      })
    );
  });

  it('fireAndForgetMutate catches a rejected mutate and reports it — no unhandled rejection (F8)', async () => {
    useWorker((req) =>
      req.method === 'mutate'
        ? { cid: req.cid, ok: false, error: serializeError(new Error('mutate boom')) }
        : null
    );
    // Un-awaited by design — the .catch inside must prevent an unhandled rejection.
    fireAndForgetMutate({ op: 'delete', collection: 'todos', id: 'z' });
    await tick();
    await tick();
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({ surface: 'doc-mutate-fire-forget' })
    );
  });

  it('times out, rejects, and discards the late reply by cid', async () => {
    vi.useFakeTimers();
    try {
      const fw = useWorker(() => null); // never responds (mutate + probe ping)
      const outcome = mutate(
        { op: 'delete', collection: 'todos', id: 'x' },
        { timeoutMs: 20 }
      ).then(
        () => 'resolved',
        (e: Error) => e.message
      );
      await vi.advanceTimersByTimeAsync(0); // handshake
      await vi.advanceTimersByTimeAsync(20); // mutate timeout → corroboration probe ping
      await vi.advanceTimersByTimeAsync(5_000); // probe ceiling → death confirmed → reject
      expect(await outcome).toMatch(/timed out/);
      // A late reply to the timed-out cid must be ignored (pending already deleted).
      const req = fw.posted.find((m) => m.method === 'mutate')!;
      fw.emit({
        cid: req.cid,
        ok: true,
        result: {},
        delta: { kind: 'remove', collection: 'todos', id: 'x' },
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(applyDelta).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reconstructs a generic BACKGROUND-op error, rejects, and reports firehose-only (no toast)', async () => {
    useWorker((req) => ({
      cid: req.cid,
      ok: false,
      error: { name: 'Error', message: 'db exploded' },
    }));
    await expect(getHeads()).rejects.toThrow('db exploded');
    expect(showToast).not.toHaveBeenCalled(); // background op → never toasts
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({ surface: 'doc-worker', severity: 'error' })
    );
  });

  it('a USER-ACTION op error toasts WITHOUT paging (no critical flag)', async () => {
    useWorker((req) => ({
      cid: req.cid,
      ok: false,
      error: { name: 'Error', message: 'write failed' },
    }));
    await expect(mutate({ op: 'delete', collection: 'todos', id: 'x' })).rejects.toThrow(
      'write failed'
    );
    expect(showToast).toHaveBeenCalledTimes(1);
    const opts = vi.mocked(showToast).mock.calls[0]![3] as Record<string, unknown>;
    expect(opts.surface).toBe('doc-worker');
    expect(opts.critical).toBeUndefined(); // never pages — useToast auto-reports non-paging
    expect(reportError).not.toHaveBeenCalled(); // no double-report beside the toast
  });

  it('rejects a CorruptPayloadError as its class WITHOUT a toast (recovery classifies it)', async () => {
    useWorker((req) => ({
      cid: req.cid,
      ok: false,
      error: serializeError(new CorruptPayloadError('bad payload', 'materialize', 'fam-1')),
    }));
    await expect(
      // A realistic envelope: `postRaw` now rejects a payload-less one outright,
      // because that shape means a long-lived/stripped envelope leaked to the worker.
      mergeRemoteEnvelope({ encryptedPayload: 'ZmFrZQ==' } as never, 'fam-1', {
        kind: 'baseline',
        heads: null,
      })
    ).rejects.toBeInstanceOf(CorruptPayloadError);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('logs a rebase terminus with what it carried, at warn when it dropped a write', () => {
    // ⚠️ ONE LOGGER, BOTH TERMINI. They were two copies of the same question and
    // they drifted: the poll terminus carried `replayed`/`conflicts` and warned
    // on a dropped write, while the OPEN terminus — the path an offline peer
    // actually takes when it comes back and gets rebased — logged a bare `info`
    // with neither field. The case the soak exists to measure was the case
    // reporting nothing.
    logMergeTerminus('open terminus', { action: 'rebased', replayed: 7, conflicts: 2 }, 'fam-1');

    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'warn',
        surface: 'pod-lineage',
        message: 'open terminus rebased',
        context: expect.objectContaining({
          action: 'rebased',
          family_id: 'fam-1',
          detail:
            'replayed=7,conflicts=2,counter_carries=0,carry_superseded=0,rebase_mode=none,fresh=0',
        }),
      })
    );
  });

  it('stays at info for a clean rebase, and omits the detail for every other action', () => {
    logMergeTerminus('poll terminus', { action: 'rebased', replayed: 3, conflicts: 0 }, 'fam-1');
    expect(logEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        level: 'info',
        // ⚠️ ON THE SUCCESS PATH TOO, or the RATE is unmeasurable and only
        // failures are visible.
        context: expect.objectContaining({
          detail:
            'replayed=3,conflicts=0,counter_carries=0,carry_superseded=0,rebase_mode=none,fresh=0',
        }),
      })
    );

    logMergeTerminus('poll terminus', { action: 'merged' }, 'fam-1');
    const last = vi.mocked(logEvent).mock.calls.at(-1)![0];
    // No rebase and no root-conflict report: nothing to put in `detail`.
    expect(last.context).not.toHaveProperty('detail');
    expect(last.level).toBe('info');
  });

  it('appends root_conflicts=<total>,added=<n> on every action and warns only when added > 0 (#117 F)', () => {
    // A root conflict persists forever, so a family that has one must not warn on every poll.
    logMergeTerminus(
      'poll terminus',
      { action: 'merged', rootConflicts: { total: 1, added: 0 } },
      'fam-1'
    );
    let last = vi.mocked(logEvent).mock.calls.at(-1)![0];
    expect(last.level).toBe('info');
    expect(last.context).toMatchObject({ action: 'merged', detail: 'root_conflicts=1,added=0' });

    // This merge introduced it (and the worker pushed a full projection for it): news.
    logMergeTerminus(
      'poll terminus',
      { action: 'merged', rootConflicts: { total: 2, added: 1 } },
      'fam-1'
    );
    last = vi.mocked(logEvent).mock.calls.at(-1)![0];
    expect(last.level).toBe('warn');
    expect(last.context).toMatchObject({ detail: 'root_conflicts=2,added=1' });

    // Rides after the rebase fields, on the same `detail` key (already allowlisted).
    logMergeTerminus(
      'open terminus',
      { action: 'rebased', replayed: 3, conflicts: 0, rootConflicts: { total: 0, added: 0 } },
      'fam-1'
    );
    last = vi.mocked(logEvent).mock.calls.at(-1)![0];
    expect(last.level).toBe('info');
    expect(last.context).toMatchObject({
      detail:
        'replayed=3,conflicts=0,counter_carries=0,carry_superseded=0,rebase_mode=none,fresh=0,root_conflicts=0,added=0',
    });
    // `kind` (which baseline) rides a rebase only; nothing else joins the allowlisted keys.
    expect(Object.keys(last.context ?? {}).sort()).toEqual([
      'action',
      'detail',
      'family_id',
      'kind',
    ]);
  });

  it('appends the Counter figures on every action, the carry figures on a rebase, and warns only on a shared increment key (#117 writer flip)', () => {
    const stats = {
      keys: 4,
      conflicts: 0,
      carryConflicts: 0,
      malformed: 0,
      ledgerKeys: 9,
      ledgerOldest: 3,
    };
    logMergeTerminus('poll terminus', { action: 'merged', counterStats: stats }, 'fam-1');
    let last = vi.mocked(logEvent).mock.calls.at(-1)![0];
    expect(last.level).toBe('info');
    expect(last.context).toMatchObject({
      action: 'merged',
      detail:
        'counter_keys=4,counter_conflicts=0,carry_conflicts=0,counter_malformed=0,' +
        'ledger_keys=9,ledger_oldest=3',
    });

    // A rebase reports what the Counter pass did, after its own counts and before the
    // document-health figures, all on the one allowlisted `detail` key.
    logMergeTerminus(
      'open terminus',
      {
        action: 'rebased',
        replayed: 5,
        conflicts: 0,
        counterRebase: { carries: 2, superseded: 1, mode: 'ledger+baseline', fresh: false },
        rootConflicts: { total: 0, added: 0 },
        counterStats: {
          keys: 0,
          conflicts: 0,
          carryConflicts: 0,
          malformed: 0,
          ledgerKeys: 0,
          ledgerOldest: null,
        },
      },
      'fam-1'
    );
    last = vi.mocked(logEvent).mock.calls.at(-1)![0];
    expect(last.level).toBe('info');
    expect(last.context).toMatchObject({
      detail:
        'replayed=5,conflicts=0,counter_carries=2,carry_superseded=1,' +
        'rebase_mode=ledger+baseline,fresh=0,root_conflicts=0,added=0,' +
        'counter_keys=0,counter_conflicts=0,carry_conflicts=0,counter_malformed=0,' +
        'ledger_keys=0,ledger_oldest=none',
    });
    expect(Object.keys(last.context ?? {}).sort()).toEqual([
      'action',
      'detail',
      'family_id',
      'kind',
    ]);

    // A fresh ledger-mode rebase says so.
    logMergeTerminus(
      'poll terminus',
      {
        action: 'rebased',
        replayed: 1,
        conflicts: 0,
        counterRebase: { carries: 1, superseded: 0, mode: 'ledger', fresh: true },
      },
      'fam-1'
    );
    last = vi.mocked(logEvent).mock.calls.at(-1)![0];
    expect(last.context).toMatchObject({
      detail: expect.stringContaining('rebase_mode=ledger,fresh=1'),
    });

    // A malformed key persists until compaction, so it is information, never a per-poll warn.
    logMergeTerminus(
      'poll terminus',
      { action: 'merged', counterStats: { ...stats, keys: 2, malformed: 1 } },
      'fam-1'
    );
    last = vi.mocked(logEvent).mock.calls.at(-1)![0];
    expect(last.level).toBe('info');
    expect(last.context).toMatchObject({ detail: expect.stringContaining('counter_malformed=1') });

    // Two peers put one carry register concurrently: the documented residual, information.
    logMergeTerminus(
      'poll terminus',
      { action: 'merged', counterStats: { ...stats, carryConflicts: 1 } },
      'fam-1'
    );
    last = vi.mocked(logEvent).mock.calls.at(-1)![0];
    expect(last.level).toBe('info');
    expect(last.context).toMatchObject({ detail: expect.stringContaining('carry_conflicts=1') });

    // Two writers shared an increment key: construction forbids it, so it is news on any action.
    logMergeTerminus(
      'poll terminus',
      { action: 'adopted', counterStats: { ...stats, keys: 2, conflicts: 1 } },
      'fam-1'
    );
    last = vi.mocked(logEvent).mock.calls.at(-1)![0];
    expect(last.level).toBe('warn');
    expect(last.context).toMatchObject({ detail: expect.stringContaining('counter_conflicts=1') });
  });

  it('names the baseline a rebase used on `kind`, never in its `detail`, and never a fabricated one', () => {
    const DETAIL =
      'replayed=2,conflicts=0,counter_carries=0,carry_superseded=0,rebase_mode=none,fresh=0';
    for (const [rebaseBaseline, rebaseBaselineMode, kind] of [
      ['committed', 'replay', 'baseline-own'],
      ['compaction-source', 'idempotent-replay', 'baseline-src'],
      // A level-only take (nothing replayed because a replay may already have run).
      ['compaction-source', 'level-only', 'baseline-src-level'],
      [undefined, undefined, 'baseline-unknown'],
    ] as const) {
      logMergeTerminus(
        'open terminus',
        { action: 'rebased', replayed: 2, conflicts: 0, rebaseBaseline, rebaseBaselineMode },
        'fam-1'
      );
      const last = vi.mocked(logEvent).mock.calls.at(-1)![0];
      expect(last.context).toMatchObject({ action: 'rebased', kind, detail: DETAIL });
    }
    // Only a rebase carries it.
    logMergeTerminus('poll terminus', { action: 'adopted' }, 'fam-1');
    expect(vi.mocked(logEvent).mock.calls.at(-1)![0].context).not.toHaveProperty('kind');
  });

  it('says when a compaction-source rebase persist had not settled, and only then', async () => {
    const rebased = {
      action: 'rebased',
      heads: [],
      remoteHeads: [],
      dirty: true,
      changed: true,
      replayed: 1,
      conflicts: 0,
      rebaseBaseline: 'compaction-source',
    };
    const fw = useWorker((req) => ({
      cid: req.cid,
      ok: true,
      result: { ...rebased, rebasePersistPending: true },
    }));
    await mergeRemoteEnvelope({ encryptedPayload: 'ZmFrZQ==' } as never, 'fam-1', {
      kind: 'baseline',
      heads: null,
    });
    const pending = () =>
      vi
        .mocked(logEvent)
        .mock.calls.filter(([e]) => e.context?.action === 'rebase-persist-pending');
    expect(pending()).toHaveLength(1);
    expect(pending()[0]![0]).toMatchObject({
      level: 'warn',
      surface: 'pod-rebase',
      message: 'rebase persist did not settle',
      context: { action: 'rebase-persist-pending', family_id: 'fam-1' },
    });

    // Anti-vacuity: a persist that settled says nothing.
    vi.mocked(logEvent).mockClear();
    fw.responder = (req) => ({ cid: req.cid, ok: true, result: rebased });
    await mergeRemoteEnvelope({ encryptedPayload: 'ZmFrZQ==' } as never, 'fam-1', {
      kind: 'baseline',
      heads: null,
    });
    expect(pending()).toHaveLength(0);
  });

  it('reports a rebase that could not run — on the BLOCKED half', async () => {
    // ⚠️ THE SOAK'S DECIDING SIGNAL. This was a `sink.perf(..., 1)` sample and
    // `perfTiming.record` only escalates to telemetry at/above 250ms, so it
    // reached the console and nothing else. Without it, "the rebase machinery
    // is broken" and "the guard correctly refused" are the same row in
    // CloudWatch and there is no evidence on which to enable compaction.
    useWorker((req) => ({
      cid: req.cid,
      ok: false,
      error: serializeError(lineageBlockError('adopt-remote', { rebaseUnavailable: true })),
    }));

    await expect(
      mergeRemoteEnvelope({ encryptedPayload: 'ZmFrZQ==' } as never, 'fam-1', {
        kind: 'baseline',
        heads: ['h1'],
      })
    ).rejects.toBeInstanceOf(PodLineageError);

    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'warn',
        surface: 'pod-rebase',
        context: expect.objectContaining({
          action: 'rebase-unavailable',
          error_code: 'blocked',
          family_id: 'fam-1',
          // A worker that gave no detail still says so, never omits the key.
          detail: 'reason=unknown',
        }),
      })
    );
  });

  it('logs the reason and baseline states verbatim on the blocked event (ledger-window)', async () => {
    const detail = formatRebaseUnavailable('ledger-window', 'usable', 'absent');
    useWorker((req) => ({
      cid: req.cid,
      ok: false,
      error: serializeError(
        lineageBlockError('adopt-remote', { rebaseUnavailable: true, unavailableDetail: detail })
      ),
    }));
    await expect(
      mergeRemoteEnvelope({ encryptedPayload: 'ZmFrZQ==' } as never, 'fam-1', {
        kind: 'baseline',
        heads: ['h1'],
      })
    ).rejects.toBeInstanceOf(PodLineageError);
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'pod-rebase',
        context: expect.objectContaining({
          error_code: 'blocked',
          detail: 'reason=ledger-window,committed=usable,source=absent',
        }),
      })
    );
  });

  it('reports a rebase that could not run — on the ADOPTED half', async () => {
    // The `user-file` fallback resolves rather than throwing, so reporting only
    // the rejected side would leave a whole class dark.
    useWorker((req) => ({
      cid: req.cid,
      ok: true,
      result: {
        action: 'adopted',
        heads: [],
        remoteHeads: [],
        dirty: false,
        changed: true,
        rebaseUnavailable: true,
        rebaseUnavailableDetail: formatRebaseUnavailable('transactions', 'usable', 'usable'),
      },
    }));

    await mergeRemoteEnvelope({ encryptedPayload: 'ZmFrZQ==' } as never, 'fam-1', {
      kind: 'user-file',
      heads: ['h1'],
    });

    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'pod-rebase',
        context: expect.objectContaining({
          error_code: 'adopted',
          detail: 'reason=transactions,committed=usable,source=usable',
        }),
      })
    );
  });

  it('says nothing when the rebase was never asked for', async () => {
    // Anti-vacuity: an unconditional emit would make both tests above pass and
    // poison the metric with every ordinary merge.
    useWorker((req) => ({
      cid: req.cid,
      ok: true,
      result: {
        action: 'merged',
        heads: [],
        remoteHeads: [],
        dirty: false,
        changed: true,
      },
    }));

    await mergeRemoteEnvelope({ encryptedPayload: 'ZmFrZQ==' } as never, 'fam-1', {
      kind: 'baseline',
      heads: ['h1'],
    });

    expect(logEvent).not.toHaveBeenCalledWith(expect.objectContaining({ surface: 'pod-rebase' }));
  });

  it('reports an OOM exactly ONCE, with no toast, in WORKER mode', async () => {
    useWorker((req) => ({
      cid: req.cid,
      ok: false,
      error: serializeError(new PayloadTooLargeError('oom', 'load', 'fam-1', 3_145_728)),
    }));

    await expect(
      mergeRemoteEnvelope({ encryptedPayload: 'ZmFrZQ==' } as never, 'fam-1', {
        kind: 'baseline',
        heads: null,
      })
    ).rejects.toBeInstanceOf(PayloadTooLargeError);

    // Expected degradation: the fatal overlay is the user surface, not a toast.
    expect(showToast).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledTimes(1);

    const call = vi.mocked(reportError).mock.calls[0][0];
    expect(call.surface).toBe('pod-load-memory');
    // NOT critical: no data is lost and the file is intact, so paging per
    // occurrence would be noise.
    expect(call.severity).toBe('error');
    expect(call.context).toMatchObject({
      action: 'pod-load-oom',
      error_code: 'load',
      perf_doc_bytes: 3_145_728,
    });
    // The message must be CONSTANT per step. `errorReporter` buckets its dedup
    // on (surface, normalizeMessage), and normalizeMessage only collapses runs
    // of 6+ digits — so a per-pod byte figure here would give every pod its own
    // bucket and defeat the throttle entirely.
    expect(call.message).not.toMatch(/\d/);
  });

  it('reports an OOM exactly ONCE, with no toast, in INLINE mode', async () => {
    // Inline is the fallback when the worker cannot spawn — disproportionately
    // the low-end devices this change is about. Before routing the inline branch
    // through surface(), this population was invisible to the metric.
    setInlineExecutor(async () => {
      throw new PayloadTooLargeError('oom', 'materialize', 'fam-2', 999);
    });
    forceInlineMode();

    await expect(getHeads()).rejects.toBeInstanceOf(PayloadTooLargeError);

    expect(showToast).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(vi.mocked(reportError).mock.calls[0][0].context).toMatchObject({
      action: 'pod-load-oom',
      error_code: 'materialize',
      perf_doc_bytes: 999,
    });
  });

  it('does not report a NON-payload inline error through the OOM path', async () => {
    // Routing inline through surface() must not change behaviour for anything
    // else: it stays quiet (no toast, as today) and emits no pod-load event.
    setInlineExecutor(async () => {
      throw new Error('something else went wrong');
    });
    forceInlineMode();

    await expect(getHeads()).rejects.toThrow('something else went wrong');

    expect(showToast).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it('rejects a stripped envelope at the RPC boundary instead of destroying the cache', async () => {
    // A long-lived envelope carries no payload. Letting one through would decrypt
    // to zero bytes, surface as CorruptPayloadError, and CLEAR THE USER'S CACHE.
    useWorker(() => null);
    await expect(
      mergeRemoteEnvelope({ encryptedPayload: '', familyId: 'f' } as never, 'f', {
        kind: 'baseline',
        heads: null,
      })
    ).rejects.toThrow(/no encryptedPayload/);
  });

  it('suppresses the toast when the caller opts out with quiet', async () => {
    useWorker((req) => ({ cid: req.cid, ok: false, error: { name: 'Error', message: 'x' } }));
    await expect(
      mutate({ op: 'delete', collection: 'todos', id: 'y' }, { quiet: true })
    ).rejects.toThrow('x');
    expect(showToast).not.toHaveBeenCalled();
  });

  it('replays a worker perf signal through perfTiming.record', async () => {
    const fw = useWorker((req) =>
      req.method === 'getHeads' ? { cid: req.cid, ok: true, result: {} } : null
    );
    await getHeads();
    fw.emit({
      signal: 'perf',
      label: 'automerge.load',
      durationMs: 1234,
      ctx: { perf_doc_bytes: 2000 },
    });
    expect(record).toHaveBeenCalledWith('automerge.load', 1234, { perf_doc_bytes: 2000 });
  });

  it('rejects all in-flight requests when the worker errors', async () => {
    const fw = useWorker(() => null);
    const p = mutate(
      { op: 'delete', collection: 'todos', id: 'z' },
      { quiet: true, timeoutMs: 5000 }
    );
    await tick(); // let spawn + handshake + post settle
    expect(fw.posted.some((m) => m.method === 'mutate')).toBe(true);
    fw.onerror?.(new Error('worker died'));
    await expect(p).rejects.toThrow(/worker died/);
  });

  it('a worker crash with N in-flight non-quiet calls fires exactly ONE toast (F5 dedup)', async () => {
    const fw = useWorker(() => null); // never responds → the calls stay pending
    const ps = [
      mutate({ op: 'delete', collection: 'todos', id: 'a' }, { timeoutMs: 5000 }),
      mutate({ op: 'delete', collection: 'todos', id: 'b' }, { timeoutMs: 5000 }),
      mutate({ op: 'delete', collection: 'todos', id: 'c' }, { timeoutMs: 5000 }),
    ];
    await tick();
    expect(fw.posted.filter((m) => m.method === 'mutate')).toHaveLength(3);

    fw.onerror?.(new Error('worker died'));

    // Every in-flight call still rejects (a definite failure)…
    const settled = await Promise.allSettled(ps);
    expect(settled.every((s) => s.status === 'rejected')).toBe(true);
    // …but the crash surfaces exactly ONCE, not once per drained call.
    expect(showToast).toHaveBeenCalledTimes(1);
  });
});

describe('docClient — postRaw envelope-payload narrowing', () => {
  beforeEach(() => {
    __resetDocClientForTesting();
    vi.clearAllMocks();
  });

  it('passes the large encryptedPayload straight through and strips reactive envelope fields', async () => {
    const bigPayload = 'x'.repeat(100_000);
    const reactiveWrapped = reactive({ k1: { wrapped: 'v' } }); // a Vue proxy that would break structuredClone
    const stringifySpy = vi.spyOn(JSON, 'stringify');

    const fw = useWorker((req) =>
      req.method === 'mergeRemoteEnvelope'
        ? { cid: req.cid, ok: true, result: { heads: [], dirty: false } }
        : null
    );
    await mergeRemoteEnvelope(
      { encryptedPayload: bigPayload, wrappedKeys: reactiveWrapped, familyId: 'f' } as never,
      'f',
      { kind: 'baseline', heads: null }
    );

    const posted = fw.posted.find((p) => p.method === 'mergeRemoteEnvelope')!;
    const env = (posted.args as { envelope: { encryptedPayload: string; wrappedKeys: unknown } })
      .envelope;
    // Payload survives intact (same value, not re-serialized)…
    expect(env.encryptedPayload).toBe(bigPayload);
    // …reactive field is stripped to a clone-safe plain object…
    expect(env.wrappedKeys).toEqual({ k1: { wrapped: 'v' } });
    expect(isReactive(env.wrappedKeys)).toBe(false);
    // …and JSON.stringify was NEVER handed the big payload.
    const sawPayload = stringifySpy.mock.calls.some(
      ([arg]) => arg != null && typeof arg === 'object' && 'encryptedPayload' in (arg as object)
    );
    expect(sawPayload).toBe(false);
    stringifySpy.mockRestore();
  });
});

describe('docClient — Set-driven two-tier RPC timeout', () => {
  beforeEach(() => {
    __resetDocClientForTesting();
    vi.clearAllMocks();
  });

  it('a HEAVY_METHOD (mergeRemoteEnvelope) survives past 45s; a light mutate behind it EXTENDS instead of timing out', async () => {
    vi.useFakeTimers();
    try {
      useWorker(() => null); // never responds → both hang until their deadlines fire
      const mergeOutcome = mergeRemoteEnvelope(
        // Non-empty: an empty payload is now rejected at the RPC boundary before
        // any timeout logic runs, which is a different test.
        { encryptedPayload: 'ZmFrZQ==', familyId: 'f' } as never,
        'f',
        { kind: 'baseline', heads: null }
      ).then(
        () => 'resolved',
        (e: Error) => e.message
      );
      const mutateOutcome = mutate({
        op: 'set',
        collection: 'todos',
        id: 't',
        entity: { id: 't' },
      }).then(
        () => 'resolved',
        (e: Error) => e.message
      );

      await vi.advanceTimersByTimeAsync(0); // flush the ready handshake
      await vi.advanceTimersByTimeAsync(46_000); // past 45s: mutate's budget fires…

      // …but the light mutate is queued behind the progressing heavy merge in the
      // worker's serial FIFO — its deadline EXTENDS instead of rejecting.
      expect(await Promise.race([mutateOutcome, Promise.resolve('pending')])).toBe('pending');
      expect(await Promise.race([mergeOutcome, Promise.resolve('pending')])).toBe('pending');

      // The merge hits its 120s heavy ceiling → worker-death corroboration (5s probe,
      // unanswered) → teardown drains the mutate (quiet WorkerCrashError) → ONE
      // consolidating NON-paging toast for the drained user-action op. The merge
      // itself (retryable) heals by re-issuing on a fresh respawn — still pending.
      await vi.advanceTimersByTimeAsync(80_000); // t≈126s: 120s ceiling + 5s probe + drain
      expect(await mutateOutcome).toContain('rpc-timeout:mergeRemoteEnvelope');
      expect(showToast).toHaveBeenCalledTimes(1); // drained mutate → toast…
      const toastOpts = vi.mocked(showToast).mock.calls[0]![3] as Record<string, unknown>;
      expect(toastOpts.critical).toBeUndefined(); // …non-paging
      expect(await Promise.race([mergeOutcome, Promise.resolve('pending')])).toBe('pending');

      // The retried merge also hits 120s (+5s probe) → terminal, firehose-only
      // (background op — no second toast).
      await vi.advanceTimersByTimeAsync(130_000);
      await expect(mergeOutcome).resolves.toContain("'mergeRemoteEnvelope' timed out");
      expect(showToast).toHaveBeenCalledTimes(1);
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({ surface: 'doc-worker', severity: 'error' })
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('docClient — worker-death recovery on RPC timeout', () => {
  beforeEach(() => {
    __resetDocClientForTesting();
    vi.clearAllMocks();
  });

  it('a timed-out RETRYABLE method recovers the worker and heals on a fresh respawn (no toast, no siblings)', async () => {
    vi.useFakeTimers();
    try {
      const { created } = useWorkers([never, okHeads]); // #1 wedges (getHeads + ping), #2 answers
      const outcome = getHeads().then(
        (r) => r,
        (e: Error) => e.message
      );

      await vi.advanceTimersByTimeAsync(0); // handshake #1
      await vi.advanceTimersByTimeAsync(45_000); // attempt-1 timeout → corroboration probe ping posted
      await vi.advanceTimersByTimeAsync(5_000); // probe ping ceiling → death confirmed → recover → retry → spawn #2 → heal

      expect(await outcome).toEqual({ heads: ['h'] });
      expect(created).toHaveLength(2); // proves a fresh worker was spawned
      expect(showToast).not.toHaveBeenCalled(); // silent auto-heal, no siblings
      // A9: the recovery report carries the REAL triggering method (not 'ping') in the
      // renamed, now-allowlisted keys.
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'doc-worker-recovery',
          context: expect.objectContaining({
            recovery_method: 'getHeads',
            recovery_attempt: 1,
            lost_siblings: false,
          }),
        })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('a timed-out NON-retryable method (mutate) recovers but does NOT retry — surfaces one toast', async () => {
    vi.useFakeTimers();
    try {
      const { created } = useWorkers([never]);
      const outcome = mutate({ op: 'delete', collection: 'todos', id: 'x' }).then(
        () => 'resolved',
        (e: Error) => e.message
      );

      await vi.advanceTimersByTimeAsync(0); // handshake
      await vi.advanceTimersByTimeAsync(45_000); // mutation-budget timeout → corroboration probe ping
      await vi.advanceTimersByTimeAsync(5_000); // probe ceiling → death confirmed → recover, no retry

      expect(await outcome).toContain("'mutate' timed out");
      expect(created).toHaveLength(1); // NO re-issue — a mutate must never auto-retry
      expect(showToast).toHaveBeenCalledTimes(1); // terminal failure surfaced
    } finally {
      vi.useRealTimers();
    }
  });

  it('A7: a light-op timeout behind an in-flight mutate EXTENDS its deadline; both complete, worker intact', async () => {
    vi.useFakeTimers();
    try {
      const fw = useWorker(never); // auto-answers nothing; we emit both replies by hand
      const headsOutcome = getHeads().then(
        (r) => r,
        (e: Error) => e.message
      );
      // A generous explicit budget keeps the mutate in flight past getHeads' 45s budget.
      const mutateOutcome = mutate(
        { op: 'delete', collection: 'todos', id: 'z' },
        { timeoutMs: 100_000 }
      ).then(
        (r) => r,
        (e: Error) => e.message
      );

      await vi.advanceTimersByTimeAsync(0); // handshake — both in flight
      await vi.advanceTimersByTimeAsync(46_000); // getHeads' 45s budget fires…

      // …but the mutate in flight is real work → getHeads EXTENDS its deadline
      // instead of rejecting. No probe, no recovery, no rejection, worker intact.
      expect(await Promise.race([headsOutcome, Promise.resolve('pending')])).toBe('pending');
      expect(fw.posted.some((m) => m.method === 'ping')).toBe(false);
      expect(reportError).not.toHaveBeenCalled();
      expect(logEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'doc-worker-recovery',
          message: expect.stringContaining('deadline extended (busy-behind-heavy)'),
        })
      );

      // Both complete normally once the worker answers — as if nothing happened.
      const mutateReq = fw.posted.find((m) => m.method === 'mutate')!;
      fw.emit({ cid: mutateReq.cid, ok: true, result: { id: 'z' } });
      expect(await mutateOutcome).toEqual({ id: 'z' });
      const headsReq = fw.posted.find((m) => m.method === 'getHeads')!;
      fw.emit({ cid: headsReq.cid, ok: true, result: { heads: ['h'] } });
      expect(await headsOutcome).toEqual({ heads: ['h'] });
      expect(showToast).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('backstop: a light op that EXHAUSTS its extensions behind a live mutate rejects firehose-only without probing', async () => {
    vi.useFakeTimers();
    try {
      const fw = useWorker(never);
      const headsOutcome = getHeads().then(
        () => 'resolved',
        (e: Error) => e.message
      );
      // Quiet long-budget mutate keeps the in-flight guard active the whole time.
      void mutate(
        { op: 'delete', collection: 'todos', id: 'q' },
        { timeoutMs: 400_000, quiet: true }
      ).catch(() => {});

      await vi.advanceTimersByTimeAsync(0); // handshake
      // 45s budget + 3 visible-page extensions → final rejection at the 4th fire (t=180s).
      await vi.advanceTimersByTimeAsync(181_000);

      expect(await headsOutcome).toContain("'getHeads' timed out");
      expect(fw.posted.some((m) => m.method === 'ping')).toBe(false); // backstop short-circuits the probe
      expect(showToast).not.toHaveBeenCalled(); // background op → firehose only
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({ surface: 'doc-worker', severity: 'error' })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('a retryable method whose respawn ALSO times out surfaces once and does not loop', async () => {
    vi.useFakeTimers();
    try {
      const { created } = useWorkers([never, never]); // both wedge (getHeads + ping)
      const outcome = getHeads().then(
        () => 'resolved',
        (e: Error) => e.message
      );

      await vi.advanceTimersByTimeAsync(0); // handshake #1
      await vi.advanceTimersByTimeAsync(50_000); // attempt-1 45s timeout + 5s probe → recover → retry → spawn #2
      await vi.advanceTimersByTimeAsync(50_000); // attempt-2 45s timeout + 5s probe → surface, no third spawn

      expect(await outcome).toContain("'getHeads' timed out");
      expect(created).toHaveLength(2); // bounded: exactly two attempts
      expect(showToast).not.toHaveBeenCalled(); // background op → never toasts
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({ surface: 'doc-worker', severity: 'error' }) // single terminal firehose event
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('checkWorkerLiveness recovers a wedged worker on resume without a toast', async () => {
    vi.useFakeTimers();
    try {
      // #1 answers the session-establishing load but then wedges on ping; #2 answers ping.
      const loadThenWedge: Responder = (req) =>
        req.method === 'initAndLoadCache'
          ? { cid: req.cid, ok: true, result: { loaded: true } }
          : null;
      const okPing: Responder = (req) =>
        req.method === 'ping' ? { cid: req.cid, ok: true, result: { ok: true } } : null;
      const { created } = useWorkers([loadThenWedge, okPing]);

      const load = initAndLoadCache('fam-1'); // sets currentFamilyId + spawns #1
      await vi.advanceTimersByTimeAsync(0);
      await load;

      const probe = checkWorkerLiveness();
      await vi.advanceTimersByTimeAsync(5_000); // ping ceiling → recover → retry pings #2

      await probe;
      expect(created).toHaveLength(2); // #1 torn down, #2 spawned
      expect(showToast).not.toHaveBeenCalled(); // ping is quiet + no siblings
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({ surface: 'doc-worker-recovery' })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('checkWorkerLiveness is a NO-OP when signed out (no currentFamilyId) even with a live worker', async () => {
    const fw = useWorker(okHeads);
    await getHeads(); // spawns a live worker, but leaves currentFamilyId null
    expect(fw.posted.some((m) => m.method === 'getHeads')).toBe(true);

    await checkWorkerLiveness();
    await tick();
    expect(fw.posted.some((m) => m.method === 'ping')).toBe(false); // never probed
  });

  it('checkWorkerLiveness is a NO-OP when no worker was ever spawned', async () => {
    const { created } = useWorkers([okHeads]);
    await checkWorkerLiveness();
    await tick();
    expect(created).toHaveLength(0); // never spawns a worker just to ping
  });
});

describe('docClient — the retry that ran the same load three times', () => {
  it('does NOT auto-retry initAndLoadCache, because the respawn already re-ran it', async () => {
    // ⚠️ THREE RUNS, SIX MINUTES. `initAndLoadCache` was both a retryable method
    // AND the rehydrator, so one 120s timeout became: the original call, the
    // respawn's rehydrate, then the explicit retry. On the alive-but-busy branch
    // it was worse than redundant, queueing a second whole-doc rebuild behind
    // the first on a single-threaded worker.
    expect(__RETRYABLE_METHODS_FOR_TESTING.has('initAndLoadCache')).toBe(false);
    // The siblings that ARE safe to re-issue must stay.
    expect(__RETRYABLE_METHODS_FOR_TESTING.has('getHeads')).toBe(true);
    expect(__RETRYABLE_METHODS_FOR_TESTING.has('loadProjectionSnapshot')).toBe(true);
    // And nothing that mutates ever joins them.
    expect(__RETRYABLE_METHODS_FOR_TESTING.has('mutate')).toBe(false);
    expect(__RETRYABLE_METHODS_FOR_TESTING.has('initDoc')).toBe(false);
  });
});

describe('docClient — A1 recovery-rehydrate re-entrancy', () => {
  beforeEach(() => {
    __resetDocClientForTesting();
    vi.clearAllMocks();
  });

  it('recovery whose rehydrator issues its own RPC completes instead of deadlocking', async () => {
    vi.useFakeTimers();
    try {
      // #1 answers the session load then wedges (getHeads + ping); #2 answers everything.
      const loadWedge: Responder = (req) =>
        req.method === 'initAndLoadCache'
          ? { cid: req.cid, ok: true, result: { loaded: true } }
          : null;
      const answersAll: Responder = (req) => {
        if (req.method === 'getHeads') return { cid: req.cid, ok: true, result: { heads: ['h'] } };
        if (req.method === 'ping') return { cid: req.cid, ok: true, result: { ok: true } };
        if (req.method === 'initAndLoadCache')
          return { cid: req.cid, ok: true, result: { loaded: true } };
        return null;
      };
      useWorkers([loadWedge, answersAll]);

      // A REALISTIC rehydrator that routes back through the client (production's does
      // initAndLoadCache → request → ensureReady). Without the A1 flag this RPC awaits
      // the very readyPromise spawn() is still resolving → circular deadlock.
      setRehydrator(async () => {
        await getHeads();
      });

      const load = initAndLoadCache('fam-a1'); // sets currentFamilyId → recovery will rehydrate
      await vi.advanceTimersByTimeAsync(0);
      await load;

      const outcome = getHeads().then(
        (r) => r,
        (e: Error) => e.message
      );
      await vi.advanceTimersByTimeAsync(50_000); // 45s timeout + 5s probe → recover → respawn #2 → rehydrate → retry

      // If the bypass were missing this would still be pending (deadlocked) here.
      expect(await outcome).toEqual({ heads: ['h'] });
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'doc-worker-recovery',
          context: expect.objectContaining({ recovery_method: 'getHeads' }),
        })
      );
    } finally {
      setRehydrator(null);
      vi.useRealTimers();
    }
  });

  it('reset invariant: a throwing rehydrator does not leak the bypass flag (a later death still recovers)', async () => {
    vi.useFakeTimers();
    try {
      // #1 wedges getHeads + ping; #2+ answer getHeads/load but wedge ping + mutate.
      const loadWedge: Responder = (req) =>
        req.method === 'initAndLoadCache'
          ? { cid: req.cid, ok: true, result: { loaded: true } }
          : null;
      const readsNoPing: Responder = (req) => {
        if (req.method === 'getHeads') return { cid: req.cid, ok: true, result: { heads: ['h'] } };
        if (req.method === 'initAndLoadCache')
          return { cid: req.cid, ok: true, result: { loaded: true } };
        return null; // ping + mutate wedge
      };
      useWorkers([loadWedge, readsNoPing]);

      // Rehydrator THROWS — spawn()'s finally must still clear `rehydrating`; if it
      // leaked `true`, the next timeout would hit the A1 reject-self branch and SKIP
      // recovery/telemetry entirely.
      setRehydrator(async () => {
        throw new Error('rehydrate boom');
      });

      const load = initAndLoadCache('fam-a1-reset');
      await vi.advanceTimersByTimeAsync(0);
      await load;

      // Death #1 (getHeads on #1) → recover → respawn #2 (throwing rehydrate, caught) → retry heals on #2.
      const g = getHeads().then(
        (r) => r,
        (e: Error) => e.message
      );
      await vi.advanceTimersByTimeAsync(50_000);
      expect(await g).toEqual({ heads: ['h'] });

      // Death #2 (mutate on #2, non-retryable) → corroboration probe (unanswered) → recover.
      const m = mutate({ op: 'delete', collection: 'todos', id: 'x' }).then(
        () => 'resolved',
        (e: Error) => e.message
      );
      await vi.advanceTimersByTimeAsync(50_000);
      expect(await m).toContain("'mutate' timed out");

      // TWO recoveries reported ⇒ the flag was reset after the throw (else death #2's
      // timeout would have reject-self'd without recovering).
      //
      // ⚠️ COUNT THE RECOVERIES, not every report. The throwing rehydrator this
      // test installs is itself reported now (`action: 'rehydrate-failed'`), and
      // a bare call count silently conflated the two: it read as "three
      // recoveries" the moment that failure stopped being console-only.
      const recoveries = vi
        .mocked(reportError)
        .mock.calls.filter((c) => c[0].context?.action !== 'rehydrate-failed');
      expect(recoveries).toHaveLength(2);
    } finally {
      setRehydrator(null);
      vi.useRealTimers();
    }
  });
});

describe('docClient — A7 liveness corroboration', () => {
  beforeEach(() => {
    __resetDocClientForTesting();
    vi.clearAllMocks();
  });

  it('a false-positive timeout (worker answers the probe) transparently RETRIES on the live worker', async () => {
    vi.useFakeTimers();
    try {
      // The worker misses the FIRST getHeads but answers the corroboration ping →
      // alive-but-busy. The transparent re-issue (attempt 2) then succeeds.
      let headsCalls = 0;
      const wedgeOnceLivePing: Responder = (req) => {
        if (req.method === 'ping') return { cid: req.cid, ok: true, result: { ok: true } };
        if (req.method === 'getHeads') {
          headsCalls += 1;
          return headsCalls >= 2 ? { cid: req.cid, ok: true, result: { heads: ['h'] } } : null;
        }
        return null;
      };
      const { created } = useWorkers([wedgeOnceLivePing]);

      const outcome = getHeads().then(
        (r) => r,
        (e: Error) => e.message
      );
      await vi.advanceTimersByTimeAsync(0); // handshake
      await vi.advanceTimersByTimeAsync(45_000); // timeout → probe answers → transparent re-issue heals

      expect(await outcome).toEqual({ heads: ['h'] }); // the caller never saw a failure
      expect(created).toHaveLength(1); // the worker was NOT re-spawned
      expect(showToast).not.toHaveBeenCalled();
      expect(reportError).not.toHaveBeenCalled(); // no recovery, no firehose failure
      expect(logEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'doc-worker-recovery',
          context: expect.objectContaining({ recovery_method: 'liveness-false-positive' }),
        })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('a false-positive whose retry ALSO times out rejects firehose-only, worker never torn down', async () => {
    vi.useFakeTimers();
    try {
      // The worker never answers getHeads but always answers the ping → alive both times.
      const wedgeHeadsLivePing: Responder = (req) =>
        req.method === 'ping' ? { cid: req.cid, ok: true, result: { ok: true } } : null;
      const { created } = useWorkers([wedgeHeadsLivePing]);

      const outcome = getHeads().then(
        () => 'resolved',
        (e: Error) => e.message
      );
      await vi.advanceTimersByTimeAsync(0); // handshake
      await vi.advanceTimersByTimeAsync(45_000); // attempt-1 timeout → probe answers → re-issue
      await vi.advanceTimersByTimeAsync(45_000); // attempt-2 timeout → probe answers → no third attempt

      expect(await outcome).toContain("'getHeads' timed out"); // bounded: rejects after one retry
      expect(created).toHaveLength(1); // worker alive throughout — never re-spawned
      expect(showToast).not.toHaveBeenCalled(); // background op → firehose only
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({ surface: 'doc-worker', severity: 'error' })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('a timed-out corroboration probe does NOT recurse into another ping', async () => {
    vi.useFakeTimers();
    try {
      // A non-retryable mutate isolates ONE death detection (no attempt-2 → no 2nd probe).
      const fw = useWorker(never); // wedges mutate AND ping → genuine death
      const outcome = mutate({ op: 'delete', collection: 'todos', id: 'x' }).then(
        () => 'resolved',
        (e: Error) => e.message
      );
      await vi.advanceTimersByTimeAsync(0); // handshake
      await vi.advanceTimersByTimeAsync(45_000); // mutate times out → ONE probe ping
      await vi.advanceTimersByTimeAsync(5_000); // probe ceiling → death; mutate non-retryable → reject

      expect(await outcome).toContain("'mutate' timed out");
      // Exactly ONE ping was ever posted — the probe never corroborated itself with a
      // second ping (the `opts.probe` throw-through prevents the recursion).
      expect(fw.posted.filter((m) => m.method === 'ping')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('docClient — suspension-aware deadlines', () => {
  beforeEach(() => {
    __resetDocClientForTesting();
    vi.clearAllMocks();
    vi.mocked(wasHiddenSince).mockImplementation(() => false);
  });

  afterEach(() => {
    vi.mocked(wasHiddenSince).mockImplementation(() => false);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  it('re-arms when the wait spanned a hidden period instead of declaring the worker dead', async () => {
    vi.useFakeTimers();
    try {
      let hiddenSince = true; // the page was hidden at some point during the first window
      vi.mocked(wasHiddenSince).mockImplementation(() => hiddenSince);
      const fw = useWorker(never);
      const outcome = getHeads().then(
        (r) => r,
        (e: Error) => e.message
      );
      await vi.advanceTimersByTimeAsync(0); // handshake
      await vi.advanceTimersByTimeAsync(46_000); // fire #1 → was-hidden → re-arm

      // No probe, no rejection — suspended time doesn't count as worker death.
      expect(fw.posted.some((m) => m.method === 'ping')).toBe(false);
      expect(await Promise.race([outcome, Promise.resolve('pending')])).toBe('pending');
      expect(logEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'doc-worker-recovery',
          message: expect.stringContaining('deadline extended (was-hidden)'),
        })
      );

      // The worker answers during the extended window → completes as if nothing happened.
      hiddenSince = false;
      const req = fw.posted.find((m) => m.method === 'getHeads')!;
      fw.emit({ cid: req.cid, ok: true, result: { heads: ['h'] } });
      expect(await outcome).toEqual({ heads: ['h'] });
      expect(showToast).not.toHaveBeenCalled();
      expect(reportError).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('hidden-at-fire re-arms do NOT consume the extension cap (overnight-hidden tab)', async () => {
    vi.useFakeTimers();
    try {
      let hidden = true;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      const fw = useWorker(never);
      const outcome = getHeads().then(
        (r) => r,
        (e: Error) => e.message
      );
      await vi.advanceTimersByTimeAsync(0); // handshake
      // 6 consecutive fires while hidden — far past MAX_DEADLINE_EXTENSIONS (3), all exempt.
      await vi.advanceTimersByTimeAsync(45_000 * 6);
      expect(await Promise.race([outcome, Promise.resolve('pending')])).toBe('pending');
      expect(fw.posted.some((m) => m.method === 'ping')).toBe(false);

      // Resume → the worker answers → clean completion.
      hidden = false;
      const req = fw.posted.find((m) => m.method === 'getHeads')!;
      fw.emit({ cid: req.cid, ok: true, result: { heads: ['h'] } });
      expect(await outcome).toEqual({ heads: ['h'] });
      expect(showToast).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('bounded: visible-page extensions are capped, then the normal timeout ladder runs', async () => {
    vi.useFakeTimers();
    try {
      // Permanently "was hidden during every window" on a visible page → each re-arm
      // consumes the cap; after MAX_DEADLINE_EXTENSIONS (3) the timeout is declared.
      vi.mocked(wasHiddenSince).mockImplementation(() => true);
      const { created } = useWorkers([never, never]);
      const outcome = getHeads().then(
        () => 'resolved',
        (e: Error) => e.message
      );
      await vi.advanceTimersByTimeAsync(0); // handshake
      // Attempt 1: 45s budget + 3 capped extensions = 180s, then the probe (which
      // itself extends up to its own cap) confirms death → recover → attempt 2
      // repeats the same bounded sequence → terminal. Advance generously past both.
      await vi.advanceTimersByTimeAsync(400_000);
      await vi.advanceTimersByTimeAsync(400_000);

      expect(await outcome).toContain('timed out');
      expect(created).toHaveLength(2); // bounded — recovered once, terminated on attempt 2
      expect(showToast).not.toHaveBeenCalled(); // background op stays quiet throughout
    } finally {
      vi.useRealTimers();
    }
  });

  it('absolute ceiling: a permanently-hidden page rejects at ABSOLUTE_DEADLINE_CEILING_MS, firehose-only', async () => {
    vi.useFakeTimers();
    try {
      const hidden = true;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      const fw = useWorker(never);
      const outcome = getHeads().then(
        () => 'resolved',
        (e: Error) => e.message
      );
      // A long-budget quiet mutate keeps the in-flight backstop active, so the
      // ceiling rejection short-circuits the probe (no ping while hidden).
      void mutate(
        { op: 'delete', collection: 'todos', id: 'q' },
        { timeoutMs: 900_000, quiet: true }
      ).catch(() => {});
      await vi.advanceTimersByTimeAsync(0); // handshake
      await vi.advanceTimersByTimeAsync(660_000); // hidden fires every 45s; ceiling hit at ≥600s

      expect(await outcome).toContain('exceeded absolute deadline'); // never pends forever
      expect(fw.posted.some((m) => m.method === 'ping')).toBe(false); // backstop skipped the probe
      expect(showToast).not.toHaveBeenCalled();
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({ surface: 'doc-worker', severity: 'error' })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('extension telemetry is capped: one event per reason + one settle summary', async () => {
    vi.useFakeTimers();
    try {
      let hidden = true;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      const fw = useWorker(never);
      const outcome = getHeads().then(
        (r) => r,
        (e: Error) => e.message
      );
      await vi.advanceTimersByTimeAsync(0); // handshake
      await vi.advanceTimersByTimeAsync(45_000 * 5); // 5 hidden extensions
      hidden = false;
      const req = fw.posted.find((m) => m.method === 'getHeads')!;
      fw.emit({ cid: req.cid, ok: true, result: { heads: ['h'] } });
      expect(await outcome).toEqual({ heads: ['h'] });

      const extensionEvents = vi
        .mocked(logEvent)
        .mock.calls.filter(([e]) => String(e.message).includes('deadline extended'));
      const summaryEvents = vi
        .mocked(logEvent)
        .mock.calls.filter(([e]) => String(e.message).includes('deadline extensions settled'));
      expect(extensionEvents).toHaveLength(1); // first 'hidden' occurrence only
      expect(summaryEvents).toHaveLength(1); // one settle summary
      expect(summaryEvents[0]![0]).toMatchObject({
        context: expect.objectContaining({ recovery_attempt: 5 }),
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('docClient — worker crash notification policy', () => {
  beforeEach(() => {
    __resetDocClientForTesting();
    vi.clearAllMocks();
  });

  it('crash with only BACKGROUND ops in flight → single firehose event, no toast, no page', async () => {
    const fw = useWorker(never);
    const outcome = getHeads().then(
      () => 'resolved',
      (e: Error) => e.message
    );
    await tick(); // handshake + post
    fw.onerror?.(new Error('boom'));
    expect(await outcome).toContain('boom'); // drained with a definite rejection
    expect(showToast).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({ surface: 'doc-worker', severity: 'error' })
    );
  });

  it('crash with a USER-ACTION op (mutate) awaiting → ONE non-paging toast', async () => {
    const fw = useWorker(never);
    const outcome = mutate({ op: 'delete', collection: 'todos', id: 'x' }).then(
      () => 'resolved',
      (e: Error) => e.message
    );
    await tick();
    fw.onerror?.(new Error('boom'));
    expect(await outcome).toContain('boom');
    expect(showToast).toHaveBeenCalledTimes(1);
    const opts = vi.mocked(showToast).mock.calls[0]![3] as Record<string, unknown>;
    expect(opts.critical).toBeUndefined(); // never pages
  });

  it('crash with NOTHING in flight → console-only (guard retained: no toast, no report)', async () => {
    const fw = useWorker(okHeads);
    await getHeads(); // completes — nothing left in flight
    vi.clearAllMocks();
    fw.onerror?.(new Error('idle boom'));
    expect(showToast).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });
});

describe('#100: cache release + the delete outcome', () => {
  beforeEach(() => {
    __resetDocClientForTesting();
    vi.clearAllMocks();
  });

  it('a cache-released signal from the worker reaches the session handler', async () => {
    const fw = useWorker(okHeads);
    const onReleased = vi.fn();
    setCacheReleasedHandler(onReleased);
    await getHeads(); // spawn + handshake
    fw.emit({ signal: 'cache-released' });
    expect(onReleased).toHaveBeenCalledTimes(1);
  });

  it('the inline realm goes through the SAME handler (receiveSignal), for every signal', () => {
    const onReleased = vi.fn();
    const onFailed = vi.fn();
    setCacheReleasedHandler(onReleased);
    setCachePersistFailedHandler(onFailed);
    receiveSignal({ signal: 'cache-released' });
    receiveSignal({
      signal: 'cache-persist-failed',
      failed: true,
      detail: { kind: 'open', errorName: 'CacheOpenTimeoutError' },
    });
    expect(onReleased).toHaveBeenCalledTimes(1);
    expect(onFailed).toHaveBeenCalledWith(true, {
      kind: 'open',
      errorName: 'CacheOpenTimeoutError',
    });
  });

  it('a release with no session handler wired is reported, never dropped silently', () => {
    receiveSignal({ signal: 'cache-released' });
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'cache-persist',
        severity: 'warning',
        context: expect.objectContaining({ error_code: 'no-handler' }),
      })
    );
  });

  const clearWith =
    (result: unknown): Responder =>
    (req) =>
      req.method === 'clearCache' ? { cid: req.cid, ok: true, result } : null;

  it('a completed delete returns deleted:true and logs the success counter', async () => {
    useWorker(clearWith({ deleted: true }));
    await expect(clearCache('fam')).resolves.toEqual({ deleted: true });
    expect(logEvent).toHaveBeenCalledTimes(1);
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({ level: 'info', context: { action: 'clear-cache' } })
    );
  });

  it('a delete still blocked at the deadline returns deleted:false and warns once', async () => {
    useWorker(clearWith({ deleted: false }));
    await expect(clearCache('fam')).resolves.toEqual({ deleted: false });
    expect(logEvent).toHaveBeenCalledTimes(1);
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'warn',
        context: { action: 'clear-cache', error_code: 'delete-blocked' },
      })
    );
  });

  it('an unknown result (an older worker bundle) is NOT reported as clean', async () => {
    useWorker(clearWith({}));
    await expect(clearCache('fam')).resolves.toEqual({ deleted: false });
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'warn',
        context: { action: 'clear-cache', error_code: 'unknown-result' },
      })
    );
  });
});

describe('docClient — the served data policy (#117 Counter writes, #124 scalar strings)', () => {
  beforeEach(() => {
    __resetDocClientForTesting();
    vi.clearAllMocks();
  });

  /** Answers every request with an empty success, like a realm that accepts all state posts. */
  const acceptAll: Responder = (req) => ({ cid: req.cid, ok: true, result: null });
  const methods = (fw: FakeWorker | undefined) => fw?.posted.map((m) => m.method) ?? [];
  const policyPosts = (fw: FakeWorker | undefined) =>
    fw?.posted.filter((m) => m.method === 'setDataPolicy').map((m) => m.args) ?? [];
  const policyFailures = () =>
    vi.mocked(reportError).mock.calls.filter(([e]) => e.surface === 'data-policy');

  describe('doc-load (R8)', () => {
    const stats = { ops: 1234, changes: 56, bytes: 7890, durationMs: 42.4 };
    const docLoads = () =>
      vi
        .mocked(logEvent)
        .mock.calls.map(([e]) => e)
        .filter((e) => e.surface === 'doc-load');
    const loadWith = async (docStats: unknown) => {
      useWorkers([
        (req) =>
          req.method === 'initAndLoadCache'
            ? { cid: req.cid, ok: true, result: { loaded: true, remoteBaseline: null, docStats } }
            : acceptAll(req),
      ]);
      await initAndLoadCache('fam-1');
    };

    it('logs one unconditional event with the four perf keys, scalar=off by default', async () => {
      await loadWith(stats);
      expect(docLoads()).toEqual([
        expect.objectContaining({
          level: 'info',
          message: 'doc loaded',
          context: {
            action: 'loaded',
            perf_duration_ms: 42,
            perf_doc_bytes: 7890,
            perf_doc_ops: 1234,
            perf_doc_changes: 56,
            detail: 'scalar=off,family=fam-1',
            family_id: 'fam-1',
          },
        }),
      ]);
    });

    it("reports the WORKER's gate (stats.scalarOn) and the opened family, never the retained policy", async () => {
      await applyDataPolicy({ counterWrites: null, scalarWrites: true, scalarFamilies: ['fam-1'] });
      await loadWith(stats);
      // The worker did not say it is on (a failed post, an older worker): off, whatever main holds.
      expect(docLoads()[0]!.context).toMatchObject({ detail: 'scalar=off,family=fam-1' });
    });

    it('reports scalar=on when the worker says its gate is on for the opened family', async () => {
      await loadWith({ ...stats, scalarOn: true });
      expect(docLoads()[0]!.context).toMatchObject({ detail: 'scalar=on,family=fam-1' });
    });

    it('logs nothing when the open read no cache (no docStats)', async () => {
      await loadWith(undefined);
      expect(docLoads()).toHaveLength(0);
    });
  });

  it('retains the value and logs it, but never spawns a worker before a family key', async () => {
    const spawn = vi.fn(() => new FakeWorker());
    setWorkerFactory(spawn);

    await applyDataPolicy({ counterWrites: true, scalarWrites: null, scalarFamilies: [] });

    expect(spawn).not.toHaveBeenCalled();
    // The per-flag `applied` log lives in registry/dataPolicy.ts, not here.
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('posts the retained value in setFamilyKey, after setActor and before setKey', async () => {
    const { created } = useWorkers([acceptAll]);
    await applyDataPolicy({ counterWrites: true, scalarWrites: null, scalarFamilies: [] });

    await setFamilyKey(await generateFamilyKey(), 'fam-1');

    // The spawn this call triggers re-posts retained state first (as it does the key), then
    // setFamilyKey's own sequence runs: setActor, setCounterWrites, setKey.
    const order = methods(created[0]);
    const posts = policyPosts(created[0]);
    expect(posts.length).toBeGreaterThan(0);
    expect(posts.every((a) => (a as { counterWrites: boolean }).counterWrites === true)).toBe(true);
    const actorAt = order.indexOf('setActor');
    const policyAt = order.lastIndexOf('setDataPolicy');
    expect(actorAt).toBeGreaterThan(-1);
    expect(actorAt).toBeLessThan(policyAt);
    expect(policyAt).toBeLessThan(order.lastIndexOf('setKey'));
  });

  it('posts null (the worker default) in setFamilyKey when no policy was ever served', async () => {
    const { created } = useWorkers([acceptAll]);
    await setFamilyKey(await generateFamilyKey(), 'fam-1');
    expect(policyPosts(created[0])).toEqual([
      { counterWrites: null, scalarWrites: null, scalarFamilies: [] },
    ]);
  });

  it('posts a change made while the session is live', async () => {
    const { created } = useWorkers([acceptAll]);
    await setFamilyKey(await generateFamilyKey(), 'fam-1');

    await applyDataPolicy({ counterWrites: true, scalarWrites: null, scalarFamilies: [] });

    expect(policyPosts(created[0])).toEqual([
      { counterWrites: null, scalarWrites: null, scalarFamilies: [] },
      { counterWrites: true, scalarWrites: null, scalarFamilies: [] },
    ]);
  });

  it('re-drives the retained value on a respawned worker, before its setKey', async () => {
    const { created } = useWorkers([acceptAll, acceptAll]);
    await applyDataPolicy({ counterWrites: false, scalarWrites: null, scalarFamilies: [] });
    await setFamilyKey(await generateFamilyKey(), 'fam-1');

    created[0]!.onerror?.(new Error('reaped'));
    await getHeads();

    const order = methods(created[1]);
    expect(policyPosts(created[1])).toEqual([
      { counterWrites: false, scalarWrites: null, scalarFamilies: [] },
    ]);
    expect(order.indexOf('setDataPolicy')).toBeLessThan(order.indexOf('setKey'));
  });

  it('re-drives the retained value on the inline fallback, before the key', async () => {
    const calls: Array<{ method: string; args: unknown }> = [];
    setInlineExecutor(async (method, args) => {
      calls.push({ method, args });
      return {};
    });
    setWorkerFactory(() => {
      throw new Error('no workers here');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await applyDataPolicy({ counterWrites: true, scalarWrites: null, scalarFamilies: [] });

    await setFamilyKey(await generateFamilyKey(), 'fam-1');

    const order = calls.map((c) => c.method);
    const first = order.indexOf('setDataPolicy');
    expect(first).toBeGreaterThan(-1);
    expect(calls.find((c) => c.method === 'setDataPolicy')?.args).toEqual({
      counterWrites: true,
      scalarWrites: null,
      scalarFamilies: [],
    });
    expect(first).toBeLessThan(order.indexOf('setKey'));
    setInlineExecutor(null);
  });

  it('a failed post is reported as a data-policy warning and never rejects', async () => {
    useWorkers([
      (req) =>
        req.method === 'setDataPolicy'
          ? { cid: req.cid, ok: false, error: serializeError(new Error('worker said no')) }
          : acceptAll(req),
    ]);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    // The pod still opens: the key reaches the worker even though the policy post failed.
    await expect(setFamilyKey(await generateFamilyKey(), 'fam-1')).resolves.toBeUndefined();
    // Resolves false (the post failed, already reported), so the caller retries on its next GET.
    await expect(
      applyDataPolicy({ counterWrites: true, scalarWrites: null, scalarFamilies: [] })
    ).resolves.toBe(false);

    const failures = policyFailures();
    expect(failures).toHaveLength(2);
    expect(failures[0]![0]).toMatchObject({
      severity: 'warning',
      context: { action: 'post_failed', stage: 'set-family-key' },
    });
    expect(failures[1]![0]).toMatchObject({ context: { stage: 'live' } });
    expect(showToast).not.toHaveBeenCalled();
  });

  it('a failed inline re-drive is reported, not swallowed', async () => {
    setInlineExecutor(async (method) => {
      if (method === 'setDataPolicy') throw new Error('inline realm refused');
      return {};
    });
    setWorkerFactory(() => {
      throw new Error('no workers here');
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await applyDataPolicy({ counterWrites: true, scalarWrites: null, scalarFamilies: [] });

    await setFamilyKey(await generateFamilyKey(), 'fam-1');

    expect(policyFailures().map(([e]) => (e.context as { stage: string }).stage)).toContain(
      'inline'
    );
    setInlineExecutor(null);
  });

  it('posts both flags together in one setDataPolicy', async () => {
    const { created } = useWorkers([acceptAll]);
    await setFamilyKey(await generateFamilyKey(), 'fam-1');

    await applyDataPolicy({ counterWrites: false, scalarWrites: true, scalarFamilies: [] });

    expect(policyPosts(created[0]).at(-1)).toEqual({
      counterWrites: false,
      scalarWrites: true,
      scalarFamilies: [],
    });
  });

  it('is an idempotent state post, safe to replay after a respawn', () => {
    expect(__RETRYABLE_METHODS_FOR_TESTING.has('setDataPolicy')).toBe(true);
  });

  describe('applyDataPolicy resolves whether the policy got through (#124 retry)', () => {
    it('true when retained before a family key, true when posted, false when the post failed', async () => {
      let refuse = false;
      useWorkers([
        (req) =>
          req.method === 'setDataPolicy' && refuse
            ? { cid: req.cid, ok: false, error: serializeError(new Error('worker said no')) }
            : acceptAll(req),
      ]);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await expect(applyDataPolicy(emptyPolicy())).resolves.toBe(true);
      await setFamilyKey(await generateFamilyKey(), 'fam-1');
      await expect(applyDataPolicy(emptyPolicy())).resolves.toBe(true);
      refuse = true;
      await expect(applyDataPolicy(emptyPolicy())).resolves.toBe(false);
      expect(policyFailures().at(-1)![0]).toMatchObject({ context: { stage: 'live' } });
    });
  });

  describe("data-policy posted: the worker's verdict after each post (#124)", () => {
    const answering =
      (result: unknown): Responder =>
      (req) =>
        req.method === 'setDataPolicy' ? { cid: req.cid, ok: true, result } : acceptAll(req);
    const posted = () =>
      vi
        .mocked(logEvent)
        .mock.calls.map(([e]) => e)
        .filter((e) => e.surface === 'data-policy' && e.context?.action === 'posted');

    it('logs scalar=on with the family, at info', async () => {
      useWorkers([answering({ scalarOn: true, family: 'fam-a', listOk: true })]);
      await setFamilyKey(await generateFamilyKey(), 'fam-a');
      expect(posted()).toEqual([
        expect.objectContaining({
          level: 'info',
          message: 'policy posted to the doc realm',
          context: {
            action: 'posted',
            stage: 'set-family-key',
            detail: 'scalar=on,family=fam-a,list_ok=1',
          },
        }),
      ]);
    });

    it('logs nothing when no family is resident yet and the list is fine (every unlock would)', async () => {
      useWorkers([answering({ scalarOn: false, family: null, listOk: true })]);
      await setFamilyKey(await generateFamilyKey(), 'fam-a');
      expect(posted()).toEqual([]);
    });

    it('logs a malformed list as a warning with list_ok=0', async () => {
      useWorkers([answering({ scalarOn: false, family: 'fam-a', listOk: false })]);
      await setFamilyKey(await generateFamilyKey(), 'fam-a');
      expect(posted()[0]).toMatchObject({
        level: 'warn',
        context: { detail: 'scalar=off,family=fam-a,list_ok=0' },
      });
    });

    it('an older worker (no answer) logs nothing and does not throw', async () => {
      useWorkers([answering(undefined)]);
      await expect(setFamilyKey(await generateFamilyKey(), 'fam-a')).resolves.toBeUndefined();
      await expect(applyDataPolicy(emptyPolicy())).resolves.toBe(true);
      expect(posted()).toHaveLength(0);
    });

    it('is change-gated on the detail: a repeat is not re-logged, a new verdict is', async () => {
      let verdict = { scalarOn: false, family: 'fam-a', listOk: true };
      useWorkers([
        (req) =>
          req.method === 'setDataPolicy'
            ? { cid: req.cid, ok: true, result: verdict }
            : acceptAll(req),
      ]);
      await setFamilyKey(await generateFamilyKey(), 'fam-a');
      await applyDataPolicy(emptyPolicy());
      verdict = { scalarOn: true, family: 'fam-a', listOk: true };
      await applyDataPolicy(emptyPolicy());
      expect(posted().map((e) => (e.context as { detail: string }).detail)).toEqual([
        'scalar=off,family=fam-a,list_ok=1',
        'scalar=on,family=fam-a,list_ok=1',
      ]);
      expect(posted().map((e) => (e.context as { stage: string }).stage)).toEqual([
        'set-family-key',
        'live',
      ]);
    });

    it('the inline re-drive logs the verdict too, with stage inline', async () => {
      setInlineExecutor(async (method) =>
        method === 'setDataPolicy'
          ? { result: { scalarOn: true, family: 'fam-a', listOk: true } }
          : {}
      );
      setWorkerFactory(() => {
        throw new Error('no workers here');
      });
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await applyDataPolicy({ ...emptyPolicy(), scalarFamilies: ['fam-a'] });
      await setFamilyKey(await generateFamilyKey(), 'fam-a');
      expect(posted()[0]!.context).toMatchObject({
        stage: 'inline',
        detail: 'scalar=on,family=fam-a,list_ok=1',
      });
      setInlineExecutor(null);
    });
  });

  describe('the family list (#124 per-family canary): carried unchanged, never matched here', () => {
    const LISTED = { counterWrites: null, scalarWrites: null, scalarFamilies: ['fam-a'] };

    it('posts the list in setFamilyKey and on a live change, whatever family the key is', async () => {
      const { created } = useWorkers([acceptAll]);
      await applyDataPolicy(LISTED);
      // A key for ANOTHER family: main still posts the list as-is; the worker decides.
      await setFamilyKey(await generateFamilyKey(), 'fam-b');
      await applyDataPolicy({ ...LISTED, scalarFamilies: ['fam-a', 'fam-c'] });

      const posts = policyPosts(created[0]);
      expect(posts.at(-2)).toEqual(LISTED);
      expect(posts.at(-1)).toEqual({ ...LISTED, scalarFamilies: ['fam-a', 'fam-c'] });
    });

    it('a list alone is a policy: the respawn re-drive posts it before setKey', async () => {
      const { created } = useWorkers([acceptAll, acceptAll]);
      await applyDataPolicy(LISTED);
      await setFamilyKey(await generateFamilyKey(), 'fam-a');

      created[0]!.onerror?.(new Error('reaped'));
      await getHeads();

      const order = methods(created[1]);
      expect(policyPosts(created[1])).toEqual([LISTED]);
      expect(order.indexOf('setDataPolicy')).toBeLessThan(order.indexOf('setKey'));
    });

    it('a list alone is a policy: the inline re-drive posts it before the key', async () => {
      const calls: Array<{ method: string; args: unknown }> = [];
      setInlineExecutor(async (method, args) => {
        calls.push({ method, args });
        return {};
      });
      setWorkerFactory(() => {
        throw new Error('no workers here');
      });
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await applyDataPolicy(LISTED);

      await setFamilyKey(await generateFamilyKey(), 'fam-a');

      const order = calls.map((c) => c.method);
      expect(calls.find((c) => c.method === 'setDataPolicy')?.args).toEqual(LISTED);
      expect(order.indexOf('setDataPolicy')).toBeLessThan(order.indexOf('setKey'));
      setInlineExecutor(null);
    });

    it("retains its own copy: mutating the caller's array changes nothing posted", async () => {
      const { created } = useWorkers([acceptAll]);
      const list = ['fam-a'];
      await applyDataPolicy({ counterWrites: null, scalarWrites: null, scalarFamilies: list });
      list.push('fam-b');

      await setFamilyKey(await generateFamilyKey(), 'fam-a');

      expect(policyPosts(created[0]).at(-1)).toEqual(LISTED);
    });

    it('the test reset hands out a fresh empty list (no shared array across cases)', async () => {
      const { created } = useWorkers([acceptAll]);
      await setFamilyKey(await generateFamilyKey(), 'fam-1');
      const first = policyPosts(created[0]).at(-1) as { scalarFamilies: string[] };
      first.scalarFamilies.push('leaked');

      __resetDocClientForTesting();
      const { created: again } = useWorkers([acceptAll]);
      await setFamilyKey(await generateFamilyKey(), 'fam-1');
      expect(policyPosts(again[0])).toEqual([
        { counterWrites: null, scalarWrites: null, scalarFamilies: [] },
      ]);
    });
  });
});
