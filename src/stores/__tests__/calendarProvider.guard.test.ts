/**
 * The unknown-provider guard (#157, Requirement 6; plan Testing Plan item 5).
 *
 * A connection, view account or viewed calendar whose `provider` this build does not
 * register was written by a NEWER build. This build must leave it alone: no push, no
 * import, no view read, no clash read, no disconnect cleanup, not listed, and the skip
 * logged ONCE per record. A viewed calendar whose account record is MISSING is not an
 * unknown provider: it is kept (it shows as needing a reconnect, as before).
 *
 * Real stores over the real doc layer (inline backend); the Google client is a stub, so
 * any read or write the guard let through would show up as a stub call, and any lookup
 * of the unknown provider as a `provider-missing` report.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { installInlineBackend } from '@/services/automerge/worker/__tests__/inlineHarness';
import { toISODateString } from '@/utils/date';
import { createActivity } from '@/services/automerge/repositories/activityRepository';
import {
  createCalendarConnection,
  createCalendarEventLink,
  getAllCalendarConnections,
  getCalendarConnectionById,
  getCalendarEventLinksForConnection,
} from '@/services/automerge/repositories/calendarRepository';
import {
  createCalendarViewAccount,
  createViewedCalendar,
  getAllCalendarViewAccounts,
  getAllViewedCalendars,
  getViewedCalendarById,
} from '@/services/automerge/repositories/calendarViewRepository';
import { makeCalendarClientStub } from '@/services/calendar/__tests__/fakeCalendarClient';
import {
  createFakeDeviceProvider,
  TEST_DEVICE_PROVIDER_ID,
} from '@/services/calendar/providers/__tests__/fakeDeviceProvider';
import { deterministicEventId } from '@/services/calendar/providers/google/deterministicEventId';
import {
  authFor,
  clientFor,
  providerFor,
  registerCalendarProviderForTesting,
  unregisterCalendarProviderForTesting,
  resetCalendarClients,
  setCalendarClientForTesting,
} from '@/services/calendar/providers/registry';
import { NEUTRAL_MEMBER_COLOR } from '@/constants/memberColors';
import type {
  CalendarConnection,
  CalendarProvider,
  CreateFamilyActivityInput,
} from '@/types/models';

const h = vi.hoisted(() => ({
  logEvent: vi.fn(),
  reportError: vi.fn(),
  revokeGrant: vi.fn(async () => ({ ok: true, reason: 'revoked' })),
  connectGoogleCalendar: vi.fn(),
  completeCalendarRedirectAuth: vi.fn(async (_kind: string): Promise<unknown> => null),
}));

vi.mock('@/services/telemetry', () => ({ logEvent: h.logEvent }));
vi.mock('@/utils/errorReporter', () => ({ reportError: h.reportError }));
vi.mock('@/services/google/googleRevoke', () => ({
  revokeGrant: h.revokeGrant,
  logTokenLifecycle: vi.fn(),
}));
vi.mock('@/services/google/googleAuth', () => ({
  shouldUseRedirectAuth: () => false,
  getGoogleAccountEmail: () => null,
}));
vi.mock('@/services/calendar/providers/google/calendarAuth', () => ({
  connectGoogleCalendar: h.connectGoogleCalendar,
  startCalendarRedirectAuth: vi.fn(async () => {}),
  completeCalendarRedirectAuth: h.completeCalendarRedirectAuth,
}));
// The stores' registry lookups, spied, so a lookup of the unknown provider is visible.
vi.mock('@/services/calendar/providers/registry', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/services/calendar/providers/registry')>();
  return {
    ...real,
    providerFor: vi.fn(real.providerFor),
    clientFor: vi.fn(real.clientFor),
    authFor: vi.fn(real.authFor),
  };
});

import { useCalendarSyncStore } from '../calendarSyncStore';
import { useCalendarViewStore } from '../calendarViewStore';
import { useCalendarClashStore } from '../calendarClashStore';
import { useCalendarImportStore } from '../calendarImportStore';

const UNKNOWN = 'unregistered-test-provider' as unknown as CalendarProvider;
const OWNED = 'https://www.googleapis.com/auth/calendar.events.owned';
const LIST = 'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
const READONLY = 'https://www.googleapis.com/auth/calendar.events.readonly';

const stub = {
  createEvent: vi.fn(async (_c: string, _cal: string, activityId: string) =>
    deterministicEventId(activityId)
  ),
  updateEvent: vi.fn(async () => {}),
  deleteEvent: vi.fn(async () => {}),
  eventExists: vi.fn(async () => true),
  listEventTimes: vi.fn(async (_connectionId: string) => []),
  listEventsForView: vi.fn(async () => ({ events: [], truncated: false })),
  listEventsForImport: vi.fn(async () => ({ events: [], truncated: false })),
  listCalendars: vi.fn(async () => []),
  invalidateConnection: vi.fn(),
};

/** Every connection id / account id a stub method was called with (first argument). */
function stubCallIds(): string[] {
  return Object.values(stub).flatMap((fn) =>
    (fn as unknown as { mock: { calls: unknown[][] } }).mock.calls.map((c) => String(c[0]))
  );
}

