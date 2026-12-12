// @vitest-environment node
/**
 * The heal of displaced maps (stale-file protection R4.16 to R4.19, `healDisplaced.ts`).
 *
 *  1. `planHeal`, the three-way rule, as a table over plain maps (no document).
 *  2. The merge-time heal inside the production `mergeDocs`, against writes the 3.2.6 engine the
 *     July builds shipped makes (`AmOld`; only BYTES cross the version boundary): settings and
 *     `loan` at depth 2, the reports for arrays and entities, two healers, a revert after a heal,
 *     a late writer through the heads ledger, two devices creating settings at once.
 *  3. The history scan on a wholesale install, its time bound and its resume cursor.
 *  4. The no-displacement fast path's cost.
 * All values are invented.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import * as AmNew from '@automerge/automerge';
import * as AmOld from '@automerge/automerge-legacy';
import type { FamilyDocument } from '@/types/automerge';
import { __resetNamedOpsForTesting, getHeads, mergeDocs, saveDoc } from '../docOps';
import {
  captureForHeal,
  healAfterMerge,
  healHistory,
  planHeal,
  SET_SETTINGS_KEPT_KEYS,
  type ScanCursor,
} from '../healDisplaced';
import type { MutationOp } from '../protocol';
import { setScalarMint } from '../scalarStrings';
import { apply, seeded } from './twoDevices';

type Doc = AmNew.Doc<FamilyDocument>;
type AnyRec = Record<string, unknown>;

const plain = (v: unknown): AnyRec => JSON.parse(JSON.stringify(v ?? {})) as AnyRec;
const S = (d: Doc): AnyRec => plain((d as unknown as AnyRec).settings);
const ledgerOf = (d: Doc): AnyRec => plain((d as unknown as AnyRec).healLedger);
const loanOf = (d: Doc): AnyRec =>
  plain((((d as unknown as AnyRec).assets as AnyRec).as1 as AnyRec).loan);

const setSettings = (settings: unknown): MutationOp => ({
  op: 'named',
  name: 'setSettings',
  args: { settings },
});
const patchSettings = (patch: AnyRec, deleteKeys?: string[]): MutationOp => ({
  op: 'named',
  name: 'patchSettings',
  args: { patch, ...(deleteKeys ? { deleteKeys } : {}) },
});

const LOAN = { hasLoan: true, loanAmount: 300000, outstandingBalance: 250000, lender: 'Bank X' };

/** The common ancestor: a settings map, an asset with a loan and photos, a todo. */
function family(): Doc {
  return seeded([
    setSettings({
      id: 'app_settings',
      baseCurrency: 'USD',
      theme: 'light',
      locale: 'en-US',
      weekStartsOn: 'monday',
      exchangeRates: [{ from: 'USD', to: 'SGD', rate: 1.35 }],
      aiApiKeys: { claude: 'k-c-0', openai: 'k-o-0' },
      updatedAt: '2026-07-01T00:00:00.000Z',
    }),
    {
      op: 'set',
      collection: 'assets',
      id: 'as1',
      entity: { id: 'as1', name: 'House', currentValue: 500000, loan: LOAN, photoIds: ['p1'] },
    },
  ]);
}

/** An old build's whole-settings write (0.9.6R1 `setSettings`), on its own engine. */
function oldSettingsWrite(from: Uint8Array, make: (seen: AnyRec) => AnyRec, actor?: string): Doc {
  const old = AmOld.load<FamilyDocument>(from, actor);
  const seen = JSON.parse(JSON.stringify(old.settings ?? {})) as AnyRec;
  const next = AmOld.change(old, (d) => {
    (d as unknown as AnyRec).settings = make(seen);
  });
  return AmNew.load<FamilyDocument>(AmOld.save(next));
}

/** An old build's `patch` (every top-level key assigned whole), on its own engine. */
function oldPatch(
  from: Uint8Array,
  collection: string,
  id: string,
  patch: AnyRec,
  actor?: string
): Uint8Array {
  const old = AmOld.load<FamilyDocument>(from, actor);
  const next = AmOld.change(old, (d) => {
    const entity = ((d as unknown as AnyRec)[collection] as Record<string, AnyRec>)[id]!;
    for (const [k, v] of Object.entries(patch)) entity[k] = v;
  });
  return AmOld.save(next);
}

beforeEach(() => {
  __resetNamedOpsForTesting();
  setScalarMint(null);
});

