/**
 * Whether THIS member may see the plan at all: the Plan page must be reachable on this build
 * AND the member must be an adult. Children never see the plan card, the profile-menu row or
 * any "See plans" button, and the Plan route itself refuses them (`requiresAdult`).
 *
 * One predicate for every way in, so a button can never lead to a page the guard bounces.
 * `pricingGate` stays role-free (it is a service); the role comes from `usePermissions`, whose
 * `isAdult` is already false while the member is unknown, so nothing flashes during boot.
 *
 * A client rule, like the read-only gate: the server cannot tell a child from a parent.
 */
import { computed } from 'vue';
import { usePermissions } from '@/composables/usePermissions';
import { isPlanPageReachable } from '@/services/billing/pricingGate';

export function usePlanAccess() {
  const { isAdult } = usePermissions();
  const canSeePlan = computed(() => isPlanPageReachable() && isAdult.value);
  return { canSeePlan };
}
