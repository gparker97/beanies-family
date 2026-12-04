import type { CalendarClient, EventOccurrence } from '../CalendarClient';
import { deterministicEventId } from '../providers/google/deterministicEventId';

/**
 * Full `CalendarClient` stub with harmless no-op defaults; override any method per
 * test. Keeps the interface in ONE place so adding a client method doesn't re-break
 * every inline `const x: CalendarClient = {…}` literal across the test suite.
 *
 * `createEvent` returns the Google-derived id (`deterministicEventId(activityId)`) by
 * default, so stub-driven tests still record the ids they always did.
 */
export function makeCalendarClientStub(overrides: Partial<CalendarClient> = {}): CalendarClient {
  return {
    invalidateConnection() {},
    hasPermanentAuthFailure() {
      return false;
    },
    async createEvent(_connectionId, _calendarId, activityId) {
      return deterministicEventId(activityId);
    },
    async updateEvent() {},
    async deleteEvent() {},
    async eventExists() {
      return true;
    },
    async listOccurrences(): Promise<EventOccurrence[]> {
      return [];
    },
    async updateOccurrence() {},
    async cancelOccurrence() {},
    async restoreOccurrence() {},
    async listCalendars() {
      return [{ id: 'primary', summary: 'Primary', primary: true }];
    },
    async listEventTimes() {
      return [];
    },
    async listEventsForImport() {
      return { events: [], truncated: false };
    },
    async listEventsForView() {
      return { events: [], truncated: false };
    },
    ...overrides,
  };
}
