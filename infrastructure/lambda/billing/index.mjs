/* global Buffer */
/**
 * Billing Lambda (#95 Phase 5): the one place beanies.family talks to Stripe.
 *
 * Five routes on the shared HTTP API (`api.beanies.family`), under an optional `ROUTE_PREFIX`
 * (empty for prod; `/sandbox` for the sandbox lane, so its routes are `/sandbox/billing/...`):
 *
 *   POST /billing/checkout-session  { familyId, plan, interval, currency, theme? }
 *                                   -> { sessionId, clientSecret }     (x-api-key)
 *   POST /billing/claim             { familyId, sessionId, clientSecret }
 *                                   -> { planToken } once, then {}      (x-api-key)
 *                                      ({} too for a session whose subscription is not the
 *                                      family's current one: a replayed old checkout, or a
 *                                      second one still billing, which alarms as
 *                                      `[billing] duplicate_subscription`)
 *   POST /billing/portal-session    { familyId, planToken }
 *                                   -> { url }                          (x-api-key)
 *   POST /billing/refresh           { familyId, planToken? }
 *                                   -> { changed, tokenOk? } | { throttled: true }
 *                                      | { changed: false, reason: 'no_row' }   (x-api-key)
 *                                      | { changed: false, tokenOk, syncFailed: true } (a
 *                                      planToken was sent and the Stripe sync failed)
 *   POST /billing/webhook          Stripe event                        (Stripe-Signature ONLY)
 *
 * plus one non-HTTP entry: `{ task: 'reconcile' }` from the 6-hourly EventBridge rule
 * (`reconcile.mjs`). An HTTP caller cannot reach it: payload 2.0 puts the body in a string.
 *
 * THE WEBHOOK ROUTE IS THE FIRST IN THIS REPO THAT SKIPS `x-api-key`. Its authentication is the
 * HMAC signature over the exact bytes Stripe sent (`webhookSignature.mjs`); Stripe cannot send
 * our bundle key, and a shared soft key on that route would add nothing to a real signature.
 *
 * WHAT THE ROW LOOKS LIKE AND WHO WRITES IT: `modules/billing/main.tf` header. Every write here
 * is an `UpdateItem SET` on this Lambda's own attributes (`ddb.mjs` `updateSetInput`), never a
 * PutItem, so the cohort script's `cohort`/`trialEndsAt` survive every sync.
 *
 * A LOST PLAN TOKEN has no public route. Ops mints a new one with
 * `scripts/billing-cohort.mjs --issue-token <familyId> --apply` (the same `mintPlanToken` and the
 * same three attributes as the claim) and emails the printed link to the paying owner; the app
 * confirms the token with `POST /billing/refresh { familyId, planToken }` (`tokenOk`).
 *
 * STRIPE IS THE SOURCE OF TRUTH (plan 2026-12-11 R1). Subscription state is written by ONE writer
 * (`subscription.mjs` `writeSubscription`) with a read-instant ordering condition, through ONE
 * caller, `syncFamilyFromStripe` (`reconcile.mjs`), which the claim, the webhook, `refresh` and
 * the reconciler call. A claimed session or a webhook is only a hint that something changed: the
 * sync lists the customer's subscriptions and writes the BEST one, so an event (or a replayed old
 * checkout session) for an old subscription can never displace a current `active` one, and a lost
 * webhook is repaired by the next refresh or sweep. There is no event ledger and no second item
 * shape in the table.
 *
 * DRY-RUN: nothing here enforces anything. The row is DATA; `BILLING_ENFORCE` (registry) and
 * the `pricing` flag (client) decide whether anyone acts on it.
 *
 * Every log line is either a JSON decision line (`msg`, `family_id_hash`, closed-enum fields)
 * or a `[billing] <prefix>` triage line with a remediation sentence. `WEBHOOK_APPLY_FAILED_PREFIX`
 * has a CloudWatch metric filter + alarm (`alarms.mjs` pins the string to the Terraform).
 */

import {
  hash,
  getRow,
  mintPlanToken,
  updateSetInput,
  resolveClient,
  marshalKey,
  unmarshall,
} from './ddb.mjs';
import { verifyStripeSignature, safeEqual } from './webhookSignature.mjs';
import {
  BillingUpstreamError,
  findPriceByLookupKey,
  createCheckoutSession,
  retrieveCheckoutSession,
  updateCheckoutSession,
  retrieveSubscription,
  listSubscriptions,
  retrieveCharge,
  createPortalSession,
} from './stripeApi.mjs';
import {
  WEBHOOK_APPLY_FAILED_PREFIX,
  WEBHOOK_SIGNATURE_FAILED_PREFIX,
  WEBHOOK_SECRET_UNSET_PREFIX,
  MODE_MISMATCH_PREFIX,
  CLAIM_FAILED_PREFIX,
  RECONCILE_FAILED_PREFIX,
  DUPLICATE_SUBSCRIPTION_PREFIX,
} from './alarms.mjs';
import {
  SLACK_SUBSCRIPTION_EXPAND,
  formatSubscriptionMessage,
  formatChargeNotice,
  postToSlack,
} from './slack.mjs';
import {
  PLANS,
  INTERVALS,
  CURRENCIES,
  COHORTS,
  SUBSCRIBED_STATUSES,
  TERMINAL_STATUSES,
  UUID_RE,
  env,
  idOf,
  logLine,
  logUpstream,
  parseLookupKey,
  subscriptionAttrs,
} from './subscription.mjs';
import { syncFamilyFromStripe, reconcileAll } from './reconcile.mjs';

// What this module's tests (and older importers) read from here; they now live in the leaf.
export {
  PLANS,
  INTERVALS,
  CURRENCIES,
  COHORTS,
  SUBSCRIBED_STATUSES,
  TERMINAL_STATUSES,
  parseLookupKey,
  subscriptionAttrs,
};

// ── Vocabulary ───────────────────────────────────────────────────────────────

export const ROUTES = Object.freeze({
  checkout: '/billing/checkout-session',
  claim: '/billing/claim',
  portal: '/billing/portal-session',
  refresh: '/billing/refresh',
  webhook: '/billing/webhook',
});

/** The only cohort that is a COUPON; `first_ten` is its own set of Prices. */
export const COUPON_COHORT = 'pre_v1';
/** The retryable 502 body: the app keeps a saved checkout session on it and claims again. */
const BILLING_UPSTREAM_BODY = Object.freeze({
  error: 'Stripe could not be reached',
  code: 'billing_upstream',
});
export const WEBHOOK_EVENTS = new Set([
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
]);
/**
 * Events that change NO state and only post a notice to #beanies-leavers, so greg can cancel the
 * subscription (in Stripe, a refund or a dispute does not end it). Handled BEFORE the
 * `metadata.familyId` check: a Charge or a Dispute carries no family.
 */
export const NOTIFY_ONLY_EVENTS = new Set(['charge.refunded', 'charge.dispute.created']);

/** At most one refresh per family per this window (the `refreshedAt` conditional write). */
export const REFRESH_THROTTLE_MS = 15_000;

const PLAN_TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;

/**
 * Colours the embedded Checkout is asked to paint (`branding_settings`, per session). Embedded
 * Checkout has NO Appearance API on dahlia, so "dark mode" is these flat colours: page ground
 * and the house orange. Values mirror `packages/brand/theme.css` (`surface-raised` on dark).
 */
