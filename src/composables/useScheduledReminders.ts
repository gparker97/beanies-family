/**
 * Forward-window reminder source for OS local notifications (#55).
 *
 * `buildReminderSchedule` is pure + total: given an assembled snapshot, a `now`,
 * and the device prefs, it returns the reminders to schedule — each at
 * (event − lead), sorted soonest-first and capped to `MAX_SCHEDULED` (< the OS
 * pending-notification ceiling). Every item is built in its own try/catch so one
 * malformed record — or one whole source failing — never aborts the schedule.
 *
 * The composable wires it to the stores and exposes the reactive `reminderInput`
 * + `prefs`; the OS scheduler (`useLocalNotifications`) calls the pure builder
 * with a FRESH `now` each reschedule so no `fireAt` drifts past between recompute
 * and schedule. See `docs/plans/2026-07-23-notifications-end-to-end-native.md`.
 */
import { isContinuationDay } from '@/utils/calendar/occurrence';
import { computed, effectScope, type ComputedRef } from 'vue';
import { getActivePinia } from 'pinia';
import type {
  FamilyMember,
  TodoItem,
  FamilyList,
  SupportedTravelType,
  FamilyActivity,
  HelpfulHintType,
} from '@/types/models';
import type { NotificationOccurrence } from '@/utils/notifications';
import type { TravelSegmentOccurrence } from '@/utils/vacation';
import type { UIStringKey } from '@/services/translation/uiStrings';
import { useSettingsStore } from '@/stores/settingsStore';
import { useFamilyStore } from '@/stores/familyStore';
import { useActivityStore } from '@/stores/activityStore';
import { useTodoStore } from '@/stores/todoStore';
import { useVacationStore } from '@/stores/vacationStore';
import { useFlightStatusStore } from '@/stores/flightStatusStore';
import { useListStore } from '@/stores/listStore';
import { useTranslation } from '@/composables/useTranslation';
import { useToday } from '@/composables/useToday';
import { useArrivalAnnouncements } from '@/composables/useArrivalAnnouncements';
import { assembleOccurrencesByDate } from '@/utils/occurrenceAssembly';
import { addDaysYmd, formatTime12 } from '@/utils/date';
import { fillTemplate } from '@/utils/fillTemplate';
import { activityDisplayTitle } from '@/utils/occasions';
import type { ActivityReminderContext } from '@/utils/reminderSchedule';
import {
  activityReminderContext,
  localDateTime,
  minusMinutes,
  allDayAnchor,
  allDayFireTime,
  resolveOsActivityLead,
  DEFAULT_TRAVEL_LEADS,
} from '@/utils/reminderSchedule';
import { activityReminderId, listDueId, todoDueId, travelReminderId } from '@/utils/notifications';
import {
  CHANGE_NOTICE_DELAY_MS,
  travelArrivalId,
  travelCancelId,
  travelChangeId,
} from '@/utils/notifications/travel';
import { isChangeRecipient } from '@/utils/flightStatus/audience';
import {
  arrivalFireAt,
  arrivalLink,
  type ArrivalAnnouncement,
} from '@/utils/flightStatus/arrivalAnnouncement';
import { arrivalNoticeText } from '@/utils/flightStatus/copy';
import { occurrenceNotice } from '@/utils/flightStatus/occurrenceNotice';
import { dedupeHintsByKey } from '@/utils/helpfulHints';
import { entityDeepLink, type DeepLink } from '@/utils/entityDeepLink';
import {
  classifyListAudience,
  classifyTodoAudience,
  isCardTodoHiddenFrom,
  isDutyDone,
  ownerItemSurfaces,
} from '@/utils/audience';
import { canMemberSeeWhoOwnsWhat } from '@/composables/useMemberInfo';
import { resolveSegmentTravellers } from '@/utils/segmentTravellers';
import { isFiled, isRecurring, listProgress } from '@/utils/listLifecycle';
import { isFlagEnabled } from '@/config/flags';

