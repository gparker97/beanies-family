/**
 * Pure cadence brain for the store review ask (plan 2026-12-04, store reviews).
 *
 * Deterministic and side-effect-free so it can be unit-tested in isolation (mirrors
 * `feedbackCadence.ts`). The orchestrator (`useStoreReviewAsk`) owns the I/O and the
 * device storage (`storeReviewState.ts`); this only decides.
 *
 * Every cross-module import here is `import type` where only a type is needed, so
 * `plausible.ts` -> `reviewMoments.ts` -> `storeReviewCadence.ts` stays a type-only cycle.
 *
 * ⚠️ NO REVIEW GATING. Nothing here may read the NPS score or whether feedback was sent.
 * The feedback popup only matters through its date stamp (the 7-day gap), whatever was
 * answered.
 */
import type { FeatureName } from '@/services/analytics/plausible';
import { daysBetweenYmd } from '@/utils/date';
import { parseMs } from '@/utils/feedbackCadence';

const DAY_MS = 24 * 60 * 60 * 1000;

/** At most one automatic ask per device in this window (a manual Rate tap counts too). */
export const STORE_REVIEW_INTERVAL_MS = 60 * DAY_MS;
/** Feedback popup <-> review ask, both directions: neither auto-opens within this of the other. */
export const PROMPT_GAP_MS = 7 * DAY_MS;
/** Setup-wizard and onboarding creates can never trigger an ask on day one. */
export const STORE_REVIEW_MIN_ACCOUNT_AGE_MS = 3 * DAY_MS;
/** Consecutive local days the app must be opened on for the open-streak moment. */
export const STREAK_DAYS = 5;
/** To-dos completed in one local day for the todos-done moment. */
export const TODOS_PER_DAY = 2;

/** What publishers send through the seam. Feature names ARE the `trackFeature` names. */
export type ReviewSignal = FeatureName | 'todo-done';

/** What can become an ask; also the `kind` on ask/skip events. Never sent by publishers. */
export type ReviewMoment = FeatureName | 'open-streak' | 'todos-done';

/**
 * The `trackFeature` names that count as a good moment. Calendar imports emit `activity`.
 * Deliberately not: goal, asset, todo (creation), medication, emergency_contact.
 */
export const REVIEW_MOMENT_FEATURES: ReadonlySet<FeatureName> = new Set<FeatureName>([
  'activity',
  'vacation',
  'transaction',
  'account',
  'budget',
  'recipe',
  'meal_plan',
  'milestone',
  'saying',
  'photo',
  'favorite',
  'member_note',
  'list',
  'chore',
]);

/** Device-local state (`STORAGE_KEYS.STORE_REVIEW`). Never in the pod. */
export interface StoreReviewDeviceState {
  /** ISO timestamp of the last ask (automatic, or a manual Rate tap on native). */
  lastAskedAt?: string;
  /** YYYY-MM-DD of the last counted open day. */
  streakDay?: string;
  streakLen?: number;
  /** YYYY-MM-DD the to-do counter belongs to. */
  todoDay?: string;
  todoCount?: number;
}

export type StoreReviewDecision = 'ok' | 'cooldown' | 'feedback-gap' | 'account-age';

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

/**
 * Shape-check a stored value. Wrong-typed fields are dropped one by one (a single bad field
 * must not wipe the cooldown stamp); anything that is not a plain object is `{}`.
 */
export function parseStoreReviewState(value: unknown): StoreReviewDeviceState {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const v = value as Record<string, unknown>;
  const out: StoreReviewDeviceState = {};
  if (typeof v.lastAskedAt === 'string' && parseMs(v.lastAskedAt) !== null) {
    out.lastAskedAt = v.lastAskedAt;
  }
  if (typeof v.streakDay === 'string' && YMD_RE.test(v.streakDay)) out.streakDay = v.streakDay;
  if (isCount(v.streakLen)) out.streakLen = v.streakLen;
  if (typeof v.todoDay === 'string' && YMD_RE.test(v.todoDay)) out.todoDay = v.todoDay;
  if (isCount(v.todoCount)) out.todoCount = v.todoCount;
  return out;
}

