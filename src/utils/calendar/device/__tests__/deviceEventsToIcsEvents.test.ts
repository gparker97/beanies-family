/**
 * The device-calendar adapter (plan 2026-12-09, Testing Plan item 1). Plugin-record fixtures
 * for each EventKit shape are asserted as `IcsEvent`s, then run through the REAL
 * `toImportEvents` (and, where it matters, `applyRange` and `planFileImport`), so every case
 * is checked at the seam the import actually consumes. All records are invented.
 */
import { describe, expect, it, vi } from 'vitest';
import type {
  DeviceEventRecord,
  DeviceRecurrenceRule,
  DeviceSeriesRecord,
} from '@/services/native/deviceCalendarPlugin';
import type { FamilyActivity } from '@/types/models';
import { addDaysYmd } from '@/utils/date';
import { wallClockInZone, zonedInstant } from '@/utils/timeZone';
import {
  deterministicEventId,
  isDeterministicEventId,
} from '@/services/calendar/providers/google/deterministicEventId';
import { eventTimesToActivityFields } from '../../activityEventBody';
import { buildEventDescription } from '../../eventDescription';
import { planFileImport } from '../../planFileImport';
import { parseIcs } from '../../ics/parseIcs';
import { applyRange, toImportEvents, type ImportEvent } from '../../ics/toImportEvents';
import {
  DEVICE_SERIES_UID_PREFIX,
  deviceEventsToIcsEvents,
  parseDeviceRecords,
  type DeviceAdapterOptions,
} from '../deviceEventsToIcsEvents';

// The device zone is pinned so nothing here depends on the machine running the tests.
vi.mock('@/utils/timeZone', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/utils/timeZone')>();
  return { ...real, deviceTimeZone: () => 'Europe/Berlin' };
});
const DEVICE_ZONE = 'Europe/Berlin';

const FAM = 'fam-device-test';
const LONDON = 'Europe/London';
const CAL = 'cal-home';
const RANGE: DeviceAdapterOptions = {
  homeZone: LONDON,
  rangeStartYmd: '2026-12-01',
  rangeEndYmd: '2028-12-01',
};

const at = (ymd: string, hhmm: string, zone: string): number => {
  const ms = zonedInstant(ymd, hhmm, zone);
  if (ms === null) throw new Error(`bad fixture time ${ymd} ${hhmm} ${zone}`);
  return ms;
};

/** `count` dates `step` days apart from `first`. */
const every = (first: string, count: number, step = 7): string[] =>
  Array.from({ length: count }, (_, i) => addDaysYmd(first, i * step));

const without = (dates: string[], ...drop: string[]): string[] =>
  dates.filter((d) => !drop.includes(d));

const rule = (
  frequency: DeviceRecurrenceRule['frequency'],
  over: Partial<DeviceRecurrenceRule> = {}
): DeviceRecurrenceRule => ({
  frequency,
  interval: 1,
  daysOfWeek: [],
  daysOfMonth: [],
  monthsOfYear: [],
  weeksOfYear: [],
  daysOfYear: [],
  setPositions: [],
  ...over,
});

const MO = { day: 2, week: 0 };
const TU = { day: 3, week: 0 };

function oneOff(over: Partial<DeviceEventRecord> = {}): DeviceEventRecord {
  return {
    kind: 'event',
    calendarId: CAL,
    externalId: 'dentist@example.test',
    title: 'Dentist',
    notes: '',
    location: '',
    isAllDay: false,
    status: 'none',
    startMs: at('2027-01-15', '09:30', LONDON),
    endMs: at('2027-01-15', '10:15', LONDON),
    tzid: LONDON,
    detached: false,
    ...over,
  };
}

function allDay(startYmd: string, endYmd: string, over: Partial<DeviceEventRecord> = {}) {
  return oneOff({
    externalId: 'inset@example.test',
    title: 'Inset day',
    isAllDay: true,
    startMs: undefined,
    endMs: undefined,
    tzid: undefined,
    startYmd,
    endYmd,
    ...over,
  });
}

interface TimedSeriesSpec {
  id?: string;
  key?: string;
  cal?: string;
  /** The record's tzid; undefined means London, null means floating. */
  tzid?: string | null;
  start: string;
  hhmm: string;
  minutes?: number;
  rules: DeviceRecurrenceRule[];
  /** The non-detached occurrence dates read, wall clock in the series' zone. */
  dates: string[];
  title?: string;
  guessed?: boolean;
  status?: string;
}

function timedSeries(s: TimedSeriesSpec): DeviceSeriesRecord {
  const tzid = s.tzid === undefined ? LONDON : s.tzid;
  const zone = tzid ?? DEVICE_ZONE;
  const startMs = at(s.start, s.hhmm, zone);
  return {
    kind: 'series',
    calendarId: s.cal ?? CAL,
    externalId: s.id ?? 'swim@example.test',
    seriesKey: s.key ?? 'EK-SWIM',
    title: s.title ?? 'Swimming',
    notes: '',
    location: '',
    isAllDay: false,
    status: s.status ?? 'none',
    startMs,
    endMs: startMs + (s.minutes ?? 60) * 60_000,
    tzid,
    rules: s.rules,
    occurrencesMs: s.dates.map((d) => at(d, s.hhmm, zone)),
    seriesStartGuessed: s.guessed ?? false,
  };
}

