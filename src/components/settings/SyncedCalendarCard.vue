<script setup lang="ts">
/**
 * One synced calendar (a `CalendarConnection`) in Settings -> Calendars.
 *
 * A view: it renders the connection in a `CalendarCardShell` and emits intents. The
 * drawer (`CalendarSyncSettings`) owns the confirm, the store calls, the busy state
 * and the repair rule, and passes the outcome in as props. The destination is fixed
 * text: it is chosen in the add step and never switched here.
 *
 * Reconnect, Sync now, Import events and Disconnect share one action row that wraps
 * on a narrow drawer. Disconnect is a neutral outlined button: the confirm it opens
 * carries the destructive styling.
 */
import { computed } from 'vue';
import BaseButton from '@/components/ui/BaseButton.vue';
import CalendarCardShell from '@/components/settings/CalendarCardShell.vue';
import { useTranslation } from '@/composables/useTranslation';
import { calendarConnectionTitle } from '@/utils/calendarConnectionTitle';
import { providerMark } from '@/constants/calendarProviders';
import { fillTemplate } from '@/utils/fillTemplate';
import type { UIStringKey } from '@/services/translation/uiStrings';
import type { CalendarConnection } from '@/types/models';

export type SyncedCalendarAction = 'reconnect' | 'sync' | 'import' | 'disconnect';

const props = withDefaults(
  defineProps<{
    connection: CalendarConnection;
    /**
     * A LEGACY connection's calendar name, resolved from Google's list by the drawer
     * (empty while unknown). A connection that stores its name
     * (`destinationCalendarName`) shows that instead. See `title` below.
     */
    calendarName: string;
    /** Whoever can finish the account-bound sign-in (`canViewerRepair`). */
    canRepair: boolean;
    /** `canManagePod`: Google import needs it. Sync now and Reconnect do not. */
    canManage: boolean;
    /** `canManagePod`, or this member connected the calendar themselves (`connectedBy`). */
    canDisconnect: boolean;
    /** The action running on this connection, if any (its button spins, the others wait). */
    busyAction?: SyncedCalendarAction | null;
  }>(),
  { busyAction: null }
);

const emit = defineEmits<{
  reconnect: [];
  sync: [];
  import: [];
  disconnect: [];
}>();

const open = defineModel<boolean>('open', { default: false });

const { t } = useTranslation();

const statusKey = computed<UIStringKey>(() => {
  switch (props.connection.status) {
    case 'needs_reconnect':
      return 'calendarSync.status.needsReconnect';
    case 'error':
      return 'calendarSync.status.error';
    case 'disconnecting':
      return 'calendarSync.status.disconnecting';
    default:
      return 'calendarSync.status.ok';
  }
});
const needsAttention = computed(
  () => props.connection.status === 'needs_reconnect' || props.connection.status === 'error'
);
const busy = computed(() => props.busyAction !== null);

/**
 * The card's title: the stored name, else the name the drawer resolved, else what
 * can truthfully be said. "Primary calendar" ONLY for the account's own primary
 * calendar; any other calendar whose name cannot be read says so instead.
 */
const title = computed(() => calendarConnectionTitle(props.connection, props.calendarName, t));
const accountLine = computed(() =>
  fillTemplate(t('calendars.accountLine'), { account: props.connection.accountEmail })
);
// Google is the only provider today; a new one maps its `connection.provider` here.
const mark = providerMark('google');

// A hidden button is presentation; the handler refuses too, so a card that is made to
// emit anyway (a stale tap during a permission change) still changes nothing.
function onImport(): void {
  if (!props.canManage) return;
  emit('import');
}
function onDisconnect(): void {
  if (!props.canDisconnect) return;
  emit('disconnect');
}
</script>

<template>
  <CalendarCardShell
    v-model:open="open"
    :name="title"
    :account="accountLine"
    :mark="mark"
    :status-label="t(statusKey)"
    :status-tone="needsAttention ? 'attention' : 'neutral'"
    :data-testid="`synced-calendar-${connection.id}`"
  >
    <template #actions>
      <!-- Reconnect works on every surface (P2): desktop via popup, PWA/iOS/
           native via the redirect transport. No desktop-only gate. -->
      <BaseButton
        v-if="connection.status === 'needs_reconnect' && canRepair"
        variant="primary"
        size="sm"
        :loading="busyAction === 'reconnect'"
        :disabled="busy"
        data-testid="synced-calendar-reconnect"
        @click="emit('reconnect')"
      >
        {{ t('calendarSync.action.reconnect') }}
      </BaseButton>
      <BaseButton
        variant="secondary"
        size="sm"
        :loading="busyAction === 'sync'"
        :disabled="busy"
        data-testid="synced-calendar-sync"
        @click="emit('sync')"
      >
        {{ t('calendarSync.action.syncNow') }}
      </BaseButton>
      <BaseButton
        v-if="canManage"
        variant="secondary"
        size="sm"
        :loading="busyAction === 'import'"
        :disabled="busy"
        data-testid="synced-calendar-import"
        @click="onImport"
      >
        {{ t('calendarImport.start') }}
      </BaseButton>
      <BaseButton
        v-if="canDisconnect"
        variant="outline"
        size="sm"
        :loading="busyAction === 'disconnect'"
        :disabled="busy"
        data-testid="synced-calendar-disconnect"
        @click="onDisconnect"
      >
        {{ t('calendarSync.action.disconnect') }}
      </BaseButton>
    </template>
  </CalendarCardShell>
</template>