describe('planHeal: the three-way rule', () => {
  const KEPT = { keys: new Set<string>(SET_SETTINGS_KEPT_KEYS), winnerAtCreation: {} };
  it.each([
    ['ours changed, winner equals base: restore', { a: 2 }, { a: 1 }, { a: 1 }, [['a', 2]], 0],
    ['ours added a key: restore', { a: 1, b: 5 }, { a: 1 }, { a: 1 }, [['b', 5]], 0],
    ['ours deleted a key: delete', {}, { a: 1 }, { a: 1 }, [['a', 'DELETE']], 0],
    ['both changed: the winner stays, counted', { a: 2 }, { a: 1 }, { a: 3 }, [], 1],
    ['only the winner changed: nothing', { a: 1 }, { a: 1 }, { a: 3 }, [], 0],
    ['the winner already holds ours: nothing', { a: 2 }, { a: 1 }, { a: 2 }, [], 0],
    ['the winner added a key: kept', {}, {}, { x: 1 }, [], 0],
    [
      'a value object is written whole',
      { wp: { id: 2 } },
      { wp: { id: 1 } },
      { wp: { id: 1 } },
      [['wp', { id: 2 }]],
      0,
    ],
  ] as const)('%s', (_label, ours, base, winner, writes, conflicted) => {
    const plan = planHeal({ ...ours }, { ...base }, { ...base }, { ...winner });
    expect(plan.conflicted).toBe(conflicted);
    expect(plan.writes.map((w) => [w.key, w.delete ? 'DELETE' : w.value])).toEqual(writes);
  });

  it('recurses into a MERGE_FIELDS map: each side keeps its own sub-key', () => {
    const plan = planHeal(
      { aiApiKeys: { claude: 'k-c-A', openai: 'k-o-0' } },
      { aiApiKeys: { claude: 'k-c-0', openai: 'k-o-0' } },
      { aiApiKeys: { claude: 'k-c-0', openai: 'k-o-0' } },
      { aiApiKeys: { claude: 'k-c-0', openai: 'k-o-B' } }
    );
    expect(plan).toEqual({
      writes: [{ under: ['aiApiKeys'], key: 'claude', value: 'k-c-A' }],
      conflicted: 0,
    });
  });

  it('a kept key the whole write left out is restored; a preference left out is not', () => {
    const ours = { planToken: 'tok-1', theme: 'dark' };
    const plan = planHeal(ours, { ...ours }, { ...ours }, {}, KEPT);
    expect(plan.writes).toEqual([{ under: [], key: 'planToken', value: 'tok-1' }]);
  });

  it('a kept key the winner held when it was written (a later deliberate delete) stays deleted', () => {
    const ours = { planToken: 'tok-1' };
    const plan = planHeal(
      ours,
      { ...ours },
      { ...ours },
      {},
      {
        keys: KEPT.keys,
        winnerAtCreation: { planToken: 'tok-1' },
      }
    );
    expect(plan.writes).toEqual([]);
  });

  it('with ledger heads as both bases: a revert stays reverted, a late value is restored', () => {
    const atLedger = { theme: 'dark' };
    const plan = planHeal(
      { theme: 'dark', homeTimeZone: 'Asia/Singapore' }, // D now: the late writer's key
      atLedger,
      atLedger,
      { theme: 'light' } // the person reverted it after the heal
    );
    expect(plan.writes).toEqual([{ under: [], key: 'homeTimeZone', value: 'Asia/Singapore' }]);
    expect(plan.conflicted).toBe(0);
  });
});

