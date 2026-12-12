/**
 * The heal for displaced maps (stale-file protection R4.16 to R4.19, plan
 * `2026-12-11-stale-file-protection.md`, spike S3).
 *
 * WHAT IT REPAIRS. A build older than the fix writes some maps WHOLE: the July builds assign
 * `draft.settings = {...}`, and their `patch` assigns `entity.loan = {...}` on every asset save.
 * Each such write creates a new map whose `pred` names the old one (D). Once the histories merge,
 * every per-key write a current device made into D is orphaned: still in the history, invisible
 * in the document. The heal finds every map that has stood at the key and writes back, per key,
 * what each changed and the winner did not.
 *
 * ONE DETECTOR, ONE HEALER, TWO RANGES (R4.19). `healAfterMerge` runs over the changes a merge
 * added (since the heads captured before it); `healHistory` runs over the whole history on a
 * wholesale install, and on the pending retry (`healPending.ts`). Both read change BYTES: a byte
 * filter for the watched key names (`changeMayHoldKey`, shared with `planTokenHistory.ts`), then
 * `decodeChange` of the hits. Never `inspectChange` (11 s at 5,050 changes, spike S3).
 *
 * WHAT TRIGGERS A HEAL. A decoded `makeMap` op at a watched key (root `settings`, or any
 * `MERGE_FIELDS` key below the root) whose `pred` names a map (`objInfo(pred).type`; a scalar
 * pred throws there and is skipped). Two devices CREATING `settings` at once both write an empty
 * `pred`, so that case is found only as a root conflict with a losing value new to the range (a
 * conflict persists after the heal, so "a conflict exists" would fire forever). A `makeList` over
 * a list, and a `makeMap` over an entity at a collection map, are reported (`skipped`), never
 * healed (R4.18). Anything else (a value object such as `rule` replaced whole) is the
 * reconciler's ordinary write and ignored. A triggered key heals its WHOLE LINEAGE (every map
 * that has stood there: the values there now and, transitively, every map one of them
 * replaced), so a merge-time heal and an install scan of the same file decide the same way.
 *
 * THE RULE (`planHeal`, pure). Three-way per key: write ours into the winner only where ours
 * differs from base AND the winner still equals the winner's base (a delete when ours lacks the
 * key); where both changed, keep the winner and count it. Recurse into `MERGE_FIELDS` maps,
 * writing per sub-key into the winner's existing map. A `SET_SETTINGS_KEPT_KEYS` key the whole
 * write left out (base and ours hold it, the winner never did) is restored: an omission there is
 * the #95 hydration window, not a deliberate delete.
 *
 * THE BASE (`pairInputs`, the one place it is chosen). The winner's LINE is the winner and the
 * maps it was written from (each replacement's view showed its predecessor). Each earlier map
 * offers only what changed in it since its values last reached the winner: the view of the
 * replacement written from it (a map on the line), a losing replacement's own creation (any
 * other), and every heal of it into any map, whose target carries what it got onward. A value a
 * heal copied into a map belongs to the heal's source and is not offered again where the source
 * already handed it to the winner's line; a copy the map overwrote since is a decision over the
 * copy, measured from the copy. The winner's side is read where that offer landed:
 * the newest map on the line that existed then, so a key the line changed after the offer is its
 * decision and stays. Maps are healed carriers first (a map before the maps whose values a heal
 * copied into it), then along the line, so a source sees the winner as its carrier left it.
 *
 * THE LEDGER (R4.17). Every offer that restored or kept back a value stores its post-heal heads
 * at the flat key `"<mapId>><winnerId>|<actor>"` in the root `healLedger` map (an offer that only
 * found conflicts stamps an empty change first, so the recorded change never names someone else's
 * edit). The ledger is how a revert after a heal stays reverted: those heads are the map's next
 * base, on every device and in every later scan.
 *
 * FAILURE. Nothing here throws to the merge. A heal that throws is rolled back by Automerge (the
 * change never commits), is NOT ledgered, and is reported in `failed`, so the pending scan
 * (`healPending.ts`) retries it on the next open.
 *
 * Hidden APIs: `getBackend` (`materialize`, `objInfo`) and `decodeChange` are `@hidden` in
 * Automerge 3.5.0; `automergeSemantics.test.ts` (r) pins what this module relies on.
 */
import * as Automerge from '@automerge/automerge';
import { COLLECTION_NAMES, type FamilyDocument } from '@/types/automerge';
import type { Settings } from '@/types/models';
import { changeMayHoldKey } from './planTokenHistory';
import type { HealApplied, HealReport, HealSkipped } from './protocol';
import { MERGE_FIELDS, canonicalEqual } from './reconcile';
import { docValue, isMapValue, str } from './scalarStrings';

type Doc = Automerge.Doc<FamilyDocument>;
type Heads = Automerge.Heads;
type AnyRecord = Record<string, unknown>;
type Backend = ReturnType<typeof Automerge.getBackend>;

