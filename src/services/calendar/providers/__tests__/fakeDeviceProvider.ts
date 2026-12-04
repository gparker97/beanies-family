// Shared test helper (NOT a spec: no `.test`/`.spec` suffix, so vitest ignores it).
//
// The Apple-shaped test provider of the calendar provider layer (#157, plan
// 2026-12-04-calendar-provider-layer.md, "Apple-shaped test provider"). An in-memory
// calendar that behaves the way EventKit does on an iPhone (#160's research), so the
// neutral interface and the real stores can be proven against a provider that is NOT
// shaped like Google:
//
//  - it assigns its own event ids (`crypto.randomUUID`); beanies cannot choose them, so
//    the module has NO `ownEventIds`;
//  - `createEvent` is idempotent per (calendar, activity) through a TAG it writes on the
//    event (the activity id). The tag lives on the event, so when the event is deleted
//    (by beanies or by the person in the phone's own calendar app) the tag goes with it,
//    and the next `createEvent` for that activity makes a NEW event with a NEW id: a
//    stale tag can never hand the engine a dead id;
//  - one recurrence rule per event and no EXDATE/RDATE (EventKit has neither): a body
//    with more than one RRULE line, or any other recurrence line, is refused as `invalid`;
//  - occurrences are addressed by date, as EventKit addresses them: the handle is
//    `${eventId}::${slotYmd}`, where `slotYmd` is the occurrence's original date in the
//    event's own zone;
//  - cancelling an occurrence removes it (`listOccurrences` lists it afterwards with
//    `cancelled: true`); restoring re-inserts it;
//  - no sign-in: no `auth` facet, `releaseCredential` records the call and does nothing,
//    `canListCalendars` is always true, `hasPermanentAuthFailure` is always false and
//    `invalidateConnection` is a no-op;
//  - `listEventsForView` calls the shared `assertViewedPair` before it reads anything.
//
// Deliberate limits (it is a fake, not a second calendar engine):
//  - Expansion reuses the app's own recurrence code (`parseRecurrence` +
//    `occurrencesInRange`), so it expands exactly the rules that pair reads (daily,
//    weekly, the plain monthly and yearly forms). Listing a series whose rule it cannot
//    read throws a plain `Error` naming the rule; no test here needs one.
//  - A timed event repeats on the WALL CLOCK of its own zone (as EventKit does); reads
//    return offset-bearing UTC instants (`toISOString()`) with that zone beside them.
//    A timed `dateTime` with neither an offset nor a `timeZone` (a floating time) is
//    refused as `invalid`.
//  - `updateOccurrence` on a removed occurrence re-inserts it with the new body (Google's
//    instance PATCH does the same). Whether EventKit can do that is #160's spike.
//  - Changing an event's times or rule drops its per-occurrence changes, so the handles
//    of occurrences that are no longer slots of the series die (`not_found`).
//  - Credential ids are ignored apart from the view-read guard: a device calendar has one
//    store, whichever record reads it.

import {
  CalendarApiError,
  type CalendarClient,
  type CalendarEventBody,
  type CalendarOccurrenceBody,
  type CalendarSummary,
  type ContentReadOptions,
  type EventDateTime,
  type EventOccurrence,
  type EventTime,
  type ImportEventsRead,
  type SourceEvent,
  type SourceEventTime,
  type ViewEventsRead,
  type ViewSourceEvent,
} from '../../CalendarClient';
import { assertViewedPair } from '../../viewReadGuard';
import type { CalendarProviderModule, ReleaseCredentialInput } from '../types';
import { parseRecurrence } from '@/utils/calendar/parseRrule';
import { occurrencesInRange } from '@/services/recurrence/recurrenceEngine';
import { wallClockInZone, zonedInstant } from '@/utils/timeZone';
import { addDaysYmd, parseLocalDate } from '@/utils/date';

/** The persisted `provider` value of the fake's records. Registered only in tests. */
export const TEST_DEVICE_PROVIDER_ID = 'test-device';
/** The device calendar a connection writes to when it stores none. */
export const DEVICE_DEFAULT_CALENDAR_ID = 'device-calendar-default';

const DAY_MS = 86_400_000;
/** How far either side of a read window slots are enumerated, so an occurrence moved
 *  into the window from a slot outside it is still found. */
