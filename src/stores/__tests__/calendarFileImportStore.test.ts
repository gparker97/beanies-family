/**
 * The calendar import store (plan 2026-12-03, Testing Plan item 3; plan 2026-12-09, Testing
 * Plan item 2): the real reader, adapter and planner on invented calendar text and invented
 * device records; the repository, client, `DeviceCalendar` plugin and other stores mocked.
 *
 * Small chunk and cap sizes keep the chunking tests readable.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { ref } from 'vue';
import { ALLOWED_CONTEXT_KEYS } from '@/utils/diagnosticContext';

const {
  listEventsForImportMock,
  createFileImportedMock,
  connectionsMock,
  loadActivitiesMock,
  logEventMock,
  reportErrorMock,
  written,
} = vi.hoisted(() => ({
  listEventsForImportMock: vi.fn(),
  createFileImportedMock: vi.fn(),
  connectionsMock: vi.fn(),
  loadActivitiesMock: vi.fn(),
  logEventMock: vi.fn(),
  reportErrorMock: vi.fn(),
  /** Activity ids the mocked repository has "written", read back by `getAllActivities`. */
  written: new Set<string>(),
}));

// The device-calendar plugin's one method the store calls; the module's real helpers stay.
const device = vi.hoisted(() => ({
  readEvents: vi.fn(),
  perfRecord: vi.fn(),
  /** When set, the adapter throws on its next call (a bug in it). */
  adapterThrows: false,
}));
vi.mock('@/services/native/deviceCalendarPlugin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/native/deviceCalendarPlugin')>()),
  DeviceCalendar: { readEvents: device.readEvents },
}));
vi.mock('@/utils/calendar/device/deviceEventsToIcsEvents', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/utils/calendar/device/deviceEventsToIcsEvents')>();
  return {
    ...actual,
    deviceEventsToIcsEvents: (...args: Parameters<typeof actual.deviceEventsToIcsEvents>) => {
      if (device.adapterThrows) {
        device.adapterThrows = false;
        throw new Error('adapter bug');
      }
      return actual.deviceEventsToIcsEvents(...args);
    },
  };
});
vi.mock('@/utils/perfTiming', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/perfTiming')>()),
  record: device.perfRecord,
}));

vi.mock('@/constants/calendarFileImport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/constants/calendarFileImport')>()),
  COMMIT_CHUNK_SIZE: 4,
  MAX_IMPORT_ACTIVITIES: 10,
}));
// The registry's client for every connection's provider (Google) is this stand-in.
vi.mock('@/services/calendar/providers/registry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/calendar/providers/registry')>()),
  clientFor: () => ({ listEventsForImport: listEventsForImportMock }),
}));
vi.mock('@/services/automerge/repositories/calendarRepository', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/services/automerge/repositories/calendarRepository')>();
  return {
    ImportNotVisibleError: actual.ImportNotVisibleError,
    createFileImportedActivities: createFileImportedMock,
    getAllCalendarConnections: connectionsMock,
    getAllCalendarEventLinks: async () => [],
  };
});
vi.mock('@/services/automerge/repositories/activityRepository', () => ({
  getAllActivities: async () => [...written].map((id) => ({ id })),
}));
vi.mock('@/stores/activityStore', () => ({
  useActivityStore: () => ({ loadActivities: loadActivitiesMock }),
}));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({ currentUser: { memberId: 'me' } }),
}));
vi.mock('@/stores/familyStore', () => ({
  useFamilyStore: () => ({
    members: [
      { id: 'me', name: 'Greg', email: 'greg@example.test' },
      { id: 'mum', name: 'Jill', email: 'jill@example.test' },
    ],
    currentMemberId: 'me',
  }),
}));
vi.mock('@/stores/familyContextStore', () => ({
  useFamilyContextStore: () => ({ activeFamilyId: 'fam-test' }),
}));
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: () => ({
    resolveHomeTimeZoneNow: () => ({
      zone: 'UTC',
      source: 'family',
      hashZone: 'UTC',
      invalidStored: false,
    }),
  }),
}));
const canManagePod = ref(true);
vi.mock('@/composables/usePermissions', () => ({ usePermissions: () => ({ canManagePod }) }));
vi.mock('@/utils/calendar/memberNames', () => ({ makeMemberNameResolver: () => () => undefined }));
vi.mock('@/services/telemetry', () => ({ logEvent: logEventMock }));
vi.mock('@/utils/errorReporter', () => ({ reportError: reportErrorMock }));
vi.mock('@/services/analytics/plausible', () => ({ trackFeature: vi.fn() }));

