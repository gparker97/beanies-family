<script setup lang="ts">
/**
 * Settings → Reminders (#55) — device-scoped OS local-notification preferences.
 *
 * A card-opened DRAWER (same shape as `CalendarSyncSettings`), not an inline
 * panel: reminders are a configuration area with several controls, not a quick
 * toggle like sound effects or beanie mode, so they get their own category card
 * rather than sitting loose on the settings page.
 *
 * A master on/off toggle plus adjustable lead-times: per travel type (flights,
 * cruise, train, ferry) and one for timed to-dos. Family Flight Arrivals (#143)
 * is a switch with its own lead: it also governs the briefing row and the bell
 * entry, so it is live on every platform. Activities keep their own
 * per-item reminder time (this row just links to the activity editor). Mirrors
 * the BeanieLabSection toggle-handler contract (persist via the store, which
 * toasts + re-throws; the control reads the persisted value so a failed write
 * self-heals).
 *
 * The MASTER TOGGLE governs OS notifications, which are native-only. The
 * LEAD-TIME selects apply on every platform: the to-do lead is honoured by the
 * in-app bell too (injected into the deriver as `todoLeadMinutes`), so nothing
 * here is an inert control on web.
 *
 * Permission state is read from `useNotificationPermission` — the shared module
 * the scheduler also writes to — rather than calling the plugin directly, so a
 * mid-session grant/revoke is reflected without a remount and this component
 * doesn't transitively pull in the whole scheduler.
 */
import { computed } from 'vue';
import SettingToggleRow from '@/components/settings/SettingToggleRow.vue';
import SettingSubRow from '@/components/settings/SettingSubRow.vue';
import BaseSelect from '@/components/ui/BaseSelect.vue';
import BeanieFormModal from '@/components/ui/BeanieFormModal.vue';
import BeanieBellIcon from '@/components/ui/BeanieBellIcon.vue';
import { useTranslation } from '@/composables/useTranslation';
import { useSettingsStore } from '@/stores/settingsStore';
import { isNative } from '@/services/sync/capabilities';
import { reportError } from '@/utils/errorReporter';
import { showToast } from '@/composables/useToast';
import {
  notificationPermission,
  exactAlarmPermission,
  openExactAlarmSettings,
} from '@/composables/useNotificationPermission';
import { LEAD_OPTIONS, ACTIVITY_LEAD_OPTIONS, formatLeadLabel } from '@/utils/reminderSchedule';
import { HELPFUL_HINT_TYPES, HINT_TYPE_META, HINT_LEAD_OPTIONS } from '@/utils/helpfulHints';
import { isFlagEnabled } from '@/config/flags';
import { fillTemplate } from '@/utils/fillTemplate';
import { HELP_PATHS, openHelpArticle } from '@/utils/helpLinks';
import InfoHintBadge from '@/components/ui/InfoHintBadge.vue';
import BetaBadge from '@/components/ui/BetaBadge.vue';
import BaseButton from '@/components/ui/BaseButton.vue';
import { useFlightStatusStore } from '@/stores/flightStatusStore';
import { useReadOnlyCopy } from '@/composables/useReadOnlyCopy';
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue';
import type { SupportedTravelType, HelpfulHintType } from '@/types/models';
import type { UIStringKey } from '@/services/translation/uiStrings';

defineProps<{ open: boolean }>();
defineEmits<{ close: [] }>();

const { t } = useTranslation();
const settingsStore = useSettingsStore();
const flightStatusStore = useFlightStatusStore();
const { planRouteExists, seePlans } = useReadOnlyCopy();

const remindersEnabled = computed(() => settingsStore.remindersEnabled);

// Lead-time options for every select (shared list, human labels).
const leadOptions = computed(() =>
  LEAD_OPTIONS.map((m) => ({ value: m, label: formatLeadLabel(m, t) }))
);

