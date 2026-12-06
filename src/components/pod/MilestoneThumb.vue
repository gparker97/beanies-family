<script setup lang="ts">
/**
 * Milestone thumbnail — the photo-or-emoji square shown next to a
 * milestone's title in lists, timelines, and any future cross-family
 * view.
 *
 * Behavior:
 *   - When the milestone has ≥1 photo, the root element is a button
 *     that emits `open-lightbox` on click (with `event.stopPropagation`
 *     so it doesn't fall through to a wrapping card click). Cursor is
 *     `zoom-in` and a subtle hover scale signals tap-to-enlarge.
 *   - With multiple photos, a small `+N` pip in the corner hints there
 *     are more inside the lightbox.
 *   - With no photos, the root is a plain `<div>` and clicks do
 *     nothing — the parent card's click still works normally.
 *
 * Styling fall-through: Vue's automatic class inheritance forwards
 * `class` to the root element, so callers can position the thumbnail
 * (e.g. `absolute top-1 left-...` + outline ring on the timeline)
 * without the component needing to know about layout context.
 */
import { computed, ref, watch } from 'vue';
import { useTranslation } from '@/composables/useTranslation';
import { useMilestonesStore } from '@/stores/milestonesStore';
import { usePhotoStore } from '@/stores/photoStore';
import { MILESTONE_CATEGORIES } from '@/constants/milestoneCategories';
import { logScrapbookImageFailed } from '@/utils/scrapbookImageFailed';
import type { Milestone } from '@/types/models';

const props = withDefaults(
  defineProps<{
    milestone: Milestone;
    /** 'sm' = 48px (default); 'md' = 56–64px responsive. */
    size?: 'sm' | 'md';
    /**
     * When true, the thumb renders as a static `<div>` regardless of
     * whether photos exist — no click handler, no zoom cursor, click
     * bubbles to a wrapping element. Used by the Family Scrapbook where
     * clicking anywhere on the card (including the thumb) should route
     * to the relevant view rather than open the lightbox in place.
     */
    disableLightbox?: boolean;
    /**
     * For a surface that stays open for weeks (the scrapbook, the wall timeline): read the URL
     * even when the photo is flagged unresolved, and log a failure (`scrapbook_image_failed`).
     * Off everywhere else, where an unresolved photo shows the emoji without a request.
     */
    ignoreUnresolved?: boolean;
  }>(),
  { size: 'sm', disableLightbox: false, ignoreUnresolved: false }
);

const emit = defineEmits<{
  /** Emitted only when the milestone actually has photos AND
   *  `disableLightbox` is false. */
  'open-lightbox': [];
}>();

const { t } = useTranslation();
const milestonesStore = useMilestonesStore();
const photoStore = usePhotoStore();

const photoCount = computed(() => props.milestone.photoIds?.length ?? 0);
const hasPhotos = computed(() => photoCount.value > 0);
const isInteractive = computed(() => hasPhotos.value && !props.disableLightbox);

const photoId = computed(() => photoStore.coverPhotoId(props.milestone.photoIds));

const photoUrl = computed(() => {
  const id = photoId.value;
  if (!id) return null;
  return photoStore.getPublicUrl(id, 'thumb', { ignoreUnresolved: props.ignoreUnresolved });
});

// A failed <img> drops to the emoji for this URL (the `MealThumb` pattern). Nothing marks the
// photo unresolved here; only an opted-in surface logs the failure.
const imgFailed = ref(false);
watch(photoUrl, () => {
  imgFailed.value = false;
});

function onImgError(): void {
  if (imgFailed.value) return;
  imgFailed.value = true;
  const id = photoId.value;
  if (!props.ignoreUnresolved || !id) return;
  // eslint-disable-next-line security/detect-object-injection -- id is a UUID from the doc
  logScrapbookImageFailed(id, photoStore.photos[id]?.driveFileId);
}

const emoji = computed(() => {
  const safe = milestonesStore.safeCategoryFor(props.milestone);
  const cat = MILESTONE_CATEGORIES.find((c) => c.id === safe);
  return cat?.emoji ?? '\u{2728}';
});

// `sm` = 48px → 56px responsive (timeline rail).
// `md` = 56px → 64px responsive (per-bean card list).
const sizeClasses = computed(() =>
  props.size === 'md' ? 'h-14 w-14 sm:h-16 sm:w-16' : 'h-12 w-12 sm:h-14 sm:w-14'
);

function handleClick(e: MouseEvent): void {
  if (!isInteractive.value) return;
  e.stopPropagation();
  emit('open-lightbox');
}
</script>

<template>
  <!-- Root element keeps no position class so callers can pass any
       layout context (`absolute` on the timeline rail, normal flow in
       the bean tab) without colliding with the component's own
       positioning. The inner wrapper provides the positioning context
       the multi-photo badge needs. -->
  <component
    :is="isInteractive ? 'button' : 'div'"
    :type="isInteractive ? 'button' : undefined"
    :aria-label="isInteractive ? t('photos.viewer.open') : undefined"
    class="flex flex-shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-[0_3px_10px_rgba(44,62,80,0.12)]"
    :class="[
      sizeClasses,
      isInteractive ? 'cursor-zoom-in transition-transform hover:scale-105' : '',
    ]"
    @click="handleClick"
  >
    <span class="relative flex h-full w-full items-center justify-center">
      <img
        v-if="photoUrl && !imgFailed"
        :src="photoUrl"
        referrerpolicy="no-referrer"
        alt=""
        loading="lazy"
        class="absolute inset-0 h-full w-full object-cover"
        @error="onImgError"
      />
      <span
        v-else
        class="flex h-full w-full items-center justify-center text-2xl sm:text-3xl"
        aria-hidden="true"
        :style="{ background: 'var(--tint-orange-8)' }"
      >
        {{ emoji }}
      </span>
      <span
        v-if="photoCount > 1"
        class="font-outfit pointer-events-none absolute right-1 bottom-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-black/65 px-1.5 text-xs leading-none font-bold text-white"
        aria-hidden="true"
      >
        +{{ photoCount - 1 }}
      </span>
    </span>
  </component>
</template>