const SLOT_PAD_DAYS = 31;

/** When an event (or one occurrence) happens, normalised. */
type Timing =
  | { allDay: true; startYmd: string; spanDays: number }
  | { allDay: false; zone: string; startYmd: string; hhmm: string; durationMs: number };

/** One concrete occurrence's start and end, as read back and as absolute ms. */
interface Span {
  start: SourceEventTime;
  end: SourceEventTime;
  startMs: number;
  endMs: number;
}

interface StoredEvent {
  id: string;
  calendarId: string;
  /** The activity id beanies wrote on the event (the idempotency tag); absent for an
   *  event beanies did not create. */
  tag?: string;
  uid: string;
  body: CalendarEventBody;
  timing: Timing;
  /** The one RRULE line, or undefined for a single event. */
  rrule?: string;
  /** Slot dates of removed (skipped) occurrences. */
  removed: Set<string>;
  /** Slot date → the occurrence's own body and where it is now. */
  overrides: Map<string, { body: CalendarOccurrenceBody; span: Span }>;
  transparent: boolean;
  privacy: ViewSourceEvent['privacy'];
}

/** One occurrence of a stored event inside a read window. */
interface Materialised {
  slot: string;
  original: Span;
  current: Span;
  removed: boolean;
  override?: CalendarOccurrenceBody;
}

/** What a test sees of one stored event. */
export interface FakeEventSnapshot {
  id: string;
  calendarId: string;
  /** The idempotency tag (an activity id), when beanies created it. */
  activityId?: string;
  body: CalendarEventBody;
  recurring: boolean;
  removedYmds: string[];
  overriddenYmds: string[];
  /** Slot date → the occurrence's own body. */
  overrides: ReadonlyMap<string, CalendarOccurrenceBody>;
}

function invalid(message: string): CalendarApiError {
  return new CalendarApiError('invalid', `test-device: ${message}`);
}

function notFound(what: string): CalendarApiError {
  return new CalendarApiError('not_found', `test-device: ${what} not found`);
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function ymdDiff(fromYmd: string, toYmd: string): number {
  const at = (ymd: string) =>
    Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));
  return Math.round((at(toYmd) - at(fromYmd)) / DAY_MS);
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const HAS_OFFSET = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;

/** A timed start/end to its instant and zone. */
function instantOf(t: { dateTime: string; timeZone?: string }): { ms: number; zone: string } {
  if (!DATE_TIME.test(t.dateTime)) throw invalid('malformed dateTime');
  if (HAS_OFFSET.test(t.dateTime)) {
    const ms = Date.parse(t.dateTime);
    if (Number.isNaN(ms)) throw invalid('malformed dateTime');
    return { ms, zone: t.timeZone ?? 'UTC' };
  }
  if (!t.timeZone) throw invalid('a floating wall time (no offset, no time zone)');
  const ms = zonedInstant(t.dateTime.slice(0, 10), t.dateTime.slice(11, 16), t.timeZone);
  if (ms === null) throw invalid('a wall time in an unknown zone');
  return { ms, zone: t.timeZone };
}

/** Validate and normalise a start/end pair. Throws `invalid`. */
function timingOf(start: EventDateTime, end: EventDateTime): Timing {
  if ('date' in start) {
    if (!('date' in end)) throw invalid('an all-day start with a timed end');
    if (!YMD.test(start.date) || !YMD.test(end.date)) throw invalid('malformed date');
    const spanDays = ymdDiff(start.date, end.date);
    // The end is EXCLUSIVE: a one-day event ends the next day.
    if (!(spanDays >= 1)) throw invalid('an all-day end on or before its start');
    return { allDay: true, startYmd: start.date, spanDays };
  }
  if ('date' in end) throw invalid('a timed start with an all-day end');
  const s = instantOf(start);
  const e = instantOf(end);
  if (e.ms < s.ms) throw invalid('an end before its start');
  let wall: { ymd: string; hhmm: string };
  try {
    wall = wallClockInZone(new Date(s.ms), s.zone);
  } catch {
    throw invalid('an unknown zone');
  }
  return {
    allDay: false,
    zone: s.zone,
    startYmd: wall.ymd,
    hhmm: wall.hhmm,
    durationMs: e.ms - s.ms,
  };
}

