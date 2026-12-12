/**
 * Every value `settings.planToken` has held in this document's history (#95 WP2, the S1 incident).
 *
 * WHY. An old build's whole-settings write (`draft.settings = {...}` without the token) points
 * `root.settings` at a NEW map, so once the histories merge the token is gone from the current
 * state. Its write is not destroyed: it stays in the change history, inside the map `settings` no
 * longer points to. The billing server keeps only the token's hash, so this history is the last
 * place a device can find the token itself. Every value returned here is a CANDIDATE:
 * `planTokenRecovery` confirms each one with the billing server before anything is written.
 *
 * THE METHOD (Automerge 3.5.0; measured 2026-12-11 on a loaded 1,501-change, 216k-op document in
 * Node 24: 0.19-0.26 s, nearly all of it `getAllChanges`):
 *   1. `getAllChanges` once, read newest first (it lists every change after its dependencies).
 *   2. A byte search of each change for the UTF-8 key `planToken`. An uncompressed change chunk
 *      (type 1, the only type `getAllChanges` produced in that measurement, a 40-rate whole
 *      settings write included) stores its map keys as plain UTF-8, so a change without those
 *      bytes holds no `planToken` op. Any other chunk type is decoded unconditionally, so the
 *      filter can cost time but never miss a write. A false match (the word typed into a note)
 *      costs one decode and is then ignored, because only an op KEYED `planToken` counts.
 *   3. `decodeChange` on the few changes that pass, reading their `planToken` ops:
 *        - a scalar write (`ImmutableString`, #124 writer on) is one `set` op carrying the string;
 *        - a text write (every older build, and any whole-object assignment such as the S1 write
 *          or one made inside a map created by it) is a `makeText` op keyed `planToken`, followed
 *          in the SAME change by one insert per character, each after the previous one.
 *   Rejected: `getHistory` (a full snapshot per change: about 1 s EACH on that document),
 *   `view(doc, heads)` (materialises the whole document per head: 0.15-0.23 s each, and the heads
 *   would still have to be found by a scan), and decoding every change (about 3 s).
 *
 * LIMITS. A compacted document has no history before its compaction, so only values written
 * since are found (`[]` if none). Only whole-value writes are read: the app never edits a token
 * in place, and a text object edited after its creating change yields the value it was created
 * with. The op's map is not checked to be a `settings` map (that would need every change that
 * created one decoded); `planToken` is a key of `Settings` only, and the server check is what
 * makes any candidate safe.
 */
import * as Automerge from '@automerge/automerge';

/** The most candidates one search returns; the orchestrator checks one per run. */
export const PAST_PLAN_TOKENS_LIMIT = 5;

const KEY = 'planToken';
const KEY_BYTES = new TextEncoder().encode(KEY);
/** A chunk's type byte follows the 4-byte magic and the 4-byte checksum. */
const CHUNK_TYPE_AT = 8;
/** An uncompressed change chunk (2 is a DEFLATE-compressed one, decoded unconditionally). */
const CHANGE_CHUNK = 1;

type DecodedChange = ReturnType<typeof Automerge.decodeChange>;
/** `Op` as `decodeChange` returns it: inserts into a sequence carry `elemId` and `insert`. */
type RawOp = DecodedChange['ops'][number] & { elemId?: string; insert?: boolean };

export interface PastPlanTokenScan {
  /** Distinct values, newest first, at most `limit`. Secrets: never log them. */
  tokens: string[];
  /** Changes in the history the scan read. */
  changes: number;
}

/** The distinct values `settings.planToken` has held in `doc`'s history, newest first. */
export function scanPastPlanTokens(
  doc: Automerge.Doc<unknown>,
  limit: number = PAST_PLAN_TOKENS_LIMIT
): PastPlanTokenScan {
  const changes = Automerge.getAllChanges(doc);
  const tokens: string[] = [];
  for (let i = changes.length - 1; i >= 0 && tokens.length < limit; i--) {
    const bytes = changes[i]!;
    if (!changeMayHoldKey(bytes, [KEY_BYTES])) continue;
    const written = tokensWrittenBy(Automerge.decodeChange(bytes));
    // A change that wrote the key twice ends on its last value: newest first within it too.
    for (let j = written.length - 1; j >= 0 && tokens.length < limit; j--) {
      if (!tokens.includes(written[j]!)) tokens.push(written[j]!);
    }
  }
  return { tokens, changes: changes.length };
}

/** Every non-empty string the change wrote to a `planToken` key, in op order. */
function tokensWrittenBy(change: DecodedChange): string[] {
  const out: string[] = [];
  change.ops.forEach((op, index) => {
    if (op.key !== KEY) return;
    if (op.action === 'set' && typeof op.value === 'string' && op.value) out.push(op.value);
    if (op.action === 'makeText') {
      const text = createdText(change, opId(change, index));
      if (text) out.push(text);
    }
  });
  return out;
}

/** An op's id: its counter is the change's `startOp` plus its index, then the change's actor. */
function opId(change: DecodedChange, index: number): string {
  return `${change.startOp + index}@${change.actor}`;
}

/**
 * The string the text object `textId` was created holding: the creating change's inserts into
 * it, one character each, every one after the previous (`_head` first). Anything else in that
 * change (a delete, a second insert after the same element) is not a whole-value write: `null`.
 */
function createdText(change: DecodedChange, textId: string): string | null {
  const after = new Map<string, { id: string; value: string }>();
  let ops = 0;
  for (let index = 0; index < change.ops.length; index++) {
    const op = change.ops[index] as RawOp;
    if (op.obj !== textId) continue;
    ops += 1;
    const ok = op.action === 'set' && op.insert === true && typeof op.value === 'string';
    if (!ok || !op.elemId || after.has(op.elemId)) return null;
    after.set(op.elemId, { id: opId(change, index), value: op.value as string });
  }
  let text = '';
  let steps = 0;
  for (let at = after.get('_head'); at; at = after.get(at.id)) {
    text += at.value;
    steps += 1;
  }
  return steps === ops && text ? text : null;
}

/**
 * May this change chunk hold an op keyed by one of `keys` (UTF-8)? The byte filter of the method
 * above, shared with the heal's history scan (`healDisplaced.ts`, stale-file protection R4.19):
 * an uncompressed change chunk stores its map keys as plain UTF-8, so `false` is proof; any
 * other chunk type answers `true` (decoded unconditionally: the filter can cost time, never
 * miss a write). A value that merely contains the bytes answers `true` too, at one decode.
 */
export function changeMayHoldKey(bytes: Uint8Array, keys: readonly Uint8Array[]): boolean {
  if (bytes[CHUNK_TYPE_AT] !== CHANGE_CHUNK) return true;
  return keys.some((key) => includesBytes(bytes, key));
}

/** Does `hay` contain `needle` (non-empty) as a contiguous run of bytes? */
function includesBytes(hay: Uint8Array, needle: Uint8Array): boolean {
  const first = needle[0]!;
  const last = hay.length - needle.length;
  for (let i = hay.indexOf(first); i !== -1 && i <= last; i = hay.indexOf(first, i + 1)) {
    let j = 1;
    while (j < needle.length && hay[i + j] === needle[j]) j += 1;
    if (j === needle.length) return true;
  }
  return false;
}