import { useCalendarFileImportStore } from '../calendarFileImportStore';
import { ImportNotVisibleError } from '@/services/automerge/repositories/calendarRepository';
import { CalendarApiError } from '@/services/calendar/CalendarClient';

const FILE_NAME = 'secret-family-name.ics';

/** `n` one-off events in 2030 (always in range), plus any extra VEVENT lines. */
function calendarFile(n: number, extra: string[][] = []): File {
  const lines = ['BEGIN:VCALENDAR', 'PRODID:-//Apple Inc.//macOS//EN'];
  for (let i = 0; i < n; i++) {
    const day = String(10 + i).padStart(2, '0');
    lines.push(
      'BEGIN:VEVENT',
      `UID:evt-${i}@example.test`,
      `SUMMARY:Event ${i}`,
      `DTSTART:203003${day}T150000Z`,
      `DTEND:203003${day}T160000Z`,
      'END:VEVENT'
    );
  }
  for (const v of extra) lines.push('BEGIN:VEVENT', ...v, 'END:VEVENT');
  lines.push('END:VCALENDAR');
  return new File([lines.join('\r\n')], FILE_NAME, { type: 'text/calendar' });
}

const CONN = {
  id: 'c1',
  provider: 'google',
  accountEmail: 'jill@example.test',
  destinationCalendarId: 'primary',
  destinationCalendarName: 'Jill',
  connectedBy: 'mum',
  status: 'ok',
};

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  written.clear();
  canManagePod.value = true;
  connectionsMock.mockResolvedValue([]);
  listEventsForImportMock.mockResolvedValue({ events: [], truncated: false });
  createFileImportedMock.mockImplementation(async (entries: Array<{ id: string }>) => {
    const fresh = entries.filter((e) => !written.has(e.id));
    for (const e of fresh) written.add(e.id);
    return { activities: fresh.map((e) => ({ id: e.id })), staleLinksRemoved: 0 };
  });
});

function everyLogged(): Array<Record<string, unknown>> {
  return [
    ...logEventMock.mock.calls.map((c) => c[0] as Record<string, unknown>),
    ...reportErrorMock.mock.calls.map((c) => c[0] as Record<string, unknown>),
  ];
}

