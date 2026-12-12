// @vitest-environment node
/**
 * Stale-file protection WP2 (plan 2026-12-11, R2.8 to R2.12, R7) against the real worker ops and
 * a real (fake-indexeddb) cache. Data is asserted by export, never DOM.
 *
 * "Drive" here is one shared slot: the envelope on the file, its content id (Drive's
 * `md5Checksum`) and its stamp (the app properties). A save writes all three and runs the
 * write terminus; an old build's write replaces the content and the content id and leaves the
 * stamp alone (it never wrote one). A device is a realm plus its own IndexedDB factory, so two
 * devices of one family each keep their own cache and floor.
 *
 * Every entry path that reads a remote reaches the worker as `mergeRemoteEnvelope` with one of
 * two bases (syncStore / syncService, verified 2026-12-12): `baseline` (cold boot on a cache
 * hit, poll, manual refresh, save's fetch-and-merge, hydrate with null heads) or
 * `no-local-document` (cold boot on a cache miss, unlock with a key).
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as AmNew from '@automerge/automerge';
import type { FamilyDocument } from '@/types/automerge';
import type { BeanpodFileV4 } from '@/types/syncFileV4';
import { generateFamilyKey, encryptPayload } from '@/services/crypto/familyKeyService';
import { bufferToBase64 } from '@/utils/encoding';
import { loadDoc } from '../docOps';
import * as cache from '../cache';
import * as ap from '../applyAndProject';
import { decodeFloorRow, lineageKeyOf, type DriveStamp, type FloorFacts } from '../driveFloor';
import type { LineageBasis, MergeOutcome, MutationOp } from '../protocol';
import { decideHoldsDevice, setRepairNoticeSink } from '@/services/sync/staleFileRepair';
import {
  resetRestorePointsForTests,
  restoreForEvent,
  type RecordIo,
  type RestoreEnv,
} from '@/services/sync/restorePoints';
import type { RevisionStore } from '@/services/sync/storageProvider';
import { PodLineageError } from '@/services/sync/podLineage';

vi.mock('@/services/sync/providers/googleDriveProvider', () => ({
  driveMetaForPayload: () => undefined,
}));

const FAMILY = 'stale-family';
const OTHER = 'other-family';
type AnyRec = Record<string, unknown>;

let key: CryptoKey;
const sink = { pushChunk() {}, perf() {}, cachePersistFailed() {}, cacheReleased() {} };
const factories = new Map<string, IDBFactory>();

const BASELINE: LineageBasis = { kind: 'baseline', heads: null };
const NO_LOCAL: LineageBasis = { kind: 'no-local-document' };
const patchSettings = (patch: AnyRec): MutationOp => ({
  op: 'named',
  name: 'patchSettings',
  args: { patch },
});

beforeEach(async () => {
  factories.clear();
  key = await generateFamilyKey();
  await become('A', { fresh: true });
});
afterEach(async () => {
  await ap.reset({ clearing: true });
  cache.__resetCacheForTesting();
});

/** Switch to device `name` (its own IndexedDB) as a new realm on the same family key. */
async function become(name: string, opts: { fresh?: boolean } = {}): Promise<void> {
  if (!opts.fresh) await ap.flush();
  await ap.reset();
  cache.__resetCacheForTesting();
  ap.__resetApplyAndProjectForTesting();
  if (!factories.has(name)) factories.set(name, new IDBFactory());
  (globalThis as { indexedDB: IDBFactory }).indexedDB = factories.get(name)!;
  ap.configure(sink as never);
  await ap.setKey(key, FAMILY);
}

/** A first device for the family: a document with `patch`, its cache open. */
async function createFamily(patch: AnyRec): Promise<void> {
  ap.initDoc();
  await ap.openCache(FAMILY);
  ap.mutate(patchSettings(patch));
  await ap.flush();
}

/** A second device: the family's file installed from Drive, as a cold boot on a miss does. */
async function joinFrom(drive: Drive): Promise<MergeOutcome> {
  await ap.openCache(FAMILY);
  return ap.mergeRemoteEnvelope(drive.envelope!, FAMILY, NO_LOCAL, meta(drive));
}

