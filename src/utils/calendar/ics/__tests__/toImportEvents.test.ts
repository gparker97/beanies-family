import { describe, expect, it, vi } from 'vitest';
import { repoFile } from '@/test/repoFile';
import { uuidFromParts } from '@/utils/uuidFromParts';
import { eventTimesToActivityFields } from '../../activityEventBody';
import { parseRecurrence } from '../../parseRrule';
import { occurrencesInRange } from '@/services/recurrence/recurrenceEngine';
import { parseIcs, type IcsEvent } from '../parseIcs';
import {
  applyRange,
  capText,
  ICAL_UID_ID_PREFIX,
  masterOccurrences,
  stripHtml,
  toImportEvents,
  type ImportEvent,
} from '../toImportEvents';
import {
  LOCATION_MAX_CHARS,
  NOTES_MAX_CHARS,
  TITLE_MAX_CHARS,
} from '@/constants/calendarFileImport';

// Every zone is passed explicitly; nothing here depends on the machine's TZ.
const FAM = 'fam-test-1';
const NY = 'America/New_York';
const FIXTURES = 'src/utils/calendar/ics/__tests__/fixtures';

function calendar(lines: string[], header: string[] = []): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', ...header, ...lines, 'END:VCALENDAR'].join('\r\n');
}

/** One VEVENT from property lines (UID defaults to `u1`). */
function vevent(props: string[]): string[] {
  const hasUid = props.some((p) => p.startsWith('UID'));
  return ['BEGIN:VEVENT', ...(hasUid ? [] : ['UID:u1']), ...props, 'END:VEVENT'];
}

async function readText(text: string, homeZone = NY): Promise<ImportEvent[]> {
  const parsed = parseIcs(text, { maxEvents: 1000 });
  if (parsed.kind !== 'ok') throw new Error(`parse failed: ${parsed.error.kind}`);
  return toImportEvents(parsed.events, { homeZone, familyId: FAM, method: parsed.method });
}

async function readOne(props: string[], homeZone = NY): Promise<ImportEvent> {
  const events = await readText(calendar(vevent(props)), homeZone);
  expect(events).toHaveLength(1);
  return events[0]!;
}

const fields = (ev: Pick<ImportEvent, 'start' | 'end'>, zone = NY) =>
  eventTimesToActivityFields(ev.start, ev.end, zone);

describe('toImportEvents: time zones', () => {
  it('Z is UTC, projected into the home zone', async () => {
    const ev = await readOne(['DTSTART:20261015T140000Z', 'DTEND:20261015T150000Z']);
    expect(ev.start).toEqual({ dateTime: '2026-10-15T14:00:00.000Z', timeZone: 'UTC' });
    expect(fields(ev)).toEqual({
      date: '2026-10-15',
      isAllDay: false,
      startTime: '10:00',
      endTime: '11:00',
    });
    expect(ev.zoneGuessed).toBe(false);
  });

  it('an IANA TZID is read in that zone', async () => {
    const ev = await readOne([
      'DTSTART;TZID=Asia/Tokyo:20261110T163000',
      'DTEND;TZID=Asia/Tokyo:20261110T171500',
    ]);
    expect(ev.start!.timeZone).toBe('Asia/Tokyo');
    expect(ev.start!.dateTime).toBe('2026-11-10T07:30:00.000Z');
    expect(fields(ev, 'Asia/Tokyo')).toMatchObject({ startTime: '16:30', endTime: '17:15' });
  });

  it('a Windows zone name goes through the CLDR map', async () => {
    const ev = await readOne([
      'DTSTART;TZID="W. Europe Standard Time":20261105T180000',
      'DTEND;TZID="W. Europe Standard Time":20261105T190000',
    ]);
    expect(ev.start!.timeZone).toBe('Europe/Berlin');
    expect(ev.start!.dateTime).toBe('2026-11-05T17:00:00.000Z');
    expect(ev.zoneGuessed).toBe(false);
  });

  it('a vendor-path TZID resolves through its IANA tail', async () => {
    const ev = await readOne([
      'DTSTART;TZID=/mozilla.org/20050126_1/America/New_York:20261105T180000',
    ]);
    expect(ev.start!.timeZone).toBe(NY);
    expect(ev.zoneGuessed).toBe(false);
  });

  it('a floating time is home-zone wall clock', async () => {
    const ev = await readOne(['DTSTART:20261220T183000', 'DTEND:20261220T200000'], 'Europe/London');
    expect(ev.start!.timeZone).toBe('Europe/London');
    expect(fields(ev, 'Europe/London')).toMatchObject({ startTime: '18:30', endTime: '20:00' });
    expect(ev.zoneGuessed).toBe(false);
  });

  it('an unknown TZID is read as floating and flagged', async () => {
    const ev = await readOne(
      ['DTSTART;TZID="(UTC+01:00) Amsterdam, Berlin":20261201T090000'],
      'Asia/Singapore'
    );
    expect(ev.zoneGuessed).toBe(true);
    expect(ev.problem).toBeUndefined();
    expect(fields(ev, 'Asia/Singapore')).toMatchObject({ date: '2026-12-01', startTime: '09:00' });
  });

  it('an invalid home zone falls back to this device rather than failing', async () => {
    const ev = await readOne(['DTSTART:20261220T183000'], 'Not/AZone');
    expect(ev.problem).toBeUndefined();
    expect(ev.startYmd).toBe('2026-12-20');
  });
});

