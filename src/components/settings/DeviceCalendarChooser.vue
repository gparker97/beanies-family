<script setup lang="ts">
/**
 * The Apple Calendar import's first step (plan 2026-12-09, #160, Approach section 6): a pure
 * view over `useDeviceCalendarAccess()`, shown in the import modal's choose phase.
 *
 *   checking     the pod spinner
 *   unavailable  the pointer sentence (web, Android, a native build without the plugin, an
 *                iPhone app running on a Mac); no action
 *   notAsked     one sentence + Continue, which shows the system prompt (never on open)
 *   granted      one tick list per account: ordinary calendars ticked, subscribed ones
 *                (holidays and the like) unticked with a note; Read Events, disabled with
 *                nothing ticked. No calendars at all: a plain empty state
 *   refused      the refused (or write-only) sentence + Open Settings
 *   error        the import's notice slab + Try again; never a spinner forever
 *
 * Emits `read` with the ticked calendars; the modal hands them to the store, which never
 * holds permission state. Exposes `recheck()` for the modal to call when the store's read
 * comes back `not-authorized` (permission withdrawn mid-session) or `stale` (the chosen
 * calendars have left the device).
 *
 * The ticks are this view's own state. The first list sets the defaults; a later list keeps
 * the person's choices for calendars still there. They survive a failed read (the modal
 * keeps this mounted while it reads).
 *
 * Paints no background of its own: it sits on the modal's surface; the tick lists are cards
 * (`CalendarTickList`) and the error slab is the import's shared `IMPORT_NOTICE_CLASS`.
 */
import { computed, ref, watch } from 'vue';
import BaseButton from '@/components/ui/BaseButton.vue';
import BeanieSpinner from '@/components/ui/BeanieSpinner.vue';
import CalendarTickList, {
  type CalendarTickItem,
} from '@/components/settings/CalendarTickList.vue';
import SettingsSectionLabel from '@/components/settings/SettingsSectionLabel.vue';
import { useDeviceCalendarAccess } from '@/composables/useDeviceCalendarAccess';
import { useTranslation } from '@/composables/useTranslation';
import { IMPORT_SOURCE_GLYPH } from '@/constants/calendarImportSource';
import { IMPORT_NOTICE_CLASS } from '@/constants/reviewChipTones';
import type { DeviceCalendarInfo } from '@/services/native/deviceCalendarPlugin';

const emit = defineEmits<{ read: [calendars: DeviceCalendarInfo[]] }>();

const { t } = useTranslation();
const access = useDeviceCalendarAccess();
const state = access.state;

/** Decorative glyph on the error slab (not text, so not translated). */
const CALENDAR_GLYPH = IMPORT_SOURCE_GLYPH.device;

/** Body sentences and helper lines: Deep Slate / `ink`, and the softer helper ink. */
const BODY_CLASS = 'text-secondary-500 dark:text-ink text-sm leading-snug';
const HELPER_CLASS = 'text-secondary-400 dark:text-ink-soft text-sm leading-snug';

const calendars = computed<DeviceCalendarInfo[]>(() =>
  state.value.kind === 'granted' ? state.value.calendars : []
);

/** The ticked calendar ids. */
const selected = ref<Set<string>>(new Set());
/** Every calendar id a list has shown so far, so a re-list knows which ones are new. */
const seen = new Set<string>();
// The first list starts from the defaults: ordinary calendars ticked, subscribed ones not.
// A later list (after a read found the calendars had changed) keeps the person's choices for
// the calendars still there, and applies the default only to ones it has not shown before.
watch(
  calendars,
  (list) => {
    // A re-check passes through `checking`, where there is no list: the ticks wait for it.
    if (state.value.kind !== 'granted') return;
    const next = new Set<string>();
    for (const c of list) {
      if (seen.has(c.id) ? selected.value.has(c.id) : c.kind === 'normal') next.add(c.id);
    }
    for (const c of list) seen.add(c.id);
    selected.value = next;
  },
  { immediate: true }
);

