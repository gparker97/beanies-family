// Provider-agnostic calendar client seam (#32 Layer 4).
//
// The reconcile engine (Layer 5) depends ONLY on these interfaces — never on the
// Google REST impl or its types — so it's unit-testable with a fake and Outlook /
// Apple remain a real future seam. Token acquisition sits behind `TokenProvider`,
// so the engine never mints tokens or imports Google auth specifics.

import type { GoogleEventResource } from '@/utils/calendar/activityToGoogleEvent';

/**
 * A partial-field patch for a single event/instance. Widens `GoogleEventResource`'s
 * `status` (a `'confirmed'` literal) so a per-occurrence exception can `cancel` an
 * instance (`{status:'cancelled'}`) without casting. All fields optional — send only
 * what changes.
 */
export type GoogleEventPatch = Partial<Omit<GoogleEventResource, 'status'>> & {
  status?: 'confirmed' | 'cancelled';
};

/**
 * One expanded instance of a Google recurring event (from `events.instances`).
 * `originalStartTime` anchors the instance to the master's generated slot (it does
 * NOT move when the instance is rescheduled) — the reconcile matches on it to find
 * the instance for a beanies override's occurrence date. `id` is the instance id
 * (an event id in its own right — patchable/cancellable via `patchEventFields`).
 */
export interface CalendarInstance {
  id: string;
  status?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  originalStartTime?: { date?: string; dateTime?: string };
}

/** Classified failure kind — each drives a distinct reconcile path (#32 Layer 4). */
export type CalendarErrorKind =
  | 'auth' // 401 / invalid_grant → needs_reconnect (NEVER auto-clears the shared token)
  | 'forbidden' // 403 → permission / dropped granular scope
  | 'not_found' // 404 / 410 → missing remote event → re-create path
  | 'conflict' // 409 → event already exists → patch path
  | 'rate_limited' // 429 → transient, back off
  | 'transient' // 5xx / network → transient, back off
  | 'invalid' // 400 → Google rejected the request body/params — deterministic, never retryable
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

/** Minimal calendar metadata for the destination picker. */
export interface CalendarSummary {
  id: string;
  summary: string;
  primary: boolean;
  /**
   * Google's `calendarList` access role: 'owner' | 'writer' | 'reader' |
   * 'freeBusyReader'. Present in the response already, so reading it costs no
   * extra request and widens no mask.
   *
   * Used ONLY by the one-time import chooser (#94), to grey out calendars the
   * granted scope cannot read (holiday feeds, birthdays, subscribed calendars).
   * Without it a single holiday feed can fill the import's row cap with junk and
   * push the family's real events out of the review list. ABSENT is treated as
   * 'owner', so the chooser fails OPEN onto the existing 403-skip path rather
   * than hiding a calendar the user does own. The destination picker ignores it.
   */
  accessRole?: string;
}

/**
 * A Google event as the one-time IMPORT needs it (#94): content, recurrence, and
 * ownership.
 *
 * Deliberately NOT the same read as {@link EventTime}. That one is times-only and
 * expands recurring events into instances for clash detection; this one requests
 * content and keeps recurring MASTERS intact so a series can be imported as one
 * activity rather than N copies. Two questions, two reads, two field masks.
 *
 * `attendees` is absent by construction: the import never requests the guest list,
 * so other people's email addresses cannot reach the family's .beanpod.
 */
export interface CalendarEventFull {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { date?: string; dateTime?: string; timeZone?: string };
  end?: { date?: string; dateTime?: string; timeZone?: string };
  /** Raw RRULE/EXDATE/RDATE lines on a recurring MASTER. */
  recurrence?: string[];
  /** True when the signed-in user organizes it, so beanies may adopt it. */
  isOrganizer: boolean;
  status?: string;
  /**
   * Present on a modified or cancelled INSTANCE of a series. Such items are never
   * imported as candidates. A CANCELLED one is still load-bearing: it is how Google
   * records an occurrence the family removed, and the planner uses it to refuse to
   * adopt the master (adopting would put the removed occurrence back).
   */
  recurringEventId?: string;
  /**
   * The event's one join link (#150 P4): the video conference entry point, else
   * `hangoutLink`, screened by `safeHttpsUrl`. Only this derived string is kept;
   * `conferenceData` itself never reaches the object.
   */
  meetingUrl?: string;
  /** The event offered a join link that failed the screen (counted, never shown). */
  meetingUrlRejected?: true;
  /**
   * The event's iCalendar UID, exactly as Google holds it (`iCalUID`). An event imported
   * into or exported from Google keeps the same UID, which is the ONLY thing the calendar
   * file import matches a file's event against (plan 2026-12-03): no title or time matching.
   * A modified instance shares its master's UID.
   */
  iCalUid?: string;
}

/** What `listEventsForImport` read. `truncated` is true when the page cap stopped the read,
 *  so the list is incomplete. */
export interface ImportEventsRead {
  events: CalendarEventFull[];
  truncated: boolean;
}

