/* global process */

/**
 * OAuth Token Exchange Lambda — stateless proxy for Authorization Code + PKCE.
 *
 * Keeps client_secret server-side while the SPA handles PKCE code_verifier.
 * Provider-agnostic design — start with Google, extensible to others later.
 *
 * Routes:
 *   POST /oauth/{provider}/token   — exchange auth code for tokens
 *   POST /oauth/{provider}/refresh — refresh an expired access token
 */

const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const ALLOWED_ORIGINS = (process.env.CORS_ORIGIN || 'https://beanies.family')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

// Native apps (Capacitor) redirect to a fixed verified App Link / Universal
// Link — e.g. `https://beanies.family/oauth/native` — NOT `<origin>/oauth/callback`.
// The WebView origin (`https://localhost`) is not the redirect host, so the
// derivation below can't produce these. Allow them explicitly via the optional
// NATIVE_REDIRECT_URIS env (comma-separated). Unset ⇒ web-only, unchanged for
// self-hosters without a native app. See ADR-029.
const NATIVE_REDIRECT_URIS = (process.env.NATIVE_REDIRECT_URIS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// Allowed redirect URIs: the per-origin `<origin>/oauth/callback` web convention
// (hardcoded route in src/router/ — one env var is the single source of truth so
// self-hosters never edit code) PLUS any explicit native App Link redirects.
const ALLOWED_REDIRECT_URIS = new Set([
  ...ALLOWED_ORIGINS.map((origin) => `${origin.replace(/\/+$/, '')}/oauth/callback`),
  ...NATIVE_REDIRECT_URIS,
]);

const SUPPORTED_PROVIDERS = ['google'];

// ── App version floor (stale-file protection, plan 2026-12-11 R1) ────────────
//
// A build too old to save a family file safely must not get a Drive token, because
// every Drive token is issued here: no build has a path around this proxy. Clients
// from the stale-file fix onward send `app_version` on both requests.
//
// OFF BY DEFAULT, and that is the self-hosting contract. With OAUTH_MIN_APP_VERSION
// unset or empty, nothing below runs and every request is handled exactly as before.
// With a floor set and OAUTH_MIN_APP_VERSION_ENFORCE anything but exactly 'true',
// the proxy only LOGS what it would refuse (`app_version_would_refuse`, the soak
// signal) and issues the token anyway: the `AI_ALLOWANCE_ENFORCE` dry-run convention.
// Read at module load like the rest of this file's settings (one value per cold start).
const MIN_APP_VERSION = (process.env.OAUTH_MIN_APP_VERSION || '').trim();
const MIN_APP_VERSION_ENFORCED = process.env.OAUTH_MIN_APP_VERSION_ENFORCE === 'true';

/** The refusal's machine code. Clients match it as a substring of the error message. */
export const APP_UPDATE_REQUIRED_ERROR = 'app_update_required';

/**
 * Text in a refusal that makes an installed build do the wrong thing, and so must never appear in
 * `APP_UPDATE_REQUIRED_DESCRIPTION` (compared with both sides lowercased). The handler test pins
 * every entry. From spike S2, verified against 0.9.6R1 (`cdf2a347`), 0.9.9R6 (`2b0dd4e2`) and
 * 1.8.2: each entry is a substring one of those builds matches a failure message on. The ones
 * that matter most:
 *   - `invalid_grant`, `expired or revoked`: the permanent-failure rule, which DELETES the
 *     stored refresh token (`refreshFailure.isPermanentRefreshFailure`);
 *   - `silent refresh failed`, `timed out`, `fetch`, `network`, `HTTP 4`, `HTTP 5`: the
 *     auth-transient, network and rejection classifiers, which reroute the failure;
 *   - `cancel`, `dismiss`, `popup`: the user-cancellation rule, which swallows the failure as
 *     "the person backed out" and never shows the text;
 *   - Google's OAuth codes, which would read as a fleet-wide client outage in telemetry.
 * Digits are avoided altogether (the `HTTP [45]\d\d` and status matchers); the test pins that too.
 */
export const REFUSAL_BANNED_SUBSTRINGS = Object.freeze([
  'invalid_grant',
  'expired or revoked',
  'silent refresh failed',
  'token refresh failed',
  'timed out',
  'timeout',
  'AbortError',
  'Failed to fetch',
  'Load failed',
  'NetworkError',
  'fetch',
  'network',
  'HTTP 4',
  'HTTP 5',
  'OAuth refresh failed',
  'cancel',
  'dismiss',
  'popup',
  'user_cancel',
  'access_denied',
  'unsupported_grant_type',
  'unauthorized_client',
  'invalid_request',
  'invalid_client',
  'invalid_scope',
  'admin_policy_enforced',
  'org_internal',
  'JSON',
  'not a google account',
  'no google account',
  'invitee',
  'invalid email',
  'not found',
  'offline',
  'connect',
  'dynamically imported module',
  'ResizeObserver loop',
  'indexed',
  'database',
]);

/**
 * The phrase old builds keep. Builds before 2026-09-23 drop the `error` code whenever a
 * description is present, so any matching that must work on their text keys on this phrase; it
 * sits inside the first 98 characters of the description, which survive their 120-character
 * truncation of `silent_refresh_attempts[].errorMessage`. The telemetry Lambda's twin
 * (`APP_UPDATE_REFUSAL_PHRASE`) is pinned equal by `oauthVersionFloorDrift.test.ts`.
 */
export const APP_UPDATE_REQUIRED_PHRASE = 'too old to save';

/**
 * What a build may show a person: old builds surface it verbatim on desktop interactive
 * exchanges (the login page, Settings), after a `Token exchange failed: ` prefix. Plain language,
 * under 200 characters, no digits: why data cannot save, and what to do. Wording from spike S2.
 */
export const APP_UPDATE_REQUIRED_DESCRIPTION =
  "This version of beanies.family is too old to save your family's data safely. Please reload the page or update the app to keep saving.";

/**
 * Log prefixes a CloudWatch metric filter in the ops repo's `modules/oauth` keys on (pinned by
 * its `infrastructure/__tests__/alarm-prefixes.test.mjs`). Each line is the prefix followed by a
 * JSON object, so the text match stays exact and the fields stay readable in Logs Insights.
 */
export const ALARMING_PREFIXES = Object.freeze({
  /** Enforce on: a request was refused (the sudden-rise alarm counts these). */
  appVersionRefused: '[oauth] app_version_refused',
  /** The floor setting is not a version: the proxy failed open (alarms on any). */
  appVersionFloorInvalid: '[oauth] app_version_floor_invalid',
});

/** Report-only (enforce off): a request the floor would refuse. Counted, never alarmed. */
export const APP_VERSION_WOULD_REFUSE_PREFIX = '[oauth] app_version_would_refuse';

/** A client-sent version is logged, never trusted: cap what reaches the log line. */
const MAX_LOGGED_VERSION_CHARS = 32;

// ⚠️ INLINED COPY of `src/utils/compareAppVersions.ts` (a Lambda zip shares no module with
// `src/`). `src/utils/__tests__/oauthVersionFloorDrift.test.ts` runs both over one table,
// so a change to either grammar fails CI. Up to three dot-separated integers, optionally `R<n>`;
// each field `0` or an unpadded number of at most six digits. Every group is separated by a
// literal `.` or `R`, so there is nothing to backtrack over.
/* eslint-disable security/detect-unsafe-regex -- linear, see the note above; a
   `disable-next-line` does not survive Prettier wrapping this declaration. */
const VERSION_RE =
  /^(0|[1-9]\d{0,5})(?:\.(0|[1-9]\d{0,5}))?(?:\.(0|[1-9]\d{0,5}))?(?:R(0|[1-9]\d{0,5}))?$/;
/* eslint-enable security/detect-unsafe-regex */

/** Is this string something `compareAppVersions` can decide about? */
export function isComparableVersion(s) {
  return typeof s === 'string' && VERSION_RE.test(s.trim());
}

/** -1 older, 0 equal, 1 newer, null when either side is not version-shaped. Never throws. */
export function compareAppVersions(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return null;
  const left = VERSION_RE.exec(a.trim());
  const right = VERSION_RE.exec(b.trim());
  if (!left || !right) return null;
  /* eslint-disable security/detect-object-injection -- `i` is a literal loop counter over a
     fixed range, indexing a RegExpExecArray. */
  for (let i = 1; i <= 4; i++) {
    const l = Number(left[i] ?? '0');
    const r = Number(right[i] ?? '0');
    if (l !== r) return l < r ? -1 : 1;
  }
  /* eslint-enable security/detect-object-injection */
  return 0;
}

let floorInvalidLogged = false;

/**
 * The ONE version gate, called for both actions before anything reaches Google. Returns the
 * 426 refusal response, or null to carry on.
 *
 * - Floor unset: null, with no log line (today's behaviour, byte for byte).
 * - Floor set but not a version (a typo, or Terraform validation bypassed): FAILS OPEN. A
 *   hand-typed setting must never lock every family out; it logs
 *   `app_version_floor_invalid` once per cold start, and a metric filter alarms on it.
 * - Version missing, unreadable, or below the floor: logged (`would_refuse` in report-only,
 *   `refused` under enforce); refused only when enforce is exactly 'true'.
 */
function checkAppVersion(body, action, event) {
  if (!MIN_APP_VERSION) return null;
  if (!isComparableVersion(MIN_APP_VERSION)) {
    if (!floorInvalidLogged) {
      floorInvalidLogged = true;
      console.error(
        `${ALARMING_PREFIXES.appVersionFloorInvalid} ${JSON.stringify({
          floor: MIN_APP_VERSION.slice(0, MAX_LOGGED_VERSION_CHARS),
          remediation:
            'OAUTH_MIN_APP_VERSION must look like 1.9 or 1.9.0 or 1.9R1; tokens are being issued with no version check until it is fixed',
        })}`
      );
    }
    return null;
  }

  const raw = body?.app_version;
  const missing = raw === undefined || raw === null || raw === '';
  let reason = null;
  if (missing) {
    reason = 'missing';
  } else {
    const cmp = compareAppVersions(raw, MIN_APP_VERSION);
    if (cmp === null) reason = 'unreadable';
    else if (cmp < 0) reason = 'below';
  }
  if (!reason) return null;

  const prefix = MIN_APP_VERSION_ENFORCED
    ? ALARMING_PREFIXES.appVersionRefused
    : APP_VERSION_WOULD_REFUSE_PREFIX;
  // eslint-disable-next-line no-console -- structured decision line, read by CloudWatch
  console.log(
    `${prefix} ${JSON.stringify({
      action,
      reason,
      version: missing ? null : String(raw).slice(0, MAX_LOGGED_VERSION_CHARS),
      floor: MIN_APP_VERSION,
      origin: event?.headers?.origin ?? null,
    })}`
  );
  if (!MIN_APP_VERSION_ENFORCED) return null;
  return response(
    426,
    { error: APP_UPDATE_REQUIRED_ERROR, error_description: APP_UPDATE_REQUIRED_DESCRIPTION },
    event
  );
}

function getHeaders(event) {
  const origin = event?.headers?.origin;
  const allowedOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : '';
  return {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...(allowedOrigin && {
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      Vary: 'Origin',
    }),
  };
}

function response(statusCode, body, event) {
  return { statusCode, headers: getHeaders(event), body: JSON.stringify(body) };
}

export async function handler(event) {
  const method = event.requestContext?.http?.method;
  const origin = event?.headers?.origin;

  // Handle CORS preflight
  if (method === 'OPTIONS') {
    return response(204, '', event);
  }

  if (method !== 'POST') {
    return response(405, { error: 'Method not allowed' }, event);
  }

  // Defense-in-depth: reject browser POSTs from non-allowlisted origins.
  // Browser CORS only blocks the response read, not the request itself —
  // an attacker page could otherwise have the proxy execute a request
  // server-side. No Origin header (curl, server-to-server) is allowed.
  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    return response(403, { error: 'forbidden_origin' }, event);
  }

  // Extract provider and action from path: /oauth/{provider}/{action}
  const rawPath = event.rawPath || '';
  const pathParts = rawPath.split('/').filter(Boolean);
  // Expected: ['oauth', '{provider}', '{action}']
  if (pathParts.length < 3 || pathParts[0] !== 'oauth') {
    return response(400, { error: 'Invalid path' }, event);
  }

  const provider = pathParts[1];
  const action = pathParts[2];

  if (!SUPPORTED_PROVIDERS.includes(provider)) {
    return response(400, { error: `Unsupported provider: ${provider}` }, event);
  }

  if (!['token', 'refresh'].includes(action)) {
    return response(400, { error: `Unsupported action: ${action}` }, event);
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return response(400, { error: 'Invalid JSON body' }, event);
  }

  // Before either handler, so a refused build never reaches Google on either action.
  const refusal = checkAppVersion(body, action, event);
  if (refusal) return refusal;

  try {
    if (action === 'token') {
      return await handleTokenExchange(body, event);
    }
    if (action === 'refresh') {
      return await handleTokenRefresh(body, event);
    }
  } catch (err) {
    console.error('OAuth proxy error:', err);
    return response(500, { error: 'Internal server error' }, event);
  }
}

