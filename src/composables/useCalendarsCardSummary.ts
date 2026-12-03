/**
 * The Settings "Calendars" card's second line.
 *
 * Nothing connected and nothing imported reads the neutral invitation ("Connect a calendar
 * or import events"); otherwise it summarizes what exists, for example "2 connected, 1 import".
 * Connected counts synced connections plus view-only calendars. The Google stores are only
 * touched when their flags are on (flips take effect on reload), so a family with Google
 * switched off never instantiates them just to open Settings.
 */
import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import { isFlagEnabled } from '@/config/flags';
import { useTranslation } from '@/composables/useTranslation';
import { useCalendarSyncStore } from '@/stores/calendarSyncStore';
import { useCalendarViewStore } from '@/stores/calendarViewStore';
import { fillTemplate } from '@/utils/fillTemplate';

export function useCalendarsCardSummary(fileImportCount: MaybeRefOrGetter<number>) {
  const { t } = useTranslation();
  const googleOn = isFlagEnabled('googleCalendarSync');
  const syncStore = googleOn ? useCalendarSyncStore() : null;
  const viewStore = googleOn && isFlagEnabled('viewOnlyCalendars') ? useCalendarViewStore() : null;

  const description = computed(() => {
    const connected = (syncStore?.connections.length ?? 0) + (viewStore?.calendars.length ?? 0);
    const imports = toValue(fileImportCount);
    const parts: string[] = [];
    if (connected > 0) {
      parts.push(
        fillTemplate(
          t(
            connected === 1
              ? 'calendars.summary.connected.one'
              : 'calendars.summary.connected.other'
          ),
          { count: connected }
        )
      );
    }
    if (imports > 0) {
      parts.push(
        fillTemplate(
          t(imports === 1 ? 'calendars.summary.imports.one' : 'calendars.summary.imports.other'),
          { count: imports }
        )
      );
    }
    return parts.length > 0 ? parts.join(', ') : t('settings.card.calendarSyncDesc');
  });

  return { description };
}
