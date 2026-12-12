/**
 * The document's revocation mirror (stale-file protection R5.23): the one writer and the one
 * reader of the root `revocations` map.
 *
 * Every revocation the app records lands twice, in the envelope's `revokedKeys` and here, with
 * the same key strings (`envelopeMerge.ts` builds them). The envelope is a plain union that a
 * stale file can lose a tombstone from; this map merges with the document and cannot. The
 * merge outcome carries the map back to main (`documentRevocations`), where every envelope
 * adoption unions it in.
 *
 * The map itself is created by its stored migration change (`MIGRATED_ROOT_KEYS`), so every
 * device writes into the same object. Grow-only: nothing here deletes a key, and an existing
 * key is left as it is (the envelope union decides between two values of one key, by the
 * earliest `revokedAt`; the merge never reads the value of a tombstone otherwise).
 *
 * No projection: the stores never read this map, so the op emits no delta.
 */
import type { FamilyDocument } from '@/types/automerge';
import type { EnvelopeTombstone } from '@/types/syncFileV4';
import { parseDocumentRevocations, type DocumentRevocations } from '@/services/sync/envelopeMerge';
import { registerNamedOp, type NamedOpHandler } from './docOps';
import { RECORD_REVOCATIONS_OP } from './protocol';
import { docValue, isMapValue, str } from './scalarStrings';

/**
 * Add every tombstone in `args.tombstones` the map does not hold yet. Throws when the document
 * has no map (it was not migrated, which a loaded document always is), so the caller's catch
 * reports it instead of the write vanishing. `result.written` counts the keys added.
 */
const recordRevocations: NamedOpHandler = (draft, args) => {
  const map = (draft as { revocations?: unknown }).revocations;
  if (!isMapValue(map)) throw new Error('recordRevocations: the document has no revocations map');
  const { revocations: incoming } = parseDocumentRevocations(args.tombstones);
  return { result: { written: addTombstones(map, incoming) }, deltas: [] };
};

/** Add each tombstone `map` lacks; a key already held is kept as it is. Returns the count. */
function addTombstones(
  map: Record<string, unknown>,
  incoming: Record<string, EnvelopeTombstone>
): number {
  let written = 0;
  for (const [key, tombstone] of Object.entries(incoming)) {
    // eslint-disable-next-line security/detect-object-injection -- key is a validated tombstone key
    if (map[key] !== undefined) continue;
    // eslint-disable-next-line security/detect-object-injection -- as above
    map[key] = docValue(key, tombstone, 'revocations');
    written++;
  }
  return written;
}

/**
 * Carry the replaced document's mirror (`prior`, read with `documentRevocations`) into a
 * restored one, inside the change that stamps its new generation, as C10 carries
 * `removedMembers`: the chosen file predates every revocation made since, and adopting it as it
 * is would drop them from the mirror on every device that adopts the new generation. A document
 * with no map (one a migration never reached) is left alone: the merge outcome reports it as
 * missing on main (`documentRevocations.ts`), and the envelope tombstones still apply.
 */
export function carryRevocations(
  draft: FamilyDocument,
  prior: Record<string, EnvelopeTombstone>
): void {
  const map = (draft as { revocations?: unknown }).revocations;
  if (isMapValue(map)) addTombstones(map, prior);
}

/** Register the op. Called once from `applyAndProject.configure`, like the other plugin ops. */
export function registerRevocationOps(): void {
  registerNamedOp(RECORD_REVOCATIONS_OP, recordRevocations);
}

/**
 * The document's revocations as plain, validated tombstones. Reads every string through `str`
 * (a value written while the scalar writer was on is an `ImmutableString`, not a string), then
 * validates through the same `parseDocumentRevocations` main uses, so nothing but a tombstone
 * leaves the worker. Never throws: a malformed entry is counted as unreadable.
 */
export function documentRevocations(doc: FamilyDocument | null): DocumentRevocations {
  const raw = (doc as { revocations?: unknown } | null)?.revocations;
  if (!isMapValue(raw)) return parseDocumentRevocations(raw);
  const plain: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    // eslint-disable-next-line security/detect-object-injection -- key is an own key of the map being copied
    plain[key] = isMapValue(value) ? plainTombstone(value) : value;
  }
  return parseDocumentRevocations(plain);
}

function plainTombstone(value: Record<string, unknown>): EnvelopeTombstone | null {
  const revokedAt = str(value.revokedAt);
  if (revokedAt === undefined) return null; // unreadable, counted by the parser
  const wrapped = str(value.wrapped);
  const revokedBy = str(value.revokedBy);
  return {
    revokedAt,
    ...(wrapped !== undefined ? { wrapped } : {}),
    ...(revokedBy !== undefined ? { revokedBy } : {}),
  };
}
