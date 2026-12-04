// Google Calendar's wire format, both directions (#157). Pure: no I/O, no client.
//
//  - OUT: a neutral `CalendarEventBody` / `CalendarOccurrenceBody` → the Google event
//    resource beanies inserts and patches. Adds only Google's `reminders` and `status`.
//  - IN: a Google `events.list` / `events.instances` item → the neutral `SourceEvent`,
//    `ViewSourceEvent`, `EventTime` and `EventOccurrence`.
//
// ⚠️ JSON KEY ORDER IS PART OF THE BYTES. The resource literals below are built in the
// order Google has always received them (`summary, description, start, end, recurrence,
// reminders, status, location`); the golden wire tests compare the raw request strings.

import type {
  CalendarEventBody,
  CalendarOccurrenceBody,
  EventDateTime,
  EventOccurrence,
  EventTime,
  SourceEvent,
  SourceEventTime,
  ViewSourceEvent,
} from '../../CalendarClient';
import { eventDateTimeToMs } from '@/utils/calendar/eventDateTime';
import { safeHttpsUrl } from '@/utils/url';

// ── Out: neutral body → Google resource ─────────────────────────────────────

/** The Google `reminders` field beanies always writes. */
interface GoogleReminders {
  useDefault: false;
  overrides: Array<{ method: 'popup'; minutes: number }>;
}

/** Minimal Google Calendar event resource: only the fields beanies writes. */
export interface GoogleEventResource {
  summary: string;
  description?: string;
  start: EventDateTime;
  end: EventDateTime;
  /** Always present (`[]` when non-recurring) so a `patch` can CLEAR a stale RRULE. */
  recurrence: string[];
  reminders: GoogleReminders;
  /** Always 'confirmed': on a patch this resurrects an event that was previously
   *  deleted (Google marks deleted events `cancelled` and reserves their id, so a
   *  re-inserted deterministic id 409s and must be patched back to confirmed). */
  status: 'confirmed';
  location?: string;
}

/**
 * The body that PATCHes a recurring-instance id. Identical to `GoogleEventResource`
 * minus `recurrence`: instances never carry that field, and Google rejects its PRESENCE
 * on an instance patch with HTTP 400 "Invalid value", even an empty array. (The
 * empty-array-clears-stale-RRULE trick from #32 F2 applies to MASTER patches only.)
 */
export type GoogleInstanceBody = Omit<GoogleEventResource, 'recurrence'>;

/** The patch that cancels one recurring instance (delete-this-occurrence). */
export const GOOGLE_CANCEL_INSTANCE_BODY = { status: 'cancelled' } as const;

/**
 * Synced events carry NO reminder, deliberately and permanently (greg, 2026-07-23; see
 * `CalendarEventBody`).
 *
 * `useDefault: false` with an empty `overrides` explicitly means "no reminders", and
 * also suppresses the CALENDAR's own default popup, which is the point: beanies owns the
 * alert.
 *
 * Caveat worth knowing: `reminders` is per-authenticated-user, so this silences the
 * connected account only. Another Google user who has *subscribed* to the calendar still
 * gets their own calendar-level defaults, which no field we write can override.
 */
function noReminders(): GoogleReminders {
  return { useDefault: false, overrides: [] };
}

/** The Google resource for a whole event (insert, or patch of a master). */
export function toGoogleResource(body: CalendarEventBody): GoogleEventResource {
  const resource: GoogleEventResource = {
    summary: body.summary,
    description: body.description,
    start: body.start,
    end: body.end,
    recurrence: body.recurrence,
    reminders: noReminders(),
    status: 'confirmed',
  };
  if (body.location !== undefined) resource.location = body.location;
  return resource;
}

/** The Google patch body for one recurring INSTANCE (modify or restore it). */
export function toGoogleInstanceBody(body: CalendarOccurrenceBody): GoogleInstanceBody {
  const instance: GoogleInstanceBody = {
    summary: body.summary,
    description: body.description,
    start: body.start,
    end: body.end,
    reminders: noReminders(),
    status: 'confirmed',
  };
  if (body.location !== undefined) instance.location = body.location;
  return instance;
}

// ── In: meeting links ───────────────────────────────────────────────────────

/** The raw meeting-link fields of an `events.list` item, as the client's mask requests them. */
export interface GoogleMeetingFields {
  hangoutLink?: string;
  conferenceData?: { entryPoints?: Array<{ entryPointType?: string; uri?: string }> };
}

/** The candidate join links of an item, best first: the video entry point, then `hangoutLink`. */
function meetingCandidates(item: GoogleMeetingFields): string[] {
  const out: string[] = [];
  for (const entry of item.conferenceData?.entryPoints ?? []) {
    if (entry?.entryPointType === 'video' && typeof entry.uri === 'string' && entry.uri) {
      out.push(entry.uri);
    }
  }
  if (typeof item.hangoutLink === 'string' && item.hangoutLink) out.push(item.hangoutLink);
  return out;
}

