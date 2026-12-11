<script setup lang="ts">
/**
 * Import events end to end in one modal, from a calendar file (.ics, plan 2026-12-03,
 * section 7; approved mockup `external-calendars-and-file-import-2026-12-03.html`) or, with
 * `source="device"`, from the calendars on this iPhone or iPad (Apple Calendar, plan
 * 2026-12-09 section 6, #160). The source only changes how events are chosen and read; the
 * review, importing and done phases are the same for both.
 *
 * A view over `calendarFileImportStore` (opened with this modal's `source`): every phase,
 * count, selection and message is the store's; this file keeps only what is purely
 * presentational (the filter tab, the search text, which reason group is open, which row's
 * category picker is open). The title, reading line and glyph come from the source.
 *
 *   idle      the store's message (Heritage Orange, never red) after a refusal, then either
 *             choose a file (drop zone + button, "how do I get this file from..." pills) or
 *             choose the device's calendars (`DeviceCalendarChooser`, which owns calendar
 *             permission). The chooser stays mounted, hidden, while the read runs, so a
 *             failed read returns to the person's own ticks, and a read refused for
 *             permission can ask it to check again
 *   reading   counting beans + the read's progress (a file only: the device read reports
 *             none)
 *   checking  counting beans while each connected calendar is read once
 *   reviewing look-back, who, three count tabs that filter, select all + search, month
 *             groups paged 100 at a time, category chips, the Can't import reasons; or the
 *             block (a connected calendar could not be checked) with its three ways out
 *   importing progress, "Adding N of M events"; the modal cannot be closed
 *   done      the tally and "See the calendar"
 *
 * Built for several thousand rows: only the visible page is rendered (`useExpandableList`),
 * grouped by month AFTER paging, and the per-row category is read from the candidate in
 * hand rather than looked up. ONE category picker exists, opened for the active row.
 *
 * Closing aborts a read in flight (`reset()`); closing is refused while saving.
 */
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import BaseButton from '@/components/ui/BaseButton.vue';
import BaseModal from '@/components/ui/BaseModal.vue';
import BeanieFormModal from '@/components/ui/BeanieFormModal.vue';
import BeanieSpinner from '@/components/ui/BeanieSpinner.vue';
import ActivityCategoryPicker from '@/components/ui/ActivityCategoryPicker.vue';
import FamilyChipPicker from '@/components/ui/FamilyChipPicker.vue';
import ProgressBar from '@/components/ui/ProgressBar.vue';
import SearchField from '@/components/ui/SearchField.vue';
import ShowMoreToggle from '@/components/ui/ShowMoreToggle.vue';
import TogglePillGroup from '@/components/ui/TogglePillGroup.vue';
import CalendarImportRow, {
  type ImportRowDraft,
} from '@/components/settings/CalendarImportRow.vue';
import DeviceCalendarChooser from '@/components/settings/DeviceCalendarChooser.vue';
import { useActivityCategoryLabel } from '@/composables/useActivityCategoryLabel';
import { useExpandableList } from '@/composables/useExpandableList';
import { useFileDrop } from '@/composables/useFileDrop';
import { useFilePicker } from '@/composables/useFilePicker';
import { useLocationOneLine } from '@/composables/useLocationOneLine';
import { showToast } from '@/composables/useToast';
import { useTranslation } from '@/composables/useTranslation';
import { ACTIVITY_EMOJI_MAP } from '@/constants/activityCategories';
import {
  LOOK_BACK_MONTH_OPTIONS,
  MAX_IMPORT_ACTIVITIES,
  type LookBackMonths,
} from '@/constants/calendarFileImport';
import {
  IMPORT_SOURCE_COPY,
  IMPORT_SOURCE_GLYPH,
  type ImportSource,
} from '@/constants/calendarImportSource';
import { PLANNER_ROUTE_NAME } from '@/constants/navigation';
import { IMPORT_NOTICE_CLASS, REVIEW_CHIP_TONES } from '@/constants/reviewChipTones';
import type { DeviceCalendarInfo } from '@/services/native/deviceCalendarPlugin';
import { isNative } from '@/services/sync/capabilities';
import type { UIStringKey } from '@/services/translation/uiStrings';
import { useCalendarFileImportStore } from '@/stores/calendarFileImportStore';
import { useCalendarSyncStore } from '@/stores/calendarSyncStore';
import { useFamilyStore } from '@/stores/familyStore';
import type { ActivityCategory } from '@/types/models';
import type { ImportProblem } from '@/utils/calendar/ics/toImportEvents';
import {
  FILE_IMPORT_DEFAULT_CATEGORY,
  IMPORT_PROBLEMS,
  isOneTimeReason,
  type FileImportCandidate,
  type FileImportRow,
} from '@/utils/calendar/planFileImport';
import { formatDateWithDay, formatMonthYear } from '@/utils/date';
import { fillTemplate } from '@/utils/fillTemplate';
import { groupByDay } from '@/utils/groupByDay';
import { HELP_PATHS, openHelpArticle } from '@/utils/helpLinks';
import { isSearchQuery, matchesQuery } from '@/utils/keywordSuggest';