function allDaySeries(
  start: string,
  rules: DeviceRecurrenceRule[],
  dates: string[],
  over: Partial<DeviceSeriesRecord> = {}
): DeviceSeriesRecord {
  return {
    kind: 'series',
    calendarId: CAL,
    externalId: 'bins@example.test',
    seriesKey: 'EK-BINS',
    title: 'Bins out',
    notes: '',
    location: '',
    isAllDay: true,
    status: 'none',
    startYmd: start,
    endYmd: addDaysYmd(start, 1),
    rules,
    occurrencesYmd: dates,
    seriesStartGuessed: false,
    ...over,
  };
}

/** A detached (moved or edited) occurrence of a London series. */
function detached(
  original: string,
  movedTo: string,
  over: Partial<DeviceEventRecord> = {},
  hhmm = '16:00',
  movedHhmm = '17:00'
): DeviceEventRecord {
  return oneOff({
    externalId: 'swim@example.test',
    title: 'Swimming (moved)',
    startMs: at(movedTo, movedHhmm, LONDON),
    endMs: at(movedTo, movedHhmm, LONDON) + 3_600_000,
    detached: true,
    originalStartMs: at(original, hhmm, LONDON),
    ...over,
  });
}

async function imported(records: unknown[], options: DeviceAdapterOptions = RANGE) {
  const result = deviceEventsToIcsEvents(records, options);
  const events = await toImportEvents(result.events, {
    homeZone: options.homeZone,
    familyId: FAM,
  });
  return { ...result, imported: events };
}

const plainDate = (ymd: string) => ({ value: ymd.replace(/-/g, ''), params: {} });

describe('parseDeviceRecords: validation at the bridge', () => {
  it('keeps well-formed records of both kinds, rebuilt with only the contract fields', () => {
    const series = timedSeries({
      start: '2027-01-04',
      hhmm: '16:00',
      rules: [rule('weekly', { daysOfWeek: [MO] })],
      dates: ['2027-01-04'],
    });
    const { records, malformed } = parseDeviceRecords([
      { ...oneOff(), attendees: ['someone@example.test'], url: 'https://example.test' },
      series,
    ]);
    expect(malformed).toBe(0);
    expect(records).toHaveLength(2);
    expect(records[0]).not.toHaveProperty('attendees');
    expect(records[0]).not.toHaveProperty('url');
    expect(records[1]).toEqual(series);
  });

  it('reads an absent text, status, tzid, rule list or guessed flag (Swift nil) as empty', () => {
    const bare = {
      kind: 'series',
      calendarId: CAL,
      externalId: 'x@example.test',
      seriesKey: 'EK-X',
      isAllDay: false,
      startMs: at('2027-01-04', '16:00', LONDON),
      endMs: at('2027-01-04', '17:00', LONDON),
      rules: [{ frequency: 'weekly', interval: 1, daysOfWeek: null }],
      occurrencesMs: [],
    };
    const { records, malformed } = parseDeviceRecords([bare]);
    expect(malformed).toBe(0);
    expect(records[0]).toMatchObject({
      title: '',
      notes: '',
      location: '',
      status: '',
      tzid: null,
      seriesStartGuessed: false,
      rules: [rule('weekly')],
    });
  });

  it('drops and counts each malformed shape', () => {
    const good = oneOff();
    const series = timedSeries({
      start: '2027-01-04',
      hhmm: '16:00',
      rules: [rule('weekly', { daysOfWeek: [MO] })],
      dates: [],
    });
    const bad: unknown[] = [
      null,
      'event',
      [good],
      { ...good, kind: 'reminder' },
      { ...good, calendarId: undefined },
      { ...good, externalId: null },
      { ...good, isAllDay: 'no' },
      { ...good, startMs: '2027-01-15T09:30' },
      { ...good, endMs: Number.NaN },
      { ...good, startMs: 9e15 }, // past what a Date can hold
      { ...good, tzid: 60 },
      { ...good, title: 42 },
      { ...good, detached: undefined },
      { ...good, detached: true }, // no original start
      allDay('2027-02-30', '2027-03-01'),
      { ...allDay('2027-02-01', '2027-02-02'), endYmd: undefined },
      { ...series, seriesKey: '' },
      { ...series, rules: [] },
      { ...series, rules: [{ ...rule('weekly'), frequency: 'hourly' }] },
      { ...series, rules: [{ ...rule('weekly'), interval: 0 }] },
      { ...series, rules: [rule('weekly', { count: 3, untilMs: 0 })] },
      { ...series, rules: [rule('weekly', { daysOfWeek: [{ day: 8, week: 0 }] })] },
      { ...series, rules: [rule('weekly', { daysOfMonth: [1.5] })] },
      { ...series, rules: [rule('weekly', { untilYmd: '2027-13-01' })] },
      { ...series, occurrencesMs: undefined },
      { ...series, occurrencesMs: ['soon'] },
      { ...series, seriesStartGuessed: 'yes' },
    ];
    const { records, malformed } = parseDeviceRecords([good, ...bad]);
    expect(records).toHaveLength(1);
    expect(malformed).toBe(bad.length);
  });

  it('counts malformed records in the adapter stats and emits the rest', () => {
    const r = deviceEventsToIcsEvents([null, { kind: 'event' }, oneOff()], RANGE);
    expect(r.events).toHaveLength(1);
    expect(r.stats.malformed).toBe(2);
    expect(r.stats.oneoff).toBe(1);
  });
});