/** One recurrence rule per event, nothing else (EventKit). Throws `invalid`. */
function rruleOf(recurrence: readonly string[]): string | undefined {
  const lines = recurrence.map((l) => l.trim()).filter((l) => l.length > 0);
  const rules = lines.filter((l) => /^RRULE:/i.test(l));
  if (rules.length > 1) throw invalid('more than one recurrence rule');
  if (lines.length > rules.length) throw invalid('a recurrence line that is not an RRULE');
  return rules[0];
}

/** Where the occurrence on `slotYmd` of `timing` is. */
function spanOf(timing: Timing, slotYmd: string): Span {
  if (timing.allDay) {
    const endYmd = addDaysYmd(slotYmd, timing.spanDays);
    return {
      start: { date: slotYmd },
      end: { date: endYmd },
      startMs: parseLocalDate(slotYmd).getTime(),
      endMs: parseLocalDate(endYmd).getTime(),
    };
  }
  const startMs = zonedInstant(slotYmd, timing.hhmm, timing.zone);
  if (startMs === null) throw new Error(`fakeDeviceProvider: no instant for ${slotYmd}`);
  const endMs = startMs + timing.durationMs;
  return {
    start: { dateTime: new Date(startMs).toISOString(), timeZone: timing.zone },
    end: { dateTime: new Date(endMs).toISOString(), timeZone: timing.zone },
    startMs,
    endMs,
  };
}

/** A body's own times as a concrete span (an occurrence override). */
function spanOfBody(body: { start: EventDateTime; end: EventDateTime }): Span {
  const timing = timingOf(body.start, body.end);
  return spanOf(timing, timing.startYmd);
}

function overlaps(span: Span, minMs: number, maxMs: number): boolean {
  if (span.endMs === span.startMs) return span.startMs >= minMs && span.startMs < maxMs;
  return span.startMs < maxMs && span.endMs > minMs;
}

function utcYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function parseIso(value: string): number {
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) throw invalid('malformed time bound');
  return ms;
}

/** The slot dates of `ev` within `[fromYmd, toYmd]`, ascending. */
function slotsOf(ev: StoredEvent, fromYmd: string, toYmd: string): string[] {
  const start = ev.timing.startYmd;
  if (!ev.rrule) return start >= fromYmd && start <= toYmd ? [start] : [];
  const parsed = parseRecurrence([ev.rrule], start);
  if (!parsed.ok) {
    throw new Error(
      `fakeDeviceProvider: cannot expand "${ev.rrule}" (${parsed.reason}); ` +
        'the fake expands only the rules parseRecurrence reads'
    );
  }
  return occurrencesInRange(parsed.rule, start, fromYmd, toYmd);
}

function isSlot(ev: StoredEvent, slotYmd: string): boolean {
  return YMD.test(slotYmd) && slotsOf(ev, slotYmd, slotYmd).includes(slotYmd);
}

/** The occurrences of `ev` overlapping `[minMs, maxMs)`, ascending by slot. */
function occurrencesIn(ev: StoredEvent, minMs: number, maxMs: number): Materialised[] {
  const fromYmd = addDaysYmd(utcYmd(minMs), -SLOT_PAD_DAYS);
  const toYmd = addDaysYmd(utcYmd(maxMs), SLOT_PAD_DAYS);
  const out: Materialised[] = [];
  for (const slot of slotsOf(ev, fromYmd, toYmd)) {
    const original = spanOf(ev.timing, slot);
    const removed = ev.removed.has(slot);
    const override = removed ? undefined : ev.overrides.get(slot);
    const current = override?.span ?? original;
    if (!overlaps(current, minMs, maxMs)) continue;
    out.push({ slot, original, current, removed, override: override?.body });
  }
  return out;
}

function handleOf(eventId: string, slotYmd: string): string {
  return `${eventId}::${slotYmd}`;
}

/** Title, notes and place, with absent fields left out (never `key: undefined`). */
function contentOf(
  b: CalendarOccurrenceBody
): Pick<SourceEvent, 'summary' | 'description' | 'location'> {
  return {
    summary: b.summary,
    ...(b.description ? { description: b.description } : {}),
    ...(b.location ? { location: b.location } : {}),
  };
}