/**
 * Settings keys the APP writes as a record of something that happened (a paid claim, a one-time
 * migration, a kit or consent confirmation, a dismissal), never as a preference that a caller of
 * `setSettings` means to set. None has a default, and losing one has a consequence the family
 * cannot undo from Settings (the plan token needs an ops reclaim; a lost back-fill stamp lets a
 * device re-run the #55 migration over a later deliberate "None").
 *
 * Two readers: `setSettings` (`docOps.ts`) keeps the stored value when its whole object LACKS
 * one of these, and the heal restores one an old build's whole write left out. Clearing one is
 * `patchSettings` with `deleteKeys`, never an omission. Add a key here when a new
 * machine-written settings field ships.
 *
 * S1 (2026-12-11): a paying family's `planToken` vanished after a device on a July build wrote
 * the whole settings object from a view that did not contain the token.
 */
export const SET_SETTINGS_KEPT_KEYS = [
  'planToken',
  'activityReminderBackfilledAt',
  'recoveryKitConfirmedAt',
  'recoveryKitConfirmedVia',
  'aiStatementConsentAcknowledgedAt',
  'aiIngredientsConsentAcknowledgedAt',
  'feedbackLastPromptedAt',
  'dismissedHintKeys',
  'recentStartTimes',
] as const satisfies readonly (keyof Settings)[];

const KEPT_KEYS: ReadonlySet<string> = new Set(SET_SETTINGS_KEPT_KEYS);
const ROOT = '_root';
const SETTINGS = 'settings';
const LEDGER = 'healLedger';
/** The watched key names (R4.18): root `settings` plus `MERGE_FIELDS`. Widen coverage there. */
const WATCHED_BYTES: readonly Uint8Array[] = [SETTINGS, ...MERGE_FIELDS].map((k) =>
  new TextEncoder().encode(k)
);
const COLLECTIONS: ReadonlySet<string> = new Set(COLLECTION_NAMES);
/** Default bound on the history scan's decode step (R4.19; `getAllChanges` itself is one call). */
export const HEAL_SCAN_BUDGET_MS = 2_000;

// ─── The rule (pure) ─────────────────────────────────────────────────────────

/** One write the heal makes: `key` in the map at `under` (relative to the healed map). */
export interface HealWrite {
  under: readonly string[];
  key: string;
  value?: unknown;
  delete?: true;
}

export interface HealPlan {
  writes: HealWrite[];
  conflicted: number;
}

/** The kept-key exception's inputs: only for root `settings`, only on a first heal. */
export interface KeptKeyCheck {
  keys: ReadonlySet<string>;
  /** The winner exactly as the replacing change wrote it: the key must be absent there too. */
  winnerAtCreation: AnyRecord;
}

/**
 * The three-way rule (R4.16) over plain JSON maps. `base` is the healed map at its last offer,
 * `winnerBase` the winner's line where that offer landed (`pairInputs` chooses both).
 */
export function planHeal(
  ours: AnyRecord,
  base: AnyRecord,
  winnerBase: AnyRecord,
  winner: AnyRecord,
  kept?: KeptKeyCheck
): HealPlan {
  const plan: HealPlan = { writes: [], conflicted: 0 };
  rule([], ours, base, winnerBase, winner, plan, kept);
  return plan;
}

function rule(
  under: readonly string[],
  ours: AnyRecord,
  base: AnyRecord,
  winnerBase: AnyRecord,
  winner: AnyRecord,
  plan: HealPlan,
  kept: KeptKeyCheck | undefined
): void {
  const keys = new Set([...Object.keys(ours), ...Object.keys(base), ...Object.keys(winner)]);
  for (const key of keys) {
    /* eslint-disable security/detect-object-injection -- key is an own key of one of the maps */
    const o = ours[key];
    const b = base[key];
    const w = winner[key];
    const bw = winnerBase[key];
    const keptOmission = kept?.keys.has(key) && kept.winnerAtCreation[key] === undefined;
    /* eslint-enable security/detect-object-injection */
    if (canonicalEqual(w, o)) continue; // the winner already holds ours
    if (keptOmission && w === undefined && o !== undefined && b !== undefined) {
      plan.writes.push({ under, key, value: o });
      continue;
    }
    if (canonicalEqual(o, b)) continue; // this side did not change it
    if (MERGE_FIELDS.has(key) && isMapValue(o) && isMapValue(w)) {
      // Per sub-key into the winner's EXISTING map: a flat rule would call `aiApiKeys` a
      // conflict and lose one side's sub-key, and a whole write would itself displace a map.
      rule(
        [...under, key],
        o,
        isMapValue(b) ? b : {},
        isMapValue(bw) ? bw : {},
        w,
        plan,
        undefined
      );
      continue;
    }
    if (canonicalEqual(w, bw)) {
      plan.writes.push(o === undefined ? { under, key, delete: true } : { under, key, value: o });
    } else {
      plan.conflicted++; // both sides changed it: the winner stays
    }
  }
}

// ─── Detection ───────────────────────────────────────────────────────────────

