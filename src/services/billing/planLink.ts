/**
 * The plan link (#95 WP2): how a paying family whose plan token was lost from its family file gets
 * it back. Ops mints a new token, writes its hash to the family's billing row and emails the
 * paying owner ONE link (`node scripts/billing-cohort.mjs --issue-token <familyId> --apply`):
 *
 *     https://app.beanies.family/settings/plan#family=<familyId>&token=<token>
 *
 * This module is the INTAKE only. It takes the two values off the address bar and holds them for
 * this tab; the one orchestrator, `planTokenRecovery`, reads the held link on every run and
 * decides everything else (the family check, the server check, the write, what the person is
 * told).
 *
 * WHY THE CAPTURE RUNS BEFORE THE ROUTER EXISTS. `createWebHistory` snapshots `window.location`,
 * fragment included, and its first navigation writes that snapshot back with `replaceState`. A
 * signed-out visit is then redirected to `/welcome`, and the guard's `?next=` would carry the
 * fragment into a QUERY string. So `capturePlanLink` is called by `router/index.ts` immediately
 * before `createWebHistory`: the token is off the address bar (and out of history, screenshots
 * and shared URLs) before the router, a redirect or any later navigation could see it.
 *
 * AND AGAIN ON EVERY LATER NAVIGATION. A link opened in a tab already on the Plan page changes
 * only the fragment: a same-document navigation no page load sees. The router's FIRST guard
 * captures it from the route the same way and drops the fragment with a replace, so no later
 * guard (the `?next=` above) sees it, and the Plan page lands again (`planLinksReceived`).
 *
 * WHERE IT IS HELD. `sessionStorage` for this tab, mirrored in memory (a refused write still
 * covers this page load). That is what survives the sign-in a signed-out owner needs: the
 * PIN unlock stays on the page, and a Google redirect returns to the same tab. It dies with the
 * tab, never reaches `localStorage` (the per-family slots in `pendingClaim` are the only token
 * storage that outlives a tab) and never reaches telemetry: no event carries the token, the
 * family id beyond the session's own, or the URL.
 *
 * AFTER SIGN-IN. The sign-in flow routes to the Plan page while a link is held
 * (`afterSignInPath`), so the owner lands back where the link pointed.
 */
import { shallowRef } from 'vue';
import { logEvent } from '@/services/telemetry';

/** The route a plan link opens, and the only path a link is ever read from. */
export const PLAN_LINK_PATH = '/settings/plan';

/** The Plan page's surface (`BILLING_UI_SURFACE` in `usePlanPortal`); a service cannot import a composable. */
const SURFACE = 'billing-ui';
const STORE_KEY = 'beanies:planLink';

export interface PlanLink {
  familyId: string;
  token: string;
}

/** `undefined` until this page load has looked in `sessionStorage`. */
let held: PlanLink | null | undefined;

/** How many links this page load has held (reactive): the Plan page lands again on each. */
const received = shallowRef(0);

/**
 * A reactive count of the links held in this page load. The Plan page watches it, so a link
 * opened in a tab already showing that page (a fragment change, no new route) is landed too.
 */
export function planLinksReceived(): number {
  return received.value;
}

function isPlanLink(v: unknown): v is PlanLink {
  const o = v as Partial<PlanLink> | null;
  return (
    !!o &&
    typeof o.familyId === 'string' &&
    !!o.familyId &&
    typeof o.token === 'string' &&
    !!o.token
  );
}

/** The `family` and `token` a fragment on the Plan path carries, or null when it carries neither. */
function linkIn(
  path: string,
  hash: string
): { familyId: string | null; token: string | null } | null {
  if ((path.replace(/\/+$/, '') || '/') !== PLAN_LINK_PATH || hash.length < 2) return null;
  const params = new URLSearchParams(hash.slice(1));
  const familyId = params.get('family');
  const token = params.get('token');
  return familyId === null && token === null ? null : { familyId, token };
}

/**
 * Read a plan link from a URL's fragment, take it off the address bar, and hold it for this tab.
 * `at` is the route the router's guard is navigating to; without it, the launch URL. Returns true
 * when the fragment carried a link (whole or cut short), so the guard drops it from the route too.
 * A no-op (false) on any other path, and on the Plan path with no `family` or `token` in the
 * fragment (the URL is then left untouched). Synchronous, and never throws.
 */
export function capturePlanLink(at?: { path: string; hash: string }): boolean {
  if (typeof window === 'undefined') return false;
  const found = at
    ? linkIn(at.path, at.hash)
    : linkIn(window.location.pathname, window.location.hash);
  if (!found) return false;
  const { familyId, token } = found;
  try {
    // Off the address bar FIRST, whatever else happens: a half link still carries a secret.
    if (linkIn(window.location.pathname, window.location.hash)) {
      history.replaceState(history.state, '', window.location.pathname + window.location.search);
    }
    if (!familyId || !token) {
      // A link an email client cut short. Nothing to check; the owner can open it again.
      logEvent({
        level: 'warn',
        surface: SURFACE,
        message: 'plan link rejected: it is missing its family or its token',
        context: { action: 'plan_link_rejected', detail: 'malformed' },
      });
      return true;
    }
    hold({ familyId, token });
    logEvent({
      level: 'info',
      surface: SURFACE,
      message: 'plan link received; held for this tab',
      context: { action: 'plan_link_received', stage: at ? 'navigation' : 'launch' },
    });
  } catch (err) {
    // Before the app mounts, or inside a router guard, so nothing may throw out of here.
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'plan link could not be read from the address bar',
      context: { action: 'plan_link_rejected', detail: 'capture_failed' },
      error: err,
    });
  }
  return true;
}

function hold(link: PlanLink): void {
  held = link;
  received.value += 1;
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(link));
  } catch (err) {
    // The memory copy covers this page load; only a sign-in that reloads the tab loses it.
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'plan link could not be kept for this tab',
      context: { action: 'token_remember_failed', detail: 'plan_link' },
      error: err,
    });
  }
}

/** The link held for this tab, or null. */
export function readPlanLink(): PlanLink | null {
  if (held !== undefined) return held;
  held = null;
  try {
    const raw = sessionStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isPlanLink(parsed)) {
      held = { familyId: parsed.familyId, token: parsed.token };
      return held;
    }
    sessionStorage.removeItem(STORE_KEY);
  } catch (err) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'the held plan link could not be read back',
      context: { action: 'token_recall_failed', detail: 'plan_link' },
      error: err,
    });
  }
  return null;
}

/** Forget the held link: the orchestrator settled it (stored, refused, or another family's). */
export function clearPlanLink(): void {
  held = null;
  try {
    sessionStorage.removeItem(STORE_KEY);
  } catch (err) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'the held plan link could not be removed from this tab',
      context: { action: 'token_remember_failed', detail: 'plan_link' },
      error: err,
    });
  }
}

/** Where a completed sign-in goes: back to the Plan page while a link is held, else `destination`. */
export function afterSignInPath(destination: string): string {
  return readPlanLink() ? PLAN_LINK_PATH : destination;
}

/** Test seam, and a reload as far as this module knows: the memory copy is gone. */
export function __resetPlanLinkForTesting(): void {
  held = undefined;
}