const props = withDefaults(
  defineProps<{
    open: boolean;
    /** Where events come from: a calendar file, or the calendars on this device. */
    source?: ImportSource;
  }>(),
  { source: 'file' }
);
const emit = defineEmits<{
  'update:open': [value: boolean];
  /** Run the drawer's Reconnect for the calendar the import could not check. */
  reconnect: [connectionId: string];
  /** Run the drawer's Disconnect for it. */
  disconnect: [connectionId: string];
}>();

const { t, currentLanguage } = useTranslation();
const { categoryLabel } = useActivityCategoryLabel();
const { locationOneLine } = useLocationOneLine();
const store = useCalendarFileImportStore();
const familyStore = useFamilyStore();
const syncStore = useCalendarSyncStore();
const router = useRouter();

/** Rows rendered per page of the review list. */
const PAGE = 100;
/** Decorative glyphs (not text, so not translated). */
const CALENDAR_GLYPH = IMPORT_SOURCE_GLYPH.device;
const DONE_GLYPH = '🎉';

/** The source's own words (title, reading line) and glyph (header and message slabs). */
const copy = computed(() => IMPORT_SOURCE_COPY[props.source]);
const glyph = computed(() => IMPORT_SOURCE_GLYPH[props.source]);

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) store.open(props.source);
  },
  { immediate: true }
);

function close(): void {
  // Never abandon a running write: the person would not know what landed.
  if (store.phase === 'importing') return;
  store.reset();
  emit('update:open', false);
}

/** The block's Reconnect and Disconnect are the drawer's own flows. */
function repair(action: 'reconnect' | 'disconnect'): void {
  const id = store.blocked?.connectionId;
  if (!id) return;
  if (action === 'reconnect') emit('reconnect', id);
  else emit('disconnect', id);
}

/** The drawer checks again after its Reconnect or Disconnect. */
async function recheck(): Promise<void> {
  await store.retryCheck();
}
defineExpose({ recheck });

// ── Choosing a file ──────────────────────────────────────────────────────────
// The file's CONTENT decides (`readCalendarFile`). The web picker narrows to .ics as a
// convenience; the native pickers get no filter, because an exported calendar saved from
// a link may carry no extension or MIME type the OS recognises.
const ICS_ACCEPT = '.ics,text/calendar';

function choose(file: File | undefined): void {
  if (file) void store.chooseFile(file);
}

const picker = useFilePicker({
  accept: isNative() ? undefined : ICS_ACCEPT,
  multiple: false,
  onPick: (files) => choose(files[0]),
});
const { isDragging, bindings: dropBindings } = useFileDrop({
  multiple: false,
  onDrop: (dropped) => choose(dropped[0]?.file),
});

function openPicker(): void {
  // The composable already reported a picker that never mounted.
  if (!picker.open())
    showToast('error', t('calendarFile.error.picker'), undefined, { silent: true });
}

/** "How do I get this file from...": one section of the help article per app. */
const HOW_TO_APPS: ReadonlyArray<{ anchor: string; labelKey: UIStringKey }> = [
  { anchor: 'apple-calendar', labelKey: 'calendarFile.app.apple' },
  { anchor: 'google-calendar', labelKey: 'calendars.provider.google.name' },
  { anchor: 'outlook', labelKey: 'calendarFile.app.outlook' },
  { anchor: 'timetree', labelKey: 'calendarFile.app.timetree' },
  { anchor: 'cozi', labelKey: 'calendarFile.app.cozi' },
];
function openHowTo(anchor: string): void {
  openHelpArticle(HELP_PATHS.importCalendarFile, 'calendar-file-import', anchor);
}

// ── Choosing the device's calendars ──────────────────────────────────────────

const chooser = ref<InstanceType<typeof DeviceCalendarChooser> | null>(null);

/** Read Events: the store reads and plans; a read refused for permission (withdrawn since
 *  the list was shown), or one whose calendars are no longer on the device, has the chooser
 *  check again: it shows the way to Settings, or the calendars that are there now. */
async function onReadDevice(calendars: DeviceCalendarInfo[]): Promise<void> {
  const outcome = await store.chooseDeviceCalendars(calendars);
  if (outcome === 'not-authorized' || outcome === 'stale') await chooser.value?.recheck();
}

// ── Messages ─────────────────────────────────────────────────────────────────

const messageText = computed(() => {
  const m = store.message;
  return m ? fillTemplate(t(m.key), m.params ?? {}) : '';
});
const tooManyText = computed(() =>
  fillTemplate(t('calendarFile.error.tooMany'), { max: MAX_IMPORT_ACTIVITIES })
);
/** Notices above the review (the block has its own slab with its actions). */
const reviewNotices = computed(() => {
  const list: string[] = [];
  if (messageText.value && !store.blocked) list.push(messageText.value);
  if (store.overCap && store.message?.key !== 'calendarFile.error.tooMany') {
    list.push(tooManyText.value);
  }
  return list;
});

// ── Review controls ──────────────────────────────────────────────────────────

const title = computed(() =>
  store.phase === 'reviewing' || store.phase === 'importing'
    ? t('calendarFile.review.title')
    : t(copy.value.title)
);

