/**
 * The automatic store review ask: every gate that keeps it quiet, and the one path that asks.
 *
 * Driven through `useStoreReviewAsk()`, the seam (`signalReviewMoment`) and the captured
 * `router.afterEach` hook, which is exactly how the orchestrator is reached in production.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { nextTick } from 'vue';

const platform = vi.hoisted(() => ({ value: 'ios' as 'web' | 'ios' | 'android' }));
vi.mock('@/services/sync/capabilities', () => ({
  isNative: () => platform.value !== 'web',
  getPlatform: () => platform.value,
}));

type Hook = (
  to: { path: string; name?: string },
  from: { path: string; name?: string },
  failure?: unknown
) => void;
const r = vi.hoisted(() => ({
  hooks: [] as Hook[],
  route: null as null | { value: { path: string; name?: string } },
}));
vi.mock('@/router', async () => {
  const { ref } = await import('vue');
  r.route = ref({ path: '/nook', name: 'Nook' });
  return {
    default: {
      currentRoute: r.route,
      afterEach: (fn: Hook) => {
        r.hooks.push(fn);
        return () => {
          r.hooks = r.hooks.filter((h) => h !== fn);
        };
      },
    },
  };
});

const day = vi.hoisted(() => ({
  today: null as null | { value: string },
  isVisible: null as null | { value: boolean },
  lastVisibleAt: null as null | { value: number },
}));
vi.mock('@/composables/useToday', async () => {
  const { ref } = await import('vue');
  day.today = ref('2026-12-04');
  day.isVisible = ref(true);
  day.lastVisibleAt = ref(0);
  return {
    useToday: () => ({
      today: day.today,
      isVisible: day.isVisible,
      lastVisibleAt: day.lastVisibleAt,
    }),
  };
});

const fam = vi.hoisted(() => ({
  store: null as null | {
    currentMember: { id: string; role?: string; ageGroup?: string } | undefined;
  },
}));
vi.mock('@/stores/familyStore', async () => {
  const { reactive } = await import('vue');
  fam.store = reactive({ currentMember: { id: 'm1', role: 'owner', ageGroup: 'adult' } });
  return { useFamilyStore: () => fam.store };
});
vi.mock('@/composables/useMemberInfo', () => ({
  isAdultMember: (m: { role?: string; ageGroup?: string; isPet?: boolean }) =>
    !m.isPet && (m.role === 'owner' || m.ageGroup === 'adult'),
}));

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-04T12:00:00').getTime();
const settings = vi.hoisted(() => ({
  value: { createdAt: '', feedbackLastPromptedAt: undefined as string | undefined },
}));
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: () => ({ settings: settings.value }),
}));

const gates = vi.hoisted(() => ({ loaded: true, quiet: null as string | null }));
vi.mock('@/services/automerge/projection', () => ({ isLoaded: () => gates.loaded }));
vi.mock('@/utils/appQuiet', () => ({ appQuietBlocker: () => gates.quiet }));

const h = vi.hoisted(() => ({
  requestReview: vi.fn(),
  logEvent: vi.fn(),
  reportError: vi.fn(),
}));
vi.mock('@/services/native/storeReviewPlugin', () => ({
  StoreReview: { requestReview: h.requestReview },
}));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: h.logEvent }));
vi.mock('@/utils/errorReporter', () => ({ reportError: h.reportError }));

import {
  useStoreReviewAsk,
  isCardOpen,
  closeCard,
  __resetStoreReviewAskForTests,
  ASK_SETTLE_MS,
  LAUNCH_GRACE_MS,
} from '../useStoreReviewAsk';
import { __resetSessionInterruptionForTests, claimInterruption } from '../useSessionInterruption';
import { signalReviewMoment } from '@/utils/reviewMoments';
import { loadStoreReviewState, saveStoreReviewState } from '@/utils/storeReviewState';
import { STORAGE_KEYS } from '@/constants/storageKeys';
import { WALL_ROUTE_NAME } from '@/constants/navigation';
import { markDemoSession, clearDemoSession } from '@/utils/reviewDemo';

function navigate(path: string, name = 'Somewhere', failure?: unknown): void {
  const from = r.route!.value;
  const to = { path, name };
  if (!failure) r.route!.value = to;
  for (const hook of [...r.hooks]) hook(to, from, failure);
}

function navigateAndSettle(path = '/planner', name?: string): void {
  navigate(path, name);
  vi.advanceTimersByTime(ASK_SETTLE_MS);
}

const asks = () => h.logEvent.mock.calls.filter((c) => c[0].context?.action === 'ask');
const skips = () =>
  h.logEvent.mock.calls.filter((c) => c[0].context?.action === 'skip').map((c) => c[0].context);

describe('useStoreReviewAsk', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    localStorage.clear();
    __resetStoreReviewAskForTests();
    __resetSessionInterruptionForTests();
    clearDemoSession();
    platform.value = 'ios';
    r.route!.value = { path: '/nook', name: 'Nook' };
    day.today!.value = '2026-12-04';
    day.isVisible!.value = true;
    day.lastVisibleAt!.value = NOW - LAUNCH_GRACE_MS - 1000;
    fam.store!.currentMember = { id: 'm1', role: 'owner', ageGroup: 'adult' };
    settings.value = {
      createdAt: new Date(NOW - 30 * DAY).toISOString(),
      feedbackLastPromptedAt: undefined,
    };
    gates.loaded = true;
    gates.quiet = null;
    h.requestReview.mockReset().mockResolvedValue(undefined);
    h.logEvent.mockReset();
    h.reportError.mockReset();
  });

  afterEach(() => {
    __resetStoreReviewAskForTests();
    vi.useRealTimers();
  });

  it('does nothing at all on web: no hook, no handler, no state, no logs', () => {
    platform.value = 'web';
    useStoreReviewAsk();
    expect(r.hooks).toHaveLength(0);
    signalReviewMoment('recipe');
    navigateAndSettle();
    expect(localStorage.getItem(STORAGE_KEYS.STORE_REVIEW)).toBeNull();
    expect(h.logEvent).not.toHaveBeenCalled();
    expect(h.requestReview).not.toHaveBeenCalled();
  });

  it('installs once however often it is called', () => {
    useStoreReviewAsk();
    useStoreReviewAsk();
    expect(r.hooks).toHaveLength(1);
  });

  it('on iOS asks Apple after the next navigation settles, pre-stamped, claimed and logged', () => {
    useStoreReviewAsk();
    signalReviewMoment('recipe');
    expect(h.requestReview).not.toHaveBeenCalled(); // never at the moment itself

    navigate('/planner');
    vi.advanceTimersByTime(ASK_SETTLE_MS - 1);
    expect(h.requestReview).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(h.requestReview).toHaveBeenCalledOnce();
    expect(loadStoreReviewState().lastAskedAt).toBe(new Date(NOW + ASK_SETTLE_MS).toISOString());
    expect(claimInterruption('someone-else')).toBe(false);
    expect(asks()[0][0].context).toEqual({ action: 'ask', kind: 'recipe', os: 'ios' });
    expect(isCardOpen.value).toBe(false);
  });

  it('on Android opens our card, and closeCard records the outcome', () => {
    platform.value = 'android';
    useStoreReviewAsk();
    signalReviewMoment('activity');
    navigateAndSettle();
    expect(isCardOpen.value).toBe(true);
    expect(h.requestReview).not.toHaveBeenCalled();

    closeCard('not-now');
    expect(isCardOpen.value).toBe(false);
    expect(h.logEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        context: { action: 'card-outcome', kind: 'not-now', os: 'android' },
      })
    );
  });

  it('withdraws an open card on a switch to a child, a sign-out or the wall, without an outcome', async () => {
    platform.value = 'android';
    useStoreReviewAsk();
    const open = () => {
      (window as unknown as { __beaniesShowReviewCard: () => void }).__beaniesShowReviewCard();
      expect(isCardOpen.value).toBe(true);
    };
    const withdrawn = () =>
      h.logEvent.mock.calls
        .filter((c) => c[0].context?.action === 'card-withdrawn')
        .map((c) => c[0].context.detail);

    open();
    fam.store!.currentMember = { id: 'k1', role: 'member', ageGroup: 'child' };
    await nextTick();
    expect(isCardOpen.value).toBe(false);

    fam.store!.currentMember = { id: 'm1', role: 'owner', ageGroup: 'adult' };
    await nextTick();
    open();
    fam.store!.currentMember = undefined;
    await nextTick();
    expect(isCardOpen.value).toBe(false);

    fam.store!.currentMember = { id: 'm1', role: 'owner', ageGroup: 'adult' };
    await nextTick();
    open();
    r.route!.value = { path: '/wall', name: WALL_ROUTE_NAME };
    await nextTick();
    expect(isCardOpen.value).toBe(false);

    expect(withdrawn()).toEqual(['child', 'signed-out', 'wall']);
    expect(h.logEvent.mock.calls.some((c) => c[0].context?.action === 'card-outcome')).toBe(false);
  });

  it('withdraws an open card when the member becomes a child in place (same id)', async () => {
    platform.value = 'android';
    useStoreReviewAsk();
    (window as unknown as { __beaniesShowReviewCard: () => void }).__beaniesShowReviewCard();
    fam.store!.currentMember!.ageGroup = 'child';
    fam.store!.currentMember!.role = 'member';
    await nextTick();
    expect(isCardOpen.value).toBe(false);
  });

  it('leaves an open card alone on an ordinary navigation or adult switch', async () => {
    platform.value = 'android';
    useStoreReviewAsk();
    (window as unknown as { __beaniesShowReviewCard: () => void }).__beaniesShowReviewCard();
    navigate('/planner', 'Planner');
    fam.store!.currentMember = { id: 'm2', role: 'owner', ageGroup: 'adult' };
    await nextTick();
    expect(isCardOpen.value).toBe(true);
  });

  it('asks only once per pending moment', () => {
    useStoreReviewAsk();
    signalReviewMoment('recipe');
    navigateAndSettle('/a');
    navigateAndSettle('/b');
    expect(h.requestReview).toHaveBeenCalledOnce();
  });

  it('ignores features that are not good moments', () => {
    useStoreReviewAsk();
    signalReviewMoment('goal');
    signalReviewMoment('todo');
    navigateAndSettle();
    expect(h.requestReview).not.toHaveBeenCalled();
    expect(h.logEvent).not.toHaveBeenCalled();
  });

  it('a query-only replace or a failed navigation is not a navigation', () => {
    useStoreReviewAsk();
    signalReviewMoment('recipe');
    navigate('/nook', 'Nook'); // same path
    navigate('/planner', 'Planner', new Error('aborted'));
    vi.advanceTimersByTime(ASK_SETTLE_MS * 2);
    expect(h.requestReview).not.toHaveBeenCalled();
  });

  it('holds the moment through the launch grace and asks once it has passed', () => {
    useStoreReviewAsk();
    day.lastVisibleAt!.value = NOW - 1000;
    signalReviewMoment('recipe');
    navigateAndSettle('/a');
    expect(h.requestReview).not.toHaveBeenCalled();
    expect(skips()).toContainEqual({ action: 'skip', kind: 'recipe', detail: 'launch', os: 'ios' });

    vi.advanceTimersByTime(LAUNCH_GRACE_MS);
    navigateAndSettle('/b');
    expect(h.requestReview).toHaveBeenCalledOnce();
  });

  it('holds the moment while the document is still loading', () => {
    useStoreReviewAsk();
    gates.loaded = false;
    signalReviewMoment('recipe');
    navigateAndSettle('/a');
    expect(h.requestReview).not.toHaveBeenCalled();
    gates.loaded = true;
    navigateAndSettle('/b');
    expect(h.requestReview).toHaveBeenCalledOnce();
  });

  it('holds the moment while the app is busy, logging the reason once per session', () => {
    useStoreReviewAsk();
    gates.quiet = 'overlay';
    signalReviewMoment('recipe');
    navigateAndSettle('/a');
    navigateAndSettle('/b');
    expect(skips().filter((c) => c.detail === 'busy:overlay')).toHaveLength(1);
    gates.quiet = null;
    navigateAndSettle('/c');
    expect(h.requestReview).toHaveBeenCalledOnce();
  });

  it('drops the moment inside the 60-day cooldown', () => {
    saveStoreReviewState({ lastAskedAt: new Date(NOW - 10 * DAY).toISOString() });
    useStoreReviewAsk();
    signalReviewMoment('recipe');
    navigateAndSettle('/a');
    expect(skips()).toContainEqual(expect.objectContaining({ detail: 'cooldown' }));
    localStorage.clear();
    navigateAndSettle('/b');
    expect(h.requestReview).not.toHaveBeenCalled(); // the moment was cleared, not kept
  });

  it('never asks within 7 days of the feedback popup', () => {
    settings.value.feedbackLastPromptedAt = '2026-12-01';
    useStoreReviewAsk();
    signalReviewMoment('recipe');
    navigateAndSettle();
    expect(h.requestReview).not.toHaveBeenCalled();
    expect(skips()).toContainEqual(expect.objectContaining({ detail: 'feedback-gap' }));
  });

  it('never asks a young account', () => {
    settings.value.createdAt = new Date(NOW - DAY).toISOString();
    useStoreReviewAsk();
    signalReviewMoment('recipe');
    navigateAndSettle();
    expect(h.requestReview).not.toHaveBeenCalled();
    expect(skips()).toContainEqual(expect.objectContaining({ detail: 'account-age' }));
  });

  it('yields to another interruption this session without stealing its slot', () => {
    claimInterruption('feedback');
    useStoreReviewAsk();
    signalReviewMoment('recipe');
    navigateAndSettle();
    expect(h.requestReview).not.toHaveBeenCalled();
    expect(skips()).toContainEqual(expect.objectContaining({ detail: 'claimed' }));
    expect(loadStoreReviewState().lastAskedAt).toBeUndefined();
  });

  it('does not count moments in a child session or a demo session', () => {
    useStoreReviewAsk();
    fam.store!.currentMember = { id: 'k1', role: 'member', ageGroup: 'child' };
    signalReviewMoment('recipe');
    fam.store!.currentMember = { id: 'm1', role: 'owner', ageGroup: 'adult' };
    markDemoSession();
    signalReviewMoment('activity');
    clearDemoSession();
    navigateAndSettle();
    expect(h.requestReview).not.toHaveBeenCalled();
    expect(skips().map((c) => c.detail)).toEqual(expect.arrayContaining(['child', 'demo']));
  });

  it('never counts the beanie wall, not even a to-do tick', () => {
    useStoreReviewAsk();
    r.route!.value = { path: '/wall', name: WALL_ROUTE_NAME };
    signalReviewMoment('todo-done');
    signalReviewMoment('todo-done');
    signalReviewMoment('recipe');
    expect(loadStoreReviewState().todoCount).toBeUndefined();
    navigateAndSettle('/nook', 'Nook');
    expect(h.requestReview).not.toHaveBeenCalled();
    expect(skips().map((c) => c.detail)).toContain('wall');
  });

  it('asks after the second to-do done in a day', () => {
    useStoreReviewAsk();
    signalReviewMoment('todo-done');
    navigateAndSettle('/a');
    expect(h.requestReview).not.toHaveBeenCalled();
    signalReviewMoment('todo-done');
    navigateAndSettle('/b');
    expect(h.requestReview).toHaveBeenCalledOnce();
    expect(asks()[0][0].context.kind).toBe('todos-done');
  });

  it('asks on the fifth consecutive open day, but not at launch', () => {
    saveStoreReviewState({ streakDay: '2026-12-03', streakLen: 4 });
    day.lastVisibleAt!.value = NOW; // just launched
    useStoreReviewAsk();
    expect(loadStoreReviewState()).toMatchObject({ streakDay: '2026-12-04', streakLen: 5 });
    navigateAndSettle('/nook-redirect');
    expect(h.requestReview).not.toHaveBeenCalled(); // launch grace

    vi.advanceTimersByTime(LAUNCH_GRACE_MS);
    navigateAndSettle('/planner');
    expect(asks()[0][0].context.kind).toBe('open-streak');
  });

  it('counts an open day only with a signed-in member and off the wall', async () => {
    fam.store!.currentMember = undefined;
    useStoreReviewAsk();
    expect(loadStoreReviewState().streakDay).toBeUndefined();
    r.route!.value = { path: '/wall', name: WALL_ROUTE_NAME };
    fam.store!.currentMember = { id: 'm1', role: 'owner', ageGroup: 'adult' };
    await nextTick();
    expect(loadStoreReviewState().streakDay).toBeUndefined();
    r.route!.value = { path: '/nook', name: 'Nook' };
    fam.store!.currentMember = { id: 'm2', role: 'owner', ageGroup: 'adult' };
    await nextTick();
    expect(loadStoreReviewState().streakDay).toBe('2026-12-04');
  });

  it('fails closed: no ask when the pre-stamp cannot be written', () => {
    useStoreReviewAsk();
    signalReviewMoment('recipe');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    navigateAndSettle();
    setItem.mockRestore();
    expect(h.requestReview).not.toHaveBeenCalled();
    expect(asks()).toHaveLength(0);
    expect(skips()).toContainEqual(expect.objectContaining({ detail: 'stamp-failed' }));
  });

  it('reports a rejected sheet request as a warning', async () => {
    h.requestReview.mockRejectedValue(new Error('no-active-scene'));
    useStoreReviewAsk();
    signalReviewMoment('recipe');
    navigateAndSettle();
    await vi.waitFor(() =>
      expect(h.reportError).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'store-review',
          severity: 'warning',
          context: { action: 'request-failed' },
        })
      )
    );
  });

  it('exposes a DEV-only console hook that forces the card', () => {
    const hook = (window as unknown as { __beaniesShowReviewCard?: () => void })
      .__beaniesShowReviewCard;
    if (!import.meta.env.DEV) {
      expect(hook).toBeUndefined();
      return;
    }
    hook!();
    expect(isCardOpen.value).toBe(true);
    closeCard('dismiss');
    expect(isCardOpen.value).toBe(false);
  });
});
