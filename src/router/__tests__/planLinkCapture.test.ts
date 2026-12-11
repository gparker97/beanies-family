/**
 * The plan link (#95 WP2) is taken off the address bar BEFORE the router's history starts.
 * `createWebHistory` snapshots `window.location`, fragment included, and writes that snapshot back
 * on its first navigation; the auth guard would then carry it into a `?next=` query. Pinned here
 * against the real router module: by the time it exists the fragment is gone from the URL and
 * from the router's own location, and the link is held for the tab. Also pinned: the Plan route
 * that receives the link is adults only (the guard and `useRouteAccess` enforce `requiresAdult`;
 * no second gate is added for the link). And a link opened LATER in the same tab (a fragment
 * change on the Plan page, a same-document navigation) is caught by the router's first guard.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

// Only the guards matter: the pages a navigation here may land on are stubbed.
const page = vi.hoisted(() => ({ default: { render: () => null } }));
vi.mock('@/pages/LoginPage.vue', () => page);
vi.mock('@/pages/PlanPage.vue', () => page);
vi.mock('@/pages/SettingsPage.vue', () => page);
vi.mock('@/pages/FamilyNookPage.vue', () => page);
vi.mock('@/pages/NoAccessPage.vue', () => page);
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));

const FAM = '7d3f6a52-1c2b-4e5f-9a8b-0c1d2e3f4a5b';
const TOKEN = 'test-plan-token-aaaaaaaaaaaaaaaaaaaaaaaa';

describe('plan link capture at router start', () => {
  afterEach(() => {
    sessionStorage.clear();
    history.replaceState(null, '', '/');
  });

  it("strips the fragment before the router's history snapshots the URL, and holds the link", async () => {
    vi.resetModules();
    history.replaceState(null, '', `/settings/plan#family=${FAM}&token=${TOKEN}`);
    const { default: router } = await import('@/router');
    const { readPlanLink } = await import('@/services/billing/planLink');

    expect(window.location.hash).toBe('');
    expect(window.location.href).not.toContain(TOKEN);
    // The router's own snapshot: the location its first navigation writes back.
    expect(router.options.history.location).toBe('/settings/plan');
    expect(readPlanLink()).toEqual({ familyId: FAM, token: TOKEN });
  });

  it('F1. a link opened in a tab already open (a fragment-only change) is held, off the address bar and the route, and never reaches ?next=', async () => {
    vi.resetModules();
    history.replaceState(null, '', '/welcome');
    const { default: router } = await import('@/router');
    const { createPinia, setActivePinia } = await import('pinia');
    setActivePinia(createPinia());
    const { useAuthStore } = await import('@/stores/authStore');
    const { readPlanLink, planLinksReceived } = await import('@/services/billing/planLink');
    // Signed out, auth settled: the auth guard redirects with the target in `?next=`.
    useAuthStore().isInitialized = true;
    await router.replace('/welcome');
    const before = planLinksReceived();

    // The browser's own same-document navigation: a new entry with no state, then `popstate`.
    history.pushState(null, '', `/settings/plan#family=${FAM}&token=${TOKEN}`);
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));

    await vi.waitFor(() => expect(router.currentRoute.value.query.next).toBe('/settings/plan'));
    expect(readPlanLink()).toEqual({ familyId: FAM, token: TOKEN });
    expect(planLinksReceived()).toBe(before + 1);
    expect(window.location.href).not.toContain(TOKEN);
    expect(window.location.hash).toBe('');
    expect(router.currentRoute.value.fullPath).not.toContain(TOKEN);
  });

  it('the Plan route is adults only', async () => {
    const { default: router } = await import('@/router');
    const plan = router.getRoutes().find((r) => r.path === '/settings/plan');
    expect(plan?.meta).toMatchObject({ requiresAuth: true, requiresAdult: true });
  });
});
