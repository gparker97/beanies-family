/**
 * CalendarFileImportModal (plan 2026-12-03, section 7): a view over the calendar file import
 * store. The store is a reactive stand-in here (its own suite covers reading, planning and
 * committing); these tests pin what the person sees in each phase and which store action
 * each control calls, including a visible outcome for every `commit()` result. The device
 * source (plan 2026-12-09) swaps the choose step for a stubbed `DeviceCalendarChooser`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { reactive, ref, nextTick } from 'vue';
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils';
import CalendarFileImportModal from '../CalendarFileImportModal.vue';
import { showToast } from '@/composables/useToast';
import { openHelpArticle } from '@/utils/helpLinks';

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, currentLanguage: ref('en') }),
}));
vi.mock('@/composables/useActivityCategoryLabel', () => ({
  useActivityCategoryLabel: () => ({ categoryLabel: (id: string) => `cat:${id}` }),
}));
vi.mock('@/composables/useRecurrenceLabel', () => ({
  useRecurrenceLabel: () => ({ describe: () => 'weekly' }),
}));
vi.mock('@/composables/useLocationOneLine', () => ({
  useLocationOneLine: () => ({ locationOneLine: () => '' }),
}));
vi.mock('@/composables/useToast', () => ({ showToast: vi.fn() }));
vi.mock('@/utils/helpLinks', () => ({
  HELP_PATHS: { importCalendarFile: 'features/import-a-calendar-file' },
  openHelpArticle: vi.fn(),
}));
vi.mock('@/services/sync/capabilities', () => ({ isNative: () => false }));
const push = vi.fn();
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/stores/calendarSyncStore', () => ({
  useCalendarSyncStore: () => syncStore,
}));
vi.mock('@/stores/familyStore', () => ({
  useFamilyStore: () => ({ sortedHumans: [{ id: 'm1' }, { id: 'm2' }] }),
}));
vi.mock('@/stores/calendarFileImportStore', () => ({
  useCalendarFileImportStore: () => store,
}));

const syncStore = reactive({ connections: [] as Array<{ id: string; status: string }> });

function cand(key: string, title: string, date: string, category = 'other_activity') {
  return {
    key,
    event: {},
    draft: { title, date, isAllDay: false, startTime: '10:00' },
    children: [],
    links: [],
    suggestedCategory: category,
    oneTime: false,
  };
}
function sideRow(key: string, title: string, date: string | null) {
  return {
    key,
    event: { summary: title, startYmd: date },
    draft: date ? { title, date, isAllDay: false } : null,
  };
}

function freshStore() {
  return {
    phase: 'idle' as string,
    progress: 0,
    fileName: null as string | null,
    incomplete: false,
    message: null as { key: string; params?: Record<string, unknown> } | null,
    blocked: null as Record<string, unknown> | null,
    lookBackMonths: 12,
    categoryOverrides: {} as Record<string, string>,
    assigneeIds: [] as string[],
    oneTimeReasons: new Set<string>(),
    saved: 0,
    total: 0,
    tally: null as Record<string, number> | null,
    candidates: [] as ReturnType<typeof cand>[],
    alreadyHere: [] as ReturnType<typeof sideRow>[],
    cannot: null as Record<string, ReturnType<typeof sideRow>[]> | null,
    cannotCount: 0,
    outOfRange: 0,
    zoneGuessed: 0,
    oneTimeAvailable: { 'unsupported-repeat': 0 },
    selectedKeys: new Set<string>(),
    selectedCount: 0,
    overCap: false,
    canCommit: false,
    open: vi.fn(),
    chooseFile: vi.fn(),
    chooseDeviceCalendars: vi.fn(async () => 'ok' as string),
    setRange: vi.fn(),
    toggle: vi.fn(),
    toggleAll: vi.fn(),
    setCategory: vi.fn(),
    setAssignees: vi.fn(),
    includeAsOneTime: vi.fn(),
    retryCheck: vi.fn(async () => undefined),
    commit: vi.fn(),
    reset: vi.fn(),
  };
}
const store = reactive(freshStore());

/** A reviewing store: three candidates over two months, one already here, two reasons. */
function review() {
  Object.assign(store, {
    phase: 'reviewing',
    fileName: 'timetree-family.ics',
    candidates: [
      cand('k1', 'Soccer practice', '2026-12-08', 'soccer'),
      cand('k2', 'Piano lesson', '2026-12-09'),
      cand('k3', 'Dentist', '2027-01-11'),
    ],
    alreadyHere: [sideRow('a1', 'Swim gala', '2026-12-10')],
    cannot: {
      'unsupported-repeat': [sideRow('c1', 'Last Friday club', '2026-12-25')],
      canceled: [],
      'no-start': [sideRow('c2', 'Someday', null)],
      'unreadable-times': [],
    },
    cannotCount: 2,
    oneTimeAvailable: { 'unsupported-repeat': 1 },
    selectedKeys: new Set(['k1', 'k2', 'k3']),
    selectedCount: 3,
    canCommit: true,
  });
}

