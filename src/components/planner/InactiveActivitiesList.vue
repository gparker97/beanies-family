<script setup lang="ts">
/**
 * The planner's "Inactive Activities (N)" disclosure and its list (month view only; the
 * page decides where it shows). A view: `activities` is the already-filtered inactive set,
 * and a tap emits `open` with the id so the page opens the same view modal it always did.
 *
 * Skipped occurrences of a repeating series fold into one expandable row per series
 * (`groupInactiveBySeries`), so an imported series cannot flood the list. The rows are
 * windowed too (`useExpandableList` + `ShowMoreToggle`).
 */
import { computed, ref } from 'vue';
import InactiveSeriesRow from '@/components/planner/InactiveSeriesRow.vue';
import ShowMoreToggle from '@/components/ui/ShowMoreToggle.vue';
import { useExpandableList } from '@/composables/useExpandableList';
import { useTranslation } from '@/composables/useTranslation';
import { getActivityFallbackEmoji } from '@/constants/activityCategories';
import { groupInactiveBySeries, type InactiveListItem } from '@/utils/groupInactiveBySeries';
import { INACTIVE_ROW_CLASS } from '@/components/planner/inactiveRowClass';
import type { FamilyActivity } from '@/types/models';

const props = defineProps<{ activities: FamilyActivity[] }>();
const emit = defineEmits<{ open: [activityId: string] }>();

const { t } = useTranslation();

const showInactive = ref(false);
const items = computed<InactiveListItem[]>(() => groupInactiveBySeries(props.activities));
const { visible, canShowMore, canShowLess, showMore, showLess } = useExpandableList(items, {
  initial: 50,
  step: 50,
});
</script>

<template>
  <div v-if="activities.length > 0" class="mt-4" data-testid="inactive-activities">
    <button
      type="button"
      class="text-secondary-400 hover:text-secondary-500 dark:text-ink-faint dark:hover:text-ink-soft flex items-center gap-2 text-sm transition-colors"
      :aria-expanded="showInactive ? 'true' : 'false'"
      data-testid="inactive-activities-toggle"
      @click="showInactive = !showInactive"
    >
      <span class="text-xs opacity-50" aria-hidden="true">
        {{ showInactive ? '&#x25B2;' : '&#x25BC;' }}
      </span>
      <span class="font-semibold">
        {{ t('planner.inactiveActivities') }}
        ({{ activities.length }})
      </span>
    </button>

    <div v-if="showInactive" class="mt-3 space-y-1.5">
      <template v-for="item in visible" :key="item.key">
        <InactiveSeriesRow
          v-if="item.kind === 'series'"
          :lead="item.lead"
          :children="item.children"
          @open="emit('open', $event)"
        />
        <button
          v-else
          type="button"
          :class="INACTIVE_ROW_CLASS"
          data-testid="inactive-activity"
          @click="emit('open', item.activity.id)"
        >
          <span class="flex-shrink-0 text-base leading-none opacity-50" aria-hidden="true">
            {{ item.activity.icon ?? getActivityFallbackEmoji(item.activity.category) }}
          </span>
          <span
            class="font-outfit text-secondary-400 dark:text-ink-soft min-w-0 flex-1 truncate text-sm font-semibold"
          >
            {{ item.activity.title }}
          </span>
          <span class="text-secondary-400 dark:text-ink-faint flex-shrink-0 text-xs">
            {{ t('planner.showInactive') }}
          </span>
        </button>
      </template>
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