/** A decoded `makeMap` / `makeList` op with a non-empty `pred`. */
interface Candidate {
  list: boolean;
  obj: string;
  key: string;
  pred: readonly string[];
  /** The created object's id (`${startOp + index}@${actor}`). */
  newId: string;
  /** The writer's view: the change's deps. */
  deps: Heads;
  /** The change that created the object. */
  hash: string;
}

/** A watched key the range touched: `parent[key]`, the parent by object id. */
interface WatchedKey {
  parentId: string;
  key: string;
}

/** What the detector needs from before a merge: the heads, for the range and for "new". */
export interface HealCapture {
  heads: Heads;
}

/** Capture what the detector needs BEFORE `Automerge.merge`, which mutates `local` in place. */
export function captureForHeal(doc: Doc): HealCapture {
  return { heads: Automerge.getHeads(doc) };
}

function settingsConflictIds(doc: Doc): Set<string> {
  const values = Automerge.getConflicts(doc, SETTINGS);
  return new Set(values ? Object.keys(values) : []);
}

/** A chunk's 4-byte checksum (bytes 4 to 8, the hash's prefix), as an unsigned integer. */
function checksumOf(bytes: Uint8Array): number {
  return ((bytes[4]! << 24) | (bytes[5]! << 16) | (bytes[6]! << 8) | bytes[7]!) >>> 0;
}

/**
 * Decode, from `from` on, every change that may hold a watched key, and collect its candidates.
 * Stops once `deadline` passes (checked after each decode, so it always advances by one).
 */
function candidatesIn(
  changes: readonly Uint8Array[],
  from: number,
  deadline: number | null,
  now: () => number
): { found: Candidate[]; next: number; decoded: number } {
  const found: Candidate[] = [];
  let decoded = 0;
  let i = from;
  for (; i < changes.length; i++) {
    if (deadline !== null && decoded > 0 && now() > deadline) break;
    // eslint-disable-next-line security/detect-object-injection -- a numeric loop index
    const bytes = changes[i]!;
    if (!changeMayHoldKey(bytes, WATCHED_BYTES)) continue;
    const change = Automerge.decodeChange(bytes);
    decoded++;
    change.ops.forEach((op, index) => {
      if (op.action !== 'makeMap' && op.action !== 'makeList') return;
      if (!op.pred.length) return;
      found.push({
        list: op.action === 'makeList',
        obj: op.obj,
        key: op.key,
        pred: op.pred,
        newId: `${change.startOp + index}@${change.actor}`,
        deps: change.deps,
        hash: change.hash,
      });
    });
  }
  return { found, next: i, decoded };
}

/** The object type at `id`, or `undefined` when `id` is not an object (a scalar op's id). */
function objType(backend: Backend, id: string): string | undefined {
  try {
    return backend.objInfo(id).type;
  } catch {
    return undefined; // `objInfo` throws for a scalar op id: that pred was a value, not a map
  }
}

/**
 * A path for a report: entity ids dropped, list indexes as `[]`, and any other segment that is
 * not a plain field name (a dynamic map's id key) as `*`. Never carries an id.
 */
function labelFor(backend: Backend, obj: string, key: string): string {
  const path = obj === ROOT ? [] : backend.objInfo(obj).path;
  if (!path) return `?.${fieldLabel(key)}`;
  const parts = path
    .filter((_, i) => !(i === 1 && COLLECTIONS.has(String(path[0]))))
    .map((p) => (typeof p === 'number' ? '[]' : fieldLabel(p)));
  return [...parts, fieldLabel(key)].join('.');
}

function fieldLabel(segment: string): string {
  return /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(segment) ? segment : '*';
}

/** Sort candidates into watched keys to heal and replacements to report. */
function classify(
  doc: Doc,
  candidates: readonly Candidate[],
  beforeHeads: Heads
): { keys: WatchedKey[]; skipped: HealSkipped[] } {
  const backend = Automerge.getBackend(doc);
  const keys = new Map<string, WatchedKey>();
  const watch = (parentId: string, key: string): void => {
    keys.set(`${parentId}\n${key}`, { parentId, key });
  };
  const skipped: HealSkipped[] = [];
  for (const c of candidates) {
    for (const pred of c.pred) {
      const type = objType(backend, pred);
      if (type !== 'map' && type !== 'list') continue;
      const isWatched = c.obj === ROOT ? c.key === SETTINGS : MERGE_FIELDS.has(c.key);
      if (!c.list && type === 'map' && isWatched) {
        watch(c.obj, c.key);
      } else if (c.list) {
        skipped.push({ map: labelFor(backend, c.obj, c.key), reason: 'array' });
      } else if (type === 'map' && isCollectionMap(backend, c.obj)) {
        skipped.push({ map: String(backend.objInfo(c.obj).path![0]), reason: 'entity' });
      }
    }
  }
  // Two devices creating settings at once write empty preds: only a NEW losing value shows it.
  if (hasNewLoser(backend, ROOT, SETTINGS, beforeHeads)) watch(ROOT, SETTINGS);
  return { keys: [...keys.values()], skipped };
}