enableAutoUnmount(afterEach);

/** The device chooser's stand-in: `read` hands back two calendars; `recheck` is exposed. */
const chooserRecheck = vi.fn();
const DEVICE_CALENDARS = [
  { id: 'cal-1', title: 'Family', account: 'iCloud', accountKind: 'caldav', kind: 'normal' },
  { id: 'cal-2', title: 'Kids', account: 'iCloud', accountKind: 'caldav', kind: 'normal' },
];

function mountModal(props: { source?: 'file' | 'device' } = {}) {
  return mount(CalendarFileImportModal, {
    props: { open: true, ...props },
    global: {
      stubs: {
        DeviceCalendarChooser: {
          emits: ['read'],
          setup(_: unknown, { expose }: { expose: (e: Record<string, unknown>) => void }) {
            expose({ recheck: chooserRecheck });
            return { DEVICE_CALENDARS };
          },
          template: `<div data-testid="chooser-stub">
            <button class="chooser-read" @click="$emit('read', DEVICE_CALENDARS)" />
          </div>`,
        },
        BeanieFormModal: {
          props: ['open', 'title', 'saveLabel', 'saveReady', 'isSubmitting', 'icon'],
          emits: ['close', 'save'],
          template: `<div data-testid="modal" :data-title="title" :data-icon="icon">
            <button data-testid="x" @click="$emit('close')" />
            <slot />
            <slot name="footer">
              <slot name="footer-start" />
              <button data-testid="save" :data-ready="String(saveReady)" @click="$emit('save')">{{ saveLabel }}</button>
            </slot>
          </div>`,
        },
        BaseModal: {
          props: ['open', 'title'],
          template: '<div v-if="open" data-testid="picker-modal"><slot /></div>',
        },
        ActivityCategoryPicker: {
          props: { modelValue: String, excludeOccasions: Boolean },
          emits: ['update:modelValue'],
          template: `<button data-testid="cat-pick" :data-value="modelValue"
            :data-exclude="String(excludeOccasions)" @click="$emit('update:modelValue', 'swimming')" />`,
        },
        FamilyChipPicker: {
          props: ['modelValue', 'allToggle'],
          emits: ['update:modelValue'],
          template: `<div data-testid="who" :data-value="JSON.stringify(modelValue)" :data-all="String(allToggle)">
            <button class="one" @click="$emit('update:modelValue', ['m1'])" />
            <button class="all" @click="$emit('update:modelValue', ['m1', 'm2'])" />
          </div>`,
        },
        TogglePillGroup: {
          props: ['modelValue', 'options'],
          emits: ['update:modelValue'],
          template: `<div><button v-for="o in options" :key="o.value" class="pill" :data-v="o.value"
            @click="$emit('update:modelValue', o.value)">{{ o.label }}</button></div>`,
        },
        SearchField: {
          props: ['modelValue'],
          emits: ['update:modelValue'],
          template: `<input data-testid="search" :value="modelValue"
            @input="$emit('update:modelValue', $event.target.value)" />`,
        },
        ShowMoreToggle: {
          props: ['canShowMore', 'canShowLess', 'moreLabel'],
          emits: ['show-more', 'show-less'],
          template:
            '<button v-if="canShowMore" data-testid="more" @click="$emit(\'show-more\')" />',
        },
        BaseButton: {
          emits: ['click'],
          template: '<button class="bb" @click="$emit(\'click\')"><slot /></button>',
        },
        BeanieSpinner: true,
        ProgressBar: {
          props: ['percent'],
          template: '<i data-testid="progress" :data-p="percent" />',
        },
      },
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(store, freshStore());
  syncStore.connections = [];
});

describe('CalendarFileImportModal: choosing a file', () => {
  it('starts a fresh import when it opens', () => {
    mountModal();
    expect(store.open).toHaveBeenCalledTimes(1);
  });

  it('opens the store for a file, with the file title and glyph, and no device chooser', () => {
    const w = mountModal();
    expect(store.open).toHaveBeenCalledWith('file');
    expect(w.get('[data-testid="modal"]').attributes('data-icon')).toBe('📄');
    expect(w.find('[data-testid="chooser-stub"]').exists()).toBe(false);
  });

  it('shows the drop zone, the choose button and the five how-to pills', async () => {
    const w = mountModal();
    expect(w.get('[data-testid="modal"]').attributes('data-title')).toBe('calendarFile.title');
    expect(w.find('[data-testid="calendar-file-drop"]').exists()).toBe(true);
    const pills = w.findAll('[data-testid^="calendar-file-howto-"]');
    expect(
      pills.map((p) => p.attributes('data-testid')?.replace('calendar-file-howto-', ''))
    ).toEqual(['apple-calendar', 'google-calendar', 'outlook', 'timetree', 'cozi']);
    await pills[3]!.trigger('click');
    expect(openHelpArticle).toHaveBeenCalledWith(
      'features/import-a-calendar-file',
      'calendar-file-import',
      'timetree'
    );
  });

  it('hands a picked file to the store, and accepts .ics on the web picker', async () => {
    const w = mountModal();
    const input = w.get('[data-testid="calendar-file-input"]');
    expect(input.attributes('accept')).toBe('.ics,text/calendar');
    expect(input.attributes('multiple')).toBeUndefined();
    const file = new File(['BEGIN:VCALENDAR'], 'family.ics');
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true });
    await input.trigger('change');
    expect(store.chooseFile).toHaveBeenCalledWith(file);
  });

  it('hands a dropped file to the store whatever its name', async () => {
    const w = mountModal();
    const file = new File(['BEGIN:VCALENDAR'], 'export');
    await w.get('[data-testid="calendar-file-drop"]').trigger('drop', {
      dataTransfer: { items: [{ kind: 'file', getAsFile: () => file }] },
    });
    await flushPromises();
    expect(store.chooseFile).toHaveBeenCalledWith(file);
  });

  it.each([
    'calendarFile.error.notCalendar',
    'calendarFile.error.empty',
    'calendarFile.error.tooLarge',
    'calendarFile.error.unreadable',
  ])('shows the file message %s in the Heritage Orange slab', async (key) => {
    store.message = { key };
    const w = mountModal();
    const slab = w.get('[data-testid="calendar-file-error"]');
    expect(slab.text()).toContain(key);
    expect(slab.classes().join(' ')).toContain('tint-orange');
    expect(slab.classes().join(' ')).not.toMatch(/red-/);
  });

  it('closing while reading aborts the read and closes', async () => {
    store.phase = 'reading';
    const w = mountModal();
    await w.get('[data-testid="x"]').trigger('click');
    expect(store.reset).toHaveBeenCalled();
    expect(w.emitted('update:open')).toEqual([[false]]);
  });
});