/**
 * A single external event's time window — TIMES ONLY. The `events.list` read uses
 * a `fields` mask that omits summary/description/location/attendees, so event
 * content never crosses the wire. `transparent` reflects `transparency: 'transparent'`
 * (the owner marked the event "free", not busy). The `id` / `recurringEventId` are
 * opaque identifiers used solely to exclude beanies' OWN synced events from clash
 * detection — never displayed, persisted, or sent anywhere. (#34) */
export interface EventTime {
  /** Per-instance id (an expanded recurring instance has its own id). */
  id: string;
  /** For an expanded recurring instance, the master event id; else undefined. */
  recurringEventId?: string;
  /** Absolute start/end in ms (timed: from `dateTime`; all-day: local-midnight span). */
  startMs: number;
  endMs: number;
  /** `transparency === 'transparent'` → owner marked it "free", not busy. */
  transparent: boolean;
}

/**
 * One event on a calendar someone else owns, as a VIEW-ONLY calendar needs it
 * (plan 2026-11-17). Expanded instances (`singleEvents=true`), so a series arrives
 * as its occurrences, each carrying `recurringEventId`.
 *
 * Exactly the masked fields and nothing more: no `description`, no `attendees`, no
 * organizer or creator, so neither notes nor other people's addresses are read.
 * Raw Google shapes, unnormalized: the caller decides what to drop (cancelled,
 * beanies-origin) and what to strip (titles of a busy-only calendar) once, at its
 * store boundary. Held in memory only; never written to the family file.
 */
export interface CalendarViewEvent {
  id: string;
  recurringEventId?: string;
  status?: string;
  /** `'default'`, `'outOfOffice'` or `'fromGmail'` (the types requested). */
  eventType?: string;
  summary?: string;
  location?: string;
  start?: { date?: string; dateTime?: string; timeZone?: string };
  end?: { date?: string; dateTime?: string; timeZone?: string };
  /** `'transparent'` when the owner marked the event "free". */
  transparency?: string;
  /** `'default' | 'public' | 'private' | 'confidential'`. */
  visibility?: string;
  htmlLink?: string;
  /**
   * The event's one join link (#150 P4), as on {@link CalendarEventFull.meetingUrl}.
   * `normalizeViewEvents` keeps it only for a details event when asked to.
   */
  meetingUrl?: string;
  /** The event offered a join link that failed the screen (counted, never shown). */
  meetingUrlRejected?: true;
}

/**
 * Mints short-lived access tokens per connection. The Google impl reads the
 * connection's refresh token from the CRDT, refreshes via the OAuth proxy, caches
 * the access token, and writes back a rotated refresh token (never silent). A
 * permanent refresh failure (`invalid_grant`) surfaces as `CalendarApiError('auth')`.
 */
export interface TokenProvider {
  getAccessToken(connectionId: string): Promise<string>;
  /** Drop any cached access token for a connection (e.g. after disconnect / reconnect). */
  invalidate(connectionId: string): void;
  /**
   * Has Google permanently rejected THIS refresh token for this credential this
   * session (the latched `invalid_grant`)? Read-only. A latch recorded for an older
   * refresh token (replaced by a reconnect, on any device) reads as `false`.
   * Optional so a test provider need not implement it (absent reads as `false`).
   */
  isPermanentlyFailed?(connectionId: string, refreshToken: string): boolean;
}

/**
 * The operations the reconcile engine performs. All take a `connectionId` and
 * resolve a token internally via the injected `TokenProvider`. Errors are thrown
 * as `CalendarApiError` (classified); `deleteEvent` and `eventExists` treat a
 * missing remote event idempotently rather than throwing.
 */
/** Options for the two content reads (`listEventsForImport`, `listEventsForView`). */
export interface ContentReadOptions {
  /**
   * Request the meeting-link fields (`hangoutLink`, `conferenceData`) and derive
   * `meetingUrl` (#150 P4). Only when the caller's `locationLinksEnabled()` is true:
   * with it off, no join link is fetched from Google at all. Defaults to false.
   */
  includeMeetingUrl?: boolean;
  /**
   * `listEventsForImport` only: read EVERY event type (no `eventTypes` filter), so
   * out-of-office, focus-time, working-location, from-Gmail and birthday events come
   * back too. The calendar file import's duplicate check needs them: a calendar file
   * exported from Google carries those events, and one the check cannot see would be
   * pushed back as a second copy. It also requests the event UID (`iCalUid`) and does
   * not ask for deleted items (that planner discards them, and they count toward the page
   * cap). The Google one-time import leaves this off (its review would fill with synthetic
   * rows). Defaults to false.
   */
  allEventTypes?: boolean;
}

export interface CalendarClient {
  /**
   * Drop every cached token decision for a connection: the access token, any
   * in-flight refresh, and — critically — the latched permanent-failure state.
   *
   * MUST be called after a successful reconnect. The Google provider latches an
   * `invalid_grant` so a dead grant stops hammering the OAuth proxy; the latch is
   * pinned to the rejected refresh token, so a NEW stored token (a reconnect synced
   * from another device) is tried again without this call. Call it anyway on the
   * reconnecting device, so the cached access token and latch go at once.
   */
  invalidateConnection(connectionId: string): void;