describe('deviceEventsToIcsEvents: one-off events', () => {
  it('a timed one-off: TZID wall clock, line 0, empty repeat arrays, UID from the identifier', async () => {
    const { events, imported: out } = await imported([
      oneOff({ notes: 'Bring the card', location: 'Main St Clinic' }),
    ]);
    expect(events).toEqual([
      {
        line: 0,
        uid: { value: 'dentist@example.test', params: {} },
        summary: { value: 'Dentist', params: {} },
        description: { value: 'Bring the card', params: {} },
        location: { value: 'Main St Clinic', params: {} },
        dtstart: { value: '20270115T093000', params: { TZID: LONDON } },
        dtend: { value: '20270115T101500', params: { TZID: LONDON } },
        rrule: [],
        exdate: [],
        rdate: [],
        exrule: [],
      },
    ]);
    expect(out[0]).toMatchObject({
      uid: 'dentist@example.test',
      uidDerived: false,
      summary: 'Dentist',
      description: 'Bring the card',
      location: 'Main St Clinic',
      start: { dateTime: '2027-01-15T09:30:00.000Z', timeZone: LONDON },
      end: { dateTime: '2027-01-15T10:15:00.000Z', timeZone: LONDON },
      startYmd: '2027-01-15',
      zoneGuessed: false,
    });
    expect(out[0]!.problem).toBeUndefined();
  });

  it('an all-day event: bare dates, no params, the exclusive end kept', async () => {
    const { events, imported: out } = await imported([allDay('2027-01-20', '2027-01-21')]);
    expect(events[0]!.dtstart).toEqual(plainDate('2027-01-20'));
    expect(events[0]!.dtend).toEqual(plainDate('2027-01-21'));
    expect(out[0]).toMatchObject({
      start: { date: '2027-01-20' },
      end: { date: '2027-01-21' },
      startYmd: '2027-01-20',
    });
  });

  it('a multi-day all-day event ends on the day after its last day', async () => {
    const { imported: out } = await imported([allDay('2027-02-01', '2027-02-04')]);
    expect(out[0]).toMatchObject({ start: { date: '2027-02-01' }, end: { date: '2027-02-04' } });
    expect(eventTimesToActivityFields(out[0]!.start, out[0]!.end, LONDON)).toMatchObject({
      date: '2027-02-01',
      endDate: '2027-02-03',
      isAllDay: true,
    });
  });

  it('a multi-day timed event spans its days', async () => {
    const { imported: out } = await imported([
      oneOff({
        startMs: at('2027-02-05', '18:00', LONDON),
        endMs: at('2027-02-07', '10:00', LONDON),
      }),
    ]);
    expect(eventTimesToActivityFields(out[0]!.start, out[0]!.end, LONDON)).toMatchObject({
      date: '2027-02-05',
      endDate: '2027-02-07',
      startTime: '18:00',
      endTime: '10:00',
    });
  });

  it('a floating event is the wall clock in the device zone', async () => {
    const { events, imported: out } = await imported([
      oneOff({
        tzid: null,
        startMs: at('2027-01-15', '19:00', DEVICE_ZONE),
        endMs: at('2027-01-15', '20:00', DEVICE_ZONE),
      }),
    ]);
    expect(events[0]!.dtstart).toEqual({
      value: '20270115T190000',
      params: { TZID: DEVICE_ZONE },
    });
    expect(out[0]!.zoneGuessed).toBe(false);
    expect(eventTimesToActivityFields(out[0]!.start, out[0]!.end, DEVICE_ZONE)).toMatchObject({
      startTime: '19:00',
    });
  });

  it('a canceled event is STATUS:CANCELLED and lands in canceled', async () => {
    const { events, imported: out } = await imported([oneOff({ status: 'canceled' })]);
    expect(events[0]!.status).toEqual({ value: 'CANCELLED', params: {} });
    expect(out[0]!.problem).toBe('canceled');
  });

  it('an empty identifier leaves the UID out, so a stable one is derived as for a file', async () => {
    const first = await imported([oneOff({ externalId: '' })]);
    const again = await imported([oneOff({ externalId: '' })]);
    expect(first.events[0]!.uid).toBeUndefined();
    expect(first.stats.empty_ids).toBe(1);
    expect(first.imported[0]!.uidDerived).toBe(true);
    expect(first.imported[0]!.activityId).toBe(again.imported[0]!.activityId);
  });
});