// Activities get their own list: 0 means "None" (no reminder), never "at the
// time", and 120/180 are travel leads the activity editor cannot render.
const activityLeadOptions = computed(() =>
  ACTIVITY_LEAD_OPTIONS.map((m) => ({
    value: m,
    label: formatLeadLabel(m, t, 'planner.reminder.none'),
  }))
);

// Every notice picker on this page: wide enough for its longest option ("30 minutes before")
// beside the chevron, so the chosen value is never cut off, and one width so the pickers line up.
const LEAD_SELECT_CLASS = 'w-48 flex-none';

// One row per travel type the app can fire on. "Flights" drives all three
// flight legs (outbound, return, other: they share a lead).
const TRAVEL_ROWS: {
  key: string;
  emoji: string;
  types: SupportedTravelType[];
  labelKey: 'reminders.flights' | 'reminders.cruises' | 'reminders.trains' | 'reminders.ferries';
}[] = [
  {
    key: 'flights',
    emoji: '✈️',
    types: ['flight_outbound', 'flight_return', 'flight_other'],
    labelKey: 'reminders.flights',
  },
  { key: 'cruises', emoji: '🚢', types: ['cruise'], labelKey: 'reminders.cruises' },
  { key: 'trains', emoji: '🚆', types: ['train'], labelKey: 'reminders.trains' },
  { key: 'ferries', emoji: '⛴️', types: ['ferry'], labelKey: 'reminders.ferries' },
];
const ACTIVITIES_EMOJI = '🗓️';
const TODO_EMOJI = '✅';

const travelLeadFor = (types: SupportedTravelType[]): number =>
  settingsStore.travelReminderLeads[types[0]];

async function onToggle(enabled: boolean): Promise<void> {
  try {
    await settingsStore.setRemindersEnabled(enabled);
  } catch {
    // Already surfaced (toast + console.error) and re-thrown; the toggle reads
    // the persisted value, so a failed write simply stays where it was.
  }
}

// ── Live flight checks (#143) — two device switches, magic beans only ──
// What the switch SHOWS is the stored choice AND the plan. The gate is a read-only derivation:
// it never writes the setting, so a family that subscribes again gets its own positions back.
const isEntitled = computed(() => flightStatusStore.isEntitled);
const liveChecksOn = computed(() => settingsStore.liveFlightChecksEnabled && isEntitled.value);
const liveAlertsOn = computed(() => settingsStore.liveFlightChangeAlerts && isEntitled.value);

async function onToggleLiveChecks(enabled: boolean): Promise<void> {
  try {
    await settingsStore.setLiveFlightChecksEnabled(enabled);
  } catch {
    // Setter toasts + re-throws; the toggle reads the persisted value and reverts.
  }
}

async function onToggleLiveAlerts(enabled: boolean): Promise<void> {
  try {
    await settingsStore.setLiveFlightChangeAlerts(enabled);
  } catch {
    // Setter toasts + re-throws; the toggle reads the persisted value and reverts.
  }
}

// ── Family flight arrivals (#143): one device switch for the briefing row, the bell entry and
// the reminder before a traveller lands on the flight home, plus how much notice it gives ──
const familyArrivalsOn = computed(() => settingsStore.familyArrivalAlerts);

async function onToggleFamilyArrivals(enabled: boolean): Promise<void> {
  try {
    await settingsStore.setFamilyArrivalAlerts(enabled);
  } catch {
    // Setter toasts + re-throws; the toggle reads the persisted value and reverts.
  }
}

async function onFamilyArrivalLead(value: string | number): Promise<void> {
  try {
    await settingsStore.setFamilyArrivalLead(Number(value));
  } catch {
    // Surfaced + re-thrown by the store; the select re-reads the persisted value.
  }
}

