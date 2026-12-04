// The one open path to "rate beanies.family" (plan 2026-12-04, store reviews), mirroring
// `discord.ts`. The Settings row, the feedback thank-you link and the Android review card all
// call `openStoreReview` and nothing else.
//
// Destinations: iOS opens the App Store write-review screen, Android the Play listing (Play has
// no write-review deep link), web the marketing site's `/review` chooser. Native destinations
// come from `@beanies/brand/nav` (`STORE_REVIEW_URL`), shared with the marketing site.
//
// ⚠️ NO REVIEW GATING. Every caller shows this to everyone, whatever their feedback score.

import { STORE_REVIEW_URL } from '@beanies/brand/nav';
import { getPlatform } from '@/services/sync/capabilities';
import { logEvent } from '@/services/telemetry/logEvent';
import { showToast } from '@/composables/useToast';
import { useTranslationStore } from '@/stores/translationStore';
import { reportError } from '@/utils/errorReporter';
import { MARKETING_URL } from '@/utils/marketing';
import { openExternal } from '@/utils/openExternal';
import { loadStoreReviewState, saveStoreReviewState } from '@/utils/storeReviewState';

/** Where a review open was triggered from (the `kind` on the `open` event). */
export type StoreReviewSurface = 'settings' | 'feedback' | 'card';

/**
 * The review destination for `platform`. Web gets `${MARKETING_URL}/review` with no utm: the
 * `open` event already counts per surface, and a tag would become this browser's 30-day
 * first-touch attribution on the marketing site.
 */
export function storeReviewUrl(platform: ReturnType<typeof getPlatform>): string {
  return platform === 'web' ? `${MARKETING_URL}/review` : STORE_REVIEW_URL[platform];
}

/**
 * Open the review destination and record which surface drove it.
 *
 * Order is load-bearing: `openExternal` MUST run synchronously inside the originating user
 * gesture (its own doc), so we navigate FIRST, then stamp and log.
 *
 * On native a successful open also stamps this device's `lastAskedAt` (best effort; a failed
 * write is already reported once by `storeReviewState` and never blocks the open), so someone
 * who just rated from Settings or the thank-you link is not asked by the card or sheet days
 * later: the 60-day cooldown and the 7-day feedback gap run from that tap.
 */
export function openStoreReview(surface: StoreReviewSurface): void {
  const os = getPlatform();
  let opened = false;
  try {
    openExternal(storeReviewUrl(os));
    opened = true;
  } catch (err) {
    reportError({
      surface: 'store-review',
      severity: 'warning',
      message: 'review link open failed',
      error: err,
      context: { action: 'open-failed', kind: surface, os },
    });
    showToast('warning', useTranslationStore().t('error.generic'));
  }
  if (opened && os !== 'web') {
    saveStoreReviewState({ ...loadStoreReviewState(), lastAskedAt: new Date().toISOString() });
  }
  logEvent({
    level: 'info',
    surface: 'store-review',
    message: 'review link opened',
    context: { action: 'open', kind: surface, os, ...(opened ? {} : { detail: 'failed' }) },
  });
}
