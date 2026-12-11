/**
 * entitlementStore (#95): the client never computes the trial, but it does apply two offline
 * rules to a cached answer, and it alone decides whether the answer ACTS. Those are the three
 * things pinned here:
 *   - the 14-day rule on a cached `active` answer, either side of the boundary;
 *   - a cached `trial` ending on its date with no connection at all;
 *   - `isReadOnly` needs the flag AND the server's `enforced`; `wouldBeReadOnly` is the rest.
 * Plus the plumbing that makes the soak trustworthy: the observer applies only the active
 * family's answer, a bad cache is logged and ignored, a paid family without its plan token is
 * shouted about once, and every lookup goes through the one `ask()` gate (activation only
 * without a cache, the real hourly poller with no boot fire, back-online, force coalescing,
 * the `visible` ask with its own 60-second floor). The minute tick re-evaluates with no
 * request, and `recheck()` syncs billing before a forced ask (#95 R4.24-R4.26).
 *
 * The real `entitlementCache` runs against happy-dom's localStorage, so the corrupt path is the
 * real one.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { reactive, ref, nextTick } from 'vue';
import type { Entitlement, RegistryEntry } from '@/types/models';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const FAMILY = 'fam-1';

const h = vi.hoisted(() => ({
  logEvent: vi.fn(),
  lookupFamilyResult: vi.fn(),
  observer: null as ((e: unknown) => void) | null,
  /** What the store handed the REAL poller for the HOURLY ask: its callback and options. */
  poll: null as { callback: () => unknown; options: Record<string, unknown> | undefined } | null,
  /** Every poller the store installed, by interval (the hourly ask and the minute tick). */
  polls: new Map<number, { callback: () => unknown; options?: Record<string, unknown> }>(),
  billingRefresh: vi.fn(),
  flagOn: true,
  docLoaded: true,
  settings: null as { planToken?: string } | null,
  /** The write gate the store installed on docClient (Phase 3). */
  writeGate: null as (() => { block: boolean; wouldBlock: boolean }) | null,
}));

vi.mock('@/services/telemetry', () => ({ logEvent: h.logEvent }));
vi.mock('@/services/registry/registryService', () => ({
  lookupFamilyResult: h.lookupFamilyResult,
  addRegistryEntryObserver: (fn: (e: unknown) => void) => {
    h.observer = fn;
    return () => {};
  },
}));
vi.mock('@/config/flags', () => ({ isFlagEnabled: () => h.flagOn }));
// The store and the banner read `features.entitlement` / `features.checkout` through
// pricingGate, and those derive from VITE_* env values. CI has no .env, so the tests state
// their own precondition instead of inheriting the developer's.
vi.mock('@/config/features', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/config/features')>();
  return { ...mod, features: { ...mod.features, entitlement: true, checkout: true } };
});
const online = ref(true);
vi.mock('@/composables/useOnline', () => ({ useOnline: () => ({ isOnline: online }) }));
// The REAL poller runs (so a boot fire would show up as a lookup); the wrapper only records
// what the store passed it.
vi.mock('@/composables/usePollWhileVisible', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/composables/usePollWhileVisible')>();
  return {
    usePollWhileVisible: (
      callback: () => Promise<void> | void,
      intervalMs: number,
      options?: Record<string, unknown>
    ) => {
      h.polls.set(intervalMs, { callback, options });
      if (intervalMs === 60 * 60 * 1000) h.poll = { callback, options };
      return actual.usePollWhileVisible(callback, intervalMs, options);
    },
  };
});
vi.mock('@/services/automerge/docService', () => ({
  docVersion: ref(0),
  isDocLoaded: () => h.docLoaded,
}));
vi.mock('@/services/automerge/projection', () => ({ getSettings: () => h.settings }));
// Keeps the real `ReadOnlyError` (errorReporter imports it); only captures the installed gate.
vi.mock('@/services/automerge/worker/writeGate', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/automerge/worker/writeGate')>()),
  setWriteGate: (fn: () => { block: boolean; wouldBlock: boolean }) => {
    h.writeGate = fn;
  },
}));
const familyContext = reactive({ activeFamilyId: FAMILY as string | null });
vi.mock('@/stores/familyContextStore', () => ({ useFamilyContextStore: () => familyContext }));
// The app's visibility sink, held here so a test can "bring the app back" by bumping it.
const isVisible = ref(true);
const lastVisibleAt = ref(0);
vi.mock('@/composables/useToday', () => ({ useToday: () => ({ isVisible, lastVisibleAt }) }));
// The billing call `recheck()` makes first; the real error class, so `code` is read as shipped.
vi.mock('@/services/billing/billingApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/billing/billingApi')>()),
  refresh: (...a: unknown[]) => h.billingRefresh(...a),
}));
// Plan token recovery (#95 WP2) is its own unit (`planTokenRecovery.test.ts`); here only the
// store's wiring is pinned: when it offers a run, when the reconnect line shows, the
// family-bound write dep, every outcome published (a late one too) and a link's told by toast,
// and that Check Again only LOGS a refusal.
const rec = vi.hoisted(() => ({
  recover: vi.fn(async (..._args: unknown[]): Promise<unknown> => ({ outcome: 'nothing' })),
  candidate: vi.fn((..._args: unknown[]) => false),
  note: vi.fn(),
  setPlanTokenFor: vi.fn(),
  findPastPlanTokens: vi.fn(),
  toast: vi.fn(),
}));
vi.mock('@/services/billing/planTokenRecovery', () => ({
  recoverPlanToken: (...a: unknown[]) => rec.recover(...a),
  hasRecoveryCandidate: (...a: unknown[]) => rec.candidate(...a),
}));
vi.mock('@/composables/useToast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/composables/useToast')>()),
  showToast: (...a: unknown[]) => rec.toast(...a),
}));
// Identity translate: a toast is asserted by its string keys.
vi.mock('@/stores/translationStore', () => ({
  useTranslationStore: () => ({ t: (k: string) => k }),
}));
vi.mock('@/services/billing/pendingClaim', () => ({
  noteTokenInFamilyFile: (...a: unknown[]) => rec.note(...a),
}));
// The recovery dep's lazy import: only `setPlanTokenFor` is read.
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: () => ({ setPlanTokenFor: (...a: unknown[]) => rec.setPlanTokenFor(...a) }),
}));
// The history dep's lazy import: only `findPastPlanTokens` is replaced.
vi.mock('@/services/automerge/worker/docClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/automerge/worker/docClient')>()),
  findPastPlanTokens: (...a: unknown[]) => rec.findPastPlanTokens(...a),
}));

