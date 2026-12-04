/**
 * The REAL calendar stores driven through the Apple-shaped fake device provider (#157,
 * plan 2026-12-04-calendar-provider-layer.md, Testing Plan item 4, Acceptance 3).
 *
 * A connection, view account and viewed calendars whose `provider` is `'test-device'`
 * (registered with `registerCalendarProviderForTesting`) run through the real sync,
 * import and view stores over the real doc layer (inline backend). The fake assigns its
 * own event ids, has no `ownEventIds`, no sign-in, one rule per event, and addresses
 * occurrences by date (see `fakeDeviceProvider.ts`).
 *
 * NO Google code may run: `createGoogleCalendarClient` / `createGoogleTokenProvider` are
 * never called, the guarded Google revoke is never called, and `fetch` is never called
 * (asserted after every test). Persisted links hold the fake's own ids, never a derived
 * `b…` id.
 *
 * Determinism as the golden wire test: the clock is frozen, the device zone and the
 * family home zone are pinned (deliberately different), member names are fixed.
 */
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';

// The DEVICE zone, set before anything reads a Date. Restored in `afterAll`.
const previousTz = vi.hoisted(() => {
  const prev = process.env.TZ;
  process.env.TZ = 'Asia/Singapore';
  return prev;
});

vi.mock('@/services/telemetry', () => ({ logEvent: vi.fn() }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
// The view store's poller would read on its own schedule; reads here are explicit.
vi.mock('@/composables/usePollWhileVisible', () => ({
  usePollWhileVisible: () => ({ stop: () => {} }),
}));
// Spied (still real), so a test can prove the Google provider was never reached.
vi.mock('@/services/calendar/providers/google/googleCalendarClient', async (importOriginal) => {
  const real =
    await importOriginal<
      typeof import('@/services/calendar/providers/google/googleCalendarClient')
    >();
  return {
    ...real,
    createGoogleCalendarClient: vi.fn(real.createGoogleCalendarClient),
    createGoogleTokenProvider: vi.fn(real.createGoogleTokenProvider),
  };
});
vi.mock('@/services/calendar/providers/google/guardedRevoke', async (importOriginal) => {
  const real =
    await importOriginal<typeof import('@/services/calendar/providers/google/guardedRevoke')>();
  return { ...real, revokeCalendarGrantGuarded: vi.fn(real.revokeCalendarGrantGuarded) };
});

import { setActivePinia, createPinia } from 'pinia';
import { installInlineBackend } from '@/services/automerge/worker/__tests__/inlineHarness';
import {
  createActivity,
  deleteActivity,
  updateActivity,
} from '@/services/automerge/repositories/activityRepository';
import {
  createCalendarConnection,
  getAllCalendarConnections,
  getAllCalendarEventLinks,
  removeCalendarEventLinkById,
} from '@/services/automerge/repositories/calendarRepository';
import {
  createCalendarViewAccount,
  createViewedCalendar,
} from '@/services/automerge/repositories/calendarViewRepository';
import { saveSettings } from '@/services/automerge/repositories/settingsRepository';
import {
  registerCalendarProviderForTesting,
  resetCalendarClients,
  unregisterCalendarProviderForTesting,
} from '@/services/calendar/providers/registry';
import {
  createGoogleCalendarClient,
  createGoogleTokenProvider,
} from '@/services/calendar/providers/google/googleCalendarClient';
import { revokeCalendarGrantGuarded } from '@/services/calendar/providers/google/guardedRevoke';
import {
  createFakeDeviceProvider,
  DEVICE_DEFAULT_CALENDAR_ID,
  TEST_DEVICE_PROVIDER_ID,
  type FakeDeviceProvider,
} from '@/services/calendar/providers/__tests__/fakeDeviceProvider';
import type { CalendarEventBody } from '@/services/calendar/CalendarClient';
import { useCalendarSyncStore } from '@/stores/calendarSyncStore';
import { useCalendarImportStore } from '@/stores/calendarImportStore';
import { useCalendarViewStore } from '@/stores/calendarViewStore';
import { useFamilyStore } from '@/stores/familyStore';
import type {
  CalendarConnection,
  CalendarEventLink,
  CreateFamilyActivityInput,
  FamilyActivity,
  FamilyMember,
} from '@/types/models';

// ── Fixed world ──────────────────────────────────────────────────────────────

/** Monday 2026-12-07, 10:00 in Singapore (the device), 21:00 Sunday in New York (home). */
const NOW = new Date('2026-12-07T02:00:00.000Z');
const HOME_ZONE = 'America/New_York';
const MEMBERS = [
  { id: 'member-ada', name: 'Ada' },
  { id: 'member-ben', name: 'Ben' },
] as unknown as FamilyMember[];
const FLAGS = ['googleCalendarSync', 'viewOnlyCalendars'];
const DEVICE = TEST_DEVICE_PROVIDER_ID as never;
const CAL = DEVICE_DEFAULT_CALENDAR_ID;
/** A Google-derived event id: never what a device link may hold. */
const DERIVED_ID = /^b[0-9a-v]{32}$/;

let fake: FakeDeviceProvider;
/** The global `fetch`, stubbed to fail: a device calendar never touches the network. */
let fetchSpy: ReturnType<typeof vi.fn>;

function activity(overrides: Partial<CreateFamilyActivityInput>): CreateFamilyActivityInput {
  return {
    title: 'Swim lesson',
    date: '2026-12-10',
    startTime: '15:00',
    endTime: '16:00',
    recurrence: 'none',
    category: 'sports',
    feeSchedule: 'none',
    reminderMinutes: 0,
    isActive: true,
    createdBy: 'member-ada',
    ...overrides,
  } as unknown as CreateFamilyActivityInput;
}

async function seedConnection(): Promise<CalendarConnection> {
  return createCalendarConnection({
    provider: DEVICE,
    accountEmail: 'ada@example.com',
    // A device-bound provider always stores a real destination (ADR-051).
    destinationCalendarId: CAL,
    refreshToken: '',
    grantedScopes: [],
    status: 'ok',
  });
}

/** The weekly Wednesday piano series the single-occurrence scenarios except. */
const PIANO = {
  title: 'Piano',
  date: '2026-12-09',
  startTime: '16:00',
  endTime: '17:00',
  recurrence: 'weekly',
  daysOfWeek: [3],
  category: 'music',
  assigneeIds: ['member-ben'],
} as Partial<CreateFamilyActivityInput>;
/** The Piano occurrence the scenarios except. */
const OCC = '2026-12-16';

function overrideOf(master: FamilyActivity, over: Partial<CreateFamilyActivityInput>) {
  return activity({
    ...PIANO,
    recurrence: 'none',
    daysOfWeek: undefined,
    parentActivityId: master.id,
    date: OCC,
    ...over,
  });
}

/** Count of client calls by method name. */
function callCount(method: string): number {
  return fake.calls.filter((c) => c === method).length;
}

async function links(): Promise<CalendarEventLink[]> {
  return getAllCalendarEventLinks();
}

async function linkFor(activityId: string): Promise<CalendarEventLink | undefined> {
  return (await links()).find((l) => l.activityId === activityId);
}

/** The occurrences of `eventId` from 12-08 to 12-26 (three Wednesdays), in the home zone. */
async function pianoOccurrences(eventId: string) {
  return fake.client.listOccurrences(
    'test',
    CAL,
    eventId,
    '2026-12-08T00:00:00Z',
    '2026-12-26T00:00:00Z',
    HOME_ZONE
  );
}

// ── Lifecycle ────────────────────────────────────────────────────────────────

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  setActivePinia(createPinia());
  await installInlineBackend();
  for (const flag of FLAGS) localStorage.setItem(`beanies:flag:${flag}`, 'true');
  await saveSettings({ homeTimeZone: HOME_ZONE });
  useFamilyStore().members = MEMBERS;
  vi.clearAllMocks();
  fetchSpy = vi.fn(async () => {
    throw new Error('no network: a device calendar never calls fetch');
  });
  vi.stubGlobal('fetch', fetchSpy);
  resetCalendarClients();
  fake = createFakeDeviceProvider();
  registerCalendarProviderForTesting(fake.module);
});

