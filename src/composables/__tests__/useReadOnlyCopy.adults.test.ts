/**
 * A child sees the "ask a grown-up" line and no See Plans button; an adult sees the button.
 * While the roster loads nobody is known to be a child, so nobody is told to ask a grown-up.
 */
import { describe, it, expect, vi } from 'vitest';
import { reactive } from 'vue';

const h = vi.hoisted(() => ({ native: false, adult: true, rosterLoaded: true }));
const entitlement = reactive({
  isStale: false,
  reason: 'trial_ended' as string | null,
  state: 'read_only' as string | null,
});

vi.mock('vue-router', () => ({
  useRouter: () => ({ hasRoute: () => true, push: vi.fn() }),
}));
vi.mock('@/stores/entitlementStore', () => ({ useEntitlementStore: () => entitlement }));
vi.mock('@/composables/usePermissions', () => ({
  usePermissions: () => ({
    isAdult: {
      get value() {
        return h.adult;
      },
    },
    rosterLoaded: {
      get value() {
        return h.rosterLoaded;
      },
    },
  }),
}));
vi.mock('@/services/billing/pricingGate', () => ({ isPlanPageReachable: () => !h.native }));
vi.mock('@/services/sync/capabilities', () => ({ isNative: () => h.native }));
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import { useReadOnlyCopy } from '../useReadOnlyCopy';
import { usePlanAccess } from '../usePlanAccess';

describe('adults only', () => {
  it('adult: the web sentence and a See Plans button', () => {
    h.adult = true;
    h.rosterLoaded = true;
    const copy = useReadOnlyCopy();
    expect(copy.paragraphs.value).toEqual(['readOnly.web.trialEnded']);
    expect(copy.showSeePlans.value).toBe(true);
    expect(usePlanAccess().canSeePlan.value).toBe(true);
  });

  it('child: the paragraphs end by asking a grown-up, and there is no button', () => {
    h.adult = false;
    h.rosterLoaded = true;
    const copy = useReadOnlyCopy();
    expect(copy.paragraphs.value.at(-1)).toBe('readOnly.child.ask');
    expect(copy.showSeePlans.value).toBe(false);
    expect(copy.planRouteExists.value).toBe(false);
    expect(usePlanAccess().canSeePlan.value).toBe(false);
  });

  it('boot (roster still loading): the neutral lead only, no child line and no button', () => {
    // `isAdult` reads false until the roster arrives, for an adult too.
    h.adult = false;
    h.rosterLoaded = false;
    const copy = useReadOnlyCopy();
    expect(copy.paragraphs.value).toEqual(['readOnly.web.trialEnded']);
    expect(copy.paragraphs.value).not.toContain('readOnly.child.ask');
    expect(copy.showSeePlans.value).toBe(false);

    h.native = true;
    expect(useReadOnlyCopy().paragraphs.value).toEqual(['readOnly.native.trialEnded']);
    h.native = false;
  });
});
