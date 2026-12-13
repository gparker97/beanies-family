/* eslint-disable no-secrets/no-secrets -- recorded Google request URLs (encoded field masks and queries) and invented event ids are high-entropy by nature; every value here is a made-up fixture, not a secret */
/**
 * GOLDEN: the exact Google Calendar HTTP traffic of every calendar capability, pinned
 * on the code as it stood BEFORE the calendar provider layer (#157, plan
 * 2026-12-04-calendar-provider-layer.md, work package 1).
 *
 * The real stores (sync, one-time import, view-only, clash, file import) run over the
 * REAL Google client, and only `fetch` and the token provider are faked
 * (`googleFetchFake.ts`). Every request is recorded as `{ method, url, body }`: the URL
 * in full and the body as the RAW string, so a change of key order fails here. Each
 * scenario also pins the store-visible result (persisted links, connections and view
 * records, import candidates, view events, clashes) in app types the refactor keeps.
 *
 * After the refactor the ONLY allowed diff in this file is import specifiers. A
 * snapshot that changes is a behaviour change on the wire or in the result: fix the
 * code, never the snapshot.
 *
 * Determinism: the clock is frozen, the device zone and the family home zone are
 * pinned (deliberately different, so a mix-up of the two shows), member names are
 * fixed, ids are replaced by named placeholders, and every push scenario keeps one
 * activity in flight (the view read, which has two calendars in flight, is sorted by
 * URL). Fake responses are realistic Google payloads, error bodies included.
 */
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';

// The DEVICE zone, set before anything reads a Date. Restored in `afterAll`.
const previousTz = vi.hoisted(() => {
  const prev = process.env.TZ;
  process.env.TZ = 'Asia/Singapore';
  return prev;
});

// Telemetry and the error reporter would otherwise queue network sends of their own.
vi.mock('@/services/telemetry', () => ({ logEvent: vi.fn() }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
// The view store's poller would read on its own schedule; reads here are explicit.
vi.mock('@/composables/usePollWhileVisible', () => ({
  usePollWhileVisible: () => ({ stop: () => {} }),
}));

import { setActivePinia, createPinia } from 'pinia';
import { installInlineBackend } from '@/services/automerge/worker/__tests__/inlineHarness';
import {
  createActivity,
  deleteActivity,
  updateActivity,
} from '@/services/automerge/repositories/activityRepository';
import {
  createCalendarConnection,
  createCalendarEventLink,
  getAllCalendarConnections,
  getAllCalendarEventLinks,
} from '@/services/automerge/repositories/calendarRepository';
import {
  createCalendarViewAccount,
  createViewedCalendar,
  getAllCalendarViewAccounts,
  getAllViewedCalendars,
} from '@/services/automerge/repositories/calendarViewRepository';
import { saveSettings } from '@/services/automerge/repositories/settingsRepository';
import { setGoogleAccountEmail } from '@/services/google/googleAuth';
import { createGoogleCalendarClient } from '@/services/calendar/providers/google/googleCalendarClient';
import {
  googleErrorResponse,
  jsonResponse,
  makeTokenProvider,
  recordingFetch,
  type RecordedRequest,
} from '@/services/calendar/__tests__/googleFetchFake';
import { useCalendarSyncStore, setCalendarClientForTesting } from '@/stores/calendarSyncStore';
import { useCalendarImportStore } from '@/stores/calendarImportStore';
import { useCalendarViewStore } from '@/stores/calendarViewStore';
import { useCalendarClashStore } from '@/stores/calendarClashStore';
import { useCalendarFileImportStore } from '@/stores/calendarFileImportStore';
import { useFamilyStore } from '@/stores/familyStore';
import { useFamilyContextStore } from '@/stores/familyContextStore';
import type {
  CalendarConnection,
  CreateFamilyActivityInput,
  Family,
  FamilyActivity,
  FamilyMember,
} from '@/types/models';

// ── Fixed world ──────────────────────────────────────────────────────────────

/** Monday 2026-12-07, 10:00 in Singapore (the device), 21:00 Sunday in New York (home). */
const NOW = new Date('2026-12-07T02:00:00.000Z');
const HOME_ZONE = 'America/New_York';
const API = 'https://www.googleapis.com/calendar/v3';
const OWNED = 'https://www.googleapis.com/auth/calendar.events.owned';
const LIST = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
const READONLY = 'https://www.googleapis.com/auth/calendar.events.readonly';
const MEMBERS = [
  { id: 'member-ada', name: 'Ada' },
  { id: 'member-ben', name: 'Ben' },
] as unknown as FamilyMember[];
const FLAGS = ['googleCalendarSync', 'viewOnlyCalendars', 'calendarClashNudge', 'placeSuggestions'];

// ── Id placeholders ──────────────────────────────────────────────────────────

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
let placeholders = new Map<string, string>();
let unnamedIds = 0;

/** Show `id` as `<label>`, and its hyphen-free form (inside derived event ids) as `<label-hex>`. */
function nameId(id: string, label: string): void {
  placeholders.set(id, `<${label}>`);
  placeholders.set(id.replace(/-/g, ''), `<${label}-hex>`);
}

function normText(text: string): string {
  let out = text;
  for (const [raw, shown] of [...placeholders].sort((a, b) => b[0].length - a[0].length)) {
    out = out.split(raw).join(shown);
  }
  // Any id nobody named (the device id, a derived file-import id), in order of first sight.
  return out.replace(UUID, (raw) => {
    if (!placeholders.has(raw)) placeholders.set(raw, `<uuid-${(unnamedIds += 1)}>`);
    return placeholders.get(raw)!;
  });
}

function norm<T>(value: T): T {
  return JSON.parse(normText(JSON.stringify(value))) as T;
}

/** The Google event id beanies derives for an activity (the wire format being pinned). */
function eventIdOf(activity: { id: string }): string {
  return `b${activity.id.toLowerCase().replace(/[^0-9a-v]/g, '')}`;
}

// ── The wire ─────────────────────────────────────────────────────────────────

interface Rule {
  method: string;
  path: string;
  reply: Response;
  times: number;
}
let rules: Rule[] = [];
let unmatched: RecordedRequest[] = [];
let wire: ReturnType<typeof recordingFetch>;

/** Answer the next `times` requests for `method path` (path without the API base or query). */
function on(method: string, path: string, reply: Response, times = 1): void {
  rules.push({ method, path, reply, times });
}

function respond(request: RecordedRequest): Response {
  const rest = request.url.startsWith(API) ? request.url.slice(API.length) : request.url;
  const path = rest.split('?')[0];
  const rule = rules.find((r) => r.times > 0 && r.method === request.method && r.path === path);
  if (!rule) {
    unmatched.push(request);
    // 418 classifies as `unknown` (never retried), so a missing rule fails fast.
    return jsonResponse(418, {});
  }
  rule.times -= 1;
  return rule.reply;
}

/** The requests since the last call, with ids replaced, then forgotten. */
function takeRequests(): RecordedRequest[] {
  return norm(wire.requests.splice(0));
}

/** As `takeRequests`, stable-sorted by URL (per-URL order kept) for reads that run pooled. */
function takeRequestsByUrl(): RecordedRequest[] {
  return takeRequests().sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));
}

const calPath = (calendarId: string) => `/calendars/${encodeURIComponent(calendarId)}`;
const eventPath = (calendarId: string, eventId: string) =>
  `${calPath(calendarId)}/events/${encodeURIComponent(eventId)}`;

/**
 * The stray sweep's one list read of the destination calendar (plan 2026-12-13), which
 * opens every "Sync now" pass of a family that has an activity. Answered as a calendar
 * with nothing on it, so the sweep finds nothing and the pass after it is unchanged.
 */
function onStraySweep(calendarId = 'primary'): void {
  on('GET', `${calPath(calendarId)}/events`, ok({ items: [] }));
}

