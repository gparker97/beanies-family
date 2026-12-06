<script setup lang="ts">
/**
 * A document attachment as a tap target: the boarding-pass `DocumentTile` at a
 * fixed tile size, wrapped in a real button.
 *
 * Used where a picture would normally stand (the recipe hero, the medication
 * view hero) when an item's only attachments are documents, so a document-only
 * item stays reachable: tapping it opens the viewer on this file. It never
 * stretches to fill a hero; the host centres it in the slot.
 *
 * The button's accessible name comes from the tile ("PDF document: dosing.pdf").
 */
import { computed } from 'vue';
import DocumentTile from '@/components/media/DocumentTile.vue';
import { usePhotoStore } from '@/stores/photoStore';
import { documentLabel } from '@/utils/attachmentFilePolicy';
import type { UUID } from '@/types/models';

const props = defineProps<{ photoId: UUID }>();
const emit = defineEmits<{ open: [photoId: UUID] }>();

const store = usePhotoStore();
const record = computed(() => store.photos[props.photoId]);
</script>

<template>
  <button
    type="button"
    class="focus-visible:ring-primary-500 dark:focus-visible:ring-accent-lift block h-28 w-24 shrink-0 rounded-2xl transition-transform duration-200 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 active:scale-[0.98]"
    @click="emit('open', photoId)"
  >
    <DocumentTile :label="record ? documentLabel(record) : null" :file-name="record?.fileName" />
  </button>
</template>
