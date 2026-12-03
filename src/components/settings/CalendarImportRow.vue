<script setup lang="ts">
/**
 * One event in an import review list: the Google one-time import (#94) and the calendar
 * file import (plan 2026-12-03) both render this row.
 *
 * Built for hundreds of itself. The first mockup put the outcome EXPLANATION on every
 * row ("Your edits here will update this event in Google. No second copy."), which
 * at 200 rows is 200 copies of one sentence and is why the row measured 130px. The
 * explanation now lives once in the modal's legend and the row keeps only the chip,
 * which still states the outcome per event as the tracker requires. Measured 42px.
 *
 * The trailing chip is the CALLER's (`#chip` slot): the Google import maps its outcome
 * to a chip, the file import puts a category chip there that opens the picker. The row
 * knows nothing about either. `dateLabel` is for a list grouped by month, where a row
 * has to carry its own date; the Google list groups by day and passes none.
 *
 * Deliberately NOT built on `travel/ExtractedSegmentRow`: that is a two-line
 * display card with no selection, a different chip and a different ground. Forcing
 * both through one component would mean six optional props serving two surfaces
 * with no shared future, and would restyle the travel modal for this feature's
 * benefit.
 */
import { computed } from 'vue';
import { useTranslation } from '@/composables/useTranslation';
import { useLocationOneLine } from '@/composables/useLocationOneLine';
import { useRecurrenceLabel } from '@/composables/useRecurrenceLabel';
import TickButton from '@/components/ui/TickButton.vue';
import { REVIEW_CHIP_TONES } from '@/constants/reviewChipTones';
import type { CreateFamilyActivityInput } from '@/types/models';

/** The activity fields a review row shows. */
export type ImportRowDraft = Pick<
  CreateFamilyActivityInput,
  'title' | 'date' | 'isAllDay' | 'startTime' | 'location' | 'rule'
>;

const props = withDefaults(
  defineProps<{
    draft: ImportRowDraft;
    selected: boolean;
    /** Not offered (already here, or cannot be imported): the tick is inert, the ink fainter. */
    disabled?: boolean;
    /** The row's own date, for a list whose headers are months rather than days. */
    dateLabel?: string;
    /** Title on its own line, with the date, repeat chip and trailing chip wrapping below. */
    stacked?: boolean;
  }>(),
  { disabled: false, dateLabel: '', stacked: false }
);

const emit = defineEmits<{ toggle: [] }>();

const { t } = useTranslation();
const { locationOneLine } = useLocationOneLine();
// The app's ONE recurrence summariser. The planner deliberately ships no string
// of its own: a local one would be a fourth formatter and, living in a `.ts`
// file, would have shipped hardcoded English past the template i18n lint.
const { describe } = useRecurrenceLabel();

const repeats = computed(() => {
  const { rule, date } = props.draft;
  return rule ? describe(rule, date) : '';
});

/** Local `HH:mm` for a timed event, or the all-day label. */
const when = computed(() => {
  const d = props.draft;
  if (d.isAllDay) return t('calendarImport.allDay');
  return d.startTime ?? '';
});

const title = computed(() => props.draft.title || t('calendarImport.noTitle'));

/** The place on one line (no pin), or '' when the draft has none. */
const location = computed(() =>
  props.draft.location ? locationOneLine(props.draft.location, undefined, { pin: false }) : ''
);
</script>