describe('deviceEventsToIcsEvents: series', () => {
  const MONDAYS = every('2027-01-04', 13); // 4 Jan to 29 Mar 2027
  const swimRule = rule('weekly', {
    daysOfWeek: [MO],
    untilMs: Date.UTC(2027, 2, 29, 23, 59, 59),
  });

  it('a weekly series with one skipped and one moved occurrence', async () => {
    const {
      events,
      imported: out,
      stats,
    } = await imported([
      timedSeries({
        start: '2027-01-04',
        hhmm: '16:00',
        rules: [swimRule],
        dates: without(MONDAYS, '2027-01-25', '2027-02-01'),
      }),
      detached('2027-02-01', '2027-02-02'),
    ]);
    expect(events[0]!.uid).toEqual({ value: 'swim@example.test', params: {} });
    expect(events[0]!.rrule).toEqual([
      { value: 'FREQ=WEEKLY;BYDAY=MO;UNTIL=20270329T235959Z', params: {} },
    ]);
    // The moved occurrence's slot is NOT skipped: `checkExceptions` would drop the edit.
    expect(events[0]!.exdate).toEqual([plainDate('2027-01-25')]);
    expect(events[0]!.rdate).toEqual([]);
    expect(events[1]!.uid).toEqual({ value: 'swim@example.test', params: {} });
    expect(events[1]!.recurrenceId).toEqual(plainDate('2027-02-01'));
    expect(stats).toMatchObject({ series: 1, detached: 1, oneoff: 0, rule_mismatch: 0 });

    expect(out).toHaveLength(1);
    const swim = out[0]!;
    expect(swim.problem).toBeUndefined();
    expect(swim.rule).toEqual({
      unit: 'week',
      interval: 1,
      weekdays: [1],
      end: { kind: 'onDate', date: '2027-03-29' },
    });
    expect(swim.skippedYmds).toEqual(['2027-01-25']);
    expect(swim.edits).toHaveLength(1);
    expect(swim.edits[0]).toMatchObject({
      occurrenceYmd: '2027-02-01',
      startYmd: '2027-02-02',
      summary: 'Swimming (moved)',
    });
  });

  it('a monthly series by ordinal weekday, ending by COUNT', async () => {
    const dates = [
      '2027-01-13',
      '2027-02-10',
      '2027-03-10',
      '2027-04-14',
      '2027-05-12',
      '2027-06-09',
    ];
    const { events, imported: out } = await imported([
      timedSeries({
        id: 'piano@example.test',
        start: '2027-01-13',
        hhmm: '18:00',
        rules: [rule('monthly', { daysOfWeek: [{ day: 4, week: 2 }], count: 6 })],
        dates,
      }),
    ]);
    expect(events[0]!.rrule[0]!.value).toBe('FREQ=MONTHLY;BYDAY=2WE;COUNT=6');
    expect(events[0]!.exdate).toEqual([]);
    expect(out[0]!.rule).toEqual({
      unit: 'month',
      interval: 1,
      monthlyAnchor: 'weekday',
      end: { kind: 'onDate', date: '2027-06-09' },
    });
  });

  it('a yearly series (BYMONTH restating the start, as Apple writes it)', async () => {
    const { events, imported: out } = await imported([
      timedSeries({
        id: 'anniv@example.test',
        start: '2027-03-14',
        hhmm: '10:00',
        rules: [rule('yearly', { monthsOfYear: [3] })],
        dates: ['2027-03-14', '2028-03-14'],
      }),
    ]);
    expect(events[0]!.rrule[0]!.value).toBe('FREQ=YEARLY;BYMONTH=3');
    expect(events[0]!.exdate).toEqual([]);
    expect(out[0]!.rule).toEqual({ unit: 'year', interval: 1, end: { kind: 'never' } });
  });

  it('an all-day series: bare-date start and end, UNTIL as a date, EXDATE as a date', async () => {
    const tuesdays = every('2027-01-05', 8); // 5 Jan to 23 Feb 2027
    const { events, imported: out } = await imported([
      allDaySeries(
        '2027-01-05',
        [rule('weekly', { daysOfWeek: [TU], untilYmd: '2027-02-23' })],
        without(tuesdays, '2027-01-19')
      ),
    ]);
    expect(events[0]!.dtstart).toEqual(plainDate('2027-01-05'));
    expect(events[0]!.dtend).toEqual(plainDate('2027-01-06'));
    expect(events[0]!.rrule[0]!.value).toBe('FREQ=WEEKLY;BYDAY=TU;UNTIL=20270223');
    expect(events[0]!.exdate).toEqual([plainDate('2027-01-19')]);
    expect(out[0]).toMatchObject({
      start: { date: '2027-01-05' },
      end: { date: '2027-01-06' },
      skippedYmds: ['2027-01-19'],
      rule: { unit: 'week', end: { kind: 'onDate', date: '2027-02-23' } },
    });
  });

  it('a timed series with an UNTIL instant ends on that instant home date', async () => {
    const { imported: out } = await imported([
      timedSeries({ start: '2027-01-04', hhmm: '16:00', rules: [swimRule], dates: MONDAYS }),
    ]);
    expect(out[0]!.rule!.end).toEqual({ kind: 'onDate', date: '2027-03-29' });
    expect(out[0]!.skippedYmds).toEqual([]);
  });

  it('two rules: both carried, no exceptions worked out, refused as a file would be', async () => {
    const { events, imported: out } = await imported([
      timedSeries({
        start: '2027-01-04',
        hhmm: '16:00',
        rules: [
          rule('weekly', { daysOfWeek: [MO] }),
          rule('weekly', { daysOfWeek: [{ day: 4, week: 0 }] }),
        ],
        dates: ['2027-01-04', '2027-01-06'],
      }),
    ]);
    expect(events[0]!.rrule).toHaveLength(2);
    expect(events[0]!.exdate).toEqual([]);
    expect(events[0]!.rdate).toEqual([]);
    expect(out[0]).toMatchObject({ problem: 'unsupported-repeat', repeatRefusal: 'multi-rule' });
  });

  it('a moved FIRST occurrence becomes an edit on the series start', async () => {
    const { events, imported: out } = await imported([
      timedSeries({
        start: '2027-01-04',
        hhmm: '16:00',
        rules: [rule('weekly', { daysOfWeek: [MO], count: 4 })],
        dates: ['2027-01-11', '2027-01-18', '2027-01-25'],
      }),
      detached('2027-01-04', '2027-01-05'),
    ]);
    expect(events[0]!.exdate).toEqual([]);
    expect(out[0]!.skippedYmds).toEqual([]);
    expect(out[0]!.edits.map((e) => [e.occurrenceYmd, e.startYmd])).toEqual([
      ['2027-01-04', '2027-01-05'],
    ]);
  });

  it('a canceled detached occurrence becomes a skipped date', async () => {
    const { events, imported: out } = await imported([
      timedSeries({
        start: '2027-01-04',
        hhmm: '16:00',
        rules: [swimRule],
        dates: without(MONDAYS, '2027-02-08'),
      }),
      detached('2027-02-08', '2027-02-08', { status: 'canceled' }, '16:00', '16:00'),
    ]);
    expect(events[0]!.exdate).toEqual([]);
    expect(events[1]!.status).toEqual({ value: 'CANCELLED', params: {} });
    expect(out[0]!.skippedYmds).toEqual(['2027-02-08']);
    expect(out[0]!.edits).toEqual([]);
  });

  it('a series with an empty identifier gets a UID from its series key', async () => {
    const {
      events,
      stats,
      imported: out,
    } = await imported([
      timedSeries({
        id: '',
        key: 'EK-LOCAL-7',
        start: '2027-01-04',
        hhmm: '16:00',
        rules: [swimRule],
        dates: MONDAYS,
      }),
    ]);
    expect(events[0]!.uid!.value).toBe(`${DEVICE_SERIES_UID_PREFIX}EK-LOCAL-7`);
    expect(stats.empty_ids).toBe(1);
    expect(out[0]!.uidDerived).toBe(false);
  });

  it('a detached occurrence with an empty identifier is a one-off; its slot is skipped', async () => {
    const {
      events,
      stats,
      imported: out,
    } = await imported([
      timedSeries({
        id: '',
        start: '2027-01-04',
        hhmm: '16:00',
        rules: [swimRule],
        dates: without(MONDAYS, '2027-02-01'),
      }),
      detached('2027-02-01', '2027-02-02', { externalId: '' }),
    ]);
    expect(events[1]!.uid).toBeUndefined();
    expect(events[1]!.recurrenceId).toBeUndefined();
    expect(events[0]!.exdate).toEqual([plainDate('2027-02-01')]);
    expect(stats).toMatchObject({ series: 1, detached: 1, empty_ids: 2 });
    expect(out).toHaveLength(2);
    expect(out[0]!.skippedYmds).toEqual(['2027-02-01']);
    expect(out[1]).toMatchObject({ startYmd: '2027-02-02', uidDerived: true });
    expect(out[1]!.occurrenceYmd).toBeUndefined();
  });

  it('a guessed series start is counted and used as the start', async () => {
    const { events, stats } = await imported([
      timedSeries({
        start: '2027-01-04',
        hhmm: '16:00',
        rules: [swimRule],
        dates: MONDAYS,
        guessed: true,
      }),
    ]);
    expect(stats.series_guessed).toBe(1);
    expect(events[0]!.dtstart).toEqual({ value: '20270104T160000', params: { TZID: LONDON } });
  });

  it('an occurrence the rule would not generate refuses the series (rule mismatch)', async () => {
    const {
      events,
      stats,
      imported: out,
    } = await imported([
      timedSeries({
        start: '2027-01-04',
        hhmm: '16:00',
        rules: [swimRule],
        dates: [...MONDAYS, '2027-01-12'],
      }),
    ]);
    expect(events[0]!.rdate).toHaveLength(1);
    expect(events[0]!.exdate).toEqual([]);
    expect(stats.rule_mismatch).toBe(1);
    expect(out[0]).toMatchObject({
      problem: 'unsupported-repeat',
      repeatRefusal: 'extra-date-lines',
    });
    expect(out[0]!.rule).toBeUndefined();
  });

  it('a moved occurrence whose original date the rule would not generate is a mismatch too', async () => {
    const { stats, imported: out } = await imported([
      timedSeries({ start: '2027-01-04', hhmm: '16:00', rules: [swimRule], dates: MONDAYS }),
      detached('2027-01-13', '2027-01-14'),
    ]);
    expect(stats.rule_mismatch).toBe(1);
    expect(out[0]!.repeatRefusal).toBe('extra-date-lines');
  });

  it('the same identifier in two calendars keeps the first calendar, detached records too', async () => {
    const shared = (cal: string) => [
      timedSeries({
        id: 'shared@example.test',
        cal,
        start: '2027-01-04',
        hhmm: '16:00',
        rules: [swimRule],
        dates: without(MONDAYS, '2027-02-01'),
        title: `Swim ${cal}`,
      }),
      detached('2027-02-01', '2027-02-02', { externalId: 'shared@example.test', calendarId: cal }),
    ];
    const { events, stats } = await imported([
      ...shared('cal-a'),
      ...shared('cal-b'),
      oneOff({ calendarId: 'cal-b', externalId: 'only-b@example.test' }),
    ]);
    expect(stats.duplicate_ids).toBe(2);
    expect(events.map((e) => [e.uid?.value, e.summary?.value])).toEqual([
      ['shared@example.test', 'Swim cal-a'],
      ['shared@example.test', 'Swimming (moved)'],
      ['only-b@example.test', 'Dentist'],
    ]);
    expect(stats).toMatchObject({ series: 1, detached: 1, oneoff: 1 });
  });
});

