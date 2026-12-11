/**
 * planTokenRecovery (#95 WP2, R2.11-R2.13): the one orchestrator for every way a plan token
 * reaches the family file. Pinned here: the order (unstored token, saved-session claim, device
 * copy, plan link, and last the family file's history), and the structural properties:
 *   - FAMILY-BOUND: a family switch at every await writes nothing and keeps the token for its
 *     family;
 *   - VERIFIED: a stored candidate (unstored slot, device copy, link) never reaches the file
 *     unchecked;
 *   - THE LINK RULES: read from the tab by every run, before the device copy; only for the family
 *     whose file is loaded; written on `tokenOk: true` even over a different file token, with the
 *     device copy updated; dropped on `tokenOk: false`; kept for the ONE re-run when it could not
 *     be checked, and told so only when that re-run fails too;
 *   - LATCH: every exit taken because the family's file is not available, or its plan is not yet
 *     known while something is held, releases it;
 *   - NO RECLAIM: no step calls anything but `claim` and `refresh`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const claim = vi.fn();
const refresh = vi.fn();
vi.mock('../billingApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('../billingApi')>();
  return {
    ...real,
    claim: (...a: unknown[]) => claim(...a),
    refresh: (...a: unknown[]) => refresh(...a),
  };
});
const logEvent = vi.fn();
vi.mock('@/services/telemetry', () => ({ logEvent: (...a: unknown[]) => logEvent(...a) }));
const reportError = vi.fn();
vi.mock('@/utils/errorReporter', () => ({ reportError: (...a: unknown[]) => reportError(...a) }));

import { BillingApiError } from '../billingApi';
import {
  __resetPendingClaimForTesting,
  noteTokenInFamilyFile,
  readCheckoutSession,
  readDeviceCopy,
  readUnstoredToken,
  rememberUnstoredToken,
  saveCheckoutSession,
} from '../pendingClaim';
import { __resetPlanLinkForTesting, readPlanLink } from '../planLink';
import type { PastPlanTokensResult } from '@/services/automerge/worker/protocol';
import {
  __resetPlanTokenRecoveryForTesting,
  hasRecoveryCandidate,
  HISTORY_RERUNS,
  RECHECK_DELAY_MS,
  recoverPlanToken,
  STALE_SESSION_MS,
  type RecoveryArgs,
  type RecoveryOutcome,
} from '../planTokenRecovery';

const FAM = 'fam-1';
const OTHER = 'fam-2';
const SESSION = { sessionId: 'cs_test_1', clientSecret: 'cs_test_1_secret_x' };
const NOW = 10 * STALE_SESSION_MS;
const LINK = { familyId: FAM, token: 'tok-link' };

/**
 * A family file, a paid state and the active family the test controls. `setPlanTokenFor`
 * behaves as the settings store's: it refuses unless its family is the active one.
 * `docToken` is `undefined` once another family is active, as the store's dep is.
 * `pastPlanTokens` answers as the worker does for the resident family: `file.history`, newest first.
 */
function harness(over: Partial<RecoveryArgs> = {}) {
  const file = {
    token: null as string | null | undefined,
    paid: true,
    active: FAM as string,
    history: [] as string[],
  };
  const order: string[] = [];
  const setPlanTokenFor = vi.fn(async (familyId: string, t: string) => {
    if (file.active !== familyId) return 'family_not_active' as const;
    order.push(`set:${t}:unstored=${readUnstoredToken(FAM) ?? 'none'}`);
    file.token = t;
    return 'written' as const;
  });
  const pastPlanTokens = vi.fn(async (): Promise<PastPlanTokensResult> => ({
    familyMatch: true,
    tokens: [...file.history],
    changes: 1500,
    durationMs: 210.4,
  }));
  const args: RecoveryArgs = {
    familyId: FAM,
    trigger: 'auto',
    docToken: () => (file.active === FAM ? file.token : undefined),
    paid: () => file.active === FAM && file.paid,
    setPlanTokenFor,
    pastPlanTokens,
    now: () => NOW,
    ...over,
  };
  return { file, args, setPlanTokenFor, pastPlanTokens, order };
}

/** Hold a plan link in this tab, as `planLink` does after capturing one. */
function holdLink(link = LINK): void {
  sessionStorage.setItem('beanies:planLink', JSON.stringify(link));
  __resetPlanLinkForTesting();
}

/** A Plan page run while this tab holds a plan link (the orchestrator reads it itself). */
function withLink(h: ReturnType<typeof harness>, link = LINK): RecoveryArgs {
  holdLink(link);
  return { ...h.args, trigger: 'plan_page' };
}

/** A reload: this module's and pendingClaim's memory are gone, localStorage stays. */
function reload(): void {
  __resetPendingClaimForTesting();
  __resetPlanTokenRecoveryForTesting();
  __resetPlanLinkForTesting();
}

type Ctx = { action?: string; detail?: string; stage?: string; count?: number };
const contexts = () => logEvent.mock.calls.map((c) => (c[0] as { context?: Ctx }).context ?? {});
/** The history step's own events (`plan_token_history_*`), whole, with their surface and level. */
const historyEvents = () =>
  logEvent.mock.calls
    .map((c) => c[0] as { surface: string; level: string; context?: Ctx })
    .filter((e) => e.context?.action?.startsWith('plan_token_history_'))
    .map((e) => ({ surface: e.surface, level: e.level, context: e.context }));
const loggedActions = () => contexts().map((c) => c.action);
const recoveredDetail = () => contexts().find((c) => c.action === 'plan_token_recovered')?.detail;
const linkEvents = () =>
  logEvent.mock.calls
    .map((c) => c[0] as { surface: string; context?: Ctx })
    .filter((e) => e.context?.action?.startsWith('plan_link_'))
    .map((e) => ({ surface: e.surface, action: e.context!.action, detail: e.context!.detail }));

