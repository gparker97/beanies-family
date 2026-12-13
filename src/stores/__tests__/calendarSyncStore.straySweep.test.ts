/**
 * The stray sweep (plan 2026-12-13 section 4): an out-of-date copy of a beanies event (the
 * series Google splits off on a "This and following events" edit) is removed, but only
 * after the activity's own event was force re-pushed in the same sweep. Driven through the
 * real store over the shared client stub; titles and ids are invented.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { installInlineBackend } from '@/services/automerge/worker/__tests__/inlineHarness';
import { addDaysYmd, localToday } from '@/utils/date';
import {
  createActivity,
  deleteActivity,
  getAllActivities,
  updateActivity,
} from '@/services/automerge/repositories/activityRepository';
import {
  createCalendarConnection,
  createCalendarEventLink,
  getCalendarConnectionById,
  getCalendarEventLink,
  removeCalendarEventLinkById,
  updateCalendarConnection,
} from '@/services/automerge/repositories/calendarRepository';
import { deterministicEventId } from '@/services/calendar/providers/google/deterministicEventId';
import { makeCalendarClientStub } from '@/services/calendar/__tests__/fakeCalendarClient';
import { CalendarApiError, type SourceEvent } from '@/services/calendar/CalendarClient';
import { __setStoresAuthoritativeForTesting } from '@/services/automerge/loadMaintenance';
import { buildEventDescription } from '@/utils/calendar/eventDescription';
import { fillTemplate } from '@/utils/fillTemplate';
import { useCalendarSyncStore, setCalendarClientForTesting } from '../calendarSyncStore';
import { useActivityStore } from '../activityStore';
import { useTranslationStore } from '../translationStore';
import { reportError } from '@/utils/errorReporter';
import type { CreateFamilyActivityInput, FamilyActivity } from '@/types/models';

vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));

// The firehose, the toast and the poll, captured. Plain factories, not `importOriginal`
// partials (see calendarSyncStore.test.ts for why).
const fx = vi.hoisted(() => ({
  logEvent: vi.fn(),
  showToast: vi.fn(),
  poll: vi.fn((_cb: () => Promise<void> | void) => ({ stop: () => {} })),
}));
vi.mock('@/services/telemetry', () => ({ logEvent: fx.logEvent }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: fx.logEvent }));
vi.mock('@/composables/useToast', () => ({ showToast: fx.showToast }));
vi.mock('@/composables/usePollWhileVisible', () => ({ usePollWhileVisible: fx.poll }));

const OWNED = 'https://www.googleapis.com/auth/calendar.events.owned';
const DAY_MS = 24 * 60 * 60 * 1000;
/** A Google-assigned id: not derived, not linked. */
const STRAY_ID = 'ofilejf8ncol2e1u6q4npun5t2';
/** Two occurrences of the daily series the override scenario excepts. */
const OCC_MOVED = addDaysYmd(localToday(), 5);
const OCC_RESTORED = addDaysYmd(localToday(), 7);

/** The context keys the firehose ships (a subset of `ALLOWED_CONTEXT_KEYS`). */
const SWEEP_KEYS = new Set(['action', 'count', 'detail', 'kind', 'error_code', 'activity_id']);

function weekly(overrides: Partial<CreateFamilyActivityInput> = {}): CreateFamilyActivityInput {
  return {
    title: 'Joey Soccer',
    date: addDaysYmd(localToday(), -14),
    recurrence: 'weekly',
    daysOfWeek: [0],
    category: 'sports',
    feeSchedule: 'none',
    reminderMinutes: 0,
    isActive: true,
    createdBy: 'm0',
    startTime: '09:00',
    endTime: '10:00',
    ...overrides,
  } as unknown as CreateFamilyActivityInput;
}

/** What Google's split leaves behind: the beanies footer, the same title, a repeat rule. */
function strayOf(activity: FamilyActivity, overrides: Partial<SourceEvent> = {}): SourceEvent {
  return {
    id: STRAY_ID,
    summary: activity.title,
    description: buildEventDescription(activity, {
      memberName: () => undefined,
      appOrigin: 'https://app.beanies.family',
    }),
    recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=SU'],
    isOrganizer: true,
    status: 'confirmed',
    ...overrides,
  };
}

