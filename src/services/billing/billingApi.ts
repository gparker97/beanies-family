/**
 * The client's calls to the billing Lambda (#95 Phase 5), over one `post()` helper.
 *
 * The routes sit on the shared registry API and take the registry's soft key, so no new bundle
 * key. The base URL is decided in one place, `billingBaseUrl` (src/config/features.ts): production
 * builds use `VITE_BILLING_BASE_URL || VITE_REGISTRY_API_URL`; dev builds use ONLY an explicit
 * `VITE_BILLING_BASE_URL` (the deployed sandbox lane, `https://api.beanies.family/sandbox`, or the
 * local harness), so dev can never reach the live-keyed prod Lambda. It is read per call, not at
 * module load, so tests that partially mock `@/config/features` still import this module.
 *
 * Every failure, HTTP or network, becomes a `BillingApiError { code, httpStatus }` so the UI
 * maps one error shape to copy. The plan token travels in the BODY, never a header: the shared
 * API's CORS preflight allows only `Content-Type` and `x-api-key`.
 *
 * Every call has a deadline (`BILLING_TIMEOUT_MS`): a call that never answers is a `network`
 * failure, so no caller (the Plan page's claiming view, a recovery run that every later run for
 * the family queues behind) can wait on it forever.
 */

import type { PlanId, PlanInterval } from '@beanies/brand/pricing';
import { billingBaseUrl } from '@/config/features';
import { logEvent } from '@/services/telemetry';
import { timeoutSignal } from '@/utils/timing';

const API_KEY = import.meta.env.VITE_REGISTRY_API_KEY;

/**
 * How long one billing call may take. The routes sit on an API Gateway HTTP API, which answers
 * (a 503/504 at worst) within its 30-second integration cap, so a call still unanswered just past
 * that is a stalled connection, not a slow Lambda.
 */
export const BILLING_TIMEOUT_MS = 32_000;

/** Lambda `code` values the UI distinguishes (the single source for the type and the KNOWN set). */
const LAMBDA_CODES = [
  'invalid_request',
  'dev_origin',
  'unknown_family',
  'already_subscribed',
  'price_missing',
  'coupon_unset',
  'billing_upstream',
  'billing_store',
  'mismatch',
  'not_complete',
  'no_subscription',
  'bad_token',
  'no_customer',
  // `POST /billing/refresh` could not read or throttle the billing row (its `refresh_failed` log).
  'refresh_failed',
  // The sandbox lane's guards (infrastructure/lambda/billing): all show the generic copy.
  'mode_mismatch',
  'sandbox_origin',
  'live_family',
  'table_unset',
] as const;

/** Lambda codes plus the client-side ones. */
export type BillingErrorCode =
  | (typeof LAMBDA_CODES)[number]
  | 'unauthorized'
  | 'rate_limited'
  | 'network'
  | 'not_configured'
  | 'unknown';

