import { defineStore } from 'pinia';
import { ref, shallowRef, computed, watch } from 'vue';
import { celebrate } from '@/composables/useCelebration';
import { createMemberFiltered } from '@/composables/useMemberFiltered';
import { wrapAsync } from '@/composables/useStoreActions';
import { useToday } from '@/composables/useToday';
import { isDocLoaded } from '@/services/automerge/docService';
import { registerLoadMaintenance, storesAuthoritative } from '@/services/automerge/loadMaintenance';
import * as listRepo from '@/services/automerge/repositories/listRepository';
import * as cycleRepo from '@/services/automerge/repositories/listCycleRepository';
import { buildCycleSnapshot, expiredCycleIds, CYCLE_SWEEP_ENABLED } from '@/utils/listCycles';
import { clockVerdict, listCycleSweepClock } from '@/utils/cycleSweepClock';
import { list as projectionList } from '@/services/automerge/projection';
import {
  computeRecurringReset,
  isDueSoon,
  isFiled,
  isRecurring,
  listSubject,
  type ListSubject,
} from '@/utils/listLifecycle';
import { resolveListRule } from '@/services/recurrence/adapters';
import { listAssignees, toListAssigneePayload } from '@/utils/assignees';
import {
  CLEARED,
  invalidShowRule,
  isYmd,
  showPatchOnDueChange,
  showRuleOf,
  showRulePatch,
  type TodoShowRule,
} from '@/utils/todoPlate';
import { VISIBILITY_SURFACE, logShowRuleSet } from '@/utils/showRuleLog';
import { buildCopySeeds, freshItems } from '@/utils/listSeed';
import { getListTemplateByKey } from '@/constants/listTemplates';
import { getListCategory } from '@/constants/listCategories';
import {
  itemsForSession,
  listLink,
  listLinkPatch,
  listTripPatch,
  type ActivityLink,
  type ListLinkPatch,
  type ListLinkTarget,
} from '@/utils/activityLinks';
import { useTranslationStore } from '@/stores/translationStore';
import type { UIStringKey } from '@/services/translation/uiStrings';
import { useFamilyStore } from '@/stores/familyStore';
import { canSetNotifyParents } from '@/utils/audience';
import { toISODateString } from '@/utils/date';
import { logEvent } from '@/services/telemetry/logEvent';
import { skipWhileReadOnly } from '@/services/automerge/worker/writeGate';
import { reportError } from '@/utils/errorReporter';
import { showToast } from '@/composables/useToast';
import { trackFeature } from '@/services/analytics/plausible';
import type {
  FamilyList,
  FamilyListItem,
  ListCycle,
  CreateFamilyListInput,
  UpdateFamilyListInput,
  ListCategory,
  ListLifecycle,
  FamilyActivity,
} from '@/types/models';

/**
 * A copy failure whose cause we already classified, so the `catch` can put a stable
 * `error_code` on the Slack page instead of guessing from the message. Anything else
 * reaching that catch is the batch write itself, which reports `batch-write-threw`.
 */
class CopyFailure extends Error {
  // Explicit fields, not constructor parameter properties — `erasableSyntaxOnly`
  // rejects the shorthand.
  code: 'unknown-member' | 'verify-missing';
  /** What the USER is told. `wrapAsync` would otherwise toast `message` verbatim,
   *  which here is a bare member id or an internal count. */
  userMessageKey: UIStringKey;

  constructor(
    code: 'unknown-member' | 'verify-missing',
    userMessageKey: UIStringKey,
    message: string
  ) {
    super(message);
    this.name = 'CopyFailure';
    this.code = code;
    this.userMessageKey = userMessageKey;
  }
}

/**
 * The ownership pair a write carries, normalised, or null when it carries none. The store's
 * two write funnels (`createList`, `updateList`) pass every input through this, so callers
 * (`useShoppingListCommit`, the demo fixture, `ShoppingListDestination`) stay single-owner
 * and still write a pair in step. `assigneeIds` wins over a disagreeing `ownerId`; an empty
 * `assigneeIds` falls back to `ownerId`.
 */
function ownershipOf(input: {
  ownerId?: string;
  assigneeIds?: string[];
}): { assigneeIds: string[]; ownerId: string } | null {
  if (input.assigneeIds === undefined && input.ownerId === undefined) return null;
  const ids = input.assigneeIds?.length ? input.assigneeIds : input.ownerId ? [input.ownerId] : [];
  return toListAssigneePayload(ids);
}

/**
 * How the list's owner and assignees disagree, or null when they are in step (or there are no
 * `assigneeIds`). Only an older build (which writes `ownerId` alone) or two devices' concurrent
 * edits merging field by field can cause it. `owner-reordered`: the owner is listed but not
 * first, which reads as everyone listed, owner first; `owner-empty`: no owner, which reads as the
 * stored ids; `owner-not-listed`: it reads as the owner alone (`listAssignees`). The first two
 * readings keep everyone listed, so they heal to it on the list's next write through
 * `updateList`; `owner-not-listed` is never healed automatically (see `healsOwnerDrift`).
 */
type OwnerDrift = 'owner-reordered' | 'owner-empty' | 'owner-not-listed';
function ownerDrift(list: Pick<FamilyList, 'ownerId' | 'assigneeIds'>): OwnerDrift | null {
  const ids = list.assigneeIds;
  if (!ids?.length) return null;
  if (!list.ownerId) return ids.some(Boolean) ? 'owner-empty' : null;
  if (ids[0] === list.ownerId) return null;
  return ids.includes(list.ownerId) ? 'owner-reordered' : 'owner-not-listed';
}

/**
 * Whether an unattended write may store the drifted list's reading. Only the lossless cases:
 * `owner-not-listed` can be the field-by-field merge of two people edits (X wrote [B], Y wrote
 * owner A of [A, B, C]; merged owner A, ids [B]), and writing its `[ownerId]` reading would
 * delete B for good on the next reset. It stays as stored, read as the owner alone, until a
 * person sets the people (`setAssignees`).
 */
function healsOwnerDrift(drift: OwnerDrift | null): boolean {
  return drift === 'owner-reordered' || drift === 'owner-empty';
}

/**
 * Why a stored show rule reads as a fallback instead of what it says, or null when it reads as
 * stored. Only a value `showRuleOf` (`utils/todoPlate`) actually READS and rejects is a fault,
 * walking its own order, and the date and lead checks are `invalidShowRule`'s:
 *   - an undated subject (or none: `neverDueFault`'s case) is always `now` and reads nothing;
 *   - a `showOn` that is neither value;
 *   - repeating: a lead outside 1-30, unless `showOn: 'now'` already decided it;
 *   - one-off: a malformed `showFrom`, unless an explicit `showOn` already decided it.
 * A lead longer than the cadence leaves room for is NOT a fault: `showRuleOf` clamps it on read
 * and keeps the stored value on purpose (lengthening the repeat brings it back), so the check
 * takes no cadence.
 */
function storedShowRuleFault(subject: ListSubject | null): string | null {
  if (!subject || !isYmd(subject.dueDate ?? '')) return null;
  const { showOn } = subject;
  if (showOn !== undefined && showOn !== 'now' && showOn !== 'due') return 'invalid-show-on';
  if (subject.repeating) {
    const days = subject.showLeadDays;
    if (showOn === 'now' || days === undefined) return null;
    return invalidShowRule({ kind: 'lead', days }, true, null);
  }
  const date = subject.showFrom;
  if (showOn !== undefined || date === undefined) return null;
  return invalidShowRule({ kind: 'from', date }, false, null);
}

/**
 * Why a repeating list never comes due (`listSubject` is null), or null when it does or is a
 * one-off. `no-schedule`: neither `cadence` nor `frequency`, which `resolveListRule` returns as
 * null without a word (a list that never resets, preserved exactly); `no-reset-day`: a schedule
 * but no baseline or no next reset. An unknown `frequency` is left out: `resolveListRule`
 * reports it itself.
 */
function neverDueFault(list: FamilyList, subject: ListSubject | null): string | null {
  if (!isRecurring(list) || subject) return null;
  if (!list.cadence && list.frequency === undefined) return 'no-schedule';
  return resolveListRule(list) ? 'no-reset-day' : null;
}

/**
 * Lists already reported by `auditLists` this session, as `<event>:<list id>`: the once-set
 * pattern of `reportUnmappable` (`recurrence/adapters`), so a list that stays drifted is
 * reported once, not on every load.
 */
const auditedLists = new Set<string>();

