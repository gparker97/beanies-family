import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { celebrate } from '@/composables/useCelebration';
import { createMemberFiltered } from '@/composables/useMemberFiltered';
import { wrapAsync } from '@/composables/useStoreActions';
import { useToday } from '@/composables/useToday';
import * as todoRepo from '@/services/automerge/repositories/todoRepository';
import { normalizeAssignees } from '@/utils/assignees';
import { canSetNotifyParents, classifyAudience, isCardTodoHiddenFrom } from '@/utils/audience';
import { canMemberSeeWhoOwnsWhat } from '@/composables/useMemberInfo';
import { useFamilyStore } from '@/stores/familyStore';
import { sortTodos } from '@/utils/todo';
import {
  invalidShowRule,
  plateClock,
  platedTodos,
  showPatchOnDueChange,
  showRulePatch,
  todoPlate,
  todoShowRule,
  type ShownPlate,
  type PlatedTodo,
  type TodoShowRule,
} from '@/utils/todoPlate';
import { VISIBILITY_SURFACE, logShowRuleSet } from '@/utils/showRuleLog';
import {
  itemsForSession,
  todoLink,
  todoLinkPatch,
  type ActivityLink,
  type SessionItem,
} from '@/utils/activityLinks';
import { isHint, dedupeHintsByKey, type HintTodo } from '@/utils/helpfulHints';
import {
  advanceRepeat,
  isCardTodo,
  isRepeating,
  repeatStartDate,
  rollOverdue,
  skipLastOccurrence,
  startRepeat,
  todoCapabilities,
} from '@/utils/todoRecurrence';
import { createReconcileLoop } from '@/utils/reconcileLoop';
import { fillTemplate } from '@/utils/fillTemplate';
import type {
  TodoItem,
  CreateTodoInput,
  UpdateTodoInput,
  FamilyMember,
  FamilyActivity,
  RecurrenceRule,
  TodoRepeatLogEntry,
} from '@/types/models';
import type { UIStringKey } from '@/services/translation/uiStrings';
import { formatNookDate, toISODateString } from '@/utils/date';
import { isDocLoaded } from '@/services/automerge/docService';
import { registerLoadMaintenance, storesAuthoritative } from '@/services/automerge/loadMaintenance';
import { skipWhileReadOnly } from '@/services/automerge/worker/writeGate';
import { resolveTodoRule } from '@/services/recurrence/adapters';
import { ruleKey } from '@/services/recurrence/cadence';
import { createChangeGate } from '@/services/telemetry/emitPolicy';
import { trackFeature } from '@/services/analytics/plausible';
import { signalReviewMoment } from '@/utils/reviewMoments';
import { logEvent } from '@/services/telemetry/logEvent';
import { useActivityStore } from '@/stores/activityStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTranslationStore } from '@/stores/translationStore';
import { showToast } from '@/composables/useToast';

// Sort comparators — newest-created first / most-recently-completed first.
const byCreatedDesc = (a: TodoItem, b: TodoItem) => b.createdAt.localeCompare(a.createdAt);
const byCompletedDesc = (a: TodoItem, b: TodoItem) =>
  (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt);

// #40: the ONE consumption counter for hints, emitted from `toggleComplete` so
// every surface (briefing tick, to-do row, modal, Nook widget, wall job) is
// covered by one implementation. It counts TICKS, not net completions: an
// undo-then-retick logs twice and un-completing logs nothing (deliberate).
// `hint_op` is a closed enum: 'complete' (here), 'dismiss' and 'undo' (`discardTodo`).
// `route_path` says which surface ticked it (`/nook` = the briefing, `/todo` = the to-do page) — it is not
// auto-enriched, so it is read here exactly as OAuthNativeBridgePage does.
// Pairs with the `reconcile` generation event on the same surface. No emit
// gate: a tick is a discrete user action, not a re-emitted watcher outcome.
function logHintCompleted(todo: TodoItem): void {
  if (!isHint(todo)) return;
  logEvent({
    level: 'info',
    surface: 'helpful-hints',
    message: 'hint completed',
    context: {
      hint_type: todo.hintType,
      hint_op: 'complete',
      route_path: window.location.pathname,
    },
  });
}

// #123: repeating to-dos. Every event on this surface (`rolled`, `repeat_set`, `reconcile`,
// `refused`, the loop's failure report, `skipWhileReadOnly`) shares it, so one CloudWatch filter
// isolates the feature. Context reuses the allowlisted `recur_*`, `action`, `detail`, `count`.
const RECURRENCE_SURFACE = 'todo-recurrence';

/** The rule's shape as telemetry: enums and a small int only, never dates or titles. */
function ruleContext(rule: RecurrenceRule | undefined) {
  return rule ? { recur_unit: rule.unit, recur_interval: rule.interval } : {};
}

/** One user roll (done / skipped / the series' last occurrence), on the success path. */
function logRolled(
  todo: TodoItem,
  outcome: TodoRepeatLogEntry['outcome'] | 'series-ended',
  trimmed: number
): void {
  logEvent({
    level: 'info',
    surface: RECURRENCE_SURFACE,
    message: 'rolled',
    context: {
      recur_surface: 'todo',
      recur_outcome: outcome,
      ...ruleContext(resolveTodoRule(todo)?.rule),
      count: trimmed,
    },
  });
}

