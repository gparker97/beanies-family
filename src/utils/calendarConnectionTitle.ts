import { isAccountPrimary } from '@/utils/calendar/connectEligibility';
import type { UIStringKey } from '@/services/translation/uiStrings';
import type { CalendarConnection } from '@/types/models';

/**
 * A synced calendar's display name: the stored name, else the name the drawer resolved
 * from Google's list, else what can truthfully be said. "Primary calendar" ONLY for the
 * account's own primary calendar; any other calendar whose name cannot be read says so.
 * Shared by the card title and the import chooser, so the two never name it differently.
 */
export function calendarConnectionTitle(
  connection: CalendarConnection,
  resolvedName: string,
  t: (key: UIStringKey) => string
): string {
  const name = connection.destinationCalendarName || resolvedName;
  if (name) return name;
  return t(
    isAccountPrimary(connection)
      ? 'calendarSync.primaryCalendar'
      : 'calendarSync.calendarNameUnavailable'
  );
}