export const BRANDING = Object.freeze({
  light: {
    background_color: '#ffffff',
    button_color: '#f15d22',
    border_style: 'rounded',
    font_family: 'inter',
  },
  dark: {
    background_color: '#1e2a36',
    button_color: '#f15d22',
    border_style: 'rounded',
    font_family: 'inter',
  },
});

const CLAIM_REMEDIATION =
  'The payment completed but no plan token was issued. The app keeps the checkout session and ' +
  'retries this claim on its next Plan page visit or app start. If that cannot work (the session ' +
  'was lost with the device), issue a token: node scripts/billing-cohort.mjs --issue-token ' +
  "<familyId> --apply, and email the link it prints to the Stripe payer's address only " +
  '(docs/runbooks/pricing-launch.md, "A paying family lost its plan token").';
const CLAIM_NO_MATCH_REMEDIATION =
  'Stripe lists no subscription carrying this family in metadata.familyId, not even the checkout ' +
  "session's own, so no sync can ever land it and no token was minted. Checkout always sets " +
  "that metadata: compare the session's subscription in the Stripe Dashboard (metadata.familyId " +
  'edited or removed?) and check that STRIPE_SECRET_KEY is the right mode. Once the metadata names ' +
  "the family, the app's next retry of this claim mints the token.";
const DUPLICATE_SUBSCRIPTION_REMEDIATION =
  'Two subscriptions are billing this family (two checkouts, opened before either paid, both ' +
  'paid). The billing row and the plan token follow `current`; `subscription` keeps charging and ' +
  'nothing in the app can end it. Cancel (and refund) `subscription` in the Stripe Dashboard; ' +
  '#beanies-leavers has the family and the plan.';
const WEBHOOK_APPLY_REMEDIATION =
  'Stripe will retry this event. Check BILLING_TABLE_NAME, the Lambda dynamodb:UpdateItem grant ' +
  "on the billing table, and STRIPE_SECRET_KEY (the customer's subscriptions are re-read from " +
  'Stripe on every sync).';
const SIGNATURE_REMEDIATION =
  'A request reached the webhook route without a valid Stripe-Signature. One is a probe; several ' +
  "in a few minutes mean STRIPE_WEBHOOK_SECRET no longer matches the Dashboard endpoint's " +
  'signing secret (rotated, or the sandbox and live secrets swapped): set ' +
  'TF_VAR_stripe_webhook_secret and re-apply.';
const REFRESH_REMEDIATION =
  'POST /billing/refresh could not write the billing row. Check BILLING_TABLE_NAME and the Lambda ' +
  'dynamodb:GetItem / UpdateItem grants on the billing table. The app falls back to its next ' +
  'registry ask; the 6-hourly reconciler still syncs the row.';

// ── HTTP plumbing ────────────────────────────────────────────────────────────

function headersFor(event, allowedOrigins) {
  const origin = event?.headers?.origin;
  const allowedOrigin = origin && allowedOrigins.includes(origin) ? origin : allowedOrigins[0];
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'Content-Type, x-api-key',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
}

function response(statusCode, body, event, allowedOrigins) {
  return {
    statusCode,
    headers: headersFor(event, allowedOrigins),
    body: body === null ? '' : JSON.stringify(body),
  };
}

/** The raw bytes of the request body. API Gateway v2 may base64-encode it. */
export function rawBodyOf(event) {
  if (typeof event?.body !== 'string') return Buffer.alloc(0);
  return event.isBase64Encoded
    ? Buffer.from(event.body, 'base64')
    : Buffer.from(event.body, 'utf8');
}

