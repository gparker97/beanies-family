/**
 * Turn the tokenizer's {@link IcsEvent}s into {@link ImportEvent}s: provider-neutral events in
 * the SAME shape as every provider's import read (`SourceEvent`), so the existing
 * `eventTimesToActivityFields` and `parseRecurrence` read them with no new conversion code.
 * Pure: no logging, no store, no DOM. The caller logs.
 *
 * Two steps, so a change of look-back never re-reads the file:
 * - {@link toImportEvents} (async, range-INDEPENDENT): time zones, durations, repeats, skipped
 *   dates, edited occurrences, prose clean-up, and the derived ids (`crypto.subtle`).
 * - {@link applyRange} (sync, pure, cheap): re-anchors old series to the range start, drops
 *   exceptions before it, and flags what falls outside. Ids never depend on the range.
 *
 * ## Time
 * Activity times have no zone: `date` + `startTime` are wall clock in the family HOME zone.
 * So every time here becomes an INSTANT (`dateTime`, ISO UTC) plus the zone it was written in
 * (`timeZone`), exactly as Google returns them, and `eventTimesToActivityFields` projects it
 * into the home zone:
 * - `Z` is UTC; `TZID` is an IANA zone, or a Windows zone name through the CLDR map, or an
 *   `/vendor/.../Area/City` path whose tail is IANA;
 * - a floating time (no `TZID`) is wall clock in the home zone;
 * - an unknown `TZID` is read as floating and the event is flagged `zoneGuessed`.
 * `VALUE=DATE` gives `date` with an EXCLUSIVE end, as Google does.
 *
 * ## Repeats (each rule unit-tested)
 * - `recurrence` carries only the RRULE; EXDATE becomes `skippedYmds` (home-zone dates); any
 *   RDATE or EXRULE adds a bare marker line so `parseRecurrence` refuses `extra-date-lines`.
 * - A UTC or TZID `UNTIL` becomes the home-zone date of the last occurrence it allows, before
 *   `parseRecurrence` (which reads the UTC date literally) sees it.
 * - On an ALL-DAY series a `Z` date-time in UNTIL, EXDATE or RECURRENCE-ID has two readings
 *   (exporters differ), and the one that names a real occurrence wins: see `dateReadings`.
 * - In a yearly rule, `BYMONTH`/`BYMONTHDAY` equal to the start date are dropped, so Outlook
 *   and Apple birthdays are not refused.
 * - `COUNT` becomes an `UNTIL` on the last occurrence (`activityInWindow` treats a COUNT series
 *   as ongoing and would push a finished one).
 * - A repeat whose start date in its own zone differs from its home-zone date is
 *   `unsupported-repeat` (BYDAY is anchored in the source zone but expanded from the home date).
 * - An EXDATE or RECURRENCE-ID that is not a real occurrence is dropped and counted; a
 *   canceled RECURRENCE-ID becomes a skipped date; `RANGE=THISANDFUTURE` makes the series
 *   `unsupported-repeat`; a RECURRENCE-ID with no master in the file imports as a one-time
 *   event.
 *
 * ## Ids
 * Masters: `uuidFromParts(['ical-uid', familyId, uid])`; edits, skipped dates and orphaned
 * edits: `[..., uid, occurrenceYmd]`. An event with no UID gets one derived from its title,
 * start and end. See the plan's section 3 for why the family id is salted in.
 */

import type { SourceEvent } from '@/services/calendar/CalendarClient';
import type { UUID } from '@/types/models';
import type { RecurrenceRule } from '@/types/recurrence';
import {
  LOCATION_MAX_CHARS,
  NOTES_MAX_CHARS,
  READ_SLICE_EVENTS,
  TITLE_MAX_CHARS,
} from '@/constants/calendarFileImport';
import {
  firstDueOnOrAfter,
  occurrencesInRange,
  previewNext,
} from '@/services/recurrence/recurrenceEngine';
import { addDaysYmd, daysBetweenYmd, getWeekdayOrdinalInMonth, parseLocalDate } from '@/utils/date';
import { sha256HexOfParts } from '@/utils/encoding';
import { uuidFromParts } from '@/utils/uuidFromParts';
import { deviceTimeZone, isValidTimeZone, wallClockInZone, zonedInstant } from '@/utils/timeZone';
import { eventTimesToActivityFields } from '../activityEventBody';
import { parseRecurrence, type RruleRefusal } from '../parseRrule';
import type { IcsEvent, IcsProperty } from './parseIcs';
import { windowsZoneToIana } from './windowsZones';

/** Why an event cannot be imported as it stands (grouped in review). */
export type ImportProblem = 'unsupported-repeat' | 'no-start' | 'canceled' | 'unreadable-times';

/** Which repeat rule failed, for diagnostics; the person sees `unsupported-repeat`. */
export type RepeatRefusal =
  | RruleRefusal
  | 'this-and-future'
  | 'zone-date-shift'
  /** Re-anchoring would change a monthly-by-weekday rule's ordinal ("last Friday" landing
   *  on a 4th Friday reads back as "4th Friday"): see `applyRange`. */
  | 'reanchor-ordinal';

/** The prefix every derived id is hashed under. Provider-neutral so a later Apple or CalDAV
 *  reader (#160, #157) mints the same ids for the same events. */
export const ICAL_UID_ID_PREFIX = 'ical-uid';

/**
 * One event from a calendar file, ready for the planner. A superset of `SourceEvent`:
 * `id` is the derived activity id, `isOrganizer` is always false (a file import never adopts),
 * `status` is `'cancelled'` for a canceled event.
 */