import {
  useEntitlementStore,
  ENTITLEMENT_TICK_MS,
  VISIBLE_MIN_INTERVAL_MS,
} from '../entitlementStore';
import { BillingApiError } from '@/services/billing/billingApi';
import { __setStoresAuthoritativeForTesting } from '@/services/automerge/loadMaintenance';
import { docVersion } from '@/services/automerge/docService';

function ent(over: Partial<Entitlement> = {}): Entitlement {
  return {
    state: 'trial',
    reason: 'in_trial',
    plan: null,
    cohort: null,
    trialEndsAt: null,
    currentPeriodEnd: null,
    enforced: true,
    serverTime: new Date().toISOString(),
    ...over,
  };
}

function seedCache(e: Entitlement, fetchedAt: number, familyId = FAMILY, clockOffsetMs = 0): void {
  localStorage.setItem(
    `beanies:entitlement:${familyId}`,
    JSON.stringify({ entitlement: e, fetchedAt, clockOffsetMs })
  );
}

function entry(e: Entitlement | null | undefined, familyId = FAMILY): RegistryEntry {
  return {
    familyId,
    provider: 'google_drive',
    updatedAt: '2026-09-30',
    ...(e === undefined ? {} : { entitlement: e }),
  } as RegistryEntry;
}

/**
 * A fresh Pinia, disposing the previous one's stores first. Without this a store from an
 * earlier test keeps watching the shared `familyContext` and answers the next test's
 * `activeFamilyId` reset with a refresh of its own.
 */
let pinia: ReturnType<typeof createPinia> | null = null;
function disposeStores(): void {
  if (!pinia) return;
  for (const store of (pinia as unknown as { _s: Map<string, { $dispose(): void }> })._s.values()) {
    store.$dispose();
  }
}
function freshPinia(): void {
  disposeStores();
  pinia = createPinia();
  setActivePinia(pinia);
}

/** The logEvent calls whose context.action is `action`. */
function logged(action: string) {
  return h.logEvent.mock.calls
    .map((c) => c[0])
    .filter((e) => (e.context as { action?: string } | undefined)?.action === action);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-01T12:00:00Z'));
  freshPinia();
  localStorage.clear();
  h.logEvent.mockReset();
  h.lookupFamilyResult.mockReset();
  h.lookupFamilyResult.mockResolvedValue({ status: 'absent' });
  h.observer = null;
  h.polls.clear();
  h.billingRefresh.mockReset();
  h.billingRefresh.mockResolvedValue({ changed: false });
  isVisible.value = true;
  lastVisibleAt.value = 0;
  h.flagOn = true;
  h.docLoaded = true;
  h.settings = null;
  online.value = true;
  familyContext.activeFamilyId = FAMILY;
});

afterEach(() => {
  // Stops the real poller's interval along with the store's watchers.
  disposeStores();
  vi.useRealTimers();
});

describe('the 14-day offline rule on an open-ended answer', () => {
  it('honours a cached active answer at 13 days 23 hours', () => {
    seedCache(
      ent({ state: 'active', reason: 'subscribed', plan: 'basic' }),
      Date.now() - (14 * DAY - HOUR)
    );
    const s = useEntitlementStore();
    expect(s.state).toBe('active');
    expect(s.isStale).toBe(false);
    expect(s.isReadOnly).toBe(false);
  });

  it('treats it as read-only (stale) at 14 days 1 hour', () => {
    seedCache(
      ent({ state: 'active', reason: 'subscribed', plan: 'basic' }),
      Date.now() - (14 * DAY + HOUR)
    );
    const s = useEntitlementStore();
    expect(s.state).toBe('read_only');
    expect(s.isStale).toBe(true);
    expect(s.isReadOnly).toBe(true);
    expect(logged('applied')[0]!.context).toMatchObject({
      kind: 'cache',
      entitlement_state: 'read_only',
      dry_run: false,
      detail: 'stale',
    });
  });

  it('crosses the boundary while offline, on the next refresh tick, without asking the registry', async () => {
    online.value = false;
    seedCache(
      ent({ state: 'active', reason: 'subscribed', plan: 'full' }),
      Date.now() - (14 * DAY - HOUR)
    );
    const s = useEntitlementStore();
    expect(s.state).toBe('active');

    vi.setSystemTime(Date.now() + 2 * HOUR);
    await s.refresh();

    expect(s.state).toBe('read_only');
    expect(s.isStale).toBe(true);
    expect(h.lookupFamilyResult).not.toHaveBeenCalled();
  });

  it('a fresh server answer clears the stale state', () => {
    seedCache(ent({ state: 'active', reason: 'subscribed', plan: 'full' }), Date.now() - 20 * DAY);
    const s = useEntitlementStore();
    expect(s.isStale).toBe(true);

    h.observer!(entry(ent({ state: 'active', reason: 'subscribed', plan: 'full' })));

    expect(s.state).toBe('active');
    expect(s.isStale).toBe(false);
  });
});