/**
 * Build one Apple-shaped fake provider. Register `fake.module` with
 * `registerCalendarProviderForTesting` to drive the real stores through it, or use
 * `fake.client` directly.
 */
export function createFakeDeviceProvider() {
  const calendars = new Map<string, CalendarSummary>();
  const events = new Map<string, StoredEvent>();
  /** Every client method called, in order. */
  const calls: string[] = [];
  /** Every calendar whose events were READ, in order (the view guard must leave it empty). */
  const reads: string[] = [];
  /** Every `releaseCredential` call (a device-bound provider has nothing to release). */
  const released: ReleaseCredentialInput[] = [];

  function addCalendar(
    id: string,
    summary: string,
    opts: { primary?: boolean; accessRole?: string } = {}
  ): CalendarSummary {
    const cal: CalendarSummary = {
      id,
      summary,
      primary: opts.primary ?? false,
      accessRole: opts.accessRole ?? 'owner',
    };
    calendars.set(id, cal);
    return cal;
  }

  addCalendar(DEVICE_DEFAULT_CALENDAR_ID, 'Calendar', { primary: true });

  function requireCalendar(calendarId: string): void {
    if (!calendars.has(calendarId)) throw notFound('calendar');
  }

  /** The events of one calendar, recorded as a read. */
  function readCalendar(calendarId: string): StoredEvent[] {
    requireCalendar(calendarId);
    reads.push(calendarId);
    return [...events.values()].filter((e) => e.calendarId === calendarId);
  }

  function eventIn(calendarId: string, eventId: string): StoredEvent | undefined {
    const ev = events.get(eventId);
    return ev && ev.calendarId === calendarId ? ev : undefined;
  }

  function occurrenceIn(calendarId: string, occurrenceId: string) {
    const at = occurrenceId.lastIndexOf('::');
    const ev = at > 0 ? eventIn(calendarId, occurrenceId.slice(0, at)) : undefined;
    const slot = occurrenceId.slice(at + 2);
    if (!ev || !isSlot(ev, slot)) throw notFound('occurrence');
    return { ev, slot };
  }

  /** Validate a whole-event body (throws `invalid` before anything changes). */
  function validated(body: CalendarEventBody): { timing: Timing; rrule: string | undefined } {
    return { timing: timingOf(body.start, body.end), rrule: rruleOf(body.recurrence) };
  }

  function insert(
    calendarId: string,
    body: CalendarEventBody,
    extra: { tag?: string; transparent?: boolean; privacy?: ViewSourceEvent['privacy'] } = {}
  ): StoredEvent {
    const { timing, rrule } = validated(body);
    const id = crypto.randomUUID();
    const ev: StoredEvent = {
      id,
      calendarId,
      tag: extra.tag,
      uid: `${id}@device.test`,
      body: clone(body),
      timing,
      rrule,
      removed: new Set(),
      overrides: new Map(),
      transparent: extra.transparent ?? false,
      privacy: extra.privacy ?? 'default',
    };
    events.set(id, ev);
    return ev;
  }

  function replaceBody(ev: StoredEvent, body: CalendarEventBody): void {
    const { timing, rrule } = validated(body);
    const timesChanged =
      JSON.stringify([ev.timing, ev.rrule ?? null]) !== JSON.stringify([timing, rrule ?? null]);
    ev.body = clone(body);
    ev.timing = timing;
    ev.rrule = rrule;
    if (timesChanged) {
      ev.removed.clear();
      ev.overrides.clear();
    }
  }

  const client: CalendarClient = {
    invalidateConnection() {
      calls.push('invalidateConnection');
    },

    hasPermanentAuthFailure() {
      return false;
    },

    async createEvent(_connectionId, calendarId, activityId, body) {
      calls.push('createEvent');
      requireCalendar(calendarId);
      if (!activityId.trim()) throw invalid('a blank activity id');
      // Find the event this activity's tag is on BEFORE creating another. Synchronous
      // from here on, so two concurrent calls cannot both miss it.
      const tagged = [...events.values()].find(
        (e) => e.calendarId === calendarId && e.tag === activityId
      );
      if (tagged) {
        replaceBody(tagged, body);
        return tagged.id;
      }
      return insert(calendarId, body, { tag: activityId }).id;
    },

    async updateEvent(_connectionId, calendarId, eventId, body) {
      calls.push('updateEvent');
      const ev = eventIn(calendarId, eventId);
      if (!ev) throw notFound('event');
      replaceBody(ev, body);
    },

    async deleteEvent(_connectionId, calendarId, eventId) {
      calls.push('deleteEvent');
      if (eventIn(calendarId, eventId)) events.delete(eventId);
    },

    async eventExists(_connectionId, calendarId, eventId) {
      calls.push('eventExists');
      return eventIn(calendarId, eventId) !== undefined;
    },

    async listOccurrences(_connectionId, calendarId, eventId, timeMinIso, timeMaxIso, timeZone) {
      calls.push('listOccurrences');
      requireCalendar(calendarId);
      const ev = eventIn(calendarId, eventId);
      if (!ev) throw notFound('event');
      reads.push(calendarId);
      const out: EventOccurrence[] = [];
      for (const o of occurrencesIn(ev, parseIso(timeMinIso), parseIso(timeMaxIso))) {
        out.push({
          id: handleOf(ev.id, o.slot),
          // The ORIGINAL slot's date in the asked zone (an all-day slot has no zone).
          occurrenceYmd: ev.timing.allDay
            ? o.slot
            : wallClockInZone(new Date(o.original.startMs), timeZone).ymd,
          cancelled: o.removed,
          start: o.current.start,
          end: o.current.end,
        });
      }
      return out;
    },

    async updateOccurrence(_connectionId, calendarId, occurrenceId, body) {
      calls.push('updateOccurrence');
      const { ev, slot } = occurrenceIn(calendarId, occurrenceId);
      const span = spanOfBody(body);
      ev.removed.delete(slot);
      ev.overrides.set(slot, { body: clone(body), span });
    },

    async cancelOccurrence(_connectionId, calendarId, occurrenceId) {
      calls.push('cancelOccurrence');
      const { ev, slot } = occurrenceIn(calendarId, occurrenceId);
      ev.removed.add(slot);
      ev.overrides.delete(slot);
    },

    async restoreOccurrence(_connectionId, calendarId, occurrenceId, body) {
      calls.push('restoreOccurrence');
      const { ev, slot } = occurrenceIn(calendarId, occurrenceId);
      const span = spanOfBody(body);
      ev.removed.delete(slot);
      ev.overrides.set(slot, { body: clone(body), span });
    },

    async listCalendars() {
      calls.push('listCalendars');
      return [...calendars.values()].map((c) => clone(c));
    },

    async listEventTimes(_connectionId, calendarId, timeMinIso, timeMaxIso) {
      calls.push('listEventTimes');
      const minMs = parseIso(timeMinIso);
      const maxMs = parseIso(timeMaxIso);
      const out: EventTime[] = [];
      for (const ev of readCalendar(calendarId)) {
        for (const o of occurrencesIn(ev, minMs, maxMs)) {
          if (o.removed) continue;
          out.push({
            id: ev.rrule ? handleOf(ev.id, o.slot) : ev.id,
            ...(ev.rrule ? { seriesId: ev.id } : {}),
            startMs: o.current.startMs,
            endMs: o.current.endMs,
            transparent: ev.transparent,
          });
        }
      }
      return out;
    },

    async listEventsForImport(
      _connectionId,
      calendarId,
      timeMinIso,
      timeMaxIso,
      options: ContentReadOptions = {}
    ): Promise<ImportEventsRead> {
      calls.push('listEventsForImport');
      const minMs = parseIso(timeMinIso);
      const maxMs = parseIso(timeMaxIso);
      const out: SourceEvent[] = [];
      for (const ev of readCalendar(calendarId)) {
        const occurrences = occurrencesIn(ev, minMs, maxMs);
        if (!occurrences.some((o) => !o.removed)) continue;
        // The MASTER, at its original start, carrying its rule: a series is one item.
        const first = spanOf(ev.timing, ev.timing.startYmd);
        out.push({
          id: ev.id,
          ...contentOf(ev.body),
          start: first.start,
          end: first.end,
          ...(ev.rrule ? { recurrence: [...ev.body.recurrence] } : {}),
          isOrganizer: true,
          status: 'confirmed',
          uid: ev.uid,
        });
        if (!ev.rrule) continue;
        // Its changed occurrences, as their own items naming the series.
        for (const o of occurrences) {
          if (o.removed) {
            if (options.allEventTypes) continue; // that read asks for no deleted items
            out.push({
              id: handleOf(ev.id, o.slot),
              status: 'cancelled',
              seriesId: ev.id,
              isOrganizer: true,
            });
          } else if (o.override) {
            out.push({
              id: handleOf(ev.id, o.slot),
              ...contentOf(o.override),
              start: o.current.start,
              end: o.current.end,
              status: 'confirmed',
              seriesId: ev.id,
              isOrganizer: true,
              uid: ev.uid,
            });
          }
        }
      }
      return { events: out, truncated: false };
    },

    async listEventsForView(
      credentialId,
      calendarId,
      timeMinIso,
      timeMaxIso
    ): Promise<ViewEventsRead> {
      calls.push('listEventsForView');
      // FIRST, before anything is read: only a calendar the family added.
      await assertViewedPair(credentialId, calendarId);
      const minMs = parseIso(timeMinIso);
      const maxMs = parseIso(timeMaxIso);
      const out: ViewSourceEvent[] = [];
      for (const ev of readCalendar(calendarId)) {
        for (const o of occurrencesIn(ev, minMs, maxMs)) {
          if (o.removed) continue; // cancelled occurrences are excluded on this read
          const body = o.override ?? ev.body;
          out.push({
            id: ev.rrule ? handleOf(ev.id, o.slot) : ev.id,
            ...(ev.rrule ? { seriesId: ev.id } : {}),
            status: 'confirmed',
            summary: body.summary,
            ...(body.location ? { location: body.location } : {}),
            start: o.current.start,
            end: o.current.end,
            transparent: ev.transparent,
            privacy: ev.privacy,
          });
        }
      }
      return { events: out, truncated: false };
    },
  };

  const module: CalendarProviderModule = {
    id: TEST_DEVICE_PROVIDER_ID,
    client: () => client,
    defaultCalendarId: DEVICE_DEFAULT_CALENDAR_ID,
    // Device-bound: there is no credential to give up. Recorded so a test can see the
    // stores asked.
    releaseCredential: (input) => {
      released.push(input);
    },
    canListCalendars: () => true,
    // No `ownEventIds` (the provider picks the ids) and no `auth` (one OS permission).
  };

  function snapshot(ev: StoredEvent): FakeEventSnapshot {
    return {
      id: ev.id,
      calendarId: ev.calendarId,
      ...(ev.tag !== undefined ? { activityId: ev.tag } : {}),
      body: clone(ev.body),
      recurring: ev.rrule !== undefined,
      removedYmds: [...ev.removed].sort(),
      overriddenYmds: [...ev.overrides.keys()].sort(),
      overrides: new Map([...ev.overrides].map(([k, v]) => [k, clone(v.body)])),
    };
  }

  return {
    module,
    client,
    calls,
    reads,
    released,
    addCalendar,
    /** Put an event on a calendar that beanies did not create (no tag). Returns its id. */
    seedEvent(
      calendarId: string,
      body: CalendarEventBody,
      opts: { transparent?: boolean; privacy?: ViewSourceEvent['privacy'] } = {}
    ): string {
      requireCalendar(calendarId);
      return insert(calendarId, body, opts).id;
    },
    /** The person deleted the event in the phone's own calendar app. Its tag goes with it. */
    removeRemotely(eventId: string): void {
      if (!events.delete(eventId)) throw new Error(`fakeDeviceProvider: no event ${eventId}`);
    },
    /** Every stored event (optionally of one calendar), in creation order. */
    events(calendarId?: string): FakeEventSnapshot[] {
      return [...events.values()]
        .filter((e) => calendarId === undefined || e.calendarId === calendarId)
        .map(snapshot);
    },
    event(id: string): FakeEventSnapshot | undefined {
      const ev = events.get(id);
      return ev ? snapshot(ev) : undefined;
    },
    /** The handle of the occurrence on `slotYmd` (the event's own zone). */
    occurrenceHandle: handleOf,
  };
}

export type FakeDeviceProvider = ReturnType<typeof createFakeDeviceProvider>;
