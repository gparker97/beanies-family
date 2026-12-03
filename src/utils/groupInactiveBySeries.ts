import type { FamilyActivity } from '@/types/models';

/**
 * One row of the planner's Inactive Activities list. `key` is the row's render key, namespaced
 * by kind: a deactivated series' master is itself an inactive activity, so it is listed as a
 * plain row (`single:<id>`, restored as a whole) BESIDE the row of its skipped dates
 * (`series:<same id>`, each date restored on its own), and the two must not share a key.
 */
export type InactiveListItem =
  | { kind: 'single'; key: string; activity: FamilyActivity }
  | {
      kind: 'series';
      /** `series:` plus the series' (master) activity id, shared by every skipped date inside. */
      key: string;
      /** The skipped dates' shared title and look (override children clone their master). */
      lead: FamilyActivity;
      /** The skipped occurrences, earliest first. */
      children: FamilyActivity[];
    };

/** The date an inactive override child stands for: the slot it skips. */
export function skippedDate(child: FamilyActivity): string {
  return child.originalOccurrenceDate ?? child.date;
}

/**
 * Group the inactive activities for the planner's list.
 *
 * A skipped occurrence of a repeating series is an inactive override child (it carries
 * `parentActivityId`). Listing one row per skipped date would let a single imported series
 * flood the list, so the children of one series collapse into ONE row (the series), with the
 * dates inside it. Plain inactive activities (no parent) stay as they were, one row each.
 * Rows keep the order in which their first activity appeared, and each series' dates run
 * earliest first. Pure: the caller passes the already-filtered inactive list.
 */
export function groupInactiveBySeries(inactive: readonly FamilyActivity[]): InactiveListItem[] {
  const items: InactiveListItem[] = [];
  const seriesByParent = new Map<string, Extract<InactiveListItem, { kind: 'series' }>>();

  for (const activity of inactive) {
    const parentId = activity.parentActivityId;
    if (!parentId) {
      items.push({ kind: 'single', key: `single:${activity.id}`, activity });
      continue;
    }
    const existing = seriesByParent.get(parentId);
    if (existing) {
      existing.children.push(activity);
      continue;
    }
    const series: Extract<InactiveListItem, { kind: 'series' }> = {
      kind: 'series',
      key: `series:${parentId}`,
      lead: activity,
      children: [activity],
    };
    seriesByParent.set(parentId, series);
    items.push(series);
  }

  for (const series of seriesByParent.values()) {
    series.children.sort((a, b) => skippedDate(a).localeCompare(skippedDate(b)));
  }
  return items;
}