describe('beta is open-ended too; a trial is never cut short by the grace rule', () => {
  it('a cached beta answer older than 14 days is read-only (stale)', () => {
    seedCache(ent({ state: 'beta', reason: 'no_launch', enforced: false }), Date.now() - 15 * DAY);
    const s = useEntitlementStore();
    expect(s.state).toBe('read_only');
    expect(s.isStale).toBe(true);
    expect(s.wouldBeReadOnly).toBe(true);
  });

  it('a cached beta answer inside the window stays beta', () => {
    seedCache(ent({ state: 'beta', reason: 'no_launch' }), Date.now() - 13 * DAY);
    expect(useEntitlementStore().state).toBe('beta');
  });

  it('a trial fetched 20 days ago still runs to its own end date', () => {
    const end = new Date(Date.now() + 30 * DAY).toISOString();
    seedCache(ent({ state: 'trial', trialEndsAt: end }), Date.now() - 20 * DAY);
    const s = useEntitlementStore();
    expect(s.state).toBe('trial');
    expect(s.isStale).toBe(false);
  });
});

describe('the device clock is not trusted', () => {
  it('a device clock one day FAST does not end a trial early', () => {
    // Real (server) time is one day behind this device. The trial ends 12 hours from real now,
    // which is 12 hours in THIS DEVICE'S past.
    const serverNow = Date.now() - DAY;
    const s = useEntitlementStore();
    h.observer!(
      entry(
        ent({
          state: 'trial',
          serverTime: new Date(serverNow).toISOString(),
          trialEndsAt: new Date(serverNow + 12 * HOUR).toISOString(),
        })
      )
    );
    expect(s.state).toBe('trial');
    expect(s.trialDaysLeft).toBe(1);

    // And the offset survives a relaunch from the cache.
    freshPinia();
    expect(useEntitlementStore().state).toBe('trial');
  });

  it('a device clock 20 days SLOW still ages an answer at the true rate', async () => {
    // Rule 1 is an age on the DEVICE clock alone (now - fetchedAt), so a consistent skew has no
    // effect on it. What this pins: the server's far-future `serverTime` is NOT what the age is
    // measured from. Measured from serverTime, this 15-day-old answer would look 5 days young.
    const s = useEntitlementStore();
    h.observer!(
      entry(
        ent({
          state: 'active',
          reason: 'subscribed',
          plan: 'basic',
          serverTime: new Date(Date.now() + 20 * DAY).toISOString(),
        })
      )
    );
    expect(s.state).toBe('active');

    online.value = false;
    vi.setSystemTime(Date.now() + 15 * DAY);
    await s.refresh();
    expect(s.state).toBe('read_only');
    expect(s.isStale).toBe(true);

    freshPinia();
    expect(useEntitlementStore().isStale).toBe(true);
  });
});

describe('a trial ends on its date, connected or not', () => {
  it('turns read-only offline once trialEndsAt passes', async () => {
    online.value = false;
    const end = new Date(Date.now() + HOUR).toISOString();
    seedCache(ent({ state: 'trial', trialEndsAt: end }), Date.now() - DAY);
    const s = useEntitlementStore();
    expect(s.state).toBe('trial');

    vi.setSystemTime(Date.now() + 2 * HOUR);
    await s.refresh();

    expect(s.state).toBe('read_only');
    // Not stale: the trial simply ended. The card says "your trial has ended".
    expect(s.isStale).toBe(false);
  });

  it('reports day N of 90 and the days left', () => {
    // 59.5 days left => 60 whole days left => day 31.
    const end = new Date(Date.now() + 59.5 * DAY).toISOString();
    seedCache(ent({ state: 'trial', trialEndsAt: end }), Date.now());
    const s = useEntitlementStore();
    expect(s.trialDaysLeft).toBe(60);
    expect(s.trialDay).toBe(31);
  });
});

describe('isReadOnly vs wouldBeReadOnly', () => {
  const cases = [
    { flag: true, enforced: true, readOnly: true, would: false },
    { flag: true, enforced: false, readOnly: false, would: true },
    { flag: false, enforced: true, readOnly: false, would: true },
    { flag: false, enforced: false, readOnly: false, would: true },
  ];
  for (const c of cases) {
    it(`flag ${c.flag ? 'on' : 'off'}, enforced ${c.enforced}: acts=${c.readOnly}`, () => {
      h.flagOn = c.flag;
      seedCache(
        ent({ state: 'read_only', reason: 'trial_ended', enforced: c.enforced }),
        Date.now()
      );
      const s = useEntitlementStore();
      expect(s.isReadOnly).toBe(c.readOnly);
      expect(s.wouldBeReadOnly).toBe(c.would);
      // `enforces` is the same predicate, public for plan-gated features (#143).
      expect(s.enforces).toBe(c.flag && c.enforced);
      expect(logged('applied')[0]!.context).toMatchObject({ dry_run: !c.readOnly });
    });
  }

  for (const c of cases) {
    it(`installs a write gate reporting block=${c.readOnly}, wouldBlock=${c.would} (flag ${c.flag ? 'on' : 'off'}, enforced ${c.enforced})`, () => {
      h.flagOn = c.flag;
      seedCache(
        ent({ state: 'read_only', reason: 'trial_ended', enforced: c.enforced }),
        Date.now()
      );
      h.writeGate = null;
      useEntitlementStore();
      expect(h.writeGate).not.toBeNull();
      expect(h.writeGate!()).toEqual({ block: c.readOnly, wouldBlock: c.would });
    });
  }

  it('neither is set for a writable family, whatever the switches say', () => {
    seedCache(
      ent({ state: 'trial', trialEndsAt: new Date(Date.now() + DAY).toISOString() }),
      Date.now()
    );
    const s = useEntitlementStore();
    expect(s.isReadOnly).toBe(false);
    expect(s.wouldBeReadOnly).toBe(false);
  });
});

