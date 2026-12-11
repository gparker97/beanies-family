/**
 * Is the active family read-only right now (#95 R5.31)? For a FORM that must lock its save
 * before the person fills it in, rather than let the write gate refuse it at the end.
 *
 * The same verdict the write gate acts on (`entitlementStore.isReadOnly`), and read on the same
 * terms as the gate exists: only once `entitlementStore` has been created (`App.vue` creates it
 * at boot, and creating it is what installs the gate). A form never creates the store itself,
 * so it never starts the registry observer, the pollers or the gate as a side effect, and a
 * component mounted without a Pinia (or in a test that never created the store) is not locked,
 * exactly as its writes would not be refused. Reactive to the store appearing later.
 *
 * Used by `BeanieFormModal` (the one choke point for BeanieFormModal forms) and by the forms
 * built directly on `BaseModal`.
 */
import { computed, type ComputedRef } from 'vue';
import { getActivePinia } from 'pinia';
import { useEntitlementStore } from '@/stores/entitlementStore';

/** `defineStore`'s id for the entitlement store. */
const ENTITLEMENT_STORE_ID = 'entitlement';

export function useFamilyReadOnly(): ComputedRef<boolean> {
  const pinia = getActivePinia();
  return computed(() => {
    if (!pinia || !(ENTITLEMENT_STORE_ID in pinia.state.value)) return false;
    return useEntitlementStore(pinia).isReadOnly === true;
  });
}