const settings = (): AnyRec =>
  JSON.parse(JSON.stringify(loadDoc(ap.exportSnapshot().binary).settings ?? {})) as AnyRec;

function envelopeWith(encryptedPayload: string): BeanpodFileV4 {
  return {
    version: '4.0',
    familyId: FAMILY,
    familyName: 'F',
    keyId: 'k',
    wrappedKeys: {},
    passkeyWrappedKeys: {},
    inviteKeys: {},
    encryptedPayload,
  } as unknown as BeanpodFileV4;
}

async function envelopeOfBinary(binary: Uint8Array): Promise<BeanpodFileV4> {
  return envelopeWith(bufferToBase64(await encryptPayload(key, binary)));
}

interface Drive {
  envelope: BeanpodFileV4 | null;
  contentId: string | null;
  stamp: DriveStamp | null;
  writes: number;
}
const newDrive = (): Drive => ({ envelope: null, contentId: null, stamp: null, writes: 0 });
const meta = (d: Drive) => ({ stamp: d.stamp, contentId: d.contentId });

/** This device saves to Drive: the export, the stamp, the ack's content id, the write terminus. */
async function save(drive: Drive, opts: { stamp?: boolean } = {}): Promise<void> {
  const exp = await ap.exportEncryptedPayload();
  drive.writes++;
  drive.envelope = envelopeWith(exp.payload);
  drive.contentId = `md5:${String(drive.writes).padStart(4, '0')}`;
  const lineage = lineageKeyOf(exp.lineage)!;
  if (opts.stamp !== false) drive.stamp = { lineage, heads: [...exp.heads] };
  const r = await ap.noteConfirmedWrite({
    familyId: FAMILY,
    heads: exp.heads,
    lineage,
    contentId: drive.contentId,
  });
  expect(r.outcome).not.toBe('refused');
}

/** An old build overwrites the content from `binary` (what it last synced); the stamp stays. */
async function oldBuildWrites(drive: Drive, binary: Uint8Array, patch: AnyRec): Promise<void> {
  const old = AmNew.change(AmNew.load<FamilyDocument>(binary), (d) => {
    Object.assign(d.settings as unknown as AnyRec, patch);
  });
  drive.writes++;
  drive.envelope = await envelopeOfBinary(AmNew.save(old));
  drive.contentId = `md5:${String(drive.writes).padStart(4, '0')}`;
}

async function floorFacts(): Promise<FloorFacts | null> {
  const row = await cache.readDriveFloorRow();
  return decodeFloorRow(row?.payload ?? null).facts;
}

/** What `driveHoldsDevice()` decides, with Drive's current content id as the marker read. */
async function holds(drive: Drive) {
  return decideHoldsDevice({
    snapshot: await ap.readDriveFloor(),
    marker: { contentId: drive.contentId },
  });
}

const headsNow = () => [...ap.getHeads().heads];

/**
 * The family as most tests need it: device A created it and saved (stamped); then made a
 * second save. `stale` is the Drive content of the first save, which lacks the second.
 */
async function deviceWithFloor(drive: Drive): Promise<{ firstBinary: Uint8Array }> {
  await createFamily({ baseCurrency: 'USD' });
  await save(drive);
  const firstBinary = ap.exportSnapshot().binary;
  ap.mutate(patchSettings({ theme: 'dark' }));
  await ap.flush();
  await save(drive);
  return { firstBinary };
}

