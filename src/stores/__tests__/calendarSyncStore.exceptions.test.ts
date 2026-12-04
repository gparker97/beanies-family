import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { installInlineBackend } from '@/services/automerge/worker/__tests__/inlineHarness';
import { addDaysYmd, localToday } from '@/utils/date';
import {
  createActivity,
  deleteActivity,
  updateActivity,
} from '@/services/automerge/repositories/activityRepository';
import { createCalendarConnection } from '@/services/automerge/repositories/calendarRepository';
import { useCalendarSyncStore, setCalendarClientForTesting } from '../calendarSyncStore';
import {
  registerCalendarProviderForTesting,
  unregisterCalendarProviderForTesting,
} from '@/services/calendar/providers/registry';
import { makeCalendarClientStub } from '@/services/calendar/__tests__/fakeCalendarClient';
import { CalendarApiError, type CalendarOccurrenceBody } from '@/services/calendar/CalendarClient';
import type { CreateFamilyActivityInput } from '@/types/models';

// P2 exceptions — the two-phase reconcile applies per-occurrence overrides as
// recurring-occurrence exceptions (reschedule / edit-one / delete-one) + restores,
// through the neutral occurrence operations (#157).

vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));

const OWNED = 'https://www.googleapis.com/auth/calendar.events.owned';
const OCC = addDaysYmd(localToday(), 5); // the occurrence being overridden

/** One single-occurrence write, in call order (update / cancel / restore). */
interface OccurrenceWrite {
  op: 'update' | 'cancel' | 'restore';
  eventId: string;
  body?: CalendarOccurrenceBody;
}

function makeExceptionClient() {
  const calls = {
    create: [] as string[],
    listOccurrences: [] as string[],
    /** Whole-event updates: for MASTERS only. */
    update: [] as Array<{ eventId: string }>,
    occurrence: [] as OccurrenceWrite[],
  };
  const client = makeCalendarClientStub({
    async createEvent(_c, _cal, activityId) {
      calls.create.push(activityId);
      return `${activityId}__event`;
    },
    async listOccurrences(_c, _cal, masterEventId) {
      calls.listOccurrences.push(masterEventId);
      // One occurrence, originally on the overridden occurrence day.
      return [{ id: `${masterEventId}__inst`, occurrenceYmd: OCC, cancelled: false }];
    },
    async updateEvent(_c, _cal, eventId) {
      calls.update.push({ eventId });
    },
    async updateOccurrence(_c, _cal, eventId, body) {
      calls.occurrence.push({ op: 'update', eventId, body });
    },
    async cancelOccurrence(_c, _cal, eventId) {
      calls.occurrence.push({ op: 'cancel', eventId });
    },
    async restoreOccurrence(_c, _cal, eventId, body) {
      calls.occurrence.push({ op: 'restore', eventId, body });
    },
  });
  return { client, calls };
}

function base(overrides: Partial<CreateFamilyActivityInput>): CreateFamilyActivityInput {
  return {
    title: 'Piano',
    date: OCC,
    recurrence: 'none',
    category: 'music',
    feeSchedule: 'none',
    reminderMinutes: 0,
    isActive: true,
    createdBy: 'm0',
    startTime: '15:00',
    endTime: '16:00',
    ...overrides,
  } as unknown as CreateFamilyActivityInput;
}

async function seedConnection() {
  await createCalendarConnection({
    provider: 'google',
    accountEmail: 'mum@example.com',
    destinationCalendarId: 'primary',
    refreshToken: 'r',
    grantedScopes: [OWNED],
    status: 'ok',
  });
}

