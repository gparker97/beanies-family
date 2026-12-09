/**
 * The device-calendar adapter (plan 2026-12-09 section 3, tracker #160): the `DeviceCalendar`
 * plugin's EventKit records become the tokenizer's {@link IcsEvent}s, so the Apple Calendar
 * import joins the calendar file import at its seam (`toImportEvents` → `applyRange` →
 * `planFileImport`) and inherits every zone rule, refusal, cap and derived id unchanged.
 * Pure: no logging, no store, no plugin call. The caller logs {@link DeviceAdapterStats}.
 *
 * ## Value forms (what `parseTimeValue` and `dateReadings` in `toImportEvents.ts` accept)
 * Date versus date-time is decided by the value's SHAPE, never a `VALUE=DATE` parameter:
 * - all-day `DTSTART`/`DTEND`: `YYYYMMDD`, no params (`DTEND` exclusive, as EventKit's
 *   native `endYmd` already is);
 * - timed `DTSTART`/`DTEND`: `YYYYMMDDTHHMM00` with `TZID`, never floating and never `Z`;
 * - `RRULE`: the value only, no `RRULE:` prefix; `UNTIL=YYYYMMDD` or `UNTIL=YYYYMMDDTHHMMSSZ`;
 * - `EXDATE` and `RECURRENCE-ID`: bare `YYYYMMDD`, read as that literal date on both timed
 *   and all-day series.
 *
 * ## Zone
 * `tzid` when this engine knows it, else this device's zone. EventKit can report fixed-offset
 * names (`GMT+0100`) that `wallClockInZone` throws on and `resolveZone` would misread as home
 * time; the record holds the INSTANT, so re-expressing it in the device zone is exact. A
 * floating event (null `tzid`) is EventKit's wall clock in the device zone, so the same rule
 * gives its wall clock.
 *
 * ## Series
 * EventKit returns occurrences, not a series with exceptions: a skipped occurrence is simply
 * absent and a moved one is DETACHED, carrying its original start. So each series record is
 * rebuilt as master + `RRULE` + `EXDATE`, and each detached record as a `RECURRENCE-ID` edit:
 * - expected = the master's own dates in the nominal range N, from `masterOccurrences` (the
 *   import's own conversion, so the two can never expand a rule differently);
 * - observed = each occurrence's date in the MASTER's zone (a 00:30 London series read with a
 *   UTC home zone lands on the previous day in summer; home dates would mark it all skipped),
 *   discarded outside N (the plugin read N padded by two days, so N's edges are complete);
 * - EXDATE = expected − observed − the original dates of detached occurrences (an edit on a
 *   date that is also skipped is dropped by `checkExceptions`, losing the moved occurrence);
 * - an observed or original date beanies' rule does not generate means the rule as read is
 *   known to be wrong: one bare `rdate` entry makes `toImportEvents` refuse the series with
 *   its existing `extra-date-lines` reason (the one-time option then applies), counted as
 *   `rule_mismatch`;
 * - no supported rule (`masterOccurrences` null): no EXDATE; the series is refused downstream
 *   exactly as from a file.
 */

import type {
  DeviceCalendarRecord,
  DeviceEventRecord,
  DeviceRecurrenceRule,
  DeviceRuleDay,
  DeviceSeriesRecord,
} from '@/services/native/deviceCalendarPlugin';
import { isRealYmd } from '@/utils/date';
import { deviceTimeZone, isValidTimeZone, wallClockInZone } from '@/utils/timeZone';
import type { IcsEvent, IcsProperty } from '../ics/parseIcs';
import { compactYmd, masterOccurrences } from '../ics/toImportEvents';

/** The UID prefix for a series EventKit gave no external identifier. Keyed on the series'
 *  `eventIdentifier`: a content-derived UID would collide between two similar series. */
export const DEVICE_SERIES_UID_PREFIX = 'beanies-device-series-';

export interface DeviceAdapterOptions {
  /** The family's resolved home zone: the one given to `toImportEvents`. */
  homeZone: string;
  /** The nominal range N, home-zone `YYYY-MM-DD`, inclusive both ends. The plugin read N
   *  padded by two days on each side. */
  rangeStartYmd: string;
  rangeEndYmd: string;
}