/**
 * The one join link of an event (#150 P4): the video entry point's `uri`, else
 * `hangoutLink`, screened by `safeHttpsUrl` (https only, default port, 2,000 characters).
 * A conference entry point can be written by a third-party add-on on someone else's
 * event, so it is machine-supplied input and gets the machine-URL screen. `null` when
 * the event has no link or every candidate fails the screen.
 */
export function meetingUrlOf(item: GoogleMeetingFields): string | null {
  for (const candidate of meetingCandidates(item)) {
    const screened = safeHttpsUrl(candidate);
    if (screened) return screened;
  }
  return null;
}

/**
 * The meeting-link part of an explicit pick: `{ meetingUrl }` when the event has a
 * usable link, `{ meetingUrlRejected: true }` when it offered one that failed the
 * screen (the store counts those, so a dropped link is never silent), else nothing.
 */
function pickMeetingUrl(
  item: GoogleMeetingFields
): { meetingUrl: string } | { meetingUrlRejected: true } | Record<string, never> {
  const meetingUrl = meetingUrlOf(item);
  if (meetingUrl) return { meetingUrl };
  return meetingCandidates(item).length ? { meetingUrlRejected: true } : {};
}

// ── In: occurrences (`events.instances`) ────────────────────────────────────

/** One `events.instances` item, as the client's mask requests it. */
export interface GoogleInstanceItem {
  id: string;
  status?: string;
  start?: SourceEventTime;
  end?: SourceEventTime;
  originalStartTime?: SourceEventTime;
}

/** The `YYYY-MM-DD` wall date of an instance time (all-day `date`, or the date slice of a
 *  timed offset-bearing `dateTime`: no tz conversion). */
function instanceYmd(t: SourceEventTime | undefined): string | undefined {
  if (!t) return undefined;
  if (t.date) return t.date.slice(0, 10);
  if (t.dateTime) return t.dateTime.slice(0, 10);
  return undefined;
}

/**
 * The ORIGINAL occurrence date of an instance, or `undefined` when it has neither time.
 *
 * A pure STRING date slice, deliberately NOT converted to absolute ms (which would
 * reintroduce the DST sensitivity the exception design avoids). Prefers
 * `originalStartTime` (anchored to the master's generated slot: it never moves, even
 * after the instance is rescheduled) and falls back to `start` (equal to the original at
 * discovery time, before beanies ever modifies the instance). The `dateTime` is already
 * rendered in the zone the read asked for (`timeZone`), so its slice is that zone's date.
 */
export function occurrenceYmdOf(item: Pick<GoogleInstanceItem, 'originalStartTime' | 'start'>) {
  return instanceYmd(item.originalStartTime) ?? instanceYmd(item.start);
}

/**
 * Google instances → neutral occurrences, in Google's order (unchanged: no sort, because
 * every user takes the first match and a sort would change "next occurrence" for a
 * rescheduled instance). An instance with neither `originalStartTime` nor `start` is
 * dropped: it could never be matched or chosen. Cancelled instances are kept, flagged.
 */
export function toEventOccurrences(items: readonly GoogleInstanceItem[]): EventOccurrence[] {
  const out: EventOccurrence[] = [];
  for (const it of items) {
    const occurrenceYmd = occurrenceYmdOf(it);
    if (occurrenceYmd === undefined) continue;
    out.push({
      id: it.id,
      occurrenceYmd,
      cancelled: it.status === 'cancelled',
      start: it.start,
      end: it.end,
    });
  }
  return out;
}

// ── In: event times (clash read) ────────────────────────────────────────────

