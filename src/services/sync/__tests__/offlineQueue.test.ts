import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Capture the onTokenAcquired callback so tests can drive it directly,
// simulating a silent refresh succeeding in the auth layer.
const { tokenAcquiredCallbackHolder, whenRedirectAuthSettledMock } = vi.hoisted(() => ({
  tokenAcquiredCallbackHolder: {
    cb: null as (() => void) | null,
  },
  // Auth-readiness gate for the boot-adjacent flush triggers. Resolves
  // immediately by default (the common path: no redirect in flight).
  whenRedirectAuthSettledMock: vi.fn(async () => {}),
}));

vi.mock('@/services/google/googleAuth', () => {
  // Real-ish TokenExpiredError class so `instanceof` checks inside
  // `reportFlushFailure` match. Mirrors the production class shape
  // (name === 'TokenExpiredError', extends Error).
  class TokenExpiredErrorMock extends Error {
    constructor(message = 'Google access token expired and silent refresh failed') {
      super(message);
      this.name = 'TokenExpiredError';
    }
  }
  return {
    onTokenAcquired: vi.fn((cb: () => void) => {
      tokenAcquiredCallbackHolder.cb = cb;
      return () => {
        tokenAcquiredCallbackHolder.cb = null;
      };
    }),
    TokenExpiredError: TokenExpiredErrorMock,
    whenRedirectAuthSettled: whenRedirectAuthSettledMock,
  };
});

vi.mock('@/services/google/silentRefreshAlertContext', () => ({
  buildSilentRefreshAlertContext: vi.fn(() => ({
    silent_refresh_attempts: [
      {
        attempt: 1,
        durationMs: 50,
        classification: 'network',
        errorName: 'TypeError',
        errorMessage: 'Failed to fetch',
      },
    ],
    silent_refresh_had_refresh_token: true,
    silent_refresh_consecutive_failures: 1,
    page_hidden_for_ms: 30_000,
    visibility_state: 'visible',
    refresh_token_age_ms: null,
  })),
}));

vi.mock('@/utils/errorReporter', () => ({
  reportError: vi.fn(),
}));

const { logEventMock } = vi.hoisted(() => ({ logEventMock: vi.fn() }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: logEventMock }));

// Must reset modules between tests to clear module-level state
let offlineQueue: typeof import('../offlineQueue');

/**
 * Install a flush target for the TRIGGER tests below.
 *
 * ⚠️ THE QUEUE NO LONGER WRITES THE BYTES IT HOLDS. It asks the sync service to
 * RE-SAVE, which reads the remote, merges it and consults the lineage guard —
 * because replaying a payload serialized before the device went offline is what
 * let an offline peer silently revert a compaction for the whole family.
 *
 * These tests are about WHEN a flush runs (online, visible, token-acquired,
 * retry, de-duplication), not about what gets written, so the handler stands in
 * for the save and reports through the same spy. It forwards the queued content
 * only so the existing `toHaveBeenCalledWith(...)` assertions keep saying which
 * flush they observed.
 */
function installFlushTarget(write: ReturnType<typeof vi.fn<(c: unknown) => unknown>>): void {
  offlineQueue.setFlushProvider({ write } as unknown as Parameters<
    typeof offlineQueue.setFlushProvider
  >[0]);
  offlineQueue.setResaveHandler(async () => {
    await write('resaved');
    return true;
  });
}

