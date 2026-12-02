/**
 * The behaviour behind a pod-blocker banner: is it showing, has it been
 * dismissed, and the one exit that adopts the family file.
 *
 * What is shared is behaviour, not markup. `LineageBanner` and
 * `LocalDocUnreadableBanner` stay separate components (one thin `ErrorBanner`
 * wrapper per condition); what they share is the busy-guard, the adopt, the
 * toasts and the latch from `useBlockerLatch`. How the person consented to the
 * adopt is the one thing that differs, so it is a required option and a banner
 * cannot ship a one-tap destructive action by omission.
 */
import { type ComputedRef, type Ref } from 'vue';
import { useTranslation } from '@/composables/useTranslation';
import { confirm } from '@/composables/useConfirm';
import { showToast } from '@/composables/useToast';
import { useBlockerLatch } from '@/composables/useBlockerLatch';
import { reportError } from '@/utils/errorReporter';
import { useSyncStore, type BackgroundSyncErrorKind } from '@/stores/syncStore';
import type { UIStringKey } from '@/services/translation/uiStrings';

export interface BlockerBanner {
  /** The pod is latched on THIS banner's kind. */
  blocked: ComputedRef<boolean>;
  /** Dismissed for this block only — a NEW block speaks again. */
  dismissed: Ref<boolean>;
  /** An adopt is in flight, including a confirmation dialog's lifetime. */
  busy: Ref<boolean>;
  useTheFamilyFile: () => Promise<void>;
}

/**
 * How the person agreed to lose what this device holds.
 *  - `confirm`: a danger dialog first (the loss is unknown, so it must be asked).
 *  - `banner-message`: the banner's own message already names the loss and the
 *    button is the decision, so there is no second screen.
 */
export type BlockerConsent =
  { by: 'confirm'; titleKey: UIStringKey; messageKey: UIStringKey } | { by: 'banner-message' };

export function useBlockerBanner(opts: {
  kind: NonNullable<BackgroundSyncErrorKind>;
  consent: BlockerConsent;
}): BlockerBanner {
  const { t } = useTranslation();
  const syncStore = useSyncStore();

  const { blocked, dismissed, busy } = useBlockerLatch(opts.kind);

  /**
   * Adopt the family file over this device's document.
   *
   * ⚠️ IT WORKS ONLY BECAUSE THE REFUSAL SKIPS `chosenByUser`. This re-enters the
   * same load path that raised the block, with `userChoseThisFile: true`. Without
   * that skip in `replaceDocWithCacheRecovery`, the one button offered to resolve
   * the block would re-raise it, forever. Same policy as `user-file` everywhere
   * else: a human shown what is let go, who acts on it, is never blocked.
   */
  async function useTheFamilyFile(): Promise<void> {
    // ⚠️ CLAIM `busy` BEFORE ANY AWAIT. Claimed later, a confirm dialog's whole
    // lifetime is unguarded and two clicks open two dialogs; with no dialog, two
    // clicks would run two adopts.
    if (busy.value) return;
    busy.value = true;
    try {
      if (opts.consent.by === 'confirm') {
        const ok = await confirm({
          title: opts.consent.titleKey,
          message: opts.consent.messageKey,
          confirmLabel: 'podLineage.useFileCta',
          variant: 'danger',
        });
        if (!ok) return;
      }
      // The store reports its own failure to the firehose; the toast is what the
      // person in front of the screen needs, because the banner has already gone.
      const adopted = await syncStore.useRemoteFileOverLocalDocument();
      showToast(
        adopted ? 'success' : 'error',
        t(adopted ? 'podLineage.useFileDone' : 'podLineage.useFileFailed')
      );
    } catch (error) {
      // `useRemoteFileOverLocalDocument` catches its own load failures and
      // returns false, so this is reached only by something outside its `try`
      // (the opening log, cancelling the pending save) or by the confirm or
      // toast. With no confirm on the lineage banner this is the only guard on a
      // one-tap action, so it is reported before the person is told.
      reportError({
        surface: 'pod-lineage',
        severity: 'error',
        message: 'the family file adopt threw before it could report',
        error,
        context: { action: 'user-file-recovery-threw' },
      });
      showToast('error', t('podLineage.useFileFailed'));
    } finally {
      busy.value = false;
    }
  }

  return { blocked, dismissed, busy, useTheFamilyFile };
}
