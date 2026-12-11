/**
 * The allowance-refusal contract (#95 WP3): EVERY entry point that can meet a 402 (the
 * magic-beans allowance is spent) behaves the same way, in one table:
 *
 *   - ONE prompt: the shared mapping is handed `allowance_exceeded` exactly once (it shows the
 *     "Out of Magic Beans" toast; that it is one toast and one `quota_prompt_shown` is pinned in
 *     `useExtractionErrorToast.test.ts`);
 *   - ZERO further requests: nothing is read after the refusal (a statement stops at the page
 *     that was refused);
 *   - NOTHING persisted beyond the pages already read: no review opens for a refused read, and a
 *     statement stopped part way carries only the pages that were read;
 *   - ONE event: the spine's `failed` line with `error_code: allowance_exceeded`.
 *
 * The provider boundary is the seam (`documentExtractionService` answers the 402 exactly as the
 * service does: `{ success: false, errorCode: 'allowance_exceeded' }`); the statement reader is
 * the REAL one, so "stops at the refused page" is the shipped loop, not a mock's.
 *
 * A recipe refetch is a row too: it is a link read, never pre-flighted (a page that declares its
 * recipe reads free), so the 402 is its only gate. A statement's "read it anyway" hands the same
 * code to the same mapping from its own file; the pre-flight's matrix is `useReadPreflight.test.ts`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const showToast = vi.fn();
vi.mock('@/composables/useToast', () => ({
  useToast: () => ({ showToast }),
  // The refetch imports it by name; lazy, because this factory is hoisted above the const.
  showToast: (...a: unknown[]) => showToast(...a),
}));
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
const logEvent = vi.fn();
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: (e: unknown) => logEvent(e) }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
const reportExtractionFailure = vi.fn();
vi.mock('@/composables/useExtractionErrorToast', () => ({
  useExtractionErrorToast: () => ({ reportExtractionFailure }),
}));
vi.mock('@/composables/useReadPreflight', () => ({
  useReadPreflight: () => ({
    preflight: async () => true,
    preflightStatement: async () => ({ ok: true }),
  }),
}));
vi.mock('@/services/ai/documentId', () => ({ documentId: async () => 'd'.repeat(64) }));
vi.mock('@/composables/useOnline', () => ({ useOnline: () => ({ isOnline: { value: true } }) }));
vi.mock('@/composables/useAiCapability', () => ({
  useAiCapability: () => ({
    tier: { value: 'managed' },
    byokConfig: { value: null },
    isConfigured: { value: true },
    extractOptions: (a: { grant: unknown; familyId: string; doc?: { id: string } }) => ({
      tier: 'managed',
      todayIso: '2026-12-11',
      grant: a.grant,
      familyId: a.familyId,
      ...(a.doc ? { doc: a.doc } : {}),
    }),
  }),
}));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({ isInitialized: true, isAuthenticated: true }),
}));
vi.mock('@/stores/familyStore', () => ({
  useFamilyStore: () => ({ currentMember: { id: 'm1' }, members: [{ name: 'Test Parent' }] }),
}));
vi.mock('@/stores/familyContextStore', () => ({
  useFamilyContextStore: () => ({ activeFamilyId: 'fam-1' }),
}));
vi.mock('@/stores/transactionsStore', () => ({
  useTransactionsStore: () => ({ transactions: [] }),
}));
vi.mock('@/utils/prefersReducedMotion', () => ({ prefersReducedMotion: () => true }));
const { DEFERRED } = vi.hoisted(() => ({ DEFERRED: { deferred: true } }));
vi.mock('@/composables/useDocumentConsent', () => ({
  requestConsent: async () => ({}),
  useDocumentConsent: () => ({ requestConsent: async () => ({}) }),
  isDeferredStatementConsent: (c: unknown) => c === DEFERRED,
  consentOpen: { value: false },
}));
const dispatchSharePayload = vi.fn();
vi.mock('@/composables/useMagicReader', () => ({
  dispatchSharePayload: (p: unknown) => dispatchSharePayload(p),
  clearPendingMagic: vi.fn(),
  isReaderEnabled: () => true,
  readerForShareKind: (k: string) =>
    ({ event: 'photo', travel: 'document', recipe: 'recipe', transactions: 'statement' })[k],
}));
vi.mock('@/services/ai/recipeSourceResolver', () => ({ resolveRecipeSource: vi.fn() }));
// The recipe refetch row: its stores and photo seams, none of which a refused read reaches.
const updateRecipe = vi.fn();
vi.mock('@/stores/recipesStore', () => ({ useRecipesStore: () => ({ updateRecipe }) }));
vi.mock('@/composables/usePhotos', () => ({ usePhotos: () => ({}) }));
vi.mock('@/composables/useRecipePhotoPending', () => ({
  useRecipePhotoPending: () => ({ markPending: vi.fn(), clearPending: vi.fn() }),
}));

/** Every AI call, in order; each answers from `answers` (a 402 unless a row says otherwise). */
const calls: string[] = [];
let answers: Array<{ success: boolean; errorCode?: string; data?: unknown }> = [];
const REFUSED = { success: false, errorCode: 'allowance_exceeded', error: 'HTTP 402' };
const next = (what: string) => {
  calls.push(what);
  return Promise.resolve(answers.shift() ?? REFUSED);
};
vi.mock('@/services/ai/documentExtractionService', () => ({
  extractShareFromDocuments: () => next('share-documents'),
  extractShareFromText: () => next('share-text'),
  extractShareFromPreparedSource: () => next('share-prepared'),
  extractStatementFromSource: () => next('statement-page'),
  extractRecipeFromText: () => next('recipe-text'),
}));
const prepareStatementUnits = vi.fn();
vi.mock('@/services/ai/statementExtraction', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/ai/statementExtraction')>()),
  prepareStatementUnits: (i: unknown) => prepareStatementUnits(i),
}));

