<script setup lang="ts">
/**
 * Generic "pick one of these" modal — a small BaseModal with a vertical list of
 * icon-squircle choice buttons (label + optional description). Presentational
 * only: callers pass ALREADY-TRANSLATED strings and handle the chosen id. The
 * markup idiom mirrors RecurringEditScopeModal (a future candidate to migrate
 * onto this once it has a characterization test).
 *
 * A `disabled` option is listed but cannot be chosen (for example "this is done from the
 * iPhone app"): it renders as a plain row, not a button, with the same layout, no hover,
 * and never emits `select`. Its text uses `ink-soft` rather than an opacity modifier, so its
 * description stays readable in dark mode.
 */
import BaseModal from '@/components/ui/BaseModal.vue';
import BeanieIcon from '@/components/ui/BeanieIcon.vue';

export interface ChoiceOption {
  id: string;
  /** BeanieIcon name. Ignored when `mark` is given. */
  icon?: string;
  /** A short glyph drawn in the squircle instead of an icon (a provider mark such as "G"). */
  mark?: string;
  label: string;
  description?: string;
  /** Listed but not choosable: a non-interactive row that emits nothing. */
  disabled?: boolean;
}

defineProps<{
  open: boolean;
  title: string;
  options: ChoiceOption[];
}>();

const emit = defineEmits<{
  (e: 'select', id: string): void;
  (e: 'close'): void;
}>();

function pick(opt: ChoiceOption): void {
  if (opt.disabled) return;
  emit('select', opt.id);
}
</script>

<template>
  <BaseModal :open="open" :title="title" size="sm" layer="overlay" @close="emit('close')">
    <div class="flex flex-col gap-2">
      <!-- A disabled option is a plain row (not a button): no hover, no pointer, no focus stop.
           Its border is `line`, not `line-strong`, because it is not interactive. -->
      <component
        :is="opt.disabled ? 'div' : 'button'"
        v-for="opt in options"
        :key="opt.id"
        class="flex items-center gap-3.5 rounded-2xl border border-[var(--tint-slate-5)] px-4 py-3.5 text-left"
        :class="
          opt.disabled
            ? 'dark:border-line'
            : 'dark:border-line-strong cursor-pointer transition-colors hover:border-[#F15D22]/30 hover:bg-[rgba(241,93,34,0.04)] dark:hover:border-orange-500/30 dark:hover:bg-orange-900/10'
        "
        :data-disabled="opt.disabled ? 'true' : undefined"
        @click="pick(opt)"
      >
        <!-- Icon squircle -->
        <div
          class="dark:bg-surface-overlay flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--tint-slate-5)]"
        >
          <span
            v-if="opt.mark"
            class="font-outfit text-secondary-500 dark:text-ink-soft text-base font-bold"
            aria-hidden="true"
          >
            {{ opt.mark }}
          </span>
          <BeanieIcon
            v-else-if="opt.icon"
            :name="opt.icon"
            size="md"
            class="text-[var(--color-text)] opacity-50"
          />
        </div>

        <!-- Label + optional description -->
        <div>
          <p
            class="font-outfit text-sm font-semibold"
            :class="
              opt.disabled ? 'text-secondary-400 dark:text-ink-soft' : 'dark:text-ink text-gray-900'
            "
          >
            {{ opt.label }}
          </p>
          <p v-if="opt.description" class="text-secondary-400 dark:text-ink-soft text-xs">
            {{ opt.description }}
          </p>
        </div>
      </component>
      <!-- Optional closing line (for example an alternative path), below the choices. -->
      <slot name="footer" />
    </div>
  </BaseModal>
</template>
