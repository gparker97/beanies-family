// Pure reconcile planner (#32 Layer 5) — no I/O, unit-tested.
//
// Given the family's activities + this connection's existing event links, decide
// what to upsert and what to delete. Kept pure so the diff logic is testable
// without a calendar client or the CRDT. The engine (calendarSyncStore) applies
// the plan against the CalendarClient.

import { isRepeatingActivity, pushBlockReason } from '@/utils/calendar/activityDays';
import type { CalendarEventLink, FamilyActivity } from '@/types/models';
import { addDaysYmd } from '@/utils/date';
import {
  beaniesMayDelete,
  beaniesMayPush,
  pushHashContextForLink,
  remoteEventIdOf,
} from './linkOwnership';
import { computePushHash, computeExceptionHash, type PushHashContext } from './activityEventBody';
import { overrideOccurrenceYmd } from './overrideOccurrenceYmd';

/** Forward/backward window bounds (days). Pushing is limited to this range so the
 *  per-activity verify cost and the link table stay bounded over years. */
export const RECONCILE_PAST_DAYS = 30;
export const RECONCILE_FUTURE_DAYS = 365;

export interface ReconcileUpsert {
  activity: FamilyActivity;
  /** The remote event id from the activity's link; `undefined` when beanies has never
   *  created it (the engine then calls `createEvent`, and the PROVIDER picks the id). */
  eventId?: string;
  hash: string;
  /** Hash from the existing link, if any — equal ⇒ unchanged (skip on a light pass). */
  existingHash?: string;
  /** Carried from the link so `applyUpsert` can tell an ADOPTED event apart without a
   *  second lookup. An adopted event that has vanished from Google must NOT be
   *  re-created (Google: its foreign id is not base32hex → permanent 400); the engine
   *  drops the link and lets the next pass create a normal beanies-owned event. */
  origin?: CalendarEventLink['origin'];
}

/** A per-occurrence recurring-instance EXCEPTION to apply to a synced master.
 *  `mode:'modify'` moves/edits the instance to the override child's values;
 *  `mode:'cancel'` cancels it (delete-this-only). `existingInstanceId` (from the
 *  child's exception link) lets the engine patch by the stored occurrence handle and skip
 *  a `listOccurrences` discovery after the first time. */
export interface ReconcileExceptionUpsert {
  child: FamilyActivity;
  master: FamilyActivity;
  occurrenceYmd: string;
  hash: string;
  existingHash?: string;
  existingInstanceId?: string;
  mode: 'modify' | 'cancel';
  /** Where the MASTER lives remotely: its link's id, else the id the connection's
   *  provider would derive (`derive`), else `undefined` (the master has not been created
   *  yet, and the exception waits for it). Resolved here because `planReconcile` is the
   *  only place holding the master links; the engine must not re-derive it, or an
   *  adopted series would have its occurrences discovered against a stale id. */
  masterEventId?: string;
}

/** An exception link whose override child is gone (deleted/reverted) or whose master
 *  is no longer pushable. `master` is the still-pushable master (restore the instance
 *  to its generated value) or `null` (drop the link — the master is being series-
 *  deleted or is simply not synced; never patch an instance of a deleted master). */
export interface ReconcileExceptionRestore {
  link: CalendarEventLink;
  master: FamilyActivity | null;
}

export interface ReconcilePlan {
  /** Activities that should exist in the calendar (create or update). */
  upserts: ReconcileUpsert[];
  /** MASTER links whose activity is no longer pushable → remote event + link removed. */
  deletes: CalendarEventLink[];
  /** Links to FORGET without touching Google, because beanies did not create the
   *  event (#94 import). Never overlaps `deletes`: an imported link is never a
   *  remote delete, or a disconnect would take the family's real events with it. */
  unlinks: CalendarEventLink[];
  /** Per-occurrence overrides to apply as recurring-occurrence exceptions. */
  exceptionUpserts: ReconcileExceptionUpsert[];
  /** Exception links to restore/drop (override removed or master unpushable). */
  exceptionRestores: ReconcileExceptionRestore[];
  /**
   * How many activities were withheld because Google would deterministically
   * refuse them (`pushBlockReason`).
   *
   * Returned rather than logged here — this module is pure — so the engine can
   * emit ONE aggregate telemetry event per reconcile. Without it, a predicate that
   * wrongly blocks a valid shape would stop events reaching Google with no signal
   * anywhere: no error, no Slack, nothing in CloudWatch.
   */
  blockedCount: number;
}

/**
 * Whether an activity falls within the push window relative to `todayYmd`.
 * ISO date strings compare lexicographically, so plain string comparison works.
 * An ongoing recurring activity (no end date) is in-window once it has started
 * before the forward bound; otherwise the activity's [start, lastRelevant] range
 * must overlap [today-past, today+future].
 */
