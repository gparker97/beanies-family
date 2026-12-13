/**
 * Decide what a one-time Google Calendar import (#94) would do, without doing any
 * of it. Pure, so every rule below is testable without a client, a store or a DOM.
 *
 * The output is a list the review screen renders and the user ticks. Nothing here
 * writes anything; `calendarImportStore` turns the ticked subset into one batch.
 *
 * ## The two axes, which are NOT the same axis
 *
 * `outcome` is what the ROW SAYS to the user. `origin` is what the ENGINE MAY DO
 * afterwards. They usually agree, and there is one deliberate case where they do
 * not: a series whose repeat pattern beanies cannot express is shown as a copy AND
 * pinned to `origin: 'external'` even when the user organizes it, because adopting
 * it would let a later ordinary edit destroy their whole Google series. See
 * `unsupported-recurrence` below.
 */

import type {
  CalendarEventLink,
  CreateFamilyActivityInput,
  FamilyActivity,
  UUID,
} from '@/types/models';
import type { SourceEvent } from '@/services/calendar/CalendarClient';
import type { RecurrenceRule } from '@/types/recurrence';
import { parseRecurrence } from './parseRrule';
import { eventTimesToActivityFields } from './activityEventBody';
import { syncedActivityIdIn } from './eventDescription';
import { remoteEventIdOf } from './linkOwnership';
import { activityShadowFromRule } from '@/services/recurrence/adapters';
import { wallClockInZone } from '@/utils/timeZone';
import { withMeetingUrl } from '@/utils/location/locationLinks';

/** What the review row tells the user will happen to this event. */
export type ImportOutcome = 'adopt' | 'copy' | 'unsupported-recurrence';

/** Why a candidate was dropped before the user ever saw it. */
export type ImportSkipReason =
  | 'cancelled'
  | 'series-instance'
  | 'beanies-own-event'
  | 'beanies-stray'
  | 'unreadable-times'
  | 'duplicate-across-calendars';

export interface ImportCandidate {
  googleEventId: string;
  connectionId: string;
  calendarId: string;
  calendarLabel: string;
  outcome: ImportOutcome;
  /** What the ENGINE may do, recorded on the link. See the note at the top. */
  origin: NonNullable<CalendarEventLink['origin']>;
  /**
   * The ONLY copy of the activity fields. The review row renders from this, so the
   * list cannot disagree with what actually gets written.
   */
  draft: CreateFamilyActivityInput;
  /** Already imported on a previous run: shown, disabled, never re-created. */
  alreadyImported: boolean;
}

/**
 * Pin an `unsupported-recurrence` candidate to its NEXT occurrence instead of the
 * master's DTSTART.
 *
 * A master's start is its ORIGINAL start, which for a long-running series is often
 * years in the past. These candidates import as one-offs, so left on the DTSTART
 * they would land on a date the family will never scroll to — while the row, the
 * legend and the help article all promise "the next time it happens". The caller
 * resolves the occurrence via `listOccurrences`; this applies it.
 *
 * Pure, and deliberately narrow: it re-dates and nothing else, so the title, notes,
 * location, assignees and every other field stay exactly as planned. `zone` is the
 * family's home zone, the same one `planImport` converted the master's times in.
 */
export function redateToOccurrence(
  candidate: ImportCandidate,
  start: { date?: string; dateTime?: string } | undefined,
  end: { date?: string; dateTime?: string } | undefined,
  zone: string
): ImportCandidate {
  const times = eventTimesToActivityFields(start, end, zone);
  if (!times) return candidate;
  // Drop the OLD span fields before spreading the new ones, or a master that had
  // an `endDate` would keep it while `date` moved forward.
  const {
    date: _d,
    endDate: _e,
    isAllDay: _a,
    startTime: _s,
    endTime: _t,
    ...rest
  } = candidate.draft as CreateFamilyActivityInput & { endDate?: string };
  return { ...candidate, draft: { ...rest, ...times } as CreateFamilyActivityInput };
}

