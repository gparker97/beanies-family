/**
 * usePlanPortal (#95 Phase 5): when Manage/Receipts are offered, that the portal opens in the
 * same tab with the token from settings, that a missing token routes to the Plan page instead
 * of a button that 403s, and that a failure is a toast plus a reported error, never a throw.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { effectScope, reactive } from 'vue';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  createPortalSession: vi.fn(),
  showToast: vi.fn(),
  reportError: vi.fn(),
  logEvent: vi.fn(),
  assign: vi.fn(),
  open: vi.fn(),
  refresh: vi.fn(),
  recheck: vi.fn(),
  markPlanTokenRefused: vi.fn(),
  native: false,
}));

const entitlement = reactive({
  state: 'active' as string | null,
  isStale: false,
  refresh: (...a: unknown[]) => h.refresh(...a),
  recheck: (...a: unknown[]) => h.recheck(...a),
  markPlanTokenRefused: (...a: unknown[]) => h.markPlanTokenRefused(...a),
});
const settings = reactive({ settings: { planToken: 'tok' as string | undefined } });
const family = reactive({ activeFamilyId: 'fam-1' as string | null });

vi.mock('vue-router', () => ({ useRouter: () => ({ push: h.push }) }));
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('@/composables/useToast', () => ({ showToast: h.showToast }));
vi.mock('@/stores/entitlementStore', () => ({ useEntitlementStore: () => entitlement }));
vi.mock('@/stores/settingsStore', () => ({ useSettingsStore: () => settings }));
vi.mock('@/stores/familyContextStore', () => ({ useFamilyContextStore: () => family }));
vi.mock('@/composables/usePlanAccess', () => ({
  usePlanAccess: () => ({ canSeePlan: { value: true } }),
}));
vi.mock('@/services/sync/capabilities', () => ({ isNative: () => h.native }));
vi.mock('@/services/billing/billingApi', async () => {
  const actual = await vi.importActual<typeof import('@/services/billing/billingApi')>(
    '@/services/billing/billingApi'
  );
  return { ...actual, createPortalSession: h.createPortalSession };
});
vi.mock('@/services/telemetry', () => ({ logEvent: h.logEvent }));
vi.mock('@/utils/errorReporter', () => ({ reportError: h.reportError }));

import { usePlanPortal } from '../usePlanPortal';
import { BillingApiError } from '@/services/billing/billingApi';

function use() {
  const scope = effectScope();
  const api = scope.run(() => usePlanPortal())!;
  return api;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.native = false;
  entitlement.state = 'active';
  entitlement.isStale = false;
  settings.settings.planToken = 'tok';
  family.activeFamilyId = 'fam-1';
  vi.stubGlobal('location', { assign: h.assign });
  vi.stubGlobal('open', h.open);
  h.refresh.mockResolvedValue(undefined);
  h.recheck.mockResolvedValue('checked');
});

/** A blank tab as `window.open` returns it. */
function fakeTab() {
  return { opener: {} as unknown, closed: false, location: { href: '' }, close: vi.fn() };
}

