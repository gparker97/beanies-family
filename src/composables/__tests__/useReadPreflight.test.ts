/**
 * The read pre-flight (#95 WP3): the rules (`judgePreflight`) and what `preflight` does with
 * them on each answer the proxy can give: enforced or not, unavailable, a bug.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ref } from 'vue';
import type { AllowanceUsage } from '@/services/ai/types';

const fetchAllowance = vi.fn();
vi.mock('@/services/ai/providers/managedProvider', () => ({
  fetchAllowance: (...a: unknown[]) => fetchAllowance(...a),
}));
const tier = ref<'managed' | 'byok' | 'on-device'>('managed');
const planToken = ref<string | null>(null);
vi.mock('../useAiCapability', () => ({ useAiCapability: () => ({ tier, planToken }) }));
const family = { activeFamilyId: 'fam-1' as string | null };
vi.mock('@/stores/familyContextStore', () => ({ useFamilyContextStore: () => family }));
const reportPreflightRefusal = vi.fn();
vi.mock('../useExtractionErrorToast', () => ({
  useExtractionErrorToast: () => ({ reportPreflightRefusal }),
}));
const logEvent = vi.fn();
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: (...a: unknown[]) => logEvent(...a) }));
const reportError = vi.fn();
vi.mock('@/utils/errorReporter', () => ({ reportError: (...a: unknown[]) => reportError(...a) }));

import { ExtractionProviderError } from '@/services/ai/types';
import {
  judgePreflight,
  statementPageCap,
  useReadPreflight,
  type PreflightRequest,
  type StatementPreflightRequest,
} from '../useReadPreflight';

const usage = (over: Partial<AllowanceUsage> = {}): AllowanceUsage => ({
  used: 2,
  limit: 10,
  period: 'day',
  resetsAt: '2026-12-12T00:00:00.000Z',
  tier: 'trial',
  enforced: true,
  ...over,
});
const actions = () =>
  logEvent.mock.calls.map((c) => {
    const ctx = (c[0] as { context: { action: string; kind?: string } }).context;
    return ctx.kind ? `${ctx.action}:${ctx.kind}` : ctx.action;
  });

describe('judgePreflight', () => {
  const STATEMENT = (pages?: number, passOpen?: boolean, sent?: boolean): PreflightRequest => ({
    kind: 'statement',
    pages,
    passOpen,
    sent,
  });

  it.each<[string, AllowanceUsage, PreflightRequest, string | null]>([
    ['beans left, a read', usage(), { kind: 'read' }, null],
    ['none left, a read', usage({ used: 10 }), { kind: 'read' }, 'no_beans'],
    ['over the limit (another device), a read', usage({ used: 12 }), { kind: 'read' }, 'no_beans'],
    ['trial, 5 pages', usage(), STATEMENT(5), null],
    ['trial, 6 pages', usage(), STATEMENT(6), 'too_long'],
    [
      'trial, too long AND none left: the document is the lasting reason',
      usage({ used: 10 }),
      STATEMENT(9),
      'too_long',
    ],
    ['basic, 12 pages', usage({ tier: 'basic' }), STATEMENT(12), null],
    ['full, 40 pages (the reader caps at 12)', usage({ tier: 'full' }), STATEMENT(40), null],
    ['trial, text (no page count)', usage(), STATEMENT(undefined), null],
    ['none left, but the pass is open', usage({ used: 10 }), STATEMENT(4, true), null],
    ['none left, a statement with no pass', usage({ used: 10 }), STATEMENT(4, false), 'no_beans'],
    // The bean is already spent: the pass's pages are read, never "nothing was sent".
    ['trial, 9 pages, the pass open', usage({ used: 10 }), STATEMENT(9, true), null],
    [
      'trial, 9 pages, already sent with no pass (no fingerprint): beans, never too long',
      usage({ used: 10 }),
      STATEMENT(9, false, true),
      'no_beans',
    ],
    ['trial, 9 pages, already sent, beans left', usage(), STATEMENT(9, false, true), null],
  ])('%s', (_name, u, req, expected) => {
    expect(judgePreflight(u, req)?.reason ?? null).toBe(expected);
  });

  it('carries the numbers the too-long line names', () => {
    expect(judgePreflight(usage(), STATEMENT(8))).toEqual({
      reason: 'too_long',
      pages: 8,
      limit: 5,
    });
  });
});

describe('statementPageCap', () => {
  const OPEN: StatementPreflightRequest = { kind: 'statement', pages: 9, passOpen: true };
  // Stated text: no page count, no pass yet (its first chunk's bean opens one).
  const TEXT: StatementPreflightRequest = { kind: 'statement', passOpen: false, sent: false };

  it.each<[string, AllowanceUsage, StatementPreflightRequest, number | undefined]>([
    ['trial, pass open, enforced: the trial pass', usage(), OPEN, 5],
    ['basic, pass open, enforced', usage({ tier: 'basic' }), OPEN, 12],
    ['full, pass open, enforced', usage({ tier: 'full' }), OPEN, 12],
    [
      'a PDF with no pass: too_long or the reader decides',
      usage(),
      { kind: 'statement', pages: 9 },
      undefined,
    ],
    ['trial, stated text, enforced: what one bean covers', usage(), TEXT, 5],
    ['basic, stated text: the reader cap, so nothing changes', usage({ tier: 'basic' }), TEXT, 12],
    ['full, stated text', usage({ tier: 'full' }), TEXT, 12],
    ["not enforced: today's reader, unchanged", usage({ enforced: false }), OPEN, undefined],
    ['stated text, not enforced', usage({ enforced: false }), TEXT, undefined],
    ['an older proxy (no field)', usage({ enforced: undefined }), OPEN, undefined],
    ['no tier in the answer', usage({ tier: undefined }), OPEN, undefined],
    ['stated text, no tier in the answer', usage({ tier: undefined }), TEXT, undefined],
  ])('%s', (_name, u, req, expected) => {
    expect(statementPageCap(u, req)).toBe(expected);
  });
});

describe('useReadPreflight().preflight', () => {
  beforeEach(() => {
    tier.value = 'managed';
    planToken.value = null;
    family.activeFamilyId = 'fam-1';
    for (const m of [fetchAllowance, reportPreflightRefusal, logEvent, reportError]) m.mockReset();
  });

  it('never asks for own-key or on-device reads', async () => {
    for (const t of ['byok', 'on-device'] as const) {
      tier.value = t;
      await expect(useReadPreflight().preflight({ kind: 'read' })).resolves.toBe(true);
    }
    expect(fetchAllowance).not.toHaveBeenCalled();
  });

  it('sends the plan token with the usage read when the family has one', async () => {
    planToken.value = 'tok';
    fetchAllowance.mockResolvedValueOnce(usage());
    await useReadPreflight().preflight({ kind: 'read' });
    expect(fetchAllowance).toHaveBeenCalledWith({ familyId: 'fam-1', planToken: 'tok' });
  });

  it('enforced, beans left: proceeds and counts the success', async () => {
    fetchAllowance.mockResolvedValueOnce(usage());
    await expect(useReadPreflight().preflight({ kind: 'read' })).resolves.toBe(true);
    expect(actions()).toEqual(['preflight_ok']);
    expect(reportPreflightRefusal).not.toHaveBeenCalled();
  });

  it('enforced, none left: refuses with the quota prompt, before anything is sent', async () => {
    const u = usage({ used: 10 });
    fetchAllowance.mockResolvedValueOnce(u);
    await expect(useReadPreflight().preflight({ kind: 'read' })).resolves.toBe(false);
    expect(reportPreflightRefusal).toHaveBeenCalledWith({ reason: 'no_beans', usage: u });
    expect(actions()).toEqual(['preflight_refused:no_beans']);
  });

  it('enforced, a trial statement too long: refuses with pages and limit', async () => {
    fetchAllowance.mockResolvedValueOnce(usage());
    await expect(useReadPreflight().preflight({ kind: 'statement', pages: 7 })).resolves.toBe(
      false
    );
    expect(reportPreflightRefusal).toHaveBeenCalledWith({ reason: 'too_long', pages: 7, limit: 5 });
    expect(actions()).toEqual(['preflight_refused:too_long']);
  });

  it('not enforced: proceeds, and logs that it WOULD have refused', async () => {
    fetchAllowance.mockResolvedValueOnce(usage({ used: 10, enforced: false }));
    await expect(useReadPreflight().preflight({ kind: 'read' })).resolves.toBe(true);
    expect(reportPreflightRefusal).not.toHaveBeenCalled();
    expect(actions()).toEqual(['preflight_would_refuse:no_beans']);
  });

  it('an older proxy that does not say: read as not enforced, with the reason logged', async () => {
    const { enforced: _drop, ...older } = usage({ used: 10 });
    fetchAllowance.mockResolvedValueOnce(older);
    await expect(useReadPreflight().preflight({ kind: 'read' })).resolves.toBe(true);
    expect(actions()).toEqual([
      'preflight_skipped:no_enforced_field',
      'preflight_would_refuse:no_beans',
    ]);
  });

  it('usage unavailable: proceeds, preflight_skipped with the code', async () => {
    fetchAllowance.mockRejectedValueOnce(new ExtractionProviderError('offline', 'offline'));
    await expect(useReadPreflight().preflight({ kind: 'read' })).resolves.toBe(true);
    expect(actions()).toEqual(['preflight_skipped:usage_unavailable']);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('any other throw: reported at warning, then proceeds', async () => {
    fetchAllowance.mockRejectedValueOnce(new TypeError('bug'));
    await expect(useReadPreflight().preflight({ kind: 'read' })).resolves.toBe(true);
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warning' }));
  });

  it('logs only allowlisted context keys, never a reason/source key', async () => {
    fetchAllowance.mockResolvedValueOnce(usage({ used: 10 }));
    await useReadPreflight().preflight({ kind: 'statement', pages: 3 });
    const { ALLOWED_CONTEXT_KEYS } = await import('@/utils/diagnosticContext');
    for (const call of logEvent.mock.calls) {
      for (const key of Object.keys((call[0] as { context: object }).context)) {
        expect(ALLOWED_CONTEXT_KEYS.has(key), key).toBe(true);
      }
    }
  });
});

describe('useReadPreflight().preflightStatement', () => {
  beforeEach(() => {
    tier.value = 'managed';
    planToken.value = null;
    family.activeFamilyId = 'fam-1';
    for (const m of [fetchAllowance, reportPreflightRefusal, logEvent, reportError]) m.mockReset();
  });

  it('a trial statement found by a charged read: never refused, read to the pass (#95 WP3)', async () => {
    // The classify read spent today's bean and opened the pass; 9 pages is over the trial.
    fetchAllowance.mockResolvedValueOnce(usage({ used: 10, limit: 10 }));
    await expect(
      useReadPreflight().preflightStatement({
        kind: 'statement',
        pages: 9,
        passOpen: true,
        sent: true,
      })
    ).resolves.toEqual({ ok: true, pageCap: 5 });
    expect(reportPreflightRefusal).not.toHaveBeenCalled();
  });

  it('a stated trial statement too long: refused before anything is sent', async () => {
    fetchAllowance.mockResolvedValueOnce(usage());
    await expect(
      useReadPreflight().preflightStatement({ kind: 'statement', pages: 7 })
    ).resolves.toEqual({ ok: false });
    expect(reportPreflightRefusal).toHaveBeenCalledWith({ reason: 'too_long', pages: 7, limit: 5 });
  });

  it('a stated trial TEXT statement: never refused as too long, held to what one bean covers', async () => {
    // A 500-line CSV is 9 chunks: unchecked, chunk 1 spends the bean, 2 to 6 ride its pass and
    // chunk 7 meets a 402 the consent never mentioned.
    fetchAllowance.mockResolvedValueOnce(usage());
    await expect(
      useReadPreflight().preflightStatement({ kind: 'statement', passOpen: false, sent: false })
    ).resolves.toEqual({ ok: true, pageCap: 5 });
    expect(reportPreflightRefusal).not.toHaveBeenCalled();
  });

  it('a stated trial PDF within the cap: no cap beyond the reader, nothing refused', async () => {
    fetchAllowance.mockResolvedValueOnce(usage());
    await expect(
      useReadPreflight().preflightStatement({ kind: 'statement', pages: 5, passOpen: false })
    ).resolves.toEqual({ ok: true });
  });

  it('stated text with no beans left is still refused for beans', async () => {
    const u = usage({ used: 10 });
    fetchAllowance.mockResolvedValueOnce(u);
    await expect(
      useReadPreflight().preflightStatement({ kind: 'statement', passOpen: false, sent: false })
    ).resolves.toEqual({ ok: false });
    expect(reportPreflightRefusal).toHaveBeenCalledWith({ reason: 'no_beans', usage: u });
  });

  it("not enforced: no cap, today's reader", async () => {
    fetchAllowance.mockResolvedValueOnce(usage({ enforced: false }));
    await expect(
      useReadPreflight().preflightStatement({ kind: 'statement', pages: 9, passOpen: true })
    ).resolves.toEqual({ ok: true });
  });

  it('own key, or the usage unavailable: go ahead with no cap', async () => {
    tier.value = 'byok';
    await expect(
      useReadPreflight().preflightStatement({ kind: 'statement', pages: 9, passOpen: true })
    ).resolves.toEqual({ ok: true });
    tier.value = 'managed';
    fetchAllowance.mockRejectedValueOnce(new ExtractionProviderError('offline', 'offline'));
    await expect(
      useReadPreflight().preflightStatement({ kind: 'statement', pages: 9, passOpen: true })
    ).resolves.toEqual({ ok: true });
  });
});
