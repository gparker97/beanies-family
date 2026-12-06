/**
 * Stars and rewards for chores (#148): the star store. Orchestration only (MVO): every rule
 * lives in the pure `utils/choreStars.ts`, every write in `starRepository.ts` (and the weekly
 * reward's once-only mark in `choreStore.writeCelebratedMark`, so marks keep one writer). The
 * store holds no arithmetic: each getter is one call into the rules.
 *
 * OFF MEANS ABSENT. Every getter answers nothing (`null` or an empty list) while the feature is
 * off or the stars are not loaded, so a surface needs one `v-if` and no rule of its own. The
 * week close and the achieved banner's claim do nothing, logging nothing, while it is off.
 *
 * Action contract (the chore store's, through the shared `createGuardedWrites`): a grown-up
 * action checks its `actorId` FIRST, before any other guard; a refusal is an info toast plus an
 * `edit-refused` warn and answers `null`; a write resolves its result or `null`, and every
 * `null` has already been shown and logged, so callers never toast again. An error thrown inside
 * a write uses fixed wording only (never a title, a note or a name), because the toast is also
 * the report. Telemetry is surface `chore-stars`, enums and counts only.
 *
 * DEPENDENCY DIRECTION (one-way): this store reads `choreStore`, `familyStore` and
 * `settingsStore`. `choreStore` never learns about stars.
 */
import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch } from 'vue';
import { wrapAsync } from '@/composables/useStoreActions';
import { createGuardedWrites } from '@/composables/useGuardedWrites';
import { celebrateReward } from '@/composables/useCelebration';
import { showToast } from '@/composables/useToast';
import { CHORE_TITLE_MAX } from '@/constants/choreBlocks';
import { isDocLoaded } from '@/services/automerge/docService';
import { registerLoadMaintenance, storesAuthoritative } from '@/services/automerge/loadMaintenance';
import * as choreRepo from '@/services/automerge/repositories/choreRepository';
import * as repo from '@/services/automerge/repositories/starRepository';
import {
  ReadOnlyError,
  readWriteGate,
  skipWhileReadOnly,
} from '@/services/automerge/worker/writeGate';
import type { UIStringKey } from '@/services/translation/uiStrings';
import { useTranslationStore } from '@/stores/translationStore';
import { takeAutoWrite } from '@/utils/autoWriteBudget';
import { firstName } from '@/utils/assignees';
import {
  CHORE_WEEK_CLOSE_ENABLED,
  applyRewardsPatch,
  arcFor as arcRule,
  awardHasLeft,
  awardIsFor,
  awardLeftBoardOn,
  awardProgress,
  awardPriceStars,
  cleanAwardKids,
  closedRecords,
  closedWeek,
  coveredDays,
  giftRefusal,
  isOneTimeSaved,
  isStarEarner,
  isValidBar,
  isValidPrice,
  isWeekClosed,
  lookbackWeeks as lookbackRule,
  nearestSavedAward,
  openWeek,
  pathSteps,
  planWeekClose,
  rewardsOf,
  starsOf,
  weekBonusEntries,
  weeklyAchieved,
  type AwardDraft,
  type AwardProgress,
  type ChoreRewardsPatch,
  type GiftInput,
  type StarArc,
  type StarPath,
  type StarRefusal,
  type WeekCloseInput,
  type WeekClosePlan,
  type WeekStars,
} from '@/utils/choreStars';
import {
  REWARD_MARK_REF,
  choreDayOfWeek,
  choreWeekStart,
  marksOn,
  shiftChoreDay,
} from '@/utils/chores';
import { reportError } from '@/utils/errorReporter';
import { useChoreStore } from '@/stores/choreStore';
import { useFamilyStore } from '@/stores/familyStore';
import { useSettingsStore } from '@/stores/settingsStore';
import type { Chore, ChoreAward, ChoreStarGift, ChoreWeek, FamilyMember } from '@/types/models';

const SURFACE = 'chore-stars';
/** The automatic-write budget's writer, and the load maintenance task's name. */
const CLOSE_WRITER = 'chore-week-close';
/** An emoji is one picked glyph; this only stops a pasted paragraph. */
const EMOJI_MAX = 16;

const REFUSAL_MESSAGE: Record<StarRefusal, UIStringKey> = {
  'not-adult': 'choreStars.error.notAdult',
  off: 'choreStars.error.off',
  'not-earner': 'choreStars.error.notEarner',
  'note-required': 'choreStars.error.noteRequired',
  'over-week': 'choreStars.error.overWeek',
  invalid: 'choreStars.error.invalid',
  'not-found': 'choreStars.error.notFound',
  'week-closed': 'choreStars.error.weekClosed',
  'not-achieved': 'choreStars.error.notAchieved',
};

/** The once-a-day problem events of the week close. */
type DailyProblem = 'late' | 'fewer-marks' | 'missed';

export type { ChoreRewardsPatch };

/** An award and one child's progress toward it. */
export interface AwardStanding {
  award: ChoreAward;
  progress: AwardProgress;
}

/** A standing and whether the reward has left the board for this child (`awardHasLeft`). */
interface RatedStanding extends AwardStanding {
  left: boolean;
}

/** A parent's path strip for one child's week (`StarPathStrip`). */
export interface StarStrip {
  week: WeekStars;
  path: StarPath;
  /** The saved-up award this child is nearest to: the strip's one quiet line. */
  nearest: AwardStanding | null;
  /** The "This Week" award whose marker the strip draws (the cheapest one not yet reached). */
  thisWeek: ChoreAward | null;
}

/** What the wall's chore lane reads for one child (`useWallJobs`). */
export interface WallStars {
  /** The lane header's arc and count, or `null` (nothing to draw). */
  lane: StarArc | null;
  /** A chore's star value (the row shows it only above 1). */
  valueOf: (chore: Pick<Chore, 'stars'>) => number;
}

/** Where a mounted banner host draws the achieved banner: a child's day, or the wall's lane. */
export type RewardBannerSurface = 'app' | 'wall';