function toggle(id: string): void {
  const next = new Set(selected.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selected.value = next;
}

/** One tick list per account, in the order the device listed them. */
const groups = computed(() => {
  const byAccount = new Map<string, CalendarTickItem[]>();
  for (const cal of calendars.value) {
    const items = byAccount.get(cal.account) ?? [];
    items.push({
      id: cal.id,
      label: cal.title || t('calendarImport.choose.untitled'),
      note: cal.kind === 'subscribed' ? t('calendarDevice.choose.subscribed') : undefined,
      colorHex: cal.colorHex,
    });
    byAccount.set(cal.account, items);
  }
  return [...byAccount].map(([account, items]) => ({ account, items }));
});

const refusedText = computed(() =>
  state.value.kind === 'refused' && state.value.status === 'writeOnly'
    ? t('calendarDevice.writeOnly')
    : t('calendarDevice.refused')
);

function onRead(): void {
  const chosen = calendars.value.filter((c) => selected.value.has(c.id));
  if (chosen.length > 0) emit('read', chosen);
}

defineExpose({ recheck: access.recheck });
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="device-calendar-chooser">
    <div
      v-if="state.kind === 'checking'"
      class="flex justify-center py-6"
      data-testid="device-calendar-checking"
    >
      <BeanieSpinner size="lg" label />
    </div>

    <p
      v-else-if="state.kind === 'unavailable'"
      :class="BODY_CLASS"
      data-testid="device-calendar-unavailable"
    >
      {{ t('calendarDevice.pointer') }}
    </p>

    <template v-else-if="state.kind === 'notAsked'">
      <p :class="BODY_CLASS" data-testid="device-calendar-explainer">
        {{ t('calendarDevice.explainer') }}
      </p>
      <div>
        <BaseButton data-testid="device-calendar-continue" @click="access.request">
          {{ t('action.continue') }}
        </BaseButton>
      </div>
    </template>

    <template v-else-if="state.kind === 'granted'">
      <p v-if="calendars.length === 0" :class="BODY_CLASS" data-testid="device-calendar-none">
        {{ t('calendarDevice.noCalendars') }}
      </p>
      <template v-else>
        <p :class="HELPER_CLASS">{{ t('calendarDevice.choose.body') }}</p>
        <section
          v-for="group in groups"
          :key="group.account"
          class="flex flex-col gap-2"
          data-testid="device-calendar-account"
        >
          <!-- The account's own name (iCloud, Exchange, an address): data, not copy. -->
          <SettingsSectionLabel v-if="group.account">{{ group.account }}</SettingsSectionLabel>
          <CalendarTickList :items="group.items" :selected="selected" @toggle="toggle" />
        </section>
        <div>
          <BaseButton
            :disabled="selected.size === 0"
            data-testid="device-calendar-read"
            @click="onRead"
          >
            {{ t('calendarDevice.choose.read') }}
          </BaseButton>
        </div>
      </template>
    </template>

    <template v-else-if="state.kind === 'refused'">
      <p :class="BODY_CLASS" data-testid="device-calendar-refused">{{ refusedText }}</p>
      <div>
        <BaseButton data-testid="device-calendar-open-settings" @click="access.openSettings">
          {{ t('calendarDevice.openSettings') }}
        </BaseButton>
      </div>
    </template>

    <div v-else :class="IMPORT_NOTICE_CLASS" role="alert" data-testid="device-calendar-error">
      <span aria-hidden="true">{{ CALENDAR_GLYPH }}</span>
      <div class="min-w-0 flex-1 space-y-2.5">
        <p>{{ t('calendarDevice.error.status') }}</p>
        <BaseButton
          variant="secondary"
          size="sm"
          data-testid="device-calendar-retry"
          @click="access.recheck"
        >
          {{ t('action.tryAgain') }}
        </BaseButton>
      </div>
    </div>
  </div>
</template>
