/**
 * The calendar import from a FILE (.ics, plan 2026-12-03, section 6) or from the calendars
 * on this DEVICE (Apple Calendar on an iPhone or iPad, plan 2026-12-09 section 4, #160):
 * read, check, review, commit. Both sources run through this one store, review and import
 * identity; `open(source)` picks the source and nothing else sets it.
 *
 * Mirrors `calendarImportStore` (the Google import) and `statementImportStore`: a pure
 * planner (`planFileImport`), this store holding the phases and the person's choices, an
 * atomic repository write (`createFileImportedActivities`), and a modal rendering from here.
 *
 * Phases: `idle` (choose a file, or the device's calendars) → `reading` → `checking` (each
 * connected calendar is read once so an event already there is linked, never pushed twice)
 * → `reviewing` → `importing` → `done`. An open file picker is not state, and neither is
 * calendar permission: the chooser's `useDeviceCalendarAccess` owns that, and this store
 * only reports a read refused for it (`chooseDeviceCalendars` resolves `not-authorized`).
 *
 * The two sources differ only in how events are read: a file is tokenized (`readIcs`); the
 * device is read once through the `DeviceCalendar` plugin and its records adapted
 * (`deviceEventsToIcsEvents`). Both meet at `readIcsEvents`, then `acceptRead` and
 * `planAndCheck`. Strings that need the source's noun come from `IMPORT_SOURCE_COPY`.
 *
 * ## The one hard refusal
 * If a connected calendar cannot be read, or the read is truncated, the import does not
 * proceed past review (`blocked`). Importing blind is the one path that could duplicate
 * events (an older build pushes every unlinked activity), so it is refused rather than
 * warned about. The block names the calendar and who connected it, and says whether this
 * viewer may reconnect or disconnect it, so the modal can offer Try again / Reconnect /
 * Disconnect.
 *
 * ## Writing
 * In chunks of `COMMIT_CHUNK_SIZE` activities, a master and its override children always in
 * the same chunk, every chunk stamped with ONE `importedAt`, the import record in the first
 * chunk written. Ids are derived from the event UID, so a failure midway leaves a consistent
 * partial import that committing again (or choosing the same file again) completes.
 *
 * Telemetry: surface `calendar-import`, `kind` = the source (`file` or `device`) on every
 * event, allowlisted keys only. Never a file name, a calendar title, a UID or any event
 * content. The `file_*` event names are kept for both sources (telemetry continuity); the
 * device read adds `device_read` and `device_read_failed`.
 */

import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';

import {
  COMMIT_CHUNK_SIZE,
  DEFAULT_LOOK_BACK_MONTHS,
  LOOK_BACK_MONTH_OPTIONS,
  MAX_FILE_EVENTS,
  MAX_IMPORT_ACTIVITIES,
  type LookBackMonths,
} from '@/constants/calendarFileImport';
import { IMPORT_SOURCE_COPY, type ImportSource } from '@/constants/calendarImportSource';
import { getAllActivities } from '@/services/automerge/repositories/activityRepository';
import {
  createFileImportedActivities,
  getAllCalendarConnections,
  getAllCalendarEventLinks,
  ImportNotVisibleError,
} from '@/services/automerge/repositories/calendarRepository';
import { trackFeature } from '@/services/analytics/plausible';
import { CalendarApiError, type SourceEvent } from '@/services/calendar/CalendarClient';
import {
  DeviceCalendar,
  deviceCalendarErrorCode,
  type DeviceCalendarInfo,
  type ReadDeviceEventsResult,
} from '@/services/native/deviceCalendarPlugin';
import {
  clientFor,
  destinationCalendarOf,
  ownEventIdRules,
  supportedCalendarRecords,
} from '@/services/calendar/providers/registry';
import { logEvent } from '@/services/telemetry';
import type { UIStringKey } from '@/services/translation/uiStrings';
import { useActivityStore } from '@/stores/activityStore';
import { useAuthStore } from '@/stores/authStore';
import { useFamilyContextStore } from '@/stores/familyContextStore';
import { useFamilyStore } from '@/stores/familyStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { usePermissions } from '@/composables/usePermissions';
import type {
  ActivityCategory,
  CalendarConnection,
  CalendarFileSourceApp,
  UUID,
} from '@/types/models';
import { canViewerRepair, resolveConnectionOwner } from '@/utils/calendar/connectionOwner';
import {
  deviceEventsToIcsEvents,
  type DeviceAdapterResult,
} from '@/utils/calendar/device/deviceEventsToIcsEvents';
import { MAX_VALUE_CHARS } from '@/utils/calendar/ics/parseIcs';
import {
  readCalendarFile,
  type CalendarFileRejection,
} from '@/utils/calendar/ics/readCalendarFile';
import {
  readIcs,
  readIcsEvents,
  rejectionFor,
  type ReadIcsResult,
} from '@/utils/calendar/ics/readIcs';
import {
  applyRange,
  capText,
  type ImportEvent,
  type ImportProblem,
} from '@/utils/calendar/ics/toImportEvents';
import {
  activityCount,
  finalizeCandidates,
  IMPORT_PROBLEMS,
  planFileImport,
  rangeStartYmd,
  remoteCheckWindow,
  type FileImportCandidate,
  type FileImportPlan,
  type FinalizedCandidate,
  type OneTimeReason,
} from '@/utils/calendar/planFileImport';
import { makePushHashContext } from '@/utils/calendar/pushHashContext';
import { addDaysYmd, toISODateString } from '@/utils/date';
import { reportError } from '@/utils/errorReporter';
import { generateUUID } from '@/utils/id';
import * as perfTiming from '@/utils/perfTiming';
import { deviceTimeZone, wallClockInZone, zonedInstant } from '@/utils/timeZone';

