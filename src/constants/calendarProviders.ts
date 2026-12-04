/**
 * The calendar providers a family can connect (Settings, Calendars). One row each in the
 * "Add a calendar" chooser, and the source of the small mark drawn on every connected row.
 * A new provider is one more entry here; `nameKey` and `descKey` are translation keys, never
 * literal text. Google is the only provider today.
 */
import type { UIStringKey } from '@/services/translation/uiStrings';
import type { CalendarProvider } from '@/types/models';

export interface CalendarProviderOption {
  /** Equals a registered provider module's id (`services/calendar/providers/registry.ts`);
   *  a test pins the two lists together. */
  id: CalendarProvider;
  nameKey: UIStringKey;
  descKey: UIStringKey;
  /** The glyph drawn in the provider mark (a brand letter, not translated). */
  mark: string;
}

export const CALENDAR_PROVIDERS: readonly CalendarProviderOption[] = [
  {
    id: 'google',
    nameKey: 'calendars.provider.google.name',
    descKey: 'calendars.provider.google.desc',
    mark: 'G',
  },
];

/** The mark for a provider id (the connection rows read this). */
export function providerMark(id: CalendarProvider): string {
  return CALENDAR_PROVIDERS.find((p) => p.id === id)?.mark ?? '';
}
