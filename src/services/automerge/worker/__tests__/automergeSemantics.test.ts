// @vitest-environment node
/**
 * Automerge semantics the fine-grained write path depends on (#117, plan
 * `docs/plans/2026-10-01-crdt-merge-safe-writes.md`, "Automerge semantics are
 * hypotheses until probed").
 *
 * These are NOT tests of our code. They pin the library behaviour that
 * `reconcile.ts`, the committed migration changes (plan F) and the Phase 2
 * Counter fold assume, on `@automerge/automerge` 3.4.1. An upgrade that changes
 * any of them must fail here, in CI, rather than silently corrupt merges in a
 * family's pod. If one of these fails after an upgrade, do not "fix" the test:
 * re-read the plan section that depends on it.
 *
 *  (a) per-key assignment on a list element and splice/push on a proxied list
 *      merge as expected; an empty change leaves heads unchanged; `delete
 *      list[i]` removes on the proxy but leaves a hole on a plain array, which
 *      is why the reconciler only ever uses `splice`.
 *  (b) a move (insert a plain copy + splice the original) inside one change
 *      merges with a concurrent field edit and push on other elements.
 *  (c) a deterministic migration change (fixed actor, seq 1, deps [], time 0)
 *      applied on two devices with divergent histories dedupes to ONE map, so
 *      both devices' entities land in it; applied where the key holds a `null`
 *      written behind earlier ops, the key stays `null` (on an op-counter tie
 *      the higher actor wins instead, so "stays null" is not unconditional).
 *  (d) `getConflicts` reports both values for a root key both devices assigned.
 *  (e) Phase 2: two devices concurrently creating a Counter at the same entity
 *      key are both readable through `getConflicts` on the nested object.
 *
 * Phase 2 (plan `docs/plans/2026-10-03-crdt-counters-117-phase-2.md`, Assumption 2). These
 * are why `counterFields.ts` keeps ONE writer per key, in integer minor units, in a root map:
 *  (e') a later increment applies to EVERY conflicting Counter at a key, so a key two actors
 *       created can never be summed correctly again (the lazy-Counter sketch was unsafe).
 *  (f) plain reads on `view(doc, heads)` are heads-aware; `getConflicts` on a view is not.
 *  (g) `toJS` keeps a Counter as a `Counter`, `from` re-imports it as one, and a folded plain
 *      source (empty map, plain-number ledger) imports as plain values.
 *  (h) `diff` reports a Counter creation as `put` (a Counter) and an increment as `inc` (a
 *      number) at `[counterDeltas, key]`, so `touchedBetween` sees the key.
 *  (j) an absolute set concurrent with an increment merges to `set + delta`.
 *  (k) Counters survive `save`/`load`.
 *  (l) a Counter truncates a non-integer increment and holds integers exactly up to
 *      `MAX_SAFE_INTEGER`: the minor-unit scale is mandatory and sufficient.
 *  (m) inside a change callback a draft Counter's `.value` already includes this change's
 *      increments, so a handler may fold on the draft.
 *  (n) `JSON.stringify` of a Counter is its number (`toPlain` folds a single-writer key for
 *      free); `getConflicts` on the nested map is `undefined` for one writer, one entry each
 *      for a conflict.
 *  (o) the actor is stable across `merge` and fresh on every `load` (no actor pinned), and an
 *      absent root key reads `undefined`.
 *
 * Writer flip (plan `docs/plans/2026-10-04-crdt-counters-117-writer-flip.md`, Assumption 3, the
 * gate for the carry design):
 *  (p) a plain integer put at a `counterDeltas` key is stored as an int: it reads back through
 *      the fold (`counterValue`), `toJS` and `save`/`load` unchanged; two concurrent puts at one
 *      key converge to ONE visible value with `getConflicts` listing both; and `.increment` on
 *      it throws, which is why a carry register is a plain integer and never a `Counter`.
 *
 * Structural strings as scalars (#124, plan `docs/plans/2026-10-20-scalar-strings-124.md`,
 * Phase 1 spike; engine 3.5.0):
 *  (q) a change proxy writes `new ImmutableString(s)` as ONE `str` op (a plain string is
 *      `1 + length` ops) and reads it back as an `ImmutableString`, for a key write, a whole
 *      entity assignment and `push`/`splice`; `from(toJS)` keeps `str` and text apart, a JSON
 *      round trip does not; `str` vs text on one key is ordinary LWW; `structuredClone` makes a
 *      bare `{ val }` the engine no longer recognises (the marker is the own symbol
 *      `Symbol.for('_am_immutableString')`); `firstJsonDifference` is type-strict; and today's
 *      `keyOf` could not match `str` ids (the old-client proof, an `it.fails` until Phase 2 R3).
 *
 * The heal of displaced maps (stale-file protection R4, `healDisplaced.ts`; spike S3, engine
 * 3.5.0) reads through `@hidden` APIs, pinned here:
 *  (r) a whole-map assignment's decoded `makeMap` op names the displaced map in `pred` (a key
 *      write names no object); `getBackend(doc).objInfo` of the displaced map answers its type
 *      with NO `path` (orphaned), of the live one with its path, and THROWS for a scalar op id;
 *      `materialize(id)` reads the orphan now, including a write into it that arrived in the
 *      same merge (a `view` at the pre-merge heads misses it), `materialize(id, heads)` reads it
 *      at those heads, and an object read at heads before it existed is `{}`; a change that
 *      throws inside `Automerge.change` commits nothing and leaves the handle usable; two
 *      concurrent replacements of one map: `getAll` lists every map value at the key (the
 *      winner and the loser, by object id; empty at heads before any), `getWithType` at heads
 *      answers the winner of then, the change metadata's `startOp..maxOp` is inclusive and
 *      `getDecodedChangeByHash` returns the creating op at `counter - startOp`, and
 *      `materialize(loser, [its creating hash])` reads the loser as that change wrote it.
 */