function isCollectionMap(backend: Backend, obj: string): boolean {
  const path = obj === ROOT ? null : backend.objInfo(obj).path;
  return !!path && path.length === 1 && COLLECTIONS.has(String(path[0]));
}

/** The ids of every map value at `obj[key]` (the winner and each conflict loser), at `heads`. */
function mapsAt(backend: Backend, obj: string, key: string, heads?: Heads): string[] {
  return backend
    .getAll(obj, key, heads)
    .filter((v): v is ['map', string] => v[0] === 'map')
    .map((v) => v[1]);
}

/** The map shown at `obj[key]` at `heads` (now when omitted), or `null`. */
function shownAt(backend: Backend, obj: string, key: string, heads?: Heads): string | null {
  const v = backend.getWithType(obj, key, heads);
  return v?.[0] === 'map' ? (v[1] as string) : null;
}

/**
 * A losing map value at `obj[key]` that this range brought: one the key did not hold before, or
 * the winner of then that lost now. A conflict that only persists is not new.
 */
function hasNewLoser(backend: Backend, obj: string, key: string, beforeHeads: Heads): boolean {
  const now = mapsAt(backend, obj, key);
  if (now.length < 2) return false;
  const winner = shownAt(backend, obj, key);
  const before = new Set(beforeHeads.length ? mapsAt(backend, obj, key, beforeHeads) : []);
  const wonBefore = before.size ? shownAt(backend, obj, key, beforeHeads) : null;
  return now.some((id) => id !== winner && (!before.has(id) || id === wonBefore));
}

// ─── The history the lineage reads ───────────────────────────────────────────

/** How a value at a watched key was created: its change, the writer's view, what it replaced. */
interface Creation {
  hash: string;
  deps: Heads;
  pred: readonly string[];
}

/**
 * Lookups into the change graph, listed once per detection and only when a key is healed: the
 * creating change of an object by its id (a replacement this range brought is among the decoded
 * candidates; any other is found in the change metadata and only its one change decoded), a
 * change's deps, and whether a change is in the past of some heads.
 */
interface History {
  creation(id: string): Creation | null;
  depsOf(hash: string): Heads | undefined;
  holds(heads: Heads, hash: string): boolean;
}

function historyOf(doc: Doc, candidates: readonly Candidate[]): History {
  const backend = Automerge.getBackend(doc);
  const known = new Map<string, Creation>(candidates.map((c) => [c.newId, c]));
  let meta: ReturnType<typeof Automerge.getChangesMetaSince> | null = null;
  let byHash: Map<string, Heads> | null = null;
  const pasts = new Map<string, Set<string>>();
  const listed = () => (meta ??= Automerge.getChangesMetaSince(doc, []));
  const deps = () => (byHash ??= new Map(listed().map((m) => [m.hash, m.deps])));
  return {
    creation(id) {
      const hit = known.get(id);
      if (hit) return hit;
      const at = id.indexOf('@');
      const counter = Number(id.slice(0, at));
      const actor = id.slice(at + 1);
      const m = listed().find(
        (c) => c.actor === actor && c.startOp <= counter && counter <= c.maxOp
      );
      const change = m ? backend.getDecodedChangeByHash(m.hash) : null;
      const op = change?.ops[counter - change.startOp];
      if (!m || !op) return null;
      const found: Creation = { hash: m.hash, deps: m.deps, pred: op.pred };
      known.set(id, found);
      return found;
    },
    depsOf: (hash) => deps().get(hash),
    holds(heads, hash) {
      const memo = [...heads].sort().join(',');
      let past = pasts.get(memo);
      if (!past) {
        past = new Set<string>();
        const stack = [...heads];
        while (stack.length) {
          const h = stack.pop()!;
          if (past.has(h)) continue;
          past.add(h);
          stack.push(...(deps().get(h) ?? []));
        }
        pasts.set(memo, past);
      }
      return past.has(hash);
    },
  };
}

/** One ledger entry: a heal offered `src` at `heads`. */
interface LedgerEntry {
  src: string;
  heads: Heads;
}

/** Every ledger entry whose heads this document holds (`"<src>><winner>|<actor>"` keys). */
function readLedger(doc: Doc): LedgerEntry[] {
  const ledger = (doc as { healLedger?: unknown }).healLedger;
  if (!isMapValue(ledger)) return [];
  const out: LedgerEntry[] = [];
  for (const [key, value] of Object.entries(ledger)) {
    const cut = key.indexOf('>');
    if (cut <= 0) continue;
    const heads = (str(value) ?? '').split(',').filter((h) => h && Automerge.hasHeads(doc, [h]));
    if (heads.length) out.push({ src: key.slice(0, cut), heads });
  }
  return out;
}

// ─── The lineage at one watched key ──────────────────────────────────────────

/**
 * One moment a map's values reached the map then standing at the key. `handover`: the view a
 * replacement on the winner's line was written from; `loss`: a value off the line, from its own
 * creation (empty for a concurrent creation); `heal`: a ledger entry, `target` the map it was
 * healed into.
 */
