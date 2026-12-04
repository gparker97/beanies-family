/**
 * The automatic store review ask (plan 2026-12-04, store reviews).
 *
 * ⚠️ NATIVE ONLY. On web `useStoreReviewAsk()` returns at once: no handler, no router hook,
 * no watch, no state read, no skip logs. The web gets the Settings row and the feedback
 * thank-you link (`utils/storeReview.ts`), never an automatic ask.
 *
 * How it works:
 * 1. Publishers send a "good moment" through the dependency-free seam (`utils/reviewMoments.ts`:
 *    `trackFeature` after a user-initiated create, the to-do store on a completion). The open-day
 *    streak is watched here. A moment that counts becomes `pending` (one slot, latest wins,
 *    in memory only: lost if the app is killed, by design).
 * 2. ⚠️ NEVER AT THE MOMENT ITSELF: the create modal is still open and a save-triggered sync is
 *    starting. The ask waits for the next real navigation, then `ASK_SETTLE_MS` more, so the
 *    destination route has mounted and opened anything it opens on arrival.
 * 3. `askBlocker()` runs every gate on current state; the interruption claim is LAST, so an ask
 *    that was going to be skipped never spends the session's one slot.
 * 4. The device `lastAskedAt` is pre-stamped BEFORE asking, failing closed: if the write fails,
 *    nothing is asked (otherwise a device whose storage refuses writes is asked every session).
 * 5. iOS: Apple's bare StoreKit sheet, nothing of ours around it (Apple 5.6.1). Android: our own
 *    card (`isCardOpen`), mounted by App.vue.
 *
 * ⚠️ NO REVIEW GATING. Nothing here reads the NPS score or whether feedback was sent.
 */
import { effectScope, readonly, ref, watch, type EffectScope } from 'vue';
import router from '@/router';
import { WALL_ROUTE_NAME } from '@/constants/navigation';
import { getPlatform, isNative } from '@/services/sync/capabilities';
import { isLoaded } from '@/services/automerge/projection';
import { StoreReview } from '@/services/native/storeReviewPlugin';
import { logEvent } from '@/services/telemetry/logEvent';
import { isAdultMember } from '@/composables/useMemberInfo';
import { claimInterruption } from '@/composables/useSessionInterruption';
import { useToday } from '@/composables/useToday';
import { useFamilyStore } from '@/stores/familyStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { appQuietBlocker } from '@/utils/appQuiet';
import { localToday } from '@/utils/date';
import { reportError } from '@/utils/errorReporter';
import { isDemoSession } from '@/utils/reviewDemo';
import { setReviewMomentHandler } from '@/utils/reviewMoments';
import {
  decideStoreReviewAsk,
  recordOpenDay,
  recordTodoDone,
  REVIEW_MOMENT_FEATURES,
  type ReviewMoment,
  type ReviewSignal,
} from '@/utils/storeReviewCadence';
import { loadStoreReviewState, saveStoreReviewState } from '@/utils/storeReviewState';

/** After a navigation, wait this long so the destination has mounted and opened its own overlays. */
export const ASK_SETTLE_MS = 2000;
/** Never within this long of the app launching or coming back to the foreground. */
export const LAUNCH_GRACE_MS = 60_000;

const SURFACE = 'store-review';

export type CardOutcome = 'rate' | 'not-now' | 'dismiss';

interface Session {
  installed: boolean;
  pending: ReviewMoment | null;
  /** `${kind}:${detail}` already logged this session (gates re-run on every navigation). */
  skipsLogged: Set<string>;
  removeAfterEach: (() => void) | null;
  askTimer: ReturnType<typeof setTimeout> | null;
  scope: EffectScope | null;
}

function freshSession(): Session {
  return {
    installed: false,
    pending: null,
    skipsLogged: new Set(),
    removeAfterEach: null,
    askTimer: null,
    scope: null,
  };
}

let session = freshSession();
const cardOpen = ref(false);

/** Whether the Android review card is showing. Read-only: close it with `closeCard`. */
export const isCardOpen = readonly(cardOpen);

// Verification only (the browser walk forces the Android card from the console). Stripped from
// production builds by the `import.meta.env.DEV` constant. No other debug path.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { __beaniesShowReviewCard?: () => void }).__beaniesShowReviewCard = () => {
    cardOpen.value = true;
  };
}