describe('the floor record (R2.8, R2.9)', () => {
  it('the write terminus records the exported heads and the ack content id', async () => {
    const drive = newDrive();
    await createFamily({ baseCurrency: 'USD' });
    expect(await floorFacts()).toBeNull();
    await save(drive);
    expect(await floorFacts()).toEqual({
      lineage: 'none',
      heads: [...headsNow()].sort(),
      marker: drive.contentId,
    });
    expect(await holds(drive)).toEqual({ holds: true, reason: 'drive_holds' });
  });

  it('refuses heads the document lacks, and another family', async () => {
    await createFamily({ baseCurrency: 'USD' });
    const bogus = ['f'.repeat(64)];
    expect(
      await ap.noteConfirmedWrite({
        familyId: FAMILY,
        heads: bogus,
        lineage: 'none',
        contentId: null,
      })
    ).toEqual({ outcome: 'refused', reason: 'heads-not-held' });
    expect(
      await ap.noteConfirmedWrite({
        familyId: OTHER,
        heads: headsNow(),
        lineage: 'none',
        contentId: null,
      })
    ).toEqual({ outcome: 'refused', reason: 'no-family' });
    expect(await floorFacts()).toBeNull();
  });

  it('a save whose export predates a later raise never lowers the floor', async () => {
    const drive = newDrive();
    await createFamily({ baseCurrency: 'USD' });
    const early = await ap.exportEncryptedPayload();
    ap.mutate(patchSettings({ theme: 'dark' }));
    await ap.flush();
    await save(drive);
    const raised = await floorFacts();
    const r = await ap.noteConfirmedWrite({
      familyId: FAMILY,
      heads: early.heads,
      lineage: 'none',
      contentId: 'md5:early',
    });
    expect(r.outcome).toBe('raised'); // the marker moved (cleared): Drive now has older bytes
    expect(await floorFacts()).toEqual({ ...raised, marker: null });
  });

  it('lives outside the increment range and the baseline clears; clearCache removes it', async () => {
    const drive = newDrive();
    await createFamily({ baseCurrency: 'USD' });
    await save(drive);
    const before = await floorFacts();
    await cache.clearRemoteBaseline();
    // The increment sweep: more edits, then a base write that folds the increments in.
    for (let i = 0; i < 3; i++) ap.mutate(patchSettings({ theme: i % 2 ? 'dark' : 'light' }));
    await ap.flush();
    await become('A'); // a reload: replay from the cache
    await ap.initAndLoadCache(FAMILY);
    expect(await floorFacts()).toEqual(before);
    await ap.clearCache(FAMILY);
    await ap.openCache(FAMILY);
    expect(await cache.readDriveFloorRow()).toBeNull();
  });
});