export interface ImportDefaults {
  /** Member who is running the import; becomes creator and sole assignee. */
  memberId: UUID;
  /** Destination calendar of this connection, already normalized off 'primary'. */
  destinationCalendarId: string;
  /** The family's resolved HOME zone: what an imported event's wall clock is read in
   *  (`settingsStore.resolveHomeTimeZoneNow().zone`, once per scan). */
  homeTimeZone: string;
  /**
   * Append the event's Google Calendar join link to the activity's location (#150 P4,
   * D6). The store passes `locationLinksEnabled()`. The push hash is recorded from the
   * composed draft, so adoption itself pushes nothing; a later edit pushes the composed
   * text to Google as the event location (D6, accepted).
   */
  includeMeetingUrl?: boolean;
  /**
   * Is this event id one beanies derived for an activity (an event of beanies' own whose
   * link was lost)? The connection's provider's `ownEventIds.isDerived`, or `() => false`
   * for a provider that assigns its own ids. The destination calendar is full of beanies'
   * own events and they all pass `isOrganizer`, so without this the import would offer
   * them back to the user. The link check catches the normal case; this catches a beanies
   * event whose link was lost (a partial teardown, a delete that failed), which would
   * otherwise import a second activity for something beanies already owns.
   */
  isOwnDerivedEventId: (eventId: string) => boolean;
  /**
   * The id of every activity in this family. An unlinked event whose beanies footer names
   * one of them is a copy of a beanies event (`syncedActivityIdIn`), skipped as
   * `beanies-stray`. A footer naming an activity outside this set may come from another
   * pod pushing to the same calendar, so that event is still offered.
   */
  existingActivityIds: ReadonlySet<string>;
}

export interface ImportSource {
  connectionId: string;
  calendarId: string;
  calendarLabel: string;
  events: SourceEvent[];
}

export interface ImportPlan {
  candidates: ImportCandidate[];
  skipped: Array<{ id: string; reason: ImportSkipReason }>;
  /** Candidates whose location carries the event's join link (0 unless `includeMeetingUrl`). */
  withMeetingLink: number;
}

/** Fields Google cannot tell us, chosen once, here, rather than at each call site. */
function activityDefaults(
  memberId: UUID
): Pick<
  FamilyActivity,
  'category' | 'feeSchedule' | 'reminderMinutes' | 'isActive' | 'createdBy' | 'assigneeIds'
> {
  return {
    // The neutral catch-all, for the Google import only: there a title guess was judged
    // wrong more often than right, and the user can change it in one tap afterwards. The
    // calendar file import overrides this on the draft with a guess the person reviews
    // and can correct per event before anything is saved (`planFileImport`).
    category: 'other_activity',
    feeSchedule: 'none',
    reminderMinutes: 0,
    isActive: true,
    createdBy: memberId,
    // The Google import's choice: the importer is the sole assignee. The activity form
    // requires at least one, but an EMPTY list is read as "the whole family" everywhere
    // (`belongsInMemberColumn`, `matchesAssigneeFilter`, the chip's `family` kind), so it
    // is not malformed: the calendar file import writes it for "Everyone"
    // (`planFileImport`), and editing such an activity later asks for an assignee.
    assigneeIds: [memberId],
  };
}

/**
 * The date an RRULE is anchored on, in the EVENT's own timezone.
 *
 * Google gives an offset-bearing `dateTime` plus the `timeZone` the series was
 * authored in. `BYDAY=TU` means Tuesday THERE, not Tuesday on whatever device
 * happens to be running the import, so the anchor-agreement checks in
 * `parseRecurrence` have to use this rather than the device-local date.
 * All-day events carry a bare `date`, which is already zone-free.
 */
function recurrenceAnchorYmd(ev: SourceEvent): string | null {
  if (ev.start?.date) return ev.start.date.slice(0, 10);
  const dt = ev.start?.dateTime;
  if (!dt) return null;
  const zone = ev.start?.timeZone;
  const at = new Date(dt);
  if (Number.isNaN(at.getTime())) return null;
  if (!zone) {
    // No zone given: the offset in the string is the best available truth, so
    // read the wall-clock date straight out of it rather than re-projecting.
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(dt);
    return m ? m[1] : null;
  }
  try {
    // ⚠️ The EVENT's zone, NOT the family home zone the activity's own fields are
    // read in: BYDAY is anchored where the series was authored. Same formatter as
    // the home-zone conversion, different zone.
    return wallClockInZone(at, zone).ymd;
  } catch {
    // An unknown IANA zone must not fail the whole scan; fall back to the offset.
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(dt);
    return m ? m[1] : null;
  }
}

/** What `draftFromEvent` needs that the event itself cannot say. */
export interface DraftDefaults {
  /** Member running the import; creator and (Google import) sole assignee. */
  memberId: UUID;
  /** The family's resolved HOME zone, the one an event's wall clock is read in. */
  homeTimeZone: string;
  /** Append the event's join link to the location (#150 P4). See `ImportDefaults`. */
  includeMeetingUrl?: boolean;
}

export type DraftFromEvent =
  | {
      ok: true;
      /** The activity fields, with the Google import's defaults (category, assignees). */
      draft: CreateFamilyActivityInput;
      /** The repeat rule was understood and is on the draft. */
      repeatParsed: boolean;
      /** The SOURCE event repeats (whether or not beanies could express it). */
      repeatingInSource: boolean;
    }
  | { ok: false; reason: 'unreadable-times' };