/**
 * Exchange authorization code for tokens.
 * Adds client_secret to the request before forwarding to Google.
 */
async function handleTokenExchange(body, event) {
  const { code, code_verifier, redirect_uri, client_id } = body;

  if (!code) return response(400, { error: 'Missing required field: code' }, event);
  // `code_verifier` is OPTIONAL because THIS proxy is a confidential client
  // (adds `client_secret` below) — an intercepted code is useless without the
  // secret, so PKCE is defense-in-depth, not load-bearing, here. The iOS web
  // redirect omits it (its verifier can't survive WebKit bounce-tracking
  // storage clearing); native + legacy still send it. Do NOT relax any other
  // field — and if a public-client path is ever added, it MUST send + we MUST
  // require PKCE on that path. See ADR-026 amendment (2026-06-20).
  if (!redirect_uri) {
    return response(400, { error: 'Missing required field: redirect_uri' }, event);
  }
  if (!client_id) return response(400, { error: 'Missing required field: client_id' }, event);

  if (!ALLOWED_REDIRECT_URIS.has(redirect_uri)) {
    return response(400, { error: 'Invalid redirect_uri' }, event);
  }

  const params = new URLSearchParams({
    code,
    redirect_uri,
    client_id,
    // ALWAYS attached — "optional verifier" must never be misread as "optional secret".
    client_secret: GOOGLE_CLIENT_SECRET,
    grant_type: 'authorization_code',
  });
  // Forward the PKCE verifier only when the client sent one.
  if (code_verifier) params.set('code_verifier', code_verifier);

  const googleRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  const googleBody = await googleRes.json();

  if (!googleRes.ok) {
    return response(googleRes.status, googleBody, event);
  }

  return response(200, googleBody, event);
}

/**
 * Refresh an expired access token using a refresh token.
 */
async function handleTokenRefresh(body, event) {
  const { refresh_token, client_id } = body;

  if (!refresh_token)
    return response(400, { error: 'Missing required field: refresh_token' }, event);
  if (!client_id) return response(400, { error: 'Missing required field: client_id' }, event);

  const params = new URLSearchParams({
    refresh_token,
    client_id,
    client_secret: GOOGLE_CLIENT_SECRET,
    grant_type: 'refresh_token',
  });

  const googleRes = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  const googleBody = await googleRes.json();

  if (!googleRes.ok) {
    return response(googleRes.status, googleBody, event);
  }

  return response(200, googleBody, event);
}