export function activityInWindow(
  activity: FamilyActivity,
  todayYmd: string,
  pastDays = RECONCILE_PAST_DAYS,
  futureDays = RECONCILE_FUTURE_DAYS
): boolean {
  const start = activity.date.slice(0, 10);
  const pastBound = addDaysYmd(todayYmd, -pastDays);
  const futureBound = addDaysYmd(todayYmd, futureDays);

  // #70: `recurrenceEndDate` is FAITHFUL under the shadow fidelity contract in
  // `adapters.ts` (written iff `end.kind === 'onDate'`), so a series with a
  // `never` or `afterCount` end lands in the ongoing branch below. "Repeats" is
  // `isRepeatingActivity` (the legacy enum OR `rule`), a pure leaf check: a
  // record that carries a `rule` but a stale `recurrence: 'none'` (a breach of
  // that contract) was treated as a past one-off and silently STOPPED syncing to
  // Google; now it errs toward the ongoing branch, the safe direction. Do not
  // import the engine or the adapters here: expanding an `afterCount` rule to
  // answer a boolean walks up to HARD_CAP, and this runs once per activity per
  // reconcile.
  if (isRepeatingActivity(activity) && !activity.recurrenceEndDate) {
    return start <= futureBound; // ongoing recurring
  }
  const lastRelevant = (activity.recurrenceEndDate ?? activity.endDate ?? activity.date).slice(
    0,
    10
  );
  return lastRelevant >= pastBound && start <= futureBound;
}

/**
 * Whether an activity is eligible to be pushed as a whole (master) event: active,
 * in-window, and NOT a recurring-override child. Override children (`parentActivityId`
 * set) are deliberately excluded from the master path so they never create a second
 * top-level event alongside the master's generated instance — instead they are applied
 * as Google recurring-instance EXCEPTIONS (`exceptionUpserts`, see `planReconcile`).
 */
export function isPushable(activity: FamilyActivity, todayYmd: string): boolean {
  return (
    activity.isActive &&
    activity.parentActivityId === undefined &&
    activityInWindow(activity, todayYmd)
  );
}

/**
 * Where an activity's MASTER event actually lives remotely.
 *
 * The LINK is the authority. The derived id (`derive`, the reconciled connection's
 * provider's `ownEventIds.derive`; never a union across providers) is only the fallback
 * for an activity beanies has not pushed yet, and a provider that assigns its own ids
 * passes none: then there is no id until the link exists.
 *
 * Before the one-time import (#94) the link and the derived id were always equal for
 * master links, so the old inline derivation in `planReconcile` read as harmless
 * redundancy. It was not: an ADOPTED link points at a foreign id (an event the family
 * already had), and deriving the id there would have made the engine insert a duplicate
 * beside the user's real event, which is the exact thing the import exists to prevent.
 *
 * Provably a no-op for existing data: `recordLink` is the only writer of a master
 * link's id, and it records what the push created. See the migration-safety test in
 * `reconcilePlan.test.ts`.
 */
export function masterEventId(
  link: Pick<CalendarEventLink, 'googleEventId'> | undefined,
  activityId: string,
  derive?: (activityId: string) => string
): string | undefined {
  return (link ? remoteEventIdOf(link) : undefined) ?? derive?.(activityId);
}

/**
 * Build the reconcile plan. Pure. `links` is this connection's existing links.
 * `hash` (REQUIRED, from `makePushHashContext()`) carries the member-name resolver
 * (a member rename re-pushes the affected activities — #32 F3) and the persisted home
 * zone, which is folded per link by `hashFoldsHomeZone` (adopted events never fold it).
 * `derive` is the connection's provider's own-event-id rule, when it has one (see
 * `masterEventId`).
 */