describe('toImportEvents: durations, all-day and multi-day', () => {
  it('an all-day date with no end is one day (exclusive end, as Google)', async () => {
    const ev = await readOne(['DTSTART;VALUE=DATE:20261123']);
    expect(ev.start).toEqual({ date: '2026-11-23' });
    expect(ev.end).toEqual({ date: '2026-11-24' });
    expect(fields(ev)).toEqual({ date: '2026-11-23', isAllDay: true });
  });

  it('a multi-day all-day event keeps its inclusive end date', async () => {
    const ev = await readOne(['DTSTART;VALUE=DATE:20261120', 'DTEND;VALUE=DATE:20261123']);
    expect(fields(ev)).toEqual({ date: '2026-11-20', isAllDay: true, endDate: '2026-11-22' });
  });

  it('a date-time with no end is zero length', async () => {
    const ev = await readOne(['DTSTART:20261015T140000Z']);
    expect(ev.end!.dateTime).toBe(ev.start!.dateTime);
  });

  it('DURATION days are calendar days across a DST change; hours are exact', async () => {
    // New York springs forward on 2026-03-08.
    const days = await readOne(['DTSTART;TZID=America/New_York:20260307T120000', 'DURATION:P1D']);
    expect(fields(days)).toMatchObject({
      startTime: '12:00',
      endTime: '12:00',
      endDate: '2026-03-08',
    });
    const hours = await readOne([
      'DTSTART;TZID=America/New_York:20260307T120000',
      'DURATION:PT24H',
    ]);
    expect(fields(hours)).toMatchObject({
      startTime: '12:00',
      endTime: '13:00',
      endDate: '2026-03-08',
    });
  });

  it('DURATION on a date counts whole days; weeks and mixed parts parse', async () => {
    const ev = await readOne(['DTSTART;VALUE=DATE:20261201', 'DURATION:P3D']);
    expect(ev.end).toEqual({ date: '2026-12-04' });
    const week = await readOne(['DTSTART:20261201T090000Z', 'DURATION:P1W']);
    expect(week.end!.dateTime).toBe('2026-12-08T09:00:00.000Z');
    const mixed = await readOne(['DTSTART:20261201T090000Z', 'DURATION:P1DT1H30M']);
    expect(mixed.end!.dateTime).toBe('2026-12-02T10:30:00.000Z');
  });

  it('an unreadable DURATION or DTEND makes the event unreadable', async () => {
    expect((await readOne(['DTSTART:20261201T090000Z', 'DURATION:soon'])).problem).toBe(
      'unreadable-times'
    );
    expect((await readOne(['DTSTART:20261201T090000Z', 'DTEND:tomorrow'])).problem).toBe(
      'unreadable-times'
    );
  });

  it('a wall time inside the spring-forward gap still reads', async () => {
    const ev = await readOne(['DTSTART;TZID=America/New_York:20260308T023000']);
    expect(ev.problem).toBeUndefined();
    expect(ev.startYmd).toBe('2026-03-08');
  });

  it('a start outside 1900-2100 is unreadable times', async () => {
    expect((await readOne(['DTSTART;VALUE=DATE:18991231'])).problem).toBe('unreadable-times');
    expect((await readOne(['DTSTART:21010101T000000Z'])).problem).toBe('unreadable-times');
    expect((await readOne(['DTSTART;VALUE=DATE:20260230'])).problem).toBe('unreadable-times');
  });
});

describe('toImportEvents: problems', () => {
  it('no DTSTART is no-start', async () => {
    expect((await readOne(['SUMMARY:Someday'])).problem).toBe('no-start');
  });

  it('STATUS:CANCELLED is canceled (Google spelling kept on status)', async () => {
    const ev = await readOne(['DTSTART:20261015T140000Z', 'STATUS:CANCELLED']);
    expect(ev.problem).toBe('canceled');
    expect(ev.status).toBe('cancelled');
  });

  it('METHOD:CANCEL cancels every event in the file', async () => {
    const events = await readText(
      calendar(
        [
          ...vevent(['DTSTART:20261015T140000Z']),
          ...vevent(['UID:u2', 'DTSTART:20261016T140000Z']),
        ],
        ['METHOD:CANCEL']
      )
    );
    expect(events.map((e) => e.problem)).toEqual(['canceled', 'canceled']);
  });

  it('one malformed VEVENT is counted, not fatal', async () => {
    const events = await readText(
      calendar([
        ...vevent(['UID:bad', 'DTSTART:not-a-date']),
        ...vevent(['UID:good', 'DTSTART:20261015T140000Z']),
      ])
    );
    expect(events.map((e) => [e.uid, e.problem])).toEqual([
      ['bad', 'unreadable-times'],
      ['good', undefined],
    ]);
  });

  it('a single-event invite (METHOD:REQUEST) imports like any event', async () => {
    const events = await readText(
      calendar(vevent(['DTSTART:20261015T140000Z']), ['METHOD:REQUEST'])
    );
    expect(events[0]!.problem).toBeUndefined();
  });
});

describe('toImportEvents: prose', () => {
  it('strips HTML from notes and caps title, location and notes', async () => {
    const ev = await readOne([
      'DTSTART:20261015T140000Z',
      `SUMMARY:${'T'.repeat(TITLE_MAX_CHARS + 50)}`,
      `LOCATION:${'L'.repeat(LOCATION_MAX_CHARS + 50)}`,
      `DESCRIPTION:<p>${'N'.repeat(NOTES_MAX_CHARS + 50)}</p>`,
    ]);
    expect(ev.summary!.length).toBe(TITLE_MAX_CHARS);
    expect(ev.location!.length).toBe(LOCATION_MAX_CHARS);
    expect(ev.description!.length).toBe(NOTES_MAX_CHARS);
    expect(ev.description).not.toContain('<p>');
    expect(ev.summary!.endsWith('…')).toBe(true);
  });

  it('drops empty prose and folds line breaks out of title and location', async () => {
    const ev = await readOne([
      'DTSTART:20261015T140000Z',
      'SUMMARY:Two\\nlines',
      'LOCATION:1 Example Road\\nExampletown',
      'DESCRIPTION:   ',
    ]);
    expect(ev.summary).toBe('Two lines');
    expect(ev.location).toBe('1 Example Road, Exampletown');
    expect(ev).not.toHaveProperty('description');
  });

  it('stripHtml: tags, breaks, entities, scripts; plain text untouched', () => {
    expect(stripHtml('Bring <b>snacks</b><br>and water &amp; hats')).toBe(
      'Bring snacks\nand water & hats'
    );
    expect(stripHtml('<p>One</p><p>Two</p>\n\n\n\n<div>Three&#33; &#x263A;</div>')).toBe(
      'One\nTwo\n\nThree! ☺'
    );
    expect(stripHtml('a<script>alert(1)</script>b<style>p{}</style>c<span>d</span>')).toBe('abcd');
    expect(stripHtml('I <3 maths & 2 < 3')).toBe('I <3 maths & 2 < 3');
    expect(stripHtml('<i>keep &unknown; and &#99999999;</i>')).toBe(
      'keep &unknown; and &#99999999;'
    );
  });

  it('capText never splits a surrogate pair', () => {
    const s = 'ab😀cd';
    expect(capText(s, 4)).toBe('ab…');
    expect(capText('short', 10)).toBe('short');
  });
});

