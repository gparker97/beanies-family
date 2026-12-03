import { describe, expect, it } from 'vitest';
import { repoFile } from '@/test/repoFile';
import {
  MAX_COMPONENT_DEPTH,
  MAX_VALUE_CHARS,
  parseIcs,
  scanIcs,
  unescapeText,
  type IcsParseResult,
} from '../parseIcs';

const FIXTURES = 'src/utils/calendar/ics/__tests__/fixtures';
const LIMIT = { maxEvents: 1000 };

/** Build a calendar from lines with the given line ending. */
function cal(lines: string[], eol = '\r\n'): string {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR'].join(eol) + eol;
}

function ok(result: IcsParseResult) {
  if (result.kind !== 'ok') throw new Error(`expected ok, got ${JSON.stringify(result)}`);
  return result;
}

describe('parseIcs: lines', () => {
  it('reads CRLF and LF files the same', () => {
    const body = [
      'BEGIN:VEVENT',
      'UID:a',
      'SUMMARY:Hello',
      'DTSTART:20260101T100000Z',
      'END:VEVENT',
    ];
    const crlf = ok(parseIcs(cal(body, '\r\n'), LIMIT));
    const lf = ok(parseIcs(cal(body, '\n'), LIMIT));
    expect(crlf.events).toEqual(lf.events);
    expect(lf.events[0]!.summary!.value).toBe('Hello');
  });

  it('reads a lone-CR file too', () => {
    const r = ok(parseIcs(cal(['BEGIN:VEVENT', 'UID:a', 'END:VEVENT'], '\r'), LIMIT));
    expect(r.events).toHaveLength(1);
  });

  it('strips a leading byte-order mark', () => {
    const r = ok(parseIcs('﻿' + cal(['BEGIN:VEVENT', 'UID:a', 'END:VEVENT']), LIMIT));
    expect(r.events[0]!.uid!.value).toBe('a');
  });

  it('unfolds continuation lines (space or tab, one character removed)', () => {
    const text = cal([
      'BEGIN:VEVENT',
      'UID:a',
      'SUMMARY:Long ti',
      ' tle here',
      '\twith a tab fold',
      'DESCRIPTION:keeps  ',
      '  two spaces',
      'END:VEVENT',
    ]);
    const ev = ok(parseIcs(text, LIMIT)).events[0]!;
    expect(ev.summary!.value).toBe('Long title herewith a tab fold');
    expect(ev.description!.value).toBe('keeps   two spaces');
  });

  it('skips blank lines and counts unsplittable ones', () => {
    const r = ok(
      parseIcs(
        cal(['', 'BEGIN:VEVENT', 'UID:a', 'garbage line with no colon', 'END:VEVENT']),
        LIMIT
      )
    );
    expect(r.events).toHaveLength(1);
    expect(r.skippedLines).toBe(1);
  });
});