describe('the merge-time heal (mergeDocs)', () => {
  it('heals an old whole-settings write per key: restore, delete, conflict, nested aiApiKeys', () => {
    const origin = family();
    const stale = saveDoc(origin);
    const a = apply(
      AmNew.clone(origin),
      patchSettings(
        {
          planToken: 'tok-A', // added by this side only: restored
          theme: 'dark', // changed by this side only: restored
          locale: 'en-AU', // changed by both: the winner stays
          aiApiKeys: { claude: 'k-c-A', openai: 'k-o-0' }, // this side changed claude
        },
        ['weekStartsOn'] // deleted by this side: deleted
      )
    );
    const old = oldSettingsWrite(stale, (seen) => ({
      ...seen,
      locale: 'fr-FR',
      bAdded: 'kept',
      aiApiKeys: { ...(seen.aiApiKeys as AnyRec), openai: 'k-o-B' },
    }));
    const r = mergeDocs(a, old);
    const s = S(r.doc);
    expect(s).toMatchObject({
      planToken: 'tok-A',
      theme: 'dark',
      locale: 'fr-FR',
      bAdded: 'kept',
      aiApiKeys: { claude: 'k-c-A', openai: 'k-o-B' },
    });
    expect(s.weekStartsOn).toBeUndefined();
    expect(r.heal).toMatchObject({
      wrote: true,
      applied: [{ map: 'settings', keysRestored: 4, keysConflicted: 1 }],
      skipped: [],
      failed: [],
      ledgerFailed: 0,
    });
    expect(r.heal!.eventId).toMatch(/>/);
    expect(Object.keys(ledgerOf(r.doc))).toHaveLength(1);
    expect(r.dirty).toBe(true);

    // The same device merging the same stale file again: nothing new, nothing written.
    const again = mergeDocs(r.doc, AmNew.load<FamilyDocument>(saveDoc(old)));
    expect(again.heal).toBeUndefined();
    expect(getHeads(again.doc)).toEqual(getHeads(r.doc));
  });

  it.each([
    ['writer off', false],
    ['writer on', true],
  ])('restores a kept key the whole write left out, not a preference (%s)', (_l, writerOn) => {
    if (writerOn) setScalarMint((s: string) => new AmNew.ImmutableString(s));
    const origin = apply(family(), patchSettings({ planToken: 'tok-A' }));
    const stale = saveDoc(origin);
    const a = apply(AmNew.clone(origin), patchSettings({ homeTimeZone: 'America/Los_Angeles' }));
    const old = oldSettingsWrite(stale, (seen) => {
      const next: AnyRec = { ...seen, exchangeRateLastFetch: 'z' };
      delete next.planToken; // the #95 hydration window: the token was not in its view
      delete next.theme; // a preference left out: replace semantics, a deliberate clear
      return next;
    });
    const s = S(mergeDocs(a, old).doc);
    expect(s.planToken).toBe('tok-A');
    expect(s.theme).toBeUndefined();
    expect(s.homeTimeZone).toBe('America/Los_Angeles');
  });

  it('heals `loan` at depth 2 and reports the array and the entity it cannot heal', () => {
    const origin = family();
    const stale = saveDoc(origin);
    const a = apply(AmNew.clone(origin), {
      op: 'patch',
      collection: 'assets',
      id: 'as1',
      patch: { loan: { ...LOAN, outstandingBalance: 249000, monthlyPayment: 1800 } },
    });
    // The old asset modal sends the whole loan (and the whole photo list) on a rename.
    const bytes = oldPatch(stale, 'assets', 'as1', {
      name: 'House 2',
      loan: { ...LOAN },
      photoIds: ['p1'],
    });
    const r = mergeDocs(a, AmNew.load<FamilyDocument>(bytes));
    expect(loanOf(r.doc)).toMatchObject({ outstandingBalance: 249000, monthlyPayment: 1800 });
    expect(r.heal).toMatchObject({
      wrote: true,
      applied: [{ map: 'loan', keysRestored: 2, keysConflicted: 0 }],
      skipped: [{ map: 'assets.photoIds', reason: 'array' }],
    });

    // An old `set` over the existing entity: reported as an entity replacement, never healed.
    const setBytes = (() => {
      const old = AmOld.load<FamilyDocument>(saveDoc(r.doc));
      return AmOld.save(
        AmOld.change(old, (d) => {
          ((d as unknown as AnyRec).assets as AnyRec).as1 = { id: 'as1', name: 'X', loan: LOAN };
        })
      );
    })();
    const r2 = mergeDocs(r.doc, AmNew.load<FamilyDocument>(setBytes));
    expect(r2.heal?.skipped).toEqual([{ map: 'assets', reason: 'entity' }]);
    expect(r2.heal?.wrote).toBe(false);
  });

  it.each([
    ['writer off', false],
    ['writer on', true],
  ])('two devices healing one displacement converge, with both ledger entries (%s)', (_l, on) => {
    if (on) setScalarMint((s: string) => new AmNew.ImmutableString(s));
    const origin = family();
    const stale = saveDoc(origin);
    const a = apply(AmNew.clone(origin), patchSettings({ planToken: 'tok-A', theme: 'dark' }));
    const c = apply(AmNew.merge(AmNew.clone(origin), AmNew.clone(a)), patchSettings({ tz: 'SG' }));
    const oldBytes = saveDoc(oldSettingsWrite(stale, (seen) => ({ ...seen, rates: 'z' })));
    const ha = mergeDocs(a, AmNew.load<FamilyDocument>(oldBytes)).doc;
    const hc = mergeDocs(c, AmNew.load<FamilyDocument>(oldBytes)).doc;
    const ea = mergeDocs(ha, AmNew.clone(hc));
    const ec = mergeDocs(hc, AmNew.clone(ha));
    expect(ea.heal).toBeUndefined(); // nothing re-detected on the exchange
    expect(ec.heal).toBeUndefined();
    expect([...getHeads(ea.doc)].sort()).toEqual([...getHeads(ec.doc)].sort());
    expect(S(ea.doc)).toEqual(S(ec.doc));
    expect(S(ea.doc)).toMatchObject({ planToken: 'tok-A', theme: 'dark', tz: 'SG', rates: 'z' });
    expect(Object.keys(ledgerOf(ea.doc))).toHaveLength(2); // flat keys: neither entry hidden
  });

  it('a revert after the heal stays reverted; a late writer is restored through the ledger', () => {
    const origin = family();
    const stale = saveDoc(origin);
    const a = apply(AmNew.clone(origin), patchSettings({ theme: 'dark' }));
    const old = oldSettingsWrite(stale, (seen) => ({ ...seen, exchangeRateLastFetch: 'z' }));
    const healed = mergeDocs(a, old).doc;
    expect(S(healed).theme).toBe('dark');
    const reverted = apply(healed, patchSettings({ theme: 'light' })); // a deliberate revert

    // C wrote into the old map before it saw the displacement (a late writer).
    const c = apply(AmNew.clone(origin), patchSettings({ homeTimeZone: 'Asia/Singapore' }));
    const rc = mergeDocs(c, AmNew.load<FamilyDocument>(saveDoc(reverted)));
    expect(S(rc.doc)).toMatchObject({ theme: 'light', homeTimeZone: 'Asia/Singapore' });
    expect(rc.heal).toMatchObject({ applied: [{ map: 'settings', keysRestored: 1 }] });

    // A fresh device's history scan of the reverted file keeps the revert too.
    const fresh = healHistory(AmNew.load<FamilyDocument>(saveDoc(reverted)));
    expect(S(fresh.doc).theme).toBe('light');
    expect(fresh.report.wrote).toBe(false);
  });

  it('two devices creating settings at once on a new family both keep their values', () => {
    const o = seeded([]);
    const a = apply(AmNew.clone(o), patchSettings({ baseCurrency: 'USD', planToken: 'tok-A' }));
    const b = apply(AmNew.clone(o), patchSettings({ baseCurrency: 'SGD', theme: 'dark' }));
    const ra = mergeDocs(a, AmNew.clone(b));
    expect(S(ra.doc)).toMatchObject({ planToken: 'tok-A', theme: 'dark' });
    expect(ra.heal).toMatchObject({
      wrote: true,
      applied: [{ map: 'settings', keysConflicted: 1 }],
    });
    const rb = mergeDocs(b, AmNew.clone(ra.doc));
    expect(rb.heal?.wrote ?? false).toBe(false); // the ledger: nothing left to write
    expect([...getHeads(rb.doc)].sort()).toEqual([...getHeads(ra.doc)].sort());
    expect(S(rb.doc)).toEqual(S(ra.doc));
    // The conflict persists after the heal; a later merge does not fire on it.
    const later = apply(AmNew.clone(rb.doc), patchSettings({ theme: 'light' }));
    expect(mergeDocs(ra.doc, later).heal).toBeUndefined();
  });

  it('the healed values reach the merge outcome: dirty, and the heads include the heal', () => {
    const origin = family();
    const a = apply(AmNew.clone(origin), patchSettings({ planToken: 'tok-A' }));
    const old = oldSettingsWrite(saveDoc(origin), (seen) => ({ ...seen, rates: 'z' }));
    const remoteHeads = getHeads(old);
    const r = mergeDocs(a, old);
    expect(r.dirty).toBe(true);
    expect(AmNew.hasHeads(r.doc, remoteHeads)).toBe(true);
    expect(r.heads).toEqual(getHeads(r.doc));
  });
});