describe('CalendarFileImportModal: reading, checking, importing', () => {
  it('reading shows progress', () => {
    store.phase = 'reading';
    store.progress = 0.4;
    const w = mountModal();
    expect(w.text()).toContain('calendarFile.reading');
    expect(w.get('[data-testid="progress"]').attributes('data-p')).toBe('40');
  });

  it('checking shows the check line without a progress bar', () => {
    store.phase = 'checking';
    const w = mountModal();
    expect(w.text()).toContain('calendarFile.checking');
    expect(w.find('[data-testid="progress"]').exists()).toBe(false);
  });

  it('importing shows "Adding N of M" and cannot be closed', async () => {
    store.phase = 'importing';
    store.saved = 250;
    store.total = 411;
    store.progress = 250 / 411;
    const w = mountModal();
    expect(w.get('[data-testid="calendar-file-importing"]').text()).toContain(
      'calendarFile.importing.progress'
    );
    await w.get('[data-testid="x"]').trigger('click');
    expect(store.reset).not.toHaveBeenCalled();
    expect(w.emitted('update:open')).toBeUndefined();
  });
});

describe('CalendarFileImportModal: a calendar that could not be checked', () => {
  function block(canReconnect: boolean, canDisconnect: boolean) {
    review();
    store.blocked = { connectionId: 'c9', canReconnect, canDisconnect };
    store.message = { key: 'calendarFile.error.calendarUnreadable' };
    store.canCommit = false;
  }

  it('offers only Try again when the viewer can do neither', async () => {
    block(false, false);
    const w = mountModal();
    const slab = w.get('[data-testid="calendar-file-blocked"]');
    expect(slab.text()).toContain('calendarFile.error.calendarUnreadable');
    expect(w.find('[data-testid="calendar-file-reconnect"]').exists()).toBe(false);
    expect(w.find('[data-testid="calendar-file-disconnect"]').exists()).toBe(false);
    await w.get('[data-testid="calendar-file-retry"]').trigger('click');
    expect(store.retryCheck).toHaveBeenCalled();
  });

  it('hands Reconnect and Disconnect to the drawer, by connection id', async () => {
    block(true, true);
    const w = mountModal();
    await w.get('[data-testid="calendar-file-reconnect"]').trigger('click');
    await w.get('[data-testid="calendar-file-disconnect"]').trigger('click');
    expect(w.emitted('reconnect')).toEqual([['c9']]);
    expect(w.emitted('disconnect')).toEqual([['c9']]);
  });

  it('exposes recheck for the drawer to call afterwards', async () => {
    block(true, false);
    const w = mountModal();
    await (w.vm as unknown as { recheck: () => Promise<void> }).recheck();
    expect(store.retryCheck).toHaveBeenCalled();
  });
});