import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import * as Automerge from '@automerge/automerge';
import { foldIndex } from '../counterFields';
import { reconcileInto, type ReconcileContext } from '../reconcile';
import { firstJsonDifference } from '@/utils/firstJsonDifference';

type AnyRecord = Record<string, unknown>;
type Item = { id: string; name: string; done?: boolean };
type ListDoc = { items: Item[] };

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Fork `origin` into two devices with distinct random actors. */
function fork<T>(origin: Automerge.Doc<T>): { a: Automerge.Doc<T>; b: Automerge.Doc<T> } {
  const a = Automerge.clone(origin);
  const b = Automerge.clone(origin);
  expect(Automerge.getActorId(a)).not.toBe(Automerge.getActorId(b));
  return { a, b };
}

/** Merge both ways and return one side after asserting they converged. */
function converge<T>(a: Automerge.Doc<T>, b: Automerge.Doc<T>): Automerge.Doc<T> {
  const ab = Automerge.merge(Automerge.clone(a), b);
  const ba = Automerge.merge(Automerge.clone(b), a);
  expect(plain(ab)).toEqual(plain(ba));
  return ab;
}

function listOrigin(): Automerge.Doc<ListDoc> {
  return Automerge.from<ListDoc>({
    items: [
      { id: 'x', name: 'milk' },
      { id: 'y', name: 'eggs' },
      { id: 'z', name: 'bread' },
    ],
  });
}

/** The plan-F migration change for `name`, built exactly as the generator will. */
function migrationChange(name: string): Uint8Array {
  const actor = createHash('sha256')
    .update('beanies-migration:' + name)
    .digest('hex')
    .slice(0, 16);
  const empty = Automerge.init<AnyRecord>({ actor });
  const created = Automerge.change(empty, { time: 0 }, (d) => {
    d[name] = {};
  });
  const change = Automerge.getLastLocalChange(created);
  if (!change) throw new Error('migration change was not produced');
  return change;
}

describe('automerge semantics (a): fine-grained list edits', () => {
  it('a per-key edit on one element and a push on another device both survive', () => {
    const { a, b } = fork(listOrigin());
    const a2 = Automerge.change(a, (d) => {
      d.items[0]!.done = true;
    });
    const b2 = Automerge.change(b, (d) => {
      d.items.push({ id: 'w', name: 'jam' });
    });
    expect(plain(converge(a2, b2)).items).toEqual([
      { id: 'x', name: 'milk', done: true },
      { id: 'y', name: 'eggs' },
      { id: 'z', name: 'bread' },
      { id: 'w', name: 'jam' },
    ]);
  });

  it('a splice removal on one device and a field edit on another element both survive', () => {
    const { a, b } = fork(listOrigin());
    const a2 = Automerge.change(a, (d) => {
      d.items.splice(1, 1);
    });
    const b2 = Automerge.change(b, (d) => {
      d.items[2]!.name = 'rye';
    });
    expect(plain(converge(a2, b2)).items).toEqual([
      { id: 'x', name: 'milk' },
      { id: 'z', name: 'rye' },
    ]);
  });

  it('a change callback that writes nothing leaves heads unchanged', () => {
    const origin = listOrigin();
    const after = Automerge.change(origin, () => {});
    expect(Automerge.getHeads(after)).toEqual(Automerge.getHeads(origin));
  });

  it('`delete list[i]` removes on the proxy but leaves a hole on a plain array', () => {
    const doc = Automerge.change(Automerge.from({ xs: [1, 2, 3] }), (d) => {
      delete (d.xs as unknown as AnyRecord)[1];
    });
    expect(plain(doc).xs).toEqual([1, 3]);
    const arr = [1, 2, 3];
    delete (arr as unknown as AnyRecord)[1];
    expect(plain(arr)).toEqual([1, null, 3]);
  });
});

describe('automerge semantics (b): a move is insert-copy + splice in one change', () => {
  it('a move on A and a field edit + push on B merge to all three changes', () => {
    const { a, b } = fork(listOrigin());
    const a2 = Automerge.change(a, (d) => {
      const moved = plain(d.items[2]!);
      d.items.splice(2, 1);
      d.items.splice(0, 0, moved);
    });
    expect(plain(a2).items.map((i) => i.id)).toEqual(['z', 'x', 'y']);
    const b2 = Automerge.change(b, (d) => {
      d.items[1]!.name = 'free-range eggs';
      d.items.push({ id: 'w', name: 'jam' });
    });
    expect(plain(converge(a2, b2)).items).toEqual([
      { id: 'z', name: 'bread' },
      { id: 'x', name: 'milk' },
      { id: 'y', name: 'free-range eggs' },
      { id: 'w', name: 'jam' },
    ]);
  });
});

