/**
 * The calendar provider CONTRACT (#157, plan 2026-12-04-calendar-provider-layer.md,
 * Testing Plan item 3): what every `CalendarClient` must do, whichever calendar is
 * behind it.
 *
 * Parameterised by a provider factory (`ProviderHarness`):
 *  - the Apple-shaped fake device provider (`fakeDeviceProvider.ts`) runs the FULL suite,
 *    the `createEvent` idempotency contract included;
 *  - the Google client (over the shared `googleFetchFake`) runs only the cases a
 *    scripted fetch answers without state: the view-read guard refusing before any
 *    request, the `listOccurrences` mapping / order / cancelled flag, and `updateEvent`
 *    → `not_found`. Google's `createEvent` idempotency is proven on the wire by the golden
 *    409 → PATCH resurrect scenario (`calendarGoogleWire.golden.test.ts`); no stateful
 *    Google emulator is built here.
 *
 * The view-read guard reads the REAL viewed-calendar repository (inline backend).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('@/services/telemetry', () => ({ logEvent: vi.fn() }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));

import { installInlineBackend } from '@/services/automerge/worker/__tests__/inlineHarness';
import {
  createCalendarViewAccount,
  createViewedCalendar,
} from '@/services/automerge/repositories/calendarViewRepository';
import {
  CalendarApiError,
  type CalendarClient,
  type CalendarEventBody,
  type CalendarOccurrenceBody,
} from '@/services/calendar/CalendarClient';
import { createGoogleCalendarClient } from '../google/googleCalendarClient';
import {
  googleErrorResponse,
  jsonResponse,
  makeTokenProvider,
  recordingFetch,
  type RecordedRequest,
} from '@/services/calendar/__tests__/googleFetchFake';
import {
  createFakeDeviceProvider,
  DEVICE_DEFAULT_CALENDAR_ID,
  TEST_DEVICE_PROVIDER_ID,
  type FakeDeviceProvider,
} from './fakeDeviceProvider';
import { NEUTRAL_MEMBER_COLOR } from '@/constants/memberColors';

// ── The shared scenario ──────────────────────────────────────────────────────

const ZONE = 'America/New_York';
const CONN = 'conn-contract';

/** A weekly Wednesday 16:00-17:00 (New York) series from 2026-12-09. */
const SERIES: CalendarEventBody = {
  summary: 'Piano',
  location: 'Music school, room 4',
  start: { dateTime: '2026-12-09T16:00:00', timeZone: ZONE },
  end: { dateTime: '2026-12-09T17:00:00', timeZone: ZONE },
  recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE'],
};
/** The 2026-12-23 occurrence, moved to Thursday 2026-12-24 at the same time. */
const MOVED: CalendarOccurrenceBody = {
  summary: 'Piano (moved)',
  start: { dateTime: '2026-12-24T16:00:00', timeZone: ZONE },
  end: { dateTime: '2026-12-24T17:00:00', timeZone: ZONE },
};
/** Three Wednesdays: 12-09, 12-16 (cancelled) and 12-23 (moved to 12-24); 12-30 is out. */
const WINDOW: [string, string] = ['2026-12-08T00:00:00Z', '2026-12-26T00:00:00Z'];
const EXPECTED_OCCURRENCES = [
  { occurrenceYmd: '2026-12-09', cancelled: false, startMs: Date.parse('2026-12-09T21:00:00Z') },
  { occurrenceYmd: '2026-12-16', cancelled: true, startMs: Date.parse('2026-12-16T21:00:00Z') },
  { occurrenceYmd: '2026-12-23', cancelled: false, startMs: Date.parse('2026-12-24T21:00:00Z') },
];

const SINGLE: CalendarEventBody = {
  summary: 'Swim lesson',
  start: { dateTime: '2026-12-10T15:00:00', timeZone: ZONE },
  end: { dateTime: '2026-12-10T16:00:00', timeZone: ZONE },
  recurrence: [],
};

// ── Harnesses ────────────────────────────────────────────────────────────────

interface ProviderHarness {
  client: CalendarClient;
  calendarId: string;
  /** Requests (Google) or calendar reads (the fake) made so far. */
  reads(): number;
  /** Put {@link SERIES} on the calendar with 12-16 cancelled and 12-23 moved
   *  ({@link MOVED}); returns the series' event id. */
  arrangeSeries(): Promise<string>;
  /** An event id that is not (or no longer) on the calendar. */
  arrangeGoneEvent(): Promise<string>;
}