export interface ImportEvent extends SourceEvent {
  /** The event's UID (or a derived `beanies-derived-...` one when the file had none).
   *  Always present here, unlike on a provider's `SourceEvent`. */
  uid: string;
  /** True when the file had no UID and {@link uid} was derived from title, start and end. */
  uidDerived: boolean;
  /** The activity id this event would be written under (also `id`). */
  activityId: UUID;
  /**
   * Home-zone date (`YYYY-MM-DD`) of the occurrence this event replaces. Set on an edit
   * (`edits[]`) and on a RECURRENCE-ID with no master (imported one-time); else undefined.
   */
  occurrenceYmd?: string;
  /** Home-zone date of the start, or null when the start is missing or unreadable. */
  startYmd: string | null;
  /** Skipped occurrences (home-zone `YYYY-MM-DD`, ascending), each a real occurrence. */
  skippedYmds: string[];
  /** The override-child activity id for each skipped date, keyed by that date. */
  skippedActivityIds: Record<string, UUID>;
  /** Edited single occurrences, each a real occurrence with its own `activityId`. */
  edits: ImportEvent[];
  /** A `TZID` this reader does not know was read as home-zone wall clock. */
  zoneGuessed: boolean;
  /** Set when the event cannot be imported as it stands. */
  problem?: ImportProblem;
  /** Set with `problem: 'unsupported-repeat'`. */
  repeatRefusal?: RepeatRefusal;
  /**
   * The parsed repeat rule (COUNT already resolved to an end date), present only on a
   * supported series. `parseRecurrence(recurrence, startYmd)` returns this same rule.
   */
  rule?: RecurrenceRule;
  /** EXDATEs and RECURRENCE-IDs dropped because they were not real occurrences (or could not
   *  be read). */
  droppedExceptions: number;
  /** 1-based line the VEVENT began on, for diagnostics. */
  line: number;
}

/** An event after {@link applyRange}. */
export interface RangedImportEvent extends ImportEvent {
  /**
   * Outside the chosen range: a series that ended before the range start, or a one-time
   * event (including an `unsupported-repeat` series brought in as one-time on its original
   * start, and every other problem event) whose start date is before it.
   */
  outOfRange: boolean;
}

export interface ToImportEventsOptions {
  /** The family's resolved home zone. An invalid one falls back to this device's zone. */
  homeZone: string;
  familyId: string;
  /** The calendar's METHOD (from the tokenizer). `CANCEL` marks every event canceled. */
  method?: string;
  /**
   * Awaited after every `READ_SLICE_EVENTS` units of work in each stage. `readIcs` passes one
   * that yields to the main thread, reports progress and throws to abort.
   */
  onSlice?: (done: number, total: number) => Promise<void> | void;
}

/** The digest (`crypto.subtle`) failed, so no id can be derived. */
export class ImportIdError extends Error {
  readonly kind = 'no-crypto' as const;
  constructor(cause: unknown) {
    super('calendar file import: id digest failed', { cause });
    this.name = 'ImportIdError';
  }
}

// ---------------------------------------------------------------------------
// Prose
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Remove every `<tag ...>...</tag>` block of one kind (script, style), case-insensitively. */
function dropBlocks(html: string, tag: string): string {
  let out = html;
  for (;;) {
    const lower = out.toLowerCase();
    const open = lower.indexOf(`<${tag}`);
    if (open < 0) return out;
    const close = lower.indexOf(`</${tag}`, open);
    const end = close < 0 ? -1 : lower.indexOf('>', close);
    out = out.slice(0, open) + (end < 0 ? '' : out.slice(end + 1));
  }
}

/**
 * Plain text from a description that may be HTML (Google's export writes `<br>`, `<a>`,
 * `<b>`). Pure, no DOM: block ends and `<br>` become line breaks, every other tag goes, a few
 * entities are decoded, and runs of blank lines collapse. Text with no tag is returned as is.
 */
export function stripHtml(text: string): string {
  if (!/<\/?[a-z][^>]*>/i.test(text)) return text;
  let out = dropBlocks(dropBlocks(text, 'script'), 'style');
  out = out.replace(/<br\s*\/?>/gi, '\n');
  out = out.replace(/<\/(?:p|div|li|tr|h[1-6])\s*>/gi, '\n');
  out = out.replace(/<[^>]*>/g, '');
  out = out.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const code =
        body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : Number(body.slice(1));
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named ?? whole;
  });
  out = out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  return out.trim();
}

