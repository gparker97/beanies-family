import { describe, it, expect } from 'vitest';
import { CorruptPayloadError, PayloadTooLargeError, PayloadLoadError } from '@/types/sync';
import {
  serializeError,
  reconstructError,
  DocWorkerError,
  NoDocumentLoadedError,
  isRpcResponse,
  isWorkerSignal,
  formatRebaseUnavailable,
  REBASE_UNAVAILABLE_REASONS,
  COMMITTED_BASELINE_STATES,
  SOURCE_BASELINE_STATES,
} from '../protocol';
import { PodLineageError, lineageBlockError } from '@/services/sync/podLineage';
import {
  LocalDocUnreadableError,
  isRemoteBlocker,
  CacheInitError,
  StaleBuildCounterError,
} from '@/types/sync';

describe('protocol — error transport', () => {
  it('round-trips CorruptPayloadError preserving class + step + familyId', () => {
    const original = new CorruptPayloadError('materialize blew up', 'materialize', 'fam-123');
    const wire = serializeError(original);
    expect(wire).toEqual({
      name: 'CorruptPayloadError',
      message: 'materialize blew up',
      data: { step: 'materialize', familyId: 'fam-123', payloadBytes: null },
    });

    const rebuilt = reconstructError(wire);
    // Load-bearing: recovery dispatch is `instanceof CorruptPayloadError`.
    expect(rebuilt).toBeInstanceOf(CorruptPayloadError);
    expect((rebuilt as CorruptPayloadError).step).toBe('materialize');
    expect((rebuilt as CorruptPayloadError).familyId).toBe('fam-123');
    expect(rebuilt.message).toBe('materialize blew up');
  });

  it('carries the rebase-unavailable flag across the worker boundary', () => {
    // The guard throws in the WORKER, and the ONE place that can tell a broken
    // rebase from a correct refusal reads this flag on MAIN. If the codec drops
    // it, the block still surfaces correctly to the user and the soak silently
    // loses its deciding signal — a failure with no symptom.
    const wire = serializeError(lineageBlockError('adopt-remote', { rebaseUnavailable: true }));
    const rebuilt = reconstructError(wire);
    expect(rebuilt).toBeInstanceOf(PodLineageError);
    expect((rebuilt as PodLineageError).verdict).toBe('adopt-remote');
    expect((rebuilt as PodLineageError).rebaseUnavailable).toBe(true);
  });

  it('leaves the flag unset for an ordinary lineage block', () => {
    // Anti-vacuity: a codec that hardcoded `true` would pass the test above and
    // report every correct refusal as broken machinery.
    const rebuilt = reconstructError(serializeError(lineageBlockError('adopt-remote')));
    expect((rebuilt as PodLineageError).rebaseUnavailable).toBeUndefined();
    // ⚠️ ABSENT, not present-and-undefined. `toBeUndefined()` cannot tell those
    // apart, and assigning `undefined` still mints an own property that `in`
    // and spread both report — so the flag would read as SET on every ordinary
    // block for any future consumer that checks it that way.
    expect('rebaseUnavailable' in rebuilt).toBe(false);
    expect((rebuilt as PodLineageError).verdict).toBe('adopt-remote');
  });

  it('carries the unavailable detail across, and never mints it when absent', () => {
    const detail = formatRebaseUnavailable('unprovable-shift', 'missing', 'usable');
    const rebuilt = reconstructError(
      serializeError(
        lineageBlockError('adopt-remote', { rebaseUnavailable: true, unavailableDetail: detail })
      )
    ) as PodLineageError;
    expect(rebuilt.unavailableDetail).toBe(detail);

    const plain = reconstructError(serializeError(lineageBlockError('adopt-remote')));
    expect('unavailableDetail' in plain).toBe(false);
  });

  it('formats every rebase-unavailable combination in one shape, under the 200-character cap', () => {
    for (const reason of REBASE_UNAVAILABLE_REASONS) {
      for (const committed of COMMITTED_BASELINE_STATES) {
        for (const source of SOURCE_BASELINE_STATES) {
          const detail = formatRebaseUnavailable(reason, committed, source);
          expect(detail).toBe(`reason=${reason},committed=${committed},source=${source}`);
          expect(detail.length).toBeLessThan(200);
          // The cache was ahead (the level-only mode came from it): one trailing flag.
          const ahead = formatRebaseUnavailable(reason, committed, source, true);
          expect(ahead).toBe(`${detail},cache=ahead`);
          expect(ahead.length).toBeLessThan(200);
          expect(formatRebaseUnavailable(reason, committed, source, false)).toBe(detail);
        }
      }
    }
  });

  it('round-trips PayloadTooLargeError as its OWN class, never as corruption', () => {
    // The whole point of the sibling class: an out-of-memory failure must not
    // arrive on main as a CorruptPayloadError, because the recovery dispatch
    // there DELETES the local cache.
    const original = new PayloadTooLargeError('oom', 'load', 'fam-9', 3_145_728);
    const wire = serializeError(original);
    expect(wire).toEqual({
      name: 'PayloadTooLargeError',
      message: 'oom',
      data: { step: 'load', familyId: 'fam-9', payloadBytes: 3_145_728 },
    });

    const rebuilt = reconstructError(wire);
    expect(rebuilt).toBeInstanceOf(PayloadTooLargeError);
    expect(rebuilt).not.toBeInstanceOf(CorruptPayloadError);
    // Still a PayloadLoadError, which is what `surface()` keys its
    // expected-degradation (no-toast) check on.
    expect(rebuilt).toBeInstanceOf(PayloadLoadError);
    expect((rebuilt as PayloadTooLargeError).payloadBytes).toBe(3_145_728);
    expect((rebuilt as PayloadTooLargeError).step).toBe('load');
  });

  it('keys the registry on LITERAL names, so a minified build still reconstructs', () => {
    // If a registry key were ever derived from `Ctor.name`, terser would mangle
    // it and every typed error would silently degrade to DocWorkerError.
    for (const err of [
      new CorruptPayloadError('a', 'load', null),
      new PayloadTooLargeError('b', 'load', null),
      new NoDocumentLoadedError("docWorker: no document loaded for 'mutate'"),
    ]) {
      expect(reconstructError(serializeError(err))).toBeInstanceOf(err.constructor);
    }
  });

  it('reconstructs an unregistered error as DocWorkerError carrying the name + op', () => {
    const wire = serializeError(new TypeError('boom'));
    expect(wire.name).toBe('TypeError');
    const rebuilt = reconstructError(wire, 'mutate');
    expect(rebuilt).toBeInstanceOf(DocWorkerError);
    expect(rebuilt.message).toContain('TypeError');
    expect(rebuilt.message).toContain('boom');
    expect((rebuilt as DocWorkerError).op).toBe('mutate');
  });

  it('serializes a non-Error throw without crashing', () => {
    const wire = serializeError('just a string');
    expect(wire.name).toBe('Error');
    expect(wire.message).toBe('just a string');
    expect(wire.data).toBeUndefined();
  });

  it('routes messages: responses have cid, signals have signal', () => {
    expect(isRpcResponse({ cid: 3, ok: true })).toBe(true);
    expect(isRpcResponse({ signal: 'ready' })).toBe(false);
    expect(isWorkerSignal({ signal: 'perf', label: 'x', durationMs: 1 })).toBe(true);
    expect(isWorkerSignal({ cid: 3, ok: true })).toBe(false);
    expect(isRpcResponse(null)).toBe(false);
    expect(isWorkerSignal(undefined)).toBe(false);
  });
});