describe('CalendarFileImportModal: review', () => {
  it('groups the candidates by month with each row dated', () => {
    review();
    const w = mountModal();
    expect(w.get('[data-testid="modal"]').attributes('data-title')).toBe(
      'calendarFile.review.title'
    );
    const list = w.get('[data-testid="calendar-file-list"]');
    expect(list.text()).toContain('December 2026');
    expect(list.text()).toContain('January 2027');
    expect(list.findAll('[data-testid^="calendar-file-row-"]')).toHaveLength(3);
    expect(list.findAll('[data-testid="import-row-date"]')).toHaveLength(3);
  });

  it('the count tabs filter the list', async () => {
    review();
    const w = mountModal();
    expect(w.get('[data-testid="calendar-file-tab-import"]').text()).toContain('3');
    expect(w.get('[data-testid="calendar-file-tab-already"]').text()).toContain('1');
    expect(w.get('[data-testid="calendar-file-tab-cannot"]').text()).toContain('2');

    await w.get('[data-testid="calendar-file-tab-already"]').trigger('click');
    const rows = w.findAll('[data-testid^="calendar-file-row-"]');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.text()).toContain('Swim gala');
    // Already-here rows are shown, never offered.
    expect(rows[0]!.get('button[aria-pressed]').attributes('disabled')).toBeDefined();
    expect(w.find('[data-testid="calendar-file-category"]').exists()).toBe(false);

    await w.get('[data-testid="calendar-file-tab-cannot"]').trigger('click');
    expect(w.find('[data-testid="calendar-file-list"]').exists()).toBe(false);
    expect(w.find('[data-testid="calendar-file-reason-unsupported-repeat"]').exists()).toBe(true);
    expect(w.find('[data-testid="calendar-file-reason-no-start"]').exists()).toBe(true);
  });

  it('search narrows the list, and select all follows the search', async () => {
    review();
    const w = mountModal();
    await w.get('[data-testid="search"]').setValue('piano');
    const rows = w.findAll('[data-testid^="calendar-file-row-"]');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.text()).toContain('Piano lesson');
    await w.get('[data-testid="calendar-file-select-all"]').trigger('click');
    expect(store.toggleAll).toHaveBeenCalledWith(['k2']);

    await w.get('[data-testid="search"]').setValue('zzz');
    expect(w.get('[data-testid="calendar-file-empty"]').text()).toBe(
      'calendarFile.review.noMatches'
    );
  });

  it('select all with no search passes every candidate', async () => {
    review();
    const w = mountModal();
    expect(w.get('[data-testid="calendar-file-select-all"]').text()).toBe(
      'calendarImport.deselectAll'
    );
    await w.get('[data-testid="calendar-file-select-all"]').trigger('click');
    expect(store.toggleAll).toHaveBeenCalledWith(['k1', 'k2', 'k3']);
  });

  it('ticking a row calls the store', async () => {
    review();
    const w = mountModal();
    await w.get('[data-testid="calendar-file-row-k2"] button[aria-pressed]').trigger('click');
    expect(store.toggle).toHaveBeenCalledWith('k2');
  });

  it('a category chip opens ONE picker without occasions, and a pick calls the store', async () => {
    review();
    store.categoryOverrides = { k2: 'piano' };
    const w = mountModal();
    const chips = w.findAll('[data-testid="calendar-file-category"]');
    expect(chips.map((c) => c.get('.truncate').text())).toEqual([
      'cat:soccer',
      'cat:piano',
      'cat:other_activity',
    ]);
    expect(w.find('[data-testid="picker-modal"]').exists()).toBe(false);

    await chips[1]!.trigger('click');
    const pick = w.get('[data-testid="cat-pick"]');
    expect(w.findAll('[data-testid="cat-pick"]')).toHaveLength(1);
    expect(pick.attributes('data-value')).toBe('piano');
    expect(pick.attributes('data-exclude')).toBe('true');
    await pick.trigger('click');
    expect(store.setCategory).toHaveBeenCalledWith('k2', 'swimming');
    expect(w.find('[data-testid="picker-modal"]').exists()).toBe(false);
  });

  it('look-back and who call the store; Everyone is an empty list', async () => {
    review();
    const w = mountModal();
    await w.get('.pill[data-v="6"]').trigger('click');
    expect(store.setRange).toHaveBeenCalledWith(6);

    // Everyone: every chip shown picked, no all-toggle.
    expect(w.get('[data-testid="who"]').attributes('data-value')).toBe('["m1","m2"]');
    expect(w.get('[data-testid="who"]').attributes('data-all')).toBe('false');
    await w.get('[data-testid="who"] .one').trigger('click');
    expect(store.setAssignees).toHaveBeenLastCalledWith(['m1']);
    await w.get('[data-testid="who"] .all').trigger('click');
    expect(store.setAssignees).toHaveBeenLastCalledWith([]);
  });

  it('one recovery for an unsupported repeat: import as one-time, and take it back', async () => {
    review();
    const w = mountModal();
    await w.get('[data-testid="calendar-file-tab-cannot"]').trigger('click');
    const btn = w.get('[data-testid="calendar-file-one-time"]');
    expect(btn.text()).toBe('calendarFile.oneTime.add.one');
    await btn.trigger('click');
    expect(store.includeAsOneTime).toHaveBeenCalledWith('unsupported-repeat', true);

    store.oneTimeReasons = new Set(['unsupported-repeat']);
    store.oneTimeAvailable = { 'unsupported-repeat': 0 };
    store.cannot = { ...store.cannot!, 'unsupported-repeat': [] };
    await nextTick();
    await w.get('[data-testid="calendar-file-one-time-remove"]').trigger('click');
    expect(store.includeAsOneTime).toHaveBeenCalledWith('unsupported-repeat', false);
  });

  it('a reason group lists its events on Show', async () => {
    review();
    const w = mountModal();
    await w.get('[data-testid="calendar-file-tab-cannot"]').trigger('click');
    await w.get('[data-testid="calendar-file-reason-toggle-no-start"]').trigger('click');
    expect(w.get('[data-testid="calendar-file-reason-no-start"]').text()).toContain('Someday');
  });

  it('pages a long list 100 rows at a time', async () => {
    review();
    store.candidates = Array.from({ length: 250 }, (_, i) =>
      cand(`p${i}`, `Event ${i}`, '2026-12-01')
    );
    const w = mountModal();
    expect(w.findAll('[data-testid^="calendar-file-row-"]')).toHaveLength(100);
    await w.get('[data-testid="more"]').trigger('click');
    expect(w.findAll('[data-testid^="calendar-file-row-"]')).toHaveLength(200);
  });

  it('says when the selection is over the cap', () => {
    review();
    store.overCap = true;
    store.canCommit = false;
    const w = mountModal();
    expect(w.get('[data-testid="calendar-file-notice"]').text()).toContain(
      'calendarFile.error.tooMany'
    );
    expect(w.get('[data-testid="save"]').attributes('data-ready')).toBe('false');
  });

  it('notes what was left out, unknown zones, and the Google push when connected', () => {
    review();
    store.outOfRange = 825;
    store.zoneGuessed = 1;
    syncStore.connections = [{ id: 'c1', status: 'ok' }];
    const w = mountModal();
    const notes = w.get('[data-testid="calendar-file-notes"]').text();
    expect(notes).toContain('calendarFile.review.outOfRange.other');
    expect(notes).toContain('calendarFile.review.zoneGuessed.one');
    expect(notes).toContain('calendarFile.review.googleNote');
    expect(w.find('[data-testid="calendar-file-incomplete"]').exists()).toBe(false);
  });

  it('says when the file stopped partway through', () => {
    review();
    store.incomplete = true;
    const w = mountModal();
    expect(w.get('[data-testid="calendar-file-incomplete"]').text()).toBe(
      'calendarFile.review.incomplete'
    );
  });
});

