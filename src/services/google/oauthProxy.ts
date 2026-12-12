/**
 * OAuth proxy client — calls the Lambda for Google OAuth code exchange and token refresh.
 *
 * Resolves the proxy base URL from a permissive resolver: prefers `VITE_OAUTH_PROXY_URL`
 * (the OAuth-specific var, used when self-hosters run their own OAuth Lambda separate
 * from a registry), falling back to `VITE_REGISTRY_API_URL` (the cloud convention,
 * where one Lambda backs both OAuth and the registry on the same API Gateway).
 *
 * Both env vars are first-class. Neither is deprecated — they exist for sustained
 * reasons: OAuth and the registry are semantically distinct services that *can* run
 * on the same host but don't *have* to. Cloud sets only `VITE_REGISTRY_API_URL`;
 * Path-B self-hosters typically set only `VITE_OAUTH_PROXY_URL`.
 */

import { APP_VERSION } from '@/constants/appVersion';

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
  scope?: string;
}

export interface OAuthError {
  error: string;
  error_description?: string;
}

// Match features.ts ok() — empty/whitespace strings are treated as unset so a
// blank `VITE_OAUTH_PROXY_URL=` in .env.local correctly falls back to the
// registry URL instead of throwing.
const ok = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

function getApiBaseUrl(): string {
  const proxy = import.meta.env.VITE_OAUTH_PROXY_URL;
  const registry = import.meta.env.VITE_REGISTRY_API_URL;
  if (ok(proxy)) return proxy;
  if (ok(registry)) return registry;
  throw new Error(
    'OAuth proxy not configured. Set VITE_OAUTH_PROXY_URL (preferred) or VITE_REGISTRY_API_URL in your .env.local. See docs/SELF_HOSTING.md.'
  );
}

// Network timeout for OAuth proxy fetches. iOS Safari over flaky cellular /
// Wi-Fi handover can otherwise let `fetch` hang for minutes (or never resolve)
// — and because `attemptSilentRefresh` deduplicates concurrent callers via
// `pendingSilentRefresh`, a single hung fetch wedges the entire silent-refresh
// path (cold-start data load stuck → reconnect banner fires after 4s defer).
//
// Typical OAuth proxy round-trip is well under 1s; 15s is a generous ceiling
// that fails fast on actually-broken paths while still tolerating one or two
// retries inside the proxy itself.
const FETCH_TIMEOUT_MS = 15_000;

/**
 * fetch() wrapper that aborts the request after `timeoutMs`. Throws an Error
 * whose message includes the substring "silent refresh failed" so the
 * sync-store classifier (`isAuthTransientSyncError` in syncStore.ts) routes
 * the failure through the auth-transient → reconnect-banner path, matching
 * what the user sees for any other expired-token signal.
 */
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new Error(`OAuth proxy fetch timed out after ${timeoutMs}ms — silent refresh failed`);
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Safely parse JSON from a fetch response, returning null if the body is
 * empty or not valid JSON (e.g. HTML error page, 502 gateway timeout).
 */
async function safeJsonParse(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  return JSON.parse(text);
}

/**
 * Exchange an authorization code for access + refresh tokens via the Lambda proxy.
 */