function todayYmd(): string {
  return toISODateString(new Date()).slice(0, 10);
}

function activityInput(): CreateFamilyActivityInput {
  return {
    title: 'Soccer practice',
    date: todayYmd(),
    recurrence: 'none',
    category: 'sports',
    feeSchedule: 'none',
    reminderMinutes: 0,
    isActive: true,
    createdBy: 'm0',
  } as unknown as CreateFamilyActivityInput;
}

async function seedConnection(
  provider: CalendarProvider,
  over: Partial<CalendarConnection> = {}
): Promise<CalendarConnection> {
  return createCalendarConnection({
    provider,
    accountEmail: `${provider}@example.com`,
    destinationCalendarId: `${provider}-calendar`,
    refreshToken: `rt-${provider}`,
    grantedScopes: [OWNED, LIST],
    status: 'ok',
    ...over,
  });
}

async function seedViewed(provider: CalendarProvider, calendarId: string) {
  const account = await createCalendarViewAccount({
    provider,
    accountEmail: `viewer-${provider}@example.com`,
    refreshToken: `view-rt-${provider}`,
    grantedScopes: [READONLY, LIST],
  });
  const calendar = await createViewedCalendar({
    viewAccountId: account.id,
    calendarId,
    name: `${provider} calendar`,
    accessRole: 'reader',
    detailLevel: 'details',
    color: NEUTRAL_MEMBER_COLOR,
    inBriefing: false,
    inWidgets: false,
  });
  return { account, calendar };
}

/** The `context.action` of every logged event, in order. */
function loggedActions(): unknown[] {
  return h.logEvent.mock.calls.map(
    ([e]) => (e as { context?: { action?: unknown } }).context?.action
  );
}

function skipLogs(): Array<Record<string, unknown>> {
  return h.logEvent.mock.calls
    .map(([e]) => e as { surface: string; level: string; message: string; context: object })
    .filter((e) => e.surface === 'calendar-provider')
    .map((e) => ({ level: e.level, message: e.message, ...e.context }));
}

/** No store looked the unknown provider up, and nothing reported it missing. */
function expectUnknownNeverResolved(): void {
  const ids = [
    ...vi.mocked(providerFor).mock.calls.map(([id]) => id),
    ...vi.mocked(authFor).mock.calls.map(([id]) => id),
    ...vi.mocked(clientFor).mock.calls.map(([record]) => record.provider),
  ];
  expect(ids).not.toContain(UNKNOWN);
  const missing = h.reportError.mock.calls.filter(
    ([e]) => (e as { surface?: string }).surface === 'calendar-provider'
  );
  expect(missing).toEqual([]);
}

beforeEach(async () => {
  setActivePinia(createPinia());
  await installInlineBackend();
  resetCalendarClients();
  localStorage.setItem('beanies:flag:googleCalendarSync', 'true');
  localStorage.setItem('beanies:flag:viewOnlyCalendars', 'true');
  localStorage.setItem('beanies:flag:calendarClashNudge', 'true');
  vi.clearAllMocks();
  setCalendarClientForTesting(makeCalendarClientStub(stub));
});

afterEach(() => {
  const view = useCalendarViewStore();
  view.stop();
  view.$dispose();
  useCalendarSyncStore().stop();
  setCalendarClientForTesting(null);
  resetCalendarClients();
  localStorage.clear();
});