describe('calendarFileImportStore', () => {
  it('reads, plans and reviews with no calendars connected', async () => {
    const store = useCalendarFileImportStore();
    store.open();
    await store.chooseFile(calendarFile(3));
    expect(store.phase).toBe('reviewing');
    expect(store.sourceApp).toBe('apple');
    expect(store.candidates).toHaveLength(3);
    expect(store.selectedCount).toBe(3);
    expect(store.canCommit).toBe(true);
    expect(listEventsForImportMock).not.toHaveBeenCalled();
  });

  it('sends a non-calendar file back to choose with a message', async () => {
    const store = useCalendarFileImportStore();
    await store.chooseFile(new File(['hello'], 'notes.txt'));
    expect(store.phase).toBe('idle');
    expect(store.message).toEqual({ key: 'calendarFile.error.notCalendar' });
  });

  it('reads each connected calendar over the window and links matches', async () => {
    connectionsMock.mockResolvedValue([CONN, { ...CONN, id: 'c-gone', status: 'disconnecting' }]);
    listEventsForImportMock.mockResolvedValue({
      events: [{ id: 'g-0', uid: 'evt-0@example.test', isOrganizer: true, start: {} }],
      truncated: false,
    });
    const store = useCalendarFileImportStore();
    await store.chooseFile(calendarFile(2));
    expect(listEventsForImportMock).toHaveBeenCalledTimes(1);
    const [connId, calId, timeMin, timeMax, options] = listEventsForImportMock.mock.calls[0]!;
    expect([connId, calId]).toEqual(['c1', 'primary']);
    // Every event type: an exported out-of-office or focus-time event must be matched too.
    expect(options).toEqual({ allEventTypes: true });
    expect(timeMin < timeMax).toBe(true);
    expect(timeMax >= '2030-03-12').toBe(true);
    expect(store.candidates.find((c) => c.links.length)?.links).toEqual([
      { connectionId: 'c1', googleEventId: 'g-0', origin: 'external' },
    ]);
  });

  it('never reads a connection of a provider this build does not register (#157 guard)', async () => {
    connectionsMock.mockResolvedValue([
      { ...CONN, id: 'c-newer', provider: 'unregistered-test-provider' },
      CONN,
    ]);
    listEventsForImportMock.mockResolvedValue({ events: [], truncated: false });
    const store = useCalendarFileImportStore();
    await store.chooseFile(calendarFile(2));
    expect(listEventsForImportMock).toHaveBeenCalledTimes(1);
    expect(listEventsForImportMock.mock.calls[0]![0]).toBe('c1');
    expect(logEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'calendar-provider',
        context: {
          action: 'unsupported-provider-skipped',
          kind: 'connection',
          detail: 'unregistered-test-provider',
        },
      })
    );
  });

  it.each([
    ['an unreadable calendar', () => Promise.reject(new CalendarApiError('auth', 'x')), 'auth'],
    ['a truncated read', () => Promise.resolve({ events: [], truncated: true }), 'truncated'],
  ])('blocks on %s, naming the calendar and who connected it', async (_l, impl, code) => {
    connectionsMock.mockResolvedValue([CONN]);
    listEventsForImportMock.mockImplementation(impl);
    const store = useCalendarFileImportStore();
    await store.chooseFile(calendarFile(2));
    expect(store.phase).toBe('reviewing');
    expect(store.blocked).toMatchObject({
      connectionId: 'c1',
      calendarName: 'Jill',
      connectedBy: 'mum',
      connectedByName: 'Jill',
      errorCode: code,
      // Reconnect belongs to the member who connected it (Jill); a pod manager may
      // still disconnect it.
      canReconnect: false,
      canDisconnect: true,
    });
    expect(store.message).toEqual({
      key: 'calendarFile.error.calendarUnreadable',
      params: { calendar: 'Jill', name: 'Jill' },
    });
    expect(store.canCommit).toBe(false);
    expect(await store.commit()).toEqual({ kind: 'blocked' });
    expect(createFileImportedMock).not.toHaveBeenCalled();

    listEventsForImportMock.mockResolvedValue({ events: [], truncated: false });
    await store.retryCheck();
    expect(store.blocked).toBeNull();
  });

  it('commits in chunks, series kept together, one importedAt, the record in chunk 0', async () => {
    const SERIES = [
      'UID:series@example.test',
      'SUMMARY:Choir',
      'DTSTART:20300302T150000Z',
      'DTEND:20300302T160000Z',
      'RRULE:FREQ=WEEKLY;UNTIL=20300330T235959Z',
      'EXDATE:20300309T150000Z',
      'EXDATE:20300316T150000Z',
    ];
    const store = useCalendarFileImportStore();
    await store.chooseFile(calendarFile(5, [SERIES]));
    expect(store.selectedActivityCount).toBe(8);
    const result = await store.commit();
    expect(result).toMatchObject({ kind: 'ok', tally: { events: 6, children: 2 } });
    expect(store.phase).toBe('done');

    const calls = createFileImportedMock.mock.calls as Array<
      [
        Array<{ id: string; activity: { parentActivityId?: string; importId?: string } }>,
        Record<string, unknown>,
      ]
    >;
    expect(calls.length).toBeGreaterThan(1);
    for (const [entries] of calls) {
      expect(entries.length).toBeLessThanOrEqual(4);
      for (const e of entries) {
        if (e.activity.parentActivityId) {
          expect(entries.some((m) => m.id === e.activity.parentActivityId)).toBe(true);
        }
      }
    }
    const stamps = new Set(calls.map(([, opts]) => opts.stampedAt));
    expect(stamps.size).toBe(1);
    expect(calls[0]![1].importRecord).toMatchObject({
      fileName: FILE_NAME,
      sourceApp: 'apple',
      importedBy: 'me',
      importedAt: [...stamps][0],
    });
    expect(calls.slice(1).every(([, opts]) => !opts.importRecord)).toBe(true);
    const importIds = new Set(
      calls.flatMap(([entries]) => entries.map((e) => e.activity.importId))
    );
    expect(importIds).toEqual(new Set([(calls[0]![1].importRecord as { id: string }).id]));
    expect(loadActivitiesMock).toHaveBeenCalledTimes(1);
  });

  it('reports a partial save, then finishes the rest under the same import', async () => {
    const store = useCalendarFileImportStore();
    await store.chooseFile(calendarFile(7));
    createFileImportedMock
      .mockImplementationOnce(async (entries: Array<{ id: string }>) => {
        for (const e of entries) written.add(e.id);
        return { activities: entries, staleLinksRemoved: 0 };
      })
      .mockImplementationOnce(async () => {
        throw new Error('write failed');
      });

    expect(await store.commit()).toEqual({ kind: 'partial', saved: 4, total: 7 });
    expect(store.phase).toBe('reviewing');
    expect(store.message).toEqual({
      key: 'calendarFile.error.partial',
      params: { saved: 4, total: 7 },
    });
    expect(store.alreadyHere).toHaveLength(4);
    expect(store.candidates).toHaveLength(3);
    expect(loadActivitiesMock).toHaveBeenCalledTimes(1);
    expect(reportErrorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        context: expect.objectContaining({ error_code: 'batch-write-threw', stage: 1 }),
      })
    );

    const firstStamp = createFileImportedMock.mock.calls[0]![1].stampedAt;
    expect(await store.commit()).toMatchObject({ kind: 'ok', tally: { events: 3 } });
    const retry = createFileImportedMock.mock.calls.at(-1)!;
    expect(retry[1].stampedAt).toBe(firstStamp);
    expect(retry[1].importRecord).toBeUndefined();
  });

  it('an unverified chunk is reported critical and counted as saved', async () => {
    const store = useCalendarFileImportStore();
    await store.chooseFile(calendarFile(2));
    createFileImportedMock.mockImplementationOnce(async (entries: Array<{ id: string }>) => {
      for (const e of entries) written.add(e.id);
      throw new ImportNotVisibleError(2, 2);
    });
    expect(await store.commit()).toEqual({ kind: 'unverified', saved: 2, total: 2 });
    expect(reportErrorMock).toHaveBeenCalledWith(expect.objectContaining({ severity: 'critical' }));
  });

  it('re-checks instead of committing when the connected calendars changed', async () => {
    const store = useCalendarFileImportStore();
    await store.chooseFile(calendarFile(2));
    connectionsMock.mockResolvedValue([CONN]);
    expect(await store.commit()).toEqual({ kind: 'rechecked' });
    expect(listEventsForImportMock).toHaveBeenCalledTimes(1);
    expect(createFileImportedMock).not.toHaveBeenCalled();
    expect(await store.commit()).toMatchObject({ kind: 'ok' });
  });

  it('refuses over the cap, and when the viewer cannot manage the pod', async () => {
    const store = useCalendarFileImportStore();
    await store.chooseFile(calendarFile(11));
    expect(store.overCap).toBe(true);
    expect(await store.commit()).toEqual({ kind: 'capped' });
    expect(store.message).toEqual({ key: 'calendarFile.error.tooMany', params: { max: 10 } });
    store.toggle(store.candidates[0]!.key);
    expect(store.overCap).toBe(false);
    canManagePod.value = false;
    expect(await store.commit()).toEqual({ kind: 'forbidden' });
    expect(createFileImportedMock).not.toHaveBeenCalled();
  });

  it('applies choices: untick, select-all over given keys, category, assignees', async () => {
    const store = useCalendarFileImportStore();
    await store.chooseFile(calendarFile(3));
    const keys = store.candidates.map((c) => c.key);
    store.toggleAll(keys);
    expect(store.selectedCount).toBe(0);
    store.toggleAll(keys);
    expect(store.selectedCount).toBe(3);
    store.toggle(keys[2]!);
    store.setCategory(keys[0]!, 'music');
    expect(store.categoryFor(keys[0]!)).toBe('music');
    store.setAssignees(['mum', 'mum']);
    await store.commit();
    const entries = createFileImportedMock.mock.calls.flatMap(
      (c) => c[0] as Array<{ id: string; activity: { category: string; assigneeIds: string[] } }>
    );
    expect(entries.map((e) => e.id)).not.toContain(keys[2]);
    expect(entries.find((e) => e.id === keys[0])!.activity).toMatchObject({
      category: 'music',
      assigneeIds: ['mum'],
    });
  });

  it('brings an unsupported repeat in as one-time on request', async () => {
    const ODD = [
      'UID:odd@example.test',
      'SUMMARY:Odd repeat',
      'DTSTART:20300301T150000Z',
      'DTEND:20300301T160000Z',
      'RRULE:FREQ=MONTHLY;BYSETPOS=-1;BYDAY=FR',
    ];
    const store = useCalendarFileImportStore();
    await store.chooseFile(calendarFile(1, [ODD]));
    expect(store.oneTimeAvailable['unsupported-repeat']).toBe(1);
    await store.includeAsOneTime('unsupported-repeat');
    expect(store.candidates.filter((c) => c.oneTime)).toHaveLength(1);
    expect(store.selectedCount).toBe(2);
  });

  it('logs a cut-off file, skipped lines, dropped dates and duplicate UIDs as counts', async () => {
    // Two events share a UID (one dropped by the planner), one EXDATE names no occurrence,
    // one line cannot be split, and the file stops inside an open event.
    const lines = [
      'BEGIN:VCALENDAR',
      'PRODID:-//Apple Inc.//macOS//EN',
      'BEGIN:VEVENT',
      'UID:dup@example.test',
      'SUMMARY:First',
      'DTSTART:20300310T150000Z',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:dup@example.test',
      'SUMMARY:Second',
      'DTSTART:20300311T150000Z',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:weekly@example.test',
      'SUMMARY:Weekly',
      'DTSTART:20300304T150000Z',
      'RRULE:FREQ=WEEKLY',
      'EXDATE:20300305T150000Z',
      'no colon on this line',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:cut@example.test',
      'SUMMARY:Cut off',
    ];
    const store = useCalendarFileImportStore();
    await store.chooseFile(new File([lines.join('\r\n')], FILE_NAME));
    expect(store.phase).toBe('reviewing');
    expect(store.incomplete).toBe(true);
    const ctxOf = (action: string) =>
      everyLogged().find((e) => (e.context as Record<string, unknown>).action === action)!
        .context as Record<string, unknown>;
    expect(ctxOf('file_read').detail).toBe(
      'apple|incomplete:1|skipped_lines:1|dropped_exceptions:1'
    );
    expect(String(ctxOf('file_plan').detail)).toMatch(/\|duplicate_uids:1\|own_by_notes:0$/);

    // A new file clears the flag.
    await store.chooseFile(calendarFile(1));
    expect(store.incomplete).toBe(false);
  });

  it('counts repeat refusals by rule and stale links removed by the commit', async () => {
    const odd = (uid: string, rule: string[]) => [
      `UID:${uid}@example.test`,
      'SUMMARY:Odd repeat',
      'DTSTART:20300301T150000Z',
      'DTEND:20300301T160000Z',
      ...rule,
    ];
    const store = useCalendarFileImportStore();
    await store.chooseFile(
      calendarFile(1, [
        odd('a', ['RRULE:FREQ=MONTHLY;BYSETPOS=-1;BYDAY=FR']),
        odd('b', ['RRULE:FREQ=WEEKLY;BYSETPOS=1;BYDAY=FR']),
        odd('c', ['RRULE:FREQ=WEEKLY', 'RDATE:20300320T150000Z']),
      ])
    );
    const lastCtx = (action: string) =>
      logEventMock.mock.calls
        .map((c) => (c[0] as { context: Record<string, unknown> }).context)
        .filter((c) => c.action === action)
        .at(-1)!;
    expect(lastCtx('file_cannot')).toMatchObject({
      error_code: 'unsupported-repeat',
      count: 3,
      detail: 'refusals:extra-date-lines=1,unsupported-parts=2',
    });

    createFileImportedMock.mockImplementation(async (entries: Array<{ id: string }>) => {
      for (const e of entries) written.add(e.id);
      return { activities: entries, staleLinksRemoved: 1 };
    });
    expect(await store.commit()).toMatchObject({ kind: 'ok' });
    const calls = createFileImportedMock.mock.calls.length;
    expect(String(lastCtx('file_commit').detail).endsWith(`|stale_links_removed:${calls}`)).toBe(
      true
    );
  });

  it('logs only allowlisted keys and never the file name or a UID', async () => {
    connectionsMock.mockResolvedValue([CONN]);
    const store = useCalendarFileImportStore();
    await store.chooseFile(calendarFile(2));
    await store.commit();
    const logged = everyLogged().filter((e) => e.surface === 'calendar-import');
    expect(logged.length).toBeGreaterThan(0);
    for (const e of logged) {
      const ctx = e.context as Record<string, unknown>;
      expect(ctx.kind).toBe('file');
      for (const k of Object.keys(ctx)) expect(ALLOWED_CONTEXT_KEYS.has(k)).toBe(true);
      const text = JSON.stringify(e);
      expect(text).not.toContain('secret-family-name');
      expect(text).not.toContain('@example.test');
    }
  });
});