const lookBackOptions = computed(() =>
  LOOK_BACK_MONTH_OPTIONS.map((m) => ({
    value: String(m),
    label: fillTemplate(t('calendarFile.review.months'), { count: m }),
  }))
);
function onLookBack(value: string): void {
  const months = Number(value) as LookBackMonths;
  if ((LOOK_BACK_MONTH_OPTIONS as readonly number[]).includes(months)) void store.setRange(months);
}

/** Everyone is an empty list in the store, drawn as every chip picked. */
const memberIds = computed(() => familyStore.sortedHumans.map((m) => m.id));
const everyone = computed(() => store.assigneeIds.length === 0);
const pickedMembers = computed(() => (everyone.value ? memberIds.value : store.assigneeIds));
function onAssignees(value: string | string[]): void {
  const ids = Array.isArray(value) ? value : [];
  const all = ids.length === 0 || memberIds.value.every((id) => ids.includes(id));
  store.setAssignees(all ? [] : ids);
}

type Tab = 'import' | 'already' | 'cannot';
const tab = ref<Tab>('import');
const query = ref('');
const searching = computed(() => isSearchQuery(query.value));

const tabs = computed<Array<{ id: Tab; count: number; labelKey: UIStringKey }>>(() => [
  { id: 'import', count: store.candidates.length, labelKey: 'calendarFile.tab.import' },
  { id: 'already', count: store.alreadyHere.length, labelKey: 'calendarFile.tab.already' },
  { id: 'cannot', count: store.cannotCount, labelKey: 'calendarFile.tab.cannot' },
]);

/** One displayed row: a candidate (tickable) or a row shown but not offered. */
interface ListRow {
  key: string;
  draft: ImportRowDraft;
  candidate: FileImportCandidate | null;
}

/** A row the planner could not draft (no start, unreadable times) still shows its title. */
function displayDraft(row: FileImportRow): ImportRowDraft {
  return (
    row.draft ?? {
      title: row.event.summary ?? '',
      date: row.event.startYmd ?? '',
      isAllDay: false,
    }
  );
}

function matches(draft: ImportRowDraft): boolean {
  const where = draft.location ? [locationOneLine(draft.location, undefined, { pin: false })] : [];
  return matchesQuery(query.value, draft.title, where);
}

const candidateRows = computed<ListRow[]>(() =>
  store.candidates.map((c) => ({ key: c.key, draft: c.draft, candidate: c }))
);
const alreadyRows = computed<ListRow[]>(() =>
  store.alreadyHere.map((r) => ({ key: r.key, draft: displayDraft(r), candidate: null }))
);

/** The list the current tab shows, filtered by the search. */
const listRows = computed<ListRow[]>(() => {
  const rows = tab.value === 'already' ? alreadyRows.value : candidateRows.value;
  return searching.value ? rows.filter((r) => matches(r.draft)) : rows;
});

const {
  visible: pageRows,
  canShowMore,
  canShowLess,
  showMore,
  showLess,
} = useExpandableList(listRows, { initial: PAGE, step: PAGE });
// A new tab or a new search starts back at the first page.
watch([tab, query], () => showLess());

/** Rows per month across the WHOLE filtered list, for the month headers. */
const monthTotals = computed(() => {
  const totals = new Map<string, number>();
  for (const r of listRows.value) {
    const month = r.draft.date.slice(0, 7);
    totals.set(month, (totals.get(month) ?? 0) + 1);
  }
  return totals;
});
const months = computed(() => groupByDay(pageRows.value, (r) => r.draft.date.slice(0, 7)));

function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return '';
  return formatMonthYear(new Date(y, m - 1, 1), currentLanguage.value);
}
function monthCount(month: string): string {
  const n = monthTotals.value.get(month) ?? 0;
  return fillTemplate(
    t(n === 1 ? 'calendarFile.review.monthCount.one' : 'calendarFile.review.monthCount.other'),
    { count: n }
  );
}
function dateLabel(draft: ImportRowDraft): string {
  return draft.date ? formatDateWithDay(draft.date) : '';
}

/** Select all follows the tab's filter and search. */
const filteredKeys = computed(() =>
  tab.value === 'import' ? listRows.value.map((r) => r.key) : []
);
const filteredAllSelected = computed(
  () => filteredKeys.value.length > 0 && filteredKeys.value.every((k) => store.selectedKeys.has(k))
);

const emptyListText = computed(() => {
  if (searching.value) return t('calendarFile.review.noMatches');
  return tab.value === 'already'
    ? t('calendarFile.review.noneAlready')
    : t('calendarFile.review.noneToImport');
});

// ── Category ─────────────────────────────────────────────────────────────────

/** The category a candidate will be written with (the person's choice, else the guess). Read
 *  from the candidate in hand: a lookup by key per row would be quadratic at scale. */
