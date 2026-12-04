<script setup lang="ts">
import BottomPromptCard from '@/components/common/BottomPromptCard.vue';
import { useTranslation } from '@/composables/useTranslation';
import { isCardOpen, closeCard } from '@/composables/useStoreReviewAsk';
import { openStoreReview } from '@/utils/storeReview';

const { t } = useTranslation();

// openStoreReview must run synchronously inside the click handler (user gesture).
function handleRate() {
  openStoreReview('card');
  closeCard('rate');
}
</script>

<template>
  <BottomPromptCard
    :open="isCardOpen"
    image-src="/brand/beanies_impact_bullet_transparent_192x192.png"
    :title="t('storeReview.cardTitle')"
    :body="t('storeReview.reason')"
    :primary-label="t('storeReview.rate')"
    :secondary-label="t('storeReview.notNow')"
    @primary="handleRate"
    @secondary="closeCard('not-now')"
    @close="closeCard('dismiss')"
  />
</template>
