/**
 * Ask beanies to read a recipe's source again (#93).
 *
 * THE GOVERNING IDEA: **a re-fetch is a capture with a different ending.** Every line of the
 * ladder — the JSON-LD rung, the page-text rung, the video rungs, the offline guard, the
 * in-flight guard, the four-way `assertNever` resolver switch, the per-rung telemetry, every
 * `ExtractionErrorCode` toast, the `catch`/`finally` — already exists in `useRecipeCapture`
 * and is reused verbatim. The genuinely new code here is the budget check, the diff, and the
 * modal it opens. **No failure mapping is written for this feature**, because every failure
 * is already mapped.
 *
 * What this second `useRecipeCapture` instance inherits, written down so nobody re-derives
 * it: `processUrl` passes `sourceFile: null` on every rung, so this instance's
 * `pendingSource`/`pendingCompressed` are null by construction and its `attachAfterSave` is
 * dish-only. `isProcessing` and `discardPendingSource` are instance-local, so this instance's
 * in-flight guard and the form modal's cannot interfere.
 */
import { ref } from 'vue';
import { CAPTURE_ENV, useRecipeCapture } from './useRecipeCapture';
import { useDocumentConsent } from './useDocumentConsent';
import { useTranslation } from './useTranslation';
import { useOnline } from './useOnline';
import { showToast } from './useToast';
import { useRecipesStore } from '@/stores/recipesStore';
import { logEvent } from '@/services/telemetry/logEvent';
import { peekAttempt, consumeAttempt, type BudgetPolicy } from '@/utils/attemptBudget';
import { refuseIfBusy } from './useSharedDocumentIngest';
import { resolveBillableFamilyId } from './useMagicBeanScope';
import { diffRecipe, type RecipeDiff } from '@/utils/recipeDiff';
import { fillTemplate } from '@/utils/fillTemplate';
import type { RecipePrefill } from '@/utils/recipeExtractionToRecipe';
import type { Recipe } from '@/types/models';

const SURFACE = 'recipe-refetch';

/**
 * One read per recipe per ten minutes.
 *
 * ⚠️ A per-recipe COOLDOWN, not a cost bound, and it must not be described as one. Keyed by
 * recipe id, a family with fifty recipes can still fire fifty reads — which is fine and
 * deliberate: the requirement is that pressing the button repeatedly is not free. The real
 * cost bound is the server's per-family limiter.
 *
 * It lives here rather than beside `SHARE_TEXT_BUDGET` in `services/share/types.ts`, whose
 * header scopes that file to "the one shape every share-target platform implements (#64)". A
 * recipe cooldown there would be cohesion rot for the sake of putting two constants side by
 * side. A cooldown IS a budget of one.
 */
const REFETCH_BUDGET: BudgetPolicy = { max: 1, windowMs: 10 * 60_000 };

/** Embeds a recipe id, so — like `shareTextBudgetKey`'s family id — it is NEVER logged. */
function refetchBudgetKey(recipeId: string): string {
  return `recipe-refetch:${recipeId}`;
}

