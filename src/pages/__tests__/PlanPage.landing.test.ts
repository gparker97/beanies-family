/**
 * PlanPage (#95 WP2): the page carries no claim logic of its own. Every landing (a visit, a plan
 * link arriving, a completed checkout, the retry) is ONE call to
 * `entitlementStore.recoverPlanToken('plan_page')` (the orchestrator reads a held plan link
 * itself), and the claiming view is KEYED BY FAMILY. Pinned here: the page is never stuck on the
 * spinner, a family switch shows the new family's page and runs ITS recovery, an outcome that
 * arrives for a family that is no longer active is ignored, and the failed view re-renders from
 * a run the page did not start (the store's `lastRecovery`) through the same renderer.
 */
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { nextTick, reactive } from 'vue';

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const store = reactive({
  state: 'trial' as string | null,
  isStale: false,
  cohort: null as string | null,
  trialDay: 3 as number | null,
  trialEndsAt: null as string | null,
  cancelAt: null as string | null,
  refresh: vi.fn(async () => {}),
  recheck: vi.fn(async () => 'checked'),
  recoverPlanToken: vi.fn(),
  lastRecovery: null as { familyId: string; outcome: unknown } | null,
});
const family = reactive({ activeFamilyId: 'fam-a' as string | null });
const showToast = vi.fn();

vi.mock('@/stores/entitlementStore', () => ({ useEntitlementStore: () => store }));
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: () => ({ settings: { baseCurrency: 'USD', planToken: null } }),
}));
vi.mock('@/stores/familyContextStore', () => ({ useFamilyContextStore: () => family }));
vi.mock('@/composables/usePlanLimits', async () => {
  const { ref } = await import('vue');
  return { usePlanLimits: () => ({ fullPerDay: ref(5) }) };
});
vi.mock('@/composables/usePlanSummary', async () => {
  const { computed } = await import('vue');
  return {
    usePlanSummary: () => ({
      phase: computed(() => 'renewing'),
      name: computed(() => null),
      body: computed(() => null),
      pill: computed(() => ({ key: 'plan.pill.active', tone: 'success' })),
    }),
  };
});
vi.mock('@/composables/useReadOnlyCopy', async () => {
  const { computed } = await import('vue');
  return { useReadOnlyCopy: () => ({ paragraphs: computed(() => []) }) };
});
vi.mock('@/composables/usePlanPortal', () => ({ BILLING_UI_SURFACE: 'billing-ui' }));
vi.mock('@/services/telemetry', () => ({ logEvent: vi.fn() }));
vi.mock('@/composables/useToast', () => ({ showToast: (...a: unknown[]) => showToast(...a) }));

import PlanPage from '../PlanPage.vue';
import {
  __resetPendingClaimForTesting,
  hasSavedClaim,
  saveCheckoutSession,
} from '@/services/billing/pendingClaim';
import { __resetPlanLinkForTesting, capturePlanLink } from '@/services/billing/planLink';

const SESSION = { sessionId: 'cs_test_1', clientSecret: 'cs_test_1_secret_x' };

// Every page watches the shared family context: an earlier test's page must not answer a switch.
enableAutoUnmount(afterEach);

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const render = () =>
  mount(PlanPage, {
    global: {
      stubs: {
        PlanPortalActions: true,
        PlanChoiceCard: true,
        AllowanceMeter: true,
        BeanieIcon: true,
        StripeCheckoutFrame: true,
      },
    },
  });

type Wrapper = ReturnType<typeof render>;
const claiming = (w: Wrapper) => w.find('[data-testid="plan-claiming"]').exists();
const retry = (w: Wrapper) => w.find('[data-testid="plan-claim-retry"]');
const toastKeys = () => showToast.mock.calls.map((c) => c[1]);