/**
 * The load-time audit. Pure reads, never a write (no migration): logs, once per list per
 * session, `owner-drift` (owner and assignees disagree, requirement 12's fleet signal),
 * `list-never-due` (a repeating list that never comes due, so it never shows: no schedule, or a
 * schedule with no resolvable reset day) and `show-rule-invalid` (a stored rule that reads as a
 * fallback). Each has its own once-key, so one list can report both. `listAssignees` and
 * `listPlate` stay pure; the warning lives here.
 */
function auditLists(all: readonly FamilyList[], todayYmd: string): void {
  const once = (event: string, id: string): boolean => {
    const key = `${event}:${id}`;
    if (auditedLists.has(key)) return false;
    auditedLists.add(key);
    return true;
  };
  for (const list of all) {
    const drift = ownerDrift(list);
    if (drift && once('owner-drift', list.id)) {
      logEvent({
        level: 'warn',
        surface: 'lists',
        message: 'owner-drift',
        context: { action: 'owner-drift', detail: drift, count: list.assigneeIds?.length ?? 0 },
      });
    }
    const subject = listSubject(list, todayYmd);
    const kind = isRecurring(list) ? 'repeat' : 'once';
    const neverDue = neverDueFault(list, subject);
    if (neverDue && once('list-never-due', list.id)) {
      logEvent({
        level: 'warn',
        surface: 'lists',
        message: 'list-never-due',
        context: { action: 'list-never-due', detail: neverDue, kind },
      });
    }
    const fault = storedShowRuleFault(subject);
    if (fault && once('show-rule-invalid', list.id)) {
      logEvent({
        level: 'warn',
        surface: 'lists',
        message: 'show-rule-invalid',
        context: { action: 'show-rule-invalid', detail: fault, kind },
      });
    }
  }
}

/** A refused people change: logged with the reason, explained to the person in place. */
function refuseAssignees(detail: 'not-found' | 'empty'): void {
  logEvent({
    level: 'warn',
    surface: 'lists',
    message: 'assignees-refused',
    context: { action: 'assignees', detail },
  });
  if (detail === 'empty') {
    const t = useTranslationStore().t;
    showToast('info', t('lists.error.unknownOwner'), t('lists.error.unknownOwnerHelp'));
  }
}

/** A refused show-rule change, on the to-do rule's surface with `recur_surface: 'list'`. */
function refuseShowRule(detail: string): void {
  logEvent({
    level: 'warn',
    surface: VISIBILITY_SURFACE,
    message: 'refused',
    context: { action: 'show-rule', detail, recur_surface: 'list' },
  });
  showToast('info', useTranslationStore().t('lists.error.showRuleRefused'));
}

// Sort comparators — newest-created first / most-recently-completed first
// (same shapes todoStore uses).
const byCreatedDesc = (a: FamilyList, b: FamilyList) => b.createdAt.localeCompare(a.createdAt);
const byCompletedDesc = (a: FamilyList, b: FamilyList) =>
  (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt);

/**
 * Derive the list-level completion/filing keys that must change so a list's
 * completion state stays consistent with `items`. The single source of truth
 * for "did this list newly complete / un-complete", shared by
 * `toggleItem`/`addItem`/`removeItem`.
 *
 *  - one-off: file on the transition into all-done (guard: `!list.completed`),
 *    un-file when no longer all-done. `byMemberId` stamps `completedBy`; omit it
 *    on actor-less paths (item removal) — the list still files (leaves the active
 *    shelf) but with no `completedBy`, so no "finished by" notification fires.
 *  - recurring: mark `cycleCelebrated` on the transition into all-done (once).
 *    NEVER cleared here — clearing `cycleCelebrated` is a per-caller concern (a
 *    new cycle in `reconcileRecurringLists`, or new work added in `addItem`),
 *    so toggling an item off does NOT re-arm the celebration (once per cycle).
 *
 * Returns the patch (EMPTY when nothing changed — callers merge `items`
 * themselves) plus whether this was a real completion transition worth a
 * celebration (only `toggleItem` reads `shouldCelebrate`).
 */
function deriveCompletion(
  list: FamilyList,
  items: FamilyListItem[],
  byMemberId?: string
): { patch: UpdateFamilyListInput; shouldCelebrate: boolean } {
  const allDone = items.length > 0 && items.every((i) => i.completed);
  const patch: UpdateFamilyListInput = {};
  let shouldCelebrate = false;

  if (isRecurring(list)) {
    if (allDone && !list.cycleCelebrated) {
      patch.cycleCelebrated = true;
      shouldCelebrate = true;
    }
  } else if (allDone && !list.completed) {
    patch.completed = true;
    patch.completedBy = byMemberId;
    patch.completedAt = toISODateString(new Date());
    shouldCelebrate = true;
  } else if (!allDone && list.completed) {
    patch.completed = false;
    patch.completedBy = undefined;
    patch.completedAt = undefined;
  }
  return { patch, shouldCelebrate };
}

/**
 * Beanie Lists store (#33) — mirrors `todoStore`: same state triple, the same
 * `wrapAsync` error discipline (toast + `reportError`, returns result-or-null),
 * `createMemberFiltered` for the global member filter, and the shared
 * `celebrate('list-complete')` on completion (the full-screen bean shower). All lifecycle-conditional reads go
 * through `@/utils/listLifecycle` predicates — never inline `lifecycle === …`.
 *
 * Write invariants: list-level completion/filing is derived ONLY via
 * `deriveCompletion` (from `toggleItem`/`addItem`/`removeItem`); recurrence reset
 * lives ONLY in `reconcileRecurringLists`; the lifecycle flip (which clears the
 * completion triple) lives ONLY in `setLifecycle`. No other action mutates
 * `completed`/`completedBy`/`completedAt`/`lastResetDate`/`cycleCelebrated`.
 * In particular `renameList`/`updateItemText`/`reorderItems` deliberately do NOT
 * derive completion — they change the title/text/order, never which items exist
 * or their done-state.
 */