describe('automerge semantics (c): deterministic migration change', () => {
  const NAME = 'newCollection';

  it('decodes to seq 1, startOp 1, deps [], time 0 and creates only the empty map', () => {
    const change = migrationChange(NAME);
    const decoded = Automerge.decodeChange(change);
    expect(decoded.seq).toBe(1);
    expect(decoded.startOp).toBe(1);
    expect(decoded.deps).toEqual([]);
    expect(decoded.time).toBe(0);
    expect(decoded.actor).toHaveLength(16);
    // Byte-for-byte deterministic within one Automerge version.
    expect(Array.from(migrationChange(NAME))).toEqual(Array.from(change));
    const [alone] = Automerge.applyChanges(Automerge.init<AnyRecord>(), [change]);
    expect(plain(alone)).toEqual({ [NAME]: {} });
  });

  it('two devices with divergent histories share one map, so both entities land', () => {
    const origin = Automerge.from<AnyRecord>({ settings: { theme: 'dark' } });
    const { a, b } = fork(origin);
    // Divergent histories before the migration: each device has its own edits.
    const a1 = Automerge.change(a, (d) => {
      (d.settings as AnyRecord).theme = 'light';
    });
    const b1 = Automerge.change(b, (d) => {
      (d.settings as AnyRecord).lang = 'en';
    });
    const [a2] = Automerge.applyChanges(a1, [migrationChange(NAME)]);
    const [b2] = Automerge.applyChanges(b1, [migrationChange(NAME)]);
    const a3 = Automerge.change(a2, (d) => {
      (d[NAME] as AnyRecord).e1 = { id: 'e1' };
    });
    const b3 = Automerge.change(b2, (d) => {
      (d[NAME] as AnyRecord).e2 = { id: 'e2' };
    });
    const merged = converge(a3, b3);
    expect(plain(merged)[NAME]).toEqual({ e1: { id: 'e1' }, e2: { id: 'e2' } });
    // One object id, so no root conflict at the key. On 3.4.1 `getConflicts`
    // returns `undefined` unless a key holds MORE than one value.
    expect(Automerge.getConflicts(merged, NAME)).toBeUndefined();
  });

  // The stored change has deps [] and op counter 1, so it is CONCURRENT with
  // whatever wrote the `null`, and Automerge keeps the op with the higher
  // (counter, actor). A real pod's `null` sits behind earlier ops, so it wins
  // on counter and the key stays `null`. That is why plan F applies the stored
  // change only to ABSENT keys and keeps an ordinary change for `null` ones.
  it('applied where the key holds a null written after earlier ops, the key stays null', () => {
    const history = Automerge.change(Automerge.from<AnyRecord>({ settings: {} }), (d) => {
      (d.settings as AnyRecord).theme = 'dark';
    });
    const withNull = Automerge.change(history, (d) => {
      d[NAME] = null;
    });
    const [after] = Automerge.applyChanges(withNull, [migrationChange(NAME)]);
    expect(after[NAME]).toBeNull();
    // ...and the two values are a root conflict, which plan F's detection counts.
    expect(Object.keys(Automerge.getConflicts(after, NAME) ?? {})).toHaveLength(2);
  });

  it('on a counter tie (null at op 1) the higher actor wins: not "always null"', () => {
    const nullAt1 = (actor: string) =>
      Automerge.change(Automerge.init<AnyRecord>({ actor }), (d) => {
        d[NAME] = null;
      });
    const [highActor] = Automerge.applyChanges(nullAt1('ff'.repeat(16)), [migrationChange(NAME)]);
    const [lowActor] = Automerge.applyChanges(nullAt1('00'.repeat(16)), [migrationChange(NAME)]);
    expect(highActor[NAME]).toBeNull();
    expect(plain(lowActor[NAME])).toEqual({});
  });
});

describe('automerge semantics (d): root conflicts are visible', () => {
  it('getConflicts reports both values for a root key both devices assigned', () => {
    const { a, b } = fork(Automerge.init<AnyRecord>());
    const a2 = Automerge.change(a, (d) => {
      d.coll = { e1: { id: 'e1' } };
    });
    const b2 = Automerge.change(b, (d) => {
      d.coll = { e2: { id: 'e2' } };
    });
    const merged = converge(a2, b2);
    expect(Object.keys(Automerge.getConflicts(merged, 'coll') ?? {})).toHaveLength(2);
  });
});

describe('automerge semantics (e): concurrent lazy Counter creation (Phase 2)', () => {
  it('both counters are readable via getConflicts on the nested object and sum exactly', () => {
    const origin = Automerge.from<AnyRecord>({ accounts: { a1: { id: 'a1', balance: 100 } } });
    const { a, b } = fork(origin);
    const debit = (doc: Automerge.Doc<AnyRecord>, by: number) =>
      Automerge.change(doc, (d) => {
        const acct = (d.accounts as AnyRecord).a1 as AnyRecord;
        acct.balanceDelta = new Automerge.Counter();
        (acct.balanceDelta as Automerge.Counter).increment(by);
      });
    const merged = converge(debit(a, -20), debit(b, -30));
    const acct = (merged.accounts as AnyRecord).a1 as AnyRecord;
    const values = Object.values(Automerge.getConflicts(acct, 'balanceDelta') ?? {});
    expect(values).toHaveLength(2);
    const sum = values.reduce<number>((s, v) => s + (v as Automerge.Counter).value, 0);
    expect(sum).toBe(-50);
  });
});