describe('calendarSyncStore — recurring-instance exceptions', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    await installInlineBackend();
    localStorage.setItem('beanies:flag:googleCalendarSync', 'true');
  });
  afterEach(() => {
    setCalendarClientForTesting(null);
    localStorage.clear();
  });

  it('edit-one → discovers the occurrence once and updates it (modify)', async () => {
    const { client, calls } = makeExceptionClient();
    setCalendarClientForTesting(client);
    await seedConnection();
    const master = await createActivity(
      base({ title: 'Piano', recurrence: 'daily', date: addDaysYmd(localToday(), -1) })
    );
    await createActivity(
      base({ title: 'Piano (edited)', parentActivityId: master!.id, date: OCC })
    );

    await useCalendarSyncStore().syncNow();

    expect(calls.listOccurrences).toHaveLength(1);
    expect(calls.occurrence).toHaveLength(1);
    expect(calls.occurrence[0]!.op).toBe('update');
    expect(calls.occurrence[0]!.eventId).toContain('__inst'); // the OCCURRENCE, not the master
    // Google 400s on the PRESENCE of `recurrence` in an instance patch (even `[]`) —
    // the occurrence body must omit the key entirely (2026-08-28 prod loop).
    expect('recurrence' in calls.occurrence[0]!.body!).toBe(false);
    expect(calls.update).toHaveLength(0); // whole-event update is for MASTERS only
  });

  it('delete-one → cancels the occurrence via cancelOccurrence', async () => {
    const { client, calls } = makeExceptionClient();
    setCalendarClientForTesting(client);
    await seedConnection();
    const master = await createActivity(
      base({ recurrence: 'daily', date: addDaysYmd(localToday(), -1) })
    );
    await createActivity(base({ parentActivityId: master!.id, date: OCC, isActive: false }));

    await useCalendarSyncStore().syncNow();

    expect(calls.occurrence).toHaveLength(1);
    expect(calls.occurrence[0]!.op).toBe('cancel');
    expect(calls.occurrence[0]!.eventId).toContain('__inst');
    expect(calls.update).toHaveLength(0);
  });

  it('is idempotent — a second reconcile with no change writes no exception', async () => {
    const { client, calls } = makeExceptionClient();
    setCalendarClientForTesting(client);
    await seedConnection();
    const master = await createActivity(
      base({ recurrence: 'daily', date: addDaysYmd(localToday(), -1) })
    );
    await createActivity(base({ parentActivityId: master!.id, date: OCC }));

    const store = useCalendarSyncStore();
    await store.syncNow();
    const writesAfterFirst = calls.occurrence.length;
    await store.syncNow();
    expect(calls.occurrence.length).toBe(writesAfterFirst); // no new writes
  });

  it('reschedule → then delete the override → RESTORE by the STORED occurrence id (no re-discovery)', async () => {
    const { client, calls } = makeExceptionClient();
    setCalendarClientForTesting(client);
    await seedConnection();
    const master = await createActivity(
      base({ recurrence: 'daily', date: addDaysYmd(localToday(), -1) })
    );
    const child = await createActivity(
      base({ parentActivityId: master!.id, date: addDaysYmd(OCC, 3), originalOccurrenceDate: OCC })
    );

    const store = useCalendarSyncStore();
    await store.syncNow(); // creates the exception + stores the occurrence id
    expect(calls.occurrence).toHaveLength(1);

    const listCallsBefore = calls.listOccurrences.length;
    // Delete the override → next reconcile restores the occurrence.
    await deleteActivity(child!.id);
    await store.syncNow();

    // Restored by the stored occurrence id, WITHOUT another listOccurrences discovery.
    expect(calls.listOccurrences.length).toBe(listCallsBefore);
    const restore = calls.occurrence.at(-1)!;
    expect(restore.op).toBe('restore');
    expect(restore.eventId).toContain('__inst'); // the stored id, un-cancelled/moved back
    expect('recurrence' in restore.body!).toBe(false);
  });

  it('deleting a session (active override → isActive:false) flips the exception to a cancel', async () => {
    // Mirrors the modal delete path: an edited/moved session is CANCELLED, not restored.
    const { client, calls } = makeExceptionClient();
    setCalendarClientForTesting(client);
    await seedConnection();
    const master = await createActivity(
      base({ recurrence: 'daily', date: addDaysYmd(localToday(), -1) })
    );
    const child = await createActivity(base({ parentActivityId: master!.id, date: OCC }));

    const store = useCalendarSyncStore();
    await store.syncNow(); // first sync → modify exception
    expect(calls.occurrence).toHaveLength(1);
    expect(calls.update).toHaveLength(0);

    // "Delete this session" = mark the override inactive.
    await updateActivity(child!.id, { isActive: false });
    await store.syncNow();

    // The exception flips to a cancel (by the stored occurrence id).
    expect(calls.occurrence.at(-1)!.op).toBe('cancel');
    expect(calls.occurrence.at(-1)!.eventId).toContain('__inst');
  });

  it('a child whose master is NOT synced is skipped — no listOccurrences, no write, no orphan event', async () => {
    const { client, calls } = makeExceptionClient();
    setCalendarClientForTesting(client);
    await seedConnection();
    // Only the child exists (no master activity) → not pushable → skipped.
    await createActivity(base({ parentActivityId: 'ghost-master', date: OCC }));

    await useCalendarSyncStore().syncNow();

    expect(calls.listOccurrences).toHaveLength(0);
    expect(calls.update).toHaveLength(0);
    expect(calls.occurrence).toHaveLength(0);
    expect(calls.create).toHaveLength(0); // never a standalone top-level event for the child
  });

  it('a provider that assigns its own ids: the override waits for the master, then discovers against the id createEvent returned', async () => {
    // No `ownEventIds`: with no master link there is no id to discover against, so the
    // exception defers (`master-missing`) instead of guessing one, and the next pass
    // uses the master link recorded from `createEvent`'s return value.
    const { client, calls } = makeExceptionClient();
    registerCalendarProviderForTesting({
      id: 'test-own-ids',
      client: () => client,
      defaultCalendarId: 'device-default',
      releaseCredential() {},
      canListCalendars: () => true,
    });
    try {
      await createCalendarConnection({
        provider: 'test-own-ids' as never,
        accountEmail: 'device@example.com',
        destinationCalendarId: '',
        refreshToken: '',
        grantedScopes: [],
        status: 'ok',
      });
      const master = await createActivity(
        base({ recurrence: 'daily', date: addDaysYmd(localToday(), -1) })
      );
      await createActivity(base({ parentActivityId: master!.id, date: OCC }));

      const store = useCalendarSyncStore();
      await store.syncNow();
      expect(calls.create).toEqual([master!.id]);
      expect(calls.listOccurrences).toHaveLength(0);
      expect(calls.occurrence).toHaveLength(0);

      await store.syncNow();
      expect(calls.listOccurrences).toEqual([`${master!.id}__event`]);
      expect(calls.occurrence.map((w) => w.op)).toEqual(['update']);
    } finally {
      unregisterCalendarProviderForTesting('test-own-ids');
    }
  });
});

