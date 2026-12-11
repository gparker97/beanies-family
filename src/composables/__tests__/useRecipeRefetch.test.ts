/**
 * The re-fetch shell.
 *
 * Almost nothing here is new code — the ladder, the guards, the failure toasts and the
 * telemetry all come from `useRecipeCapture`. What IS new, and what this file pins, is the
 * ORDER of the three gates and the apply's return-value check:
 *
 *   peek (refuse cheaply, before asking for anything) → consent → consume (so a declined
 *   consent never burns the slot) → fetch.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useRecipeRefetch } from '../useRecipeRefetch';
import { peekAttempt, consumeAttempt, __resetAttemptBudgetForTests } from '@/utils/attemptBudget';
import { showToast } from '@/composables/useToast';
import { logEvent } from '@/services/telemetry/logEvent';
import type { Recipe } from '@/types/models';
import type { RecipePrefill } from '@/utils/recipeExtractionToRecipe';

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
// Both shapes: this composable imports `showToast` directly, and the shared ingest spine —
// reached through the `refuseIfBusy` fence above the budget consume — calls `useToast()`.
vi.mock('@/composables/useToast', () => {
  const showToast = vi.fn();
  return { showToast, useToast: () => ({ showToast }) };
});
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));

const requestConsent = vi.fn();
vi.mock('@/composables/useDocumentConsent', () => ({
  useDocumentConsent: () => ({ requestConsent }),
}));

// A plain object with a getter, not `computed` — a computed over a module-scope `let` has
// no reactive dependency, so it caches the first read and never sees the flip.
let online = true;
vi.mock('@/composables/useOnline', () => ({
  useOnline: () => ({
    isOnline: {
      get value() {
        return online;
      },
    },
  }),
}));

const processUrl = vi.fn();
const attachAfterSave = vi.fn();
let onReady: ((r: { prefill: RecipePrefill }) => void) | null = null;
vi.mock('@/composables/useRecipeCapture', async () => {
  const { ref } = await import('vue');
  return {
    // Refetch runs its pre-flight refusals against the capture surface's own label, above the
    // budget consume — so the mock has to carry it too.
    CAPTURE_ENV: { surface: 'recipe-extract', origin: 'in-app' },
    useRecipeCapture: (opts: { onRecipeReady: (r: { prefill: RecipePrefill }) => void }) => {
      onReady = opts.onRecipeReady;
      return { processUrl, attachAfterSave, isProcessing: ref(false) };
    },
  };
});

/**
 * The family a managed read is billed to. Resolved in `start` ABOVE the budget consume, for
 * the same reason every other pre-flight refusal is: a read nobody can attribute is refused,
 * and refusing on the far side of the consume burns the recipe's one slot for nothing.
 */
let billableFamily: string | null = 'fam-1';
vi.mock('@/composables/useMagicBeanScope', () => ({
  resolveBillableFamilyId: () => billableFamily,
}));

const updateRecipe = vi.fn();
vi.mock('@/stores/recipesStore', () => ({ useRecipesStore: () => ({ updateRecipe }) }));

// The read pre-flight (#95 WP3) is NOT run by a refetch: it is a link read, and a page that
// declares its recipe is answered with no model call. Mocked to say "no beans left" only so a
// change that adds it back fails here, by refusing a read that would have cost nothing.
const preflight = vi.fn(async (_request: unknown) => false);
vi.mock('@/composables/useReadPreflight', () => ({
  useReadPreflight: () => ({ preflight: (r: unknown) => preflight(r) }),
}));

function recipe(over: Partial<Recipe> = {}): Recipe {
  return {
    id: 'r-1',
    name: 'Lemon Drizzle Cake',
    prepTime: '20 mins',
    ingredients: ['225g butter'],
    steps: ['Heat the oven.'],
    sourceUrl: 'https://example.com/cake',
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...over,
  };
}

function prefill(fields: Partial<RecipePrefill['fields']> = {}): RecipePrefill {
  return {
    fields: {
      name: 'Lemon Drizzle Cake',
      ingredients: ['225g butter'],
      steps: ['Heat the oven.'],
      ...fields,
    },
    inferredIngredients: [],
    inferredSteps: [],
    inferredTimes: [],
    taxonomyRejected: [],
    servingsUnparsed: false,
    dishImage: null,
    confidence: { name: 1, ingredients: 1, steps: 1 },
  };
}

const GRANT = { __consent: true } as never;

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  __resetAttemptBudgetForTests();
  onReady = null;
  requestConsent.mockResolvedValue(GRANT);
  online = true;
  billableFamily = 'fam-1';
  updateRecipe.mockResolvedValue({ id: 'r-1' });
});