describe('CalendarFileImportModal: every commit result has a visible outcome', () => {
  it.each([
    ['partial', 'warning', 'calendarFile.toast.partial'],
    ['unverified', 'info', 'calendarFile.toast.saved'],
    ['blocked', 'warning', 'calendarFile.toast.notImported'],
    ['capped', 'warning', 'calendarFile.toast.notImported'],
    ['rechecked', 'info', 'calendarFile.toast.notImported'],
    ['forbidden', 'info', 'calendarFile.toast.notImported'],
    ['nothing', 'info', 'calendarFile.toast.nothing'],
  ])('%s toasts %s', async (kind, type, title) => {
    review();
    store.commit.mockResolvedValue({ kind, saved: 1, total: 2 });
    const w = mountModal();
    await w.get('[data-testid="save"]').trigger('click');
    await flushPromises();
    expect(store.commit).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(
      type,
      title,
      ...(kind === 'nothing' ? [] : [expect.any(String)])
    );
  });

  it('ok shows the done state (no toast), with the tally and See the calendar', async () => {
    review();
    store.commit.mockImplementation(async () => {
      store.phase = 'done';
      store.tally = { events: 2, children: 0, linked: 0, oneTime: 0 };
      return { kind: 'ok', tally: store.tally };
    });
    const w = mountModal();
    await w.get('[data-testid="save"]').trigger('click');
    await flushPromises();
    expect(showToast).not.toHaveBeenCalled();
    const done = w.get('[data-testid="calendar-file-done"]');
    expect(done.text()).toContain('calendarFile.done.title.other');
    // Imported 2, already 1, left out 3 - 2 = 1, couldn't 2.
    expect(w.text()).toMatch(/calendarFile\.tally\.imported\s*2/);
    expect(w.text()).toMatch(/calendarFile\.tally\.leftOut\s*1/);

    expect(w.get('[data-testid="save"]').text()).toBe('calendarFile.done.see');
    await w.get('[data-testid="save"]').trigger('click');
    expect(push).toHaveBeenCalledWith({ name: 'Activities' });
    expect(store.reset).toHaveBeenCalled();
    expect(w.emitted('update:open')).toEqual([[false]]);
  });
});

