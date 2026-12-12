/**
 * The Drive floor (stale-file protection R2.8 to R2.10): one stored record of FACTS per family
 * database, and the pure decisions made from it. Owned here and nowhere else.
 *
 * What the record holds (facts only, R2.8):
 *  - `heads`: heads this device knows the family's Drive file has held, only ever raised;
 *  - `lineage`: the compaction lineage those heads belong to;
 *  - `marker`: the content id (Drive's `md5Checksum`, namespaced) of the Drive content whose
 *    heads are EXACTLY `heads`, or null when no such content is known. Recorded by a confirmed
 *    write (the ack's content id) and by a merge whose content was paired with the metadata
 *    read made before it. Every raise that moves `heads` past what that content held clears it,
 *    so `marker != null` always means "Drive content M has precisely the floor heads".
 * It stores no `behind` flag: "Drive is behind" is computed at each merge from the remote and
 * the record (`assessRemote`), so there is nothing that can go stale or be wiped.
 *
 * The record has exactly two writers, both in the worker and both through `raiseFloor`: the
 * remote-merge terminus and the write terminus (`applyAndProject.ts`). It resets only with the
 * lineage (a raise for another lineage starts a fresh record) or with `clearCache`; the open
 * guard's baseline clears never touch it (`cache.ts` keeps the row outside their ranges).
 *
 * The Drive-side stamp (R2.10) is the same idea written into the file's private app properties
 * on every stamped write: the lineage and the heads of the uploaded document. Old builds upload
 * content only and leave it in place, so content that lacks its own stamped heads is a stale
 * write that any device can see, including one with no floor. The stamp's wire format lives
 * here too, because "target heads" (floor plus stamp) is one definition.
 *
 * ⚠️ NO RUNTIME IMPORTS. Main imports this module (the Drive provider encodes and decodes the
 * stamp, the coordinator tags content); keeping it import-free keeps the worker's dependencies
 * (Automerge, IndexedDB) out of those graphs. Every question about a document arrives as a
 * boolean or a predicate from the caller, which is also what makes each decision a table test.
 */

/** The lineage of the content a set of heads belongs to, as one comparable string. */
export type LineageKey = string;

/** The facts of one family's Drive floor. Heads are sorted and unique. */
export interface FloorFacts {
  lineage: LineageKey;
  heads: string[];
  marker: string | null;
}

/** A decoded Drive stamp: the lineage and heads of the document a stamped write uploaded. */
export interface DriveStamp {
  lineage: LineageKey;
  heads: string[];
}

/** What a stamp read answered: a stamp, an unreadable one (no evidence), or none at all. */
export type StampReading = DriveStamp | 'unparseable' | null;

/**
 * The Drive metadata read BEFORE a content read (R2.10's ordering rule): the stamp and the
 * content id as they stood then. Carried to the worker merge beside the envelope it describes.
 */
export interface DriveMeta {
  stamp?: StampReading;
  contentId?: string | null;
}

const HEAD_RE = /^[0-9a-f]{64}$/;

/** `null` lineage = a never-compacted document. `undefined` = not known (never guessed). */
export function lineageKeyOf(
  lineage: { id: string; seq: number } | null | undefined
): LineageKey | null {
  if (lineage === undefined) return null;
  if (lineage === null) return 'none';
  if (typeof lineage.id !== 'string' || typeof lineage.seq !== 'number') return null;
  return `${lineage.id}:${lineage.seq}`;
}

function normalHeads(heads: readonly string[]): string[] {
  return [...new Set(heads)].sort();
}

export function sameHeads(a: readonly string[], b: readonly string[]): boolean {
  const x = normalHeads(a);
  const y = normalHeads(b);
  return x.length === y.length && x.every((h, i) => h === y[i]);
}

// ─── The stored row ──────────────────────────────────────────────────────────

/** Row format version. A row of another version is discarded (fresh-device path), never guessed. */
export const FLOOR_ROW_VERSION = 1;

/**
 * The decoded row. `rest` carries the row's other sub-records (the repair record and the pin
 * throttle, WP3/WP6) verbatim: they have their own writer, and the facts writer must never
 * drop or rewrite them (Structure rule 4).
 */
export interface FloorRow {
  facts: FloorFacts | null;
  rest: Record<string, unknown>;
  /** Why a stored row was not usable as facts (logged `floor_discarded`). */
  discarded?: 'unparseable' | 'version';
}

