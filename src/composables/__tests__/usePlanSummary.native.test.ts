/** Native shows no card, Stripe or renewal wording: past-due and renews have native variants. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { reactive, ref } from 'vue';

const h = vi.hoisted(() => ({ native: false }));
const entitlement = reactive({
  pastDue: false,
  cancelAt: null as string | null,
  currentPeriodEnd: '2027-10-01T00:00:00Z' as string | null,
  plan: 'full' as string | null,
});

vi.mock('@/stores/entitlementStore', () => ({ useEntitlementStore: () => entitlement }));
vi.mock('@/services/sync/capabilities', () => ({ isNative: () => h.native }));
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, currentLanguage: ref('en') }),
}));

import { usePlanSummary } from '../usePlanSummary';

beforeEach(() => {
  h.native = false;
  entitlement.pastDue = false;
  entitlement.cancelAt = null;
});

describe('usePlanSummary native variants', () => {
  it('web: renews with a date, past-due names the card', () => {
    expect(usePlanSummary().body.value).toBe('plan.active.renews');
    entitlement.pastDue = true;
    expect(usePlanSummary().body.value).toBe('plan.active.pastDue');
  });

  it('native: no renewal sentence, and a past-due sentence without a card', () => {
    h.native = true;
    expect(usePlanSummary().body.value).toBe('plan.active.native');
    entitlement.pastDue = true;
    expect(usePlanSummary().body.value).toBe('plan.active.pastDueNative');
  });
});