interface Offer {
  kind: 'handover' | 'loss' | 'heal';
  heads: Heads;
  target: string | null;
}

/** A heal into a map, from `from` (the map whose values it copied). */
interface HealInto {
  from: string;
  heads: Heads;
}

interface Lineage {
  parentId: string;
  key: string;
  /** The winner's path from the root. */
  path: Automerge.Prop[];
  winner: string;
  /** The winner's line: the winner, then each map the one before it was written from. */
  line: readonly string[];
  /** The maps to heal into the winner, in heal order. */
  order: readonly string[];
  offers: ReadonlyMap<string, readonly Offer[]>;
  healsInto: ReadonlyMap<string, readonly HealInto[]>;
}

/** The map-typed ids among a creation's preds. */
function mapPreds(backend: Backend, c: Creation | null): string[] {
  return c ? c.pred.filter((p) => objType(backend, p) === 'map') : [];
}

/**
 * Every map that has stood at the watched key, the winner's line, every offer each made, and
 * the heal order. `null` when there is nothing to heal into (a scalar winner, or none); a report
 * when the parent itself is gone (the entity was replaced).
 */
function lineageAt(
  doc: Doc,
  hist: History,
  ledger: readonly LedgerEntry[],
  at: WatchedKey
): Lineage | HealSkipped | null {
  const { parentId, key } = at;
  const parentPath = parentPathOf(doc, parentId);
  if (!parentPath) return { map: key, reason: 'entity' };
  const backend = Automerge.getBackend(doc);
  const winner = currentIdAt(doc, parentId, key);
  if (!winner || objType(backend, winner) !== 'map') return null;

  const maps = new Set<string>();
  const queue = mapsAt(backend, parentId, key);
  while (queue.length) {
    const id = queue.pop()!;
    if (maps.has(id)) continue;
    maps.add(id);
    queue.push(...mapPreds(backend, hist.creation(id)));
  }
  const line = [winner];
  for (;;) {
    const made = hist.creation(line[line.length - 1]!);
    const from = made ? shownAt(backend, parentId, key, made.deps) : null;
    if (!from || line.includes(from) || !mapPreds(backend, made).includes(from)) break;
    line.push(from);
  }

  const offers = new Map<string, Offer[]>();
  const healsInto = new Map<string, HealInto[]>();
  for (const id of maps) {
    if (id === winner) continue;
    const pos = line.indexOf(id);
    const made = hist.creation(id);
    offers.set(id, [
      pos > 0
        ? {
            kind: 'handover',
            heads: hist.creation(line[pos - 1]!)?.deps ?? [],
            target: line[pos - 1]!,
          }
        : {
            kind: 'loss',
            heads: mapPreds(backend, made).length ? [made!.hash] : [],
            target: winner,
          },
    ]);
  }
  for (const entry of ledger) {
    const mine = offers.get(entry.src);
    if (!mine) continue;
    const target = shownAt(backend, parentId, key, entry.heads);
    mine.push({ kind: 'heal', heads: entry.heads, target });
    if (target && target !== entry.src && maps.has(target)) {
      healsInto.set(target, [
        ...(healsInto.get(target) ?? []),
        { from: entry.src, heads: entry.heads },
      ]);
    }
  }
  return {
    parentId,
    key,
    path: [...parentPath, key],
    winner,
    line,
    order: healOrder([...offers.keys()], line, healsInto),
    offers,
    healsInto,
  };
}

/**
 * Carriers first: a map before every map whose values a heal copied into it, so a source is
 * healed against the winner its carrier already updated. Otherwise along the line (nearest the
 * winner first), then the rest by id; a cycle is broken in that same order.
 */
function healOrder(
  ids: readonly string[],
  line: readonly string[],
  healsInto: ReadonlyMap<string, readonly HealInto[]>
): string[] {
  const rank = (id: string): number => {
    const pos = line.indexOf(id);
    return pos > 0 ? pos : Number.MAX_SAFE_INTEGER;
  };
  const byRank = [...ids].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
  const waitingOn = new Map<string, Set<string>>(byRank.map((id) => [id, new Set<string>()]));
  for (const [carrier, heals] of healsInto) {
    if (!waitingOn.has(carrier)) continue;
    for (const h of heals) waitingOn.get(h.from)?.add(carrier);
  }
  const done = new Set<string>();
  while (done.size < byRank.length) {
    const free = byRank.filter((id) => !done.has(id));
    const next = free.find((id) => [...waitingOn.get(id)!].every((c) => done.has(c)));
    done.add(next ?? free[0]!);
  }
  return [...done];
}

/** The object id at `parent[key]` now (`parent` by id), or `null`. */
function currentIdAt(doc: Doc, parentId: string, key: string): string | null {
  const parent = proxyAt(doc, parentPathOf(doc, parentId));
  return parent ? Automerge.getObjectId(parent, key) : null;
}

