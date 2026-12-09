/**
 * CalendarsActions: the two fixed footer buttons and the two pick-one dialogs.
 * ChoiceModal is stubbed to its options (it is a presentational list tested on its own).
 * The Apple Calendar row depends on the `appleCalendarImport` flag and the platform, both
 * stood in for here.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import CalendarsActions from '../CalendarsActions.vue';

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
const env = vi.hoisted(() => ({ apple: false, ios: false }));
vi.mock('@/config/flags', () => ({
  isFlagEnabled: (name: string) => name === 'appleCalendarImport' && env.apple,
}));
vi.mock('@/services/native/deviceCalendarPlugin', () => ({
  isDeviceCalendarPlatform: () => env.ios,
}));

const ChoiceModal = {
  props: ['open', 'title', 'options'],
  emits: ['select', 'close'],
  template: `<div v-if="open" :data-testid="'choice-' + title">
    <button v-for="o in options" :key="o.id" class="opt" :data-id="o.id" :data-mark="o.mark" :data-icon="o.icon"
      :data-label="o.label" :data-desc="o.description" :data-disabled="String(!!o.disabled)" @click="$emit('select', o.id)" />
    <slot name="footer" />
  </div>`,
};

function mountActions(
  props: { googleEnabled?: boolean; googleCalendars?: { id: string; name: string }[] } = {}
) {
  return mount(CalendarsActions, {
    props: { googleEnabled: true, googleCalendars: [], ...props },
    global: {
      stubs: {
        ChoiceModal,
        BaseButton: {
          emits: ['click'],
          template: '<button class="bb" @click="$emit(\'click\')"><slot /></button>',
        },
      },
    },
  });
}

describe('CalendarsActions', () => {
  beforeEach(() => {
    env.apple = false;
    env.ios = false;
  });

  it('shows Add a calendar (primary) and Import events', () => {
    const w = mountActions();
    expect(w.get('[data-testid="calendar-sync-connect"]').text()).toBe('calendars.action.add');
    expect(w.get('[data-testid="calendar-sync-import-events"]').text()).toBe(
      'calendars.action.import'
    );
  });

  it('Add a calendar lists the providers from the constant; Google emits connect', async () => {
    const w = mountActions();
    await w.get('[data-testid="calendar-sync-connect"]').trigger('click');
    const rows = w.findAll('.opt');
    expect(rows.map((r) => r.attributes('data-id'))).toEqual(['google']);
    expect(rows[0]!.attributes('data-mark')).toBe('G');
    await rows[0]!.trigger('click');
    expect(w.emitted('connect')).toHaveLength(1);
    expect(w.find('.opt').exists()).toBe(false);
  });

  it('the type chooser carries a closing line that emits import-file', async () => {
    const w = mountActions();
    await w.get('[data-testid="calendar-sync-connect"]').trigger('click');
    await w.get('[data-testid="calendars-add-chooser-file"]').trigger('click');
    expect(w.emitted('import-file')).toHaveLength(1);
    expect(w.emitted('connect')).toBeUndefined();
  });

  it('Import events lists the file row then one row per Google calendar', async () => {
    const w = mountActions({
      googleCalendars: [
        { id: 'c1', name: 'Family' },
        { id: 'c2', name: 'Kids' },
      ],
    });
    await w.get('[data-testid="calendar-sync-import-events"]').trigger('click');
    const rows = w.findAll('.opt');
    expect(rows.map((r) => r.attributes('data-id'))).toEqual(['file', 'remote:c1', 'remote:c2']);
    // fillTemplate fills {name} even though the mocked t returns the key.
    await rows[2]!.trigger('click');
    expect(w.emitted('import-remote')).toEqual([['c2']]);
  });

  it('with no Google calendar, the Google row says connect first and emits connect', async () => {
    const w = mountActions();
    await w.get('[data-testid="calendar-sync-import-events"]').trigger('click');
    expect(w.findAll('.opt').map((r) => r.attributes('data-id'))).toEqual([
      'file',
      'connect-first',
    ]);
    await w.get('.opt[data-id="connect-first"]').trigger('click');
    expect(w.emitted('connect')).toHaveLength(1);
  });

  it('choosing the file row emits import-file', async () => {
    const w = mountActions();
    await w.get('[data-testid="calendar-sync-import-events"]').trigger('click');
    await w.get('.opt[data-id="file"]').trigger('click');
    expect(w.emitted('import-file')).toHaveLength(1);
  });

  it('with Google off: no Add button, and Import events goes straight to the file', async () => {
    const w = mountActions({ googleEnabled: false });
    expect(w.find('[data-testid="calendar-sync-connect"]').exists()).toBe(false);
    await w.get('[data-testid="calendar-sync-import-events"]').trigger('click');
    expect(w.emitted('import-file')).toHaveLength(1);
    expect(w.find('.opt').exists()).toBe(false);
  });
});

describe('CalendarsActions: Apple Calendar', () => {
  beforeEach(() => {
    env.apple = true;
    env.ios = false;
  });

  const ids = (w: ReturnType<typeof mountActions>) =>
    w.findAll('.opt').map((r) => r.attributes('data-id'));

  it('flag off: no Apple Calendar row, even on iOS', async () => {
    env.apple = false;
    env.ios = true;
    const w = mountActions();
    await w.get('[data-testid="calendar-sync-import-events"]').trigger('click');
    expect(ids(w)).toEqual(['file', 'connect-first']);
  });

  it('on iOS the row follows the file row and emits import-device', async () => {
    env.ios = true;
    const w = mountActions({ googleCalendars: [{ id: 'c1', name: 'Family' }] });
    await w.get('[data-testid="calendar-sync-import-events"]').trigger('click');
    expect(ids(w)).toEqual(['file', 'apple-device', 'remote:c1']);
    const row = w.get('.opt[data-id="apple-device"]');
    expect(row.attributes('data-label')).toBe('calendarDevice.option.name');
    expect(row.attributes('data-desc')).toBe('calendarDevice.option.desc');
    expect(row.attributes('data-icon')).toBe('calendar');
    expect(row.attributes('data-disabled')).toBe('false');
    await row.trigger('click');
    expect(w.emitted('import-device')).toHaveLength(1);
    expect(w.emitted('import-file')).toBeUndefined();
  });

  it('elsewhere the row is listed, not choosable, with the pointer sentence', async () => {
    const w = mountActions();
    await w.get('[data-testid="calendar-sync-import-events"]').trigger('click');
    expect(ids(w)).toEqual(['file', 'apple-device', 'connect-first']);
    const row = w.get('.opt[data-id="apple-device"]');
    expect(row.attributes('data-disabled')).toBe('true');
    expect(row.attributes('data-desc')).toBe('calendarDevice.pointer');
    await row.trigger('click');
    expect(w.emitted('import-device')).toBeUndefined();
  });

  it('with Google off there is still a choice, so Import events opens the chooser', async () => {
    const w = mountActions({ googleEnabled: false });
    await w.get('[data-testid="calendar-sync-import-events"]').trigger('click');
    expect(w.emitted('import-file')).toBeUndefined();
    expect(ids(w)).toEqual(['file', 'apple-device']);
    await w.get('.opt[data-id="file"]').trigger('click');
    expect(w.emitted('import-file')).toHaveLength(1);
  });
});