describe('the registry observer', () => {
  it('applies the active family’s answer, caches it and logs it', () => {
    const s = useEntitlementStore();
    expect(s.state).toBeNull();

    h.observer!(entry(ent({ state: 'beta', reason: 'no_launch', enforced: false })));

    expect(s.state).toBe('beta');
    expect(s.fetchedAt).toBe(Date.now());
    const cached = JSON.parse(localStorage.getItem(`beanies:entitlement:${FAMILY}`)!);
    expect(cached.entitlement.state).toBe('beta');
    expect(logged('applied').at(-1)!.context).toMatchObject({
      kind: 'server',
      entitlement_state: 'beta',
      plan: null,
      dry_run: true,
    });
  });

  it('ignores a lookup for some other family', () => {
    const s = useEntitlementStore();
    h.observer!(entry(ent({ state: 'read_only', reason: 'lapsed' }), 'someone-else'));
    expect(s.state).toBeNull();
  });

  it('keeps the cache when the registry could not compute an entitlement', () => {
    const at = Date.now() - DAY;
    seedCache(ent({ state: 'active', reason: 'subscribed', plan: 'basic' }), at);
    const s = useEntitlementStore();

    h.observer!(entry(null));

    expect(s.state).toBe('active');
    expect(s.fetchedAt).toBe(at);
    expect(logged('refresh_failed')[0]).toMatchObject({
      level: 'warn',
      context: { detail: 'entitlement_unavailable' },
    });
  });

  it('re-reads the cache when the active family changes', async () => {
    seedCache(ent({ state: 'read_only', reason: 'trial_ended' }), Date.now(), 'fam-2');
    const s = useEntitlementStore();
    expect(s.state).toBeNull();

    familyContext.activeFamilyId = 'fam-2';
    await nextTick();

    expect(s.state).toBe('read_only');
  });
});

describe('the flight-alert token (#143 Phase 2)', () => {
  it('rides inside the answer: applied, cached, and read back from the cache next session', () => {
    const s = useEntitlementStore();
    expect(s.flightAlertToken).toBeNull();
    h.observer!(entry(ent({ flightAlertToken: 'v1.1765000000.sig' })));
    expect(s.flightAlertToken).toBe('v1.1765000000.sig');
    const cached = JSON.parse(localStorage.getItem(`beanies:entitlement:${FAMILY}`)!);
    expect(cached.entitlement.flightAlertToken).toBe('v1.1765000000.sig');

    freshPinia();
    expect(useEntitlementStore().flightAlertToken).toBe('v1.1765000000.sig');
  });

  it('an answer without one (not eligible, or an older server) is null', () => {
    const s = useEntitlementStore();
    h.observer!(entry(ent({ flightAlertToken: 'v1.1765000000.sig' })));
    h.observer!(entry(ent({ state: 'read_only', reason: 'trial_ended' })));
    expect(s.flightAlertToken).toBeNull();
  });
});