describe('deviceEventsToIcsEvents: range edges', () => {
  // 2026-11-30 is a Monday; the nominal range starts on Tuesday 1 December.
  const old = (dates: string[]) =>
    timedSeries({
      start: '2026-10-05',
      hhmm: '16:00',
      rules: [rule('weekly', { daysOfWeek: [MO] })],
      dates,
    });

  it('an occurrence read in the padding before the range start is not a mismatch', async () => {
    const narrow = { ...RANGE, rangeStartYmd: '2026-12-01', rangeEndYmd: '2027-01-31' };
    // The padded read returns 30 Nov and 1 Feb; the rule is only expanded inside the range.
    const dates = every('2026-11-30', 10);
    expect(dates.at(-1)).toBe('2027-02-01');
    const { events, stats } = await imported([old(dates)], narrow);
    expect(stats.rule_mismatch).toBe(0);
    expect(events[0]!.rdate).toEqual([]);
    expect(events[0]!.exdate).toEqual([]);
  });

  it('a deleted occurrence on the first day of the range is read as skipped', async () => {
    const edge = { ...RANGE, rangeStartYmd: '2026-11-30', rangeEndYmd: '2027-01-31' };
    const { events, imported: out } = await imported(
      [old(without(every('2026-11-30', 10), '2026-11-30'))],
      edge
    );
    expect(events[0]!.exdate).toEqual([plainDate('2026-11-30')]);
    expect(out[0]!.skippedYmds).toEqual(['2026-11-30']);
    // The skip survives the look-back that starts on that very day.
    const ranged = applyRange(out, edge.rangeStartYmd, LONDON);
    expect(ranged[0]!.skippedYmds).toEqual(['2026-11-30']);
  });
});