const SURFACE = 'calendar-import';

/** The device read's nominal range N (plan 2026-12-09, section 3): back as far as the
 *  review's longest look-back, so every look-back pill re-plans from one read... */
const DEVICE_LOOK_BACK_MONTHS = Math.max(...LOOK_BACK_MONTH_OPTIONS);
/** ...and this far ahead. With the padding the read stays well inside EventKit's four-year
 *  limit on one predicate (it silently matches no more than that). */
const DEVICE_LOOK_AHEAD_MONTHS = 24;
/** Days added on each side of N for the native read, so an occurrence overlapping an edge
 *  is still returned and the adapter's edges are complete. */
const DEVICE_READ_PAD_DAYS = 2;
/** Most characters of calendar titles kept as the import's name. */
const DEVICE_NAME_MAX_CHARS = 80;

/** How a device read ended, for the chooser. `ok`: the calendars were read (review follows,
 *  or the empty message when they held nothing). `not-authorized`: calendar permission was
 *  withdrawn, so the chooser re-checks. `stale`: none of the chosen calendars is on the device
 *  any more, so the chooser lists them again (a message says so). `failed`: anything else (a message says why), or a
 *  newer run or a close overtook this one. */
export type DeviceReadOutcome = 'ok' | 'not-authorized' | 'stale' | 'failed';

export type FileImportPhase = 'idle' | 'reading' | 'checking' | 'reviewing' | 'importing' | 'done';

/** A message for the person: a `calendarFile.*` key and its `{placeholder}` values. */
export interface FileImportMessage {
  key: UIStringKey;
  params?: Record<string, string | number>;
}

/** A connected calendar that could not be checked, so the import waits (plan section 3). */
export interface RemoteCheckBlock {
  connectionId: string;
  /** The destination calendar's name, else the account address. */
  calendarName: string;
  accountEmail: string;
  connectedBy: UUID | null;
  /** The connecting member's name, or null when unknown. */
  connectedByName: string | null;
  /** `truncated`, or the `CalendarApiError` kind (`unknown` for anything else). */
  errorCode: string;
  /** This viewer may run Reconnect (`canViewerRepair`). */
  canReconnect: boolean;
  /** This viewer may disconnect it (manage-pod, or they connected it). */
  canDisconnect: boolean;
}

/** What a finished import brought in, for the done state. */
export interface FileImportTally {
  /** Events (masters) imported. */
  events: number;
  /** Override children (skipped dates and edited occurrences) written with them. */
  children: number;
  /** Events linked to one already in a connected calendar. */
  linked: number;
  /** Events brought in as one-time. */
  oneTime: number;
}

export type FileCommitResult =
  | { kind: 'ok'; tally: FileImportTally }
  /** A chunk failed; `saved` activities are in, the rest are not. Committing again (or
   *  choosing the same file again) finishes it. */
  | { kind: 'partial'; saved: number; total: number }
  /** A chunk committed but is not visible yet. Retrying is safe (derived ids). */
  | { kind: 'unverified'; saved: number; total: number }
  /** A connected calendar could not be checked. */
  | { kind: 'blocked' }
  /** More activities selected than one import may write. */
  | { kind: 'capped' }
  /** The connected calendars changed since the check; the store re-checked instead. */
  | { kind: 'rechecked' }
  /** This viewer cannot manage the pod. */
  | { kind: 'forbidden' }
  /** Nothing to do (wrong phase, nothing ticked). */
  | { kind: 'nothing' };

/** The rejections only a file can meet; `unreadable` and `empty` name the source, so they
 *  come from `IMPORT_SOURCE_COPY`. */
const FILE_REJECTION_KEYS: Record<
  Exclude<CalendarFileRejection, 'unreadable' | 'empty'>,
  UIStringKey
> = {
  'not-calendar': 'calendarFile.error.notCalendar',
  'too-large': 'calendarFile.error.tooLarge',
};

type ReadOk = Extract<ReadIcsResult, { kind: 'ok' }>;

/** The first instant of `ymd` in `zone`, as epoch milliseconds. A zone this engine cannot
 *  resolve falls back to UTC midnight: the read is padded by days, so hours cannot matter. */
function dayStartMs(ymd: string, zone: string): number {
  return zonedInstant(ymd, '00:00', zone) ?? Date.parse(`${ymd}T00:00:00Z`);
}

