<script setup lang="ts">
/**
 * One repeating series in the planner's Inactive Activities list: a single row for the
 * series, opening to the dates that were skipped. Tapping a date emits `open` with that
 * skipped occurrence's id, the same hand-off a plain inactive row makes, so restoring a
 * skipped date works exactly as it always has (the view modal's Restore).
 *
 * The dates are windowed (`useExpandableList` + `ShowMoreToggle`): an imported series can
 * carry hundreds of skipped dates and must not render them all at once.
 */
import { computed, ref } from 'vue';
import ShowMoreToggle from '@/components/ui/ShowMoreToggle.vue';
import { useExpandableList } from '@/composables/useExpandableList';
import { useTranslation } from '@/composables/useTranslation';
import { getActivityFallbackEmoji } from '@/constants/activityCategories';
import { fillTemplate } from '@/utils/fillTemplate';
import { formatDateFull } from '@/utils/date';
import { skippedDate } from '@/utils/groupInactiveBySeries';
import { INACTIVE_ROW_CLASS } from '@/components/planner/inactiveRowClass';
import type { FamilyActivity } from '@/types/models';

const props = defineProps<{
  lead: FamilyActivity;
  children: FamilyActivity[];
}>();

const emit = defineEmits<{ open: [activityId: string] }>();

const { t } = useTranslation();

const expanded = ref(false);
const { visible, canShowMore, canShowLess, showMore, showLess } = useExpandableList(
  () => props.children,
  { initial: 5, step: 20 }
);

const countLabel = computed(() =>
  fillTemplate(
    t(
      props.children.length === 1
        ? 'planner.inactive.skipped.one'
        : 'planner.inactive.skipped.other'
    ),
    { count: props.children.length }
  )
);
</script>

<template>
  <div data-testid="inactive-series">
    <button
      type="button"
      :class="INACTIVE_ROW_CLASS"
      :aria-expanded="expanded ? 'true' : 'false'"
      data-testid="inactive-series-toggle"
      @click="expanded = !expanded"
    >
      <span class="flex-shrink-0 text-base leading-none opacity-50" aria-hidden="true">
        {{ lead.icon ?? getActivityFallbackEmoji(lead.category) }}
      </span>
      <span
        class="font-outfit text-secondary-400 dark:text-ink-soft min-w-0 flex-1 truncate text-sm font-semibold"
      >
        {{ lead.title }}
      </span>
      <span class="text-secondary-400 dark:text-ink-faint flex-shrink-0 text-xs">
        {{ countLabel }}
      </span>
      <span class="text-secondary-400 dark:text-ink-faint flex-shrink-0 text-xs" aria-hidden="true">
        {{ expanded ? '&#x25B2;' : '&#x25BC;' }}
      </span>
    </button>

    <div v-if="expanded" class="mt-1.5 ml-4 space-y-1.5" data-testid="inactive-series-dates">
      <button
        v-for="child in visible"
        :key="child.id"
        type="button"
        :class="INACTIVE_ROW_CLASS"
        data-testid="inactive-series-date"
        @click="emit('open', child.id)"
      >
        <span class="text-secondary-400 dark:text-ink-soft min-w-0 flex-1 truncate text-sm">
          {{ formatDateFull(skippedDate(child)) }}
        </span>
        <span class="text-secondary-400 dark:text-ink-faint flex-shrink-0 text-xs">
          {{ t('planner.showInactive') }}
        </span>
      </button>
      <ShowMoreToggle
        :can-show-more="canShowMore"
        :can-show-less="canShowLess"
        :more-label="t('action.showMore')"
        @show-more="showMore"
        @show-less="showLess"
      />
    </div>
  </div>
</template>
