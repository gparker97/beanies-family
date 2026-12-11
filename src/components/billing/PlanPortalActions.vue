<script setup lang="ts">
/**
 * "Manage Plan" / "Receipts" (#95 Phase 5): the one button pair for the two surfaces that offer
 * the Customer Portal (the Settings `PlanCard` and the Plan page's active card). The rule for
 * WHEN they show and what a failure says lives in `usePlanPortal`; this is only the markup, so a
 * label or test id cannot drift between the two.
 *
 * A paying family whose plan token is lost and could not be restored (`needsReconnect`, #95 WP2
 * R2.13) gets, in their place, one line with the support contact: never a button that fails.
 * On every platform (the line is no payment link), to adults only, like the rest of the plan.
 */
import { computed } from 'vue';
import BaseButton from '@/components/ui/BaseButton.vue';
import ContactText from '@/components/ui/ContactText.vue';
import { useTranslation } from '@/composables/useTranslation';
import { usePlanPortal } from '@/composables/usePlanPortal';
import { usePlanSummary } from '@/composables/usePlanSummary';
import { usePermissions } from '@/composables/usePermissions';
import { useEntitlementStore } from '@/stores/entitlementStore';

defineProps<{
  /** Show the one-line explanation of what Manage Plan opens (the Plan page does; the card does not). */
  finePrint?: boolean;
}>();

const { t } = useTranslation();
const { showManage, hasToken, opening, openPortal } = usePlanPortal();
// Manage Plan / Restart Plan / Update Card: the primary label follows the plan's phase.
const { ctaKey } = usePlanSummary();
const entitlementStore = useEntitlementStore();
const { isAdult } = usePermissions();
const showReconnect = computed(() => entitlementStore.needsReconnect && isAdult.value);
// The buttons need the token they send. While a recovery is still pending (a held link waiting
// for its re-check, a history candidate waiting its turn) there is neither a token nor a reason
// to say "reconnect" yet, so the row shows only its extra buttons until the recovery settles.
const showButtons = computed(() => showManage.value && hasToken.value);
</script>

<template>
  <template v-if="showReconnect">
    <p
      class="text-secondary-400 dark:text-ink-soft mt-3 text-sm leading-relaxed"
      data-testid="plan-reconnect"
    >
      <ContactText :text="t('plan.reconnect.line')" kind="auto" />
    </p>
    <!-- The card's "Plan Details" still opens the Plan page, whose visit retries the recovery. -->
    <div class="mt-4 flex flex-wrap gap-2 empty:hidden"><slot /></div>
  </template>
  <template v-else-if="showButtons">
    <div class="mt-4 flex flex-wrap gap-2">
      <BaseButton
        variant="secondary"
        :loading="opening"
        data-testid="plan-manage"
        @click="openPortal"
      >
        {{ t(ctaKey) }}
      </BaseButton>
      <BaseButton
        variant="ghost"
        :disabled="opening"
        data-testid="plan-receipts"
        @click="openPortal"
      >
        {{ t('plan.active.receipts') }}
      </BaseButton>
      <!-- Extra buttons that belong on the same row (the card's "Plan Details"). -->
      <slot />
    </div>
    <p v-if="finePrint" class="text-secondary-400 dark:text-ink-faint mt-3 text-xs">
      {{ t('plan.active.finePrint') }}
    </p>
  </template>
  <div v-else-if="showManage" class="mt-4 flex flex-wrap gap-2 empty:hidden"><slot /></div>
</template>