describe('a stale file on every entry path (R2.10): reported, merged, republished', () => {
  const MERGE_PATHS = [
    ['cold boot on a cache hit', BASELINE],
    ['poll', BASELINE],
    ['manual refresh', BASELINE],
    ["save's fetch-and-merge", BASELINE],
    ['hydrate', { kind: 'baseline', heads: null }],
  ] as const;

  it.each(MERGE_PATHS)('%s: behind, all local data kept, republished', async (_path, basis) => {
    const drive = newDrive();
    const { firstBinary } = await deviceWithFloor(drive);
    await oldBuildWrites(drive, firstBinary, { exchangeRateLastFetch: 'old-build' });

    const res = await ap.mergeRemoteEnvelope(drive.envelope!, FAMILY, basis, meta(drive));
    expect(res.action).toBe('merged');
    expect(res.staleFile).toMatchObject({
      driveBehind: true,
      holdsTarget: true,
      cause: 'stale_write', // the content lacks the heads its own stamp names
      hadFloor: true,
      hadStamp: true,
      eventId: expect.stringMatching(/^none\|[0-9a-f]{16}$/),
    });
    expect(res.dirty).toBe(true); // the republish is armed
    expect(settings()).toMatchObject({
      baseCurrency: 'USD',
      theme: 'dark',
      exchangeRateLastFetch: 'old-build',
    });
    // Until the republish lands, the copy is kept.
    expect((await holds(drive)).holds).toBe(false);
    await save(drive);
    expect(await holds(drive)).toEqual({ holds: true, reason: 'drive_holds' });
  });

  it('without a stamp the floor alone still catches it (no_evidence), and republishes', async () => {
    const drive = newDrive();
    const { firstBinary } = await deviceWithFloor(drive);
    await oldBuildWrites(drive, firstBinary, { exchangeRateLastFetch: 'old-build' });
    const res = await ap.mergeRemoteEnvelope(drive.envelope!, FAMILY, BASELINE, {
      contentId: drive.contentId,
    });
    expect(res.staleFile).toMatchObject({
      driveBehind: true,
      cause: 'no_evidence',
      hadStamp: false,
    });
    expect(res.dirty).toBe(true);
    expect(settings()).toMatchObject({ theme: 'dark', exchangeRateLastFetch: 'old-build' });
  });

  it.each([
    ['cold boot on a cache miss, with a stamp', 'C'],
    ['unlock with a key', 'D'],
  ])('%s: a fresh device sees it from the stamp; the target is not held', async (_path, dev) => {
    const drive = newDrive();
    const { firstBinary } = await deviceWithFloor(drive);
    await oldBuildWrites(drive, firstBinary, { exchangeRateLastFetch: 'old-build' });

    await become(dev);
    const res = await joinFrom(drive);
    expect(res.action).toBe('adopted');
    expect(res.staleFile).toMatchObject({
      driveBehind: true,
      holdsTarget: false, // the missing edit exists only on device A: WP3's restore seam
      cause: 'stale_write',
      hadFloor: false,
      hadStamp: true,
    });
    expect(res.dirty).toBe(true);
    expect(settings()).toMatchObject({ baseCurrency: 'USD', exchangeRateLastFetch: 'old-build' });
  });

  it('a newer file with an older stamp is healthy (containment, not equality)', async () => {
    const drive = newDrive();
    await deviceWithFloor(drive);
    const olderStamp = drive.stamp!;
    ap.mutate(patchSettings({ theme: 'light' }));
    await ap.flush();
    await save(drive, { stamp: false }); // e.g. a property-limit fallback: the content moved on
    drive.stamp = olderStamp;

    await become('B');
    const res = await joinFrom(drive);
    expect(res.staleFile).toMatchObject({ driveBehind: false, holdsTarget: true, hadStamp: true });
    expect(res.dirty).toBe(false);
  });

  it('a stamp from another lineage is no evidence', async () => {
    const drive = newDrive();
    const { firstBinary } = await deviceWithFloor(drive);
    await oldBuildWrites(drive, firstBinary, {});
    drive.stamp = { lineage: 'other:3', heads: drive.stamp!.heads };
    await become('B');
    const res = await joinFrom(drive);
    expect(res.staleFile).toMatchObject({ driveBehind: false, hadStamp: false });
  });
});

