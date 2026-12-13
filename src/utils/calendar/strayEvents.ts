// Pure classifier for the stray sweep (plan 2026-12-13 section 3): which events on a synced
// calendar are out-of-date copies of a beanies event (the series Google splits off on a
// "This and following events" edit), and so may be deleted. No stores, no logging, no I/O:
// the store lists the calendar, repairs, deletes and reports.
//
// The footer alone is NOT proof, because a person can duplicate a beanies event and keep it.
// An event is a stray only when it passes every check in `classifyFooterEvent`, in order; the
// first one it fails names its verdict, so the tally says why each event was left alone. The
// title, repeat-shape and organizer checks are DELETE proofs only: the imports use the bare
// footer test (`syncedActivityIdIn`).

import type { FamilyActivity } from '@/types/models';
import type { SourceEvent } from '@/services/calendar/CalendarClient';
import { isRepeatingActivity } from './activityDays';
import { pushedSummary } from './activityEventBody';
import { activityIdFromSyncedDescription } from './eventDescription';

export type FooterVerdict =
  | 'stray'
  | 'no-footer'
  | 'own'
  | 'instance'
  | 'cancelled'
  | 'orphan'
  | 'mismatch'
  | 'not-split'
  | 'not-organizer';

export interface StrayContext {
  /** Every activity in this family: pushedSummary(activity) and isRepeatingActivity(activity). */
  activityById: ReadonlyMap<string, { title: string; repeats: boolean }>;
  /** beaniesEventIds(...) from all activities and ALL connections' links. */
  ownEventIds: ReadonlySet<string>;
}

/**
 * The context the classifier reads, from the family's activities and the caller's own-id
 * set. Title and repeat come from the push's own definitions (`pushedSummary`,
 * `isRepeatingActivity`), so the proofs cannot drift from what the push writes.
 */
export function buildStrayContext(
  activities: Iterable<FamilyActivity>,
  ownEventIds: ReadonlySet<string>
): StrayContext {
  const activityById = new Map<string, { title: string; repeats: boolean }>();
  for (const activity of activities) {
    activityById.set(activity.id, {
      title: pushedSummary(activity),
      repeats: isRepeatingActivity(activity),
    });
  }
  return { activityById, ownEventIds };
}

/** `activityId` is set for `stray`, `mismatch`, `not-split` and `not-organizer`. */
export function classifyFooterEvent(
  ev: SourceEvent,
  ctx: StrayContext
): { verdict: FooterVerdict; activityId?: string } {
  if (ev.status === 'cancelled') return { verdict: 'cancelled' };
  // An occurrence of a series is never deleted on its own; its master is what is judged.
  if (ev.seriesId) return { verdict: 'instance' };
  // Derived or linked under ANY connection (adopted and external included): beanies' own.
  if (ctx.ownEventIds.has(ev.id)) return { verdict: 'own' };
  const activityId = activityIdFromSyncedDescription(ev.description);
  if (activityId === null) return { verdict: 'no-footer' };
  const activity = ctx.activityById.get(activityId);
  // Another pod pushing to the same calendar, or an activity since deleted: indistinguishable.
  if (!activity) return { verdict: 'orphan' };
  if (ev.summary?.trim() !== activity.title.trim()) return { verdict: 'mismatch', activityId };
  // A split of a repeating series is itself a repeating master; anything else (a one-off
  // copy someone added) is left alone.
  if (!activity.repeats || !ev.recurrence?.length) return { verdict: 'not-split', activityId };
  // Google refuses a delete from an account that does not organize the event.
  if (!ev.isOrganizer) return { verdict: 'not-organizer', activityId };
  return { verdict: 'stray', activityId };
}

/** Classify, count and group in one pure step. The store does none of this itself. */
export function planStraySweep(
  events: readonly SourceEvent[],
  ctx: StrayContext
): { straysByActivity: Map<string, SourceEvent[]>; tally: Record<FooterVerdict, number> } {
  const tally: Record<FooterVerdict, number> = {
    stray: 0,
    'no-footer': 0,
    own: 0,
    instance: 0,
    cancelled: 0,
    orphan: 0,
    mismatch: 0,
    'not-split': 0,
    'not-organizer': 0,
  };
  const straysByActivity = new Map<string, SourceEvent[]>();
  for (const ev of events) {
    const { verdict, activityId } = classifyFooterEvent(ev, ctx);
    tally[verdict] += 1;
    if (verdict !== 'stray' || !activityId) continue;
    const group = straysByActivity.get(activityId);
    if (group) group.push(ev);
    else straysByActivity.set(activityId, [ev]);
  }
  return { straysByActivity, tally };
}

/** The short `detail` key for each verdict the aggregate event reports, in output order. */
const DETAIL_KEYS: ReadonlyArray<readonly [string, FooterVerdict]> = [
  ['stray', 'stray'],
  ['orphan', 'orphan'],
  ['mismatch', 'mismatch'],
  ['notsplit', 'not-split'],
  ['notorg', 'not-organizer'],
];

/**
 * The aggregate event's `detail` string: `scanned=N stray=S orphan=O mismatch=M notsplit=P
 * notorg=K`, then each of `extras` as `key=value` in insertion order. `scanned` is every
 * event classified. Extras keys must not look like integers (JS would reorder those).
 */
export function sweepDetail(
  tally: Record<FooterVerdict, number>,
  extras: Record<string, number | string>
): string {
  const scanned = Object.values(tally).reduce((sum, n) => sum + n, 0);
  return [
    `scanned=${scanned}`,
    ...DETAIL_KEYS.map(([key, verdict]) => `${key}=${tally[verdict]}`),
    ...Object.entries(extras).map(([key, value]) => `${key}=${value}`),
  ].join(' ');
}
