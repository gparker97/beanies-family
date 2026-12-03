// @vitest-environment happy-dom
/**
 * Calendar file import, end to end below the UI: a real `.ics` fixture through the real
 * reader, planner, store, repository and inline Automerge document.
 *
 * The other suites each stop at a seam (the store tests mock the repository, the repository
 * tests take hand-built events). This one exists to catch a break BETWEEN the layers: it is
 * the permanent form of the browser walk done when the feature was built. Only identity,
 * permissions and telemetry are mocked; no calendar is connected, so there is no network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { createPinia, setActivePinia } from 'pinia';
import { ref } from 'vue';
import { installInlineBackend } from '@/services/automerge/worker/__tests__/inlineHarness';
import { list as projectionList } from '@/services/automerge/projection';
import { repoFile } from '@/test/repoFile';
import type { CalendarFileImport, FamilyActivity } from '@/types/models';

const canManagePod = ref(true);
vi.mock('@/composables/usePermissions', () => ({ usePermissions: () => ({ canManagePod }) }));
vi.mock('@/stores/activityStore', () => ({
  useActivityStore: () => ({ loadActivities: vi.fn() }),
}));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({ currentUser: { memberId: 'me' } }),
}));
vi.mock('@/stores/familyStore', () => ({
  useFamilyStore: () => ({
    members: [{ id: 'me', name: 'Dana', email: 'dana@example.test' }],
    currentMemberId: 'me',
  }),
}));
vi.mock('@/stores/familyContextStore', () => ({
  useFamilyContextStore: () => ({ activeFamilyId: 'fam-integration' }),
}));
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: () => ({
    resolveHomeTimeZoneNow: () => ({
      zone: 'America/New_York',
      source: 'family',
      hashZone: 'America/New_York',
      invalidStored: false,
    }),
  }),
}));
vi.mock('@/services/telemetry', () => ({ logEvent: vi.fn() }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/services/analytics/plausible', () => ({ trackFeature: vi.fn() }));

const { useCalendarFileImportStore } = await import('../calendarFileImportStore');
const { useCalendarFileImports } = await import('@/composables/useCalendarFileImports');

const FIXTURE = 'src/utils/calendar/ics/__tests__/fixtures/google-calendar.ics';
const fixtureFile = () =>
  new File([repoFile(FIXTURE)], 'google-calendar.ics', { type: 'text/calendar' });

const activities = () => projectionList('activities') as FamilyActivity[];
const imports = () => projectionList('calendarFileImports') as CalendarFileImport[];
const masters = () => activities().filter((a) => !a.parentActivityId);

async function importFixture() {
  const store = useCalendarFileImportStore();
  store.open();
  await store.chooseFile(fixtureFile());
  return store;
}

describe('calendar file import, file to family document', () => {
  beforeEach(async () => {
    // The fixture's events sit in late 2026; pin "today" so the look-back always covers them.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-03T15:00:00Z'));
    await installInlineBackend();
    setActivePinia(createPinia());
    canManagePod.value = true;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('imports the events with the right dates, times, repeats and categories', async () => {
    const store = await importFixture();
    expect(store.phase).toBe('reviewing');
    expect(store.candidates.map((c) => c.draft.title).sort()).toEqual([
      'Dentist checkup',
      'Junior chess club',
      'Swim camp',
      'Trip to the lake cabin',
    ]);

    const result = await store.commit();
    expect(result.kind).toBe('ok');

    const byTitle = Object.fromEntries(masters().map((a) => [a.title, a]));
    expect(Object.keys(byTitle).sort()).toEqual([
      'Dentist checkup',
      'Junior chess club',
      'Swim camp',
      'Trip to the lake cabin',
    ]);

    // A timed event written in UTC lands on the family's wall clock (14:00Z = 10:00 EDT).
    expect(byTitle['Dentist checkup']).toMatchObject({
      date: '2026-10-15',
      startTime: '10:00',
      recurrence: 'none',
      category: 'dentist',
    });
    // An all-day event stays all-day on its own date.
    expect(byTitle['Trip to the lake cabin']).toMatchObject({ date: '2026-11-20', isAllDay: true });
    // A zoned repeating event keeps its local time; COUNT became an end date.
    expect(byTitle['Swim camp']).toMatchObject({
      date: '2026-07-06',
      startTime: '09:00',
      recurrence: 'daily',
      category: 'swimming',
    });
    expect(byTitle['Swim camp']!.recurrenceEndDate).toBe('2026-07-10');
    // A weekly series arrives as ONE series, with its edited occurrence and its
    // skipped date as children.
    const chess = byTitle['Junior chess club']!;
    expect(chess).toMatchObject({ date: '2026-09-07', startTime: '16:00', recurrence: 'weekly' });
    const children = activities().filter((a) => a.parentActivityId === chess.id);
    // The app records `originalOccurrenceDate` only when an occurrence moved to another
    // day; a skipped date and a same-day edit are keyed by their own `date`.
    expect(
      children
        .map((c) => ({
          date: c.date,
          startTime: c.startTime,
          title: c.title,
          isActive: c.isActive,
        }))
        .sort((a, b) => a.date.localeCompare(b.date))
    ).toEqual([
      {
        date: '2026-09-21',
        startTime: '17:00',
        title: 'Junior chess club (late start)',
        isActive: true,
      },
      { date: '2026-10-12', startTime: '16:00', title: 'Junior chess club', isActive: false },
    ]);

    // Everyone by default, and every record belongs to the one import batch.
    const [record] = imports();
    expect(imports()).toHaveLength(1);
    for (const a of activities()) {
      expect(a.importId).toBe(record!.id);
      expect(a.createdAt).toBe(record!.importedAt);
    }
    expect(masters().every((a) => (a.assigneeIds ?? []).length === 0)).toBe(true);
  });

  it('adds nothing when the same file is imported again', async () => {
    await (await importFixture()).commit();
    const before = activities()
      .map((a) => a.id)
      .sort();

    setActivePinia(createPinia());
    const again = await importFixture();
    expect(again.candidates).toHaveLength(0);
    expect(again.alreadyHere).toHaveLength(4);
    expect((await again.commit()).kind).toBe('nothing');

    expect(
      activities()
        .map((a) => a.id)
        .sort()
    ).toEqual(before);
    expect(imports()).toHaveLength(1);
  });

  it('removes the import, keeping an event someone changed since', async () => {
    await (await importFixture()).commit();
    const { updateActivity } = await import('@/services/automerge/repositories/activityRepository');
    const dentist = masters().find((a) => a.title === 'Dentist checkup')!;
    vi.setSystemTime(new Date('2026-12-04T09:00:00Z'));
    await updateActivity(dentist.id, { title: 'Dentist checkup (moved)' });

    const { imports: rows, planRemoval, remove } = useCalendarFileImports();
    const id = rows.value[0]!.id;
    expect(planRemoval(id)).toMatchObject({ remove: 3, keptEdited: 1 });
    expect((await remove(id)).kind).toBe('ok');

    expect(activities().map((a) => a.title)).toEqual(['Dentist checkup (moved)']);
    expect(imports()).toHaveLength(0);
  });
});