describe('deviceEventsToIcsEvents: zones', () => {
  it('a 00:30 London series with a UTC home zone has no false skips through the summer', async () => {
    const dates = every('2027-01-04', 30); // into July, across the March clock change
    const series = timedSeries({
      start: '2027-01-04',
      hhmm: '00:30',
      rules: [rule('weekly', { daysOfWeek: [MO], count: 30 })],
      dates,
    });
    // The test is only meaningful because summer occurrences fall on SUNDAY in UTC.
    expect(wallClockInZone(new Date(series.occurrencesMs![25]!), 'UTC').ymd).toBe(
      addDaysYmd(dates[25]!, -1)
    );
    const {
      events,
      stats,
      imported: out,
    } = await imported([series], {
      ...RANGE,
      homeZone: 'UTC',
    });
    expect(stats.rule_mismatch).toBe(0);
    expect(events[0]!.exdate).toEqual([]);
    expect(out[0]!.problem).toBeUndefined();
    expect(out[0]!.skippedYmds).toEqual([]);
  });

  it('an all-day event keeps its day when the home zone differs from the device zone', async () => {
    const { imported: out } = await imported([allDay('2027-03-10', '2027-03-11')], {
      ...RANGE,
      homeZone: 'Pacific/Auckland',
    });
    expect(out[0]).toMatchObject({
      start: { date: '2027-03-10' },
      end: { date: '2027-03-11' },
      startYmd: '2027-03-10',
    });
    expect(
      eventTimesToActivityFields(out[0]!.start, out[0]!.end, 'Pacific/Auckland')
    ).toMatchObject({ date: '2027-03-10', isAllDay: true });
  });

  it('a fixed-offset zone name (GMT+0100) keeps the right instant via the device zone', async () => {
    const startMs = Date.UTC(2027, 5, 10, 8, 0);
    const { events, imported: out } = await imported([
      oneOff({ tzid: 'GMT+0100', startMs, endMs: startMs + 3_600_000 }),
    ]);
    // 08:00Z is 10:00 in Berlin summer time.
    expect(events[0]!.dtstart).toEqual({
      value: '20270610T100000',
      params: { TZID: DEVICE_ZONE },
    });
    expect(out[0]!.start).toEqual({ dateTime: '2027-06-10T08:00:00.000Z', timeZone: DEVICE_ZONE });
    expect(out[0]!.zoneGuessed).toBe(false);
  });

  describe('a series in a fixed-offset zone name (GMT+0100)', () => {
    // 09:00 at +01:00 is 08:00Z: 09:00 in Berlin winter but 10:00 once Berlin changes clocks.
    const fixedOffsetSeries = (count: number): DeviceSeriesRecord => {
      const startMs = Date.UTC(2027, 0, 4, 8, 0);
      return {
        ...timedSeries({
          start: '2027-01-04',
          hhmm: '09:00',
          rules: [rule('weekly', { daysOfWeek: [MO], count })],
          dates: [],
        }),
        tzid: 'GMT+0100',
        startMs,
        endMs: startMs + 3_600_000,
        occurrencesMs: Array.from({ length: count }, (_, i) => startMs + i * 7 * 86_400_000),
      };
    };

    it('whose occurrences cross the device zone clock change drifts and is refused', async () => {
      const series = fixedOffsetSeries(30); // into July, across the 28 March change
      const wall = (ms: number) => wallClockInZone(new Date(ms), DEVICE_ZONE).hhmm;
      expect(wall(series.occurrencesMs![0]!)).not.toBe(wall(series.occurrencesMs![29]!));
      const { events, stats, imported: out } = await imported([series]);
      expect(stats.rule_mismatch).toBe(1);
      expect(events[0]!.rdate).toHaveLength(1);
      expect(out[0]).toMatchObject({
        problem: 'unsupported-repeat',
        repeatRefusal: 'extra-date-lines',
      });
      expect(out[0]!.rule).toBeUndefined();
    });

    it('whose occurrences all keep one wall clock imports with its rule', async () => {
      const { events, stats, imported: out } = await imported([fixedOffsetSeries(8)]); // winter only
      expect(stats.rule_mismatch).toBe(0);
      expect(events[0]!.rdate).toEqual([]);
      expect(out[0]!.problem).toBeUndefined();
      expect(out[0]!.rule).toBeDefined();
    });
  });

  it('a series with a readable zone name is not subject to the drift check', async () => {
    const { stats, imported: out } = await imported([
      timedSeries({
        start: '2027-01-04',
        hhmm: '16:00',
        rules: [rule('weekly', { daysOfWeek: [MO], count: 30 })],
        dates: every('2027-01-04', 30), // across both London and Berlin clock changes
      }),
    ]);
    expect(stats.rule_mismatch).toBe(0);
    expect(out[0]!.problem).toBeUndefined();
    expect(out[0]!.rule).toBeDefined();
  });
});