export const useStarStore = defineStore('stars', () => {
  const choreStore = useChoreStore();
  const familyStore = useFamilyStore();
  const settingsStore = useSettingsStore();

  const awards = ref<ChoreAward[]>([]);
  const gifts = ref<ChoreStarGift[]>([]);
  const weeks = ref<ChoreWeek[]>([]);
  const isLoading = ref(false);
  const error = ref<string | null>(null);
  /** True once `loadStars()` has read the document. */
  const isLoaded = ref(false);

  const { log, refuse, adultActor, write } = createGuardedWrites<StarRefusal>({
    surface: SURFACE,
    store: 'starStore',
    isLoading,
    error,
    messages: REFUSAL_MESSAGE,
    notAdult: 'not-adult',
  });

  // ========== GETTERS ==========

  /** The family's rewards settings, defaults filled (`rewardsOf` is the only reader). */
  const rewards = computed(() => rewardsOf(settingsStore.settings));
  const isOn = computed(() => rewards.value.on);
  /** On, and everything the rules read is loaded: the one condition every getter checks. */
  const active = computed(() => isOn.value && isLoaded.value && choreStore.isLoaded);
  /** Living kids, in family order: the only members who earn stars. Every surface's kid list. */
  const earnerMembers = computed<FamilyMember[]>(() =>
    familyStore.sortedHumans.filter(isStarEarner)
  );
  const earners = computed(() => earnerMembers.value.map((m) => m.id));
  const earnerSet = computed(() => new Set(earners.value));
  const todayYmd = computed(() => choreStore.todayYmd);

  /** The frozen weeks this device's clock calls closed, by child (an early record is ignored). */
  const recordsByMember = computed(() => {
    const by = new Map<string, ChoreWeek[]>();
    for (const w of closedRecords(weeks.value, todayYmd.value)) {
      const list = by.get(w.memberId);
      if (list) list.push(w);
      else by.set(w.memberId, [w]);
    }
    return by;
  });

  const giftsByMember = computed(() => {
    const by = new Map<string, ChoreStarGift[]>();
    for (const g of gifts.value) {
      const list = by.get(g.memberId);
      if (list) list.push(g);
      else by.set(g.memberId, [g]);
    }
    return by;
  });

  /** Awards in the order they were made: every surface's award order. */
  const sortedAwards = computed(() =>
    [...awards.value].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
  );

  /** The open week's first day, by the family's week start. */
  const currentWeekStart = computed(
    () => choreWeekStart(todayYmd.value, settingsStore.weekStartDay) ?? todayYmd.value
  );

  const recordsOf = (memberId: string) => recordsByMember.value.get(memberId) ?? [];

  /** The open week LIVE: the chores as they are now, the marks, the gifts, covered days out. */
  function liveWeek(memberId: string, weekStart: string): WeekStars {
    const covered = coveredDays(
      weekStart,
      recordsOf(memberId).map((w) => w.weekStart)
    );
    const record = choreStore.weekFor(memberId, weekStart, choreDayOfWeek(weekStart));
    return openWeek(
      record,
      giftsByMember.value.get(memberId) ?? [],
      rewards.value,
      covered,
      todayYmd.value
    );
  }

  /**
   * One child's week holding `ymd` (today by default): LIVE while this device's clock calls it
   * open (even if an early record exists for it), the frozen record for a closed week, and
   * `null` for a closed week with no record (every reader draws "No record for this week",
   * never a zero). `null` too while the feature is off or not loaded, or for a non-earner.
   *
   * A week frozen before a week-start change is found by its OWN first day (as `lookbackWeeks`
   * offers it); any other day resolves on the current week start. Never by "a record holding
   * this day", because after a change two weeks can share days and the short one must read as
   * itself.
   */
  function weekFor(memberId: string, ymd: string = todayYmd.value): WeekStars | null {
    if (!active.value || !earnerSet.value.has(memberId)) return null;
    const mine = recordsOf(memberId);
    const own = mine.find((w) => w.weekStart === ymd);
    if (own) return closedWeek(own);
    const start = choreWeekStart(ymd, settingsStore.weekStartDay);
    if (start === null) return null;
    if (isWeekClosed(start, todayYmd.value)) {
      const record = mine.find((w) => w.weekStart === start);
      return record ? closedWeek(record) : null;
    }
    return liveWeek(memberId, start);
  }

  /**
   * Each award FOR this child and their progress toward it as of `target`, over the closed
   * records and `open` (the child's open week, already built by the caller, so a getter builds
   * the live week once), each rated by `awardHasLeft` (#163) as of `target`. A missing week adds
   * nothing. The one rated list: the board's filter (`standingsOf`), `finishedAwardIds`, the
   * forward-only switch and `markAwardGiven` all read it, so they cannot disagree.
   */
  function ratedStandings(
    memberId: string,
    target: string,
    open: WeekStars | null
  ): RatedStanding[] {
    const history = recordsOf(memberId).map(closedWeek);
    if (open && !history.some((w) => w.weekStart === open.weekStart)) history.push(open);
    const upTo = history.filter((w) => w.weekStart <= target);
    const thatWeek = upTo.filter((w) => w.weekStart === target);
    const current = currentWeekStart.value;
    // Only the special rewards this child is for (`awardIsFor`, the one rule).
    return sortedAwards.value
      .filter((award) => awardIsFor(award, memberId))
      .map((award) => {
        const progress = awardProgress(award, award.kind === 'week' ? thatWeek : upTo);
        const left = awardHasLeft({ award, progress, memberId, asOf: target, current });
        return { award, progress, left };
      });
  }

  /**
   * The standings still ON THE BOARD for this child as of `target`: `ratedStandings` without
   * the rewards that have left (#163). Every surface that lists special rewards reads this (the
   * report, the wall sheet, the strip's and the arc's nearest saved-up reward), so the rule is
   * applied once.
   */
  function standingsOf(memberId: string, target: string, open: WeekStars | null): AwardStanding[] {
    return ratedStandings(memberId, target, open)
      .filter((s) => !s.left)
      .map(({ award, progress }) => ({ award, progress }));
  }

  /**
   * The rewards that have left the board for EVERY current earner they are for, as of the week
   * starting `asOfWeekStart` (this week by default): "Finished" (#163). A reward for nobody now is
   * never finished. Asked directly, never derived as "not on the board", so nothing reads as
   * finished while the getters answer nothing; empty while the store is not `active`. One pass:
   * each earner's rated list is built once (each build reads the kid's whole week history).
   */
  function finishedAwardIds(asOfWeekStart?: string): Set<string> {
    const out = new Set<string>();
    if (!active.value) return out;
    const target = asOfWeekStart ?? currentWeekStart.value;
    const leftByKid = new Map<string, Map<string, boolean>>();
    for (const kid of earners.value) {
      const rated = ratedStandings(kid, target, weekFor(kid));
      leftByKid.set(kid, new Map(rated.map((s) => [s.award.id, s.left])));
    }
    for (const award of sortedAwards.value) {
      const states = earners.value
        .map((kid) => leftByKid.get(kid)?.get(award.id))
        .filter((left): left is boolean => left !== undefined);
      if (states.length > 0 && states.every(Boolean)) out.add(award.id);
    }
    return out;
  }

  /** `sortedAwards` without the finished ones (`finishedAwardIds`): the report's live list. */
  function boardAwards(asOfWeekStart?: string): ChoreAward[] {
    const finished = finishedAwardIds(asOfWeekStart);
    return sortedAwards.value.filter((a) => !finished.has(a.id));
  }

  /**
   * Each award FOR this child (`awardIsFor`) and their progress toward it, as of the week
   * starting `asOfWeekStart` (this week by default; the report's "as of" figure leaves the later
   * weeks out). A "This Week" award counts that one week only.
   */
  function awardsFor(memberId: string, asOfWeekStart?: string): AwardStanding[] {
    if (!active.value || !earnerSet.value.has(memberId)) return [];
    return standingsOf(memberId, asOfWeekStart ?? currentWeekStart.value, weekFor(memberId));
  }

  /** `week` if it is the child's open week (already built), else the open week built now. */
  const openOf = (memberId: string, week: WeekStars) =>
    week.weekStart === currentWeekStart.value ? week : weekFor(memberId);

  /** The saved-up award the child is nearest to, with its progress, or `null`. */
  function nearestFor(standings: readonly AwardStanding[]): AwardStanding | null {
    const byId = new Map(standings.map((s) => [s.award.id, s.progress]));
    const award = nearestSavedAward(
      standings.map((s) => s.award),
      byId
    );
    return award ? { award, progress: byId.get(award.id)! } : null;
  }

  /** The lane header's / day head's arc and count for a child this week, or `null`. */
  function arcFor(memberId: string): StarArc | null {
    const week = weekFor(memberId);
    if (!week) return null;
    // The saved-up awards are read only when the weekly reward does not draw the arc.
    const weeklyDraws = rewards.value.weeklyOn && week.bar > 0;
    const nearest = weeklyDraws
      ? null
      : nearestFor(standingsOf(memberId, currentWeekStart.value, week));
    return arcRule(week, rewards.value, nearest?.progress ?? null);
  }

  /** A parent's path strip for a child's week (this week by default), or `null`. */
  function stripFor(memberId: string, weekStart?: string): StarStrip | null {
    const week = weekFor(memberId, weekStart ?? todayYmd.value);
    if (!week) return null;
    const standings = standingsOf(memberId, week.weekStart, openOf(memberId, week));
    // The strip's "This Week" marker: the cheapest one not yet achieved this week.
    const thisWeek = standings
      .filter((s) => s.award.kind === 'week' && !s.progress.achievedOn)
      .sort((a, b) => awardPriceStars(a.award, week.full) - awardPriceStars(b.award, week.full))[0];
    return {
      week,
      path: pathSteps(week, thisWeek?.award ?? null),
      nearest: nearestFor(standings),
      thisWeek: thisWeek?.award ?? null,
    };
  }

  /** A child's bonus and take-back notes from today and yesterday, newest first. */
  function notesFor(memberId: string): ChoreStarGift[] {
    if (!active.value || !earnerSet.value.has(memberId)) return [];
    const yesterday = shiftChoreDay(todayYmd.value, -1);
    return (giftsByMember.value.get(memberId) ?? [])
      .filter((g) => g.date === todayYmd.value || g.date === yesterday)
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
      );
  }

  /**
   * A child's bonus and take-away entries for a week, oldest first: `weekBonusEntries`, the one
   * rule, over the child's own week. `week` is a day of it (its start; this week by default), or
   * the week itself when the caller already holds `weekFor`'s answer (a report row, a strip), so
   * the week is not built twice. `[]` with no week (off, not loaded, not a kid: the gate
   * `notesFor` has), or a closed week with no record. `null` is a normal state, not an error: the
   * entries on this device no longer add up to the week's bonus, so a surface shows the net alone
   * (`week.bonus`).
   */
  function weekGiftsFor(memberId: string, week?: string | WeekStars): ChoreStarGift[] | null {
    if (!active.value || !earnerSet.value.has(memberId)) return [];
    const held = typeof week === 'object' ? week : weekFor(memberId, week ?? todayYmd.value);
    if (!held) return [];
    return weekBonusEntries(held, giftsByMember.value.get(memberId) ?? []);
  }

  /** The week starts a grown-up's week stepper offers, newest first (this week + up to 4). */
  const lookbackWeeks = computed<string[]>(() => {
    if (!active.value) return [];
    const starts = [...recordsByMember.value.values()].flatMap((list) =>
      list.map((w) => w.weekStart)
    );
    return lookbackRule(todayYmd.value, settingsStore.weekStartDay, starts);
  });

  /** What a child's chores are worth, or `null` (off, not loaded, or not a kid): the app's rows. */
  function valueFor(memberId: string): ((chore: Pick<Chore, 'stars'>) => number) | null {
    return active.value && earnerSet.value.has(memberId) ? starsOf : null;
  }

  /** The wall's stars for one child's lane, or `null` (off, not loaded, or not a kid). */
  function wallStarsFor(memberId: string): WallStars | null {
    const valueOf = valueFor(memberId);
    return valueOf ? { lane: arcFor(memberId), valueOf } : null;
  }

  // ========== LOAD ==========

  async function refresh(): Promise<void> {
    const [a, g, w] = await Promise.all([
      repo.getAllAwards(),
      repo.getAllGifts(),
      repo.getAllChoreWeeks(),
    ]);
    awards.value = a;
    gifts.value = g;
    weeks.value = w;
  }

  /** READ-ONLY. No-op until the Automerge doc is loaded; the central load sequence re-runs it. */
  async function loadStars(): Promise<void> {
    if (!isDocLoaded()) return;
    await wrapAsync(
      isLoading,
      error,
      async () => {
        await refresh();
        isLoaded.value = true;
      },
      { action: 'starStore:loadStars', surface: SURFACE }
    );
  }

  // ========== GROWN-UP ACTIONS ==========

  const REWARDS_KEYS = new Set(['on', 'weeklyOn', 'title', 'emoji', 'barPct']);
  const isBool = (v: unknown) => v === undefined || typeof v === 'boolean';
  const isText = (v: unknown, max: number) =>
    v === undefined || (typeof v === 'string' && v.trim().length <= max);

  function validRewardsPatch(patch: ChoreRewardsPatch): boolean {
    const keys = Object.keys(patch);
    if (!keys.length || keys.some((k) => !REWARDS_KEYS.has(k))) return false;
    return (
      isBool(patch.on) &&
      isBool(patch.weeklyOn) &&
      isText(patch.title, CHORE_TITLE_MAX) &&
      isText(patch.emoji, EMOJI_MAX) &&
      (patch.barPct === undefined || isValidBar(patch.barPct))
    );
  }

  /** Which settings a patch changed, for `rewards-set`'s `detail` (never their text). */
  function rewardsDetail(patch: ChoreRewardsPatch): string {
    const parts: string[] = [];
    if (patch.on !== undefined) parts.push('on');
    if (patch.weeklyOn !== undefined) parts.push('weekly');
    if (patch.barPct !== undefined) parts.push('bar');
    if (patch.title !== undefined || patch.emoji !== undefined) parts.push('reward');
    return parts.join('+');
  }

  /**
   * Change the family's stars and rewards settings (on/off, the weekly reward, its name and emoji,
   * the bar). The next object is built from the PROJECTION's stored object at write time
   * (`settingsStore.setChoreRewards` hands it in), never this store's copy, which can lag: only
   * the patched keys change, and the worker merges per key. `applyRewardsPatch` stamps
   * `startedOn` on every turn-on from off. Turning it OFF (from on) first records every kid's
   * open week as it stands (`recordAtTurnOff`), so the week a pause starts in keeps its stars.
   * If that record cannot be written the turn-off does NOT happen: it resolves `null` (the
   * failure has been toasted and reported), the setting is untouched and the switch stays on,
   * because the next turn-on re-stamps `startedOn` and an unrecorded week would be lost.
   */
  async function setRewards(patch: ChoreRewardsPatch, actorId: string): Promise<true | null> {
    const action = 'setRewards';
    if (!adultActor(actorId, action)) return null;
    if (!validRewardsPatch(patch)) return refuse('invalid', action);
    // Turning it off records the books as they stand, BEFORE the setting is written.
    if (patch.on === false && rewards.value.on && !(await recordAtTurnOff())) return null;
    const today = todayYmd.value;
    const ok = await write(action, async () => {
      await settingsStore.setChoreRewards((current) => applyRewardsPatch(current, patch, today));
      return true as const;
    });
    if (!ok) return null;
    log('info', 'rewards-set', {
      action: patch.on === true ? 'on' : patch.on === false ? 'off' : 'update',
      detail: rewardsDetail(patch),
    });
    return true;
  }

  /** An award draft as stored, or `null` when any field is out of bounds. */
  function cleanAward(
    draft: AwardDraft
  ): Omit<repo.CreateAwardInput, 'weekStart' | 'createdBy'> | null {
    const title = typeof draft.title === 'string' ? draft.title.trim() : '';
    const emoji = typeof draft.emoji === 'string' ? draft.emoji.trim() : '';
    if (!title || title.length > CHORE_TITLE_MAX || !emoji || emoji.length > EMOJI_MAX) return null;
    if (draft.kind !== 'week' && draft.kind !== 'saved') return null;
    if (draft.unit !== 'weeks' && draft.unit !== 'stars') return null;
    if (!isValidPrice(draft.price, draft.unit)) return null;
    // Absent = every kid (also when every kid is chosen); `null` = none of them earns stars.
    const memberIds = cleanAwardKids(draft.memberIds, earners.value);
    if (memberIds === null) return null;
    const repeats = draft.kind === 'saved' && draft.repeats === true ? true : undefined;
    return {
      title,
      emoji,
      kind: draft.kind,
      unit: draft.unit,
      price: draft.price,
      // Saved only; absent = one time.
      repeats,
      memberIds,
      // One-time Saved Up only (#163); absent = it leaves the board on its own.
      afterAchieved:
        draft.afterAchieved === 'given' && isOneTimeSaved({ kind: draft.kind, repeats })
          ? 'given'
          : undefined,
    };
  }

  /** The same stored kid list (order and malformed entries aside)? Absent and empty are alike. */
  function sameKids(a: unknown, b: unknown): boolean {
    const list = (v: unknown) =>
      Array.isArray(v) ? [...new Set(v.filter((id) => typeof id === 'string'))].sort() : [];
    const x = list(a);
    const y = list(b);
    return x.length === y.length && x.every((id, i) => id === y[i]);
  }

  /**
   * The forward-only switch (#163, requirement 12): when an edit switches a one-time reward from
   * "leaves on its own" to "stays until given", the kids it has ALREADY left must stay off the
   * board. Evaluated on the reward as STORED before the save (`stored`, whatever else the same
   * edit changes), on the live board: each kid it has left, with an achieved day and no day of
   * their own yet, is returned with that achieved day (so every look-back week reads exactly as it
   * did under automatic). `undefined` when nobody is to be recorded.
   */
  function alreadyLeftKids(stored: ChoreAward): Record<string, string> | undefined {
    const out: Record<string, string> = {};
    for (const kid of earners.value) {
      const s = ratedStandings(kid, currentWeekStart.value, weekFor(kid)).find(
        (r) => r.award.id === stored.id
      );
      const achievedOn = s?.progress.achievedOn;
      if (s?.left && achievedOn && !awardLeftBoardOn(stored, kid)) out[kid] = achievedOn;
    }
    return Object.keys(out).length ? out : undefined;
  }

  /**
   * Create an award (no `id`) or edit one (`id`). A new award counts from this week; an edit
   * keeps the week it counts from. Edited with a based patch, so a peer's edit to another field
   * is kept; `memberIds` travels whole (absent deletes it: every kid). An edit that sends back
   * the kids the award already has leaves them exactly as stored (not in the patch), even when
   * none of them earns stars now: an edit never changes who a reward is for unless the
   * grown-up changed it (the drawer sends the stored list while its Who control is untouched).
   * `afterAchieved` is kept out of the patch the same way when it is unchanged (a cleared key is
   * deleted outright, so a stale drawer must not wipe a peer's switch). A switch to "stays until
   * given" records the kids it had already left in the same write (`alreadyLeftKids`); an edit
   * never otherwise touches `leftBoardOn`.
   */
  async function saveAward(
    draft: AwardDraft & { id?: string },
    actorId: string
  ): Promise<ChoreAward | null> {
    const action = 'saveAward';
    const actor = adultActor(actorId, action);
    if (!actor) return null;
    if (!rewards.value.on) return refuse('off', action);
    const stored = draft.id ? awards.value.find((a) => a.id === draft.id) : undefined;
    const keepKids = !!stored && sameKids(draft.memberIds, stored.memberIds);
    const clean = cleanAward(keepKids ? { ...draft, memberIds: undefined } : draft);
    if (!clean) return refuse('invalid', action);
    // `count`: how many kids it is for when chosen (0 = every kid). Never names.
    const logSaved = (verb: 'create' | 'update', a: ChoreAward) =>
      log('info', 'award-saved', {
        action: verb,
        kind: a.kind,
        detail: a.unit,
        count: a.memberIds?.length ?? 0,
      });
    if (draft.id) {
      const id = draft.id;
      if (!stored) return refuse('not-found', action);
      const { memberIds, afterAchieved, ...rest } = clean;
      const patch: repo.UpdateAwardInput = { ...rest };
      if (!keepKids) patch.memberIds = memberIds;
      // The setting changes only when the draft SAYS so (the key is present: the drawer's control
      // was used) or the reward is no longer one-time Saved Up; otherwise the stored value stays.
      const nextAfter = !isOneTimeSaved(clean)
        ? undefined
        : Object.hasOwn(draft, 'afterAchieved')
          ? afterAchieved
          : stored.afterAchieved;
      if (nextAfter !== stored.afterAchieved) patch.afterAchieved = nextAfter;
      const alreadyLeft =
        nextAfter === 'given' && stored.afterAchieved !== 'given'
          ? alreadyLeftKids(stored)
          : undefined;
      const updated = await write(action, async () => {
        const result = alreadyLeft
          ? await repo.updateAwardRecordingLeft(id, patch, alreadyLeft)
          : await repo.updateAward(id, patch);
        await refresh();
        // Gone: deleted on another device after this store last read it. A refusal, not a failure.
        return result ?? ('gone' as const);
      });
      if (!updated) return null;
      if (updated === 'gone') return refuse('not-found', action);
      logSaved('update', updated);
      // Count what the write actually recorded: the repository records nobody when the document
      // was already "stays until given", and keeps an existing day over the switch's.
      const recorded = Object.entries(alreadyLeft ?? {}).filter(
        ([kid, day]) => !awardLeftBoardOn(stored, kid) && awardLeftBoardOn(updated, kid) === day
      ).length;
      if (recorded > 0)
        log('info', 'award-given', { action: 'switch', kind: 'saved', count: recorded });
      return updated;
    }
    const created = await write(action, async () => {
      const award = await repo.createAward({
        ...clean,
        weekStart: currentWeekStart.value,
        createdBy: actor,
      });
      await refresh();
      return award;
    });
    if (!created) return null;
    logSaved('create', created);
    return created;
  }

  async function deleteAward(id: string, actorId: string): Promise<true | null> {
    const action = 'deleteAward';
    if (!adultActor(actorId, action)) return null;
    const current = awards.value.find((a) => a.id === id);
    if (!current) return refuse('not-found', action);
    const removed = await write(action, async () => {
      const ok = await repo.deleteAward(id);
      await refresh();
      return ok ? (true as const) : ('gone' as const);
    });
    if (!removed) return null;
    if (removed === 'gone') return refuse('not-found', action);
    log('info', 'award-saved', { action: 'delete', kind: current.kind, detail: current.unit });
    return true;
  }

  /**
   * Mark a one-time Saved Up reward as given for one child (#163): it leaves the board for that
   * child for good (a later take-back or price change never brings it back; only the toast's Undo,
   * `unmarkAwardGiven`). Any grown-up, under either setting, while it is achieved for that child.
   * Answers `'marked'` when this call wrote the mark, `'already'` when the child already had one
   * (no write, so the caller offers no Undo: an Undo there would remove another grown-up's mark
   * or a switch's record), or `null` (refused or failed, already shown and logged). The map is
   * built by the repository from the projection, never from this store's copy.
   */
  async function markAwardGiven(
    awardId: string,
    memberId: string,
    actorId: string | null | undefined
  ): Promise<'marked' | 'already' | null> {
    const action = 'markAwardGiven';
    if (!adultActor(actorId, action)) return null;
    if (!rewards.value.on) return refuse('off', action);
    const award = awards.value.find((a) => a.id === awardId);
    if (!award) return refuse('not-found', action);
    if (!isOneTimeSaved(award)) return refuse('invalid', action);
    if (!earnerSet.value.has(memberId) || !awardIsFor(award, memberId)) {
      return refuse('not-earner', action);
    }
    // Before the achieved check: a second tap from a stale screen after a take-back still succeeds.
    if (awardLeftBoardOn(award, memberId)) return 'already';
    const standing = ratedStandings(memberId, currentWeekStart.value, weekFor(memberId)).find(
      (s) => s.award.id === awardId
    );
    if (!standing?.progress.achievedOn) return refuse('not-achieved', action);
    const marked = await write(action, async () => {
      const result = await repo.markAwardGiven(awardId, memberId, todayYmd.value);
      await refresh();
      return result ? ('marked' as const) : ('gone' as const);
    });
    if (!marked) return null;
    if (marked === 'gone') return refuse('not-found', action);
    log('info', 'award-given', {
      action: 'given',
      kind: 'saved',
      detail: award.afterAchieved ?? 'auto',
    });
    return 'marked';
  }

  /**
   * The mark toast's Undo (#163): remove one child's mark, so the reward shows again as it stood.
   * Not marked is a no-op success. Never checks rewards-on or achieved: an Undo must always be
   * able to take back what was just written.
   */
  async function unmarkAwardGiven(
    awardId: string,
    memberId: string,
    actorId: string | null | undefined
  ): Promise<true | null> {
    const action = 'unmarkAwardGiven';
    if (!adultActor(actorId, action)) return null;
    const award = awards.value.find((a) => a.id === awardId);
    if (!award) return refuse('not-found', action);
    if (!awardLeftBoardOn(award, memberId)) return true;
    const removed = await write(action, async () => {
      const result = await repo.unmarkAwardGiven(awardId, memberId);
      await refresh();
      return result ? (true as const) : ('gone' as const);
    });
    if (!removed) return null;
    if (removed === 'gone') return refuse('not-found', action);
    log('info', 'award-given', {
      action: 'undo',
      kind: 'saved',
      detail: award.afterAchieved ?? 'auto',
    });
    return true;
  }

  /**
   * Give a child bonus stars, or move some back (`kind: 'take'`, always open to a grown-up, with a
   * reason, and never more than the child has this week). Dated today.
   */
  async function giveStars(
    input: GiftInput & { memberId: string },
    actorId: string
  ): Promise<ChoreStarGift | null> {
    const action = 'giveStars';
    const actor = adultActor(actorId, action);
    if (!actor) return null;
    if (!rewards.value.on) return refuse('off', action);
    if (!earnerSet.value.has(input.memberId)) return refuse('not-earner', action);
    const week = weekFor(input.memberId);
    const why = giftRefusal(input, week, rewards.value);
    if (why === 'over-week') {
      const child = familyStore.members.find((m) => m.id === input.memberId);
      return refuse(why, action, { name: firstName(child?.name), count: week?.total ?? 0 });
    }
    if (why) return refuse(why, action);
    const note = input.note?.trim() || undefined;
    const gift = await write(action, async () => {
      const created = await repo.createGift({
        memberId: input.memberId,
        date: todayYmd.value,
        stars: input.kind === 'take' ? -input.count : input.count,
        by: actor,
        note,
      });
      await refresh();
      return created;
    });
    if (!gift) return null;
    log('info', 'stars-given', {
      action: input.kind === 'take' ? 'take' : 'give',
      count: input.count,
    });
    return gift;
  }

  /** Is this gift's day in its child's open week (a closed week is never changed)? */
  function inOpenWeek(gift: ChoreStarGift): boolean {
    const start = currentWeekStart.value;
    if (gift.date < start || gift.date > shiftChoreDay(start, 6)) return false;
    const covered = coveredDays(
      start,
      recordsOf(gift.memberId).map((w) => w.weekStart)
    );
    return !covered.has(gift.date);
  }

  /** Remove a bonus or take-back while its week is still open. */
  async function removeGift(id: string, actorId: string): Promise<true | null> {
    const action = 'removeGift';
    if (!adultActor(actorId, action)) return null;
    const gift = gifts.value.find((g) => g.id === id);
    if (!gift) return refuse('not-found', action);
    if (!inOpenWeek(gift)) return refuse('week-closed', action);
    const removed = await write(action, async () => {
      const ok = await repo.removeGift(id);
      await refresh();
      return ok ? (true as const) : ('gone' as const);
    });
    if (!removed) return null;
    if (removed === 'gone') return refuse('not-found', action);
    log('info', 'gift-removed', { action: gift.stars < 0 ? 'take' : 'give' });
    return true;
  }

  // ========== THE ACHIEVED MOMENT ==========

  /**
   * THE RULE (#148, as built). The weekly reward's achieved banner is triggered by the surfaces
   * that DRAW it, never by a tick. A banner host is a mounted surface that draws the banner for a
   * child: the wall's lane for that child (`WallChoreLanes`) and the child's day head
   * (`ChoreboardPage`), each registered through `useRewardBannerHost`. Whenever a host is
   * mounted for a kid whose current week has reached the weekly reward's bar and has no `reward`
   * mark (on mount, and whenever that becomes true: a tick on any device or surface, a bonus, a
   * sync, the stores becoming authoritative), the ONE claim sequence runs (`claimReward`, through
   * `celebrateReward`, which holds the order: ALL the waiting is before the claim, none after):
   *  1. under ONE deadline, repeat until a pass ends with no tick since it began: wait for this
   *     device's ticks of that kid to settle (`choreStore.whenTicksSettled`), then until the kid
   *     has not ticked or unticked for a moment and no block celebration of theirs is playing or
   *     expected. A write still pending at the deadline claims nothing (`ticks-unsettled`; the
   *     next recompute retries); a kid who never goes quiet is claimed at the deadline;
   *  2. ask again: still the same week, still at or above the bar, still not marked, and a host
   *     for that kid on screen. If not, nothing is written and nothing plays; the next time it
   *     holds (a re-tick, the host on screen again) the sequence runs again;
   *  3. write the once-only mark (`ifAbsent`), logged at the write (`reward-achieved`). A mark
   *     another device wrote first shows nothing;
   *  4. show the banner at once, logged as `reward-banner` (`shown`, or `shown-after-wait` when
   *     it waited behind a block celebration). A failed mark write still shows it on this
   *     device, once (`shownUnmarked`, latched at the failed write), and the mark is retried
   *     silently ONCE, the next time the claim runs this session (`markRetried`); a second
   *     failure leaves that kid-week alone until the next app session.
   * A block celebration that starts while the banner is up simply plays beside it (a finishing
   * tick after the quiet period and within the banner's 6 s): the accepted, rare overlap.
   * A host reports itself only while the banner can be seen: the wall's lanes stop hosting
   * under the night screen, an open sheet or the scrapbook viewer, so the claim is never spent
   * unseen, and they host again (re-triggering the claim) once uncovered.
   * So: a device with no host mounted claims nothing; a marked week never replays; a grown-up's
   * tick on the Chores view's home cards plays it the next time the child's day or lane is on
   * screen. Two hosts on one device make one claim (one key in flight). Two devices each with a
   * host: the `ifAbsent` mark means one plays (both playing when both were offline is the
   * accepted residual). Never for a grown-up, a pet, while the feature is off, with no weekly
   * reward, or on the stores' snapshot copy (`storesAuthoritative`, the automatic writers' rule).
   * Never while the family is read-only (`skipWhileReadOnly`, the automatic writers' rule): no
   * write, no gate toast, no banner; the claim runs when the family is writable again.
   */

  /** Every mounted banner host: an id per registration, so two hosts of one kid count apart. */
  const hosts = shallowRef<ReadonlyMap<number, { memberId: string; surface: RewardBannerSurface }>>(
    new Map()
  );
  let hostSeq = 0;

  /**
   * Register a mounted banner host for a kid (`useRewardBannerHost` is the only caller). Returns
   * its release, which is safe to call twice.
   */
  function hostRewardBanner(memberId: string, surface: RewardBannerSurface): () => void {
    const id = ++hostSeq;
    hosts.value = new Map(hosts.value).set(id, { memberId, surface });
    return () => {
      if (!hosts.value.has(id)) return;
      const next = new Map(hosts.value);
      next.delete(id);
      hosts.value = next;
    };
  }

  function hostOf(memberId: string): RewardBannerSurface | null {
    for (const h of hosts.value.values()) if (h.memberId === memberId) return h.surface;
    return null;
  }

  /** `member:weekStart` whose claim is running on this device now (one claim per kid-week). */
  const rewarding = new Set<string>();
  /**
   * `member:weekStart` whose banner THIS device showed although its mark write failed: the
   * on-device latch, so it plays once here; the next claim retries the mark without a banner.
   */
  const shownUnmarked = new Set<string>();
  /**
   * `member:weekStart` whose one silent mark retry this session is spent. The bound on retries:
   * the trigger re-reads on every change to what it watches and an unmarked week stays owed, so
   * without this a write that keeps failing would be retried, and warned about, on every
   * recompute. One retry covers a passing failure; a lasting one waits for the next app session.
   */
  const markRetried = new Set<string>();

  const isMarked = (memberId: string, weekStart: string) =>
    marksOn(choreStore.markIndex, memberId, weekStart).celebrated.has(REWARD_MARK_REF);

  interface RewardClaim {
    memberId: string;
    weekStart: string;
  }

  /** The hosted kids whose current week is achieved and not marked: what is owed a claim. */
  function owedClaims(): RewardClaim[] {
    if (!rewards.value.on || !rewards.value.weeklyOn || !active.value) return [];
    if (!storesAuthoritative.value) return [];
    const out: RewardClaim[] = [];
    const seen = new Set<string>();
    for (const { memberId } of hosts.value.values()) {
      if (seen.has(memberId) || !earnerSet.value.has(memberId)) continue;
      seen.add(memberId);
      const week = weekFor(memberId);
      if (!week || !weeklyAchieved(week) || isMarked(memberId, week.weekStart)) continue;
      out.push({ memberId, weekStart: week.weekStart });
    }
    // Read-only: claim nothing (the mark write would be refused). Asked only when something is
    // owed; the gate's verdict is reactive, so the claim runs once the family is writable again.
    if (out.length && skipWhileReadOnly(SURFACE)) return [];
    return out;
  }

  /**
   * The one trigger: re-read on every change to what `owedClaims` reads (the hosts, the marks,
   * the chores, the gifts, the settings, the clock), so every way a week becomes achieved is
   * covered and there is no second trigger path. Cheap while nothing is owed: a marked week
   * stops at `isMarked`, a kid-week already claiming stops at `rewarding`.
   */
  watch(
    () => {
      try {
        return owedClaims();
      } catch (e) {
        reportError({
          surface: SURFACE,
          message: 'the weekly reward check failed; nothing was claimed and no banner played',
          error: e,
          severity: 'warning',
          context: { action: 'achieved-check-failed' },
        });
        return [];
      }
    },
    (owed) => {
      for (const claim of owed) void claimReward(claim);
    }
  );

  /** The claim sequence (THE RULE above, steps 1 to 4). Never throws. */
  async function claimReward({ memberId, weekStart }: RewardClaim): Promise<void> {
    const key = `${memberId}:${weekStart}`;
    if (rewarding.has(key)) return;
    rewarding.add(key);
    try {
      const writeMark = () =>
        choreStore.writeCelebratedMark(memberId, weekStart, REWARD_MARK_REF, memberId);
      if (shownUnmarked.has(key)) {
        // Shown here already; only the mark is owed, retried once a session (`markRetried`). A
        // failure was reported by the chore store.
        if (markRetried.has(key)) return;
        markRetried.add(key);
        if ((await writeMark()) !== 'failed') shownUnmarked.delete(key);
        return;
      }
      const child = familyStore.members.find((m) => m.id === memberId);
      /** The surface hosting the kid at the last re-check: the one every event names. */
      let hostedOn: RewardBannerSurface | null = null;
      const result = await celebrateReward({
        memberId,
        beanName: firstName(child?.name),
        title: rewards.value.title ?? '',
        emoji: rewards.value.emoji ?? '',
        ticksSettled: () => choreStore.whenTicksSettled(memberId),
        stillClaimable: () => {
          hostedOn = hostOf(memberId);
          if (hostedOn === null || isMarked(memberId, weekStart)) return false;
          // Turned read-only during the wait: no write (and no gate toast); claimed once writable.
          if (readWriteGate()?.block) return false;
          const now = weekFor(memberId);
          return !!now && now.weekStart === weekStart && weeklyAchieved(now);
        },
        claim: async () => {
          const mark = await writeMark();
          // `exists` was another device's.
          if (mark === 'exists') {
            log('info', 'achieved-banner', { detail: 'skipped-exists' });
            return false;
          }
          // `failed` (reported by the chore store, `celebrate-mark-failed`, slot `reward`) still
          // shows here, once: latched now, as the showing follows this answer directly.
          if (mark === 'failed') shownUnmarked.add(key);
          // Logged HERE, at the mark write's outcome, so the claim is on record however the
          // showing goes.
          log('info', 'reward-achieved', {
            kind: 'weekly',
            detail: hostedOn,
            stage: mark === 'failed' ? 'unmarked' : 'marked',
          });
          return true;
        },
      });
      if (result === 'shown' || result === 'shown-after-wait') {
        log('info', 'reward-banner', { kind: 'weekly', action: result, detail: hostedOn });
      } else if (result === 'unsettled') {
        // A tick write still pending at the deadline: nothing claimed; the next recompute retries.
        log('info', 'achieved-banner', { detail: 'ticks-unsettled' });
      } else if (result === 'dropped') {
        // Why nothing was claimed: no host on screen by then, or the week fell below the bar.
        log('info', 'achieved-banner', { detail: hostedOn === null ? 'host-left' : 'dropped' });
      }
    } catch (e) {
      reportError({
        surface: SURFACE,
        message: 'the weekly reward claim failed; the ticks landed and no banner played',
        error: e,
        severity: 'warning',
        context: { action: 'achieved-check-failed' },
      });
    } finally {
      rewarding.delete(key);
    }
  }

  // ========== CLOSING A WEEK ==========

  /** The day each problem event was last logged: at most once per day per session each. */
  const loggedOn = new Map<DailyProblem, string>();

  function logDaily(problem: DailyProblem, count: number, today: string): void {
    if (count <= 0 || loggedOn.get(problem) === today) return;
    loggedOn.set(problem, today);
    if (problem === 'missed') log('warn', 'week-close-missed', { count });
    else
      log(problem === 'late' ? 'info' : 'warn', 'week-close-skipped', { detail: problem, count });
  }

  function logProblems(plan: WeekClosePlan, today: string): void {
    logDaily('late', plan.late, today);
    logDaily('fewer-marks', plan.fewer, today);
    logDaily('missed', plan.missed, today);
  }

  /** The plan's inputs other than the data arrays: the clock, settings and roster. */
  function planContext(): Omit<WeekCloseInput, 'chores' | 'marks' | 'gifts' | 'weeks'> {
    return {
      todayYmd: choreStore.todayYmd,
      weekStartDay: settingsStore.weekStartDay,
      rewards: rewards.value,
      earners: earners.value,
      living: choreStore.livingIds,
    };
  }

  let closing: Promise<void> | null = null;

  /**
   * Freeze every closed week that needs it (plan Approach 3, "Closing a week"). Never throws.
   * The store does the guards, the budget, ONE write and the logs; every decision is
   * `planWeekClose`. Cheap first: a plan over the store's own arrays, and with nothing to write
   * it stops there (no projection read, no budget). Otherwise the PROJECTION is read and planned
   * again, and only that second plan is written: a stale store can delay a close, never shape a
   * write. Single-flight: a call while one runs shares it.
   */
  function closeWeeks(): Promise<void> {
    if (!closing) {
      closing = runClose().finally(() => {
        closing = null;
      });
    }
    return closing;
  }

  /** `week-closed` / `week-recorded-at-off`'s `detail` (counts only). */
  const planDetail = (plan: WeekClosePlan) => `created:${plan.created}+resettled:${plan.resettled}`;

  /**
   * THE one projection read, plan and write of frozen weeks, for the close and the turn-off:
   * read the projection, plan with `planWeekClose` (`includeOpen` for the turn-off), and, when
   * the plan writes something and `admit(plan)` agrees, write it in ONE `setChoreWeeks` batch
   * and re-read. `admit` runs before any write, also for an empty plan, so a caller can log the
   * plan's problems and take its budget there. Throws on a failed read or write: each caller
   * reports in its own way.
   */
  async function writeWeekPlan(
    includeOpen: boolean,
    admit: (plan: WeekClosePlan) => boolean
  ): Promise<{ plan: WeekClosePlan; written: boolean }> {
    const [chores, marks, storedGifts, stored] = await Promise.all([
      choreRepo.getAllChores(),
      choreRepo.getAllChoreMarks(),
      repo.getAllGifts(),
      repo.getAllChoreWeeks(),
    ]);
    const plan = planWeekClose({
      ...planContext(),
      chores,
      marks,
      gifts: storedGifts,
      weeks: stored,
      ...(includeOpen ? { includeOpen: true } : {}),
    });
    if (!admit(plan) || !plan.write.length) return { plan, written: false };
    await repo.setChoreWeeks(plan.write);
    weeks.value = await repo.getAllChoreWeeks();
    return { plan, written: true };
  }

  async function runClose(): Promise<void> {
    if (!CHORE_WEEK_CLOSE_ENABLED) return;
    // Off is the normal state for most families (and unloaded settings read as off): silent.
    if (!rewards.value.on) return;
    if (!isDocLoaded() || !choreStore.isLoaded || !isLoaded.value) {
      log('warn', 'week-close-skipped', { detail: 'not-loaded' });
      return;
    }
    const today = choreStore.todayYmd;
    try {
      const cheap = planWeekClose({
        ...planContext(),
        chores: choreStore.chores,
        marks: choreStore.choreMarks,
        gifts: gifts.value,
        weeks: weeks.value,
      });
      if (!cheap.write.length) {
        logProblems(cheap, today);
        return;
      }
      // Only the PROJECTION's plan is written. An automatic write, bounded; a refusal reports
      // itself and a later run retries.
      const { plan, written } = await writeWeekPlan(false, (p) => {
        logProblems(p, today);
        return p.write.length > 0 && takeAutoWrite(CLOSE_WRITER);
      });
      if (written)
        log('info', 'week-closed', { count: plan.write.length, detail: planDetail(plan) });
    } catch (e) {
      reportError({
        surface: SURFACE,
        message:
          'the chore week close failed; nothing was written and it retries on the next app load or day change',
        error: e,
        severity: 'warning',
        context: { action: 'week-close-failed' },
      });
    }
  }

  /**
   * The turn-off (`setRewards`, on to off): record the books as they stand, before the setting
   * is written. `writeWeekPlan` with `includeOpen` (each kid's open week as of now, plus any
   * closed week the close would still write), one batch, no automatic-write budget (a grown-up's
   * action). Resolves `true` when recorded or when there was nothing to record (nothing earned
   * is success), and `false` when the record could not be written (the doc not loaded, a read
   * or the write threw): then the turn-off must not happen, because the next turn-on re-stamps
   * `startedOn` and the week would never be recorded. A `false` has already shown the grown-up
   * an error toast (rewards were not turned off, try again) and been reported as critical: a
   * grown-up's action failed.
   *
   * READ-ONLY IS NOT A FAILURE. A read-only family cannot write the record (`choreWeeks` is
   * gated) but can still write the setting (settings pass the gate), so the record is skipped
   * BEFORE it is attempted (no gate toast), one info event says so, and the turn-off goes ahead
   * (`true`). That week's stars are then not recorded; refusing the turn-off forever would be
   * worse. A `ReadOnlyError` from a gate that flipped mid-call is treated the same way.
   */
  async function recordAtTurnOff(): Promise<boolean> {
    if (!CHORE_WEEK_CLOSE_ENABLED) return true;
    const skipped = (): true => {
      log('info', 'off-record-skipped', { detail: 'read-only' });
      return true;
    };
    const failed = (detail: 'not-loaded' | 'write-failed', e?: unknown): false => {
      reportError({
        surface: SURFACE,
        message:
          "turning stars off could not record this week's stars first; the turn-off was refused",
        error: e,
        severity: 'critical',
        context: { action: 'off-record-failed', detail },
      });
      // Silent: reported above, at its own severity.
      showToast('error', useTranslationStore().t('choreStars.error.offNotRecorded'), undefined, {
        silent: true,
      });
      return false;
    };
    if (!isDocLoaded()) return failed('not-loaded');
    if (readWriteGate()?.block) return skipped();
    try {
      // A close already running writes the same deterministic records; let it finish first.
      if (closing) await closing;
      const { plan } = await writeWeekPlan(true, () => true);
      log('info', 'week-recorded-at-off', { count: plan.write.length, detail: planDetail(plan) });
      return true;
    } catch (e) {
      if (e instanceof ReadOnlyError) return skipped();
      return failed('write-failed', e);
    }
  }

  watch(
    () => choreStore.todayYmd,
    () => {
      // Not on snapshot copies; the maintenance run after the authoritative reload covers it.
      if (!storesAuthoritative.value) return;
      void closeWeeks();
    }
  );
  registerLoadMaintenance(CLOSE_WRITER, closeWeeks);

  function resetState(): void {
    awards.value = [];
    gifts.value = [];
    weeks.value = [];
    isLoading.value = false;
    error.value = null;
    isLoaded.value = false;
    loggedOn.clear();
    rewarding.clear();
    shownUnmarked.clear();
    markRetried.clear();
    // `hosts` is left alone: it mirrors what is mounted, not the family's data.
  }

  return {
    // State
    awards,
    gifts,
    weeks,
    isLoading,
    error,
    isLoaded,
    // Getters
    rewards,
    isOn,
    earners,
    earnerMembers,
    sortedAwards,
    boardAwards,
    finishedAwardIds,
    weekFor,
    awardsFor,
    arcFor,
    stripFor,
    notesFor,
    weekGiftsFor,
    lookbackWeeks,
    valueFor,
    wallStarsFor,
    // Actions
    loadStars,
    setRewards,
    saveAward,
    deleteAward,
    markAwardGiven,
    unmarkAwardGiven,
    giveStars,
    removeGift,
    hostRewardBanner,
    closeWeeks,
    resetState,
  };
});