describe('usePlanPortal', () => {
  it('offers Manage on the web for an active, fresh plan only', () => {
    expect(use().showManage.value).toBe(true);
    entitlement.isStale = true;
    expect(use().showManage.value).toBe(false);
    entitlement.isStale = false;
    entitlement.state = 'trial';
    expect(use().showManage.value).toBe(false);
    entitlement.state = 'active';
    h.native = true;
    expect(use().showManage.value).toBe(false);
  });

  it('opens a blank tab inside the click, then points it at the portal (opener severed)', async () => {
    const tab = fakeTab();
    h.open.mockReturnValue(tab);
    h.createPortalSession.mockResolvedValue({ url: 'https://billing.stripe.com/p/s' });
    await use().openPortal();
    expect(h.open).toHaveBeenCalledWith('', '_blank');
    expect(h.createPortalSession).toHaveBeenCalledWith({ familyId: 'fam-1', planToken: 'tok' });
    expect(tab.location.href).toBe('https://billing.stripe.com/p/s');
    expect(tab.opener).toBeNull();
    expect(h.assign).not.toHaveBeenCalled();
    expect(h.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({ context: { action: 'portal_opened', detail: 'new_tab' } })
    );
  });

  it('falls back to the same tab when the popup is blocked', async () => {
    h.open.mockReturnValue(null);
    h.createPortalSession.mockResolvedValue({ url: 'https://billing.stripe.com/p/s' });
    await use().openPortal();
    expect(h.assign).toHaveBeenCalledWith('https://billing.stripe.com/p/s');
    expect(h.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({ context: { action: 'portal_opened', detail: 'same_tab' } })
    );
  });

  it('closes the blank tab when the portal session fails', async () => {
    const tab = fakeTab();
    h.open.mockReturnValue(tab);
    h.createPortalSession.mockRejectedValue(new Error('boom'));
    await use().openPortal();
    expect(tab.close).toHaveBeenCalled();
    expect(tab.location.href).toBe('');
  });

  it('forces ONE entitlement refresh the first time the tab is visible again after the portal, then re-asks for the webhook', async () => {
    vi.useFakeTimers();
    h.open.mockReturnValue(fakeTab());
    h.createPortalSession.mockResolvedValue({ url: 'https://billing.stripe.com/p/s' });
    await use().openPortal();
    expect(h.refresh).not.toHaveBeenCalled();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(h.refresh).toHaveBeenCalledWith({ force: true });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    expect(h.refresh).toHaveBeenCalledTimes(1);
    expect(h.recheck).not.toHaveBeenCalled();
    // Two follow-up re-checks cover the webhook's latency: each syncs billing from Stripe and
    // then forces the registry ask (`recheck`), so a lost webhook is repaired; still one-shot.
    await vi.advanceTimersByTimeAsync(6_000);
    expect(h.recheck).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(24_000);
    expect(h.recheck).toHaveBeenCalledTimes(2);
    expect(h.refresh).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('a missing token pages (critical) and tells the family calmly; it never navigates', async () => {
    settings.settings.planToken = undefined;
    const api = use();
    expect(api.hasToken.value).toBe(false);
    await api.openPortal();
    expect(h.push).not.toHaveBeenCalled();
    expect(h.createPortalSession).not.toHaveBeenCalled();
    expect(h.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'critical',
        context: { action: 'portal_failed', error_code: 'token_missing' },
      })
    );
    expect(h.showToast).toHaveBeenCalledWith(
      'error',
      'plan.error.portalUnavailable.title',
      'plan.error.portalUnavailable.badToken'
    );
  });

  it('a failure is a toast and a reported error with the code, and bad_token gets its own copy', async () => {
    h.open.mockReturnValue(fakeTab());
    h.createPortalSession.mockRejectedValue(new BillingApiError('bad_token', 403));
    await use().openPortal();
    expect(h.assign).not.toHaveBeenCalled();
    expect(h.showToast).toHaveBeenCalledWith(
      'error',
      'plan.error.portalUnavailable.title',
      'plan.error.portalUnavailable.badToken'
    );
    // Not the family's problem to fix: it pages, with the plan link recovery (#95 WP2), and the
    // guidance is a step ops can actually take (nobody can edit an encrypted family file).
    expect(h.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'critical',
        message: expect.stringContaining(
          'node scripts/billing-cohort.mjs --issue-token <familyId> --apply'
        ),
        context: { action: 'portal_failed', error_code: 'bad_token', http_status: 403 },
      })
    );
    expect(String(h.reportError.mock.calls[0]![0].message)).not.toContain('clear the stale token');
    expect(String(h.reportError.mock.calls[0]![0].message)).not.toContain('reclaim');
    // The server's definite refusal is recorded (the plan card swaps the button for the line).
    expect(h.markPlanTokenRefused).toHaveBeenCalledWith('fam-1', 'tok', 'portal');
    h.createPortalSession.mockRejectedValue(new Error('boom'));
    await use().openPortal();
    expect(h.showToast).toHaveBeenLastCalledWith(
      'error',
      'plan.error.portalUnavailable.title',
      'plan.error.portalUnavailable.message'
    );
  });

  it.each([
    ['a network failure', new BillingApiError('network', 0)],
    ['an upstream failure', new BillingApiError('billing_upstream', 502)],
  ])('%s never marks the token refused', async (_n, err) => {
    h.open.mockReturnValue(fakeTab());
    h.createPortalSession.mockRejectedValue(err);
    await use().openPortal();
    expect(h.markPlanTokenRefused).not.toHaveBeenCalled();
  });
});