import { ingestInAppSource, ingestSharedContent } from '@/composables/useSharedDocumentIngest';
import { useRecipeRefetch } from '@/composables/useRecipeRefetch';
import { resolveRecipeSource } from '@/services/ai/recipeSourceResolver';
import { __resetAttemptBudgetForTests } from '@/utils/attemptBudget';
import type { Recipe } from '@/types/models';

const meta = { platform: 'android' as const, coldStart: false };
const img = () => new File(['x'], 'a.jpg', { type: 'image/jpeg' });
const pdf = () => new File(['%PDF-1.4'], 'statement.pdf', { type: 'application/pdf' });
const PROSE = 'Sports day is on Tuesday the 4th at 9am, please meet at the school gate.';
const pageLines = (n: number) => ({
  success: true,
  data: {
    isStatement: true,
    account: { last4: '0042' },
    period: {},
    balances: {},
    lines: [
      {
        date: '2026-08-0' + n,
        description: `SHOP ${n}`,
        amount: 1,
        direction: 'out',
        kind: 'purchase',
      },
    ],
    confidence: 0.9,
  },
});

interface Row {
  name: string;
  run: () => Promise<void>;
  /** Answers before the refusal (a statement's pages that were read). */
  before?: Array<{ success: boolean; data?: unknown }>;
  /** AI calls made in all, the refused one included. */
  calls: number;
  /** Lines that reach review (0: nothing opens). */
  persistedLines: number;
}

const THREE_PAGES = {
  units: [1, 2, 3].map((page) => ({
    source: { kind: 'images', imageDataUrls: [`p${page}`] },
    page,
  })),
  droppedPages: [],
  unitsBeyondCap: 0,
  pageCount: 3,
  textUnits: 0,
  source: 'pdf',
};

const RECIPE = {
  id: 'r-1',
  name: 'Lemon Drizzle Cake',
  ingredients: ['225g butter'],
  steps: ['Heat the oven.'],
  sourceUrl: 'https://example.com/cake',
  createdAt: '2026-08-01T00:00:00.000Z',
  updatedAt: '2026-08-01T00:00:00.000Z',
} as unknown as Recipe;

const ROWS: Row[] = [
  {
    name: 'a shared document',
    run: () => ingestSharedContent({ files: [img()] }, meta),
    calls: 1,
    persistedLines: 0,
  },
  {
    name: 'shared text',
    run: () => ingestSharedContent({ files: [], text: PROSE }, meta),
    calls: 1,
    persistedLines: 0,
  },
  {
    name: 'an in-app photo',
    run: () => ingestInAppSource({ kind: 'file', file: img() }, {} as never),
    calls: 1,
    persistedLines: 0,
  },
  {
    name: 'in-app pasted text',
    run: () => ingestInAppSource({ kind: 'paste', text: PROSE }, {} as never),
    calls: 1,
    persistedLines: 0,
  },
  {
    name: 'a statement refused on its first page',
    run: () =>
      ingestInAppSource({ kind: 'file', file: pdf(), hint: 'transactions' }, DEFERRED as never),
    calls: 1,
    persistedLines: 0,
  },
  {
    name: 'a statement refused part way (page 2 of 3)',
    run: () =>
      ingestInAppSource({ kind: 'file', file: pdf(), hint: 'transactions' }, DEFERRED as never),
    before: [pageLines(1)],
    calls: 2,
    persistedLines: 1,
  },
  {
    name: 'a recipe refetch of a page that needs the model',
    run: async () => {
      vi.mocked(resolveRecipeSource).mockResolvedValueOnce({
        kind: 'text',
        text: 'Lemon drizzle cake. 225g butter. Heat the oven.',
        path: 'page_text',
        sourceUrl: RECIPE.sourceUrl,
        imageUrl: '',
      } as never);
      const refetch = useRecipeRefetch();
      await refetch.start(RECIPE);
      // Nothing to take: no changes are offered and nothing is saved.
      expect(refetch.isOpen.value).toBe(false);
      expect(updateRecipe).not.toHaveBeenCalled();
    },
    calls: 1,
    persistedLines: 0,
  },
];

describe('a 402 at every entry point (#95 WP3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetAttemptBudgetForTests();
    calls.length = 0;
    prepareStatementUnits.mockResolvedValue(THREE_PAGES);
  });

  it.each(ROWS)(
    '$name: one prompt, no further request, nothing beyond what was read, one event',
    async (row) => {
      answers = [...(row.before ?? [])];
      await row.run();

      // One prompt, through the shared mapping, and no other toast.
      expect(reportExtractionFailure).toHaveBeenCalledTimes(1);
      expect(reportExtractionFailure.mock.calls[0]![0]).toBe('allowance_exceeded');
      expect(showToast).not.toHaveBeenCalled();

      // No request after the refusal.
      expect(calls).toHaveLength(row.calls);

      // Nothing beyond the pages already read.
      if (row.persistedLines === 0) {
        expect(dispatchSharePayload).not.toHaveBeenCalled();
      } else {
        expect(dispatchSharePayload).toHaveBeenCalledTimes(1);
        const payload = dispatchSharePayload.mock.calls[0]![0] as {
          data: { result: { lines: unknown[] } };
        };
        expect(payload.data.result.lines).toHaveLength(row.persistedLines);
      }

      // One event saying why.
      const failures = logEvent.mock.calls.filter(
        (c) =>
          (c[0] as { context?: { action?: string; error_code?: string } }).context?.action ===
            'failed' &&
          (c[0] as { context: { error_code?: string } }).context.error_code === 'allowance_exceeded'
      );
      expect(failures).toHaveLength(1);
    }
  );
});