  /**
   * Is this credential's refresh token latched as permanently rejected (a real
   * `invalid_grant`, not a transient or a single 401)? The view-only store reads it
   * to tell "sign in again" apart from "could not refresh just now": a double 401
   * throws `auth` without setting the latch, and that is only stale. Pass the
   * credential's CURRENT stored refresh token: a latch for an older token (a
   * reconnect on another device) does not count. Cleared by `invalidateConnection`.
   */
  hasPermanentAuthFailure(credentialId: string, refreshToken: string): boolean;

  /** Insert with a caller-supplied event id. Throws `conflict` if the id already exists. */
  insertEvent(
    connectionId: string,
    calendarId: string,
    eventId: string,
    resource: GoogleEventResource
  ): Promise<void>;
  /** Patch an existing event (also restores manual edits). */
  patchEvent(
    connectionId: string,
    calendarId: string,
    eventId: string,
    resource: GoogleEventResource
  ): Promise<void>;
  /**
   * Patch selected fields of an event/instance. Same wire call as `patchEvent`, but
   * accepts a partial body with a widened `status` — used to CANCEL a single
   * recurring instance (`{status:'cancelled'}`) or RESTORE it (`{status:'confirmed',
   * …master body}`). `eventId` may be a Google instance id. Throws classified
   * `CalendarApiError` (a caller treats `not_found` on a cancel/restore as already-gone).
   */
  patchEventFields(
    connectionId: string,
    calendarId: string,
    eventId: string,
    patch: GoogleEventPatch
  ): Promise<void>;
  /**
   * List the concrete instances of a recurring MASTER event over `[timeMinIso,
   * timeMaxIso)` (`events.instances`). Used to DISCOVER the instance id for a
   * beanies override's occurrence (once — the id is then stored + reused). Throws
   * `not_found` if the master isn't on Google yet (caller treats as benign-skip).
   *
   * `timeZone` (REQUIRED; the family's resolved home zone) is the zone Google
   * renders the returned `dateTime`s in. Without it Google uses the CALENDAR's own
   * zone, so on a calendar whose zone differs from the home zone an instance's date
   * slice lands on the wrong day and `matchInstanceForDate` never matches it.
   */
  listInstances(
    connectionId: string,
    calendarId: string,
    masterEventId: string,
    timeMinIso: string,
    timeMaxIso: string,
    timeZone: string
  ): Promise<CalendarInstance[]>;
  /** Delete an event. A missing event (404/410) resolves silently (idempotent). */
  deleteEvent(connectionId: string, calendarId: string, eventId: string): Promise<void>;
  /** Whether the event still exists remotely (404/410 → false) — remote-delete detection. */
  eventExists(connectionId: string, calendarId: string, eventId: string): Promise<boolean>;
  /** List the account's calendars for the destination picker. */
  listCalendars(connectionId: string): Promise<CalendarSummary[]>;
  /**
   * List event TIMES on one calendar over `[timeMinIso, timeMaxIso)`. Read-only,
   * times only — the impl uses a `fields` mask so event content (title/notes/
   * location/attendees) never returns. Recurring events are expanded into concrete
   * instances (`singleEvents=true`), cancelled events excluded. Errors are thrown as
   * classified `CalendarApiError` via the shared `authedFetch`. (#34)
   */
  listEventTimes(
    connectionId: string,
    calendarId: string,
    timeMinIso: string,
    timeMaxIso: string
  ): Promise<EventTime[]>;
  /**
   * List events WITH CONTENT on one calendar over `[timeMinIso, timeMaxIso)`, for
   * the one-time import (#94).
   *
   * Two deliberate differences from {@link listEventTimes}, which must not be
   * merged into it: `singleEvents=false`, so a recurring series returns as one
   * MASTER carrying its RRULE rather than as N expanded instances; and a wider
   * field mask that requests title, description, location and recurrence. The
   * mask still omits `attendees`, which is what keeps other people's email
   * addresses out of the family's file.
   *
   * A master whose DTSTART is in the past is returned when any of its instances
   * fall inside the window, which is how a two-year-old weekly swim lesson is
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
   * 2026-11-17). `credentialId` is a view account id, and the pair
   * (`credentialId`, `calendarId`) must be a calendar the family added
   * (`viewedCalendars`): any other pair, the in-memory pending credential included,
   * is refused with a `CalendarApiError` of kind `invalid` before any request (the
   * grant can read every calendar on the account; beanies reads only those added).
   * That refusal is a programming error, never a network state.
   *
   * Recurring events expanded (`singleEvents=true`), cancelled excluded, only
   * `default`, `outOfOffice` and `fromGmail` event types (no focus time, no working location),
   * and a field mask without description or attendees (see
   * {@link CalendarViewEvent}). `truncated` is true when the page cap stopped the
   * read early, so the caller can say "some events may be missing" instead of
   * presenting a partial calendar as complete. Errors are classified
   * `CalendarApiError`s from the shared `authedFetch`.
   */
  listEventsForView(
    credentialId: string,
    calendarId: string,
    timeMinIso: string,
    timeMaxIso: string,
    options?: ContentReadOptions
  ): Promise<{ events: CalendarViewEvent[]; truncated: boolean }>;
}