describe('CalendarFileImportModal: from the calendars on this device', () => {
  it('opens the store for the device, with its own title and glyph', () => {
    const w = mountModal({ source: 'device' });
    expect(store.open).toHaveBeenCalledWith('device');
    expect(w.get('[data-testid="modal"]').attributes('data-title')).toBe('calendarDevice.title');
    expect(w.get('[data-testid="modal"]').attributes('data-icon')).toBe('🗓️');
  });

  it('choosing shows the chooser in place of the drop zone, picker and how-to pills', () => {
    const w = mountModal({ source: 'device' });
    expect(w.get('[data-testid="chooser-stub"]').attributes('style') ?? '').not.toContain('none');
    expect(w.find('[data-testid="calendar-file-drop"]').exists()).toBe(false);
    expect(w.find('[data-testid="calendar-file-input"]').exists()).toBe(false);
    expect(w.findAll('[data-testid^="calendar-file-howto-"]')).toHaveLength(0);
    expect(w.find('[data-testid="calendar-file-cancel"]').exists()).toBe(true);
  });

  it.each([
    'calendarDevice.error.tooMany',
    'calendarDevice.error.unreadable',
    'calendarDevice.empty',
  ])('shows the store message %s in the slab above the chooser', (key) => {
    store.message = { key };
    const w = mountModal({ source: 'device' });
    const slab = w.get('[data-testid="calendar-file-error"]');
    expect(slab.text()).toContain(key);
    expect(slab.text()).toContain('🗓️');
    const html = w.html();
    expect(html.indexOf('calendar-file-error')).toBeLessThan(html.indexOf('chooser-stub'));
  });

  it('Read Events hands the calendars to the store; a refused read asks the chooser to re-check', async () => {
    const w = mountModal({ source: 'device' });
    await w.get('.chooser-read').trigger('click');
    await flushPromises();
    expect(store.chooseDeviceCalendars).toHaveBeenCalledWith(DEVICE_CALENDARS);
    expect(chooserRecheck).not.toHaveBeenCalled();

    store.chooseDeviceCalendars.mockResolvedValueOnce('not-authorized');
    await w.get('.chooser-read').trigger('click');
    await flushPromises();
    expect(chooserRecheck).toHaveBeenCalledTimes(1);

    // A stale list (its calendars left the device) re-lists the same way.
    store.chooseDeviceCalendars.mockResolvedValueOnce('stale');
    await w.get('.chooser-read').trigger('click');
    await flushPromises();
    expect(chooserRecheck).toHaveBeenCalledTimes(2);

    store.chooseDeviceCalendars.mockResolvedValueOnce('failed');
    await w.get('.chooser-read').trigger('click');
    await flushPromises();
    expect(chooserRecheck).toHaveBeenCalledTimes(2);
  });

  it('reading says so without a progress bar, and keeps the chooser mounted but hidden', async () => {
    const w = mountModal({ source: 'device' });
    store.phase = 'reading';
    await nextTick();
    expect(w.text()).toContain('calendarDevice.reading');
    expect(w.find('[data-testid="progress"]').exists()).toBe(false);
    const chooser = w.find('[data-testid="chooser-stub"]');
    expect(chooser.exists()).toBe(true);
    expect(chooser.attributes('style')).toContain('display: none');
  });

  it('review is the shared review: no chooser shown, the calendars named like a file', () => {
    review();
    store.fileName = 'Family, Kids';
    const w = mountModal({ source: 'device' });
    expect(w.get('[data-testid="modal"]').attributes('data-title')).toBe(
      'calendarFile.review.title'
    );
    expect(w.get('[data-testid="calendar-file-name"]').text()).toBe('Family, Kids');
    expect(w.get('[data-testid="chooser-stub"]').attributes('style')).toContain('display: none');
    expect(w.findAll('[data-testid^="calendar-file-row-"]')).toHaveLength(3);
  });
});