export const EMPTY_FLOOR_ROW: Readonly<FloorRow> = Object.freeze({ facts: null, rest: {} });

function factsOf(v: unknown): FloorFacts | null | 'bad' {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object') return 'bad';
  const f = v as { l?: unknown; h?: unknown; m?: unknown };
  if (typeof f.l !== 'string' || !Array.isArray(f.h)) return 'bad';
  if (!f.h.every((h) => typeof h === 'string' && HEAD_RE.test(h)) || f.h.length === 0) return 'bad';
  if (f.m !== null && f.m !== undefined && typeof f.m !== 'string') return 'bad';
  return { lineage: f.l, heads: normalHeads(f.h as string[]), marker: (f.m as string) ?? null };
}

/** Decode the stored row. Absent, unparseable or of another version: no facts, with the reason. */
export function decodeFloorRow(payload: string | null): FloorRow {
  if (payload === null) return { facts: null, rest: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return { facts: null, rest: {}, discarded: 'unparseable' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { facts: null, rest: {}, discarded: 'unparseable' };
  }
  const { v, f, ...rest } = parsed as Record<string, unknown>;
  if (v !== FLOOR_ROW_VERSION) return { facts: null, rest: {}, discarded: 'version' };
  const facts = factsOf(f);
  if (facts === 'bad') return { facts: null, rest, discarded: 'unparseable' };
  return { facts, rest };
}

export function encodeFloorRow(row: Pick<FloorRow, 'facts' | 'rest'>): string {
  const f = row.facts
    ? { l: row.facts.lineage, h: normalHeads(row.facts.heads), m: row.facts.marker }
    : null;
  return JSON.stringify({ ...row.rest, v: FLOOR_ROW_VERSION, f });
}

// ─── The row's other sub-records (Structure rule 4) ──────────────────────────

/**
 * The two sub-records beside the facts, each with its own writer (the coordinator, through one
 * worker call): the repair record and the pin throttle. Their CONTENT is owned by
 * `services/sync/restorePoints.ts` and is opaque here; this module owns only where they sit in
 * the row, so the facts writer carries them through untouched (`rest`).
 */
export type FloorSubRecordKey = 'repair' | 'pin';
const SUB_RECORD_FIELD: Record<FloorSubRecordKey, string> = { repair: 'r', pin: 'p' };

/** A sub-record write: `next` replaces the value, only while it still equals `expectedJson`
 *  (`JSON.stringify` of the value the writer read; `null` writes unconditionally). */
export interface SubRecordWrite {
  next: unknown;
  expectedJson: string | null;
}

/**
 * Read one sub-record from a stored payload and, when asked, decide its write (pure; the worker
 * runs it inside the floor row's one transaction). `payload` is the new row text to store, or
 * null to leave the row as it is; `value` is the sub-record as it stands after the decision.
 * The facts are re-encoded exactly as they were, and every other sub-record rides through.
 */
export function updateFloorSubRecord(
  stored: string | null,
  key: FloorSubRecordKey,
  write?: SubRecordWrite
): { payload: string | null; value: unknown; written: boolean } {
  const row = decodeFloorRow(stored);
  // eslint-disable-next-line security/detect-object-injection -- a closed two-key map
  const field = SUB_RECORD_FIELD[key];
  // eslint-disable-next-line security/detect-object-injection -- `field` is one of two literals
  const current = row.rest[field] ?? null;
  if (!write) return { payload: null, value: current, written: false };
  if (write.expectedJson !== null && JSON.stringify(current) !== write.expectedJson) {
    return { payload: null, value: current, written: false };
  }
  const payload = encodeFloorRow({ facts: row.facts, rest: { ...row.rest, [field]: write.next } });
  return { payload, value: write.next, written: true };
}

// ─── The one raise function (R2.9) ────────────────────────────────────────────

export interface RaiseInput {
  lineage: LineageKey;
  /** Heads Drive provably held: a confirmed write's exported heads, or a merged remote's. */
  heads: readonly string[];
  /** The content id of the Drive content those heads describe, when known. */
  marker: string | null;
}

/**
 * What the caller knows about the documents. This module touches none, so the history
 * questions arrive as predicates, asked only when the decision needs them (the cover checks
 * walk changes, and the common case, equal or plainly newer heads, never asks the second).
 */
export interface RaiseFacts {
  /** The local document contains every head in `next.heads`. */
  holdsNext: boolean;
  /** `next.heads`' history contains every head of the stored floor (same lineage only). */
  nextCoversPrev: () => boolean;
  /** The stored floor's history contains every head in `next.heads` (same lineage only). */
  prevCoversNext: () => boolean;
}

export type RaiseRefusal = 'heads-not-held' | 'no-heads';

export type RaiseResult =
  | { kind: 'unchanged'; facts: FloorFacts }
  | { kind: 'raised'; facts: FloorFacts; reset: boolean }
  | { kind: 'refused'; reason: RaiseRefusal };

/**
 * THE raise. Never lowers the heads, never records heads the local document lacks, and keeps
 * `marker` true to its meaning (Drive content with exactly the floor heads):
 *  - another lineage (or no floor): a fresh record for the new lineage (the lineage reset);
 *  - the same heads: unchanged, except that a known marker replaces an unknown one;
 *  - `next` covers the floor: the floor becomes `next`, with `next`'s marker;
 *  - the floor covers `next` (a write whose export predates a later merge's raise, or a stale
 *    file merged): the heads stay, and the marker is cleared, because Drive's content is now
 *    that older content;
 *  - neither (concurrent): the union, which a later containment check reads as "both", and no
 *    marker, since no single Drive content held both.
 */
export function raiseFloor(
  prev: FloorFacts | null,
  next: RaiseInput,
  facts: RaiseFacts
): RaiseResult {
  if (next.heads.length === 0) return { kind: 'refused', reason: 'no-heads' };
  if (!facts.holdsNext) return { kind: 'refused', reason: 'heads-not-held' };
  const heads = normalHeads(next.heads);
  if (!prev || prev.lineage !== next.lineage) {
    return {
      kind: 'raised',
      reset: true,
      facts: { lineage: next.lineage, heads, marker: next.marker },
    };
  }
  let out: FloorFacts;
  if (sameHeads(heads, prev.heads)) {
    out = { ...prev, marker: next.marker ?? prev.marker };
  } else if (facts.nextCoversPrev()) {
    out = { lineage: prev.lineage, heads, marker: next.marker };
  } else if (facts.prevCoversNext()) {
    out = { ...prev, marker: null };
  } else {
    out = { lineage: prev.lineage, heads: normalHeads([...prev.heads, ...heads]), marker: null };
  }
  const same = sameHeads(out.heads, prev.heads) && out.marker === prev.marker;
  return same ? { kind: 'unchanged', facts: prev } : { kind: 'raised', reset: false, facts: out };
}

// ─── The I/O shell (the worker supplies the row access and the document view) ─

/** The document questions the raise needs, answered by the worker over a live document. */
export interface FloorDocView {
  /** The document contains every head (false for an empty list). */
  holds(heads: readonly string[]): boolean;
  /** `history(base)` contains every head in `heads`; false unless the document holds both. */
  covers(base: readonly string[], heads: readonly string[]): boolean;
}

/** The floor row's storage, supplied by the worker (`cache.ts`). */
export interface FloorIo {
  /** The family whose database is open, or null. */
  openFamily(): string | null;
  read(): Promise<{ payload: string; familyId: string } | null>;
  /** One transaction: read, decide synchronously, write (or leave it, on `null`). */
  update(familyId: string, decide: (payload: string | null) => string | null): Promise<void>;
}

/** A floor read for one family: its row, or why there is none to use. */
export type FloorRead =
  | { ok: true; row: FloorRow }
  | { ok: false; reason: 'no-family' | 'read-failed'; errorCode?: string };

/**
 * Read `familyId`'s floor. `no-family` when another family's database is open (or none is):
 * a merge for family B must never be judged against, or raise, family A's floor (defect 5).
 * A failed read answers `read-failed` with the error's name, and the caller reports it; the
 * check then runs on the stamp alone and nothing is raised.
 */
export async function readFloor(io: FloorIo, familyId: string | null): Promise<FloorRead> {
  if (!familyId || io.openFamily() !== familyId) return { ok: false, reason: 'no-family' };
  let got: { payload: string; familyId: string } | null;
  try {
    got = await io.read();
  } catch (e) {
    return { ok: false, reason: 'read-failed', errorCode: errorName(e) };
  }
  if (got && got.familyId !== familyId) return { ok: false, reason: 'no-family' };
  return { ok: true, row: decodeFloorRow(got?.payload ?? null) };
}

export type StoredRaise =
  | { ok: true; result: RaiseResult; discarded?: FloorRow['discarded'] }
  | { ok: false; reason: 'no-family' | 'write-failed'; errorCode?: string };

/**
 * The one stored raise both writers use: inside one transaction, decode the row as it stands
 * now (never a copy read before an await), raise, and write when it moved. The row's other
 * sub-records ride through untouched. `nextCoversPrev` lets the merge terminus supply the
 * answer it already has from the remote before the merge consumed it.
 */
export async function raiseStoredFloor(
  io: FloorIo,
  familyId: string | null,
  next: RaiseInput,
  view: FloorDocView,
  nextCoversPrev?: (prev: FloorFacts) => boolean
): Promise<StoredRaise> {
  if (!familyId || io.openFamily() !== familyId) return { ok: false, reason: 'no-family' };
  let result: RaiseResult = { kind: 'refused', reason: 'no-heads' };
  let discarded: FloorRow['discarded'];
  try {
    await io.update(familyId, (payload) => {
      const row = decodeFloorRow(payload);
      discarded = row.discarded;
      const prev = row.facts;
      result = raiseFloor(prev, next, {
        holdsNext: view.holds(next.heads),
        nextCoversPrev: () =>
          !!prev && (nextCoversPrev ? nextCoversPrev(prev) : view.covers(next.heads, prev.heads)),
        prevCoversNext: () => !!prev && view.covers(prev.heads, next.heads),
      });
      return result.kind === 'raised'
        ? encodeFloorRow({ facts: result.facts, rest: row.rest })
        : null;
    });
  } catch (e) {
    return { ok: false, reason: 'write-failed', errorCode: errorName(e) };
  }
  return { ok: true, result, ...(discarded ? { discarded } : {}) };
}

function errorName(e: unknown): string {
  return e instanceof Error && e.name ? e.name : typeof e;
}

// ─── The merge terminus's two calls ───────────────────────────────────────────

/** What the merge terminus learned about the remote before the merge consumed it. */
export interface FloorPreCheck {
  familyId: string | null;
  read: FloorRead;
  remoteLineage: LineageKey;
  assessment: RemoteAssessment;
  /** The floor heads assessed, and whether the remote held all of them. */
  assessedFloor: { heads: string[]; remoteHolds: boolean } | null;
}

/**
 * Before the merge: read this family's floor and compare the decrypted remote with the
 * target heads (floor plus stamp). `remote` must be the UNMIGRATED remote: it describes the
 * bytes on Drive. Never consulted by the lineage guard, which runs exactly as before.
 */
export async function floorBeforeMerge(
  io: FloorIo,
  familyId: string | null,
  remoteLineage: LineageKey,
  remote: FloorDocView,
  stamp: StampReading | undefined
): Promise<FloorPreCheck> {
  const read = await readFloor(io, familyId);
  const floor = read.ok ? read.row.facts : null;
  const assessment = assessRemote({
    floor,
    stamp,
    remoteLineage,
    remoteHolds: (h) => remote.holds([h]),
  });
  const assessedFloor =
    floor && floor.lineage === remoteLineage
      ? {
          heads: floor.heads,
          remoteHolds: floor.heads.every((h) => !assessment.missing.includes(h)),
        }
      : null;
  return { familyId, read, remoteLineage, assessment, assessedFloor };
}

/** The `StaleFileCheck` shape (`protocol.ts`), restated so this module stays import-free. */
export interface FloorCheckOutcome {
  driveBehind: boolean;
  holdsTarget: boolean;
  /**
   * The target heads (floor plus stamp), present only when `holdsTarget` is false: what a
   * restore must bring back (R3.14). Hashes only; stored in the repair record, never logged.
   */
  target?: string[];
  cause?: StaleCause;
  eventId?: string;
  missing: number;
  hadFloor: boolean;
  hadStamp: boolean;
  stampUnparseable?: true;
  floorRaised?: 'raised' | 'reset';
  floorIoFailed?: 'read' | 'write';
  floorErrorCode?: string;
  floorDiscarded?: 'unparseable' | 'version';
}

/**
 * After the merge (or install, or rebase): does the document now hold the target, and raise
 * the floor to the remote's heads (the heads Drive held) through the one stored raise. Never
 * raises after a failed read: without the stored floor a "raise" could lower it.
 */
export async function floorAfterMerge(
  io: FloorIo,
  pre: FloorPreCheck,
  after: FloorDocView,
  remoteHeads: readonly string[],
  contentId: string | null | undefined
): Promise<FloorCheckOutcome> {
  const a = pre.assessment;
  const holdsTarget = a.target.length === 0 || after.holds(a.target);
  const out: FloorCheckOutcome = {
    driveBehind: a.driveBehind,
    holdsTarget,
    ...(holdsTarget ? {} : { target: [...a.target] }),
    missing: a.missing.length,
    hadFloor: a.hasFloor,
    hadStamp: a.hadStamp,
    ...(a.cause ? { cause: a.cause } : {}),
    ...(a.eventId ? { eventId: a.eventId } : {}),
    ...(a.stampUnparseable ? { stampUnparseable: true as const } : {}),
    ...(pre.read.ok && pre.read.row.discarded ? { floorDiscarded: pre.read.row.discarded } : {}),
  };
  if (!pre.read.ok) {
    if (pre.read.reason === 'read-failed') {
      out.floorIoFailed = 'read';
      if (pre.read.errorCode) out.floorErrorCode = pre.read.errorCode;
    }
    return out;
  }
  const assessed = pre.assessedFloor;
  const raised = await raiseStoredFloor(
    io,
    pre.familyId,
    { lineage: pre.remoteLineage, heads: remoteHeads, marker: contentId ?? null },
    after,
    (prev) =>
      assessed && sameHeads(prev.heads, assessed.heads)
        ? assessed.remoteHolds
        : after.covers(remoteHeads, prev.heads)
  );
  if (!raised.ok) {
    if (raised.reason === 'write-failed') {
      out.floorIoFailed = 'write';
      if (raised.errorCode) out.floorErrorCode = raised.errorCode;
    }
  } else if (raised.result.kind === 'raised') {
    out.floorRaised = raised.result.reset ? 'reset' : 'raised';
  }
  return out;
}

// ─── Target heads and the merge-time check (R2.10, R3.14) ────────────────────

export type StaleCause = 'stale_write' | 'overwrite_race' | 'no_evidence';

export interface RemoteAssessment {
  /** The remote lacks at least one target head. */
  driveBehind: boolean;
  /** Why, when behind: the content lacks its own stamp / holds its stamp but not our floor / no stamp. */
  cause?: StaleCause;
  /** The target heads: floor heads plus stamped heads, of the remote's lineage only. */
  target: string[];
  /** The target heads the remote lacks. */
  missing: string[];
  /** A floor of the remote's lineage took part. */
  hasFloor: boolean;
  /** A stamp of the remote's lineage took part. */
  hadStamp: boolean;
  /** A stamp was present but unreadable (no evidence, and a warning). */
  stampUnparseable: boolean;
  /** Lineage plus a fingerprint of the missing heads, when behind (R3.15's event id). */
  eventId?: string;
}

/**
 * Is the remote behind what Drive is known to have held? Containment, never equality (R2.10):
 * a newer file carrying an older stamp holds that stamp's heads and reads as healthy, and a
 * stamp or a floor from another lineage is no evidence at all.
 */
export function assessRemote(input: {
  floor: FloorFacts | null;
  stamp: StampReading | undefined;
  remoteLineage: LineageKey;
  remoteHolds: (head: string) => boolean;
}): RemoteAssessment {
  const { floor, stamp, remoteLineage, remoteHolds } = input;
  const floorHeads = floor && floor.lineage === remoteLineage ? floor.heads : [];
  const stampOk = !!stamp && stamp !== 'unparseable' && stamp.lineage === remoteLineage;
  const stampHeads = stampOk ? (stamp as DriveStamp).heads : [];
  const target = normalHeads([...floorHeads, ...stampHeads]);
  const missing = target.filter((h) => !remoteHolds(h));
  const base = {
    target,
    missing,
    hasFloor: floorHeads.length > 0,
    hadStamp: stampOk,
    stampUnparseable: stamp === 'unparseable',
  };
  if (missing.length === 0) return { ...base, driveBehind: false };
  const cause: StaleCause = stampHeads.some((h) => missing.includes(h))
    ? 'stale_write'
    : stampOk
      ? 'overwrite_race'
      : 'no_evidence';
  return { ...base, driveBehind: true, cause, eventId: staleEventId(remoteLineage, missing) };
}

/** Lineage plus an FNV-1a fingerprint of the sorted missing heads. Stable across devices. */
export function staleEventId(lineage: LineageKey, missing: readonly string[]): string {
  const text = normalHeads(missing).join(' ');
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x0100019d) >>> 0;
  }
  return `${lineage}|${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}

// ─── The Drive stamp's wire format (Assumption 8) ─────────────────────────────

/**
 * One property per head (`bfs.h0` ... `bfs.h7`, 6 + 64 bytes) and one for the lineage
 * (`bfs.l`, `1|<lineage>`). Drive allows 124 bytes of key plus value per property and 30
 * properties per app per file (spike S1). Every stamped write sends ALL nine keys, with `null`
 * for unused head slots: updates merge key by key, so a shorter stamp would otherwise leave a
 * longer previous stamp's heads behind and a reader would see a mix of two stamps.
 */
export const STAMP_HEAD_CAP = 8;
const STAMP_VERSION = '1';
const STAMP_LINEAGE_KEY = 'bfs.l';
const stampHeadKey = (i: number): string => `bfs.h${i}`;
const PROPERTY_MAX_BYTES = 124;

/** The app properties of a stamped write, or `null` when this document cannot be stamped
 *  (more heads than the cap, a malformed head, an overlong lineage): the write then goes out
 *  unstamped, which reads as "no evidence", never as stale. */
export function encodeDriveStamp(stamp: DriveStamp): Record<string, string | null> | null {
  const heads = normalHeads(stamp.heads);
  if (heads.length === 0 || heads.length > STAMP_HEAD_CAP) return null;
  if (!heads.every((h) => HEAD_RE.test(h))) return null;
  const lineageValue = `${STAMP_VERSION}|${stamp.lineage}`;
  if (utf8Length(STAMP_LINEAGE_KEY) + utf8Length(lineageValue) > PROPERTY_MAX_BYTES) return null;
  const props: Record<string, string | null> = { [STAMP_LINEAGE_KEY]: lineageValue };
  for (let i = 0; i < STAMP_HEAD_CAP; i++) props[stampHeadKey(i)] = heads[i] ?? null;
  return props;
}

/** Read a stamp from a file's app properties. No `bfs.l` = no stamp; anything malformed = unparseable. */
export function decodeDriveStamp(appProperties: unknown): StampReading {
  if (!appProperties || typeof appProperties !== 'object') return null;
  const props = appProperties as Record<string, unknown>;
  const lineageValue = props[STAMP_LINEAGE_KEY];
  if (lineageValue === undefined || lineageValue === null) return null;
  if (typeof lineageValue !== 'string') return 'unparseable';
  const bar = lineageValue.indexOf('|');
  if (bar < 0 || lineageValue.slice(0, bar) !== STAMP_VERSION) return 'unparseable';
  const lineage = lineageValue.slice(bar + 1);
  if (lineage === '') return 'unparseable';
  const heads: string[] = [];
  for (let i = 0; i < STAMP_HEAD_CAP; i++) {
    const h = props[stampHeadKey(i)];
    if (h === undefined || h === null) continue;
    if (typeof h !== 'string' || !HEAD_RE.test(h)) return 'unparseable';
    heads.push(h);
  }
  return heads.length === 0 ? 'unparseable' : { lineage, heads: normalHeads(heads) };
}

/** The app-property field list a metadata read requests to see the stamp. */
export const STAMP_FIELDS = 'appProperties';

function utf8Length(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c <= 0xdbff ? (i++, 4) : 3;
  }
  return n;
}

// ─── Content identity (pairing a metadata read with the content read after it) ─

/**
 * A short identity for one uploaded content: the head of its encrypted payload. Every upload
 * encrypts with a fresh IV, so no two writes share it. The Drive provider tags the raw text it
 * read; the coordinator tags the parsed envelope it is asked to merge; equal tags mean the
 * envelope came from that read, so the metadata read BEFORE that read is the one to compare.
 */
export const CONTENT_TAG_LEN = 32;
/** The payload field in the file's text, compact or pretty-printed (`fileSync` writes 2-space JSON). */
const PAYLOAD_FIELD = /"encryptedPayload"\s*:\s*"/;

export function contentTagOfPayload(payload: unknown): string | null {
  if (typeof payload !== 'string' || payload.length < CONTENT_TAG_LEN) return null;
  return payload.slice(0, CONTENT_TAG_LEN);
}

/** The same tag from a file's raw JSON text, without parsing it. `null` when not found. */
export function contentTagOfText(text: string): string | null {
  const found = PAYLOAD_FIELD.exec(text);
  if (!found) return null;
  const start = found.index + found[0].length;
  const tag = text.slice(start, start + CONTENT_TAG_LEN);
  return tag.length === CONTENT_TAG_LEN && !tag.includes('"') ? tag : null;
}
