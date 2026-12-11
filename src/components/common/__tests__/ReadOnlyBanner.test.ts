/**
 * ReadOnlyBanner (#95 Phase 3): what the band says and offers, per platform.
 *
 * The rule that must never slip: iOS and Android offer Export ONLY (no link, URL, price or
 * purchase verb; Apple 3.1.3(f), Google Play payments policy), with greg's two paragraphs
 * verbatim. The web adds "See plans" only when the Plan route exists and never while stale.
 * "Check Again" (R4.26) is on both, for adults only: it re-checks, it sells nothing.
 *
 * `t` returns the key, so assertions name the copy that was chosen rather than its wording.
 * Mounted with the real `ErrorBanner` and `BannerActionButton`, so the notice tone is real.
 */
import { mount } from '@vue/test-utils';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { reactive, ref } from 'vue';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  hasRoute: vi.fn(() => true),
  native: false,
  exportEncryptedPod: vi.fn(async () => true),
  recheck: vi.fn(async () => 'checked' as 'checked' | 'failed'),
  isAdult: true,
  rosterLoaded: true,
}));

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: h.push, hasRoute: h.hasRoute }),
}));
// The key, except the one sentence whose number must come from the shared constant.
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'readOnly.stale' ? 'readOnly.stale {days}' : key),
  }),
}));
// Real computed refs: the template unwraps a ref, never a plain `{ value }` object.
vi.mock('@/composables/usePermissions', async () => {
  const { computed } = await import('vue');
  return {
    usePermissions: () => ({
      isAdult: computed(() => h.isAdult),
      rosterLoaded: computed(() => h.rosterLoaded),
    }),
  };
});
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/services/sync/capabilities', () => ({ isNative: () => h.native }));
// The store and the banner read `features.entitlement` / `features.checkout` through
// pricingGate, and those derive from VITE_* env values. CI has no .env, so the tests state
// their own precondition instead of inheriting the developer's.
vi.mock('@/config/features', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/config/features')>();
  return { ...mod, features: { ...mod.features, entitlement: true, checkout: true } };
});
const isExporting = ref(false);
vi.mock('@/composables/usePodExport', () => ({
  usePodExport: () => ({ isExporting, exportEncryptedPod: h.exportEncryptedPod }),
}));

const store = reactive({
  isReadOnly: true,
  state: 'read_only' as string | null,
  isStale: false,
  reason: 'trial_ended' as string | null,
  recheck: () => h.recheck(),
});
vi.mock('@/stores/entitlementStore', () => ({ useEntitlementStore: () => store }));
const auth = reactive({ needsAuth: false });
vi.mock('@/stores/authStore', () => ({ useAuthStore: () => auth }));

import ReadOnlyBanner from '../ReadOnlyBanner.vue';
import { OFFLINE_GRACE_DAYS, PLAN_ROUTE_NAME } from '@/constants/entitlement';

const SEE_PLANS = '[data-testid="read-only-see-plans"]';
const EXPORT = '[data-testid="read-only-export"]';
const lines = (w: ReturnType<typeof mount>) =>
  w.findAll('[data-testid="read-only-banner-line"]').map((l) => l.text());

beforeEach(() => {
  vi.clearAllMocks();
  h.native = false;
  h.hasRoute.mockReturnValue(true);
  isExporting.value = false;
  auth.needsAuth = false;
  h.isAdult = true;
  h.rosterLoaded = true;
  h.recheck.mockImplementation(async () => 'checked');
  Object.assign(store, {
    isReadOnly: true,
    state: 'read_only',
    isStale: false,
    reason: 'trial_ended',
  });
});

