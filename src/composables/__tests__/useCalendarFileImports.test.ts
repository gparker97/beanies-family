// @vitest-environment happy-dom
/**
 * `useCalendarFileImports` over the real inline backend: the Imported rows, the confirm's
 * counts and the one-change removal (plan 2026-12-03, section 5).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { createPinia, setActivePinia } from 'pinia';
import { ref } from 'vue';
import { installInlineBackend } from '@/services/automerge/worker/__tests__/inlineHarness';
import { getById as projectionGetById } from '@/services/automerge/projection';
import {
  createFileImportedActivities,
  getAllCalendarFileImports,
} from '@/services/automerge/repositories/calendarRepository';
import { updateActivity } from '@/services/automerge/repositories/activityRepository';
import { createTodo } from '@/services/automerge/repositories/todoRepository';
import type { CreateFamilyActivityInput, CreateTodoInput } from '@/types/models';

const canManagePod = ref(true);
vi.mock('@/composables/usePermissions', () => ({
  usePermissions: () => ({ canManagePod }),
}));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/services/telemetry', () => ({ logEvent: vi.fn() }));

const { useCalendarFileImports } = await import('../useCalendarFileImports');

const AT = '2026-12-03T10:00:00.000Z';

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
    importId: 'imp-1',
    ...extra,
  }) as unknown as CreateFamilyActivityInput;

async function seed() {
  await createFileImportedActivities(
    [
      { id: 'keep-me', activity: activity('Edited later'), links: [] },
      { id: 'in-use', activity: activity('Has a to-do'), links: [] },
      { id: 'series', activity: activity('Series', { recurrence: 'weekly' }), links: [] },
      {
        id: 'series-skip',
        activity: activity('Series', { parentActivityId: 'series', isActive: false }),
        links: [],
      },
      { id: 'plain', activity: activity('Untouched'), links: [] },
    ],
    {
      stampedAt: AT,
      importRecord: {
        id: 'imp-1',
        fileName: 'calendar.ics',
        sourceApp: 'google',
        importedAt: AT,
        importedBy: 'm1',
      },
    }
  );
  await updateActivity('keep-me', { title: 'Edited later (renamed)' });
  await createTodo({ title: 'Bring snacks', activityId: 'in-use' } as unknown as CreateTodoInput);
}

describe('useCalendarFileImports', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    await installInlineBackend();
    canManagePod.value = true;
  });

  it('lists each import with its event count (series once)', async () => {
    await seed();
    const { imports } = useCalendarFileImports();
    expect(imports.value).toEqual([
      expect.objectContaining({ id: 'imp-1', fileName: 'calendar.ics', eventCount: 4 }),
    ]);
  });

  it('plans and removes only untouched, unreferenced events, plus the record, in one change', async () => {
    await seed();
    const { planRemoval, remove, imports } = useCalendarFileImports();
    expect(planRemoval('imp-1')).toMatchObject({ remove: 2, keptEdited: 1, keptInUse: 1 });

    expect(await remove('imp-1')).toEqual({ kind: 'ok', removed: 2, kept: 2 });
    for (const id of ['series', 'series-skip', 'plain']) {
      expect(projectionGetById('activities', id)).toBeUndefined();
    }
    expect(projectionGetById('activities', 'keep-me')).toBeDefined();
    expect(projectionGetById('activities', 'in-use')).toBeDefined();
    expect(await getAllCalendarFileImports()).toEqual([]);
    expect(imports.value).toEqual([]);
  });

  it('refuses a viewer who cannot manage the pod, and reports a missing import', async () => {
    await seed();
    const { remove } = useCalendarFileImports();
    canManagePod.value = false;
    expect(await remove('imp-1')).toEqual({ kind: 'forbidden' });
    canManagePod.value = true;
    expect(await remove('nope')).toEqual({ kind: 'missing' });
  });
});