// ── Helpful Hints (#40) — only shown when the dev flag is on ──
const helpfulHintsFlagOn = isFlagEnabled('helpfulHints');
const helpfulHintsEnabled = computed(() => settingsStore.helpfulHintsEnabled);
// Per-type rows: label/desc/emoji + the family lead-days + this device's notify state.
const hintTypeRows = computed(() =>
  HELPFUL_HINT_TYPES.map((type) => ({
    type,
    emoji: HINT_TYPE_META[type].emoji,
    labelKey: HINT_TYPE_META[type].labelKey as UIStringKey,
    descKey: HINT_TYPE_META[type].descKey as UIStringKey,
    lead: settingsStore.helpfulHintLeadDays[type], // family-synced (resolved)
    enabled: settingsStore.helpfulHintNotifyByType[type] !== false, // per-device; absent ⟹ on
  }))
);
// Lead-time options (days before the event), human-labelled + pluralized.
const hintLeadOptions = computed(() =>
  HINT_LEAD_OPTIONS.map((n) => ({
    value: n,
    label: fillTemplate(
      t(n === 1 ? 'settings.helpfulHints.leadDays.one' : 'settings.helpfulHints.leadDays.other'),
      { n: String(n) }
    ),
  }))
);

async function onToggleHelpfulHints(enabled: boolean): Promise<void> {
  try {
    await settingsStore.setHelpfulHintsEnabled(enabled);
  } catch {
    // Setter toasts + re-throws; the toggle reads the (unchanged) store and reverts.
  }
}

async function onToggleHintType(type: HelpfulHintType, enabled: boolean): Promise<void> {
  try {
    await settingsStore.setHelpfulHintNotifyType(type, enabled);
  } catch {
    // Setter toasts + re-throws; the toggle reverts from the persisted value.
  }
}

async function onHintLead(type: HelpfulHintType, value: string | number): Promise<void> {
  try {
    await settingsStore.setHelpfulHintLead(type, Number(value));
  } catch {
    // Setter toasts + re-throws; the select reverts from the persisted value.
  }
}

async function onTravelLead(types: SupportedTravelType[], value: string | number): Promise<void> {
  const minutes = Number(value);
  try {
    for (const type of types) await settingsStore.setTravelReminderLead(type, minutes);
  } catch {
    // Surfaced + re-thrown by the store; the select re-reads the persisted value.
  }
}

async function onTodoLead(value: string | number): Promise<void> {
  try {
    await settingsStore.setTodoReminderLead(Number(value));
  } catch {
    // Surfaced + re-thrown by the store.
  }
}

/** The default NEW activities start with — not a retro-edit of existing ones. */
async function onActivityLead(value: string | number): Promise<void> {
  try {
    await settingsStore.setActivityReminderLead(Number(value));
  } catch {
    // Surfaced + re-thrown by the store.
  }
}

// Home-screen widgets (#130) - per-device lock-screen privacy. Native only,
// like the master toggle: widgets do not exist on web.
const widgetLockScreenTitles = computed(() => settingsStore.widgetLockScreenTitles);

async function onToggleWidgetTitles(enabled: boolean): Promise<void> {
  try {
    await settingsStore.setWidgetLockScreenTitles(enabled);
  } catch {
    // Setter toasts + re-throws; the toggle reads the persisted value and reverts.
  }
}

// OS-permission nudge — native only, and ONLY once a denial has actually been
// observed. Never on 'prompt' or 'unknown': telling a user notifications are off
// before we have ever asked is a pre-emptive block warning (CLAUDE.md § Cloud
// Auth UX). The ref is live, so granting permission in OS settings and swiping
// back clears the nudge without a remount.
const showPermissionNudge = computed(
  () => isNative() && remindersEnabled.value && notificationPermission.value === 'denied'
);

// Exact-alarm recovery — Android 12/12L only in practice, where
// SCHEDULE_EXACT_ALARM is user-revocable (from API 33 the app declares
// USE_EXACT_ALARM, which is auto-granted and non-revocable). The ref stays
// 'unknown' off Android, so this never shows there.
const showExactAlarmNudge = computed(
  () => isNative() && remindersEnabled.value && exactAlarmPermission.value === 'denied'
);