function categoryOf(c: FileImportCandidate | null): ActivityCategory {
  if (!c) return FILE_IMPORT_DEFAULT_CATEGORY;
  return store.categoryOverrides[c.key] ?? c.suggestedCategory;
}
function chipTone(c: FileImportCandidate | null): string {
  return categoryOf(c) === FILE_IMPORT_DEFAULT_CATEGORY
    ? REVIEW_CHIP_TONES.muted
    : REVIEW_CHIP_TONES.silk;
}
function chipAria(c: FileImportCandidate | null): string {
  return fillTemplate(t('calendarFile.review.categoryAria'), {
    category: categoryLabel(categoryOf(c)),
  });
}

/** The row whose category picker is open (one picker, never one per row). */
const pickerKey = ref<string | null>(null);
const pickerValue = computed(() => {
  const c = pickerKey.value ? store.candidates.find((x) => x.key === pickerKey.value) : undefined;
  return c ? categoryOf(c) : '';
});
function onPickCategory(value: string): void {
  if (pickerKey.value) store.setCategory(pickerKey.value, value as ActivityCategory);
  pickerKey.value = null;
}

// ── Can't import ─────────────────────────────────────────────────────────────

const REASON_KEYS: Record<ImportProblem, { title: UIStringKey; desc: UIStringKey }> = {
  'unsupported-repeat': {
    title: 'calendarFile.reason.unsupportedRepeat',
    desc: 'calendarFile.reason.unsupportedRepeat.desc',
  },
  canceled: { title: 'calendarFile.reason.canceled', desc: 'calendarFile.reason.canceled.desc' },
  'no-start': { title: 'calendarFile.reason.noStart', desc: 'calendarFile.reason.noStart.desc' },
  'unreadable-times': {
    title: 'calendarFile.reason.unreadableTimes',
    desc: 'calendarFile.reason.unreadableTimes.desc',
  },
};

const reasonGroups = computed(() =>
  IMPORT_PROBLEMS.map((id) => {
    const rows = store.cannot?.[id] ?? [];
    return {
      id,
      rows,
      included: isOneTimeReason(id) && store.oneTimeReasons.has(id),
      available: isOneTimeReason(id) ? store.oneTimeAvailable[id] : 0,
    };
  }).filter((g) => g.rows.length > 0 || g.included)
);

/** The reason group whose events are listed (one at a time, paged like the main list). */
const openReason = ref<ImportProblem | null>(null);
const openReasonRows = computed<ListRow[]>(() =>
  openReason.value
    ? (store.cannot?.[openReason.value] ?? []).map((r) => ({
        key: r.key,
        draft: displayDraft(r),
        candidate: null,
      }))
    : []
);
const {
  visible: reasonRows,
  canShowMore: reasonCanShowMore,
  canShowLess: reasonCanShowLess,
  showMore: reasonShowMore,
  showLess: reasonShowLess,
} = useExpandableList(openReasonRows, { initial: PAGE, step: PAGE });
function toggleReason(id: ImportProblem): void {
  openReason.value = openReason.value === id ? null : id;
  reasonShowLess();
}
function oneTimeLabel(count: number): string {
  return count === 1
    ? t('calendarFile.oneTime.add.one')
    : fillTemplate(t('calendarFile.oneTime.add.other'), { count });
}
function setOneTime(id: ImportProblem, include: boolean): void {
  if (isOneTimeReason(id)) void store.includeAsOneTime(id, include);
}

// ── Notes under the list ─────────────────────────────────────────────────────

const hasConnections = computed(() =>
  syncStore.connections.some((c) => c.status !== 'disconnecting')
);
const outOfRangeText = computed(() => {
  const n = store.outOfRange;
  if (n === 0) return '';
  return fillTemplate(
    t(n === 1 ? 'calendarFile.review.outOfRange.one' : 'calendarFile.review.outOfRange.other'),
    { count: n, months: store.lookBackMonths }
  );
});
const zoneGuessedText = computed(() => {
  const n = store.zoneGuessed;
  if (n === 0) return '';
  return fillTemplate(
    t(n === 1 ? 'calendarFile.review.zoneGuessed.one' : 'calendarFile.review.zoneGuessed.other'),
    { count: n }
  );
});

// ── Footer and commit ────────────────────────────────────────────────────────

const importLabel = computed(() =>
  store.selectedCount === 1
    ? t('calendarFile.import.one')
    : fillTemplate(t('calendarFile.import.other'), { count: store.selectedCount })
);
const summaryText = computed(() =>
  fillTemplate(t('calendarFile.review.summary'), {
    selected: store.selectedCount,
    total: store.candidates.length,
  })
);
const progressText = computed(() =>
  fillTemplate(t('calendarFile.importing.progress'), { saved: store.saved, total: store.total })
);

const reviewing = computed(() => store.phase === 'reviewing' || store.phase === 'importing');

