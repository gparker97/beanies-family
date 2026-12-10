/**
 * Which member may reach a route, keyed by the route-meta flag that declares the need.
 *
 * Route meta is the one list of gated routes: a route opts in with `requiresFinance` or
 * `requiresWhoOwnsWhat`, and the router guard, `useRouteAccess().canReach` (nav rows, What's
 * New "Try it") and the reactive backstop all read their predicate from this map, so a nav
 * row can never lead somewhere the guard bounces.
 *
 * Pure: no Vue, store or router reads (the predicates take the member as an argument). Every
 * predicate is null-safe and fails closed, because
 * `familyStore.currentMember` is a `find` that is undefined during boot. The owner's
 * boot-window fallback is NOT here; callers that grant during boot add it themselves (see
 * `useRouteAccess`), and the guard deliberately does not.
 */
import { canMemberSeeWhoOwnsWhat } from '@/composables/useMemberInfo';
import type { FamilyMember } from '@/types/models';

export type RouteRequirement = 'requiresFinance' | 'requiresWhoOwnsWhat';

type MemberPredicate = (member: FamilyMember | null | undefined) => boolean;

export const ROUTE_REQUIREMENTS: Record<RouteRequirement, MemberPredicate> = {
  requiresFinance: (m) => !!m && (m.role === 'owner' || !!m.canManagePod || !!m.canViewFinances),
  // Wrapped, not passed by reference: the router evaluates this map at import time, and
  // `useMemberInfo` sits in an import cycle with `familyStore`, so the binding is read at
  // call time rather than while those modules are still initializing.
  requiresWhoOwnsWhat: (m) => canMemberSeeWhoOwnsWhat(m),
};

const REQUIREMENT_KEYS = Object.keys(ROUTE_REQUIREMENTS) as RouteRequirement[];

/** The requirements a route's meta sets, in map order. Empty for an ungated route. */
export function routeRequirements(
  meta: Partial<Record<RouteRequirement, unknown>>
): RouteRequirement[] {
  return REQUIREMENT_KEYS.filter((key) => !!meta[key]);
}

/** The first requirement this member fails, or null when every one passes. */
export function failedRequirement(
  required: readonly RouteRequirement[],
  member: FamilyMember | null | undefined
): RouteRequirement | null {
  return required.find((key) => !ROUTE_REQUIREMENTS[key](member)) ?? null;
}