export async function exchangeCodeForTokens(params: {
  code: string;
  /**
   * PKCE verifier. OPTIONAL because the confidential OAuth proxy adds
   * `client_secret` server-side, so the code can't be redeemed without it.
   * The web redirect flow omits this (its verifier can't survive iOS
   * bounce-tracking storage clearing); native + legacy still send it.
   * See ADR-026 amendment (2026-06-20).
   */
  codeVerifier?: string;
  redirectUri: string;
  clientId: string;
}): Promise<TokenResponse> {
  const url = `${getApiBaseUrl()}/oauth/google/token`;

  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: params.code,
      // Only send the verifier when present — no empty-string sends.
      ...(params.codeVerifier ? { code_verifier: params.codeVerifier } : {}),
      redirect_uri: params.redirectUri,
      client_id: params.clientId,
      // Stale-file protection (plan 2026-12-11 R1): the proxy can refuse a build below its
      // optional version floor with HTTP 426 `app_update_required`. A JSON body field, not a
      // header, so no CORS change. Never forwarded to Google.
      app_version: APP_VERSION,
    }),
  });

  let body: unknown;
  try {
    body = await safeJsonParse(res);
  } catch {
    throw new Error('Token exchange failed');
  }

  if (!res.ok) {
    const err = (body ?? {}) as OAuthError;
    // ⚠️ THE MACHINE CODE GOES FIRST, AND IT IS NOT OPTIONAL. This used to be
    // `error_description ?? error`, which kept Google's prose and threw the code away — so
    // `invalid_grant` (one person revoked access; the reconnect banner is correct) and
    // `invalid_client` (OUR OAuth client is broken; a fleet-wide outage) were indistinguishable
    // in CloudWatch after the fact. The description is still carried, because it is what a
    // human reads; the code is what a filter reads. See `googleOAuthErrorCode`.
    const detail =
      err.error && err.error_description
        ? `${err.error}: ${err.error_description}`
        : (err.error ?? err.error_description ?? 'unknown');
    console.warn(`[oauthProxy] Token exchange failed: HTTP ${res.status} — ${detail}`);
    throw new Error(`Token exchange failed: ${detail}`);
  }

  if (!body) {
    throw new Error('Token exchange failed: empty response');
  }

  return body as TokenResponse;
}

/**
 * Refresh an expired access token using a refresh token via the Lambda proxy.
 */
export async function refreshAccessToken(params: {
  refreshToken: string;
  clientId: string;
}): Promise<TokenResponse> {
  const url = `${getApiBaseUrl()}/oauth/google/refresh`;

  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      refresh_token: params.refreshToken,
      client_id: params.clientId,
      // See the exchange above: the proxy's optional version floor (R1).
      app_version: APP_VERSION,
    }),
  });

  let body: unknown;
  try {
    body = await safeJsonParse(res);
  } catch {
    // ⚠️ THE STATUS GOES IN HERE TOO. This arm runs BEFORE the `!res.ok` branch
    // below, so a 4xx whose body is not JSON — a WAF 403, a gateway error page —
    // used to throw a bare message with the status dropped, and
    // `isRefreshRejection` then read a genuinely refused grant as transient and
    // never surfaced a reconnect. `res.ok` is still reported so a 2xx with an
    // unparseable body stays distinguishable from a refusal.
    throw new Error(
      res.ok
        ? 'Token refresh failed: unparseable response body'
        : `Token refresh failed: HTTP ${res.status} — unparseable response body`
    );
  }

  if (!res.ok) {
    const err = (body ?? {}) as OAuthError;
    // Same rule as the exchange above: the machine code leads, the prose follows. See the
    // comment there, and `googleOAuthErrorCode` for why the code is the part that matters.
    const detail =
      err.error && err.error_description
        ? `${err.error}: ${err.error_description}`
        : (err.error ?? err.error_description ?? 'unknown');
    console.warn(`[oauthProxy] Token refresh failed: HTTP ${res.status} — ${detail}`);
    // ⚠️ The status MUST stay in the thrown message, not only in the warn above.
    // `refreshFailure.isRefreshRejection` reads it to tell a 4xx (Google refused
    // the exchange) from a 5xx (our proxy fell over), and that distinction is what
    // stops a proxy outage escalating to a permanent failure and driving every
    // device into a consent screen. Dropping it here silently disables the
    // silent-refresh escalation gate. See docs/investigations/2026-09-08-*.md.
    throw new Error(`Token refresh failed: HTTP ${res.status} — ${detail}`);
  }

  if (!body) {
    throw new Error('Token refresh failed: empty response');
  }

  return body as TokenResponse;
}