describe('toImportEvents: repeats', () => {
  it('recurrence carries only the RRULE; EXDATEs become home-zone skipped dates with ids', async () => {
    const ev = await readOne([
      'DTSTART;TZID=America/New_York:20260907T160000',
      'DTEND;TZID=America/New_York:20260907T170000',
      'RRULE:FREQ=WEEKLY;BYDAY=MO',
      'EXDATE;TZID=America/New_York:20261012T160000,20260928T160000',
    ]);
    expect(ev.recurrence).toEqual(['RRULE:FREQ=WEEKLY;BYDAY=MO']);
    expect(ev.skippedYmds).toEqual(['2026-09-28', '2026-10-12']);
    expect(ev.skippedActivityIds['2026-10-12']).toBe(
      await uuidFromParts([ICAL_UID_ID_PREFIX, FAM, 'u1', '2026-10-12'])
    );
    expect(ev.rule).toEqual({ unit: 'week', interval: 1, weekdays: [1], end: { kind: 'never' } });
  });

  it('an EXDATE that is not a real occurrence is dropped and counted', async () => {
    const ev = await readOne([
      'DTSTART;TZID=America/New_York:20260907T160000',
      'RRULE:FREQ=WEEKLY;BYDAY=MO',
      'EXDATE;TZID=America/New_York:20260909T160000',
      'EXDATE:garbage',
    ]);
    expect(ev.skippedYmds).toEqual([]);
    expect(ev.droppedExceptions).toBe(2);
  });

  it('an EXDATE on a one-time event is dropped and counted', async () => {
    const ev = await readOne(['DTSTART:20261015T140000Z', 'EXDATE:20261015T140000Z']);
    expect(ev.droppedExceptions).toBe(1);
    expect(ev.recurrence).toBeUndefined();
  });

  it('RDATE and EXRULE leave a bare marker so parseRecurrence refuses them', async () => {
    const rdate = await readOne([
      'DTSTART:20261015T140000Z',
      'RRULE:FREQ=DAILY',
      'RDATE:20261101T140000Z',
    ]);
    expect(rdate.problem).toBe('unsupported-repeat');
    expect(rdate.repeatRefusal).toBe('extra-date-lines');
    expect(rdate.recurrence).toEqual(['RRULE:FREQ=DAILY', 'RDATE:']);
    const exrule = await readOne([
      'DTSTART:20261015T140000Z',
      'RRULE:FREQ=DAILY',
      'EXRULE:FREQ=WEEKLY',
    ]);
    expect(exrule.repeatRefusal).toBe('extra-date-lines');
    const rdateOnly = await readOne(['DTSTART:20261015T140000Z', 'RDATE:20261101T140000Z']);
    expect(rdateOnly.problem).toBe('unsupported-repeat');
  });

  it('COUNT becomes an UNTIL on the last occurrence', async () => {
    const ev = await readOne([
      'DTSTART;TZID=America/New_York:20260706T090000',
      'RRULE:FREQ=DAILY;COUNT=5',
    ]);
    expect(ev.rule!.end).toEqual({ kind: 'onDate', date: '2026-07-10' });
    expect(ev.recurrence).toEqual(['RRULE:FREQ=DAILY;UNTIL=20260710']);
    // The planner re-parses the lines and must get the same rule.
    expect(parseRecurrence(ev.recurrence, ev.startYmd!)).toEqual({ ok: true, rule: ev.rule });
  });

  it('a UTC UNTIL becomes the home-zone date of the last occurrence (east of UTC)', async () => {
    // Weekly Monday 08:00 Tokyo = Sunday 23:00 UTC. The last occurrence is Mon 2026-11-30.
    const ev = await readOne(
      ['DTSTART;TZID=Asia/Tokyo:20261102T080000', 'RRULE:FREQ=WEEKLY;UNTIL=20261129T230000Z'],
      'Asia/Tokyo'
    );
    expect(ev.rule!.end).toEqual({ kind: 'onDate', date: '2026-11-30' });
    // Read literally, the UTC date would have dropped that last Monday.
    const literal = parseRecurrence(['RRULE:FREQ=WEEKLY;UNTIL=20261129T230000Z'], '2026-11-02');
    expect(literal.ok && literal.rule.end).toEqual({ kind: 'onDate', date: '2026-11-29' });
  });

  it('an UNTIL instant before the start time on that day ends the series the day before', async () => {
    const ev = await readOne(
      ['DTSTART;TZID=Asia/Tokyo:20261102T080000', 'RRULE:FREQ=DAILY;UNTIL=20261129T220000Z'],
      'Asia/Tokyo'
    );
    // 22:00Z is 07:00 on the 30th in Tokyo, before the 08:00 occurrence.
    expect(ev.rule!.end).toEqual({ kind: 'onDate', date: '2026-11-29' });
  });

  it('a TZID-local UNTIL is read in the start zone; a DATE UNTIL is kept', async () => {
    const local = await readOne([
      'DTSTART;TZID=America/New_York:20260907T160000',
      'RRULE:FREQ=WEEKLY;UNTIL=20261012T160000',
    ]);
    expect(local.rule!.end).toEqual({ kind: 'onDate', date: '2026-10-12' });
    const date = await readOne(['DTSTART;VALUE=DATE:20260907', 'RRULE:FREQ=WEEKLY;UNTIL=20261012']);
    expect(date.rule!.end).toEqual({ kind: 'onDate', date: '2026-10-12' });
  });

  it.each([
    ['west of UTC (Los Angeles), midnight UTC', 'America/Los_Angeles', '20250105T000000Z'],
    ['east of UTC (Singapore), end of day UTC', 'Asia/Singapore', '20250105T235959Z'],
  ])(
    'an all-day series reads a date-time UNTIL as its literal date: %s',
    async (_label, zone, until) => {
      const ev = await readOne(
        ['DTSTART;VALUE=DATE:20250101', `RRULE:FREQ=DAILY;UNTIL=${until}`],
        zone
      );
      expect(ev.rule!.end).toEqual({ kind: 'onDate', date: '2025-01-05' });
    }
  );

  it.each([
    ['Los Angeles', 'America/Los_Angeles'],
    ['Singapore', 'Asia/Singapore'],
  ])(
    'an all-day series reads date-time EXDATE and RECURRENCE-ID literally (%s)',
    async (_l, zone) => {
      const [ev] = await readText(
        calendar([
          ...vevent([
            'DTSTART;VALUE=DATE:20250101',
            'RRULE:FREQ=DAILY;COUNT=10',
            'EXDATE:20250105T000000Z',
            'EXDATE:20250106T235959Z',
          ]),
          ...vevent([
            'RECURRENCE-ID:20250108T000000Z',
            'DTSTART;VALUE=DATE:20250109',
            'SUMMARY:moved',
          ]),
        ]),
        zone
      );
      expect(ev!.skippedYmds).toEqual(['2025-01-05', '2025-01-06']);
      expect(ev!.edits.map((e) => e.occurrenceYmd)).toEqual(['2025-01-08']);
      expect(ev!.droppedExceptions).toBe(0);
    }
  );

  describe('all-day series with Z values: the literal date first, then the home date', () => {
    const LA = 'America/Los_Angeles';
    const BERLIN = 'Europe/Berlin';

    it('Los Angeles: UNTIL at 00:00Z keeps the literal last day and adds none', async () => {
      const ev = await readOne(
        ['DTSTART;VALUE=DATE:20250101', 'RRULE:FREQ=DAILY;UNTIL=20250105T000000Z'],
        LA
      );
      expect(ev.rule!.end).toEqual({ kind: 'onDate', date: '2025-01-05' });
    });

    it('Singapore: UNTIL at 23:59:59Z does not add the next day', async () => {
      const ev = await readOne(
        ['DTSTART;VALUE=DATE:20250101', 'RRULE:FREQ=DAILY;UNTIL=20250105T235959Z'],
        'Asia/Singapore'
      );
      expect(ev.rule!.end).toEqual({ kind: 'onDate', date: '2025-01-05' });
    });

    it('Berlin: local-midnight UNTIL, EXDATE and RECURRENCE-ID name the Monday', async () => {
      // 23:00Z on a Sunday is 00:00 Monday in Berlin. The literal Sunday is no occurrence of
      // a Monday series, so the home reading wins.
      const [ev] = await readText(
        calendar([
          ...vevent([
            'DTSTART;VALUE=DATE:20250106',
            'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20250126T230000Z',
            'EXDATE:20250112T230000Z',
          ]),
          ...vevent([
            'RECURRENCE-ID:20250119T230000Z',
            'DTSTART;VALUE=DATE:20250121',
            'SUMMARY:moved',
          ]),
        ]),
        BERLIN
      );
      expect(ev!.rule!.end).toEqual({ kind: 'onDate', date: '2025-01-27' });
      expect(ev!.skippedYmds).toEqual(['2025-01-13']);
      expect(ev!.edits.map((e) => e.occurrenceYmd)).toEqual(['2025-01-20']);
      expect(ev!.droppedExceptions).toBe(0);
    });

    it('Los Angeles: EXDATE at 00:00Z skips the literal date, not the day before', async () => {
      const ev = await readOne(
        ['DTSTART;VALUE=DATE:20250101', 'RRULE:FREQ=DAILY;COUNT=10', 'EXDATE:20250105T000000Z'],
        LA
      );
      expect(ev.skippedYmds).toEqual(['2025-01-05']);
      expect(ev.droppedExceptions).toBe(0);
    });

    it('an EXDATE that neither reading makes an occurrence is still dropped and counted', async () => {
      // Sunday 12:00Z: the literal Sunday and the Berlin Sunday, neither a Monday.
      const ev = await readOne(
        ['DTSTART;VALUE=DATE:20250106', 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'EXDATE:20250112T120000Z'],
        BERLIN
      );
      expect(ev.skippedYmds).toEqual([]);
      expect(ev.droppedExceptions).toBe(1);
    });
  });

  it('a timed series still projects a UTC EXDATE into the home zone', async () => {
    // 01:00Z on the 6th is 17:00 on the 5th in Los Angeles: the 5th's occurrence.
    const ev = await readOne(
      [
        'DTSTART;TZID=America/Los_Angeles:20250101T170000',
        'RRULE:FREQ=DAILY;COUNT=10',
        'EXDATE:20250106T010000Z',
      ],
      'America/Los_Angeles'
    );
    expect(ev.skippedYmds).toEqual(['2025-01-05']);
  });

  it('a repeat whose start date differs between its zone and home is unsupported', async () => {
    // 19:00 Tuesday in New York is 01:00 Wednesday in Berlin.
    const ev = await readOne(
      ['DTSTART;TZID=America/New_York:20261208T190000', 'RRULE:FREQ=MONTHLY;BYDAY=2TU'],
      'Europe/Berlin'
    );
    expect(ev.problem).toBe('unsupported-repeat');
    expect(ev.repeatRefusal).toBe('zone-date-shift');
    // The same series read with a New York home is fine.
    const home = await readOne([
      'DTSTART;TZID=America/New_York:20261208T190000',
      'RRULE:FREQ=MONTHLY;BYDAY=2TU',
    ]);
    expect(home.rule).toMatchObject({ unit: 'month', monthlyAnchor: 'weekday' });
  });

  it('a yearly BYMONTH/BYMONTHDAY that restates the start is dropped (birthdays)', async () => {
    const ev = await readOne([
      'DTSTART;VALUE=DATE:20110915',
      'RRULE:FREQ=YEARLY;BYMONTHDAY=15;BYMONTH=9',
    ]);
    expect(ev.recurrence).toEqual(['RRULE:FREQ=YEARLY']);
    expect(ev.rule).toEqual({ unit: 'year', interval: 1, end: { kind: 'never' } });
    const monthOnly = await readOne(['DTSTART;VALUE=DATE:20110915', 'RRULE:FREQ=YEARLY;BYMONTH=9']);
    expect(monthOnly.rule?.unit).toBe('year');
  });

  it('a yearly BYMONTHDAY alone is NOT dropped (it means every month), and a mismatch is refused', async () => {
    const dayOnly = await readOne([
      'DTSTART;VALUE=DATE:20110915',
      'RRULE:FREQ=YEARLY;BYMONTHDAY=15',
    ]);
    expect(dayOnly.problem).toBe('unsupported-repeat');
    const other = await readOne([
      'DTSTART;VALUE=DATE:20110915',
      'RRULE:FREQ=YEARLY;BYMONTH=10;BYMONTHDAY=15',
    ]);
    expect(other.problem).toBe('unsupported-repeat');
    expect(other.repeatRefusal).toBe('unsupported-parts');
  });

  it('an RRULE beanies cannot express is unsupported-repeat with its refusal', async () => {
    const ev = await readOne(['DTSTART:20261015T140000Z', 'RRULE:FREQ=HOURLY']);
    expect(ev).toMatchObject({ problem: 'unsupported-repeat', repeatRefusal: 'unsupported-freq' });
    expect(ev.rule).toBeUndefined();
  });
});

