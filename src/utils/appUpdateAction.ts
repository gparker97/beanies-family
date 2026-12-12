/**
 * The "Update beanies" recovery button, shared by `PodAccessBanner` and `JoinPodView`
 * (the `updateApp` recovery on `FILE_NEWER_VERSION`).
 *
 * Both callers invoke handlers as `void handler()` with no catch, so this NEVER rejects:
 * every failure is reported (`warning`, surface `app-update`) and shown as a generic toast.
 *
 * - Native: the store listing opens in the click's own tick (`openExternal` must run inside the
 *   user gesture, before any await). iOS cannot update inside the app, and the store is the one
 *   path that works on both platforms.
 * - Web: one `runUpdateCheck({ userRequested: true })`, the same entry point the poll uses, so
 *   the native/`dev` refusals, single-flight and quiet rules exist once.
 * - The proxy refused this build (stale-file protection R1, L1): the tap also lets ONE probe
 *   through the auth layer's refusal latch (`probeAppUpdateRefusal`), unless the page is
 *   reloading into a newer build. With nothing newer to load and the proxy still refusing, the
 *   toast says so and the banner keeps its message: "already up to date" would read as solved.
 */
import { showToast } from '@/composables/useToast';
import { probeAppUpdateRefusal, wasRefusedAsAppTooOld } from '@/services/google/googleAuth';
import { getPlatform, isNative } from '@/services/sync/capabilities';
import { storeUrlFor } from '@/services/appUpdate/storeUrl';
import { useTranslationStore } from '@/stores/translationStore';
import { reportError } from '@/utils/errorReporter';
import { openExternal } from '@/utils/openExternal';
import { runUpdateCheck } from '@/utils/webUpdate';

const SURFACE = 'app-update';

function toastGenericFailure(): void {
  // `warning`, not `error`: an error toast auto-reports a second time.
  showToast('warning', useTranslationStore().t('error.generic'));
}

export async function runAppUpdateAction(): Promise<void> {
  try {
    if (isNative()) {
      const url = storeUrlFor(getPlatform());
      if (!url) {
        reportError({
          surface: SURFACE,
          severity: 'warning',
          message: 'no store url for platform',
          context: { action: 'no-store-url' },
        });
        toastGenericFailure();
        return;
      }
      openExternal(url);
      // After the store opens (it must stay in the gesture's tick): the floor may have come down.
      if (wasRefusedAsAppTooOld()) void probeAppUpdateRefusal('tap');
      return;
    }

    const result = await runUpdateCheck({ trigger: 'visible', userRequested: true });
    if (result === 'reloading') return; // the page is going away
    const refused = wasRefusedAsAppTooOld();
    // Accepted: a token was acquired, so the banner re-derives and the queued save flushes.
    const accepted = refused && (await probeAppUpdateRefusal('tap'));
    switch (result) {
      case 'current':
        showToast(
          'info',
          useTranslationStore().t(
            refused && !accepted ? 'appUpdate.noNewerVersion' : 'appUpdate.alreadyCurrent'
          )
        );
        return;
      default:
        // 'unavailable' | 'deferred' | 'failed'
        reportError({
          surface: SURFACE,
          severity: 'warning',
          message: 'update action did not reload',
          context: { action: 'not-updated', detail: result },
        });
        // Saving resumed (the banner clears); a generic failure toast would contradict it.
        if (!accepted) toastGenericFailure();
    }
  } catch (e) {
    try {
      reportError({
        surface: SURFACE,
        severity: 'warning',
        message: 'update action failed',
        error: e,
      });
      toastGenericFailure();
    } catch (inner) {
      console.warn('[appUpdateAction] could not report failure:', inner);
    }
  }
}