type HarnessFactory = () => Promise<ProviderHarness>;

const API = 'https://www.googleapis.com/calendar/v3';

const googleHarness: HarnessFactory = async () => {
  const calendarId = 'family@group.calendar.google.com';
  const routes = new Map<string, Response>();
  const respond = (request: RecordedRequest): Response => {
    const path = request.url.slice(API.length).split('?')[0]!;
    return routes.get(`${request.method} ${path}`) ?? jsonResponse(418, {});
  };
  const wire = recordingFetch(respond);
  wire.install();
  const events = `/calendars/${encodeURIComponent(calendarId)}/events`;
  return {
    client: createGoogleCalendarClient(makeTokenProvider().provider),
    calendarId,
    reads: () => wire.requests.length,
    async arrangeSeries() {
      const id = 'pianoseries';
      // Google's own order, its own shapes: a cancelled instance keeps its times, a moved
      // one keeps `originalStartTime`, and an item with neither time is dropped.
      routes.set(
        `GET ${events}/${id}/instances`,
        jsonResponse(200, {
          items: [
            {
              id: `${id}_20261209T210000Z`,
              status: 'confirmed',
              start: { dateTime: '2026-12-09T16:00:00-05:00', timeZone: ZONE },
              end: { dateTime: '2026-12-09T17:00:00-05:00', timeZone: ZONE },
              originalStartTime: { dateTime: '2026-12-09T16:00:00-05:00', timeZone: ZONE },
            },
            {
              id: `${id}_20261216T210000Z`,
              status: 'cancelled',
              start: { dateTime: '2026-12-16T16:00:00-05:00', timeZone: ZONE },
              end: { dateTime: '2026-12-16T17:00:00-05:00', timeZone: ZONE },
              originalStartTime: { dateTime: '2026-12-16T16:00:00-05:00', timeZone: ZONE },
            },
            { id: `${id}_broken`, status: 'confirmed' },
            {
              id: `${id}_20261223T210000Z`,
              status: 'confirmed',
              start: { dateTime: '2026-12-24T16:00:00-05:00', timeZone: ZONE },
              end: { dateTime: '2026-12-24T17:00:00-05:00', timeZone: ZONE },
              originalStartTime: { dateTime: '2026-12-23T16:00:00-05:00', timeZone: ZONE },
            },
          ],
        })
      );
      return id;
    },
    async arrangeGoneEvent() {
      const id = 'goneevent';
      routes.set(`PATCH ${events}/${id}`, googleErrorResponse(404, 'notFound', 'Not Found'));
      return id;
    },
  };
};

function fakeHarnessOver(fake: FakeDeviceProvider): ProviderHarness {
  const client = fake.client;
  const calendarId = DEVICE_DEFAULT_CALENDAR_ID;
  return {
    client,
    calendarId,
    reads: () => fake.reads.length,
    async arrangeSeries() {
      const id = await client.createEvent(CONN, calendarId, 'activity-piano', SERIES);
      await client.cancelOccurrence(CONN, calendarId, fake.occurrenceHandle(id, '2026-12-16'));
      await client.updateOccurrence(
        CONN,
        calendarId,
        fake.occurrenceHandle(id, '2026-12-23'),
        MOVED
      );
      fake.reads.length = 0;
      return id;
    },
    async arrangeGoneEvent() {
      const id = await client.createEvent(CONN, calendarId, 'activity-gone', SINGLE);
      await client.deleteEvent(CONN, calendarId, id);
      return id;
    },
  };
}

const fakeHarness: HarnessFactory = async () => fakeHarnessOver(createFakeDeviceProvider());

/** A viewed calendar the family added (so a refusal is pair-specific, not "none added"). */
async function seedViewedPair(provider: string, calendarId: string) {
  const account = await createCalendarViewAccount({
    provider: provider as never,
    accountEmail: 'viewer@example.com',
    refreshToken: '',
    grantedScopes: [],
  });
  await createViewedCalendar({
    viewAccountId: account.id,
    calendarId,
    name: 'Shared',
    accessRole: 'reader',
    detailLevel: 'details',
    color: NEUTRAL_MEMBER_COLOR,
    inBriefing: false,
    inWidgets: false,
  });
  return account;
}

