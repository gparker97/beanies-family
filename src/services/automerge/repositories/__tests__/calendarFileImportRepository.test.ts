// @vitest-environment node
/**
 * The calendar file import's write and removal paths (plan 2026-12-03, Testing Plan item 3),
 * on the real inline Automerge backend.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import {
  installInlineBackend,
  recordMutations,
} from '@/services/automerge/worker/__tests__/inlineHarness';
import {
  getById as projectionGetById,
  list as projectionList,
} from '@/services/automerge/projection';
import {
  createFileImportedActivities,
  createCalendarEventLink,
  createImportedActivities,
  getAllCalendarFileImports,
  removeFileImport,
  removeOrphanedCalendarEventLink,
} from '@/services/automerge/repositories/calendarRepository';
import { deleteActivities } from '@/services/automerge/repositories/activityRepository';
import type { CreateFamilyActivityInput } from '@/types/models';

const STAMP = '2026-12-03T10:00:00.000Z';

const activity = (title: string, extra: Record<string, unknown> = {}) =>
  ({
    title,
    date: '2026-12-10',
    recurrence: 'none',
    category: 'other_activity',
    feeSchedule: 'none',
    reminderMinutes: 0,
    isActive: true,
    createdBy: 'm1',
    assigneeIds: [],
    ...extra,
  }) as unknown as CreateFamilyActivityInput;

const record = {
  id: 'imp-1',
  fileName: 'family.ics',
  sourceApp: 'apple' as const,
  importedAt: STAMP,
  importedBy: 'm1',
};

describe('createFileImportedActivities', () => {
  beforeEach(async () => {
    await installInlineBackend();
  });

  it('writes activities, every link and the record in ONE change, stamped with stampedAt', async () => {
    const sent = recordMutations();
    const out = await createFileImportedActivities(
      [
        {
          id: 'a-1',
          activity: activity('Matched', { importId: 'imp-1' }),
          links: [
            {
              connectionId: 'c1',
              googleEventId: 'g-1',
              origin: 'external',
              lastPushedHash: 'h',
              lastPushedAt: STAMP,
            },
            {
              connectionId: 'c2',
              googleEventId: 'g-2',
              origin: 'external',
              lastPushedHash: 'h',
              lastPushedAt: STAMP,
            },
          ],
        },
        { id: 'a-2', activity: activity('Unmatched', { importId: 'imp-1' }), links: [] },
      ],
      { stampedAt: STAMP, importRecord: record }
    );

    expect(out.activities.map((a) => a.id)).toEqual(['a-1', 'a-2']);
    expect(out.staleLinksRemoved).toBe(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.op).toBe('batch');

    const a1 = projectionGetById('activities', 'a-1')!;
    expect(a1).toMatchObject({ createdAt: STAMP, updatedAt: STAMP, importId: 'imp-1' });
    const links = projectionList('calendarEventLinks');
    expect(links.map((l) => [l.id, l.origin, l.activityId]).sort()).toEqual([
      ['c1:a-1', 'external', 'a-1'],
      ['c2:a-1', 'external', 'a-1'],
    ]);
    expect(await getAllCalendarFileImports()).toEqual([
      expect.objectContaining({ ...record, createdAt: STAMP, updatedAt: STAMP }),
    ]);
  });

  it('skips an id already present instead of overwriting it', async () => {
    await createFileImportedActivities([{ id: 'a-1', activity: activity('Original'), links: [] }], {
      stampedAt: STAMP,
    });
    const out = await createFileImportedActivities(
      [
        { id: 'a-1', activity: activity('Overwrite?'), links: [] },
        { id: 'a-3', activity: activity('Fresh'), links: [] },
      ],
      { stampedAt: '2026-12-04T00:00:00.000Z' }
    );
    expect(out.activities.map((a) => a.id)).toEqual(['a-3']);
    expect(projectionGetById('activities', 'a-1')!.title).toBe('Original');
  });

  it('an all-present chunk writes nothing', async () => {
    await createFileImportedActivities([{ id: 'a-1', activity: activity('Original'), links: [] }], {
      stampedAt: STAMP,
    });
    const sent = recordMutations();
    expect(
      await createFileImportedActivities([{ id: 'a-1', activity: activity('Again'), links: [] }], {
        stampedAt: STAMP,
      })
    ).toEqual({ activities: [], staleLinksRemoved: 0 });
    expect(sent).toHaveLength(0);
  });
});

describe('a re-import after a removal, before reconcile forgot the links', () => {
  beforeEach(async () => {
    await installInlineBackend();
  });

  const link = (connectionId: string, googleEventId: string, origin?: 'external') => ({
    connectionId,
    googleEventId,
    ...(origin ? { origin } : {}),
    lastPushedHash: 'h',
    lastPushedAt: STAMP,
  });

  /** An import of `a-1` (matched on c1, pushed on c2), then removed: links left behind. */
  async function importedThenRemoved(): Promise<void> {
    await createFileImportedActivities(
      [{ id: 'a-1', activity: activity('Swim', { importId: 'imp-1' }), links: [] }],
      { stampedAt: STAMP, importRecord: record }
    );
    await createCalendarEventLink({ activityId: 'a-1', ...link('c1', 'g-old', 'external') });
    await createCalendarEventLink({ activityId: 'a-1', ...link('c2', 'pushed-a1') });
    await removeFileImport('imp-1', ['a-1']);
    expect(projectionGetById('activities', 'a-1')).toBeUndefined();
    expect(projectionList('calendarEventLinks')).toHaveLength(2);
  }

  it('deletes a leftover imported-event link the re-import does not rewrite; keeps a pushed one', async () => {
    await importedThenRemoved();
    // No longer matched on c1: the stale `external` link must not come back to life (it
    // would stop the activity ever syncing). The beanies-created c2 link still names the
    // event pushed for this id, so it stays and reconcile updates that event.
    const out = await createFileImportedActivities(
      [{ id: 'a-1', activity: activity('Swim'), links: [] }],
      { stampedAt: STAMP }
    );
    expect(out.staleLinksRemoved).toBe(1);
    expect(
      projectionList('calendarEventLinks')
        .map((l) => [l.id, l.googleEventId])
        .sort()
    ).toEqual([['c2:a-1', 'pushed-a1']]);
  });

  it('a re-import that matches again rewrites the same link id', async () => {
    await importedThenRemoved();
    const out = await createFileImportedActivities(
      [{ id: 'a-1', activity: activity('Swim'), links: [link('c1', 'g-new', 'external')] }],
      { stampedAt: STAMP }
    );
    expect(out.staleLinksRemoved).toBe(0);
    expect(
      projectionList('calendarEventLinks')
        .map((l) => [l.id, l.googleEventId, l.origin])
        .sort()
    ).toEqual([
      ['c1:a-1', 'g-new', 'external'],
      ['c2:a-1', 'pushed-a1', undefined],
    ]);
  });

  it("reconcile's orphan unlink keeps a link whose activity has come back", async () => {
    await importedThenRemoved();
    // The plan was made while a-1 was gone; the re-import lands before it is applied.
    await createFileImportedActivities(
      [{ id: 'a-1', activity: activity('Swim'), links: [link('c1', 'g-old', 'external')] }],
      { stampedAt: STAMP }
    );
    expect(await removeOrphanedCalendarEventLink('c1', 'a-1')).toBe(false);
    expect(projectionGetById('calendarEventLinks', 'c1:a-1')).toBeDefined();
    // Truly orphaned: removed.
    await removeFileImport('imp-1', ['a-1']);
    expect(await removeOrphanedCalendarEventLink('c1', 'a-1')).toBe(true);
    expect(projectionGetById('calendarEventLinks', 'c1:a-1')).toBeUndefined();
  });
});

