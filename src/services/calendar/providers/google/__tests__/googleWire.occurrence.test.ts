// Google instances → neutral occurrences (`googleWire`). The date-slice rule was
// `matchInstanceForDate` before #157; these cases are its cases, now asked of
// `occurrenceYmdOf` / `toEventOccurrences`, where the engine matches
// `occurrence.occurrenceYmd === override.occurrenceYmd`.
import { describe, it, expect } from 'vitest';
import { occurrenceYmdOf, toEventOccurrences } from '../googleWire';

/** The first occurrence on `ymd`, as the engine picks it. */
function firstOn(items: Parameters<typeof toEventOccurrences>[0], ymd: string) {
  return toEventOccurrences(items).find((o) => o.occurrenceYmd === ymd) ?? null;
}

describe('googleWire occurrence date (was matchInstanceForDate)', () => {
  it('matches a timed instance by the date slice of originalStartTime (offset-bearing, no tz math)', () => {
    const instances = [
      { id: 'a', originalStartTime: { dateTime: '2026-03-10T15:00:00+08:00' } },
      { id: 'b', originalStartTime: { dateTime: '2026-03-11T15:00:00+08:00' } },
      { id: 'c', originalStartTime: { dateTime: '2026-03-12T15:00:00+08:00' } },
    ];
    expect(firstOn(instances, '2026-03-11')?.id).toBe('b');
  });

  it('matches an all-day instance by originalStartTime.date', () => {
    expect(
      firstOn([{ id: 'x', originalStartTime: { date: '2026-03-11' } }], '2026-03-11')?.id
    ).toBe('x');
  });

  it('matches a MOVED instance by originalStartTime, ignoring its moved start', () => {
    // A rescheduled instance: start moved to the 14th, but originalStartTime stays the 11th.
    const instances = [
      {
        id: 'moved',
        originalStartTime: { dateTime: '2026-03-11T15:00:00+08:00' },
        start: { dateTime: '2026-03-14T15:00:00+08:00' },
      },
    ];
    expect(firstOn(instances, '2026-03-11')?.id).toBe('moved');
    expect(firstOn(instances, '2026-03-14')).toBeNull(); // matched by original, not moved
  });

  it('falls back to start when originalStartTime is absent (unmodified instance)', () => {
    expect(occurrenceYmdOf({ start: { dateTime: '2026-03-11T15:00:00+08:00' } })).toBe(
      '2026-03-11'
    );
  });

  it('handles a DST-boundary occurrence day by pure date string (no offset math)', () => {
    // US "spring forward" day: an offset shift on this date must not move the wall date.
    expect(occurrenceYmdOf({ originalStartTime: { dateTime: '2026-03-08T02:30:00-05:00' } })).toBe(
      '2026-03-08'
    );
  });

  it('still matches when a cancelled instance is present, and flags the cancelled one', () => {
    const occurrences = toEventOccurrences([
      {
        id: 'cancelled',
        status: 'cancelled',
        originalStartTime: { dateTime: '2026-03-04T15:00:00+08:00' },
      },
      { id: 'target', originalStartTime: { dateTime: '2026-03-11T15:00:00+08:00' } },
    ]);
    expect(occurrences.map((o) => [o.id, o.occurrenceYmd, o.cancelled])).toEqual([
      ['cancelled', '2026-03-04', true],
      ['target', '2026-03-11', false],
    ]);
  });

  it('returns no match when no instance is on the date', () => {
    expect(firstOn([{ id: 'a', originalStartTime: { date: '2026-03-04' } }], '2026-03-11')).toBe(
      null
    );
    expect(toEventOccurrences([])).toEqual([]);
  });

  it("keeps Google's order (no sort) and drops an instance with neither time", () => {
    const occurrences = toEventOccurrences([
      { id: 'later', originalStartTime: { date: '2026-03-18' } },
      { id: 'undated' },
      { id: 'empty', originalStartTime: {}, start: {} },
      { id: 'earlier', originalStartTime: { date: '2026-03-11' } },
    ]);
    expect(occurrences.map((o) => o.id)).toEqual(['later', 'earlier']);
  });

  it("carries the instance's CURRENT start and end, for the import's next-occurrence pick", () => {
    const [moved] = toEventOccurrences([
      {
        id: 'moved',
        status: 'confirmed',
        originalStartTime: { dateTime: '2026-03-11T15:00:00+08:00' },
        start: { dateTime: '2026-03-14T15:00:00+08:00', timeZone: 'Asia/Singapore' },
        end: { dateTime: '2026-03-14T16:00:00+08:00', timeZone: 'Asia/Singapore' },
      },
    ]);
    expect(moved).toEqual({
      id: 'moved',
      occurrenceYmd: '2026-03-11',
      cancelled: false,
      start: { dateTime: '2026-03-14T15:00:00+08:00', timeZone: 'Asia/Singapore' },
      end: { dateTime: '2026-03-14T16:00:00+08:00', timeZone: 'Asia/Singapore' },
    });
  });
});