const ok = (body: unknown = {}) => jsonResponse(200, body);
const noContent = () => jsonResponse(204, {});
const notFound = () => googleErrorResponse(404, 'notFound', 'Not Found');
const duplicate = () =>
  googleErrorResponse(409, 'duplicate', 'The requested identifier already exists.');
const invalid = (message: string) => googleErrorResponse(400, 'invalid', message);

/** What Google answers to an insert, patch or get of one of beanies' events. */
function eventResource(id: string, status = 'confirmed') {
  return {
    kind: 'calendar#event',
    etag: '"3529999999999999"',
    id,
    status,
    htmlLink: `https://www.google.com/calendar/event?eid=${id}`,
    created: '2026-12-01T10:00:00.000Z',
    updated: '2026-12-07T02:00:00.000Z',
  };
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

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

async function seedActivity(
  label: string,
  overrides: Partial<CreateFamilyActivityInput> = {}
): Promise<FamilyActivity> {
  const created = await createActivity(activity(overrides));
  nameId(created.id, label);
  return created;
}

async function seedConnection(
  overrides: Partial<CalendarConnection> = {}
): Promise<CalendarConnection> {
  const connection = await createCalendarConnection({
    provider: 'google',
    accountEmail: 'ada@example.com',
    destinationCalendarId: 'primary',
    refreshToken: 'refresh-ada-sync',
    grantedScopes: [OWNED],
    status: 'ok',
    ...overrides,
  });
  nameId(connection.id, 'conn');
  return connection;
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
  dropoffMemberId: 'member-ada',
} as Partial<CreateFamilyActivityInput>;
/** The Piano occurrence the scenarios except. */
const OCC = '2026-12-16';

/** Google's instance of the piano series on {@link OCC} (16:00 New York = 21:00Z). */
function pianoInstance(master: FamilyActivity, status = 'confirmed') {
  const id = `${eventIdOf(master)}_20261216T210000Z`;
  return {
    kind: 'calendar#event',
    id,
    status,
    start: { dateTime: '2026-12-16T16:00:00-05:00', timeZone: HOME_ZONE },
    end: { dateTime: '2026-12-16T17:00:00-05:00', timeZone: HOME_ZONE },
    recurringEventId: eventIdOf(master),
    originalStartTime: { dateTime: '2026-12-16T16:00:00-05:00', timeZone: HOME_ZONE },
  };
}

/** The piano series, pushed: one POST for the master. */
async function pushedPiano(): Promise<FamilyActivity> {
  const master = await seedActivity('piano', PIANO);
  on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(master))));
  onStraySweep();
  await useCalendarSyncStore().syncNow();
  return master;
}

/** The piano series with its moved {@link OCC} pushed as an instance exception. */
async function pushedPianoWithMovedOccurrence() {
  const master = await pushedPiano();
  const child = await seedActivity('piano-moved', {
    ...PIANO,
    title: 'Piano (moved)',
    recurrence: 'none',
    daysOfWeek: undefined,
    parentActivityId: master.id,
    originalOccurrenceDate: OCC,
    date: '2026-12-17',
    startTime: '17:30',
    endTime: '18:30',
  });
  const instance = pianoInstance(master);
  on('GET', eventPath('primary', eventIdOf(master)), ok(eventResource(eventIdOf(master))));
  on('GET', `${eventPath('primary', eventIdOf(master))}/instances`, ok({ items: [instance] }));
  on('PATCH', eventPath('primary', instance.id), ok(instance));
  onStraySweep();
  await useCalendarSyncStore().syncNow();
  return { master, child, instance };
}

async function persisted() {
  const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const [connections, links] = await Promise.all([
    getAllCalendarConnections(),
    getAllCalendarEventLinks(),
  ]);
  return { connections: norm(connections).sort(byId), links: norm(links).sort(byId) };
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
  placeholders = new Map();
  unnamedIds = 0;
  rules = [];
  unmatched = [];
  wire = recordingFetch(respond);
  wire.install();
  setCalendarClientForTesting(createGoogleCalendarClient(makeTokenProvider().provider));
});

