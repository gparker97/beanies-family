// @vitest-environment node
/**
 * The heal inside the worker (stale-file protection R4.16, R4.19), against the real worker ops
 * and a real (fake-indexeddb) cache:
 *  - the merge outcome carries the heal report;
 *  - a wholesale install runs the history scan;
 *  - the retry (the WP4 open point): a heal that throws is rolled back and not ledgered, and
 *    re-merging the same file re-detects nothing, so the failure leaves a pending history scan
 *    in the cache that the next open runs; bounded at `HEAL_SCAN_MAX_ATTEMPTS`.
 * The fault is injected at the heal's value write (`docValue` for a `settings` key), the one
 * call inside the heal change.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as AmNew from '@automerge/automerge';
import * as AmOld from '@automerge/automerge-legacy';
import type { FamilyDocument } from '@/types/automerge';
import { generateFamilyKey, encryptPayload } from '@/services/crypto/familyKeyService';
import { bufferToBase64 } from '@/utils/encoding';
import { loadDoc, saveDoc } from '../docOps';
import * as cache from '../cache';
import * as ap from '../applyAndProject';
import { HEAL_SCAN_MAX_ATTEMPTS } from '../healPending';
import type { MutationOp } from '../protocol';

const fault = vi.hoisted(() => ({ healWrites: false }));
vi.mock('../scalarStrings', async (importOriginal) => {
  const real = await importOriginal<typeof import('../scalarStrings')>();
  return {
    ...real,
    docValue: <T>(field: string | number, value: T, container?: string): T => {
      if (fault.healWrites && container === 'settings') throw new RangeError('injected');
      return real.docValue(field, value, container);
    },
  };
});

const FAMILY = 'heal-family';
type Doc = AmNew.Doc<FamilyDocument>;
type AnyRec = Record<string, unknown>;

let key: CryptoKey;
const sink = { pushChunk() {}, perf() {}, cachePersistFailed() {}, cacheReleased() {} };

beforeEach(async () => {
  fault.healWrites = false;
  cache.__resetCacheForTesting();
  ap.__resetApplyAndProjectForTesting();
  ap.configure(sink as never);
  key = await generateFamilyKey();
  await ap.setKey(key, FAMILY);
});
afterEach(async () => {
  fault.healWrites = false;
  cache.__resetCacheForTesting();
  await cache.clearCache(FAMILY);
});

const BASELINE = { kind: 'baseline', heads: null } as const;
const patchSettings = (patch: AnyRec): MutationOp => ({
  op: 'named',
  name: 'patchSettings',
  args: { patch },
});

async function envelopeOf(doc: Doc) {
  return {
    version: '4.0' as const,
    familyId: FAMILY,
    familyName: 'F',
    keyId: 'k',
    wrappedKeys: {},
    passkeyWrappedKeys: {},
    inviteKeys: {},
    encryptedPayload: bufferToBase64(await encryptPayload(key, saveDoc(doc))),
  };
}

/** A fresh realm (a reload): drop all in-memory state, keep the database. */
async function reload(): Promise<void> {
  await ap.reset();
  ap.__resetApplyAndProjectForTesting();
  ap.configure(sink as never);
  await ap.setKey(key, FAMILY);
}

const liveSettings = (): AnyRec =>
  JSON.parse(JSON.stringify(loadDoc(ap.exportSnapshot().binary).settings ?? {})) as AnyRec;

/** An old build's whole-settings write from `from` (its last sync), on its own engine. */
function oldWholeWrite(from: Uint8Array): Doc {
  const old = AmOld.load<FamilyDocument>(from);
  const seen = JSON.parse(JSON.stringify(old.settings ?? {})) as AnyRec;
  const next = AmOld.change(old, (d) => {
    (d as unknown as AnyRec).settings = { ...seen, exchangeRateLastFetch: 'z' };
  });
  return AmNew.load<FamilyDocument>(AmOld.save(next));
}

const pendingRecord = async () => {
  const raw = await cache.readMetaRecord('heal-scan');
  return raw === null ? null : (JSON.parse(raw) as AnyRec);
};

/** This device holds a token the stale old-build file (returned) displaced. */
async function deviceWithDisplacingRemote() {
  ap.initDoc();
  await ap.openCache(FAMILY);
  ap.mutate(patchSettings({ baseCurrency: 'USD', theme: 'light' }));
  await ap.flush();
  const origin = saveDoc(loadDoc(ap.exportSnapshot().binary));
  ap.mutate(patchSettings({ planToken: 'tok-R' }));
  await ap.flush();
  return envelopeOf(oldWholeWrite(origin));
}