function parentPathOf(doc: Doc, parentId: string): Automerge.Prop[] | undefined {
  return parentId === ROOT ? [] : Automerge.getBackend(doc).objInfo(parentId).path;
}

function proxyAt(root: unknown, path: readonly Automerge.Prop[] | undefined): AnyRecord | null {
  if (!path) return null;
  let at: unknown = root;
  for (const p of path) {
    if (at === null || typeof at !== 'object') return null;
    at = (at as AnyRecord)[p as string];
  }
  return at !== null && typeof at === 'object' ? (at as AnyRecord) : null;
}

// ─── The base: one place ─────────────────────────────────────────────────────

/** Plain JSON (an `ImmutableString` becomes its string, a Counter its number): rule input. */
function plainMap(value: unknown): AnyRecord {
  const copy: unknown = JSON.parse(JSON.stringify(value ?? {}));
  return isMapValue(copy) ? copy : {};
}

/** Historical reads of one detection (the history does not change under a heal). */
type ReadAt = (id: string, heads: Heads) => AnyRecord;

function readerOf(doc: Doc): ReadAt {
  const seen = new Map<string, AnyRecord>();
  const backend = Automerge.getBackend(doc);
  return (id, heads) => {
    if (!heads.length) return {};
    const memo = `${id}\n${heads.join(',')}`;
    let found = seen.get(memo);
    if (!found) {
      found = plainMap(backend.materialize(id, heads));
      seen.set(memo, found);
    }
    return found;
  };
}

interface PairInputs {
  ours: AnyRecord;
  base: AnyRecord;
  winnerBase: AnyRecord;
  kept?: KeptKeyCheck;
}

interface Context {
  doc: Doc;
  hist: History;
  read: ReadAt;
  lin: Lineage;
}

/**
 * The rule's inputs for one earlier map `id` and the current winner: THE place a base is chosen.
 * Base: the map at the union of every offer it made (its baseline and every heal of it, whatever
 * it was healed into). Winner's base: the newest map on the winner's line that existed there,
 * read there. Then each value a heal copied INTO the map (`withCopies`). Kept keys: only on the
 * first heal of the map the winner replaced.
 */
function pairInputs(ctx: Context, id: string): PairInputs {
  const { doc, hist, read, lin } = ctx;
  const offers = lin.offers.get(id) ?? [];
  const at = [...new Set(offers.flatMap((o) => o.heads))];
  const base = read(id, at);
  const onlyHandover = offers.length === 1 && offers[0]!.kind === 'handover';
  const inputs = withCopies(ctx, id, {
    ours: plainMap(Automerge.getBackend(doc).materialize(id)),
    base,
    winnerBase: onlyHandover ? base : lineAt(ctx, at),
  });
  const made = hist.creation(lin.winner);
  const kept =
    lin.parentId === ROOT && onlyHandover && lin.line[1] === id && made
      ? { keys: KEPT_KEYS, winnerAtCreation: read(lin.winner, [made.hash]) }
      : undefined;
  return { ...inputs, ...(kept ? { kept } : {}) };
}

/** The newest map on the winner's line that existed at `heads`, read there (`{}` for none). */
function lineAt(ctx: Context, heads: Heads): AnyRecord {
  if (!heads.length) return {};
  for (const id of ctx.lin.line) {
    const made = ctx.hist.creation(id);
    if (made && ctx.hist.holds(heads, made.hash)) return ctx.read(id, heads);
  }
  return {};
}

/**
 * The values a heal copied into `id` belong to the heal's source. A copy the map still holds is
 * unchanged (`ours` set to `base`) where the source handed that same value to the winner's line
 * through another offer: the source's own offer brings it, so the copy is not a second, older
 * offer of it; otherwise the map carries it on. A copy the map has overwritten since is a
 * decision made over it: its base is the copy, read on the winner's side where the source's
 * value landed on the line (else where the map's own offers did).
 */
function withCopies(
  ctx: Context,
  id: string,
  inputs: Omit<PairInputs, 'kept'>
): Omit<PairInputs, 'kept'> {
  const { hist, read, lin } = ctx;
  const heals = (lin.healsInto.get(id) ?? []).filter((h) => h.heads.length === 1);
  if (!heals.length) return inputs;
  const out = {
    ours: plainMap(inputs.ours),
    base: plainMap(inputs.base),
    winnerBase: plainMap(inputs.winnerBase),
  };
  // Older heals first (a later one's copy of the same key is the one that counts).
  const pastOf = (h: HealInto) => heals.filter((o) => hist.holds(h.heads, o.heads[0]!)).length;
  const ordered = [...heals].sort(
    (a, b) => pastOf(a) - pastOf(b) || (a.heads[0]! < b.heads[0]! ? -1 : 1)
  );
  for (const heal of ordered) {
    const deps = hist.depsOf(heal.heads[0]!);
    if (!deps) continue;
    const after = read(id, heal.heads);
    for (const path of changedPaths(read(id, deps), after)) {
      const copy = valueAt(after, path);
      const landed = (lin.offers.get(heal.from) ?? []).filter(
        (o) =>
          o.kind !== 'loss' &&
          o.target !== id &&
          o.target !== null &&
          lin.line.includes(o.target) &&
          canonicalEqual(valueAt(read(heal.from, o.heads), path), copy)
      );
      if (canonicalEqual(valueAt(inputs.ours, path), copy)) {
        if (landed.length) setValueAt(out.ours, path, valueAt(out.base, path));
      } else {
        setValueAt(out.base, path, copy);
        if (landed.length) {
          const at = [...new Set(landed.flatMap((o) => o.heads))];
          setValueAt(out.winnerBase, path, valueAt(lineAt(ctx, at), path));
        }
      }
    }
  }
  return out;
}