function logSkip(kind: ReviewMoment, detail: string): void {
  const key = `${kind}:${detail}`;
  if (session.skipsLogged.has(key)) return;
  session.skipsLogged.add(key);
  logEvent({
    level: 'debug',
    surface: SURFACE,
    message: 'review ask skipped',
    context: { action: 'skip', kind, detail, os: getPlatform() },
  });
}

/** Does a moment count at all right now? */
function momentBlocker(): 'wall' | 'demo' | 'child' | null {
  if (router.currentRoute.value.name === WALL_ROUTE_NAME) return 'wall';
  if (isDemoSession.value) return 'demo';
  const member = useFamilyStore().currentMember;
  if (!member || !isAdultMember(member)) return 'child';
  return null;
}

/**
 * Why the pending ask may not show now, or `null` when it may (and the slot is now claimed).
 * `keep` leaves the moment pending for the next navigation.
 */
function askBlocker(): { detail: string; keep: boolean } | null {
  const moment = momentBlocker();
  // The wall is a place, not a person: the moment still counts once they leave it.
  if (moment) return { detail: moment, keep: moment === 'wall' };

  // Launch grace. `!isLoaded()` comes BEFORE the cadence on purpose: the cadence reads
  // `Settings.createdAt` from the family document, and before it loads the settings store holds
  // defaults that would misread as a brand-new account and throw the moment away. The rest of
  // the grace (hidden, or within LAUNCH_GRACE_MS of becoming visible) is what makes "never at
  // launch" true: boot redirects, login -> nook and a notification tap all navigate within
  // seconds of a launch or resume.
  const { isVisible, lastVisibleAt } = useToday();
  if (!isLoaded() || !isVisible.value || Date.now() - lastVisibleAt.value < LAUNCH_GRACE_MS) {
    return { detail: 'launch', keep: true };
  }

  const settings = useSettingsStore().settings;
  const decision = decideStoreReviewAsk({
    device: loadStoreReviewState(),
    feedbackLastPromptedAt: settings.feedbackLastPromptedAt,
    accountCreatedAt: settings.createdAt,
    nowMs: Date.now(),
  });
  if (decision !== 'ok') return { detail: decision, keep: false };

  const quiet = appQuietBlocker();
  if (quiet) return { detail: `busy:${quiet}`, keep: true };

  // LAST, so an ask that was going to be skipped never spends the session's one slot.
  if (!claimInterruption('store-review')) return { detail: 'claimed', keep: false };
  return null;
}

function queue(moment: ReviewMoment): void {
  const blocked = momentBlocker();
  if (blocked) {
    logSkip(moment, blocked);
    return;
  }
  session.pending = moment;
}

/** The seam's handler. Contained by `signalReviewMoment`, so no try/catch of its own. */
function noteReviewMoment(signal: ReviewSignal): void {
  if (signal === 'todo-done') {
    // Wall to-do ticks never count, not even towards the day's tally.
    const blocked = momentBlocker();
    if (blocked) {
      logSkip('todos-done', blocked);
      return;
    }
    const step = recordTodoDone(loadStoreReviewState(), localToday());
    saveStoreReviewState(step.state);
    if (step.reached) queue('todos-done');
    return;
  }
  if (!REVIEW_MOMENT_FEATURES.has(signal)) return;
  queue(signal);
}

function scheduleAsk(): void {
  if (!session.pending) return;
  if (session.askTimer !== null) clearTimeout(session.askTimer);
  session.askTimer = setTimeout(() => {
    session.askTimer = null;
    tryAsk();
  }, ASK_SETTLE_MS);
}

