import { describe, it, expect } from 'vitest';
import { groupInactiveBySeries, skippedDate } from '@/utils/groupInactiveBySeries';
import type { FamilyActivity } from '@/types/models';

function activity(id: string, over: Partial<FamilyActivity> = {}): FamilyActivity {
  return {
    id,
    title: `Activity ${id}`,
    date: '2026-01-01',
    isActive: false,
    ...over,
  } as FamilyActivity;
}

describe('groupInactiveBySeries', () => {
  it('returns nothing for nothing', () => {
    expect(groupInactiveBySeries([])).toEqual([]);
  });

  it('leaves plain inactive activities as one row each, in order', () => {
    const items = groupInactiveBySeries([activity('a'), activity('b')]);
    expect(items.map((i) => [i.kind, i.key])).toEqual([
      ['single', 'single:a'],
      ['single', 'single:b'],
    ]);
  });

  it('folds the skipped dates of one series into a single row, earliest first', () => {
    const items = groupInactiveBySeries([
      activity('c3', { parentActivityId: 'p', originalOccurrenceDate: '2026-03-03' }),
      activity('c1', { parentActivityId: 'p', originalOccurrenceDate: '2026-03-01' }),
      activity('c2', { parentActivityId: 'p', originalOccurrenceDate: '2026-03-02' }),
    ]);
    expect(items).toHaveLength(1);
    const row = items[0]!;
    expect(row.kind).toBe('series');
    if (row.kind !== 'series') return;
    expect(row.key).toBe('series:p');
    expect(row.children.map((c) => c.id)).toEqual(['c1', 'c2', 'c3']);
    // The row looks like the series: its title comes from a child (children clone the master).
    expect(row.lead.title).toBe('Activity c3');
  });

  it('keeps separate series separate and orders rows by first appearance', () => {
    const items = groupInactiveBySeries([
      activity('s1', { parentActivityId: 'p1', originalOccurrenceDate: '2026-02-01' }),
      activity('plain'),
      activity('s2', { parentActivityId: 'p2', originalOccurrenceDate: '2026-02-01' }),
      activity('s3', { parentActivityId: 'p1', originalOccurrenceDate: '2026-01-01' }),
    ]);
    expect(items.map((i) => [i.kind, i.key])).toEqual([
      ['series', 'series:p1'],
      ['single', 'single:plain'],
      ['series', 'series:p2'],
    ]);
    const p1 = items[0]!;
    expect(p1.kind === 'series' && p1.children.map((c) => c.id)).toEqual(['s3', 's1']);
  });

  it('a deactivated master with skipped dates gets two rows with distinct keys', () => {
    // The master restores as a whole; each skipped date restores on its own. Both rows stay,
    // and their keys must differ or Vue's keyed list patches one row onto the other.
    const items = groupInactiveBySeries([
      activity('m'),
      activity('c1', { parentActivityId: 'm', originalOccurrenceDate: '2026-03-01' }),
    ]);
    expect(items.map((i) => [i.kind, i.key])).toEqual([
      ['single', 'single:m'],
      ['series', 'series:m'],
    ]);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });

  it('a lone skipped date still folds under its series (one rule, no special case)', () => {
    const items = groupInactiveBySeries([activity('c', { parentActivityId: 'p' })]);
    expect(items.map((i) => i.kind)).toEqual(['series']);
  });

  it('does not mutate its input', () => {
    const input = [
      activity('b', { parentActivityId: 'p', originalOccurrenceDate: '2026-03-02' }),
      activity('a', { parentActivityId: 'p', originalOccurrenceDate: '2026-03-01' }),
    ];
    groupInactiveBySeries(input);
    expect(input.map((a) => a.id)).toEqual(['b', 'a']);
  });

  it('skippedDate prefers the original slot over the render date', () => {
    expect(
      skippedDate(activity('x', { date: '2026-05-05', originalOccurrenceDate: '2026-05-01' }))
    ).toBe('2026-05-01');
    expect(skippedDate(activity('y', { date: '2026-05-05' }))).toBe('2026-05-05');
  });
});
