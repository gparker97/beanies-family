// The provider-neutral calendar client (#32 Layer 4, made provider-neutral in #157).
//
// Every calendar capability (push sync, the one-time import, view-only calendars, the
// clash check) reaches a calendar through this interface and these types, and never
// through a provider's own formats. The vocabulary is iCalendar's (RFC 5545), the
// interchange standard every provider maps to: `summary`, `status`, `start`/`end`,
// `recurrence`, `uid`. Each provider translates at its own boundary (Google:
// `providers/google/googleWire.ts`). A provider is picked per record through
// `providers/registry.ts`; this file imports nothing.

// ── Write side ───────────────────────────────────────────────────────────────

/**
 * A start or end as beanies WRITES it.
 *  - `date`: an all-day `YYYY-MM-DD`. On an `end` it is EXCLUSIVE (as `DTEND;VALUE=DATE`):
 *    a one-day event on the 10th ends on the 11th.
 *  - `dateTime`: a local wall time (`YYYY-MM-DDTHH:mm:ss`) in `timeZone` (an IANA id), or
 *    an offset-bearing instant.
 */
export type EventDateTime = { date: string } | { dateTime: string; timeZone?: string };

/**
 * The event beanies writes for an activity (or a recurring master).
 *
 * `recurrence` holds RRULE/EXDATE lines, `[]` for a single event. It is always present,
 * so an update can CLEAR a rule the activity no longer has.
 *
 * NO ALARMS, EVER. Reminders live in beanies, where they are more configurable; an alarm
 * on both surfaces means duplicate alerts from two apps for the same event (greg,
 * 2026-07-23). There is deliberately no reminder field: every provider must write "no
 * reminders" on every event it creates or updates, suppressing the calendar's own default
 * alert too.
 */
export interface CalendarEventBody {
  summary: string;
  description?: string;
  /** Set only when non-blank. */
  location?: string;
  start: EventDateTime;
  end: EventDateTime;
  recurrence: string[];
}

/**
 * The body for ONE occurrence of a recurring event (modify or restore). A single
 * occurrence never carries a rule, so `recurrence` is absent (not `[]`): Google, for one,
 * rejects the field's PRESENCE on an instance with HTTP 400.
 */
export type CalendarOccurrenceBody = Omit<CalendarEventBody, 'recurrence'>;

// ── Read side ────────────────────────────────────────────────────────────────

/**
 * A start or end as a provider RETURNS it. Deliberately loose (every field optional), so
 * a malformed item still reaches the readers' malformed / unreadable counters instead of
 * being rejected by the type. Same meaning as {@link EventDateTime}.
 */
export interface SourceEventTime {
  date?: string;
  dateTime?: string;
  timeZone?: string;
}

/**
 * One occurrence of a recurring event, as `listOccurrences` returns it.
 *
 * `id` is the provider's OPAQUE occurrence handle, passed back unchanged to
 * `updateOccurrence` / `cancelOccurrence` / `restoreOccurrence` (Google: the instance id).
 * It is discovered once and stored on the exception link, then reused.
 *
 * `occurrenceYmd` is the occurrence's ORIGINAL slot date (`YYYY-MM-DD`) in the zone the
 * read was asked for: it does not move when the occurrence is rescheduled, so it is what
 * a beanies override's occurrence date is matched against.
 */
export interface EventOccurrence {
  id: string;
  occurrenceYmd: string;
  /** The occurrence was removed (skipped). Cancelled occurrences are returned, flagged. */
  cancelled: boolean;
  /** Where the occurrence is now (after any reschedule). */
  start?: SourceEventTime;
  end?: SourceEventTime;
}

/**
 * An event as the one-time IMPORT needs it (#94): content, recurrence, and ownership.
 * Also the shape the calendar file import's reader produces (`ImportEvent`), so both
 * planners convert events through one `draftFromEvent`.
 *
 * Deliberately NOT the same read as {@link EventTime}. That one is times-only and expands
 * recurring events into occurrences for clash detection; this one requests content and
 * keeps recurring MASTERS intact so a series can be imported as one activity rather than
 * N copies. Two questions, two reads.
 *
 * `attendees` is absent by construction: the import never requests the guest list, so
 * other people's email addresses cannot reach the family's .beanpod.
 */