// ── The device-calendar source (plan 2026-12-09, Testing Plan item 2) ─────────────────────

const DAY_MS = 86_400_000;
/** Whole hours, `days` from now: always inside the read's range and the default look-back. */
function soonMs(days: number): number {
  return Math.floor((Date.now() + days * DAY_MS) / 3_600_000) * 3_600_000;
}

/** A timed one-off EventKit record, as the plugin returns it. */
function deviceEvent(i: number, over: Record<string, unknown> = {}): Record<string, unknown> {
  const start = soonMs(10 + i);
  return {
    kind: 'event',
    detached: false,
    calendarId: 'cal-family',
    externalId: `dev-${i}@example.test`,
    title: `Device event ${i}`,
    notes: '',
    location: '',
    isAllDay: false,
    status: 'confirmed',
    startMs: start,
    endMs: start + 3_600_000,
    tzid: 'UTC',
    ...over,
  };
}

const CALENDARS = [
  {
    id: 'cal-family',
    title: 'Secret Family Calendar',
    account: 'iCloud',
    accountKind: 'caldav',
    kind: 'normal' as const,
    colorHex: '#1BADF8',
  },
  {
    id: 'cal-kids',
    title: 'Kids',
    account: 'iCloud',
    accountKind: 'caldav',
    kind: 'normal' as const,
    colorHex: null,
  },
];

