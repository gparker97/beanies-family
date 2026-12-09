<script setup lang="ts">
/**
 * The two fixed actions at the foot of the Calendars drawer, and the two small
 * pick-one dialogs they open (`ChoiceModal`):
 *
 *  - "Add a calendar" asks which kind (the provider list is `calendarProviders.ts`, so a
 *    new provider is one more row, not new layout). Choosing Google emits `connect`; the
 *    drawer opens the add step unchanged. A closing line offers the file import for any
 *    other app.
 *  - "Import events" asks where from: a calendar file, Apple Calendar (with the
 *    `appleCalendarImport` flag on), or one row per connected Google calendar. With no Google
 *    calendar connected that row reads "Connect Google Calendar first" and starts the connect
 *    path. Apple Calendar is read from the calendars on the device, so the row is live only
 *    in the native iOS app (it emits `import-device`); elsewhere it is listed but cannot be
 *    chosen, and says where to do it (plan 2026-12-09, #160).
 *
 * With a single source (Google and Apple Calendar both off) there is nothing to choose
 * between: Import events goes straight to the file.
 *
 * A view: permission is the drawer's call (it does not mount this for a member who cannot
 * manage the pod) and every emitted intent is acted on there.
 */
import { computed, ref } from 'vue';
import BaseButton from '@/components/ui/BaseButton.vue';
import ChoiceModal, { type ChoiceOption } from '@/components/ui/ChoiceModal.vue';
import { useTranslation } from '@/composables/useTranslation';
import { isFlagEnabled } from '@/config/flags';
import { CALENDAR_PROVIDERS, providerMark } from '@/constants/calendarProviders';
import { isDeviceCalendarPlatform } from '@/services/native/deviceCalendarPlugin';
import { fillTemplate } from '@/utils/fillTemplate';

const props = defineProps<{
  /** The `googleCalendarSync` flag: Google rows, connect and the Google import. */
  googleEnabled: boolean;
  /** The connected Google calendars, already named (the import chooser lists them). */
  googleCalendars: Array<{ id: string; name: string }>;
}>();

const emit = defineEmits<{
  connect: [];
  'import-remote': [connectionId: string];
  'import-file': [];
  /** Apple Calendar: the calendars on this device (native iOS only). */
  'import-device': [];
}>();

const { t } = useTranslation();

const chooser = ref<'add' | 'import' | null>(null);

const FILE_ID = 'file';
const DEVICE_ID = 'apple-device';
const CONNECT_FIRST_ID = 'connect-first';
const remoteId = (connectionId: string) => `remote:${connectionId}`;

const addOptions = computed<ChoiceOption[]>(() =>
  CALENDAR_PROVIDERS.map((p) => ({
    id: p.id,
    mark: p.mark,
    label: t(p.nameKey),
    description: t(p.descKey),
  }))
);

/** The Apple Calendar row: `live` (chosen) on the native iOS app, `pointer` (listed, not
 *  choosable, saying where to do it) elsewhere, absent with the flag off. Flag and platform
 *  are fixed for a session, so this is read once. */
const deviceRow: 'live' | 'pointer' | null = isFlagEnabled('appleCalendarImport')
  ? isDeviceCalendarPlatform()
    ? 'live'
    : 'pointer'
  : null;

const importOptions = computed<ChoiceOption[]>(() => {
  const options: ChoiceOption[] = [
    {
      id: FILE_ID,
      icon: 'file',
      label: t('calendars.importChooser.file.name'),
      description: t('calendars.importChooser.file.desc'),
    },
  ];
  if (deviceRow) {
    options.push({
      id: DEVICE_ID,
      icon: 'calendar',
      label: t('calendarDevice.option.name'),
      ...(deviceRow === 'live'
        ? { description: t('calendarDevice.option.desc') }
        : { description: t('calendarDevice.pointer'), disabled: true }),
    });
  }
  if (!props.googleEnabled) return options;
  const mark = providerMark('google');
  if (props.googleCalendars.length === 0) {
    options.push({
      id: CONNECT_FIRST_ID,
      mark,
      label: t('calendars.importChooser.connectFirst.name'),
      description: t('calendars.importChooser.connectFirst.desc'),
    });
  }
  for (const calendar of props.googleCalendars) {
    options.push({
      id: remoteId(calendar.id),
      mark,
      label: fillTemplate(t('calendars.importChooser.google.name'), { name: calendar.name }),
      description: t('calendars.importChooser.google.desc'),
    });
  }
  return options;
});

function onImportEvents(): void {
  // Nothing to choose between with the file as the only source: straight to it.
  if (importOptions.value.length > 1) chooser.value = 'import';
  else emit('import-file');
}

function onPickProvider(id: string): void {
  chooser.value = null;
  if (id === 'google') emit('connect');
}

function onPickImportSource(id: string): void {
  chooser.value = null;
  if (id === FILE_ID) emit('import-file');
  // ChoiceModal never emits a disabled row; checked again so a non-iOS pick can never open it.
  else if (id === DEVICE_ID && deviceRow === 'live') emit('import-device');
  else if (id === CONNECT_FIRST_ID) emit('connect');
  else if (id.startsWith('remote:')) emit('import-remote', id.slice('remote:'.length));
}

function onFileFromAddChooser(): void {
  chooser.value = null;
  emit('import-file');
}
</script>

<template>
  <div class="flex items-center gap-3" data-testid="calendars-actions">
    <BaseButton
      v-if="googleEnabled"
      variant="primary"
      class="flex-1"
      data-testid="calendar-sync-connect"
      @click="chooser = 'add'"
    >
      {{ t('calendars.action.add') }}
    </BaseButton>
    <BaseButton
      :variant="googleEnabled ? 'secondary' : 'primary'"
      class="flex-1"
      data-testid="calendar-sync-import-events"
      @click="onImportEvents"
    >
      {{ t('calendars.action.import') }}
    </BaseButton>
  </div>

  <ChoiceModal
    :open="chooser === 'add'"
    :title="t('calendars.addChooser.title')"
    :options="addOptions"
    @select="onPickProvider"
    @close="chooser = null"
  >
    <template #footer>
      <p class="text-secondary-400 dark:text-ink-soft px-1 pt-1 text-sm">
        {{ t('calendars.addChooser.fileLine') }}
        <button
          type="button"
          class="text-secondary-500 dark:text-ink focus-visible:ring-sky-silk-300 hover:text-primary-700 dark:hover:text-accent-lift rounded underline underline-offset-2 focus-visible:ring-2 focus-visible:outline-none"
          data-testid="calendars-add-chooser-file"
          @click="onFileFromAddChooser"
        >
          {{ t('calendars.addChooser.fileLink') }}
        </button>
      </p>
    </template>
  </ChoiceModal>

  <ChoiceModal
    :open="chooser === 'import'"
    :title="t('calendars.importChooser.title')"
    :options="importOptions"
    @select="onPickImportSource"
    @close="chooser = null"
  />
</template>