/** What the last remote check read, so a re-plan inside its window needs no second read. */
interface CheckedRemote {
  connectionIds: string[];
  timeMin: string;
  timeMax: string;
  remote: Record<string, SourceEvent[]>;
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** Group finalized candidates into chunks of about `size` activities, never splitting one. */
function chunkCandidates(
  list: readonly FinalizedCandidate[],
  size: number
): FinalizedCandidate[][] {
  const chunks: FinalizedCandidate[][] = [];
  let current: FinalizedCandidate[] = [];
  let count = 0;
  for (const c of list) {
    if (current.length > 0 && count + c.entries.length > size) {
      chunks.push(current);
      current = [];
      count = 0;
    }
    current.push(c);
    count += c.entries.length;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export const useCalendarFileImportStore = defineStore('calendarFileImport', () => {
  const { canManagePod } = usePermissions();

  /** Where events come from. Set ONLY by `open(source)`; logs and messages read it. */
  const source = ref<ImportSource>('file');
  const phase = ref<FileImportPhase>('idle');
  /** 0 to 1 while reading or importing. */
  const progress = ref(0);
  const fileName = ref<string | null>(null);
  const sourceApp = ref<CalendarFileSourceApp | null>(null);
  /** The file ended inside an open event (a cut-off download): the review says so. */
  const incomplete = ref(false);
  /** The message to show (an error, or a partial-save notice). */
  const message = ref<FileImportMessage | null>(null);
  const blocked = ref<RemoteCheckBlock | null>(null);
  const lookBackMonths = ref<LookBackMonths>(DEFAULT_LOOK_BACK_MONTHS);
  const plan = shallowRef<FileImportPlan | null>(null);
  /** Unticked candidate keys. Kept as the EXCLUSIONS so a re-plan (a new look-back, a
   *  one-time group brought in) ticks new rows and keeps the person's unticks. */
  const deselected = ref<Set<string>>(new Set());
  const categoryOverrides = ref<Record<string, ActivityCategory>>({});
  /** Who the events are for. Empty = Everyone (the whole family). */
  const assigneeIds = ref<UUID[]>([]);
  const oneTimeReasons = ref<Set<OneTimeReason>>(new Set());
  /** Activities saved so far in the current commit, and the total it will write. */
  const saved = ref(0);
  const total = ref(0);
  const tally = ref<FileImportTally | null>(null);

  // Not reactive: inputs the planner re-reads, and the in-flight bookkeeping.
  let readEvents: ImportEvent[] | null = null;
  let homeZone = deviceTimeZone();
  let memberId: UUID | null = null;
  let checked: CheckedRemote | null = null;
  let controller: AbortController | null = null;
  /** Bumped by every new file and every reset, so a stale async step never lands. */
  let generation = 0;
  /** The import batch being written, kept across a retry in this session so the remainder
   *  joins the same record and timestamp. */
  let pending: { importId: UUID; importedAt: string; recordWritten: boolean } | null = null;

  // ── Getters ──────────────────────────────────────────────────────────────

  const candidates = computed<FileImportCandidate[]>(() => plan.value?.candidates ?? []);
  const alreadyHere = computed(() => plan.value?.alreadyHere ?? []);
  const cannot = computed(() => plan.value?.cannot ?? null);
  const cannotCount = computed(() =>
    IMPORT_PROBLEMS.reduce((n, r) => n + (plan.value?.cannot[r].length ?? 0), 0)
  );
  const outOfRange = computed(() => plan.value?.outOfRange ?? 0);
  const zoneGuessed = computed(() => plan.value?.zoneGuessed ?? 0);
  const oneTimeAvailable = computed(
    () => plan.value?.oneTimeAvailable ?? { 'unsupported-repeat': 0 }
  );
  const selectedKeys = computed(
    () => new Set(candidates.value.filter((c) => !deselected.value.has(c.key)).map((c) => c.key))
  );
  const selectedCandidates = computed(() =>
    candidates.value.filter((c) => !deselected.value.has(c.key))
  );
  const selectedCount = computed(() => selectedCandidates.value.length);
  /** Activities the ticked rows write: each event plus its override children. */
  const selectedActivityCount = computed(() => activityCount(selectedCandidates.value));
  const overCap = computed(() => selectedActivityCount.value > MAX_IMPORT_ACTIVITIES);
  const allSelected = computed(
    () => candidates.value.length > 0 && selectedCount.value === candidates.value.length
  );
  const canCommit = computed(
    () =>
      phase.value === 'reviewing' &&
      blocked.value === null &&
      selectedCount.value > 0 &&
      !overCap.value
  );

  /** The category a row will be written with: the person's choice, else the guess. */
  function categoryFor(key: string): ActivityCategory | undefined {
    return (
      categoryOverrides.value[key] ?? candidates.value.find((c) => c.key === key)?.suggestedCategory
    );
  }

  // ── Telemetry helpers ────────────────────────────────────────────────────

  function log(
    level: 'info' | 'warn' | 'error',
    action: string,
    context: Record<string, unknown> = {}
  ) {
    logEvent({
      level,
      surface: SURFACE,
      message: action,
      context: { action, kind: source.value, ...context },
    });
  }

  // ── Lifecycle ────────────────────────────────────────────────────────────

  function clearReview(): void {
    plan.value = null;
    deselected.value = new Set();
    categoryOverrides.value = {};
    oneTimeReasons.value = new Set();
    blocked.value = null;
    message.value = null;
    tally.value = null;
    saved.value = 0;
    total.value = 0;
    progress.value = 0;
    readEvents = null;
    checked = null;
    pending = null;
    incomplete.value = false;
  }

  function reset(): void {
    controller?.abort();
    controller = null;
    generation += 1;
    clearReview();
    phase.value = 'idle';
    fileName.value = null;
    sourceApp.value = null;
    assigneeIds.value = [];
    lookBackMonths.value = DEFAULT_LOOK_BACK_MONTHS;
  }

  /** Start a fresh import from `from` (the modal opening). The only place the source is set. */
  function open(from: ImportSource = 'file'): void {
    reset();
    source.value = from;
  }

  /** Back to choosing (a file, or the device's calendars), with a message or none. */
  function failToChoose(msg: FileImportMessage | null): void {
    clearReview();
    message.value = msg;
    phase.value = 'idle';
  }

  /** The message for a read rejection, in this source's words where it names the source. */
  function rejectionKey(rejection: CalendarFileRejection): UIStringKey {
    return rejection === 'unreadable' || rejection === 'empty'
      ? IMPORT_SOURCE_COPY[source.value][rejection]
      : FILE_REJECTION_KEYS[rejection];
  }

  function reject(rejection: CalendarFileRejection, errorCode: string): void {
    log('warn', 'file_rejected', { error_code: errorCode });
    failToChoose({ key: rejectionKey(rejection) });
  }

  function planFailed(error: unknown, what: string): void {
    reportError({
      surface: SURFACE,
      severity: 'error',
      message: `calendar ${source.value} import: planning failed (${what}); nothing was written`,
      error,
      context: { action: 'file_plan_failed', kind: source.value },
    });
    failToChoose({ key: 'calendarFile.error.generic' });
  }

  /** The family's home zone, resolved once per file; an invalid stored zone is reported. */
  function resolveZone(): string {
    const home = useSettingsStore().resolveHomeTimeZoneNow();
    if (home.invalidStored) {
      logEvent({
        level: 'warn',
        surface: 'home-time-zone',
        message: 'home_time_zone_invalid_stored',
        context: { action: 'invalid-stored', kind: home.source, detail: 'file-import' },
      });
    }
    return home.zone;
  }

  function todayYmd(): string {
    try {
      return wallClockInZone(new Date(), homeZone).ymd;
    } catch {
      // Classified: an engine without this zone falls back to the device date, as
      // `eventTimesToActivityFields` does for event times.
      return toISODateString(new Date()).slice(0, 10);
    }
  }

  function currentRangeStart(): string {
    return rangeStartYmd(todayYmd(), lookBackMonths.value);
  }

  // ── Reading ──────────────────────────────────────────────────────────────

  /** A new read: overtakes any read in flight, clears the last review, shows `reading` under
   *  `label` (the file's name, or the device calendars' titles). */
  function begin(label: string): { mine: number; signal: AbortSignal } {
    controller?.abort();
    const mine = ++generation;
    const ctrl = new AbortController();
    controller = ctrl;
    clearReview();
    fileName.value = label;
    sourceApp.value = null;
    phase.value = 'reading';
    return { mine, signal: ctrl.signal };
  }

  /** The home zone (resolved once per read) and the family id the event ids derive from.
   *  Null after failing back to choose when there is no active family. */
  function readContext(): { homeZone: string; familyId: string } | null {
    homeZone = resolveZone();
    const familyId = useFamilyContextStore().activeFamilyId;
    if (!familyId) {
      planFailed(new Error('no active family to derive ids for'), 'no-family');
      return null;
    }
    return { homeZone, familyId };
  }

  /**
   * The part of finishing a read both sources share: drop a stale or aborted read, report a
   * reader that threw, map a rejection to its message, and keep the events. Null when the
   * read did not succeed (the person is back at choose with a message, or a newer run owns
   * the store). The caller then records its own timing and read log and plans.
   */
  function acceptRead(mine: number, result: ReadIcsResult): ReadOk | null {
    if (mine !== generation || result.kind === 'aborted') return null;
    if (result.kind === 'error') {
      if (result.error.kind === 'reader-threw') {
        reportError({
          surface: SURFACE,
          severity: 'error',
          message: `calendar ${source.value} import: the reader threw; nothing was read or written`,
          error: result.cause,
          context: { action: 'file_parse_failed', kind: source.value },
        });
        failToChoose({ key: rejectionKey('unreadable') });
        return null;
      }
      reject(rejectionFor(result.error.kind), result.error.kind);
      return null;
    }
    sourceApp.value = result.sourceApp;
    incomplete.value = result.incomplete;
    readEvents = result.events;
    return result;
  }

  /** Read a chosen (or dropped) file, then check and plan. Never rejects. */
  async function chooseFile(file: File): Promise<void> {
    const { mine, signal } = begin(file.name);

    const read = await readCalendarFile(file);
    if (mine !== generation) return;
    if (read.kind !== 'ok') {
      if (read.kind === 'unreadable') reject('unreadable', read.errorCode);
      else reject(read.kind, read.kind);
      return;
    }

    const context = readContext();
    if (!context) return;

    const started = performance.now();
    const result = await readIcs(read.text, {
      ...context,
      signal,
      onProgress: (f) => {
        if (mine === generation) progress.value = f;
      },
    });
    const ok = acceptRead(mine, result);
    if (!ok) return;

    perfTiming.record('calendar-file.parse', performance.now() - started, {
      perf_doc_bytes: read.bytes,
      perf_entity_count: ok.eventCount,
    });
    const droppedExceptions = ok.events.reduce((n, e) => n + e.droppedExceptions, 0);
    log('info', 'file_read', {
      // Counts only, in the existing `detail` key: a cut-off file, unsplittable lines and
      // skipped/edited dates that named no real occurrence, so a "some events are missing"
      // report can be triaged from the logs.
      detail: `${ok.sourceApp}|incomplete:${ok.incomplete ? 1 : 0}|skipped_lines:${ok.skippedLines}|dropped_exceptions:${droppedExceptions}`,
      count: ok.eventCount,
      format: 'ics',
    });
    await planAndCheck(mine);
  }

  /** A device read that failed: reported (a fixed code, counts only), then back to choose
   *  with the unreadable message. */
  function deviceReadFailed(
    errorCode: string,
    error: unknown,
    extra: Record<string, unknown> = {}
  ): DeviceReadOutcome {
    reportError({
      surface: SURFACE,
      severity: 'error',
      message: `calendar ${source.value} import: the device read failed (${errorCode}); nothing was read or written`,
      error,
      context: {
        action: 'device_read_failed',
        kind: source.value,
        error_code: errorCode,
        ...extra,
      },
    });
    failToChoose({ key: rejectionKey('unreadable') });
    return 'failed';
  }

  /**
   * Read the chosen calendars on this device once (plan 2026-12-09, section 4), then check
   * and plan exactly as for a file. Never rejects.
   *
   * The read covers the nominal range N (12 months back to 24 ahead, in home-zone dates)
   * padded by two days each side; the look-back pills then re-plan from what was read. The
   * native read cannot be cancelled: closing or a newer run discards its result (the
   * generation is checked after the read, after the adapter and in `acceptRead`). There is
   * no progress during the native read; it reports none.
   */
  async function chooseDeviceCalendars(
    calendars: readonly DeviceCalendarInfo[]
  ): Promise<DeviceReadOutcome> {
    // The import's name: its calendars' titles (an untitled calendar adds nothing; the
    // Imported group shows its own name for a record with none).
    const titles = calendars
      .map((c) => (typeof c.title === 'string' ? c.title.trim() : ''))
      .filter(Boolean);
    const { mine, signal } = begin(capText(titles.join(', '), DEVICE_NAME_MAX_CHARS));
    const context = readContext();
    if (!context) return 'failed';

    const today = todayYmd();
    const rangeStart = rangeStartYmd(today, DEVICE_LOOK_BACK_MONTHS);
    const rangeEnd = rangeStartYmd(today, -DEVICE_LOOK_AHEAD_MONTHS);
    const started = performance.now();

    let read: ReadDeviceEventsResult;
    try {
      read = await DeviceCalendar.readEvents({
        calendarIds: calendars.map((c) => c.id),
        startMs: dayStartMs(addDaysYmd(rangeStart, -DEVICE_READ_PAD_DAYS), context.homeZone),
        // Exclusive: the first instant after the last padded day.
        endMs: dayStartMs(addDaysYmd(rangeEnd, DEVICE_READ_PAD_DAYS + 1), context.homeZone),
        maxRecords: MAX_FILE_EVENTS,
        maxTextChars: MAX_VALUE_CHARS,
      });
    } catch (error) {
      if (mine !== generation) return 'failed';
      const code = deviceCalendarErrorCode(error);
      if (code === 'not-authorized') {
        // Permission withdrawn since the chooser listed the calendars. Not an error to page
        // on: the chooser re-checks and shows the refused screen with its way to Settings.
        log('warn', 'device_read_failed', { error_code: code });
        failToChoose(null);
        return 'not-authorized';
      }
      if (code === 'no-calendars') {
        // Every ticked calendar has left the device since the list was shown (an account
        // removed, a calendar deleted by sync). Trying again cannot work until the list is
        // read again, so the chooser re-lists; nothing here is ours to page on.
        log('warn', 'device_read_failed', { error_code: code, count: calendars.length });
        failToChoose({ key: 'calendarDevice.error.changed' });
        return 'stale';
      }
      return deviceReadFailed(code, error);
    }
    if (mine !== generation) return 'failed';

    // `registerPlugin` is an unchecked cast: a reply without a record list is a plugin/JS
    // mismatch, shown as unreadable rather than as an empty calendar.
    const reply = read as Partial<ReadDeviceEventsResult> | null | undefined;
    const records: readonly unknown[] | null = Array.isArray(reply?.records) ? reply.records : null;
    const missing = Number.isInteger(reply?.missingCalendars) ? Number(reply?.missingCalendars) : 0;
    const readTail = `missing_calendars:${missing}|calendars:${calendars.length}`;
    if (!records) {
      return deviceReadFailed('malformed', new Error('the device read returned no record list'));
    }

    if (reply?.truncated) {
      // A cut-off read is never planned: missing occurrences would turn into skipped ones.
      log('warn', 'device_read_failed', {
        error_code: 'truncated',
        count: records.length,
        detail: readTail,
      });
      failToChoose({ key: 'calendarDevice.error.tooMany' });
      return 'failed';
    }

    if (records.length === 0) {
      log('info', 'device_read', { count: 0, format: 'eventkit', detail: readTail });
      failToChoose({ key: rejectionKey('empty') });
      return 'ok';
    }

    let adapted: DeviceAdapterResult;
    try {
      adapted = deviceEventsToIcsEvents(records, {
        homeZone: context.homeZone,
        rangeStartYmd: rangeStart,
        rangeEndYmd: rangeEnd,
      });
    } catch (error) {
      // Classified: the adapter throws only on a bug; it is reported as the reader throwing.
      acceptRead(mine, { kind: 'error', error: { kind: 'reader-threw' }, cause: error });
      return 'failed';
    }
    if (mine !== generation) return 'failed';
    const statsDetail = `${Object.entries(adapted.stats)
      .map(([k, n]) => `${k}:${n}`)
      .join('|')}|${readTail}`;
    if (adapted.stats.malformed === records.length) {
      // Every record failed validation: a Swift serialisation slip, not an empty calendar.
      return deviceReadFailed('malformed', new Error('every device record was malformed'), {
        count: records.length,
        detail: statsDetail,
      });
    }
    const result = await readIcsEvents(
      adapted.events,
      { sourceApp: 'apple', eventCount: adapted.events.length, incomplete: false, skippedLines: 0 },
      { ...context, signal }
    );
    const ok = acceptRead(mine, result);
    if (!ok) return 'failed';

    perfTiming.record('calendar-device.read', performance.now() - started, {
      perf_entity_count: records.length,
    });
    log('info', 'device_read', { count: records.length, format: 'eventkit', detail: statsDetail });
    await planAndCheck(mine);
    return 'ok';
  }

  // ── Checking and planning ────────────────────────────────────────────────

  /** The connections the remote check reads: not mid-disconnect, and of a provider this
   *  build registers (the unknown-provider guard, #157). */
  async function nonDisconnectingConnections(): Promise<CalendarConnection[]> {
    return supportedCalendarRecords(await getAllCalendarConnections(), 'connection').filter(
      (c) => c.status !== 'disconnecting'
    );
  }

  /** Plan from what the pod holds now and what `remote` says the calendars hold. Sync
   *  apart from the projection reads. */
  async function buildPlan(remote: Record<string, SourceEvent[]>): Promise<FileImportPlan> {
    if (!readEvents) throw new Error('no events read');
    if (!memberId) throw new Error('no family member to own the imported activities');
    const [activities, links] = await Promise.all([getAllActivities(), getAllCalendarEventLinks()]);
    return planFileImport({
      events: applyRange(readEvents, currentRangeStart(), homeZone),
      existingActivityIds: new Set(activities.map((a) => a.id)),
      existingLinks: links,
      remoteEventsByConnection: remote,
      ownEventIdRules: ownEventIdRules(),
      defaults: { memberId, homeTimeZone: homeZone },
      oneTimeReasons: oneTimeReasons.value,
    });
  }

  function describeBlock(connection: CalendarConnection, errorCode: string): RemoteCheckBlock {
    const familyStore = useFamilyStore();
    const members = familyStore.members;
    const viewerId = familyStore.currentMemberId ?? null;
    const connectedBy = connection.connectedBy ?? null;
    const verdict = resolveConnectionOwner(
      {
        connectionId: connection.id,
        email: connection.accountEmail,
        connectedBy: connection.connectedBy,
      },
      members
    );
    return {
      connectionId: connection.id,
      calendarName: connection.destinationCalendarName || connection.accountEmail,
      accountEmail: connection.accountEmail,
      connectedBy,
      connectedByName: members.find((m) => m.id === connectedBy)?.name ?? null,
      errorCode,
      canReconnect: canViewerRepair(verdict, viewerId, canManagePod.value),
      canDisconnect: canManagePod.value || (!!connectedBy && connectedBy === viewerId),
    };
  }

  function block(connection: CalendarConnection, errorCode: string): void {
    log('warn', 'file_remote_check_failed', { error_code: errorCode });
    const b = describeBlock(connection, errorCode);
    blocked.value = b;
    message.value = b.connectedByName
      ? {
          key: 'calendarFile.error.calendarUnreadable',
          params: { calendar: b.calendarName, name: b.connectedByName },
        }
      : {
          key: 'calendarFile.error.calendarUnreadableNoName',
          params: { calendar: b.calendarName },
        };
  }

  /** `reanchor-ordinal=2,zone-date-shift=1`: which repeat rule failed, counted, sorted. */
  function refusalCounts(rows: ReadonlyArray<{ event: { repeatRefusal?: string } }>): string {
    const counts = new Map<string, number>();
    for (const { event } of rows) {
      if (event.repeatRefusal) {
        counts.set(event.repeatRefusal, (counts.get(event.repeatRefusal) ?? 0) + 1);
      }
    }
    return [...counts]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([r, n]) => `${r}=${n}`)
      .join(',');
  }

  function logPlan(p: FileImportPlan): void {
    const cannotTotal = IMPORT_PROBLEMS.reduce((n, r) => n + p.cannot[r].length, 0);
    log('info', 'file_plan', {
      count: p.candidates.length,
      detail: `already:${p.alreadyHere.length}|cannot:${cannotTotal}|out_of_range:${p.outOfRange}|zone_guessed:${p.zoneGuessed}|range:${lookBackMonths.value}|duplicate_uids:${p.duplicateUids}|own_by_notes:${p.ownByNotes}`,
    });
    // Which repeat rule failed rides on its reason's own event (the first plan of a file has
    // every refused repeat here, before any is brought in as one-time).
    for (const reason of IMPORT_PROBLEMS) {
      const rows = p.cannot[reason];
      if (rows.length === 0) continue;
      const refusals = refusalCounts(rows);
      log('info', 'file_cannot', {
        error_code: reason,
        count: rows.length,
        ...(refusals ? { detail: `refusals:${refusals}` } : {}),
      });
    }
  }

  /**
   * Read every connected calendar once over the span the plan needs, then plan against it.
   * Ends in `reviewing` (possibly `blocked`), or back at `idle` with a message. Never rejects.
   */
  async function planAndCheck(mine = generation): Promise<void> {
    try {
      memberId = useAuthStore().currentUser?.memberId ?? useFamilyStore().members[0]?.id ?? null;
      blocked.value = null;
      message.value = null;
      const connections = await nonDisconnectingConnections();
      if (mine !== generation) return;

      const base = await buildPlan({});
      if (connections.length === 0) {
        checked = { connectionIds: [], timeMin: '', timeMax: '', remote: {} };
        plan.value = base;
        logPlan(base);
        phase.value = 'reviewing';
        return;
      }

      phase.value = 'checking';
      const window = remoteCheckWindow(base, currentRangeStart(), todayYmd());
      const remote: Record<string, SourceEvent[]> = {};
      let failed: { connection: CalendarConnection; code: string } | null = null;
      for (const connection of connections) {
        try {
          const read = await clientFor(connection).listEventsForImport(
            connection.id,
            destinationCalendarOf(connection),
            window.timeMin,
            window.timeMax,
            // Every event type: a file exported from Google holds out-of-office,
            // focus-time and from-Gmail events too, and one this check cannot see
            // would be pushed back as a duplicate.
            { allEventTypes: true }
          );
          if (read.truncated) {
            failed = { connection, code: 'truncated' };
            break;
          }
          remote[connection.id] = read.events;
        } catch (e) {
          // Classified: the import waits on an unreadable calendar (see the header).
          failed = { connection, code: e instanceof CalendarApiError ? e.kind : 'unknown' };
          break;
        }
      }
      if (mine !== generation) return;

      checked = failed
        ? null
        : {
            connectionIds: connections.map((c) => c.id).sort(),
            timeMin: window.timeMin,
            timeMax: window.timeMax,
            remote,
          };
      const next = await buildPlan(remote);
      if (mine !== generation) return;
      plan.value = next;
      logPlan(next);
      if (failed) {
        block(failed.connection, failed.code);
      } else {
        log('info', 'file_remote_check', {
          count: next.matched,
          detail: `connections:${connections.length}`,
        });
      }
      phase.value = 'reviewing';
    } catch (error) {
      if (mine !== generation) return;
      planFailed(error, 'plan');
    }
  }

  /** Re-plan from the last check, or re-check when the new plan needs a wider read. */
  async function replan(): Promise<void> {
    if (!readEvents) return;
    const mine = generation;
    try {
      if (!checked) {
        await planAndCheck(mine);
        return;
      }
      const next = await buildPlan(checked.remote);
      if (mine !== generation) return;
      if (checked.connectionIds.length > 0) {
        const window = remoteCheckWindow(next, currentRangeStart(), todayYmd());
        if (window.timeMin < checked.timeMin || window.timeMax > checked.timeMax) {
          await planAndCheck(mine);
          return;
        }
      }
      plan.value = next;
    } catch (error) {
      if (mine !== generation) return;
      planFailed(error, 'replan');
    }
  }

  /** Try the remote check again (the blocked state's Try again, or after a reconnect). */
  async function retryCheck(): Promise<void> {
    if (!readEvents) return;
    await planAndCheck(generation);
  }

  // ── Review choices ───────────────────────────────────────────────────────

  async function setRange(months: LookBackMonths): Promise<void> {
    if (months === lookBackMonths.value) return;
    lookBackMonths.value = months;
    if (!readEvents) return;
    const before = plan.value;
    await replan();
    if (plan.value && plan.value !== before) logPlan(plan.value);
  }

  function toggle(key: string): void {
    const next = new Set(deselected.value);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    deselected.value = next;
  }

  /** Tick every key given, or untick them all when every one is already ticked (the
   *  modal passes the visible rows, so select-all follows its filter and search). */
  function toggleAll(keys: readonly string[]): void {
    const next = new Set(deselected.value);
    const allOn = keys.length > 0 && keys.every((k) => !next.has(k));
    for (const k of keys) {
      if (allOn) next.add(k);
      else next.delete(k);
    }
    deselected.value = next;
  }

  function setCategory(key: string, category: ActivityCategory): void {
    const next = { ...categoryOverrides.value };
    const suggested = candidates.value.find((c) => c.key === key)?.suggestedCategory;
    if (category === suggested) delete next[key];
    else next[key] = category;
    categoryOverrides.value = next;
  }

  function setAssignees(ids: readonly UUID[]): void {
    assigneeIds.value = [...new Set(ids)];
  }

  /** Bring a cannot-import reason group in as one-time events (or take it back out). */
  async function includeAsOneTime(reason: OneTimeReason, include = true): Promise<void> {
    const next = new Set(oneTimeReasons.value);
    if (include) next.add(reason);
    else next.delete(reason);
    oneTimeReasons.value = next;
    await replan();
  }

  // ── Commit ───────────────────────────────────────────────────────────────

  async function commit(): Promise<FileCommitResult> {
    const current = plan.value;
    if (phase.value !== 'reviewing' || !current) return { kind: 'nothing' };
    if (!canManagePod.value) {
      // The modal hides the action from these members; reaching here is a UI defect.
      log('warn', 'file_commit_refused', { error_code: 'forbidden' });
      return { kind: 'forbidden' };
    }
    if (blocked.value) return { kind: 'blocked' };
    const picked = selectedCandidates.value;
    if (picked.length === 0) return { kind: 'nothing' };
    const activityTotal = activityCount(picked);
    if (activityTotal > MAX_IMPORT_ACTIVITIES) {
      log('warn', 'file_capped', { count: activityTotal });
      message.value = { key: 'calendarFile.error.tooMany', params: { max: MAX_IMPORT_ACTIVITIES } };
      return { kind: 'capped' };
    }

    // A calendar connected (or disconnected) since the check changes what is already there.
    const mine = generation;
    const nowIds = (await nonDisconnectingConnections()).map((c) => c.id).sort();
    if (mine !== generation) return { kind: 'nothing' };
    if (!checked || !sameIds(nowIds, checked.connectionIds)) {
      await planAndCheck(mine);
      return { kind: 'rechecked' };
    }

    phase.value = 'importing';
    message.value = null;
    progress.value = 0;
    saved.value = 0;
    total.value = activityTotal;
    pending ??= {
      importId: generateUUID(),
      importedAt: toISODateString(new Date()),
      recordWritten: false,
    };
    const batch = pending;
    const importerId = memberId ?? '';

    const finalized = finalizeCandidates(picked, {
      importId: batch.importId,
      categoryOverrides: categoryOverrides.value,
      assigneeIds: assigneeIds.value,
      pushHash: makePushHashContext(),
      lastPushedAt: batch.importedAt,
    });
    const chunks = chunkCandidates(finalized, COMMIT_CHUNK_SIZE);
    const started = performance.now();
    let stage = 0;
    let recordInStage = false;
    /** Activities this commit actually created (ids already present are skipped). */
    let written = 0;
    /** Leftover imported-event links of a removed import that the write deleted. */
    let staleLinksRemoved = 0;

    try {
      for (; stage < chunks.length; stage++) {
        const entries = chunks[stage]!.flatMap((c) => c.entries);
        recordInStage = !batch.recordWritten;
        const created = await createFileImportedActivities(entries, {
          stampedAt: batch.importedAt,
          ...(recordInStage
            ? {
                importRecord: {
                  id: batch.importId,
                  fileName: fileName.value ?? '',
                  sourceApp: sourceApp.value ?? 'other',
                  importedAt: batch.importedAt,
                  importedBy: importerId,
                },
              }
            : {}),
        });
        if (recordInStage) batch.recordWritten = true;
        written += created.activities.length;
        staleLinksRemoved += created.staleLinksRemoved;
        saved.value += entries.length;
        progress.value = saved.value / activityTotal;
      }

      perfTiming.record('calendar-file.commit', performance.now() - started, {
        perf_entity_count: activityTotal,
      });
      const result: FileImportTally = {
        events: picked.length,
        children: activityTotal - picked.length,
        linked: picked.filter((c) => c.links.length > 0).length,
        oneTime: picked.filter((c) => c.oneTime).length,
      };
      log('info', 'file_commit', {
        count: result.events,
        detail: `linked:${result.linked}|children:${result.children}|one_time:${result.oneTime}|chunks:${chunks.length}|stale_links_removed:${staleLinksRemoved}`,
      });
      trackFeature(written > 0 ? result : null, 'activity');
      tally.value = result;
      pending = null;
      phase.value = 'done';
      return { kind: 'ok', tally: result };
    } catch (error) {
      // 🔴 `ImportNotVisibleError` is thrown AFTER the change committed: that chunk IS in.
      const unverified = error instanceof ImportNotVisibleError;
      if (unverified) {
        if (recordInStage) batch.recordWritten = true;
        saved.value += chunks[stage]?.flatMap((c) => c.entries).length ?? 0;
      }
      reportError({
        surface: SURFACE,
        severity: unverified ? 'critical' : 'error',
        message: unverified
          ? `calendar ${source.value} import: chunk ${stage} committed but is not in the projection; ${saved.value} of ${activityTotal} activities written, a retry is safe (derived ids)`
          : `calendar ${source.value} import: chunk ${stage} failed and was not written (the chunk is atomic); ${saved.value} of ${activityTotal} activities written before it`,
        error,
        context: {
          action: 'file_commit_failed',
          kind: source.value,
          error_code: unverified ? 'verify-missing' : 'batch-write-threw',
          stage,
        },
      });
      message.value = {
        key: unverified ? 'calendarFile.error.unverified' : 'calendarFile.error.partial',
        params: { saved: saved.value, total: activityTotal },
      };
      const outcome: FileCommitResult = {
        kind: unverified ? 'unverified' : 'partial',
        saved: saved.value,
        total: activityTotal,
      };
      // What was saved is now "already in beanies"; the rest stays ticked to try again.
      phase.value = 'reviewing';
      const keep = message.value;
      await replan();
      message.value = keep;
      return outcome;
    } finally {
      await useActivityStore().loadActivities();
    }
  }

  return {
    // state
    phase,
    progress,
    fileName,
    sourceApp,
    incomplete,
    message,
    blocked,
    lookBackMonths,
    plan,
    categoryOverrides,
    assigneeIds,
    oneTimeReasons,
    saved,
    total,
    tally,
    // getters
    candidates,
    alreadyHere,
    cannot,
    cannotCount,
    outOfRange,
    zoneGuessed,
    oneTimeAvailable,
    selectedKeys,
    selectedCount,
    selectedActivityCount,
    overCap,
    allSelected,
    canCommit,
    categoryFor,
    // actions
    open,
    chooseFile,
    chooseDeviceCalendars,
    setRange,
    toggle,
    toggleAll,
    setCategory,
    setAssignees,
    includeAsOneTime,
    retryCheck,
    commit,
    reset,
  };
});

export type { ImportProblem, OneTimeReason };
