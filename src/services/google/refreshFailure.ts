/**
 * Single source of truth for "Google has permanently rejected this refresh token".
 *
 * A permanent failure means the refresh token is dead at Google's end and no
 * amount of retrying will revive it — the user must re-consent. It is the
 * signal that licenses a caller to stop hitting the OAuth proxy, clear the
 * stored token, and surface a reconnect prompt. Everything else (network,
 * timeout, 5xx, rate limiting) is transient and must stay retryable.
 *
 * This rule previously lived in two places — `googleAuth.classifySilentRefreshError`
 * and `googleCalendarClient.isPermanentRefreshFailure` — with subtly different
 * matches: one required the full phrase "Token has been expired or revoked",
 * the other the substring "expired or revoked". Google's wording varies across
 * endpoints, so the broader match is the correct one, and one home means one
 * behaviour for Drive and Calendar (which share an OAuth client and therefore
 * die together).
 */

/**
 * Whether an OAuth refresh failure is permanent (the refresh token is revoked
 * or expired) rather than transient.
 *
 * Accepts an `Error`, or a raw message string. Anything else is treated as
 * non-permanent — an unrecognized throw must never be mistaken for a
 * revocation, since that would clear a working token and force re-consent.
 */
/**
 * The RFC 6749 error codes Google actually returns on a token endpoint, longest first so
 * `invalid_grant` can never be shadowed by a shorter prefix.
 *
 * ⚠️ AN ALLOWLIST, NOT A GENERIC `\w+` MATCH. The code is pulled out of a free-text error
 * message, and a loose pattern would happily lift a word out of Google's prose and report it as
 * a machine code — which is worse than reporting nothing, because it looks authoritative.
 */
const GOOGLE_OAUTH_ERROR_CODES = [
  'unsupported_grant_type',
  'unauthorized_client',
  'invalid_request',
  'invalid_client',
  'invalid_scope',
  'invalid_grant',
  'access_denied',
] as const;

/**
 * Google's machine-readable OAuth error code, lifted out of a refresh failure message.
 *
 * ⚠️ WHY THIS MATTERS MORE THAN THE PROSE. `invalid_grant` means ONE person revoked access, and
 * the reconnect banner is the correct answer. `invalid_client` means OUR OAuth client is broken,
 * which is a fleet-wide outage that would look identical in CloudWatch — every family failing to
 * refresh, each one reported as a routine dead grant. Until 2026-09-23 the thrown message kept
 * only `error_description`, so the two were genuinely indistinguishable after the fact.
 *
 * Returns `null` when no known code is present; callers must not invent one.
 */
export function googleOAuthErrorCode(errOrMessage: unknown): string | null {
  const message =
    errOrMessage instanceof Error
      ? errOrMessage.message
      : typeof errOrMessage === 'string'
        ? errOrMessage
        : '';
  return GOOGLE_OAUTH_ERROR_CODES.find((c) => message.includes(c)) ?? null;
}

/**
 * The OAuth proxy's refusal code for a build below its app version floor (stale-file protection,
 * plan 2026-12-11 R1; `APP_UPDATE_REQUIRED_ERROR` in `infrastructure/lambda/oauth/index.mjs`,
 * pinned equal by `utils/__tests__/oauthVersionFloorDrift.test.ts`).
 */
export const APP_UPDATE_REQUIRED_CODE = 'app_update_required';

/**
 * Whether an OAuth proxy failure is the proxy refusing THIS BUILD as too old to save safely
 * (HTTP 426 `app_update_required`), rather than anything about the grant or the network.
 *
 * Neither permanent nor transient: the refresh token is fine (never delete it), retrying cannot
 * help (the same build is refused again), and reconnecting cannot help either (the code exchange
 * is refused the same way). The only fix is updating the app. Read by `googleAuth` first, at
 * both of its classification sites, and by `podAccess.classifyDriveFailure`.
 *
 * Message substring, like its siblings here: `oauthProxy` puts `<error>: <error_description>`
 * in both throw sites, so the code travels the way Google's codes do (no error class, see
 * `podAccess.ts` on the mock factories that class identity would break).
 */
export function isAppUpdateRequired(errOrMessage: unknown): boolean {
  const message =
    errOrMessage instanceof Error
      ? errOrMessage.message
      : typeof errOrMessage === 'string'
        ? errOrMessage
        : '';
  return message.includes(APP_UPDATE_REQUIRED_CODE);
}

export function isPermanentRefreshFailure(errOrMessage: unknown): boolean {
  const message =
    errOrMessage instanceof Error
      ? errOrMessage.message
      : typeof errOrMessage === 'string'
        ? errOrMessage
        : '';
  return message.includes('invalid_grant') || message.includes('expired or revoked');
}

/**
 * Whether an OAuth refresh failure is a REJECTION by Google (a 4xx from the
 * proxy) as opposed to the proxy itself failing (a 5xx) or the network dropping.
 *
 * Distinct from `isPermanentRefreshFailure` in both directions:
 *   - a permanent failure (`invalid_grant`) is already handled earlier and never
 *     reaches the escalation counter, so this is NOT a superset of it;
 *   - a 5xx is explicitly NOT a rejection. Per this module's header, "everything
 *     else (network, timeout, 5xx, rate limiting) is transient and must stay
 *     retryable", and treating a proxy outage as a rejection is what made the
 *     reconnect prompt fire for causes the user could do nothing about.
 *
 * Depends on `oauthProxy` including `HTTP <status>` in the thrown message. That
 * coupling is deliberate and commented at the throw site; without it this
 * predicate is false for every real rejection and escalation silently stops.
 */
export function isRefreshRejection(errOrMessage: unknown): boolean {
  const message =
    errOrMessage instanceof Error
      ? errOrMessage.message
      : typeof errOrMessage === 'string'
        ? errOrMessage
        : '';
  // ⚠️ THE 426 IS NOT A REFUSAL OF THE GRANT. Its message reads `HTTP 426 — app_update_required`,
  // which the 4xx match below would count toward the reconnect escalation, and reconnecting
  // cannot fix an outdated build. Answering it here keeps this predicate and
  // `isAppUpdateRequired` from ever disagreeing.
  if (isAppUpdateRequired(message)) return false;
  const m = /HTTP (4\d\d)/.exec(message);
  if (!m) return false;

  // ⚠️ NOT EVERY 4xx IS A REFUSAL. 408 (request timeout) and 429 (rate limited)
  // are explicitly named transient by this module's header, and an API Gateway
  // usage-plan throttle returns a JSON 429 — so counting them would force a
  // Google consent screen for a rate limit, the exact harm the gate exists to
  // prevent. `googleRevoke.postRevoke` already classes 429/403 transient; these
  // two predicates must not disagree.
  const status = Number(m[1]);
  // 403 is in here because our OAuth proxy is API Gateway + Lambda: it returns
  // 403 for a missing or invalid API key and for a WAF block, and Google returns
  // it for `rateLimitExceeded`. None of those is the grant being refused, and
  // `googleRevoke.postRevoke` already classes 403 transient — the comment above
  // said these two predicates must not disagree while the code let them.
  return status !== 403 && status !== 408 && status !== 429;
}