/** The keys (and `MERGE_FIELDS` sub-keys) whose values differ between two maps. */
function changedPaths(before: AnyRecord, after: AnyRecord): string[][] {
  const out: string[][] = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    /* eslint-disable security/detect-object-injection -- key is an own key of one of the maps */
    const b = before[key];
    const a = after[key];
    /* eslint-enable security/detect-object-injection */
    if (canonicalEqual(b, a)) continue;
    if (MERGE_FIELDS.has(key) && isMapValue(b) && isMapValue(a)) {
      for (const sub of changedPaths(b, a)) out.push([key, ...sub]);
    } else {
      out.push([key]);
    }
  }
  return out;
}

/* eslint-disable security/detect-object-injection -- a path from `changedPaths`: own keys of the maps */
function valueAt(map: AnyRecord, path: readonly string[]): unknown {
  let at: unknown = map;
  for (const p of path) at = isMapValue(at) ? at[p] : undefined;
  return at;
}

function setValueAt(map: AnyRecord, path: readonly string[], value: unknown): void {
  let at = map;
  for (const p of path.slice(0, -1)) {
    const next = at[p];
    if (!isMapValue(next)) {
      if (value === undefined) return;
      at[p] = {};
    }
    at = at[p] as AnyRecord;
  }
  const last = path[path.length - 1]!;
  if (value === undefined) delete at[last];
  else at[last] = value;
}
/* eslint-enable security/detect-object-injection */

// ─── Healing ─────────────────────────────────────────────────────────────────

interface HealOne {
  doc: Doc;
  applied?: HealApplied;
  wrote: boolean;
  ledgerFailed: boolean;
}

/** Heal one earlier map into the winner and ledger the offer. Throws only from its write. */
function healOne(doc: Doc, ctx: Context, id: string, ledgerKey: string): HealOne {
  const { lin } = ctx;
  const { ours, base, winnerBase, kept } = pairInputs({ ...ctx, doc }, id);
  const winner = plainMap(Automerge.getBackend(doc).materialize(lin.winner));
  const plan = planHeal(ours, base, winnerBase, winner, kept);
  if (!plan.writes.length && !plan.conflicted) return { doc, wrote: false, ledgerFailed: false };
  const applied = {
    map: lin.key,
    keysRestored: plan.writes.length,
    keysConflicted: plan.conflicted,
  };

  // The offer's change: the writes, or, when every key was the winner's decision, an empty
  // change, so the ledger's heads never name someone else's edit.
  let next = plan.writes.length
    ? Automerge.change(doc, (draft) => {
        const target = proxyAt(draft, lin.path);
        if (!target) throw new Error('heal: the winner map is not reachable');
        for (const w of plan.writes) {
          const map = proxyAt(target, w.under);
          if (!map) throw new Error('heal: a nested map is not reachable');
          const container = w.under.length ? w.under[w.under.length - 1]! : lin.key;
          if (w.delete) delete map[w.key];
          else map[w.key] = docValue(w.key, w.value, container);
        }
      })
    : Automerge.emptyChange(doc);
  let ledgerFailed = false;
  try {
    const heads = Automerge.getHeads(next).join(',');
    const key = `${ledgerKey}|${Automerge.getActorId(next)}`;
    next = Automerge.change(next, (draft) => {
      const ledger = (draft as { healLedger?: unknown }).healLedger;
      if (!isMapValue(ledger)) throw new Error('heal: the document has no heal ledger');
      // eslint-disable-next-line security/detect-object-injection -- a ledger key built above
      ledger[key] = docValue(key, heads, LEDGER);
    });
  } catch {
    // The heal stands; the rule is idempotent (it writes only where the winner still equals
    // the base), so a repeat without the entry is harmless. Reported as `ledgerFailed`.
    ledgerFailed = true;
  }
  return { doc: next, applied, wrote: plan.writes.length > 0, ledgerFailed };
}

function emptyReport(): HealReport {
  return { wrote: false, applied: [], skipped: [], failed: [], ledgerFailed: 0 };
}

function errorCodeOf(e: unknown): string {
  return e instanceof Error ? e.name || 'Error' : 'unknown';
}

