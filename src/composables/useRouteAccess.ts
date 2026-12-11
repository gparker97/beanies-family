/**
 * Who may reach a route, for the view layer: nav rows, What's New "Try it", and the reactive
 * backstop that moves a member off a page they have just lost.
 *
 * The rule itself is `ROUTE_REQUIREMENTS` (`utils/routeAccess`), declared per route by its
 * meta. This adds the one thing the pure map leaves out: the owner's boot-window fallback from
 * `usePermissions().isOwner`, so `canReach` on a finance route equals
 * `usePermissions().canViewFinances` and on Who Owns What equals `canViewWhoOwnsWhat`.
 *
 * Resolves paths with the injected `useRouter()`, never `import router from '@/router'`: the
 * router imports this module for `logRouteAccess`, and the composable must stay usable under a
 * test router.
 */
import { watch } from 'vue';
import { useRoute, useRouter, type RouteMeta } from 'vue-router';
import { useFamilyStore } from '@/stores/familyStore';
import { usePermissions } from '@/composables/usePermissions';
import { logEvent } from '@/services/telemetry/logEvent';
import { failedRequirement, routeRequirements, type RouteRequirement } from '@/utils/routeAccess';

/** One greppable CloudWatch surface per gated area. */
const ACCESS_SURFACE: Record<RouteRequirement, string> = {
  requiresFinance: 'finance-access',
  requiresWhoOwnsWhat: 'who-owns-what-access',
  requiresAdult: 'plan-access',
};

export type RouteAccessDetail =
  /** The guard: a member record that lacks the permission. */
  | 'child-no-permission'
  /** The guard: a signed-in non-owner session with no member record yet (fail closed). */
  | 'no-member'
  /** The backstop: the permission went away while the page was open (a sync, another device). */
  | 'revoked-while-open'
  /** The backstop: the page was reached before the roster loaded (a cold boot on the URL). */
  | 'loaded-without-permission'
  /** The guard: a child WITH the permission, so the allowed rate for children is measurable. */
  | 'child-with-permission';

/** The access decision, as a structured event. No member names, ids or card names. */
export function logRouteAccess(
  requirement: RouteRequirement,
  message: 'route blocked' | 'route allowed',
  routePath: string,
  detail: RouteAccessDetail
): void {
  logEvent({
    level: 'info',
    surface: ACCESS_SURFACE[requirement],
    message,
    context: { route_path: routePath, detail },
  });
}

export function useRouteAccess() {
  const router = useRouter();
  const familyStore = useFamilyStore();
  const { isOwner } = usePermissions();

  /** The requirement the current member fails on a route with this meta, or null. */
  function blockedBy(meta: RouteMeta): RouteRequirement | null {
    const required = routeRequirements(meta);
    if (!required.length || isOwner.value) return null;
    return failedRequirement(required, familyStore.currentMember);
  }

  /** Whether the current member may open `path` (a full path; a query string is fine). */
  function canReach(path: string): boolean {
    return blockedBy(router.resolve(path).meta) === null;
  }

  return { canReach, blockedBy };
}

/**
 * The reactive backstop, mounted ONCE in App.vue. Guards run only on navigation, so a
 * permission revoked by sync while the page is open, or a cold boot on the URL before the
 * roster loaded (the guard lets an uninitialised session through), would leave the page up.
 *
 * Acts only on a SETTLED roster with a RESOLVED member record. An owner or grown-up whose pod
 * settled empty is the recoverable state `usePermissions` documents, not a missing permission;
 * that case stays with the guard and `usePodRecovery`, and must never land on No Access.
 */
export function useRouteAccessWatch(): void {
  const route = useRoute();
  const router = useRouter();
  const familyStore = useFamilyStore();
  const { blockedBy } = useRouteAccess();

  // A string, never an object, so the callback fires only when the decision changes.
  watch(
    (): 'pending' | 'open' | RouteRequirement => {
      if (!familyStore.rosterLoadSettled || !familyStore.currentMember) return 'pending';
      return blockedBy(route.meta) ?? 'open';
    },
    (access, previous) => {
      if (access === 'pending' || access === 'open') return;
      logRouteAccess(
        access,
        'route blocked',
        route.path,
        previous === 'open' ? 'revoked-while-open' : 'loaded-without-permission'
      );
      void router.replace({ name: 'NoAccess' });
    },
    { immediate: true }
  );
}