/** Counts only, never content. Keys are the `device_read` detail's, in its order. */
export interface DeviceAdapterStats {
  /** Series records emitted as a master. */
  series: number;
  /** Detached occurrences (moved or edited), including those with an empty identifier. */
  detached: number;
  /** One-off events. */
  oneoff: number;
  /** Emitted records with an empty external identifier. */
  empty_ids: number;
  /** Records dropped because the same identifier arrived first from another calendar. */
  duplicate_ids: number;
  /** Series whose start was the earliest occurrence read, not EventKit's first. */
  series_guessed: number;
  /** Records dropped by {@link parseDeviceRecords}. */
  malformed: number;
  /** Series refused because EventKit shows a date their rule would not generate, or (for a
   *  zone name this runtime cannot read) an occurrence at a different time of day. */
  rule_mismatch: number;
}

export interface DeviceAdapterResult {
  events: IcsEvent[];
  stats: DeviceAdapterStats;
}

// ---------------------------------------------------------------------------
// Validation at the bridge
// ---------------------------------------------------------------------------

type Raw = Record<string, unknown>;

const isRecord = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Epoch milliseconds a `Date` can hold. Anything else would throw while formatting and fail
 *  the whole read over one record. */
const isInstant = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 8.64e15;
const isInteger = (v: unknown): v is number => Number.isInteger(v);
const isYmd = (v: unknown): v is string => typeof v === 'string' && isRealYmd(v);
/** Swift's nil arrives as null or as a missing key. */
const isAbsent = (v: unknown): v is null | undefined => v === null || v === undefined;

/** Optional text: absent (an EventKit nil) is empty; any other non-string is malformed. */
function optionalText(v: unknown): string | null {
  if (isAbsent(v)) return '';
  return typeof v === 'string' ? v : null;
}

/** An optional rule list: absent is empty (EventKit's nil means "no constraint"). */
function intList(v: unknown): number[] | null {
  if (isAbsent(v)) return [];
  return Array.isArray(v) && v.every(isInteger) ? [...v] : null;
}

const FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'] as const;

function parseRuleDays(v: unknown): DeviceRuleDay[] | null {
  if (isAbsent(v)) return [];
  if (!Array.isArray(v)) return null;
  const out: DeviceRuleDay[] = [];
  for (const d of v) {
    if (!isRecord(d) || !isInteger(d.day) || d.day < 1 || d.day > 7) return null;
    const week = isAbsent(d.week) ? 0 : d.week;
    if (!isInteger(week) || week < -53 || week > 53) return null;
    out.push({ day: d.day, week });
  }
  return out;
}

function parseRule(v: unknown): DeviceRecurrenceRule | null {
  if (!isRecord(v)) return null;
  const frequency = FREQUENCIES.find((f) => f === v.frequency);
  if (!frequency || !isInteger(v.interval) || v.interval < 1) return null;
  const daysOfWeek = parseRuleDays(v.daysOfWeek);
  const daysOfMonth = intList(v.daysOfMonth);
  const monthsOfYear = intList(v.monthsOfYear);
  const weeksOfYear = intList(v.weeksOfYear);
  const daysOfYear = intList(v.daysOfYear);
  const setPositions = intList(v.setPositions);
  if (!daysOfWeek || !daysOfMonth || !monthsOfYear || !weeksOfYear || !daysOfYear) return null;
  if (!setPositions) return null;
  const rule: DeviceRecurrenceRule = {
    frequency,
    interval: v.interval,
    daysOfWeek,
    daysOfMonth,
    monthsOfYear,
    weeksOfYear,
    daysOfYear,
    setPositions,
  };
  // At most one end, each in its own form.
  const ends = [v.untilMs, v.untilYmd, v.count].filter((e) => !isAbsent(e));
  if (ends.length > 1) return null;
  if (!isAbsent(v.untilMs)) {
    if (!isInstant(v.untilMs)) return null;
    rule.untilMs = v.untilMs;
  } else if (!isAbsent(v.untilYmd)) {
    if (!isYmd(v.untilYmd)) return null;
    rule.untilYmd = v.untilYmd;
  } else if (!isAbsent(v.count)) {
    if (!isInteger(v.count) || v.count < 1) return null;
    rule.count = v.count;
  }
  return rule;
}