// ─── Phase 2: single-writer Counters in a root map ──────────────────────────────

type CounterDoc = { counterDeltas: Record<string, Automerge.Counter> } & AnyRecord;
const KEY = 'accounts/A/balance/w';

/** A doc whose `counterDeltas` map is ONE object on every fork (as the stored change makes it). */
function counterOrigin(): Automerge.Doc<CounterDoc> {
  return Automerge.from<CounterDoc>({
    counterDeltas: {},
    accounts: { A: { id: 'A', balance: 100 } },
  });
}

/** Increment `key` by `by` in one change, creating the Counter first when `create`. */
const bump = (doc: Automerge.Doc<CounterDoc>, key: string, by: number, create = false) =>
  Automerge.change(doc, (d) => {
    if (create) d.counterDeltas[key] = new Automerge.Counter();
    d.counterDeltas[key]!.increment(by);
  });

const counterValues = (doc: Automerge.Doc<CounterDoc>, key: string): number[] =>
  Object.values(Automerge.getConflicts(doc.counterDeltas, key) ?? {})
    .map((v) => (v as Automerge.Counter).value)
    .sort((x, y) => x - y);

describe("automerge semantics (e'): a later increment double-applies to conflicting Counters", () => {
  it('two lazily created Counters (-20, -30) plus one increment of -5 read -25 and -35', () => {
    const { a, b } = fork(counterOrigin());
    const merged = converge(bump(a, KEY, -20, true), bump(b, KEY, -30, true));
    // The true total after the increment is -55. The sum of conflicts is -60 and the winner is
    // one of them: neither read is right, and the error grows with every later increment.
    expect(counterValues(bump(merged, KEY, -5), KEY)).toEqual([-35, -25]);
  });
});

describe('automerge semantics (f): view reads are heads-aware, getConflicts on a view is not', () => {
  it('a key absent at older heads reads undefined on the view; getConflicts still reports now', () => {
    const origin = counterOrigin();
    const baseline = Automerge.getHeads(origin);
    const { a, b } = fork(origin);
    const merged = converge(bump(a, KEY, -20, true), bump(b, KEY, -30, true));
    const old = Automerge.view(merged, baseline);
    expect(old.counterDeltas[KEY]).toBeUndefined();
    expect(counterValues(old, KEY)).toEqual([-30, -20]);
  });
});

describe('automerge semantics (g): toJS / from carry Counters; a folded source is plain', () => {
  it('toJS keeps a Counter instance, from re-imports it as a working Counter', () => {
    const doc = bump(counterOrigin(), KEY, -202_500, true);
    const js = Automerge.toJS(doc);
    expect(js.counterDeltas[KEY]).toBeInstanceOf(Automerge.Counter);
    expect(js.counterDeltas[KEY]!.value).toBe(-202_500);
    const rebuilt = Automerge.from<CounterDoc>(js);
    expect(rebuilt.counterDeltas[KEY]).toBeInstanceOf(Automerge.Counter);
    expect(bump(rebuilt, KEY, -1).counterDeltas[KEY]!.value).toBe(-202_501);
  });

  it('a folded source (empty map, plain-number ledger) imports as plain values', () => {
    const source = {
      counterDeltas: {},
      foldedCounters: { [KEY]: -202_500 },
      accounts: { A: { id: 'A', balance: 79.75 } },
    };
    const rebuilt = Automerge.from<AnyRecord>(structuredClone(source));
    const ledger = rebuilt.foldedCounters as Record<string, unknown>;
    expect(ledger[KEY]).toBe(-202_500);
    expect(ledger[KEY]).not.toBeInstanceOf(Automerge.Counter);
    expect(plain(rebuilt)).toEqual(source);
  });
});

describe('automerge semantics (h): diff reports Counter writes at [counterDeltas, key]', () => {
  it('creation is `put` with a Counter, an increment is `inc` with a number', () => {
    const origin = counterOrigin();
    const created = bump(origin, KEY, 0, true);
    const incremented = bump(created, KEY, -7);
    const puts = Automerge.diff(
      incremented,
      Automerge.getHeads(origin),
      Automerge.getHeads(created)
    );
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({ action: 'put', path: ['counterDeltas', KEY] });
    expect((puts[0] as { value: unknown }).value).toBeInstanceOf(Automerge.Counter);
    const incs = Automerge.diff(
      incremented,
      Automerge.getHeads(created),
      Automerge.getHeads(incremented)
    );
    expect(incs).toEqual([{ action: 'inc', path: ['counterDeltas', KEY], value: -7 }]);
  });
});

describe('automerge semantics (j): an absolute set concurrent with an increment', () => {
  it('merges to set + delta (both survive: the transaction happened, so it is counted)', () => {
    const { a, b } = fork(counterOrigin());
    const setOnA = Automerge.change(a, (d) => {
      (d.accounts as Record<string, AnyRecord>).A!.balance = 200;
    });
    const merged = converge(setOnA, bump(b, KEY, -202_500, true)); // -20.25 in minor units
    const balance = (merged.accounts as Record<string, AnyRecord>).A!.balance as number;
    const minor = merged.counterDeltas[KEY]!.value;
    expect([balance, minor]).toEqual([200, -202_500]);
    expect((Math.round(balance * 10_000) + minor) / 10_000).toBe(179.75);
  });
});

