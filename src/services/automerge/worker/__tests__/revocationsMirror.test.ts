/**
 * The document's revocation mirror (stale-file protection R5.23): the `revocations` root map,
 * its one writer (`recordRevocations`) and its one reader (`documentRevocations`), driven
 * through the REAL doc layer. Also pins what a build older than the mirror does with a document
 * that has the map, the same way `crossVersionCompat.test.ts` pins an unknown collection.
 */
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import * as Automerge from '@automerge/automerge';
import type { FamilyDocument } from '@/types/automerge';
import type { EnvelopeTombstone } from '@/types/syncFileV4';
import { epochRevocationKey, revocationKey } from '@/services/sync/envelopeMerge';
import { applyMutation, getHeads, migrateDoc, touchedBetween } from '../docOps';
import { documentRevocations, registerRevocationOps } from '../revocationsMirror';
import { RECORD_REVOCATIONS_OP, type MutationOp } from '../protocol';
import { isImmutableString, setScalarMint } from '../scalarStrings';
import { apply, seeded, type Doc } from './twoDevices';

beforeAll(() => registerRevocationOps());
afterEach(() => setScalarMint(null));

const record = (tombstones: Record<string, EnvelopeTombstone>): MutationOp => ({
  op: 'named',
  name: RECORD_REVOCATIONS_OP,
  args: { tombstones },
});

const EPOCH_KEY = epochRevocationKey('member', 'm1', Date.parse('2026-10-01T00:00:00.000Z'));
const PINNED_KEY = revocationKey('wrappedKeys', 'm1', 'w1');
const TOMBSTONES: Record<string, EnvelopeTombstone> = {
  [EPOCH_KEY]: { revokedAt: '2026-10-01T00:00:00.000Z' },
  [PINNED_KEY]: { revokedAt: '2026-10-01T00:00:00.000Z', wrapped: 'w1', revokedBy: 'm0' },
};
const todo = (id: string): MutationOp => ({
  op: 'set',
  collection: 'todos',
  id,
  entity: { id, title: 'buy beans' },
});

describe('the revocations root map', () => {
  it('is created by its stored migration change: two devices that migrated apart hold ONE map', () => {
    const a = apply(
      migrateDoc(Automerge.init<FamilyDocument>()),
      record({ [EPOCH_KEY]: TOMBSTONES[EPOCH_KEY]! })
    );
    const b = apply(
      migrateDoc(Automerge.init<FamilyDocument>()),
      record({ [PINNED_KEY]: TOMBSTONES[PINNED_KEY]! })
    );
    const merged = Automerge.merge(Automerge.clone(a), b) as Doc;
    expect(Automerge.getConflicts(merged, 'revocations')).toBeUndefined();
    expect(documentRevocations(merged)).toEqual({
      revocations: TOMBSTONES,
      present: true,
      unreadable: 0,
    });
  });

  it('records grow-only: a key already held is kept as it is, and a repeat writes nothing', () => {
    const once = apply(seeded(), record(TOMBSTONES));
    const repeat = applyMutation(
      once,
      record({ [EPOCH_KEY]: { revokedAt: '2026-12-01T00:00:00.000Z' } })
    );
    expect(repeat.result).toEqual({ written: 0 });
    expect(getHeads(repeat.doc)).toEqual(getHeads(once));
    expect(documentRevocations(repeat.doc).revocations).toEqual(TOMBSTONES);
  });

  it('writes no projection delta, and this build skips the root when it diffs a merge', () => {
    const doc = seeded();
    const after = applyMutation(doc, record(TOMBSTONES));
    expect(after.result).toEqual({ written: 2 });
    expect(touchedBetween(after.doc, getHeads(doc), getHeads(after.doc))).toEqual({
      touched: new Map(),
      settingsChanged: false,
    });
  });

  it('reads back plain strings when the scalar writer wrote them (#124)', () => {
    setScalarMint((s) => new Automerge.ImmutableString(s));
    const doc = apply(seeded(), record(TOMBSTONES));
    const raw = (doc as unknown as { revocations: Record<string, Record<string, unknown>> })
      .revocations[PINNED_KEY]!;
    expect(isImmutableString(raw.revokedAt)).toBe(true);
    expect(isImmutableString(raw.wrapped)).toBe(true);
    expect(isImmutableString(raw.revokedBy)).toBe(true);
    expect(documentRevocations(doc).revocations).toEqual(TOMBSTONES);
  });

  it('a document without the map: absent on read, and the write throws so its caller reports it', () => {
    const unmigrated = Automerge.change(Automerge.init<FamilyDocument>(), (d) => {
      (d as unknown as Record<string, unknown>).todos = {};
    });
    expect(documentRevocations(unmigrated)).toEqual({
      revocations: {},
      present: false,
      unreadable: 0,
    });
    expect(documentRevocations(null).present).toBe(false);
    expect(() => applyMutation(unmigrated, record(TOMBSTONES))).toThrow(/no revocations map/);
  });

  it('an entry that is not a tombstone is counted as unreadable, never thrown', () => {
    const doc = Automerge.change(apply(seeded(), record(TOMBSTONES)), (d) => {
      (d as unknown as { revocations: Record<string, unknown> }).revocations.bad = { nope: 1 };
    });
    const read = documentRevocations(doc);
    expect(read.unreadable).toBe(1);
    expect(read.revocations).toEqual(TOMBSTONES);
  });
});