/**
 * One provider-neutral event to activity fields: title, notes, location, times in the
 * home zone, the repeat rule (or a one-off when it cannot be expressed), and defaults.
 * Shared by the Google import (`planImport`) and the calendar file import
 * (`planFileImport`), so the two can never convert an event differently.
 *
 * `forceUnsupported` treats the repeat as one beanies cannot express, so the draft is a
 * one-off on the event's own start (the Google import's removed-occurrence rule; the file
 * import's "import as one-time"). `rule` supplies an already-parsed rule (the file reader
 * parses, resolves COUNT and re-anchors before this), in place of parsing `recurrence`.
 *
 * Pure. Origin and outcome are the caller's: they depend on where the event lives.
 */
export function draftFromEvent(
  ev: SourceEvent,
  defaults: DraftDefaults,
  opts: { forceUnsupported?: boolean; rule?: RecurrenceRule } = {}
): DraftFromEvent {
  const times = eventTimesToActivityFields(ev.start, ev.end, defaults.homeTimeZone);
  if (!times) return { ok: false, reason: 'unreadable-times' };

  // ⚠️ The recurrence anchor is the event's OWN start date, not the importing
  // device's local date. `times.date` is wall clock in the family's HOME zone
  // (correct for the activity's own fields), but an RRULE's BYDAY/BYMONTHDAY is
  // anchored in the event's zone. Using the device date meant a Singapore 16:00 Tuesday
  // series, imported from a device west of that zone, resolved to Monday and
  // was silently demoted to `unsupported-recurrence`; a bare FREQ=MONTHLY was
  // worse, landing on the wrong day of every month with no refusal at all.
  // Reproducible: TZ=Pacific/Honolulu turned three of this module's tests red.
  const parsed = opts.forceUnsupported
    ? ({ ok: false, reason: 'extra-date-lines' } as const)
    : opts.rule
      ? ({ ok: true, rule: opts.rule } as const)
      : parseRecurrence(ev.recurrence, recurrenceAnchorYmd(ev) ?? times.date);
  const repeatingInSource = (ev.recurrence?.length ?? 0) > 0 || opts.rule !== undefined;

  const recurrenceFields: Partial<FamilyActivity> = parsed.ok
    ? {
        rule: parsed.rule,
        // The ONLY sanctioned derivation of the legacy shadow trio. Setting
        // recurrence/daysOfWeek/recurrenceEndDate by hand breaks the fidelity
        // contract `activityInWindow` and `computePushHash` depend on.
        ...activityShadowFromRule(parsed.rule),
      }
    : { recurrence: 'none' };

  // #150 P4: the join link joins the location text unless the text already holds it.
  const location = defaults.includeMeetingUrl
    ? withMeetingUrl(ev.location, ev.meetingUrl)
    : (ev.location ?? '');

  return {
    ok: true,
    repeatParsed: parsed.ok,
    repeatingInSource,
    draft: {
      title: ev.summary?.trim() || '',
      // Google's body goes to `notes`, NOT `description`. Only `notes` is
      // pushed back out (`eventDescription.ts`), so importing into
      // `description` would mean the first push WIPES the user's event body in
      // Google. This one line is what makes adoption near-lossless.
      ...(ev.description ? { notes: ev.description } : {}),
      ...(location ? { location } : {}),
      ...times,
      ...recurrenceFields,
      ...activityDefaults(defaults.memberId),
    } as CreateFamilyActivityInput,
  };
}

// NOTE: there is deliberately no local recurrence summariser here. The row's
// repeat chip renders through `useRecurrenceLabel().describe`, which wraps the
// one canonical `describeRule`. A second generator here would have been the
// fourth such formatter in the app's history and — being a plain string in a
// `.ts` file — would have shipped hardcoded English straight past the template
// i18n lint.

/**
 * Build the review list.
 *
 * `existingLinks` are this family's links across ALL connections, which is how
 * re-running the import re-creates nothing: it is a property of the data, not of a
 * stored cursor, so it survives a reinstall and a second device.
 */