export class BillingApiError extends Error {
  readonly code: BillingErrorCode;
  readonly httpStatus: number;
  constructor(code: BillingErrorCode, httpStatus: number, message?: string) {
    super(message ?? `billing ${code} (${httpStatus})`);
    this.name = 'BillingApiError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface CheckoutSessionRequest {
  familyId: string;
  plan: PlanId;
  interval: PlanInterval;
  /** Lower-case ISO code, the Lambda's vocabulary (`usd` | `sgd`). */
  currency: 'usd' | 'sgd';
  /** Colours the embedded Checkout paints; there is no Appearance API on Embedded Checkout. */
  theme: 'light' | 'dark';
}

export interface CheckoutSession {
  sessionId: string;
  clientSecret: string;
}

const KNOWN: ReadonlySet<string> = new Set<string>(LAMBDA_CODES);

async function post<T>(path: string, body: object, signal?: AbortSignal): Promise<T> {
  const baseUrl = billingBaseUrl.replace(/\/+$/, '');
  if (!baseUrl || !API_KEY)
    throw new BillingApiError('not_configured', 0, 'billing endpoint unset');
  // `timeoutSignal`, not `AbortSignal.timeout`: that is missing on iOS 15's WebView, and
  // calling it there would throw before the request is made.
  const deadline = timeoutSignal(BILLING_TIMEOUT_MS, signal);
  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': API_KEY },
      body: JSON.stringify(body),
      signal: deadline,
    });
  } catch (err) {
    throw new BillingApiError('network', 0, networkMessage(err, deadline));
  }
  let json: { code?: string; error?: string } & Record<string, unknown> = {};
  try {
    json = (await res.json()) as typeof json;
  } catch (err) {
    // The deadline landing while the body streams: no answer, not an empty one (an empty 200
    // would read as "already claimed" or "no verdict").
    if (deadline.aborted) throw new BillingApiError('network', 0, networkMessage(err, deadline));
    // A non-JSON body (an API Gateway 429/503 page) is classified by status below; say so.
    logEvent({
      level: 'debug',
      surface: 'billing-ui',
      message: 'billing response body was not JSON',
      context: { action: 'non_json_body', http_status: res.status },
      error: err,
    });
    json = {};
  }
  if (!res.ok) {
    // 429 comes from the API Gateway route throttle (burst 5 / 2 rps), not the Lambda: no `code`.
    const code: BillingErrorCode =
      res.status === 401
        ? 'unauthorized'
        : res.status === 429
          ? 'rate_limited'
          : json.code && KNOWN.has(json.code)
            ? (json.code as BillingErrorCode)
            : 'unknown';
    throw new BillingApiError(
      code,
      res.status,
      typeof json.error === 'string' ? json.error : undefined
    );
  }
  return json as T;
}

/** A `network` failure's message: says when it was the deadline, never the request body. */
function networkMessage(err: unknown, deadline: AbortSignal): string {
  const reason = deadline.reason as { name?: string } | undefined;
  if (deadline.aborted && reason?.name === 'TimeoutError') {
    return `no answer from the billing API within ${BILLING_TIMEOUT_MS / 1000}s`;
  }
  return err instanceof Error ? err.message : String(err);
}

export function createCheckoutSession(
  req: CheckoutSessionRequest,
  signal?: AbortSignal
): Promise<CheckoutSession> {
  return post<CheckoutSession>('/billing/checkout-session', req, signal);
}

/** `{ planToken }` on the first claim, `{}` on any later one. */
export function claim(
  req: { familyId: string; sessionId: string; clientSecret: string },
  signal?: AbortSignal
): Promise<{ planToken?: string }> {
  return post<{ planToken?: string }>('/billing/claim', req, signal);
}

/**
 * What `POST /billing/refresh` answers. `changed` after a sync from Stripe; `throttled` when this
 * family was refreshed in the last 15 seconds (nothing ran); `reason: 'no_row'` when the family
 * has no billing row (nothing to sync, nothing written). `tokenOk` only when a `planToken` was
 * sent: whether it matches the row's token hash. `syncFailed: true` (HTTP 200) when the sync from
 * Stripe failed but the token compare ran: its `tokenOk` is still a definite answer.
 */
export interface RefreshAnswer {
  changed?: boolean;
  throttled?: boolean;
  reason?: 'no_row';
  tokenOk?: boolean;
  syncFailed?: boolean;
}

/**
 * Sync this family's billing row from Stripe now (R1.3): a parent who has just paid on another
 * device, or a lost webhook. Called by `entitlementStore.recheck()` before its forced registry
 * ask. `planToken` (optional) is a token to verify (the file's, a device copy, an unstored token,
 * or a plan link's); see `RefreshAnswer.tokenOk`. A lost token is replaced only by ops
 * (`billing-cohort.mjs --issue-token`), never by a call from the app; this check is how the app
 * accepts the link ops emails.
 */
export function refresh(
  familyId: string,
  planToken?: string,
  signal?: AbortSignal
): Promise<RefreshAnswer> {
  return post<RefreshAnswer>(
    '/billing/refresh',
    planToken === undefined ? { familyId } : { familyId, planToken },
    signal
  );
}

export function createPortalSession(
  req: { familyId: string; planToken: string },
  signal?: AbortSignal
): Promise<{ url: string }> {
  return post<{ url: string }>('/billing/portal-session', req, signal);
}