describe('automerge semantics (k): Counters survive save/load', () => {
  it('a loaded Counter keeps its value and stays incrementable', () => {
    const loaded = Automerge.load<CounterDoc>(
      Automerge.save(bump(counterOrigin(), KEY, -202_500, true))
    );
    expect(loaded.counterDeltas[KEY]).toBeInstanceOf(Automerge.Counter);
    expect(loaded.counterDeltas[KEY]!.value).toBe(-202_500);
    expect(bump(loaded, KEY, 2_500).counterDeltas[KEY]!.value).toBe(-200_000);
  });
});

describe('automerge semantics (l): Counters are integer-only', () => {
  it('a non-integer increment is truncated, and a fractional one is dropped', () => {
    const halved = bump(counterOrigin(), KEY, -20.5, true);
    expect(halved.counterDeltas[KEY]!.value).toBe(-20);
    expect(bump(halved, KEY, 0.25).counterDeltas[KEY]!.value).toBe(-20);
  });

  it('holds integers exactly up to MAX_SAFE_INTEGER (through save/load)', () => {
    const big = 9_007_199_254_739_980;
    const doc = Automerge.load<CounterDoc>(Automerge.save(bump(counterOrigin(), KEY, big, true)));
    expect(doc.counterDeltas[KEY]!.value).toBe(big);
    expect(bump(doc, KEY, -big).counterDeltas[KEY]!.value).toBe(0);
  });
});

describe('automerge semantics (m): a draft Counter reads its own change', () => {
  it("Object.entries(draft.counterDeltas) yields Counters whose value includes this change's increments", () => {
    const origin = bump(counterOrigin(), KEY, -10, true);
    let seen: number[] = [];
    Automerge.change(origin, (d) => {
      d.counterDeltas[KEY]!.increment(-5);
      d.counterDeltas['goals/G/currentAmount/w'] = new Automerge.Counter();
      d.counterDeltas['goals/G/currentAmount/w']!.increment(7);
      seen = Object.entries(d.counterDeltas).map(([, c]) => {
        expect(c).toBeInstanceOf(Automerge.Counter);
        return c.value;
      });
    });
    expect(seen.sort((x, y) => x - y)).toEqual([-15, 7]);
  });
});

describe('automerge semantics (n): JSON of a Counter, and conflicts on a nested map', () => {
  it('JSON.stringify of a map holding a Counter yields the plain number', () => {
    const doc = bump(counterOrigin(), KEY, -202_500, true);
    expect(JSON.parse(JSON.stringify(doc.counterDeltas))).toEqual({ [KEY]: -202_500 });
  });

  it('getConflicts on the nested map: undefined for one writer, one entry per writer otherwise', () => {
    const single = bump(counterOrigin(), KEY, -1, true);
    expect(Automerge.getConflicts(single.counterDeltas, KEY)).toBeUndefined();
    const { a, b } = fork(counterOrigin());
    const merged = converge(bump(a, KEY, -1, true), bump(b, KEY, -2, true));
    expect(counterValues(merged, KEY)).toEqual([-2, -1]);
  });
});

describe('automerge semantics (o): actor lifetime, and an absent root key', () => {
  it('the actor is stable across merge and fresh on every load (no actor pinned)', () => {
    const { a, b } = fork(counterOrigin());
    const actor = Automerge.getActorId(a);
    const merged = Automerge.merge(a, bump(b, KEY, 1, true));
    expect(Automerge.getActorId(merged)).toBe(actor);
    const bytes = Automerge.save(merged);
    const one = Automerge.load<CounterDoc>(bytes);
    const two = Automerge.load<CounterDoc>(bytes);
    expect(Automerge.getActorId(one)).not.toBe(actor);
    expect(Automerge.getActorId(one)).not.toBe(Automerge.getActorId(two));
  });

  it('an absent counterDeltas reads undefined on a plain read', () => {
    const legacy = Automerge.from<AnyRecord>({ accounts: {} });
    expect(legacy.counterDeltas).toBeUndefined();
  });
});