/** One record, rebuilt field by field (so nothing outside the contract can pass), or null. */
function parseRecord(v: unknown): DeviceCalendarRecord | null {
  if (!isRecord(v)) return null;
  const { kind, calendarId, externalId, isAllDay } = v;
  if (kind !== 'event' && kind !== 'series') return null;
  if (typeof calendarId !== 'string' || typeof externalId !== 'string') return null;
  if (typeof isAllDay !== 'boolean') return null;
  const title = optionalText(v.title);
  const notes = optionalText(v.notes);
  const location = optionalText(v.location);
  const status = optionalText(v.status);
  if (title === null || notes === null || location === null || status === null) return null;

  let times: Pick<DeviceCalendarRecord, 'startMs' | 'endMs' | 'tzid' | 'startYmd' | 'endYmd'>;
  if (isAllDay) {
    if (!isYmd(v.startYmd) || !isYmd(v.endYmd)) return null;
    times = { startYmd: v.startYmd, endYmd: v.endYmd };
  } else {
    if (!isInstant(v.startMs) || !isInstant(v.endMs)) return null;
    if (!isAbsent(v.tzid) && typeof v.tzid !== 'string') return null;
    times = { startMs: v.startMs, endMs: v.endMs, tzid: isAbsent(v.tzid) ? null : v.tzid };
  }
  const base = {
    calendarId,
    externalId: externalId.trim(),
    title,
    notes,
    location,
    isAllDay,
    status,
    ...times,
  };

  if (kind === 'event') {
    if (typeof v.detached !== 'boolean') return null;
    if (!v.detached) return { ...base, kind, detached: false };
    // A detached occurrence is useless without the occurrence it replaces.
    if (isInstant(v.originalStartMs)) {
      return { ...base, kind, detached: true, originalStartMs: v.originalStartMs };
    }
    if (isYmd(v.originalStartYmd)) {
      return { ...base, kind, detached: true, originalStartYmd: v.originalStartYmd };
    }
    return null;
  }

  if (typeof v.seriesKey !== 'string' || !v.seriesKey) return null;
  if (!Array.isArray(v.rules) || v.rules.length === 0) return null;
  const rules = v.rules.map(parseRule);
  if (rules.some((r) => r === null)) return null;
  if (!isAbsent(v.seriesStartGuessed) && typeof v.seriesStartGuessed !== 'boolean') return null;
  const series: DeviceSeriesRecord = {
    ...base,
    kind,
    seriesKey: v.seriesKey,
    rules: rules as DeviceRecurrenceRule[],
    seriesStartGuessed: v.seriesStartGuessed === true,
  };
  if (isAllDay) {
    if (!Array.isArray(v.occurrencesYmd) || !v.occurrencesYmd.every(isYmd)) return null;
    series.occurrencesYmd = [...v.occurrencesYmd];
  } else {
    if (!Array.isArray(v.occurrencesMs) || !v.occurrencesMs.every(isInstant)) return null;
    series.occurrencesMs = [...v.occurrencesMs];
  }
  return series;
}

/**
 * Validate the plugin's records. `registerPlugin<T>` is an unchecked cast, so a Swift
 * serialisation slip would otherwise reach the import as wrong dates; here it becomes a
 * `malformed` count. Required: `kind`, `calendarId`, `externalId` (may be empty),
 * `isAllDay`, the times of that kind, `detached` (and an original start when true) on an
 * event, and `seriesKey`, at least one valid rule and the occurrence starts on a series.
 * Text, `status`, `tzid`, `seriesStartGuessed` and the rule lists may be absent (Swift nil),
 * meaning empty, floating, false and "no constraint".
 */
export function parseDeviceRecords(raw: readonly unknown[]): {
  records: DeviceCalendarRecord[];
  malformed: number;
} {
  const records: DeviceCalendarRecord[] = [];
  let malformed = 0;
  for (const v of raw) {
    const r = parseRecord(v);
    if (r) records.push(r);
    else malformed++;
  }
  return { records, malformed };
}

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

const prop = (value: string, params: Record<string, string> = {}): IcsProperty => ({
  value,
  params,
});

/** EventKit numbers weekdays 1 (Sunday) to 7 (Saturday). */
const RRULE_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