export interface SourceEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: SourceEventTime;
  end?: SourceEventTime;
  /** Raw RRULE/EXDATE/RDATE lines on a recurring MASTER. */
  recurrence?: string[];
  /** True when the signed-in user organizes it, so beanies may adopt it. */
  isOrganizer: boolean;
  status?: string;
  /**
   * The series this item belongs to: present on a modified or cancelled OCCURRENCE of a
   * series. Such items are never imported as candidates. A CANCELLED one is still
   * load-bearing: it is how a provider may record an occurrence the family removed, and
   * the planner uses it to refuse to adopt the master (adopting would put the removed
   * occurrence back).
   */
  seriesId?: string;
  /**
   * The event's one join link (#150 P4), screened as a machine-supplied https URL. Only
   * this derived string is kept; the provider's conference data never reaches the object.
   */
  meetingUrl?: string;
  /** The event offered a join link that failed the screen (counted, never shown). */
  meetingUrlRejected?: true;
  /**
   * The event's iCalendar UID. An event imported into or exported from a calendar keeps
   * the same UID, which is the ONLY thing the calendar file import matches a file's event
   * against (plan 2026-12-03): no title or time matching. A modified occurrence shares its
   * master's UID.
   */
  uid?: string;
}

/** What `listEventsForImport` read. `truncated` is true when the page cap stopped the read,
 *  so the list is incomplete. */
export interface ImportEventsRead {
  events: SourceEvent[];
  truncated: boolean;
}

/**
 * A single external event's time window, TIMES ONLY: event content never crosses the
 * wire for this read. The `id` / `seriesId` are opaque identifiers used solely to exclude
 * beanies' OWN synced events from clash detection, never displayed, persisted, or sent
 * anywhere. (#34)
 */
export interface EventTime {
  /** Per-occurrence id (an expanded recurring occurrence has its own id). */
  id: string;
  /** For an expanded recurring occurrence, the series (master) event id; else undefined. */
  seriesId?: string;
  /** Absolute start/end in ms (timed: from `dateTime`; all-day: local-midnight span). */
  startMs: number;
  endMs: number;
  /** The owner marked the event "free" (TRANSP:TRANSPARENT), not busy. */
  transparent: boolean;
}

/**
 * One event on a calendar someone else owns, as a VIEW-ONLY calendar needs it (plan
 * 2026-11-17). Expanded occurrences, so a series arrives as its occurrences, each
 * carrying `seriesId`.
 *
 * No `description`, no attendees, no organizer or creator: neither notes nor other
 * people's addresses are read. Unnormalized: `normalizeViewEvents` decides once, at the
 * store boundary, what to drop (cancelled, beanies-origin) and what to strip (titles of a
 * busy-only or private event). Held in memory only; never written to the family file.
 */
export interface ViewSourceEvent {
  id: string;
  seriesId?: string;
  status?: string;
  summary?: string;
  location?: string;
  start?: SourceEventTime;
  end?: SourceEventTime;
  /** The owner marked the event "free" (TRANSP:TRANSPARENT), not busy. */
  transparent: boolean;
  /**
   * How private the event is (CLASS in iCalendar terms):
   *  - `default`: not marked private;
   *  - `private`: the owner marked it private (or confidential);
   *  - `private-auto`: the PROVIDER made it private automatically, not the owner (Google:
   *    an event created from an email, which Google marks private by default).
   */
  privacy: 'default' | 'private' | 'private-auto';
  /** A link to the event in the provider's own calendar app. */
  webLink?: string;
  /** The event's one join link (#150 P4), as on {@link SourceEvent.meetingUrl}.
   *  `normalizeViewEvents` keeps it only for a details event when asked to. */
  meetingUrl?: string;
  /** The event offered a join link that failed the screen (counted, never shown). */
  meetingUrlRejected?: true;
}

/** What `listEventsForView` read. */
export interface ViewEventsRead {
  events: ViewSourceEvent[];
  truncated: boolean;
}

/** Minimal calendar metadata for the destination picker. */
export interface CalendarSummary {
  id: string;
  summary: string;
  primary: boolean;
  /**
   * The provider's access level on this calendar, in `ViewedCalendarAccessRole` values:
   * 'owner' | 'writer' | 'reader' | 'freeBusyReader'.
   *
   * Used by the one-time import chooser (#94), to grey out calendars the granted access
   * cannot read (holiday feeds, birthdays, subscribed calendars), and recorded on a
   * viewed calendar. ABSENT is treated as 'owner', so the chooser fails OPEN onto the
   * existing 403-skip path rather than hiding a calendar the user does own. The
   * destination picker ignores it.
   */
  accessRole?: string;
}

