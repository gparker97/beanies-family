<script setup lang="ts">
/**
 * DEV-ONLY browser harness for the calendar import review (#94).
 *
 * The real screen sits behind a Google OAuth connection, so it cannot be reached
 * from an automated browser run. This seeds the import store with fixture
 * candidates and opens the drawer, so the things that only a real browser can
 * answer are actually answerable: row height at 200 rows, sticky day headers and
 * action bar, truncation, dark mode, and phone width.
 *
 * `?mode=file` opens the calendar FILE import review instead (plan 2026-12-03), seeded with
 * a synthetic plan of about 3,000 candidates, so paging, month headers, the count tabs,
 * search, the category picker, phone width, dark mode and Large mode can be checked at
 * scale without a real file. Committing from it is not supported (nothing was read).
 *
 * Same pattern and same DEV gate as `/dev/worker-spike`. It is stripped from
 * production builds and is not reachable from any nav.
 */
import { nextTick, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import CalendarImportModal from '@/components/settings/CalendarImportModal.vue';
import CalendarFileImportModal from '@/components/settings/CalendarFileImportModal.vue';
import { useCalendarImportStore } from '@/stores/calendarImportStore';
import { useCalendarFileImportStore } from '@/stores/calendarFileImportStore';
import type { ImportCandidate } from '@/utils/calendar/planImport';
import type { FileImportCandidate, FileImportPlan } from '@/utils/calendar/planFileImport';
import type { RangedImportEvent } from '@/utils/calendar/ics/toImportEvents';
import type { ActivityCategory, CreateFamilyActivityInput } from '@/types/models';

const open = ref(false);
const fileOpen = ref(false);
const fileMode = useRoute().query.mode === 'file';

const TITLES = [
  'Joey swimming',
  'Parents evening, Year 4',
  'Ollie football',
  'Piano lesson',
  'School photos',
  'Dentist',
  'Standup',
  'Ollie orthodontist',
  'Swimming gala',
  'Cub scouts',
];

function draft(title: string, date: string, allDay: boolean): CreateFamilyActivityInput {
  return {
    title,
    date,
    isAllDay: allDay,
    ...(allDay ? {} : { startTime: '16:00', endTime: '16:45' }),
    recurrence: 'none',
    category: 'other_activity',
    feeSchedule: 'none',
    reminderMinutes: 0,
    isActive: true,
    createdBy: 'm1',
    assigneeIds: ['m1'],
  } as CreateFamilyActivityInput;
}

/** 60 candidates across ~20 days, so scrolling and sticky headers are exercised. */
function makeCandidates(): ImportCandidate[] {
  const out: ImportCandidate[] = [];
  for (let i = 0; i < 60; i++) {
    const day = 15 + Math.floor(i / 3);
    const date = `2026-09-${String(day).padStart(2, '0')}`;
    const title = TITLES[i % TITLES.length];
    const mode = i % 5;
    out.push({
      googleEventId: `g-${i}`,
      connectionId: 'c1',
      calendarId: 'dest',
      calendarLabel: 'Greg Brambleworth',
      outcome: mode === 1 ? 'copy' : mode === 3 ? 'unsupported-recurrence' : 'adopt',
      origin: mode === 0 || mode === 2 || mode === 4 ? 'adopted' : 'external',
      alreadyImported: i === 9,
      draft: {
        ...draft(title, date, i % 7 === 0),
        ...(i % 4 === 0 ? { location: 'Katong Swimming Complex' } : {}),
        // A real `rule`, because the repeat chip now renders through the canonical
        // `useRecurrenceLabel` rather than a string the planner used to invent.
        ...(mode === 0
          ? {
              recurrence: 'weekly' as const,
              rule: {
                unit: 'week' as const,
                interval: 1,
                weekdays: [2],
                end: { kind: 'never' as const },
              },
            }
          : mode === 2
            ? {
                recurrence: 'biweekly' as const,
                rule: {
                  unit: 'week' as const,
                  interval: 2,
                  weekdays: [4],
                  end: { kind: 'never' as const },
                },
              }
            : {}),
      },
    });
  }
  return out;
}

/** A synthetic file-import plan: ~3,000 candidates over 15 months, plus the side lists. */
function makeFilePlan(): FileImportPlan {
  const categories: ActivityCategory[] = ['other_activity', 'swimming', 'piano', 'doctor'];
  const event = (title: string, ymd: string | null) =>
    ({ summary: title, startYmd: ymd, outOfRange: false }) as unknown as RangedImportEvent;
  const candidates: FileImportCandidate[] = [];
  const start = new Date(2025, 9, 1);
  for (let i = 0; i < 3000; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + Math.floor(i / 7));
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const title = `${TITLES[i % TITLES.length]} ${i + 1}`;
    const base = draft(title, date, i % 9 === 0);
    candidates.push({
      key: `file-${i}`,
      event: event(title, date),
      draft: {
        ...base,
        ...(i % 6 === 0 ? { location: 'Katong Swimming Complex' } : {}),
        ...(i % 11 === 0
          ? {
              recurrence: 'weekly' as const,
              rule: {
                unit: 'week' as const,
                interval: 1,
                weekdays: [d.getDay()],
                end: { kind: 'never' as const },
              },
            }
          : {}),
      } as CreateFamilyActivityInput,
      children: [],
      links: [],
      suggestedCategory: categories[i % categories.length]!,
      oneTime: false,
    });
  }
  const row = (i: number, title: string, ymd: string | null) => ({
    key: `side-${i}`,
    event: event(title, ymd),
    draft: ymd ? (draft(title, ymd, false) as CreateFamilyActivityInput) : null,
  });
  return {
    candidates,
    alreadyHere: Array.from({ length: 38 }, (_, i) =>
      row(i, `Already here ${i + 1}`, '2026-12-10')
    ),
    cannot: {
      'unsupported-repeat': Array.from({ length: 5 }, (_, i) =>
        row(100 + i, `Last Friday club ${i + 1}`, '2026-12-25')
      ),
      canceled: [row(200, 'Canceled recital', '2026-12-18')],
      'no-start': Array.from({ length: 3 }, (_, i) => row(300 + i, `Someday ${i + 1}`, null)),
      'unreadable-times': [],
    },
    oneTimeAvailable: { 'unsupported-repeat': 5 },
    outOfRange: 825,
    zoneGuessed: 2,
    duplicateUids: 0,
    matched: 0,
    ownByNotes: 0,
  };
}

onMounted(async () => {
  if (fileMode) {
    const fileStore = useCalendarFileImportStore();
    fileOpen.value = true;
    // After the modal has mounted and run its own `open()` reset.
    await nextTick();
    fileStore.fileName = 'timetree-family.ics';
    fileStore.plan = makeFilePlan();
    fileStore.phase = 'reviewing';
    return;
  }
  const store = useCalendarImportStore();
  store.$patch({
    phase: 'reviewing',
    candidates: makeCandidates(),
    selectedIds: new Set(
      makeCandidates()
        .filter((c) => !c.alreadyImported)
        .map((c) => c.googleEventId)
    ),
    truncated: true,
    skippedCalendars: [{ id: 'hols', reason: 'forbidden' }],
  });
  open.value = true;
});
</script>

<template>
  <div class="p-6" data-testid="import-harness">
    <CalendarImportModal v-if="open" :open="true" connection-id="c1" @close="open = false" />
    <CalendarFileImportModal v-if="fileOpen" v-model:open="fileOpen" />
  </div>
</template>
