/**
 * Stars and rewards for chores (#148): the complete write surface for the star collections
 * (`choreWeeks`, `choreAwards`, `choreStarGifts`).
 *
 * Every write lives in this one file, and it computes nothing: WHAT to write is decided by
 * `starStore` and the pure rules in `src/utils/choreStars.ts`. The weekly reward's `celebrated`
 * mark is NOT written here: it is a chore mark, written by `choreRepository` through
 * `choreStore.writeCelebratedMark`, so marks keep one writer.
 *
 * Load-bearing rules:
 *   - A frozen `ChoreWeek` is WRITTEN WHOLE (a `set` of its deterministic `choreWeekId`), never
 *     patched: `days` is positional, and per-item patches from two devices could merge to eight
 *     days. Two devices that freeze the same week converge on ONE whole record (one of the two
 *     sets wins the key). There is no update path; do not add one.
 *   - No `ifAbsent` on weeks: a re-settle replaces the record whole.
 *   - An award is created whole and edited with a based patch (the factory's `update`), so a
 *     peer's concurrent edit to another field is kept.
 *   - An award's `leftBoardOn` map (#163: child id → the day a one-time reward left the board for
 *     good for them) is created EMPTY with the award, so the first marks from two devices merge
 *     per key (`MERGE_FIELDS`) instead of racing on the key. A plain edit never carries it (the
 *     input types omit it). Every write of it goes through ONE helper, `patchLeftBoard`, which
 *     builds the next map from the PROJECTION's stored map and sends it with a base from that
 *     same read, so a stale store copy can never delete a peer's mark.
 *   - A gift is write-once: created whole, removed by a grown-up, never patched.
 *   - A batch is ONE Automerge change: a mid-batch throw commits nothing.
 */
import { createAutomergeRepository } from '../automergeRepository';
import type { ChoreAward, ChoreStarGift, ChoreWeek } from '@/types/models';
import { leftBoardMarks, type ChoreWeekDraft } from '@/utils/choreStars';

const weekRepo = createAutomergeRepository<'choreWeeks', ChoreWeek>('choreWeeks');
const awardRepo = createAutomergeRepository<'choreAwards', ChoreAward>('choreAwards');
const giftRepo = createAutomergeRepository<'choreStarGifts', ChoreStarGift>('choreStarGifts');

/** `leftBoardOn` is never the caller's: `createAward` seeds it, `patchLeftBoard` alone changes it. */
export type CreateAwardInput = Omit<ChoreAward, 'id' | 'createdAt' | 'updatedAt' | 'leftBoardOn'>;
export type UpdateAwardInput = Partial<Omit<CreateAwardInput, 'createdBy' | 'weekStart'>>;
export type CreateGiftInput = Omit<ChoreStarGift, 'id' | 'createdAt' | 'updatedAt'>;

export const getAllChoreWeeks = weekRepo.getAll;
export const getAllAwards = awardRepo.getAll;
export const getAllGifts = giftRepo.getAll;

/**
 * Write frozen weeks WHOLE, by their deterministic ids, in ONE change (the week close). Takes the
 * records and computes nothing. Returns them as stored (stamped).
 */
export const setChoreWeeks = (weeks: readonly ChoreWeekDraft[]): Promise<ChoreWeek[]> =>
  weekRepo.createManyWithIds(weeks.map(({ id, ...input }) => ({ id, input })));

/** A new award, whole, with a fresh id, born with an empty `leftBoardOn` map (see above). */
export const createAward = (input: CreateAwardInput): Promise<ChoreAward> =>
  awardRepo.create({ ...input, leftBoardOn: {} });

/** A based patch of one award; `undefined` when it is gone (deleted here or on another device). */
export const updateAward = (id: string, input: UpdateAwardInput) => awardRepo.update(id, input);

/**
 * THE one writer of `leftBoardOn` keys (the `patchChoreRewards` pattern). Reads the award from
 * the projection, builds the next map from ITS stored map with `change`, and sends it (plus any
 * other `input`) as a based patch in the very next statement, with no other `await` between:
 * `update` takes its base from its own synchronous projection read, so the next value and the
 * base come from the same state, and the worker merges per key (a peer's mark for another child
 * is kept; a key removed here is removed alone). `undefined` when the award is gone.
 */
async function patchLeftBoard(
  id: string,
  change: (marks: Record<string, string>, current: ChoreAward) => Record<string, string>,
  input: UpdateAwardInput = {}
): Promise<ChoreAward | undefined> {
  const current = await awardRepo.getById(id);
  if (!current) return undefined;
  return awardRepo.update(id, { ...input, leftBoardOn: change(leftBoardMarks(current), current) });
}

/** Mark a one-time reward as given for one child, dated `date` (a chore day). */
export const markAwardGiven = (id: string, memberId: string, date: string) =>
  patchLeftBoard(id, (marks) => ({ ...marks, [memberId]: date }));

/** Undo one child's mark (the mark toast's Undo). Removing the only key leaves `{}`. */
export const unmarkAwardGiven = (id: string, memberId: string) =>
  patchLeftBoard(id, (marks) => {
    const rest = { ...marks };
    delete rest[memberId];
    return rest;
  });

/**
 * An edit that switches the reward to "stays until given", recording the children it had
 * already left for (`alreadyLeft`: child id → their achieved day) in the SAME patch. A child the
 * projection already holds keeps their day (an existing mark wins), and if the projection is
 * already "stays until given" this save is not a switch, so nobody is recorded: a stale store copy
 * must never record a child who is showing and owed.
 */
export const updateAwardRecordingLeft = (
  id: string,
  input: UpdateAwardInput,
  alreadyLeft: Readonly<Record<string, string>>
) =>
  patchLeftBoard(
    id,
    (marks, current) => (current.afterAchieved === 'given' ? marks : { ...alreadyLeft, ...marks }),
    input
  );

/** Delete one award. `false` when it was already gone. */
export const deleteAward = (id: string): Promise<boolean> => awardRepo.remove(id);

/** A new bonus or take-back, whole, with a fresh id. */
export const createGift = (input: CreateGiftInput): Promise<ChoreStarGift> =>
  giftRepo.create(input);

/** Remove one bonus or take-back. `false` when it was already gone. */
export const removeGift = (id: string): Promise<boolean> => giftRepo.remove(id);