describe('createImportedActivities (Google import, unchanged)', () => {
  beforeEach(async () => {
    await installInlineBackend();
  });

  it('still writes one activity and its required link per entry in one change', async () => {
    const sent = recordMutations();
    const out = await createImportedActivities([
      {
        activity: activity('From Google'),
        link: {
          connectionId: 'c1',
          googleEventId: 'g-9',
          origin: 'adopted',
          lastPushedHash: 'h',
          lastPushedAt: STAMP,
        },
      },
    ]);
    expect(sent).toHaveLength(1);
    expect(out).toHaveLength(1);
    expect(out[0]!.createdAt).toBe(out[0]!.updatedAt);
    expect(projectionList('calendarEventLinks')).toEqual([
      expect.objectContaining({ id: `c1:${out[0]!.id}`, googleEventId: 'g-9', origin: 'adopted' }),
    ]);
    expect(await createImportedActivities([])).toEqual([]);
  });
});

describe('removeFileImport and deleteActivities', () => {
  beforeEach(async () => {
    await installInlineBackend();
  });

  it('deletes the given activities and the record in one change, keeping the rest', async () => {
    await createFileImportedActivities(
      [
        { id: 'a-1', activity: activity('Go', { importId: 'imp-1' }), links: [] },
        { id: 'a-2', activity: activity('Stay', { importId: 'imp-1' }), links: [] },
      ],
      { stampedAt: STAMP, importRecord: record }
    );
    const sent = recordMutations();
    await removeFileImport('imp-1', ['a-1', 'missing-id']);
    expect(sent).toHaveLength(1);
    expect(projectionGetById('activities', 'a-1')).toBeUndefined();
    expect(projectionGetById('activities', 'a-2')).toBeDefined();
    expect(await getAllCalendarFileImports()).toEqual([]);

    await deleteActivities(['a-2']);
    expect(projectionGetById('activities', 'a-2')).toBeUndefined();
  });
});