async function onCommit(): Promise<void> {
  const result = await store.commit();
  switch (result.kind) {
    case 'ok':
      // The done state shows the tally.
      return;
    case 'partial':
      // Already reported by the store; the message under the controls says it too.
      showToast('warning', t('calendarFile.toast.partial'), messageText.value);
      return;
    case 'unverified':
      // The write SUCCEEDED; an info toast, never an error that invites a retry.
      showToast('info', t('calendarFile.toast.saved'), messageText.value);
      return;
    case 'blocked':
      showToast('warning', t('calendarFile.toast.notImported'), messageText.value);
      return;
    case 'capped':
      showToast('warning', t('calendarFile.toast.notImported'), tooManyText.value);
      return;
    case 'rechecked':
      showToast('info', t('calendarFile.toast.notImported'), t('calendarFile.toast.rechecked'));
      return;
    case 'forbidden':
      showToast('info', t('calendarFile.toast.notImported'), t('calendars.readOnly.noNames'));
      return;
    case 'nothing':
      showToast('info', t('calendarFile.toast.nothing'));
      return;
  }
}

function onSeeCalendar(): void {
  close();
  void router.push({ name: PLANNER_ROUTE_NAME });
}

function onSave(): void {
  if (store.phase === 'done') onSeeCalendar();
  else if (store.phase === 'reviewing') void onCommit();
}

const tally = computed(() => {
  const done = store.tally;
  if (!done) return [];
  return [
    { labelKey: 'calendarFile.tally.imported' as const, value: done.events },
    { labelKey: 'calendarFile.tally.already' as const, value: store.alreadyHere.length },
    {
      labelKey: 'calendarFile.tally.leftOut' as const,
      value: Math.max(0, store.candidates.length - done.events),
    },
    { labelKey: 'calendarFile.tally.cannot' as const, value: store.cannotCount },
  ];
});
const doneTitle = computed(() => {
  const n = store.tally?.events ?? 0;
  return n === 1
    ? t('calendarFile.done.title.one')
    : fillTemplate(t('calendarFile.done.title.other'), { count: n });
});

/** A card on the modal body: one step up the ladder from it. */
const CARD_CLASS =
  'dark:bg-surface-raised dark:border-line rounded-2xl border border-[var(--tint-slate-10)] bg-white';
const LABEL_CLASS =
  'font-outfit text-secondary-400 dark:text-ink-faint mb-1.5 text-xs font-semibold tracking-[0.08em] uppercase';
</script>