export function useRecipeRefetch() {
  const { t } = useTranslation();
  const { requestConsent } = useDocumentConsent();
  const { isOnline } = useOnline();
  const recipesStore = useRecipesStore();

  const diff = ref<RecipeDiff | null>(null);
  const isOpen = ref(false);
  /** Held between the fetch and the apply, so a taken photo can go through the real attach. */
  const pendingPrefill = ref<RecipePrefill | null>(null);
  const target = ref<Recipe | null>(null);

  const capture = useRecipeCapture({
    onRecipeReady: ({ prefill }) => {
      const recipe = target.value;
      if (!recipe) return;

      const result = diffRecipe(recipe, prefill);
      if (!result.changed) {
        // "Worked, nothing new" is a different outcome from "did not work", and the failure
        // rate is only meaningful if the two are told apart.
        logEvent({
          level: 'info',
          surface: SURFACE,
          message: 'refetch found no changes',
          context: { action: 'refetch_nochange' },
        });
        showToast('info', t('recipes.refetch.noChange'));
        return;
      }

      pendingPrefill.value = prefill;
      diff.value = result;
      isOpen.value = true;
      logEvent({
        level: 'info',
        surface: SURFACE,
        message: 'refetch produced a diff',
        context: {
          action: 'refetch_completed',
          count: result.rows.length,
          detail: result.photo ? 'with_photo' : 'no_photo',
        },
      });
    },
  });

  /**
   * ONE refusal path for both the peek and the consume, so the two can never drift into
   * saying different things — and so a refusal always names when it lifts.
   */
  function refuse(resetsAt: number): void {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'refetch refused by the local budget',
      // Same vocabulary as the share budget, so the two are one CloudWatch query.
      context: { action: 'refused', detail: 'quota' },
    });
    showToast(
      'info',
      fillTemplate(t('recipes.refetch.cooldown'), {
        resetsAt: new Date(resetsAt).toLocaleTimeString(undefined, {
          hour: 'numeric',
          minute: '2-digit',
        }),
      })
    );
  }

  /**
   * Read the source again.
   *
   * Order matters and is the whole of the logic here:
   *   1. offline — `processUrl` returns without a network call when offline, so consuming
   *      first would spend a ten-minute lockout on a press that never left the device;
   *   2. peek — refuse cheaply, before asking the user for anything;
   *   3. consent (ADR-030) — a decline is a silent no-op by design;
   *   4. consume — immediately before the call, so nothing above it can burn the slot;
   *   5. hand off to the existing ladder.
   *
   * Every pre-flight refusal sits ABOVE the consume. That is the single rule here, and both
   * bugs this ordering has had were the same shape: a gate that refuses on the far side of
   * the consume charges the user for a read that never happened.
   */
  async function start(recipe: Recipe): Promise<void> {
    if (!recipe.sourceUrl) return;

    // `processUrl` toasts and returns when offline (useRecipeCapture), so it would look
    // exactly like a completed read to the budget.
    if (!isOnline.value) {
      showToast('info', t('ai.offline.title'), t('ai.offline.message'));
      return;
    }

    // Mutual exclusion with the magic-beans spine, in the direction that matters: a refetch
    // will not start on top of a capture. `isProcessing` inside `useRecipeCapture` still
    // guards refetch against itself.
    //
    // ⚠️ HERE, not inside `processUrl`. Both of these refuse, and a refusal on the far side of
    // the consume below burns the recipe's single 10-minute slot on a read that never happened
    // — the rule this whole function is written around, and the shape of both bugs it has had.
    if (refuseIfBusy(CAPTURE_ENV)) return;

    // The family a managed read is billed to. Refetch bypasses the spine entirely, so its own
    // family fence is explicit — and, like the busy check, above the consume.
    if (!resolveBillableFamilyId(CAPTURE_ENV)) return;

    const key = refetchBudgetKey(recipe.id);
    const peeked = peekAttempt(key, REFETCH_BUDGET);
    if (!peeked.ok) {
      refuse(peeked.resetsAt);
      return;
    }

    // ⚠️ NO read pre-flight (#95 WP3), on purpose: a refetch is a LINK read, exempt for the
    // reason the share path's links are (`preflightsAsRead`). A page that declares its recipe
    // (JSON-LD) or a title-only video is answered with no model call, and whether this link is
    // one is only known once it resolves, inside `processUrl`. A pre-flight here refused those
    // free reads to a family with no beans left. A link that does need the model meets the
    // proxy's 402, which `processUrl` reports as the one "Out of Magic Beans" prompt.

    // ADR-030: `processUrl` requires a branded `ConsentGrant`, so skipping this gate is a
    // compile error rather than a review question. Stated anyway, because a new mount point
    // inheriting a capture WITHOUT its gate has happened before (RecipeFormModal.vue:286).
    const grant = await requestConsent();
    if (!grant) return;

    // Busy AGAIN, after the prompt. `requestConsent` waits on the user — up to 60s behind a
    // queued prompt — and a capture can start in that window. The check above the consume is
    // what stops a refusal burning the slot; this one is what actually delivers the mutual
    // exclusion, and it still sits before the consume so a refusal here costs nothing either.
    // `processUrl` deliberately has no check of its own, so both of these have to be here.
    if (refuseIfBusy(CAPTURE_ENV)) return;

    const allowed = consumeAttempt(key, REFETCH_BUDGET);
    if (!allowed.ok) {
      refuse(allowed.resetsAt);
      return;
    }

    target.value = recipe;
    await capture.processUrl(recipe.sourceUrl, grant);
  }

  /**
   * Take the changes.
   *
   * ⚠️ `updateRecipe` NEVER THROWS. It runs inside `wrapAsync`, which catches, toasts with
   * the error attached (which IS the Slack path) and returns `undefined`, so the store
   * returns `null`. A `try/catch` here would catch nothing and a second toast would
   * double-report one failure. Check the RETURN VALUE, exactly as `RecipeFormModal.handleSave`
   * does — and log rather than `reportError`, for the same reason.
   */
  async function take(): Promise<void> {
    const recipe = target.value;
    const current = diff.value;
    const prefill = pendingPrefill.value;
    if (!recipe || !current) return;

    if (current.rows.length) {
      const updated = await recipesStore.updateRecipe(recipe.id, current.patch);
      if (!updated) {
        logEvent({
          level: 'warn',
          surface: SURFACE,
          message: 'refetch changes could not be saved',
          context: { action: 'apply_failed' },
        });
        // The store already toasted and reported. Stay open so the user can retry.
        return;
      }
    }

    // The existing attach path: appends via `usePhotos`, honours the four-photo cap and the
    // cloud check, runs the candidate ladder, logs `image_resolved`/`image_none`. The
    // argument is passed, never re-read from a ref — see `attachAfterSave`'s own warning.
    if (current.photo && prefill?.dishImage) {
      // Unawaited on purpose — the attach is slow and the modal should close now. But NOT
      // bare `void`: `attachAfterSave`'s dish branch has no `catch` of its own, and this
      // modal is dismissed in the same tick, so a throw would become an unhandled rejection
      // with nothing on screen to show it. Warn-not-rollback: the taken text is saved
      // either way, and a missing photo is not worth undoing it.
      capture.attachAfterSave(recipe.id, prefill.dishImage).catch((e: unknown) => {
        logEvent({
          level: 'warn',
          surface: SURFACE,
          message: 'refetch photo could not be attached',
          context: { action: 'apply_failed', detail: 'photo' },
        });
        console.warn('[recipe-refetch] dish photo attach failed after a taken re-fetch', e);
      });
    }

    logEvent({
      level: 'info',
      surface: SURFACE,
      message: 'refetch changes taken',
      // The acceptance rate is the measure of whether the diff is any good.
      context: { action: 'refetch_applied', count: current.rows.length },
    });
    dismiss();
  }

  function dismiss(): void {
    isOpen.value = false;
    diff.value = null;
    pendingPrefill.value = null;
    target.value = null;
  }

  // Deliberately NOT re-exported: `processFile`, `deliverRecipe`, `discardPendingSource`. A
  // composable that leaks its dependency's whole API is a second public door onto the
  // capture ladder.
  return { start, isProcessing: capture.isProcessing, diff, isOpen, take, dismiss };
}