/** How far ahead we arm reminders. Kept < the OS pending-notification ceiling via MAX_SCHEDULED. */
export const REMINDER_WINDOW_DAYS = 14;
/**
 * Hard cap on scheduled reminders (soonest kept). Android/iOS silently drop past
 * ~64 pending, so 60 is an iOS-ceiling constraint, not an arbitrary number.
 *
 * Earliest-first truncation is deliberate and self-healing: the 14-day window
 * rolls forward and `queueReschedule` runs on every foreground and data change,
 * so a far-out reminder that gets clipped today is armed once it comes into
 * range. Near-term reminders are also the ones you can still act on.
 *
 * NOTE: the 2026-07 activity back-fill materially raised occupancy. Before it,
 * `resolveOsActivityLead` gated out essentially the whole corpus (every stored
 * activity was `reminderMinutes: 0`), so truncation was near-theoretical; after
 * it, five daily recurring activities alone fill 70 slots in a 14-day window.
 * `notif_truncated: true` is therefore a ROUTINE signal now, not an alarm — only
 * actionable alongside a user report of a missing NEAR-TERM reminder.
 */
export const MAX_SCHEDULED = 60;

export type ReminderKind =
  'activity' | 'travel' | 'travel-change' | 'travel-arrival' | 'todo' | 'list';

export interface ScheduledReminder {
  /** Stable id (shared scheme with the in-app system → future unification). */
  id: string;
  fireAt: Date;
  title: string;
  body: string;
  kind: ReminderKind;
  /** Where a TAP on this notification should land. Carried verbatim into the
   *  notification payload (`extra.link`) and pushed straight to the router — the
   *  delivered notification id is a lossy hash, so the target must ride along.
   *  Same `{path,query}` shape the in-app bell "Open" uses. */
  deepLink: DeepLink;
}

export interface ReminderPrefs {
  remindersEnabled: boolean;
  todoReminderLead: number;
  /** Device default lead for activities that don't override it, and the
   *  fallback a duty reminder uses when the activity says "None". */
  activityReminderLead: number;
  /** Fully-resolved per-type lead map (defaults merged with device overrides). */
  travelReminderLeads: Partial<Record<SupportedTravelType, number>>;
  /** #40: per-device per-hint-type notification mute (absent key ⟹ enabled).
   *  Suppresses ONLY this device owner's notification for a hint to-do. */
  helpfulHintNotifyByType: Partial<Record<HelpfulHintType, boolean>>;
  /** #143: tell this device when an airline changes or cancels a flight. This device's switch
   *  AND the plan (`flightStatusStore.alertsEnabled`). Absent ⟹ off. */
  flightChangeAlerts?: boolean;
  /** #143: minutes before a family flight home lands that its reminder fires
   *  (`settingsStore.familyArrivalLead`). The switch needs no field: off, `arrivals` is empty. */
  familyArrivalLead: number;
}

export interface ReminderInput {
  occurrencesByDate: Record<string, NotificationOccurrence[]>;
  travelOccurrences: TravelSegmentOccurrence[];
  todos: TodoItem[];
  /**
   * The family's UNFILTERED lists. Deliberately not `listStore.activeLists`,
   * which applies the global member filter — that is a per-device *display*
   * preference, and letting it reach the scheduler would silently stop a
   * parent's own reminders the moment they filtered the Lists page to a child.
   * Empty when the `familyLists` flag is off.
   */
  lists: FamilyList[];
  currentMember: FamilyMember;
  resolveMember: (id: string) => FamilyMember | undefined;
  /** Inclusive local-day window bounds (YYYY-MM-DD) — occurrences outside are ignored. */
  windowStartISO: string;
  windowEndISO: string;
  /** #143: epoch ms this device first saw a change/cancel notice id for a segment (the
   *  flight-status store stamps and persists it, pre-dated when a push was the notice).
   *  Absent ⟹ no change notices. */
  noticeFirstSeen?: (id: string, segmentId: string) => number;
  /** #143: the family flights home this member is told about (`useArrivalAnnouncements`, shared
   *  with the bell; empty with the device's switch off). Absent ⟹ none. The list keeps its
   *  identity until an announcement changes, so a clock tick reschedules nothing. */
  arrivals?: readonly ArrivalAnnouncement[];
  /** Translation fn (injected → the builder stays pure). */
  t: (key: UIStringKey) => string;
}

function withinWindow(dateISO: string, startISO: string, endISO: string): boolean {
  return dateISO >= startISO && dateISO <= endISO;
}

export interface ReminderBuildResult {
  reminders: ScheduledReminder[];
  /** Dropped by a THROWN error — a malformed record. Actionable: data bug. */
  skipped: number;
  /**
   * Dropped by a RULE — the activity says None, a hidden audience, a
   * non-traveller, an anchorless duty. EXPECTED, not a bug. Deliberately
   * separate from `skipped`: conflating "we chose to drop this" with "this
   * record is broken" would make both counters unactionable, and these are the
   * branches most likely to be blamed for "my reminder didn't fire".
   */
  gated: number;
}