// ─── A build older than the mirror ────────────────────────────────────────────────────────
//
// The SAME `docOps` source, loaded fresh with `NON_COLLECTION_KEYS` / `MIGRATED_ROOT_KEYS` as a
// build before the mirror had them (without `revocations`).

type OldDocOps = typeof import('../docOps');

async function loadPreMirrorDocOps(): Promise<OldDocOps> {
  vi.resetModules();
  vi.doMock('@/types/automerge', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/types/automerge')>();
    return {
      ...actual,
      NON_COLLECTION_KEYS: actual.NON_COLLECTION_KEYS.filter((k) => k !== 'revocations'),
      MIGRATED_ROOT_KEYS: actual.MIGRATED_ROOT_KEYS.filter((k) => k !== 'revocations'),
    };
  });
  const ops = await import('../docOps');
  vi.doUnmock('@/types/automerge');
  vi.resetModules();
  return ops;
}

describe('a build older than the mirror meeting a document that has it', () => {
  let oldOps: OldDocOps;
  beforeAll(async () => {
    oldOps = await loadPreMirrorDocOps();
  });

  it('really does not know the root: it never creates the map', () => {
    const d = oldOps.migrateDoc(Automerge.init<FamilyDocument>());
    expect((d as { revocations?: unknown }).revocations).toBeUndefined();
  });

  it('projects, falls back to a full rebuild on a revocation write, keeps writing, and the map survives', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      // An older device's pod; a current device migrates it and records a revocation.
      const older = oldOps.applyMutation(
        oldOps.migrateDoc(Automerge.init<FamilyDocument>()),
        todo('t1')
      ).doc;
      let current = apply(migrateDoc(Automerge.clone(older)), record(TOMBSTONES));

      // The older device merges that in: its incremental diff cannot place the unknown root,
      // so it answers `null` (the caller then rebuilds the full projection), which still works.
      const before = oldOps.getHeads(older);
      let onOld = oldOps.mergeDocs(Automerge.clone(older), current).doc;
      expect(oldOps.touchedBetween(onOld, before, oldOps.getHeads(onOld))).toBeNull();
      const names = oldOps
        .buildFullProjection(onOld)
        .flatMap((x) => (x.kind === 'bulk' ? [x.collection] : []));
      expect(names).toContain('todos');

      // It keeps writing, and the map rides through its history and back.
      onOld = oldOps.applyMutation(onOld, todo('t2')).doc;
      current = oldOps.mergeDocs(current, onOld).doc;
      expect(documentRevocations(current).revocations).toEqual(TOMBSTONES);
      expect(documentRevocations(onOld).revocations).toEqual(TOMBSTONES);
    } finally {
      warn.mockRestore();
    }
  });
});