/** One `events.list` item, restricted to the masked fields (times-only read). */
export interface GoogleEventTimeItem {
  id: string;
  recurringEventId?: string;
  status?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

/** Times-only items → neutral `EventTime`s (cancelled skipped, malformed warned + skipped). */
export function toEventTimes(
  items: readonly GoogleEventTimeItem[],
  calendarId: string
): EventTime[] {
  const out: EventTime[] = [];
  for (const it of items) {
    if (it.status === 'cancelled') continue; // backstop; showDeleted handles most
    const range = eventDateTimeToMs(it);
    if (!range) {
      // Never a silent drop. A malformed item is a data anomaly, so a console.warn
      // here is the right altitude: the REST client holds no errorReporter
      // dependency, and genuine fetch failures still bubble as CalendarApiError to
      // the store's reportError. Should never fire (Google returns one shape).
      console.warn('[calendarClash] events.list item has no usable start/end; skipping', {
        calendarId,
        eventId: it.id,
      });
      continue;
    }
    out.push({
      id: it.id,
      seriesId: it.recurringEventId,
      startMs: range.startMs,
      endMs: range.endMs,
      transparent: it.transparency === 'transparent',
    });
  }
  return out;
}

// ── In: import read ─────────────────────────────────────────────────────────

/** One `events.list` item of the import read, as its mask requests it. */
export interface GoogleImportItem extends GoogleMeetingFields {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: SourceEventTime;
  end?: SourceEventTime;
  recurrence?: string[];
  status?: string;
  recurringEventId?: string;
  iCalUID?: string;
  organizer?: { self?: boolean };
  creator?: { self?: boolean };
}

/** Import-read items → neutral `SourceEvent`s (see the comments for what is kept). */
export function toSourceEvents(
  items: readonly GoogleImportItem[],
  calendarId: string,
  withMeeting: boolean
): SourceEvent[] {
  const out: SourceEvent[] = [];
  for (const it of items) {
    // A cancelled INSTANCE (it carries `recurringEventId`) is meaningful: it
    // is how Google records a removed occurrence, and the planner refuses to
    // adopt a master that has any. A cancelled MASTER is genuinely gone.
    if (it.status === 'cancelled' && !it.recurringEventId) continue;
    // A cancelled instance carries no `start`: it is a tombstone, not an
    // event. It is not a data anomaly and must not be warned about or
    // dropped: the planner reads only its `seriesId`.
    if (it.status === 'cancelled' && it.recurringEventId) {
      // Picked explicitly, never spread: the mask now carries `conferenceData`,
      // which must not ride along on the tombstone (#150 P4).
      out.push({
        id: it.id,
        status: it.status,
        seriesId: it.recurringEventId,
        isOrganizer: false,
      });
      continue;
    }
    if (!it.start) {
      // Never a silent drop. An item with no start cannot become an activity.
      // Same altitude as listEventTimes: the REST client holds no
      // errorReporter dependency, and real fetch failures still bubble as
      // CalendarApiError to the store's reportError.
      console.warn('[calendarImport] events.list item has no start; skipping', {
        calendarId,
        eventId: it.id,
      });
      continue;
    }
    out.push({
      id: it.id,
      summary: it.summary,
      description: it.description,
      location: it.location,
      start: it.start,
      end: it.end,
      recurrence: it.recurrence,
      status: it.status,
      seriesId: it.recurringEventId,
      isOrganizer: it.organizer?.self === true || it.creator?.self === true,
      ...(it.iCalUID ? { uid: it.iCalUID } : {}),
      ...(withMeeting ? pickMeetingUrl(it) : {}),
    });
  }
  return out;
}

// ── In: view read ───────────────────────────────────────────────────────────

/** One `events.list` item of the view read, as its mask requests it. */
export interface GoogleViewItem extends GoogleMeetingFields {
  id: string;
  recurringEventId?: string;
  status?: string;
  /** `'default'`, `'outOfOffice'` or `'fromGmail'` (the types requested). */
  eventType?: string;
  summary?: string;
  location?: string;
  start?: SourceEventTime;
  end?: SourceEventTime;
  /** `'transparent'` when the owner marked the event "free". */
  transparency?: string;
  /** `'default' | 'public' | 'private' | 'confidential'`. */
  visibility?: string;
  htmlLink?: string;
}

/** Visibilities Google uses for an event its owner wants kept to themselves. */
const PRIVATE_VISIBILITIES = new Set(['private', 'confidential']);

/**
 * Google's privacy fields → the neutral `privacy`. Marked `private` or `confidential` is
 * private; when Google made the event from an email (`eventType: 'fromGmail'`: a dinner
 * booking, a flight) the mark is Google's default rather than the owner's choice, which is
 * `private-auto`.
 */
export function googlePrivacy(
  item: Pick<GoogleViewItem, 'visibility' | 'eventType'>
): ViewSourceEvent['privacy'] {
  if (item.visibility === undefined || !PRIVATE_VISIBILITIES.has(item.visibility)) {
    return 'default';
  }
  return item.eventType === 'fromGmail' ? 'private-auto' : 'private';
}

/** View-read items → neutral `ViewSourceEvent`s. Picks the masked fields explicitly, so
 *  nothing Google adds to a response can ride along into memory. */
export function toViewSourceEvents(
  items: readonly GoogleViewItem[],
  withMeeting: boolean
): ViewSourceEvent[] {
  return items.map((it): ViewSourceEvent => ({
    id: it.id,
    seriesId: it.recurringEventId,
    status: it.status,
    summary: it.summary,
    location: it.location,
    start: it.start,
    end: it.end,
    transparent: it.transparency === 'transparent',
    privacy: googlePrivacy(it),
    webLink: it.htmlLink,
    ...(withMeeting ? pickMeetingUrl(it) : {}),
  }));
}