describe('automerge semantics (p): a plain-integer carry register (writer flip gate)', () => {
  const REG = 'accounts/A/balance@2/carry.abc.3';
  /** Put the plain integer `v` at `key` in one change. */
  const put = (doc: Automerge.Doc<CounterDoc>, key: string, v: number) =>
    Automerge.change(doc, (d) => {
      (d.counterDeltas as unknown as AnyRecord)[key] = v;
    });

  it('reads back through the fold, toJS and save/load as the same integer', () => {
    const doc = put(counterOrigin(), REG, 5);
    const raw = (doc.counterDeltas as unknown as AnyRecord)[REG];
    expect(raw).toBe(5);
    expect(raw).not.toBeInstanceOf(Automerge.Counter);
    // The fold reads it through `counterValue` (5 minor units at two decimals).
    expect(foldIndex(doc).major('accounts', 'A', 'balance')).toBe(0.05);
    const js = Automerge.toJS(doc) as AnyRecord;
    expect((js.counterDeltas as AnyRecord)[REG]).toBe(5);
    const loaded = Automerge.load<CounterDoc>(Automerge.save(doc));
    expect((loaded.counterDeltas as unknown as AnyRecord)[REG]).toBe(5);
    expect(foldIndex(loaded).major('accounts', 'A', 'balance')).toBe(0.05);
    // `from` of a `toJS` source keeps it a plain integer (the compaction path).
    const reimported = Automerge.from(js);
    expect((reimported.counterDeltas as AnyRecord)[REG]).toBe(5);
  });

  it('two concurrent puts converge to ONE visible value, with getConflicts listing both', () => {
    const { a, b } = fork(counterOrigin());
    const five = put(a, REG, 5);
    const seven = put(b, REG, 7);
    // `converge` merges both ways and asserts both orders read the same.
    const merged = converge(five, seven);
    const shown = (merged.counterDeltas as unknown as AnyRecord)[REG];
    expect([5, 7]).toContain(shown);
    const all = Object.values(Automerge.getConflicts(merged.counterDeltas, REG) ?? {});
    expect(all.sort()).toEqual([5, 7]);
    // The fold sees exactly one of them, never their sum.
    expect([0.05, 0.07]).toContain(foldIndex(merged).major('accounts', 'A', 'balance'));
  });

  it('a later put overwrites it in place (the own-actor register rule), no conflict', () => {
    const doc = put(put(counterOrigin(), REG, 5), REG, 9);
    expect((doc.counterDeltas as unknown as AnyRecord)[REG]).toBe(9);
    expect(Automerge.getConflicts(doc.counterDeltas, REG)).toBeUndefined();
  });

  it('`.increment` on it throws instead of corrupting it (why a register is never a Counter)', () => {
    const doc = put(counterOrigin(), REG, 5);
    expect(() =>
      Automerge.change(doc, (d) => {
        (d.counterDeltas[REG] as Automerge.Counter).increment(1);
      })
    ).toThrow(TypeError);
    expect((doc.counterDeltas as unknown as AnyRecord)[REG]).toBe(5);
  });
});

// ─── #124: structural strings as ImmutableString scalars ────────────────────────