/** A promise the test resolves by hand, to hold a lookup in flight. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('refresh', () => {
  it('asks the registry when online and logs an unavailable answer as a warning', async () => {
    h.lookupFamilyResult.mockResolvedValue({ status: 'unavailable' });
    const s = useEntitlementStore();
    await s.refresh();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);
    expect(h.lookupFamilyResult).toHaveBeenCalledWith(FAMILY);
    expect(logged('refresh_failed')[0]).toMatchObject({
      level: 'warn',
      context: { detail: 'unavailable' },
    });
  });

  it('does nothing offline', async () => {
    online.value = false;
    const s = useEntitlementStore();
    await s.refresh();
    expect(h.lookupFamilyResult).not.toHaveBeenCalled();
  });

  it('asks at most once per 5 minutes, unless forced', async () => {
    seedCache(ent({ state: 'beta', reason: 'no_launch' }), Date.now() - DAY);
    const s = useEntitlementStore();
    await s.refresh();
    await s.refresh();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 4 * 60 * 1000);
    await s.refresh();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);
    await s.refresh({ force: true });
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(2);

    vi.setSystemTime(Date.now() + 6 * 60 * 1000);
    await s.refresh();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(3);
  });

  it('counts an answer the observer applied from someone else’s GET', async () => {
    seedCache(ent({ state: 'beta', reason: 'no_launch' }), Date.now() - DAY);
    const s = useEntitlementStore();
    h.observer!(entry(ent({ state: 'beta', reason: 'no_launch' })));
    await s.refresh();
    expect(h.lookupFamilyResult).not.toHaveBeenCalled();
  });

  it('shares an in-flight request; force waits for it and then asks again', async () => {
    seedCache(ent({ state: 'beta', reason: 'no_launch' }), Date.now() - DAY);
    const first = deferred<{ status: string }>();
    h.lookupFamilyResult.mockReturnValueOnce(first.promise);
    const s = useEntitlementStore();

    const a = s.refresh();
    const b = s.refresh();
    const forced = s.refresh({ force: true });
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);

    first.resolve({ status: 'absent' });
    await Promise.all([a, b, forced]);
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(2);
  });
});

describe('the ask gate', () => {
  it('boot with a cached answer makes NO lookup, with the real poller installed', async () => {
    seedCache(ent({ state: 'active', reason: 'subscribed', plan: 'basic' }), Date.now() - DAY);
    useEntitlementStore();
    await nextTick();
    await Promise.resolve();
    expect(h.lookupFamilyResult).not.toHaveBeenCalled();
    // The poller is hourly with no immediate fire, which is what keeps boot at one GET.
    expect(h.poll?.options?.fireImmediatelyOnVisible).toBeUndefined();
  });

  it('the hourly tick goes through the gate as a poll', async () => {
    seedCache(ent({ state: 'beta', reason: 'no_launch' }), Date.now() - DAY);
    useEntitlementStore();
    await h.poll!.callback();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);
    expect(logged('poll')).toHaveLength(1);
  });

  it('a clock corrected backwards never suppresses an ask', async () => {
    // The answer was fetched "an hour from now": the device clock has since been set back.
    seedCache(ent({ state: 'beta', reason: 'no_launch' }), Date.now() + HOUR);
    const s = useEntitlementStore();
    await s.refresh();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);
  });

  it('coming back online asks at once, so a stale family recovers', async () => {
    online.value = false;
    seedCache(ent({ state: 'active', reason: 'subscribed', plan: 'full' }), Date.now() - 20 * DAY);
    const s = useEntitlementStore();
    expect(s.isStale).toBe(true);
    expect(h.lookupFamilyResult).not.toHaveBeenCalled();

    online.value = true;
    await nextTick();
    expect(h.lookupFamilyResult).toHaveBeenCalledWith(FAMILY);
    expect(logged('online')).toHaveLength(1);
  });

  it('two forces during an in-flight ask share ONE follow-up ask', async () => {
    seedCache(ent({ state: 'beta', reason: 'no_launch' }), Date.now() - DAY);
    const first = deferred<{ status: string }>();
    h.lookupFamilyResult.mockReturnValueOnce(first.promise);
    const s = useEntitlementStore();

    const a = s.refresh();
    const f1 = s.refresh({ force: true });
    const f2 = s.refresh({ force: true });
    // (Pinia wraps action results in new promises, so the sharing shows in the lookup count:
    // chained forces would make three.)

    first.resolve({ status: 'absent' });
    await Promise.all([a, f1, f2]);
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(2);
  });

  it('a family switch during an in-flight ask asks for the NEW family', async () => {
    const first = deferred<{ status: string }>();
    h.lookupFamilyResult.mockReturnValueOnce(first.promise);
    useEntitlementStore(); // no cache: the activation ask for fam-1 is now in flight
    expect(h.lookupFamilyResult).toHaveBeenCalledWith(FAMILY);

    familyContext.activeFamilyId = 'fam-2';
    await nextTick();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(2);
    expect(h.lookupFamilyResult).toHaveBeenLastCalledWith('fam-2');
    first.resolve({ status: 'absent' });
  });

  it('asks straight away for a family with no cache, and after a switch to one', async () => {
    useEntitlementStore();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);

    familyContext.activeFamilyId = 'fam-2';
    await nextTick();
    expect(h.lookupFamilyResult).toHaveBeenLastCalledWith('fam-2');
  });
});

describe('coming back to the app (R4.24) and the minute tick (R4.25)', () => {
  /** Bump the visibility sink the way `useToday` does on a return, and let the watcher run. */
  async function comeBack(): Promise<void> {
    lastVisibleAt.value = Date.now();
    await nextTick();
  }

  it('a return asks as `visible`, at most once a minute, counting the cached answer', async () => {
    seedCache(ent({ state: 'beta', reason: 'no_launch' }), Date.now() - DAY);
    useEntitlementStore();
    await comeBack();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);
    expect(logged('visible')).toHaveLength(1);

    vi.setSystemTime(Date.now() + VISIBLE_MIN_INTERVAL_MS - 1000);
    await comeBack();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 2000);
    await comeBack();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(2);
  });

  it('the shorter floor is visible-only: a manual refresh inside 5 minutes still waits', async () => {
    seedCache(ent({ state: 'beta', reason: 'no_launch' }), Date.now() - 2 * 60 * 1000);
    const s = useEntitlementStore();
    await s.refresh();
    expect(h.lookupFamilyResult).not.toHaveBeenCalled();
    await comeBack();
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);
  });

  it('a trial that ended while hidden shows at once on return, even offline', async () => {
    online.value = false;
    seedCache(ent({ trialEndsAt: new Date(Date.now() + 30_000).toISOString() }), Date.now() - HOUR);
    const s = useEntitlementStore();
    expect(s.state).toBe('trial');
    vi.setSystemTime(Date.now() + 10 * 60 * 1000);
    await comeBack();
    expect(s.state).toBe('read_only');
    expect(h.lookupFamilyResult).not.toHaveBeenCalled();
  });

  it('the minute tick re-evaluates with no request, so a trial ends while the app is open', async () => {
    seedCache(ent({ trialEndsAt: new Date(Date.now() + 30_000).toISOString() }), Date.now() - HOUR);
    const s = useEntitlementStore();
    const tick = h.polls.get(ENTITLEMENT_TICK_MS);
    expect(tick).toBeDefined();
    // Minute ticks are cheap: no immediate fire on becoming visible, like the hourly poll.
    expect(tick!.options?.fireImmediatelyOnVisible).toBeUndefined();
    expect(s.state).toBe('trial');

    vi.setSystemTime(Date.now() + ENTITLEMENT_TICK_MS);
    await tick!.callback();
    expect(s.state).toBe('read_only');
    expect(h.lookupFamilyResult).not.toHaveBeenCalled();
  });
});