describe('parseIcs: parameters and values', () => {
  it('honors quoted parameter values containing colons, semicolons and commas', () => {
    const text = cal([
      'BEGIN:VEVENT',
      'UID:a',
      'DTSTART;TZID="(UTC+01:00) Amsterdam, Berlin; Rome":20261201T090000',
      'END:VEVENT',
    ]);
    const ev = ok(parseIcs(text, LIMIT)).events[0]!;
    expect(ev.dtstart!.params.TZID).toBe('(UTC+01:00) Amsterdam, Berlin; Rome');
    expect(ev.dtstart!.value).toBe('20261201T090000');
  });

  it('upper-cases names and keeps several parameters', () => {
    const text = cal([
      'BEGIN:VEVENT',
      'uid:a',
      'dtstart;value=DATE;x-foo=bar:20260101',
      'END:VEVENT',
    ]);
    const ev = ok(parseIcs(text, LIMIT)).events[0]!;
    expect(ev.uid!.value).toBe('a');
    expect(ev.dtstart!.params).toEqual({ VALUE: 'DATE', 'X-FOO': 'bar' });
  });

  it('unescapes TEXT values only', () => {
    const text = cal([
      'BEGIN:VEVENT',
      'UID:a\\,b',
      'SUMMARY:Fish\\, chips \\; peas',
      'DESCRIPTION:Line one\\nLine two\\NLine three\\\\done',
      'LOCATION:Hall\\, Room 2',
      'END:VEVENT',
    ]);
    const ev = ok(parseIcs(text, LIMIT)).events[0]!;
    expect(ev.summary!.value).toBe('Fish, chips ; peas');
    expect(ev.description!.value).toBe('Line one\nLine two\nLine three\\done');
    expect(ev.location!.value).toBe('Hall, Room 2');
    expect(ev.uid!.value).toBe('a\\,b');
  });

  it('unescapeText leaves unknown escapes and a trailing backslash alone', () => {
    expect(unescapeText('a\\xb\\')).toBe('axb\\');
    expect(unescapeText('plain')).toBe('plain');
  });

  it('keeps every RRULE, EXDATE, RDATE and EXRULE line', () => {
    const text = cal([
      'BEGIN:VEVENT',
      'UID:a',
      'RRULE:FREQ=DAILY',
      'RRULE:FREQ=WEEKLY',
      'EXDATE:20260101T100000Z,20260102T100000Z',
      'EXDATE:20260103T100000Z',
      'RDATE:20260110T100000Z',
      'EXRULE:FREQ=MONTHLY',
      'END:VEVENT',
    ]);
    const ev = ok(parseIcs(text, LIMIT)).events[0]!;
    expect(ev.rrule.map((p) => p.value)).toEqual(['FREQ=DAILY', 'FREQ=WEEKLY']);
    expect(ev.exdate).toHaveLength(2);
    expect(ev.rdate).toHaveLength(1);
    expect(ev.exrule).toHaveLength(1);
  });

  it('keeps only allowlisted properties (no alarms, attendees, alt descriptions)', () => {
    const text = cal([
      'BEGIN:VEVENT',
      'UID:a',
      'ATTENDEE;CN=Someone:mailto:someone@example.org',
      'X-ALT-DESC;FMTTYPE=text/html:<html>secret</html>',
      'ATTACH:https://example.org/file',
      'BEGIN:VALARM',
      'DESCRIPTION:Alarm text',
      'TRIGGER:-PT15M',
      'END:VALARM',
      'END:VEVENT',
    ]);
    const ev = ok(parseIcs(text, LIMIT)).events[0]!;
    expect(ev.description).toBeUndefined();
    expect(JSON.stringify(ev)).not.toMatch(/someone|secret|Alarm text|example\.org/);
  });

  it('reads PRODID and METHOD from the calendar, not from components', () => {
    const r = ok(
      parseIcs(
        cal(['PRODID:-//Example//EN', 'METHOD:request', 'BEGIN:VEVENT', 'UID:a', 'END:VEVENT']),
        LIMIT
      )
    );
    expect(r.prodId).toBe('-//Example//EN');
    expect(r.method).toBe('REQUEST');
  });

  it('keeps the first of a repeated single-valued property', () => {
    const ev = ok(parseIcs(cal(['BEGIN:VEVENT', 'UID:a', 'UID:b', 'END:VEVENT']), LIMIT))
      .events[0]!;
    expect(ev.uid!.value).toBe('a');
  });

  it('caps a single huge value', () => {
    const big = 'x'.repeat(MAX_VALUE_CHARS + 5000);
    const ev = ok(
      parseIcs(cal(['BEGIN:VEVENT', 'UID:a', `DESCRIPTION:${big}`, 'END:VEVENT']), LIMIT)
    ).events[0]!;
    expect(ev.description!.value.length).toBe(MAX_VALUE_CHARS);
  });
});

