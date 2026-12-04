/**
 * The calendar file import store (plan 2026-12-03, Testing Plan item 3): the real reader and
 * planner on invented calendar text; the repository, client and other stores mocked.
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
    expect(String(ctxOf('file_plan').detail)).toMatch(/\|duplicate_uids:1$/);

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
