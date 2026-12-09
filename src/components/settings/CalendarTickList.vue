<script setup lang="ts">
/**
 * A card of calendars, one row each, with a tick to choose it. Extracted from the Google
 * import's calendar step (`CalendarImportModal.vue`) so the Apple Calendar import's chooser
 * (one list per account) draws the same rows; the markup and classes are unchanged.
 *
 * Presentational only: callers pass ALREADY-TRANSLATED labels and notes, own the selection,
 * and handle `toggle`. A disabled row cannot be ticked and its name uses a fainter ink,
 * never `opacity-*`.
 *
 * The optional colour dot is the calendar's OWN colour (data, the same in both modes), so it
 * is an inline background. Its ring keeps a pale colour visible on a dark card and a dark one
 * on white; it is decorative (`aria-hidden`), since the name carries the meaning.
 */
import TickButton from '@/components/ui/TickButton.vue';

export interface CalendarTickItem {
  id: string;
  label: string;
  /** One quiet line under the name: why it cannot be ticked, or why it starts unticked. */
  note?: string;
  disabled?: boolean;
  /** `#RRGGBB`, drawn as a small dot beside the tick. Omitted or null: no dot. */
  colorHex?: string | null;
}

const props = defineProps<{
  items: CalendarTickItem[];
  selected: ReadonlySet<string>;
}>();

const emit = defineEmits<{ toggle: [id: string] }>();
</script>

<template>
  <ul class="dark:bg-surface-raised rounded-3xl bg-white p-2 shadow-[var(--card-shadow)]">
    <li
      v-for="item in props.items"
      :key="item.id"
      class="border-secondary-50 dark:border-line flex items-center gap-3 border-b px-2 py-3 last:border-b-0"
    >
      <TickButton
        :selected="props.selected.has(item.id)"
        :disabled="item.disabled"
        :label="item.label"
        @toggle="emit('toggle', item.id)"
      />
      <span
        v-if="item.colorHex"
        class="ring-secondary-100 dark:ring-line h-3 w-3 shrink-0 rounded-full ring-1"
        :style="{ backgroundColor: item.colorHex }"
        aria-hidden="true"
        data-testid="calendar-tick-color"
      />
      <div class="min-w-0">
        <!-- A fainter ink, never `opacity-*`: an opacity modifier on text is
             the CIG's fourth dark-mode trap. -->
        <div
          class="font-outfit truncate text-base font-semibold"
          :class="
            item.disabled
              ? 'text-secondary-400 dark:text-ink-faint'
              : 'text-secondary-500 dark:text-ink'
          "
        >
          {{ item.label }}
        </div>
        <div v-if="item.note" class="text-secondary-400 dark:text-ink-faint text-xs">
          {{ item.note }}
        </div>
      </div>
    </li>
  </ul>
</template>