async function onOpenExactAlarmSettings(): Promise<void> {
  try {
    await openExactAlarmSettings();
  } catch (e) {
    // Some OEM builds have no exact-alarm Settings activity. Give the user the
    // manual route rather than a dead button.
    showToast('error', t('reminders.exactAlarmHelp'), t('reminders.exactAlarmManual'), {
      silent: true,
    });
    reportError({
      surface: 'local-notifications-permission',
      severity: 'warning',
      message: 'exact-alarm settings hand-off failed; user given the manual path',
      error: e,
      context: { notif_error_stage: 'exact_alarm_settings' },
    });
  }
}
</script>

<template>
  <BeanieFormModal
    variant="drawer"
    :open="open"
    :title="t('reminders.title')"
    icon-bg="var(--tint-orange-8)"
    icon-color="var(--heritage-orange)"
    works-when-read-only
    :save-label="t('action.close')"
    @close="$emit('close')"
    @save="$emit('close')"
  >
    <template #icon><BeanieBellIcon :size="26" /></template>
    <p class="dark:text-ink-faint -mt-1 text-sm text-[var(--color-text-muted)]">
      {{ t('reminders.description') }}
    </p>

    <!-- Master toggle -->
    <SettingToggleRow
      testid="reminders-master"
      :title="t('reminders.masterToggle')"
      :hint="t('reminders.masterToggleHint')"
      :model-value="remindersEnabled"
      @update:model-value="onToggle"
    />

    <!-- Lead-time controls -->
    <p
      class="font-outfit dark:text-ink-faint mt-5 mb-1 text-xs font-semibold tracking-[0.08em] text-[var(--color-text-muted)] uppercase"
    >
      {{ t('reminders.howMuchNotice') }}
    </p>

    <!-- Activities — the DEFAULT new activities start with. Each activity can
         still override it in its own editor, which the hint says plainly. -->
    <div
      class="flex items-center justify-between gap-4 border-b border-[var(--tint-slate-05)] py-3"
    >
      <div class="flex items-center gap-2.5">
        <span class="text-base" aria-hidden="true">{{ ACTIVITIES_EMOJI }}</span>
        <div>
          <p class="font-outfit dark:text-ink text-sm font-semibold text-[var(--deep-slate)]">
            {{ t('reminders.activities') }}
          </p>
          <p class="dark:text-ink-faint text-xs text-[var(--color-text-muted)]">
            {{ t('reminders.activitiesHint') }}
          </p>
        </div>
      </div>
      <BaseSelect
        :class="LEAD_SELECT_CLASS"
        :model-value="settingsStore.activityReminderLead"
        :options="activityLeadOptions"
        :aria-label="t('reminders.activities')"
        @update:model-value="onActivityLead"
      />
    </div>

    <!-- Travel types -->
    <div
      v-for="row in TRAVEL_ROWS"
      :key="row.key"
      class="flex items-center justify-between gap-4 border-b border-[var(--tint-slate-05)] py-3"
    >
      <div class="flex items-center gap-2.5">
        <span class="text-base" aria-hidden="true">{{ row.emoji }}</span>
        <p class="font-outfit dark:text-ink text-sm font-semibold text-[var(--deep-slate)]">
          {{ t(row.labelKey) }}
        </p>
      </div>
      <BaseSelect
        :class="LEAD_SELECT_CLASS"
        :model-value="travelLeadFor(row.types)"
        :options="leadOptions"
        :aria-label="t(row.labelKey)"
        @update:model-value="(v) => onTravelLead(row.types, v)"
      />
    </div>

    <!-- #143: family flights home: the switch, then (when on) how much notice before landing -->
    <div class="dark:border-line border-b border-[var(--tint-slate-05)]">
      <SettingToggleRow
        testid="family-arrivals"
        :title="t('reminders.familyArrivals')"
        :hint="t('reminders.familyArrivalsHint')"
        :model-value="familyArrivalsOn"
        @update:model-value="onToggleFamilyArrivals"
      />
      <SettingSubRow
        v-if="familyArrivalsOn"
        class="-mt-1 pb-3"
        :label="t('reminders.familyArrivalsNotice')"
      >
        <BaseSelect
          :class="LEAD_SELECT_CLASS"
          data-testid="family-arrivals-lead"
          :model-value="settingsStore.familyArrivalLead"
          :options="leadOptions"
          :aria-label="t('reminders.familyArrivalsNotice')"
          @update:model-value="onFamilyArrivalLead"
        />
      </SettingSubRow>
    </div>

    <!-- Timed to-dos -->
    <div class="flex items-center justify-between gap-4 py-3">
      <div class="flex items-center gap-2.5">
        <span class="text-base" aria-hidden="true">{{ TODO_EMOJI }}</span>
        <div>
          <p class="font-outfit dark:text-ink text-sm font-semibold text-[var(--deep-slate)]">
            {{ t('reminders.timedTodos') }}
          </p>
          <p class="dark:text-ink-faint text-xs text-[var(--color-text-muted)]">
            {{ t('reminders.timedTodosHint') }}
          </p>
        </div>
      </div>
      <BaseSelect
        :class="LEAD_SELECT_CLASS"
        :model-value="settingsStore.todoReminderLead"
        :options="leadOptions"
        :aria-label="t('reminders.timedTodos')"
        @update:model-value="onTodoLead"
      />
    </div>

    <!-- #143: Live flight checks — two device switches, a magic beans feature -->
    <p
      class="font-outfit dark:text-ink-faint mt-5 mb-1 text-xs font-semibold tracking-[0.08em] text-[var(--color-text-muted)] uppercase"
    >
      {{ t('reminders.liveChecks.title') }}
    </p>
    <SettingToggleRow
      testid="live-flight-checks"
      divider
      :title="t('reminders.liveChecks.checks')"
      :hint="t('reminders.liveChecks.checksHint')"
      :model-value="liveChecksOn"
      :disabled="!isEntitled"
      @update:model-value="onToggleLiveChecks"
    >
      <template #title-suffix><BetaBadge tone="beans" label="plan.name.full" /></template>
    </SettingToggleRow>
    <SettingToggleRow
      testid="live-flight-alerts"
      :title="t('reminders.liveChecks.alerts')"
      :hint="t('reminders.liveChecks.alertsHint')"
      :model-value="liveAlertsOn"
      :disabled="!isEntitled"
      @update:model-value="onToggleLiveAlerts"
    >
      <template #title-suffix><BetaBadge tone="beans" label="plan.name.full" /></template>
    </SettingToggleRow>
    <div v-if="!isEntitled" class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <p class="dark:text-ink-soft text-xs text-[var(--color-text-muted)]">
        {{
          t(
            isNative()
              ? 'flightChecks.settings.lockedTrialNative'
              : 'flightChecks.settings.lockedTrial'
          )
        }}
      </p>
      <BaseButton
        v-if="planRouteExists"
        variant="ghost"
        size="sm"
        data-testid="live-flight-see-plans"
        @click="seePlans"
      >
        {{ t('plan.action.seePlans') }}
      </BaseButton>
    </div>
    <p class="dark:text-ink-faint mt-2 text-xs text-[var(--color-text-muted)]">
      {{ t('flightChecks.settings.privacy') }}
    </p>

    <!-- #40: Helpful Hints — master (family-synced) + per-device per-type mutes -->
    <template v-if="helpfulHintsFlagOn">
      <p
        class="font-outfit dark:text-ink-faint mt-5 mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-[0.08em] text-[var(--color-text-muted)] uppercase"
      >
        {{ t('settings.helpfulHints.title') }}
        <InfoHintBadge :text="t('settings.helpfulHints.perDeviceHint')" />
      </p>
      <SettingToggleRow
        testid="helpful-hints-master"
        :title="t('settings.helpfulHints.title')"
        :hint="t('settings.helpfulHints.hint')"
        :model-value="helpfulHintsEnabled"
        @update:model-value="onToggleHelpfulHints"
      />
      <template v-if="helpfulHintsEnabled">
        <div
          v-for="row in hintTypeRows"
          :key="row.type"
          class="border-b border-[var(--tint-slate-05)] py-3 last:border-b-0"
        >
          <div class="flex items-center gap-2.5">
            <span class="text-base" aria-hidden="true">{{ row.emoji }}</span>
            <div class="min-w-0">
              <p class="font-outfit dark:text-ink text-sm font-semibold text-[var(--deep-slate)]">
                {{ t(row.labelKey) }}
              </p>
              <p class="dark:text-ink-faint text-xs text-[var(--color-text-muted)]">
                {{ t(row.descKey) }}
              </p>
            </div>
          </div>
          <!-- How far ahead (family-synced) -->
          <SettingSubRow class="mt-2.5 pl-[2.1rem]" :label="t('settings.helpfulHints.howFarAhead')">
            <BaseSelect
              :class="LEAD_SELECT_CLASS"
              :model-value="row.lead"
              :options="hintLeadOptions"
              :aria-label="t('settings.helpfulHints.howFarAhead')"
              @update:model-value="(v: string | number) => onHintLead(row.type, v)"
            />
          </SettingSubRow>
          <!-- Notify me on this device (per-device) -->
          <SettingSubRow
            class="mt-2 pl-[2.1rem]"
            :label="t('settings.helpfulHints.notifyOnDevice')"
          >
            <ToggleSwitch
              :model-value="row.enabled"
              @update:model-value="(v: boolean) => onToggleHintType(row.type, v)"
            />
          </SettingSubRow>
        </div>
      </template>
    </template>

    <!-- Home-screen widgets (#130) - native only -->
    <template v-if="isNative()">
      <p
        class="font-outfit dark:text-ink-faint mt-5 mb-1 text-xs font-semibold tracking-[0.08em] text-[var(--color-text-muted)] uppercase"
      >
        {{ t('settings.widgets.heading') }}
      </p>
      <SettingToggleRow
        testid="widget-lock-screen-titles"
        :title="t('settings.widgets.lockScreenTitles')"
        :hint="t('settings.widgets.lockScreenTitlesHint')"
        :model-value="widgetLockScreenTitles"
        @update:model-value="onToggleWidgetTitles"
      />
      <button
        type="button"
        class="dark:text-accent-lift mt-2 cursor-pointer text-xs font-semibold text-[var(--heritage-orange)] underline"
        data-testid="widget-learn-how"
        @click="openHelpArticle(HELP_PATHS.homeScreenWidgets, 'widget-settings')"
      >
        {{ t('settings.widgets.learnHow') }}
      </button>
    </template>

    <!-- OS-permission nudge (Heritage Orange — never red) -->
    <div
      v-if="showPermissionNudge"
      class="mt-4 flex items-start gap-3 rounded-2xl p-4"
      style="background-color: var(--tint-orange-8)"
      role="status"
    >
      <span class="flex-none text-base text-[var(--heritage-orange)]" aria-hidden="true">🔔</span>
      <p class="dark:text-ink-soft text-xs text-[var(--deep-slate)]">
        {{ t('reminders.permissionNudge') }}
      </p>
    </div>

    <!-- Exact-alarm recovery. Only after a denial is observed — never a
         pre-emptive capability warning. Orange, never red: this is routine
         friction, not a destructive action. -->
    <div
      v-if="showExactAlarmNudge"
      class="mt-4 flex items-start gap-3 rounded-2xl p-4"
      style="background-color: var(--tint-orange-8)"
      role="status"
    >
      <span class="flex-none text-base text-[var(--heritage-orange)]" aria-hidden="true">⏰</span>
      <div class="min-w-0">
        <p class="dark:text-ink-soft text-xs text-[var(--deep-slate)]">
          {{ t('reminders.exactAlarmHelp') }}
        </p>
        <button
          type="button"
          class="mt-2 cursor-pointer text-xs font-semibold text-[var(--heritage-orange)] underline"
          @click="onOpenExactAlarmSettings"
        >
          {{ t('reminders.openDeviceSettings') }}
        </button>
      </div>
    </div>
  </BeanieFormModal>
</template>