describe('ReadOnlyBanner', () => {
  it('renders nothing for a family that is not read-only (self-gated, no outer v-if)', () => {
    store.isReadOnly = false;
    store.state = 'trial';
    expect(mount(ReadOnlyBanner).find('[role="status"]').exists()).toBe(false);
  });

  it('never renders on the lock screen, like PodAccessBanner and SaveFailureBanner', () => {
    auth.needsAuth = true;
    const w = mount(ReadOnlyBanner);
    expect(w.find('[role="status"]').exists()).toBe(false);
    expect(w.find(EXPORT).exists()).toBe(false);
  });

  it('is a notice (Heritage Orange, role=status), never an alert', () => {
    const banner = mount(ReadOnlyBanner).find('[role="status"]');
    expect(banner.exists()).toBe(true);
    expect(banner.classes()).toContain('bg-primary-500');
    expect(banner.text()).toContain('readOnly.band.title');
  });

  describe('web', () => {
    it('offers See plans and Export, with the web sentence', () => {
      const w = mount(ReadOnlyBanner);
      expect(lines(w)).toEqual(['readOnly.web.trialEnded']);
      expect(w.find(SEE_PLANS).text()).toBe('plan.action.seePlans');
      expect(w.find(EXPORT).text()).toBe('readOnly.band.export');
    });

    it('See plans goes to the Plan route', async () => {
      const w = mount(ReadOnlyBanner);
      await w.find(SEE_PLANS).trigger('click');
      expect(h.push).toHaveBeenCalledWith({ name: PLAN_ROUTE_NAME });
    });

    it('offers no See plans until the Plan route exists', () => {
      h.hasRoute.mockReturnValue(false);
      const w = mount(ReadOnlyBanner);
      expect(h.hasRoute).toHaveBeenCalledWith(PLAN_ROUTE_NAME);
      expect(w.find(SEE_PLANS).exists()).toBe(false);
      expect(w.find(EXPORT).exists()).toBe(true);
    });

    it('says the plan ended for a lapsed family', () => {
      store.reason = 'lapsed';
      expect(lines(mount(ReadOnlyBanner))).toEqual(['readOnly.lapsed']);
    });
  });

  describe('native', () => {
    beforeEach(() => {
      h.native = true;
    });

    it("offers Check Again and Export ONLY (nothing that sells), with greg's two paragraphs", () => {
      const w = mount(ReadOnlyBanner);
      expect(w.findAll('button').map((b) => b.text())).toEqual([
        'readOnly.checkAgain',
        'readOnly.band.export',
      ]);
      expect(lines(w)).toEqual(['readOnly.native.trialEnded', 'readOnly.native.plansElsewhere']);
    });

    it('never offers See plans, even with the route registered', () => {
      h.hasRoute.mockReturnValue(true);
      expect(mount(ReadOnlyBanner).find(SEE_PLANS).exists()).toBe(false);
    });
  });

  describe('stale (unconfirmed for too long)', () => {
    beforeEach(() => {
      store.isStale = true;
    });

    it('says only that the device must reconnect, naming the enforced number of days', () => {
      expect(lines(mount(ReadOnlyBanner))).toEqual([`readOnly.stale ${OFFLINE_GRACE_DAYS}`]);
    });

    it('offers no See plans on the web: the family may well be paying', () => {
      const w = mount(ReadOnlyBanner);
      expect(w.find(SEE_PLANS).exists()).toBe(false);
      expect(w.find(EXPORT).exists()).toBe(true);
    });

    it('drops the native "plans elsewhere" line: nothing needs choosing', () => {
      h.native = true;
      expect(lines(mount(ReadOnlyBanner))).toEqual([`readOnly.stale ${OFFLINE_GRACE_DAYS}`]);
    });
  });

  describe('export', () => {
    it('exports the encrypted pod', async () => {
      const w = mount(ReadOnlyBanner);
      await w.find(EXPORT).trigger('click');
      expect(h.exportEncryptedPod).toHaveBeenCalledOnce();
    });

    it('is busy (disabled, aria-busy) while an export runs', async () => {
      const w = mount(ReadOnlyBanner);
      isExporting.value = true;
      await w.vm.$nextTick();
      const btn = w.find(EXPORT);
      expect(btn.attributes('disabled')).toBeDefined();
      expect(btn.attributes('aria-busy')).toBe('true');
    });
  });

  describe('Check Again (R4.26)', () => {
    const CHECK = '[data-testid="read-only-check-again"]';
    const RESULT = '[data-testid="read-only-check-result"]';
    const flush = async (w: ReturnType<typeof mount>) => {
      await Promise.resolve();
      await Promise.resolve();
      await w.vm.$nextTick();
    };

    it('is offered to an adult, on the web and on native', () => {
      expect(mount(ReadOnlyBanner).find(CHECK).text()).toBe('readOnly.checkAgain');
      h.native = true;
      expect(mount(ReadOnlyBanner).find(CHECK).exists()).toBe(true);
    });

    it('is never offered to a child (or before the member is known)', () => {
      h.isAdult = false;
      expect(mount(ReadOnlyBanner).find(CHECK).exists()).toBe(false);
      h.native = true;
      expect(mount(ReadOnlyBanner).find(CHECK).exists()).toBe(false);
    });

    it('is busy while it checks; a writable answer takes the band away', async () => {
      let answer: (v: 'checked') => void = () => {};
      h.recheck.mockImplementation(() => new Promise((r) => (answer = r)));
      const w = mount(ReadOnlyBanner);
      await w.find(CHECK).trigger('click');
      expect(w.find(CHECK).attributes('aria-busy')).toBe('true');
      expect(h.recheck).toHaveBeenCalledOnce();

      store.isReadOnly = false;
      store.state = 'active';
      answer('checked');
      await flush(w);
      expect(w.find('[role="status"]').exists()).toBe(false);
    });

    it('says "still read-only" only when the check confirmed it', async () => {
      const w = mount(ReadOnlyBanner);
      await w.find(CHECK).trigger('click');
      await flush(w);
      expect(w.find(RESULT).text()).toBe('readOnly.checkAgain.still');
      expect(w.find(CHECK).attributes('aria-busy')).not.toBe('true');
    });

    it('says it could not check when nothing was confirmed', async () => {
      h.recheck.mockImplementation(async () => 'failed');
      const w = mount(ReadOnlyBanner);
      await w.find(CHECK).trigger('click');
      await flush(w);
      expect(w.find(RESULT).text()).toBe('readOnly.checkAgain.failed');
    });

    it('a throw is the floor: the failed line, and the button is usable again', async () => {
      h.recheck.mockImplementation(async () => {
        throw new Error('boom');
      });
      const w = mount(ReadOnlyBanner);
      await w.find(CHECK).trigger('click');
      await flush(w);
      expect(w.find(RESULT).text()).toBe('readOnly.checkAgain.failed');
      expect(w.find(CHECK).attributes('disabled')).toBeUndefined();
    });
  });

  it('carries the read-only-banner test id', () => {
    expect(mount(ReadOnlyBanner).find('[data-testid="read-only-banner"]').exists()).toBe(true);
  });
});