describe('two old builds replacing one map: the losing replacement is healed too', () => {
  // Both replacing changes start at the same op counter, so the actor breaks the tie: B wins.
  const ACTOR_A = '0a'.repeat(16);
  const ACTOR_B = 'fb'.repeat(16);
  const RATES = [{ from: 'USD', to: 'SGD', rate: 1.41 }];

  /**
   * Writer A replaces settings D with N1; a current device C merges it and writes per key into
   * N1; a stale tab B that never merged N1 replaces D with N2, which wins the conflict.
   */
  function settingsCase() {
    const origin = family();
    const stale = saveDoc(origin);
    const n1 = oldSettingsWrite(stale, (seen) => ({ ...seen, aOnly: 'a' }), ACTOR_A);
    const c = apply(
      AmNew.merge(AmNew.clone(origin), n1),
      patchSettings({ planToken: 'tok-C', exchangeRates: RATES })
    );
    const n2 = oldSettingsWrite(stale, (seen) => ({ ...seen, bOnly: 'b' }), ACTOR_B);
    return { origin, c, n2 };
  }

  /** The same for `assets.as1.loan` (old `patch` writes), C editing the loan per key. */
  function loanCase() {
    const origin = family();
    const stale = saveDoc(origin);
    const n1 = oldPatch(stale, 'assets', 'as1', { loan: { ...LOAN, lender: 'Bank A' } }, ACTOR_A);
    const c = apply(AmNew.merge(AmNew.clone(origin), AmNew.load<FamilyDocument>(n1)), {
      op: 'patch',
      collection: 'assets',
      id: 'as1',
      patch: { loan: { ...LOAN, lender: 'Bank A', outstandingBalance: 249000, rate: 4.1 } },
    });
    const n2 = AmNew.load<FamilyDocument>(
      oldPatch(stale, 'assets', 'as1', { loan: { ...LOAN, lender: 'Bank B' } }, ACTOR_B)
    );
    return { origin, c, n2 };
  }

  const settingsWrites = (d: Doc) => {
    const s = S(d);
    expect(s.planToken).toBe('tok-C');
    expect(s.exchangeRates).toEqual(RATES);
    expect(s.bOnly).toBe('b'); // the winner's own write stays
  };
  const loanWrites = (d: Doc) => {
    expect(loanOf(d)).toMatchObject({ outstandingBalance: 249000, rate: 4.1, lender: 'Bank B' });
  };

  it.each([
    ['settings', settingsCase, settingsWrites],
    ['loan', loanCase, loanWrites],
  ] as const)(
    '%s: every device keeps the per-key writes made into the loser',
    (_l, make, check) => {
      const { origin, c, n2 } = make();
      // The device that wrote into N1 merges the winner (N1 is local, N2 arrives).
      const onC = mergeDocs(AmNew.clone(c), AmNew.clone(n2));
      check(onC.doc);
      // A device that already holds the winner merges C's file (N2 is local, N1 arrives).
      const x = mergeDocs(AmNew.clone(origin), AmNew.clone(n2)).doc;
      const onX = mergeDocs(x, AmNew.load<FamilyDocument>(saveDoc(c)));
      check(onX.doc);
      // A fresh device installs a file an older build merged (both arrive in the history scan).
      const raw = AmNew.merge(AmNew.clone(c), AmNew.clone(n2));
      const fresh = healHistory(AmNew.load<FamilyDocument>(saveDoc(raw)));
      check(fresh.doc);
      // The two healers converge, and the exchange detects nothing new.
      const ec = mergeDocs(onC.doc, AmNew.clone(onX.doc));
      const ex = mergeDocs(onX.doc, AmNew.clone(onC.doc));
      expect(ec.heal).toBeUndefined();
      expect(ex.heal).toBeUndefined();
      expect(S(ec.doc)).toEqual(S(ex.doc));
      expect(loanOf(ec.doc)).toEqual(loanOf(ex.doc));
      check(ec.doc);
    }
  );

  it('a revert of restored keys after the heal stays reverted on the next healer', () => {
    const { c, n2 } = settingsCase();
    const healed = mergeDocs(AmNew.clone(c), AmNew.clone(n2)).doc;
    const original = S(n2).exchangeRates;
    const reverted = apply(
      healed,
      patchSettings({ exchangeRates: original as AnyRec[] }, ['planToken'])
    );
    const fresh = healHistory(AmNew.load<FamilyDocument>(saveDoc(reverted)));
    expect(S(fresh.doc).exchangeRates).toEqual(original);
    expect(S(fresh.doc).planToken).toBeUndefined();
    expect(fresh.report.wrote).toBe(false);
  });

  it('the stale tab writing again after the heal: restored keys carried, a revert kept', () => {
    const { c, n2 } = settingsCase();
    const onC = mergeDocs(AmNew.clone(c), AmNew.clone(n2));
    expect(onC.heal?.applied).toContainEqual({
      map: 'settings',
      keysRestored: 2,
      keysConflicted: 0,
    });
    const original = S(n2).exchangeRates;
    const reverted = apply(onC.doc, patchSettings({ exchangeRates: original as AnyRec[] }));
    // B never merged anything: its next whole write replaces its own N2 from its stale view.
    const n3 = oldSettingsWrite(saveDoc(n2), (seen) => ({ ...seen, bAgain: 'b2' }), ACTOR_B);
    const r = mergeDocs(reverted, n3);
    expect(S(r.doc)).toMatchObject({ planToken: 'tok-C', exchangeRates: original, bAgain: 'b2' });
    // A fresh device sees N1 lose to N3 in one scan: N1's earlier heal is its base.
    const fresh = healHistory(AmNew.load<FamilyDocument>(saveDoc(r.doc)));
    expect(S(fresh.doc)).toMatchObject({ planToken: 'tok-C', exchangeRates: original });
    expect(fresh.report.wrote).toBe(false);
  });
});