describe('PlanPage landing: one orchestrator, a view keyed by family', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    __resetPendingClaimForTesting();
    __resetPlanLinkForTesting();
    store.state = 'trial';
    store.lastRecovery = null;
    store.recoverPlanToken.mockReset().mockResolvedValue({ outcome: 'nothing' });
    store.recheck.mockClear();
    showToast.mockReset();
    family.activeFamilyId = 'fam-a';
  });

  it('a visit with a saved claim shows the spinner, then lands it through the store', async () => {
    saveCheckoutSession('fam-a', SESSION);
    const landed = deferred<unknown>();
    store.recoverPlanToken.mockReturnValueOnce(landed.promise);
    const w = render();
    await nextTick();
    expect(claiming(w)).toBe(true);
    // Nothing rides along: the orchestrator reads a plan link this tab holds itself.
    expect(store.recoverPlanToken).toHaveBeenCalledWith('plan_page');

    landed.resolve({ outcome: 'recovered', source: 'claim' });
    await flushPromises();
    expect(store.recheck).toHaveBeenCalledTimes(1);
    expect(toastKeys()).toEqual(['plan.claim.done.title']);
    expect(claiming(w)).toBe(false);
  });

  it('C. a family switch during a landing: the new family is never shown the spinner, its own recovery runs, and the old answer is ignored', async () => {
    saveCheckoutSession('fam-a', SESSION);
    const forA = deferred<unknown>();
    store.recoverPlanToken.mockReturnValueOnce(forA.promise);
    const w = render();
    await nextTick();
    expect(claiming(w)).toBe(true);

    family.activeFamilyId = 'fam-b';
    await flushPromises();
    // B's page at once, and B's own mount recovery (the watcher never bails out on A's state).
    expect(claiming(w)).toBe(false);
    expect(store.recoverPlanToken).toHaveBeenCalledTimes(2);

    // A's claim failed; that answer belongs to A, not to the page now showing B.
    forA.resolve({ outcome: 'failed', step: 'claim' });
    await flushPromises();
    expect(claiming(w)).toBe(false);
    expect(retry(w).exists()).toBe(false);
    expect(showToast).not.toHaveBeenCalled();
    expect(store.recheck).not.toHaveBeenCalled();

    // Back on A: its recovery runs again, and its still-saved claim gets the retry view.
    store.recoverPlanToken.mockResolvedValueOnce({ outcome: 'failed', step: 'claim' });
    family.activeFamilyId = 'fam-a';
    await flushPromises();
    expect(store.recoverPlanToken).toHaveBeenCalledTimes(3);
    expect(retry(w).exists()).toBe(true);
  });

  it('C. a recovered answer for a family that is no longer active shows nothing on the new one', async () => {
    saveCheckoutSession('fam-a', SESSION);
    const forA = deferred<unknown>();
    store.recoverPlanToken.mockReturnValueOnce(forA.promise);
    const w = render();
    await nextTick();
    family.activeFamilyId = 'fam-b';
    await flushPromises();
    forA.resolve({ outcome: 'recovered', source: 'claim' });
    await flushPromises();
    expect(showToast).not.toHaveBeenCalled();
    expect(store.recheck).not.toHaveBeenCalled();
    expect(claiming(w)).toBe(false);
  });

  it('C. the page is never stuck on the spinner, even if the landing throws', async () => {
    saveCheckoutSession('fam-a', SESSION);
    store.recoverPlanToken.mockRejectedValueOnce(new Error('boom'));
    const w = render();
    await flushPromises();
    // Something is still saved to land, so the retry is offered, not the spinner.
    expect(w.find('[data-testid="plan-claiming"]').text()).not.toContain('plan.claim.working');
    expect(retry(w).exists()).toBe(true);
  });

  it('C. the retry runs the same recovery for the family on screen, and lands', async () => {
    saveCheckoutSession('fam-a', SESSION);
    store.recoverPlanToken.mockResolvedValueOnce({ outcome: 'failed', step: 'claim' });
    const w = render();
    await flushPromises();
    expect(retry(w).exists()).toBe(true);

    store.recoverPlanToken.mockResolvedValueOnce({ outcome: 'recovered', source: 'claim' });
    await retry(w).trigger('click');
    await flushPromises();
    expect(store.recoverPlanToken).toHaveBeenCalledTimes(2);
    expect(toastKeys()).toEqual(['plan.claim.done.title']);
    expect(claiming(w)).toBe(false);
  });

  it('a completed checkout saves the session BEFORE asking the store to land it', async () => {
    let savedWhenAsked: boolean | null = null;
    store.recoverPlanToken.mockImplementation(async () => {
      savedWhenAsked = hasSavedClaim('fam-a');
      return { outcome: 'nothing' };
    });
    const w = render();
    await flushPromises();
    savedWhenAsked = null;
    w.findComponent({ name: 'StripeCheckoutFrame' }).vm.$emit('complete', SESSION);
    await flushPromises();
    expect(savedWhenAsked).toBe(true);
  });

  it('a claim refused for good says so once and returns to the page', async () => {
    saveCheckoutSession('fam-a', SESSION);
    store.recoverPlanToken.mockImplementationOnce(async () => {
      // The orchestrator dropped the session.
      localStorage.clear();
      __resetPendingClaimForTesting();
      return { outcome: 'nothing', claim: 'refused' };
    });
    const w = render();
    await flushPromises();
    expect(toastKeys()).toEqual(['plan.claim.permanent.title']);
    expect(claiming(w)).toBe(false);
  });

  it('a link landing is not told as a checkout', async () => {
    store.recoverPlanToken.mockResolvedValueOnce({
      outcome: 'recovered',
      source: 'link',
      link: 'accepted',
    });
    const w = render();
    await flushPromises();
    expect(store.recoverPlanToken).toHaveBeenCalledWith('plan_page');
    // The store tells the person about the link; the page adds no "plan claimed" toast.
    expect(toastKeys()).toEqual([]);
    expect(claiming(w)).toBe(false);
  });

  it('F1. a plan link that arrives while the page is open (a fragment change, no new route) lands again', async () => {
    render();
    await flushPromises();
    expect(store.recoverPlanToken).toHaveBeenCalledTimes(1);
    // What the router's first guard does on that navigation.
    capturePlanLink({ path: '/settings/plan', hash: '#family=fam-a&token=tok-link' });
    await flushPromises();
    expect(store.recoverPlanToken).toHaveBeenCalledTimes(2);
    expect(store.recoverPlanToken).toHaveBeenLastCalledWith('plan_page');
  });

  describe('F4. the failed view re-renders from a run the page did not start', () => {
    async function failedView(): Promise<Wrapper> {
      saveCheckoutSession('fam-a', SESSION);
      store.recoverPlanToken.mockResolvedValueOnce({ outcome: 'failed', step: 'stored' });
      const w = render();
      await flushPromises();
      expect(retry(w).exists()).toBe(true);
      return w;
    }

    /** The delayed re-run stored the token: the saved claim is spent, the store publishes it. */
    function reRunStored(familyId = 'fam-a'): void {
      localStorage.clear();
      __resetPendingClaimForTesting();
      store.lastRecovery = { familyId, outcome: { outcome: 'recovered', source: 'stored' } };
    }

    it('a token the delayed re-run stored ends Try Again with the recheck and the success toast', async () => {
      const w = await failedView();
      reRunStored();
      await flushPromises();
      expect(store.recheck).toHaveBeenCalledTimes(1);
      expect(toastKeys()).toEqual(['plan.claim.done.title']);
      expect(claiming(w)).toBe(false);
      // Rendered, not run: no second recovery was started for it.
      expect(store.recoverPlanToken).toHaveBeenCalledTimes(1);
    });

    it('an outcome for another family leaves the failed view as it is', async () => {
      const w = await failedView();
      store.lastRecovery = {
        familyId: 'fam-b',
        outcome: { outcome: 'recovered', source: 'stored' },
      };
      await flushPromises();
      expect(retry(w).exists()).toBe(true);
      expect(showToast).not.toHaveBeenCalled();
    });

    it('a landing in progress renders its own outcome, not one published meanwhile', async () => {
      saveCheckoutSession('fam-a', SESSION);
      const own = deferred<unknown>();
      store.recoverPlanToken.mockReturnValueOnce(own.promise);
      const w = render();
      await nextTick();
      expect(claiming(w)).toBe(true);
      store.lastRecovery = { familyId: 'fam-a', outcome: { outcome: 'nothing' } };
      await flushPromises();
      expect(w.find('[data-testid="plan-claiming"]').text()).toContain('plan.claim.working');
      own.resolve({ outcome: 'recovered', source: 'claim' });
      await flushPromises();
      expect(toastKeys()).toEqual(['plan.claim.done.title']);
      expect(claiming(w)).toBe(false);
    });
  });
});
