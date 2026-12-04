import { describe, it, expect } from 'vitest';
import { eventDateTimeToMs } from '../eventDateTime';

/** Local-midnight ms for an all-day date assertion (matches parseLocalDate). */
function localMidnightMs(ymd: string): number {
  const [y, mo, d] = ymd.split('-').map(Number);
  return new Date(y!, mo! - 1, d!).getTime();
}

describe('eventDateTimeToMs (#34)', () => {
  it('maps a timed event from dateTime', () => {
    expect(
      eventDateTimeToMs({
        id: 'x',
        start: { dateTime: '2026-06-10T14:00:00Z' },
        end: { dateTime: '2026-06-10T15:00:00Z' },
      })
    ).toEqual({
      startMs: new Date('2026-06-10T14:00:00Z').getTime(),
      endMs: new Date('2026-06-10T15:00:00Z').getTime(),
    });
  });

  it('maps an all-day event to a local-midnight span (the end date is exclusive)', () => {
    expect(
      eventDateTimeToMs({ id: 'x', start: { date: '2026-06-10' }, end: { date: '2026-06-11' } })
    ).toEqual({
      startMs: localMidnightMs('2026-06-10'),
      endMs: localMidnightMs('2026-06-11'),
    });
  });

  it('returns null for a structurally-malformed event (neither shape)', () => {
    expect(eventDateTimeToMs({ id: 'x' })).toBeNull();
  });

  it('returns null when start and end disagree on the shape', () => {
    expect(
      eventDateTimeToMs({
        start: { date: '2026-06-10' },
        end: { dateTime: '2026-06-10T15:00:00Z' },
      })
    ).toBeNull();
  });
});