function readReply(records: unknown[], over: Record<string, unknown> = {}) {
  return { records, truncated: false, missingCalendars: 0, ...over };
}

function deviceStore() {
  const store = useCalendarFileImportStore();
  store.open('device');
  return store;
}

function loggedCtx(action: string): Record<string, unknown> | undefined {
  return everyLogged()
    .map((e) => e.context as Record<string, unknown>)
    .filter((c) => c.action === action)
    .at(-1);
}

describe('calendarFileImportStore: from the calendars on this device', () => {
  beforeEach(() => {
    device.readEvents.mockReset();
    device.adapterThrows = false;
  });

  it('reads the chosen calendars once over the padded range and reaches review', async () => {
    device.readEvents.mockResolvedValue(readReply([deviceEvent(0), deviceEvent(1)]));
    const store = deviceStore();
    expect(await store.chooseDeviceCalendars(CALENDARS)).toBe('ok');

    expect(device.readEvents).toHaveBeenCalledTimes(1);
    const [opts] = device.readEvents.mock.calls[0]! as [
      {
        calendarIds: string[];
        startMs: number;
        endMs: number;
        maxRecords: number;
        maxTextChars: number;
      },
    ];
    expect(opts.calendarIds).toEqual(['cal-family', 'cal-kids']);
    expect(opts.maxRecords).toBe(20_000);
    expect(opts.maxTextChars).toBe(65_536);
    // 12 months back and 24 ahead (home zone UTC here), each padded by two days.
    const back = (Date.now() - opts.startMs) / DAY_MS;
    const ahead = (opts.endMs - Date.now()) / DAY_MS;
    expect(back).toBeGreaterThan(365);
    expect(back).toBeLessThan(370);
    expect(ahead).toBeGreaterThan(731);
    expect(ahead).toBeLessThan(736);

    expect(store.phase).toBe('reviewing');
    expect(store.sourceApp).toBe('apple');
    expect(store.fileName).toBe('Secret Family Calendar, Kids');
    expect(store.candidates.map((c) => c.draft.title)).toEqual([
      'Device event 0',
      'Device event 1',
    ]);
    expect(loggedCtx('device_read')).toEqual({
      action: 'device_read',
      kind: 'device',
      count: 2,
      format: 'eventkit',
      detail:
        'series:0|detached:0|oneoff:2|empty_ids:0|duplicate_ids:0|series_guessed:0|malformed:0|rule_mismatch:0|missing_calendars:0|calendars:2',
    });
    expect(loggedCtx('file_plan')).toMatchObject({ kind: 'device', count: 2 });
    expect(String(loggedCtx('file_plan')!.detail)).toMatch(/\|own_by_notes:0$/);
    expect(device.perfRecord).toHaveBeenCalledWith('calendar-device.read', expect.any(Number), {
      perf_entity_count: 2,
    });

    // The import record is named by its calendars and says Apple.
    expect(await store.commit()).toMatchObject({ kind: 'ok', tally: { events: 2 } });
    expect(createFileImportedMock.mock.calls[0]![1]).toMatchObject({
      importRecord: { fileName: 'Secret Family Calendar, Kids', sourceApp: 'apple' },
    });
  });

  it('caps a long list of calendar titles as the import name', async () => {
    device.readEvents.mockResolvedValue(readReply([deviceEvent(0)]));
    const many = Array.from({ length: 12 }, (_, i) => ({
      ...CALENDARS[1]!,
      id: `c${i}`,
      title: `Calendar number ${i}`,
    }));
    const store = deviceStore();
    await store.chooseDeviceCalendars([{ ...CALENDARS[0]!, title: '  ' }, ...many]);
    expect(store.fileName!.length).toBeLessThanOrEqual(80);
    expect(store.fileName!.startsWith('Calendar number 0, ')).toBe(true);
    expect(store.fileName!.endsWith('…')).toBe(true);
  });

  it('a refused read resolves not-authorized, back at choose with no message and no report', async () => {
    device.readEvents.mockRejectedValue({ code: 'not-authorized', message: 'not-authorized' });
    const store = deviceStore();
    expect(await store.chooseDeviceCalendars(CALENDARS)).toBe('not-authorized');
    expect(store.phase).toBe('idle');
    expect(store.message).toBeNull();
    expect(reportErrorMock).not.toHaveBeenCalled();
    expect(loggedCtx('device_read_failed')).toEqual({
      action: 'device_read_failed',
      kind: 'device',
      error_code: 'not-authorized',
    });
  });

  it('a read whose calendars have all left the device resolves stale with a message, unreported', async () => {
    device.readEvents.mockRejectedValue({ code: 'no-calendars', message: 'no-calendars' });
    const store = deviceStore();
    expect(await store.chooseDeviceCalendars(CALENDARS)).toBe('stale');
    expect(store.phase).toBe('idle');
    expect(store.message).toEqual({ key: 'calendarDevice.error.changed' });
    expect(reportErrorMock).not.toHaveBeenCalled();
    expect(loggedCtx('device_read_failed')).toEqual({
      action: 'device_read_failed',
      kind: 'device',
      error_code: 'no-calendars',
      count: CALENDARS.length,
    });
  });

  it('a failed read shows the device message and is reported with its code', async () => {
    const error = { code: 'read-failed', message: 'read-failed' };
    device.readEvents.mockRejectedValue(error);
    const store = deviceStore();
    expect(await store.chooseDeviceCalendars(CALENDARS)).toBe('failed');
    expect(store.phase).toBe('idle');
    expect(store.message).toEqual({ key: 'calendarDevice.error.unreadable' });
    expect(reportErrorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'calendar-import',
        severity: 'error',
        error,
        context: { action: 'device_read_failed', kind: 'device', error_code: 'read-failed' },
      })
    );
    expect(String(reportErrorMock.mock.calls[0]![0].message)).toMatch(/^calendar device import:/);
  });

  it('a cut-off read is never planned: fewer calendars, please', async () => {
    device.readEvents.mockResolvedValue(
      readReply([deviceEvent(0)], { truncated: true, missingCalendars: 1 })
    );
    const store = deviceStore();
    expect(await store.chooseDeviceCalendars(CALENDARS)).toBe('failed');
    expect(store.phase).toBe('idle');
    expect(store.plan).toBeNull();
    expect(store.message).toEqual({ key: 'calendarDevice.error.tooMany' });
    expect(reportErrorMock).not.toHaveBeenCalled();
    expect(logEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'warn',
        context: {
          action: 'device_read_failed',
          kind: 'device',
          error_code: 'truncated',
          count: 1,
          detail: 'missing_calendars:1|calendars:2',
        },
      })
    );
    expect(loggedCtx('device_read')).toBeUndefined();
  });

  it('no events in range is a plain empty state, logged as a read of 0, never a rejection', async () => {
    device.readEvents.mockResolvedValue(readReply([]));
    const store = deviceStore();
    expect(await store.chooseDeviceCalendars(CALENDARS)).toBe('ok');
    expect(store.phase).toBe('idle');
    expect(store.message).toEqual({ key: 'calendarDevice.empty' });
    expect(logEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'info',
        context: {
          action: 'device_read',
          kind: 'device',
          count: 0,
          format: 'eventkit',
          detail: 'missing_calendars:0|calendars:2',
        },
      })
    );
    expect(loggedCtx('file_rejected')).toBeUndefined();
    expect(reportErrorMock).not.toHaveBeenCalled();
  });

  it('an adapter that throws is reported as the reader throwing', async () => {
    device.readEvents.mockResolvedValue(readReply([deviceEvent(0)]));
    device.adapterThrows = true;
    const store = deviceStore();
    expect(await store.chooseDeviceCalendars(CALENDARS)).toBe('failed');
    expect(store.phase).toBe('idle');
    expect(store.message).toEqual({ key: 'calendarDevice.error.unreadable' });
    expect(reportErrorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        message: 'calendar device import: the reader threw; nothing was read or written',
        context: { action: 'file_parse_failed', kind: 'device' },
      })
    );
  });

  it('every record malformed fails as malformed, with the counts; a non-list reply too', async () => {
    device.readEvents.mockResolvedValue(readReply([{ kind: 'event' }, 'nonsense']));
    const store = deviceStore();
    expect(await store.chooseDeviceCalendars(CALENDARS)).toBe('failed');
    expect(store.message).toEqual({ key: 'calendarDevice.error.unreadable' });
    expect(reportErrorMock.mock.calls[0]![0].context).toMatchObject({
      action: 'device_read_failed',
      kind: 'device',
      error_code: 'malformed',
      count: 2,
    });
    expect(String(reportErrorMock.mock.calls[0]![0].context.detail)).toMatch(/\|malformed:2\|/);

    reportErrorMock.mockClear();
    device.readEvents.mockResolvedValue({ truncated: false });
    expect(await store.chooseDeviceCalendars(CALENDARS)).toBe('failed');
    expect(reportErrorMock.mock.calls[0]![0].context).toMatchObject({ error_code: 'malformed' });
  });

  it('some malformed records are counted and the rest still import', async () => {
    device.readEvents.mockResolvedValue(
      readReply([deviceEvent(0), { kind: 'series' }], { missingCalendars: 1 })
    );
    const store = deviceStore();
    expect(await store.chooseDeviceCalendars(CALENDARS)).toBe('ok');
    expect(store.candidates).toHaveLength(1);
    expect(String(loggedCtx('device_read')!.detail)).toMatch(
      /\|malformed:1\|rule_mismatch:0\|missing_calendars:1\|calendars:2$/
    );
  });

  it('a read overtaken by closing or by a newer read lands nowhere', async () => {
    let finish!: (v: unknown) => void;
    device.readEvents.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const store = deviceStore();
    const first = store.chooseDeviceCalendars(CALENDARS);
    expect(store.phase).toBe('reading');

    // A newer read of one calendar finishes first.
    device.readEvents.mockResolvedValueOnce(readReply([deviceEvent(5)]));
    expect(await store.chooseDeviceCalendars([CALENDARS[1]!])).toBe('ok');
    expect(store.fileName).toBe('Kids');

    finish(readReply([deviceEvent(0), deviceEvent(1)]));
    expect(await first).toBe('failed');
    expect(store.fileName).toBe('Kids');
    expect(store.candidates.map((c) => c.draft.title)).toEqual(['Device event 5']);
    expect(
      everyLogged().filter((e) => (e.context as { action?: string }).action === 'device_read')
    ).toHaveLength(1);

    // Closing mid-read discards it too.
    let late!: (v: unknown) => void;
    device.readEvents.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    const third = store.chooseDeviceCalendars(CALENDARS);
    store.reset();
    late(readReply([deviceEvent(0)]));
    expect(await third).toBe('failed');
    expect(store.phase).toBe('idle');
    expect(store.plan).toBeNull();
  });

  it('the review re-plans from one read when the look-back changes', async () => {
    const old = soonMs(-200);
    device.readEvents.mockResolvedValue(
      readReply([deviceEvent(0), deviceEvent(1, { startMs: old, endMs: old + 3_600_000 })])
    );
    const store = deviceStore();
    await store.chooseDeviceCalendars(CALENDARS);
    expect(store.candidates).toHaveLength(2);
    await store.setRange(3);
    expect(store.candidates).toHaveLength(1);
    expect(store.outOfRange).toBe(1);
    expect(device.readEvents).toHaveBeenCalledTimes(1);
  });

  it('logs only allowlisted keys with kind device, never a calendar title or a UID', async () => {
    connectionsMock.mockResolvedValue([CONN]);
    device.readEvents.mockResolvedValueOnce(readReply([deviceEvent(0), deviceEvent(1)]));
    const store = deviceStore();
    await store.chooseDeviceCalendars(CALENDARS);
    await store.commit();
    device.readEvents.mockRejectedValueOnce({ code: 'read-failed' });
    await store.chooseDeviceCalendars(CALENDARS);
    device.readEvents.mockResolvedValueOnce(readReply([deviceEvent(0)], { truncated: true }));
    await store.chooseDeviceCalendars(CALENDARS);

    const logged = everyLogged().filter((e) => e.surface === 'calendar-import');
    const actions = new Set(logged.map((e) => (e.context as { action: string }).action));
    for (const a of [
      'device_read',
      'file_plan',
      'file_remote_check',
      'file_commit',
      'device_read_failed',
    ]) {
      expect(actions.has(a)).toBe(true);
    }
    for (const e of logged) {
      const ctx = e.context as Record<string, unknown>;
      expect(ctx.kind).toBe('device');
      for (const k of Object.keys(ctx)) expect(ALLOWED_CONTEXT_KEYS.has(k)).toBe(true);
      const text = JSON.stringify(e);
      expect(text).not.toContain('Secret Family');
      expect(text).not.toContain('@example.test');
    }
  });

  it('opening for a file again logs and words things for a file', async () => {
    device.readEvents.mockResolvedValue(readReply([]));
    const store = deviceStore();
    await store.chooseDeviceCalendars(CALENDARS);
    store.open();
    logEventMock.mockClear();
    await store.chooseFile(new File(['BEGIN:VCALENDAR\r\nEND:VCALENDAR'], FILE_NAME));
    expect(store.message).toEqual({ key: 'calendarFile.error.empty' });
    expect(loggedCtx('file_rejected')).toMatchObject({ kind: 'file', error_code: 'empty' });
  });
});
