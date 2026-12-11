/**
 * billingApi (#95 Phase 5): the one `post()` helper's contract: base URL and key, the token in
 * the BODY, every failure shape mapped to a typed `BillingApiError`, and a deadline on every call.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// The module reads its env at load time and imports are hoisted above the body, so the stubs
// must be hoisted too (a real .env would otherwise win).
vi.hoisted(() => {
  vi.stubEnv('VITE_REGISTRY_API_URL', 'https://api.test');
  vi.stubEnv('VITE_REGISTRY_API_KEY', 'reg-key');
  vi.stubEnv('VITE_BILLING_BASE_URL', 'https://api.test');
});

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as billingApi from '../billingApi';
import { createCheckoutSession, claim, createPortalSession, BillingApiError } from '../billingApi';

/** Every shipped source file under `src/` (tests excluded). */
function shippedSources(dir = resolve(__dirname, '../../..')): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== '__tests__') out.push(...shippedSources(path));
    } else if (/\.(ts|vue)$/.test(name) && !/\.test\.ts$/.test(name)) {
      out.push(path);
    }
  }
  return out;
}

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
const fail = (status: number, body: unknown) =>
  ({ ok: false, status, json: async () => body }) as Response;

describe('billingApi', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('posts JSON to the registry API with the registry key, the token in the body', async () => {
    fetchMock.mockResolvedValue(ok({ url: 'https://billing.stripe.com/p/x' }));
    const r = await createPortalSession({ familyId: 'f', planToken: 't' });
    expect(r.url).toBe('https://billing.stripe.com/p/x');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.test/billing/portal-session');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('reg-key');
    expect(JSON.parse(init.body as string)).toEqual({ familyId: 'f', planToken: 't' });
    expect(Object.keys(init.headers as object)).not.toContain('x-plan-token');
  });

  it('createCheckoutSession and claim return the Lambda bodies', async () => {
    fetchMock.mockResolvedValueOnce(ok({ sessionId: 'cs_1', clientSecret: 's' }));
    await expect(
      createCheckoutSession({
        familyId: 'f',
        plan: 'full',
        interval: 'year',
        currency: 'usd',
        theme: 'dark',
      })
    ).resolves.toEqual({ sessionId: 'cs_1', clientSecret: 's' });
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).theme).toBe(
      'dark'
    );
    fetchMock.mockResolvedValueOnce(ok({}));
    await expect(claim({ familyId: 'f', sessionId: 'cs_1', clientSecret: 's' })).resolves.toEqual(
      {}
    );
  });

  it('maps a known Lambda code, an unknown one, a 401 and a network failure', async () => {
    fetchMock.mockResolvedValueOnce(fail(409, { error: 'x', code: 'already_subscribed' }));
    await expect(
      claim({ familyId: 'f', sessionId: 'cs', clientSecret: 's' })
    ).rejects.toMatchObject({
      name: 'BillingApiError',
      code: 'already_subscribed',
      httpStatus: 409,
    });
    fetchMock.mockResolvedValueOnce(fail(500, { code: 'something_new' }));
    await expect(
      claim({ familyId: 'f', sessionId: 'cs', clientSecret: 's' })
    ).rejects.toMatchObject({ code: 'unknown', httpStatus: 500 });
    fetchMock.mockResolvedValueOnce(fail(401, {}));
    await expect(
      claim({ familyId: 'f', sessionId: 'cs', clientSecret: 's' })
    ).rejects.toMatchObject({ code: 'unauthorized' });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const err = await claim({ familyId: 'f', sessionId: 'cs', clientSecret: 's' }).catch((e) => e);
    expect(err).toBeInstanceOf(BillingApiError);
    expect(err.code).toBe('network');
    expect(err.httpStatus).toBe(0);
  });

  it('tolerates a non-JSON error body', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error('html');
      },
    } as unknown as Response);
    await expect(
      claim({ familyId: 'f', sessionId: 'cs', clientSecret: 's' })
    ).rejects.toMatchObject({ code: 'unknown', httpStatus: 502 });
  });

  it.each(['mode_mismatch', 'sandbox_origin', 'live_family', 'table_unset'])(
    'maps the sandbox-lane guard code %s',
    async (code) => {
      fetchMock.mockResolvedValueOnce(fail(403, { code }));
      await expect(
        claim({ familyId: 'f', sessionId: 'cs', clientSecret: 's' })
      ).rejects.toMatchObject({ code });
    }
  );

  it('no code path calls a reclaim endpoint: the route is gone, and so is every client of it (#95 WP2)', async () => {
    // The public `POST /billing/reclaim` was removed (2026-12-11): ops issues a token and emails a
    // plan link instead. No export reaches it, and no shipped file names it.
    expect(Object.keys(billingApi)).not.toContain('reclaim');
    const naming = shippedSources().filter((file) =>
      /billing\/reclaim|reclaim_closed|reclaim_failed|--open-reclaim/.test(
        readFileSync(file, 'utf8')
      )
    );
    expect(naming).toEqual([]);
    // And a Lambda code the server no longer sends maps to `unknown`, not a stale known code.
    fetchMock.mockResolvedValueOnce(fail(403, { code: 'reclaim_closed' }));
    await expect(
      claim({ familyId: 'f', sessionId: 'cs', clientSecret: 's' })
    ).rejects.toMatchObject({ code: 'unknown', httpStatus: 403 });
  });

  describe('F5. a call that never answers is a network failure at the deadline', () => {
    /** A request that hangs until its signal aborts, as a stalled connection does. */
    const hang = (_url: string, init: RequestInit) =>
      new Promise((_res, rej) =>
        init.signal!.addEventListener('abort', () => rej(init.signal!.reason))
      );

    afterEach(() => vi.useRealTimers());

    it('every call carries a deadline signal', async () => {
      fetchMock.mockResolvedValue(ok({}));
      await billingApi.refresh('f');
      const signal = (fetchMock.mock.calls[0][1] as RequestInit).signal;
      expect(signal?.aborted).toBe(false);
    });

    it('a hung call fails as `network` exactly at BILLING_TIMEOUT_MS (the old-WebKit fallback)', async () => {
      vi.useFakeTimers();
      // The feature-detect fallback, whose deadline is a plain faked setTimeout.
      vi.stubGlobal('AbortSignal', class {});
      fetchMock.mockImplementation(hang);
      const failed = billingApi.refresh('f', 'tok').catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(billingApi.BILLING_TIMEOUT_MS - 1);
      let settled = false;
      void failed.then(() => (settled = true));
      await Promise.resolve();
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const err = (await failed) as BillingApiError;
      expect(err).toBeInstanceOf(BillingApiError);
      expect(err.code).toBe('network');
      expect(err.httpStatus).toBe(0);
      expect(err.message).toContain('no answer');
      // The token never reaches the error.
      expect(err.message).not.toContain('tok');
    });

    it('a deadline that lands while the body streams is no answer, not an empty one', async () => {
      vi.useFakeTimers();
      vi.stubGlobal('AbortSignal', class {});
      fetchMock.mockImplementation(async (_url: string, init: RequestInit) => ({
        ok: true,
        status: 200,
        json: () => hang('', init),
      }));
      const failed = billingApi.claim({ familyId: 'f', sessionId: 'cs', clientSecret: 's' });
      const caught = failed.catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(billingApi.BILLING_TIMEOUT_MS);
      // Not `{}`, which the orchestrator would read as "already claimed" and drop the session.
      await expect(caught).resolves.toMatchObject({ name: 'BillingApiError', code: 'network' });
    });
  });

  it('strips trailing slashes from the base URL', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_BILLING_BASE_URL', 'https://api.test/sandbox//');
    const mod = await import('../billingApi');
    fetchMock.mockResolvedValue(ok({}));
    await mod.claim({ familyId: 'f', sessionId: 'cs', clientSecret: 's' });
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test/sandbox/billing/claim');
    vi.stubEnv('VITE_BILLING_BASE_URL', 'https://api.test');
  });

  it('in a dev build with VITE_BILLING_BASE_URL unset, throws not_configured and never fetches (no registry-URL fallback)', async () => {
    vi.resetModules();
    vi.stubEnv('DEV', true);
    vi.stubEnv('VITE_BILLING_BASE_URL', '');
    const mod = await import('../billingApi');
    await expect(
      mod.claim({ familyId: 'f', sessionId: 'cs', clientSecret: 's' })
    ).rejects.toMatchObject({ code: 'not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.stubEnv('VITE_BILLING_BASE_URL', 'https://api.test');
  });
});