/** At most `max` characters, never splitting a surrogate pair; a cut ends with an ellipsis. */
export function capText(text: string, max: number): string {
  if (text.length <= max) return text;
  let cut = text.slice(0, max - 1);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function cleanTitle(raw: string | undefined): string | undefined {
  const t = raw?.replace(/\s*\n\s*/g, ' ').trim();
  return t ? capText(t, TITLE_MAX_CHARS) : undefined;
}

function cleanLocation(raw: string | undefined): string | undefined {
  const t = raw?.replace(/\s*\n\s*/g, ', ').trim();
  return t ? capText(t, LOCATION_MAX_CHARS) : undefined;
}

function cleanNotes(raw: string | undefined): string | undefined {
  const t = raw === undefined ? undefined : stripHtml(raw).trim();
  return t ? capText(t, NOTES_MAX_CHARS) : undefined;
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

const MIN_YEAR = 1900;
const MAX_YEAR = 2100;
const DATE_RE = /^(\d{4})(\d{2})(\d{2})$/;
const DATETIME_RE = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/i;

type IcsTime =
  | { kind: 'date'; ymd: string }
  | {
      kind: 'timed';
      /** Wall clock as written, in `zone`. */
      ymd: string;
      hhmm: string;
      zone: string;
      /** The TZID was unknown, so `zone` is the home zone by assumption. */
      guessed: boolean;
    };

interface Ctx {
  /** Home zone, or this device's zone when the home zone is unknown to the engine. */
  zone: string;
  methodCancel: boolean;
  zoneCache: Map<string, string | null>;
}

/** One read's context. Shared by {@link toImportEvents} and {@link masterOccurrences} so the
 *  two cannot read a zone differently. */
function newCtx(homeZone: string, method?: string): Ctx {
  return {
    zone: isValidTimeZone(homeZone) ? homeZone : deviceTimeZone(),
    methodCancel: (method ?? '').toUpperCase() === 'CANCEL',
    zoneCache: new Map(),
  };
}

/** `YYYY-MM-DD` when y/m/d is a real date within 1900-2100, else null. */
function realYmd(y: number, m: number, d: number): string | null {
  if (y < MIN_YEAR || y > MAX_YEAR || m < 1 || m > 12 || d < 1) return null;
  const at = new Date(Date.UTC(y, m - 1, d));
  if (at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** A TZID to an IANA zone this engine knows, or null. Cached per read. */
function resolveZone(tzid: string, ctx: Ctx): string | null {
  const cached = ctx.zoneCache.get(tzid);
  if (cached !== undefined) return cached;
  const name = tzid.trim();
  let zone: string | null = null;
  if (name && isValidTimeZone(name)) zone = name;
  if (!zone) {
    const windows = windowsZoneToIana(name);
    if (windows && isValidTimeZone(windows)) zone = windows;
  }
  if (!zone && name.startsWith('/')) {
    // `/mozilla.org/20050126_1/America/New_York`, `/freeassociation.sourceforge.net/...`:
    // try the last three, then two segments.
    const segments = name.split('/').filter(Boolean);
    for (const take of [3, 2]) {
      if (segments.length < take) continue;
      const tail = segments.slice(-take).join('/');
      if (isValidTimeZone(tail)) {
        zone = tail;
        break;
      }
    }
  }
  ctx.zoneCache.set(tzid, zone);
  return zone;
}

/** One DATE or DATE-TIME value (no list), or null when unreadable. */
function parseTimeValue(raw: string, params: IcsProperty['params'], ctx: Ctx): IcsTime | null {
  const v = raw.trim();
  const dm = DATE_RE.exec(v);
  if (dm) {
    const ymd = realYmd(Number(dm[1]), Number(dm[2]), Number(dm[3]));
    return ymd ? { kind: 'date', ymd } : null;
  }
  const tm = DATETIME_RE.exec(v);
  if (!tm) return null;
  const ymd = realYmd(Number(tm[1]), Number(tm[2]), Number(tm[3]));
  if (!ymd || Number(tm[4]) > 23 || Number(tm[5]) > 59) return null;
  // Seconds are dropped: activity times are HH:mm.
  const hhmm = `${tm[4]}:${tm[5]}`;
  if (tm[7]) return { kind: 'timed', ymd, hhmm, zone: 'UTC', guessed: false };
  const tzid = params.TZID;
  if (tzid) {
    const zone = resolveZone(tzid, ctx);
    if (zone) return { kind: 'timed', ymd, hhmm, zone, guessed: false };
    return { kind: 'timed', ymd, hhmm, zone: ctx.zone, guessed: true };
  }
  return { kind: 'timed', ymd, hhmm, zone: ctx.zone, guessed: false };
}

function instantOf(t: Extract<IcsTime, { kind: 'timed' }>): number | null {
  return zonedInstant(t.ymd, t.hhmm, t.zone);
}

/** The home-zone date of a time, or null. */
function homeYmdOf(t: IcsTime, ctx: Ctx): string | null {
  if (t.kind === 'date') return t.ymd;
  const at = instantOf(t);
  return at === null ? null : wallClockInZone(new Date(at), ctx.zone).ymd;
}

/**
 * The home-zone dates an EXDATE, RECURRENCE-ID or UNTIL value may name, most likely first.
 * On a TIMED series a date-time is an instant, so there is one reading: its home-zone date.
 * On an ALL-DAY series (`seriesAllDay`) the occurrences are dates, not instants, and exporters
 * disagree about a `Z` value: some write the literal date at 00:00Z (`20250105T000000Z` for
 * 5 January in every zone), others the UTC instant of local midnight (`20250112T230000Z` for
 * 13 January in Berlin). So a `Z` value has two readings, the literal UTC date L and then the
 * home-zone date H; {@link pickReading} keeps the first that is a real occurrence. Any other
 * value on an all-day series is its literal date.
 */
function dateReadings(t: IcsTime, seriesAllDay: boolean, ctx: Ctx): string[] {
  if (!seriesAllDay) {
    const home = homeYmdOf(t, ctx);
    return home ? [home] : [];
  }
  if (t.kind === 'date' || t.zone !== 'UTC') return [t.ymd];
  const home = homeYmdOf(t, ctx);
  return home && home !== t.ymd ? [t.ymd, home] : [t.ymd];
}

/** The first reading that is a real occurrence (L before H), or null when none is. */
function pickReading(
  readings: readonly string[],
  isOccurrence: (ymd: string) => boolean
): string | null {
  return readings.find(isOccurrence) ?? null;
}

interface Duration {
  days: number;
  ms: number;
}

/** RFC 5545 DURATION (`P1W`, `P2D`, `PT1H30M`, `P1DT2H`). Negative or unreadable: null. */
function parseDuration(raw: string): Duration | null {
  const v = raw.trim().toUpperCase();
  let i = 0;
  if (v[i] === '+') i++;
  else if (v[i] === '-') return null;
  if (v[i] !== 'P') return null;
  i++;
  let days = 0;
  let ms = 0;
  let inTime = false;
  let digits = '';
  let any = false;
  for (; i < v.length; i++) {
    const ch = v[i]!;
    if (ch >= '0' && ch <= '9') {
      if (digits.length >= 6) return null;
      digits += ch;
      continue;
    }
    if (ch === 'T') {
      if (inTime || digits) return null;
      inTime = true;
      continue;
    }
    if (!digits) return null;
    const n = Number(digits);
    digits = '';
    any = true;
    if (!inTime && ch === 'W') days += n * 7;
    else if (!inTime && ch === 'D') days += n;
    else if (inTime && ch === 'H') ms += n * 3_600_000;
    else if (inTime && ch === 'M') ms += n * 60_000;
    else if (inTime && ch === 'S') ms += n * 1000;
    else return null;
  }
  return any && !digits ? { days, ms } : null;
}

type SourceTime = NonNullable<SourceEvent['start']>;

/** The start and end as a `SourceEvent` shapes them, or a problem. */
function eventTimes(
  ev: IcsEvent,
  start: IcsTime,
  ctx: Ctx
): { start: SourceTime; end: SourceTime; guessed: boolean } | null {
  if (start.kind === 'date') {
    let endYmd = addDaysYmd(start.ymd, 1);
    if (ev.dtend) {
      const end = parseTimeValue(ev.dtend.value, ev.dtend.params, ctx);
      if (!end) return null;
      // A date start with a date-time end: its date is the (exclusive) end day.
      if (end.ymd > start.ymd) endYmd = end.ymd;
    } else if (ev.duration) {
      const d = parseDuration(ev.duration.value);
      if (!d) return null;
      if (d.days >= 1) endYmd = addDaysYmd(start.ymd, d.days);
    }
    return { start: { date: start.ymd }, end: { date: endYmd }, guessed: false };
  }

  const startMs = instantOf(start);
  if (startMs === null) return null;
  let endMs = startMs;
  let guessed = start.guessed;
  if (ev.dtend) {
    const end = parseTimeValue(ev.dtend.value, ev.dtend.params, ctx);
    if (!end) return null;
    const at = end.kind === 'date' ? zonedInstant(end.ymd, '00:00', start.zone) : instantOf(end);
    if (at === null) return null;
    if (end.kind === 'timed') guessed ||= end.guessed;
    endMs = Math.max(startMs, at);
  } else if (ev.duration) {
    const d = parseDuration(ev.duration.value);
    if (!d) return null;
    // Days are CALENDAR days (the same wall clock N days later, across any DST change);
    // hours, minutes and seconds are exact.
    const dayShifted =
      d.days === 0 ? startMs : zonedInstant(addDaysYmd(start.ymd, d.days), start.hhmm, start.zone);
    if (dayShifted === null) return null;
    endMs = dayShifted + d.ms;
  }
  return {
    start: { dateTime: new Date(startMs).toISOString(), timeZone: start.zone },
    end: { dateTime: new Date(endMs).toISOString(), timeZone: start.zone },
    guessed,
  };
}

// ---------------------------------------------------------------------------
// Repeats
// ---------------------------------------------------------------------------

/** `YYYY-MM-DD` to the compact RRULE date form. */
export const compactYmd = (ymd: string): string => ymd.replace(/-/g, '');

/**
 * An UNTIL value as the home-zone date of the LAST occurrence it allows. A date value is
 * kept. On an all-day series (a `VALUE=DATE` start) a `Z` date-time UNTIL has two readings
 * ({@link dateReadings}): the literal date L when L is an occurrence date of the open-ended
 * rule (`isOccurrence`), else the home-zone date H when H is, else L. Projecting
 * `...T000000Z` into a zone west of UTC would otherwise drop the last day, and `...T235959Z`
 * east of it would add one. Any other date-time on an all-day series is its literal date.
 * On a timed series a date-time is an instant (UTC with `Z`, else in the start's zone, per
 * RFC 5545); an occurrence on its home date is allowed only when it starts at or before that
 * instant's home wall clock. Unreadable: returned unchanged, for `parseRecurrence` to judge.
 */
function untilToHomeDate(
  raw: string,
  start: IcsTime,
  homeStartTime: string | undefined,
  ctx: Ctx,
  isOccurrence: (ymd: string) => boolean
): string {
  const v = raw.trim();
  if (DATE_RE.test(v)) return v;
  const tm = DATETIME_RE.exec(v);
  if (!tm) return v;
  const ymd = realYmd(Number(tm[1]), Number(tm[2]), Number(tm[3]));
  if (!ymd) return v;
  const hhmm = `${tm[4]}:${tm[5]}`;
  if (start.kind === 'date') {
    const literal: IcsTime = tm[7]
      ? { kind: 'timed', ymd, hhmm, zone: 'UTC', guessed: false }
      : { kind: 'date', ymd };
    const readings = dateReadings(literal, true, ctx);
    const lastYmd =
      readings.length > 1 ? (pickReading(readings, isOccurrence) ?? readings[0]!) : ymd;
    return compactYmd(lastYmd);
  }
  const zone = tm[7] ? 'UTC' : start.kind === 'timed' ? start.zone : ctx.zone;
  const at = zonedInstant(ymd, hhmm, zone);
  if (at === null) return v;
  const home = wallClockInZone(new Date(at), ctx.zone);
  const lastYmd =
    homeStartTime !== undefined && home.hhmm < homeStartTime ? addDaysYmd(home.ymd, -1) : home.ymd;
  return compactYmd(lastYmd);
}

/** Split an RRULE value into ordered `[KEY, value]` pairs (keys upper-cased). */
function rrulePairs(value: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const chunk of value.split(';')) {
    if (!chunk) continue;
    const eq = chunk.indexOf('=');
    if (eq <= 0) {
      out.push([chunk.trim().toUpperCase(), '']);
      continue;
    }
    out.push([chunk.slice(0, eq).trim().toUpperCase(), chunk.slice(eq + 1).trim()]);
  }
  return out;
}

const joinPairs = (pairs: Array<[string, string]>): string =>
  pairs.map(([k, v]) => (v === '' ? k : `${k}=${v}`)).join(';');

/**
 * Prepare a single RRULE for `parseRecurrence`: in a YEARLY rule drop a
 * `BYMONTH`/`BYMONTHDAY` that only restates the start date, and UNTIL to a home-zone date
 * (judged against the open-ended rule, so after that drop).
 */
function rewriteRrule(
  value: string,
  start: IcsTime,
  homeStartYmd: string,
  homeStartTime: string | undefined,
  ctx: Ctx
): string {
  let pairs = rrulePairs(value);
  const freq = pairs.find(([k]) => k === 'FREQ')?.[1].toUpperCase();
  if (freq === 'YEARLY') {
    const month = String(Number(homeStartYmd.slice(5, 7)));
    const day = String(Number(homeStartYmd.slice(8, 10)));
    const value = (key: string): string | undefined => {
      const v = pairs.find(([k]) => k === key)?.[1];
      return v === undefined ? undefined : String(Number(v));
    };
    // BYMONTH alone restates the start's month. BYMONTHDAY restates the start's day ONLY
    // beside a matching BYMONTH: on its own in a yearly rule it means that day of EVERY month.
    if (value('BYMONTH') === month) {
      const dropDay = value('BYMONTHDAY') === day;
      pairs = pairs.filter(([k]) => k !== 'BYMONTH' && !(dropDay && k === 'BYMONTHDAY'));
    }
  }
  if (!pairs.some(([k]) => k === 'UNTIL')) return joinPairs(pairs);
  // Is `ymd` an occurrence date of the rule with no end? Only asked for an all-day series
  // whose `Z` UNTIL has two readings. A rule `parseRecurrence` refuses has no occurrences.
  const openLine = `RRULE:${joinPairs(pairs.filter(([k]) => k !== 'UNTIL' && k !== 'COUNT'))}`;
  const isOccurrence = (ymd: string): boolean => {
    const open = parseRecurrence([openLine], homeStartYmd);
    return open.ok && occurrencesInRange(open.rule, homeStartYmd, ymd, ymd).includes(ymd);
  };
  pairs = pairs.map(([k, v]): [string, string] =>
    k === 'UNTIL' ? [k, untilToHomeDate(v, start, homeStartTime, ctx, isOccurrence)] : [k, v]
  );
  return joinPairs(pairs);
}

/** Replace COUNT with UNTIL on `ymd` in an RRULE line. */
function countToUntil(line: string, ymd: string): string {
  const pairs = rrulePairs(line.slice('RRULE:'.length)).filter(
    ([k]) => k !== 'COUNT' && k !== 'UNTIL'
  );
  pairs.push(['UNTIL', compactYmd(ymd)]);
  return `RRULE:${joinPairs(pairs)}`;
}

// ---------------------------------------------------------------------------
// Conversion of one VEVENT
// ---------------------------------------------------------------------------

/** Working state for one VEVENT, before ids. */
interface Working {
  ev: Omit<ImportEvent, 'activityId' | 'skippedActivityIds' | 'edits' | 'id'>;
  isEdit: boolean;
  /** The RECURRENCE-ID as read; its occurrence date depends on the MASTER's start kind. */
  recurrenceIdTime?: IcsTime;
  /** On an edit with a master: the RECURRENCE-ID's {@link dateReadings}, resolved against the
   *  master's rule in `checkExceptions`. */
  occurrenceReadings?: string[];
  thisAndFuture: boolean;
  /** EXDATE (and canceled RECURRENCE-ID) readings, keyed by the joined readings so a repeated
   *  value counts once; not yet checked against the rule. */
  pendingSkips: Map<string, string[]>;
  pendingEdits: Working[];
  /** Parts a missing UID is derived from. */
  derivedParts?: string[];
  /** Ids, filled in the last step. */
  activityId?: UUID;
  skippedActivityIds?: Record<string, UUID>;
  edits?: Working[];
}

function newWorking(ev: IcsEvent, ctx: Ctx): Working {
  const uid = ev.uid?.value.trim() ?? '';
  const summary = cleanTitle(ev.summary?.value);
  const description = cleanNotes(ev.description?.value);
  const location = cleanLocation(ev.location?.value);
  const canceled = ctx.methodCancel || ev.status?.value.trim().toUpperCase() === 'CANCELLED';
  return {
    ev: {
      uid,
      uidDerived: !uid,
      ...(summary ? { summary } : {}),
      ...(description ? { description } : {}),
      ...(location ? { location } : {}),
      isOrganizer: false,
      ...(canceled ? { status: 'cancelled', problem: 'canceled' as const } : {}),
      startYmd: null,
      skippedYmds: [],
      zoneGuessed: false,
      droppedExceptions: 0,
      line: ev.line,
    },
    isEdit: !!ev.recurrenceId,
    thisAndFuture: false,
    pendingSkips: new Map(),
    pendingEdits: [],
    derivedParts: uid
      ? undefined
      : [
          'no-uid',
          summary ?? '',
          ev.dtstart?.params.TZID ?? '',
          ev.dtstart?.value ?? '',
          ev.dtend?.params.TZID ?? '',
          ev.dtend?.value ?? ev.duration?.value ?? '',
        ],
  };
}

function setProblem(w: Working, problem: ImportProblem, refusal?: RepeatRefusal): void {
  // First problem wins: canceled > no-start > unreadable-times > unsupported-repeat, because
  // conversion checks them in that order.
  if (w.ev.problem) return;
  w.ev.problem = problem;
  if (refusal) w.ev.repeatRefusal = refusal;
}

function addPendingSkip(w: Working, readings: string[]): void {
  w.pendingSkips.set(readings.join(','), readings);
}

function convertOne(ics: IcsEvent, ctx: Ctx): Working {
  const w = newWorking(ics, ctx);

  if (ics.recurrenceId) {
    const t = parseTimeValue(ics.recurrenceId.value, ics.recurrenceId.params, ctx);
    if (t) w.recurrenceIdTime = t;
    // Provisional: `assemble` re-reads it against the master's start kind.
    const occ = t ? homeYmdOf(t, ctx) : null;
    if (occ) w.ev.occurrenceYmd = occ;
    w.thisAndFuture =
      (ics.recurrenceId.params.RANGE ?? '').trim().toUpperCase() === 'THISANDFUTURE';
  }

  if (!ics.dtstart) {
    setProblem(w, 'no-start');
    return w;
  }
  const start = parseTimeValue(ics.dtstart.value, ics.dtstart.params, ctx);
  const times = start ? eventTimes(ics, start, ctx) : null;
  const fields = times ? eventTimesToActivityFields(times.start, times.end, ctx.zone) : null;
  if (!start || !times || !fields) {
    setProblem(w, 'unreadable-times');
    return w;
  }
  w.ev.start = times.start;
  w.ev.end = times.end;
  w.ev.zoneGuessed = times.guessed;
  w.ev.startYmd = fields.date;
  // An all-day edit with no master in the file: its own start kind is the best guide.
  if (w.recurrenceIdTime && start.kind === 'date') {
    w.ev.occurrenceYmd = w.recurrenceIdTime.ymd;
  }

  // An edit is one occurrence: its own repeat lines (there should be none) are ignored.
  if (w.isEdit) return w;

  const repeating = ics.rrule.length > 0 || ics.rdate.length > 0 || ics.exrule.length > 0;
  if (!repeating) {
    // An EXDATE on a one-time event names no occurrence.
    w.ev.droppedExceptions += ics.exdate.length;
    return w;
  }

  const lines =
    ics.rrule.length === 1
      ? [`RRULE:${rewriteRrule(ics.rrule[0]!.value, start, fields.date, fields.startTime, ctx)}`]
      : ics.rrule.map((p) => `RRULE:${p.value}`);
  // Bare markers: `parseRecurrence` refuses `extra-date-lines`, and no raw value is carried.
  if (ics.rdate.length > 0) lines.push('RDATE:');
  if (ics.exrule.length > 0) lines.push('EXRULE:');
  w.ev.recurrence = lines;

  for (const prop of ics.exdate) {
    for (const piece of prop.value.split(',')) {
      const t = parseTimeValue(piece, prop.params, ctx);
      const readings = t ? dateReadings(t, start.kind === 'date', ctx) : [];
      if (readings.length > 0) addPendingSkip(w, readings);
      else w.ev.droppedExceptions++;
    }
  }

  if (w.ev.problem) return w;
  if (start.ymd !== fields.date) {
    setProblem(w, 'unsupported-repeat', 'zone-date-shift');
    return w;
  }
  const parsed = parseRecurrence(lines, fields.date);
  if (!parsed.ok) {
    setProblem(w, 'unsupported-repeat', parsed.reason);
    return w;
  }
  let rule = parsed.rule;
  if (rule.end.kind === 'afterCount') {
    const count = rule.end.count;
    const occurrences = previewNext(
      { ...rule, end: { kind: 'never' } },
      fields.date,
      fields.date,
      count
    );
    // Fewer than COUNT from a never-ending rule means the engine's cap was hit.
    if (occurrences.length < count) {
      setProblem(w, 'unreadable-times');
      return w;
    }
    const last = occurrences[occurrences.length - 1]!;
    rule = { ...rule, end: { kind: 'onDate', date: last } };
    w.ev.recurrence = [countToUntil(lines[0]!, last)];
  }
  w.ev.rule = rule;
  return w;
}

/** One VEVENT, never throwing: a failure is counted as unreadable times. */
function convertSafely(ics: IcsEvent, ctx: Ctx): Working {
  try {
    return convertOne(ics, ctx);
  } catch {
    // Classified, not swallowed: any throw while reading one event marks that event
    // `unreadable-times`, and the caller counts it (`file_cannot`).
    const w = newWorking(ics, ctx);
    setProblem(w, 'unreadable-times');
    return w;
  }
}

// ---------------------------------------------------------------------------
// Assembly: edits onto masters, exceptions checked against the rule
// ---------------------------------------------------------------------------

function assemble(all: Working[], ctx: Ctx): Working[] {
  const out: Working[] = [];
  const masterByUid = new Map<string, Working>();
  const edits: Working[] = [];
  for (const w of all) {
    if (w.isEdit) {
      edits.push(w);
      continue;
    }
    out.push(w);
    if (w.ev.uid && !masterByUid.has(w.ev.uid)) masterByUid.set(w.ev.uid, w);
  }

  for (const e of edits) {
    const master = e.ev.uid ? masterByUid.get(e.ev.uid) : undefined;
    if (!master) {
      // No master in the file: a one-time event on its own (new) date.
      e.isEdit = false;
      e.thisAndFuture = false;
      if (!e.ev.occurrenceYmd) setProblem(e, 'unreadable-times');
      out.push(e);
      continue;
    }
    if (e.thisAndFuture) {
      master.thisAndFuture = true;
      continue;
    }
    if (e.recurrenceIdTime) {
      // The occurrence is the MASTER's: on an all-day series a `Z` value has two readings.
      const readings = dateReadings(e.recurrenceIdTime, master.ev.start?.date !== undefined, ctx);
      e.occurrenceReadings = readings;
      if (readings.length > 0) e.ev.occurrenceYmd = readings[0];
      else delete e.ev.occurrenceYmd;
    }
    if (!e.ev.occurrenceYmd) {
      master.ev.droppedExceptions++;
      continue;
    }
    if (e.ev.problem === 'canceled') {
      addPendingSkip(master, e.occurrenceReadings ?? [e.ev.occurrenceYmd]);
      continue;
    }
    if (e.ev.problem) {
      master.ev.droppedExceptions++;
      continue;
    }
    master.pendingEdits.push(e);
  }

  for (const m of out) {
    if (m.thisAndFuture) setProblem(m, 'unsupported-repeat', 'this-and-future');
    if (!m.ev.rule || m.ev.problem) {
      // No usable rule: nothing to except. A one-time master (no repeat at all) names no
      // occurrence, so its exceptions count as dropped; a refused series is not judged.
      if (!m.ev.recurrence) m.ev.droppedExceptions += m.pendingSkips.size + m.pendingEdits.length;
      m.pendingSkips.clear();
      m.pendingEdits = [];
      m.ev.rule = m.ev.problem ? undefined : m.ev.rule;
    }
  }
  return out;
}

/** Keep only exceptions that are real occurrences of the master's rule. */
function checkExceptions(m: Working): void {
  const rule = m.ev.rule;
  const anchor = m.ev.startYmd;
  if (!rule || !anchor) return;
  const editReadings = (e: Working): string[] => e.occurrenceReadings ?? [e.ev.occurrenceYmd!];
  const dates = [...m.pendingSkips.values(), ...m.pendingEdits.map(editReadings)].flat();
  if (dates.length === 0) {
    m.edits = [];
    return;
  }
  dates.sort();
  const real = new Set(occurrencesInRange(rule, anchor, dates[0]!, dates[dates.length - 1]!));
  const isReal = (d: string): boolean => real.has(d);

  const skippedSet = new Set<string>();
  for (const readings of m.pendingSkips.values()) {
    const occ = pickReading(readings, isReal);
    if (occ) skippedSet.add(occ);
    else m.ev.droppedExceptions++;
  }
  const skipped = [...skippedSet].sort();
  m.ev.skippedYmds = skipped;

  const seen = new Set<string>();
  const kept: Working[] = [];
  for (const e of m.pendingEdits) {
    const occ = pickReading(editReadings(e), isReal);
    if (occ) e.ev.occurrenceYmd = occ;
  }
  const ordered = [...m.pendingEdits].sort((a, b) =>
    a.ev.occurrenceYmd!.localeCompare(b.ev.occurrenceYmd!)
  );
  for (const e of ordered) {
    const occ = e.ev.occurrenceYmd!;
    if (!real.has(occ) || skippedSet.has(occ) || seen.has(occ)) {
      m.ev.droppedExceptions++;
      continue;
    }
    seen.add(occ);
    kept.push(e);
  }
  m.edits = kept;
}

// ---------------------------------------------------------------------------
// Ids and the public entry point
// ---------------------------------------------------------------------------

async function assignIds(w: Working, familyId: string): Promise<void> {
  if (!w.ev.uid) {
    const hex = await sha256HexOfParts(w.derivedParts ?? ['no-uid'], '\0');
    w.ev.uid = `beanies-derived-${hex.slice(0, 32)}`;
  }
  const uid = w.ev.uid;
  // A RECURRENCE-ID with no master keeps its occurrence in the id, so a master imported
  // later (from a fuller file) can never collide with it.
  w.activityId = await uuidFromParts(
    w.ev.occurrenceYmd
      ? [ICAL_UID_ID_PREFIX, familyId, uid, w.ev.occurrenceYmd]
      : [ICAL_UID_ID_PREFIX, familyId, uid]
  );
  const skipIds = await Promise.all(
    w.ev.skippedYmds.map((ymd) => uuidFromParts([ICAL_UID_ID_PREFIX, familyId, uid, ymd]))
  );
  w.skippedActivityIds = Object.fromEntries(w.ev.skippedYmds.map((ymd, i) => [ymd, skipIds[i]!]));
  for (const e of w.edits ?? []) {
    e.ev.uid = uid;
    e.ev.uidDerived = w.ev.uidDerived;
    e.activityId = await uuidFromParts([ICAL_UID_ID_PREFIX, familyId, uid, e.ev.occurrenceYmd!]);
  }
}

function finish(w: Working): ImportEvent {
  const id = w.activityId!;
  return {
    ...w.ev,
    id,
    activityId: id,
    skippedActivityIds: w.skippedActivityIds ?? {},
    edits: (w.edits ?? []).map((e) => {
      const editId = e.activityId!;
      return { ...e.ev, id: editId, activityId: editId, skippedActivityIds: {}, edits: [] };
    }),
  };
}

/**
 * Normalise every VEVENT into an {@link ImportEvent}. Range-independent. One malformed event
 * becomes `unreadable-times` and never fails the read. Rejects only with
 * {@link ImportIdError} (no `crypto.subtle`) or whatever `onSlice` throws (an abort).
 */
export async function toImportEvents(
  events: IcsEvent[],
  options: ToImportEventsOptions
): Promise<ImportEvent[]> {
  const ctx = newCtx(options.homeZone, options.method);
  const onSlice = options.onSlice;
  const total = events.length * 2;
  let done = 0;
  const tick = async (): Promise<void> => {
    done++;
    if (onSlice && done % READ_SLICE_EVENTS === 0) await onSlice(done, total);
  };

  const working: Working[] = [];
  for (const ics of events) {
    working.push(convertSafely(ics, ctx));
    await tick();
  }

  const top = assemble(working, ctx);
  for (const w of top) {
    try {
      checkExceptions(w);
    } catch {
      // Classified: a failure while expanding one series drops its exceptions and marks it
      // unreadable, so it is counted rather than failing the read.
      w.edits = [];
      w.ev.skippedYmds = [];
      w.ev.rule = undefined;
      setProblem(w, 'unreadable-times');
    }
  }

  // Ids last, one `Promise.all` per slice (the digests are async).
  for (let i = 0; i < top.length; i += READ_SLICE_EVENTS) {
    const slice = top.slice(i, i + READ_SLICE_EVENTS);
    try {
      await Promise.all(slice.map((w) => assignIds(w, options.familyId)));
    } catch (err) {
      throw new ImportIdError(err);
    }
    done += slice.length;
    if (onSlice) await onSlice(Math.min(done, total), total);
  }
  return top.map(finish);
}

/**
 * The dates in `[fromYmd, toYmd]` (inclusive, `YYYY-MM-DD`) that a series MASTER's repeat rule
 * generates, read through the very conversion {@link toImportEvents} applies (the yearly
 * rewrite, UNTIL to a home-zone date, COUNT to an end date, the zone-date-shift refusal), so
 * a caller can never expand a rule differently from the import. Null when that conversion
 * leaves no supported rule (no repeat, a refusal, a canceled or unreadable master, or an
 * edit). EXDATE is not applied. Synchronous and pure: the device-calendar adapter uses it to
 * tell which occurrences EventKit left out.
 */
export function masterOccurrences(
  ics: IcsEvent,
  homeZone: string,
  fromYmd: string,
  toYmd: string
): string[] | null {
  const w = convertSafely(ics, newCtx(homeZone));
  const { rule, startYmd, problem } = w.ev;
  if (w.isEdit || problem || !rule || !startYmd) return null;
  return occurrencesInRange(rule, startYmd, fromYmd, toYmd);
}

// ---------------------------------------------------------------------------
// Range (synchronous, pure, cheap)
// ---------------------------------------------------------------------------

/** Shift a Google-shaped time by whole calendar days in its own zone, or null. */
function shiftTime(t: SourceTime | undefined, days: number): SourceTime | null | undefined {
  if (!t) return t;
  if (t.date) return { ...t, date: addDaysYmd(t.date, days) };
  if (!t.dateTime || !t.timeZone) return null;
  const wall = wallClockInZone(new Date(t.dateTime), t.timeZone);
  const at = zonedInstant(addDaysYmd(wall.ymd, days), wall.hhmm, t.timeZone);
  return at === null ? null : { ...t, dateTime: new Date(at).toISOString() };
}

function rangeOne(ev: ImportEvent, rangeStartYmd: string, homeZone: string): RangedImportEvent {
  const startYmd = ev.startYmd;
  if (!ev.rule || ev.problem || !startYmd) {
    return { ...ev, outOfRange: startYmd !== null && startYmd < rangeStartYmd };
  }
  const rule = ev.rule;
  if (rule.end.kind === 'onDate' && rule.end.date < rangeStartYmd) {
    return { ...ev, outOfRange: true };
  }

  let next: RangedImportEvent = { ...ev, outOfRange: false };
  if (startYmd < rangeStartYmd) {
    // Re-anchor an old series on its first occurrence in range, so the engine expands a
    // young rule. A never-ending copy of the rule returns null ONLY when the engine's cap is
    // hit, which is "unreadable times", never "ended".
    const first = firstDueOnOrAfter({ ...rule, end: { kind: 'never' } }, startYmd, rangeStartYmd);
    if (first === null) {
      return { ...ev, rule: undefined, problem: 'unreadable-times', outOfRange: false };
    }
    if (rule.end.kind === 'onDate' && first > rule.end.date) return { ...ev, outOfRange: true };
    // A monthly-by-weekday rule stores no ordinal: the engine re-derives it from the
    // activity's own date. Every rule property but this one survives a move onto a real
    // occurrence (weekdays and month day are stored; the interval phase is kept because the
    // new anchor IS an occurrence; yearly keeps month and day). But "last Friday" moved onto
    // a month with four Fridays derives "4th Friday", silently a different series. Refused
    // rather than moved further on, which would drop the occurrences in between. Its own
    // start is before the range, so it cannot come in as one-time either.
    if (
      rule.unit === 'month' &&
      rule.monthlyAnchor === 'weekday' &&
      getWeekdayOrdinalInMonth(parseLocalDate(first)) !==
        getWeekdayOrdinalInMonth(parseLocalDate(startYmd))
    ) {
      return {
        ...ev,
        rule: undefined,
        problem: 'unsupported-repeat',
        repeatRefusal: 'reanchor-ordinal',
        outOfRange: true,
      };
    }
    const days = daysBetweenYmd(startYmd, first);
    const start = shiftTime(ev.start, days);
    const end = shiftTime(ev.end, days);
    const fields = start && end ? eventTimesToActivityFields(start, end, homeZone) : null;
    if (!start || !end || !fields) {
      return { ...ev, rule: undefined, problem: 'unreadable-times', outOfRange: false };
    }
    if (fields.date !== first) {
      // The shift crossed a daylight-saving difference between the event's zone and home.
      // Out of range: brought in as one-time it would land on its own (pre-range) start.
      return {
        ...ev,
        rule: undefined,
        problem: 'unsupported-repeat',
        repeatRefusal: 'zone-date-shift',
        outOfRange: true,
      };
    }
    next = { ...next, start, end, startYmd: first };
  }

  const skippedYmds = ev.skippedYmds.filter((d) => d >= rangeStartYmd);
  const skippedActivityIds = Object.fromEntries(
    skippedYmds.map((d) => [d, ev.skippedActivityIds[d]!])
  );
  // An edit stays when its original OR its new date is in range.
  const edits = ev.edits.filter(
    (e) =>
      (e.occurrenceYmd !== undefined && e.occurrenceYmd >= rangeStartYmd) ||
      (e.startYmd !== null && e.startYmd >= rangeStartYmd)
  );
  return { ...next, skippedYmds, skippedActivityIds, edits };
}

/**
 * Apply a range start (`YYYY-MM-DD`, home zone) to normalised events. Pure and synchronous,
 * so the review can re-run it on every look-back change without re-reading the file:
 * - a series that ended before the range start is `outOfRange`;
 * - a series that started before it is re-anchored on its first occurrence on or after it
 *   (start and end moved by the same number of days, in the event's own zone); one that cannot
 *   be moved faithfully (a daylight-saving date shift, a monthly-weekday ordinal change) is
 *   `unsupported-repeat` and `outOfRange` (its own start is before the range);
 * - skipped dates before the range start are dropped (each would be a full override child);
 * - an edit stays when its original or its new date is in range;
 * - a one-time or problem event is `outOfRange` when its start date is before the range start.
 * `homeZone` must be the zone given to {@link toImportEvents}.
 */
export function applyRange(
  events: readonly ImportEvent[],
  rangeStartYmd: string,
  homeZone: string
): RangedImportEvent[] {
  const zone = isValidTimeZone(homeZone) ? homeZone : deviceTimeZone();
  return events.map((ev) => {
    try {
      return rangeOne(ev, rangeStartYmd, zone);
    } catch {
      // Classified: a failure re-anchoring one series marks only that event unreadable.
      return { ...ev, rule: undefined, problem: 'unreadable-times', outOfRange: false };
    }
  });
}