afterEach(() => {
  // Every request a scenario made had a scripted answer, and every scripted answer was asked for.
  expect(norm(unmatched)).toEqual([]);
  expect(rules.filter((r) => r.times > 0).map((r) => `${r.method} ${normText(r.path)}`)).toEqual(
    []
  );
  setGoogleAccountEmail(null);
  useCalendarViewStore().stop();
  useCalendarSyncStore().stop();
  setCalendarClientForTesting(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

afterAll(() => {
  if (previousTz === undefined) delete process.env.TZ;
  else process.env.TZ = previousTz;
});

// ── Push ─────────────────────────────────────────────────────────────────────

describe('golden wire: push', () => {
  it('create: one timed one-off is inserted under its derived id', async () => {
    await seedConnection();
    const swim = await seedActivity('swim', {
      assigneeIds: ['member-ada', 'member-ben'],
      pickupMemberId: 'member-ben',
      location: 'Community pool, lane 3',
      notes: 'Bring goggles',
      instructorName: 'Coach Kim',
    });
    on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(swim))));

    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "body": "{"id":"b<swim-hex>","summary":"Swim lesson","description":"Who's going: Ada, Ben\\nPick-up: Ben\\nInstructor: Coach Kim\\n\\nBring goggles\\n\\nSynced from beanies.family\\nhttp://localhost:3000/activities?activity=<swim>","start":{"dateTime":"2026-12-10T15:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-10T16:00:00","timeZone":"America/New_York"},"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed","location":"Community pool, lane 3"}",
          "method": "POST",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<swim>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<swim-hex>",
            "id": "<conn>:<swim>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "63daaa95",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('update: a changed activity patches its event', async () => {
    await seedConnection();
    const swim = await seedActivity('swim');
    on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(swim))));
    onStraySweep();
    await useCalendarSyncStore().syncNow();
    takeRequests();

    await updateActivity(swim.id, { title: 'Swim lesson (pool B)', startTime: '15:30' });
    on('PATCH', eventPath('primary', eventIdOf(swim)), ok(eventResource(eventIdOf(swim))));
    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "body": "{"summary":"Swim lesson (pool B)","description":"Synced from beanies.family\\nhttp://localhost:3000/activities?activity=<swim>","start":{"dateTime":"2026-12-10T15:30:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-10T16:00:00","timeZone":"America/New_York"},"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "PATCH",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<swim-hex>",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<swim>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<swim-hex>",
            "id": "<conn>:<swim>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "b743f837",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('delete: a deleted activity deletes its event and its link', async () => {
    await seedConnection();
    const swim = await seedActivity('swim');
    on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(swim))));
    onStraySweep();
    await useCalendarSyncStore().syncNow();
    takeRequests();

    await deleteActivity(swim.id);
    on('DELETE', eventPath('primary', eventIdOf(swim)), noContent());
    // No activity is left, so there is nothing to sweep for and no list read.
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "DELETE",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<swim-hex>",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [],
      }
    `);
  });

  it('all-day: a multi-day all-day activity is inserted with an exclusive end date', async () => {
    await seedConnection();
    const camp = await seedActivity('camp', {
      title: 'Winter camp',
      date: '2026-12-21',
      endDate: '2026-12-23',
      isAllDay: true,
      startTime: undefined,
      endTime: undefined,
      category: 'other_activity',
    });
    on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(camp))));

    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "body": "{"id":"b<camp-hex>","summary":"Winter camp","description":"Synced from beanies.family\\nhttp://localhost:3000/activities?activity=<camp>","start":{"date":"2026-12-21"},"end":{"date":"2026-12-24"},"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "POST",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<camp>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<camp-hex>",
            "id": "<conn>:<camp>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "5b008eaf",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('overnight: an end before the start rolls the end to the next day', async () => {
    await seedConnection();
    const sleepover = await seedActivity('sleepover', {
      title: 'Sleepover',
      date: '2026-12-11',
      startTime: '19:00',
      endTime: '09:00',
      category: 'other_activity',
    });
    on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(sleepover))));

    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "body": "{"id":"b<sleepover-hex>","summary":"Sleepover","description":"Synced from beanies.family\\nhttp://localhost:3000/activities?activity=<sleepover>","start":{"dateTime":"2026-12-11T19:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-12T09:00:00","timeZone":"America/New_York"},"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "POST",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<sleepover>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<sleepover-hex>",
            "id": "<conn>:<sleepover>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "220cae01",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('weekly: a two-day weekly series with an end date carries its RRULE', async () => {
    await seedConnection();
    const run = await seedActivity('run', {
      title: 'Running club',
      date: '2026-12-07',
      startTime: '07:30',
      endTime: '08:15',
      recurrence: 'weekly',
      daysOfWeek: [1, 3],
      recurrenceEndDate: '2027-02-24',
    });
    on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(run))));

    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "body": "{"id":"b<run-hex>","summary":"Running club","description":"Synced from beanies.family\\nhttp://localhost:3000/activities?activity=<run>","start":{"dateTime":"2026-12-07T07:30:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-07T08:15:00","timeZone":"America/New_York"},"recurrence":["RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20270224T235959Z"],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "POST",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<run>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<run-hex>",
            "id": "<conn>:<run>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "325448b4",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('monthly rule: a clamped day-of-month rule with a count', async () => {
    await seedConnection();
    const rent = await seedActivity('allowance', {
      title: 'Allowance day',
      date: '2026-12-30',
      startTime: '18:00',
      endTime: '18:15',
      recurrence: 'monthly',
      category: 'other_activity',
      rule: {
        unit: 'month',
        interval: 1,
        monthlyAnchor: 'date',
        monthlyDay: 30,
        end: { kind: 'afterCount', count: 6 },
      },
    });
    on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(rent))));

    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "body": "{"id":"b<allowance-hex>","summary":"Allowance day","description":"Synced from beanies.family\\nhttp://localhost:3000/activities?activity=<allowance>","start":{"dateTime":"2026-12-30T18:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-30T18:15:00","timeZone":"America/New_York"},"recurrence":["RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1;COUNT=6"],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "POST",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<allowance>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<allowance-hex>",
            "id": "<conn>:<allowance>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "ed0e3354",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('override modify: discovers the instance once and patches it with an instance body', async () => {
    await seedConnection();
    const master = await pushedPiano();
    takeRequests();
    const child = await seedActivity('piano-moved', {
      ...PIANO,
      title: 'Piano (moved)',
      recurrence: 'none',
      daysOfWeek: undefined,
      parentActivityId: master.id,
      originalOccurrenceDate: OCC,
      date: '2026-12-17',
      startTime: '17:30',
      endTime: '18:30',
    });
    const instance = pianoInstance(master);
    on('GET', eventPath('primary', eventIdOf(master)), ok(eventResource(eventIdOf(master))));
    on('GET', `${eventPath('primary', eventIdOf(master))}/instances`, ok({ items: [instance] }));
    on('PATCH', eventPath('primary', instance.id), ok(instance));

    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(child.parentActivityId).toBe(master.id);
    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>/instances?timeMin=2026-12-15T00%3A00%3A00Z&timeMax=2026-12-18T00%3A00%3A00Z&timeZone=America%2FNew_York&showDeleted=true&maxResults=250&fields=nextPageToken%2Citems%28id%2Cstatus%2Cstart%2Cend%2CoriginalStartTime%29",
        },
        {
          "body": "{"summary":"Piano (moved)","description":"Who's going: Ben\\nDrop-off: Ada\\n\\nSynced from beanies.family\\nhttp://localhost:3000/activities?activity=<piano-moved>","start":{"dateTime":"2026-12-17T17:30:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-17T18:30:00","timeZone":"America/New_York"},"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "PATCH",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>_20261216T210000Z",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<piano-moved>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "exceptionOf": "<piano>",
            "exceptionOriginalYmd": "2026-12-16",
            "googleEventId": "b<piano-hex>_20261216T210000Z",
            "id": "<conn>:<piano-moved>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "c3977a8b|2026-12-16|modify",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
          {
            "activityId": "<piano>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<piano-hex>",
            "id": "<conn>:<piano>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "d4e89344",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('skip: a cancelled single occurrence patches the instance to cancelled', async () => {
    await seedConnection();
    const master = await pushedPiano();
    takeRequests();
    await seedActivity('piano-skipped', {
      ...PIANO,
      recurrence: 'none',
      daysOfWeek: undefined,
      parentActivityId: master.id,
      date: OCC,
      isActive: false,
    });
    const instance = pianoInstance(master);
    on('GET', eventPath('primary', eventIdOf(master)), ok(eventResource(eventIdOf(master))));
    on('GET', `${eventPath('primary', eventIdOf(master))}/instances`, ok({ items: [instance] }));
    on('PATCH', eventPath('primary', instance.id), ok({ ...instance, status: 'cancelled' }));

    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>/instances?timeMin=2026-12-15T00%3A00%3A00Z&timeMax=2026-12-18T00%3A00%3A00Z&timeZone=America%2FNew_York&showDeleted=true&maxResults=250&fields=nextPageToken%2Citems%28id%2Cstatus%2Cstart%2Cend%2CoriginalStartTime%29",
        },
        {
          "body": "{"status":"cancelled"}",
          "method": "PATCH",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>_20261216T210000Z",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<piano-skipped>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "exceptionOf": "<piano>",
            "exceptionOriginalYmd": "2026-12-16",
            "googleEventId": "b<piano-hex>_20261216T210000Z",
            "id": "<conn>:<piano-skipped>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "498157db|2026-12-16|cancel",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
          {
            "activityId": "<piano>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<piano-hex>",
            "id": "<conn>:<piano>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "d4e89344",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('restore: a removed override patches the instance back to the master occurrence', async () => {
    await seedConnection();
    const { master, child, instance } = await pushedPianoWithMovedOccurrence();
    takeRequests();

    await deleteActivity(child.id);
    on('GET', eventPath('primary', eventIdOf(master)), ok(eventResource(eventIdOf(master))));
    on('PATCH', eventPath('primary', instance.id), ok(instance));
    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>",
        },
        {
          "body": "{"summary":"Piano","description":"Who's going: Ben\\nDrop-off: Ada\\n\\nSynced from beanies.family\\nhttp://localhost:3000/activities?activity=<piano>","start":{"dateTime":"2026-12-16T16:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-16T17:00:00","timeZone":"America/New_York"},"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "PATCH",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>_20261216T210000Z",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<piano>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<piano-hex>",
            "id": "<conn>:<piano>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "d4e89344",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('remote-delete re-create: the verify pass re-inserts an event deleted in Google', async () => {
    await seedConnection();
    const swim = await seedActivity('swim');
    on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(swim))));
    onStraySweep();
    await useCalendarSyncStore().syncNow();
    takeRequests();

    on('GET', eventPath('primary', eventIdOf(swim)), notFound());
    on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(swim))));
    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<swim-hex>",
        },
        {
          "body": "{"id":"b<swim-hex>","summary":"Swim lesson","description":"Synced from beanies.family\\nhttp://localhost:3000/activities?activity=<swim>","start":{"dateTime":"2026-12-10T15:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-10T16:00:00","timeZone":"America/New_York"},"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "POST",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<swim>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<swim-hex>",
            "id": "<conn>:<swim>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "841c1aab",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('insert 409: an id Google already holds is patched (resurrected) instead', async () => {
    await seedConnection();
    const swim = await seedActivity('swim');
    on('POST', `${calPath('primary')}/events`, duplicate());
    on('PATCH', eventPath('primary', eventIdOf(swim)), ok(eventResource(eventIdOf(swim))));

    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "body": "{"id":"b<swim-hex>","summary":"Swim lesson","description":"Synced from beanies.family\\nhttp://localhost:3000/activities?activity=<swim>","start":{"dateTime":"2026-12-10T15:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-10T16:00:00","timeZone":"America/New_York"},"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "POST",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        },
        {
          "body": "{"summary":"Swim lesson","description":"Synced from beanies.family\\nhttp://localhost:3000/activities?activity=<swim>","start":{"dateTime":"2026-12-10T15:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-10T16:00:00","timeZone":"America/New_York"},"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "PATCH",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<swim-hex>",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<swim>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<swim-hex>",
            "id": "<conn>:<swim>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "841c1aab",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('verify pass sees a cancelled event: insert 409s, then the patch resurrects it', async () => {
    await seedConnection();
    const swim = await seedActivity('swim');
    on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(swim))));
    onStraySweep();
    await useCalendarSyncStore().syncNow();
    takeRequests();

    on(
      'GET',
      eventPath('primary', eventIdOf(swim)),
      ok(eventResource(eventIdOf(swim), 'cancelled'))
    );
    on('POST', `${calPath('primary')}/events`, duplicate());
    on('PATCH', eventPath('primary', eventIdOf(swim)), ok(eventResource(eventIdOf(swim))));
    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<swim-hex>",
        },
        {
          "body": "{"id":"b<swim-hex>","summary":"Swim lesson","description":"Synced from beanies.family\\nhttp://localhost:3000/activities?activity=<swim>","start":{"dateTime":"2026-12-10T15:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-10T16:00:00","timeZone":"America/New_York"},"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "POST",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        },
        {
          "body": "{"summary":"Swim lesson","description":"Synced from beanies.family\\nhttp://localhost:3000/activities?activity=<swim>","start":{"dateTime":"2026-12-10T15:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-10T16:00:00","timeZone":"America/New_York"},"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "PATCH",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<swim-hex>",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<swim>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<swim-hex>",
            "id": "<conn>:<swim>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "841c1aab",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('adopted 404 on update: the link is dropped and nothing is inserted', async () => {
    const connection = await seedConnection();
    const recital = await seedActivity('recital', { title: 'School recital' });
    await createCalendarEventLink({
      connectionId: connection.id,
      activityId: recital.id,
      googleEventId: '4q7r2m9kd1s8t3abcd0e5f6g7h',
      lastPushedHash: 'hash-before-the-edit',
      lastPushedAt: '2026-12-01T10:00:00.000Z',
      origin: 'adopted',
    });
    on('PATCH', eventPath('primary', '4q7r2m9kd1s8t3abcd0e5f6g7h'), notFound());

    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "body": "{"summary":"School recital","description":"Synced from beanies.family\\nhttp://localhost:3000/activities?activity=<recital>","start":{"dateTime":"2026-12-10T15:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-10T16:00:00","timeZone":"America/New_York"},"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "PATCH",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/4q7r2m9kd1s8t3abcd0e5f6g7h",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [],
      }
    `);
  });

  it('dead stored instance id: a 404 drops the exception link with no rediscovery', async () => {
    await seedConnection();
    const { master, child, instance } = await pushedPianoWithMovedOccurrence();
    takeRequests();

    await updateActivity(child.id, { title: 'Piano (moved again)' });
    on('GET', eventPath('primary', eventIdOf(master)), ok(eventResource(eventIdOf(master))));
    on('PATCH', eventPath('primary', instance.id), notFound());
    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>",
        },
        {
          "body": "{"summary":"Piano (moved again)","description":"Who's going: Ben\\nDrop-off: Ada\\n\\nSynced from beanies.family\\nhttp://localhost:3000/activities?activity=<piano-moved>","start":{"dateTime":"2026-12-17T17:30:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-17T18:30:00","timeZone":"America/New_York"},"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "PATCH",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>_20261216T210000Z",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<piano>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<piano-hex>",
            "id": "<conn>:<piano>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "d4e89344",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('exception patch 400: the exception link is dropped', async () => {
    await seedConnection();
    const { master, child, instance } = await pushedPianoWithMovedOccurrence();
    takeRequests();

    await updateActivity(child.id, { startTime: '18:00', endTime: '19:00' });
    on('GET', eventPath('primary', eventIdOf(master)), ok(eventResource(eventIdOf(master))));
    on('PATCH', eventPath('primary', instance.id), invalid('Invalid start time.'));
    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>",
        },
        {
          "body": "{"summary":"Piano (moved)","description":"Who's going: Ben\\nDrop-off: Ada\\n\\nSynced from beanies.family\\nhttp://localhost:3000/activities?activity=<piano-moved>","start":{"dateTime":"2026-12-17T18:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-17T19:00:00","timeZone":"America/New_York"},"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "PATCH",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>_20261216T210000Z",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<piano>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<piano-hex>",
            "id": "<conn>:<piano>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "d4e89344",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('restore 400: the exception link is dropped', async () => {
    await seedConnection();
    const { master, child, instance } = await pushedPianoWithMovedOccurrence();
    takeRequests();

    await deleteActivity(child.id);
    on('GET', eventPath('primary', eventIdOf(master)), ok(eventResource(eventIdOf(master))));
    on('PATCH', eventPath('primary', instance.id), invalid('Invalid value for: recurrence'));
    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>",
        },
        {
          "body": "{"summary":"Piano","description":"Who's going: Ben\\nDrop-off: Ada\\n\\nSynced from beanies.family\\nhttp://localhost:3000/activities?activity=<piano>","start":{"dateTime":"2026-12-16T16:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-16T17:00:00","timeZone":"America/New_York"},"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "PATCH",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>_20261216T210000Z",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<piano>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<piano-hex>",
            "id": "<conn>:<piano>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "d4e89344",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  it('master with no link plus an override: insert, then discover and patch in the same pass', async () => {
    await seedConnection();
    const master = await seedActivity('piano', PIANO);
    await seedActivity('piano-moved', {
      ...PIANO,
      title: 'Piano (moved)',
      recurrence: 'none',
      daysOfWeek: undefined,
      parentActivityId: master.id,
      originalOccurrenceDate: OCC,
      date: '2026-12-17',
      startTime: '17:30',
      endTime: '18:30',
    });
    const instance = pianoInstance(master);
    on('POST', `${calPath('primary')}/events`, ok(eventResource(eventIdOf(master))));
    on('GET', `${eventPath('primary', eventIdOf(master))}/instances`, ok({ items: [instance] }));
    on('PATCH', eventPath('primary', instance.id), ok(instance));

    onStraySweep();
    await useCalendarSyncStore().syncNow();

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=2026-11-07T00%3A00%3A00Z&timeMax=2027-12-08T00%3A00%3A00Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
        {
          "body": "{"id":"b<piano-hex>","summary":"Piano","description":"Who's going: Ben\\nDrop-off: Ada\\n\\nSynced from beanies.family\\nhttp://localhost:3000/activities?activity=<piano>","start":{"dateTime":"2026-12-09T16:00:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-09T17:00:00","timeZone":"America/New_York"},"recurrence":["RRULE:FREQ=WEEKLY;BYDAY=WE"],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "POST",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>/instances?timeMin=2026-12-15T00%3A00%3A00Z&timeMax=2026-12-18T00%3A00%3A00Z&timeZone=America%2FNew_York&showDeleted=true&maxResults=250&fields=nextPageToken%2Citems%28id%2Cstatus%2Cstart%2Cend%2CoriginalStartTime%29",
        },
        {
          "body": "{"summary":"Piano (moved)","description":"Who's going: Ben\\nDrop-off: Ada\\n\\nSynced from beanies.family\\nhttp://localhost:3000/activities?activity=<piano-moved>","start":{"dateTime":"2026-12-17T17:30:00","timeZone":"America/New_York"},"end":{"dateTime":"2026-12-17T18:30:00","timeZone":"America/New_York"},"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}",
          "method": "PATCH",
          "url": "https://www.googleapis.com/calendar/v3/calendars/primary/events/b<piano-hex>_20261216T210000Z",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "primary",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
            ],
            "id": "<conn>",
            "lastReconciledAt": "2026-12-07T02:00:00.000Z",
            "lastReconciledBy": "<uuid-1>",
            "lastSyncedAt": "2026-12-07T02:00:00.000Z",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [
          {
            "activityId": "<piano-moved>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "exceptionOf": "<piano>",
            "exceptionOriginalYmd": "2026-12-16",
            "googleEventId": "b<piano-hex>_20261216T210000Z",
            "id": "<conn>:<piano-moved>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "c3977a8b|2026-12-16|modify",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
          {
            "activityId": "<piano>",
            "connectionId": "<conn>",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "googleEventId": "b<piano-hex>",
            "id": "<conn>:<piano>",
            "lastPushedAt": "2026-12-07T02:00:00.000Z",
            "lastPushedHash": "d4e89344",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
      }
    `);
  });

  /** A connection with one event beanies pushed and one adopted link, ready to disconnect. */
  async function connectionToDisconnect() {
    const familyCalendar = 'family.calendar@group.calendar.google.com';
    const connection = await seedConnection({ destinationCalendarId: familyCalendar });
    const swim = await seedActivity('swim');
    on('POST', `${calPath(familyCalendar)}/events`, ok(eventResource(eventIdOf(swim))));
    onStraySweep(familyCalendar);
    await useCalendarSyncStore().syncNow();
    const recital = await seedActivity('recital', { title: 'School recital' });
    await createCalendarEventLink({
      connectionId: connection.id,
      activityId: recital.id,
      googleEventId: '4q7r2m9kd1s8t3abcd0e5f6g7h',
      lastPushedHash: 'hash-adopted',
      lastPushedAt: '2026-12-01T10:00:00.000Z',
      origin: 'adopted',
    });
    takeRequests();
    on('DELETE', eventPath(familyCalendar, eventIdOf(swim)), noContent());
    return connection;
  }

  it('disconnect: deletes what beanies made, forgets the adopted link, revokes the grant', async () => {
    // Drive is signed in to ANOTHER account, so nothing else shares this grant.
    setGoogleAccountEmail('drive-owner@example.com');
    const connection = await connectionToDisconnect();
    on('POST', 'https://oauth2.googleapis.com/revoke', ok({}));

    const cleared = await useCalendarSyncStore().disconnect(connection.id);

    expect(cleared).toBe(true);
    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "DELETE",
          "url": "https://www.googleapis.com/calendar/v3/calendars/family.calendar%40group.calendar.google.com/events/b<swim-hex>",
        },
        {
          "method": "POST",
          "url": "https://oauth2.googleapis.com/revoke?token=refresh-ada-sync",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [],
        "links": [],
      }
    `);
  });

  it('disconnect with the Drive account unknown: the revoke is skipped (fail safe)', async () => {
    const connection = await connectionToDisconnect();

    const cleared = await useCalendarSyncStore().disconnect(connection.id);

    expect(cleared).toBe(true);
    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "DELETE",
          "url": "https://www.googleapis.com/calendar/v3/calendars/family.calendar%40group.calendar.google.com/events/b<swim-hex>",
        },
      ]
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [],
        "links": [],
      }
    `);
  });
});

// ── Reads ────────────────────────────────────────────────────────────────────

describe('golden wire: reads', () => {
  it('Google one-time import: calendar list, then each readable calendar (incl. a cancelled instance)', async () => {
    const connection = await seedConnection({ grantedScopes: [OWNED, LIST] });
    on(
      'GET',
      '/users/me/calendarList',
      ok({
        kind: 'calendar#calendarList',
        items: [
          { id: 'ada@example.com', summary: 'ada@example.com', primary: true, accessRole: 'owner' },
          {
            id: 'family.shared@group.calendar.google.com',
            summary: 'Family',
            accessRole: 'writer',
          },
          {
            id: 'en.singapore#holiday@group.v.calendar.google.com',
            summary: 'Holidays in Singapore',
            accessRole: 'reader',
          },
        ],
      })
    );
    on(
      'GET',
      `${calPath('ada@example.com')}/events`,
      ok({
        kind: 'calendar#events',
        items: [
          {
            id: 'swimseries2026',
            status: 'confirmed',
            summary: 'Swim lessons',
            description: 'Level 3, bring a towel',
            location: 'Community pool',
            start: { dateTime: '2026-12-12T09:00:00-05:00', timeZone: HOME_ZONE },
            end: { dateTime: '2026-12-12T10:00:00-05:00', timeZone: HOME_ZONE },
            recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=SA'],
            organizer: { self: true },
            creator: { self: true },
          },
          {
            id: 'violinseries',
            status: 'confirmed',
            summary: 'Violin',
            start: { dateTime: '2027-01-05T16:00:00-05:00', timeZone: HOME_ZONE },
            end: { dateTime: '2027-01-05T16:45:00-05:00', timeZone: HOME_ZONE },
            recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=TU'],
            organizer: { self: true },
          },
          {
            id: 'violinseries_20270112T210000Z',
            status: 'cancelled',
            recurringEventId: 'violinseries',
          },
          {
            id: `b${'0123456789abcdef0123456789abcdef'}`,
            status: 'confirmed',
            summary: 'Already from beanies',
            start: { dateTime: '2026-12-14T08:00:00-05:00' },
            end: { dateTime: '2026-12-14T09:00:00-05:00' },
            organizer: { self: true },
          },
          {
            id: 'parentevening1',
            status: 'confirmed',
            summary: 'Parent evening',
            location: 'Room 12',
            start: { dateTime: '2026-12-15T18:30:00-05:00' },
            end: { dateTime: '2026-12-15T19:30:00-05:00' },
            organizer: { email: 'school@example.org' },
            hangoutLink: 'https://meet.google.com/abc-defg-hij',
          },
        ],
      })
    );
    on(
      'GET',
      `${calPath('family.shared@group.calendar.google.com')}/events`,
      ok({
        kind: 'calendar#events',
        items: [
          {
            id: 'grandmavisit',
            status: 'confirmed',
            summary: 'Grandma visits',
            start: { date: '2026-12-20' },
            end: { date: '2026-12-23' },
            organizer: { self: true },
          },
        ],
      })
    );

    const store = useCalendarImportStore();
    await store.open(connection.id);
    const ready = await store.scan();

    expect(ready).toBe(true);
    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/users/me/calendarList",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/ada%40example.com/events?timeMin=2026-12-07T02%3A00%3A00.000Z&timeMax=2027-12-07T02%3A00%3A00.000Z&singleEvents=false&showDeleted=true&eventTypes=default&maxResults=250&fields=nextPageToken%2Citems%28id%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%2ChangoutLink%2CconferenceData%28entryPoints%28entryPointType%2Curi%29%29%29",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/family.shared%40group.calendar.google.com/events?timeMin=2026-12-07T02%3A00%3A00.000Z&timeMax=2027-12-07T02%3A00%3A00.000Z&singleEvents=false&showDeleted=true&eventTypes=default&maxResults=250&fields=nextPageToken%2Citems%28id%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%2ChangoutLink%2CconferenceData%28entryPoints%28entryPointType%2Curi%29%29%29",
        },
      ]
    `);
    expect(
      norm({
        candidates: store.candidates,
        selected: [...store.selectedIds].sort(),
        skippedCalendars: store.skippedCalendars,
        truncated: store.truncated,
      })
    ).toMatchInlineSnapshot(`
      {
        "candidates": [
          {
            "alreadyImported": false,
            "calendarId": "ada@example.com",
            "calendarLabel": "ada@example.com",
            "connectionId": "<conn>",
            "draft": {
              "assigneeIds": [
                "member-ada",
              ],
              "category": "other_activity",
              "createdBy": "member-ada",
              "date": "2026-12-12",
              "daysOfWeek": [
                6,
              ],
              "endTime": "10:00",
              "feeSchedule": "none",
              "isActive": true,
              "isAllDay": false,
              "location": "Community pool",
              "notes": "Level 3, bring a towel",
              "recurrence": "weekly",
              "reminderMinutes": 0,
              "rule": {
                "end": {
                  "kind": "never",
                },
                "interval": 1,
                "unit": "week",
                "weekdays": [
                  6,
                ],
              },
              "startTime": "09:00",
              "title": "Swim lessons",
            },
            "googleEventId": "swimseries2026",
            "origin": "adopted",
            "outcome": "adopt",
          },
          {
            "alreadyImported": false,
            "calendarId": "ada@example.com",
            "calendarLabel": "ada@example.com",
            "connectionId": "<conn>",
            "draft": {
              "assigneeIds": [
                "member-ada",
              ],
              "category": "other_activity",
              "createdBy": "member-ada",
              "date": "2026-12-15",
              "endTime": "19:30",
              "feeSchedule": "none",
              "isActive": true,
              "isAllDay": false,
              "location": "Room 12 https://meet.google.com/abc-defg-hij",
              "recurrence": "none",
              "reminderMinutes": 0,
              "startTime": "18:30",
              "title": "Parent evening",
            },
            "googleEventId": "parentevening1",
            "origin": "external",
            "outcome": "copy",
          },
          {
            "alreadyImported": false,
            "calendarId": "family.shared@group.calendar.google.com",
            "calendarLabel": "Family",
            "connectionId": "<conn>",
            "draft": {
              "assigneeIds": [
                "member-ada",
              ],
              "category": "other_activity",
              "createdBy": "member-ada",
              "date": "2026-12-20",
              "endDate": "2026-12-22",
              "feeSchedule": "none",
              "isActive": true,
              "isAllDay": true,
              "recurrence": "none",
              "reminderMinutes": 0,
              "title": "Grandma visits",
            },
            "googleEventId": "grandmavisit",
            "origin": "external",
            "outcome": "copy",
          },
          {
            "alreadyImported": false,
            "calendarId": "ada@example.com",
            "calendarLabel": "ada@example.com",
            "connectionId": "<conn>",
            "draft": {
              "assigneeIds": [
                "member-ada",
              ],
              "category": "other_activity",
              "createdBy": "member-ada",
              "date": "2027-01-05",
              "endTime": "16:45",
              "feeSchedule": "none",
              "isActive": true,
              "isAllDay": false,
              "recurrence": "none",
              "reminderMinutes": 0,
              "startTime": "16:00",
              "title": "Violin",
            },
            "googleEventId": "violinseries",
            "origin": "external",
            "outcome": "unsupported-recurrence",
          },
        ],
        "selected": [
          "grandmavisit",
          "parentevening1",
          "swimseries2026",
          "violinseries",
        ],
        "skippedCalendars": [],
        "truncated": false,
      }
    `);
    expect(await persisted()).toMatchInlineSnapshot(`
      {
        "connections": [
          {
            "accountEmail": "ada@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "destinationCalendarId": "ada@example.com",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.owned",
              "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
            ],
            "id": "<conn>",
            "provider": "google",
            "refreshToken": "refresh-ada-sync",
            "status": "ok",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "links": [],
      }
    `);
  });

  it('next-occurrence lookup: a past series it cannot express is re-dated from its instances', async () => {
    const connection = await seedConnection({
      destinationCalendarId: 'ada@example.com',
      grantedScopes: [OWNED, LIST],
    });
    on(
      'GET',
      '/users/me/calendarList',
      ok({
        items: [
          { id: 'ada@example.com', summary: 'ada@example.com', primary: true, accessRole: 'owner' },
        ],
      })
    );
    on(
      'GET',
      `${calPath('ada@example.com')}/events`,
      ok({
        items: [
          {
            id: 'violinseries',
            status: 'confirmed',
            summary: 'Violin',
            start: { dateTime: '2026-09-01T16:00:00-04:00', timeZone: HOME_ZONE },
            end: { dateTime: '2026-09-01T16:45:00-04:00', timeZone: HOME_ZONE },
            recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=TU'],
            organizer: { self: true },
          },
          {
            id: 'violinseries_20261208T210000Z',
            status: 'cancelled',
            recurringEventId: 'violinseries',
          },
        ],
      })
    );
    on(
      'GET',
      `${eventPath('ada@example.com', 'violinseries')}/instances`,
      ok({
        items: [
          {
            id: 'violinseries_20261208T210000Z',
            status: 'cancelled',
            start: { dateTime: '2026-12-08T16:00:00-05:00', timeZone: HOME_ZONE },
            end: { dateTime: '2026-12-08T16:45:00-05:00', timeZone: HOME_ZONE },
            originalStartTime: { dateTime: '2026-12-08T16:00:00-05:00', timeZone: HOME_ZONE },
          },
          {
            id: 'violinseries_20261215T210000Z',
            status: 'confirmed',
            start: { dateTime: '2026-12-15T16:00:00-05:00', timeZone: HOME_ZONE },
            end: { dateTime: '2026-12-15T16:45:00-05:00', timeZone: HOME_ZONE },
            originalStartTime: { dateTime: '2026-12-15T16:00:00-05:00', timeZone: HOME_ZONE },
          },
        ],
      })
    );

    const store = useCalendarImportStore();
    await store.open(connection.id);
    const ready = await store.scan();

    expect(ready).toBe(true);
    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/users/me/calendarList",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/ada%40example.com/events?timeMin=2026-12-07T02%3A00%3A00.000Z&timeMax=2027-12-07T02%3A00%3A00.000Z&singleEvents=false&showDeleted=true&eventTypes=default&maxResults=250&fields=nextPageToken%2Citems%28id%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%2ChangoutLink%2CconferenceData%28entryPoints%28entryPointType%2Curi%29%29%29",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/ada%40example.com/events/violinseries/instances?timeMin=2026-12-07T02%3A00%3A00.000Z&timeMax=2027-12-07T02%3A00%3A00.000Z&timeZone=America%2FNew_York&showDeleted=true&maxResults=250&fields=nextPageToken%2Citems%28id%2Cstatus%2Cstart%2Cend%2CoriginalStartTime%29",
        },
      ]
    `);
    expect(norm(store.candidates)).toMatchInlineSnapshot(`
      [
        {
          "alreadyImported": false,
          "calendarId": "ada@example.com",
          "calendarLabel": "ada@example.com",
          "connectionId": "<conn>",
          "draft": {
            "assigneeIds": [
              "member-ada",
            ],
            "category": "other_activity",
            "createdBy": "member-ada",
            "date": "2026-12-15",
            "endTime": "16:45",
            "feeSchedule": "none",
            "isActive": true,
            "isAllDay": false,
            "recurrence": "none",
            "reminderMinutes": 0,
            "startTime": "16:00",
            "title": "Violin",
          },
          "googleEventId": "violinseries",
          "origin": "external",
          "outcome": "unsupported-recurrence",
        },
      ]
    `);
  });

  it('view-only read: each viewed calendar is read through its own account', async () => {
    const account = await createCalendarViewAccount({
      provider: 'google',
      accountEmail: 'grandma@example.com',
      refreshToken: 'refresh-grandma-view',
      grantedScopes: [READONLY, LIST],
    });
    nameId(account.id, 'view-account');
    const owned = await createViewedCalendar({
      viewAccountId: account.id,
      calendarId: 'grandma@example.com',
      name: 'Grandma',
      accessRole: 'owner',
      detailLevel: 'details',
      color: '#AED6F1',
      inBriefing: true,
      inWidgets: false,
    });
    nameId(owned.id, 'viewed-grandma');
    const busy = await createViewedCalendar({
      viewAccountId: account.id,
      calendarId: 'grandma.babysitting@group.calendar.google.com',
      name: 'Babysitting',
      accessRole: 'reader',
      detailLevel: 'busy',
      color: '#E67E22',
      inBriefing: false,
      inWidgets: true,
    });
    nameId(busy.id, 'viewed-babysitting');
    // A beanies activity, so its pushed series is recognised and dropped from the view.
    const piano = await seedActivity('piano', PIANO);

    on(
      'GET',
      `${calPath('grandma@example.com')}/events`,
      ok({
        kind: 'calendar#events',
        items: [
          {
            id: 'bookclub1',
            status: 'confirmed',
            eventType: 'default',
            summary: 'Book club',
            location: 'Library',
            start: { dateTime: '2026-12-08T19:00:00+08:00' },
            end: { dateTime: '2026-12-08T21:00:00+08:00' },
            htmlLink: 'https://www.google.com/calendar/event?eid=Ym9va2NsdWIx',
            conferenceData: {
              entryPoints: [
                { entryPointType: 'video', uri: 'https://meet.google.com/xyz-abcd-efg' },
              ],
            },
          },
          {
            id: 'dinnerbooking',
            status: 'confirmed',
            eventType: 'fromGmail',
            visibility: 'private',
            summary: 'Dinner at Lau Pa Sat',
            start: { dateTime: '2026-12-09T19:30:00+08:00' },
            end: { dateTime: '2026-12-09T21:00:00+08:00' },
            htmlLink: 'https://www.google.com/calendar/event?eid=ZGlubmVy',
          },
          {
            id: 'doctor',
            status: 'confirmed',
            eventType: 'default',
            visibility: 'confidential',
            summary: 'Doctor',
            start: { dateTime: '2026-12-10T09:00:00+08:00' },
            end: { dateTime: '2026-12-10T09:30:00+08:00' },
          },
          {
            id: 'holidayweek',
            status: 'confirmed',
            eventType: 'outOfOffice',
            summary: 'Away',
            transparency: 'transparent',
            start: { date: '2026-12-24' },
            end: { date: '2026-12-27' },
          },
          {
            id: `${eventIdOf(piano)}_20261216T210000Z`,
            recurringEventId: eventIdOf(piano),
            status: 'confirmed',
            eventType: 'default',
            summary: 'Piano',
            start: { dateTime: '2026-12-17T05:00:00+08:00' },
            end: { dateTime: '2026-12-17T06:00:00+08:00' },
          },
        ],
      })
    );
    on(
      'GET',
      `${calPath('grandma.babysitting@group.calendar.google.com')}/events`,
      ok({
        kind: 'calendar#events',
        items: [
          {
            id: 'sitting1',
            status: 'confirmed',
            summary: 'Babysitting Leo',
            location: '12 Example Road',
            start: { dateTime: '2026-12-12T18:00:00+08:00' },
            end: { dateTime: '2026-12-12T23:00:00+08:00' },
            htmlLink: 'https://www.google.com/calendar/event?eid=c2l0dGluZzE',
          },
        ],
      })
    );

    const store = useCalendarViewStore();
    await store.refresh({ force: true });

    expect(takeRequestsByUrl()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/grandma%40example.com/events?timeMin=2026-12-05T16%3A00%3A00.000Z&timeMax=2027-01-11T16%3A00%3A00.000Z&singleEvents=true&showDeleted=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CrecurringEventId%2Cstatus%2CeventType%2Csummary%2Clocation%2Cstart%2Cend%2Ctransparency%2Cvisibility%2ChtmlLink%2ChangoutLink%2CconferenceData%28entryPoints%28entryPointType%2Curi%29%29%29&eventTypes=default&eventTypes=outOfOffice&eventTypes=fromGmail",
        },
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/grandma.babysitting%40group.calendar.google.com/events?timeMin=2026-12-05T16%3A00%3A00.000Z&timeMax=2027-01-11T16%3A00%3A00.000Z&singleEvents=true&showDeleted=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CrecurringEventId%2Cstatus%2CeventType%2Csummary%2Clocation%2Cstart%2Cend%2Ctransparency%2Cvisibility%2ChtmlLink%2ChangoutLink%2CconferenceData%28entryPoints%28entryPointType%2Curi%29%29%29&eventTypes=default&eventTypes=outOfOffice&eventTypes=fromGmail",
        },
      ]
    `);
    expect(
      norm({
        events: store.events,
        states: {
          grandma: store.calendarState(owned.id),
          babysitting: store.calendarState(busy.id),
        },
        accounts: await getAllCalendarViewAccounts(),
        viewedCalendars: (await getAllViewedCalendars()).sort((a, b) =>
          a.name.localeCompare(b.name)
        ),
      })
    ).toMatchInlineSnapshot(`
      {
        "accounts": [
          {
            "accountEmail": "grandma@example.com",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "grantedScopes": [
              "https://www.googleapis.com/auth/calendar.events.readonly",
              "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
            ],
            "id": "<view-account>",
            "provider": "google",
            "refreshToken": "refresh-grandma-view",
            "updatedAt": "2026-12-07T02:00:00.000Z",
          },
        ],
        "events": [
          {
            "allDay": true,
            "busyOnly": false,
            "calendarName": "Grandma",
            "color": "#AED6F1",
            "endMs": 1798300800000,
            "endYmd": "2026-12-26",
            "id": "holidayweek",
            "startMs": 1798041600000,
            "startYmd": "2026-12-24",
            "title": "Away",
            "transparent": true,
            "viewedCalendarId": "<viewed-grandma>",
          },
          {
            "allDay": false,
            "busyOnly": false,
            "calendarName": "Grandma",
            "color": "#AED6F1",
            "endMs": 1796734800000,
            "endYmd": "2026-12-08",
            "htmlLink": "https://www.google.com/calendar/event?eid=Ym9va2NsdWIx",
            "id": "bookclub1",
            "location": "Library",
            "meetingUrl": "https://meet.google.com/xyz-abcd-efg",
            "startMs": 1796727600000,
            "startYmd": "2026-12-08",
            "title": "Book club",
            "transparent": false,
            "viewedCalendarId": "<viewed-grandma>",
          },
          {
            "allDay": false,
            "busyOnly": false,
            "calendarName": "Grandma",
            "color": "#AED6F1",
            "detailsNeedOwner": true,
            "endMs": 1796821200000,
            "endYmd": "2026-12-09",
            "htmlLink": "https://www.google.com/calendar/event?eid=ZGlubmVy",
            "id": "dinnerbooking",
            "startMs": 1796815800000,
            "startYmd": "2026-12-09",
            "title": "Dinner at Lau Pa Sat",
            "transparent": false,
            "viewedCalendarId": "<viewed-grandma>",
          },
          {
            "allDay": false,
            "busyOnly": true,
            "calendarName": "Grandma",
            "color": "#AED6F1",
            "endMs": 1796866200000,
            "endYmd": "2026-12-10",
            "id": "doctor",
            "startMs": 1796864400000,
            "startYmd": "2026-12-10",
            "transparent": false,
            "viewedCalendarId": "<viewed-grandma>",
          },
          {
            "allDay": false,
            "busyOnly": true,
            "calendarName": "Babysitting",
            "color": "#E67E22",
            "endMs": 1797087600000,
            "endYmd": "2026-12-12",
            "htmlLink": "https://www.google.com/calendar/event?eid=c2l0dGluZzE",
            "id": "sitting1",
            "startMs": 1797069600000,
            "startYmd": "2026-12-12",
            "transparent": false,
            "viewedCalendarId": "<viewed-babysitting>",
          },
        ],
        "states": {
          "babysitting": "ok",
          "grandma": "ok",
        },
        "viewedCalendars": [
          {
            "accessRole": "reader",
            "calendarId": "grandma.babysitting@group.calendar.google.com",
            "color": "#E67E22",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "detailLevel": "busy",
            "id": "<viewed-babysitting>",
            "inBriefing": false,
            "inWidgets": true,
            "name": "Babysitting",
            "updatedAt": "2026-12-07T02:00:00.000Z",
            "viewAccountId": "<view-account>",
          },
          {
            "accessRole": "owner",
            "calendarId": "grandma@example.com",
            "color": "#AED6F1",
            "createdAt": "2026-12-07T02:00:00.000Z",
            "detailLevel": "details",
            "id": "<viewed-grandma>",
            "inBriefing": true,
            "inWidgets": false,
            "name": "Grandma",
            "updatedAt": "2026-12-07T02:00:00.000Z",
            "viewAccountId": "<view-account>",
          },
        ],
      }
    `);
  });

  it('clash read: event times only, own events and free time excluded', async () => {
    const connection = await seedConnection({ destinationCalendarId: 'ada@example.com' });
    const swim = await seedActivity('swim');
    const chess = await seedActivity('chess', {
      title: 'Chess club',
      startTime: '18:00',
      endTime: '19:00',
      category: 'other_activity',
    });
    const piano = await seedActivity('piano', PIANO);
    const recital = await seedActivity('recital', { title: 'School recital', date: '2026-12-12' });
    await createCalendarEventLink({
      connectionId: connection.id,
      activityId: recital.id,
      googleEventId: 'recitalexternal1',
      lastPushedHash: 'hash-adopted',
      lastPushedAt: '2026-12-01T10:00:00.000Z',
      origin: 'adopted',
    });
    // Device-local times: 2026-12-10 is the Thursday both swim and chess fall on.
    on(
      'GET',
      `${calPath('ada@example.com')}/events`,
      ok({
        kind: 'calendar#events',
        items: [
          {
            id: 'standup',
            status: 'confirmed',
            start: { dateTime: '2026-12-10T15:30:00+08:00' },
            end: { dateTime: '2026-12-10T16:30:00+08:00' },
          },
          {
            id: eventIdOf(swim),
            status: 'confirmed',
            start: { dateTime: '2026-12-10T15:00:00+08:00' },
            end: { dateTime: '2026-12-10T16:00:00+08:00' },
          },
          {
            id: `${eventIdOf(piano)}_20261210T100000Z`,
            recurringEventId: eventIdOf(piano),
            status: 'confirmed',
            start: { dateTime: '2026-12-10T18:00:00+08:00' },
            end: { dateTime: '2026-12-10T19:00:00+08:00' },
          },
          {
            id: 'recitalexternal1',
            status: 'confirmed',
            start: { dateTime: '2026-12-10T18:15:00+08:00' },
            end: { dateTime: '2026-12-10T18:45:00+08:00' },
          },
          {
            id: 'lunchfree',
            status: 'confirmed',
            transparency: 'transparent',
            start: { dateTime: '2026-12-10T18:30:00+08:00' },
            end: { dateTime: '2026-12-10T19:30:00+08:00' },
          },
          {
            id: 'cancelledmeeting',
            status: 'cancelled',
            start: { dateTime: '2026-12-10T18:00:00+08:00' },
            end: { dateTime: '2026-12-10T19:00:00+08:00' },
          },
        ],
      })
    );

    const store = useCalendarClashStore();
    await store.ensureBusyForWindow('2026-12-06T16:00:00.000Z', '2026-12-13T16:00:00.000Z', [
      { activity: swim, date: '2026-12-10' },
      { activity: chess, date: '2026-12-10' },
      { activity: piano, date: '2026-12-09' },
    ]);

    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/ada%40example.com/events?timeMin=2026-12-06T16%3A00%3A00.000Z&timeMax=2026-12-13T16%3A00%3A00.000Z&singleEvents=true&showDeleted=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CrecurringEventId%2Cstart%2Cend%2Cstatus%2Ctransparency%29",
        },
      ]
    `);
    expect(
      norm({
        swim: store.clashFor(swim.id, '2026-12-10') ?? null,
        chess: store.clashFor(chess.id, '2026-12-10') ?? null,
        piano: store.clashFor(piano.id, '2026-12-09') ?? null,
      })
    ).toMatchInlineSnapshot(`
      {
        "chess": null,
        "piano": null,
        "swim": {
          "activityId": "<swim>",
          "fingerprint": "1796886000000-1796889600000",
          "occurrenceDate": "2026-12-10",
          "source": "own",
          "sourceId": "<conn>",
          "sourceName": "ada@example.com",
        },
      }
    `);
  });

  it('file-import remote read: every event type, matched by UID', async () => {
    useFamilyContextStore().activeFamily = { id: 'family-golden', name: 'Golden' } as Family;
    await seedConnection({ destinationCalendarId: 'ada@example.com' });
    on(
      'GET',
      `${calPath('ada@example.com')}/events`,
      ok({
        kind: 'calendar#events',
        items: [
          {
            id: 'dentistgoogle1',
            iCalUID: 'dentist-2026@example.com',
            status: 'confirmed',
            summary: 'Dentist checkup',
            start: { dateTime: '2026-12-15T10:00:00-05:00', timeZone: HOME_ZONE },
            end: { dateTime: '2026-12-15T11:00:00-05:00', timeZone: HOME_ZONE },
            organizer: { self: true },
          },
          {
            id: 'outofoffice1',
            iCalUID: 'outofoffice1@google.com',
            status: 'confirmed',
            summary: 'Out of office',
            start: { dateTime: '2026-12-18T09:00:00-05:00' },
            end: { dateTime: '2026-12-18T17:00:00-05:00' },
            organizer: { self: true },
          },
        ],
      })
    );
    const ics = [
      'BEGIN:VCALENDAR',
      'PRODID:-//Google Inc//Google Calendar 70.9054//EN',
      'VERSION:2.0',
      'CALSCALE:GREGORIAN',
      'X-WR-TIMEZONE:America/New_York',
      'BEGIN:VEVENT',
      'DTSTART:20261215T150000Z',
      'DTEND:20261215T160000Z',
      'DTSTAMP:20261201T000000Z',
      'UID:dentist-2026@example.com',
      'SUMMARY:Dentist checkup',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'DTSTART;VALUE=DATE:20261219',
      'DTEND;VALUE=DATE:20261220',
      'DTSTAMP:20261201T000000Z',
      'UID:bookclub-1@example.com',
      'SUMMARY:Book club',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n');

    const store = useCalendarFileImportStore();
    store.open();
    await store.chooseFile(new File([ics], 'family.ics', { type: 'text/calendar' }));

    expect(store.phase).toBe('reviewing');
    expect(takeRequests()).toMatchInlineSnapshot(`
      [
        {
          "method": "GET",
          "url": "https://www.googleapis.com/calendar/v3/calendars/ada%40example.com/events?timeMin=2025-12-05T00%3A00%3A00.000Z&timeMax=2026-12-21T00%3A00%3A00.000Z&singleEvents=false&maxResults=250&fields=nextPageToken%2Citems%28id%2CiCalUID%2Csummary%2Cdescription%2Clocation%2Cstart%2Cend%2Crecurrence%2Cstatus%2CrecurringEventId%2Corganizer%28self%29%2Ccreator%28self%29%29",
        },
      ]
    `);
    expect(
      norm({
        candidates: store.candidates.map((c) => ({
          key: c.key,
          title: c.draft.title,
          date: c.draft.date,
          startTime: c.draft.startTime ?? null,
          links: c.links,
        })),
        alreadyHere: store.alreadyHere.map((r) => ({ key: r.key, title: r.draft?.title ?? null })),
        matched: store.plan?.matched ?? null,
        blocked: store.blocked,
      })
    ).toMatchInlineSnapshot(`
      {
        "alreadyHere": [],
        "blocked": null,
        "candidates": [
          {
            "date": "2026-12-15",
            "key": "<uuid-1>",
            "links": [
              {
                "connectionId": "<conn>",
                "googleEventId": "dentistgoogle1",
                "origin": "external",
              },
            ],
            "startTime": "10:00",
            "title": "Dentist checkup",
          },
          {
            "date": "2026-12-19",
            "key": "<uuid-2>",
            "links": [],
            "startTime": null,
            "title": "Book club",
          },
        ],
        "matched": 1,
      }
    `);
  });
});