/** Heal every watched key found among `candidates` (`beforeHeads`: where the range starts). */
function healFound(
  doc: Doc,
  candidates: readonly Candidate[],
  beforeHeads: Heads
): { doc: Doc; report: HealReport } {
  const report = emptyReport();
  let found: ReturnType<typeof classify>;
  let lineages: Lineage[];
  let hist: History;
  let read: ReadAt;
  try {
    found = classify(doc, candidates, beforeHeads);
    report.skipped.push(...found.skipped);
    hist = historyOf(doc, candidates);
    read = readerOf(doc);
    const ledger = found.keys.length ? readLedger(doc) : [];
    lineages = [];
    for (const at of found.keys) {
      const lin = lineageAt(doc, hist, ledger, at);
      if (lin && 'reason' in lin) report.skipped.push(lin);
      else if (lin) lineages.push(lin);
    }
  } catch (e) {
    report.failed.push({ map: 'detect', errorCode: errorCodeOf(e), displacementId: 'detect' });
    return { doc, report };
  }
  for (const lin of lineages) {
    const ctx: Context = { doc, hist, read, lin };
    for (const id of lin.order) {
      const displacementId = `${id}>${lin.winner}`;
      try {
        const one = healOne(doc, ctx, id, displacementId);
        doc = one.doc;
        if (one.applied) report.applied.push(one.applied);
        if (one.ledgerFailed) report.ledgerFailed++;
        if (one.wrote && !report.wrote) {
          report.wrote = true;
          report.eventId = displacementId;
        }
      } catch (e) {
        // `Automerge.change` rolled the failed write back, so `doc` is still the last good
        // handle. Not ledgered: the pending scan retries it.
        report.failed.push({ map: lin.key, errorCode: errorCodeOf(e), displacementId });
      }
    }
  }
  return { doc, report };
}

/** Did the heal find anything worth reporting? */
export function isEmptyHealReport(report: HealReport): boolean {
  return (
    !report.applied.length &&
    !report.skipped.length &&
    !report.failed.length &&
    !report.ledgerFailed &&
    !report.scan
  );
}

/**
 * The merge-time heal (R4.16): detect over the changes the merge added since `capture`, heal,
 * and return the post-heal document (use it, never the handle passed in: they share a backend).
 * The no-displacement fast path is one `getChangesSince` (a poll's few changes, about 0.06 ms).
 */
export function healAfterMerge(doc: Doc, capture: HealCapture): { doc: Doc; report?: HealReport } {
  try {
    const changes = Automerge.getChangesSince(doc, capture.heads);
    if (!changes.length) return { doc };
    const { found } = candidatesIn(changes, 0, null, () => 0);
    if (!found.length && settingsConflictIds(doc).size < 2) return { doc };
    const healed = healFound(doc, found, capture.heads);
    return isEmptyHealReport(healed.report) ? { doc: healed.doc } : healed;
  } catch (e) {
    const report = emptyReport();
    report.failed.push({ map: 'detect', errorCode: errorCodeOf(e), displacementId: 'detect' });
    return { doc, report };
  }
}

/** Where a history scan stopped: the next change's index and its predecessor's checksum. */
export interface ScanCursor {
  at: number;
  anchor: number;
}

export interface HistoryScanOptions {
  /** Resume here when the change at `at - 1` still has `anchor`; else start over. */
  from?: ScanCursor | null;
  budgetMs?: number;
  now?: () => number;
}

/**
 * The history scan (R4.19): the same detector and healer as `healAfterMerge`, over every change
 * (or from `opts.from`). The decode step stops at `budgetMs`; the returned `next` cursor resumes
 * it. Never throws.
 */
export function healHistory(
  doc: Doc,
  opts: HistoryScanOptions = {}
): { doc: Doc; report: HealReport; next: ScanCursor | null } {
  const now = opts.now ?? (() => performance.now());
  const started = now();
  let changes: Uint8Array[] = [];
  try {
    changes = Automerge.getAllChanges(doc);
    const from = opts.from;
    const resume =
      from &&
      from.at > 0 &&
      from.at <= changes.length &&
      checksumOf(changes[from.at - 1]!) === from.anchor
        ? from.at
        : 0;
    const budget = opts.budgetMs ?? HEAL_SCAN_BUDGET_MS;
    const scanned = candidatesIn(changes, resume, now() + budget, now);
    const healed = healFound(doc, scanned.found, []);
    const aborted = scanned.next < changes.length;
    healed.report.scan = {
      changes: changes.length,
      decoded: scanned.decoded,
      durationMs: Math.round(now() - started),
      aborted,
    };
    const next = aborted
      ? { at: scanned.next, anchor: checksumOf(changes[scanned.next - 1]!) }
      : null;
    return { doc: healed.doc, report: healed.report, next };
  } catch (e) {
    const report = emptyReport();
    report.failed.push({ map: 'detect', errorCode: errorCodeOf(e), displacementId: 'detect' });
    report.scan = {
      changes: changes.length,
      decoded: 0,
      durationMs: Math.round(now() - started),
      aborted: false,
    };
    return { doc, report, next: null };
  }
}