describe('the three gates, in order', () => {
  it('asks for consent, burns a slot, then fetches', async () => {
    const r = useRecipeRefetch();
    await r.start(recipe());
    expect(requestConsent).toHaveBeenCalledOnce();
    expect(processUrl).toHaveBeenCalledWith('https://example.com/cake', GRANT);
  });

  it('does NOT burn a slot when the user declines consent', async () => {
    requestConsent.mockResolvedValue(null);
    const r = useRecipeRefetch();
    await r.start(recipe());
    expect(processUrl).not.toHaveBeenCalled();
    // The slot is still there: a decline must not cost the user their one read.
    expect(peekAttempt('recipe-refetch:r-1', { max: 1, windowMs: 600_000 }).ok).toBe(true);
  });

  it('refuses cheaply when the cooldown is live — before asking for consent', async () => {
    consumeAttempt('recipe-refetch:r-1', { max: 1, windowMs: 600_000 });
    const r = useRecipeRefetch();
    await r.start(recipe());
    expect(requestConsent).not.toHaveBeenCalled();
    expect(processUrl).not.toHaveBeenCalled();
    // The refusal always names when it lifts, so it is actionable.
    expect(showToast).toHaveBeenCalledWith('info', expect.stringContaining('recipes.refetch'));
  });

  it('does NOT burn the cooldown when offline', async () => {
    // `processUrl` toasts and returns without a network call when offline, so a consume
    // above it charges ten minutes for a read that never left the device. Every pre-flight
    // refusal has to sit ABOVE the consume.
    online = false;
    const r = useRecipeRefetch();
    await r.start(recipe());
    expect(processUrl).not.toHaveBeenCalled();
    expect(requestConsent).not.toHaveBeenCalled();
    expect(peekAttempt('recipe-refetch:r-1', { max: 1, windowMs: 600_000 }).ok).toBe(true);

    // Back online, the read is still available.
    online = true;
    await r.start(recipe());
    expect(processUrl).toHaveBeenCalledOnce();
  });

  it('does NOT burn the cooldown when there is no family to bill', async () => {
    // Same rule as offline: the read is refused before it starts, so it must not cost the
    // recipe its one slot for the next ten minutes.
    billableFamily = null;
    const r = useRecipeRefetch();
    await r.start(recipe());
    expect(processUrl).not.toHaveBeenCalled();
    expect(requestConsent).not.toHaveBeenCalled();
    expect(peekAttempt('recipe-refetch:r-1', { max: 1, windowMs: 600_000 }).ok).toBe(true);
  });

  it('is never pre-flighted: a family with no beans left can still refetch a page that reads free (#95 WP3)', async () => {
    const r = useRecipeRefetch();
    await r.start(recipe());
    // Whether the page needs the model is only known inside `processUrl`; a link that does meets
    // the proxy's 402 there, reported once by the shared mapping.
    expect(preflight).not.toHaveBeenCalled();
    expect(requestConsent).toHaveBeenCalledOnce();
    expect(processUrl).toHaveBeenCalledWith('https://example.com/cake', GRANT);
  });

  it('does nothing at all for a recipe with no source', async () => {
    const r = useRecipeRefetch();
    await r.start(recipe({ sourceUrl: undefined }));
    expect(requestConsent).not.toHaveBeenCalled();
    expect(processUrl).not.toHaveBeenCalled();
  });

  it('is per-recipe — a cooldown on one does not block another', async () => {
    consumeAttempt('recipe-refetch:r-1', { max: 1, windowMs: 600_000 });
    const r = useRecipeRefetch();
    await r.start(recipe({ id: 'r-2' }));
    expect(processUrl).toHaveBeenCalledOnce();
  });
});

describe('what happens when the read comes back', () => {
  async function fetchThen(p: RecipePrefill, current = recipe()) {
    const r = useRecipeRefetch();
    await r.start(current);
    onReady?.({ prefill: p });
    return r;
  }

  it('toasts and stays closed when nothing changed', async () => {
    const r = await fetchThen(prefill());
    expect(r.isOpen.value).toBe(false);
    expect(showToast).toHaveBeenCalledWith('info', 'recipes.refetch.noChange');
    // "worked, nothing new" is its own event — the failure rate depends on the distinction.
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({ context: expect.objectContaining({ action: 'refetch_nochange' }) })
    );
  });

  it('opens with the diff when something changed', async () => {
    const r = await fetchThen(prefill({ prepTime: '25 mins' }));
    expect(r.isOpen.value).toBe(true);
    expect(r.diff.value?.rows).toEqual([{ field: 'prepTime', mine: '20 mins', theirs: '25 mins' }]);
  });
});

describe('taking the changes', () => {
  async function open() {
    const r = useRecipeRefetch();
    await r.start(recipe());
    onReady?.({ prefill: prefill({ prepTime: '25 mins' }) });
    return r;
  }

  it('writes the minimal patch and closes', async () => {
    const r = await open();
    await r.take();
    expect(updateRecipe).toHaveBeenCalledWith('r-1', { prepTime: '25 mins' });
    expect(r.isOpen.value).toBe(false);
  });

  it('STAYS OPEN when the write fails, and does not double-report it', async () => {
    // `updateRecipe` never throws — it runs inside wrapAsync, which already toasted and
    // reported. The return value is the only signal, and a reportError here would be a
    // second Slack page for one failure.
    updateRecipe.mockResolvedValue(null);
    const r = await open();
    await r.take();
    expect(r.isOpen.value).toBe(true);
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'warn',
        context: expect.objectContaining({ action: 'apply_failed' }),
      })
    );
  });

  it('does not attach a photo the diff did not offer', async () => {
    const r = await open();
    await r.take();
    expect(attachAfterSave).not.toHaveBeenCalled();
  });

  it('dismiss drops the diff so a stale one cannot be applied later', async () => {
    const r = await open();
    r.dismiss();
    expect(r.diff.value).toBeNull();
    await r.take();
    expect(updateRecipe).not.toHaveBeenCalled();
  });
});
