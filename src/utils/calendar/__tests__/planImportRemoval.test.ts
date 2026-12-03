import { describe, expect, it } from 'vitest';
import { importMasters, planImportRemoval, type RemovalReferences } from '../planImportRemoval';
import type { FamilyActivity } from '@/types/models';

const AT = '2026-12-03T10:00:00.000Z';
const LATER = '2026-12-04T09:00:00.000Z';

const act = (id: string, over: Partial<FamilyActivity> = {}) =>
  ({ id, importId: 'imp', createdAt: AT, updatedAt: AT, ...over }) as FamilyActivity;

const noRefs = (): RemovalReferences => ({
  lists: [],
  todos: [],
  transactions: [],
  recurringItems: [],
});

describe('planImportRemoval', () => {
  it('removes an untouched series whole: master and children', () => {
    const plan = planImportRemoval(
      'imp',
      AT,
      [act('m'), act('m-skip', { parentActivityId: 'm' }), act('one')],
      noRefs()
    );
    expect(plan.removedMasterIds.sort()).toEqual(['m', 'one']);
    expect(plan.removeIds.sort()).toEqual(['m', 'm-skip', 'one']);
    expect(plan.keptEdited).toEqual([]);
  });

  it('keeps a series whose master or any child was edited', () => {
    const plan = planImportRemoval(
      'imp',
      AT,
      [
        act('m1', { updatedAt: LATER }),
        act('m2'),
        act('m2-child', { parentActivityId: 'm2', updatedAt: LATER }),
      ],
      noRefs()
    );
    expect(plan.keptEdited.sort()).toEqual(['m1', 'm2']);
    expect(plan.removeIds).toEqual([]);
  });

  it('keeps a series when the app added a child (no importId, fresh timestamps)', () => {
    const plan = planImportRemoval(
      'imp',
      AT,
      [
        act('m'),
        act('app-child', {
          importId: undefined,
          parentActivityId: 'm',
          createdAt: LATER,
          updatedAt: LATER,
        }),
      ],
      noRefs()
    );
    expect(plan.keptEdited).toEqual(['m']);
  });

  it("keeps an older build's split: importId cloned, equal but different timestamps", () => {
    const plan = planImportRemoval(
      'imp',
      AT,
      [act('split', { createdAt: LATER, updatedAt: LATER })],
      noRefs()
    );
    expect(plan.keptEdited).toEqual(['split']);
  });

  it('keeps anything on a trip or carrying a photo', () => {
    const plan = planImportRemoval(
      'imp',
      AT,
      [act('trip', { vacationId: 'v1' }), act('photo', { photoIds: ['p1'] })],
      noRefs()
    );
    expect(plan.keptEdited.sort()).toEqual(['photo', 'trip']);
  });

  it('keeps an unchanged event that a list, to-do, transaction or payment links to', () => {
    const plan = planImportRemoval(
      'imp',
      AT,
      [
        act('l'),
        act('t'),
        act('x'),
        act('r'),
        act('s'),
        act('s-child', { parentActivityId: 's' }),
        act('free'),
      ],
      {
        lists: [{ linkedActivityId: 'l' }],
        todos: [{ activityId: 't' }],
        transactions: [{ activityId: 'x' }],
        recurringItems: [{ activityId: 'r' }],
      }
    );
    expect(plan.keptInUse.sort()).toEqual(['l', 'r', 't', 'x']);
    expect(plan.removedMasterIds.sort()).toEqual(['free', 's']);

    const childRef = planImportRemoval(
      'imp',
      AT,
      [act('s'), act('s-child', { parentActivityId: 's' })],
      {
        ...noRefs(),
        todos: [{ activityId: 's-child' }],
      }
    );
    expect(childRef.keptInUse).toEqual(['s']);
  });

  it('ignores activities from other imports and counts masters only', () => {
    const all = [
      act('m'),
      act('m-c', { parentActivityId: 'm' }),
      act('other', { importId: 'imp-2' }),
    ];
    expect(importMasters('imp', all).map((a) => a.id)).toEqual(['m']);
    expect(planImportRemoval('imp', AT, all, noRefs()).removeIds.sort()).toEqual(['m', 'm-c']);
  });
});