describe('automerge semantics (q): ImmutableString (#124)', () => {
  const Imm = Automerge.ImmutableString;
  const isImm = Automerge.isImmutableString;
  type ListItem = { id: unknown; title: string; done: boolean };
  type ScalarDoc = {
    m: AnyRecord;
    tags: unknown[];
    lists: Record<string, { id: unknown; title: string; items: ListItem[] }>;
  };
  const ops = (doc: Automerge.Doc<unknown>) => Automerge.stats(doc).numOps;
  const scalarOrigin = () => Automerge.from<ScalarDoc>({ m: {}, tags: ['p'], lists: {} });
  /** Apply `fn` in one change; return the doc and how many ops it wrote. The count is taken
   *  BEFORE the change: `stats` on the superseded handle reads the shared, updated state. */
  function write(doc: Automerge.Doc<ScalarDoc>, fn: (d: ScalarDoc) => void) {
    const before = ops(doc);
    const after = Automerge.change(doc, fn);
    return { doc: after, delta: ops(after) - before };
  }

  it('a key write is ONE op and reads back as an ImmutableString; a plain string is 1 + n', () => {
    const s = write(scalarOrigin(), (d) => {
      d.m.k = new Imm('2026-10-20');
    });
    expect(s.delta).toBe(1);
    expect(isImm(s.doc.m.k)).toBe(true);
    expect(String(s.doc.m.k)).toBe('2026-10-20');
    const t = write(scalarOrigin(), (d) => {
      d.m.k = '2026-10-20';
    });
    expect(t.delta).toBe(1 + '2026-10-20'.length); // makeText + one op per character
    expect(t.doc.m.k).toBe('2026-10-20');
  });

  it('a whole nested entity assigned under a collection key keeps every str field', () => {
    // makeMap, id, title 'x' (makeText + 1), makeList, item makeMap, item id, item title ''
    // (makeText alone), done = 9. Each str is ONE op whatever its length.
    const { doc, delta } = write(scalarOrigin(), (d) => {
      d.lists.L1 = {
        id: new Imm('L1'),
        title: 'x',
        items: [{ id: new Imm('a'), title: '', done: false }],
      };
    });
    expect(delta).toBe(9);
    expect(isImm(doc.lists.L1!.id)).toBe(true);
    expect(isImm(doc.lists.L1!.items[0]!.id)).toBe(true);
    expect(doc.lists.L1!.title).toBe('x');
  });

  it('push and splice into an existing list write ONE op per str element', () => {
    const pushed = write(scalarOrigin(), (d) => {
      d.tags.push(new Imm('q'));
    });
    expect(pushed.delta).toBe(1);
    const spliced = write(pushed.doc, (d) => {
      d.tags.splice(1, 0, new Imm('r'));
    });
    expect(spliced.delta).toBe(1);
    expect(spliced.doc.tags.map((v) => isImm(v))).toEqual([false, true, true]);
    expect(spliced.doc.tags.map(String)).toEqual(['p', 'r', 'q']);
  });

  it('from(toJS) preserves str and text exactly; a JSON round trip turns str into text', () => {
    const { doc } = write(scalarOrigin(), (d) => {
      d.m.s = new Imm('abc');
      d.m.t = 'abc';
    });
    const js = Automerge.toJS(doc) as ScalarDoc;
    expect(isImm(js.m.s)).toBe(true);
    const kept = Automerge.from(js);
    expect(isImm(kept.m.s)).toBe(true);
    expect(kept.m.t).toBe('abc');
    const json = Automerge.from(plain(js));
    expect(json.m.s).toBe('abc');
    expect(isImm(json.m.s)).toBe(false);
    expect(ops(json) - ops(kept)).toBe('abc'.length); // str 1 op became text 1 + 3
  });

  it('a text write and a str write to one key converge to ONE value, the other in getConflicts', () => {
    const { a, b } = fork(scalarOrigin());
    const text = Automerge.change(a, (d) => {
      d.m.k = 'from-text';
    });
    const scalar = Automerge.change(b, (d) => {
      d.m.k = new Imm('from-str');
    });
    const merged = converge(text, scalar);
    const shown = merged.m.k;
    expect(['from-text', 'from-str']).toContain(String(shown));
    // The visible value keeps its own form (the str winner reads back as an ImmutableString).
    expect(isImm(shown)).toBe(String(shown) === 'from-str');
    // `getConflicts` lists both, but as PLAIN strings: it erases the str form (3.5.0).
    const all = Object.values(Automerge.getConflicts(merged.m, 'k') ?? {});
    expect(all.sort()).toEqual(['from-str', 'from-text']);
  });

  it('structuredClone drops the marker; the marker is the own symbol _am_immutableString', () => {
    const v = new Imm('x');
    const cloned: unknown = structuredClone(v);
    expect(cloned).toEqual({ val: 'x' });
    expect(isImm(cloned)).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(v, Symbol.for('_am_immutableString'))).toBe(true);
    expect(Object.keys(v)).toEqual(['val']);
  });

  it('firstJsonDifference: two equal ImmutableStrings match; a string vs an ImmutableString does not', () => {
    expect(firstJsonDifference(new Imm('a'), new Imm('a'))).toBeNull();
    expect(firstJsonDifference('a', new Imm('a'))).not.toBeNull();
  });

  // The old-client proof. A doc whose `items[].id` are `str`, patched the way main patches it
  // (`base`/`next` are projections, so their ids are plain strings). The assertions are the
  // CORRECT outcome; the text row proves they hold for text, the str row proved the pre-R3
  // `keyOf` (`typeof item.id === 'string'`) broke them. Observed on 3.5.0 before Phase 2: the tick
  // falls back to a whole-array write with `reconcile_verify_failed`, and the additive write
  // inserts every item again (2 -> 5). Phase 2 R3 flipped both from `it.fails` to `it`.
  type IdForm = 'text' | 'str';
  function listDoc(form: IdForm) {
    const id = (s: string): unknown => (form === 'str' ? new Imm(s) : s);
    return Automerge.from<ScalarDoc>({
      m: {},
      tags: [],
      lists: {
        L1: {
          id: id('L1'),
          title: 'groceries',
          items: [
            { id: id('a'), title: 'milk', done: false },
            { id: id('b'), title: 'eggs', done: false },
          ],
        },
      },
    });
  }
  /** Reconcile `items` towards `next` from `base`, exactly as a `patch` op does per key. */
  function patchItems(
    doc: Automerge.Doc<ScalarDoc>,
    next: ListItem[],
    base: ListItem[] | undefined
  ) {
    const ctx: ReconcileContext = { writes: 0, notes: [] };
    const { doc: after, delta } = write(doc, (d) => {
      reconcileInto(d.lists.L1 as unknown as AnyRecord, 'items', next, base, ctx);
    });
    return { items: after.lists.L1!.items, delta, ctx };
  }
  const baseOf = (doc: Automerge.Doc<ScalarDoc>) => plain(Automerge.toJS(doc).lists.L1!.items);

  function expectTickMatched(form: IdForm) {
    const doc = listDoc(form);
    const base = baseOf(doc);
    const next = base.map((it, i) => (i === 0 ? { ...it, done: true } : it));
    const { items, delta, ctx } = patchItems(doc, next, base);
    expect(ctx.notes).toEqual([]);
    expect(delta).toBe(1); // one fine-grained `done` write, no whole-array fallback
    expect(items.map((it) => it.done)).toEqual([true, false]);
    expect(items.every((it) => isImm(it.id))).toBe(form === 'str'); // ids untouched
  }
  function expectAdditiveMatched(form: IdForm) {
    const doc = listDoc(form);
    const next = [...baseOf(doc), { id: 'c', title: 'bread', done: false }];
    const { items } = patchItems(doc, next, undefined);
    expect(items.map((it) => String(it.id))).toEqual(['a', 'b', 'c']);
  }

  it('control: text ids, a tick patch matches the keyed items', () => expectTickMatched('text'));
  it('control: text ids, an additive patch inserts only the new item', () =>
    expectAdditiveMatched('text'));
  // Failed before Phase 2 R3 (`keyOf` read `typeof item.id`); passes now it compares `str(item.id)`.
  it('str ids: a tick patch matches the keyed items', () => expectTickMatched('str'));
  it('str ids: an additive patch inserts only the new item', () => expectAdditiveMatched('str'));
});