describe('the first attempt’s defects', () => {
  it('1: a provider install after a cold-boot detection does not lose the fact', async () => {
    const drive = newDrive();
    const { firstBinary } = await deviceWithFloor(drive);
    await oldBuildWrites(drive, firstBinary, {});
    // Cold boot: the cache opens, then the remote merges and is found behind.
    await become('A');
    await ap.initAndLoadCache(FAMILY);
    const first = await ap.mergeRemoteEnvelope(drive.envelope!, FAMILY, BASELINE, meta(drive));
    expect(first.staleFile?.driveBehind).toBe(true);
    // What a provider install does to the open guard: the baseline cleared and re-noted, and
    // a fresh realm. Nothing about "behind" is stored, so nothing can be wiped.
    await cache.clearRemoteBaseline();
    ap.noteRemoteBaseline('ver:1');
    await become('A');
    await ap.initAndLoadCache(FAMILY);
    const again = await ap.mergeRemoteEnvelope(drive.envelope!, FAMILY, BASELINE, meta(drive));
    expect(again.staleFile).toMatchObject({ driveBehind: true, holdsTarget: true });
    expect(again.dirty).toBe(true);
    expect(settings()).toMatchObject({ theme: 'dark' });
  });

  it('2: a compacted remote after a detection meets the lineage guard exactly as without a floor', async () => {
    const drive = newDrive();
    const { firstBinary } = await deviceWithFloor(drive);
    await oldBuildWrites(drive, firstBinary, {});
    const detected = await ap.mergeRemoteEnvelope(drive.envelope!, FAMILY, BASELINE, meta(drive));
    expect(detected.staleFile?.driveBehind).toBe(true);
    await ap.flush();
    const local = ap.exportSnapshot().binary;

    // A compacted remote: a rebuilt document on a new lineage.
    const compacted = AmNew.change(
      AmNew.from<AnyRec>(JSON.parse(JSON.stringify(loadDoc(local))) as AnyRec),
      (d) => {
        d.podLineage = { id: 'compacted-lineage', seq: 1 };
      }
    );
    const remote = await envelopeOfBinary(AmNew.save(compacted));
    const basis: LineageBasis = { kind: 'baseline', heads: ['0'.repeat(64)] }; // a dirty device

    const outcome = async () => {
      try {
        const r = await ap.mergeRemoteEnvelope(remote, FAMILY, basis, { contentId: 'md5:c' });
        return { action: r.action, dirty: r.dirty };
      } catch (e) {
        return { threw: (e as Error).name, message: (e as Error).message };
      }
    };
    const withFloor = await outcome();

    // The control: the same document on a device with no floor at all.
    await become('control');
    await ap.openCache(FAMILY);
    ap.loadSnapshot(local);
    expect(await floorFacts()).toBeNull();
    const withoutFloor = await outcome();
    expect(withFloor).toEqual(withoutFloor);
    expect(withFloor).not.toMatchObject({ action: 'adopted' });
  });

  it('3: sign-out, Clear Data and eviction keep the copy while Drive holds less', async () => {
    const drive = newDrive();
    const { firstBinary } = await deviceWithFloor(drive);
    expect(await holds(drive)).toEqual({ holds: true, reason: 'drive_holds' });
    await oldBuildWrites(drive, firstBinary, {});
    // Before any merge: Drive's content id is not the floor's write marker.
    expect(await holds(drive)).toEqual({ holds: false, reason: 'drive_changed' });
    // After the merge found it behind, and before the republish lands.
    await ap.mergeRemoteEnvelope(drive.envelope!, FAMILY, BASELINE, meta(drive));
    expect((await holds(drive)).holds).toBe(false);
    // The baseline's uncertainty clears change nothing (the predicate never reads it).
    await cache.clearRemoteBaseline();
    expect((await holds(drive)).holds).toBe(false);
  });

  it('5: a family switch mid-merge cannot carry one family’s floor into another', async () => {
    const drive = newDrive();
    const { firstBinary } = await deviceWithFloor(drive);
    await oldBuildWrites(drive, firstBinary, {});
    const floorA = await floorFacts();

    // The raise runs after the merge's awaits; another family's database opens first.
    const real = cache.updateDriveFloorRow;
    const spy = vi.spyOn(cache, 'updateDriveFloorRow').mockImplementation(async (fid, decide) => {
      await cache.initPersistenceDB(OTHER);
      return real(fid, decide);
    });
    const res = await ap.mergeRemoteEnvelope(drive.envelope!, FAMILY, BASELINE, meta(drive));
    spy.mockRestore();
    expect(res.staleFile).toMatchObject({ driveBehind: true, floorIoFailed: 'write' });
    expect(await cache.readDriveFloorRow()).toBeNull(); // nothing landed in the other family
    await cache.initPersistenceDB(FAMILY);
    expect(await floorFacts()).toEqual(floorA); // and the family's own floor is untouched
  });

  it('5: a merge for another family is never judged against, or raises, the open floor', async () => {
    const drive = newDrive();
    const { firstBinary } = await deviceWithFloor(drive);
    await oldBuildWrites(drive, firstBinary, {});
    const floorA = await floorFacts();
    const other = { ...drive.envelope!, familyId: OTHER } as BeanpodFileV4;
    const res = await ap.mergeRemoteEnvelope(other, OTHER, NO_LOCAL, { contentId: 'md5:x' });
    // Judged against A's floor this file would be behind (no_evidence); it is judged alone.
    expect(res.staleFile).toMatchObject({ hadFloor: false, driveBehind: false });
    expect(res.staleFile?.floorRaised).toBeUndefined();
    expect(await floorFacts()).toEqual(floorA);
  });
});

