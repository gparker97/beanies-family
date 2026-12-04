<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { usePWA } from '@/composables/usePWA';
import { useTranslation } from '@/composables/useTranslation';
import BottomPromptCard from '@/components/common/BottomPromptCard.vue';
import { claimInterruption } from '@/composables/useSessionInterruption';

const { canInstall, isInstalled, isDismissed, installApp, dismissInstallPrompt } = usePWA();
const { t } = useTranslation();

const showPrompt = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

onMounted(() => {
  // Show after 30 seconds if installable and not dismissed
  timer = setTimeout(() => {
    // #45: claim the session's single interruption slot last (only when actually
    // showing) — never pop over a popup already shown at load.
    if (canInstall.value && !isInstalled.value && !isDismissed() && claimInterruption('install')) {
      showPrompt.value = true;
    }
  }, 30_000);
});

onUnmounted(() => {
  if (timer) clearTimeout(timer);
});

async function handleInstall() {
  const accepted = await installApp();
  if (accepted) showPrompt.value = false;
}

function handleDismiss() {
  dismissInstallPrompt();
  showPrompt.value = false;
}
</script>

<template>
  <BottomPromptCard
    :open="showPrompt"
    image-src="/brand/beanies_impact_bullet_transparent_192x192.png"
    :title="t('pwa.installTitle')"
    :body="t('pwa.installDescription')"
    :primary-label="t('pwa.installButton')"
    :secondary-label="t('pwa.installDismiss')"
    @primary="handleInstall"
    @secondary="handleDismiss"
    @close="handleDismiss"
  />
</template>