// ── The stateless contract (every provider) ─────────────────────────────────

function statelessContract(name: string, provider: string, factory: HarnessFactory): void {
  describe(`calendar provider contract (stateless): ${name}`, () => {
    let h: ProviderHarness;

    beforeEach(async () => {
      await installInlineBackend();
      h = await factory();
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('view-read guard: an unadded pair is refused as `invalid` before any read', async () => {
      const account = await seedViewedPair(provider, 'added@group.example.com');
      const before = h.reads();

      // The calendar was added through another account, and the account's own added
      // calendar is not this one: both refused, the same way.
      for (const [credentialId, calendarId] of [
        ['some-other-account', 'added@group.example.com'],
        [account.id, h.calendarId],
      ] as const) {
        const read = h.client.listEventsForView(credentialId, calendarId, ...WINDOW);
        await expect(read).rejects.toBeInstanceOf(CalendarApiError);
        await expect(read).rejects.toMatchObject({ kind: 'invalid' });
      }
      expect(h.reads()).toBe(before);
    });

    it('listOccurrences: ascending by original occurrence, cancelled included and flagged', async () => {
      const eventId = await h.arrangeSeries();

      const occurrences = await h.client.listOccurrences(
        CONN,
        h.calendarId,
        eventId,
        ...WINDOW,
        ZONE
      );

      expect(
        occurrences.map((o) => ({
          occurrenceYmd: o.occurrenceYmd,
          cancelled: o.cancelled,
          startMs: Date.parse(o.start!.dateTime!),
        }))
      ).toEqual(EXPECTED_OCCURRENCES);
      // Opaque, distinct handles; the moved occurrence keeps its ORIGINAL slot date.
      const ids = occurrences.map((o) => o.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(typeof id).toBe('string');
    });

    it('updateEvent on an event that is gone throws `not_found`', async () => {
      const gone = await h.arrangeGoneEvent();
      const update = h.client.updateEvent(CONN, h.calendarId, gone, SINGLE);
      await expect(update).rejects.toBeInstanceOf(CalendarApiError);
      await expect(update).rejects.toMatchObject({ kind: 'not_found' });
    });
  });
}

statelessContract('Google client (fetch faked)', 'google', googleHarness);
statelessContract('fake device provider', TEST_DEVICE_PROVIDER_ID, fakeHarness);

// ── The stateful contract (the fake device provider) ────────────────────────

describe('calendar provider contract (stateful): fake device provider', () => {
  let fake: FakeDeviceProvider;
  let client: CalendarClient;
  const CAL = DEVICE_DEFAULT_CALENDAR_ID;

  beforeEach(async () => {
    await installInlineBackend();
    fake = createFakeDeviceProvider();
    client = fake.client;
  });

  describe('createEvent idempotency', () => {
    it('two calls for one activity leave ONE event and return the same id', async () => {
      const first = await client.createEvent(CONN, CAL, 'activity-1', SINGLE);
      const second = await client.createEvent(CONN, CAL, 'activity-1', {
        ...SINGLE,
        summary: 'Swim lesson (lane 3)',
      });

      expect(second).toBe(first);
      expect(fake.events(CAL)).toHaveLength(1);
      // The repeat call is not a no-op: the event carries the latest body.
      expect(fake.event(first)!.body.summary).toBe('Swim lesson (lane 3)');
    });

    it('two concurrent calls (a second device) still leave one event', async () => {
      const [a, b] = await Promise.all([
        client.createEvent(CONN, CAL, 'activity-1', SINGLE),
        client.createEvent('another-connection', CAL, 'activity-1', SINGLE),
      ]);
      expect(a).toBe(b);
      expect(fake.events(CAL)).toHaveLength(1);
    });

    it('is per (calendar, activity): the same activity on another calendar is another event', async () => {
      fake.addCalendar('device-calendar-school', 'School');
      const here = await client.createEvent(CONN, CAL, 'activity-1', SINGLE);
      const there = await client.createEvent(CONN, 'device-calendar-school', 'activity-1', SINGLE);
      expect(there).not.toBe(here);
      expect(fake.events()).toHaveLength(2);
    });

    it('assigns its OWN ids, never one derived from the activity', async () => {
      const id = await client.createEvent(CONN, CAL, 'activity-1', SINGLE);
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      expect(id).not.toMatch(/^b[0-9a-v]{32}$/);
      expect(fake.event(id)!.activityId).toBe('activity-1');
    });

    it('after deleteEvent, createEvent for the same activity creates a NEW event and returns its id', async () => {
      const first = await client.createEvent(CONN, CAL, 'activity-1', SINGLE);
      await client.deleteEvent(CONN, CAL, first);

      const second = await client.createEvent(CONN, CAL, 'activity-1', SINGLE);

      expect(second).not.toBe(first);
      expect(await client.eventExists(CONN, CAL, second)).toBe(true);
      expect(await client.eventExists(CONN, CAL, first)).toBe(false);
      expect(fake.events(CAL).map((e) => e.id)).toEqual([second]);
    });

    it('after a remote removal (the phone calendar app), createEvent creates a NEW event', async () => {
      const first = await client.createEvent(CONN, CAL, 'activity-1', SINGLE);
      fake.removeRemotely(first);

      const second = await client.createEvent(CONN, CAL, 'activity-1', SINGLE);

      expect(second).not.toBe(first);
      expect(fake.events(CAL).map((e) => e.id)).toEqual([second]);
    });
  });

  describe('events', () => {
    it('updateEvent replaces the content; deleting it makes the next update `not_found`', async () => {
      const id = await client.createEvent(CONN, CAL, 'activity-1', SINGLE);
      await client.updateEvent(CONN, CAL, id, { ...SINGLE, summary: 'Swim (moved pool)' });
      expect(fake.event(id)!.body.summary).toBe('Swim (moved pool)');

      await client.deleteEvent(CONN, CAL, id);
      await expect(client.updateEvent(CONN, CAL, id, SINGLE)).rejects.toMatchObject({
        kind: 'not_found',
      });
    });

    it('deleteEvent is idempotent: a missing event resolves silently', async () => {
      const id = await client.createEvent(CONN, CAL, 'activity-1', SINGLE);
      await client.deleteEvent(CONN, CAL, id);
      await expect(client.deleteEvent(CONN, CAL, id)).resolves.toBeUndefined();
      await expect(client.deleteEvent(CONN, CAL, 'never-existed')).resolves.toBeUndefined();
    });

    it('eventExists: true while it is there, false once removed in the calendar app', async () => {
      const id = await client.createEvent(CONN, CAL, 'activity-1', SINGLE);
      expect(await client.eventExists(CONN, CAL, id)).toBe(true);
      expect(await client.eventExists(CONN, 'device-calendar-other', id)).toBe(false);
      fake.removeRemotely(id);
      expect(await client.eventExists(CONN, CAL, id)).toBe(false);
    });

    it('one recurrence rule per event: two RRULE lines (or an EXDATE) are refused as `invalid`', async () => {
      const twoRules = {
        ...SERIES,
        recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE', 'RRULE:FREQ=WEEKLY;BYDAY=FR'],
      };
      await expect(client.createEvent(CONN, CAL, 'activity-1', twoRules)).rejects.toMatchObject({
        kind: 'invalid',
      });
      const withExdate = {
        ...SERIES,
        recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE', 'EXDATE;TZID=America/New_York:20261216T160000'],
      };
      await expect(client.createEvent(CONN, CAL, 'activity-1', withExdate)).rejects.toMatchObject({
        kind: 'invalid',
      });
      expect(fake.events()).toEqual([]);

      const id = await client.createEvent(CONN, CAL, 'activity-1', SERIES);
      await expect(client.updateEvent(CONN, CAL, id, twoRules)).rejects.toMatchObject({
        kind: 'invalid',
      });
      expect(fake.event(id)!.body.recurrence).toEqual(SERIES.recurrence);
    });
  });

  describe('occurrences', () => {
    it('listOccurrences reports each occurrence on its original date in the asked zone', async () => {
      // 21:00 New York on Wednesdays is already Thursday in Singapore.
      const id = await client.createEvent(CONN, CAL, 'activity-1', {
        ...SERIES,
        start: { dateTime: '2026-12-09T21:00:00', timeZone: ZONE },
        end: { dateTime: '2026-12-09T22:00:00', timeZone: ZONE },
      });
      const inNewYork = await client.listOccurrences(CONN, CAL, id, ...WINDOW, ZONE);
      const inSingapore = await client.listOccurrences(CONN, CAL, id, ...WINDOW, 'Asia/Singapore');
      expect(inNewYork.map((o) => o.occurrenceYmd)).toEqual([
        '2026-12-09',
        '2026-12-16',
        '2026-12-23',
      ]);
      expect(inSingapore.map((o) => o.occurrenceYmd)).toEqual([
        '2026-12-10',
        '2026-12-17',
        '2026-12-24',
      ]);
      // The handle is the same whichever zone the read was asked in.
      expect(inSingapore.map((o) => o.id)).toEqual(inNewYork.map((o) => o.id));
    });

    it('listOccurrences on an event that is not on the calendar throws `not_found`', async () => {
      await expect(
        client.listOccurrences(CONN, CAL, 'never-existed', ...WINDOW, ZONE)
      ).rejects.toMatchObject({ kind: 'not_found' });
    });

    it('update, cancel and restore one occurrence by its handle', async () => {
      const id = await client.createEvent(CONN, CAL, 'activity-1', SERIES);
      const [first, second] = await client.listOccurrences(CONN, CAL, id, ...WINDOW, ZONE);

      await client.updateOccurrence(CONN, CAL, first!.id, {
        ...MOVED,
        start: { dateTime: '2026-12-10T16:00:00', timeZone: ZONE },
        end: { dateTime: '2026-12-10T17:00:00', timeZone: ZONE },
      });
      await client.cancelOccurrence(CONN, CAL, second!.id);

      let now = await client.listOccurrences(CONN, CAL, id, ...WINDOW, ZONE);
      expect(now[0]).toMatchObject({
        id: first!.id,
        occurrenceYmd: '2026-12-09',
        cancelled: false,
      });
      expect(Date.parse(now[0]!.start!.dateTime!)).toBe(Date.parse('2026-12-10T21:00:00Z'));
      expect(now[1]).toMatchObject({
        id: second!.id,
        occurrenceYmd: '2026-12-16',
        cancelled: true,
      });
      // The rest of the series is untouched; the master keeps its rule.
      expect(fake.event(id)!.body.recurrence).toEqual(SERIES.recurrence);

      // Restore: the cancelled occurrence is back, at the master's generated time.
      const { recurrence: _rule, ...masterOccurrence } = {
        ...SERIES,
        start: { dateTime: '2026-12-16T16:00:00', timeZone: ZONE },
        end: { dateTime: '2026-12-16T17:00:00', timeZone: ZONE },
      };
      await client.restoreOccurrence(CONN, CAL, second!.id, masterOccurrence);
      now = await client.listOccurrences(CONN, CAL, id, ...WINDOW, ZONE);
      expect(now[1]).toMatchObject({ occurrenceYmd: '2026-12-16', cancelled: false });
      expect(Date.parse(now[1]!.start!.dateTime!)).toBe(Date.parse('2026-12-16T21:00:00Z'));
    });

    it('a handle that is not a slot of the series, or of a gone event, is `not_found`', async () => {
      const id = await client.createEvent(CONN, CAL, 'activity-1', SERIES);
      const notASlot = fake.occurrenceHandle(id, '2026-12-17'); // a Thursday
      await expect(client.cancelOccurrence(CONN, CAL, notASlot)).rejects.toMatchObject({
        kind: 'not_found',
      });
      const handle = fake.occurrenceHandle(id, '2026-12-16');
      await client.deleteEvent(CONN, CAL, id);
      await expect(client.cancelOccurrence(CONN, CAL, handle)).rejects.toMatchObject({
        kind: 'not_found',
      });
    });

    it("changing the series' rule kills the handles of occurrences that are no longer slots", async () => {
      const id = await client.createEvent(CONN, CAL, 'activity-1', SERIES);
      const wednesday = fake.occurrenceHandle(id, '2026-12-16');
      await client.cancelOccurrence(CONN, CAL, wednesday);

      await client.updateEvent(CONN, CAL, id, {
        ...SERIES,
        start: { dateTime: '2026-12-10T16:00:00', timeZone: ZONE },
        end: { dateTime: '2026-12-10T17:00:00', timeZone: ZONE },
        recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=TH'],
      });

      await expect(client.updateOccurrence(CONN, CAL, wednesday, MOVED)).rejects.toMatchObject({
        kind: 'not_found',
      });
      expect(fake.event(id)!.removedYmds).toEqual([]);
    });
  });

  describe('reads', () => {
    it('listEventsForView reads an added pair: occurrences expanded, cancelled excluded', async () => {
      const account = await seedViewedPair(TEST_DEVICE_PROVIDER_ID, CAL);
      const id = await client.createEvent(CONN, CAL, 'activity-1', SERIES);
      await client.cancelOccurrence(CONN, CAL, fake.occurrenceHandle(id, '2026-12-16'));

      const read = await client.listEventsForView(account.id, CAL, ...WINDOW);

      expect(read.truncated).toBe(false);
      expect(read.events.map((e) => ({ id: e.id, seriesId: e.seriesId }))).toEqual([
        { id: fake.occurrenceHandle(id, '2026-12-09'), seriesId: id },
        { id: fake.occurrenceHandle(id, '2026-12-23'), seriesId: id },
      ]);
      expect(read.events[0]).toMatchObject({
        summary: 'Piano',
        location: 'Music school, room 4',
        transparent: false,
        privacy: 'default',
      });
    });

    it('listEventsForImport returns a series as one master, plus its changed occurrences', async () => {
      const id = await client.createEvent(CONN, CAL, 'activity-1', SERIES);
      await client.cancelOccurrence(CONN, CAL, fake.occurrenceHandle(id, '2026-12-16'));

      const { events } = await client.listEventsForImport(CONN, CAL, ...WINDOW);

      expect(events.map((e) => ({ id: e.id, status: e.status, seriesId: e.seriesId }))).toEqual([
        { id, status: 'confirmed', seriesId: undefined },
        { id: fake.occurrenceHandle(id, '2026-12-16'), status: 'cancelled', seriesId: id },
      ]);
      expect(events[0]).toMatchObject({
        summary: 'Piano',
        recurrence: SERIES.recurrence,
        isOrganizer: true,
      });
      // The calendar file import's read asks for no deleted items.
      const fileRead = await client.listEventsForImport(CONN, CAL, ...WINDOW, {
        allEventTypes: true,
      });
      expect(fileRead.events.map((e) => e.id)).toEqual([id]);
    });

    it('listEventTimes: times only, occurrences expanded, cancelled excluded', async () => {
      const id = await client.createEvent(CONN, CAL, 'activity-1', SERIES);
      await client.cancelOccurrence(CONN, CAL, fake.occurrenceHandle(id, '2026-12-16'));
      const times = await client.listEventTimes(CONN, CAL, ...WINDOW);
      expect(times).toEqual([
        {
          id: fake.occurrenceHandle(id, '2026-12-09'),
          seriesId: id,
          startMs: Date.parse('2026-12-09T21:00:00Z'),
          endMs: Date.parse('2026-12-09T22:00:00Z'),
          transparent: false,
        },
        {
          id: fake.occurrenceHandle(id, '2026-12-23'),
          seriesId: id,
          startMs: Date.parse('2026-12-23T21:00:00Z'),
          endMs: Date.parse('2026-12-23T22:00:00Z'),
          transparent: false,
        },
      ]);
    });

    it('listCalendars lists the device calendars', async () => {
      fake.addCalendar('device-calendar-school', 'School', { accessRole: 'reader' });
      expect(await client.listCalendars(CONN)).toEqual([
        { id: CAL, summary: 'Calendar', primary: true, accessRole: 'owner' },
        { id: 'device-calendar-school', summary: 'School', primary: false, accessRole: 'reader' },
      ]);
    });
  });

  describe('a device-bound provider module', () => {
    it('has no sign-in and no own-event ids, and releasing a credential does nothing', () => {
      expect(fake.module.id).toBe(TEST_DEVICE_PROVIDER_ID);
      expect(fake.module.auth).toBeUndefined();
      expect(fake.module.ownEventIds).toBeUndefined();
      expect(fake.module.canListCalendars([])).toBe(true);
      expect(client.hasPermanentAuthFailure('anything', '')).toBe(false);
      expect(() => client.invalidateConnection('anything')).not.toThrow();
      expect(() =>
        fake.module.releaseCredential({
          refreshToken: undefined,
          accountEmail: null,
          trigger: 'disconnect',
        })
      ).not.toThrow();
      expect(fake.module.client()).toBe(client);
    });
  });
});