describe('R7: two current devices saving in the same window', () => {
  it('both keep their changes; the overwritten device re-merges and republishes', async () => {
    const drive = newDrive();
    await createFamily({ baseCurrency: 'USD' });
    await save(drive);
    await become('B');
    await joinFrom(drive);
    await ap.flush();

    // Both edit before either sees the other's save.
    await become('A');
    await ap.initAndLoadCache(FAMILY);
    ap.mutate(patchSettings({ theme: 'dark' }));
    await save(drive); // A lands first ...
    await become('B');
    await ap.initAndLoadCache(FAMILY);
    ap.mutate(patchSettings({ exchangeRateLastFetch: 'from-b' }));
    await save(drive); // ... and B's save (no merge in between) overwrites it.

    // A cannot delete its copy now: Drive no longer has A's edit.
    await become('A');
    await ap.initAndLoadCache(FAMILY);
    expect((await holds(drive)).holds).toBe(false);
    const a = await ap.mergeRemoteEnvelope(drive.envelope!, FAMILY, BASELINE, meta(drive));
    expect(a.staleFile).toMatchObject({
      driveBehind: true,
      holdsTarget: true,
      cause: 'overwrite_race', // the content holds its own stamp, but not A's floor
    });
    expect(a.dirty).toBe(true);
    expect(settings()).toMatchObject({ theme: 'dark', exchangeRateLastFetch: 'from-b' });
    await save(drive);

    await become('B');
    await ap.initAndLoadCache(FAMILY);
    const b = await ap.mergeRemoteEnvelope(drive.envelope!, FAMILY, BASELINE, meta(drive));
    expect(b.staleFile).toMatchObject({ driveBehind: false });
    expect(settings()).toMatchObject({ theme: 'dark', exchangeRateLastFetch: 'from-b' });
  });
});