describe('parseIcs: nesting and hostile files', () => {
  it('ignores VTIMEZONE, VTODO and nested sub-components', () => {
    const text = cal([
      'BEGIN:VTIMEZONE',
      'TZID:Example',
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'END:STANDARD',
      'END:VTIMEZONE',
      'BEGIN:VTODO',
      'UID:todo',
      'SUMMARY:Not an event',
      'END:VTODO',
      'BEGIN:VEVENT',
      'UID:a',
      'END:VEVENT',
    ]);
    const r = ok(parseIcs(text, LIMIT));
    expect(r.events.map((e) => e.uid!.value)).toEqual(['a']);
  });

  it('records the 1-based line a VEVENT began on', () => {
    const r = ok(parseIcs(cal(['BEGIN:VEVENT', 'UID:a', 'END:VEVENT']), LIMIT));
    expect(r.events[0]!.line).toBe(3);
  });

  it('refuses text that is not a calendar', () => {
    expect(parseIcs('<html><body>hi</body></html>', LIMIT)).toEqual({
      kind: 'error',
      error: { kind: 'not-calendar', line: 1 },
    });
    expect(parseIcs('', LIMIT)).toMatchObject({ kind: 'error', error: { kind: 'not-calendar' } });
  });

  it('stops at the event limit and reports too-large with a line number', () => {
    const events = Array.from({ length: 4 }, (_, i) => ['BEGIN:VEVENT', `UID:${i}`, 'END:VEVENT']);
    const r = parseIcs(cal(events.flat()), { maxEvents: 3 });
    expect(r).toEqual({ kind: 'error', error: { kind: 'too-large', line: 12 } });
  });

  it('refuses nesting deeper than the limit, without recursion', () => {
    const deep = Array.from({ length: MAX_COMPONENT_DEPTH + 5 }, (_, i) => `BEGIN:X${i}`);
    const r = parseIcs(cal(deep), LIMIT);
    expect(r).toMatchObject({ kind: 'error', error: { kind: 'too-deep' } });
  });

  it('refuses an END that does not close the open component', () => {
    const r = parseIcs(cal(['BEGIN:VEVENT', 'UID:a', 'END:VTODO']), LIMIT);
    expect(r).toEqual({ kind: 'error', error: { kind: 'unbalanced', line: 5 } });
  });

  it('an error never carries the line text', () => {
    const r = parseIcs(cal(['BEGIN:VEVENT', 'SUMMARY:Private words', 'END:VTODO']), LIMIT);
    expect(JSON.stringify(r)).not.toContain('Private');
    expect(Object.keys((r as { error: object }).error).sort()).toEqual(['kind', 'line']);
  });

  it('a cut-off file keeps completed events and flags itself incomplete', () => {
    const text = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:a',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:b',
    ].join('\r\n');
    const r = ok(parseIcs(text, LIMIT));
    expect(r.events.map((e) => e.uid!.value)).toEqual(['a']);
    expect(r.incomplete).toBe(true);
  });

  it('reads concatenated calendars', () => {
    const text =
      cal(['BEGIN:VEVENT', 'UID:a', 'END:VEVENT']) + cal(['BEGIN:VEVENT', 'UID:b', 'END:VEVENT']);
    expect(ok(parseIcs(text, LIMIT)).events).toHaveLength(2);
  });

  it('scanIcs yields events one by one and reports progress through the cursor', () => {
    const text = cal([
      'BEGIN:VEVENT',
      'UID:a',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:b',
      'END:VEVENT',
    ]);
    const cursor = { pos: 0, len: 0 };
    const scan = scanIcs(text, { maxEvents: 10, cursor });
    const first = scan.next();
    expect(first.done).toBe(false);
    // Measured on the line-ending-normalised text, so CRLF counts once.
    expect(cursor.len).toBe(text.replace(/\r\n/g, '\n').length);
    const firstPos = cursor.pos;
    expect(firstPos).toBeGreaterThan(0);
    scan.next();
    expect(cursor.pos).toBeGreaterThan(firstPos);
    expect(cursor.pos).toBeLessThanOrEqual(cursor.len);
    const end = scan.next();
    expect(end).toMatchObject({ done: true, value: { kind: 'ok', eventCount: 2 } });
  });
});

describe('parseIcs: exporter-shaped fixtures', () => {
  it.each([
    ['google-calendar.ics', 5, '-//Google Inc//Google Calendar 70.9054//EN'],
    ['apple-calendar.ics', 4, '-//Apple Inc.//macOS 15.1//EN'],
    ['outlook-classic.ics', 4, '-//Microsoft Corporation//Outlook 16.0 MIMEDIR//EN'],
    ['timetree-exporter.ics', 3, '-//TimeTree Exporter//example//EN'],
  ])('%s tokenizes cleanly', (name, count, prodId) => {
    const r = ok(parseIcs(repoFile(`${FIXTURES}/${name}`), LIMIT));
    expect(r.events).toHaveLength(count);
    expect(r.prodId).toBe(prodId);
    expect(r.incomplete).toBe(false);
    expect(r.skippedLines).toBe(0);
  });

  it('the Google fixture unfolds its folded description and drops the alarm text', () => {
    const r = ok(parseIcs(repoFile(`${FIXTURES}/google-calendar.ics`), LIMIT));
    const chess = r.events[0]!;
    expect(chess.description!.value).toContain('side door, not the front.');
    expect(chess.description!.value).toContain('the club page');
    expect(chess.description!.value).not.toContain('event reminder');
  });
});