describe('LocalDocUnreadableError survives the worker boundary', () => {
  /**
   * ⚠️ WITHOUT A CODEC ENTRY THE REFUSAL SILENTLY STOPS BEING A BLOCKER.
   *
   * The worker refuses a merge when it holds no document and was not told to
   * install wholesale. That throw crosses the boundary, and `ERROR_REGISTRY`
   * keys on `err.name` — so a missing entry rebuilds it as a generic
   * `DocWorkerError` with no `blockCode` and no `inlineMessageKey`.
   * `isRemoteBlocker` then returns false, and every latch, banner, save-refusal
   * and fatal dispatch in the app stops seeing it at once. The document would
   * still be protected and the user would still be told nothing, which is the
   * exact failure this whole change set exists to remove.
   */
  it('reconstructs as the real class, not a generic worker error', () => {
    const rebuilt = reconstructError(serializeError(new LocalDocUnreadableError('DeleteBlocked')));

    expect(rebuilt).toBeInstanceOf(LocalDocUnreadableError);
    expect(rebuilt.name).toBe('LocalDocUnreadableError');
  });

  it('is still a RemoteBlocker on the other side, with its latch intact', () => {
    // The two members every dispatch in the app reads, plus the latch decision.
    const rebuilt = reconstructError(serializeError(new LocalDocUnreadableError('DeleteBlocked')));

    expect(isRemoteBlocker(rebuilt)).toBe(true);
    expect((rebuilt as LocalDocUnreadableError).blockCode).toBe('local-unreadable');
    expect((rebuilt as LocalDocUnreadableError).inlineMessageKey).toBe('podLocalUnreadable.inline');
    expect((rebuilt as LocalDocUnreadableError).latches).toBe(true);
  });

  it('carries the failure class across, so the two routes stay separable', () => {
    const rebuilt = reconstructError(
      serializeError(new LocalDocUnreadableError('worker-holds-no-document'))
    );

    expect((rebuilt as LocalDocUnreadableError).cause).toBe('worker-holds-no-document');
    expect((rebuilt as LocalDocUnreadableError).blockDetail).toBe('worker-holds-no-document');
  });
});