describe('restore points (WP3, R3.14 and R3.15) against the real worker merge', () => {
  /** The floor row's sub-records through the worker, as `restorePoints.workerRecords` reaches them. */
  const records: RecordIo = {
    read: (familyId, k) => ap.floorRecord({ familyId, key: k }),
    write: (familyId, k, next, expectedJson) =>
      ap.floorRecord({ familyId, key: k, write: { next, expectedJson } }),
  };

  /** Drive's revision list for the file: every write, oldest first. */
  function revisionStore(texts: string[]): RevisionStore & { reads: string[] } {
    const reads: string[] = [];
    return {
      reads,
      list: async () =>
        texts.map((t, i) => ({
          id: `r${i + 1}`,
          modifiedTime: null,
          keepForever: false,
          size: t.length,
        })),
      read: async (id) => {
        reads.push(id);
        return texts[Number(id.slice(1)) - 1] ?? null;
      },
      pin: async () => {},
      delete: async () => {},
      headRevisionId: async () => `r${texts.length}`,
    };
  }

  const payloadOnly = (envelope: BeanpodFileV4, basis: LineageBasis = BASELINE) =>
    ap.mergeRemoteEnvelope(envelope, FAMILY, basis, undefined, true);

  it('a payload-only merge merges, skips the floor, and starts no second restore', async () => {
    const drive = newDrive();
    const { firstBinary } = await deviceWithFloor(drive);
    await oldBuildWrites(drive, firstBinary, { exchangeRateLastFetch: 'old-build' });
    const floorBefore = await floorFacts();
    const res = await payloadOnly(drive.envelope!);
    expect(res.action).toBe('merged');
    expect(res.staleFile).toBeUndefined();
    expect(await floorFacts()).toEqual(floorBefore);
    expect(settings()).toMatchObject({ theme: 'dark', exchangeRateLastFetch: 'old-build' });
  });

  it('refuses another lineage, and never installs wholesale', async () => {
    const drive = newDrive();
    const { firstBinary } = await deviceWithFloor(drive);
    const other = AmNew.change(AmNew.load<FamilyDocument>(firstBinary), (d) => {
      (d as unknown as AnyRec).podLineage = { id: 'L-other', seq: 1 };
    });
    const before = settings();
    await expect(payloadOnly(await envelopeOfBinary(AmNew.save(other)))).rejects.toBeInstanceOf(
      PodLineageError
    );
    await expect(payloadOnly(drive.envelope!, NO_LOCAL)).rejects.toThrow(/never installs/);
    expect(settings()).toEqual(before);
  });

  it('a sub-record survives the floor raise, stays per family, and outlives a reload', async () => {
    const drive = newDrive();
    await createFamily({ baseCurrency: 'USD' });
    expect(await records.write(FAMILY, 'pin', { checkedAt: 1 }, null)).toEqual({
      ok: true,
      value: { checkedAt: 1 },
      written: true,
    });
    await save(drive); // the facts writer carries the sub-record through
    expect(await floorFacts()).not.toBeNull();
    expect(await records.read(FAMILY, 'pin')).toMatchObject({ ok: true, value: { checkedAt: 1 } });
    // Compare-and-set: a stale expectation writes nothing.
    expect(
      await records.write(FAMILY, 'pin', { checkedAt: 2 }, JSON.stringify({ checkedAt: 0 }))
    ).toMatchObject({ ok: true, written: false, value: { checkedAt: 1 } });
    expect(await records.read(OTHER, 'pin')).toEqual({ ok: false, reason: 'no-family' });
    await become('A');
    await ap.initAndLoadCache(FAMILY);
    expect(await records.read(FAMILY, 'pin')).toMatchObject({ ok: true, value: { checkedAt: 1 } });
  });

  it('a fresh device on a stale file restores the missing edit from a revision, once', async () => {
    const drive = newDrive();
    const texts: string[] = [];
    await createFamily({ baseCurrency: 'USD' });
    await save(drive);
    texts.push(JSON.stringify(drive.envelope));
    const firstBinary = ap.exportSnapshot().binary;
    ap.mutate(patchSettings({ theme: 'dark' }));
    await ap.flush();
    await save(drive);
    texts.push(JSON.stringify(drive.envelope)); // the only copy of `theme: dark` on Drive
    await oldBuildWrites(drive, firstBinary, { exchangeRateLastFetch: 'old-build' });
    texts.push(JSON.stringify(drive.envelope));

    await become('C');
    const res = await joinFrom(drive);
    expect(res.staleFile).toMatchObject({ holdsTarget: false });
    const check = res.staleFile!;
    expect(check.target?.length).toBeGreaterThan(0);

    const notices: unknown[] = [];
    setRepairNoticeSink((n) => notices.push(n));
    const store = revisionStore(texts);
    let merges = 0;
    const env: RestoreEnv = {
      store,
      now: () => Date.now(),
      stillCurrent: () => true,
      merge: async (e) => {
        merges++;
        await payloadOnly(e);
      },
      holds: async (t) => ap.hasHeads([...t]).has,
      save: async () => {
        await save(drive);
        return true;
      },
    };
    const event = {
      familyId: FAMILY,
      eventId: check.eventId!,
      cause: check.cause!,
      missing: check.missing ?? 0,
      target: check.target!,
    };
    await restoreForEvent(event, { records, resolve: async () => env });

    expect(store.reads).toEqual(['r3', 'r2']); // newest first; stopped once held
    expect(ap.hasHeads(check.target!).has).toBe(true);
    expect(settings()).toMatchObject({
      baseCurrency: 'USD',
      theme: 'dark',
      exchangeRateLastFetch: 'old-build',
    });
    expect(notices).toEqual([{ kind: 'restore', familyId: FAMILY, eventId: check.eventId }]);
    // The restore's save published it: a fresh device reads the edit straight from Drive.
    await become('D');
    const fresh = await joinFrom(drive);
    expect(fresh.staleFile).toMatchObject({ driveBehind: false });
    expect(settings()).toMatchObject({ theme: 'dark', exchangeRateLastFetch: 'old-build' });

    // A reload: the record says this event ended, so it never runs again.
    resetRestorePointsForTests();
    await become('C');
    await ap.initAndLoadCache(FAMILY);
    const stored = await records.read(FAMILY, 'repair');
    expect(stored).toMatchObject({ ok: true, value: { ended: [check.eventId], pending: null } });
    await restoreForEvent(event, { records, resolve: async () => env });
    expect(merges).toBe(2);
    expect(notices).toHaveLength(1);
    setRepairNoticeSink(null);
  });
});
