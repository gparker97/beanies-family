/**
 * CalendarsActions: the two fixed footer buttons and the two pick-one dialogs.
 * ChoiceModal is stubbed to its options (it is a presentational list tested on its own).
 */
import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import CalendarsActions from '../CalendarsActions.vue';

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

const ChoiceModal = {
  props: ['open', 'title', 'options'],
  emits: ['select', 'close'],
  template: `<div v-if="open" :data-testid="'choice-' + title">
    <button v-for="o in options" :key="o.id" class="opt" :data-id="o.id" :data-mark="o.mark" :data-label="o.label" @click="$emit('select', o.id)" />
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