/** The stub, recording every call in order and serving the calendar list from `control`. */
function makeSweepClient() {
  const ops: string[] = [];
  const existing = new Set<string>();
  const control = {
    events: [] as SourceEvent[],
    listError: null as unknown,
    updateError: (_eventId: string): unknown => undefined,
    deleteError: (_eventId: string): unknown => undefined,
    /** Runs inside the list call, before it resolves: what lands while the sweep lists. */
    duringList: async (): Promise<void> => {},
    /** Runs inside each update call, before it resolves: what lands during a repair. */
    duringUpdate: async (_eventId: string): Promise<void> => {},
  };
  const client = makeCalendarClientStub({
    async listEventsForImport() {
      ops.push('list');
      await control.duringList();
      if (control.listError) throw control.listError;
      return { events: control.events, truncated: false };
    },
    async createEvent(_c, _cal, activityId) {
      const id = deterministicEventId(activityId);
      ops.push(`create:${id}`);
      existing.add(id);
      return id;
    },
    async updateEvent(_c, _cal, eventId) {
      ops.push(`update:${eventId}`);
      await control.duringUpdate(eventId);
      const error = control.updateError(eventId);
      if (error) throw error;
    },
    async deleteEvent(_c, _cal, eventId) {
      ops.push(`delete:${eventId}`);
      const error = control.deleteError(eventId);
      if (error) throw error;
    },
    async eventExists(_c, _cal, eventId) {
      return existing.has(eventId);
    },
    async listOccurrences(_c, _cal, masterEventId) {
      ops.push(`discover:${masterEventId}`);
      return [OCC_MOVED, OCC_RESTORED].map((ymd) => ({
        id: `${masterEventId}_${ymd}`,
        occurrenceYmd: ymd,
        cancelled: false,
      }));
    },
    async updateOccurrence(_c, _cal, eventId) {
      ops.push(`occ-update:${eventId}`);
    },
    async cancelOccurrence(_c, _cal, eventId) {
      ops.push(`occ-cancel:${eventId}`);
    },
    async restoreOccurrence(_c, _cal, eventId) {
      ops.push(`occ-restore:${eventId}`);
    },
  });
  setCalendarClientForTesting(client);
  const count = (op: string) => ops.filter((o) => o === op).length;
  return { ops, control, count };
}

function seedConnection(accountEmail = 'mum@example.com') {
  return createCalendarConnection({
    provider: 'google',
    accountEmail,
    destinationCalendarId: 'primary',
    refreshToken: `refresh-${accountEmail}`,
    grantedScopes: [OWNED],
    status: 'ok',
  });
}

/** The `stray-sweep` aggregate events (the logEvent ones, not the reportError warnings). */
function sweepEvents() {
  return fx.logEvent.mock.calls
    .map((c) => c[0] as { message: string; context: Record<string, unknown> })
    .filter((e) => e.context?.action === 'stray-sweep');
}

/** The `occurrence-links-reapply` events: one per repair that cleared occurrence hashes. */
function reapplyEvents() {
  return fx.logEvent.mock.calls
    .map((c) => c[0] as { context: Record<string, unknown> })
    .filter((e) => e.context?.action === 'occurrence-links-reapply');
}

function reports() {
  return vi.mocked(reportError).mock.calls.map((c) => c[0]);
}

function strayReports() {
  return reports().filter((r) => r.context?.action === 'stray-sweep');
}

function resetSpies(ops?: string[]): void {
  fx.logEvent.mockClear();
  fx.showToast.mockClear();
  vi.mocked(reportError).mockClear();
  if (ops) ops.length = 0;
}

/** Start the store's triggers and hand back the poll callback (an automatic verify pass). */
function startWithPoll(): () => Promise<void> {
  // Authoritative BEFORE start, so the store's "turned authoritative" watch stays quiet and
  // every automatic pass in a test is one this test ran.
  __setStoresAuthoritativeForTesting(true);
  useCalendarSyncStore().start();
  const cb = fx.poll.mock.calls.at(-1)![0];
  return async () => {
    await cb();
  };
}

