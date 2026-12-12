// @vitest-environment node
/**
 * `planTokenHistory` and the `findPastPlanTokens` realm op (#95 WP2): the values `settings.planToken`
 * has held in a document's history, the last source of `planTokenRecovery`. Pinned on real
 * Automerge documents built by the production `docOps`, and for the S1 write by the 3.2.6 engine
 * the wiping build shipped (`AmOld`; only BYTES cross the version boundary):
 *   - the S1 incident: a token written per key, then an old build's whole-settings write without
 *     it, merged: a current merge heals it back (stale-file protection R4.16); merged by a build
 *     without the heal, it is gone from the state; either way it is found in the history (the
 *     recovery fallback);
 *   - every write form: text (writer off), scalar (writer on), inside a map a whole-object
 *     assignment created, inside a large write;
 *   - several tokens newest first, each once, capped; no token ever; a compacted document
 *     (history gone: an empty list, no throw); the word inside a text value is not a token;
 *   - the realm op reads only the resident family's document.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as AmNew from '@automerge/automerge';
import * as AmOld from '@automerge/automerge-legacy';
import type { FamilyDocument } from '@/types/automerge';
import { mergeDocs, migrateDoc, saveDoc } from '../docOps';
import { setScalarMint, str } from '../scalarStrings';
import { NoDocumentLoadedError, type MutationOp } from '../protocol';
import { PAST_PLAN_TOKENS_LIMIT, scanPastPlanTokens } from '../planTokenHistory';
import {
  __resetApplyAndProjectForTesting,
  compactDoc,
  configure,
  dispatch,
  loadSnapshot,
  openCache,
  setKey,
} from '../applyAndProject';
import { __resetCacheForTesting } from '../cache';
import { apply, converge, fork, seeded } from './twoDevices';

type Doc = AmNew.Doc<FamilyDocument>;
type AnyRec = Record<string, unknown>;

/** Invented values only. */
const T1 = 'tok-hist-test-0001';
const T2 = 'tok-hist-test-0002';
const T3 = 'tok-hist-test-0003';
const FAM = 'fam-history-1';

const raw = (doc: { settings?: unknown }): AnyRec => (doc.settings ?? {}) as AnyRec;
const tokensIn = (doc: Doc, limit?: number) => scanPastPlanTokens(doc, limit).tokens;
const mint = (s: string) => new AmNew.ImmutableString(s);
const patchSettings = (patch: AnyRec): MutationOp => ({
  op: 'named',
  name: 'patchSettings',
  args: { patch },
});
const setSettings = (settings: unknown): MutationOp => ({
  op: 'named',
  name: 'setSettings',
  args: { settings },
});

/** A family whose settings map already exists, as every real family's does. */
function family(): Doc {
  return seeded([
    setSettings({
      id: 'app_settings',
      baseCurrency: 'USD',
      theme: 'light',
      exchangeRates: [],
      updatedAt: '2026-07-01T00:00:00.000Z',
    }),
  ]);
}

type Merge = (into: Doc, remote: Doc) => Doc;
/** The production merge, heal included (stale-file protection R4.16). */
const withHeal: Merge = (into, remote) => mergeDocs(into, remote).doc;
/** A merge by a build without the heal (every build before it): the orphaned value stays lost. */
const withoutHeal: Merge = (into, remote) => migrateDoc(AmNew.merge(into, remote));

/**
 * What build 0.9.6R1 did, on its own engine: a JSON copy of the settings it could see in `from`
 * (its last sync), reshaped by `make`, assigned WHOLE. Merged into `into` by `merge` (the
 * production merge unless a test needs the value to stay lost).
 */
function oldBuildWrite(
  into: Doc,
  from: Uint8Array,
  make: (seen: AnyRec) => AnyRec,
  merge: Merge = withHeal
): Doc {
  const old = AmOld.load<FamilyDocument>(from);
  const seen = JSON.parse(JSON.stringify(old.settings ?? {})) as AnyRec;
  const next = AmOld.change(old, (d) => {
    (d as unknown as AnyRec).settings = make(seen);
  });
  return merge(into, AmNew.load<FamilyDocument>(AmOld.save(next)));
}