describe('the heal in the worker merge', () => {
  it('heals on the poll merge and reports it on the outcome; nothing is left pending', async () => {
    const env = await deviceWithDisplacingRemote();
    const res = await ap.mergeRemoteEnvelope(env, FAMILY, BASELINE);
    expect(res.heal).toMatchObject({
      wrote: true,
      eventId: expect.any(String),
      applied: [{ map: 'settings', keysRestored: 1, keysConflicted: 0 }],
    });
    expect(res.dirty).toBe(true);
    expect(liveSettings()).toMatchObject({ planToken: 'tok-R', exchangeRateLastFetch: 'z' });
    expect(await pendingRecord()).toBeNull();
  });

  it('a wholesale install scans the history and heals what a build without the heal lost', async () => {
    // The family file as a build without the heal left it: the token displaced and lost.
    const origin = AmNew.load<FamilyDocument>(
      AmNew.save(AmNew.from<AnyRec>({ settings: { baseCurrency: 'USD' } }))
    );
    const mine = AmNew.change(AmNew.clone(origin), (d) => {
      (d.settings as unknown as AnyRec).planToken = 'tok-I';
    });
    const lost = AmNew.merge(mine, oldWholeWrite(saveDoc(origin)));
    expect((lost.settings as unknown as AnyRec).planToken).toBeUndefined();

    await ap.openCache(FAMILY);
    const res = await ap.mergeRemoteEnvelope(await envelopeOf(lost), FAMILY, {
      kind: 'no-local-document',
    });
    expect(res.action).toBe('adopted');
    expect(res.heal).toMatchObject({
      wrote: true,
      applied: [{ map: 'settings', keysRestored: 1 }],
      scan: { aborted: false },
    });
    expect(res.dirty).toBe(true); // the heal is uploaded
    expect(liveSettings().planToken).toBe('tok-I');
  });
});

describe('the retry: a heal that threw is not lost', () => {
  it('leaves a pending scan; the same file re-merged finds nothing; the next open heals it once', async () => {
    const env = await deviceWithDisplacingRemote();

    fault.healWrites = true;
    const res = await ap.mergeRemoteEnvelope(env, FAMILY, BASELINE);
    fault.healWrites = false;
    expect(res.heal).toMatchObject({
      wrote: false,
      failed: [{ map: 'settings', errorCode: 'RangeError', displacementId: expect.any(String) }],
    });
    expect(liveSettings().planToken).toBeUndefined(); // rolled back, not ledgered
    expect(await pendingRecord()).toEqual({ attempts: 0 });

    // Why the record exists: re-merging the same file adds no change, so detects nothing.
    expect((await ap.mergeRemoteEnvelope(env, FAMILY, BASELINE)).heal).toBeUndefined();

    await ap.flush();
    await reload();
    const opened = await ap.initAndLoadCache(FAMILY);
    expect(opened.heal).toMatchObject({
      wrote: true,
      applied: [{ map: 'settings', keysRestored: 1 }],
      failed: [],
      scan: { aborted: false },
    });
    expect(liveSettings().planToken).toBe('tok-R');
    expect(await pendingRecord()).toBeNull();

    // The heal was persisted, and nothing is pending: the open after it scans nothing.
    await ap.flush();
    await reload();
    const after = await ap.initAndLoadCache(FAMILY);
    expect(after.heal).toBeUndefined();
    expect(liveSettings().planToken).toBe('tok-R');
  });

  it(`gives up after ${HEAL_SCAN_MAX_ATTEMPTS} retry scans that keep failing`, async () => {
    const env = await deviceWithDisplacingRemote();
    fault.healWrites = true;
    await ap.mergeRemoteEnvelope(env, FAMILY, BASELINE);
    await ap.flush();
    const reports = [];
    for (let i = 0; i <= HEAL_SCAN_MAX_ATTEMPTS; i++) {
      await reload();
      reports.push((await ap.initAndLoadCache(FAMILY)).heal);
    }
    fault.healWrites = false;
    expect(reports.slice(0, -1).map((r) => r?.failed.length)).toEqual(
      Array(HEAL_SCAN_MAX_ATTEMPTS).fill(1)
    );
    expect(reports[HEAL_SCAN_MAX_ATTEMPTS - 1]?.scan?.gaveUp).toBe(true);
    expect(reports[HEAL_SCAN_MAX_ATTEMPTS]).toBeUndefined(); // no further scan on this cache
    expect(await pendingRecord()).toEqual({ attempts: HEAL_SCAN_MAX_ATTEMPTS });
  });
});
