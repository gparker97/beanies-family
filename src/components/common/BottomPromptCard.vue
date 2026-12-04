<script setup lang="ts">
/**
 * Bottom-corner prompt card shared by InstallPrompt and StoreReviewCard: brand
 * image, title, body, a primary and a secondary action, and a close glyph.
 * Visibility is prop-driven; the owner decides when to show it.
 */
import { useTranslation } from '@/composables/useTranslation';

defineProps<{
  open: boolean;
  imageSrc: string;
  title: string;
  body: string;
  primaryLabel: string;
  secondaryLabel: string;
}>();

defineEmits<{ primary: []; secondary: []; close: [] }>();

const { t } = useTranslation();
</script>

<template>
  <Transition
    enter-active-class="transition-all duration-300 ease-out"
    enter-from-class="translate-y-full opacity-0"
    enter-to-class="translate-y-0 opacity-100"
    leave-active-class="transition-all duration-200 ease-in"
    leave-from-class="translate-y-0 opacity-100"
    leave-to-class="translate-y-full opacity-0"
  >
    <div
      v-if="open"
      class="dark:border-line dark:bg-surface-raised w-[calc(100vw-2rem)] max-w-md rounded-xl border border-gray-200 bg-white p-4 shadow-lg md:w-auto"
      role="alert"
    >
      <div class="flex items-start gap-3">
        <img :src="imageSrc" alt="" class="h-10 w-10 flex-shrink-0" />
        <div class="min-w-0 flex-1">
          <p class="dark:text-ink font-semibold text-gray-900">
            {{ title }}
          </p>
          <p class="dark:text-ink-soft mt-0.5 text-sm text-gray-500">
            {{ body }}
          </p>
          <div class="mt-3 flex gap-2">
            <button
              class="bg-primary-500 hover:bg-primary-600 rounded-lg px-4 py-1.5 text-sm font-medium text-white transition-colors"
              @click="$emit('primary')"
            >
              {{ primaryLabel }}
            </button>
            <button
              class="dark:text-ink-soft dark:hover:text-ink rounded-lg px-3 py-1.5 text-sm text-gray-500 transition-colors hover:text-gray-700"
              @click="$emit('secondary')"
            >
              {{ secondaryLabel }}
            </button>
          </div>
        </div>
        <button
          class="dark:text-ink-faint dark:hover:text-ink-soft flex-shrink-0 text-gray-400 transition-colors hover:text-gray-600"
          :aria-label="t('action.close')"
          @click="$emit('close')"
        >
          &#x2715;
        </button>
      </div>
    </div>
  </Transition>
</template>
