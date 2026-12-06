// @vitest-environment node
/**
 * #163: every write of a special reward's `leftBoardOn` map goes through `patchLeftBoard`, which
 * builds the next map from the PROJECTION's stored map and sends it with a base from that same
 * read. Real repository, real worker (inline backend): a stale store copy can never delete or
 * overwrite a peer's mark, and a new award is born with the empty map.
 */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { getById as projGetById } from '../../projection';
import {
  createAward,
  markAwardGiven,
  unmarkAwardGiven,
  updateAward,
  updateAwardRecordingLeft,
  type CreateAwardInput,
} from '../starRepository';
import {
  installInlineBackend,
  recordMutations,
  patchOpsIn,
} from '../../worker/__tests__/inlineHarness';
import type { ChoreAward } from '@/types/models';

const INPUT: CreateAwardInput = {
  title: 'Ice cream',
  emoji: '🍦',
  kind: 'saved',
  unit: 'stars',
  price: 5,
  weekStart: '2026-11-02',
  createdBy: 'mom',
};
const stored = (id: string) => projGetById('choreAwards', id) as unknown as ChoreAward;

describe('starRepository: the leftBoardOn map (#163)', () => {
  beforeEach(async () => {
    await installInlineBackend();
  });

  it('a new award is born with an empty map', async () => {
    const a = await createAward(INPUT);
    expect(a.leftBoardOn).toEqual({});
    expect(stored(a.id).leftBoardOn).toEqual({});
  });

  it('a mark is a based patch of the projection’s map; a second kid’s mark keeps the first', async () => {
    const a = await createAward(INPUT);
    const sent = recordMutations();
    await markAwardGiven(a.id, 'kid', '2026-11-16');
    await markAwardGiven(a.id, 'sib', '2026-11-17');
    const [first, second] = patchOpsIn(sent);
    expect(first!.base).toEqual({ leftBoardOn: {} });
    expect(second!.base).toEqual({ leftBoardOn: { kid: '2026-11-16' } });
    expect(stored(a.id).leftBoardOn).toEqual({ kid: '2026-11-16', sib: '2026-11-17' });
  });

  it('an undo removes only its own key; the only key leaves an empty map', async () => {
    const a = await createAward(INPUT);
    await markAwardGiven(a.id, 'kid', '2026-11-16');
    await markAwardGiven(a.id, 'sib', '2026-11-16');
    await unmarkAwardGiven(a.id, 'kid');
    expect(stored(a.id).leftBoardOn).toEqual({ sib: '2026-11-16' });
    await unmarkAwardGiven(a.id, 'sib');
    expect(stored(a.id).leftBoardOn).toEqual({});
  });

  it('a switch records the kids it had left, but an existing mark wins (a stale store copy never overwrites a peer’s date)', async () => {
    const a = await createAward(INPUT);
    // A peer marked the kid; this device's store never saw it.
    await markAwardGiven(a.id, 'kid', '2026-11-10');
    const result = await updateAwardRecordingLeft(
      a.id,
      { afterAchieved: 'given' },
      { kid: '2026-11-06', sib: '2026-11-05' }
    );
    expect(result?.afterAchieved).toBe('given');
    expect(stored(a.id).leftBoardOn).toEqual({ kid: '2026-11-10', sib: '2026-11-05' });
  });

  it('a switch from a stale copy onto a reward the projection already holds as stays until given records nobody', async () => {
    const a = await createAward(INPUT);
    await updateAward(a.id, { afterAchieved: 'given' });
    await updateAwardRecordingLeft(
      a.id,
      { title: 'Gelato', afterAchieved: 'given' },
      { sib: '2026-11-05' }
    );
    expect(stored(a.id)).toMatchObject({
      title: 'Gelato',
      afterAchieved: 'given',
      leftBoardOn: {},
    });
  });

  it('a reward that is gone answers undefined and writes nothing', async () => {
    const sent = recordMutations();
    expect(await markAwardGiven('nope', 'kid', '2026-11-16')).toBeUndefined();
    expect(await unmarkAwardGiven('nope', 'kid')).toBeUndefined();
    expect(await updateAwardRecordingLeft('nope', {}, { kid: '2026-11-06' })).toBeUndefined();
    expect(sent).toEqual([]);
  });
});