describe('recheck (Check Again, R4.26)', () => {
  /** The registry answers `found`, and the observer applies it, as the real service does. */
  function registryAnswers(e: Entitlement): void {
    h.lookupFamilyResult.mockImplementation(async () => {
      h.observer!(entry(e));
      return { status: 'found' };
    });
  }

  beforeEach(() => {
    seedCache(ent({ state: 'read_only', reason: 'trial_ended' }), Date.now() - DAY);
  });

  it('syncs billing first, then forces a registry ask past the floor, and reports it', async () => {
    registryAnswers(ent({ state: 'active', reason: 'subscribed', plan: 'full' }));
    h.billingRefresh.mockResolvedValue({ changed: true });
    const s = useEntitlementStore();
    await s.refresh(); // inside the floor from here on
    h.lookupFamilyResult.mockClear();

    expect(await s.recheck()).toBe('checked');
    expect(h.billingRefresh).toHaveBeenCalledWith(FAMILY);
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);
    expect(s.state).toBe('active');
    expect(logged('recheck')[0]).toMatchObject({
      level: 'info',
      surface: 'plan',
      context: { detail: 'changed', kind: 'answered' },
    });
    expect(logged('recheck_refresh_failed')).toHaveLength(0);
  });

  it.each([
    [{ throttled: true }, 'throttled'],
    [{ changed: false, reason: 'no_row' }, 'no_row'],
    [{ changed: false }, 'unchanged'],
  ])('counts billing answer %o as success (%s)', async (answer, detail) => {
    registryAnswers(ent({ state: 'read_only', reason: 'trial_ended' }));
    h.billingRefresh.mockResolvedValue(answer);
    const s = useEntitlementStore();
    expect(await s.recheck()).toBe('checked');
    expect(logged('recheck')[0]!.context).toMatchObject({ detail, kind: 'answered' });
    expect(logged('recheck_refresh_failed')).toHaveLength(0);
  });

  it('a billing failure is logged with a console line, and the registry is still asked', async () => {
    registryAnswers(ent({ state: 'read_only', reason: 'trial_ended' }));
    h.billingRefresh.mockRejectedValue(new BillingApiError('refresh_failed', 500));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = useEntitlementStore();

    expect(await s.recheck()).toBe('checked');
    expect(logged('recheck_refresh_failed')[0]).toMatchObject({
      level: 'warn',
      surface: 'plan',
      context: { error_code: 'refresh_failed', http_status: 500 },
    });
    expect(warn.mock.calls.some((c) => String(c[0]).includes('POST /billing/refresh'))).toBe(true);
    expect(h.lookupFamilyResult).toHaveBeenCalledTimes(1);
    expect(logged('recheck')[0]!.context).toMatchObject({ detail: 'refresh_failed' });
    warn.mockRestore();
  });

  it('is `failed` when the registry does not answer too, so nobody is told "still read-only"', async () => {
    h.lookupFamilyResult.mockResolvedValue({ status: 'unavailable' });
    h.billingRefresh.mockRejectedValue(new TypeError('Failed to fetch'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = useEntitlementStore();

    expect(await s.recheck()).toBe('failed');
    expect(logged('recheck_refresh_failed')[0]!.context).toMatchObject({
      error_code: 'unknown',
    });
    expect(logged('recheck')[0]).toMatchObject({
      level: 'warn',
      context: { kind: 'unanswered' },
    });
    warn.mockRestore();
  });

  it('is `failed` offline, after the billing call', async () => {
    online.value = false;
    const s = useEntitlementStore();
    expect(await s.recheck()).toBe('failed');
    expect(h.lookupFamilyResult).not.toHaveBeenCalled();
  });
});

describe('a bad cache is logged and ignored', () => {
  it('unparseable JSON', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(`beanies:entitlement:${FAMILY}`, '{not json');
    const s = useEntitlementStore();
    expect(s.state).toBeNull();
    expect(logged('cache_read_failed')[0]).toMatchObject({
      level: 'warn',
      context: { detail: 'corrupt' },
    });
    // Removed, so the next open reads `missing` and the warning does not repeat forever.
    expect(localStorage.getItem(`beanies:entitlement:${FAMILY}`)).toBeNull();
    // And it counts as no cache, so the registry is asked straight away.
    expect(h.lookupFamilyResult).toHaveBeenCalledWith(FAMILY);
    warn.mockRestore();
  });

  it('valid JSON of the wrong shape', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(
      `beanies:entitlement:${FAMILY}`,
      JSON.stringify({ entitlement: { state: 'active' } })
    );
    const s = useEntitlementStore();
    expect(s.state).toBeNull();
    expect(s.isReadOnly).toBe(false);
    expect(logged('cache_read_failed')[0]!.context).toMatchObject({ detail: 'corrupt' });
    expect(localStorage.getItem(`beanies:entitlement:${FAMILY}`)).toBeNull();
    warn.mockRestore();
  });

  it('a state or reason this build does not know is corrupt, and removed', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const bad of [
      { ...ent(), state: 'grace' },
      { ...ent(), reason: 'comped' },
    ]) {
      freshPinia();
      h.logEvent.mockReset();
      localStorage.setItem(
        `beanies:entitlement:${FAMILY}`,
        JSON.stringify({ entitlement: bad, fetchedAt: Date.now(), clockOffsetMs: 0 })
      );
      const s = useEntitlementStore();
      expect(s.state).toBeNull();
      expect(logged('cache_read_failed')[0]!.context).toMatchObject({ detail: 'corrupt' });
      expect(localStorage.getItem(`beanies:entitlement:${FAMILY}`)).toBeNull();
    }
    warn.mockRestore();
  });

  it('a record from before clockOffsetMs existed keeps its answer, with offset 0', () => {
    const end = new Date(Date.now() + 2 * DAY).toISOString();
    localStorage.setItem(
      `beanies:entitlement:${FAMILY}`,
      JSON.stringify({
        entitlement: ent({ state: 'trial', trialEndsAt: end }),
        fetchedAt: Date.now(),
      })
    );
    const s = useEntitlementStore();
    expect(s.state).toBe('trial');
    expect(s.trialDaysLeft).toBe(2);
    expect(logged('cache_read_failed')).toHaveLength(0);
  });

  it('a missing cache is the normal first open: counted at info, not raised', () => {
    useEntitlementStore();
    expect(logged('cache_read_failed')[0]).toMatchObject({
      level: 'info',
      context: { detail: 'missing' },
    });
  });
});

