/**
 * planLink (#95 WP2): the intake of the plan link ops emails a paying owner,
 * `/settings/plan#family=<familyId>&token=<token>`. Pinned here: the fragment leaves the address
 * bar at once (replaceState, so no history entry keeps it), the link survives the sign-in a
 * signed-out owner needs (a reload of the tab included) and routes that sign-in back to the Plan
 * page, only the Plan path is read, and nothing logged ever carries the token.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const logEvent = vi.fn();
vi.mock('@/services/telemetry', () => ({ logEvent: (...a: unknown[]) => logEvent(...a) }));

import {
  __resetPlanLinkForTesting,
  afterSignInPath,
  capturePlanLink,
  clearPlanLink,
  PLAN_LINK_PATH,
  planLinksReceived,
  readPlanLink,
} from '../planLink';

const FAM = '7d3f6a52-1c2b-4e5f-9a8b-0c1d2e3f4a5b';
const TOKEN = 'test-plan-token-aaaaaaaaaaaaaaaaaaaaaaaa';

function visit(url: string): void {
  history.replaceState(null, '', url);
}

const actions = () =>
  logEvent.mock.calls.map((c) => (c[0] as { context?: { action?: string } }).context?.action);

describe('planLink', () => {
  beforeEach(() => {
    sessionStorage.clear();
    __resetPlanLinkForTesting();
    logEvent.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    visit('/');
  });

  it('removes the fragment from the address bar at once, with replaceState, and holds the link', () => {
    visit(`/settings/plan?x=1#family=${FAM}&token=${TOKEN}`);
    const lengthBefore = history.length;
    const replace = vi.spyOn(history, 'replaceState');
    capturePlanLink();
    expect(replace).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('');
    // The query and the path stay; no history entry was ADDED that could keep the old URL.
    expect(window.location.pathname + window.location.search).toBe('/settings/plan?x=1');
    expect(history.length).toBe(lengthBefore);
    expect(window.location.href).not.toContain(TOKEN);
    expect(readPlanLink()).toEqual({ familyId: FAM, token: TOKEN });
    expect(actions()).toEqual(['plan_link_received']);
  });

  it('survives a reload of the tab (the sign-in a signed-out owner needs), and sends that sign-in back to the Plan page', () => {
    visit(`/settings/plan#family=${FAM}&token=${TOKEN}`);
    capturePlanLink();
    // App boot sends a signed-out owner to /welcome; a Google sign-in may reload the tab.
    visit('/welcome');
    __resetPlanLinkForTesting();
    expect(readPlanLink()).toEqual({ familyId: FAM, token: TOKEN });
    expect(afterSignInPath('/nook')).toBe(PLAN_LINK_PATH);
    // Held in THIS tab only: never in localStorage.
    const stored = Array.from({ length: localStorage.length }, (_, i) =>
      localStorage.getItem(localStorage.key(i) ?? '')
    );
    expect(stored.join('|')).not.toContain(TOKEN);
  });

  it('with no link held, a sign-in goes where it was going', () => {
    expect(afterSignInPath('/nook')).toBe('/nook');
  });

  it('is cleared once settled, from memory and the tab', () => {
    visit(`/settings/plan#family=${FAM}&token=${TOKEN}`);
    capturePlanLink();
    clearPlanLink();
    __resetPlanLinkForTesting();
    expect(readPlanLink()).toBeNull();
    expect(afterSignInPath('/nook')).toBe('/nook');
  });

  it('reads nothing on any other path, and leaves that URL alone', () => {
    visit(`/nook#family=${FAM}&token=${TOKEN}`);
    capturePlanLink();
    expect(window.location.hash).toBe(`#family=${FAM}&token=${TOKEN}`);
    expect(readPlanLink()).toBeNull();
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('leaves an unrelated fragment on the Plan page alone', () => {
    visit('/settings/plan#section');
    capturePlanLink();
    expect(window.location.hash).toBe('#section');
    expect(readPlanLink()).toBeNull();
  });

  it('a link cut short is still taken off the address bar, but nothing is held', () => {
    visit(`/settings/plan#token=${TOKEN}`);
    capturePlanLink();
    expect(window.location.hash).toBe('');
    expect(readPlanLink()).toBeNull();
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'billing-ui',
        context: { action: 'plan_link_rejected', detail: 'malformed' },
      })
    );
  });

  it('a held value of the wrong shape is dropped', () => {
    sessionStorage.setItem('beanies:planLink', '{"familyId":"x"}');
    expect(readPlanLink()).toBeNull();
    expect(sessionStorage.getItem('beanies:planLink')).toBeNull();
  });

  it('keeps the link in memory when the tab refuses storage', () => {
    // happy-dom's Storage methods are not on a prototype a spy could reach: swap the global.
    vi.stubGlobal('sessionStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {},
    });
    visit(`/settings/plan#family=${FAM}&token=${TOKEN}`);
    capturePlanLink();
    expect(window.location.hash).toBe('');
    expect(readPlanLink()).toEqual({ familyId: FAM, token: TOKEN });
    expect(actions()).toContain('token_remember_failed');
  });

  it("F1. a later navigation's fragment (the router's first guard) is held, taken off the address bar, and counted for the Plan page", () => {
    visit(`/settings/plan#family=${FAM}&token=${TOKEN}`);
    const before = planLinksReceived();
    expect(capturePlanLink({ path: '/settings/plan', hash: `#family=${FAM}&token=${TOKEN}` })).toBe(
      true
    );
    expect(window.location.hash).toBe('');
    expect(readPlanLink()).toEqual({ familyId: FAM, token: TOKEN });
    expect(planLinksReceived()).toBe(before + 1);
    // Not a plan link: the guard lets the navigation through untouched.
    expect(capturePlanLink({ path: '/nook', hash: `#family=${FAM}&token=${TOKEN}` })).toBe(false);
    expect(capturePlanLink({ path: '/settings/plan', hash: '#section' })).toBe(false);
    // Cut short: nothing held, but the route still drops it.
    expect(capturePlanLink({ path: '/settings/plan', hash: `#token=${TOKEN}` })).toBe(true);
    expect(planLinksReceived()).toBe(before + 1);
  });

  it('never logs the token or the URL', () => {
    visit(`/settings/plan#family=${FAM}&token=${TOKEN}`);
    capturePlanLink();
    visit(`/settings/plan#family=${FAM}`);
    capturePlanLink();
    const logged = JSON.stringify(logEvent.mock.calls);
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain('#family=');
  });
});