export function planReconcile(
  activities: FamilyActivity[],
  links: CalendarEventLink[],
  todayYmd: string,
  hash: PushHashContext,
  derive?: (activityId: string) => string
): ReconcilePlan {
  // The hash context for ONE link: the home zone folds only for an event beanies
  // created (see `hashFoldsHomeZone`). Masters pass their own link; exceptions pass
  // the MASTER's, because the instance lives in the master's event.
  const zoneCtx = (link?: CalendarEventLink): PushHashContext => pushHashContextForLink(hash, link);

  // Partition links by kind up front. This is mandatory: `deletes` filters by
  // `pushableIds` (which never contains an override-child id), so an exception link
  // left in the master pool would be misclassified as a stray master link and its
  // Google INSTANCE deleted. Exception links are governed solely by exceptionRestores.
  const masterLinks = links.filter((l) => !l.exceptionOf);
  const exceptionLinks = links.filter((l) => l.exceptionOf);

  const linkByActivity = new Map(masterLinks.map((l) => [l.activityId, l]));
  const pushable = activities.filter((a) => isPushable(a, todayYmd));
  const pushableIds = new Set(pushable.map((a) => a.id));

  // Activities beanies may NOT write to Google (#94): an imported event created by
  // someone else, living on another calendar, or repeating in a way beanies cannot
  // express. Computed once and applied to BOTH upserts and the exception path — an
  // override child of an invited series must never patch or cancel an instance of
  // someone else's recurring event.
  const suppressed = new Set(
    masterLinks.filter((l) => !beaniesMayPush(l)).map((l) => l.activityId)
  );

  /**
   * Activities Google would deterministically refuse (a malformed time or date).
   *
   * 🔴 APPLIED TO THE TWO OUTPUT ARRAYS ONLY — never to `pushableIds`, never to
   * `suppressed`, and never to `mastersById`. Each of those three would DESTROY
   * the family's data rather than merely skipping a push:
   *
   *  - `pushableIds`: the delete loop below keeps a link only via
   *    `pushableIds.has(id) && !suppressed.has(id)`, so a blocked activity would
   *    fall through to `deletes.push(l)` and its Google event would be DELETED
   *    because somebody typed a bad time.
   *  - `suppressed`: same fall-through, same outcome.
   *  - `mastersById`: it is read a second time by `exceptionRestores`, which
   *    qualifies any link whose master is absent and hands it a null master —
   *    which `applyExceptionRestore` answers by DELETING the exception link,
   *    orphaning the family's overridden instance in Google.
   *
   * Filtering the outputs alone leaves the link and the remote event untouched and
   * merely stale, which is the correct conservative outcome: the event stops
   * being UPDATED until someone fixes the data, and nothing is lost.
   */
  const blocked = new Set(activities.filter((a) => pushBlockReason(a) !== null).map((a) => a.id));

  const mastersById = new Map(pushable.filter((a) => !suppressed.has(a.id)).map((a) => [a.id, a]));

  const upserts: ReconcileUpsert[] = pushable
    .filter((a) => !suppressed.has(a.id) && !blocked.has(a.id))
    .map((activity) => {
      const link = linkByActivity.get(activity.id);
      return {
        activity,
        eventId: link ? remoteEventIdOf(link) : undefined,
        hash: computePushHash(activity, zoneCtx(link)),
        existingHash: link?.lastPushedHash,
        origin: link?.origin,
      };
    });

  const activityIds = new Set(activities.map((a) => a.id));

  // A MASTER link whose activity is gone / inactive / out-of-window is resolved one
  // of two ways. For an event beanies created, delete it remotely and drop the link.
  // For an IMPORTED event, never touch Google: only forget the link, and only once
  // the activity itself is gone. While the activity merely sits inactive or outside
  // the push window, KEEP the link — dropping it would let a later re-entry into the
  // window mint a fresh deterministic id beside the user's original event, which is
  // the duplicate again, arriving months later and unexplainably.
  const deletes: CalendarEventLink[] = [];
  const unlinks: CalendarEventLink[] = [];
  for (const l of masterLinks) {
    if (pushableIds.has(l.activityId) && !suppressed.has(l.activityId)) continue;
    if (!beaniesMayDelete(l)) {
      if (!activityIds.has(l.activityId)) unlinks.push(l);
      continue;
    }
    deletes.push(l);
  }

  // Per-occurrence override children whose master is synced → apply as instance
  // exceptions. A child whose master isn't pushable is skipped here (no instance to
  // except) and its stale link, if any, is handled by exceptionRestores below.
  const exceptionLinkByChild = new Map(exceptionLinks.map((l) => [l.activityId, l]));
  const exceptionUpserts: ReconcileExceptionUpsert[] = [];
  for (const child of activities) {
    if (!child.parentActivityId) continue;
    const master = mastersById.get(child.parentActivityId);
    if (!master) continue; // parent not synced → no instance to modify
    // Skip HERE, not by removing the master from `mastersById` — see `blocked`.
    if (blocked.has(child.id) || blocked.has(child.parentActivityId)) continue;
    const occurrenceYmd = overrideOccurrenceYmd(child);
    const mode: 'modify' | 'cancel' = child.isActive ? 'modify' : 'cancel';
    const link = exceptionLinkByChild.get(child.id);
    const masterLink = linkByActivity.get(master.id);
    exceptionUpserts.push({
      child,
      master,
      occurrenceYmd,
      hash: computeExceptionHash(child, occurrenceYmd, mode, zoneCtx(masterLink)),
      existingHash: link?.lastPushedHash,
      existingInstanceId: link ? remoteEventIdOf(link) : undefined,
      mode,
      masterEventId: masterEventId(masterLink, master.id, derive),
    });
  }

  // Exception links whose child is gone (override deleted/reverted) OR whose master is
  // no longer pushable → restore the instance (or drop the link if the master is being
  // series-deleted; the engine gates on the master still being pushable).
  const exceptionRestores: ReconcileExceptionRestore[] = exceptionLinks
    .filter((l) => !activityIds.has(l.activityId) || !mastersById.has(l.exceptionOf!))
    .map((link) => ({ link, master: mastersById.get(link.exceptionOf!) ?? null }));

  return {
    upserts,
    deletes,
    unlinks,
    exceptionUpserts,
    exceptionRestores,
    // ⚠️ Only what was actually WITHHELD, not every malformed activity in the pod.
    // `blocked` spans all activities but is applied to `upserts` alone, so
    // `blocked.size` would warn forever about a two-year-old inactive activity that
    // was never a push candidate — and could never answer the question the event
    // exists for: did the predicate wrongly hold something back?
    blockedCount: pushable.filter((a) => !suppressed.has(a.id) && blocked.has(a.id)).length,
  };
}