function tryAsk(): void {
  try {
    const moment = session.pending;
    if (!moment) return;

    const blocked = askBlocker();
    if (blocked) {
      logSkip(moment, blocked.detail);
      if (!blocked.keep) session.pending = null;
      return;
    }

    // Pre-stamp, failing closed (a crash mid-ask still counts as asked).
    session.pending = null;
    const state = loadStoreReviewState();
    if (!saveStoreReviewState({ ...state, lastAskedAt: new Date().toISOString() })) {
      logSkip(moment, 'stamp-failed');
      return;
    }

    const os = getPlatform();
    logEvent({
      level: 'info',
      surface: SURFACE,
      message: 'review asked',
      context: { action: 'ask', kind: moment, os },
    });
    if (os === 'ios') {
      void StoreReview.requestReview().catch((e: unknown) =>
        reportError({
          surface: SURFACE,
          severity: 'warning',
          message: 'review sheet request failed',
          error: e,
          context: { action: 'request-failed' },
        })
      );
    } else {
      cardOpen.value = true;
    }
  } catch (err) {
    session.pending = null;
    reportError({
      surface: SURFACE,
      severity: 'warning',
      message: 'review ask failed',
      error: err,
      context: { action: 'ask-failed' },
    });
  }
}

/** Count today as an open day for the signed-in person on this device. */
function noteAppOpenDay(today: string): void {
  try {
    if (!useFamilyStore().currentMember) return;
    // A kiosk tablet's midnight roll on the wall is not somebody opening the app.
    if (router.currentRoute.value.name === WALL_ROUTE_NAME) return;
    const step = recordOpenDay(loadStoreReviewState(), today);
    if (!step.changed) return;
    saveStoreReviewState(step.state);
    // Waits like every other moment for a quiet navigation past the launch grace.
    if (step.reached) queue('open-streak');
  } catch (err) {
    reportError({
      surface: SURFACE,
      severity: 'warning',
      message: 'review open-day count failed',
      error: err,
      context: { action: 'open-day-failed' },
    });
  }
}

/** Close the Android card and record how. The card's Rate button opens the store itself. */
export function closeCard(outcome: CardOutcome): void {
  cardOpen.value = false;
  logEvent({
    level: 'info',
    surface: SURFACE,
    message: 'review card closed',
    context: { action: 'card-outcome', kind: outcome, os: getPlatform() },
  });
}

/**
 * Start the review ask. Call ONCE from `App.vue` setup, directly after `useAppUpdate()`.
 * Idempotent; a no-op on web.
 */
export function useStoreReviewAsk(): {
  isCardOpen: typeof isCardOpen;
  closeCard: typeof closeCard;
} {
  if (!session.installed && isNative()) {
    session.installed = true;
    setReviewMomentHandler(noteReviewMoment);
    // A cancelled or aborted navigation never asks, and query-only `router.replace` calls
    // (list / planner URL state, quick-add intents, deep-link params) are not navigations.
    session.removeAfterEach = router.afterEach((to, from, failure) => {
      if (!failure && to.path !== from.path) scheduleAsk();
    });
    session.scope = effectScope(true);
    session.scope.run(() => {
      const { today } = useToday();
      const familyStore = useFamilyStore();
      watch(
        () => [today.value, familyStore.currentMember?.id] as const,
        ([day]) => noteAppOpenDay(day),
        { immediate: true }
      );
      // The card is mounted outside the signed-in layout and only `closeCard` clears it, so a
      // card left open must close itself when the context stops being one we may ask in: a
      // sign-out, a switch to (or an in-place edit making) a child member, a demo session, or
      // the wall kiosk. Watching `momentBlocker()` itself tracks every input it reads. Not a
      // person's answer, so it is logged as its own outcome-free event, not via `closeCard`.
      // The device's cooldown stamp stands: the ask was made, and re-asking sooner because the
      // context changed under it would be the nagging the cooldown exists to prevent.
      watch(
        () => (cardOpen.value ? momentBlocker() : null),
        (blocked) => {
          if (!blocked) return;
          cardOpen.value = false;
          const detail = familyStore.currentMember ? blocked : 'signed-out';
          logEvent({
            level: 'info',
            surface: SURFACE,
            message: 'review card withdrawn',
            context: { action: 'card-withdrawn', detail, os: getPlatform() },
          });
        }
      );
    });
  }
  return { isCardOpen, closeCard };
}

/** Test-only: undo the install and forget the session. Never called in app code. */
export function __resetStoreReviewAskForTests(): void {
  session.removeAfterEach?.();
  if (session.askTimer !== null) clearTimeout(session.askTimer);
  session.scope?.stop();
  setReviewMomentHandler(null);
  cardOpen.value = false;
  session = freshSession();
}
