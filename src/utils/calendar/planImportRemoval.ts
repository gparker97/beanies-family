/**
 * Which activities removing a calendar file import deletes, and which it keeps (plan
 * 2026-12-03, section 5). Pure, so the confirm's counts and the delete itself come from
 * the same function: it is run once for the confirm and again, on fresh data, after the
 * person confirms.
 *
 * A series (a master with its override children) is removed whole or kept whole. It is
 * removed only when ALL of these hold for the master and every child:
 *  - `createdAt === updatedAt === importedAt`: untouched since the import. The equality with
 *    `importedAt` is load-bearing: an OLDER build's split clones `importId` onto a new series
 *    with fresh, equal timestamps, and only this test keeps that series. Never relax it to
 *    `createdAt === updatedAt`.
 *  - no `vacationId` (`deleteActivity` refuses those);
 *  - no photo attached (a background photo upload can land without moving `updatedAt`);
 *  - nothing references it: a Beanie List, a to-do, a transaction or a recurring item. Those
 *    links live on the OTHER entity and never move the activity's `updatedAt`, so the
 *    timestamp test alone would orphan them.
 *
 * Children are found by `parentActivityId`, never by `importId`: a child made in the app
 * has no `importId` (`SPLIT_INVALID_KEYS`), and is exactly the edit that must keep its series.
 */

import type {
  FamilyActivity,
  FamilyList,
  RecurringItem,
  TodoItem,
  Transaction,
  UUID,
} from '@/types/models';

export interface RemovalReferences {
  lists: readonly Pick<FamilyList, 'linkedActivityId'>[];
  todos: readonly Pick<TodoItem, 'activityId'>[];
  transactions: readonly Pick<Transaction, 'activityId'>[];
  recurringItems: readonly Pick<RecurringItem, 'activityId'>[];
}

export interface ImportRemovalPlan {
  /** Every activity to delete: removable masters and all their children. */
  removeIds: UUID[];
  /** Masters (events) that will be removed. */
  removedMasterIds: UUID[];
  /** Masters kept because they or a child changed since the import (or carry a photo or a
   *  trip). */
  keptEdited: UUID[];
  /** Masters kept, unchanged, because something else links to them. */
  keptInUse: UUID[];
}

type RemovalActivity = Pick<
  FamilyActivity,
  'id' | 'importId' | 'parentActivityId' | 'createdAt' | 'updatedAt' | 'vacationId' | 'photoIds'
>;

/** The masters (events) an import brought in: its activities that are not a child of
 *  another of its activities. Exported so the Imported row's count and removal agree. */
export function importMasters<
  T extends Pick<FamilyActivity, 'id' | 'importId' | 'parentActivityId'>,
>(importId: string, activities: readonly T[]): T[] {
  const mine = activities.filter((a) => a.importId === importId);
  const ids = new Set(mine.map((a) => a.id));
  return mine.filter((a) => !a.parentActivityId || !ids.has(a.parentActivityId));
}

export function planImportRemoval(
  importId: string,
  importedAt: string,
  activities: readonly RemovalActivity[],
  refs: RemovalReferences
): ImportRemovalPlan {
  const referenced = new Set<string>();
  for (const l of refs.lists) if (l.linkedActivityId) referenced.add(l.linkedActivityId);
  for (const t of refs.todos) if (t.activityId) referenced.add(t.activityId);
  for (const t of refs.transactions) if (t.activityId) referenced.add(t.activityId);
  for (const r of refs.recurringItems) if (r.activityId) referenced.add(r.activityId);

  const childrenOf = new Map<string, RemovalActivity[]>();
  for (const a of activities) {
    if (!a.parentActivityId) continue;
    const list = childrenOf.get(a.parentActivityId);
    if (list) list.push(a);
    else childrenOf.set(a.parentActivityId, [a]);
  }

  const untouched = (a: RemovalActivity) =>
    a.createdAt === importedAt &&
    a.updatedAt === importedAt &&
    !a.vacationId &&
    !(a.photoIds && a.photoIds.length > 0);

  const plan: ImportRemovalPlan = {
    removeIds: [],
    removedMasterIds: [],
    keptEdited: [],
    keptInUse: [],
  };
  for (const master of importMasters(importId, activities)) {
    const series = [master, ...(childrenOf.get(master.id) ?? [])];
    if (!series.every(untouched)) {
      plan.keptEdited.push(master.id);
      continue;
    }
    if (series.some((a) => referenced.has(a.id))) {
      plan.keptInUse.push(master.id);
      continue;
    }
    plan.removedMasterIds.push(master.id);
    for (const a of series) plan.removeIds.push(a.id);
  }
  return plan;
}