describe('calendarSyncStore stray sweep', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    await installInlineBackend();
    localStorage.setItem('beanies:flag:googleCalendarSync', 'true');
    fx.poll.mockClear();
    resetSpies();
  });

  afterEach(() => {
    // Drops any per-test implementation (the sweep-end marker) along with the calls.
    fx.logEvent.mockReset();
    useCalendarSyncStore().stop();
    setCalendarClientForTesting(null);
    __setStoresAuthoritativeForTesting(false);
    vi.useRealTimers();
    localStorage.clear();
  });

  // ── Repair, then delete ────────────────────────────────────────────────────

  it('force re-pushes the own event (hash unchanged), then deletes the stray, in that order', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection();
    const soccer = await createActivity(weekly());
    const own = deterministicEventId(soccer.id);
    const store = useCalendarSyncStore();
    await store.syncNow(); // pushed; nothing on the calendar to sweep yet
    const hashBefore = (await getCalendarEventLink(connection.id, soccer.id))?.lastPushedHash;

    control.events = [strayOf(soccer)];
    resetSpies(ops);
    await store.syncNow();

    // The update is forced: the activity did not change, so the hash is the same.
    expect((await getCalendarEventLink(connection.id, soccer.id))?.lastPushedHash).toBe(hashBefore);
    expect(ops).toEqual(['list', `update:${own}`, `delete:${STRAY_ID}`]);
    expect((await getCalendarConnectionById(connection.id))?.status).toBe('ok');
  });

  it('the pass after a sweep does not push the repaired master a second time', async () => {
    const { ops, control, count } = makeSweepClient();
    await seedConnection();
    const soccer = await createActivity(weekly());
    const own = deterministicEventId(soccer.id);
    const store = useCalendarSyncStore();
    await store.syncNow();

    // An edit not pushed yet: a plan read BEFORE the sweep would still hold the old hash
    // and push the master again after the sweep's repair already sent the new body.
    await updateActivity(soccer.id, { notes: 'Bring shin pads' });
    control.events = [strayOf(soccer)];
    resetSpies(ops);
    await store.syncNow();

    // One write for the master in the whole pass: the sweep's. The pass planned AFTER it.
    expect(count(`update:${own}`)).toBe(1);
    expect(count(`create:${own}`)).toBe(0);
    expect(ops).toContain(`delete:${STRAY_ID}`);
  });

  it('a not_found on the repair re-creates the own event, then deletes the stray', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection();
    const soccer = await createActivity(weekly());
    const own = deterministicEventId(soccer.id);
    const store = useCalendarSyncStore();
    await store.syncNow();

    control.events = [strayOf(soccer)];
    control.updateError = () => new CalendarApiError('not_found', 'Google Calendar HTTP 404', 404);
    resetSpies(ops);
    await store.syncNow();

    expect(ops).toEqual(['list', `update:${own}`, `create:${own}`, `delete:${STRAY_ID}`]);
    expect((await getCalendarEventLink(connection.id, soccer.id))?.googleEventId).toBe(own);
  });

  it('a failed repair leaves the stray, is reported once, and leaves the connection alone', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection();
    const soccer = await createActivity(weekly());
    const store = useCalendarSyncStore();
    await store.syncNow();

    control.events = [strayOf(soccer)];
    control.updateError = () => new CalendarApiError('transient', 'Google Calendar HTTP 503', 503);
    resetSpies(ops);
    await store.syncNow();

    expect(ops.some((o) => o.startsWith('delete:'))).toBe(false);
    expect(strayReports()).toEqual([
      expect.objectContaining({
        severity: 'warning',
        message: '[calendarSync] stray event could not be removed',
        context: {
          action: 'stray-sweep',
          detail: `conn=${connection.id.slice(-6)}`,
          count: 1,
          error_code: 'transient',
        },
      }),
    ]);
    expect(sweepEvents()[0]!.context).toMatchObject({ kind: 'partial', count: 0 });
    expect(sweepEvents()[0]!.context.detail).toContain('stray=1');
    expect(sweepEvents()[0]!.context.detail).toContain('failed=1');
    const after = await getCalendarConnectionById(connection.id);
    expect(after?.status).toBe('ok');
    expect(after?.lastError).toBeUndefined();
    expect(reports().filter((r) => r.context?.action === 'reconcile-error')).toEqual([]);
    expect(fx.showToast).not.toHaveBeenCalled();
  });

  it('a blocked activity cannot be repaired, so its stray stays (norepair)', async () => {
    const { ops, control } = makeSweepClient();
    await seedConnection();
    // A start time Google would refuse: the planner withholds the push.
    const soccer = await createActivity(weekly({ startTime: '9am' }));
    control.events = [strayOf(soccer)];

    await useCalendarSyncStore().syncNow();

    expect(ops.some((o) => o.startsWith('update:') || o.startsWith('delete:'))).toBe(false);
    expect(sweepEvents()[0]!.context).toMatchObject({ kind: 'partial', count: 0 });
    expect(sweepEvents()[0]!.context.detail).toContain('norepair=1');
  });

  it('an adopted own event gone on the repair: the link is dropped and the stray is NOT deleted', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection();
    const soccer = await createActivity(weekly());
    const own = deterministicEventId(soccer.id);
    await createCalendarEventLink({
      connectionId: connection.id,
      activityId: soccer.id,
      googleEventId: 'familyowneventadopted01',
      lastPushedHash: 'hash-adopted',
      lastPushedAt: '2026-12-01T10:00:00.000Z',
      origin: 'adopted',
    });
    control.events = [strayOf(soccer)];
    control.updateError = (id) =>
      id === 'familyowneventadopted01'
        ? new CalendarApiError('not_found', 'Google Calendar HTTP 404', 404)
        : undefined;

    await useCalendarSyncStore().syncNow();

    // The repair resolved without an own event, so nothing was deleted; the ordinary pass
    // then created the derived event, and a later sweep removes the stray.
    expect(ops).toEqual(['list', 'update:familyowneventadopted01', `create:${own}`]);
    expect((await getCalendarEventLink(connection.id, soccer.id))?.googleEventId).toBe(own);
    expect(sweepEvents()[0]!.context.detail).toContain('norepair=1');
    expect(fx.showToast).not.toHaveBeenCalled();
  });

  it('a moved override and a pending restore both survive a repair: re-patched and restored by handle', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection();
    const master = await createActivity(
      weekly({
        title: 'Piano',
        recurrence: 'daily',
        daysOfWeek: undefined,
        date: addDaysYmd(localToday(), -1),
      })
    );
    const masterEv = deterministicEventId(master.id);
    const moved = await createActivity(
      weekly({
        title: 'Piano (moved)',
        recurrence: 'none',
        daysOfWeek: undefined,
        parentActivityId: master.id,
        originalOccurrenceDate: OCC_MOVED,
        date: addDaysYmd(OCC_MOVED, 3),
      })
    );
    const edited = await createActivity(
      weekly({
        title: 'Piano (edited)',
        recurrence: 'none',
        daysOfWeek: undefined,
        parentActivityId: master.id,
        date: OCC_RESTORED,
      })
    );
    const store = useCalendarSyncStore();
    await store.syncNow(); // master inserted, both occurrences discovered and patched
    const movedLink = await getCalendarEventLink(connection.id, moved.id);
    expect(movedLink?.googleEventId).toBe(`${masterEv}_${OCC_MOVED}`);

    // The override on OCC_RESTORED is removed: its instance is due to be put back.
    await deleteActivity(edited.id);
    control.events = [strayOf(master, { recurrence: ['RRULE:FREQ=DAILY'] })];
    resetSpies(ops);
    await store.syncNow();

    expect(ops.slice(0, 3)).toEqual(['list', `update:${masterEv}`, `delete:${STRAY_ID}`]);
    // Both by the stored handle: no rediscovery, so the moved occurrence is not lost.
    expect(ops).toContain(`occ-update:${masterEv}_${OCC_MOVED}`);
    expect(ops).toContain(`occ-restore:${masterEv}_${OCC_RESTORED}`);
    expect(ops.some((o) => o.startsWith('discover:'))).toBe(false);
    const after = await getCalendarEventLink(connection.id, moved.id);
    expect(after?.googleEventId).toBe(`${masterEv}_${OCC_MOVED}`);
    expect(after?.lastPushedHash).toBe(movedLink?.lastPushedHash);
    expect(await getCalendarEventLink(connection.id, edited.id)).toBeUndefined();
    const reapply = fx.logEvent.mock.calls
      .map((c) => c[0] as { context: Record<string, unknown> })
      .filter((e) => e.context?.action === 'occurrence-links-reapply');
    expect(reapply.map((e) => e.context)).toEqual([
      { action: 'occurrence-links-reapply', count: 2, activity_id: master.id },
    ]);
  });

  // ── What is never deleted ──────────────────────────────────────────────────

  it('leaves a one-off copy of a repeating event alone (notsplit), with no repair', async () => {
    const { ops, control } = makeSweepClient();
    await seedConnection();
    const soccer = await createActivity(weekly());
    const store = useCalendarSyncStore();
    await store.syncNow();

    control.events = [strayOf(soccer, { recurrence: undefined })];
    resetSpies(ops);
    await store.syncNow();

    expect(ops).toEqual(['list']);
    expect(sweepEvents()[0]!.context).toMatchObject({ kind: 'clean', count: 0 });
    expect(sweepEvents()[0]!.context.detail).toContain('notsplit=1');
    expect(fx.showToast).not.toHaveBeenCalled();
  });

  it('never deletes an adopted event linked under a SIBLING connection', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection('mum@example.com');
    const sibling = await seedConnection('dad@example.com');
    const soccer = await createActivity(weekly());
    await createCalendarEventLink({
      connectionId: sibling.id,
      activityId: soccer.id,
      googleEventId: 'familyowneventadopted02',
      lastPushedHash: 'hash-adopted',
      lastPushedAt: '2026-12-01T10:00:00.000Z',
      origin: 'adopted',
    });
    // Footer, same title, repeating, organized here: every proof but "unlinked" holds.
    control.events = [strayOf(soccer, { id: 'familyowneventadopted02' })];

    await useCalendarSyncStore().syncNow(connection.id);

    expect(ops.some((o) => o.startsWith('delete:'))).toBe(false);
    expect(sweepEvents()[0]!.context).toMatchObject({ kind: 'clean' });
    expect(sweepEvents()[0]!.context.detail).toContain('stray=0');
  });

  it('a disconnect that lands during the list: the formerly adopted event is not deleted and the sweep pushes nothing', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection();
    const soccer = await createActivity(weekly());
    await createCalendarEventLink({
      connectionId: connection.id,
      activityId: soccer.id,
      googleEventId: 'familyowneventadopted03',
      lastPushedHash: 'hash-adopted',
      lastPushedAt: '2026-12-01T10:00:00.000Z',
      origin: 'adopted',
    });
    control.events = [strayOf(soccer, { id: 'familyowneventadopted03' })];
    // What `disconnect()` + `finishDisconnect` do, without the lock: park the connection,
    // then forget the adopted link without deleting its event.
    control.duringList = async () => {
      await updateCalendarConnection(connection.id, { status: 'disconnecting' });
      await removeCalendarEventLinkById(connection.id, soccer.id);
    };
    // Marks where the sweep ends, so its writes are told apart from the pass that follows.
    fx.logEvent.mockImplementation((e: { context?: Record<string, unknown> }) => {
      if (e?.context?.action === 'stray-sweep') ops.push('swept');
    });

    await useCalendarSyncStore().syncNow();

    // Unlinked by the time the sweep read the links, so it classifies as a stray; the
    // connection is no longer `ok`, so the sweep neither repairs nor deletes.
    expect(ops.slice(0, ops.indexOf('swept'))).toEqual(['list']);
    expect(ops.some((o) => o.startsWith('delete:'))).toBe(false);
    expect(sweepEvents()[0]!.context).toMatchObject({ kind: 'partial', count: 0 });
    expect(sweepEvents()[0]!.context.detail).toContain('stray=1');
    expect(sweepEvents()[0]!.context.detail).toContain('skipped=1');
    expect(sweepEvents()[0]!.context.detail).toContain('failed=0');
    expect(strayReports()).toEqual([]);
    expect(fx.showToast).not.toHaveBeenCalled();
  });

  it('an event linked (under any connection) after the list is not deleted', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection('mum@example.com');
    const sibling = await seedConnection('dad@example.com');
    const soccer = await createActivity(weekly());
    const own = deterministicEventId(soccer.id);
    const store = useCalendarSyncStore();
    await store.syncNow(connection.id);

    control.events = [strayOf(soccer)];
    // Another flow adopts the listed event under the sibling while this sweep repairs.
    control.duringUpdate = async (eventId) => {
      if (eventId !== own) return;
      await createCalendarEventLink({
        connectionId: sibling.id,
        activityId: soccer.id,
        googleEventId: STRAY_ID,
        lastPushedHash: 'hash-adopted',
        lastPushedAt: '2026-12-01T10:00:00.000Z',
        origin: 'adopted',
      });
    };
    resetSpies(ops);
    await store.syncNow(connection.id);

    expect(ops).toEqual(['list', `update:${own}`]);
    expect(sweepEvents()[0]!.context).toMatchObject({ kind: 'partial', count: 0 });
    expect(sweepEvents()[0]!.context.detail).toContain('stray=1');
    expect(strayReports()).toEqual([]);
    expect(fx.showToast).not.toHaveBeenCalled();
  });

  // ── Failure handling ───────────────────────────────────────────────────────

  it('an auth error stops dispatching further repairs; nothing is deleted', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection();
    const activities: FamilyActivity[] = [];
    for (let i = 0; i < 7; i++)
      activities.push(await createActivity(weekly({ title: `Club ${i}` })));
    const store = useCalendarSyncStore();
    await store.syncNow();

    control.events = activities.map((a, i) => strayOf(a, { id: `splitcopy${i}googleid` }));
    control.updateError = () => new CalendarApiError('auth', 'token refresh failed: invalid_grant');
    resetSpies(ops);
    await store.syncNow();

    const repairs = ops.filter((o) => o.startsWith('update:'));
    expect(repairs.length).toBeLessThan(7);
    expect(repairs.length).toBeLessThanOrEqual(5); // one pool's worth, then abort
    expect(ops.some((o) => o.startsWith('delete:'))).toBe(false);
    expect(strayReports()).toEqual([
      expect.objectContaining({
        severity: 'warning',
        context: expect.objectContaining({ error_code: 'auth', count: repairs.length }),
      }),
    ]);
    expect((await getCalendarConnectionById(connection.id))?.status).toBe('ok');
  });

  it('a stray whose delete is refused (forbidden) is not repaired again this session', async () => {
    const { ops, control } = makeSweepClient();
    await seedConnection();
    const master = await createActivity(
      weekly({
        title: 'Piano',
        recurrence: 'daily',
        daysOfWeek: undefined,
        date: addDaysYmd(localToday(), -1),
      })
    );
    const masterEv = deterministicEventId(master.id);
    // A moved override, so a repair has an occurrence hash to clear.
    await createActivity(
      weekly({
        title: 'Piano (moved)',
        recurrence: 'none',
        daysOfWeek: undefined,
        parentActivityId: master.id,
        originalOccurrenceDate: OCC_MOVED,
        date: addDaysYmd(OCC_MOVED, 3),
      })
    );
    const store = useCalendarSyncStore();
    await store.syncNow();

    control.events = [strayOf(master, { recurrence: ['RRULE:FREQ=DAILY'] })];
    control.deleteError = () => new CalendarApiError('forbidden', 'Google Calendar HTTP 403', 403);
    resetSpies(ops);
    await store.syncNow();
    // Repaired, occurrence hash cleared, then refused at the delete.
    expect(ops.slice(0, 3)).toEqual(['list', `update:${masterEv}`, `delete:${STRAY_ID}`]);
    expect(reapplyEvents()).toHaveLength(1);
    expect(sweepEvents()[0]!.context.detail).toContain('failed=1');

    resetSpies(ops);
    await store.syncNow();

    // Listed and recognized, but no forced push, no hash clear and no delete.
    expect(ops).toEqual(['list']);
    expect(reapplyEvents()).toEqual([]);
    expect(sweepEvents()[0]!.context).toMatchObject({ kind: 'partial', count: 0 });
    expect(sweepEvents()[0]!.context.detail).toContain('stray=1');
    expect(sweepEvents()[0]!.context.detail).toContain('memo=1');
    expect(sweepEvents()[0]!.context.detail).toContain('failed=0');
    expect(strayReports()).toEqual([]);

    // The refusal holds for one sweep interval only: a day later the stray is tried again,
    // so a cause that was since fixed is not stuck on a device that stays open.
    resetSpies(ops);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + DAY_MS + 60_000);
    await store.syncNow();
    expect(ops).toContain(`delete:${STRAY_ID}`);
    expect(sweepEvents()[0]!.context.detail).toContain('memo=0');
  });

  it('a repair refused as forbidden is not retried this session, and is after stop()', async () => {
    const { ops, control, count } = makeSweepClient();
    await seedConnection();
    const soccer = await createActivity(weekly());
    const own = deterministicEventId(soccer.id);
    const store = useCalendarSyncStore();
    await store.syncNow();

    control.events = [strayOf(soccer)];
    control.updateError = () => new CalendarApiError('forbidden', 'Google Calendar HTTP 403', 403);
    resetSpies(ops);
    await store.syncNow();
    expect(ops).toEqual(['list', `update:${own}`]);

    resetSpies(ops);
    await store.syncNow();
    expect(ops).toEqual(['list']);
    expect(sweepEvents()[0]!.context.detail).toContain('memo=1');

    // A new session starts clean.
    store.stop();
    resetSpies(ops);
    await store.syncNow();
    expect(count(`update:${own}`)).toBe(1);
  });

  it('a transient refusal at the delete is retried by the next forced sweep', async () => {
    const { ops, control } = makeSweepClient();
    await seedConnection();
    const soccer = await createActivity(weekly());
    const own = deterministicEventId(soccer.id);
    const store = useCalendarSyncStore();
    await store.syncNow();

    control.events = [strayOf(soccer)];
    control.deleteError = () => new CalendarApiError('transient', 'Google Calendar HTTP 503', 503);
    resetSpies(ops);
    await store.syncNow();
    expect(ops).toEqual(['list', `update:${own}`, `delete:${STRAY_ID}`]);
    expect(sweepEvents()[0]!.context.detail).toContain('failed=1');

    control.deleteError = () => undefined;
    resetSpies(ops);
    await store.syncNow();

    expect(ops).toEqual(['list', `update:${own}`, `delete:${STRAY_ID}`]);
    expect(sweepEvents()[0]!.context).toMatchObject({ kind: 'removed', count: 1 });
    expect(sweepEvents()[0]!.context.detail).toContain('memo=0');
  });

  it('a failed list leaves the connection status untouched and the pass still runs', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection();
    const soccer = await createActivity(weekly());
    control.listError = new CalendarApiError('forbidden', 'Google Calendar HTTP 403', 403);

    await useCalendarSyncStore().syncNow();

    expect(ops).toEqual(['list', `create:${deterministicEventId(soccer.id)}`]);
    expect(strayReports()).toEqual([
      expect.objectContaining({
        severity: 'warning',
        message: '[calendarSync] stray sweep could not list the calendar',
        context: {
          action: 'stray-sweep',
          detail: `list conn=${connection.id.slice(-6)}`,
          error_code: 'forbidden',
        },
      }),
    ]);
    const after = await getCalendarConnectionById(connection.id);
    expect(after?.status).toBe('ok');
    expect(after?.lastError).toBeUndefined();
    expect(reports().filter((r) => r.context?.action === 'reconcile-error')).toEqual([]);
  });

  // ── When it runs ───────────────────────────────────────────────────────────

  it('the background sweep runs once per 24 h per connection; Sync now skips the throttle', async () => {
    const { count } = makeSweepClient();
    await seedConnection();
    await createActivity(weekly());
    const poll = startWithPoll();

    await poll();
    await poll();
    expect(count('list')).toBe(1);

    await useCalendarSyncStore().syncNow();
    expect(count('list')).toBe(2);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + DAY_MS + 60_000);
    await poll();
    expect(count('list')).toBe(3);
  });

  it('a failed list is not retried on the next poll', async () => {
    const { control, count } = makeSweepClient();
    const connection = await seedConnection();
    await createActivity(weekly());
    control.listError = new CalendarApiError('rate_limited', 'Google Calendar HTTP 429', 429);
    const poll = startWithPoll();

    await poll();
    await poll();

    expect(count('list')).toBe(1);
    expect(strayReports()).toHaveLength(1);
    expect((await getCalendarConnectionById(connection.id))?.status).toBe('ok');
  });

  it('an edit pass (no verify) never sweeps', async () => {
    const { ops, control, count } = makeSweepClient();
    await seedConnection();
    const soccer = await createActivity(weekly());
    const own = deterministicEventId(soccer.id);
    await useCalendarSyncStore().syncNow();
    // A new session: no sweep attempt on record, so the throttle cannot be what stops it.
    useCalendarSyncStore().stop();
    // A stray an edit pass WOULD remove if it swept.
    control.events = [strayOf(soccer)];
    resetSpies(ops);
    startWithPoll();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await updateActivity(soccer.id, { notes: 'Bring shin pads' });
    // The edit trigger watches the activity store; refresh it as the app's own write does.
    useActivityStore().activities = await getAllActivities();
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.waitFor(() => expect(count(`update:${own}`)).toBe(1));

    expect(count('list')).toBe(0);
    expect(ops.some((o) => o.startsWith('delete:'))).toBe(false);
    expect(sweepEvents()).toEqual([]);
  });

  it('Sync now for one connection sweeps it', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection();
    const soccer = await createActivity(weekly());
    const store = useCalendarSyncStore();
    await store.syncNow(connection.id);
    control.events = [strayOf(soccer)];
    resetSpies(ops);

    await store.syncNow(connection.id);

    expect(ops).toContain(`delete:${STRAY_ID}`);
  });

  // ── What it reports ────────────────────────────────────────────────────────

  it('emits ONE aggregate event per sweep, clean sweeps included, with allowlisted keys only', async () => {
    const { ops, control } = makeSweepClient();
    const connection = await seedConnection();
    const soccer = await createActivity(weekly());
    const swim = await createActivity(weekly({ title: 'Ivy swim club' }));
    const store = useCalendarSyncStore();
    await store.syncNow();
    expect(sweepEvents().map((e) => e.context.kind)).toEqual(['clean']);

    control.events = [strayOf(soccer), strayOf(swim, { id: 'splitcopyswimgoogleid' })];
    resetSpies(ops);
    await store.syncNow();

    const events = sweepEvents();
    expect(events).toHaveLength(1);
    expect(events[0]!.message).toBe('stray_sweep');
    expect(events[0]!.context).toEqual({
      action: 'stray-sweep',
      kind: 'removed',
      count: 2,
      detail: `conn=${connection.id.slice(-6)} scanned=2 stray=2 orphan=0 mismatch=0 notsplit=0 notorg=0 norepair=0 skipped=0 memo=0 badid=0 failed=0 trunc=0`,
    });
    // Nothing identifying: no title and no event id rides any sweep event.
    for (const call of [...fx.logEvent.mock.calls, ...vi.mocked(reportError).mock.calls]) {
      const context = (call[0] as { context?: Record<string, unknown> }).context ?? {};
      if (context.action !== 'stray-sweep') continue;
      expect(Object.keys(context).every((k) => SWEEP_KEYS.has(k))).toBe(true);
      const text = JSON.stringify(context);
      for (const secret of ['Joey Soccer', 'Ivy swim club', STRAY_ID, 'splitcopyswimgoogleid']) {
        expect(text).not.toContain(secret);
      }
    }
    expect(reports().every((r) => r.severity !== 'critical')).toBe(true);
  });

  it('shows ONE calm notice naming the activity when one stray was removed', async () => {
    const { ops, control } = makeSweepClient();
    await seedConnection();
    const soccer = await createActivity(weekly());
    const store = useCalendarSyncStore();
    await store.syncNow();
    expect(fx.showToast).not.toHaveBeenCalled(); // a clean sweep says nothing

    control.events = [strayOf(soccer)];
    resetSpies(ops);
    await store.syncNow();

    const t = useTranslationStore().t;
    expect(fx.showToast).toHaveBeenCalledTimes(1);
    expect(fx.showToast).toHaveBeenCalledWith(
      'info',
      t('calendarSync.strayRemoved.title'),
      fillTemplate(t('calendarSync.strayRemoved.message.one'), { title: 'Joey Soccer' }),
      { durationMs: 8000 }
    );
  });

  it('shows ONE notice with the count when several strays were removed', async () => {
    const { ops, control } = makeSweepClient();
    await seedConnection();
    const soccer = await createActivity(weekly());
    const swim = await createActivity(weekly({ title: 'Ivy swim club' }));
    const store = useCalendarSyncStore();
    await store.syncNow();

    control.events = [strayOf(soccer), strayOf(swim, { id: 'splitcopyswimgoogleid' })];
    resetSpies(ops);
    await store.syncNow();

    const t = useTranslationStore().t;
    expect(fx.showToast).toHaveBeenCalledTimes(1);
    expect(fx.showToast).toHaveBeenCalledWith(
      'info',
      t('calendarSync.strayRemoved.title'),
      fillTemplate(t('calendarSync.strayRemoved.message.other'), { count: 2 }),
      { durationMs: 8000 }
    );
  });
});
