/**
 * Who Owns What (#109) — the complete write surface for `responsibilityCards`,
 * `responsibilityMoves` and `responsibilityCheckIns`.
 *
 * Every write and every delete for the deck lives in this one file, and it COMPUTES
 * NOTHING: each decision about what to write is made by the pure builders in
 * `src/utils/responsibilityOps.ts`, and `applyDeckOps` writes their precomputed ops as ONE
 * Automerge change. A reviewer can audit the whole data-loss surface by reading the
 * builders that emit `deleteState` / `deleteMove` plus this file.
 *
 * Load-bearing rules:
 *   - A builder's card state is the card's WHOLE target state, written PATCH-STYLE (stale-file
 *     protection R4.20): `patchOp` writes it key by key against the projection's record (its
 *     base, so a peer's concurrent change to another key is kept), deletes the keys the new
 *     state dropped, and creates a missing card from every key (`onMissing: 'create'`: the worker
 *     writes a created record whole, whatever its base), so a record is never partial; an edit
 *     that reaches the worker after a merge deleted the card resurrects it complete, as the
 *     whole-record `set` did. Never a whole-record `set` over an existing card: that assigns a
 *     new map over the old one and orphans a concurrent per-key write. Parts are matched by
 *     their `key` (`KEY_FIELDS.parts`), so two adults changing one part's holder converge on
 *     one part. A delete racing a deal on another device now wins (the deal's writes land in
 *     the deleted record).
 *   - Moves and check-ins are WRITE-ONCE. There is no update path; do not add one.
 *   - The ONLY paths that delete moves are `deleteCustom` (that card's moves),
 *     `restoreDefaults` (every move) and `undo` of a move the same session just created.
 *     The ONLY path that deletes a check-in record is `undo` of the cycle-start record the
 *     same session's first keep or deal just created; a finished check-in is never deleted.
 *
 * NOTE the caller cannot read success from the return value: a batch mutation resolves to
 * `undefined`. The store verifies with `isDeckOpApplied` (a projection read) instead.
 */
import {
  createAutomergeRepository,
  patchOp,
  stripUndefined,
  toPlain,
} from '../automergeRepository';
import { getById } from '../projection';
import { mutate } from '../worker/docClient';
import type { MutationOp } from '../worker/protocol';
import type { DeckOp } from '@/utils/responsibilityOps';
import type {
  ResponsibilityCardState,
  ResponsibilityCheckIn,
  ResponsibilityMove,
} from '@/types/models';

const cardRepo = createAutomergeRepository<'responsibilityCards', ResponsibilityCardState>(
  'responsibilityCards'
);
const moveRepo = createAutomergeRepository<'responsibilityMoves', ResponsibilityMove>(
  'responsibilityMoves'
);
const checkInRepo = createAutomergeRepository<'responsibilityCheckIns', ResponsibilityCheckIn>(
  'responsibilityCheckIns'
);

export const getAllCardStates = cardRepo.getAll;
export const getAllMoves = moveRepo.getAll;
export const getAllCheckIns = checkInRepo.getAll;

function toMutation(op: DeckOp): MutationOp {
  switch (op.op) {
    case 'setState': {
      // Automerge rejects `undefined`; `toPlain` also drops it from nested parts.
      const state = toPlain(stripUndefined(op.state)) as unknown as Record<string, unknown>;
      const current = getById('responsibilityCards', op.state.id) as
        Record<string, unknown> | undefined;
      // eslint-disable-next-line security/detect-object-injection -- own keys of the stored card
      const deleteKeys = Object.keys(current ?? {}).filter((key) => state[key] === undefined);
      return patchOp('responsibilityCards', op.state.id, state, {
        onMissing: 'create',
        ...(current ? { current } : {}),
        ...(deleteKeys.length ? { deleteKeys } : {}),
      });
    }
    case 'deleteState':
      return { op: 'delete', collection: 'responsibilityCards', id: op.id };
    case 'setMove':
      return {
        op: 'set',
        collection: 'responsibilityMoves',
        id: op.move.id,
        entity: toPlain(stripUndefined(op.move)),
      };
    case 'deleteMove':
      return { op: 'delete', collection: 'responsibilityMoves', id: op.id };
    case 'setCheckIn':
      return {
        op: 'set',
        collection: 'responsibilityCheckIns',
        id: op.checkIn.id,
        entity: toPlain(stripUndefined(op.checkIn)),
      };
    case 'deleteCheckIn':
      return { op: 'delete', collection: 'responsibilityCheckIns', id: op.id };
  }
}

/**
 * Write a builder's ops as ONE Automerge change (a batch is atomic: a mid-batch throw
 * commits nothing). A `delete` of an id that is already gone is a no-op in the worker, so
 * an op list built from a slightly stale read cannot abort the batch.
 */
export async function applyDeckOps(ops: readonly DeckOp[]): Promise<void> {
  if (!ops.length) return;
  await mutate({ op: 'batch', ops: ops.map(toMutation) });
}

/** Did this op land? Read from the projection, which the worker updates before `mutate` resolves. */
export function isDeckOpApplied(op: DeckOp): boolean {
  switch (op.op) {
    case 'setState':
      return getById('responsibilityCards', op.state.id)?.updatedAt === op.state.updatedAt;
    case 'deleteState':
      return !getById('responsibilityCards', op.id);
    case 'setMove':
      return !!getById('responsibilityMoves', op.move.id);
    case 'deleteMove':
      return !getById('responsibilityMoves', op.id);
    case 'setCheckIn':
      return (
        getById('responsibilityCheckIns', op.checkIn.id)?.completedAt === op.checkIn.completedAt
      );
    case 'deleteCheckIn':
      return !getById('responsibilityCheckIns', op.id);
  }
}
