<script setup lang="ts">
/**
 * Boarding-pass-stub visual for a non-image attachment tile (a PDF, a Word
 * file, a spreadsheet...). Treatment A from
 * docs/mockups/travel-segment-attachments-2026-06-04.html: a Heritage Orange
 * to Terracotta ticket edge, a perforated tear line, and the short file type
 * ("PDF", "DOCX") in the footer.
 *
 * The file name is not drawn (it cannot fit legibly at tile size); it rides on
 * the tooltip and the accessible name, and the viewer's panel shows it in full.
 *
 * Presentational only: it fills its container (the wrapper, e.g.
 * PhotoThumbnail, owns the click / open affordance and the tile footprint).
 */
import { computed } from 'vue';
import { useTranslation } from '@/composables/useTranslation';
import { fillTemplate } from '@/utils/fillTemplate';

const props = defineProps<{
  /** The short type from `documentLabel()`; null or absent shows a translated generic label. */
  label?: string | null;
  fileName?: string;
}>();
const { t } = useTranslation();

const typeLabel = computed(() => props.label || t('photos.document.generic'));

// "DOCX document: plan.docx" with a type; plain "File: plan" without one ("File document" reads
// wrong).
const ariaLabel = computed(() => {
  const name = props.fileName;
  if (!props.label) {
    return name
      ? fillTemplate(t('photos.document.genericNamed'), { name })
      : t('photos.document.generic');
  }
  return name
    ? fillTemplate(t('photos.document.tileNamed'), { type: props.label, name })
    : fillTemplate(t('photos.document.tile'), { type: props.label });
});
</script>

<template>
  <div
    class="dark:bg-surface-overlay relative flex h-full w-full flex-col overflow-hidden rounded-2xl bg-white shadow-[var(--card-shadow)]"
    role="img"
    :aria-label="ariaLabel"
    :title="fileName || undefined"
  >
    <!-- Heritage Orange to Terracotta ticket edge -->
    <div class="from-primary-500 to-terracotta-400 h-1.5 w-full bg-gradient-to-r"></div>
    <!-- Document glyph -->
    <div class="flex flex-1 items-center justify-center text-2xl" aria-hidden="true">📄</div>
    <!-- Perforated tear line + file type footer -->
    <div
      class="flex min-w-0 items-center justify-center border-t border-dashed border-[var(--tint-slate-10)] px-1.5 py-0.5"
    >
      <span
        class="text-primary-700 dark:text-accent-lift font-outfit truncate text-xs leading-tight font-bold"
        >{{ typeLabel }}</span
      >
    </div>
  </div>
</template>