/** How far ahead of now a stamp may be and still count (small clock skew between devices). */
export const FUTURE_STAMP_TOLERANCE_MS = DAY_MS;

/**
 * A past stamp's epoch ms, or `null` when it is missing, unparseable, or more than
 * `FUTURE_STAMP_TOLERANCE_MS` in the future. A stamp written while the clock was set years ahead
 * would otherwise sit "inside" every window until real time caught up, silencing the review ask
 * (and, through `withinPromptGap`, the feedback popup's gap check) for years. The feedback popup's
 * own interval in `decideFeedbackPrompt` does not use this yet. A slightly-future stamp (skew) still counts, which is
 * the conservative answer for an interruption.
 */
function pastStampMs(iso: string | undefined, nowMs: number): number | null {
  const ms = parseMs(iso);
  return ms !== null && ms - nowMs <= FUTURE_STAMP_TOLERANCE_MS ? ms : null;
}

/**
 * Is `otherIso` (the other prompt's last stamp) within `PROMPT_GAP_MS` of now? A missing,
 * unparseable or far-future stamp is never within the gap (see `pastStampMs`).
 */
export function withinPromptGap(otherIso: string | undefined, nowMs: number): boolean {
  const otherMs = pastStampMs(otherIso, nowMs);
  return otherMs !== null && nowMs - otherMs < PROMPT_GAP_MS;
}

/**
 * May the automatic ask show right now (cadence only; the orchestrator owns the session gates)?
 * Order: account age, then this device's cooldown, then the gap to the feedback popup. A missing
 * or invalid `accountCreatedAt` fails closed (`'account-age'`), as `decideFeedbackPrompt` does.
 */
export function decideStoreReviewAsk(i: {
  device: StoreReviewDeviceState;
  feedbackLastPromptedAt?: string;
  accountCreatedAt?: string;
  nowMs: number;
}): StoreReviewDecision {
  const createdMs = parseMs(i.accountCreatedAt);
  if (createdMs === null || i.nowMs - createdMs < STORE_REVIEW_MIN_ACCOUNT_AGE_MS) {
    return 'account-age';
  }
  const lastMs = pastStampMs(i.device.lastAskedAt, i.nowMs);
  if (lastMs !== null && i.nowMs - lastMs < STORE_REVIEW_INTERVAL_MS) return 'cooldown';
  if (withinPromptGap(i.feedbackLastPromptedAt, i.nowMs)) return 'feedback-gap';
  return 'ok';
}

/** A counter step's result. `changed` false means `state` is the input, untouched. */
export interface CounterStep {
  state: StoreReviewDeviceState;
  changed: boolean;
  reached: boolean;
}

/**
 * Count `today` as an open day. The day after the last counted day extends the streak; the
 * same day is a no-op; anything else (a gap, or a clock that moved back) restarts it at 1.
 * `reached` is true on each newly counted day once the streak is `STREAK_DAYS` or longer, so a
 * day-5 ask that was skipped gets another chance on day 6.
 */
export function recordOpenDay(s: StoreReviewDeviceState, today: string): CounterStep {
  if (s.streakDay === today) return { state: s, changed: false, reached: false };
  const extends_ =
    s.streakDay !== undefined &&
    isCount(s.streakLen) &&
    s.streakLen > 0 &&
    daysBetweenYmd(s.streakDay, today) === 1;
  const streakLen = extends_ ? (s.streakLen as number) + 1 : 1;
  return {
    state: { ...s, streakDay: today, streakLen },
    changed: true,
    reached: streakLen >= STREAK_DAYS,
  };
}

/**
 * Count one completed to-do on `today`. A new day restarts the count at 1. `reached` is true
 * exactly once per day, on the completion that makes it `TODOS_PER_DAY`.
 */
export function recordTodoDone(s: StoreReviewDeviceState, today: string): CounterStep {
  const prior = s.todoDay === today && isCount(s.todoCount) ? s.todoCount : 0;
  const todoCount = prior + 1;
  return {
    state: { ...s, todoDay: today, todoCount },
    changed: true,
    reached: todoCount === TODOS_PER_DAY,
  };
}
