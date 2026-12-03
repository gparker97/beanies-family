/**
 * ActivityCategoryPicker's `excludeOccasions` (calendar file import, plan 2026-12-03): the
 * occasion categories carry special behavior, so a bulk import never offers them.
 */
import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import ActivityCategoryPicker from '../ActivityCategoryPicker.vue';
import GroupedChipPicker from '../GroupedChipPicker.vue';
import { OCCASION_TYPES } from '@/utils/occasions';

vi.mock('@/composables/useActivityCategoryLabel', () => ({
  useActivityCategoryLabel: () => ({
    categoryLabel: (id: string) => id,
    groupLabel: (g: string) => g,
  }),
}));

interface Group {
  name: string;
  items: Array<{ value: string }>;
}

function groupsOf(excludeOccasions: boolean): Group[] {
  const w = mount(ActivityCategoryPicker, {
    props: { modelValue: '', excludeOccasions },
    global: { stubs: { GroupedChipPicker: true } },
  });
  return w.findComponent(GroupedChipPicker).props('groups') as Group[];
}

const occasionIds = Object.keys(OCCASION_TYPES);
const values = (groups: Group[]) => groups.flatMap((g) => g.items.map((i) => i.value));

describe('ActivityCategoryPicker excludeOccasions', () => {
  it('offers the occasions by default', () => {
    const all = values(groupsOf(false));
    expect(occasionIds.some((id) => all.includes(id))).toBe(true);
  });

  it('leaves every occasion out, and drops a group the filter empties', () => {
    const groups = groupsOf(true);
    const left = values(groups);
    expect(occasionIds.filter((id) => left.includes(id))).toEqual([]);
    expect(left.length).toBeGreaterThan(0);
    expect(groups.every((g) => g.items.length > 0)).toBe(true);
  });
});
