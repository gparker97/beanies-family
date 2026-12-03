/**
 * Which fields a record DERIVED from an activity must not inherit: a split template
 * (`splitActivity`) and a per-occurrence override child (`materializeOverride`), both in
 * `activityStore`, and the calendar file import's override children (`planFileImport`).
 * A pure leaf so the planner and the store share one list.
 */
import type { FamilyActivity } from '@/types/models';

/**
 * Fields a SPLIT template must never inherit from the series it replaces.
 *
 * `vacationId` is here because inheriting it mints an activity `deleteActivity`
 * then refuses to delete; `originalOccurrenceDate`/`parentActivityId` because a
 * split produces a master, never a child.
 *
 * `linkedRecurringItemId` is deliberately NOT here. A split TRANSFERS fee
 * ownership to the new template: `splitActivity` carries the id across so the
 * existing item is updated in place, then clears it from the end-dated
 * original. Stripping it instead makes the new template look fee-enabled with
 * no item, so the sync MINTS A SECOND one while the original's keeps running:
 * the family is billed twice, forever.
 *
 * The completion arrays are also not here; they are FILTERED rather than
 * dropped (see `completionsForDerived`), because wholesale removal erases a
 * duty the family already ticked.
 */
export const SPLIT_INVALID_KEYS = [
  'id',
  'createdAt',
  'updatedAt',
  'recurrenceEndDate',
  'vacationId',
  'originalOccurrenceDate',
  'parentActivityId',
  // The calendar file import's batch id (plan 2026-12-03). A split or a child made in the
  // app is the family's own edit, never part of the import, so it must not inherit it; the
  // import writes `importId` on its own children explicitly. (An OLDER build's split still
  // clones it: `planImportRemoval`'s `=== importedAt` test is what keeps that series.)
  'importId',
] as const satisfies readonly (keyof FamilyActivity)[];

/**
 * An override child is a LEAF: everything a split strips, plus the series rule
 * AND the fee link. Unlike a split, a child is never a fee owner; it is one
 * session, not a series (Recurring Invariant 2).
 */
export const OVERRIDE_INVALID_KEYS = [
  ...SPLIT_INVALID_KEYS,
  'recurrence',
  'daysOfWeek',
  // #70: the canonical series rule must NOT ride onto a one-off override child:
  // `expandRecurring` checks `activity.rule` before honoring `recurrence:'none'`,
  // so a child that kept the parent's rule would re-expand as a full duplicate
  // series (in-app + as a Google RRULE).
  'rule',
  'linkedRecurringItemId',
] as const satisfies readonly (keyof FamilyActivity)[];