/**
 * Reminders for ONE activity occurrence.
 *
 * Pure and exported so the duty/None/anchor rules — the part of #55 that has
 * regressed twice — are unit-testable from a single activity + date, with no
 * occurrence-map fixture. `buildActivityReminders` is then iteration + try/catch.
 *
 * Emits EITHER the viewer's duty reminders (one per role — dropoff on
 * `startTime`, pickup on `endTime`) OR the generic activity reminder, never
 * both, mirroring the briefing's rule at `useCriticalItems.ts:191`. Both
 * emitting would collide: the ids would hash to the same `stableNotificationId`
 * and one would silently overwrite the other.
 */
export function remindersForActivityOccurrence(
  a: FamilyActivity,
  date: string,
  ctx: ActivityReminderContext,
  prefs: ReminderPrefs,
  nowMs: number,
  t: (key: UIStringKey) => string
): { reminders: ScheduledReminder[]; gated: number } {
  const out: ScheduledReminder[] = [];
  let gated = 0;
  const who = ctx.who.join(' · ');
  // An occasion names its milestone for this year ("... (turns 60)"); `ctx.title` stays the
  // plain title for every other caller of `activityReminderContext`.
  const title = activityDisplayTitle(a, date, t);

  // Two leads: the duty exemption applies ONLY to duty reminders. `ownLead ===
  // null` is the chip's "None" and must still suppress the generic reminder —
  // otherwise a pickup-only parent on a None activity with no endTime would fall
  // through and get a reminder they explicitly switched off.
  // No `!` on dutyLead: it is non-null only because of a branch inside
  // resolveOsActivityLead the compiler can't see. The null check in the loop is
  // dead today and stays as the fail-loud seam — an assertion here would turn a
  // future edit into minusMinutes(at, undefined) → NaN → an alarm at epoch-NaN.
  const ownLead = resolveOsActivityLead(a.reminderMinutes, false, prefs.activityReminderLead);
  const dutyLead = resolveOsActivityLead(a.reminderMinutes, true, prefs.activityReminderLead);

  // Count roles that HAVE an anchor, not roles that emitted. Three different
  // reasons a role emits nothing must NOT be conflated:
  //   • no anchor      → fall through to the generic reminder
  //   • already ticked → stay suppressed (the existing "don't nag" rule)
  //   • fireAt in past → stay suppressed (nothing left to say)
  // Counting emissions would resurrect a generic reminder the moment a parent
  // ticks their drop-off off — a new nag from the fix for a different bug.
  let dutyAnchored = 0;
  for (const role of ctx.dutyRoles) {
    // A duty fires on its OWN time. A role with no anchor emits nothing: falling
    // back to the 09:00 all-day anchor would tell a parent to collect their
    // child at breakfast.
    const anchorTime = role === 'dropoff' ? a.startTime : a.endTime;
    if (!anchorTime) {
      gated++;
      continue;
    }
    dutyAnchored++;
    if (isDutyDone(role === 'dropoff' ? a.dropoffCompletions : a.pickupCompletions, date)) continue;
    const at = localDateTime(date, anchorTime);
    if (!at) continue;
    if (dutyLead === null) continue; // see the no-`!` note above
    const fireAt = minusMinutes(at, dutyLead);
    if (fireAt.getTime() <= nowMs) continue;
    out.push({
      id: activityReminderId(a.id, date, role),
      fireAt,
      title,
      body: fillTemplate(
        t(role === 'dropoff' ? 'reminders.activityBodyDropoff' : 'reminders.activityBodyPickup'),
        { who }
      ),
      kind: 'activity',
      deepLink: entityDeepLink('activity', a.id),
    });
  }
  // Suppress the generic reminder only when a duty role actually had an anchor.
  if (dutyAnchored > 0) return { reminders: out, gated };
  if (ownLead === null) return { reminders: out, gated: gated + 1 }; // the chip says "None"

  // Generic reminder. An untimed (all-day) activity fires at the morning-of
  // anchor with no lead subtracted — it has no start to lead into.
  const at = a.startTime ? localDateTime(date, a.startTime) : allDayAnchor(date);
  if (!at) return { reminders: out, gated };
  const fireAt = a.startTime ? minusMinutes(at, ownLead) : at;
  if (fireAt.getTime() <= nowMs) return { reminders: out, gated };
  out.push({
    id: activityReminderId(a.id, date),
    fireAt,
    title,
    body: ctx.who.length
      ? fillTemplate(t('reminders.activityBodyWho'), { who })
      : t('reminders.activityBody'),
    kind: 'activity',
    deepLink: entityDeepLink('activity', a.id),
  });
  return { reminders: out, gated };
}