describe('recoverPlanToken', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    reload();
    for (const m of [claim, refresh, logEvent, reportError]) m.mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    // Clears a pending re-run timer before the clock goes back to real time.
    __resetPlanTokenRecoveryForTesting();
    vi.useRealTimers();
  });

  // ── The order ─────────────────────────────────────────────────────────────

  it('1. stores an unstored token minted this session, unchecked, when the file has none', async () => {
    const h = harness();
    rememberUnstoredToken(FAM, 'tok-kept');
    saveCheckoutSession(FAM, SESSION, NOW);
    await expect(recoverPlanToken(h.args)).resolves.toEqual({
      outcome: 'recovered',
      source: 'stored',
    });
    expect(h.file.token).toBe('tok-kept');
    expect(readUnstoredToken(FAM)).toBeNull();
    // The session that minted it is spent: no claim is ever made of it.
    expect(readCheckoutSession(FAM)).toBeNull();
    expect(claim).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(recoveredDetail()).toBe('stored');
  });

  it('2. claims with the saved session, keeping the token BEFORE the file write', async () => {
    const h = harness({ trigger: 'plan_page' });
    saveCheckoutSession(FAM, SESSION, NOW);
    claim.mockResolvedValueOnce({ planToken: 'tok-claimed' });
    await expect(recoverPlanToken(h.args)).resolves.toEqual({
      outcome: 'recovered',
      source: 'claim',
    });
    expect(claim).toHaveBeenCalledWith({ familyId: FAM, ...SESSION });
    expect(h.order).toEqual(['set:tok-claimed:unstored=tok-claimed']);
    expect(readUnstoredToken(FAM)).toBeNull();
    expect(readCheckoutSession(FAM)).toBeNull();
    // A token the server handed out in this run is written as it is.
    expect(refresh).not.toHaveBeenCalled();
    expect(loggedActions()).toContain('claim_ok');
  });

  it('2. a minted claim token replaces an OLD file token (a resubscribe) with no check', async () => {
    const h = harness({ trigger: 'plan_page' });
    h.file.token = 'tok-old-subscription';
    saveCheckoutSession(FAM, SESSION, NOW);
    claim.mockResolvedValueOnce({ planToken: 'tok-new-subscription' });
    await expect(recoverPlanToken(h.args)).resolves.toMatchObject({ outcome: 'recovered' });
    expect(h.file.token).toBe('tok-new-subscription');
  });

  it('2. a claim answering no token drops the session, says so, and falls through to the device copy', async () => {
    const h = harness();
    saveCheckoutSession(FAM, SESSION, NOW);
    noteTokenInFamilyFile(FAM, 'tok-copy');
    claim.mockResolvedValueOnce({});
    refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
    await expect(recoverPlanToken(h.args)).resolves.toEqual({
      outcome: 'recovered',
      source: 'device_copy',
      claim: 'already_claimed',
    });
    expect(readCheckoutSession(FAM)).toBeNull();
    expect(refresh).toHaveBeenCalledWith(FAM, 'tok-copy');
    expect(h.file.token).toBe('tok-copy');
  });

  it.each([
    ['mismatch', NOW],
    ['no_subscription', NOW],
    ['unknown_family', NOW],
    ['invalid_request', NOW],
    ['not_complete', NOW - STALE_SESSION_MS - 1],
  ])(
    '2. a terminal %s refusal drops the saved session and falls through to the device copy',
    async (code, savedAt) => {
      const h = harness();
      saveCheckoutSession(FAM, SESSION, savedAt);
      noteTokenInFamilyFile(FAM, 'tok-copy');
      claim.mockRejectedValueOnce(
        new BillingApiError(code as ConstructorParameters<typeof BillingApiError>[0], 409)
      );
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'recovered',
        source: 'device_copy',
        claim: 'refused',
      });
      expect(readCheckoutSession(FAM)).toBeNull();
      expect(loggedActions()).toContain('saved_session_dropped');
    }
  );

  it('2. a transient claim failure keeps the session and stops; a Plan page retry that fails again pages', async () => {
    const h = harness({ trigger: 'plan_page' });
    saveCheckoutSession(FAM, SESSION, NOW);
    noteTokenInFamilyFile(FAM, 'tok-copy');
    claim.mockRejectedValue(new BillingApiError('not_complete', 409));
    await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'failed', step: 'claim' });
    expect(readCheckoutSession(FAM)).not.toBeNull();
    // Stopped: the device copy is not asked while the claim may still land.
    expect(refresh).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenLastCalledWith(
      expect.objectContaining({
        surface: 'billing-ui',
        severity: 'error',
        context: expect.objectContaining({ action: 'claim_failed', error_code: 'not_complete' }),
      })
    );
    await recoverPlanToken(h.args);
    expect(reportError).toHaveBeenLastCalledWith(
      expect.objectContaining({ severity: 'critical', surface: 'billing-ui' })
    );
  });

  it('2. a terminal refusal on the Plan page pages at once, naming the ops step; the automatic run only warns', async () => {
    const page = harness({ trigger: 'plan_page' });
    saveCheckoutSession(FAM, SESSION, NOW);
    claim.mockRejectedValueOnce(new BillingApiError('mismatch', 409));
    await recoverPlanToken(page.args);
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'critical',
        context: expect.objectContaining({ action: 'claim_failed' }),
      })
    );
    expect(String(vi.mocked(console.error).mock.calls.at(-1)?.[0])).toContain(
      `--issue-token ${FAM} --apply`
    );
    reportError.mockReset();
    saveCheckoutSession(FAM, SESSION, NOW);
    claim.mockRejectedValueOnce(new BillingApiError('mismatch', 409));
    await recoverPlanToken(harness().args);
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warning' }));
  });

  it('3. a device copy the server says is stale is discarded, and nothing else is tried', async () => {
    const h = harness();
    noteTokenInFamilyFile(FAM, 'tok-stale');
    refresh.mockResolvedValueOnce({ changed: false, tokenOk: false });
    await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'nothing' });
    expect(readDeviceCopy(FAM)).toBeNull();
    expect(h.setPlanTokenFor).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('E. a check answered with syncFailed (HTTP 200) is still a check: its tokenOk counts', async () => {
    const h = harness();
    noteTokenInFamilyFile(FAM, 'tok-copy');
    refresh.mockResolvedValueOnce({ changed: false, tokenOk: true, syncFailed: true });
    await expect(recoverPlanToken(h.args)).resolves.toEqual({
      outcome: 'recovered',
      source: 'device_copy',
    });
    expect(reportError).not.toHaveBeenCalled();
  });

  it.each([
    ['throttled', () => refresh.mockResolvedValueOnce({ throttled: true })],
    ['failed', () => refresh.mockRejectedValueOnce(new BillingApiError('billing_upstream', 502))],
  ])(
    'a %s check stops the order, then ONE re-run past the throttle restores the copy',
    async (_n, arrange) => {
      vi.useFakeTimers();
      const late: RecoveryOutcome[] = [];
      const h = harness({ onLateOutcome: (o) => late.push(o) });
      noteTokenInFamilyFile(FAM, 'tok-copy');
      arrange();
      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'failed',
        step: 'device_copy',
      });
      expect(readDeviceCopy(FAM)).toBe('tok-copy');

      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await vi.advanceTimersByTimeAsync(RECHECK_DELAY_MS - 1);
      expect(refresh).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(late).toEqual([{ outcome: 'recovered', source: 'device_copy' }]);
      expect(h.file.token).toBe('tok-copy');
    }
  );

  it('the re-run runs once: unchecked again, it stops without another timer', async () => {
    vi.useFakeTimers();
    const late: RecoveryOutcome[] = [];
    const h = harness({ onLateOutcome: (o) => late.push(o) });
    noteTokenInFamilyFile(FAM, 'tok-copy');
    refresh.mockResolvedValue({ throttled: true });
    await recoverPlanToken(h.args);
    // A Plan page visit inside the window is unchecked too, but schedules no second timer.
    await recoverPlanToken({ ...h.args, trigger: 'plan_page' });
    await vi.advanceTimersByTimeAsync(RECHECK_DELAY_MS);
    expect(late).toEqual([{ outcome: 'failed', step: 'device_copy' }]);
    await vi.advanceTimersByTimeAsync(10 * RECHECK_DELAY_MS);
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(late).toHaveLength(1);
  });

  it('a failed file write keeps the claimed token for the next run, which stores it with no new call', async () => {
    const h = harness({ trigger: 'plan_page' });
    saveCheckoutSession(FAM, SESSION, NOW);
    claim.mockResolvedValueOnce({ planToken: 'tok-once' });
    h.setPlanTokenFor.mockRejectedValueOnce(new Error('write failed'));
    await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'failed', step: 'claim' });
    expect(readUnstoredToken(FAM)).toBe('tok-once');
    await expect(recoverPlanToken(h.args)).resolves.toEqual({
      outcome: 'recovered',
      source: 'stored',
    });
    expect(claim).toHaveBeenCalledTimes(1);
  });

  it('a Plan page visit lands a saved claim even before the plan is active (a lost webhook)', async () => {
    const h = harness({ trigger: 'plan_page' });
    h.file.paid = false;
    saveCheckoutSession(FAM, SESSION, NOW);
    noteTokenInFamilyFile(FAM, 'tok-copy');
    claim.mockResolvedValueOnce({ planToken: 'tok-claimed' });
    await expect(recoverPlanToken(h.args)).resolves.toEqual({
      outcome: 'recovered',
      source: 'claim',
    });
    // ...but never a device copy for an unpaid family: put off, the copy kept for a paid run.
    h.file.token = null;
    await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'deferred' });
    expect(refresh).not.toHaveBeenCalled();
    expect(readDeviceCopy(FAM)).toBe('tok-copy');
  });

  it('the automatic run needs the full gate: unpaid, a token present or the file unloaded do nothing', async () => {
    noteTokenInFamilyFile(FAM, 'tok-copy');
    for (const [paid, token] of [
      [false, null],
      [true, 'present'],
      [true, undefined],
    ] as const) {
      const h = harness();
      h.file.paid = paid;
      h.file.token = token;
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'nothing' });
    }
    expect(claim).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('a file token is never replaced by a different device copy', async () => {
    const h = harness({ trigger: 'plan_page' });
    h.file.token = 'tok-file';
    noteTokenInFamilyFile(FAM, 'tok-other');
    await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'nothing' });
    expect(refresh).not.toHaveBeenCalled();
    expect(h.file.token).toBe('tok-file');
  });

  it('serialises runs for a family: a Plan page run waits for the automatic one', async () => {
    const h = harness();
    noteTokenInFamilyFile(FAM, 'tok-copy');
    let release!: (v: { changed: boolean; tokenOk: boolean }) => void;
    refresh.mockImplementationOnce(() => new Promise((r) => (release = r)));
    const first = recoverPlanToken(h.args);
    const second = recoverPlanToken({ ...h.args, trigger: 'plan_page' });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    release({ changed: false, tokenOk: true });
    await expect(first).resolves.toEqual({ outcome: 'recovered', source: 'device_copy' });
    // The second found the token in the file: nothing more to ask.
    await expect(second).resolves.toEqual({ outcome: 'nothing' });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('never logs a token, a client secret or a link', async () => {
    const h = harness({ trigger: 'plan_page' });
    saveCheckoutSession(FAM, SESSION, NOW);
    claim.mockResolvedValueOnce({ planToken: 'tok-secret-value' });
    await recoverPlanToken(h.args);
    refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
    await recoverPlanToken(withLink(h, { familyId: FAM, token: 'tok-link-secret' }));
    const logged = JSON.stringify([logEvent.mock.calls, reportError.mock.calls]);
    expect(logged).not.toContain('tok-secret-value');
    expect(logged).not.toContain('tok-link-secret');
    expect(logged).not.toContain(SESSION.clientSecret);
  });

  // ── The plan link (rules from the 2026-12-11 design change) ───────────────

  describe('the plan link', () => {
    it('confirmed tokenOk: written EVEN OVER a different file token, device copy updated, told accepted', async () => {
      const h = harness();
      h.file.token = 'tok-old';
      noteTokenInFamilyFile(FAM, 'tok-old');
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await expect(recoverPlanToken(withLink(h))).resolves.toEqual({
        outcome: 'recovered',
        source: 'link',
        link: 'accepted',
      });
      expect(refresh).toHaveBeenCalledWith(FAM, 'tok-link');
      expect(h.setPlanTokenFor).toHaveBeenCalledWith(FAM, 'tok-link');
      expect(h.file.token).toBe('tok-link');
      expect(readDeviceCopy(FAM)).toBe('tok-link');
      // Settled: no longer held in this tab.
      expect(readPlanLink()).toBeNull();
      expect(linkEvents()).toEqual([
        { surface: 'billing-ui', action: 'plan_link_accepted', detail: 'verified' },
        { surface: 'billing-ui', action: 'plan_link_stored', detail: 'link' },
      ]);
    });

    it('confirmed with no token in the file: written, told accepted', async () => {
      const h = harness();
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await expect(recoverPlanToken(withLink(h))).resolves.toMatchObject({
        outcome: 'recovered',
        link: 'accepted',
      });
      expect(h.file.token).toBe('tok-link');
    });

    it('tokenOk: false writes NOTHING, drops the link, and is told invalid', async () => {
      const h = harness();
      h.file.token = 'tok-file';
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: false });
      await expect(recoverPlanToken(withLink(h))).resolves.toEqual({
        outcome: 'nothing',
        link: 'invalid',
      });
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
      expect(h.file.token).toBe('tok-file');
      expect(readPlanLink()).toBeNull();
      expect(linkEvents()).toEqual([
        { surface: 'billing-ui', action: 'plan_link_rejected', detail: 'invalid' },
      ]);
    });

    it('a malformed token (invalid_request) is invalid at once: no retry', async () => {
      vi.useFakeTimers();
      const h = harness();
      refresh.mockRejectedValueOnce(new BillingApiError('invalid_request', 400));
      await expect(recoverPlanToken(withLink(h))).resolves.toEqual({
        outcome: 'nothing',
        link: 'invalid',
      });
      await vi.advanceTimersByTimeAsync(2 * RECHECK_DELAY_MS);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
    });

    it.each([
      ['throttled', () => refresh.mockResolvedValueOnce({ throttled: true })],
      ['failed', () => refresh.mockRejectedValueOnce(new BillingApiError('network', 0))],
    ])(
      'F3. a %s check keeps the link for ONE delayed re-run, untold while it is coming, then accepted',
      async (_n, arrange) => {
        vi.useFakeTimers();
        const late: RecoveryOutcome[] = [];
        const h = harness({ onLateOutcome: (o) => late.push(o) });
        arrange();
        // No `link: 'unchecked'`: a warning 16 seconds before the success would be noise.
        await expect(recoverPlanToken(withLink(h))).resolves.toEqual({
          outcome: 'failed',
          step: 'link',
        });
        expect(h.setPlanTokenFor).not.toHaveBeenCalled();
        expect(readPlanLink()).toEqual(LINK);

        refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
        await vi.advanceTimersByTimeAsync(RECHECK_DELAY_MS);
        expect(late).toEqual([{ outcome: 'recovered', source: 'link', link: 'accepted' }]);
        expect(h.file.token).toBe('tok-link');
      }
    );

    it('F3. unchecked twice: told only once the re-run fails too; no further timer, the link stays held for the next visit', async () => {
      vi.useFakeTimers();
      const late: RecoveryOutcome[] = [];
      const h = harness({ onLateOutcome: (o) => late.push(o) });
      refresh.mockResolvedValue({ throttled: true });
      await expect(recoverPlanToken(withLink(h))).resolves.not.toHaveProperty('link');
      await vi.advanceTimersByTimeAsync(10 * RECHECK_DELAY_MS);
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(late).toEqual([{ outcome: 'failed', step: 'link', link: 'unchecked' }]);
      expect(readPlanLink()).toEqual(LINK);
    });

    it('a link for ANOTHER family: nothing checked or written, the link dropped, told wrong family', async () => {
      const h = harness();
      const args = withLink(h, { familyId: OTHER, token: 'tok-other' });
      await expect(recoverPlanToken(args)).resolves.toEqual({
        outcome: 'nothing',
        link: 'wrong_family',
      });
      expect(refresh).not.toHaveBeenCalled();
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
      expect(readPlanLink()).toBeNull();
      expect(linkEvents()).toEqual([
        { surface: 'billing-ui', action: 'plan_link_rejected', detail: 'wrong_family' },
      ]);
    });

    it('is never judged against a family whose file is not loaded: kept, and the automatic run takes it once it loads', async () => {
      const h = harness();
      h.file.token = undefined; // the file is still loading
      await expect(recoverPlanToken(withLink(h))).resolves.toEqual({ outcome: 'deferred' });
      expect(refresh).not.toHaveBeenCalled();
      expect(readPlanLink()).toEqual(LINK);

      h.file.token = null;
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await expect(recoverPlanToken(h.args)).resolves.toMatchObject({
        outcome: 'recovered',
        source: 'link',
        link: 'accepted',
      });
    });

    it('waits for a paid family; the automatic run takes it once the plan is known, even with a token in the file', async () => {
      const h = harness();
      h.file.paid = false;
      h.file.token = 'tok-old';
      await expect(recoverPlanToken(withLink(h))).resolves.toEqual({ outcome: 'deferred' });
      expect(refresh).not.toHaveBeenCalled();
      h.file.paid = true;
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await expect(recoverPlanToken(h.args)).resolves.toMatchObject({ link: 'accepted' });
      expect(h.file.token).toBe('tok-link');
    });

    it('F2. a link on a signed-in device: deferred (file loading), deferred (plan unknown, latch RELEASED), then checked once the plan is known', async () => {
      // The reviewer's sequence used to end deferred, nothing, latched, with no check at all.
      const h = harness();
      h.file.paid = false;
      h.file.token = undefined; // the file is still loading
      await expect(recoverPlanToken(withLink(h))).resolves.toEqual({ outcome: 'deferred' });

      h.file.token = null; // the file loads; the entitlement is not authoritative yet
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'deferred' });
      expect(contexts()).toContainEqual(
        expect.objectContaining({ action: 'plan_token_recovery_deferred', detail: 'plan_unknown' })
      );

      h.file.paid = true; // the plan is known: the watcher offers the automatic run again
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'recovered',
        source: 'link',
        link: 'accepted',
      });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalledWith(FAM, 'tok-link');
    });

    it('F2. an unpaid run with nothing held keeps its answer `nothing` (the latch is not churned)', async () => {
      const h = harness({ trigger: 'plan_page' });
      h.file.paid = false;
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'nothing' });
    });

    it('the device copy is not asked while a link waits (one hash on the server; one throttle window)', async () => {
      const h = harness();
      noteTokenInFamilyFile(FAM, 'tok-copy');
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await recoverPlanToken(withLink(h));
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalledWith(FAM, 'tok-link');
    });

    it('F3. the automatic run at file load reads a link this tab holds itself: checked BEFORE the device copy, no Plan page needed', async () => {
      const h = harness(); // trigger 'auto'
      noteTokenInFamilyFile(FAM, 'tok-copy-stale');
      holdLink();
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'recovered',
        source: 'link',
        link: 'accepted',
      });
      // The throttle window went to the link, not to a copy ops' new token made stale.
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalledWith(FAM, 'tok-link');
      expect(h.file.token).toBe('tok-link');
    });

    it('already in the file: accepted with nothing asked or written', async () => {
      const h = harness();
      h.file.token = 'tok-link';
      await expect(recoverPlanToken(withLink(h))).resolves.toEqual({
        outcome: 'nothing',
        link: 'accepted',
      });
      expect(refresh).not.toHaveBeenCalled();
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
      expect(readPlanLink()).toBeNull();
    });

    it('a failed write keeps the link held and is told unchecked', async () => {
      const h = harness();
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      h.setPlanTokenFor.mockRejectedValueOnce(new Error('write failed'));
      await expect(recoverPlanToken(withLink(h))).resolves.toEqual({
        outcome: 'failed',
        step: 'link',
        link: 'unchecked',
      });
      expect(readPlanLink()).toEqual(LINK);
    });

    it('a family switch during the check: deferred, nothing written, the link kept for its family', async () => {
      const h = harness();
      refresh.mockImplementationOnce(async () => {
        h.file.active = OTHER;
        return { changed: false, tokenOk: true };
      });
      await expect(recoverPlanToken(withLink(h))).resolves.toEqual({ outcome: 'deferred' });
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
      expect(readPlanLink()).toEqual(LINK);
    });

    it('is a recovery candidate until settled', async () => {
      const h = harness();
      expect(hasRecoveryCandidate(FAM, null)).toBe(false);
      h.file.paid = false;
      await recoverPlanToken(withLink(h));
      expect(hasRecoveryCandidate(FAM, null)).toBe(true);
      expect(hasRecoveryCandidate(OTHER, null)).toBe(false);
    });
  });

  it('hasRecoveryCandidate: an unstored token, a saved session, or (file empty) a device copy', () => {
    expect(hasRecoveryCandidate(FAM, null)).toBe(false);
    noteTokenInFamilyFile(FAM, 'tok-copy');
    expect(hasRecoveryCandidate(FAM, null)).toBe(true);
    // A copy of a token the file holds can restore nothing.
    expect(hasRecoveryCandidate(FAM, 'tok-copy')).toBe(false);
    saveCheckoutSession(FAM, SESSION, NOW);
    expect(hasRecoveryCandidate(FAM, 'tok-copy')).toBe(true);
    expect(hasRecoveryCandidate(OTHER, 'tok-x')).toBe(false);
    rememberUnstoredToken(OTHER, 'tok-unstored');
    expect(hasRecoveryCandidate(OTHER, 'tok-x')).toBe(true);
  });

  // ── Property: family-bound, at every await ────────────────────────────────

  describe('family switch at every await: nothing reaches another family, the token is kept for its own', () => {
    it.each([
      [
        'the claim',
        (h: ReturnType<typeof harness>) => {
          saveCheckoutSession(FAM, SESSION, NOW);
          claim.mockImplementationOnce(async () => {
            h.file.active = OTHER;
            return { planToken: 'tok-1' };
          });
        },
      ],
      [
        'the settings write (the store refuses)',
        (h: ReturnType<typeof harness>) => {
          saveCheckoutSession(FAM, SESSION, NOW);
          claim.mockResolvedValueOnce({ planToken: 'tok-1' });
          h.setPlanTokenFor.mockImplementationOnce(async () => 'family_not_active' as const);
        },
      ],
    ])(
      'during %s: deferred, kept in the unstored slot, latch released, stored on return',
      async (_n, arrange) => {
        const h = harness();
        arrange(h);
        await expect(recoverPlanToken(h.args)).resolves.toMatchObject({ outcome: 'deferred' });
        expect(h.file.token).toBeNull();
        expect(h.order).toEqual([]);
        expect(readUnstoredToken(FAM)).toBe('tok-1');
        expect(reportError).not.toHaveBeenCalled();

        // Back on fam-1 in the same session: the automatic latch was released.
        h.file.active = FAM;
        await expect(recoverPlanToken(h.args)).resolves.toEqual({
          outcome: 'recovered',
          source: 'stored',
        });
        expect(h.file.token).toBe('tok-1');
        expect(claim).toHaveBeenCalledTimes(1);
      }
    );

    it.each([
      ['the device copy check', 'copy'],
      ['the unstored token check', 'unstored'],
    ])(
      'during %s: deferred, nothing written, nothing dropped, latch released',
      async (_n, which) => {
        const h = harness();
        if (which === 'copy') noteTokenInFamilyFile(FAM, 'tok-copy');
        if (which === 'unstored') {
          rememberUnstoredToken(FAM, 'tok-kept');
          __resetPendingClaimForTesting(); // kept in an earlier session: checked before written
        }
        refresh.mockImplementationOnce(async () => {
          h.file.active = OTHER;
          return { changed: false, tokenOk: true };
        });
        await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'deferred' });
        expect(h.setPlanTokenFor).not.toHaveBeenCalled();
        if (which === 'copy') expect(readDeviceCopy(FAM)).toBe('tok-copy');
        if (which === 'unstored') expect(readUnstoredToken(FAM)).toBe('tok-kept');
        // Latch released: the next automatic run on return runs the order again.
        h.file.active = FAM;
        refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
        await expect(recoverPlanToken(h.args)).resolves.not.toEqual({ outcome: 'latched' });
      }
    );

    it('B. an exit because the family left (not only a refused write) releases the latch', async () => {
      const h = harness();
      // The run stops at the paid gate because the family switched during the claim.
      saveCheckoutSession(FAM, SESSION, NOW);
      claim.mockImplementationOnce(async () => {
        h.file.active = OTHER;
        return {};
      });
      await expect(recoverPlanToken(h.args)).resolves.toMatchObject({ outcome: 'deferred' });
      expect(loggedActions()).toContain('plan_token_recovery_deferred');
      h.file.active = FAM;
      noteTokenInFamilyFile(FAM, 'tok-copy');
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'recovered',
        source: 'device_copy',
      });
    });

    it('the automatic run is latched per family per session while its file stays available', async () => {
      const h = harness();
      noteTokenInFamilyFile(FAM, 'tok-copy');
      refresh.mockResolvedValue({ changed: false, tokenOk: false });
      await recoverPlanToken(h.args);
      noteTokenInFamilyFile(FAM, 'tok-copy-2');
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'latched' });
      expect(refresh).toHaveBeenCalledTimes(1);
      await recoverPlanToken({ ...h.args, trigger: 'plan_page' });
      expect(refresh).toHaveBeenCalledTimes(2);
    });
  });

  // ── Property: a stored candidate never overwrites the file unchecked ──────

  describe('an unverified candidate never overwrites the file', () => {
    it('D. a token deferred for this family is checked when the file now holds another, and dropped if refused', async () => {
      const h = harness({ trigger: 'plan_page' });
      // T1 was minted here and deferred; meanwhile another device stored T2 into the file.
      rememberUnstoredToken(FAM, 'tok-T1');
      h.file.token = 'tok-T2';
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: false });
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'nothing' });
      expect(refresh).toHaveBeenCalledWith(FAM, 'tok-T1');
      expect(h.file.token).toBe('tok-T2');
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
      expect(readUnstoredToken(FAM)).toBeNull();
      expect(loggedActions()).toContain('token_discarded');
    });

    it('an unstored token from an EARLIER session is checked even when the file is empty', async () => {
      const h = harness();
      rememberUnstoredToken(FAM, 'tok-old');
      reload();
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'recovered',
        source: 'stored',
      });
      expect(refresh).toHaveBeenCalledWith(FAM, 'tok-old');
    });

    it('an unstored token moved from the old session store counts as an earlier session', async () => {
      const h = harness();
      sessionStorage.setItem(`beanies:planToken:pending:${FAM}`, 'tok-tab');
      refresh.mockResolvedValueOnce({ changed: false, tokenOk: true });
      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'recovered',
        source: 'stored',
      });
      expect(refresh).toHaveBeenCalledWith(FAM, 'tok-tab');
    });

    it('a check with no verdict (no_row) writes nothing and keeps the candidate', async () => {
      const h = harness({ trigger: 'plan_page' });
      rememberUnstoredToken(FAM, 'tok-kept');
      h.file.token = 'tok-file';
      refresh.mockResolvedValueOnce({ changed: false, reason: 'no_row' });
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'nothing' });
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
      expect(readUnstoredToken(FAM)).toBe('tok-kept');
      expect(loggedActions()).toContain('token_check_inconclusive');
    });
  });

  // ── The history: step 5, the last source ──────────────────────────────────

  describe("the family file's history (the last source)", () => {
    const OK_ANSWER = { changed: false, tokenOk: true };
    const NO_ANSWER = { changed: false, tokenOk: false };

    it('a candidate is confirmed with the server BEFORE it is written; the device copy follows; told restored', async () => {
      const h = harness();
      h.file.history = ['tok-h1', 'tok-h0'];
      refresh.mockResolvedValueOnce(OK_ANSWER);
      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'recovered',
        source: 'history',
      });
      expect(h.pastPlanTokens).toHaveBeenCalledWith(FAM);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalledWith(FAM, 'tok-h1');
      expect(refresh.mock.invocationCallOrder[0]!).toBeLessThan(
        h.setPlanTokenFor.mock.invocationCallOrder[0]!
      );
      expect(h.setPlanTokenFor).toHaveBeenCalledWith(FAM, 'tok-h1');
      expect(readDeviceCopy(FAM)).toBe('tok-h1');
      expect(recoveredDetail()).toBe('history');
      // Allowlisted keys only (action, count, detail, kind, perf_duration_ms, perf_doc_changes).
      expect(historyEvents()).toEqual([
        {
          surface: 'billing-ui',
          level: 'info',
          context: {
            action: 'plan_token_history_searched',
            count: 2,
            perf_duration_ms: 210,
            perf_doc_changes: 1500,
            kind: 'auto',
          },
        },
        {
          surface: 'billing-ui',
          level: 'info',
          context: { action: 'plan_token_history_restored', count: 1, kind: 'auto' },
        },
      ]);
    });

    type Arrange = (h: ReturnType<typeof harness>) => void;
    it.each<[string, Arrange]>([
      ['an unstored token lands', () => rememberUnstoredToken(FAM, 'tok-kept')],
      [
        'a claim mints one',
        () => {
          saveCheckoutSession(FAM, SESSION, NOW);
          claim.mockResolvedValueOnce({ planToken: 'tok-claimed' });
        },
      ],
      [
        'the device copy is confirmed',
        () => {
          noteTokenInFamilyFile(FAM, 'tok-copy');
          refresh.mockResolvedValueOnce(OK_ANSWER);
        },
      ],
      [
        'a plan link waits',
        () => {
          holdLink();
          refresh.mockResolvedValueOnce(OK_ANSWER);
        },
      ],
      [
        'the file holds a token',
        (h) => {
          h.file.token = 'tok-file';
        },
      ],
      [
        'the family is not paid',
        (h) => {
          h.file.paid = false;
        },
      ],
    ])('is never searched when %s', async (_n, arrange) => {
      const h = harness({ trigger: 'plan_page' });
      h.file.history = ['tok-h1'];
      arrange(h);
      await recoverPlanToken(h.args);
      expect(h.pastPlanTokens).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalledWith(FAM, 'tok-h1');
    });

    it('comes after a stale device copy, never in the same run: the copy is checked, the history waits for the ONE re-run', async () => {
      vi.useFakeTimers();
      const late: RecoveryOutcome[] = [];
      const h = harness({ onLateOutcome: (o) => late.push(o) });
      h.file.history = ['tok-h1'];
      noteTokenInFamilyFile(FAM, 'tok-copy');
      refresh.mockResolvedValueOnce(NO_ANSWER);
      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'failed',
        step: 'history',
      });
      // One refresh per run: the copy's. The history was searched, so the line stays away.
      expect(refresh.mock.calls).toEqual([[FAM, 'tok-copy']]);
      expect(readDeviceCopy(FAM)).toBeNull();
      expect(hasRecoveryCandidate(FAM, null)).toBe(true);

      refresh.mockResolvedValueOnce(OK_ANSWER);
      await vi.advanceTimersByTimeAsync(RECHECK_DELAY_MS - 1);
      expect(refresh).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(refresh).toHaveBeenLastCalledWith(FAM, 'tok-h1');
      expect(late).toEqual([{ outcome: 'recovered', source: 'history' }]);
      expect(h.file.token).toBe('tok-h1');
      expect(h.pastPlanTokens).toHaveBeenCalledTimes(1);
    });

    it('a value the server already refused this session (the device copy) is not asked again', async () => {
      const h = harness();
      h.file.history = ['tok-copy'];
      noteTokenInFamilyFile(FAM, 'tok-copy');
      refresh.mockResolvedValueOnce(NO_ANSWER);
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'nothing' });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(hasRecoveryCandidate(FAM, null)).toBe(false);
      expect(historyEvents().map((e) => e.context)).toContainEqual({
        action: 'plan_token_history_none_valid',
        count: 1,
        kind: 'auto',
      });
    });

    it.each([
      ['refuses', NO_ANSWER, ['tok-h1', 'tok-h2', 'tok-h3']],
      ['is throttled on', { throttled: true }, ['tok-h1', 'tok-h1', 'tok-h2', 'tok-h3']],
    ])(
      'three candidates, the third valid: run one %s the first, the chain asks one per window and lands the third',
      async (_n, firstAnswer, asked) => {
        vi.useFakeTimers();
        const late: RecoveryOutcome[] = [];
        const h = harness({ onLateOutcome: (o) => late.push(o) });
        h.file.history = ['tok-h1', 'tok-h2', 'tok-h3'];
        refresh.mockImplementation(async (_f: string, t: string) =>
          t === 'tok-h3' ? OK_ANSWER : NO_ANSWER
        );
        refresh.mockResolvedValueOnce(firstAnswer);

        await expect(recoverPlanToken(h.args)).resolves.toEqual({
          outcome: 'failed',
          step: 'history',
        });
        expect(refresh).toHaveBeenCalledTimes(1);
        // Every re-run asks one candidate, never inside the server's throttle window.
        for (let n = 2; n <= asked.length; n++) {
          expect(hasRecoveryCandidate(FAM, null)).toBe(true);
          await vi.advanceTimersByTimeAsync(RECHECK_DELAY_MS - 1);
          expect(refresh).toHaveBeenCalledTimes(n - 1);
          await vi.advanceTimersByTimeAsync(1);
          expect(refresh).toHaveBeenCalledTimes(n);
        }
        expect(refresh.mock.calls.map((c) => c[1])).toEqual(asked);
        expect(late.at(-1)).toEqual({ outcome: 'recovered', source: 'history' });
        expect(h.setPlanTokenFor.mock.calls).toEqual([[FAM, 'tok-h3']]);
        expect(vi.getTimerCount()).toBe(0);
        expect(historyEvents().at(-1)?.context).toMatchObject({
          action: 'plan_token_history_restored',
          count: 3,
        });
        const logged = JSON.stringify([logEvent.mock.calls, reportError.mock.calls]);
        expect(logged).not.toContain('tok-h');
      }
    );

    it('every candidate refused: the chain asks each in turn and ends; nothing written, the line shows', async () => {
      vi.useFakeTimers();
      const late: RecoveryOutcome[] = [];
      const h = harness({ trigger: 'plan_page', onLateOutcome: (o) => late.push(o) });
      h.file.history = ['tok-bad-1', 'tok-bad-2', 'tok-bad-3'];
      refresh.mockResolvedValue(NO_ANSWER);

      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'failed',
        step: 'history',
      });
      await vi.advanceTimersByTimeAsync(10 * RECHECK_DELAY_MS);
      expect(late).toEqual([{ outcome: 'failed', step: 'history' }, { outcome: 'nothing' }]);
      expect(refresh.mock.calls.map((c) => c[1])).toEqual(['tok-bad-1', 'tok-bad-2', 'tok-bad-3']);
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
      // Nothing left to ask: `needsReconnect` is `!usable && !hasRecoveryCandidate`, so it shows.
      expect(hasRecoveryCandidate(FAM, null)).toBe(false);

      // Settled for the session: no search, no check, no second "none valid".
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'nothing' });
      expect(refresh).toHaveBeenCalledTimes(3);
      expect(h.pastPlanTokens).toHaveBeenCalledTimes(1);
      expect(loggedActions().filter((x) => x === 'plan_token_history_none_valid')).toHaveLength(1);
    });

    it('a family switch mid-chain stops it: nothing written, nothing more scheduled; the family back, it goes on', async () => {
      vi.useFakeTimers();
      const late: RecoveryOutcome[] = [];
      const h = harness({ onLateOutcome: (o) => late.push(o) });
      h.file.history = ['tok-h1', 'tok-h2', 'tok-h3'];
      refresh.mockResolvedValueOnce(NO_ANSWER).mockImplementationOnce(async () => {
        h.file.active = OTHER;
        return OK_ANSWER;
      });
      await recoverPlanToken(h.args);
      await vi.advanceTimersByTimeAsync(10 * RECHECK_DELAY_MS);
      expect(late).toEqual([{ outcome: 'deferred' }]);
      expect(refresh.mock.calls.map((c) => c[1])).toEqual(['tok-h1', 'tok-h2']);
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
      expect(h.file.token).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
      expect(loggedActions()).toContain('plan_token_recovery_deferred');

      // Back on the family: the released latch lets the automatic run land the unrefused one.
      h.file.active = FAM;
      refresh.mockResolvedValueOnce(OK_ANSWER);
      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'recovered',
        source: 'history',
      });
      expect(h.setPlanTokenFor.mock.calls).toEqual([[FAM, 'tok-h2']]);
    });

    it('a refused candidate gives way to a good one on the one re-run', async () => {
      vi.useFakeTimers();
      const late: RecoveryOutcome[] = [];
      const h = harness({ onLateOutcome: (o) => late.push(o) });
      h.file.history = ['tok-bad', 'tok-good'];
      refresh.mockResolvedValueOnce(NO_ANSWER).mockResolvedValueOnce(OK_ANSWER);
      await recoverPlanToken(h.args);
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(RECHECK_DELAY_MS);
      expect(late).toEqual([{ outcome: 'recovered', source: 'history' }]);
      expect(h.setPlanTokenFor.mock.calls).toEqual([[FAM, 'tok-good']]);
      expect(historyEvents().at(-1)?.context).toMatchObject({
        action: 'plan_token_history_restored',
        count: 2,
      });
    });

    it.each([
      ['throttled', () => refresh.mockResolvedValue({ throttled: true })],
      ['failed', () => refresh.mockRejectedValue(new BillingApiError('network', 0))],
    ])(
      'a %s check keeps the candidate; the chain asks again each window and ends at its bound, the line then shows',
      async (_n, arrange) => {
        vi.useFakeTimers();
        const late: RecoveryOutcome[] = [];
        const h = harness({ onLateOutcome: (o) => late.push(o) });
        h.file.history = ['tok-h1', 'tok-h2', 'tok-h3'];
        arrange();
        await expect(recoverPlanToken(h.args)).resolves.toEqual({
          outcome: 'failed',
          step: 'history',
        });
        await vi.advanceTimersByTimeAsync(3 * HISTORY_RERUNS * RECHECK_DELAY_MS);
        // The first run plus the bound, every one asking the same candidate: none was consumed.
        expect(refresh.mock.calls.map((c) => c[1])).toEqual(
          Array(1 + HISTORY_RERUNS).fill('tok-h1')
        );
        expect(late).toEqual(Array(HISTORY_RERUNS).fill({ outcome: 'failed', step: 'history' }));
        expect(vi.getTimerCount()).toBe(0);
        expect(loggedActions().filter((x) => x === 'plan_token_history_spent')).toHaveLength(1);
        expect(historyEvents().at(-1)).toEqual({
          surface: 'billing-ui',
          level: 'warn',
          context: { action: 'plan_token_history_spent', count: 3, kind: 'auto' },
        });
        // Spent: what is left counts as nothing, so the reconnect line shows.
        expect(hasRecoveryCandidate(FAM, null)).toBe(false);
        // Still kept: a visit checks it, and it lands.
        refresh.mockReset().mockResolvedValueOnce(OK_ANSWER);
        await expect(recoverPlanToken({ ...h.args, trigger: 'plan_page' })).resolves.toEqual({
          outcome: 'recovered',
          source: 'history',
        });
        expect(h.pastPlanTokens).toHaveBeenCalledTimes(1);
      }
    );

    it('a family switch during the search writes nothing, checks nothing, and releases the latch', async () => {
      const h = harness();
      h.file.history = ['tok-h1'];
      h.pastPlanTokens.mockImplementationOnce(async () => {
        h.file.active = OTHER;
        return { familyMatch: true, tokens: ['tok-h1'], changes: 10, durationMs: 1 };
      });
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'deferred' });
      expect(refresh).not.toHaveBeenCalled();
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
      expect(loggedActions()).toContain('plan_token_recovery_deferred');

      // Back on the family: the automatic run runs again and lands it, with no second search.
      h.file.active = FAM;
      refresh.mockResolvedValueOnce(OK_ANSWER);
      await expect(recoverPlanToken(h.args)).resolves.toEqual({
        outcome: 'recovered',
        source: 'history',
      });
      expect(h.pastPlanTokens).toHaveBeenCalledTimes(1);
    });

    it('a family switch during the check writes nothing and keeps the candidate', async () => {
      const h = harness();
      h.file.history = ['tok-h1'];
      refresh.mockImplementationOnce(async () => {
        h.file.active = OTHER;
        return OK_ANSWER;
      });
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'deferred' });
      expect(h.setPlanTokenFor).not.toHaveBeenCalled();
      expect(hasRecoveryCandidate(FAM, null)).toBe(true);
    });

    it("the worker holding another family's document: nothing read, nothing kept, the next run asks again", async () => {
      const h = harness({ trigger: 'plan_page' });
      h.pastPlanTokens.mockResolvedValueOnce({
        familyMatch: false,
        tokens: [],
        changes: 0,
        durationMs: 0,
      });
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'nothing' });
      expect(historyEvents()[0]?.context).toMatchObject({
        action: 'plan_token_history_searched',
        detail: 'family_mismatch',
      });
      h.file.history = ['tok-h1'];
      refresh.mockResolvedValueOnce(OK_ANSWER);
      await expect(recoverPlanToken(h.args)).resolves.toMatchObject({ source: 'history' });
      expect(h.pastPlanTokens).toHaveBeenCalledTimes(2);
    });

    it('a failed read is reported once as a warning and not repeated this session', async () => {
      const h = harness({ trigger: 'plan_page' });
      h.pastPlanTokens.mockRejectedValueOnce(new Error('worker timeout'));
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'nothing' });
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'billing-ui',
          severity: 'warning',
          context: { action: 'plan_token_history_failed', kind: 'plan_page' },
        })
      );
      await recoverPlanToken(h.args);
      expect(h.pastPlanTokens).toHaveBeenCalledTimes(1);
    });

    it('no history: nothing asked, the reconnect line as today, searched once per session', async () => {
      const h = harness();
      expect(hasRecoveryCandidate(FAM, null)).toBe(false);
      await expect(recoverPlanToken(h.args)).resolves.toEqual({ outcome: 'nothing' });
      await recoverPlanToken({ ...h.args, trigger: 'plan_page' });
      expect(refresh).not.toHaveBeenCalled();
      expect(hasRecoveryCandidate(FAM, null)).toBe(false);
      expect(h.pastPlanTokens).toHaveBeenCalledTimes(1);
      expect(historyEvents().map((e) => e.context?.action)).toEqual([
        'plan_token_history_searched',
      ]);
      expect(historyEvents()[0]?.context?.count).toBe(0);
    });

    it('never logs a history token', async () => {
      vi.useFakeTimers();
      const h = harness();
      h.file.history = ['tok-hist-secret-bad', 'tok-hist-secret-good'];
      refresh.mockResolvedValueOnce(NO_ANSWER).mockResolvedValueOnce(OK_ANSWER);
      await recoverPlanToken(h.args);
      await vi.advanceTimersByTimeAsync(RECHECK_DELAY_MS);
      expect(h.file.token).toBe('tok-hist-secret-good');
      const logged = JSON.stringify([logEvent.mock.calls, reportError.mock.calls]);
      expect(logged).not.toContain('tok-hist-secret');
    });
  });
});