describe('toImportEvents: edited occurrences (RECURRENCE-ID)', () => {
  const master = [
    'DTSTART;TZID=America/New_York:20260907T160000',
    'DTEND;TZID=America/New_York:20260907T170000',
    'RRULE:FREQ=WEEKLY;BYDAY=MO',
  ];

  it('attaches an edit to its master with its own times and id', async () => {
    const events = await readText(
      calendar([
        ...vevent([
          'RECURRENCE-ID;TZID=America/New_York:20260921T160000',
          'DTSTART;TZID=America/New_York:20260922T170000',
          'DTEND;TZID=America/New_York:20260922T180000',
          'SUMMARY:Moved to Tuesday',
        ]),
        ...vevent(master),
      ])
    );
    expect(events).toHaveLength(1);
    const [edit] = events[0]!.edits;
    expect(edit).toMatchObject({
      occurrenceYmd: '2026-09-21',
      startYmd: '2026-09-22',
      summary: 'Moved to Tuesday',
      uid: 'u1',
    });
    expect(edit!.activityId).toBe(
      await uuidFromParts([ICAL_UID_ID_PREFIX, FAM, 'u1', '2026-09-21'])
    );
    expect(edit!.id).toBe(edit!.activityId);
    expect(events[0]!.activityId).toBe(await uuidFromParts([ICAL_UID_ID_PREFIX, FAM, 'u1']));
  });

  it('a canceled RECURRENCE-ID becomes a skipped date', async () => {
    const [ev] = await readText(
      calendar([
        ...vevent(master),
        ...vevent([
          'RECURRENCE-ID;TZID=America/New_York:20260914T160000',
          'DTSTART;TZID=America/New_York:20260914T160000',
          'STATUS:CANCELLED',
        ]),
      ])
    );
    expect(ev!.skippedYmds).toEqual(['2026-09-14']);
    expect(ev!.edits).toEqual([]);
  });

  it('a RECURRENCE-ID that is not a real occurrence is dropped and counted', async () => {
    const [ev] = await readText(
      calendar([
        ...vevent(master),
        ...vevent([
          'RECURRENCE-ID;TZID=America/New_York:20260915T160000',
          'DTSTART;TZID=America/New_York:20260915T170000',
        ]),
      ])
    );
    expect(ev!.edits).toEqual([]);
    expect(ev!.droppedExceptions).toBe(1);
  });

  it('a skipped date wins over an edit of the same occurrence', async () => {
    const [ev] = await readText(
      calendar([
        ...vevent([...master, 'EXDATE;TZID=America/New_York:20260914T160000']),
        ...vevent([
          'RECURRENCE-ID;TZID=America/New_York:20260914T160000',
          'DTSTART;TZID=America/New_York:20260914T170000',
        ]),
      ])
    );
    expect(ev!.skippedYmds).toEqual(['2026-09-14']);
    expect(ev!.edits).toEqual([]);
    expect(ev!.droppedExceptions).toBe(1);
  });

  it('RANGE=THISANDFUTURE puts the series under unsupported repeat', async () => {
    const [ev] = await readText(
      calendar([
        ...vevent(master),
        ...vevent([
          'RECURRENCE-ID;RANGE=THISANDFUTURE;TZID=America/New_York:20260914T160000',
          'DTSTART;TZID=America/New_York:20260914T170000',
        ]),
      ])
    );
    expect(ev).toMatchObject({ problem: 'unsupported-repeat', repeatRefusal: 'this-and-future' });
    expect(ev!.edits).toEqual([]);
    expect(ev!.rule).toBeUndefined();
  });

  it('a RECURRENCE-ID with no master imports as a one-time event', async () => {
    const [ev] = await readText(
      calendar(
        vevent([
          'UID:lonely',
          'RECURRENCE-ID;TZID=America/New_York:20260914T160000',
          'DTSTART;TZID=America/New_York:20260915T170000',
        ])
      )
    );
    expect(ev).toMatchObject({ occurrenceYmd: '2026-09-14', startYmd: '2026-09-15' });
    expect(ev!.problem).toBeUndefined();
    expect(ev!.activityId).toBe(
      await uuidFromParts([ICAL_UID_ID_PREFIX, FAM, 'lonely', '2026-09-14'])
    );
  });

  it('an edit of a one-time event is dropped and counted', async () => {
    const [ev] = await readText(
      calendar([
        ...vevent(['DTSTART:20261015T140000Z']),
        ...vevent(['RECURRENCE-ID:20261015T140000Z', 'DTSTART:20261015T150000Z']),
      ])
    );
    expect(ev!.edits).toEqual([]);
    expect(ev!.droppedExceptions).toBe(1);
  });
});

