/**
 * The OAuth proxy refusing THIS BUILD (stale-file protection, plan 2026-12-11 R1.4).
 *
 * A refused build must not retry (the same build is refused again), must not delete its refresh
 * token (the token is fine), must not count toward the reconnect escalation and must not raise
 * the reconnect surface (the code exchange is refused the same way). The token getters hand the
 * caller an error `classifyDriveFailure` names `APP_TOO_OLD`, the update banner.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('../pkce', () => ({
  generateCodeVerifier: vi.fn(() => 'mock-code-verifier-abc123'),
  generateCodeChallenge: vi.fn(async () => 'mock-code-challenge-xyz789'),
}));

vi.mock('../oauthProxy', () => ({
  exchangeCodeForTokens: vi.fn(),
  refreshAccessToken: vi.fn(),
}));

vi.mock('@/services/sync/fileHandleStore', () => ({
  storeGoogleRefreshToken: vi.fn(async () => {}),
  getGoogleRefreshToken: vi.fn(async () => null),
  clearGoogleRefreshToken: vi.fn(async () => {}),
  clearProviderConfig: vi.fn(async () => {}),
  getLastGoogleAccount: vi.fn(() => null),
  setLastGoogleAccount: vi.fn(() => {}),
  clearLastGoogleAccount: vi.fn(() => {}),
}));

vi.mock('@/services/indexeddb/database', () => ({
  getActiveFamilyId: vi.fn(() => null),
}));

vi.mock('@/services/telemetry', () => ({ logEvent: vi.fn() }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('../googleRevoke', () => ({
  revokeGrant: vi.fn(async () => ({ ok: true, reason: 'revoked' })),
  logTokenLifecycle: vi.fn(),
}));

/** Exactly what `oauthProxy.refreshAccessToken` throws for the proxy's 426. */
const REFUSAL =
  "Token refresh failed: HTTP 426 — app_update_required: This version of beanies.family is too old to save your family's data safely. Please reload the page or update the app to keep saving.";

let googleAuth: typeof import('../googleAuth');

async function refreshMock() {
  const { refreshAccessToken } = await import('../oauthProxy');
  return refreshAccessToken as ReturnType<typeof vi.fn>;
}

async function bindFamilyWithToken(): Promise<void> {
  const { getGoogleRefreshToken } = await import('@/services/sync/fileHandleStore');
  (getGoogleRefreshToken as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
    token: 'stored-refresh-token',
    issuedAt: null,
  });
  await googleAuth.initializeAuth('family-123');
}