// ── Errors ───────────────────────────────────────────────────────────────────

/** Classified failure kind: each drives a distinct reconcile path (#32 Layer 4). Each
 *  provider maps its own failures onto these (Google: `classifyStatus`). */
export type CalendarErrorKind =
  | 'auth' // the credential is rejected → needs_reconnect (NEVER auto-clears the shared token)
  | 'forbidden' // permission refused / a dropped granular permission
  | 'not_found' // the remote event is missing → re-create path
  | 'conflict' // the event already exists
  | 'rate_limited' // throttled → transient, back off
  | 'transient' // server or network failure → transient, back off
  | 'invalid' // the provider rejected the request body/params: deterministic, never retryable
  | 'unknown';

/** A classified calendar API error. Carries the kind the engine branches on. */
export class CalendarApiError extends Error {
  readonly kind: CalendarErrorKind;
  readonly status?: number;
  constructor(kind: CalendarErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'CalendarApiError';
    this.kind = kind;
    this.status = status;
  }
}

// ── The client ───────────────────────────────────────────────────────────────

/** Options for the two content reads (`listEventsForImport`, `listEventsForView`). */
export interface ContentReadOptions {
  /**
   * Request the event's join link and derive `meetingUrl` (#150 P4). Only when the
   * caller's `locationLinksEnabled()` is true: with it off, no join link is fetched at
   * all. Defaults to false.
   */
  includeMeetingUrl?: boolean;
  /**
   * `listEventsForImport` only: read EVERY event type, so out-of-office, focus-time,
   * working-location, email-created and birthday events come back too. The calendar file
   * import's duplicate check needs them: a calendar file exported from a calendar carries
   * those events, and one the check cannot see would be pushed back as a second copy. It
   * also requests the event `uid` and does not ask for deleted items (that planner
   * discards them). The one-time import leaves this off (its review would fill with
   * synthetic rows). Defaults to false.
   *
   * The sync store's stray sweep (plan 2026-12-13) relies on it too: it needs masters
   * with their description and no cancelled tombstones. Tightening this for the file
   * import alone would silently change what the sweep sees; split the option instead.
   */
  allEventTypes?: boolean;
}

/**
 * The operations every capability performs. All take a credential id (a connection, a
 * view account, or the pending credential) and resolve their own access internally.
 * Errors are thrown as classified `CalendarApiError`s; `deleteEvent` and `eventExists`
 * treat a missing remote event idempotently rather than throwing.
 */
export interface CalendarClient {
  /**
   * Drop every cached access decision for a credential: a cached access token, any
   * in-flight refresh, and the latched permanent-failure state.
   *
   * MUST be called after a successful reconnect on the reconnecting device. A provider
   * with no credential of its own (device-bound) makes this a no-op.
   */
  invalidateConnection(connectionId: string): void;

  /**
   * Is this credential latched as permanently rejected (not a transient, not a single
   * refusal)? The view-only store reads it to tell "sign in again" apart from "could not
   * refresh just now". Pass the credential's CURRENT stored refresh token: a latch for an
   * older token (a reconnect on another device) does not count. Cleared by
   * `invalidateConnection`. A device-bound provider returns `false`.
   */
  hasPermanentAuthFailure(credentialId: string, refreshToken: string): boolean;

  /**
   * Create the event for an activity and return its id. THE PROVIDER decides the id.
   *
   * IDEMPOTENT per (calendar, activityId): a repeat call (a crash before the link was
   * recorded, or a second device pushing the same activity) must not create a second
   * event, and returns the same id. Google derives the id from the activity id and, when
   * it already exists (a peer created it, or a deleted event keeps its id reserved),
   * updates it in place, which also restores a deleted one. A provider that assigns its
   * own ids must find the event it made before creating another.
   */
  createEvent(
    connectionId: string,
    calendarId: string,
    activityId: string,
    body: CalendarEventBody
  ): Promise<string>;

  /** Replace an existing event's content (also undoes manual edits made in the calendar).
   *  Throws `not_found` when the event is gone. */
  updateEvent(
    connectionId: string,
    calendarId: string,
    eventId: string,
    body: CalendarEventBody
  ): Promise<void>;

  /** Delete an event. A missing event resolves silently (idempotent). On disconnect the
   *  id may also be an OCCURRENCE handle (an exception link's id): a provider must treat
   *  that as harmless (Google cancels that one instance; a provider whose handles are
   *  not event ids does nothing). */
  deleteEvent(connectionId: string, calendarId: string, eventId: string): Promise<void>;