const withoutToken = (seen: AnyRec): AnyRec => {
  const next = { ...seen };
  delete next.planToken;
  return next;
};

/** The S1 incident: the token written per key, then wiped by a stale whole-settings write. */
function s1(writerOn = false, merge: Merge = withHeal): Doc {
  const origin = family();
  const staleCache = saveDoc(origin); // the old device last synced here
  if (writerOn) setScalarMint(mint);
  const current = apply(AmNew.clone(origin), patchSettings({ planToken: T1 }));
  setScalarMint(null);
  return oldBuildWrite(
    current,
    staleCache,
    (seen) => ({ ...seen, exchangeRateLastFetch: '2026-12-07T16:49:00.000Z' }),
    merge
  );
}

/** As the worker holds a document: loaded from bytes, not the handle that wrote it. */
const reloaded = (doc: Doc): Doc => AmNew.load<FamilyDocument>(saveDoc(doc));

/** What compaction installs: the current state as ONE change, the history before it gone. */
const compacted = (doc: Doc): Doc =>
  AmNew.from(JSON.parse(JSON.stringify(AmNew.toJS(doc))) as AnyRec) as unknown as Doc;

beforeEach(() => setScalarMint(null));
afterEach(() => setScalarMint(null));

describe('scanPastPlanTokens', () => {
  it.each([
    ['as text (scalar writer off)', false],
    ['as a scalar (scalar writer on)', true],
  ])(
    'S1: a token written per key %s, then wiped by an old build, is healed and found in the history',
    (_form, writerOn) => {
      const merged = s1(writerOn);
      expect(str(raw(merged).planToken)).toBe(T1); // the merge healed it (R4.16)
      expect(tokensIn(reloaded(merged))).toEqual([T1]);
      // Merged by a build without the heal it stays lost, and the history still finds it.
      const lost = s1(writerOn, withoutHeal);
      expect(raw(lost).planToken).toBeUndefined();
      expect(tokensIn(reloaded(lost))).toEqual([T1]);
    }
  );

  it('S1 between two current devices (the concurrent whole write): healed, and found in the history', () => {
    const { a, b } = fork(family());
    const { a: merged } = converge(
      apply(a, patchSettings({ planToken: T1 })),
      apply(b, setSettings({ id: 'app_settings', baseCurrency: 'GBP' }))
    );
    expect(str(raw(merged).planToken)).toBe(T1);
    expect(tokensIn(merged)).toEqual([T1]);
  });

  it('a token set by a whole-object write (inside the map it created) is found once a later write drops it', () => {
    const origin = family();
    // The old engine assigns the whole settings, token included, as one new map.
    const viaOld = oldBuildWrite(origin, saveDoc(origin), (seen) => ({ ...seen, planToken: T1 }));
    expect(raw(viaOld).planToken).toBeDefined();
    // Merged without the heal (a current merge would restore the omitted kept key, R4.16).
    const wipedOld = oldBuildWrite(viaOld, saveDoc(viaOld), withoutToken, withoutHeal);
    expect(raw(wipedOld).planToken).toBeUndefined();
    expect(tokensIn(wipedOld)).toEqual([T1]);

    // The current engine's whole-object `setSettings` carrying a token writes it the same way.
    const viaNew = apply(family(), setSettings({ id: 'app_settings', planToken: T2 }));
    const wipedNew = oldBuildWrite(viaNew, saveDoc(viaNew), withoutToken, withoutHeal);
    expect(tokensIn(reloaded(wipedNew))).toEqual([T2]);
  });

  it('several tokens: newest first, each value once, whatever form wrote it', () => {
    let doc = apply(family(), patchSettings({ planToken: T1 })); // text
    setScalarMint(mint);
    doc = apply(doc, patchSettings({ planToken: T2 })); // scalar
    setScalarMint(null);
    doc = oldBuildWrite(doc, saveDoc(doc), (seen) => ({ ...seen, planToken: T3 })); // whole object
    doc = apply(doc, patchSettings({ planToken: T1 })); // T1 again: now the newest
    doc = oldBuildWrite(doc, saveDoc(doc), withoutToken);
    expect(tokensIn(reloaded(doc))).toEqual([T1, T3, T2]);
  });

  it(`returns at most the ${PAST_PLAN_TOKENS_LIMIT} newest, or the limit asked`, () => {
    let doc = family();
    const written = Array.from({ length: 7 }, (_, i) => `tok-hist-cap-${i}`);
    for (const token of written) doc = apply(doc, patchSettings({ planToken: token }));
    const newest = [...written].reverse();
    expect(tokensIn(doc)).toEqual(newest.slice(0, PAST_PLAN_TOKENS_LIMIT));
    expect(tokensIn(doc, 2)).toEqual(newest.slice(0, 2));
  });

  it('a document that never held a token, and an empty one, yield nothing', () => {
    const doc = apply(family(), patchSettings({ theme: 'dark' }));
    expect(scanPastPlanTokens(doc)).toEqual({ tokens: [], changes: expect.any(Number) });
    expect(scanPastPlanTokens(AmNew.init())).toEqual({ tokens: [], changes: 0 });
  });

  it('a compacted document: the history before it is gone, so a wiped token is not found, and nothing throws', () => {
    const wiped = compacted(s1(false, withoutHeal));
    expect(AmNew.getAllChanges(wiped)).toHaveLength(1);
    expect(tokensIn(wiped)).toEqual([]);
    // A token the compacted state still holds was written by the rebuild itself.
    expect(tokensIn(compacted(apply(family(), patchSettings({ planToken: T1 }))))).toEqual([T1]);
  });

  it('reads only ops keyed planToken: the word inside a text value is not a token', () => {
    const doc = apply(family(), patchSettings({ theme: 'planToken' }), {
      op: 'set',
      collection: 'todos',
      id: 'n1',
      entity: { id: 'n1', title: 'planToken tok-x' },
    });
    expect(tokensIn(doc)).toEqual([]);
  });

  it('finds a token inside a large whole-object write', () => {
    const rates = Array.from({ length: 400 }, (_, i) => ({ from: 'USD', to: `C${i}`, rate: i }));
    const origin = family();
    const big = oldBuildWrite(origin, saveDoc(origin), (seen) => ({
      ...seen,
      exchangeRates: rates,
      planToken: T1,
    }));
    const wiped = oldBuildWrite(big, saveDoc(big), withoutToken);
    expect(tokensIn(reloaded(wiped))).toEqual([T1]);
  });
});