describe('googleAuth: the proxy refuses this build (app_update_required)', () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.resetAllMocks();
    try {
      sessionStorage.removeItem('beanies_silent_refresh_failures');
    } catch {
      // Some runners don't expose sessionStorage; harmless.
    }
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id');
    googleAuth = await import('../googleAuth');
  });

  afterEach(() => {
    googleAuth?.__resetWakeListenerForTesting?.();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('asks the proxy once, keeps the token, raises nothing, and records why', async () => {
    await bindFamilyWithToken();
    const refresh = await refreshMock();
    refresh.mockRejectedValue(new Error(REFUSAL));
    const onPermanent = vi.fn();
    const onExpired = vi.fn();
    googleAuth.onTokenPermanentlyExpired(onPermanent);
    googleAuth.onTokenExpired(onExpired);

    // No fake timers: a retry would sleep 1.5 s and time the test out.
    expect(await googleAuth.attemptSilentRefresh()).toBeNull();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(googleAuth.hasRefreshToken()).toBe(true);
    const { clearGoogleRefreshToken } = await import('@/services/sync/fileHandleStore');
    expect(clearGoogleRefreshToken).not.toHaveBeenCalled();
    expect(onPermanent).not.toHaveBeenCalled();
    expect(onExpired).not.toHaveBeenCalled();
    expect(googleAuth.wasRefusedAsAppTooOld()).toBe(true);
    const diag = googleAuth.getLastSilentRefreshDiagnostics();
    expect(diag).toMatchObject({ reason: 'app-update-required', hadRefreshToken: true });
    expect(diag?.attempts).toHaveLength(1);
    expect(diag?.attempts[0]?.classification).toBe('app-update-required');
  });

  it('never escalates, however many times it is asked after the refusal', async () => {
    await bindFamilyWithToken();
    const refresh = await refreshMock();
    refresh.mockRejectedValue(new Error(REFUSAL));
    const onPermanent = vi.fn();
    googleAuth.onTokenPermanentlyExpired(onPermanent);

    // Past both thresholds (2 rejections, 6 transient exhaustions).
    for (let i = 0; i < 8; i++) await googleAuth.attemptSilentRefresh();

    expect(onPermanent).not.toHaveBeenCalled();
    expect(googleAuth.hasRefreshToken()).toBe(true);
  });

  // D1 (browser walk, 2026-12-12): refused mid-session, the proxy received a refresh every ~10 s
  // (the file poll) and the app sat on "Saved". One refusal is a terminal state for the session.
  it('after one refusal nothing asks the proxy again this session (poll, save, probe, consent)', async () => {
    await bindFamilyWithToken();
    const refresh = await refreshMock();
    refresh.mockRejectedValue(new Error(REFUSAL));
    const { exchangeCodeForTokens } = await import('../oauthProxy');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    expect(await googleAuth.attemptSilentRefresh()).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);

    // Six poll ticks and a save's token fetch: each answers from the latch.
    for (let i = 0; i < 6; i++) {
      await expect(googleAuth.getValidTokenSilent()).rejects.toThrow(/app_update_required/);
    }
    expect(await googleAuth.tryGetSilentToken()).toBeNull();
    expect(
      await googleAuth.tryCandidateRefreshToken(
        'family-123',
        { token: 'mirrored-token', issuedAt: null },
        googleAuth.getSessionEpoch()
      )
    ).toEqual({ outcome: 'transient', errorCode: 'app_update_required' });
    // A consent screen would end in an exchange refused the same way: none opens.
    await expect(googleAuth.requestAccessToken({ forceConsent: true })).rejects.toThrow(
      /app_update_required/
    );
    expect(googleAuth.willOpenConsentPopup({ forceConsent: true })).toBe(false);

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(exchangeCodeForTokens).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(googleAuth.wasRefusedAsAppTooOld()).toBe(true);
    expect(googleAuth.getLastSilentRefreshDiagnostics()?.reason).toBe('app-update-required');
  });

  it('drops the cached access token at the refusal, so saving stops with the banner', async () => {
    await bindFamilyWithToken();
    // The scheduled pre-expiry refresh runs while the access token still has minutes left.
    googleAuth.__setTokenForTesting('still-valid', Date.now() + 4 * 60_000);
    (await refreshMock()).mockRejectedValue(new Error(REFUSAL));

    await googleAuth.attemptSilentRefresh();

    expect(googleAuth.isTokenValid()).toBe(false);
    await expect(googleAuth.getValidTokenSilent()).rejects.toThrow(/app_update_required/);
  });

  it('tells onAppUpdateRequired subscribers once per session, whichever path met it', async () => {
    await bindFamilyWithToken();
    (await refreshMock()).mockRejectedValue(new Error(REFUSAL));
    const onRefused = vi.fn();
    googleAuth.onAppUpdateRequired(onRefused);

    await googleAuth.attemptSilentRefresh();
    await googleAuth.getValidTokenSilent().catch(() => {});
    expect(onRefused).toHaveBeenCalledTimes(1);

    // A new session asks once more and, refused again, tells the subscribers again.
    await googleAuth.clearGoogleSessionState({ clearLocalTokens: false });
    await bindFamilyWithToken();
    await googleAuth.attemptSilentRefresh();
    expect(onRefused).toHaveBeenCalledTimes(2);
  });

  it('logs app_update_required once per session on google-auth, as a warning', async () => {
    await bindFamilyWithToken();
    (await refreshMock()).mockRejectedValue(new Error(REFUSAL));

    await googleAuth.attemptSilentRefresh();
    await googleAuth.attemptSilentRefresh();

    const { logEvent } = await import('@/services/telemetry');
    const refusals = vi
      .mocked(logEvent)
      .mock.calls.filter(([e]) => e.context?.action === 'app_update_required');
    expect(refusals).toHaveLength(1);
    expect(refusals[0]?.[0]).toMatchObject({
      level: 'warn',
      surface: 'google-auth',
      context: { action: 'app_update_required', detail: 'refresh' },
    });
    const { reportError } = await import('@/utils/errorReporter');
    expect(reportError).not.toHaveBeenCalled();
  });

  it('getValidTokenSilent throws an error the pod-access banner names APP_TOO_OLD', async () => {
    await bindFamilyWithToken();
    (await refreshMock()).mockRejectedValue(new Error(REFUSAL));
    const { classifyDriveFailure } = await import('@/utils/podAccess');

    const err = await googleAuth.getValidTokenSilent().then(
      () => null,
      (e: unknown) => e
    );

    expect(err).toBeInstanceOf(googleAuth.TokenExpiredError);
    // The class contract every auth-transient classifier reads is kept.
    expect((err as Error).message).toMatch(/silent refresh failed/i);
    expect((err as Error).message).toContain('app_update_required');
    expect(classifyDriveFailure(err)).toBe('APP_TOO_OLD');
  });

  it('getValidToken does not open a consent popup the proxy would refuse anyway', async () => {
    await bindFamilyWithToken();
    (await refreshMock()).mockRejectedValue(new Error(REFUSAL));
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    await expect(googleAuth.getValidToken()).rejects.toThrow(/app_update_required/);

    expect(open).not.toHaveBeenCalled();
    const { exchangeCodeForTokens } = await import('../oauthProxy');
    expect(exchangeCodeForTokens).not.toHaveBeenCalled();
  });

  it('a new session asks the proxy again (an operator lowered the floor, or the app updated)', async () => {
    await bindFamilyWithToken();
    const refresh = await refreshMock();
    refresh.mockRejectedValueOnce(new Error(REFUSAL));
    await googleAuth.attemptSilentRefresh();
    expect(googleAuth.wasRefusedAsAppTooOld()).toBe(true);

    await googleAuth.clearGoogleSessionState({ clearLocalTokens: false });
    expect(googleAuth.wasRefusedAsAppTooOld()).toBe(false);
    await bindFamilyWithToken();
    refresh.mockResolvedValueOnce({
      access_token: 'fresh',
      expires_in: 3600,
      token_type: 'Bearer',
    });
    expect(await googleAuth.attemptSilentRefresh()).toBe('fresh');
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(googleAuth.wasRefusedAsAppTooOld()).toBe(false);
  });

  it('an acquired token clears the refusal (the proxy accepts this build again)', async () => {
    await bindFamilyWithToken();
    (await refreshMock()).mockRejectedValueOnce(new Error(REFUSAL));
    await googleAuth.attemptSilentRefresh();
    expect(googleAuth.wasRefusedAsAppTooOld()).toBe(true);

    await googleAuth.__notifyTokenAcquiredForTesting('fresh', true, googleAuth.getSessionEpoch());

    expect(googleAuth.wasRefusedAsAppTooOld()).toBe(false);
  });

  // D3 (browser walk, 2026-12-12): one join tap ran two authorization requests and two refused
  // token calls. A joiner whose Google account already holds the grant gets a code from the
  // hidden prompt=none frame; its refused exchange was swallowed as "non-critical" and the
  // consent popup then ran a second exchange the proxy refused the same way.
  it('a refused silent auth-code exchange loads no consent screen and makes no second exchange', async () => {
    const { exchangeCodeForTokens } = await import('../oauthProxy');
    vi.mocked(exchangeCodeForTokens).mockRejectedValue(
      new Error(REFUSAL.replace('Token refresh failed', 'Token exchange failed'))
    );
    const popup = { closed: false, close: vi.fn(), location: { href: '' } };
    popup.close.mockImplementation(() => {
      popup.closed = true;
    });
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    // The hidden frame: Google answers with a code at once, and the frame is never really loaded.
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      queueMicrotask(() =>
        window.dispatchEvent(
          new MessageEvent('message', {
            origin: window.location.origin,
            data: { type: 'oauth-callback', code: 'silent-code' },
          })
        )
      );
      return node;
    });

    await expect(googleAuth.requestAccessToken({ offlineAccess: true })).rejects.toThrow(
      /app_update_required/
    );

    expect(exchangeCodeForTokens).toHaveBeenCalledTimes(1);
    expect(popup.location.href).toBe(''); // the consent screen never loaded
    expect(popup.close).toHaveBeenCalled();
    expect(googleAuth.wasRefusedAsAppTooOld()).toBe(true);
  });

  it('a plain transient failure still reads as an ordinary TokenExpiredError', async () => {
    await bindFamilyWithToken();
    (await refreshMock()).mockRejectedValue(new Error('Token refresh failed: network error'));
    vi.useFakeTimers();
    try {
      const failing = googleAuth.getValidTokenSilent().then(
        () => null,
        (e: unknown) => e
      );
      await vi.advanceTimersByTimeAsync(22_500);
      const err = await failing;
      expect(googleAuth.wasRefusedAsAppTooOld()).toBe(false);
      expect((err as Error).message).not.toContain('app_update_required');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a refused code exchange is logged once on google-auth and rethrown unchanged', async () => {
    const { exchangeCodeForTokens } = await import('../oauthProxy');
    const exchangeRefusal = REFUSAL.replace('Token refresh failed', 'Token exchange failed');
    vi.mocked(exchangeCodeForTokens).mockRejectedValue(new Error(exchangeRefusal));

    // Two redirect returns in one session: the event is once per session, like the refresh's.
    for (let i = 0; i < 2; i++) {
      sessionStorage.setItem(googleAuth.REDIRECT_AUTH_CODE_KEY, `code-${i}`);
      await expect(googleAuth.completeRedirectAuth()).rejects.toThrow(exchangeRefusal);
    }

    const { logEvent } = await import('@/services/telemetry');
    const refusals = vi
      .mocked(logEvent)
      .mock.calls.filter(([e]) => e.context?.action === 'app_update_required');
    expect(refusals).toHaveLength(1);
    expect(refusals[0]?.[0]).toMatchObject({
      level: 'warn',
      surface: 'google-auth',
      context: { action: 'app_update_required', detail: 'exchange' },
    });
    const { reportError } = await import('@/utils/errorReporter');
    expect(reportError).not.toHaveBeenCalled();
  });

  it('an ordinary exchange failure is not logged as a refusal', async () => {
    const { exchangeCodeForTokens } = await import('../oauthProxy');
    vi.mocked(exchangeCodeForTokens).mockRejectedValue(
      new Error('Token exchange failed: HTTP 400 — invalid_grant: Bad Request')
    );
    sessionStorage.setItem(googleAuth.REDIRECT_AUTH_CODE_KEY, 'code-x');
    await expect(googleAuth.completeRedirectAuth()).rejects.toThrow(/invalid_grant/);

    const { logEvent } = await import('@/services/telemetry');
    expect(
      vi.mocked(logEvent).mock.calls.filter(([e]) => e.context?.action === 'app_update_required')
    ).toHaveLength(0);
  });

  // L1 (second review, 2026-12-12): the latch was permanent for the page, so a floor set too high
  // and then lowered left an always-on device unable to save until someone reloaded it.
  describe('the latch lets one probe through (L1)', () => {
    const MIN = 60_000;
    const FRESH = { access_token: 'fresh', expires_in: 3600, token_type: 'Bearer' };

    afterEach(() => {
      vi.useRealTimers();
    });

    async function refuseOnce(): Promise<ReturnType<typeof vi.fn>> {
      await bindFamilyWithToken();
      const refresh = await refreshMock();
      refresh.mockRejectedValue(new Error(REFUSAL));
      expect(await googleAuth.attemptSilentRefresh()).toBeNull();
      expect(refresh).toHaveBeenCalledTimes(1);
      return refresh;
    }

    it('asks the proxy again no sooner than 10 minutes, and an accepted probe clears the latch', async () => {
      vi.useFakeTimers();
      const refresh = await refuseOnce();
      const acquired = vi.fn();
      googleAuth.onTokenAcquired(acquired);

      // The poll and the saves keep asking: every answer is local until the interval runs out.
      await vi.advanceTimersByTimeAsync(10 * MIN - 1_000);
      await expect(googleAuth.getValidTokenSilent()).rejects.toThrow(/app_update_required/);
      expect(refresh).toHaveBeenCalledTimes(1);

      refresh.mockResolvedValueOnce(FRESH);
      await vi.advanceTimersByTimeAsync(1_000);

      expect(refresh).toHaveBeenCalledTimes(2);
      expect(googleAuth.wasRefusedAsAppTooOld()).toBe(false);
      expect(await googleAuth.getValidTokenSilent()).toBe('fresh');
      await vi.waitFor(() => expect(acquired).toHaveBeenCalled());
    });

    it('a refused probe waits longer before the next (10, then 20 minutes), never the poll cadence', async () => {
      vi.useFakeTimers();
      const refresh = await refuseOnce();

      await vi.advanceTimersByTimeAsync(10 * MIN);
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(googleAuth.wasRefusedAsAppTooOld()).toBe(true);

      await vi.advanceTimersByTimeAsync(20 * MIN - 1_000);
      expect(refresh).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(refresh).toHaveBeenCalledTimes(3);
    });

    it('the update tap lets one probe through at once; taps in flight share it', async () => {
      const refresh = await refuseOnce();
      refresh.mockResolvedValueOnce(FRESH);

      const [a, b] = await Promise.all([
        googleAuth.probeAppUpdateRefusal('tap'),
        googleAuth.probeAppUpdateRefusal('tap'),
      ]);

      expect([a, b]).toEqual([true, true]);
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(googleAuth.wasRefusedAsAppTooOld()).toBe(false);
    });

    it('a tap the proxy still refuses keeps the latch and answers false', async () => {
      const refresh = await refuseOnce();

      expect(await googleAuth.probeAppUpdateRefusal('tap')).toBe(false);

      expect(refresh).toHaveBeenCalledTimes(2);
      expect(googleAuth.wasRefusedAsAppTooOld()).toBe(true);
      const { logEvent } = await import('@/services/telemetry');
      expect(logEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          level: 'info',
          surface: 'google-auth',
          context: { action: 'app-too-old-probe', detail: 'trigger=tap;outcome=refused' },
        })
      );
    });

    it('a new session cancels the pending probe', async () => {
      vi.useFakeTimers();
      const refresh = await refuseOnce();

      await googleAuth.clearGoogleSessionState({ clearLocalTokens: false });
      await vi.advanceTimersByTimeAsync(120 * MIN);

      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  it('tryCandidateRefreshToken: a refused probe is transient and mutates nothing', async () => {
    const refresh = await refreshMock();
    refresh.mockRejectedValue(new Error(REFUSAL));

    const result = await googleAuth.tryCandidateRefreshToken(
      'fam-1',
      { token: 'candidate-tok', issuedAt: 1234 },
      googleAuth.getSessionEpoch()
    );

    expect(result).toEqual({ outcome: 'transient', errorCode: 'app_update_required' });
    const { storeGoogleRefreshToken, clearGoogleRefreshToken } =
      await import('@/services/sync/fileHandleStore');
    expect(storeGoogleRefreshToken).not.toHaveBeenCalled();
    expect(clearGoogleRefreshToken).not.toHaveBeenCalled();
    // A designed refusal, logged once on google-auth, not a "probe could not complete" warning.
    const { reportError } = await import('@/utils/errorReporter');
    expect(reportError).not.toHaveBeenCalled();
    const { logEvent } = await import('@/services/telemetry');
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'google-auth',
        context: { action: 'app_update_required', detail: 'candidate-probe' },
      })
    );
  });
});