<template>
  <BeanieFormModal
    :open="open"
    :title="title"
    :icon="glyph"
    :works-when-read-only="store.phase === 'done'"
    :save-label="store.phase === 'done' ? t('calendarFile.done.see') : importLabel"
    :save-ready="store.phase === 'done' || store.canCommit"
    :is-submitting="store.phase === 'importing'"
    :submitting-label="t('calendarFile.importing')"
    save-testid="calendar-file-save"
    @close="close"
    @save="onSave"
  >
    <!-- ── Choose: the store's message, then the device's calendars or a file ── -->
    <p
      v-if="store.phase === 'idle' && messageText"
      :class="IMPORT_NOTICE_CLASS"
      role="alert"
      data-testid="calendar-file-error"
    >
      <span aria-hidden="true">{{ glyph }}</span>
      <span>{{ messageText }}</span>
    </p>

    <!-- `v-show`, not `v-if`, for the phase: the chooser owns calendar permission and the
         person's ticks, which must survive the read (a failed read returns to them, and a
         read refused for permission asks it to check again). Placed BEFORE the phase chain
         so, hidden, it is never the body's last child (`space-y` would pad the end). -->
    <DeviceCalendarChooser
      v-if="props.source === 'device'"
      v-show="store.phase === 'idle'"
      ref="chooser"
      @read="onReadDevice"
    />

    <!-- ── Choose a file ─────────────────────────────────────────────────── -->
    <template v-if="store.phase === 'idle' && props.source === 'file'">
      <div
        class="rounded-3xl border-2 border-dashed px-4 py-6 text-center transition-colors sm:py-8"
        :class="
          isDragging
            ? 'border-primary-500 dark:border-accent-lift bg-[var(--tint-orange-8)]'
            : 'border-secondary-300 dark:border-line-strong dark:bg-surface-raised bg-white'
        "
        data-testid="calendar-file-drop"
        v-bind="dropBindings"
      >
        <div class="text-3xl" aria-hidden="true">{{ CALENDAR_GLYPH }}</div>
        <!-- On a phone there is nothing to drop onto: the zone is just the button. -->
        <p
          class="font-outfit text-secondary-500 dark:text-ink mt-1.5 hidden text-base font-semibold sm:block"
        >
          {{ t('calendarFile.drop.title') }}
        </p>
        <p class="text-secondary-400 dark:text-ink-soft mx-auto mt-1 mb-4 max-w-sm text-sm">
          {{ t('calendarFile.drop.body') }}
        </p>
        <BaseButton data-testid="calendar-file-choose" @click="openPicker">
          {{ t('calendarFile.drop.choose') }}
        </BaseButton>
        <input
          :ref="(el) => (picker.inputRef.value = el as HTMLInputElement)"
          v-bind="picker.bindings"
          data-testid="calendar-file-input"
        />
      </div>

      <div>
        <p :class="LABEL_CLASS">{{ t('calendarFile.howTo') }}</p>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="app in HOW_TO_APPS"
            :key="app.anchor"
            type="button"
            class="font-outfit text-secondary-500 dark:text-ink-soft dark:bg-surface-overlay dark:hover:bg-surface-hover focus-visible:ring-sky-silk-300 rounded-full bg-[var(--tint-slate-5)] px-2.5 py-1 text-xs font-semibold hover:bg-[var(--tint-slate-10)] focus-visible:ring-2 focus-visible:outline-none"
            :data-testid="`calendar-file-howto-${app.anchor}`"
            @click="openHowTo(app.anchor)"
          >
            {{ t(app.labelKey) }}
          </button>
        </div>
      </div>
    </template>

    <!-- ── Reading and checking ──────────────────────────────────────────── -->
    <div
      v-else-if="store.phase === 'reading' || store.phase === 'checking'"
      class="flex flex-col items-center gap-3 py-8 text-center"
      data-testid="calendar-file-busy"
    >
      <BeanieSpinner size="lg" label />
      <p class="text-secondary-400 dark:text-ink-soft text-sm" aria-live="polite">
        {{ store.phase === 'reading' ? t(copy.reading) : t('calendarFile.checking') }}
      </p>
      <!-- The device read is one native call that reports no progress. -->
      <ProgressBar
        v-if="store.phase === 'reading' && props.source === 'file'"
        class="w-full max-w-xs"
        size="md"
        :percent="store.progress * 100"
      />
    </div>

    <!-- ── Importing ─────────────────────────────────────────────────────── -->
    <div
      v-else-if="store.phase === 'importing'"
      class="flex flex-col items-center gap-3 py-8 text-center"
      data-testid="calendar-file-importing"
    >
      <BeanieSpinner size="lg" label />
      <p class="text-secondary-400 dark:text-ink-soft text-sm" aria-live="polite">
        {{ progressText }}
      </p>
      <ProgressBar class="w-full max-w-xs" size="md" :percent="store.progress * 100" />
    </div>

    <!-- ── Done ──────────────────────────────────────────────────────────── -->
    <template v-else-if="store.phase === 'done'">
      <div class="py-2 text-center" data-testid="calendar-file-done">
        <div class="text-4xl" aria-hidden="true">{{ DONE_GLYPH }}</div>
        <p class="font-outfit text-secondary-500 dark:text-ink mt-1 text-lg font-bold">
          {{ doneTitle }}
        </p>
        <p class="text-secondary-400 dark:text-ink-soft mt-1 text-sm">
          {{ t('calendarFile.done.body') }}
        </p>
      </div>
      <dl :class="CARD_CLASS" class="grid grid-cols-[1fr_auto] gap-y-1.5 p-3 text-sm">
        <template v-for="row in tally" :key="row.labelKey">
          <dt class="text-secondary-400 dark:text-ink-soft">{{ t(row.labelKey) }}</dt>
          <dd
            class="font-outfit text-secondary-500 dark:text-ink text-right font-semibold tabular-nums"
          >
            {{ row.value }}
          </dd>
        </template>
      </dl>
    </template>

    <!-- ── Review ────────────────────────────────────────────────────────── -->
    <template v-else-if="reviewing">
      <p
        class="text-secondary-400 dark:text-ink-faint -mt-1 truncate text-xs"
        data-testid="calendar-file-name"
      >
        {{ store.fileName }}
      </p>

      <!-- A connected calendar could not be checked: nothing is imported until it can be. -->
      <div
        v-if="store.blocked"
        :class="IMPORT_NOTICE_CLASS"
        role="alert"
        data-testid="calendar-file-blocked"
      >
        <span aria-hidden="true">{{ glyph }}</span>
        <div class="min-w-0 flex-1 space-y-2.5">
          <p>{{ messageText }}</p>
          <div class="flex flex-wrap gap-2">
            <BaseButton
              variant="secondary"
              size="sm"
              data-testid="calendar-file-retry"
              @click="recheck"
            >
              {{ t('action.tryAgain') }}
            </BaseButton>
            <BaseButton
              v-if="store.blocked.canReconnect"
              size="sm"
              data-testid="calendar-file-reconnect"
              @click="repair('reconnect')"
            >
              {{ t('calendarSync.action.reconnect') }}
            </BaseButton>
            <BaseButton
              v-if="store.blocked.canDisconnect"
              variant="outline"
              size="sm"
              data-testid="calendar-file-disconnect"
              @click="repair('disconnect')"
            >
              {{ t('calendarSync.action.disconnect') }}
            </BaseButton>
          </div>
        </div>
      </div>

      <p
        v-for="notice in reviewNotices"
        :key="notice"
        :class="IMPORT_NOTICE_CLASS"
        role="status"
        data-testid="calendar-file-notice"
      >
        <span aria-hidden="true">{{ glyph }}</span>
        <span>{{ notice }}</span>
      </p>

      <div class="flex flex-wrap gap-x-5 gap-y-3">
        <div>
          <p :class="LABEL_CLASS">{{ t('calendarFile.review.lookBack') }}</p>
          <TogglePillGroup
            :model-value="String(store.lookBackMonths)"
            :options="lookBackOptions"
            data-testid="calendar-file-lookback"
            @update:model-value="onLookBack"
          />
        </div>
        <div class="min-w-0">
          <p :class="LABEL_CLASS">{{ t('calendarFile.review.who') }}</p>
          <FamilyChipPicker
            mode="multi"
            compact
            :all-toggle="!everyone"
            :model-value="pickedMembers"
            @update:model-value="onAssignees"
          />
        </div>
      </div>

      <!-- The three counts are also the filter. -->
      <div class="grid grid-cols-3 gap-2" role="tablist">
        <button
          v-for="tb in tabs"
          :key="tb.id"
          type="button"
          role="tab"
          :aria-selected="tab === tb.id ? 'true' : 'false'"
          class="focus-visible:ring-sky-silk-300 rounded-2xl px-3 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
          :class="
            tab === tb.id
              ? 'border-primary-700 dark:border-accent-lift border-2 bg-[var(--tint-orange-15)]'
              : 'dark:bg-surface-raised dark:border-line dark:hover:bg-surface-hover border border-[var(--tint-slate-10)] bg-white hover:bg-[var(--tint-slate-5)]'
          "
          :data-testid="`calendar-file-tab-${tb.id}`"
          @click="tab = tb.id"
        >
          <span
            class="font-outfit text-secondary-500 dark:text-ink block text-xl leading-tight font-extrabold tabular-nums sm:text-2xl"
            >{{ tb.count }}</span
          >
          <span class="text-secondary-400 dark:text-ink-soft block text-xs leading-snug">{{
            t(tb.labelKey)
          }}</span>
        </button>
      </div>

      <!-- Will import / Already here: one list, grouped by month, paged. -->
      <template v-if="tab !== 'cannot'">
        <div class="flex flex-wrap items-center gap-2">
          <template v-if="tab === 'import' && store.candidates.length > 0">
            <button
              type="button"
              class="font-outfit text-secondary-500 dark:text-ink text-sm font-semibold underline-offset-2 hover:underline"
              data-testid="calendar-file-select-all"
              @click="store.toggleAll(filteredKeys)"
            >
              {{
                filteredAllSelected
                  ? t('calendarImport.deselectAll')
                  : t('calendarImport.selectAll')
              }}
            </button>
            <span class="text-secondary-400 dark:text-ink-faint text-xs tabular-nums">
              {{
                fillTemplate(t('calendarImport.ticked'), {
                  selected: store.selectedCount,
                  total: store.candidates.length,
                })
              }}
            </span>
          </template>
          <SearchField
            v-model="query"
            class="ml-auto"
            :placeholder="t('calendarFile.review.search')"
            :aria-label="t('calendarFile.review.search')"
          />
        </div>

        <p
          v-if="listRows.length === 0"
          class="text-secondary-400 dark:text-ink-soft py-4 text-center text-sm"
          data-testid="calendar-file-empty"
        >
          {{ emptyListText }}
        </p>
        <!-- `overflow-clip`, not `overflow-hidden`: it rounds the corners without becoming a
             scroll container, so the month headers still stick to the modal's scroller. -->
        <div v-else :class="CARD_CLASS" class="overflow-clip" data-testid="calendar-file-list">
          <section v-for="month in months" :key="month.ymd">
            <!-- Opaque, so the sticky header hides the rows sliding under it. -->
            <div
              class="font-outfit bg-secondary-50 dark:bg-surface-hover text-secondary-400 dark:text-ink-faint sticky top-0 z-10 flex justify-between gap-2 px-3 py-1.5 text-xs font-semibold"
            >
              <span>{{ monthLabel(month.ymd) }}</span>
              <span class="tabular-nums">{{ monthCount(month.ymd) }}</span>
            </div>
            <ul class="flex flex-col gap-1 p-1">
              <CalendarImportRow
                v-for="row in month.rows"
                :key="row.key"
                :draft="row.draft"
                :selected="!!row.candidate && store.selectedKeys.has(row.key)"
                :disabled="!row.candidate"
                :date-label="dateLabel(row.draft)"
                stacked
                :data-testid="`calendar-file-row-${row.key}`"
                @toggle="store.toggle(row.key)"
              >
                <template v-if="row.candidate" #chip>
                  <button
                    type="button"
                    class="font-outfit focus-visible:ring-sky-silk-300 inline-flex max-w-[9rem] shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap focus-visible:ring-2 focus-visible:outline-none"
                    :class="chipTone(row.candidate)"
                    :aria-label="chipAria(row.candidate)"
                    aria-haspopup="dialog"
                    data-testid="calendar-file-category"
                    @click="pickerKey = row.key"
                  >
                    <span aria-hidden="true">{{
                      ACTIVITY_EMOJI_MAP[categoryOf(row.candidate)] ?? ''
                    }}</span>
                    <span class="truncate">{{ categoryLabel(categoryOf(row.candidate)) }}</span>
                  </button>
                </template>
              </CalendarImportRow>
            </ul>
          </section>
          <ShowMoreToggle
            class="w-full"
            :can-show-more="canShowMore"
            :can-show-less="canShowLess"
            :more-label="t('action.showMore')"
            @show-more="showMore"
            @show-less="showLess"
          />
        </div>
      </template>

      <!-- Can't import: reasons grouped and counted, with the one recovery that exists. -->
      <template v-else>
        <p
          v-if="reasonGroups.length === 0"
          class="text-secondary-400 dark:text-ink-soft py-4 text-center text-sm"
        >
          {{ t('calendarFile.review.noneCannot') }}
        </p>
        <div
          v-else
          :class="CARD_CLASS"
          class="dark:divide-line divide-y divide-[var(--tint-slate-10)]"
        >
          <div
            v-for="group in reasonGroups"
            :key="group.id"
            class="p-3"
            :data-testid="`calendar-file-reason-${group.id}`"
          >
            <div class="flex items-center gap-3">
              <span
                class="font-outfit text-secondary-500 dark:text-ink w-8 shrink-0 text-center text-lg font-extrabold tabular-nums"
                >{{ group.rows.length }}</span
              >
              <div class="min-w-0 flex-1">
                <p class="font-outfit text-secondary-500 dark:text-ink text-sm font-semibold">
                  {{ t(REASON_KEYS[group.id].title) }}
                </p>
                <p class="text-secondary-400 dark:text-ink-soft text-xs">
                  {{
                    group.included
                      ? t('calendarFile.oneTime.included')
                      : t(REASON_KEYS[group.id].desc)
                  }}
                </p>
              </div>
            </div>
            <div class="mt-2 flex flex-wrap justify-end gap-2">
              <BaseButton
                v-if="group.included"
                variant="outline"
                size="sm"
                data-testid="calendar-file-one-time-remove"
                @click="setOneTime(group.id, false)"
              >
                {{ t('calendarFile.oneTime.remove') }}
              </BaseButton>
              <BaseButton
                v-else-if="group.available > 0"
                variant="secondary"
                size="sm"
                data-testid="calendar-file-one-time"
                @click="setOneTime(group.id, true)"
              >
                {{ oneTimeLabel(group.available) }}
              </BaseButton>
              <BaseButton
                v-if="group.rows.length > 0"
                variant="ghost"
                size="sm"
                :aria-expanded="openReason === group.id ? 'true' : 'false'"
                :data-testid="`calendar-file-reason-toggle-${group.id}`"
                @click="toggleReason(group.id)"
              >
                {{
                  openReason === group.id
                    ? t('calendarFile.reason.hide')
                    : t('calendarFile.reason.show')
                }}
              </BaseButton>
            </div>
            <ul v-if="openReason === group.id" class="mt-2 flex flex-col gap-1">
              <CalendarImportRow
                v-for="row in reasonRows"
                :key="row.key"
                :draft="row.draft"
                :selected="false"
                disabled
                :date-label="dateLabel(row.draft)"
                stacked
              />
            </ul>
            <ShowMoreToggle
              v-if="openReason === group.id"
              class="w-full"
              :can-show-more="reasonCanShowMore"
              :can-show-less="reasonCanShowLess"
              :more-label="t('action.showMore')"
              @show-more="reasonShowMore"
              @show-less="reasonShowLess"
            />
          </div>
        </div>
      </template>

      <div
        v-if="store.incomplete || outOfRangeText || zoneGuessedText || hasConnections"
        class="text-secondary-400 dark:text-ink-soft dark:bg-surface-overlay space-y-1 rounded-2xl bg-[var(--tint-slate-5)] px-3 py-2.5 text-xs leading-snug"
        data-testid="calendar-file-notes"
      >
        <p v-if="store.incomplete" data-testid="calendar-file-incomplete">
          {{ t('calendarFile.review.incomplete') }}
        </p>
        <p v-if="outOfRangeText">{{ outOfRangeText }}</p>
        <p v-if="zoneGuessedText">{{ zoneGuessedText }}</p>
        <p v-if="hasConnections">{{ t('calendarFile.review.googleNote') }}</p>
      </div>
    </template>

    <!-- Choosing, reading and checking have no primary action: Cancel only. -->
    <template v-if="!reviewing && store.phase !== 'done'" #footer>
      <div class="flex justify-end">
        <BaseButton variant="ghost" data-testid="calendar-file-cancel" @click="close">
          {{ t('action.cancel') }}
        </BaseButton>
      </div>
    </template>

    <template v-if="reviewing" #footer-start>
      <span
        class="text-secondary-400 dark:text-ink-soft hidden min-w-0 flex-1 text-xs sm:block"
        data-testid="calendar-file-summary"
        >{{ summaryText }}</span
      >
    </template>
    <template v-else-if="store.phase === 'done'" #footer-start>
      <BaseButton
        variant="secondary"
        class="flex-1"
        data-testid="calendar-file-done-close"
        @click="close"
      >
        {{ t('action.done') }}
      </BaseButton>
    </template>
  </BeanieFormModal>

  <!-- ONE category picker, opened for the active row; occasions are never applied in bulk. -->
  <BaseModal
    :open="pickerKey !== null"
    layer="overlay"
    size="lg"
    :title="t('calendarFile.review.categoryTitle')"
    @close="pickerKey = null"
  >
    <ActivityCategoryPicker
      v-if="pickerKey !== null"
      :model-value="pickerValue"
      exclude-occasions
      @update:model-value="onPickCategory"
    />
  </BaseModal>
</template>