describe('calendarSyncStore — deterministic 400 recovery (2026-08-29)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    installInlineBackend();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("a modify update rejected with 'invalid' drops the link and re-discovers next cycle — no identical retry loop", async () => {
    const { client, calls } = makeExceptionClient();
    let failNext = true;
    const original = client.updateOccurrence.bind(client);
    client.updateOccurrence = async (c, cal, eventId, body) => {
      if (failNext) {
        failNext = false;
        throw new CalendarApiError('invalid', 'Google Calendar HTTP 400 (invalidParameter)', 400);
      }
      return original(c, cal, eventId, body);
    };
    setCalendarClientForTesting(client);
    await seedConnection();
    const master = await createActivity(
      base({ recurrence: 'daily', date: addDaysYmd(localToday(), -1) })
    );
    await createActivity(base({ parentActivityId: master!.id, date: OCC }));

    const store = useCalendarSyncStore();
    await store.syncNow(); // update rejected 'invalid' → link dropped, NOT thrown into `errors`
    expect(calls.occurrence).toHaveLength(0);

    const listCallsAfterFirst = calls.listOccurrences.length;
    await store.syncNow(); // link is gone → re-discovers and re-updates with the (fixed) body
    expect(calls.listOccurrences.length).toBe(listCallsAfterFirst + 1);
    expect(calls.occurrence).toHaveLength(1);
  });

  it("a restore rejected with 'invalid' drops the link instead of re-planning forever", async () => {
    const { client } = makeExceptionClient();
    setCalendarClientForTesting(client);
    await seedConnection();
    const master = await createActivity(
      base({ recurrence: 'daily', date: addDaysYmd(localToday(), -1) })
    );
    const child = await createActivity(
      base({ parentActivityId: master!.id, date: addDaysYmd(OCC, 3), originalOccurrenceDate: OCC })
    );
    const store = useCalendarSyncStore();
    await store.syncNow(); // exception recorded

    await deleteActivity(child!.id);
    let restoreAttempts = 0;
    client.restoreOccurrence = async () => {
      restoreAttempts++;
      throw new CalendarApiError('invalid', 'Google Calendar HTTP 400 (invalidParameter)', 400);
    };
    await store.syncNow(); // restore rejected → link dropped
    await store.syncNow(); // nothing left to restore — the loop is broken
    expect(restoreAttempts).toBe(1);
  });

  it('a child that leaked a #70 rule is skipped by the guard — no RRULE ever reaches an instance', async () => {
    const { client, calls } = makeExceptionClient();
    setCalendarClientForTesting(client);
    await seedConnection();
    const master = await createActivity(
      base({ recurrence: 'daily', date: addDaysYmd(localToday(), -1) })
    );
    const child = await createActivity(base({ parentActivityId: master!.id, date: OCC }));
    // Malformed data: recurrence reads 'none' but a canonical rule leaked on.
    await updateActivity(child!.id, {
      rule: { unit: 'day', interval: 1, end: { kind: 'never' } },
    });

    await useCalendarSyncStore().syncNow();

    expect(calls.update).toHaveLength(0);
    expect(calls.occurrence).toHaveLength(0);
  });
});
