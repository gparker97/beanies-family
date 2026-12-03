/**
 * CalendarImportRow (generalised for the calendar file import, plan 2026-12-03): the row
 * draws the draft it is given, an optional date for month-grouped lists, and whatever chip
 * its caller puts in `#chip`. It knows nothing about either import's outcomes.
 */
import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import CalendarImportRow, { type ImportRowDraft } from '../CalendarImportRow.vue';

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('@/composables/useRecurrenceLabel', () => ({
  useRecurrenceLabel: () => ({ describe: () => 'every tuesday' }),
}));
vi.mock('@/composables/useLocationOneLine', () => ({
  useLocationOneLine: () => ({ locationOneLine: () => 'North field' }),
}));

const DRAFT: ImportRowDraft = {
  title: 'Soccer practice',
  date: '2026-12-08',
  isAllDay: false,
  startTime: '17:30',
};

function mountRow(
  props: Partial<InstanceType<typeof CalendarImportRow>['$props']> = {},
  slots = {}
) {
  return mount(CalendarImportRow, {
    props: { draft: DRAFT, selected: true, ...props },
    slots,
  });
}

describe('CalendarImportRow', () => {
  it('shows the title and time, and no date unless one is given', () => {
    const w = mountRow();
    expect(w.text()).toContain('Soccer practice');
    expect(w.text()).toContain('17:30');
    expect(w.find('[data-testid="import-row-date"]').exists()).toBe(false);
  });

  it('shows the date label for a month-grouped list', () => {
    const w = mountRow({ dateLabel: 'Tue, 8 Dec' });
    expect(w.get('[data-testid="import-row-date"]').text()).toBe('Tue, 8 Dec');
  });

  it('renders the caller chip in the #chip slot', () => {
    const w = mountRow({}, { chip: '<button class="my-chip">Sports</button>' });
    expect(w.get('.my-chip').text()).toBe('Sports');
  });

  it('emits toggle from its tick, and the tick is inert when disabled', async () => {
    const w = mountRow();
    await w.get('button[aria-pressed]').trigger('click');
    expect(w.emitted('toggle')).toHaveLength(1);

    const off = mountRow({ disabled: true, selected: false });
    expect(off.get('button[aria-pressed]').attributes('disabled')).toBeDefined();
  });

  it('reads an all-day event as all day, and an empty title as no title', () => {
    const w = mountRow({ draft: { title: '', date: '2026-12-19', isAllDay: true } });
    expect(w.text()).toContain('calendarImport.allDay');
    expect(w.text()).toContain('calendarImport.noTitle');
  });

  it('stacked: shows the one-line location in the meta line, only when there is one', () => {
    const w = mountRow({
      stacked: true,
      draft: {
        ...DRAFT,
        location: 'North field\n12 Park Road',
        rule: { unit: 'week', interval: 1, weekdays: [2], end: { kind: 'never' } },
      } as ImportRowDraft,
    });
    const loc = w.get('[data-testid="import-row-location"]');
    expect(loc.text()).toBe('North field');
    expect(loc.attributes('title')).toBe('North field');
    // Same inks as the side-by-side layout, light and dark, truncated at caption size.
    for (const cls of ['text-secondary-400', 'dark:text-ink-faint', 'truncate', 'text-xs']) {
      expect(loc.classes()).toContain(cls);
    }
    // Beside the repeat chip too: the stacked line has room for both.
    expect(w.text()).toContain('every tuesday');

    const none = mountRow({ stacked: true });
    expect(none.find('[data-testid="import-row-location"]').exists()).toBe(false);
  });

  it('shows the repeat chip for a repeating draft', () => {
    const w = mountRow({
      draft: {
        ...DRAFT,
        rule: { unit: 'week', interval: 1, weekdays: [2], end: { kind: 'never' } },
      } as ImportRowDraft,
    });
    expect(w.text()).toContain('every tuesday');
  });
});