describe('the winner base (review fix 2: H1, H2)', () => {
  const ACTOR_LO = '0a'.repeat(16); // loses a same-counter tie
  const ACTOR_HI = 'fb'.repeat(16); // wins it
  const ACTOR_OLD = '5c'.repeat(16);
  const load = (d: Doc): Doc => AmNew.load<FamilyDocument>(saveDoc(d));

  it('H1: a revert after a heal stays reverted when another device healed the losing map', () => {
    const origin = family();
    const stale = saveDoc(origin);
    const cur = apply(AmNew.clone(origin), patchSettings({ theme: 'dark' })); // D[k]=v1
    const r1 = oldSettingsWrite(stale, (seen) => ({ ...seen, r1: 'x' }), ACTOR_LO);
    const r2 = oldSettingsWrite(stale, (seen) => ({ ...seen, r2: 'y' }), ACTOR_HI);
    // B merges R1 first: R1 is the winner there, healed R1[k]=v1.
    const b = mergeDocs(AmNew.clone(cur), load(r1)).doc;
    expect(S(b).theme).toBe('dark');
    // A merges both: R2 wins, healed R2[k]=v1; then the person sets k back.
    const a = mergeDocs(AmNew.clone(cur), AmNew.merge(load(r1), load(r2))).doc;
    expect(S(a).theme).toBe('dark');
    const reverted = apply(a, patchSettings({ theme: 'light' }));
    const onB = mergeDocs(b, load(reverted));
    expect(S(onB.doc).theme).toBe('light');
    // A fresh device's install scan of the exchanged file keeps it too.
    expect(S(healHistory(load(onB.doc)).doc).theme).toBe('light');
  });

  it.each([
    ['the old device saw the first heal', true],
    ['the old device wrote from its stale view', false],
  ])('H2: a late write reaches the winner after its heal target was replaced (%s)', (_l, saw) => {
    const origin = family();
    const cur = apply(AmNew.clone(origin), patchSettings({ theme: 'dark' }));
    const r1 = oldSettingsWrite(saveDoc(origin), (seen) => ({ ...seen, o1: 1 }), ACTOR_OLD);
    const x = mergeDocs(AmNew.clone(cur), load(r1)).doc; // healed D into R1 (ledger D>R1|X)
    expect(S(x).theme).toBe('dark');
    // The old device writes again, creating R2 over R1.
    const r2 = oldSettingsWrite(
      saveDoc(saw ? AmNew.merge(load(r1), load(x)) : r1),
      (seen) => ({ ...seen, o2: 2 }),
      ACTOR_OLD
    );
    // L wrote D[k]=late while offline (it had seen v1), then merges everything.
    const l = apply(AmNew.clone(cur), patchSettings({ theme: 'late' }));
    const onL = mergeDocs(l, AmNew.merge(load(x), load(r2)));
    expect(S(onL.doc).theme).toBe('late');
    expect(S(onL.doc)).toMatchObject({ o1: 1, o2: 2 });
  });

  /** `local` (cloned, so it stays usable) merging each remote in turn, as a current device. */
  const merged = (local: Doc, ...remotes: Doc[]): Doc =>
    remotes.reduce((acc, r) => mergeDocs(acc, load(r)).doc, AmNew.clone(local));
  const sortedHeads = (d: Doc) => [...getHeads(d)].sort();

  /** Every device merges every other device's file, two rounds: then all hold every change. */
  function exchange(devices: readonly Doc[]): Doc[] {
    let docs = devices.map(load);
    for (let round = 0; round < 2; round++) {
      const files = docs.map(load);
      docs = docs.map((d, i) => files.reduce((acc, f, j) => (i === j ? acc : merged(acc, f)), d));
    }
    return docs;
  }

  interface Row {
    /** The current devices, each after its own merges and edits (old builds are only files). */
    devices: Doc[];
    want: AnyRec;
    absent?: string[];
    /** What a build without the heal would hold after merging everything (default: devices). */
    raw?: Doc[];
    /** The healed map under test (default: settings). */
    of?: (d: Doc) => AnyRec;
  }

  /** Common ancestor D (theme light, locale en-US) and two old builds' whole writes over it. */
  function siblings() {
    const origin = family();
    const stale = saveDoc(origin);
    return {
      origin,
      cur: apply(AmNew.clone(origin), patchSettings({ theme: 'dark' })),
      r1: oldSettingsWrite(stale, (seen) => ({ ...seen, r1: 'x' }), ACTOR_LO),
      r2: oldSettingsWrite(stale, (seen) => ({ ...seen, r2: 'y' }), ACTOR_HI),
    };
  }

  function chain(saw: boolean): Row {
    const origin = family();
    const cur = apply(AmNew.clone(origin), patchSettings({ theme: 'dark' }));
    const r1 = oldSettingsWrite(saveDoc(origin), (seen) => ({ ...seen, o1: 1 }), ACTOR_OLD);
    const x = merged(cur, r1);
    const r2 = oldSettingsWrite(
      saveDoc(saw ? AmNew.merge(load(r1), load(x)) : r1),
      (seen) => ({ ...seen, o2: 2 }),
      ACTOR_OLD
    );
    // L wrote D[k]=late offline and merges X's file and R2 together (H2).
    const late = apply(AmNew.clone(cur), patchSettings({ theme: 'late' }));
    const l = merged(late, AmNew.merge(load(x), load(r2)));
    const y = merged(origin, r1, r2); // a third device that only ever saw the old builds
    return { devices: [x, l, y], want: { theme: 'late', o1: 1, o2: 2 } };
  }

  const ROWS: [string, () => Row][] = [
    [
      'single writer',
      () => {
        const origin = family();
        const p = apply(AmNew.clone(origin), patchSettings({ theme: 'dark', planToken: 'tok-1' }));
        const r = oldSettingsWrite(saveDoc(origin), (seen) => ({ ...seen, rates: 'z' }));
        const P = merged(p, r);
        return {
          devices: [P, merged(origin, r, P)],
          want: { theme: 'dark', planToken: 'tok-1', rates: 'z' },
          raw: [p, r],
        };
      },
    ],
    [
      'two writers, each device merging in the other order',
      () => {
        const origin = family();
        const p = apply(AmNew.clone(origin), patchSettings({ theme: 'dark' }));
        const q = apply(AmNew.clone(origin), patchSettings({ homeTimeZone: 'Asia/Singapore' }));
        const r = oldSettingsWrite(saveDoc(origin), (seen) => ({ ...seen, rates: 'z' }));
        return {
          devices: [merged(p, r, q), merged(q, p, r)],
          want: { theme: 'dark', homeTimeZone: 'Asia/Singapore', rates: 'z' },
          raw: [p, q, r],
        };
      },
    ],
    [
      'H1: revert after a heal into the winner, another device healed the losing map',
      () => {
        const { cur, r1, r2 } = siblings();
        const b = merged(cur, r1);
        const a = apply(
          merged(cur, AmNew.merge(load(r1), load(r2))),
          patchSettings({ theme: 'light' })
        );
        return { devices: [b, a], want: { theme: 'light', r2: 'y' }, absent: ['r1'] };
      },
    ],
    [
      'H1 mirrored: revert on the device whose heal went into the map that then lost',
      () => {
        const { cur, r1, r2 } = siblings();
        const b = apply(merged(cur, r1), patchSettings({ theme: 'light' }));
        const a = merged(cur, AmNew.merge(load(r1), load(r2)));
        return { devices: [b, a], want: { theme: 'light', r2: 'y' }, absent: ['r1'] };
      },
    ],
    [
      'a heal into a map that then lost carries its value to the winner',
      () => {
        const { origin, cur, r1, r2 } = siblings();
        return { devices: [merged(cur, r1, r2), merged(origin, r2)], want: { theme: 'dark' } };
      },
    ],
    [
      'a revert on the map that then lost, against a winner that never saw the value',
      () => {
        const { origin, cur, r1, r2 } = siblings();
        const b = merged(apply(merged(cur, r1), patchSettings({ theme: 'light' })), r2);
        return { devices: [b, merged(origin, r2)], want: { theme: 'light' } };
      },
    ],
    [
      'a late write into the displaced map, its value carried by a map that then lost',
      () => {
        const { origin, cur, r1, r2 } = siblings();
        const b = merged(cur, r1); // healed D into R1 while R1 was the winner
        const late = apply(AmNew.clone(cur), patchSettings({ theme: 'late' }));
        // L gets B's heal and R2 in one merge: nobody has carried R1's copy into R2 yet.
        const l = merged(late, AmNew.merge(load(b), load(r2)));
        return {
          devices: [b, l, merged(origin, r2)],
          want: { theme: 'late', r2: 'y' },
        };
      },
    ],
    [
      'H1 on loan (depth 2): a revert after a heal stays reverted',
      () => {
        const origin = family();
        const stale = saveDoc(origin);
        const loanPatch = (loan: AnyRec): MutationOp => ({
          op: 'patch',
          collection: 'assets',
          id: 'as1',
          patch: { loan },
        });
        const cur = apply(AmNew.clone(origin), loanPatch({ ...LOAN, outstandingBalance: 249000 }));
        const r1 = load(
          AmNew.load(oldPatch(stale, 'assets', 'as1', { loan: { ...LOAN } }, ACTOR_LO))
        );
        const r2 = load(
          AmNew.load(oldPatch(stale, 'assets', 'as1', { loan: { ...LOAN } }, ACTOR_HI))
        );
        const b = merged(cur, r1);
        const a = apply(merged(cur, AmNew.merge(load(r1), load(r2))), loanPatch({ ...LOAN }));
        return { devices: [b, a], want: { outstandingBalance: 250000 }, of: loanOf };
      },
    ],
    ['H2 chain, three devices: the old device saw the first heal', () => chain(true)],
    ['H2 chain, three devices: the old device wrote from its stale view', () => chain(false)],
    [
      'a conflict, then the winner set back to the old value',
      () => {
        const origin = family();
        const c = apply(AmNew.clone(origin), patchSettings({ locale: 'en-AU' }));
        const r = oldSettingsWrite(saveDoc(origin), (seen) => ({ ...seen, locale: 'fr-FR' }));
        const back = apply(merged(c, r), patchSettings({ locale: 'en-US' }));
        return { devices: [back, merged(origin, r)], want: { locale: 'en-US' } };
      },
    ],
  ];

  it.each(ROWS)('converges: %s', (_label, make) => {
    const { devices, want, absent = [], raw, of = S } = make();
    const docs = exchange(devices);
    const heads = sortedHeads(docs[0]!);
    const settings = of(docs[0]!);
    expect(settings).toMatchObject(want);
    // eslint-disable-next-line security/detect-object-injection -- a key named by the row
    for (const k of absent) expect(settings[k]).toBeUndefined();
    for (const d of docs) {
      expect(sortedHeads(d)).toEqual(heads); // the same document on every device
      expect(of(d)).toEqual(settings);
      expect(ledgerOf(d)).toEqual(ledgerOf(docs[0]!));
    }
    // No device writes again, whichever file it merges.
    docs.forEach((d, i) =>
      docs.forEach((o, j) => {
        if (i === j) return;
        const again = mergeDocs(load(d), load(o));
        expect(again.heal?.wrote ?? false).toBe(false);
        expect(sortedHeads(again.doc)).toEqual(heads);
      })
    );
    // A second scan writes nothing.
    const rescan = healHistory(load(docs[0]!));
    expect(rescan.report.wrote).toBe(false);
    expect(sortedHeads(rescan.doc)).toEqual(heads);
    // An install scan of what a build without the heal held decides the same.
    const rawDoc = (raw ?? devices).reduce(
      (acc, d) => AmNew.merge(acc, load(d)),
      load(devices[0]!)
    );
    expect(of(healHistory(load(rawDoc)).doc)).toEqual(settings);
  });
});

