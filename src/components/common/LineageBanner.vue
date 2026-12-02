<script setup lang="ts">
/**
 * "Your family file was updated on another device, and this device's changes
 * could not be merged with it."
 *
 * The non-conflict banner has two triggers: the replay of this device's unsaved
 * changes could not run (`rebaseUnavailable`), or this device compacted and the
 * family file moved afterwards. Both share one message and ONE button, "Load
 * Family File", with no confirm. The device is latched, saves are refused and a
 * reload re-raises the block, so the loss is already unavoidable and the message
 * names it; a second screen would protect nothing. There is no Dismiss either,
 * because every edit made while it is dismissed is lost too.
 *
 * The `conflict` variant (two devices compacted at once) differs: there is
 * nothing a person can choose between, so it offers no adopt and keeps Dismiss.
 * The banner branches on the store's message KEY, never on rendered prose.
 *
 * Heritage Orange (`notice`), never Alert Red: this is routine, not destructive.
 */
import { computed } from 'vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import BannerActionButton from '@/components/common/BannerActionButton.vue';
import { useTranslation } from '@/composables/useTranslation';
import { useBlockerBanner } from '@/composables/useBlockerBanner';
import { useSyncStore } from '@/stores/syncStore';

const { t } = useTranslation();
const syncStore = useSyncStore();

// The banner message names the loss and the button is the decision: no confirm.
const { blocked, dismissed, busy, useTheFamilyFile } = useBlockerBanner({
  kind: 'lineage',
  consent: { by: 'banner-message' },
});

/** Two devices compacted at once. Nothing the user can safely choose between. */
const isConflict = computed(() => syncStore.podBlockMessageKey === 'podLineage.conflictInline');
const title = computed(() =>
  isConflict.value ? t('podLineage.conflictTitle') : t('podLineage.bannerTitle')
);
const message = computed(() =>
  isConflict.value ? t('podLineage.conflictInline') : t('podLineage.bannerMessage')
);
</script>

<template>
  <ErrorBanner :show="blocked && !dismissed" severity="notice">
    <template #title>{{ title }}</template>
    <template #message>{{ message }}</template>
    <template #actions>
      <BannerActionButton v-if="!isConflict" :busy="busy" @click="useTheFamilyFile">
        {{ busy ? t('podLineage.useFileBusy') : t('podLineage.useFileCta') }}
      </BannerActionButton>
      <BannerActionButton v-if="isConflict" subtle @click="dismissed = true">
        {{ t('action.dismiss') }}
      </BannerActionButton>
    </template>
  </ErrorBanner>
</template>