describe('plan_token_missing', () => {
  it('fires once per family per session for a paid family whose doc has no token', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    h.settings = {};
    const s = useEntitlementStore();

    h.observer!(entry(ent({ state: 'active', reason: 'subscribed', plan: 'full' })));
    await nextTick();
    h.observer!(entry(ent({ state: 'active', reason: 'subscribed', plan: 'full' })));
    await nextTick();

    expect(s.plan).toBe('full');
    expect(logged('plan_token_missing')).toHaveLength(1);
    expect(logged('plan_token_missing')[0]).toMatchObject({
      level: 'warn',
      context: { plan: 'full' },
    });
    // The real recovery path (WP2), never the old "refund and re-choose" or a reissue flag.
    expect(err.mock.calls[0]![0]).toContain(`--issue-token ${FAMILY} --apply`);
    expect(err.mock.calls[0]![0]).not.toContain('reclaim');
    expect(err.mock.calls[0]![0]).not.toContain('reissue');
    err.mockRestore();
  });

  it('stays quiet when the token is there, and before the doc has loaded', async () => {
    h.settings = { planToken: 'tok' };
    useEntitlementStore();
    h.observer!(entry(ent({ state: 'active', reason: 'subscribed', plan: 'basic' })));
    await nextTick();
    expect(logged('plan_token_missing')).toHaveLength(0);

    freshPinia();
    h.settings = null;
    h.docLoaded = false;
    useEntitlementStore();
    h.observer!(entry(ent({ state: 'active', reason: 'subscribed', plan: 'basic' })));
    await nextTick();
    expect(logged('plan_token_missing')).toHaveLength(0);
  });
});