afterEach(async () => {
  // No Google code ran, and nothing touched the network.
  expect(vi.mocked(createGoogleCalendarClient)).not.toHaveBeenCalled();
  expect(vi.mocked(createGoogleTokenProvider)).not.toHaveBeenCalled();
  expect(vi.mocked(revokeCalendarGrantGuarded)).not.toHaveBeenCalled();
  expect(fetchSpy).not.toHaveBeenCalled();
  // Every link holds the fake's own id (or an occurrence handle built on one).
  for (const link of await links()) expect(link.googleEventId).not.toMatch(DERIVED_ID);

  const view = useCalendarViewStore();
  view.stop();
  useCalendarSyncStore().stop();
  unregisterCalendarProviderForTesting(TEST_DEVICE_PROVIDER_ID);
  resetCalendarClients();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

afterAll(() => {
  if (previousTz === undefined) delete process.env.TZ;
  else process.env.TZ = previousTz;
});

// ── Push ─────────────────────────────────────────────────────────────────────

describe('device provider through the real push engine', () => {
  it('create: one event under the id the provider chose; a second sync creates nothing more', async () => {
    await seedConnection();
    const swim = await createActivity(activity({ location: 'Community pool' }));
    const sync = useCalendarSyncStore();

    expect(await sync.syncNow((await getAllCalendarConnections())[0]!.id)).toBe('ok');

    const [event] = fake.events(CAL);
    expect(fake.events()).toHaveLength(1);
    expect(event!.activityId).toBe(swim.id);
    expect(event!.body).toMatchObject({
      summary: 'Swim lesson',
      location: 'Community pool',
      start: { dateTime: '2026-12-10T15:00:00', timeZone: HOME_ZONE },
      end: { dateTime: '2026-12-10T16:00:00', timeZone: HOME_ZONE },
      recurrence: [],
    });
    const link = await linkFor(swim.id);
    expect(link?.googleEventId).toBe(event!.id);
    expect(link?.origin).toBeUndefined();

    await sync.syncNow();
    expect(callCount('createEvent')).toBe(1);
    expect(fake.events()).toHaveLength(1);
    expect((await linkFor(swim.id))?.googleEventId).toBe(event!.id);
  });

  it('a crash before the link was recorded: the next sync creates again and still leaves one event', async () => {
    const connection = await seedConnection();
    const swim = await createActivity(activity({}));
    const sync = useCalendarSyncStore();
    await sync.syncNow();
    const [event] = fake.events(CAL);

    // The event exists but its link was never written (the crash window).
    await removeCalendarEventLinkById(connection.id, swim.id);
    await sync.syncNow();

    expect(callCount('createEvent')).toBe(2);
    expect(fake.events().map((e) => e.id)).toEqual([event!.id]);
    expect((await linkFor(swim.id))?.googleEventId).toBe(event!.id);
  });

  it('update: a changed activity replaces its event in place', async () => {
    await seedConnection();
    const swim = await createActivity(activity({}));
    const sync = useCalendarSyncStore();
    await sync.syncNow();
    const [before] = fake.events(CAL);

    await updateActivity(swim.id, { title: 'Swim lesson (lane 3)', startTime: '15:30' });
    await sync.syncNow();

    expect(callCount('updateEvent')).toBe(1);
    const [after] = fake.events(CAL);
    expect(after!.id).toBe(before!.id);
    expect(after!.body.summary).toBe('Swim lesson (lane 3)');
    expect(after!.body.start).toEqual({ dateTime: '2026-12-10T15:30:00', timeZone: HOME_ZONE });
    expect((await linkFor(swim.id))?.googleEventId).toBe(before!.id);
  });

  it('delete: a deleted activity deletes its event and its link', async () => {
    await seedConnection();
    const swim = await createActivity(activity({}));
    const sync = useCalendarSyncStore();
    await sync.syncNow();
    expect(fake.events()).toHaveLength(1);

    await deleteActivity(swim.id);
    await sync.syncNow();

    expect(fake.events()).toEqual([]);
    expect(await links()).toEqual([]);
  });

  it('weekly series: one event carrying ONE rule, expanded by the provider', async () => {
    await seedConnection();
    const piano = await createActivity(activity(PIANO));
    await useCalendarSyncStore().syncNow();

    const [event] = fake.events(CAL);
    expect(event!.activityId).toBe(piano.id);
    expect(event!.recurring).toBe(true);
    expect(event!.body.recurrence).toHaveLength(1);
    expect(event!.body.recurrence[0]).toMatch(/^RRULE:FREQ=WEEKLY;.*BYDAY=WE/);
    const occurrences = await pianoOccurrences(event!.id);
    expect(occurrences.map((o) => [o.occurrenceYmd, o.cancelled])).toEqual([
      ['2026-12-09', false],
      ['2026-12-16', false],
      ['2026-12-23', false],
    ]);
  });

  it('modify one occurrence: the override waits for the master link, then is discovered and written', async () => {
    await seedConnection();
    const master = await createActivity(activity(PIANO));
    const child = await createActivity(
      overrideOf(master, {
        title: 'Piano (moved)',
        originalOccurrenceDate: OCC,
        date: '2026-12-17',
        startTime: '17:30',
        endTime: '18:30',
      })
    );
    const sync = useCalendarSyncStore();

    // Pass 1: no `ownEventIds`, so there is no master id to discover against until the
    // master link exists. The exception defers (`master-missing`).
    await sync.syncNow();
    const [event] = fake.events(CAL);
    expect(callCount('createEvent')).toBe(1);
    expect(callCount('listOccurrences')).toBe(0);
    expect(event!.overriddenYmds).toEqual([]);
    expect(await linkFor(child.id)).toBeUndefined();

    // Pass 2: discovers against the id `createEvent` returned, and writes the occurrence.
    await sync.syncNow();
    expect(callCount('listOccurrences')).toBe(1);
    expect(callCount('updateOccurrence')).toBe(1);
    const changed = fake.event(event!.id)!;
    expect(changed.overriddenYmds).toEqual([OCC]);
    expect(changed.overrides.get(OCC)).toMatchObject({
      summary: 'Piano (moved)',
      start: { dateTime: '2026-12-17T17:30:00', timeZone: HOME_ZONE },
      end: { dateTime: '2026-12-17T18:30:00', timeZone: HOME_ZONE },
    });
    expect('recurrence' in changed.overrides.get(OCC)!).toBe(false);
    // The master is untouched.
    expect(changed.body.recurrence).toHaveLength(1);
    expect(changed.body.summary).toBe('Piano');
    const link = await linkFor(child.id);
    expect(link).toMatchObject({
      googleEventId: fake.occurrenceHandle(event!.id, OCC),
      exceptionOf: master.id,
      exceptionOriginalYmd: OCC,
    });

    // Pass 3: the stored handle is reused; nothing changed, nothing written.
    await sync.syncNow();
    expect(callCount('listOccurrences')).toBe(1);
    expect(callCount('updateOccurrence')).toBe(1);
  });

  it('skip one occurrence, then restore it by the stored handle', async () => {
    await seedConnection();
    const master = await createActivity(activity(PIANO));
    const sync = useCalendarSyncStore();
    await sync.syncNow();
    const [event] = fake.events(CAL);

    const skipped = await createActivity(overrideOf(master, { isActive: false }));
    await sync.syncNow();

    expect(callCount('cancelOccurrence')).toBe(1);
    expect(fake.event(event!.id)!.removedYmds).toEqual([OCC]);
    expect((await pianoOccurrences(event!.id)).map((o) => [o.occurrenceYmd, o.cancelled])).toEqual([
      ['2026-12-09', false],
      [OCC, true],
      ['2026-12-23', false],
    ]);
    expect((await linkFor(skipped.id))?.googleEventId).toBe(fake.occurrenceHandle(event!.id, OCC));

    // Delete the override: the occurrence is put back to the master's value.
    await deleteActivity(skipped.id);
    const discoveries = callCount('listOccurrences');
    await sync.syncNow();

    expect(callCount('restoreOccurrence')).toBe(1);
    expect(callCount('listOccurrences')).toBe(discoveries); // no re-discovery
    const restored = fake.event(event!.id)!;
    expect(restored.removedYmds).toEqual([]);
    expect(restored.overrides.get(OCC)).toMatchObject({
      summary: 'Piano',
      start: { dateTime: `${OCC}T16:00:00`, timeZone: HOME_ZONE },
      end: { dateTime: `${OCC}T17:00:00`, timeZone: HOME_ZONE },
    });
    expect(await linkFor(skipped.id)).toBeUndefined();
  });

  it('remote removal: the verify pass re-creates the event under a NEW id and re-points the link', async () => {
    await seedConnection();
    const swim = await createActivity(activity({}));
    const sync = useCalendarSyncStore();
    await sync.syncNow();
    const [first] = fake.events(CAL);

    // The person deleted it in the phone's own calendar app; its tag went with it.
    fake.removeRemotely(first!.id);
    await sync.syncNow();

    const [second] = fake.events(CAL);
    expect(fake.events()).toHaveLength(1);
    expect(second!.id).not.toBe(first!.id);
    expect(second!.activityId).toBe(swim.id);
    expect((await linkFor(swim.id))?.googleEventId).toBe(second!.id);
  });

  it('remote removal of an edited event: the update finds it gone and re-creates it', async () => {
    await seedConnection();
    const swim = await createActivity(activity({}));
    const sync = useCalendarSyncStore();
    await sync.syncNow();
    const [first] = fake.events(CAL);

    fake.removeRemotely(first!.id);
    await updateActivity(swim.id, { title: 'Swim lesson (moved pool)' });
    await sync.syncNow();

    expect(callCount('updateEvent')).toBe(1);
    const [second] = fake.events(CAL);
    expect(second!.id).not.toBe(first!.id);
    expect(second!.body.summary).toBe('Swim lesson (moved pool)');
    expect((await linkFor(swim.id))?.googleEventId).toBe(second!.id);
  });

  // KNOWN GAP (#157 package 4 finding, for #160). Marked `it.fails` so the suite stays
  // green while the gap is open; delete `.fails` once it is fixed.
  //
  // A provider that assigns its own ids re-creates a removed series under a NEW id. The
  // exception link then holds the OLD event's occurrence handle with an unchanged hash,
  // so without help the skip (or a moved occurrence) would never be re-applied and a
  // removed lesson would silently come back. `createAndRecord` (applyUpsert) therefore
  // drops the master's occurrence links when the recorded id changes, and the next pass
  // re-discovers them against the new series. (Never reached for Google, whose derived
  // id is the same every time.)
  it('remote removal of a series with a skipped occurrence: the re-created series keeps the skip', async () => {
    await seedConnection();
    const master = await createActivity(activity(PIANO));
    const sync = useCalendarSyncStore();
    await sync.syncNow();
    const skipped = await createActivity(overrideOf(master, { isActive: false }));
    await sync.syncNow();
    const [first] = fake.events(CAL);
    expect(first!.removedYmds).toEqual([OCC]);

    fake.removeRemotely(first!.id);
    await sync.syncNow(); // verify pass: the series is re-created under a NEW id
    await sync.syncNow(); // and one more pass to converge any exception

    const [second] = fake.events(CAL);
    expect(second!.id).not.toBe(first!.id);
    expect((await linkFor(master.id))?.googleEventId).toBe(second!.id);
    expect(second!.removedYmds).toEqual([OCC]);
    expect((await linkFor(skipped.id))?.googleEventId).toBe(fake.occurrenceHandle(second!.id, OCC));
  });

  it('disconnect: deletes what beanies made, drops every link and the record, releases nothing', async () => {
    const connection = await seedConnection();
    await createActivity(activity({}));
    const master = await createActivity(activity(PIANO));
    const sync = useCalendarSyncStore();
    await sync.syncNow();
    await createActivity(overrideOf(master, { isActive: false }));
    await sync.syncNow();
    // Someone else's event on the same calendar is never touched.
    const theirs = fake.seedEvent(CAL, {
      summary: 'Dentist',
      start: { dateTime: '2026-12-11T10:00:00', timeZone: HOME_ZONE },
      end: { dateTime: '2026-12-11T11:00:00', timeZone: HOME_ZONE },
      recurrence: [],
    });
    expect(await links()).toHaveLength(3);
    const [pianoEvent] = fake.events(CAL).filter((e) => e.activityId === master.id);
    const deletes = vi.spyOn(fake.client, 'deleteEvent');

    expect(await sync.disconnect(connection.id)).toBe(true);

    // The teardown deletes by every LINK's id, so the exception link's OCCURRENCE handle
    // reaches `deleteEvent` too (Google: deleting an instance id cancels that instance).
    // A provider must treat an occurrence handle there as harmless (this fake: a no-op).
    expect(deletes.mock.calls.map(([, , id]) => id)).toContain(
      fake.occurrenceHandle(pianoEvent!.id, OCC)
    );
    expect(deletes).toHaveBeenCalledTimes(3);
    expect(fake.events().map((e) => e.id)).toEqual([theirs]);
    expect(await links()).toEqual([]);
    expect(await getAllCalendarConnections()).toEqual([]);
    expect(fake.released).toEqual([
      {
        refreshToken: '',
        accountEmail: 'ada@example.com',
        trigger: 'disconnect',
        exceptId: connection.id,
      },
    ]);
  });
});

// ── Reads ────────────────────────────────────────────────────────────────────

const DENTIST: CalendarEventBody = {
  summary: 'Dentist',
  location: 'Main St clinic',
  start: { dateTime: '2026-12-11T10:00:00', timeZone: HOME_ZONE },
  end: { dateTime: '2026-12-11T11:00:00', timeZone: HOME_ZONE },
  recurrence: [],
};
/** A Tuesday violin series begun in September: its master date is in the past. */
const VIOLIN: CalendarEventBody = {
  summary: 'Violin',
  start: { dateTime: '2026-09-01T16:00:00', timeZone: HOME_ZONE },
  end: { dateTime: '2026-09-01T16:45:00', timeZone: HOME_ZONE },
  recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=TU'],
};

describe('device provider through the real read stores', () => {
  it('one-time import: lists the calendars, reads each readable one, re-dates a series from its occurrences', async () => {
    const connection = await seedConnection();
    // beanies' own event on the destination (pushed first, so it has a link).
    await createActivity(activity({}));
    const sync = useCalendarSyncStore();
    await sync.syncNow();
    const [swimEvent] = fake.events(CAL);

    const dentist = fake.seedEvent(CAL, DENTIST);
    const violin = fake.seedEvent(CAL, VIOLIN);
    // The family removed the next lesson: the series can only come across as a one-off.
    await fake.client.cancelOccurrence('x', CAL, fake.occurrenceHandle(violin, '2026-12-08'));
    fake.addCalendar('device-calendar-shared', 'Family', { accessRole: 'writer' });
    const visit = fake.seedEvent('device-calendar-shared', {
      summary: 'Grandma visits',
      start: { date: '2026-12-20' },
      end: { date: '2026-12-23' },
      recurrence: [],
    });
    fake.addCalendar('device-calendar-holidays', 'Holidays', { accessRole: 'reader' });

    const store = useCalendarImportStore();
    await store.open(connection.id);
    expect(store.readableCalendars.map((c) => c.id)).toEqual([CAL, 'device-calendar-shared']);
    expect(await store.scan()).toBe(true);

    const byId = new Map(store.candidates.map((c) => [c.googleEventId, c]));
    // Own-event recognition rests on the LINK (no derived ids): beanies' event is an
    // already-imported row, never offered.
    expect(byId.get(swimEvent!.id)).toMatchObject({ alreadyImported: true });
    expect(byId.get(dentist)).toMatchObject({
      alreadyImported: false,
      outcome: 'adopt',
      origin: 'adopted',
      calendarId: CAL,
      draft: { title: 'Dentist', date: '2026-12-11', startTime: '10:00', endTime: '11:00' },
    });
    // Next occurrence from the provider: 12-08 is cancelled, so 12-15.
    expect(byId.get(violin)).toMatchObject({
      outcome: 'unsupported-recurrence',
      origin: 'external',
      draft: { title: 'Violin', date: '2026-12-15', startTime: '16:00', endTime: '16:45' },
    });
    expect(byId.get(visit)).toMatchObject({
      outcome: 'copy',
      origin: 'external',
      calendarId: 'device-calendar-shared',
      calendarLabel: 'Family',
      draft: { title: 'Grandma visits', date: '2026-12-20', endDate: '2026-12-22', isAllDay: true },
    });
    expect(store.candidates).toHaveLength(4);
    expect([...store.selectedIds].sort()).toEqual([dentist, violin, visit].sort());
    expect(callCount('listEventsForImport')).toBe(2);
    expect(callCount('listOccurrences')).toBe(1);
    expect(fake.reads).not.toContain('device-calendar-holidays');

    // Commit, then sync: the adopted link's hash matches, so nothing is pushed back,
    // and the external rows are never written.
    expect(await store.commit()).toEqual({ kind: 'ok', count: 3 });
    expect((await links()).find((l) => l.googleEventId === dentist)).toMatchObject({
      origin: 'adopted',
    });
    const writes = () =>
      callCount('createEvent') + callCount('updateEvent') + callCount('deleteEvent');
    const before = writes();
    await sync.syncNow();
    expect(writes()).toBe(before);
    expect(fake.events()).toHaveLength(4);
  });

  it('view-only: each viewed calendar is read through its own account, beanies-origin series dropped', async () => {
    // beanies pushes the piano series to the device calendar first.
    await seedConnection();
    const piano = await createActivity(activity(PIANO));
    await useCalendarSyncStore().syncNow();
    const [pianoEvent] = fake.events(CAL);
    expect(pianoEvent!.activityId).toBe(piano.id);

    fake.addCalendar('device-calendar-grandma', 'Grandma', { accessRole: 'reader' });
    const bookClub = fake.seedEvent('device-calendar-grandma', {
      summary: 'Book club',
      location: 'Library',
      start: { dateTime: '2026-12-08T19:00:00+08:00', timeZone: 'Asia/Singapore' },
      end: { dateTime: '2026-12-08T21:00:00+08:00', timeZone: 'Asia/Singapore' },
      recurrence: [],
    });
    const choir = fake.seedEvent('device-calendar-grandma', {
      summary: 'Choir',
      start: { dateTime: '2026-12-10T19:00:00', timeZone: 'Asia/Singapore' },
      end: { dateTime: '2026-12-10T20:30:00', timeZone: 'Asia/Singapore' },
      recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=TH'],
    });
    await fake.client.cancelOccurrence(
      'x',
      'device-calendar-grandma',
      fake.occurrenceHandle(choir, '2026-12-17')
    );
    const away = fake.seedEvent(
      'device-calendar-grandma',
      {
        summary: 'Away',
        start: { date: '2026-12-24' },
        end: { date: '2026-12-27' },
        recurrence: [],
      },
      { transparent: true }
    );

    const account = await createCalendarViewAccount({
      provider: DEVICE,
      accountEmail: 'grandma@example.com',
      refreshToken: '',
      grantedScopes: [],
    });
    const grandma = await createViewedCalendar({
      viewAccountId: account.id,
      calendarId: 'device-calendar-grandma',
      name: 'Grandma',
      accessRole: 'reader',
      detailLevel: 'details',
      color: '#AED6F1',
      inBriefing: true,
      inWidgets: false,
    });
    const family = await createViewedCalendar({
      viewAccountId: account.id,
      calendarId: CAL,
      name: 'Family',
      accessRole: 'owner',
      detailLevel: 'details',
      color: '#E67E22',
      inBriefing: false,
      inWidgets: false,
    });

    const store = useCalendarViewStore();
    expect(store.accounts.map((a) => a.id)).toEqual([account.id]);
    await store.refresh({ force: true });

    expect(store.calendarState(grandma.id)).toBe('ok');
    expect(store.calendarState(family.id)).toBe('ok');
    const shown = store.events
      .map((e) => ({
        id: e.id,
        title: e.title,
        startYmd: e.startYmd,
        calendar: e.calendarName,
        transparent: e.transparent,
      }))
      // Ids are random UUIDs, so ties on a day are broken by title, never by id.
      .sort((a, b) => a.startYmd.localeCompare(b.startYmd) || a.title!.localeCompare(b.title!));
    expect(shown).toEqual([
      {
        id: bookClub,
        title: 'Book club',
        startYmd: '2026-12-08',
        calendar: 'Grandma',
        transparent: false,
      },
      {
        id: fake.occurrenceHandle(choir, '2026-12-10'),
        title: 'Choir',
        startYmd: '2026-12-10',
        calendar: 'Grandma',
        transparent: false,
      },
      {
        id: away,
        title: 'Away',
        startYmd: '2026-12-24',
        calendar: 'Grandma',
        transparent: true,
      },
      {
        id: fake.occurrenceHandle(choir, '2026-12-24'),
        title: 'Choir',
        startYmd: '2026-12-24',
        calendar: 'Grandma',
        transparent: false,
      },
      {
        id: fake.occurrenceHandle(choir, '2026-12-31'),
        title: 'Choir',
        startYmd: '2026-12-31',
        calendar: 'Grandma',
        transparent: false,
      },
      {
        id: fake.occurrenceHandle(choir, '2027-01-07'),
        title: 'Choir',
        startYmd: '2027-01-07',
        calendar: 'Grandma',
        transparent: false,
      },
    ]);
    // The family calendar was read, and the pushed piano series was recognised by its
    // LINK (no derived ids) and dropped.
    expect(fake.reads).toContain(CAL);
    expect(store.events.some((e) => e.seriesId === pianoEvent!.id)).toBe(false);
  });
});