export const useListStore = defineStore('lists', () => {
  // State
  const lists = ref<FamilyList[]>([]);
  const isLoading = ref(false);
  const error = ref<string | null>(null);

  /**
   * Archived cycles of recurring lists. A `shallowRef` on purpose: the records are
   * immutable by contract (write-once, never patched), so the 2-3x Vue deep-proxy cost
   * documented in PERFORMANCE.md buys nothing. Every update REPLACES the array —
   * `.push`/`.splice` on a shallowRef are non-reactive and must not appear.
   */
  const cycles = shallowRef<ListCycle[]>([]);
  /** True only after a successful `loadCycles`. */
  const cyclesLoaded = ref(false);
  // Deliberately NOT the shared isLoading/error: a history read must never blank or
  // error the live-lists shelf, and `wrapAsync` toasts on whatever refs it is handed.
  const cyclesLoading = ref(false);
  const cyclesError = ref<string | null>(null);

  const { today, isVisible } = useToday();

  // ========== GETTERS ==========

  // Every display getter honors the global member filter (a list's assignees, through
  // `listAssignees`; `createMemberFiltered` keeps a list when ANY of them is selected,
  // treats no ids as always-included and returns the full set when the filter is 'all',
  // so default behavior is unchanged). The
  // Lists page reads these the same way To-Dos/Activities read their filtered
  // getters, so selecting a member narrows /lists identically.
  const filteredLists = createMemberFiltered(lists, (l) => listAssignees(l));

  const activeLists = computed(() =>
    filteredLists.value.filter((l) => !isFiled(l)).sort(byCreatedDesc)
  );
  const completedLists = computed(() =>
    filteredLists.value.filter((l) => isFiled(l)).sort(byCompletedDesc)
  );

  /**
   * Archived cycles, newest first, narrowed by the same global member filter as lists so
   * history behaves identically to the live shelf.
   */
  const filteredCycles = createMemberFiltered(cycles, (c) => listAssignees(c));
  const archivedCycles = computed(() =>
    [...filteredCycles.value].sort((a, b) => b.endedOn.localeCompare(a.endedOn))
  );

  /** Active lists that are due today or overdue (built on the shared predicate). */
  const dueSoonLists = computed(() => activeLists.value.filter((l) => isDueSoon(l, today.value)));

  /**
   * Count of lists overdue or due today, across ALL members — drives the nav
   * attention badge. Unfiltered (like the todo/goal/travel badges, which show
   * the whole family); future-dated lists and repeating lists between
   * resets are excluded by `isDueSoon`, filed lists by `isFiled`. Reaches 0 when nothing's due.
   */
  const dueListsCount = computed(
    () => lists.value.filter((l) => !isFiled(l) && isDueSoon(l, today.value)).length
  );

  /**
   * Where a shopping list's ingredients may be ADDED (#116): the family's one-off,
   * unfiled lists, shopping ('out') first, then newest first.
   *
   * Deliberately UNFILTERED (`lists`, not `filteredLists`): the global member filter
   * must never hide the family's grocery list from the picker. Recurring lists are
   * excluded, or a week's ingredients would become permanent weekly staples.
   */
  const shoppingDestinations = computed(() =>
    lists.value
      .filter((l) => !isRecurring(l) && !isFiled(l))
      .sort(
        (a, b) => Number(b.category === 'out') - Number(a.category === 'out') || byCreatedDesc(a, b)
      )
  );

  /** Active lists grouped by category (insertion order = active sort order). */
  const listsByCategory = computed(() => {
    const map = new Map<ListCategory, FamilyList[]>();
    for (const l of activeLists.value) {
      const arr = map.get(l.category) ?? [];
      arr.push(l);
      map.set(l.category, arr);
    }
    return map;
  });

  // ========== ACTIONS ==========

  async function loadLists(): Promise<void> {
    // No-op when the Automerge doc isn't loaded yet (e.g. a page mounts during
    // a Drive reconnect, before the central load sequence runs). Reading the
    // collection would throw "No Automerge document loaded" and surface a
    // spurious red toast. The central load re-runs loadLists once the doc is
    // ready. Matches the isDocLoaded() guard in notifications/overlap stores.
    if (!isDocLoaded()) return;
    await wrapAsync(
      isLoading,
      error,
      async () => {
        lists.value = await listRepo.getAllLists();
      },
      { action: 'listStore:loadLists' }
    );
    auditLists(lists.value, today.value);
    await loadCycles();
    // READ-ONLY (2026-11-15): the daily reset is load maintenance (registered below), run
    // after the stores were reloaded from the authoritative document. Awaiting it here made a
    // snapshot paint wait for the whole Automerge rebuild.
  }

  /**
   * Archived cycles. Its OWN loading/error refs, deliberately: sharing the store's would
   * let a history read blank or error the live-lists shelf, and `wrapAsync` toasts on
   * whatever refs it is given.
   */
  async function loadCycles(): Promise<void> {
    if (!isDocLoaded()) return;
    await wrapAsync(
      cyclesLoading,
      cyclesError,
      async () => {
        cycles.value = await cycleRepo.getAllCycles();
        cyclesLoaded.value = true;
      },
      // History is a secondary read on a page whose PRIMARY content is the live lists.
      // A failure must not throw a toast over a working page at boot; the shelf renders
      // its own empty state and `cyclesError` records the reason.
      { action: 'listStore:loadCycles', errorToast: false }
    );
    if (cyclesError.value) {
      cycles.value = [];
      cyclesLoaded.value = false;
    }
  }

  /**
   * The ONE daily pass. Re-entrancy-guarded because `loadLists`, the `today` watcher and
   * a PWA resume can overlap, and two concurrent passes over the same list would both
   * read its pre-reset state.
   *
   * Called from BOTH load maintenance (after every authoritative store reload) and the
   * watcher, and both are required: `watch(today)` is not `immediate` and `today` is set at
   * module load, so for a user who opens the app fresh each day the watcher never fires in
   * that session.
   */
  let maintaining = false;
  async function runDailyMaintenance(): Promise<void> {
    if (maintaining) return;
    // Read-only (#95 R5.28): every reset and sweep write would be refused. Skipped, not
    // attempted, so nothing is lost and nothing toasts; the next writable run catches up.
    if (skipWhileReadOnly('list-maintenance')) return;
    maintaining = true;
    try {
      await reconcileRecurringLists();
      await sweepExpiredCycles();
    } finally {
      maintaining = false;
    }
  }

  /**
   * Delete archived cycles past the keep window.
   *
   * Deliberately its own function rather than a tail of `reconcileRecurringLists`, whose
   * docstring reads "the ONE write path for the clock advanced": hiding an irreversible
   * delete behind a benign name is the kind of thing that survives ten reviews and then
   * surprises somebody. It is named for what it does.
   *
   * Never throws. A sweep failure must not affect tomorrow's reset.
   */
  async function sweepExpiredCycles(): Promise<void> {
    // 1. Kill switch — a data-loss report is answered with a one-line release.
    if (!CYCLE_SWEEP_ENABLED) return;

    // 2. Never sweep a document whose load has not provably completed. `isDocLoaded()` is
    //    the real guard here: the projection arrives in per-collection chunks and this
    //    flips only on the last one. `cyclesLoaded` is a cheap forward-compat check —
    //    what actually stops a mass delete is that the predicate is per-record.
    if (!isDocLoaded() || !cyclesLoaded.value) {
      logSweepSkip('not-loaded');
      return;
    }

    // 3. The clock. A wrong clock can only ever DELAY a deletion.
    const verdict = clockVerdict(today.value, listCycleSweepClock.read());
    if (verdict !== 'sweep') {
      // Each skip decides for itself whether to advance the cursor, because the two
      // answers have opposite failure modes and one rule cannot serve both:
      //
      //   first-run  — advance. Nothing was deleted; tomorrow is a real sweep.
      //   corrupt    — advance. Advancing IS the repair: it overwrites the bad reading,
      //                which is the only way a poisoned cursor ever unsticks itself.
      //   jumped     — advance. The reading is untrusted for DELETING, but leaving the
      //                cursor behind would re-warn on every app open forever. If the
      //                reading was garbage, `skip-corrupt` repairs it on the correction.
      //   regressed  — do NOT advance. Moving the high-water mark backwards is exactly
      //                the write that would let a wrong clock accelerate a deletion.
      //   same-day   — nothing to do, and deliberately silent: this is the normal path.
      if (verdict !== 'skip-regressed' && verdict !== 'skip-same-day') {
        listCycleSweepClock.record(today.value);
      }
      if (verdict === 'skip-first-run') logSweepSkip('first-run');
      else if (verdict === 'skip-jumped') logSweepSkip('clock-jumped');
      else if (verdict === 'skip-corrupt') logSweepSkip('clock-corrupt');
      else if (verdict === 'skip-regressed') logSweepSkip('clock-regressed');
      return;
    }

    try {
      // 4. Read the PROJECTION, not the reactive array: a stale array must never be able
      //    to widen a deletion.
      const stored = projectionList('listCycles');
      // A completed sweep with nothing to do — and it MUST advance the cursor. Leaving it
      // frozen (as an earlier draft did) means every family with no history yet re-reaches
      // the trusted-jump bound every eighth day and fires a false `clock-jumped` warning
      // forever, drowning the one signal that detects a genuinely bad clock.
      if (!stored.length) {
        listCycleSweepClock.record(today.value);
        return;
      }

      // 5. The pure predicate — keep-on-doubt, capped, oldest first.
      const ids = expiredCycleIds(stored, today.value);
      if (!ids.length) {
        listCycleSweepClock.record(today.value);
        return;
      }

      // 6. RESERVE the day BEFORE deleting anything. `MAX_SWEEP_DELETES` is a per-DAY cap,
      //    and it is only that if the day is actually claimed: recording afterwards means
      //    a failed write (or a kill in the window between the two) leaves the cursor on
      //    yesterday, and maintenance re-runs on every visit and every remote merge — so
      //    the cap degrades into 50-per-invocation and a whole archive can go in one
      //    session. Failing to reserve costs one day of retention; not reserving can cost
      //    the history.
      if (!listCycleSweepClock.record(today.value)) {
        logSweepSkip('cursor-write-failed');
        return;
      }

      await cycleRepo.deleteCycles(ids);

      // 7. Only mirror into the store AFTER the write resolved, so a failure leaves the
      //    UI showing what is actually still stored.
      const gone = new Set(ids);
      cycles.value = cycles.value.filter((c) => !gone.has(c.id));

      // 8. The count is the load-bearing signal: a run at or near the cap, sustained over
      //    days, is the fingerprint of a bad clock or a broken predicate — and the only
      //    way this feature's worst failure surfaces before a user reports it.
      logEvent({
        level: 'info',
        surface: 'recurrence',
        message: 'cycle-swept',
        context: {
          recur_surface: 'list',
          recur_outcome: 'swept',
          recur_children_removed: ids.length,
          recur_children_expected: stored.length,
        },
      });
    } catch (e) {
      logEvent({
        level: 'warn',
        surface: 'recurrence',
        message: 'cycle-sweep-failed',
        context: { recur_surface: 'list', recur_outcome: 'write-failed' },
      });
      reportError({
        surface: 'listStore.sweepExpiredCycles',
        message:
          'cycle retention sweep failed — nothing was deleted and the high-water day was not advanced, so it retries on the next app load or day advance',
        error: e,
        severity: 'warning',
        context: { recur_surface: 'list', recur_outcome: 'write-failed' },
      });
    }
  }

  /** A sweep that never runs is as much a bug as one that runs too eagerly. */
  function logSweepSkip(
    kind:
      | 'first-run'
      | 'clock-jumped'
      | 'clock-regressed'
      | 'clock-corrupt'
      | 'cursor-write-failed'
      | 'not-loaded'
  ): void {
    logEvent({
      level: 'warn',
      surface: 'recurrence',
      message: 'cycle-sweep-skipped',
      context: { recur_surface: 'list', recur_outcome: kind },
    });
  }

  /**
   * Create a list.
   *
   * ⚠️ Refuses an `ownerId` that does not resolve to a family member, INCLUDING the
   * empty string. This lives here, not in the callers, because there are four of
   * them (`NewListSheet` — which passes `currentMember?.id ?? ''` —
   * `createFromTemplate` with its arbitrary `overrides.ownerId`, `RecipeListSheet`,
   * and the copy path) and only one had the check. `copyListForMembers` already
   * states the same rule one layer down with `CopyFailure('unknown-member')`;
   * stating it in the store makes it one rule with one behaviour.
   *
   * A list owned by nobody is not a cosmetic defect. `classifyOwnerAudience` maps
   * an unresolvable owner to 'unassigned', which is how an unowned dated list ended
   * up arming the 09:00 reminder on every device in the house — the audience gate
   * in `buildListReminders` now refuses it, and this refuses to create it.
   */
  async function createList(raw: CreateFamilyListInput): Promise<FamilyList | null> {
    // The ownership pair is normalised here, whoever the caller is: `assigneeIds` wins,
    // `ownerId` is always its first (`toListAssigneePayload`).
    const input: CreateFamilyListInput = { ...raw, ...ownershipOf(raw) };
    const roster = useFamilyStore().members;
    // ⚠️ Only enforced once the roster is actually LOADED. Refusing against an
    // empty `members` would block list creation in any flow that seeds before the
    // family store has hydrated (first-run, template seeding) — a total failure,
    // and a strictly worse one than the dangling owner this prevents. With a
    // loaded roster, an empty set or any unresolvable assignee is a genuine bug.
    const assignees = listAssignees(input);
    if (
      roster.length > 0 &&
      (assignees.length === 0 || !assignees.every((id) => roster.some((m) => m.id === id)))
    ) {
      const t = useTranslationStore().t;
      // `silent`: reported here under a precise surface, so the toast must not
      // also auto-report on the catch-all `app` surface.
      showToast('error', t('lists.error.unknownOwner'), t('lists.error.unknownOwnerHelp'), {
        silent: true,
      });
      reportError({
        surface: 'lists',
        message:
          'refused to create a list with no assignee, or one that does not resolve to a family member. Check the caller resolves its people before calling createList; an unowned list reaches nobody and arms reminders on every device.',
        severity: 'error',
        context: { action: 'create_unknown_owner', count: assignees.length },
      });
      return null;
    }
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        const list = await listRepo.createList(input);
        lists.value = [...lists.value, list];
        return list;
      },
      { action: 'listStore:createList', surface: 'lists' }
    );
    return trackFeature(result ?? null, 'list');
  }

  /**
   * Create a blank one-off list. `memberId` becomes the creator and the default owner;
   * `overrides` are spread last (an owner, a link via `listTargetPatch`). The STORE owns the
   * Home default: `category` is taken out of `overrides` first, so a caller passing
   * `category: undefined` (an optional prop left unset) gets Home rather than erasing the
   * category. The emoji follows the category. Mirrors `createFromTemplate`. `null` has
   * already been toasted and reported by `createList`.
   */
  async function createBlankList(
    memberId: string,
    overrides: Partial<CreateFamilyListInput> = {}
  ): Promise<FamilyList | null> {
    const { category = 'home', ...rest } = overrides;
    return createList({
      title: useTranslationStore().t('lists.new.blankTitle'),
      // Read, not hardcoded: `getListCategory` is nullable, the fallback unreachable by construction.
      emoji: getListCategory(category)?.emoji ?? '📝',
      category,
      ownerId: memberId,
      items: [],
      lifecycle: 'oneoff',
      completed: false,
      createdBy: memberId,
      ...rest,
    });
  }

  /**
   * Seed a new list from a curated template. `memberId` becomes the creator and
   * the default owner (override `ownerId` via `overrides`). The template's name
   * is resolved to the current language at creation (then it's editable user
   * data); a recurring template stamps `lastResetDate` = today so its seeded
   * items aren't immediately reset.
   */
  async function createFromTemplate(
    key: string,
    memberId: string,
    overrides: Partial<CreateFamilyListInput> = {}
  ): Promise<FamilyList | null> {
    const tmpl = getListTemplateByKey(key);
    if (!tmpl) {
      // Only reachable through a stale key (templates are picked from the same table), so
      // it is a code defect, not a user error: log it loudly rather than returning quietly.
      logEvent({
        level: 'error',
        surface: 'lists',
        message: 'template_unknown',
        context: { action: 'template_unknown', kind: key },
      });
      return null;
    }
    const translate = useTranslationStore();
    const seed: CreateFamilyListInput = {
      title: translate.t(tmpl.nameKey),
      emoji: tmpl.icon,
      category: tmpl.category,
      ownerId: memberId,
      items: freshItems(tmpl.starterItems),
      lifecycle: tmpl.lifecycle,
      frequency: tmpl.frequency,
      lastResetDate: tmpl.lifecycle === 'recurring' ? today.value : undefined,
      cycleCelebrated: false,
      templateKey: tmpl.key,
      completed: false,
      createdBy: memberId,
      ...overrides,
    };
    return createList(seed);
  }

  /**
   * Copy `sourceId` once per selected bean, in ONE atomic write.
   *
   * Returns the created lists, or `null` when nothing was created — for ANY reason,
   * graceful or thrown. `wrapAsync` turns a throw into `undefined` and the `?? null`
   * below folds that into the same sentinel, so **callers branch on falsy**, never on
   * `=== null`. Every `null` has already been toasted and reported, so a caller must
   * not toast again (that would page Slack a second time via `showToast('error', …)`).
   *
   * Field policy lives in `buildCopySeeds` (`@/utils/listSeed`); this is orchestration.
   */
  async function copyListForMembers(
    sourceId: string,
    memberIds: string[],
    titleTemplate: string
  ): Promise<FamilyList[] | null> {
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        // Read the PROJECTION, not the reactive array — the same defence `deleteList`
        // uses, so a stale array cannot claim a list the document no longer has.
        const source = projectionList('lists').find((l) => l.id === sourceId);
        if (!source) {
          // A race, not a defect: another device deleted the list mid-gesture. Warn and
          // toast, but do NOT page, and do NOT throw — the user gets one clear message.
          reportError({
            surface: 'list-copy',
            message: 'copy source is no longer in the document',
            severity: 'warning',
            context: { action: 'copy_missing_source' },
          });
          showToast('error', useTranslationStore().t('lists.copy.sourceGone'));
          return null;
        }

        try {
          const familyStore = useFamilyStore();
          const owners = memberIds.map((id) => {
            const member = familyStore.members.find((m) => m.id === id);
            if (!member) {
              // Ids come from FamilyChipPicker, which renders familyStore members, so an
              // unknown id is a bug — and a list with a dangling ownerId is worse than a
              // failure the user can retry.
              throw new CopyFailure(
                'unknown-member',
                'lists.copy.unknownMember',
                `unknown member id ${id}`
              );
            }
            return { id: member.id, name: member.name };
          });

          const seeds = buildCopySeeds({
            source,
            owners,
            titleTemplate,
            today: today.value,
            createdBy: familyStore.currentMember?.id ?? '',
          });

          const created = await listRepo.createLists(seeds);
          // ONE array write, not one per copy.
          lists.value = [...lists.value, ...created];

          logEvent({
            level: 'info',
            surface: 'list-copy',
            message: `copy completed: ${created.length} lists, ${source.items.length} items, ${source.lifecycle}`,
            context: { action: 'copy_completed', kind: source.lifecycle },
          });
          return created;
        } catch (e) {
          // The repository's verify error means the batch COMMITTED and the lists are
          // merely invisible — so it must never be reported or worded as "nothing was
          // created". Telling the user that invites a retry that makes a second set.
          const failure =
            e instanceof listRepo.ListsNotVisibleError
              ? new CopyFailure('verify-missing', 'lists.copy.verifyFailed', e.message)
              : e instanceof CopyFailure
                ? e
                : null;

          // ONE explicit critical report — the Slack page — naming which step gave way.
          reportError({
            surface: 'list-copy',
            message:
              failure?.code === 'verify-missing'
                ? 'copy verify failed: the batch committed but the lists are not in the projection'
                : 'copy failed: nothing was created (the batch is atomic)',
            severity: 'critical',
            error: e,
            context: { action: 'copy_failed', error_code: failure?.code ?? 'batch-write-threw' },
          });

          if (failure) {
            // Own the toast for anything we classified: `wrapAsync` would surface the
            // raw Error text, which is a member id or an internal count. `silent` stops
            // `showToast` reporting a second time on top of the page above.
            showToast('error', useTranslationStore().t(failure.userMessageKey), undefined, {
              silent: true,
            });
            return null;
          }
          // Genuinely unexpected: rethrow so `wrapAsync` owns the toast, the `error`
          // ref and the engine-panic classification.
          throw e;
        }
      },
      { action: 'listStore:copyListForMembers' }
    );
    return trackFeature(result ?? null, 'list');
  }

  /**
   * The store's shared write funnel. Besides the caller's patch it keeps two invariants:
   *   - ownership: any `ownerId` / `assigneeIds` in the input is rewritten as one pair in
   *     step (`ownershipOf`); a write that carries none on a list drifted LOSSLESSLY (the
   *     owner listed but not first, or an empty owner: `healsOwnerDrift`) heals it in the same
   *     write to what it already reads as (`listAssignees`: everyone listed, owner first).
   *     Idempotent across devices, so the unattended reset in `reconcileRecurringLists` may
   *     carry it too. An owner that is not listed is left as stored: its reading drops people;
   *   - the show rule follows a one-off list's due date (`showPatchOnDueChange`, as
   *     `todoStore.updateTodo` does). A write that names the show fields itself wins.
   */
  async function updateList(id: string, input: UpdateFamilyListInput): Promise<FamilyList | null> {
    const existing = lists.value.find((l) => l.id === id);
    const ownership =
      ownershipOf(input) ??
      (existing && healsOwnerDrift(ownerDrift(existing))
        ? toListAssigneePayload(listAssignees(existing))
        : null);
    const namesRule = 'showFrom' in input || 'showOn' in input || 'showLeadDays' in input;
    const oneOff = existing && !isRecurring(existing) && input.lifecycle !== 'recurring';
    const follow =
      oneOff && 'dueDate' in input && !namesRule
        ? showPatchOnDueChange(existing, input.dueDate, 'list')
        : null;
    const patch: UpdateFamilyListInput = { ...input, ...ownership, ...follow };
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        const updated = await listRepo.updateList(id, patch);
        if (updated) {
          lists.value = lists.value.map((l) => (l.id === id ? updated : l));
        }
        return updated;
      },
      { action: 'listStore:updateList' }
    );
    // Deliberately NOT tracked. `feature_used` counts CREATION for all 16
    // features; instrumenting this update path too would rank lists top as a
    // pure measurement artifact (it is the store's shared write funnel — every
    // item tick, rename and link-clear lands here). It also runs unattended from
    // `reconcileRecurringLists` on a midnight/resume wake, and `feature_used` is
    // an interactive event.
    return result ?? null;
  }

  /**
   * @returns `true` deleted · `false` refused (nothing was said to the user yet) ·
   *   `null` threw (`wrapAsync` has already toasted). The caller must not toast on
   *   `null`, or the user gets two stacked errors for one failure.
   */
  async function deleteList(id: string): Promise<boolean | null> {
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        // A `delete` on an id that is already gone is a silent no-op in the worker, and
        // `deleteListWithCycles` resolves to `undefined` either way — so without this the
        // action reported success for a list it never touched (the exact silent-failure
        // class `useMemberRemoval` was written to close). Check the PROJECTION, not the
        // reactive array, so a stale array cannot fake either answer.
        if (!projectionList('lists').some((l) => l.id === id)) {
          reportError({
            surface: 'lists',
            message: 'deleteList called for a list that is no longer in the document',
            severity: 'warning',
            context: { action: 'delete_missing_list' },
          });
          return false;
        }
        // Deletes the list AND its whole history in one change, so no orphan window
        // exists. The intentional path, taken by a user who is present.
        await cycleRepo.deleteListWithCycles(id);
        lists.value = lists.value.filter((l) => l.id !== id);
        cycles.value = cycles.value.filter((c) => c.listId !== id);
        return true;
      },
      { action: 'listStore:deleteList' }
    );
    return result ?? null;
  }

  /**
   * Discard a blank list that was created up front (so it could open straight away) and
   * then closed without being touched: no items, and never edited since it was created
   * (`updatedAt` still equals `createdAt`; every edit restamps it). Anything else is kept.
   *
   * @returns `discarded` · `kept` (touched) · `gone` (already deleted, e.g. from inside the
   *   list) · `failed` (`deleteList` threw; `wrapAsync` has already toasted and reported).
   */
  async function discardIfUntouched(id: string): Promise<'discarded' | 'kept' | 'gone' | 'failed'> {
    const list = lists.value.find((l) => l.id === id);
    if (!list) return 'gone';
    if (list.items.length > 0 || list.updatedAt !== list.createdAt) return 'kept';
    const result = await deleteList(id);
    if (result === true) return 'discarded';
    return result === false ? 'gone' : 'failed';
  }

  /**
   * The ONE write path for "an item changed." Toggling the last open item
   * closed triggers completion: a one-off list is filed (+ celebrate once); a
   * recurring list celebrates once per cycle (`cycleCelebrated` guard) but is
   * never filed. Un-checking an item on a filed one-off un-files it.
   */
  /**
   * Celebrate a list completing, with an Undo that is safe against edits made in the meantime.
   *
   * The Undo re-reads the CURRENT list and clears completion only on the items THIS gesture
   * changed, then un-completes the list. It never writes back a pre-gesture snapshot: during
   * the 6-second toast a family can add a row or tick another one (or another device can), and
   * a whole-array restore would erase it. Same rule as `restoreItem`.
   */
  function celebrateWithUndo(
    listId: string,
    changedItemIds: string[],
    wasRecurring: boolean
  ): void {
    const changed = new Set(changedItemIds);
    celebrate('list-complete', {
      onUndo: () => {
        const current = lists.value.find((l) => l.id === listId);
        if (!current) return;
        const items = current.items.map((it) =>
          changed.has(it.id)
            ? { ...it, completed: false, completedBy: undefined, completedAt: undefined }
            : it
        );
        void updateList(listId, {
          items,
          completed: false,
          completedBy: undefined,
          completedAt: undefined,
          ...(wasRecurring ? { cycleCelebrated: false } : {}),
        });
      },
    });
  }

  /**
   * Tick or untick EVERY item in one write (#88 follow-up).
   *
   * Deliberately routed through the same `deriveCompletion` that `toggleItem`,
   * add and remove use, so filing, un-filing, the cycle flag and the celebration
   * all behave exactly as they do when a family ticks the last box by hand. The
   * tempting alternative — calling `toggleItem` per item — would be N CRDT
   * writes, N worker round-trips and N Drive sync payloads, and would fire the
   * celebration on the second-to-last one.
   *
   * Unticking everything un-files a completed list for the same reason: it is the
   * same derivation, run on the opposite input.
   */
  async function setAllItemsCompleted(
    listId: string,
    completed: boolean,
    byMemberId: string
  ): Promise<FamilyList | null> {
    const list = lists.value.find((l) => l.id === listId);
    if (!list) {
      // Never silent: a bulk action on a list that vanished mid-gesture is worth
      // one line in the console, and the caller gets null to act on.
      logEvent({
        level: 'warn',
        surface: 'lists',
        message: 'setAllItemsCompleted: list not found',
        context: { action: 'set_all_missing_list' },
      });
      return null;
    }

    const now = toISODateString(new Date());
    // ⚠️ Only items whose state ACTUALLY CHANGES are rewritten. Stamping every
    // item unconditionally erased who-did-what: a child ticks three of five, a
    // parent taps "Tick all", and all five then read as the parent's, re-dated to
    // now. On a recurring list that is permanent — `listCycles` archives
    // `completedBy` into the cycle history at rollover, and ADR-032 says history
    // is never truncated. `toggleItem` has always been careful this way; this is
    // the same care, applied to the bulk path.
    const items: FamilyListItem[] = list.items.map((it) =>
      it.completed === completed
        ? it
        : {
            ...it,
            completed,
            completedBy: completed ? byMemberId : undefined,
            completedAt: completed ? now : undefined,
          }
    );

    const { patch: completion, shouldCelebrate } = deriveCompletion(list, items, byMemberId);
    const updated = await updateList(listId, { items, ...completion });
    if (updated && shouldCelebrate) {
      const changedItemIds = list.items
        .filter((it) => it.completed !== completed)
        .map((it) => it.id);
      celebrateWithUndo(listId, changedItemIds, isRecurring(list));
    }
    return updated;
  }

  async function toggleItem(
    listId: string,
    itemId: string,
    byMemberId: string
  ): Promise<FamilyList | null> {
    const list = lists.value.find((l) => l.id === listId);
    if (!list) return null;

    const now = toISODateString(new Date());
    const items: FamilyListItem[] = list.items.map((it) => {
      if (it.id !== itemId) return it;
      const completed = !it.completed;
      return {
        ...it,
        completed,
        completedBy: completed ? byMemberId : undefined,
        completedAt: completed ? now : undefined,
      };
    });

    // Completion/filing is derived in one place (shared with add/remove).
    const { patch: completion, shouldCelebrate } = deriveCompletion(list, items, byMemberId);
    const updated = await updateList(listId, { items, ...completion });
    if (updated && shouldCelebrate) {
      celebrateWithUndo(listId, [itemId], isRecurring(list));
    }
    return updated;
  }

  /**
   * Add an open item. Adding new work re-opens the list: a filed one-off is
   * un-filed (via `deriveCompletion`), and a recurring list that was marked
   * done this cycle has `cycleCelebrated` cleared so finishing the new item
   * celebrates again (unlike toggling an existing item off, which is a
   * correction and keeps the once-per-cycle guard).
   */
  async function addItem(listId: string, title: string): Promise<FamilyList | null> {
    return addItems(listId, [title]);
  }

  /**
   * Append several open items in ONE write (#116, a recipe's ingredients). Same
   * re-open rules as `addItem`, which delegates here, so the two can never drift.
   *
   * ⚠️ Silent-null contract, same as `addItem`: a missing list returns `null` and
   * reports nothing. The repository already reports a concurrent delete and
   * `wrapAsync` (inside `updateList`) reports a throw, while each caller knows
   * what the null MEANS to its user (`useWallJobs` reports `list_add`, the
   * shopping-list commit reports `add_items_list_missing`), so reporting here too
   * would double every page.
   *
   * ⚠️ A whole-array write: the worker has no splice op, so this races a partner
   * ticking the same list (last writer wins on `items`), exactly as `addItem` does.
   */
  async function addItems(listId: string, titles: string[]): Promise<FamilyList | null> {
    const list = lists.value.find((l) => l.id === listId);
    if (!list) return null;
    const items = [...list.items, ...freshItems(titles)];
    const { patch } = deriveCompletion(list, items);
    if (isRecurring(list) && list.cycleCelebrated) patch.cycleCelebrated = false;
    return updateList(listId, { items, ...patch });
  }

  /**
   * Remove an item, re-deriving completion (shared with toggle/add). Deleting the
   * last open item makes a one-off all-done, so it files (moves to Completed) —
   * but with NO `completedBy` (no acting member on a remove), so no "finished by"
   * notification fires and no celebration plays. `shouldCelebrate` is ignored.
   */
  async function removeItem(listId: string, itemId: string): Promise<FamilyList | null> {
    const list = lists.value.find((l) => l.id === listId);
    if (!list) return null;
    const items = list.items.filter((i) => i.id !== itemId);
    const { patch } = deriveCompletion(list, items);
    return updateList(listId, { items, ...patch });
  }

  /**
   * Put ONE removed item back where it was. The undo half of `removeItem`.
   *
   * Deliberately NOT a whole-array restore. Writing back a snapshot taken
   * before the delete would clobber anything that happened in between, and on
   * the beanie wall that window is a 6-second toast with an add row sitting
   * directly under the same list: a family can add a row, tap Undo, and watch
   * the new row vanish. Reading the CURRENT items and splicing one back cannot
   * do that, and it makes a concurrent edit from another device safe too.
   *
   * Derives completion like `removeItem` does, so a one-off list that got FILED
   * by losing its last open item is un-filed on the way back. Idempotent: a
   * double-invoke returns the list untouched rather than inserting twice.
   */
  async function restoreItem(
    listId: string,
    item: FamilyListItem,
    index: number
  ): Promise<FamilyList | null> {
    const list = lists.value.find((l) => l.id === listId);
    if (!list) return null;
    if (list.items.some((i) => i.id === item.id)) return list;
    const items = [...list.items];
    items.splice(Math.max(0, Math.min(index, items.length)), 0, item);
    const { patch } = deriveCompletion(list, items);
    return updateList(listId, { items, ...patch });
  }

  /**
   * Rename a list. Trims; an empty/whitespace or unchanged title is a no-op
   * (returns the list unchanged) — a list must always have a title. Deliberately
   * does NOT derive completion: renaming changes neither which items exist nor
   * their done-state, so it must never touch the completion/filing triple.
   */
  async function renameList(listId: string, title: string): Promise<FamilyList | null> {
    const list = lists.value.find((l) => l.id === listId);
    if (!list) return null;
    const next = title.trim();
    if (!next || next === list.title) return list; // no-op revert / unchanged
    return updateList(listId, { title: next });
  }

  /**
   * Edit one item's text. Preserves the item's completion triple (spread). Trims;
   * an empty/whitespace or unchanged value is a no-op (returns the list unchanged)
   * — deletion is the remove button's job, never an emptied edit. Deliberately
   * does NOT derive completion (the set of items and their done-state is unchanged).
   */
  async function updateItemText(
    listId: string,
    itemId: string,
    title: string
  ): Promise<FamilyList | null> {
    const list = lists.value.find((l) => l.id === listId);
    if (!list) return null;
    const next = title.trim();
    const current = list.items.find((i) => i.id === itemId);
    if (!current || !next || next === current.title) return list; // no-op
    const items = list.items.map((it) => (it.id === itemId ? { ...it, title: next } : it));
    return updateList(listId, { items });
  }

  /**
   * Reorder items by moving the item at `fromIndex` to `toIndex`. Pure array
   * move; bounds-guarded (out-of-range or equal indices no-op). Deliberately does
   * NOT derive completion: same items, same done-state, just a different order.
   */
  async function reorderItems(
    listId: string,
    fromIndex: number,
    toIndex: number
  ): Promise<FamilyList | null> {
    const list = lists.value.find((l) => l.id === listId);
    if (!list) return null;
    const n = list.items.length;
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= n || toIndex >= n) {
      return list; // no-op on a degenerate move
    }
    const items = [...list.items];
    const [moved] = items.splice(fromIndex, 1);
    items.splice(toIndex, 0, moved!);
    return updateList(listId, { items });
  }

  /**
   * Switch a list between one-off and recurring — the ONE place the lifecycle
   * flip lives. Always clears the completion triple (`completed`/`completedBy`/
   * `completedAt`) via explicit `undefined` so a stale completion can't leak
   * across the flip (a recurring list must never be filed; a one-off must
   * re-derive filing from its items), and sets/clears the reset bookkeeping. The schedule
   * itself survives a round trip: only a list that never repeated starts on the weekly default.
   * Delegates to `updateList`, inheriting its `wrapAsync` toast + `reportError`.
   */
  async function setLifecycle(
    listId: string,
    lifecycle: ListLifecycle
  ): Promise<FamilyList | null> {
    const list = lists.value.find((l) => l.id === listId);
    if (!list) return null;
    // The show rule is cleared too: its kinds differ between one-off and repeating (a
    // "show from" date has no meaning on a repeating list, a lead none on a one-off).
    const cleared = {
      completed: undefined,
      completedBy: undefined,
      completedAt: undefined,
      ...CLEARED,
    };
    const patch: UpdateFamilyListInput =
      lifecycle === 'recurring'
        ? {
            ...cleared,
            lifecycle: 'recurring',
            // A kept `cadence` is the schedule, and its `frequency` shadow is left exactly as
            // stored: it is deliberately undefined for a cadence the legacy enum cannot express
            // (`listShadowFromCadence`), and writing 'weekly' there would make an older build
            // reset an every-2-weeks list weekly. Only a list with no cadence gets a frequency,
            // and the weekly default only when it never had one.
            ...(list.cadence ? {} : { frequency: list.frequency ?? 'weekly' }),
            dueDate: undefined,
            lastResetDate: today.value,
            cycleCelebrated: false,
          }
        : {
            ...cleared,
            lifecycle: 'oneoff',
            // The schedule (`frequency` + `cadence`) is deliberately KEPT, inert on a one-off
            // list (`resolveListRule` returns null unless the lifecycle is recurring). Clearing
            // it meant one stray tap on One-off and a tap back on Repeats turned a daily list
            // into a weekly one (the default below), which then stopped resetting every day
            // (greg's family, 2026-11-13). Both fields are kept together, untouched, so the round
            // trip restores exactly the schedule the list had, shadow included (the recurring
            // branch above writes no `frequency` over a kept cadence).
            lastResetDate: undefined,
            cycleCelebrated: undefined,
            // `notifyParents` is deliberately KEPT (inert on a one-off list): clearing it here
            // would let a child drop the parents' setting via one-off -> recurring. Its one
            // write path is `setNotifyParents` (adults only).
          };
    return updateList(listId, patch);
  }

  /**
   * "Keep Parents Posted" on a child's recurring list: parents see it every time, not only when
   * missed (`utils/audience.ts`). Written as `true` or cleared with `undefined`, never `false`.
   * The flag's ONE write path. Refuses (returns null, logs `refused`) a missing list, a one-off
   * list and a non-adult viewer (`canSetNotifyParents`); only the last toasts, since it is the
   * one the person can act on. A failed write is reported by `updateList`'s `wrapAsync`.
   */
  async function setNotifyParents(listId: string, on: boolean): Promise<FamilyList | null> {
    const list = lists.value.find((l) => l.id === listId);
    // A stale drawer (the list was deleted, or turned one-off on another device and the change
    // just synced) or a child viewer: refuse, and say why in the firehose. Only the non-adult
    // case is something the person can act on, so only it toasts.
    const refused = !list
      ? 'not-found'
      : !isRecurring(list)
        ? 'not-recurring'
        : !canSetNotifyParents(useFamilyStore().currentMember)
          ? 'not-adult'
          : null;
    if (refused) {
      logEvent({
        level: 'warn',
        surface: 'recurrence',
        message: 'refused',
        context: { action: 'notify-parents', recur_surface: 'list', detail: refused },
      });
      if (refused === 'not-adult') {
        showToast('info', useTranslationStore().t('recurrence.notifyParents.adultsOnly'));
      }
      return null;
    }
    const result = await updateList(listId, { notifyParents: on ? true : undefined });
    if (result) {
      logEvent({
        level: 'info',
        surface: 'recurrence',
        message: 'notify_parents_set',
        context: { recur_surface: 'list', action: on ? 'on' : 'off' },
      });
    }
    return result;
  }

  /**
   * Who a list is for: the ONE ownership write path from the drawer. Once the roster is
   * loaded it drops ids that no longer resolve (the people picker keeps ids outside its
   * member list, and nothing cascades lists on member removal, so refusing them would block
   * every people edit on a list holding a removed member). Refuses only an empty result
   * (toast + `assignees-refused`) and a missing list (logged only). Logs `assignees-set`
   * with the assignee count and, when stale ids were dropped, `assignees-pruned` with how
   * many (`count`), so neither event overloads `detail`, which is a refusal's reason. A
   * failed write is reported by `updateList`'s `wrapAsync`.
   */
  async function setAssignees(id: string, ids: readonly string[]): Promise<FamilyList | null> {
    if (!lists.value.some((l) => l.id === id)) {
      refuseAssignees('not-found');
      return null;
    }
    const roster = useFamilyStore().members;
    const wanted = [...new Set(ids.filter(Boolean))];
    const kept = roster.length > 0 ? wanted.filter((m) => roster.some((r) => r.id === m)) : wanted;
    if (kept.length === 0) {
      refuseAssignees('empty');
      return null;
    }
    const result = await updateList(id, toListAssigneePayload(kept));
    if (result) {
      logEvent({
        level: 'info',
        surface: 'lists',
        message: 'assignees-set',
        context: { action: 'assignees', count: kept.length },
      });
      const pruned = wanted.length - kept.length;
      if (pruned > 0) {
        logEvent({
          level: 'info',
          surface: 'lists',
          message: 'assignees-pruned',
          context: { action: 'assignees', count: pruned },
        });
      }
    }
    return result;
  }

  /**
   * When a list shows on the briefing, the Nook, the wall and the widget (`utils/todoPlate`).
   * Refuses (toast + log on the to-do rule's surface) a missing list and a rule
   * `invalidShowRule` rejects, with the lead clamped by the RESOLVED cadence
   * (`resolveListRule`), never `list.cadence`: a list made repeating by the lifecycle flip
   * stores `frequency` only. Writes through `showRulePatch` (non-default values only) and
   * logs the rule actually stored through the shared `logShowRuleSet`.
   */
  async function setShowRule(id: string, rule: TodoShowRule): Promise<FamilyList | null> {
    const list = lists.value.find((l) => l.id === id);
    if (!list) {
      refuseShowRule('not-found');
      return null;
    }
    const repeating = isRecurring(list);
    const invalid = invalidShowRule(rule, repeating, resolveListRule(list)?.rule);
    if (invalid) {
      refuseShowRule(invalid);
      return null;
    }
    const result = await updateList(id, showRulePatch(rule, repeating, 'list'));
    if (result) {
      const subject = listSubject(result, today.value);
      logShowRuleSet(subject ? showRuleOf(subject) : rule, repeating, 'list');
    }
    return result;
  }

  /**
   * Clear any list link to a now-deleted trip/activity, so the trip or activity simply stops
   * showing it (no orphan, no crash). Called from the vacation/activity delete paths. Each kind
   * is ONE batched write, reported via `wrapAsync`.
   *
   * ⚠️ NO 'recipe' case, deliberately. Recipe links are cleared inside
   * `recipeRepository.deleteRecipeCascade`'s ATOMIC batch (#88): a write from here, however
   * well reported, is a separate change that lands AFTER the parent has already atomically gone,
   * so a failure would leave a permanently orphaned link. Do not "fix" the asymmetry.
   */
  async function clearLinksFor(kind: 'trip' | 'activity', id: string): Promise<void> {
    if (kind === 'activity') {
      // Clears the id AND any session date together.
      const ids = lists.value.filter((l) => l.linkedActivityId === id).map((l) => l.id);
      await linkListsToActivity(ids, null);
      return;
    }
    await linkListsToTrip(
      listsForTrip(id).map((l) => l.id),
      null
    );
  }

  /**
   * The ONE writer of list link fields: one Automerge change for every list in `ids`. A list
   * deleted meanwhile (here or on another device) is skipped, never a failure. Returns the
   * patched lists, or `null` when the write failed (already toasted + reported by `wrapAsync`
   * under `action`, so trip and activity failures stay distinguishable). Private: callers use
   * the named verbs below, which build the patch through `activityLinks`.
   */
  async function patchListLinks(
    ids: readonly string[],
    patch: ListLinkPatch,
    action: string
  ): Promise<FamilyList[] | null> {
    if (!ids.length) return [];
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        const patched = await listRepo.patchLists(ids, patch, { onMissing: 'skip' });
        const byId = new Map(patched.map((l) => [l.id, l]));
        lists.value = lists.value.map((l) => byId.get(l.id) ?? l);
        return patched;
      },
      { action, surface: 'lists' }
    );
    return result ?? null;
  }

  /**
   * Link (or, for `null`, unlink) lists to an activity in ONE write, always writing the id and
   * the session date together (`listLinkPatch`). Mirrors `todoStore.linkTodosToActivity`.
   */
  function linkListsToActivity(
    ids: readonly string[],
    link: ActivityLink | null
  ): Promise<FamilyList[] | null> {
    return patchListLinks(ids, listLinkPatch(link), 'listStore:linkListsToActivity');
  }

  /** Link (or, for `null`, unlink) lists to a trip in ONE write. */
  function linkListsToTrip(
    ids: readonly string[],
    vacationId: string | null
  ): Promise<FamilyList[] | null> {
    return patchListLinks(ids, listTripPatch(vacationId), 'listStore:linkListsToTrip');
  }

  /** The lists linked to a trip (filed ones included, as the trip shows them). */
  function listsForTrip(vacationId: string): FamilyList[] {
    return lists.value.filter((l) => l.linkedVacationId === vacationId);
  }

  /**
   * Lists that can be attached to a trip or an activity: not filed, and not already linked to
   * one of that kind. Reads the UNFILTERED `lists` (not the member-filtered `activeLists`), so a
   * global member filter never hides a family list from the picker, the same reasoning as
   * `shoppingDestinations`. Newest first.
   */
  function attachableLists(kind: ListLinkTarget['kind']): FamilyList[] {
    return lists.value
      .filter((l) => !isFiled(l) && !(kind === 'trip' ? l.linkedVacationId : l.linkedActivityId))
      .sort(byCreatedDesc);
  }

  /**
   * Attach existing lists to a trip or an activity session. The ONE place the "attaching never
   * moves a list" rule lives: ids not attachable when this runs (linked elsewhere, filed or gone
   * since the caller read them) are dropped before the write. It is a check, not a lock: a link
   * made on another device DURING the awaited write is not seen. The repo also skips ids deleted
   * meanwhile, so the result can be shorter than `ids`. Returns the patched lists, or `null`
   * when the write failed.
   */
  function attachLists(
    ids: readonly string[],
    target: ListLinkTarget
  ): Promise<FamilyList[] | null> {
    const still = new Set(attachableLists(target.kind).map((l) => l.id));
    const keep = ids.filter((id) => still.has(id));
    return target.kind === 'trip'
      ? linkListsToTrip(keep, target.vacationId)
      : linkListsToActivity(keep, target.link);
  }

  /**
   * The lists that belong to `activity`'s `sessionYmd` session, with their scope
   * (`'every-session'` = linked to the whole of a repeating activity). See `utils/activityLinks`.
   */
  function listsForActivitySession(activity: FamilyActivity, sessionYmd: string) {
    return itemsForSession(lists.value, listLink, activity, sessionYmd);
  }

  /**
   * The ONE write path for "the clock advanced." Resets every recurring list
   * whose period has rolled over (uncheck all + bump `lastResetDate` + clear
   * `cycleCelebrated`). Idempotent and guarded against an empty set.
   */
  async function reconcileRecurringLists(): Promise<void> {
    if (!isDocLoaded() || !lists.value.length) return;
    const todayStr = today.value;
    for (const list of lists.value) {
      if (!isRecurring(list)) continue;
      const { shouldReset, nextResetDate } = computeRecurringReset(list, todayStr);
      if (!shouldReset) continue;

      const resetPatch = {
        items: list.items.map((i) => ({
          ...i,
          completed: false,
          completedBy: undefined,
          completedAt: undefined,
        })),
        lastResetDate: nextResetDate,
        cycleCelebrated: false,
      };

      // Snapshot the cycle from the list AS IT IS, before the reset. `null` means the
      // list has no items at all — "0 of 0" is noise, not history — so that case falls
      // through to the plain reset below, exactly as before this feature existed.
      const snapshot = buildCycleSnapshot(list, nextResetDate, toISODateString(new Date()));
      if (snapshot) {
        try {
          // Archive + reset as ONE atomic change: a cycle can never be archived without
          // its list being reset, nor a list reset without its cycle being kept.
          await cycleRepo.archiveCycleAndReset(
            snapshot,
            list.id,
            resetPatch,
            toISODateString(new Date())
          );
          // A batch mutation resolves to `undefined`, so success cannot be read from the
          // return value. Verify against the projection instead — otherwise a write that
          // resolves while changing nothing would be recorded as an archive.
          const after = await listRepo.getListById(list.id);
          if (!after) {
            // The list was deleted on another device and the merge landed mid-loop. The
            // reset op carries `onMissing: 'skip'`, so it no-opped while the cycle `set`
            // COMMITTED — the batch is not atomic in this one case. Reap the orphan here:
            // nothing else will, since the other device's `deleteListWithCycles` has
            // already been and gone and `expiredCycleIds` prunes only by age, so it would
            // otherwise sit on the history shelf under a deleted list for 90 days.
            //
            // This is an ordinary race, not a failure: no toast, no reportError. It used
            // to fall into the catch below and tell the user the archive had failed and
            // that state was consistent, neither of which was true.
            await cycleRepo.deleteCycles([snapshot.id]);
            logEvent({
              level: 'info',
              surface: 'recurrence',
              message: 'cycle-archive-skipped-list-deleted',
              context: { recur_surface: 'list', recur_outcome: 'list-deleted' },
            });
            continue;
          }
          if (after.lastResetDate !== nextResetDate) {
            throw new Error('archive+reset verify failed: lastResetDate did not advance');
          }
          cycles.value = [...cycles.value, snapshot];
          lists.value = lists.value.map((l) => (l.id === after.id ? after : l));
          logEvent({
            level: 'info',
            surface: 'recurrence',
            message: 'cycle-archived',
            context: { recur_surface: 'list', recur_outcome: 'archived' },
          });
        } catch (e) {
          // One list's failure must never abort the loop.
          logEvent({
            level: 'warn',
            surface: 'recurrence',
            message: 'cycle-archive-failed',
            context: { recur_surface: 'list', recur_outcome: 'write-failed' },
          });
          reportError({
            surface: 'listStore.reconcileRecurringLists',
            message:
              'archive+reset batch failed — the list did not reset; it retries on the next app load or day advance. State may be SPLIT: the cycle `set` and the list `patch` are separate ops, so the cycle can be present without the reset having landed',
            error: e,
            severity: 'error',
            context: { recur_surface: 'list', recur_outcome: 'write-failed' },
          });
          // Only toast when somebody is actually looking; this runs unattended at
          // midnight and on PWA resume, where a toast would be queued for nobody.
          // Optional-chained deliberately: this is inside a catch on an unattended
          // path, and an error handler that throws is worse than a missing toast.
          if (isVisible?.value) {
            showToast('error', useTranslationStore().t('lists.cycle.archiveFailed'));
          }
        }
        continue;
      }

      const written = await updateList(list.id, resetPatch);
      // #70: this ran on a background wake (midnight / PWA resume), so a failed
      // write had no user present to see a toast — the list silently kept its
      // stale ticks and `lastResetDate` was never stamped, so it would try again
      // forever with no trace. Record it.
      if (!written) {
        logEvent({
          level: 'warn',
          surface: 'recurrence',
          message: 'list-reset-failed',
          context: { recur_surface: 'list', recur_outcome: 'write-failed' },
        });
      }
    }
  }

  function resetState(): void {
    lists.value = [];
    isLoading.value = false;
    error.value = null;
    cycles.value = [];
    cyclesLoaded.value = false;
    cyclesLoading.value = false;
    cyclesError.value = null;
  }

  // Reset recurring lists when the local day advances (PWA wake / midnight /
  // tab restore). Guarded against an empty set; idempotent on same-day re-runs.
  // Not while the stores hold a snapshot: the reset would be computed from snapshot copies.
  // The maintenance run after the authoritative reload covers a day that rolled meanwhile.
  watch(today, () => {
    if (!storesAuthoritative.value) return;
    void runDailyMaintenance();
  });
  registerLoadMaintenance('list-daily', runDailyMaintenance);

  return {
    // State
    lists,
    isLoading,
    error,
    cycles,
    cyclesLoaded,
    archivedCycles,
    sweepExpiredCycles,
    // Getters (member-filtered, except dueListsCount which is whole-family)
    activeLists,
    completedLists,
    dueSoonLists,
    dueListsCount,
    listsByCategory,
    shoppingDestinations,
    // Actions
    loadLists,
    createList,
    createBlankList,
    createFromTemplate,
    copyListForMembers,
    updateList,
    deleteList,
    discardIfUntouched,
    toggleItem,
    addItem,
    addItems,
    removeItem,
    restoreItem,
    renameList,
    updateItemText,
    reorderItems,
    setLifecycle,
    setNotifyParents,
    setAssignees,
    setShowRule,
    setAllItemsCompleted,
    clearLinksFor,
    linkListsToActivity,
    linkListsToTrip,
    listsForTrip,
    attachableLists,
    attachLists,
    listsForActivitySession,
    reconcileRecurringLists,
    resetState,
  };
});