describe('offlineQueue', () => {
  beforeEach(async () => {
    vi.resetModules();
    // Clear sessionStorage before each test
    sessionStorage.clear();
    tokenAcquiredCallbackHolder.cb = null;
    whenRedirectAuthSettledMock.mockClear();
    whenRedirectAuthSettledMock.mockImplementation(async () => {});
    // Fresh import to reset module state
    offlineQueue = await import('../offlineQueue');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    offlineQueue.clearQueue();
  });

  describe('enqueueOfflineSave', () => {
    it('marks queue as having a pending save', () => {
      expect(offlineQueue.hasPendingSave()).toBe(false);
      offlineQueue.enqueueOfflineSave();
      expect(offlineQueue.hasPendingSave()).toBe(true);
    });

    it('persists a small MARKER to sessionStorage, never the envelope bytes', () => {
      offlineQueue.enqueueOfflineSave('server');
      const raw = sessionStorage.getItem('beanies_offline_queue')!;
      expect(JSON.parse(raw)).toMatchObject({ v: 1, reason: 'server' });
      expect(raw.length).toBeLessThan(200);
    });

    it('replaces previously queued content', () => {
      offlineQueue.enqueueOfflineSave('network');
      offlineQueue.enqueueOfflineSave('auth');
      expect(JSON.parse(sessionStorage.getItem('beanies_offline_queue')!).reason).toBe('auth');
    });
  });

  describe('clearQueue', () => {
    it('clears in-memory queue', () => {
      offlineQueue.enqueueOfflineSave();
      offlineQueue.clearQueue();
      expect(offlineQueue.hasPendingSave()).toBe(false);
    });

    it('clears sessionStorage', () => {
      offlineQueue.enqueueOfflineSave();
      offlineQueue.clearQueue();
      expect(sessionStorage.getItem('beanies_offline_queue')).toBeNull();
    });
  });

  // L4 (browser re-walk, 2026-12-12): Clear Data while uploads were failing ("export, then
  // discard"). A save still in flight failed AFTER the clear and wrote the marker back, and the
  // next page's startup flush ran the save with no family key and reported it as an error.
  describe('a cleared session cannot be re-queued by a save still in flight (L4)', () => {
    const target = () =>
      ({ write: vi.fn() }) as unknown as Parameters<typeof offlineQueue.setFlushProvider>[0];

    it('an enqueue after the session-ending clear is dropped, until the next flush target attaches', () => {
      offlineQueue.setFlushProvider(target());
      offlineQueue.clearQueue({ endSession: true });

      offlineQueue.enqueueOfflineSave('auth'); // the export-then-discard save, failing late

      expect(offlineQueue.hasPendingSave()).toBe(false);
      expect(sessionStorage.getItem('beanies_offline_queue')).toBeNull();
      expect(logEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          level: 'info',
          surface: 'offline-queue',
          context: { action: 'enqueue-after-clear', detail: 'auth' },
        })
      );

      // The next session's provider attaches: its saves queue as before.
      offlineQueue.setFlushProvider(target());
      offlineQueue.enqueueOfflineSave('network');
      expect(offlineQueue.hasPendingSave()).toBe(true);
    });

    it('a plain clear (a failed create) keeps accepting saves', () => {
      offlineQueue.clearQueue();
      offlineQueue.enqueueOfflineSave('network');
      expect(offlineQueue.hasPendingSave()).toBe(true);
    });

    it('a flush with no family key to save with is deferred quietly: info, not an error, not counted', async () => {
      const { reportError } = await import('@/utils/errorReporter');
      vi.mocked(reportError).mockClear();
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
      offlineQueue.enqueueOfflineSave('auth');
      offlineQueue.setResaveHandler(vi.fn().mockResolvedValue('no-key'));

      offlineQueue.setFlushProvider(target()); // the startup flush

      await vi.waitFor(() =>
        expect(logEventMock).toHaveBeenCalledWith(
          expect.objectContaining({
            level: 'info',
            surface: 'offline-queue',
            context: { action: 'flush-deferred-no-key', detail: 'startup' },
          })
        )
      );
      expect(reportError).not.toHaveBeenCalled();
      // Kept: on an ordinary boot the key arrives, the deferred save lands and clears it.
      expect(offlineQueue.hasPendingSave()).toBe(true);
    });
  });

  describe('flushQueue', () => {
    it("returns 'nothing-to-flush' when no pending content", async () => {
      const result = await offlineQueue.flushQueue();
      expect(result).toBe('nothing-to-flush');
    });

    it("returns 'nothing-to-flush' when no flush provider", async () => {
      offlineQueue.enqueueOfflineSave();
      const result = await offlineQueue.flushQueue();
      expect(result).toBe('nothing-to-flush');
    });

    it('RE-SAVES rather than replaying the queued bytes, and clears the queue', async () => {
      // ⚠️ THE BEHAVIOUR THIS TEST USED TO PIN WAS THE BUG. It asserted
      // `write(queuedContent)` — a blind write of a payload serialized before
      // the device went offline, straight over whatever the family's file holds
      // now. That is how an offline peer silently reverted a compaction for the
      // whole family: it wrote around every guard, because all of them live in
      // the save path. The queue owns the FACT of unsaved work, not the bytes.
      const mockWrite = vi.fn().mockResolvedValue(undefined);
      const mockProvider = { write: mockWrite } as any;
      const resave = vi.fn().mockResolvedValue(true);
      offlineQueue.setFlushProvider(mockProvider);
      offlineQueue.setResaveHandler(resave);

      offlineQueue.enqueueOfflineSave();

      const result = await offlineQueue.flushQueue();

      expect(result).toBe('flushed');
      expect(resave).toHaveBeenCalledTimes(1);
      // The stale bytes are never written.
      expect(mockWrite).not.toHaveBeenCalled();
      expect(offlineQueue.hasPendingSave()).toBe(false);
      expect(sessionStorage.getItem('beanies_offline_queue')).toBeNull();
    });

    it('REFUSES to flush with no resave handler, rather than falling back to the old write', async () => {
      // A missing handler must not become a licence to replay stale bytes "just
      // this once" — that reintroduces the bug on exactly the paths nobody
      // watches. The work stays queued for the next trigger.
      const mockWrite = vi.fn().mockResolvedValue(undefined);
      // ⚠️ PROVIDER ONLY, DELIBERATELY NO HANDLER — that is what this pins.
      offlineQueue.setFlushProvider({ write: mockWrite } as unknown as Parameters<
        typeof offlineQueue.setFlushProvider
      >[0]);
      offlineQueue.enqueueOfflineSave();

      await expect(offlineQueue.flushQueue()).rejects.toThrow('no resave handler');

      expect(mockWrite).not.toHaveBeenCalled();
      expect(offlineQueue.hasPendingSave()).toBe(true);
      expect(sessionStorage.getItem('beanies_offline_queue')).not.toBeNull();
    });

    it("reports 'declined' — NOT 'nothing-to-flush' — when the save refuses", async () => {
      // ⚠️ THE TWO FALSES THAT WERE ONE. `flushQueue` used to answer `false` both
      // for "there was nothing to flush" and for "the save path declined and the
      // work is still stuck here", and `tryFlush` zeroed the failure streak on
      // ANY resolution — so a permanently declining resave never paged, on a
      // queue holding unsaved family data. The work must survive for a later
      // retry AND the outcome must be distinguishable from a no-op.
      offlineQueue.setFlushProvider({ write: vi.fn() } as any);
      // ⚠️ THIS HANDLER DOES NOT RE-QUEUE, and that is what makes it a decline
      // rather than an offline retry. A lineage block or a refused merge leaves
      // the pending content exactly as it was.
      offlineQueue.setResaveHandler(vi.fn().mockResolvedValue(false));
      offlineQueue.enqueueOfflineSave();

      expect(await offlineQueue.flushQueue()).toBe('declined');
      expect(offlineQueue.hasPendingSave()).toBe(true);
    });

    it('propagates the underlying error and keeps queue on flush failure', async () => {
      const resave = vi.fn().mockRejectedValue(new Error('Network error'));
      offlineQueue.setFlushProvider({ write: vi.fn() } as any);
      offlineQueue.setResaveHandler(resave);

      offlineQueue.enqueueOfflineSave();

      // flushQueue propagates the underlying error so the offline-queue-flush
      // surface can include the real cause in Slack.
      await expect(offlineQueue.flushQueue()).rejects.toThrow('Network error');

      expect(offlineQueue.hasPendingSave()).toBe(true);
      expect(sessionStorage.getItem('beanies_offline_queue')).not.toBeNull();
    });
  });

  describe('setFlushProvider auto-flush', () => {
    it('auto-flushes when pending content exists and online', async () => {
      offlineQueue.enqueueOfflineSave();

      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

      const mockWrite = vi.fn().mockResolvedValue(undefined);
      installFlushTarget(mockWrite);

      // Allow the async flushQueue to complete
      await vi.waitFor(() => expect(mockWrite).toHaveBeenCalledWith('resaved'));
      expect(offlineQueue.hasPendingSave()).toBe(false);
    });

    it('does not auto-flush when offline', () => {
      offlineQueue.enqueueOfflineSave();

      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });

      const mockWrite = vi.fn();
      installFlushTarget(mockWrite);

      expect(mockWrite).not.toHaveBeenCalled();

      // Restore
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    });
  });

  describe('a queue that will not drain must PAGE', () => {
    /**
     * ⚠️ THE ALERT THIS MODULE EXISTS TO RAISE, AND IT WAS SILENT. `tryFlush`
     * zeroed `consecutiveFlushFailures` on ANY resolution, and a declined resave
     * RESOLVES — so the streak never advanced, `reportFlushFailure` never ran,
     * and `#beanies-errors` never paged for a queue holding a family's unsaved
     * work. A throwing provider paged; a politely refusing save path did not.
     */
    it('advances the streak and pages when the save keeps DECLINING', async () => {
      const { reportError } = await import('@/utils/errorReporter');
      offlineQueue.setFlushProvider({ write: vi.fn() } as unknown as Parameters<
        typeof offlineQueue.setFlushProvider
      >[0]);
      offlineQueue.setResaveHandler(async () => false);
      offlineQueue.enqueueOfflineSave();

      window.dispatchEvent(new Event('online'));
      await new Promise((r) => setTimeout(r, 0));
      window.dispatchEvent(new Event('online'));
      await new Promise((r) => setTimeout(r, 0));

      const severities = vi.mocked(reportError).mock.calls.map((c) => c[0].severity);
      expect(vi.mocked(reportError)).toHaveBeenCalled();
      // Second consecutive failure crosses FLUSH_FAILURE_PAGE_THRESHOLD.
      expect(severities).toContain('critical');
      expect(offlineQueue.hasPendingSave()).toBe(true);
    });

    it('does NOT page when the save was simply still OFFLINE', async () => {
      // ⚠️ THE FALSE ALARM THE SPLIT EXISTS FOR, and it is the COMMON case. An
      // offline save resolves `false` too — the provider catches the network
      // error, calls `enqueueOfflineSave` again and returns `{queued:true}` — so
      // folding it into 'declined' paged `#beanies-errors` with a `critical` for
      // every offline user who backgrounded and returned twice. Detected without
      // guessing at `navigator.onLine`: the save re-queued during our own flush,
      // so the pending content is no longer what we started with.
      const { reportError } = await import('@/utils/errorReporter');
      vi.mocked(reportError).mockClear();

      offlineQueue.setFlushProvider({ write: vi.fn() } as unknown as Parameters<
        typeof offlineQueue.setFlushProvider
      >[0]);
      // ⚠️ THE SAME BYTES BACK, deliberately — that is what a real re-queue does
      // (the provider re-enqueues the serialized document it just tried to
      // write). A content comparison reads identical bytes as "nothing was
      // queued"; only a tick survives it.
      offlineQueue.setResaveHandler(async () => {
        offlineQueue.enqueueOfflineSave();
        return false;
      });
      offlineQueue.enqueueOfflineSave();

      window.dispatchEvent(new Event('online'));
      await new Promise((r) => setTimeout(r, 0));
      window.dispatchEvent(new Event('online'));
      await new Promise((r) => setTimeout(r, 0));

      expect(vi.mocked(reportError)).not.toHaveBeenCalled();
      // And the work is still held, which is the whole point of not reporting.
      expect(offlineQueue.hasPendingSave()).toBe(true);
    });

    it('does NOT page when there was simply nothing to flush', async () => {
      // ⚠️ THE FALSE PAGE THE SPLIT PREVENTS. `tryFlush`'s own `pendingContent`
      // check runs BEFORE the auth gate, so the only way to reach `flushQueue`
      // with an empty queue is for a sign-out to land INSIDE that gate — which
      // is exactly what this drives. Reporting it as a failure would manufacture
      // a critical page for a queue that is legitimately empty.
      const { reportError } = await import('@/utils/errorReporter');
      vi.mocked(reportError).mockClear();

      let releaseGate: () => void = () => {};
      whenRedirectAuthSettledMock.mockImplementationOnce(
        () => new Promise<void>((r) => (releaseGate = r))
      );
      offlineQueue.setFlushProvider({ write: vi.fn() } as unknown as Parameters<
        typeof offlineQueue.setFlushProvider
      >[0]);
      offlineQueue.setResaveHandler(async () => true);
      offlineQueue.enqueueOfflineSave();

      // An auth-gated trigger ('visible'), held open...
      Object.defineProperty(document, 'visibilityState', {
        value: 'visible',
        configurable: true,
      });
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((r) => setTimeout(r, 0));
      // ...a sign-out lands while it is held...
      offlineQueue.clearQueue();
      releaseGate();
      await new Promise((r) => setTimeout(r, 0));

      // ...and nothing was reported.
      expect(vi.mocked(reportError)).not.toHaveBeenCalled();
    });
  });

  describe('handleOnline retry', () => {
    it('retries after 5s on flush failure', async () => {
      vi.useFakeTimers();

      const mockWrite = vi.fn().mockRejectedValue(new Error('fail'));
      installFlushTarget(mockWrite);
      offlineQueue.enqueueOfflineSave();

      // Simulate online event
      window.dispatchEvent(new Event('online'));

      // Wait for the initial flush to fail
      await vi.advanceTimersByTimeAsync(0);

      expect(mockWrite).toHaveBeenCalledTimes(1);

      // Now make the write succeed for the retry
      mockWrite.mockResolvedValue(undefined);

      // Advance past the 5s retry
      await vi.advanceTimersByTimeAsync(5000);

      expect(mockWrite).toHaveBeenCalledTimes(2);

      vi.useRealTimers();
    });

    it('does not retry when queue is empty after flush', async () => {
      vi.useFakeTimers();

      const mockWrite = vi.fn().mockResolvedValue(undefined);
      installFlushTarget(mockWrite);
      offlineQueue.enqueueOfflineSave();

      window.dispatchEvent(new Event('online'));

      await vi.advanceTimersByTimeAsync(0);

      expect(mockWrite).toHaveBeenCalledTimes(1);

      // Advance past retry window — no retry should happen
      await vi.advanceTimersByTimeAsync(6000);
      expect(mockWrite).toHaveBeenCalledTimes(1);

      vi.useRealTimers();
    });

    it('clearQueue cancels pending retry timer', async () => {
      vi.useFakeTimers();

      const mockWrite = vi.fn().mockRejectedValue(new Error('fail'));
      installFlushTarget(mockWrite);
      offlineQueue.enqueueOfflineSave();

      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);

      // Clear queue (which calls stopListening → clears retry timer)
      offlineQueue.clearQueue();

      mockWrite.mockResolvedValue(undefined);
      await vi.advanceTimersByTimeAsync(6000);

      // Only the initial failed attempt
      expect(mockWrite).toHaveBeenCalledTimes(1);

      vi.useRealTimers();
    });
  });

  // ─── Recovery hooks (2026-05-08 regression fix) ───────────────────────────
  // The original queue retried only on the `online` window event. When
  // a queue got stuck because of an auth failure (token expired, network
  // was fine all along), there was no `online` event coming and the queue
  // sat forever. Two new recovery paths fix this:
  //   - onTokenAcquired (silent refresh succeeded → flush)
  //   - visibilitychange to visible (user returned to tab → flush)

  describe('tokenAcquired flush hook', () => {
    it('flushes queue when onTokenAcquired callback fires', async () => {
      const mockWrite = vi.fn().mockResolvedValue(undefined);
      installFlushTarget(mockWrite);
      offlineQueue.enqueueOfflineSave();

      // setFlushProvider auto-flushed (online), so clear the call history
      // and start from a known state.
      await Promise.resolve();
      mockWrite.mockClear();
      // Re-queue (auto-flush above cleared the queue if it succeeded)
      offlineQueue.enqueueOfflineSave();

      expect(tokenAcquiredCallbackHolder.cb).toBeTruthy();
      tokenAcquiredCallbackHolder.cb!();

      await vi.waitFor(() => expect(mockWrite).toHaveBeenCalledWith('resaved'));
    });

    it('does not flush after clearQueue removes the subscription', async () => {
      const mockWrite = vi.fn().mockResolvedValue(undefined);
      installFlushTarget(mockWrite);
      offlineQueue.enqueueOfflineSave();

      // Subscription registered via startListening above. Clear it.
      await Promise.resolve();
      offlineQueue.clearQueue();
      mockWrite.mockClear();

      // After clearQueue, the unsub was called — callback holder is null.
      expect(tokenAcquiredCallbackHolder.cb).toBeNull();
    });

    it('does not throw when provider is unset by the time the hook fires', () => {
      // Enqueue first to register the subscription, then never set a provider.
      offlineQueue.enqueueOfflineSave();

      expect(tokenAcquiredCallbackHolder.cb).toBeTruthy();
      // tryFlush bails on the no-provider check; must not throw.
      expect(() => tokenAcquiredCallbackHolder.cb!()).not.toThrow();
    });

    it('reports flush failures via reportError with the token-acquired reason', async () => {
      const { reportError } = await import('@/utils/errorReporter');
      // First enqueue with no provider so the subscription registers without
      // an immediate auto-flush triggering reportError.
      offlineQueue.enqueueOfflineSave();

      const mockWrite = vi.fn().mockRejectedValue(new Error('Network down'));
      // setFlushProvider auto-flushes if onLine; navigate around that by
      // forcing onLine=false during this attach window, then restore.
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      installFlushTarget(mockWrite);
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

      vi.mocked(reportError).mockClear();

      tokenAcquiredCallbackHolder.cb!();

      await vi.waitFor(() => {
        expect(reportError).toHaveBeenCalledWith(
          expect.objectContaining({
            surface: 'offline-queue-flush',
            message: 'flush rejected after token-acquired: Network down',
          })
        );
      });
    });

    it('forwards the underlying write error into the Slack alert', async () => {
      const { reportError } = await import('@/utils/errorReporter');
      offlineQueue.enqueueOfflineSave();

      const underlying = new Error('TokenExpiredError: Drive write failed');
      const mockWrite = vi.fn().mockRejectedValue(underlying);
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      installFlushTarget(mockWrite);
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

      vi.mocked(reportError).mockClear();
      tokenAcquiredCallbackHolder.cb!();

      await vi.waitFor(() => {
        expect(reportError).toHaveBeenCalledWith(
          expect.objectContaining({
            surface: 'offline-queue-flush',
            error: underlying,
          })
        );
      });
    });
  });

  // A `visible` flush fires on every tab return — including the one right after
  // an OAuth redirect, while `completeRedirectAuth` is still exchanging the code.
  // Writing then makes `getValidTokenSilent()` observe a half-initialised auth
  // layer, throw TokenExpiredError, and surface a reconnect prompt for a session
  // that was about to be healthy. See ADR-026 / commit ace9c417.
  describe('auth-readiness gate', () => {
    it('waits for redirect auth to settle before a `visible` flush', async () => {
      const order: string[] = [];
      let releaseGate!: () => void;
      whenRedirectAuthSettledMock.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            order.push('gate');
            releaseGate = () => resolve();
          })
      );
      const mockWrite = vi.fn().mockImplementation(async () => {
        order.push('write');
      });
      installFlushTarget(mockWrite);
      offlineQueue.enqueueOfflineSave();
      await Promise.resolve();
      mockWrite.mockClear();
      offlineQueue.enqueueOfflineSave();

      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await Promise.resolve();

      // The write must NOT have happened while auth was still settling.
      expect(mockWrite).not.toHaveBeenCalled();

      releaseGate();
      await vi.waitFor(() => expect(mockWrite).toHaveBeenCalled());
      expect(order).toEqual(['gate', 'write']);
    });

    it('does NOT gate a `token-acquired` flush (it would deadlock recovery)', async () => {
      const mockWrite = vi.fn().mockResolvedValue(undefined);
      installFlushTarget(mockWrite);
      offlineQueue.enqueueOfflineSave();
      await Promise.resolve();
      mockWrite.mockClear();
      whenRedirectAuthSettledMock.mockClear();
      offlineQueue.enqueueOfflineSave();

      tokenAcquiredCallbackHolder.cb?.();

      await vi.waitFor(() => expect(mockWrite).toHaveBeenCalled());
      expect(whenRedirectAuthSettledMock).not.toHaveBeenCalled();
    });

    it('a slow gate cannot admit a duplicate flush', async () => {
      let releaseGate!: () => void;
      whenRedirectAuthSettledMock.mockImplementation(
        () => new Promise<void>((resolve) => (releaseGate = () => resolve()))
      );
      const mockWrite = vi.fn().mockResolvedValue(undefined);
      installFlushTarget(mockWrite);
      offlineQueue.enqueueOfflineSave();
      await Promise.resolve();
      mockWrite.mockClear();
      offlineQueue.enqueueOfflineSave();

      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      document.dispatchEvent(new Event('visibilitychange'));
      document.dispatchEvent(new Event('visibilitychange'));

      releaseGate();
      await vi.waitFor(() => expect(mockWrite).toHaveBeenCalled());
      expect(mockWrite).toHaveBeenCalledTimes(1);
    });
  });

  describe('visibilitychange flush hook', () => {
    it('flushes queue when tab becomes visible', async () => {
      const mockWrite = vi.fn().mockResolvedValue(undefined);
      installFlushTarget(mockWrite);
      offlineQueue.enqueueOfflineSave();

      // Drain auto-flush.
      await Promise.resolve();
      mockWrite.mockClear();
      offlineQueue.enqueueOfflineSave();

      // Tab not hidden → visibility handler triggers a flush.
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));

      await vi.waitFor(() => expect(mockWrite).toHaveBeenCalledWith('resaved'));
    });

    it('does not flush when tab becomes hidden', async () => {
      const mockWrite = vi.fn().mockResolvedValue(undefined);
      installFlushTarget(mockWrite);
      offlineQueue.enqueueOfflineSave();

      await Promise.resolve();
      mockWrite.mockClear();
      offlineQueue.enqueueOfflineSave();

      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));

      // Wait one microtask cycle — should NOT have flushed.
      await Promise.resolve();
      expect(mockWrite).not.toHaveBeenCalled();
    });

    it('clearQueue removes the visibility listener', async () => {
      const mockWrite = vi.fn().mockResolvedValue(undefined);
      installFlushTarget(mockWrite);
      offlineQueue.enqueueOfflineSave();

      await Promise.resolve();
      offlineQueue.clearQueue();
      mockWrite.mockClear();

      // After clearing, dispatching visibilitychange should not trigger flush.
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));

      await Promise.resolve();
      expect(mockWrite).not.toHaveBeenCalled();
    });
  });

  describe('an AUTH re-queue is a stuck queue, not "still offline" (audit C4)', () => {
    it('counts toward the streak and pages at the threshold', async () => {
      const { reportError } = await import('@/utils/errorReporter');
      vi.mocked(reportError).mockClear();
      offlineQueue.setFlushProvider({ write: vi.fn() } as unknown as Parameters<
        typeof offlineQueue.setFlushProvider
      >[0]);
      // The provider re-queues with reason 'auth' when the token is rejected.
      offlineQueue.setResaveHandler(async () => {
        offlineQueue.enqueueOfflineSave('auth');
        return false;
      });
      offlineQueue.enqueueOfflineSave('auth');

      window.dispatchEvent(new Event('online'));
      await vi.waitFor(() => expect(vi.mocked(reportError)).toHaveBeenCalledTimes(1));
      window.dispatchEvent(new Event('online'));
      await vi.waitFor(() => expect(vi.mocked(reportError)).toHaveBeenCalledTimes(2));

      const calls = vi.mocked(reportError).mock.calls.map((c) => c[0]);
      expect(calls[1]!.severity).toBe('critical');
      expect((calls[0]!.error as Error).name).toBe('TokenExpiredError');
      expect(offlineQueue.hasPendingSave()).toBe(true);
    });
  });

  describe('sessionStorage marker', () => {
    it('rewrites a LEGACY envelope-bytes entry as a marker on load (frees the quota)', async () => {
      sessionStorage.setItem(
        'beanies_offline_queue',
        '{"version":"4.0","encryptedPayload":"AAAA"}'
      );
      vi.resetModules();
      const freshQueue = await import('../offlineQueue');
      expect(freshQueue.hasPendingSave()).toBe(true);
      expect(JSON.parse(sessionStorage.getItem('beanies_offline_queue')!)).toMatchObject({ v: 1 });
      freshQueue.clearQueue();
    });

    it('logs a quota failure instead of swallowing it', async () => {
      logEventMock.mockClear();
      const spy = logEventMock;
      const setItem = vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => {
        throw new DOMException('quota', 'QuotaExceededError');
      });
      try {
        offlineQueue.enqueueOfflineSave();
      } finally {
        setItem.mockRestore();
      }
      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'offline-queue',
          context: expect.objectContaining({
            action: 'session-persist-failed',
            error_code: 'QuotaExceededError',
          }),
        })
      );
      // Still queued in memory for this page's life.
      expect(offlineQueue.hasPendingSave()).toBe(true);
    });
  });

  describe('queue reasons are derived from the transient classifier (#127)', () => {
    async function reload(raw: string) {
      sessionStorage.setItem('beanies_offline_queue', raw);
      vi.resetModules();
      return import('../offlineQueue');
    }

    it("a persisted 'timeout' marker survives a reload (not degraded to 'network')", async () => {
      const queuedAt = '2026-10-06T06:12:00.000Z';
      const fresh = await reload(JSON.stringify({ v: 1, reason: 'timeout', queuedAt }));
      expect(fresh.hasPendingSave()).toBe(true);
      expect(JSON.parse(sessionStorage.getItem('beanies_offline_queue')!)).toEqual({
        v: 1,
        reason: 'timeout',
        queuedAt,
      });
      fresh.clearQueue();
    });

    it('every TRANSIENT_FAILURES member (and auth) round-trips', async () => {
      const { TRANSIENT_FAILURES } = await import('@/utils/transientFailure');
      expect(offlineQueue.QUEUE_REASONS).toEqual([...TRANSIENT_FAILURES, 'auth']);
      for (const reason of offlineQueue.QUEUE_REASONS) {
        const queuedAt = '2026-10-06T00:00:00.000Z';
        const fresh = await reload(JSON.stringify({ v: 1, reason, queuedAt }));
        expect(JSON.parse(sessionStorage.getItem('beanies_offline_queue')!)).toEqual({
          v: 1,
          reason,
          queuedAt,
        });
        fresh.clearQueue();
      }
    });

    it("an unknown reason still degrades to 'network' (and is still a queued save)", async () => {
      const fresh = await reload(
        JSON.stringify({ v: 1, reason: 'throttle', queuedAt: '2026-10-06T00:00:00.000Z' })
      );
      expect(fresh.hasPendingSave()).toBe(true);
      expect(JSON.parse(sessionStorage.getItem('beanies_offline_queue')!).reason).toBe('network');
      fresh.clearQueue();
    });

    it('keeps the FIRST queuedAt across re-enqueues; the newest reason still wins', () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(new Date('2026-10-06T06:12:00.000Z'));
        offlineQueue.enqueueOfflineSave('network');
        vi.setSystemTime(new Date('2026-10-06T06:15:00.000Z'));
        offlineQueue.enqueueOfflineSave('timeout');
        expect(JSON.parse(sessionStorage.getItem('beanies_offline_queue')!)).toMatchObject({
          reason: 'timeout',
          queuedAt: '2026-10-06T06:12:00.000Z',
        });
        // Drained → the next enqueue starts a new hold.
        offlineQueue.clearQueue();
        offlineQueue.enqueueOfflineSave('timeout');
        expect(JSON.parse(sessionStorage.getItem('beanies_offline_queue')!).queuedAt).toBe(
          '2026-10-06T06:15:00.000Z'
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([
      ['timeout', 'timeout-requeued'],
      ['network', 'requeued'],
      ['server', 'requeued'],
      ['auth', 'auth-rejected'],
    ] as const)("flushQueue(): a resave that re-queues as '%s' → '%s'", async (reason, outcome) => {
      offlineQueue.setFlushProvider({ write: vi.fn() } as unknown as Parameters<
        typeof offlineQueue.setFlushProvider
      >[0]);
      offlineQueue.setResaveHandler(async () => {
        offlineQueue.enqueueOfflineSave(reason);
        return false;
      });
      offlineQueue.enqueueOfflineSave('network');

      expect(await offlineQueue.flushQueue()).toBe(outcome);
      expect(offlineQueue.hasPendingSave()).toBe(true);
    });
  });

  describe('sessionStorage restoration on module load', () => {
    it('restores pending content from sessionStorage', async () => {
      // Pre-populate sessionStorage before importing the module
      sessionStorage.setItem('beanies_offline_queue', '{"data":"restored"}');

      vi.resetModules();
      const freshQueue = await import('../offlineQueue');

      expect(freshQueue.hasPendingSave()).toBe(true);

      // Verify the restored intent can be flushed. It re-SAVES; the restored
      // bytes are never written (they describe a document from before the
      // reload — see `flushQueue`). What survives a reload is the FACT that this
      // device has unsaved work, which is what the queue is for.
      const resave = vi.fn().mockResolvedValue(true);
      const mockWrite = vi.fn().mockResolvedValue(undefined);
      // Handler BEFORE provider: `setFlushProvider` auto-flushes when something
      // is pending, so registering it second races that flush against the
      // explicit one below.
      freshQueue.setResaveHandler(resave);
      freshQueue.setFlushProvider({ write: mockWrite } as unknown as Parameters<
        typeof freshQueue.setFlushProvider
      >[0]);
      await vi.waitFor(() => expect(resave).toHaveBeenCalled());

      expect(freshQueue.hasPendingSave()).toBe(false);
      expect(mockWrite).not.toHaveBeenCalled();

      freshQueue.clearQueue();
    });

    it('starts with empty queue when sessionStorage is empty', async () => {
      sessionStorage.clear();

      vi.resetModules();
      const freshQueue = await import('../offlineQueue');

      expect(freshQueue.hasPendingSave()).toBe(false);

      freshQueue.clearQueue();
    });
  });

  // ─── Concurrent-trigger coalescing (2026-05-16) ──────────────────────────
  // On PWA cold-start, `token-acquired` and `visible` fire within ~10ms of
  // each other. Without coalescing, both triggered duplicate Drive writes
  // and duplicate Slack alerts. The in-flight guard ensures the second
  // trigger piggy-backs on the first attempt silently.

  describe('coalescing concurrent triggers', () => {
    it('only one write fires when token-acquired and visible arrive together', async () => {
      const { reportError } = await import('@/utils/errorReporter');

      // Long-running write — both triggers will land while it's in flight.
      let resolveWrite: () => void = () => {};
      const writePromise = new Promise<void>((r) => {
        resolveWrite = r;
      });
      const mockWrite = vi.fn().mockReturnValue(writePromise);

      // Force offline through provider-attach to avoid the startup auto-flush
      // consuming our coalescing window.
      offlineQueue.enqueueOfflineSave();
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      installFlushTarget(mockWrite);
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

      vi.mocked(reportError).mockClear();

      // Fire both triggers within the same tick — token-acquired first,
      // then visibilitychange — matching the user-reported PWA cold-start
      // pattern from the Slack alert.
      tokenAcquiredCallbackHolder.cb!();
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));

      // Give microtasks a chance to settle without resolving the write.
      await Promise.resolve();
      await Promise.resolve();

      // Only one write should be in flight.
      expect(mockWrite).toHaveBeenCalledTimes(1);

      // Resolve the write successfully — neither trigger should report.
      resolveWrite();
      await vi.waitFor(() => expect(offlineQueue.hasPendingSave()).toBe(false));
      expect(reportError).not.toHaveBeenCalled();
    });

    it('only one Slack alert fires when both triggers see a failed flush', async () => {
      const { reportError } = await import('@/utils/errorReporter');

      let rejectWrite: (e: unknown) => void = () => {};
      const writePromise = new Promise<void>((_, reject) => {
        rejectWrite = reject;
      });
      const mockWrite = vi.fn().mockReturnValue(writePromise);

      offlineQueue.enqueueOfflineSave();
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      installFlushTarget(mockWrite);
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

      vi.mocked(reportError).mockClear();

      tokenAcquiredCallbackHolder.cb!();
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));

      await Promise.resolve();
      await Promise.resolve();

      expect(mockWrite).toHaveBeenCalledTimes(1);

      rejectWrite(new Error('Drive 401'));
      await vi.waitFor(() => expect(reportError).toHaveBeenCalled());

      // Exactly one alert, attributed to the FIRST trigger (token-acquired).
      expect(reportError).toHaveBeenCalledTimes(1);
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'offline-queue-flush',
          message: 'flush rejected after token-acquired: Drive 401',
        })
      );
    });
  });

  describe('startup-reason trigger', () => {
    it('reports flush failures with reason "startup" when setFlushProvider auto-flushes', async () => {
      const { reportError } = await import('@/utils/errorReporter');

      // Pending content already restored (simulating PWA cold-start with
      // sessionStorage-restored queue). Provider attaches with onLine=true,
      // which should kick off tryFlush('startup').
      offlineQueue.enqueueOfflineSave();
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });

      vi.mocked(reportError).mockClear();

      const mockWrite = vi.fn().mockRejectedValue(new Error('Network down'));
      installFlushTarget(mockWrite);

      await vi.waitFor(() => {
        expect(reportError).toHaveBeenCalledWith(
          expect.objectContaining({
            surface: 'offline-queue-flush',
            message: 'flush rejected after startup: Network down',
          })
        );
      });
    });

    // ─── Silent-refresh diagnostic attachment (2026-05-20) ───────────────────
    describe('TokenExpiredError → silent-refresh diagnostics attached', () => {
      it('attaches silent-refresh context when the flush failure is TokenExpiredError', async () => {
        const { reportError } = await import('@/utils/errorReporter');
        const { TokenExpiredError } = await import('@/services/google/googleAuth');
        const reportErrorMock = reportError as ReturnType<typeof vi.fn>;
        reportErrorMock.mockClear();

        offlineQueue.enqueueOfflineSave();
        const tokenErr = new TokenExpiredError();
        const mockWrite = vi.fn().mockRejectedValue(tokenErr);
        installFlushTarget(mockWrite);

        // Visibility-triggered flush
        Object.defineProperty(document, 'hidden', { value: false, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));

        await vi.waitFor(() => expect(reportErrorMock).toHaveBeenCalled());

        const call = reportErrorMock.mock.calls.at(-1)?.[0];
        expect(call?.surface).toBe('offline-queue-flush');
        expect(call?.context).toBeDefined();
        expect(call?.context?.silent_refresh_attempts).toEqual([
          expect.objectContaining({ classification: 'network' }),
        ]);
        expect(call?.context?.silent_refresh_had_refresh_token).toBe(true);
        expect(call?.context?.page_hidden_for_ms).toBe(30_000);
      });

      it('does NOT attach silent-refresh context when the failure is a non-auth error', async () => {
        const { reportError } = await import('@/utils/errorReporter');
        const reportErrorMock = reportError as ReturnType<typeof vi.fn>;
        reportErrorMock.mockClear();

        offlineQueue.enqueueOfflineSave();
        const mockWrite = vi.fn().mockRejectedValue(new Error('Drive 404 — file not found'));
        installFlushTarget(mockWrite);

        Object.defineProperty(document, 'hidden', { value: false, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));

        await vi.waitFor(() => expect(reportErrorMock).toHaveBeenCalled());

        const call = reportErrorMock.mock.calls.at(-1)?.[0];
        expect(call?.surface).toBe('offline-queue-flush');
        // The misleading silent-refresh diagnostic blob is omitted on non-auth
        // failures, and no context remains: `consecutiveFailures` was removed
        // because it is not in ALLOWED_CONTEXT_KEYS (it was dropped-with-warn
        // on every report). The count still rides in `message` as `(sustained ×N)`.
        expect(call?.context).toBeUndefined();
        expect(call?.message).toContain('Drive 404');
      });
    });
  });
});