/** A repeat turned on at creation, changed, or turned off. */
function logRepeatSet(action: 'create' | 'change' | 'off', rule: RecurrenceRule | undefined): void {
  logEvent({
    level: 'info',
    surface: RECURRENCE_SURFACE,
    message: 'repeat_set',
    context: {
      recur_surface: 'todo',
      action,
      ...ruleContext(rule),
      ...(rule ? { recur_end: rule.end.kind } : {}),
    },
  });
}

/** "Keep Parents Posted" turned on (at creation or in the drawer) or off. */
function logNotifyParentsSet(on: boolean): void {
  logEvent({
    level: 'info',
    surface: RECURRENCE_SURFACE,
    message: 'notify_parents_set',
    context: { recur_surface: 'todo', action: on ? 'on' : 'off' },
  });
}

// "Show from" (`utils/todoPlate`): the show-rule writes and their refusals share one surface
// (`VISIBILITY_SURFACE`, `utils/showRuleLog`), so one CloudWatch filter isolates the feature.

/** Why `todoCapabilities(...).editShowRule` is off, as the refusal's `detail`. */
function showRuleRefusal(todo: TodoItem): string {
  if (isCardTodo(todo)) return 'card-made';
  if (isHint(todo)) return 'hint';
  if (todo.completed) return 'completed';
  return 'someday';
}

type RefusedAction = 'set-repeat' | 'someday' | 'skip' | 'delete' | 'notify-parents' | 'show-rule';