describe('findPastPlanTokens (the realm op)', () => {
  beforeEach(() => {
    __resetApplyAndProjectForTesting();
    configure({
      pushChunk: () => {},
      perf: () => {},
      cachePersistFailed: () => {},
      cacheReleased: () => {},
    });
  });

  afterEach(() => {
    __resetApplyAndProjectForTesting();
    __resetCacheForTesting();
  });

  /** The incident document as a build without the heal left it, resident for `FAM`. */
  async function resident(): Promise<void> {
    const { generateFamilyKey } = await import('@/services/crypto/familyKeyService');
    loadSnapshot(saveDoc(s1(false, withoutHeal)));
    await setKey(await generateFamilyKey(), FAM);
    await openCache(FAM);
  }

  it("reads the resident family's history, and nothing for another family", async () => {
    await resident();
    const mine = (await dispatch('findPastPlanTokens', { familyId: FAM })).result;
    expect(mine).toMatchObject({ familyMatch: true, tokens: [T1] });
    expect((mine as { changes: number }).changes).toBeGreaterThan(1);

    const other = (await dispatch('findPastPlanTokens', { familyId: 'fam-history-2' })).result;
    expect(other).toEqual({ familyMatch: false, tokens: [], changes: 0, durationMs: 0 });
  });

  it('after a compaction the history is gone: an empty list, no throw', async () => {
    await resident();
    compactDoc();
    const after = (await dispatch('findPastPlanTokens', { familyId: FAM })).result;
    expect(after).toMatchObject({ familyMatch: true, tokens: [], changes: 1 });
  });

  it('refuses when no document is loaded', async () => {
    await expect(dispatch('findPastPlanTokens', { familyId: FAM })).rejects.toBeInstanceOf(
      NoDocumentLoadedError
    );
  });
});
