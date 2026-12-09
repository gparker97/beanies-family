/**
 * CalendarTickList (extracted from the Google import's calendar step, plan 2026-12-09): one
 * row per calendar with a tick, an optional note and an optional colour dot. It owns no
 * selection; the caller passes `selected` and handles `toggle`.
 */
import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import CalendarTickList, { type CalendarTickItem } from '../CalendarTickList.vue';

const ITEMS: CalendarTickItem[] = [
  { id: 'home', label: 'Home', colorHex: '#1BADF8' },
  { id: 'holidays', label: 'US Holidays', note: 'Starts unticked' },
  { id: 'shared', label: 'Team', note: 'Read-only', disabled: true, colorHex: null },
];

function mountList(selected: string[] = ['home']) {
  return mount(CalendarTickList, { props: { items: ITEMS, selected: new Set(selected) } });
}

const rows = (w: ReturnType<typeof mountList>) => w.findAll('li');

describe('CalendarTickList', () => {
  it('draws one row per calendar with its name, and a tick named after it', () => {
    const w = mountList();
    expect(rows(w)).toHaveLength(3);
    expect(rows(w).map((r) => r.get('button').attributes('aria-label'))).toEqual([
      'Home',
      'US Holidays',
      'Team',
    ]);
    expect(rows(w)[1]!.text()).toContain('US Holidays');
  });

  it('ticks exactly the selected calendars', () => {
    const w = mountList(['home']);
    const pressed = rows(w).map((r) => r.get('button').attributes('aria-pressed'));
    expect(pressed).toEqual(['true', 'false', 'false']);
  });

  it('emits toggle with the calendar id', async () => {
    const w = mountList();
    await rows(w)[1]!.get('button').trigger('click');
    expect(w.emitted('toggle')).toEqual([['holidays']]);
  });

  it('a disabled row cannot be ticked and uses a fainter ink, never an opacity', async () => {
    const w = mountList();
    const tick = rows(w)[2]!.get('button');
    expect(tick.attributes('disabled')).toBeDefined();
    await tick.trigger('click');
    expect(w.emitted('toggle')).toBeUndefined();
    const name = rows(w)[2]!.get('.font-outfit');
    expect(name.classes()).toContain('dark:text-ink-faint');
    expect(name.classes().some((c) => c.startsWith('opacity-'))).toBe(false);
    expect(rows(w)[0]!.get('.font-outfit').classes()).toContain('dark:text-ink');
  });

  it('shows a note only on the rows that carry one', () => {
    const w = mountList();
    expect(rows(w)[1]!.text()).toContain('Starts unticked');
    expect(rows(w)[2]!.text()).toContain('Read-only');
    expect(rows(w)[0]!.findAll('.min-w-0 > div')).toHaveLength(1); // the name, no note
  });

  it("draws the calendar's own colour as a decorative dot with a ring for both modes", () => {
    const w = mountList();
    const dots = w.findAll('[data-testid="calendar-tick-color"]');
    // Only the first row has a colour; `null` and a missing colour draw no dot.
    expect(dots).toHaveLength(1);
    const dot = dots[0]!;
    expect(rows(w)[0]!.find('[data-testid="calendar-tick-color"]').exists()).toBe(true);
    expect(dot.attributes('aria-hidden')).toBe('true');
    expect(dot.attributes('style')).toMatch(
      /background-color:\s*(#1BADF8|rgb\(27,\s*173,\s*248\))/i
    );
    expect(dot.classes()).toEqual(expect.arrayContaining(['ring-1', 'dark:ring-line']));
  });
});
