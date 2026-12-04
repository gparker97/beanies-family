// An event's start/end to absolute ms (#34). Pure, no imports beyond the date parser, so
// every provider's reader and the pure view-only normalizer (`externalEvents.ts`) share
// ONE conversion rule. iCalendar semantics, not any one provider's.

import { parseLocalDate } from '@/utils/date';

/** The start/end shapes an event carries: `dateTime` for timed events, `date` for all-day. */
export interface EventSpanShape {
  /** Every event carries one; not read here. */
  id?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

/**
 * Map one event to an absolute-ms `[startMs, endMs)`. Timed events use the offset-bearing
 * `dateTime`; all-day events use the zoneless `date` (the end date is EXCLUSIVE, as
 * DTEND;VALUE=DATE) resolved to the local-midnight span. Returns `null` ONLY for a
 * structurally-malformed event (neither shape present); the caller decides how to report
 * it (never a silent drop).
 */
export function eventDateTimeToMs(item: EventSpanShape): { startMs: number; endMs: number } | null {
  const s = item.start;
  const e = item.end;
  if (s?.dateTime && e?.dateTime) {
    return { startMs: new Date(s.dateTime).getTime(), endMs: new Date(e.dateTime).getTime() };
  }
  if (s?.date && e?.date) {
    return { startMs: parseLocalDate(s.date).getTime(), endMs: parseLocalDate(e.date).getTime() };
  }
  return null;
}