describe('plan token recovery wiring (#95 WP2)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rec.recover.mockReset().mockResolvedValue({ outcome: 'nothing' });
    rec.candidate.mockReset().mockReturnValue(false);
    rec.note.mockReset();
    rec.toast.mockReset();
    rec.setPlanTokenFor.mockReset().mockResolvedValue('written');
  });
  afterEach(() => {
    __setStoresAuthoritativeForTesting(false);
  });

  /** Let the watcher's call and the store's `await` of the recovery settle. */
  async function settle(): Promise<void> {
    await nextTick();
    await Promise.resolve();
    await Promise.resolve();
  }

  /** A paid family whose file holds `token` (`undefined`: none), the stores authoritative. */
  async function paidWithToken(token: string | undefined) {
    h.settings = token === undefined ? {} : { planToken: token };
    const s = useEntitlementStore();
    h.observer!(entry(ent({ state: 'active', reason: 'subscribed', plan: 'full' })));
    __setStoresAuthoritativeForTesting(true);
    await settle();
    return s;
  }

  function bumpDoc(settings: { planToken?: string }): void {
    h.settings = settings;
    (docVersion as { value: number }).value += 1;
  }

  it('offers the automatic run once the file is loaded (its own gate decides); the line shows for a paid family with no token and nothing to land, until a token arrives', async () => {
    h.settings = {};
    const s = useEntitlementStore();
    h.observer!(entry(ent({ state: 'active', reason: 'subscribed', plan: 'full' })));
    await settle();
    expect(rec.recover).toHaveBeenCalledWith(
      expect.objectContaining({ familyId: FAMILY, trigger: 'auto' })
    );
    // Not before the stores are authoritative: "no token" cannot be judged yet.
    expect(s.needsReconnect).toBe(false);

    __setStoresAuthoritativeForTesting(true);
    await settle();
    expect(s.needsReconnect).toBe(true);
    expect(rec.candidate).toHaveBeenLastCalledWith(FAMILY, null);

    // The token arrives (by sync from another device): the line clears itself, and this device
    // keeps a copy.
    bumpDoc({ planToken: 'tok' });
    await nextTick();
    expect(s.needsReconnect).toBe(false);
    expect(rec.note).toHaveBeenCalledWith(FAMILY, 'tok');
  });

  it('something this device could still land keeps the line away; once a run settles it, the line shows', async () => {
    rec.candidate.mockReturnValue(true);
    const s = await paidWithToken(undefined);
    expect(s.needsReconnect).toBe(false);
    // What the device holds is not reactive: the next run's outcome makes the line read it again.
    rec.candidate.mockReturnValue(false);
    rec.recover.mockResolvedValueOnce({ outcome: 'nothing', link: 'invalid' });
    await s.recoverPlanToken('plan_page');
    expect(s.needsReconnect).toBe(true);
  });

  it("the history chain's last late outcome shows the line once nothing is left to ask", async () => {
    rec.candidate.mockReturnValue(true);
    const s = await paidWithToken(undefined);
    rec.recover.mockResolvedValueOnce({ outcome: 'failed', step: 'history' });
    await s.recoverPlanToken('plan_page');
    expect(s.needsReconnect).toBe(false);
    const args = rec.recover.mock.calls.at(-1)![0] as {
      onLateOutcome: (o: { outcome: string; step?: string }) => void;
    };
    // The chain ended (every candidate refused, or its re-runs spent): no candidate is left.
    rec.candidate.mockReturnValue(false);
    args.onLateOutcome({ outcome: 'failed', step: 'history' });
    expect(s.needsReconnect).toBe(true);
  });

  it("the portal's refusal shows the line for THAT token, without a run; a newer token clears it", async () => {
    const s = await paidWithToken('tok-stale');
    expect(s.needsReconnect).toBe(false);
    const runs = rec.recover.mock.calls.length;
    s.markPlanTokenRefused(FAMILY, 'tok-stale', 'portal');
    expect(s.needsReconnect).toBe(true);
    expect(rec.candidate).toHaveBeenLastCalledWith(FAMILY, 'tok-stale');
    expect(rec.recover.mock.calls.length).toBe(runs);
    expect(logged('plan_token_refused')[0]).toMatchObject({
      level: 'warn',
      context: { detail: 'portal' },
    });
    bumpDoc({ planToken: 'tok-new' });
    await nextTick();
    expect(s.needsReconnect).toBe(false);
  });

  it('an unpaid family never shows the line', async () => {
    h.settings = {};
    const s = useEntitlementStore();
    h.observer!(entry(ent({ state: 'trial', reason: 'in_trial' })));
    __setStoresAuthoritativeForTesting(true);
    await settle();
    s.markPlanTokenRefused(FAMILY, 'tok', 'portal');
    expect(s.needsReconnect).toBe(false);
  });

  it('F4. every outcome is published with its family, a delayed re-run’s too, for the Plan page to render', async () => {
    const s = await paidWithToken(undefined);
    rec.recover.mockResolvedValueOnce({ outcome: 'failed', step: 'stored' });
    await s.recoverPlanToken('plan_page');
    const args = rec.recover.mock.calls.at(-1)![0] as {
      trigger: string;
      onLateOutcome: (o: unknown) => void;
    };
    expect(args).toMatchObject({ familyId: FAMILY, trigger: 'plan_page' });
    // No link rides along: the orchestrator reads the one this tab holds itself.
    expect(args).not.toHaveProperty('link');
    expect(s.lastRecovery).toEqual({
      familyId: FAMILY,
      outcome: { outcome: 'failed', step: 'stored' },
    });

    // The re-run's answer arrives later, for the family the run was for, even after a switch.
    familyContext.activeFamilyId = 'fam-2';
    args.onLateOutcome({ outcome: 'recovered', source: 'stored' });
    expect(s.lastRecovery).toEqual({
      familyId: FAMILY,
      outcome: { outcome: 'recovered', source: 'stored' },
    });
  });

  it('the write dep is the family-bound settings write, for the family the run is for', async () => {
    await paidWithToken(undefined);
    const args = rec.recover.mock.calls[0]![0] as {
      setPlanTokenFor: (familyId: string, t: string) => Promise<string>;
      docToken: () => unknown;
      paid: () => boolean;
    };
    await expect(args.setPlanTokenFor(FAMILY, 'tok-a')).resolves.toBe('written');
    expect(rec.setPlanTokenFor).toHaveBeenCalledWith(FAMILY, 'tok-a');
    // Once another family is active the run reads its file as unavailable.
    familyContext.activeFamilyId = 'fam-2';
    expect(args.docToken()).toBeUndefined();
    expect(args.paid()).toBe(false);
  });

  it("the history dep is the worker's read, for the family asked about, quiet (the orchestrator classifies)", async () => {
    await paidWithToken(undefined);
    const args = rec.recover.mock.calls[0]![0] as {
      pastPlanTokens: (familyId: string) => Promise<unknown>;
    };
    const answer = { familyMatch: true, tokens: [], changes: 12, durationMs: 3 };
    rec.findPastPlanTokens.mockResolvedValueOnce(answer);
    await expect(args.pastPlanTokens(FAMILY)).resolves.toBe(answer);
    expect(rec.findPastPlanTokens).toHaveBeenCalledWith(FAMILY, { quiet: true });
  });

  it.each([
    ['accepted', 'success', 'plan.link.accepted'],
    ['invalid', 'warning', 'plan.link.invalid'],
    ['unchecked', 'warning', 'plan.link.unchecked'],
    ['wrong_family', 'warning', 'plan.link.wrongFamily'],
  ])('a plan link run that decided %s is told with one %s toast', async (note, type, key) => {
    const s = await paidWithToken(undefined);
    expect(rec.toast).not.toHaveBeenCalled();
    rec.recover.mockResolvedValueOnce({ outcome: 'nothing', link: note });
    await s.recoverPlanToken('plan_page');
    expect(rec.toast).toHaveBeenCalledTimes(1);
    expect(rec.toast).toHaveBeenCalledWith(type, `${key}.title`, `${key}.message`);
  });

  it("a delayed re-run's late answer about a link is told the same way", async () => {
    const s = await paidWithToken(undefined);
    rec.recover.mockResolvedValueOnce({ outcome: 'failed', step: 'link', link: 'unchecked' });
    await s.recoverPlanToken('plan_page');
    const args = rec.recover.mock.calls.at(-1)![0] as {
      onLateOutcome: (o: { outcome: string; source?: string; link?: string }) => void;
    };
    args.onLateOutcome({ outcome: 'recovered', source: 'link', link: 'accepted' });
    expect(rec.toast.mock.calls.map((c) => c[0])).toEqual(['warning', 'success']);
  });

  it('A. recheck only LOGS a refused file token: it never runs recovery or shows the line by itself', async () => {
    const s = await paidWithToken('tok-stale');
    const runs = rec.recover.mock.calls.length;
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    h.billingRefresh.mockRejectedValueOnce(new BillingApiError('network', 0));
    await s.recheck();
    expect(h.billingRefresh).toHaveBeenLastCalledWith(FAMILY, 'tok-stale');
    // A network failure is no verdict.
    expect(logged('plan_token_refused')).toHaveLength(0);

    h.billingRefresh.mockResolvedValueOnce({ changed: true, tokenOk: false });
    await s.recheck();
    await settle();
    expect(logged('plan_token_refused')[0]).toMatchObject({ context: { detail: 'refresh' } });
    expect(rec.recover.mock.calls.length).toBe(runs);
    expect(s.needsReconnect).toBe(false);
  });

  it("a confirmed token on Check Again lifts the portal's refusal of it", async () => {
    const s = await paidWithToken('tok');
    s.markPlanTokenRefused(FAMILY, 'tok', 'portal');
    expect(s.needsReconnect).toBe(true);
    h.billingRefresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
    await s.recheck();
    expect(s.needsReconnect).toBe(false);
  });

  it('E. recheck treats syncFailed with a tokenOk as a verdict, and logs the sync outcome', async () => {
    const s = await paidWithToken('tok');
    h.billingRefresh.mockResolvedValueOnce({ changed: false, tokenOk: false, syncFailed: true });
    await s.recheck();
    expect(logged('plan_token_refused')).toHaveLength(1);
    expect(logged('recheck')[0]!.context).toMatchObject({ detail: 'sync_failed' });
  });
});