describe('the history scan (wholesale install)', () => {
  /** A displacement merged by a build without the heal: the token is lost in the state. */
  function lostToken(): Doc {
    const origin = family();
    const a = apply(AmNew.clone(origin), patchSettings({ planToken: 'tok-A' }));
    const old = oldSettingsWrite(saveDoc(origin), (seen) => ({ ...seen, rates: 'z' }));
    let doc = AmNew.merge(a, old);
    for (let i = 0; i < 20; i++) doc = apply(doc, patchSettings({ theme: `t${i}` }));
    expect(S(doc).planToken).toBeUndefined();
    return AmNew.load<FamilyDocument>(saveDoc(doc));
  }

  it('finds and heals what the merge never did, once', () => {
    const scan = healHistory(lostToken());
    expect(S(scan.doc).planToken).toBe('tok-A');
    expect(scan.next).toBeNull();
    expect(scan.report).toMatchObject({
      wrote: true,
      scan: { aborted: false, decoded: expect.any(Number), changes: expect.any(Number) },
    });
    const again = healHistory(AmNew.load<FamilyDocument>(saveDoc(scan.doc)));
    expect(again.report.wrote).toBe(false);
    expect(getHeads(again.doc)).toEqual(getHeads(scan.doc));
  });

  it('stops at its time bound and resumes from its cursor; a stale cursor starts over', () => {
    const doc = lostToken();
    let clock = 0;
    const now = () => clock++;
    let from: ScanCursor | null = null;
    let current = doc;
    let runs = 0;
    for (;;) {
      const run = healHistory(current, { from, budgetMs: 0, now });
      runs++;
      current = run.doc;
      if (!run.next) break;
      expect(run.report.scan?.aborted).toBe(true);
      expect(run.next.at).toBeGreaterThan(from?.at ?? 0);
      from = run.next;
    }
    expect(runs).toBeGreaterThan(1);
    expect(S(current).planToken).toBe('tok-A');

    const restarted = healHistory(lostToken(), { from: { at: 1, anchor: 12345 } });
    expect(S(restarted.doc).planToken).toBe('tok-A'); // the mismatched anchor read from 0
  });
});

describe('the no-displacement fast path', () => {
  it('costs well under a millisecond per merge (capture + detect over a poll delta)', () => {
    let doc = family();
    for (let i = 0; i < 300; i++) {
      doc = apply(doc, {
        op: 'set',
        collection: 'todos',
        id: `t${i}`,
        entity: { id: `t${i}`, title: `todo ${i}` },
      });
    }
    const local = AmNew.load<FamilyDocument>(saveDoc(doc));
    const peer = apply(
      AmNew.load<FamilyDocument>(saveDoc(doc)),
      patchSettings({ theme: 'poll-1' }),
      patchSettings({ feedbackLastPromptedAt: 'poll-2' })
    );
    const capture = captureForHeal(local);
    const merged = AmNew.merge(local, peer);
    const N = 200;
    const t0 = performance.now();
    for (let i = 0; i < N; i++) {
      captureForHeal(merged);
      expect(healAfterMerge(merged, capture).report).toBeUndefined();
    }
    const perMerge = (performance.now() - t0) / N;
    expect(perMerge).toBeLessThan(1);
  });
});