  /** Whether the event still exists remotely (missing or deleted → false): remote-delete
   *  detection. */
  eventExists(connectionId: string, calendarId: string, eventId: string): Promise<boolean>;

  /**
   * The occurrences of a recurring event over `[timeMinIso, timeMaxIso)`, ascending by
   * original occurrence, cancelled ones included and flagged. Used to DISCOVER the handle
   * for a beanies override's occurrence (once; the handle is then stored and reused), and
   * to find a series' next occurrence for the import. Throws `not_found` when the event
   * is not on the calendar.
   *
   * `timeZone` (REQUIRED; the family's resolved home zone) is the zone each occurrence's
   * `occurrenceYmd` is computed in, so an occurrence lands on the family's own date even on
   * a calendar whose own zone differs.
   */
  listOccurrences(
    connectionId: string,
    calendarId: string,
    eventId: string,
    timeMinIso: string,
    timeMaxIso: string,
    timeZone: string
  ): Promise<EventOccurrence[]>;

  /** Change one occurrence to `body` (move it, retitle it). Throws classified errors
   *  (`not_found` when the occurrence handle is dead). */
  updateOccurrence(
    connectionId: string,
    calendarId: string,
    occurrenceId: string,
    body: CalendarOccurrenceBody
  ): Promise<void>;

  /** Remove one occurrence (skip it). Throws classified errors. */
  cancelOccurrence(connectionId: string, calendarId: string, occurrenceId: string): Promise<void>;

  /**
   * Put one occurrence back to `body` (the master's generated value) after its override
   * is deleted: un-cancels a cancelled occurrence and moves a moved one back. Its own
   * operation because providers restore differently. Throws classified errors.
   */
  restoreOccurrence(
    connectionId: string,
    calendarId: string,
    occurrenceId: string,
    body: CalendarOccurrenceBody
  ): Promise<void>;

  /** List the account's calendars for the destination picker. */
  listCalendars(connectionId: string): Promise<CalendarSummary[]>;

  /**
   * List event TIMES on one calendar over `[timeMinIso, timeMaxIso)`. Read-only, times
   * only: event content (title/notes/location/attendees) is never requested. Recurring
   * events are expanded into concrete occurrences, cancelled events excluded. (#34)
   */
  listEventTimes(
    connectionId: string,
    calendarId: string,
    timeMinIso: string,
    timeMaxIso: string
  ): Promise<EventTime[]>;

  /**
   * List events WITH CONTENT on one calendar over `[timeMinIso, timeMaxIso)`, for the
   * one-time import (#94) and the calendar file import's duplicate check.
   *
   * Two deliberate differences from {@link listEventTimes}, which must not be merged into
   * it: a recurring series returns as one MASTER carrying its rule rather than as N
   * expanded occurrences; and title, description, location and recurrence are requested.
   * Attendees are not, which is what keeps other people's email addresses out of the
   * family's file.
   *
   * A master whose first occurrence is in the past is returned when any of its
   * occurrences fall inside the window, which is how a two-year-old weekly swim lesson is
   * importable under a future-only window.
   */
  listEventsForImport(
    connectionId: string,
    calendarId: string,
    timeMinIso: string,
    timeMaxIso: string,
    options?: ContentReadOptions
  ): Promise<ImportEventsRead>;

  /**
   * List events on a VIEW-ONLY calendar over `[timeMinIso, timeMaxIso)` (plan
   * 2026-11-17). `credentialId` is a view account id, and the pair (`credentialId`,
   * `calendarId`) must be a calendar the family added: every provider calls
   * `assertViewedPair` (`viewReadGuard.ts`) FIRST, so any other pair, the pending
   * credential included, is refused with a `CalendarApiError` of kind `invalid` before
   * any request. That refusal is a programming error, never a network state.
   *
   * Occurrences expanded, cancelled excluded, no description or attendees (see
   * {@link ViewSourceEvent}). `truncated` is true when the page cap stopped the read
   * early, so the caller can say "some events may be missing" instead of presenting a
   * partial calendar as complete.
   */
  listEventsForView(
    credentialId: string,
    calendarId: string,
    timeMinIso: string,
    timeMaxIso: string,
    options?: ContentReadOptions
  ): Promise<ViewEventsRead>;
}