function parseJson(raw) {
  try {
    const v = JSON.parse(raw.toString('utf8') || '{}');
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

// ── Row shaping ──────────────────────────────────────────────────────────────

export function lookupKeyFor({ cohort, plan, interval, currency }) {
  return `${cohort ?? 'list'}.${plan}.${interval}.${currency}`;
}

// ── Slack (#beanies-joiners, #beanies-leavers) ───────────────────────────────

/**
 * True when THIS `customer.subscription.updated` event is the one that scheduled a cancel: its
 * `data.previous_attributes` show `cancel_at` or `cancel_at_period_end` changed, and before the
 * change neither was set. Read from the EVENT, never the row: `refresh` and the reconciler write
 * `cancelAt` too, so a row that already shows the cancel says nothing about whether it was
 * announced. A changed end date, an undone cancel, or any other update while a cancel is pending
 * answers false; a redelivery of the scheduling event answers true again (and posts again, as
 * every kind does).
 */
export function cancelJustScheduled(data) {
  const before = data?.previous_attributes;
  if (!before || typeof before !== 'object') return false;
  const changedAt = Object.hasOwn(before, 'cancel_at');
  const changedAtEnd = Object.hasOwn(before, 'cancel_at_period_end');
  if (!changedAt && !changedAtEnd) return false;
  const wasAt = changedAt ? before.cancel_at : data.object?.cancel_at;
  const wasAtEnd = changedAtEnd ? before.cancel_at_period_end : data.object?.cancel_at_period_end;
  return typeof wasAt !== 'number' && wasAtEnd !== true;
}

/**
 * Which Slack line, if any, an applied webhook earns. Called only for an event about the family's
 * CURRENT subscription, so `attrs` (Stripe's current state, from the sync) are that
 * subscription's. `data` is the event's `data`: a cancellation posts only for the event that
 * scheduled it (`cancelJustScheduled`) while Stripe still has it scheduled, and not once it has
 * already ended (the `deleted` event says that). Renewals and payment-method changes post nothing.
 */
export function slackKindFor(type, attrs, data) {
  if (type === 'customer.subscription.created') return 'created';
  if (type === 'customer.subscription.deleted') return 'ended';
  if (type !== 'customer.subscription.updated' || !attrs?.cancelAt) return null;
  if (TERMINAL_STATUSES.has(attrs.status)) return null;
  return cancelJustScheduled(data) ? 'cancel_scheduled' : null;
}

/**
 * Which channel a Slack kind posts to, and its webhook. Positive growth (`created`) goes to
 * #beanies-joiners; a cancellation or an end is a negative non-error event, #beanies-leavers
 * (`~/projects/beanies-ops/docs/runbooks/slack-channels.md`). An unset URL is returned as `''`
 * for that channel: it never falls back to the other one.
 */
export function webhookFor(kind, cfg) {
  return kind === 'created'
    ? { channel: 'joiners', url: cfg.slackJoinersWebhookUrl }
    : { channel: 'leavers', url: cfg.slackLeaversWebhookUrl };
}

const WEBHOOK_VARIABLES = {
  joiners:
    'SLACK_JOINERS_WEBHOOK_URL (TF_VAR_slack_joiners_webhook_url, the SLACK_WEBHOOK_URL GitHub secret)',
  leavers: 'SLACK_LEAVERS_WEBHOOK_URL (TF_VAR_slack_leavers_webhook_url)',
};

/** The registry row (name, owner email); a localhost family lives in the DEV table. */
async function registryRowFor(familyId, cfg, ddb) {
  const row = cfg.registryTable ? await getRow(cfg.registryTable, familyId, ddb) : null;
  if (row || !cfg.registryDevTable) return row;
  return getRow(cfg.registryDevTable, familyId, ddb);
}

/**
 * Post the subscription event to Slack. NEVER throws and never fails the webhook: every miss is
 * a `slack_post_*` / `slack_detail_failed` decision line plus a console.warn. A detail read that
 * fails (registry, expanded retrieve) still posts, with less detail. `extra` is passed through to
 * `formatSubscriptionMessage` (`currentSubscriptionId` for `duplicate_subscription`).
 */
async function notifySubscriptionSlack(kind, familyId, attrs, previous, cfg, ddb, extra = {}) {
  const { channel, url } = webhookFor(kind, cfg);
  try {
    if (!url) {
      logLine('slack_post_skipped', familyId, { kind, channel, reason: 'no_url' });
      return;
    }
    const detail = async (what, read) => {
      try {
        return await read();
      } catch (err) {
        console.warn(`[billing] slack_detail_failed what=${what}`, err?.message ?? err);
        logLine('slack_detail_failed', familyId, {
          kind,
          detail: what,
          action: err instanceof BillingUpstreamError ? err.action : 'ddb_get',
          http_status: err instanceof BillingUpstreamError ? err.httpStatus : null,
        });
        return null;
      }
    };
    const [registry, sub] = await Promise.all([
      detail('registry', () => registryRowFor(familyId, cfg, ddb)),
      detail('subscription', () =>
        retrieveSubscription(attrs.stripeSubscriptionId, { expand: SLACK_SUBSCRIPTION_EXPAND })
      ),
    ]);
    const text = formatSubscriptionMessage(kind, attrs, {
      familyId,
      familyName: registry?.familyName ?? null,
      ownerEmail: registry?.ownerEmail ?? null,
      cohort: COHORTS.has(previous?.cohort) ? previous.cohort : null,
      sub,
      ...extra,
    });
    const r = await postToSlack(url, text);
    if (r.ok) {
      logLine('slack_posted', familyId, { kind, channel });
      return;
    }
    console.warn(
      `[billing] slack_post_failed kind=${kind} channel=${channel} reason=${r.reason} http_status=${r.httpStatus ?? '-'}\n` +
        `Check ${WEBHOOK_VARIABLES[channel]}. Joiners and leavers are separate webhooks: SLACK_JOINERS_WEBHOOK_URL for created, SLACK_LEAVERS_WEBHOOK_URL for cancel_scheduled / ended / duplicate_subscription.`
    );
    logLine('slack_post_failed', familyId, {
      kind,
      channel,
      reason: r.reason,
      http_status: r.httpStatus ?? null,
    });
  } catch (err) {
    console.warn('[billing] slack_post_failed reason=exception', err);
    logLine('slack_post_failed', familyId, { kind, channel, reason: 'exception' });
  }
}

// ── Sandbox lane guards ──────────────────────────────────────────────────────

/**
 * The request path with this instance's `ROUTE_PREFIX` removed, so routing compares against the
 * one frozen `ROUTES` table. A path WITHOUT the prefix on a prefixed instance becomes '' and falls
 * through to the 404: the sandbox lane never answers a prod path, and vice versa.
 */
export function routePathOf(event, prefix) {
  const raw = event?.requestContext?.http?.path ?? event?.rawPath ?? '';
  if (!prefix) return raw;
  return raw.startsWith(prefix + '/') ? raw.slice(prefix.length) : '';
}

/**
 * True when STRIPE_MODE and the key disagree. Unset mode: no guard (a self-host). Any OTHER
 * value ('Sandbox', 'test', a typo) also counts as a mismatch: an unrecognised mode would
 * otherwise silently disable every sandbox guard, so it fails closed instead.
 */
function modeMismatch(cfg) {
  if (!cfg.stripeMode) return false;
  if (cfg.stripeMode === 'sandbox') return cfg.liveKey;
  if (cfg.stripeMode === 'live') return !cfg.liveKey;
  return true;
}

/** The alarmed `mode_mismatch` lines. Shared by the HTTP path and the reconcile task. */
function logModeMismatch(cfg) {
  console.error(
    `${MODE_MISMATCH_PREFIX}: STRIPE_MODE=${cfg.stripeMode} but STRIPE_SECRET_KEY is a ${cfg.liveKey ? 'live' : 'test'} key.\n` +
      'STRIPE_MODE must be "live" or "sandbox" and match the key: set modules/billing `stripe_mode` (sandbox lane: the SANDBOX pair; prod: the LIVE pair) and re-apply.'
  );
  logLine('mode_mismatch', null, { kind: cfg.stripeMode });
}

/** The `table_unset` line. Shared by the HTTP path and the reconcile task. */
function logTableUnset() {
  console.error(
    '[billing] table_unset: BILLING_TABLE_NAME is empty; wire module.billing.table_name into the Lambda env.'
  );
}

/**
 * The sandbox lane serves localhost only. A browser on any other origin (app.beanies.family
 * included) is refused, so a production page can never open a TEST MODE checkout or portal here.
 * Not an abuse control (a script can send any Origin): the test key and the throttles bound that.
 * Returns the refusal, or null to proceed. `route` names the decision line
 * (checkout | portal | refresh).
 */
function sandboxOriginRefusal(route, familyId, event, cfg) {
  if (cfg.stripeMode !== 'sandbox') return null;
  const origin = event?.headers?.origin;
  if (origin && cfg.devOrigins.has(origin)) return null;
  logLine(`${route}_refused`, familyId, { reason: 'sandbox_origin' });
  return {
    status: 403,
    body: {
      error: 'The sandbox billing lane serves only localhost dev origins',
      code: 'sandbox_origin',
    },
  };
}

// ── Route handlers ───────────────────────────────────────────────────────────

/**
 * Checkout and the portal are web only: the single payment rail is the web (project rule: no
 * price, link or purchase surface on native), and the client gate hides both on native. This is
 * the server's half, and THE SERVER CAN REFUSE iOS ONLY. The iOS WebView sends its own scheme,
 * `capacitor://app.beanies.family`. The Android WebView serves the bundle under the web origin
 * itself, `https://app.beanies.family` (`capacitor.config.ts`: `androidScheme: 'https'` and
 * `hostname`), so nothing in the request tells Android from the web, and Android is held by the
 * client gate alone. Both apps may call `refresh`: the iOS origin is in CORS_ORIGINS for that,
 * and Android already matches the web origin.
 */
const NATIVE_ORIGIN_RE = /^capacitor:\/\//;

function nativeOriginRefusal(route, familyId, event) {
  const origin = event?.headers?.origin;
  if (!origin || !NATIVE_ORIGIN_RE.test(origin)) return null;
  logLine(`${route}_refused`, familyId, { reason: 'native_origin' });
  return {
    status: 403,
    body: { error: 'Plans are managed on the web', code: 'native_origin' },
  };
}

async function handleCheckout(body, event, cfg, ddb) {
  const { familyId, plan, interval, currency, theme } = body;
  if (
    !UUID_RE.test(String(familyId)) ||
    !PLANS.has(plan) ||
    !INTERVALS.has(interval) ||
    !CURRENCIES.has(currency)
  ) {
    return { status: 400, body: { error: 'Invalid request', code: 'invalid_request' } };
  }
  // basic is sold by the year only (packages/brand/pricing.ts MODEL note).
  if (plan === 'basic' && interval !== 'year') {
    return { status: 400, body: { error: 'basic is yearly only', code: 'invalid_request' } };
  }
  const sandboxRefusal = sandboxOriginRefusal('checkout', familyId, event, cfg);
  if (sandboxRefusal) return sandboxRefusal;
  const nativeRefusal = nativeOriginRefusal('checkout', familyId, event);
  if (nativeRefusal) return nativeRefusal;
  const origin = event?.headers?.origin;
  const isDevOrigin = Boolean(origin && cfg.devOrigins.has(origin));
  if (isDevOrigin && cfg.liveKey) {
    // A localhost checkout against LIVE keys would take real money. Dev origins check out on the
    // sandbox lane (`/sandbox/billing/*`, STRIPE_MODE=sandbox) or the local harness (local.mjs);
    // with a sandbox key there is no money to protect.
    logLine('checkout_refused', familyId, { reason: 'dev_origin' });
    return {
      status: 403,
      body: { error: 'Checkout is not available from a dev origin', code: 'dev_origin' },
    };
  }
  const registryTable =
    isDevOrigin && cfg.registryDevTable ? cfg.registryDevTable : cfg.registryTable;

  // One parallel batch. On the sandbox lane the third read is the PROD registry, for live_family.
  const [registry, billing, liveRow] = await Promise.all([
    getRow(registryTable, familyId, ddb),
    getRow(cfg.billingTable, familyId, ddb),
    cfg.stripeMode === 'sandbox' ? getRow(cfg.registryTable, familyId, ddb) : null,
  ]);
  if (liveRow) {
    // A REAL family opened on `npm run dev`. A sandbox checkout would end in a claim that writes a
    // sandbox plan token into its Drive-synced doc, and in prod the live family would then fail
    // the portal (`bad_token`) and drop to the free AI tier. Billing tests use localhost-created
    // families, which exist only in the dev registry table.
    logLine('checkout_refused', familyId, { reason: 'live_family' });
    return {
      status: 403,
      body: {
        error: 'Sandbox checkout is for localhost-created families only',
        code: 'live_family',
      },
    };
  }
  if (!registry || registry.deletedAt) {
    logLine('checkout_refused', familyId, { reason: 'unknown_family' });
    return { status: 404, body: { error: 'Family not found', code: 'unknown_family' } };
  }
  if (billing && SUBSCRIBED_STATUSES.has(billing.status)) {
    logLine('checkout_refused', familyId, { reason: 'already_subscribed' });
    return {
      status: 409,
      body: { error: 'This family already has a plan', code: 'already_subscribed' },
    };
  }

  const cohort = billing && COHORTS.has(billing.cohort) ? billing.cohort : null;
  // The coupon cohort buys the LIST price and gets its discount below; only `first_ten` has
  // Prices of its own. Asking Stripe for `pre_v1.*` refused every pre-v1 family at launch.
  const priceCohort = cohort === COUPON_COHORT ? null : cohort;
  const lookupKey = lookupKeyFor({ cohort: priceCohort, plan, interval, currency });
  const price = await findPriceByLookupKey(lookupKey);
  if (!price) {
    console.error(
      `[billing] price_missing lookup_key=${lookupKey}\nCreate a Price with this lookup_key in the Stripe Dashboard (docs/runbooks/pricing-launch.md), same key in sandbox and live.`
    );
    logLine('checkout_refused', familyId, {
      reason: 'price_missing',
      cohort,
      plan,
      interval,
      currency,
    });
    return {
      status: 502,
      body: { error: 'That plan is not available right now', code: 'price_missing' },
    };
  }

  const params = {
    ui_mode: 'embedded_page',
    redirect_on_completion: 'never',
    mode: 'subscription',
    client_reference_id: familyId,
    line_items: [{ price: price.id, quantity: 1 }],
    metadata: { familyId },
    subscription_data: { metadata: { familyId }, billing_mode: { type: 'flexible' } },
    branding_settings: BRANDING[theme === 'dark' ? 'dark' : 'light'],
  };
  if (billing?.stripeCustomerId) params.customer = billing.stripeCustomerId;
  else if (registry.ownerEmail) params.customer_email = registry.ownerEmail;
  if (cohort === COUPON_COHORT) {
    if (!cfg.coupon) {
      console.error(
        '[billing] coupon_unset: STRIPE_PRE_V1_COUPON is empty; set TF_VAR_stripe_pre_v1_coupon and re-apply.'
      );
      logLine('checkout_refused', familyId, { reason: 'coupon_unset' });
      return {
        status: 502,
        body: { error: 'That plan is not available right now', code: 'coupon_unset' },
      };
    }
    params.discounts = [{ coupon: cfg.coupon }];
  } else if (cohort === null) {
    // Every list-price checkout, monthly or yearly, on either plan, shows Stripe's promotion-code
    // field. Stripe cannot restrict a coupon by billing interval (`applies_to` takes products
    // only), so every code must be interval-fair by construction: a percentage over whole years
    // (`duration_in_months` a multiple of 12), as `V1_COUPON` in packages/brand/pricing.ts is.
    // Never beside a cohort price: Stripe refuses `discounts` with it, and `first_ten` is
    // already the founding price.
    params.allow_promotion_codes = true;
  }

  const session = await createCheckoutSession(params);
  // THE CLAIM PROOF TRAVELS WITH THE SESSION. Stripe does not echo `client_secret` once a session
  // completes, so the sha256 of the secret is stamped into the session's own metadata now, and
  // the claim compares the secret it is handed against `session.metadata.secretHash`. On the
  // session, not on the family's row: a row slot is last-writer-wins, and a family with two tabs
  // (or a remount racing a cold Lambda) pays in the session whose hash was just overwritten.
  if (typeof session?.client_secret === 'string') {
    await updateCheckoutSession(session.id, {
      metadata: { familyId, secretHash: hash(session.client_secret) },
    });
  }
  logLine('checkout_session_created', familyId, {
    plan,
    interval,
    currency,
    cohort,
    promo_codes: params.allow_promotion_codes === true,
    theme: theme === 'dark' ? 'dark' : 'light',
  });
  return { status: 200, body: { sessionId: session.id, clientSecret: session.client_secret } };
}

/**
 * THE CLAIM MUST ANSWER BEFORE API GATEWAY GIVES UP (its 30 s integration cap; this function's
 * own timeout is 120 s, for the reconciler). A token minted and then answered after the gateway
 * has sent the app a 504 is lost: the app keeps its session, retries, the retry answers `{}`
 * (already claimed) and the app drops the session. So nothing best-effort may hold the answer
 * past `claimAnswerBy`, counted from when the gateway received the request.
 */
const GATEWAY_LIMIT_MS = 30_000;
const CLAIM_ANSWER_MARGIN_MS = 3_000;
/** Kept free before `claimAnswerBy` for the mint's one conditional write. */
const MINT_WRITE_RESERVE_MS = 1_000;

function claimAnswerBy(event) {
  const t = Number(event?.requestContext?.timeEpoch);
  const receivedAt = Number.isFinite(t) && t > 0 ? Math.min(t, Date.now()) : Date.now();
  return receivedAt + GATEWAY_LIMIT_MS - CLAIM_ANSWER_MARGIN_MS;
}

/** True when `promise` settles within `ms`; false when the timer wins (the promise runs on). */
async function settlesWithin(promise, ms) {
  let timer;
  const expired = new Promise((resolve) => {
    timer = setTimeout(resolve, ms, false);
  });
  try {
    return await Promise.race([
      promise.then(
        () => true,
        () => true
      ),
      expired,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A SECOND SUBSCRIPTION STILL BILLING. Checkout refuses only a row that is already subscribed,
 * so two parents who open it on two devices before either pays can both pay. The sync keeps the
 * best one; the other keeps charging, and its claim is refused as `not_current` (`{}`, which the
 * app reads as "drop this session"), or, when it claimed first, the later claim mints over it.
 * Nothing in the app can end it, so it pages and posts the ids to #beanies-leavers.
 *
 * Runs AFTER the mint and never throws, so it cannot change the claim's answer: the alarmed line
 * first (synchronous, it always lands), then the Slack posts (an expanded Stripe retrieve of up
 * to 8 s and a post of up to 3 s each), abandoned at `answerBy`. A store failure on the mint
 * skips this for that attempt; the app's retry of the claim reports it.
 */
async function reportDuplicateSubscriptions(familyId, subscriptionId, synced, cfg, ddb, answerBy) {
  const kind = 'duplicate_subscription';
  try {
    const duplicates = synced.candidates.filter(
      (other) =>
        other?.id !== synced.picked.id &&
        SUBSCRIBED_STATUSES.has(other?.status) &&
        String(other.metadata?.familyId ?? '').toLowerCase() === familyId.toLowerCase()
    );
    if (!duplicates.length) return;
    for (const other of duplicates) {
      console.error(
        `${DUPLICATE_SUBSCRIPTION_PREFIX} familyHash=${hash(familyId)} subscription=${other.id} status=${other.status} current=${synced.picked.id}\n${DUPLICATE_SUBSCRIPTION_REMEDIATION}`
      );
      logLine(kind, familyId, {
        subscription_id: other.id,
        status: other.status,
        current_subscription_id: synced.picked.id,
        is_session_subscription: other.id === subscriptionId,
      });
    }
    const { channel } = webhookFor(kind, cfg);
    const budgetMs = answerBy - Date.now();
    if (budgetMs <= 0) {
      logLine('slack_post_skipped', familyId, { kind, channel, reason: 'claim_deadline' });
      return;
    }
    const posts = (async () => {
      for (const other of duplicates) {
        await notifySubscriptionSlack(
          kind,
          familyId,
          subscriptionAttrs(other),
          synced.previous,
          cfg,
          ddb,
          {
            currentSubscriptionId: synced.picked.id,
          }
        );
      }
    })();
    if (!(await settlesWithin(posts, budgetMs))) {
      console.warn(
        `[billing] slack_post_failed kind=${kind} channel=${channel} reason=claim_deadline`
      );
      logLine('slack_post_failed', familyId, { kind, channel, reason: 'claim_deadline' });
    }
  } catch (err) {
    console.warn('[billing] duplicate_report_failed', err);
    logLine('duplicate_report_failed', familyId, {});
  }
}

async function handleClaim(body, event, cfg, ddb) {
  const answerBy = claimAnswerBy(event);
  const { familyId, sessionId, clientSecret } = body;
  if (
    !UUID_RE.test(String(familyId)) ||
    typeof sessionId !== 'string' ||
    !/^cs_[A-Za-z0-9_]+$/.test(sessionId) ||
    typeof clientSecret !== 'string' ||
    !clientSecret
  ) {
    return { status: 400, body: { error: 'Invalid request', code: 'invalid_request' } };
  }
  let session;
  try {
    session = await retrieveCheckoutSession(sessionId);
  } catch (err) {
    // An unknown session id is a bad claim, not a Stripe outage: never `billing_upstream`.
    if (err instanceof BillingUpstreamError && err.httpStatus === 404) {
      logLine('claim_refused', familyId, { reason: 'unknown_session' });
      return {
        status: 403,
        body: { error: 'That checkout does not belong to this family', code: 'mismatch' },
      };
    }
    throw err;
  }
  // WHAT PROVES THE CALLER PAID. Stripe does NOT echo `client_secret` on retrieve once a session
  // is complete (verified 2026-10-01 on dahlia: `client_secret: null`), so the secret is compared
  // against the sha256 THIS Lambda stamped into the session's metadata when it created it
  // (`handleCheckout`). The proof travels with the session, so two open sessions cannot clobber
  // each other; a session id alone (a Dashboard export, a support screenshot) is not enough. The
  // id is bound to this family by `client_reference_id`, the session must be `complete`, and the
  // token is minted once per subscription (atomic compare-and-set below).
  const stampedHash = session?.metadata?.secretHash;
  const secretOk =
    typeof session?.client_secret === 'string'
      ? safeEqual(session.client_secret, clientSecret)
      : typeof stampedHash === 'string' && safeEqual(hash(clientSecret), stampedHash);
  if (!secretOk || session?.client_reference_id !== familyId) {
    logLine('claim_refused', familyId, { reason: 'mismatch' });
    return {
      status: 403,
      body: { error: 'That checkout does not belong to this family', code: 'mismatch' },
    };
  }
  if (session.status !== 'complete') {
    logLine('claim_refused', familyId, { reason: 'not_complete', detail: session.status });
    return { status: 409, body: { error: 'Payment is not complete yet', code: 'not_complete' } };
  }
  const subscriptionId = idOf(session.subscription);
  if (!subscriptionId) {
    logLine('claim_refused', familyId, { reason: 'no_subscription' });
    return {
      status: 409,
      body: { error: 'No subscription on that checkout', code: 'no_subscription' },
    };
  }

  // Land the family's CURRENT subscription NOW rather than waiting for the webhook (the client
  // refreshes its entitlement right after this call), through the same sync as every other
  // writer, with the session's subscription as the hint (it supplies the customer on a first
  // purchase, and it is always a candidate). NOT a write of whatever the session names: the app
  // keeps a completed session on the device until its token is in the family file
  // (`pendingClaim`), so a device can replay the checkout of a subscription the family has since
  // cancelled and replaced, and writing that one would put `canceled` over the current row.
  const synced = await syncFamilyFromStripe(
    familyId,
    { hintSubscriptionId: subscriptionId, source: 'claim' },
    { ddb }
  );
  if (!synced.picked) {
    // `no_match`: not even the session's own subscription names this family, so no sync can
    // ever land it and a token would prove nothing. 500, never `{}`: the app keeps the session
    // and retries, and the alarmed line pages (money was taken).
    console.error(`${CLAIM_FAILED_PREFIX} reason=${synced.outcome}\n${CLAIM_NO_MATCH_REMEDIATION}`);
    logLine('claim_failed', familyId, { action: 'sync', reason: synced.outcome });
    return {
      status: 500,
      body: { error: 'Billing is unavailable right now', code: 'billing_store' },
    };
  }

  // ONE atomic mint PER SUBSCRIPTION, and only for the family's CURRENT one: the SET lands only
  // when the row's subscription (just written by the sync, or by a fresher read that landed
  // first) IS this session's, and no token was claimed for it yet. Two concurrent claims (a
  // double-tapped retry, two tabs) cannot both mint; the loser gets `{}` exactly like a
  // deliberate replay, and the token the winner's browser stored is the one on the row. A family
  // that cancels and later subscribes again gets a fresh token for the new subscription (its old
  // doc token stops working, which is correct), and a replay of the OLD checkout afterwards
  // mints nothing: `{}` is the app's "this session can never mint; drop it" answer.
  // THE MINT'S THREE ATTRIBUTES are also what `billing-cohort.mjs --issue-token` writes (through
  // the same `mintPlanToken`); change one and change the other.
  // The mint comes BEFORE the duplicate report (`reportDuplicateSubscriptions`), which is
  // best-effort and bounded by `answerBy`; the answer is decided here and never by the report.
  const { send, commands } = await resolveClient(ddb);
  // NEVER MINT A TOKEN THAT CANNOT BE ANSWERED. Past `answerBy` (less a reserve for the write
  // itself), the gateway may already have sent the app a 504, and a token minted now would be
  // lost. Defer instead: the retryable 502 keeps the app's saved session, and its next claim
  // mints. The alarmed duplicate line still lands (no Slack post: no budget is left).
  const lateMs = Date.now() - (answerBy - MINT_WRITE_RESERVE_MS);
  if (lateMs >= 0) {
    console.warn(
      `[billing] claim_deferred reason=claim_deadline late_ms=${lateMs}\nStripe was slow enough that the claim's answer could miss API Gateway's 30 s, so nothing was minted. The app keeps its saved session and its next claim mints; act only if this repeats for one family (then check Stripe latency in billing_upstream_error lines).`
    );
    logLine('claim_deferred', familyId, { reason: 'claim_deadline', late_ms: lateMs });
    await reportDuplicateSubscriptions(familyId, subscriptionId, synced, cfg, ddb, 0);
    return { status: 502, body: BILLING_UPSTREAM_BODY };
  }
  const { planToken, planTokenHash } = mintPlanToken();
  let answer;
  try {
    const input = updateSetInput(
      cfg.billingTable,
      familyId,
      {
        planTokenHash,
        tokenClaimedAt: new Date().toISOString(),
        claimedSubscriptionId: subscriptionId,
      },
      '#stripeSubscriptionId = :claimedSubscriptionId AND ' +
        '(attribute_not_exists(tokenClaimedAt) OR #claimedSubscriptionId <> :claimedSubscriptionId)'
    );
    input.ExpressionAttributeNames['#stripeSubscriptionId'] = 'stripeSubscriptionId';
    input.ReturnValuesOnConditionCheckFailure = 'ALL_OLD';
    await send(new commands.UpdateItemCommand(input));
    logLine('claim_ok', familyId, { detail: 'token_issued' });
    answer = { status: 200, body: { planToken } };
  } catch (err) {
    if (err?.name !== 'ConditionalCheckFailedException') throw err;
    const old = unmarshall(err.Item);
    if (old?.stripeSubscriptionId !== subscriptionId) {
      logLine('claim_refused', familyId, {
        reason: 'not_current',
        status: old?.status ?? null,
      });
    } else {
      logLine('claim_ok', familyId, { detail: 'already_claimed' });
    }
    answer = { status: 200, body: {} };
  }
  await reportDuplicateSubscriptions(familyId, subscriptionId, synced, cfg, ddb, answerBy);
  return answer;
}

async function handlePortal(body, event, cfg, ddb) {
  const { familyId, planToken } = body;
  if (
    !UUID_RE.test(String(familyId)) ||
    typeof planToken !== 'string' ||
    !PLAN_TOKEN_RE.test(planToken)
  ) {
    return { status: 400, body: { error: 'Invalid request', code: 'invalid_request' } };
  }
  const sandboxRefusal = sandboxOriginRefusal('portal', familyId, event, cfg);
  if (sandboxRefusal) return sandboxRefusal;
  const nativeRefusal = nativeOriginRefusal('portal', familyId, event);
  if (nativeRefusal) return nativeRefusal;
  const billing = await getRow(cfg.billingTable, familyId, ddb);
  const tokenOk =
    typeof billing?.planTokenHash === 'string' && safeEqual(hash(planToken), billing.planTokenHash);
  if (!tokenOk) {
    logLine('portal_refused', familyId, { reason: 'bad_token' });
    return { status: 403, body: { error: 'That plan token is not valid', code: 'bad_token' } };
  }
  if (!billing.stripeCustomerId) {
    logLine('portal_refused', familyId, { reason: 'no_customer' });
    return { status: 409, body: { error: 'No billing account yet', code: 'no_customer' } };
  }
  const origin = event?.headers?.origin;
  const returnOrigin =
    origin && cfg.allowedOrigins.includes(origin) ? origin : cfg.allowedOrigins[0];
  const portal = await createPortalSession({
    customer: billing.stripeCustomerId,
    return_url: `${returnOrigin}/settings/plan`,
  });
  logLine('portal_session_created', familyId);
  return { status: 200, body: { url: portal.url } };
}

// ── Refresh ──────────────────────────────────────────────────────────────────

/**
 * `POST /billing/refresh { familyId, planToken? }`: sync this family from Stripe NOW (a parent who
 * has just paid on another device, a lost webhook). Never mints a row: no row answers
 * `{ changed: false, reason: 'no_row' }` with no write (`UpdateItem` upserts, so a write here would
 * create a row for any UUID; the reconciler's 48-hour pass owns a first purchase with no row).
 * At most once per family per `REFRESH_THROTTLE_MS` (a conditional write on `refreshedAt`).
 *
 * `planToken` (optional) is the app's device copy of the plan token: the answer carries
 * `tokenOk` (constant-time compare against `planTokenHash`), so a stale copy is never restored
 * into the family file. The throttle applies BEFORE the compare, so it cannot be used to guess.
 * With a `planToken`, a failed sync (Stripe or the store) still answers 200
 * `{ changed: false, tokenOk, syncFailed: true }`; without one it is 502 / 500 as before.
 */
async function handleRefresh(body, event, cfg, ddb) {
  const { familyId, planToken } = body;
  const tokenGiven = planToken !== undefined;
  if (
    !UUID_RE.test(String(familyId)) ||
    (tokenGiven && (typeof planToken !== 'string' || !PLAN_TOKEN_RE.test(planToken)))
  ) {
    return { status: 400, body: { error: 'Invalid request', code: 'invalid_request' } };
  }
  const sandboxRefusal = sandboxOriginRefusal('refresh', familyId, event, cfg);
  if (sandboxRefusal) return sandboxRefusal;

  const failed = (stage, err, fields = {}) => {
    console.error(`[billing] refresh_failed stage=${stage}\n${REFRESH_REMEDIATION}`, err);
    logLine('refresh_failed', familyId, { stage, ...fields });
    return {
      status: 500,
      body: { error: 'Could not refresh the plan right now', code: 'refresh_failed' },
    };
  };

  let row;
  try {
    row = await getRow(cfg.billingTable, familyId, ddb);
  } catch (err) {
    return failed('read', err);
  }
  if (!row) {
    logLine('refresh_no_row', familyId);
    return { status: 200, body: { changed: false, reason: 'no_row' } };
  }

  const nowMs = Date.now();
  try {
    const { send, commands } = await resolveClient(ddb);
    await send(
      new commands.UpdateItemCommand({
        TableName: cfg.billingTable,
        Key: marshalKey({ familyId }),
        UpdateExpression: 'SET #refreshedAt = :refreshedAt',
        ConditionExpression:
          'attribute_exists(#familyId) AND (attribute_not_exists(#refreshedAt) OR #refreshedAt < :cutoff)',
        ExpressionAttributeNames: { '#refreshedAt': 'refreshedAt', '#familyId': 'familyId' },
        ExpressionAttributeValues: {
          ':refreshedAt': { S: new Date(nowMs).toISOString() },
          ':cutoff': { S: new Date(nowMs - REFRESH_THROTTLE_MS).toISOString() },
        },
      })
    );
  } catch (err) {
    if (err?.name === 'ConditionalCheckFailedException') {
      logLine('refresh_throttled', familyId);
      return { status: 200, body: { throttled: true } };
    }
    return failed('throttle', err);
  }

  const tokenOk = tokenGiven
    ? typeof row.planTokenHash === 'string' && safeEqual(hash(planToken), row.planTokenHash)
    : undefined;
  let result;
  try {
    result = await syncFamilyFromStripe(familyId, { source: 'refresh' }, { ddb });
  } catch (err) {
    const upstream = err instanceof BillingUpstreamError;
    if (!tokenGiven) {
      // A Stripe failure is the outer catch's typed 502 `billing_upstream`, as on every route.
      if (upstream) throw err;
      return failed('sync', err);
    }
    // The device-copy check read only the row, so a failed sync still answers it: the app stops
    // its recovery on any failed check, and a Stripe outage must not hold back a token recovery
    // that needs no Stripe. The failure is logged exactly as without a token (the alarmed
    // upstream line included); the row was not written (the write is the sync's last step).
    if (upstream) {
      logUpstream(err, familyId);
      logLine('refresh_failed', familyId, { stage: 'sync', token_ok: tokenOk });
    } else {
      failed('sync', err, { token_ok: tokenOk });
    }
    return { status: 200, body: { changed: false, tokenOk, syncFailed: true } };
  }
  logLine('refresh_ok', familyId, {
    changed: result.changed,
    outcome: result.outcome,
    ...(tokenGiven ? { token_ok: tokenOk } : {}),
  });
  return {
    status: 200,
    body: tokenGiven ? { changed: result.changed, tokenOk } : { changed: result.changed },
  };
}

// ── Webhook ──────────────────────────────────────────────────────────────────

/**
 * The family a Charge or a Dispute belongs to, found through its customer's subscriptions (the
 * object carries no family, and the table has no index by customer). A Dispute carries its
 * charge's id but no customer, so its charge is read first. NEVER throws: a failed lookup still
 * notifies, with whatever Stripe ids are known.
 */
async function resolveChargeFamily(type, object) {
  const dispute = type === 'charge.dispute.created';
  const chargeId = dispute ? idOf(object?.charge) : (object?.id ?? null);
  let customerId = idOf(object?.customer);
  try {
    if (!customerId && dispute && chargeId)
      customerId = idOf((await retrieveCharge(chargeId))?.customer);
    if (!customerId) {
      return { customerId: null, chargeId, familyId: null, resolution: 'family_unresolved' };
    }
    const page = await listSubscriptions({ customerId });
    const familyId =
      (Array.isArray(page?.data) ? page.data : [])
        .map((s) => s?.metadata?.familyId)
        .find((id) => UUID_RE.test(String(id))) ?? null;
    return {
      customerId,
      chargeId,
      familyId,
      resolution: familyId ? 'resolved' : 'family_unresolved',
    };
  } catch (err) {
    const upstream = err instanceof BillingUpstreamError;
    console.warn(
      `[billing] webhook_notify_lookup_failed kind=${type} action=${upstream ? err.action : 'unknown'}\nThe notice still posts, with the Stripe ids instead of the family.`,
      err?.message ?? err
    );
    logLine('webhook_notify_lookup_failed', null, {
      kind: type,
      action: upstream ? err.action : 'unknown',
      http_status: upstream ? err.httpStatus : null,
    });
    return { customerId, chargeId, familyId: null, resolution: 'lookup_failed' };
  }
}

/**
 * A refund or a dispute: no state change, one notice to #beanies-leavers. The notice is this
 * event's ONLY effect, so an attempted post that fails answers 500 and Stripe redelivers (a
 * duplicate notice is harmless; a lost refund or dispute notice is not). An unset leavers URL
 * (the sandbox lane has no Slack by design) is a logged skip and a 200.
 */
async function handleNotifyOnly(type, object, cfg, ddb) {
  const who = await resolveChargeFamily(type, object);
  const fields = { kind: type, reason: who.resolution };
  if (!cfg.slackLeaversWebhookUrl) {
    logLine('slack_post_skipped', who.familyId, {
      kind: type,
      channel: 'leavers',
      reason: 'no_url',
    });
    logLine('webhook_notified', who.familyId, { ...fields, posted: false });
    return { status: 200, body: { ok: true, notified: false } };
  }
  let registry = null;
  if (who.familyId) {
    try {
      registry = await registryRowFor(who.familyId, cfg, ddb);
    } catch (err) {
      console.warn('[billing] slack_detail_failed what=registry', err?.message ?? err);
      logLine('slack_detail_failed', who.familyId, {
        kind: type,
        detail: 'registry',
        action: 'ddb_get',
        http_status: null,
      });
    }
  }
  const text = formatChargeNotice(type, object, {
    familyId: who.familyId,
    familyName: registry?.familyName ?? null,
    ownerEmail: registry?.ownerEmail ?? null,
    customerId: who.customerId,
    chargeId: who.chargeId,
    resolution: who.resolution,
  });
  const r = await postToSlack(cfg.slackLeaversWebhookUrl, text);
  if (!r.ok) {
    console.warn(
      `[billing] slack_post_failed kind=${type} channel=leavers reason=${r.reason} http_status=${r.httpStatus ?? '-'}\n` +
        `This notice is the event's only effect, so the webhook answers 500 and Stripe redelivers it. Check ${WEBHOOK_VARIABLES.leavers}.`
    );
    logLine('slack_post_failed', who.familyId, {
      kind: type,
      channel: 'leavers',
      reason: r.reason,
      http_status: r.httpStatus ?? null,
    });
    return { status: 500, body: { error: 'Could not post the notice', code: 'notify_failed' } };
  }
  logLine('slack_posted', who.familyId, { kind: type, channel: 'leavers' });
  logLine('webhook_notified', who.familyId, { ...fields, posted: true });
  return { status: 200, body: { ok: true, notified: true } };
}

async function handleWebhook(event, cfg, ddb) {
  const raw = rawBodyOf(event);
  const header = event?.headers?.['stripe-signature'];
  if (!cfg.webhookSecret) {
    console.error(
      `${WEBHOOK_SECRET_UNSET_PREFIX}: STRIPE_WEBHOOK_SECRET is empty; set TF_VAR_stripe_webhook_secret from the Dashboard endpoint and re-apply.`
    );
    logLine('webhook_secret_unset', null);
    return { status: 500, body: { error: 'Webhook not configured', code: 'webhook_secret_unset' } };
  }
  const verdict = verifyStripeSignature({ header, rawBody: raw, secret: cfg.webhookSecret });
  if (!verdict.ok) {
    console.warn(
      `${WEBHOOK_SIGNATURE_FAILED_PREFIX} reason=${verdict.reason}\n${SIGNATURE_REMEDIATION}`
    );
    logLine('webhook_signature_failed', null, { reason: verdict.reason });
    return { status: 400, body: { error: 'Bad signature', code: 'bad_signature' } };
  }
  const evt = parseJson(raw);
  const type = evt?.type;
  const object = evt?.data?.object;
  logLine('webhook_received', object?.metadata?.familyId, { kind: type ?? 'unknown' });
  if (NOTIFY_ONLY_EVENTS.has(type)) return handleNotifyOnly(type, object, cfg, ddb);
  if (!WEBHOOK_EVENTS.has(type)) {
    logLine('webhook_ignored', null, { reason: 'unknown_type', kind: type ?? 'unknown' });
    return { status: 200, body: { ignored: 'unknown_type' } };
  }
  const familyId = object?.metadata?.familyId;
  if (!UUID_RE.test(String(familyId))) {
    logLine('webhook_ignored', null, { reason: 'no_family_id', kind: type });
    return { status: 200, body: { ignored: 'no_family_id' } };
  }
  const subscriptionId = typeof object?.id === 'string' ? object.id : undefined;
  let result;
  try {
    // The event is a HINT that this family's subscriptions changed. Its snapshot is ignored: the
    // sync lists the customer's subscriptions in Stripe and writes the best one's current state.
    result = await syncFamilyFromStripe(
      familyId,
      { hintSubscriptionId: subscriptionId, source: 'webhook' },
      { ddb }
    );
  } catch (err) {
    // 500 so Stripe retries (up to three days live). The alarmed prefix pages once.
    console.error(`${WEBHOOK_APPLY_FAILED_PREFIX} kind=${type}\n${WEBHOOK_APPLY_REMEDIATION}`, err);
    logLine('webhook_apply_failed', familyId, {
      kind: type,
      action: err instanceof BillingUpstreamError ? err.action : 'ddb_update',
    });
    return { status: 500, body: { error: 'Could not apply event', code: 'apply_failed' } };
  }
  // The Slack line speaks for THIS event's subscription, so it posts only when that subscription
  // is the family's current one (the sync's pick). A `deleted` event for an old subscription
  // would otherwise post "ended" for a family whose row was just written as active
  // (`slackKindFor` keys on the type). Whether THIS write won the ordering race does not matter:
  // a `created` routinely loses it to the claim and the post-claim refresh, which read Stripe
  // after this sync began and write first, and nothing else announces a new subscriber. A
  // duplicate delivery of one event posts again, as before the sync existed (`cancel_scheduled`
  // included: it keys on the event's `previous_attributes`, because refresh and the reconciler
  // also write `cancelAt`, so the row cannot say whether the cancel was announced).
  const current = Boolean(subscriptionId) && result.picked?.id === subscriptionId;
  logLine('webhook_applied', familyId, {
    kind: type,
    status: result.attrs?.status ?? null,
    plan: result.attrs?.plan ?? null,
    // The write's: `superseded` here is a write that lost the ordering race (not an error).
    outcome: result.outcome,
    // The event's: true when it is about a subscription that is not the family's current one.
    superseded: !current,
  });
  if (!current) return { status: 200, body: { ok: true, superseded: true } };
  // AFTER the sync's try: the row is written (by this sync or a fresher read), and nothing on the
  // Slack path can turn that into a 500 (Stripe would retry, and the retry would post again).
  const slackKind = slackKindFor(type, result.attrs, evt.data);
  if (slackKind) {
    await notifySubscriptionSlack(slackKind, familyId, result.attrs, result.previous, cfg, ddb);
  }
  return { status: 200, body: { ok: true } };
}

// ── Reconcile task ───────────────────────────────────────────────────────────

/**
 * `{ task: 'reconcile' }` from the EventBridge rule. Behind the same configuration guards as the
 * HTTP routes (each logs its line and returns); never throws. `context` is read ONLY for the time
 * budget and is never passed on as a dependency (see `handler`).
 */
async function runReconcileTask(cfg, context, ddb) {
  if (modeMismatch(cfg)) {
    logModeMismatch(cfg);
    return { ok: false, code: 'mode_mismatch' };
  }
  if (!cfg.billingTable) {
    logTableUnset();
    return { ok: false, code: 'table_unset' };
  }
  const remaining =
    typeof context?.getRemainingTimeInMillis === 'function'
      ? context.getRemainingTimeInMillis()
      : null;
  const deadlineAt = Number.isFinite(remaining) ? Date.now() + remaining : Infinity;
  try {
    return await reconcileAll({ ddb, deadlineAt });
  } catch (err) {
    // `reconcileAll` never throws by contract; this is the belt to its braces.
    console.error(
      `${RECONCILE_FAILED_PREFIX} stage=run\nThe sweep threw past its own guards; read the stack below.`,
      err
    );
    logLine('reconcile_failed', null, { stage: 'run' });
    return { ok: false, code: 'reconcile_failed' };
  }
}

// ── Entry ────────────────────────────────────────────────────────────────────

/**
 * @param {object} event  HTTP API v2 proxy event, or `{ task: 'reconcile' }` from EventBridge.
 * @param {object} [context]  The runtime context, used ONLY for `getRemainingTimeInMillis()` on
 *   the reconcile task. NEVER a dependency: tests inject DynamoDB through
 *   `__setDdbClientForTests` only. (An earlier draft took an injected client here, and the
 *   runtime's context object was resolved as the client in prod: `commands` undefined on the
 *   first real request.)
 */
export async function handler(event, context) {
  const ddb = undefined;
  const cfg = env();
  // Before the HTTP method check (an EventBridge event has none and would get a 405).
  if (event?.task === 'reconcile') return runReconcileTask(cfg, context, ddb);

  const respond = (status, body) => response(status, body, event, cfg.allowedOrigins);
  const method = event?.requestContext?.http?.method;
  const path = routePathOf(event, cfg.routePrefix);
  if (method === 'OPTIONS') return respond(204, null);
  if (method !== 'POST') return respond(405, { error: 'Method not allowed' });

  if (modeMismatch(cfg)) {
    // Every route, the webhook included: a 500 makes Stripe retry, so no event is lost while the
    // key is put right. Terraform's precondition should make this unreachable through a deploy.
    logModeMismatch(cfg);
    return respond(500, { error: 'Billing is misconfigured', code: 'mode_mismatch' });
  }

  if (path === ROUTES.webhook) {
    const r = await handleWebhook(event, cfg, ddb);
    return respond(r.status, r.body);
  }

  // Soft API key on the client routes, failing closed when unset (ai-extract's shape).
  const key = event?.headers?.['x-api-key'];
  if (!cfg.apiKey || key !== cfg.apiKey) return respond(401, { error: 'Unauthorized' });
  if (!cfg.billingTable) {
    logTableUnset();
    return respond(500, { error: 'Billing not configured', code: 'table_unset' });
  }

  const body = parseJson(rawBodyOf(event));
  if (!body) return respond(400, { error: 'Invalid JSON', code: 'invalid_request' });

  try {
    let r;
    if (path === ROUTES.checkout) r = await handleCheckout(body, event, cfg, ddb);
    else if (path === ROUTES.claim) r = await handleClaim(body, event, cfg, ddb);
    else if (path === ROUTES.portal) r = await handlePortal(body, event, cfg, ddb);
    else if (path === ROUTES.refresh) r = await handleRefresh(body, event, cfg, ddb);
    else return respond(404, { error: 'Not found' });
    return respond(r.status, r.body);
  } catch (err) {
    if (err instanceof BillingUpstreamError) {
      logUpstream(err, body.familyId);
      return respond(502, BILLING_UPSTREAM_BODY);
    }
    if (path === ROUTES.claim) {
      console.error(`${CLAIM_FAILED_PREFIX}\n${CLAIM_REMEDIATION}`, err);
      logLine('claim_failed', body.familyId, { action: 'ddb' });
    } else {
      console.error(
        '[billing] store_error: check BILLING_TABLE_NAME / REGISTRY_TABLE_NAME and the Lambda dynamodb:GetItem / UpdateItem grants.',
        err
      );
      logLine('billing_store_error', body.familyId, { path });
    }
    return respond(500, { error: 'Billing is unavailable right now', code: 'billing_store' });
  }
}
