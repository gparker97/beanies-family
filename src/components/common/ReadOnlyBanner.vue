<script setup lang="ts">
/**
 * The read-only band (#95 Phase 3): the trial ended, the plan lapsed, or this device has not been
 * able to confirm the plan for too long. A BAND ABOVE THE PAGE, NOT A WALL: every card, number
 * and list underneath stays readable, and writes are refused one at a time by the gate in
 * `docClient.mutate` with a small toast.
 *
 * A thin wrapper over the shared `ErrorBanner` chrome, exactly like `LineageBanner`, used AS IS:
 * `notice` paints Heritage Orange with white ink in both modes (never Alert Red: nothing is lost
 * and nothing is being deleted), so this component adds no paint of its own.
 *
 * NATIVE (iOS / Android) CARRIES EXPORT ONLY. No link, URL, price or purchase verb (Apple
 * 3.1.3(f), Google Play payments policy); the body is greg's final wording, both paragraphs,
 * verbatim, from `useReadOnlyCopy` (shared with `PlanCard`, so the two never disagree).
 *
 * WEB adds "See plans", only when the Plan route exists (it arrives in Phase 5; until then no
 * button that goes nowhere) and never while STALE: that family may well be paying and only
 * offline, so offering checkout would invite a second subscription. The same rule as `PlanCard`.
 *
 * "CHECK AGAIN" (R4.26), web AND native: for the parent who has just paid on another device.
 * `entitlementStore.recheck()` asks billing to sync from Stripe, then forces a registry ask; the
 * band then disappears, or says it is still read-only, or (when the registry could not be
 * reached, so nothing was confirmed) that it could not check. Not a purchase verb, so it is
 * allowed on native. Adults only, like every plan action: a child's paragraphs end by asking a
 * grown-up and the child gets no button.
 *
 * Not dismissible: the state it describes is the state every write is refused in, so hiding it
 * would leave the refusals unexplained.
 */
import { ref, watch } from 'vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import BannerActionButton from '@/components/common/BannerActionButton.vue';
import { useTranslation } from '@/composables/useTranslation';
import { useReadOnlyCopy } from '@/composables/useReadOnlyCopy';
import { usePodExport } from '@/composables/usePodExport';
import { usePermissions } from '@/composables/usePermissions';
import { useEntitlementStore } from '@/stores/entitlementStore';
import { useAuthStore } from '@/stores/authStore';
import { reportError } from '@/utils/errorReporter';

const { t } = useTranslation();
const entitlementStore = useEntitlementStore();
const authStore = useAuthStore();
// The copy and the "See plans" rule are shared with PlanCard, so the two never disagree.
const { paragraphs, showSeePlans, seePlans } = useReadOnlyCopy();
const { isExporting, exportEncryptedPod } = usePodExport();
// `isAdult` is false while the member is unknown, so the button never flashes for a child.
const { isAdult } = usePermissions();

/** "Check Again": in flight, and what the last check found while the band stayed up. */
const checking = ref(false);
const checkResult = ref<'still' | 'failed' | null>(null);

async function checkAgain(): Promise<void> {
  if (checking.value) return;
  checking.value = true;
  checkResult.value = null;
  try {
    const outcome = await entitlementStore.recheck();
    // Never "still read-only" when nothing was confirmed: that would be a false statement.
    if (outcome === 'failed') checkResult.value = 'failed';
    else if (entitlementStore.isReadOnly) checkResult.value = 'still';
  } catch (err) {
    // `recheck` handles its own failures; this is the floor, so the button never sticks busy.
    checkResult.value = 'failed';
    reportError({
      surface: 'plan',
      message: 'read-only band: Check Again threw',
      error: err,
      severity: 'warning',
      context: { action: 'recheck', detail: 'threw' },
    });
  } finally {
    checking.value = false;
  }
}

// A line from an earlier check must not greet a later read-only spell.
watch(
  () => entitlementStore.isReadOnly,
  () => {
    checkResult.value = null;
  }
);

function exportData(): void {
  // `exportEncryptedPod` toasts its own failures and returns false for a cancelled share, which
  // is the person's choice and needs nothing more here.
  void exportEncryptedPod();
}
</script>

<template>
  <!-- Never on the lock screen (the same guard as PodAccessBanner / SaveFailureBanner): the band
       and its Export are for a signed-in person. -->
  <ErrorBanner
    :show="entitlementStore.isReadOnly && !authStore.needsAuth"
    severity="notice"
    data-testid="read-only-banner"
  >
    <template #title>{{ t('readOnly.band.title') }}</template>
    <template #message>
      <!-- `ErrorBanner` wraps this slot in a <p>, so the paragraphs are block spans. -->
      <span
        v-for="(line, i) in paragraphs"
        :key="line"
        class="block"
        :class="{ 'mt-1': i > 0 }"
        data-testid="read-only-banner-line"
      >
        {{ line }}
      </span>
      <!-- Inside the band's own live region (role=status), so it is announced without one. -->
      <span v-if="checkResult" class="mt-1 block" data-testid="read-only-check-result">
        {{
          checkResult === 'failed'
            ? t('readOnly.checkAgain.failed')
            : t('readOnly.checkAgain.still')
        }}
      </span>
    </template>
    <template #actions>
      <BannerActionButton v-if="showSeePlans" data-testid="read-only-see-plans" @click="seePlans">
        {{ t('plan.action.seePlans') }}
      </BannerActionButton>
      <BannerActionButton
        v-if="isAdult"
        subtle
        :busy="checking"
        data-testid="read-only-check-again"
        @click="checkAgain"
      >
        {{ t('readOnly.checkAgain') }}
      </BannerActionButton>
      <BannerActionButton
        :subtle="showSeePlans"
        :busy="isExporting"
        data-testid="read-only-export"
        @click="exportData"
      >
        {{ t('readOnly.band.export') }}
      </BannerActionButton>
    </template>
  </ErrorBanner>
</template>