<template>
  <!-- The row sits ON the drawer body, so it must be one step UP the elevation
       ladder from it. The drawer is `bg-white dark:bg-surface-raised`
       (BeanieFormModal), so a row painting those same tokens would be invisible
       against its own container. -->
  <li
    class="dark:bg-surface-overlay flex gap-3 rounded-[14px] bg-[#f8f9fa] px-3 py-2"
    :class="stacked ? 'items-start' : 'items-center'"
  >
    <TickButton :selected="selected" :disabled="disabled" :label="title" @toggle="emit('toggle')" />

    <!-- Stacked layout (the file import): the title gets a full line of its own and the
         date, repeat chip and trailing chip wrap beneath it. With a date AND a category
         chip beside the title there is no width left at 400px (the date drew over the
         title), and even the desktop modal cut "Swim camp" to "Swim ...". -->
    <div v-if="stacked" class="flex min-w-0 flex-1 flex-col gap-1">
      <span
        class="font-outfit min-w-0 truncate text-base font-semibold"
        :class="
          disabled ? 'text-secondary-400 dark:text-ink-faint' : 'text-secondary-500 dark:text-ink'
        "
        :title="title"
        >{{ title }}</span
      >
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span class="text-secondary-400 dark:text-ink-soft text-xs tabular-nums">
          <span v-if="dateLabel" data-testid="import-row-date">{{ dateLabel }}</span>
          {{ when }}
        </span>
        <span
          v-if="repeats"
          class="font-outfit rounded-full px-2.5 py-0.5 text-xs font-semibold"
          :class="REVIEW_CHIP_TONES.accent"
        >
          <span aria-hidden="true">↻</span> {{ repeats }}
        </span>
        <!-- The place, so a search that matched on it shows why. `max-w-full` + `min-w-0`
             let it truncate inside the wrapping line instead of widening the row. -->
        <span
          v-if="location"
          data-testid="import-row-location"
          class="text-secondary-400 dark:text-ink-faint max-w-full min-w-0 truncate text-xs"
          :title="location"
          >{{ location }}</span
        >
        <slot name="chip" />
      </div>
    </div>

    <template v-else>
      <!-- `items-start` in the column layout, or the chip and the location stretch
           to the full row width instead of hugging their text. -->
      <div
        class="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2"
      >
        <!-- ⚠️ An already-imported row is de-emphasised with a FAINTER INK, never an
             opacity modifier: `opacity-50` composites the ink against the row ground
             and drops dark-mode body text to roughly 1.2:1 (the CIG's fourth trap).

             `flex-auto`, NOT `flex-1`. `flex-1` is `flex: 1 1 0%`, which starts the
             title at ZERO width and grows it only from leftover space, so a long
             location next to it truncates the title to a couple of characters.
             `flex-auto` keeps a content-sized basis. The location below is the exact
             opposite (`flex-1`, a ZERO basis) so it can only ever occupy LEFTOVER
             space — see its own comment. -->
        <span
          class="font-outfit min-w-0 flex-auto truncate text-base font-semibold"
          :class="
            disabled ? 'text-secondary-400 dark:text-ink-faint' : 'text-secondary-500 dark:text-ink'
          "
          :title="title"
          >{{ title }}</span
        >
        <span
          v-if="repeats"
          class="font-outfit shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
          :class="REVIEW_CHIP_TONES.accent"
        >
          <!-- `whitespace-nowrap`: on the stacked phone layout "every 2 weeks on thu"
               wrapped to two lines and turned a 40px row into a 100px one, exactly
               where density matters most. -->
          <span aria-hidden="true">↻</span> {{ repeats }}
        </span>
        <!-- ⚠️ Shown only when there is NO repeat chip, and gated on `sm:` rather than
             `lg:`. Both corrections come from measuring the real thing: this sits in a
             fixed-width DRAWER (464px on a 1280px screen), so a viewport breakpoint
             answers the wrong question, and a row carrying "every 2 weeks on thu"
             simply has no room left for a place name. Sharing the line three ways
             produced either a two-character title or a one-character location — a
             stray "k" beside the time. At 40px density the place is supplementary;
             the repeat pattern is what the import decision turns on, so the chip
             wins and the location steps aside. The full title stays available in the
             title attribute's tooltip either way. -->
        <span
          v-if="location && !repeats"
          class="text-secondary-400 dark:text-ink-faint hidden max-w-[8rem] min-w-0 shrink-[6] truncate text-xs sm:inline"
          >{{ location }}</span
        >
      </div>

      <span
        class="text-secondary-400 dark:text-ink-soft flex shrink-0 flex-col items-end text-xs tabular-nums sm:flex-row sm:gap-1.5"
      >
        <span v-if="dateLabel" data-testid="import-row-date">{{ dateLabel }}</span>
        <span>{{ when }}</span>
      </span>
      <slot name="chip" />
    </template>
  </li>
</template>
