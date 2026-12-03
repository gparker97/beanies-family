<script setup lang="ts">
/**
 * The small squircle that says which kind of calendar a row is: a provider letter on a
 * neutral ground, or the file glyph in Heritage Orange for an import. Decorative (the row's
 * account line names the provider in words), so it is hidden from assistive tech.
 */
withDefaults(defineProps<{ mark: string; tone?: 'provider' | 'file' }>(), { tone: 'provider' });
</script>

<template>
  <span
    class="font-outfit grid h-8 w-8 shrink-0 place-items-center rounded-xl text-sm font-bold"
    :class="
      tone === 'file'
        ? 'text-primary-700 dark:text-accent-lift bg-[var(--tint-orange-15)]'
        : 'text-secondary-500 dark:text-ink-soft dark:bg-surface-hover bg-[var(--tint-slate-5)]'
    "
    aria-hidden="true"
    data-testid="calendar-provider-mark"
  >
    {{ mark }}
  </span>
</template>