describe('deviceEventsToIcsEvents: the same events as a calendar file', () => {
  const ICS = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Apple Inc.//macOS 15.0//EN',
    'BEGIN:VEVENT',
    'UID:rt-dentist@example.test',
    'SUMMARY:Dentist',
    'DESCRIPTION:Bring the card',
    'LOCATION:Main St Clinic',
    'DTSTART;TZID=Europe/London:20270115T093000',
    'DTEND;TZID=Europe/London:20270115T101500',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:rt-inset@example.test',
    'SUMMARY:Inset day',
    'DTSTART;VALUE=DATE:20270120',
    'DTEND;VALUE=DATE:20270121',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:rt-ski@example.test',
    'SUMMARY:Ski trip',
    'DTSTART;VALUE=DATE:20270201',
    'DTEND;VALUE=DATE:20270204',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:rt-swim@example.test',
    'SUMMARY:Swimming',
    'DTSTART;TZID=Europe/London:20270104T160000',
    'DTEND;TZID=Europe/London:20270104T170000',
    'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270329T235959Z',
    'EXDATE;TZID=Europe/London:20270125T160000',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:rt-swim@example.test',
    'RECURRENCE-ID;TZID=Europe/London:20270201T160000',
    'SUMMARY:Swimming (moved)',
    'DTSTART;TZID=Europe/London:20270202T170000',
    'DTEND;TZID=Europe/London:20270202T180000',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:rt-piano@example.test',
    'SUMMARY:Piano',
    'DTSTART;TZID=Europe/London:20270113T180000',
    'DTEND;TZID=Europe/London:20270113T184500',
    'RRULE:FREQ=MONTHLY;BYDAY=2WE;COUNT=6',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:rt-bins@example.test',
    'SUMMARY:Bins out',
    'DTSTART;VALUE=DATE:20270105',
    'DTEND;VALUE=DATE:20270106',
    'RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20270223',
    'EXDATE;VALUE=DATE:20270119',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const RECORDS: unknown[] = [
    oneOff({
      externalId: 'rt-dentist@example.test',
      notes: 'Bring the card',
      location: 'Main St Clinic',
    }),
    allDay('2027-01-20', '2027-01-21', { externalId: 'rt-inset@example.test' }),
    allDay('2027-02-01', '2027-02-04', { externalId: 'rt-ski@example.test', title: 'Ski trip' }),
    timedSeries({
      id: 'rt-swim@example.test',
      start: '2027-01-04',
      hhmm: '16:00',
      rules: [rule('weekly', { daysOfWeek: [MO], untilMs: Date.UTC(2027, 2, 29, 23, 59, 59) })],
      dates: without(every('2027-01-04', 13), '2027-01-25', '2027-02-01'),
    }),
    detached('2027-02-01', '2027-02-02', { externalId: 'rt-swim@example.test' }),
    timedSeries({
      id: 'rt-piano@example.test',
      title: 'Piano',
      start: '2027-01-13',
      hhmm: '18:00',
      minutes: 45,
      rules: [rule('monthly', { daysOfWeek: [{ day: 4, week: 2 }], count: 6 })],
      dates: ['2027-01-13', '2027-02-10', '2027-03-10', '2027-04-14', '2027-05-12', '2027-06-09'],
    }),
    allDaySeries(
      '2027-01-05',
      [rule('weekly', { daysOfWeek: [TU], untilYmd: '2027-02-23' })],
      without(every('2027-01-05', 8), '2027-01-19'),
      { externalId: 'rt-bins@example.test' }
    ),
  ];

  /** Everything the planner reads (not `line`, which is a file line number). */
  const fieldsThatMatter = (e: ImportEvent): unknown => ({
    uid: e.uid,
    uidDerived: e.uidDerived,
    activityId: e.activityId,
    summary: e.summary,
    description: e.description,
    location: e.location,
    start: e.start,
    end: e.end,
    startYmd: e.startYmd,
    status: e.status,
    problem: e.problem,
    repeatRefusal: e.repeatRefusal,
    recurrence: e.recurrence,
    rule: e.rule,
    skippedYmds: e.skippedYmds,
    skippedActivityIds: e.skippedActivityIds,
    occurrenceYmd: e.occurrenceYmd,
    zoneGuessed: e.zoneGuessed,
    droppedExceptions: e.droppedExceptions,
    edits: e.edits.map(fieldsThatMatter),
  });

  it('produce the same ImportEvents', async () => {
    const parsed = parseIcs(ICS, { maxEvents: 100 });
    if (parsed.kind !== 'ok') throw new Error(`parse failed: ${parsed.error.kind}`);
    const fromFile = await toImportEvents(parsed.events, { homeZone: LONDON, familyId: FAM });
    const { imported: fromDevice, stats } = await imported(RECORDS);

    expect(stats).toEqual({
      series: 3,
      detached: 1,
      oneoff: 3,
      empty_ids: 0,
      duplicate_ids: 0,
      series_guessed: 0,
      malformed: 0,
      rule_mismatch: 0,
    });
    expect(fromDevice).toHaveLength(6);
    expect(fromDevice.map(fieldsThatMatter)).toEqual(fromFile.map(fieldsThatMatter));
    // Spot-check the fidelity the comparison carries.
    const swim = fromDevice.find((e) => e.uid === 'rt-swim@example.test')!;
    expect(swim.skippedYmds).toEqual(['2027-01-25']);
    expect(swim.edits.map((e) => e.occurrenceYmd)).toEqual(['2027-02-01']);
  });
});