export function planImport(
  sources: ImportSource[],
  existingLinks: CalendarEventLink[],
  defaults: ImportDefaults
): ImportPlan {
  const linkedGoogleIds = new Set(existingLinks.map(remoteEventIdOf));
  /** Event ids whose draft location carries the join link (#150 P4), for telemetry. */
  const joinable = new Set<string>();
  const candidates: ImportCandidate[] = [];
  const skipped: ImportPlan['skipped'] = [];

  // Masters with at least one REMOVED occurrence. Google records those as separate
  // cancelled instances rather than as an EXDATE on the master, so the master's
  // own `recurrence[]` looks clean and would otherwise be adopted verbatim,
  // putting back a lesson the family deliberately deleted.
  const mastersWithRemovedOccurrences = new Set<string>();
  for (const source of sources) {
    for (const ev of source.events) {
      if (ev.status === 'cancelled' && ev.seriesId) {
        mastersWithRemovedOccurrences.add(ev.seriesId);
      }
    }
  }

  for (const source of sources) {
    for (const ev of source.events) {
      if (ev.status === 'cancelled') {
        skipped.push({ id: ev.id, reason: 'cancelled' });
        continue;
      }
      // A modified or cancelled INSTANCE of a series. The master carries the whole
      // series, so importing an instance too would double it.
      if (ev.seriesId) {
        skipped.push({ id: ev.id, reason: 'series-instance' });
        continue;
      }
      if (defaults.isOwnDerivedEventId(ev.id)) {
        skipped.push({ id: ev.id, reason: 'beanies-own-event' });
        continue;
      }
      // An UNLINKED event whose footer names an activity the family already holds is a copy
      // of a beanies event (for example the series Google splits off on "This and following
      // events"); offering it would create a second activity. A linked adopted event carries
      // the same footer once pushed, so it falls through and shows as already imported.
      if (
        syncedActivityIdIn(ev.description, defaults.existingActivityIds) !== null &&
        !linkedGoogleIds.has(ev.id)
      ) {
        skipped.push({ id: ev.id, reason: 'beanies-stray' });
        continue;
      }

      const converted = draftFromEvent(ev, defaults, {
        forceUnsupported: mastersWithRemovedOccurrences.has(ev.id),
      });
      if (!converted.ok) {
        skipped.push({ id: ev.id, reason: 'unreadable-times' });
        continue;
      }

      // Adoption needs BOTH: the user must organize it (Google refuses a patch
      // otherwise), and it must live on the calendar this connection writes to,
      // because the link carries no calendarId and every push targets the
      // destination. An adopted event on another calendar would 404 and then be
      // re-inserted onto the destination as a duplicate.
      const onDestination = source.calendarId === defaults.destinationCalendarId;
      const adoptable = ev.isOrganizer && onDestination;

      let outcome: ImportOutcome;
      let origin: NonNullable<CalendarEventLink['origin']>;

      if (converted.repeatParsed) {
        outcome = adoptable ? 'adopt' : 'copy';
        origin = adoptable ? 'adopted' : 'external';
      } else if (converted.repeatingInSource) {
        // 🔴 NEVER adopted, whoever organizes it. This imports as a ONE-OFF, and
        // `CalendarEventBody.recurrence` is a REQUIRED field that a non-recurring
        // activity fills with `[]`. So if this were adopted, the user's first
        // ordinary edit in beanies would PATCH the Google master with an empty
        // recurrence and collapse their entire series into a single event, silently
        // destroying every future occurrence. `external` makes that push impossible.
        outcome = 'unsupported-recurrence';
        origin = 'external';
      } else {
        outcome = adoptable ? 'adopt' : 'copy';
        origin = adoptable ? 'adopted' : 'external';
      }

      if (defaults.includeMeetingUrl && ev.meetingUrl) joinable.add(ev.id);

      candidates.push({
        googleEventId: ev.id,
        connectionId: source.connectionId,
        calendarId: source.calendarId,
        calendarLabel: source.calendarLabel,
        outcome,
        origin,
        alreadyImported: linkedGoogleIds.has(ev.id),
        draft: converted.draft,
      });
    }
  }

  // Google cannot order this read for us: `orderBy=startTime` requires
  // `singleEvents=true`, and this read deliberately uses false to get masters.
  candidates.sort((a, b) => a.draft.date.localeCompare(b.draft.date));

  // ONE row per Google event id, whatever how many of the chosen calendars carry
  // it. An invitation appears with the SAME id on the organizer's calendar and on
  // every attendee's, so scanning two of the family's calendars would otherwise
  // offer the school concert twice — and committing both would write two
  // activities whose links share one `googleEventId`, which the reconcile engine
  // has no way to tell apart. The ADOPTABLE copy wins (it is the one on the
  // destination calendar, so beanies can keep it in step); otherwise the first by
  // date, which the sort above has already settled.
  const deduped: ImportCandidate[] = [];
  const seen = new Map<string, number>();
  for (const c of candidates) {
    const at = seen.get(c.googleEventId);
    if (at === undefined) {
      seen.set(c.googleEventId, deduped.length);
      deduped.push(c);
      continue;
    }
    const keep = deduped[at].origin === 'adopted' ? deduped[at] : c;
    const drop = keep === c ? deduped[at] : c;
    deduped[at] = keep;
    skipped.push({ id: drop.googleEventId, reason: 'duplicate-across-calendars' });
  }

  const withMeetingLink = deduped.filter((c) => joinable.has(c.googleEventId)).length;

  return { candidates: deduped, skipped, withMeetingLink };
}
