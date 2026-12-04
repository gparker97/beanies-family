// The view-read guard (view-only calendars plan 2026-11-17, A3), shared by every
// provider since #157.
//
// A view grant can read EVERY calendar on the signed-in account; beanies only ever reads
// one the family added, through the account it was added from. Every provider's
// `listEventsForView` calls `assertViewedPair` FIRST, before any request, so no caller
// can read past it.

import { getAllViewedCalendars } from '@/services/automerge/repositories/calendarViewRepository';
import { CalendarApiError } from './CalendarClient';

/**
 * Refuse a view read unless (`credentialId`, `calendarId`) is a calendar the family added
 * (`viewedCalendars`). Any other pair, the in-memory pending credential included, throws a
 * `CalendarApiError` of kind `invalid`: a programming error, never a network state. The
 * message names neither id (a shared calendar's id is its owner's email address).
 */
export async function assertViewedPair(credentialId: string, calendarId: string): Promise<void> {
  const viewed = await getAllViewedCalendars();
  if (!viewed.some((c) => c.viewAccountId === credentialId && c.calendarId === calendarId)) {
    throw new CalendarApiError(
      'invalid',
      'view read refused: the calendar is not a viewed calendar of this account'
    );
  }
}
