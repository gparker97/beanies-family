<script setup lang="ts">
/**
 * One calendar file import in Settings -> Calendars (plan 2026-12-03, section 7).
 *
 * Built on `CalendarCardShell` like the synced and view-only rows, so an import reads as
 * one more row in the same list. The closed row names the file and says how many events
 * it brought in, when, and by whom. An import is not a live connection, so its status
 * pill only says "Imported" (the shell requires one). The body explains what removing it
 * does, and the Remove action is offered to members who manage the pod only.
 *
 * A view: it emits `remove`; `CalendarsImportedGroup` runs the confirm and the removal.
 */
import { computed } from 'vue';
import BaseButton from '@/components/ui/BaseButton.vue';
import CalendarCardShell from '@/components/settings/CalendarCardShell.vue';
import { useTranslation } from '@/composables/useTranslation';
import type { CalendarFileImportSummary } from '@/composables/useCalendarFileImports';
import { fillTemplate } from '@/utils/fillTemplate';
import { uiLocale } from '@/utils/uiLocale';

const props = withDefaults(
  defineProps<{
    record: CalendarFileImportSummary;
    canManage: boolean;
    busy?: boolean;
  }>(),
  { busy: false }
);

const emit = defineEmits<{ remove: [] }>();
const open = defineModel<boolean>('open', { default: false });

const { t, currentLanguage } = useTranslation();

/** The file glyph in the row's mark (decorative; the account line says what it is). */
const FILE_MARK = '📄';

const accountLine = computed(() => {
  const { eventCount, importerName, importedAt } = props.record;
  // The local day of the import instant (`importedAt` is a UTC timestamp).
  const date = new Intl.DateTimeFormat(uiLocale(currentLanguage.value), {
    month: 'short',
    day: 'numeric',
  }).format(new Date(importedAt));
  const plural = eventCount === 1 ? 'one' : 'other';
  const key = importerName
    ? (`calendars.imported.account.${plural}` as const)
    : (`calendars.imported.accountNoName.${plural}` as const);
  return fillTemplate(t(key), { count: eventCount, date, name: importerName ?? '' });
});
</script>

<template>
  <CalendarCardShell
    v-model:open="open"
    :name="record.fileName || t('calendars.group.imported')"
    :account="accountLine"
    :mark="FILE_MARK"
    mark-tone="file"
    :status-label="t('calendars.imported.status')"
    :data-testid="`imported-file-${record.id}`"
  >
    <p class="text-secondary-400 dark:text-ink-soft text-xs leading-snug">
      {{ t('calendars.imported.body') }}
    </p>
    <template v-if="canManage" #actions>
      <BaseButton
        variant="outline"
        size="sm"
        :loading="busy"
        :disabled="busy"
        data-testid="imported-file-remove"
        @click="emit('remove')"
      >
        {{ t('calendars.imported.remove') }}
      </BaseButton>
    </template>
  </CalendarCardShell>
</template>