describe('unknown-provider guard (#157)', () => {
  it('lists none of the records, and logs each skip once', async () => {
    const google = await seedConnection('google');
    await seedConnection(UNKNOWN);
    const viewedGoogle = await seedViewed('google', 'family@group.calendar.google.com');
    await seedViewed(UNKNOWN, 'their-calendar-id');

    const sync = useCalendarSyncStore();
    const view = useCalendarViewStore();
    expect(sync.connections.map((c) => c.id)).toEqual([google.id]);
    expect(view.accounts.map((a) => a.id)).toEqual([viewedGoogle.account.id]);
    expect(view.calendars.map((c) => c.id)).toEqual([viewedGoogle.calendar.id]);

    // A doc change re-runs every computed: still listed nowhere, still logged once.
    await createActivity(activityInput());
    expect(sync.connections).toHaveLength(1);
    expect(view.accounts).toHaveLength(1);
    expect(view.calendars).toHaveLength(1);

    const message = 'Skipped a calendar record from a newer build';
    const byKind = skipLogs().sort((a, b) => String(a.kind).localeCompare(String(b.kind)));
    expect(byKind).toEqual([
      {
        level: 'info',
        message,
        action: 'unsupported-provider-skipped',
        kind: 'connection',
        detail: 'unregistered-test-provider',
      },
      {
        level: 'info',
        message,
        action: 'unsupported-provider-skipped',
        kind: 'view-account',
        detail: 'unregistered-test-provider',
      },
      {
        level: 'info',
        message,
        action: 'unsupported-provider-skipped',
        kind: 'viewed-calendar',
        detail: 'unregistered-test-provider',
      },
    ]);
    expectUnknownNeverResolved();
  });

  it('pushes nothing to it, while a Google connection beside it still syncs', async () => {
    const google = await seedConnection('google');
    const unknown = await seedConnection(UNKNOWN);
    await createActivity(activityInput());

    const sync = useCalendarSyncStore();
    await sync.syncNow();
    expect(await sync.syncNow(unknown.id)).toBe('skipped');

    expect(stub.createEvent).toHaveBeenCalledTimes(1);
    expect(stubCallIds().every((id) => id === google.id)).toBe(true);
    expect(await getCalendarEventLinksForConnection(unknown.id)).toEqual([]);
    const after = await getCalendarConnectionById(unknown.id);
    expect(after?.lastReconciledAt).toBeUndefined();
    expect(after?.status).toBe('ok');
    expectUnknownNeverResolved();
    expect(skipLogs().filter((l) => l.kind === 'connection')).toHaveLength(1);
  });

  it('never cleans up a disconnecting record: no deletes, no revoke, the record and links stay', async () => {
    const unknown = await seedConnection(UNKNOWN, { status: 'disconnecting' });
    const activity = await createActivity(activityInput());
    await createCalendarEventLink({
      connectionId: unknown.id,
      activityId: activity.id,
      googleEventId: 'their-own-event-id',
      lastPushedHash: 'h',
      lastPushedAt: new Date().toISOString(),
    });

    const sync = useCalendarSyncStore();
    await sync.syncNow(); // reconcileAll sweeps disconnecting connections
    expect(await sync.syncNow(unknown.id)).toBe('skipped');

    expect(stub.deleteEvent).not.toHaveBeenCalled();
    expect(h.revokeGrant).not.toHaveBeenCalled();
    expect(await getCalendarConnectionById(unknown.id)).toBeDefined();
    expect(await getCalendarEventLinksForConnection(unknown.id)).toHaveLength(1);
    expectUnknownNeverResolved();
  });

  it('disconnect leaves it byte-for-byte unchanged (never parked disconnecting) and reports not complete', async () => {
    const unknown = await seedConnection(UNKNOWN);
    const before = JSON.stringify(await getCalendarConnectionById(unknown.id));
    const sync = useCalendarSyncStore();

    expect(await sync.disconnect(unknown.id)).toBe(false);

    const after = await getCalendarConnectionById(unknown.id);
    expect(after?.status).toBe('ok');
    expect(JSON.stringify(after)).toBe(before);
    expect(stub.deleteEvent).not.toHaveBeenCalled();
    expect(h.revokeGrant).not.toHaveBeenCalled();
    expectUnknownNeverResolved();
  });

  it('a redirect resume naming its id neither writes the consent onto it nor creates a connection', async () => {
    const unknown = await seedConnection(UNKNOWN);
    const before = JSON.stringify(await getCalendarConnectionById(unknown.id));
    h.completeCalendarRedirectAuth.mockResolvedValueOnce({
      status: 'connected',
      email: 'someone@example.com',
      refreshToken: 'rt-fresh',
      grantedScopes: [OWNED, LIST],
    });
    const sync = useCalendarSyncStore();

    expect(await sync.resumeRedirectConnect(unknown.id)).toEqual({
      status: 'failed',
      code: 'cancelled',
      message: '',
    });

    const all = await getAllCalendarConnections();
    expect(all.map((c) => c.id)).toEqual([unknown.id]);
    expect(JSON.stringify(all[0])).toBe(before);
    expect(loggedActions()).toContain('finalize:provider-mismatch');
    expect(stub.createEvent).not.toHaveBeenCalled();
    expectUnknownNeverResolved();
  });

  it('a Google consent is never written onto a connection of another REGISTERED provider', async () => {
    const device = createFakeDeviceProvider();
    registerCalendarProviderForTesting(device.module);
    try {
      const other = await seedConnection(TEST_DEVICE_PROVIDER_ID as unknown as CalendarProvider);
      const before = JSON.stringify(await getCalendarConnectionById(other.id));
      h.completeCalendarRedirectAuth.mockResolvedValueOnce({
        status: 'connected',
        email: 'someone@example.com',
        refreshToken: 'rt-fresh',
        grantedScopes: [OWNED, LIST],
      });

      expect(await useCalendarSyncStore().resumeRedirectConnect(other.id)).toEqual({
        status: 'failed',
        code: 'cancelled',
        message: '',
      });

      const all = await getAllCalendarConnections();
      expect(all.map((c) => c.id)).toEqual([other.id]);
      expect(JSON.stringify(all[0])).toBe(before);
      expect(loggedActions()).toContain('finalize:provider-mismatch');
    } finally {
      unregisterCalendarProviderForTesting(TEST_DEVICE_PROVIDER_ID);
    }
  });

  it('reconnect, calendar listing and the destination name refuse it before any consent or read', async () => {
    const unknown = await seedConnection(UNKNOWN);
    const sync = useCalendarSyncStore();

    expect(await sync.reconnect(unknown.id)).toEqual({
      status: 'failed',
      code: 'cancelled',
      message: '',
    });
    expect(await sync.listCalendarsFor(unknown.id)).toEqual([]);
    expect(await sync.resolveDestinationName(unknown.id)).toBeNull();

    expect(h.connectGoogleCalendar).not.toHaveBeenCalled();
    expect(h.revokeGrant).not.toHaveBeenCalled();
    expect(stub.listCalendars).not.toHaveBeenCalled();
    const gone = h.logEvent.mock.calls.find(
      ([e]) => (e as { context?: { action?: string } }).context?.action === 'reconnect:gone'
    );
    expect(gone).toBeDefined();
    expectUnknownNeverResolved();
    expect(skipLogs().filter((l) => l.kind === 'connection')).toHaveLength(1);
  });

  it('imports nothing from it: the scan reads nothing and fails into its outer catch', async () => {
    const unknown = await seedConnection(UNKNOWN);
    const importStore = useCalendarImportStore();
    await importStore.open(unknown.id);
    expect(await importStore.scan()).toBe(false);
    expect(importStore.phase).toBe('choosing');
    expect(stub.listEventsForImport).not.toHaveBeenCalled();
    expect(stub.listCalendars).not.toHaveBeenCalled();
    expectUnknownNeverResolved();
  });

  it('reads no view-only events from it', async () => {
    const google = await seedViewed('google', 'family@group.calendar.google.com');
    await seedViewed(UNKNOWN, 'their-calendar-id');
    const view = useCalendarViewStore();
    await view.refresh();
    expect(stub.listEventsForView).toHaveBeenCalled();
    for (const [accountId, calendarId] of stub.listEventsForView.mock.calls as unknown as [
      string,
      string,
    ][]) {
      expect([accountId, calendarId]).toEqual([google.account.id, google.calendar.calendarId]);
    }
    expectUnknownNeverResolved();
  });

  it('reads no clash times from it', async () => {
    const google = await seedConnection('google');
    await seedConnection(UNKNOWN);
    const clash = useCalendarClashStore();
    expect(clash.isAvailable).toBe(true);
    await clash.ensureBusyForWindow('2026-06-10T00:00:00Z', '2026-06-11T00:00:00Z', []);
    expect(stub.listEventTimes).toHaveBeenCalledTimes(1);
    expect(stub.listEventTimes.mock.calls[0]![0]).toBe(google.id);
    expectUnknownNeverResolved();
  });

  it('removing a viewed calendar leaves the same calendar of an unknown provider alone', async () => {
    const shared = 'shared@group.calendar.google.com';
    const google = await seedViewed('google', shared);
    const unknown = await seedViewed(UNKNOWN, shared);
    const view = useCalendarViewStore();
    void view.calendars; // evaluate the guarded projection

    expect(await view.removeViewedCalendar(google.calendar.id)).toEqual({ status: 'removed' });

    const calendars = await getAllViewedCalendars();
    expect(calendars.map((c) => c.id)).toEqual([unknown.calendar.id]);
    const accounts = await getAllCalendarViewAccounts();
    expect(accounts.map((a) => a.id)).toEqual([unknown.account.id]);
    expectUnknownNeverResolved();
  });

  it('a settings change or removal by its id writes nothing, exactly like a missing record', async () => {
    const unknown = await seedViewed(UNKNOWN, 'their-calendar-id');
    const before = JSON.stringify(await getViewedCalendarById(unknown.calendar.id));
    const view = useCalendarViewStore();

    expect(await view.updateViewedCalendar(unknown.calendar.id, { inBriefing: true })).toEqual({
      status: 'failed',
      reason: 'not-found',
    });
    expect(await view.removeViewedCalendar(unknown.calendar.id)).toEqual({ status: 'removed' });

    expect(JSON.stringify(await getViewedCalendarById(unknown.calendar.id))).toBe(before);
    expect((await getAllViewedCalendars()).map((c) => c.id)).toEqual([unknown.calendar.id]);
    expect((await getAllCalendarViewAccounts()).map((a) => a.id)).toEqual([unknown.account.id]);
    // The not-found path's `gone` log, and no change or removal logged.
    const messages = h.logEvent.mock.calls.map(([e]) => (e as { message: string }).message);
    expect(messages).toContain('view calendar settings-change: its record is gone');
    expect(messages).not.toContain('view calendar settings-change');
    expect(loggedActions()).not.toContain('remove');
    expect(h.revokeGrant).not.toHaveBeenCalled();
    expectUnknownNeverResolved();
  });

  it('still updates a viewed calendar whose account record is missing', async () => {
    const orphan = await createViewedCalendar({
      viewAccountId: 'account-removed-elsewhere',
      calendarId: 'orphan@group.calendar.google.com',
      name: 'Orphan',
      accessRole: 'reader',
      detailLevel: 'details',
      color: NEUTRAL_MEMBER_COLOR,
      inBriefing: false,
      inWidgets: false,
    });
    const view = useCalendarViewStore();
    expect(await view.updateViewedCalendar(orphan.id, { inBriefing: true })).toEqual({
      status: 'updated',
    });
    expect((await getViewedCalendarById(orphan.id))?.inBriefing).toBe(true);
  });

  it('keeps a viewed calendar whose account record is missing (needs reconnect), and logs nothing for it', async () => {
    const orphan = await createViewedCalendar({
      viewAccountId: 'account-removed-elsewhere',
      calendarId: 'orphan@group.calendar.google.com',
      name: 'Orphan',
      accessRole: 'reader',
      detailLevel: 'details',
      color: NEUTRAL_MEMBER_COLOR,
      inBriefing: false,
      inWidgets: false,
    });
    const view = useCalendarViewStore();
    expect(view.calendars.map((c) => c.id)).toEqual([orphan.id]);
    await view.refresh();
    expect(view.calendarState(orphan.id)).toBe('needs_reconnect');
    expect(stub.listEventsForView).not.toHaveBeenCalled();
    expect(skipLogs()).toEqual([]);
  });
});