/** Activity reminders across the window — iteration + try/catch only. */
export function buildActivityReminders(
  input: ReminderInput,
  now: Date,
  prefs: ReminderPrefs
): ReminderBuildResult {
  const out: ScheduledReminder[] = [];
  let skipped = 0;
  let gated = 0;
  const nowMs = now.getTime();
  for (const [date, occurrences] of Object.entries(input.occurrencesByDate)) {
    if (!withinWindow(date, input.windowStartISO, input.windowEndISO)) continue;
    for (const occ of occurrences) {
      // The try MUST wrap activityReminderContext: it dereferences assignees,
      // `location` and the audience classifier on unvalidated CRDT data, so
      // moving it out would turn one malformed activity from a `skipped++` into
      // an aborted whole build.
      try {
        const a = occ?.activity;
        if (!a?.id) continue;
        // One reminder per event: a multi-day trip or weekend repeat is
        // reminded about on the day it starts, not every morning it covers.
        if (isContinuationDay(occ)) continue;
        const ctx = activityReminderContext(a, input.currentMember, input.resolveMember);
        if (!ctx.relevant) continue;
        const res = remindersForActivityOccurrence(a, date, ctx, prefs, nowMs, input.t);
        out.push(...res.reminders);
        gated += res.gated;
      } catch (err) {
        skipped++;
        console.warn(`[buildReminderSchedule] skipped activity occurrence on ${date}:`, err);
      }
    }
  }
  return { reminders: out, skipped, gated };
}

/**
 * Timed-to-do reminders — active, dated todos, device lead.
 *
 * The `classifyTodoAudience` gate is NOT optional: `input.todos` is the whole
 * family's unfiltered active list, so without it a to-do another adult assigned
 * privately to themselves is pushed to every family member's lock screen —
 * content the app deliberately hides in-app. It also applies the routine rule: a
 * child's repeating to-do (incl. a card reminder) arms nothing on a parent's
 * device unless it carries `notifyParents` (`missed` is always false here: this
 * builder only arms future fire times). Callers of the same rule:
 * `utils/notifications.ts` (`deriveNotifications`), `useCriticalItems.ts`,
 * `utils/widgetSnapshot.ts`, `reminderSchedule.ts` via `activityReminderContext`,
 * and here; if you add another surface, call the shared classifier rather than
 * re-deriving it.
 */
export function buildTodoReminders(
  input: ReminderInput,
  now: Date,
  prefs: ReminderPrefs
): ReminderBuildResult {
  const out: ScheduledReminder[] = [];
  let skipped = 0;
  let gated = 0;
  const nowMs = now.getTime();
  for (const todo of input.todos) {
    try {
      if (todo.completed || !todo.dueDate) continue;
      const audience = classifyTodoAudience(todo, input.currentMember, input.resolveMember, false);
      if (audience.kind === 'hidden') {
        gated++;
        continue; // someone else's — never surface it
      }
      // #40: a Helpful Hint whose type this device has muted → suppress only
      // THIS device owner's notification (the shared to-do still shows). Same
      // "expected rule-drop" bucket as the hidden-audience branch above.
      if (todo.hintType && prefs.helpfulHintNotifyByType?.[todo.hintType] === false) {
        gated++;
        continue;
      }
      const dateISO = todo.dueDate.slice(0, 10);
      if (!withinWindow(dateISO, input.windowStartISO, input.windowEndISO)) continue;
      // Untimed but dated → morning-of anchor, no lead subtracted. `allDayFireTime`
      // rather than a bare `allDayAnchor` so a to-do created or dated AFTER 09:00
      // on its own due day still fires, shortly afterwards, instead of silently
      // arming nothing — the same hole that was found in the list builder.
      const at = todo.dueTime
        ? localDateTime(todo.dueDate, todo.dueTime)
        : allDayFireTime(dateISO, todo.createdAt);
      if (!at) continue;
      const fireAt = todo.dueTime ? minusMinutes(at, prefs.todoReminderLead) : at;
      if (fireAt.getTime() <= nowMs) continue;
      out.push({
        id: todoDueId(todo.id, dateISO),
        fireAt,
        title: todo.title,
        body: todo.dueTime
          ? fillTemplate(input.t('reminders.todoBody'), { time: formatTime12(todo.dueTime) })
          : input.t('reminders.todoBodyAllDay'),
        kind: 'todo',
        // Covers Helpful Hint to-dos too — they are ordinary TodoItems.
        deepLink: entityDeepLink('todo', todo.id),
      });
    } catch (err) {
      skipped++;
      console.warn(`[buildReminderSchedule] skipped todo ${todo?.id ?? '?'}:`, err);
    }
  }
  return { reminders: out, skipped, gated };
}

