<script setup lang="ts">
/**
 * ContactText: text where phone numbers and email addresses are tappable (`tel:` / `mailto:`).
 * Plain anchors, so the OS opens the phone or mail app. Clicks stop propagating so a link
 * inside a clickable row/field does not also trigger the row. Nothing but the kind is logged.
 */
import { computed } from 'vue';
import { parseContactText, telHref, mailtoHref, type ContactSegment } from '@/utils/contactLinks';
import { logEvent } from '@/services/telemetry/logEvent';

const props = withDefaults(defineProps<{ text: string; kind?: 'phone' | 'email' | 'auto' }>(), {
  kind: 'auto',
});

const segments = computed<ContactSegment[]>(() => {
  if (props.kind === 'auto') return parseContactText(props.text);
  const href = props.kind === 'phone' ? telHref(props.text) : mailtoHref(props.text);
  // Not a bare number or address ("9123 4567 (mobile)"): link whatever is inside it instead.
  return href ? [{ kind: props.kind, text: props.text, href }] : parseContactText(props.text);
});

function onTap(kind: 'phone' | 'email'): void {
  logEvent({
    level: 'info',
    surface: 'contact-link',
    message: 'contact link tapped',
    context: { kind },
  });
}
</script>

<template>
  <template v-for="(seg, i) in segments" :key="i">
    <a
      v-if="seg.kind !== 'text'"
      :href="seg.href"
      class="text-primary-700 dark:text-accent-lift break-all underline"
      @click.stop="onTap(seg.kind as 'phone' | 'email')"
      >{{ seg.text }}</a><template v-else>{{ seg.text }}</template>
  </template>
</template>