/** An instant as `YYYYMMDDTHHMMSSZ`. */
function utcStamp(ms: number): string {
  return `${new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
}

/** One rule's RRULE value (no `RRULE:` prefix), parts in the conventional order. */
function rruleValue(rule: DeviceRecurrenceRule): string {
  const parts = [`FREQ=${rule.frequency.toUpperCase()}`];
  if (rule.interval > 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.daysOfWeek.length > 0) {
    const days = rule.daysOfWeek.map(
      (d) => `${d.week === 0 ? '' : d.week}${RRULE_DAYS[d.day - 1]}`
    );
    parts.push(`BYDAY=${days.join(',')}`);
  }
  const lists: Array<[string, number[]]> = [
    ['BYMONTHDAY', rule.daysOfMonth],
    ['BYMONTH', rule.monthsOfYear],
    ['BYWEEKNO', rule.weeksOfYear],
    ['BYYEARDAY', rule.daysOfYear],
    ['BYSETPOS', rule.setPositions],
  ];
  for (const [key, values] of lists) {
    if (values.length > 0) parts.push(`${key}=${values.join(',')}`);
  }
  if (rule.count !== undefined) parts.push(`COUNT=${rule.count}`);
  else if (rule.untilYmd !== undefined) parts.push(`UNTIL=${compactYmd(rule.untilYmd)}`);
  else if (rule.untilMs !== undefined) parts.push(`UNTIL=${utcStamp(rule.untilMs)}`);
  return parts.join(';');
}

// ---------------------------------------------------------------------------
// The adapter
// ---------------------------------------------------------------------------

/**
 * EventKit records (as the plugin returned them, unvalidated) to {@link IcsEvent}s for
 * `toImportEvents`, plus counts for the caller's `device_read` log. Pure and synchronous.
 * The same external identifier in two calendars keeps every record from the first calendar
 * seen and drops (and counts) the rest, detached records included. Throws only on a bug;
 * the caller maps a throw to `reader-threw`.
 */
export function deviceEventsToIcsEvents(
  raw: readonly unknown[],
  options: DeviceAdapterOptions
): DeviceAdapterResult {
  const { records, malformed } = parseDeviceRecords(raw);
  const stats: DeviceAdapterStats = {
    series: 0,
    detached: 0,
    oneoff: 0,
    empty_ids: 0,
    duplicate_ids: 0,
    series_guessed: 0,
    malformed,
    rule_mismatch: 0,
  };
  const { homeZone, rangeStartYmd, rangeEndYmd } = options;
  const inRange = (ymd: string): boolean => ymd >= rangeStartYmd && ymd <= rangeEndYmd;

  // `isValidTimeZone` builds a formatter per call; a read can hold thousands of records.
  const zones = new Map<string, string>();
  const zoneOf = (r: DeviceCalendarRecord): string => {
    const tzid = r.tzid ?? '';
    let zone = zones.get(tzid);
    if (zone === undefined) {
      zone = tzid && isValidTimeZone(tzid) ? tzid : deviceTimeZone();
      zones.set(tzid, zone);
    }
    return zone;
  };
  const ymdIn = (ms: number, zone: string): string => wallClockInZone(new Date(ms), zone).ymd;
  const timed = (ms: number, zone: string): IcsProperty => {
    const { ymd, hhmm } = wallClockInZone(new Date(ms), zone);
    return prop(`${compactYmd(ymd)}T${hhmm.replace(':', '')}00`, { TZID: zone });
  };

  // One identifier, one calendar: the first calendar that delivered it wins.
  const calendarOf = new Map<string, string>();
  const kept: DeviceCalendarRecord[] = [];
  for (const r of records) {
    if (r.externalId) {
      const first = calendarOf.get(r.externalId);
      if (first === undefined) calendarOf.set(r.externalId, r.calendarId);
      else if (first !== r.calendarId) {
        stats.duplicate_ids++;
        continue;
      }
    }
    kept.push(r);
  }

  const seriesById = new Map<string, DeviceSeriesRecord>();
  for (const r of kept) {
    if (r.kind === 'series' && r.externalId && !seriesById.has(r.externalId)) {
      seriesById.set(r.externalId, r);
    }
  }

  /** A detached occurrence's original date, in its MASTER's zone (its own when the master
   *  was not read). `parseDeviceRecords` guarantees one of the two original fields. */
  const originalYmd = (r: DeviceEventRecord): string => {
    if (r.originalStartYmd !== undefined) return r.originalStartYmd;
    const master = seriesById.get(r.externalId);
    return ymdIn(r.originalStartMs as number, zoneOf(master ?? r));
  };

  // Detached originals per identifier. One with an empty identifier links to nothing: it is
  // emitted as a one-off and its slot falls out as a skip, so the calendar still reads right.
  const originalsById = new Map<string, string[]>();
  for (const r of kept) {
    if (r.kind !== 'event' || !r.detached || !r.externalId) continue;
    const list = originalsById.get(r.externalId) ?? [];
    list.push(originalYmd(r));
    originalsById.set(r.externalId, list);
  }

  /** Summary, notes, location, status and times, shared by every record kind. */
  const baseEvent = (r: DeviceCalendarRecord): IcsEvent => {
    const ev: IcsEvent = { line: 0, rrule: [], exdate: [], rdate: [], exrule: [] };
    if (r.title) ev.summary = prop(r.title);
    if (r.notes) ev.description = prop(r.notes);
    if (r.location) ev.location = prop(r.location);
    if (/^cancell?ed$/i.test(r.status.trim())) ev.status = prop('CANCELLED');
    if (r.isAllDay) {
      ev.dtstart = prop(compactYmd(r.startYmd as string));
      ev.dtend = prop(compactYmd(r.endYmd as string));
    } else {
      const zone = zoneOf(r);
      ev.dtstart = timed(r.startMs as number, zone);
      ev.dtend = timed(r.endMs as number, zone);
    }
    return ev;
  };

  const seriesEvent = (r: DeviceSeriesRecord): IcsEvent => {
    const ev = baseEvent(r);
    ev.uid = prop(r.externalId || `${DEVICE_SERIES_UID_PREFIX}${r.seriesKey}`);
    ev.rrule = r.rules.map((rule) => prop(rruleValue(rule)));
    const expected = masterOccurrences(ev, homeZone, rangeStartYmd, rangeEndYmd);
    if (expected === null) return ev;

    const zone = zoneOf(r);
    const observed = (
      r.isAllDay ? (r.occurrencesYmd ?? []) : (r.occurrencesMs ?? []).map((ms) => ymdIn(ms, zone))
    ).filter(inRange);
    const originals = r.externalId ? (originalsById.get(r.externalId) ?? []) : [];
    const generated = new Set(expected);
    // A zone name this runtime cannot read (EventKit can report a fixed offset such as
    // `GMT-0500`) is re-expressed in the device zone. That is exact for one instant, but a
    // series then follows the device zone's clock changes instead of its own, so occurrences
    // on the far side of a change sit an hour off. Their dates still match, so the times are
    // compared too, and any drift refuses the series like any other rule mismatch.
    const startHhmm = r.isAllDay ? '' : wallClockInZone(new Date(r.startMs as number), zone).hhmm;
    const drifted =
      !r.isAllDay &&
      !!r.tzid &&
      zone !== r.tzid &&
      (r.occurrencesMs ?? []).some((ms) => wallClockInZone(new Date(ms), zone).hhmm !== startHhmm);
    if (drifted || [...observed, ...originals.filter(inRange)].some((d) => !generated.has(d))) {
      stats.rule_mismatch++;
      // A bare marker, never a value: `toImportEvents` refuses `extra-date-lines`.
      ev.rdate.push(prop(''));
      return ev;
    }
    const present = new Set([...observed, ...originals]);
    ev.exdate = expected.filter((d) => !present.has(d)).map((d) => prop(compactYmd(d)));
    return ev;
  };

  const eventEvent = (r: DeviceEventRecord): IcsEvent => {
    const ev = baseEvent(r);
    // An empty identifier is left out, so `toImportEvents` derives one as for a file.
    if (!r.externalId) return ev;
    ev.uid = prop(r.externalId);
    if (r.detached) ev.recurrenceId = prop(compactYmd(originalYmd(r)));
    return ev;
  };

  const events: IcsEvent[] = [];
  for (const r of kept) {
    if (!r.externalId) stats.empty_ids++;
    if (r.kind === 'series') {
      stats.series++;
      if (r.seriesStartGuessed) stats.series_guessed++;
      events.push(seriesEvent(r));
      continue;
    }
    if (r.detached) stats.detached++;
    else stats.oneoff++;
    events.push(eventEvent(r));
  }
  return { events, stats };
}