describe('automerge semantics (r): the hidden APIs the heal of displaced maps reads', () => {
  type SettingsDoc = { settings: AnyRecord };
  const origin = (): Automerge.Doc<SettingsDoc> =>
    Automerge.change(Automerge.init<SettingsDoc>(), (d) => {
      d.settings = { theme: 'light', aiApiKeys: { claude: 'k-0' } };
    });

  it('decodeChange: the replacing makeMap names the displaced map in pred; objInfo and materialize read it', () => {
    const o = origin();
    const displaced = Automerge.getObjectId(o, 'settings')!;
    const { a, b } = fork(o);
    const peer = Automerge.change(a, (d) => {
      d.settings.planToken = 'tok-1'; // a per-key write into the map b will replace
    });
    const before = Automerge.getHeads(b);
    const replaced = Automerge.change(b, (d) => {
      d.settings = { theme: 'dark', weekStart: 1 };
    });
    const merged = Automerge.merge(Automerge.clone(replaced), peer);

    const change = Automerge.decodeChange(Automerge.getChangesSince(replaced, before)[0]!);
    const makeMap = change.ops.find((op) => op.action === 'makeMap' && op.key === 'settings')!;
    expect(makeMap.obj).toBe('_root');
    expect(makeMap.pred).toEqual([displaced]);
    const winner = Automerge.getObjectId(merged, 'settings')!;
    expect(winner).toBe(`${change.startOp + change.ops.indexOf(makeMap)}@${change.actor}`);

    const backend = Automerge.getBackend(merged);
    expect(backend.objInfo(displaced)).toEqual({ id: displaced, type: 'map' }); // no path
    expect(backend.objInfo(winner)).toMatchObject({ type: 'map', path: ['settings'] });
    // A key write names no object in pred; a string value is a text object (objInfo answers
    // `text`), a scalar's op id is no object at all (objInfo throws).
    const opId = (i: number) => `${change.startOp + i}@${change.actor}`;
    const text = change.ops.findIndex((op) => op.action === 'makeText' && op.key === 'theme');
    expect(change.ops[text]!.pred).toEqual([]);
    expect(backend.objInfo(opId(text))).toMatchObject({ type: 'text' });
    const scalar = change.ops.findIndex((op) => op.action === 'set' && op.key === 'weekStart');
    expect(change.ops[scalar]!.pred).toEqual([]);
    expect(() => backend.objInfo(opId(scalar))).toThrow();

    // Ours now (the peer's write arrived in this merge), and at the replacing writer's heads.
    expect(plain(backend.materialize(displaced))).toEqual({
      theme: 'light',
      aiApiKeys: { claude: 'k-0' },
      planToken: 'tok-1',
    });
    expect(
      plain((Automerge.view(merged, before) as SettingsDoc).settings).planToken
    ).toBeUndefined();
    expect(plain(backend.materialize(displaced, change.deps))).toEqual({
      theme: 'light',
      aiApiKeys: { claude: 'k-0' },
    });
    expect(plain(backend.materialize(winner, before))).toEqual({});
  });

  it('a change that throws commits nothing, and the handle stays usable', () => {
    const o = origin();
    const heads = Automerge.getHeads(o);
    expect(() =>
      Automerge.change(o, (d) => {
        d.settings.theme = 'dark';
        throw new Error('boom');
      })
    ).toThrow('boom');
    expect(Automerge.getHeads(o)).toEqual(heads);
    expect(o.settings.theme).toBe('light');
    const next = Automerge.change(o, (d) => {
      d.settings.theme = 'dark';
    });
    expect(next.settings.theme).toBe('dark');
  });

  it('two replacements of one map: getAll, getWithType at heads, the creating change by op id', () => {
    const o = origin();
    const displaced = Automerge.getObjectId(o, 'settings')!;
    const loserSide = Automerge.change(Automerge.clone(o, '0a'.repeat(16)), (d) => {
      d.settings = { theme: 'dark' };
    });
    const loser = Automerge.getObjectId(loserSide, 'settings')!;
    const written = Automerge.change(loserSide, (d) => {
      d.settings.planToken = 'tok-1'; // a per-key write into the map that will lose
    });
    const before = Automerge.getHeads(written);
    const winnerSide = Automerge.change(Automerge.clone(o, 'fb'.repeat(16)), (d) => {
      d.settings = { theme: 'blue' };
    });
    const merged = Automerge.merge(Automerge.clone(written), winnerSide);
    const winner = Automerge.getObjectId(merged, 'settings')!;
    expect(winner).not.toBe(loser);

    const backend = Automerge.getBackend(merged);
    expect(backend.getAll('_root', 'settings').map((v) => v[1])).toEqual(
      expect.arrayContaining([winner, loser])
    );
    expect(backend.getAll('_root', 'settings', [])).toEqual([]);
    expect(backend.getAll('_root', 'settings', before).map((v) => v[1])).toEqual([loser]);
    expect(backend.getWithType('_root', 'settings', before)).toEqual(['map', loser]);

    const [counter, actor] = loser.split('@') as [string, string];
    const meta = Automerge.getChangesMetaSince(merged, []).find(
      (m) => m.actor === actor && m.startOp <= +counter && +counter <= m.maxOp
    )!;
    const change = backend.getDecodedChangeByHash(meta.hash)!;
    const op = change.ops[+counter - change.startOp]!;
    expect(op).toMatchObject({ action: 'makeMap', obj: '_root', key: 'settings' });
    expect(op.pred).toEqual([displaced]);
    expect(meta.maxOp).toBe(change.startOp + change.ops.length - 1); // inclusive
    expect(plain(backend.materialize(loser, [meta.hash]))).toEqual({ theme: 'dark' });
    expect(plain(backend.materialize(loser))).toEqual({ theme: 'dark', planToken: 'tok-1' });
  });
});