describe('deviceEventsToIcsEvents: own events by their notes', () => {
  it('an event beanies pushed, read from the device, is already here by its footer', async () => {
    const activity = {
      id: '3f2a1b0c-9d8e-4f7a-8b6c-5d4e3f2a1b0c',
      title: 'Swimming',
      date: '2027-01-15',
      recurrence: 'none',
      category: 'swimming',
      isActive: true,
      createdBy: 'm0',
      createdAt: '2027-01-01T00:00:00.000Z',
      updatedAt: '2027-01-01T00:00:00.000Z',
    } as unknown as FamilyActivity;
    const notes = buildEventDescription(activity, {
      memberName: () => undefined,
      appOrigin: 'https://app.beanies.family',
    });
    const { imported: out } = await imported([
      oneOff({ externalId: 'not-ours-by-uid@example.test', notes }),
    ]);
    const plan = planFileImport({
      events: applyRange(out, RANGE.rangeStartYmd, LONDON),
      existingActivityIds: new Set([activity.id]),
      existingLinks: [],
      remoteEventsByConnection: {},
      ownEventIdRules: [{ derive: deterministicEventId, isDerived: isDeterministicEventId }],
      defaults: { memberId: 'm0', homeTimeZone: LONDON },
    });
    expect(plan.candidates).toHaveLength(0);
    expect(plan.alreadyHere).toHaveLength(1);
    expect(plan.ownByNotes).toBe(1);
  });
});