export const useTodoStore = defineStore('todos', () => {
  // State
  const todos = ref<TodoItem[]>([]);
  const isLoading = ref(false);
  const error = ref<string | null>(null);

  // Getters — to-dos live in one of three lanes: active (open, committed) /
  // someday (open, parked — "someday / maybe") / completed.
  //
  // Three feeds (Who Owns What, 2026-12-10):
  //  - `todos`, `activeTodos`, `allHintTodos` stay RAW: writes, reconcile and scheduling. The
  //    card-reminder reconciler reads raw `todos`; filtering it would make a child's device
  //    re-create card to-dos it cannot see.
  //  - `viewerTodos`: anything RENDERED. Raw `todos` minus the card-made to-dos this viewer may
  //    not see (`isCardTodoHiddenFrom`): a card to-do's title can be the card's name.
  //  - `filtered*`: `viewerTodos` plus the global member filter.
  // The viewer's permission is read with the pure predicate, never `responsibilityStore`: the
  // card-reminder side already depends on this store, so that import would be a cycle.
  const activeTodos = computed(() =>
    todos.value.filter((t) => !t.completed && !t.someday).sort(byCreatedDesc)
  );

  const familyStore = useFamilyStore();
  const viewerTodos = computed<TodoItem[]>(() => {
    const viewer = familyStore.currentMember;
    if (canMemberSeeWhoOwnsWhat(viewer)) return todos.value;
    return todos.value.filter((t) => !isCardTodoHiddenFrom(t, viewer?.id, false));
  });

  // #40: the manual/hint boundary — the single place hints are split out of the
  // "family's own tasks" lanes. `activeTodos` deliberately KEEPS hints (so the
  // #55 reminder path still schedules their notifications); every open /
  // scheduled / overdue lane and nav badge derives from `manualActiveTodos`
  // instead, so hints are structurally excluded from those surfaces in exactly
  // one place. Hints are surfaced ONLY via `hintTodos` / `visibleHintTodos`
  // below — on the to-do page's Helpful Hints section and, with their own fixed
  // framing, in the daily briefing (`useCriticalItems`).
  //
  // These three are DISPLAY lanes (the briefing, the to-do page's empty state, the nav badges
  // through `overdueTodos` / `dueTodayTodos`), so they derive from `viewerTodos`: a child's badge
  // never counts a to-do they cannot see.
  const manualActiveTodos = computed(() =>
    viewerTodos.value.filter((t) => !t.completed && !t.someday && !isHint(t)).sort(byCreatedDesc)
  );

  const somedayTodos = computed(() =>
    viewerTodos.value.filter((t) => !t.completed && t.someday).sort(byCreatedDesc)
  );

  const completedTodos = computed(() =>
    viewerTodos.value.filter((t) => t.completed).sort(byCompletedDesc)
  );

  const scheduledTodos = computed(() => manualActiveTodos.value.filter((t) => t.dueDate));

  const undatedTodos = computed(() => manualActiveTodos.value.filter((t) => !t.dueDate));

  // Attention computeds — surfaced via the sidebar/mobile-nav attention
  // badges (see useNavBadges) and the daily briefing (useCriticalItems).
  // Single source of truth: anywhere that needs "what's overdue or due
  // today" reads from here, not from inline filters. Hint to-dos never appear
  // here (they derive from manualActiveTodos), so they stay gentle.
  // Both read `todoPlate` (the one date rule) with a clock taken inside a computed that
  // depends on `today`, so they recompute at midnight; a timed to-do turns overdue on the next
  // recompute (the date or the to-dos changing).
  const { today } = useToday();
  function manualOnPlate(plate: ShownPlate): TodoItem[] {
    void today.value;
    const clock = plateClock();
    return manualActiveTodos.value.filter((t) => todoPlate(t, clock) === plate);
  }
  const overdueTodos = computed(() => manualOnPlate('overdue'));
  const dueTodayTodos = computed(() => manualOnPlate('today'));

  // #40: hint to-dos, deduped by hintKey (CRDT-merge collision resolver). The
  // ONLY getter that surfaces hints (to-do page + daily briefing).
  // `visibleHintTodos` additionally applies audience-based visibility so a
  // surprise-sensitive hint (e.g. a birthday present) is hidden from the person
  // it concerns. Typed `HintTodo[]`: the `filter(isHint)` narrowing survives the
  // generic dedupe, so consumers read `hintType` without a guard.
  const hintTodos = computed(() => dedupeHintsByKey(activeTodos.value.filter(isHint)));
  // ALL hint to-dos incl. completed (NOT deduped) — the reconcile engine needs
  // completed hints (a completed hint blocks regeneration) and the raw duplicates
  // (to collapse CRDT-merge copies). Display uses `hintTodos`; reconcile uses this.
  const allHintTodos = computed(() => todos.value.filter(isHint));
  function visibleHintTodos(
    viewer: FamilyMember,
    resolveMember: (id: string) => FamilyMember | undefined
  ): HintTodo[] {
    return hintTodos.value.filter(
      (t) => classifyAudience(normalizeAssignees(t), viewer, resolveMember).kind !== 'hidden'
    );
  }

  // ========== FILTERED GETTERS (by global member filter) ==========

  const filteredTodos = createMemberFiltered(viewerTodos, (t) => normalizeAssignees(t));

  // #40: also excludes hints, so the Open section + every Nook widget / status
  // toast that reads this feed stays hint-free (children below inherit it).
  const filteredActiveTodos = computed(() =>
    filteredTodos.value.filter((t) => !t.completed && !t.someday && !isHint(t)).sort(byCreatedDesc)
  );

  const filteredSomedayTodos = computed(() =>
    filteredTodos.value.filter((t) => !t.completed && t.someday).sort(byCreatedDesc)
  );

  const filteredCompletedTodos = computed(() =>
    filteredTodos.value.filter((t) => t.completed).sort(byCompletedDesc)
  );

  const filteredScheduledTodos = computed(() => filteredActiveTodos.value.filter((t) => t.dueDate));

  const filteredUndatedTodos = computed(() => filteredActiveTodos.value.filter((t) => !t.dueDate));

  /**
   * The open (member-filtered, hint-free) to-dos with their plates, in plate order
   * (`platedTodos`): the To-Dos page's groups and the Nook's today card. Depends on `today`,
   * so a to-do whose show date arrives appears at midnight.
   */
  const filteredPlatedTodos = computed<PlatedTodo[]>(() => {
    void today.value;
    return platedTodos(filteredActiveTodos.value, plateClock());
  });

  /** What the Nook shows: `filteredPlatedTodos` without the to-dos not showing yet. */
  const filteredPlateTodos = computed<TodoItem[]>(() =>
    filteredPlatedTodos.value.filter((p) => p.plate !== 'waiting').map((p) => p.todo)
  );

  // Actions
  async function loadTodos() {
    await wrapAsync(
      isLoading,
      error,
      async () => {
        todos.value = await todoRepo.getAllTodos();
      },
      { action: 'todoStore:loadTodos' }
    );
    // READ-ONLY (2026-11-15). The #123 roll is load maintenance (`rollOnLoad`, registered
    // below), run after every authoritative store reload, never awaited by the load.
  }

  async function createTodo(input: CreateTodoInput): Promise<TodoItem | null> {
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        const todo = await todoRepo.createTodo(input);
        // Immutable update: assign a new array so downstream computeds re-evaluate
        todos.value = [...todos.value, todo];
        return todo;
      },
      { action: 'todoStore:createTodo', surface: 'todos' }
    );
    // #123: the one place a repeat set at creation is counted (every create path lands here).
    if (result?.repeat) logRepeatSet('create', result.repeat.rule);
    if (result?.notifyParents) logNotifyParentsSet(true);
    // "Show from": counted only when the create stored a non-default rule.
    if (result?.showFrom || result?.showOn || result?.showLeadDays) {
      logShowRuleSet(todoShowRule(result), isRepeating(result));
    }
    return trackFeature(result ?? null, 'todo');
  }

  async function updateTodo(id: string, input: UpdateTodoInput): Promise<TodoItem | null> {
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        // The show rule follows the due date (`showPatchOnDueChange`): clearing the date
        // clears the rule, and a "show from" at or past a moved due date becomes "on the due
        // date". A write that names the show fields itself (`setShowRule`, `setSomeday`) wins.
        const existing = todos.value.find((t) => t.id === id);
        const namesRule = 'showFrom' in input || 'showOn' in input || 'showLeadDays' in input;
        const follow =
          existing && 'dueDate' in input && !namesRule
            ? showPatchOnDueChange(existing, input.dueDate)
            : null;
        const patch = follow ? { ...input, ...follow } : input;
        const updated = await todoRepo.updateTodo(id, patch);
        if (updated) {
          // Immutable update: assign a new array so downstream computeds re-evaluate
          todos.value = todos.value.map((t) => (t.id === id ? updated : t));
        }
        return updated;
      },
      { action: 'todoStore:updateTodo' }
    );
    return result ?? null;
  }

  /**
   * Remove one to-do. The single-id path every user surface reaches (`discardTodo` for the
   * to-do page, its drawer and the briefing; the wall's remove), so a card-made to-do (#123) is
   * refused here: the card's next reconcile would only recreate it. The card orchestrator
   * removes through `deleteTodos`, which is not guarded.
   */
  async function deleteTodo(id: string): Promise<boolean> {
    const existing = todos.value.find((t) => t.id === id);
    if (existing && !todoCapabilities(existing).delete) {
      refuse('delete', 'card-made', 'todo.error.cardTodoNoDelete');
      return false;
    }
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        const success = await todoRepo.deleteTodo(id);
        if (success) {
          todos.value = todos.value.filter((t) => t.id !== id);
        }
        return success;
      },
      { action: 'todoStore:deleteTodo' }
    );
    return result ?? false;
  }

  /**
   * A person removing a to-do (the to-do page, its drawer, the daily briefing). For a
   * Helpful Hint (#40) the key is recorded first, family-wide, so the engine never
   * regenerates it: deleting alone is not enough, because the next reconcile sees a
   * desired key with no to-do and recreates it. The engine's own expiry/stale removals
   * call `deleteTodo` directly and must not come through here.
   *
   * If recording fails (already toasted + reported by the settings chain) the hint is
   * still deleted, and may come back on a later reconcile.
   */
  async function discardTodo(id: string): Promise<boolean> {
    const todo = todos.value.find((t) => t.id === id);
    if (!todo || !isHint(todo) || !todo.hintKey) return deleteTodo(id);

    let recorded = true;
    try {
      // The value is the event date, so the engine can prune the entry once it passes.
      await useSettingsStore().recordDismissedHint(
        todo.hintKey,
        todo.hintEventDate ?? todo.dueDate?.slice(0, 10) ?? ''
      );
    } catch {
      recorded = false; // already toasted + reported by the settings chain
    }
    const deleted = await deleteTodo(id);
    // One event, after the outcome: `recorded` false = it may regenerate; `deleted` false
    // = it is still on screen (deleteTodo has toasted).
    logEvent({
      level: recorded && deleted ? 'info' : 'warn',
      surface: 'helpful-hints',
      message: !deleted
        ? 'hint dismiss failed'
        : recorded
          ? 'hint dismissed'
          : 'hint dismissed; dismissal not recorded',
      context: {
        hint_type: todo.hintType,
        hint_op: 'dismiss',
        route_path: window.location.pathname,
      },
    });
    // The house Undo toast (6s, like every other undoable removal). The snapshot is the
    // hint as it was, so Undo restores it under the same id.
    if (deleted) {
      const t = useTranslationStore().t;
      showToast('info', t('todo.hint.dismissedToast'), undefined, {
        actionLabel: t('action.undo'),
        actionFn: () => undoHintDismiss(todo),
        durationMs: 6000,
      });
    }
    return deleted;
  }

  /**
   * Undo a hint dismissal. The dismissed key is forgotten FIRST: while it is recorded,
   * the reconcile engine treats any copy of the hint as one to remove, so restoring
   * first would have the restored hint deleted again on the next reconcile.
   */
  async function undoHintDismiss(snapshot: HintTodo): Promise<void> {
    let forgotten = true;
    try {
      await useSettingsStore().forgetDismissedHint(snapshot.hintKey!);
    } catch {
      forgotten = false; // already toasted + reported by the settings chain
    }
    const restored = forgotten ? await restoreTodo(snapshot) : null;
    logEvent({
      level: restored ? 'info' : 'warn',
      surface: 'helpful-hints',
      message: restored ? 'hint dismiss undone' : 'hint dismiss undo failed',
      context: {
        hint_type: snapshot.hintType,
        hint_op: 'undo',
        route_path: window.location.pathname,
      },
    });
  }

  /**
   * Create several to-dos in ONE write (all or nothing), under ids the caller minted.
   *
   * The ids come from the magic beans review drafts, so a retry after a failure rewrites the
   * same records instead of duplicating them. Failures toast + report once through
   * `wrapAsync`; the caller keeps its drafts. `trackFeature` counts the batch as one use.
   *
   * `ifAbsent` (#123, deterministic ids such as a card's to-do) skips every id the document
   * already holds, even one not yet loaded into this store, so another device's record is
   * never overwritten. Only the to-dos actually created are returned and merged in.
   */
  async function createTodos(
    inputs: readonly (CreateTodoInput & { id: string })[],
    opts?: { ifAbsent?: boolean }
  ): Promise<TodoItem[] | null> {
    if (!inputs.length) return [];
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        const created = await todoRepo.createTodosWithIds(
          inputs.map(({ id, ...input }) => ({ id, input })),
          { ifAbsent: opts?.ifAbsent === true }
        );
        const ids = new Set(created.map((t) => t.id));
        // Replace-by-id so a retried batch never leaves two copies in memory either.
        todos.value = [...todos.value.filter((t) => !ids.has(t.id)), ...created];
        return created;
      },
      { action: 'todoStore:createTodos', surface: 'todos' }
    );
    return trackFeature(result ?? null, 'todo');
  }

  /**
   * Link (or, for `null`, unlink) to-dos to an activity in ONE write, always writing the id and
   * the session date together (`todoLinkPatch`), so a relink never leaves a stale date. A to-do
   * deleted meanwhile (here or on another device) is skipped, never a failure. Returns the
   * linked to-dos, or null when the write failed (already toasted + reported by `wrapAsync`).
   */
  async function linkTodosToActivity(
    ids: readonly string[],
    link: ActivityLink | null
  ): Promise<TodoItem[] | null> {
    if (!ids.length) return [];
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        const linked = await todoRepo.patchTodos(ids, todoLinkPatch(link), {
          onMissing: 'skip',
        });
        const byId = new Map(linked.map((t) => [t.id, t]));
        todos.value = todos.value.map((t) => byId.get(t.id) ?? t);
        return linked;
      },
      { action: 'todoStore:linkTodosToActivity', surface: 'todos' }
    );
    return result ?? null;
  }

  /**
   * A different patch per to-do in ONE write (#123: the auto-roll, the card reminders). A
   * to-do deleted meanwhile is skipped, never a failure. Returns the patched to-dos, or null
   * when the write failed (already toasted + reported once by `wrapAsync`; the to-dos keep
   * their old values and the caller retries on its next trigger).
   */
  async function patchTodosEach(
    items: readonly { id: string; patch: UpdateTodoInput }[]
  ): Promise<TodoItem[] | null> {
    if (!items.length) return [];
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        const patched = await todoRepo.patchTodosEach(items, { onMissing: 'skip' });
        const byId = new Map(patched.map((t) => [t.id, t]));
        todos.value = todos.value.map((t) => byId.get(t.id) ?? t);
        return patched;
      },
      { action: 'todoStore:patchTodosEach', surface: RECURRENCE_SURFACE }
    );
    return result ?? null;
  }

  /**
   * Delete several to-dos in ONE write. An id that is already gone is a no-op. Returns
   * false when the write failed (already toasted + reported by `wrapAsync`).
   */
  async function deleteTodos(ids: readonly string[]): Promise<boolean> {
    if (!ids.length) return true;
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        await todoRepo.deleteTodos(ids);
        const gone = new Set(ids);
        todos.value = todos.value.filter((t) => !gone.has(t.id));
        return true;
      },
      { action: 'todoStore:deleteTodos', surface: 'todos' }
    );
    return result ?? false;
  }

  /**
   * Open (not completed) to-dos linked to an activity. `activityId` is a soft reference, so
   * an activity that no longer resolves in `activityStore` has no linked to-dos.
   */
  function openTodosForActivity(activityId: string): TodoItem[] {
    if (!useActivityStore().activities.some((a) => a.id === activityId)) return [];
    return todos.value.filter((t) => !t.completed && t.activityId === activityId);
  }

  /**
   * The to-dos that belong to `activity`'s `sessionYmd` session (see `utils/activityLinks`),
   * split for display: open ones by due date (undated last), then done ones most recently
   * completed first. Each carries its scope (`'every-session'` = linked to the whole of a
   * repeating activity).
   */
  function todosForActivitySession(
    activity: FamilyActivity,
    sessionYmd: string
  ): { open: SessionItem<TodoItem>[]; done: SessionItem<TodoItem>[] } {
    const matched = itemsForSession(todos.value, todoLink, activity, sessionYmd);
    const scopeOf = new Map(matched.map((m) => [m.item.id, m.scope]));
    const withScope = (list: TodoItem[]) =>
      list.map((item) => ({ item, scope: scopeOf.get(item.id)! }));
    const openItems = matched.filter((m) => !m.item.completed).map((m) => m.item);
    const doneItems = matched.filter((m) => m.item.completed).map((m) => m.item);
    return {
      open: withScope(sortTodos(openItems, 'dueDate')),
      done: withScope(doneItems.sort(byCompletedDesc)),
    };
  }

  /**
   * Put a deleted to-do back exactly as it was, for the wall's undo.
   *
   * `CreateTodoInput` is `Omit<TodoItem, 'id' | 'createdAt' | 'updatedAt'>`, so
   * every other field round-trips: `completed`, `completedAt`, `someday`,
   * `dueTime`, `description` and the hint markers all survive. Only the two
   * repository-stamped timestamps are lost.
   *
   * TWO deliberate differences from `createTodo`, both load-bearing:
   *
   * 1. No `trackFeature`. A restore is not a new feature use, and counting it
   *    would inflate the to-do adoption metric by one for every undo.
   * 2. An idempotence guard. `createWithId` is a `set` that re-stamps
   *    `createdAt`, so a double-invoke would silently rewrite the record.
   *    `invokeToastAction` dismisses the toast before invoking, so this should
   *    be unreachable; one line makes it unreachable by construction rather
   *    than by timing.
   */
  async function restoreTodo(todo: TodoItem): Promise<TodoItem | null> {
    const existing = todos.value.find((t) => t.id === todo.id);
    if (existing) return existing;

    const { id, createdAt: _createdAt, updatedAt: _updatedAt, ...rest } = todo;
    const result = await wrapAsync(
      isLoading,
      error,
      async () => {
        const restored = await todoRepo.createTodoWithId(id, rest);
        todos.value = [...todos.value, restored];
        return restored;
      },
      { action: 'todoStore:restoreTodo' }
    );
    return result ?? null;
  }

  async function toggleComplete(id: string, completedBy: string): Promise<TodoItem | null> {
    const existing = todos.value.find((t) => t.id === id);
    if (!existing) {
      // Never silent: every caller funnels here, so one warn covers them all.
      // Mirrors listStore.setAllItemsCompleted.
      logEvent({
        level: 'warn',
        surface: 'todos',
        message: 'toggleComplete: to-do not found',
        context: { action: 'toggle_complete_missing_todo' },
      });
      return null;
    }

    const now = toISODateString(new Date());

    // #123: a repeating to-do rolls to its next occurrence instead of completing. Only when
    // its rule has no next occurrence does it fall through and complete, leaving the series.
    if (!existing.completed && isRepeating(existing)) {
      const rolled = await rollOccurrence(existing, 'done', completedBy, now);
      if (rolled !== 'series-ended') return rolled;
    }

    if (existing.completed) {
      // Undo complete
      return updateTodo(id, {
        completed: false,
        completedBy: undefined,
        completedAt: undefined,
      });
    } else {
      // Mark complete
      const result = await updateTodo(id, {
        completed: true,
        completedBy,
        completedAt: now,
      });
      if (result) {
        logHintCompleted(existing);
        if (isRepeating(existing)) logRolled(existing, 'series-ended', 0);
        signalReviewMoment('todo-done');
        celebrate('goal-reached', {
          onUndo: () => {
            updateTodo(id, {
              completed: false,
              completedBy: undefined,
              completedAt: undefined,
            });
          },
        });
      }
      return result;
    }
  }

  /**
   * Move a to-do into / out of the "someday · maybe" lane. Going someday also
   * clears the due date/time (a someday item is deliberately unscheduled) —
   * this invariant lives only here. Reuses `updateTodo`'s error handling
   * (toast + telemetry via `wrapAsync`); not a silent-failure path.
   */
  async function setSomeday(id: string, someday: boolean): Promise<TodoItem | null> {
    const existing = todos.value.find((t) => t.id === id);
    // #123: someday clears the due date, which only the roll may move on a repeating to-do.
    if (someday && existing && !todoCapabilities(existing).someday) {
      refuse(
        'someday',
        isCardTodo(existing) ? 'card-made' : 'repeating',
        'todo.error.repeatNoSomeday'
      );
      return null;
    }
    // The show rule goes with the due date (a someday to-do has neither).
    return someday
      ? updateTodo(id, {
          someday: true,
          dueDate: undefined,
          dueTime: undefined,
          showFrom: undefined,
          showOn: undefined,
          showLeadDays: undefined,
        })
      : updateTodo(id, { someday: false });
  }

  // ========== #123: REPEATING TO-DOS ==========

  /**
   * The store's backstop behind `todoCapabilities`: the UI hides each refused action from the
   * same function, so reaching here means a stale screen or an old path. Never silent: one
   * `refused` event (with the capability rule that refused, as `detail`) and an info toast.
   */
  function refuse(
    action: RefusedAction,
    detail: string,
    messageKey: UIStringKey,
    surface: string = RECURRENCE_SURFACE
  ): void {
    logEvent({
      level: 'warn',
      surface,
      message: 'refused',
      context: { action, detail },
    });
    showToast('info', useTranslationStore().t(messageKey));
  }

  /**
   * Handle a repeating to-do's current occurrence and move it to the next one (`advanceRepeat`).
   * `'series-ended'` when the rule has no next occurrence: the caller decides how the series
   * ends. A `done` roll celebrates, and its undo writes back the previous date and log.
   */
  async function rollOccurrence(
    existing: TodoItem,
    outcome: TodoRepeatLogEntry['outcome'],
    by: string,
    nowIso: string
  ): Promise<TodoItem | null | 'series-ended'> {
    const roll = advanceRepeat(existing, outcome, by || undefined, nowIso, today.value);
    if (roll === 'series-ended') return 'series-ended';
    if (!roll) return null; // unreachable: callers check `isRepeating` first
    const result = await updateTodo(existing.id, roll.patch);
    if (!result) return null; // `updateTodo` has toasted + reported
    logRolled(existing, outcome, roll.trimmed);
    if (outcome === 'done') {
      signalReviewMoment('todo-done');
      celebrate('goal-reached', {
        onUndo: () => {
          void updateTodo(existing.id, rollUndoPatch(existing));
        },
      });
    }
    return result;
  }

  /** What a roll moves (the due date and the log), as it was before: an undo writes it back. */
  function rollUndoPatch(existing: TodoItem): UpdateTodoInput {
    return { dueDate: existing.dueDate, repeatLog: existing.repeatLog };
  }

  /**
   * "Skip this time": record the current occurrence as skipped and move on, with no
   * celebration and a toast naming the next date. Skipping the LAST occurrence of an ending
   * rule ends the series: the to-do completes (no celebration; it was not done).
   */
  async function skipOccurrence(id: string, by: string): Promise<TodoItem | null> {
    const existing = todos.value.find((t) => t.id === id);
    if (!existing) {
      refuse('skip', 'not-found', 'todo.error.notFound');
      return null;
    }
    if (!todoCapabilities(existing).skip) {
      refuse(
        'skip',
        existing.completed ? 'completed' : 'not-repeating',
        'todo.error.repeatNotRepeating'
      );
      return null;
    }
    const now = toISODateString(new Date());
    const t = useTranslationStore().t;
    const rolled = await rollOccurrence(existing, 'skipped', by, now);
    if (rolled === 'series-ended') {
      const ended = await updateTodo(
        id,
        skipLastOccurrence(existing, by || undefined, now, today.value)
      );
      if (ended) {
        logRolled(existing, 'series-ended', 0);
        toastSkipUndo(t('todo.repeat.skippedLast'), id, {
          ...rollUndoPatch(existing),
          completed: existing.completed,
          completedBy: existing.completedBy,
          completedAt: existing.completedAt,
        });
      }
      return ended;
    }
    if (rolled?.dueDate) {
      toastSkipUndo(
        fillTemplate(t('todo.repeat.skipped'), { date: formatNookDate(rolled.dueDate) }),
        id,
        rollUndoPatch(existing)
      );
    }
    return rolled;
  }

  /**
   * The house Undo toast (6s) for a skip. Undo writes `before` back through `updateTodo`,
   * which toasts and reports a failed write like any other.
   */
  function toastSkipUndo(message: string, id: string, before: UpdateTodoInput): void {
    showToast('info', message, undefined, {
      actionLabel: useTranslationStore().t('action.undo'),
      actionFn: () => {
        void updateTodo(id, before);
      },
      durationMs: 6000,
    });
  }

  /**
   * Turn a to-do's repeat on, change it, or (with `null`) turn it off.
   *
   * On or changed: the series restarts from `repeatStartDate` (the date the drawer's picker
   * showed), which becomes the anchor, so the saved rule means exactly what the picker showed;
   * the log is kept. A rule whose `ruleKey` equals the current one is a no-op (never a write).
   * Off: the to-do stays a normal dated to-do on its current due date.
   */
  async function setRepeat(id: string, rule: RecurrenceRule | null): Promise<TodoItem | null> {
    const existing = todos.value.find((t) => t.id === id);
    if (!existing) {
      refuse('set-repeat', 'not-found', 'todo.error.notFound');
      return null;
    }
    if (!todoCapabilities(existing).editRepeat) {
      refuse('set-repeat', 'card-made', 'todo.error.repeatCardManaged');
      return null;
    }
    const current = resolveTodoRule(existing);

    if (rule === null) {
      if (!existing.repeat) return existing;
      // `notifyParents` is deliberately KEPT: it is inert on a non-repeating to-do (the routine
      // gate only acts on routines), and clearing it here would let anyone who can edit the
      // repeat (a child included) drop the parents' setting by toggling repeat off and on.
      // `setNotifyParents` (adults only) is its one write path.
      // The lead ("days before") is repeating-only, so it goes with the repeat.
      const off = await updateTodo(id, {
        repeat: undefined,
        repeatLog: undefined,
        showLeadDays: undefined,
      });
      if (off) logRepeatSet('off', current?.rule);
      return off;
    }

    if (current && ruleKey(current.rule) === ruleKey(rule)) return existing;
    const started = startRepeat(
      rule,
      repeatStartDate(existing, today.value),
      today.value,
      existing.repeatLog
    );
    if (!started) {
      // `resolveTodoRule` has logged the unusable rule; nothing is written.
      logEvent({
        level: 'warn',
        surface: RECURRENCE_SURFACE,
        message: 'setRepeat: unusable rule',
        context: { action: 'set-repeat', detail: 'invalid-rule' },
      });
      return null;
    }
    const result = await updateTodo(id, {
      ...started,
      // "Show from" is one-off only (`todoShowRule` ignores it on a repeating to-do anyway).
      showFrom: undefined,
      // A repeating to-do is never someday (it always has a due date).
      ...(existing.someday ? { someday: false } : {}),
    });
    if (result) logRepeatSet('change', rule);
    return result;
  }

  /**
   * "Show from": when the to-do starts showing on the daily briefing, the Nook, the wall and the
   * widget (`utils/todoPlate`). Allowed only where `todoCapabilities(...).editShowRule`; a
   * `from` date must be `YYYY-MM-DD`, and a `lead` needs a repeating to-do and 1-30 days that fit
   * between two occurrences (`maxShowLead`). Writes
   * `showRulePatch` (the one writer of the three fields). No "after the due date" or "before
   * today" checks: the rule never hides a to-do on or after its due date, and the picker bounds
   * the choice.
   */
  async function setShowRule(id: string, rule: TodoShowRule): Promise<TodoItem | null> {
    const existing = todos.value.find((t) => t.id === id);
    if (!existing) {
      refuse('show-rule', 'not-found', 'todo.error.notFound', VISIBILITY_SURFACE);
      return null;
    }
    if (!todoCapabilities(existing).editShowRule) {
      refuse(
        'show-rule',
        showRuleRefusal(existing),
        'todo.error.showRuleRefused',
        VISIBILITY_SURFACE
      );
      return null;
    }
    const repeating = isRepeating(existing);
    const invalid = invalidShowRule(rule, repeating, existing.repeat?.rule);
    if (invalid) {
      refuse('show-rule', invalid, 'todo.error.showRuleRefused', VISIBILITY_SURFACE);
      return null;
    }
    const result = await updateTodo(id, showRulePatch(rule, repeating));
    if (result) logShowRuleSet(todoShowRule(result), repeating);
    return result;
  }

  /**
   * "Keep Parents Posted" on a child's routine: parents see it every time, not only when missed
   * (`utils/audience.ts`). Written as `true` or cleared with `undefined`, never `false`. Allowed
   * only where `todoCapabilities(...).editNotifyParents` (a user-made repeating to-do; a card
   * to-do's flag is owned by the card's reminder).
   */
  async function setNotifyParents(id: string, on: boolean): Promise<TodoItem | null> {
    const existing = todos.value.find((t) => t.id === id);
    if (!existing) {
      refuse('notify-parents', 'not-found', 'todo.error.notFound');
      return null;
    }
    if (!todoCapabilities(existing).editNotifyParents) {
      const card = isCardTodo(existing);
      refuse(
        'notify-parents',
        card ? 'card-made' : 'not-repeating',
        card ? 'todo.error.repeatCardManaged' : 'todo.error.repeatNotRepeating'
      );
      return null;
    }
    if (!canSetNotifyParents(useFamilyStore().currentMember)) {
      refuse('notify-parents', 'not-adult', 'recurrence.notifyParents.adultsOnly');
      return null;
    }
    const result = await updateTodo(id, { notifyParents: on ? true : undefined });
    if (result) logNotifyParentsSet(on);
    return result;
  }

  /**
   * The ONE write path for "the clock advanced" on repeating to-dos (mirrors
   * `listStore.reconcileRecurringLists`). Rolls every open repeating to-do whose due date is
   * past, missing, off-rule or already logged (`rollOverdue`) in ONE `patchTodosEach` write.
   * Writes nothing when there is nothing to roll, before the document loads, or while the
   * family is read-only (logged once per session; it runs again on the next writable load).
   * A failed write is reported once by `wrapAsync` and retried on the next trigger.
   */
  async function reconcileRepeatingTodos(trigger: 'load' | 'today'): Promise<void> {
    if (!isDocLoaded()) return;
    if (skipWhileReadOnly(RECURRENCE_SURFACE)) return;
    const todayYmd = today.value;
    const items = todos.value
      .filter((t) => !t.completed && !t.someday)
      .flatMap((t) => {
        const patch = rollOverdue(t, todayYmd);
        return patch ? [{ id: t.id, patch }] : [];
      });
    const patched = await patchTodosEach(items);
    if (!patched) return; // reported + toasted by `wrapAsync`
    if (reconcileGate(`${trigger}:${patched.length}`)) {
      logEvent({
        level: 'info',
        surface: RECURRENCE_SURFACE,
        message: 'reconcile',
        context: { action: 'auto-roll', count: patched.length, detail: trigger },
      });
    }
  }

  // Change + heartbeat, so a device that never rolls is still visible.
  const reconcileGate = createChangeGate();
  // Which trigger queued the next run, for the `reconcile` event only.
  let rollTrigger: 'load' | 'today' = 'load';
  // One run in flight, one coalesced rerun, a throw reported (never a dead watcher).
  const rollLoop = createReconcileLoop({
    debounceMs: 0,
    run: () => reconcileRepeatingTodos(rollTrigger),
    surface: RECURRENCE_SURFACE,
    failureMessage: 'Repeating to-do roll failed',
  });

  // #40: "keep" a hint — it becomes a permanent normal to-do (exempt from
  // auto-expiry + master-off cleanup) while retaining its subtle hint marker.
  async function acknowledgeHint(id: string): Promise<TodoItem | null> {
    return updateTodo(id, { hintAcknowledged: true });
  }

  function resetState() {
    todos.value = [];
    isLoading.value = false;
    error.value = null;
    rollLoop.reset();
  }

  // #123: roll repeating to-dos when the local day advances (midnight, PWA wake). Needed as
  // well as the load-maintenance run: `today` is set at module load, so for a session that
  // opens fresh each day this watcher never fires. Not while the stores hold a snapshot (the
  // roll would read snapshot copies); the maintenance run after the reload covers that day.
  watch(today, () => {
    if (!storesAuthoritative.value) return;
    rollTrigger = 'today';
    rollLoop.queue();
  });

  /** The load-maintenance task: the roll after every authoritative store reload (on open and
   *  after each merge). The roll is idempotent, so a same-day rerun writes nothing. */
  async function rollOnLoad(): Promise<void> {
    rollTrigger = 'load';
    await rollLoop.runNow();
  }
  registerLoadMaintenance('todo-roll', rollOnLoad);

  return {
    // State
    todos,
    isLoading,
    error,
    // What any surface RENDERS (see the three feeds above)
    viewerTodos,
    // Getters — the three lanes: active / someday / completed
    activeTodos,
    manualActiveTodos,
    somedayTodos,
    completedTodos,
    scheduledTodos,
    undatedTodos,
    // #40: Helpful Hints
    hintTodos,
    allHintTodos,
    visibleHintTodos,
    // Attention getters — drive sidebar/mobile badges + daily briefing
    overdueTodos,
    dueTodayTodos,
    // Filtered getters (by global member filter)
    filteredTodos,
    filteredActiveTodos,
    filteredSomedayTodos,
    filteredCompletedTodos,
    filteredScheduledTodos,
    filteredUndatedTodos,
    // "Show from": plates, in plate order (`utils/todoPlate`)
    filteredPlatedTodos,
    filteredPlateTodos,
    // Actions
    loadTodos,
    createTodo,
    createTodos,
    patchTodosEach,
    linkTodosToActivity,
    deleteTodos,
    openTodosForActivity,
    todosForActivitySession,
    updateTodo,
    deleteTodo,
    discardTodo,
    restoreTodo,
    toggleComplete,
    setSomeday,
    // #123: repeating to-dos
    skipOccurrence,
    setRepeat,
    setNotifyParents,
    // "Show from"
    setShowRule,
    acknowledgeHint,
    resetState,
  };
});