describe('toImportEvents: ids', () => {
  it('masters hash prefix, family and UID; the family salts the id', async () => {
    const ev = await readOne(['UID:abc@example.org', 'DTSTART:20261015T140000Z']);
    expect(ev.activityId).toBe(await uuidFromParts(['ical-uid', FAM, 'abc@example.org']));
    expect(ev.id).toBe(ev.activityId);
    const parsed = parseIcs(calendar(vevent(['UID:abc@example.org', 'DTSTART:20261015T140000Z'])), {
      maxEvents: 10,
    });
    if (parsed.kind !== 'ok') throw new Error('parse');
    const [other] = await toImportEvents(parsed.events, { homeZone: NY, familyId: 'fam-2' });
    expect(other!.activityId).not.toBe(ev.activityId);
  });

  it('ids do not depend on the home zone or on the range', async () => {
    const a = await readOne(['UID:x', 'DTSTART:20200101T140000Z', 'RRULE:FREQ=WEEKLY'], NY);
    const b = await readOne(
      ['UID:x', 'DTSTART:20200101T140000Z', 'RRULE:FREQ=WEEKLY'],
      'Europe/London'
    );
    expect(a.activityId).toBe(b.activityId);
    const [ranged] = applyRange([a], '2026-01-01', NY);
    expect(ranged!.activityId).toBe(a.activityId);
  });

  it('a missing UID is derived from title, start and end: stable, and distinct per event', async () => {
    const one = calendar(vevent(['UID:', 'SUMMARY:Bake sale', 'DTSTART:20261015T140000Z']));
    const [a] = await readText(one.replace('UID:\r\n', ''));
    const [b] = await readText(one.replace('UID:\r\n', ''));
    expect(a!.uidDerived).toBe(true);
    expect(a!.uid).toMatch(/^beanies-derived-[0-9a-f]{32}$/);
    expect(a!.activityId).toBe(b!.activityId);
    const [c] = await readText(one.replace('UID:\r\n', '').replace('Bake sale', 'Book fair'));
    expect(c!.activityId).not.toBe(a!.activityId);
  });

  it('isOrganizer is always false (a file import never adopts)', async () => {
    expect((await readOne(['DTSTART:20261015T140000Z'])).isOrganizer).toBe(false);
  });
});