/**
 * ⚠️ WITHOUT A CODEC ENTRY THE VERDICT IS THE FIELD THAT GETS STRIPPED.
 *
 * `CacheInitError` would arrive on main as a generic `DocWorkerError`, `loss`
 * would read `undefined`, and `replaceDocWithCacheRecovery`'s lookup would land
 * on the fail-safe "refuse" arm for EVERY cache-init failure — reinstating the
 * cold-boot lockout this class exists to remove, while type-checking clean.
 */
describe('CacheInitError across the wire', () => {
  it('reconstructs as the real class with stage, loss and cause intact', () => {
    const rebuilt = reconstructError(
      serializeError(new CacheInitError('open', 'nothing-to-lose', 'CacheOpenTimeoutError'))
    );

    expect(rebuilt).toBeInstanceOf(CacheInitError);
    expect((rebuilt as CacheInitError).stage).toBe('open');
    expect((rebuilt as CacheInitError).loss).toBe('nothing-to-lose');
    expect((rebuilt as CacheInitError).cause).toBe('CacheOpenTimeoutError');
  });

  it('round-trips the load stage too', () => {
    const rebuilt = reconstructError(
      serializeError(new CacheInitError('load', 'something-to-lose', 'InvalidStateError'))
    );

    expect((rebuilt as CacheInitError).stage).toBe('load');
    expect((rebuilt as CacheInitError).loss).toBe('something-to-lose');
  });

  it('FAILS SAFE on a malformed wire value — an unknown loss must refuse', () => {
    // An older or truncated worker bundle, a mangled `data`. The expensive
    // mistake is authorising a wholesale install over a live document, so an
    // unrecognised verdict must mean "something to lose", never the reverse.
    const rebuilt = reconstructError({
      name: 'CacheInitError',
      message: 'whatever',
      data: { stage: 'nonsense', loss: 'nonsense', cause: 7 },
    });

    expect((rebuilt as CacheInitError).loss).toBe('something-to-lose');
    expect((rebuilt as CacheInitError).stage).toBe('open');
    expect((rebuilt as CacheInitError).cause).toBe('unknown');
  });

  it('does NOT swallow PayloadLoadError — it still reconstructs to its own class', () => {
    const rebuilt = reconstructError(
      serializeError(new CorruptPayloadError('bad bytes', 'load', 'fam-1'))
    );

    expect(rebuilt).toBeInstanceOf(CorruptPayloadError);
  });
});

/**
 * #117 Phase 2: without a codec entry a compaction refused over a newer build's Counter field
 * arrives on main as a `DocWorkerError`, and `usePodCompaction` tells the person their rebuild
 * failed instead of "update the app".
 */
describe('StaleBuildCounterError across the wire', () => {
  it('reconstructs as the real class with collection and field, and nothing else', () => {
    const wire = serializeError(new StaleBuildCounterError('accounts', 'futureField'));
    expect(wire.data).toEqual({ collection: 'accounts', field: 'futureField' });

    const rebuilt = reconstructError(wire);
    expect(rebuilt).toBeInstanceOf(StaleBuildCounterError);
    expect((rebuilt as StaleBuildCounterError).collection).toBe('accounts');
    expect((rebuilt as StaleBuildCounterError).field).toBe('futureField');
    expect(rebuilt.message).toMatch(/accounts\.futureField.*Update the app/);
  });
});
