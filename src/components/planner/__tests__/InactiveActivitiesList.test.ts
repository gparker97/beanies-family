/**
 * The planner's Inactive Activities list: plain rows unchanged, skipped dates folded under
 * their series, and a tap on a skipped date still hands that occurrence's id to the page
 * (which opens the view modal, where Restore lives).
 */
import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import InactiveActivitiesList from '../InactiveActivitiesList.vue';
import type { FamilyActivity } from '@/types/models';

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

function activity(id: string, over: Partial<FamilyActivity> = {}): FamilyActivity {
  return {
    id,
    title: `Title ${id}`,
    date: '2026-01-01',
    category: 'other_activity',
    isActive: false,
    ...over,
  } as FamilyActivity;
}

function mountList(activities: FamilyActivity[]) {
  return mount(InactiveActivitiesList, { props: { activities } });
}

describe('InactiveActivitiesList', () => {
  it('renders nothing when there is nothing inactive', () => {
    expect(mountList([]).find('[data-testid="inactive-activities"]').exists()).toBe(false);
  });

  it('counts every inactive activity and starts collapsed', () => {
    const w = mountList([activity('a'), activity('b')]);
    expect(w.get('[data-testid="inactive-activities-toggle"]').text()).toContain('(2)');
    expect(w.find('[data-testid="inactive-activity"]').exists()).toBe(false);
  });

  it('a plain inactive activity opens by its own id', async () => {
    const w = mountList([activity('a')]);
    await w.get('[data-testid="inactive-activities-toggle"]').trigger('click');
    await w.get('[data-testid="inactive-activity"]').trigger('click');
    expect(w.emitted('open')).toEqual([['a']]);
  });

  it('folds many skipped dates into one series row that expands', async () => {
    const skipped = Array.from({ length: 12 }, (_, i) =>
      activity(`c${i}`, {
        parentActivityId: 'p',
        originalOccurrenceDate: `2026-03-${String(i + 1).padStart(2, '0')}`,
      })
    );
    const w = mountList(skipped);
    await w.get('[data-testid="inactive-activities-toggle"]').trigger('click');
    expect(w.findAll('[data-testid="inactive-series"]')).toHaveLength(1);
    // Collapsed: no dates rendered yet.
    expect(w.find('[data-testid="inactive-series-date"]').exists()).toBe(false);

    await w.get('[data-testid="inactive-series-toggle"]').trigger('click');
    // Windowed: the first five dates only, with a Show more.
    expect(w.findAll('[data-testid="inactive-series-date"]')).toHaveLength(5);
    expect(w.text()).toContain('action.showMore');
  });

  it('tapping a skipped date emits that occurrence (restore stays reachable)', async () => {
    const w = mountList([
      activity('c1', { parentActivityId: 'p', originalOccurrenceDate: '2026-03-02' }),
      activity('c0', { parentActivityId: 'p', originalOccurrenceDate: '2026-03-01' }),
    ]);
    await w.get('[data-testid="inactive-activities-toggle"]').trigger('click');
    await w.get('[data-testid="inactive-series-toggle"]').trigger('click');
    const dates = w.findAll('[data-testid="inactive-series-date"]');
    await dates[0]!.trigger('click');
    expect(w.emitted('open')).toEqual([['c0']]);
  });

  it('a deactivated series with skipped dates: the master and each date both stay restorable', async () => {
    const w = mountList([
      activity('m'),
      activity('c1', { parentActivityId: 'm', originalOccurrenceDate: '2026-03-01' }),
    ]);
    await w.get('[data-testid="inactive-activities-toggle"]').trigger('click');
    await w.get('[data-testid="inactive-activity"]').trigger('click');
    await w.get('[data-testid="inactive-series-toggle"]').trigger('click');
    await w.get('[data-testid="inactive-series-date"]').trigger('click');
    expect(w.emitted('open')).toEqual([['m'], ['c1']]);
  });
});