describe('toImportEvents: slicing', () => {
  it('calls onSlice between slices and still returns every event', async () => {
    const lines = Array.from({ length: 450 }, (_, i) =>
      vevent([`UID:e${i}`, 'DTSTART:20261015T140000Z'])
    ).flat();
    const parsed = parseIcs(calendar(lines), { maxEvents: 1000 });
    if (parsed.kind !== 'ok') throw new Error('parse');
    const onSlice = vi.fn();
    const events = await toImportEvents(parsed.events, { homeZone: NY, familyId: FAM, onSlice });
    expect(events).toHaveLength(450);
    expect(onSlice.mock.calls.length).toBeGreaterThanOrEqual(3);
  });
});

describe('applyRange', () => {
  it('a series that ended before the range start is out of range', async () => {
    const ev = await readOne([
      'DTSTART;TZID=America/New_York:20260706T090000',
      'RRULE:FREQ=DAILY;COUNT=5',
    ]);
    expect(applyRange([ev], '2026-08-01', NY)[0]!.outOfRange).toBe(true);
    expect(applyRange([ev], '2026-07-01', NY)[0]!.outOfRange).toBe(false);
  });

  it('a series begun years ago is re-anchored on its first occurrence in range, end moved too', async () => {
    const ev = await readOne([
      'DTSTART;VALUE=DATE:20110915',
      'DTEND;VALUE=DATE:20110917',
      'RRULE:FREQ=YEARLY;BYMONTHDAY=15;BYMONTH=9',
    ]);
    const [r] = applyRange([ev], '2025-12-03', NY);
    expect(r).toMatchObject({
      outOfRange: false,
      startYmd: '2026-09-15',
      start: { date: '2026-09-15' },
      end: { date: '2026-09-17' },
    });
    expect(parseRecurrence(r!.recurrence, r!.startYmd!)).toEqual({ ok: true, rule: r!.rule });
    // The input is not mutated, so another range can be applied to it.
    expect(ev.startYmd).toBe('2011-09-15');
  });

  it('a timed series keeps its wall clock across DST when re-anchored', async () => {
    const ev = await readOne([
      'DTSTART;TZID=America/New_York:20200106T160000',
      'DTEND;TZID=America/New_York:20200106T170000',
      'RRULE:FREQ=WEEKLY;BYDAY=MO',
    ]);
    const [summer] = applyRange([ev], '2026-07-01', NY);
    expect(summer!.startYmd).toBe('2026-07-06');
    expect(fields(summer!)).toMatchObject({
      date: '2026-07-06',
      startTime: '16:00',
      endTime: '17:00',
    });
  });

  it('the engine cap is unreadable times, never ended', async () => {
    const ev = await readOne(['DTSTART;VALUE=DATE:19500101', 'RRULE:FREQ=DAILY']);
    expect(ev.problem).toBeUndefined();
    const [r] = applyRange([ev], '2026-01-01', NY);
    expect(r).toMatchObject({ problem: 'unreadable-times', outOfRange: false });
  });

  it('a re-anchor that crosses a DST difference between zones is unsupported', async () => {
    // Monday 19:30 New York is 23:30 London in March (US already on summer time), but
    // 00:30 Tuesday London in December.
    const ev = await readOne(
      ['DTSTART;TZID=America/New_York:20260309T193000', 'RRULE:FREQ=WEEKLY;BYDAY=MO'],
      'Europe/London'
    );
    expect(ev.problem).toBeUndefined();
    const [r] = applyRange([ev], '2026-12-01', 'Europe/London');
    // Out of range: brought in as one-time it would land on its March start, months before
    // the range, and be counted in the "import as one-time" button.
    expect(r).toMatchObject({
      problem: 'unsupported-repeat',
      repeatRefusal: 'zone-date-shift',
      outOfRange: true,
    });
  });

  it('a "last Friday" series is never re-anchored onto a 4th Friday (the ordinal is derived)', async () => {
    // 2024-05-31 is the 5th, so last, Friday of May. The first occurrence on or after
    // 2025-12-01 is 2025-12-26, the 4th Friday of a four-Friday month: anchored there the
    // engine would read the series back as "4th Friday" and miss every five-Friday month.
    const ev = await readOne(['DTSTART;VALUE=DATE:20240531', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR']);
    expect(ev.rule).toMatchObject({ unit: 'month', monthlyAnchor: 'weekday' });
    const [moved] = applyRange([ev], '2025-12-01', NY);
    expect(moved).toMatchObject({
      problem: 'unsupported-repeat',
      repeatRefusal: 'reanchor-ordinal',
      outOfRange: true,
      startYmd: '2024-05-31',
    });
    expect(moved!.rule).toBeUndefined();
    // A range whose first occurrence is itself a 5th Friday (2026-05-29) re-anchors cleanly.
    const [kept] = applyRange([ev], '2026-05-01', NY);
    expect(kept).toMatchObject({ startYmd: '2026-05-29', outOfRange: false });
    expect(kept!.problem).toBeUndefined();
    expect(parseRecurrence(kept!.recurrence, kept!.startYmd!)).toEqual({
      ok: true,
      rule: kept!.rule,
    });
  });

  it('every other anchor-derived rule keeps its meaning when re-anchored', async () => {
    const cases: Array<[string[], string, string]> = [
      // 2nd Wednesday: every 2nd Wednesday falls on days 8-14, so the ordinal is stable.
      [['DTSTART;VALUE=DATE:20240110', 'RRULE:FREQ=MONTHLY;BYDAY=2WE'], '2025-12-01', '2025-12-10'],
      // Every other month on the 15th, begun in January: the phase stays on odd months.
      [
        ['DTSTART;VALUE=DATE:20240115', 'RRULE:FREQ=MONTHLY;INTERVAL=2'],
        '2025-12-01',
        '2026-01-15',
      ],
      // Every 2 weeks on a Monday: the new anchor is a real occurrence, so the phase holds.
      [
        ['DTSTART;VALUE=DATE:20240101', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO'],
        '2025-12-03',
        '2025-12-15',
      ],
      // Every 2 years on 10 March, begun 2021: odd years.
      [['DTSTART;VALUE=DATE:20210310', 'RRULE:FREQ=YEARLY;INTERVAL=2'], '2025-12-01', '2027-03-10'],
    ];
    for (const [props, rangeStart, first] of cases) {
      const ev = await readOne(props);
      const [r] = applyRange([ev], rangeStart, NY);
      expect(r!.problem, props.join(' ')).toBeUndefined();
      expect(r!.startYmd, props.join(' ')).toBe(first);
      expect(parseRecurrence(r!.recurrence, r!.startYmd!), props.join(' ')).toEqual({
        ok: true,
        rule: r!.rule,
      });
    }
  });

  it('skipped dates before the range are dropped; an edit stays when either date is in range', async () => {
    const [ev] = await readText(
      calendar([
        ...vevent([
          'DTSTART;TZID=America/New_York:20260907T160000',
          'RRULE:FREQ=WEEKLY;BYDAY=MO',
          'EXDATE;TZID=America/New_York:20260914T160000,20261019T160000',
        ]),
        // Original before the range, moved into it: kept.
        ...vevent([
          'RECURRENCE-ID;TZID=America/New_York:20260921T160000',
          'DTSTART;TZID=America/New_York:20261007T160000',
        ]),
        // Both dates before the range: dropped.
        ...vevent([
          'RECURRENCE-ID;TZID=America/New_York:20260928T160000',
          'DTSTART;TZID=America/New_York:20260929T160000',
        ]),
        // Original in range: kept.
        ...vevent([
          'RECURRENCE-ID;TZID=America/New_York:20261026T160000',
          'DTSTART;TZID=America/New_York:20261026T180000',
        ]),
      ])
    );
    const [r] = applyRange([ev!], '2026-10-05', NY);
    expect(r!.startYmd).toBe('2026-10-05');
    expect(r!.skippedYmds).toEqual(['2026-10-19']);
    expect(Object.keys(r!.skippedActivityIds)).toEqual(['2026-10-19']);
    expect(r!.edits.map((e) => e.occurrenceYmd)).toEqual(['2026-09-21', '2026-10-26']);
  });

  it('one-time and problem events are out of range by their start date', async () => {
    const events = await readText(
      calendar([
        ...vevent(['UID:old', 'DTSTART:20240101T100000Z']),
        ...vevent(['UID:new', 'DTSTART:20261201T100000Z']),
        ...vevent(['UID:oldrdate', 'DTSTART:20240101T100000Z', 'RDATE:20240201T100000Z']),
        ...vevent(['UID:nostart', 'SUMMARY:x']),
      ])
    );
    const ranged = applyRange(events, '2025-12-03', NY);
    expect(ranged.map((e) => [e.uid, e.outOfRange])).toEqual([
      ['old', true],
      ['new', false],
      ['oldrdate', true],
      ['nostart', false],
    ]);
  });
});

describe('exporter-shaped fixtures, end to end', () => {
  const read = async (name: string, homeZone: string) =>
    readText(repoFile(`${FIXTURES}/${name}`), homeZone);

  it('Google Calendar: weekly series with a skip and an edit, all-day trip, UTC event, COUNT', async () => {
    const events = await read('google-calendar.ics', NY);
    const byTitle = new Map(events.map((e) => [e.summary, e]));
    const chess = byTitle.get('Junior chess club')!;
    expect(chess.rule).toMatchObject({ unit: 'week', weekdays: [1] });
    expect(chess.skippedYmds).toEqual(['2026-10-12']);
    expect(chess.edits.map((e) => [e.occurrenceYmd, e.summary])).toEqual([
      ['2026-09-21', 'Junior chess club (late start)'],
    ]);
    expect(chess.location).toBe('Example Community Hall, Room 2');
    expect(chess.description).toBe(
      'Bring the blue folder.\nPick-up is at the side door, not the front.\n\nSee the club page & sign the form.'
    );
    expect(fields(byTitle.get('Trip to the lake cabin')!)).toEqual({
      date: '2026-11-20',
      isAllDay: true,
      endDate: '2026-11-22',
    });
    expect(fields(byTitle.get('Dentist checkup')!)).toMatchObject({ startTime: '10:00' });
    expect(byTitle.get('Swim camp')!.rule!.end).toEqual({ kind: 'onDate', date: '2026-07-10' });
    expect(events.every((e) => !e.zoneGuessed)).toBe(true);
  });

  it('Apple Calendar (Mac): UNTIL series with skips, yearly birthday, floating, canceled', async () => {
    const events = await read('apple-calendar.ics', 'Europe/London');
    const byTitle = new Map(events.map((e) => [e.summary, e]));
    const football = byTitle.get('Saturday football')!;
    expect(football.rule).toMatchObject({
      unit: 'week',
      end: { kind: 'onDate', date: '2026-06-27' },
    });
    expect(football.skippedYmds).toEqual(['2026-04-04', '2026-04-11']);
    expect(football.droppedExceptions).toBe(1);
    expect(byTitle.get("Uncle Bean's birthday")!.rule).toEqual({
      unit: 'year',
      interval: 1,
      end: { kind: 'never' },
    });
    const carol = byTitle.get('Carol concert')!;
    expect(fields(carol, 'Europe/London')).toMatchObject({ startTime: '18:30', endTime: '20:00' });
    expect(carol.description).toBe('Doors open at six.\nBring a torch.');
    expect(byTitle.get('Haircut')!.problem).toBe('canceled');
  });

  it('classic Outlook: Windows zones, birthday with BYMONTH/BYMONTHDAY, unknown zone, zone shift', async () => {
    const events = await read('outlook-classic.ics', 'Europe/Berlin');
    const byTitle = new Map(events.map((e) => [e.summary, e]));
    const evening = byTitle.get("Parents' evening")!;
    expect(evening.start!.timeZone).toBe('Europe/Berlin');
    expect(fields(evening, 'Europe/Berlin')).toMatchObject({
      startTime: '18:00',
      endTime: '19:00',
    });
    expect(evening.description).toBe("Parents' evening for year 4.");
    const birthday = byTitle.get("Sam Example's birthday")!;
    expect(birthday.rule).toEqual({ unit: 'year', interval: 1, end: { kind: 'never' } });
    expect(applyRange([birthday], '2025-12-03', 'Europe/Berlin')[0]!.startYmd).toBe('2026-09-15');
    expect(byTitle.get('Car service')!.zoneGuessed).toBe(true);
    expect(byTitle.get('PTA meeting')).toMatchObject({
      problem: 'unsupported-repeat',
      repeatRefusal: 'zone-date-shift',
    });
  });

  it('TimeTree-Exporter: weekly lesson, all-day event, DURATION', async () => {
    const events = await read('timetree-exporter.ics', 'Asia/Tokyo');
    const byTitle = new Map(events.map((e) => [e.summary, e]));
    expect(byTitle.get('Piano lesson')!.rule).toMatchObject({ unit: 'week', weekdays: [2] });
    expect(fields(byTitle.get('Sports day')!, 'Asia/Tokyo')).toEqual({
      date: '2026-11-23',
      isAllDay: true,
    });
    expect(fields(byTitle.get('Grocery run')!, 'Asia/Tokyo')).toMatchObject({
      startTime: '10:00',
      endTime: '10:45',
    });
    expect(events.every((e) => e.problem === undefined)).toBe(true);
  });
});

describe("masterOccurrences: the import's own expansion of one master", () => {
  function icsOf(props: string[]): IcsEvent {
    const parsed = parseIcs(calendar(vevent(props)), { maxEvents: 10 });
    if (parsed.kind !== 'ok') throw new Error(`parse failed: ${parsed.error.kind}`);
    return parsed.events[0]!;
  }
  const WEEKLY_NY = ['DTSTART;TZID=America/New_York:20270104T180000'];

  it("returns the rule's dates inside the range, inclusive both ends", () => {
    const ics = icsOf([...WEEKLY_NY, 'RRULE:FREQ=WEEKLY;BYDAY=MO']);
    expect(masterOccurrences(ics, NY, '2027-01-11', '2027-02-01')).toEqual([
      '2027-01-11',
      '2027-01-18',
      '2027-01-25',
      '2027-02-01',
    ]);
  });

  it('applies UNTIL as the import does: an instant before the start time ends the day before', () => {
    const allows = icsOf([...WEEKLY_NY, 'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270125T230000Z']);
    const stops = icsOf([...WEEKLY_NY, 'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270125T225900Z']);
    expect(masterOccurrences(allows, NY, '2027-01-01', '2027-12-31')!.at(-1)).toBe('2027-01-25');
    expect(masterOccurrences(stops, NY, '2027-01-01', '2027-12-31')!.at(-1)).toBe('2027-01-18');
  });

  it('applies COUNT, and ignores EXDATE', () => {
    const ics = icsOf([
      ...WEEKLY_NY,
      'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=3',
      'EXDATE;TZID=America/New_York:20270111T180000',
    ]);
    expect(masterOccurrences(ics, NY, '2026-12-01', '2027-12-31')).toEqual([
      '2027-01-04',
      '2027-01-11',
      '2027-01-18',
    ]);
  });

  it('agrees with the rule and start toImportEvents gives the same master', async () => {
    const props = [
      'DTSTART;VALUE=DATE:20270314',
      'RRULE:FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=14;UNTIL=20300314T000000Z',
    ];
    const ev = await readOne(props, 'Europe/Berlin');
    expect(ev.rule).toBeDefined();
    expect(masterOccurrences(icsOf(props), 'Europe/Berlin', '2026-01-01', '2031-01-01')).toEqual(
      occurrencesInRange(ev.rule!, ev.startYmd!, '2026-01-01', '2031-01-01')
    );
  });

  it.each([
    ['a one-time event', ['DTSTART:20270104T180000Z']],
    ['a rule the import refuses', [...WEEKLY_NY, 'RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=1']],
    ['two rules', [...WEEKLY_NY, 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'RRULE:FREQ=WEEKLY;BYDAY=TU']],
    ['an RDATE', [...WEEKLY_NY, 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'RDATE:20270106']],
    [
      'a start whose own date differs from its home date',
      ['DTSTART;TZID=Asia/Tokyo:20270105T080000', 'RRULE:FREQ=WEEKLY;BYDAY=TU'],
    ],
    ['a canceled master', [...WEEKLY_NY, 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'STATUS:CANCELLED']],
    [
      'an edited occurrence',
      [...WEEKLY_NY, 'RRULE:FREQ=WEEKLY;BYDAY=MO', 'RECURRENCE-ID:20270111'],
    ],
    ['no start', ['RRULE:FREQ=WEEKLY;BYDAY=MO']],
  ])('is null for %s', (_label, props) => {
    expect(masterOccurrences(icsOf(props), NY, '2026-12-01', '2027-12-31')).toBeNull();
  });
});