/** An airline change older than this is history, not news: a device that was off for days and
 *  syncs it for the first time stays quiet (the bell still shows it). */
const CHANGE_NOTICE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * The OS notice for an airline change or cancellation (#143): one per revision (the id is keyed
 * on it), to every adult plus a travelling child (`isChangeRecipient`), fired as soon as the
 * device knows (its first-seen stamp + `CHANGE_NOTICE_DELAY_MS`) and dropped once the change
 * is 24 hours old (`CHANGE_NOTICE_MAX_AGE_MS`). A stamp the store pre-dated because a push
 * was the notice (#143 Phase 2) puts fireAt behind now, so it is dropped here too. Null when
 * there is nothing to say to this member.
 */
function buildChangeNotice(
  o: TravelSegmentOccurrence,
  input: ReminderInput,
  nowMs: number
): ScheduledReminder | null {
  const notice = occurrenceNotice(input.t, o);
  if (!notice || !isChangeRecipient(input.currentMember, o)) return null;
  if (!input.noticeFirstSeen || nowMs - notice.atMs > CHANGE_NOTICE_MAX_AGE_MS) return null;
  const id =
    notice.kind === 'cancelled'
      ? travelCancelId(o.segmentId, notice.revision)
      : travelChangeId(o.segmentId, notice.revision);
  // Fixed per device and revision: a fireAt that moves on every write re-arms a delivered
  // reminder. Once it is behind `now` it is simply dropped (it already fired, or is too late).
  const fireAt = input.noticeFirstSeen(id, o.segmentId) + CHANGE_NOTICE_DELAY_MS;
  if (fireAt <= nowMs) return null;
  return {
    id,
    fireAt: new Date(fireAt),
    title: notice.message,
    body: notice.was || o.title,
    kind: 'travel-change',
    deepLink: entityDeepLink('vacation', o.vacationId),
  };
}

/**
 * Travel reminders — departure occurrences only (SupportedTravelType), per-type lead.
 *
 * Filtered to the segment's actual travellers: without this every family
 * member's phone is woken 2h before a flight only one of them is on.
 * `resolveSegmentTravellers` owns the "undefined = the whole trip" rule; an
 * empty resolved list means the trip has no assignees, which still reminds
 * everyone (today's behaviour — don't tighten it here).
 */
export function buildTravelReminders(
  input: ReminderInput,
  now: Date,
  prefs: ReminderPrefs
): ReminderBuildResult {
  const out: ScheduledReminder[] = [];
  let skipped = 0;
  let gated = 0;
  const nowMs = now.getTime();
  for (const o of input.travelOccurrences) {
    try {
      if (o.kind !== 'departure') continue;
      // The airline's change notice has its own audience, so it runs before the traveller gate
      // below (a parent at home hears about the change; they are not reminded to leave).
      if (prefs.flightChangeAlerts) {
        const change = buildChangeNotice(o, input, nowMs);
        if (change) out.push(change);
      }
      if (!o.time) continue;
      const travellers = resolveSegmentTravellers(o.travellerIds, o.tripAssigneeIds);
      if (travellers.length > 0 && !travellers.includes(input.currentMember.id)) {
        gated++;
        continue;
      }
      const at = localDateTime(o.date, o.time);
      if (!at) continue;
      const lead =
        prefs.travelReminderLeads[o.transportType] ?? DEFAULT_TRAVEL_LEADS[o.transportType];
      const fireAt = minusMinutes(at, lead);
      if (fireAt.getTime() <= nowMs) continue;
      out.push({
        id: travelReminderId(o.segmentId, o.date),
        fireAt,
        title: o.title,
        body: fillTemplate(input.t('reminders.travelBody'), { time: formatTime12(o.time) }),
        kind: 'travel',
        // The occurrence already carries its parent trip id — no segment lookup.
        deepLink: entityDeepLink('vacation', o.vacationId),
      });
    } catch (err) {
      skipped++;
      console.warn(
        `[buildReminderSchedule] skipped travel occurrence ${o?.segmentId ?? '?'}:`,
        err
      );
    }
  }
  return { reminders: out, skipped, gated };
}

/**
 * Family flight arrivals (#143): one reminder per flight home, `prefs.familyArrivalLead` minutes
 * before it lands, to the people at home. Who and which flights is `arrivalAnnouncement`'s
 * decision (already applied to `input.arrivals`, which is empty with the switch off); this
 * builder only times them.
 *
 * Skipped: a flight that is over (it landed early with the app open: falling back to its
 * planned time would announce "is scheduled to land" after it had landed), and a landing
 * outside the scheduler's window (the list reaches as far as the bell's; every builder arms
 * `REMINDER_WINDOW_DAYS`). A fire time already behind `now` is dropped uncounted, as a departure
 * reminder's is: every landed flight would otherwise inflate `gated`.
 *
 * The id carries the landing date and no time, so a new estimate on the same day moves the
 * pending reminder (`reconcileScheduled` re-arms the whole set) and a slip to another day is a
 * new reminder. An estimate earlier than now plus the lead drops it (the bell and the
 * briefing row still show); one that slips after it fired re-arms the same id, and fires again
 * only while the new fire time is ahead.
 */
export function buildArrivalReminders(
  input: ReminderInput,
  now: Date,
  prefs: ReminderPrefs
): ReminderBuildResult {
  const out: ScheduledReminder[] = [];
  let skipped = 0;
  const nowMs = now.getTime();
  for (const a of input.arrivals ?? []) {
    try {
      if (a.over) continue;
      if (!withinWindow(a.date, input.windowStartISO, input.windowEndISO)) continue;
      const fireAt = arrivalFireAt(a, prefs.familyArrivalLead);
      if (!fireAt || fireAt.getTime() <= nowMs) continue;
      out.push({
        id: travelArrivalId(a.segmentId, a.date),
        fireAt,
        ...arrivalNoticeText(input.t, a, fireAt),
        kind: 'travel-arrival',
        deepLink: arrivalLink(a),
      });
    } catch (err) {
      skipped++;
      console.warn(`[buildReminderSchedule] skipped arrival ${a?.segmentId ?? '?'}:`, err);
    }
  }
  return { reminders: out, skipped, gated: 0 };
}

/**
 * Due-date reminders for one-off Beanie Lists: morning-of, assignees only (each of a
 * list's assignees, and a child assignee's adults). The list's show rule does not move them.
 *
 * The rule, and why each half of it is deliberate:
 *
 *  • ONLY an explicit `dueDate` schedules anything. A list that is merely
 *    *assigned* stays briefing-only. A due date is a commitment the family made;
 *    ownership alone is not, and waking a phone for every assigned list would
 *    make the ones that matter unreadable.
 *  • Recurring lists NEVER schedule. `dueDate` is one-off-only by model, so
 *    `isRecurring` is belt-and-braces — but a recurring list has no single day
 *    to fire on, and a weekly shop that alerted every morning would be the
 *    fastest way to get reminders switched off wholesale.
 *  • The 09:00 morning anchor, or a short catch-up for a list created after it.
 *    A list has no `dueTime` field at all, so every list reminder is an all-day
 *    one and fires AT `ALL_DAY_REMINDER_HOUR` with no lead subtracted — the same
 *    morning moment as an all-day activity or a dated-but-untimed to-do, rather
 *    than a second convention to learn. `listFireTime` owns the one exception:
 *    a list created at 3pm for tonight has already missed 09:00, and it fires
 *    shortly after creation instead.
 *
 * An OVERDUE list still schedules nothing: every candidate fire time on a past
 * day is behind `nowMs`, so the guard drops it. That is correct, not a gap — the
 * daily briefing is what carries overdue lists, and it says so with an `⏰`. It is
 * also what lets the body read "Due today" unconditionally: `listFireTime` can
 * only ever return a moment on the due day itself.
 *
 * `classifyListAudience` is NOT optional, for exactly the reason spelled out on
 * `buildTodoReminders`: `input.lists` is the whole family's corpus, so without it
 * a list one parent owns is pushed to every family member's lock screen.
 */
export function buildListReminders(
  input: ReminderInput,
  now: Date,
  /** Unused: a list has no time and so no lead to configure. Kept so every
   *  builder shares one `(input, now, prefs)` signature. */
  _prefs: ReminderPrefs
): ReminderBuildResult {
  const out: ScheduledReminder[] = [];
  let skipped = 0;
  let gated = 0;
  const nowMs = now.getTime();
  for (const list of input.lists) {
    try {
      if (isRecurring(list) || !list.dueDate) continue;
      if (isFiled(list)) continue; // ticked off already — nothing left to say
      // `ownerItemSurfaces` — the SAME predicate the in-app deriver uses, so the
      // drawer and the lock screen can never disagree about the same list (a review
      // caught them doing exactly that). Gating on `!== 'hidden'`, the shape
      // `buildTodoReminders` uses, would be wrong here: an empty or unresolvable
      // set of assignees (`listAssignees`) degrades to 'unassigned' and would arm
      // every phone in the house.
      // `deleteMember` does not cascade to lists, so that is permanent stored
      // state, not a transient race.
      // The routine gate is inert here (recurring lists are skipped above); called anyway so
      // every list consumer goes through the one entry point.
      const audience = classifyListAudience(list, input.currentMember, input.resolveMember, false);
      if (!ownerItemSurfaces(audience)) {
        gated++;
        continue; // not this viewer's to act on — never surface it
      }
      // Same `listProgress(...).open` the briefing and widget read (`remaining === 0` rule):
      // an empty or fully-ticked-but-unfiled list has nothing to shop for, and
      // "0 items left" is a worse notification than none.
      const remaining = listProgress(list).open;
      if (remaining === 0) {
        gated++;
        continue;
      }
      const dateISO = list.dueDate.slice(0, 10);
      if (!withinWindow(dateISO, input.windowStartISO, input.windowEndISO)) continue;
      // `createdAt`, never `updatedAt` — see the warning on `allDayFireTime`. A
      // value that moves on every write re-arms an already-delivered reminder.
      const fireAt = allDayFireTime(dateISO, list.createdAt);
      // Both drops are counted: they are the two most likely answers to "my list
      // reminder never fired", and a silent `continue` makes them undiagnosable
      // from CloudWatch. (`withinWindow` above stays uncounted, matching the other
      // three builders — a future-dated list is not yet in range, not a drop.)
      if (!fireAt) {
        gated++; // the catch-up would have spilled past the due day itself
        continue;
      }
      if (fireAt.getTime() <= nowMs) {
        gated++; // today's moment has already passed (an OVERDUE list exits at
        // `withinWindow` above, before this — it is out of range, not a drop)
        continue;
      }
      out.push({
        id: listDueId(list.id, dateISO),
        fireAt,
        title: list.title,
        // The `forChild` case names the child, mirroring the drawer's subtitle —
        // "Due today — 2 left" alone reads as the parent's own list.
        body:
          audience.kind === 'forChild'
            ? fillTemplate(input.t('reminders.listBodyForChild'), {
                n: String(remaining),
                who: audience.childNames.join(' · '),
              })
            : fillTemplate(input.t('reminders.listBody'), { n: String(remaining) }),
        kind: 'list',
        deepLink: entityDeepLink('list', list.id),
      });
    } catch (err) {
      skipped++;
      console.warn(`[buildReminderSchedule] skipped list ${list?.id ?? '?'}:`, err);
    }
  }
  return { reminders: out, skipped, gated };
}

/**
 * Assemble the full reminder schedule: soonest-first, capped to MAX_SCHEDULED.
 * Returns `[]` (never null) when reminders are off or there is no input.
 */
export function buildReminderSchedule(
  input: ReminderInput | null,
  now: Date,
  prefs: ReminderPrefs
): { reminders: ScheduledReminder[]; truncated: boolean; skipped: number; gated: number } {
  if (!input || !prefs.remindersEnabled)
    return { reminders: [], truncated: false, skipped: 0, gated: 0 };
  const parts = [
    buildActivityReminders(input, now, prefs),
    buildTravelReminders(input, now, prefs),
    buildTodoReminders(input, now, prefs),
    buildListReminders(input, now, prefs),
    buildArrivalReminders(input, now, prefs),
  ];
  const all = parts.flatMap((p) => p.reminders);
  // Surfaced as `notif_skipped`: a non-zero count against a healthy
  // `notif_count` is the only way to see one family's data quietly dropping a
  // reminder on every run.
  const skipped = parts.reduce((n, p) => n + p.skipped, 0);
  const gated = parts.reduce((n, p) => n + p.gated, 0);
  all.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
  const truncated = all.length > MAX_SCHEDULED;
  return { reminders: truncated ? all.slice(0, MAX_SCHEDULED) : all, truncated, skipped, gated };
}

export interface ScheduledReminderSources {
  reminderInput: ComputedRef<ReminderInput | null>;
  prefs: ComputedRef<ReminderPrefs>;
}

/**
 * One shared instance per Pinia. Two consumers read this input on native (the OS reminder
 * scheduler and the home-screen widget publisher, #130), and each fresh call would build its
 * own computed and repeat the 14-day occurrence + travel expansion on every data change. The
 * instance lives in a detached effect scope so it outlives whichever caller created it; a new
 * Pinia (a test, or a fresh app) gets a fresh instance. No active Pinia: not cached.
 */
const sharedSources = new WeakMap<object, ScheduledReminderSources>();

export function useScheduledReminders(): ScheduledReminderSources {
  const pinia = getActivePinia();
  if (!pinia) return createScheduledReminderSources();
  const cached = sharedSources.get(pinia);
  if (cached) return cached;
  const sources = effectScope(true).run(createScheduledReminderSources)!;
  sharedSources.set(pinia, sources);
  return sources;
}

function createScheduledReminderSources(): ScheduledReminderSources {
  const settingsStore = useSettingsStore();
  const familyStore = useFamilyStore();
  const activityStore = useActivityStore();
  const todoStore = useTodoStore();
  const vacationStore = useVacationStore();
  const flightStatusStore = useFlightStatusStore();
  const listStore = useListStore();
  const { t } = useTranslation();
  const { today } = useToday();
  const arrivalAnnouncements = useArrivalAnnouncements();

  const prefs = computed<ReminderPrefs>(() => ({
    remindersEnabled: settingsStore.remindersEnabled,
    todoReminderLead: settingsStore.todoReminderLead,
    activityReminderLead: settingsStore.activityReminderLead,
    travelReminderLeads: settingsStore.travelReminderLeads,
    helpfulHintNotifyByType: settingsStore.helpfulHintNotifyByType,
    flightChangeAlerts: flightStatusStore.alertsEnabled,
    familyArrivalLead: settingsStore.familyArrivalLead,
  }));

  // Reactive to activity/todo/travel data + the day clock. Bounded to the local
  // day window; the scheduler applies the finer fireAt cutoff with a fresh now.
  const reminderInput = computed<ReminderInput | null>(() => {
    const currentMember = familyStore.currentMember;
    if (!currentMember) return null;
    const windowStartISO = today.value;
    const windowEndISO = addDaysYmd(windowStartISO, REMINDER_WINDOW_DAYS);
    const start = new Date(`${windowStartISO}T00:00:00`);
    const end = new Date(`${windowEndISO}T23:59:59`);
    const seesCards = canMemberSeeWhoOwnsWhat(currentMember);
    return {
      occurrencesByDate: assembleOccurrencesByDate(
        activityStore.activeActivitiesForMonth,
        start,
        end
      ),
      travelOccurrences: vacationStore.travelSegmentOccurrencesInRange(
        windowStartISO,
        windowEndISO
      ),
      // #40: collapse CRDT-merge duplicate hints (same hintKey, different id) so
      // a duplicated hint is not scheduled — and thus notified — twice. Non-hint
      // to-dos pass through untouched.
      //
      // RAW `activeTodos` (scheduling is data), minus the card-made to-dos this viewer may not
      // see: an OS notification or a home-screen widget row (`useWidgetSnapshot` reads this
      // feed) must never be titled with a card's name on a child's device.
      todos: dedupeHintsByKey(todoStore.activeTodos).filter(
        (t) => !isCardTodoHiddenFrom(t, currentMember.id, seesCards)
      ),
      // RAW `lists`, not `activeLists` — see the note on `ReminderInput.lists`.
      // Flag-gated here, at the single point of entry, so the pure builder never
      // has to know about feature flags.
      lists: isFlagEnabled('familyLists') ? listStore.lists : [],
      currentMember,
      resolveMember: (id: string) => familyStore.members.find((m) => m.id === id),
      windowStartISO,
      windowEndISO,
      noticeFirstSeen: flightStatusStore.noticeFirstSeen,
      arrivals: arrivalAnnouncements.announcements.value,
      t,
    };
  });

  return { reminderInput, prefs };
}
