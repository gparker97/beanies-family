import { ref, readonly, computed, type ComputedRef, type Ref } from 'vue';
import { App as CapacitorApp } from '@capacitor/app';
import { getStartOfDay, localToday, parseLocalDate } from '@/utils/date';
import { isNative } from '@/services/sync/capabilities';
import { logEvent } from '@/services/telemetry/logEvent';

/**
 * Reactive "today" for the whole app.
 *
 * Single source of truth for any UI / store / composable that needs to
 * filter, render, or compute by the current local day. Owns the only
 * `visibilitychange` and `pageshow` listeners in the app's wake-detection
 * surface (other consumers — `useStaleTabRefresh`, `App.vue` save-on-hide
 * — read this composable's reactive state via `watch` rather than
 * registering parallel listeners).
 *
 * Module-scoped singleton matching the `useOnline` pattern: lazy `init()`
 * on first access, listeners persist for the app lifetime.
 *
 * Updates fire on:
 *   1. `visibilitychange → visible` (catches PWA wake / tab switch)
 *   2. `pageshow` with `e.persisted` (catches iOS Safari bfcache restore)
 *   3. Capacitor's `App` `resume`, NATIVE ONLY (#95 R4.24). Whether the iOS and Android
 *      WebViews fire `visibilitychange` on a resume is unverified on devices (plan spike S2),
 *      and the entitlement re-ask and every foreground refresh key on `lastVisibleAt`, so the
 *      resume is heard here, in the single sink, rather than by a second listener elsewhere.
 *      A platform that fires BOTH counts the return once: a resume and a visibility event
 *      within `WAKE_DEDUPE_MS` of each other (either order) bump `lastVisibleAt` once.
 *   4. A self-rearming midnight `setTimeout` (catches tabs that stay
 *      visible across midnight)
 *
 * The midnight delay is always recomputed from a fresh
 * `new Date(y, m, d+1, 0, 0, 0)` — DST-safe, never `prev + 86_400_000`.
 * The timer is also cleared and rearmed on every visibility-becomes-visible
 * since `setTimeout` is unreliable across device sleep.
 */

const today = ref(localToday());
const isVisible = ref(
  typeof document === 'undefined' ? true : document.visibilityState === 'visible'
);
const lastVisibleAt = ref(Date.now());
const lastHiddenAt = ref(0);

const startOfToday: ComputedRef<Date> = computed(() => getStartOfDay(parseLocalDate(today.value)));

let initialized = false;
let midnightTimer: ReturnType<typeof setTimeout> | null = null;

function update(): void {
  const next = localToday();
  if (next !== today.value) today.value = next;
}

function rearmMidnightTimer(): void {
  if (midnightTimer !== null) clearTimeout(midnightTimer);
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
  const delay = nextMidnight.getTime() - now.getTime();
  midnightTimer = setTimeout(() => {
    update();
    rearmMidnightTimer();
  }, delay);
}

/** A native `resume` and a browser visibility event this close together are one return. */
export const WAKE_DEDUPE_MS = 2_000;
type WakeSource = 'visibility' | 'pageshow' | 'resume';
/** The last return to the foreground recorded, for the resume/visibility dedupe. */
let lastWake: { source: WakeSource; at: number } | null = null;

/**
 * The app is in the foreground again. Every source sets `isVisible`; `lastVisibleAt` (which
 * every foreground refresh watches) is bumped once per return. Only a resume paired with a
 * browser event is collapsed: two browser events keep their existing behaviour.
 */
function markVisible(source: WakeSource): void {
  const at = Date.now();
  isVisible.value = true;
  const previous = lastWake;
  lastWake = { source, at };
  const sameReturn =
    previous !== null &&
    (previous.source === 'resume') !== (source === 'resume') &&
    at - previous.at < WAKE_DEDUPE_MS;
  if (sameReturn) return;
  lastVisibleAt.value = at;
  update();
  rearmMidnightTimer();
}

function onVisibilityChange(): void {
  const visible = document.visibilityState === 'visible';
  if (visible) {
    markVisible('visibility');
  } else {
    isVisible.value = false;
    lastHiddenAt.value = Date.now();
  }
}

function onPageShow(e: PageTransitionEvent): void {
  if (!e.persisted) return;
  markVisible('pageshow');
}

/** Native only: hear Capacitor's `resume` (see the header, item 3). Never throws. */
function listenForNativeResume(): void {
  const failed = (err: unknown): void => {
    logEvent({
      level: 'warn',
      surface: 'app-visibility',
      message: 'could not listen for the native resume event',
      context: { action: 'resume_listener_failed' },
      error: err,
    });
  };
  try {
    if (!isNative()) return;
    // `addListener` resolves a handle; the sink lives for the app's lifetime, so it is kept.
    void CapacitorApp.addListener('resume', () => markVisible('resume')).catch(failed);
  } catch (err) {
    // A broken native bridge must not take the visibility sink (and every poller) down with it.
    failed(err);
  }
}

function init(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pageshow', onPageShow);
  listenForNativeResume();
  rearmMidnightTimer();
}

export function useToday(): {
  today: Readonly<Ref<string>>;
  startOfToday: ComputedRef<Date>;
  isVisible: Readonly<Ref<boolean>>;
  lastVisibleAt: Readonly<Ref<number>>;
  lastHiddenAt: Readonly<Ref<number>>;
} {
  init();
  return {
    today: readonly(today),
    startOfToday,
    isVisible: readonly(isVisible),
    lastVisibleAt: readonly(lastVisibleAt),
    lastHiddenAt: readonly(lastHiddenAt),
  };
}
