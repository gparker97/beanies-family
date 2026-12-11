/* global process */
/**
 * The billing Lambda's LEAF: vocabulary, env, the decision-line logger, the subscription row
 * shape, and THE ONE WRITER of subscription state. `index.mjs` (routes) and `reconcile.mjs`
 * (sync + sweep) both import from here; this file imports neither, so there is no cycle.
 *
 * ONE WRITER, ONE ORDERING RULE. Every write of subscription state goes through
 * `writeSubscription`, called by `syncFamilyFromStripe` for all four sources (claim, webhook,
 * refresh, reconciler). The sync takes its read instant BEFORE it reads Stripe and passes it as
 * `readAt`; the write stamps `syncReadAt` and is conditional on the row's stamp being no newer.
 * The sources interleave (a claim, its webhook and the post-claim refresh land within seconds),
 * and the one that read Stripe first could otherwise write last and put an older state back. A
 * refused write is `superseded`: a fresher read already landed. Not an error.
 */

import { hash, updateSetInput, resolveClient } from './ddb.mjs';
import { UPSTREAM_REMEDIATION } from './stripeApi.mjs';
import { UPSTREAM_ERROR_PREFIX } from './alarms.mjs';

// ── Vocabulary ───────────────────────────────────────────────────────────────

export const PLANS = new Set(['basic', 'full']);
export const INTERVALS = new Set(['month', 'year']);
export const CURRENCIES = new Set(['usd', 'sgd']);
export const COHORTS = new Set(['pre_v1', 'first_ten']);
/**
 * Statuses that count as paying: they block a second checkout, and the reconciler and the alarms
 * treat a row in one of them as a family with a plan. THREE COPIES, one rule
 * (every Lambda is its own zip): `registry/entitlement.mjs` and `ai-extract/allowance.mjs` hold
 * the others, pinned together by `__tests__/subscribedStatusParity.test.mjs`.
 */
export const SUBSCRIBED_STATUSES = new Set(['active', 'trialing', 'past_due']);
/** A subscription in one of these can never become the family's current one again. */
export const TERMINAL_STATUSES = new Set(['canceled', 'incomplete_expired']);

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── Env (read at call time) ──────────────────────────────────────────────────

export const env = () => ({
  apiKey: process.env.BILLING_API_KEY || '',
  webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  billingTable: process.env.BILLING_TABLE_NAME || '',
  registryTable: process.env.REGISTRY_TABLE_NAME || '',
  // The registry keeps localhost families in a separate DEV table (`tableForOrigin` in the
  // registry Lambda); checkout must look a family up where it registered.
  registryDevTable: process.env.REGISTRY_DEV_TABLE_NAME || '',
  // The `dev_origin` refusal protects MONEY: it fires only when this Lambda holds a LIVE key, so
  // a localhost checkout can never take real money from the prod instance. Localhost checkouts
  // belong to the sandbox lane (STRIPE_MODE=sandbox below).
  // `sk_live_` or a restricted `rk_live_` (Stripe's recommended key shape for a narrow server).
  liveKey: /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY || ''),
  // Which Stripe account this instance is FOR: `live` (prod) or `sandbox` (the localhost lane,
  // modules/billing `stripe_mode`). Unset means no mode guard (a self-host, or an older deploy).
  // Terraform's precondition ties the mode to the key prefix; `modeMismatch` in the handler is
  // the runtime twin, so a mixed-up key refuses every request instead of reaching a customer.
  stripeMode: process.env.STRIPE_MODE || '',
  // Path prefix the routes sit under (`/sandbox` for the sandbox lane). `routePathOf` strips it.
  routePrefix: process.env.ROUTE_PREFIX || '',
  coupon: process.env.STRIPE_PRE_V1_COUPON || '',
  // Two channels, routed by kind (`webhookFor`): #beanies-joiners (the client's new-family
  // channel) for a new subscription, #beanies-leavers for a cancellation, an end, a refund or a
  // dispute. Empty: that kind's Slack line is skipped and logged (`slack_post_skipped`); never a
  // fallback to the other channel.
  slackJoinersWebhookUrl: process.env.SLACK_JOINERS_WEBHOOK_URL || '',
  slackLeaversWebhookUrl: process.env.SLACK_LEAVERS_WEBHOOK_URL || '',
  allowedOrigins: (process.env.CORS_ORIGINS || 'https://app.beanies.family')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  // Parsed EXACTLY as the registry Lambda parses the same variable (`||`: unset OR empty means
  // the localhost pair), so the two can never disagree on which registry table a localhost
  // family lives in.
  devOrigins: new Set(
    (process.env.DEV_ORIGINS || 'http://localhost:5173,http://localhost:4173')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean)
  ),
});

// ── Logging ──────────────────────────────────────────────────────────────────

/** One structured JSON line. Hash only, never the family id, never a token or secret. */
export function logLine(msg, familyId, fields = {}) {
  // eslint-disable-next-line no-console -- structured decision line, read by CloudWatch
  console.log(JSON.stringify({ msg, family_id_hash: familyId ? hash(familyId) : null, ...fields }));
}

/** The alarmed line plus the decision line for a `BillingUpstreamError`. */
export function logUpstream(err, familyId) {
  console.error(
    `${UPSTREAM_ERROR_PREFIX} action=${err.action} http_status=${err.httpStatus} stripe_code=${err.stripeCode ?? '-'}\n${UPSTREAM_REMEDIATION}`,
    err.detail
  );
  logLine('billing_upstream_error', familyId, {
    action: err.action,
    http_status: err.httpStatus,
    stripe_code: err.stripeCode,
  });
}

// ── Row shaping ──────────────────────────────────────────────────────────────

/** `list.full.month.usd` -> `{ cohort: null, plan, interval, currency }`; null when malformed. */
export function parseLookupKey(lookupKey) {
  if (typeof lookupKey !== 'string') return null;
  const [cohort, plan, interval, currency, ...rest] = lookupKey.split('.');
  if (rest.length || !PLANS.has(plan) || !INTERVALS.has(interval) || !CURRENCIES.has(currency))
    return null;
  if (cohort !== 'list' && !COHORTS.has(cohort)) return null;
  return { cohort: cohort === 'list' ? null : cohort, plan, interval, currency };
}

export const idOf = (v) => (typeof v === 'string' ? v : v && typeof v === 'object' ? v.id : null);

/**
 * The subscription fields this Lambda owns, from Stripe's CURRENT subscription object.
 * `current_period_end` lives on the item since `2025-03-31.basil`.
 */
export function subscriptionAttrs(sub, now = new Date()) {
  const item = sub?.items?.data?.[0] ?? null;
  const parsed = parseLookupKey(item?.price?.lookup_key);
  const periodEnd =
    typeof item?.current_period_end === 'number'
      ? new Date(item.current_period_end * 1000).toISOString()
      : null;
  return {
    status: sub?.status ?? null,
    plan: parsed?.plan ?? null,
    interval: parsed?.interval ?? null,
    currency: parsed?.currency ?? null,
    currentPeriodEnd: periodEnd,
    stripeCustomerId: idOf(sub?.customer),
    stripeSubscriptionId: sub?.id ?? null,
    // When the subscription will END: flexible billing mode sets `cancel_at` (an instant);
    // classic sets `cancel_at_period_end` (then the end is the item's period end). Null when
    // it renews, in which case `writeSubscription` REMOVES the attribute (an undone cancel).
    cancelAt:
      typeof sub?.cancel_at === 'number'
        ? new Date(sub.cancel_at * 1000).toISOString()
        : sub?.cancel_at_period_end === true
          ? periodEnd
          : null,
    updatedAt: now.toISOString(),
  };
}

/** Attributes a write REMOVES when the subscription no longer carries them. */
export const CLEARABLE_SUBSCRIPTION_ATTRS = ['cancelAt', 'cancelAtPeriodEnd'];

/** The subscription fields whose change means the family's plan state moved. */
const STATE_ATTRS = [
  'status',
  'plan',
  'interval',
  'currency',
  'currentPeriodEnd',
  'stripeCustomerId',
  'stripeSubscriptionId',
  'cancelAt',
];

/**
 * True when writing `attrs` changes the row's plan state. Mirrors the write: a null in `attrs`
 * is SKIPPED by `updateSetInput` (the row keeps its value), except for the clearable attributes,
 * where null means REMOVED.
 */
export function subscriptionChanged(previous, attrs) {
  return STATE_ATTRS.some((k) => {
    const next = attrs?.[k] ?? null;
    if (next === null && !CLEARABLE_SUBSCRIPTION_ATTRS.includes(k)) return false;
    return (previous?.[k] ?? null) !== next;
  });
}

/**
 * Refuse a write whose Stripe read is OLDER than the one already on the row. Equal is allowed:
 * two reads in the same millisecond are not ordered, and either state is as fresh as the other.
 */
export const SYNC_ORDER_CONDITION =
  'attribute_not_exists(#syncReadAt) OR #syncReadAt <= :syncReadAt';

/**
 * THE writer of subscription state (see the file header). Writes `sub`'s current state with
 * `syncReadAt = readAt`, conditional on the row's `syncReadAt` being no newer.
 *
 * @param {string} familyId
 * @param {object} sub  a Stripe subscription object, read at or after `readAt`
 * @param {{ readAt: string, source: string, ddb?: object, now?: Date }} opts  `readAt` is the ISO
 *   instant taken BEFORE the Stripe read that produced `sub`.
 * @returns {Promise<{ outcome: 'written'|'superseded', attrs: object }>}  Throws on any other
 *   store error.
 */
export async function writeSubscription(familyId, sub, { readAt, source, ddb, now } = {}) {
  if (typeof readAt !== 'string' || !readAt) {
    // A programming error, not a runtime one: without the stamp the condition names an attribute
    // the write does not set, and DynamoDB refuses every call.
    throw new TypeError('writeSubscription needs the ISO instant taken before the Stripe read');
  }
  const attrs = subscriptionAttrs(sub, now);
  const { send, commands } = await resolveClient(ddb);
  const input = updateSetInput(
    env().billingTable,
    familyId,
    { ...attrs, syncReadAt: readAt },
    SYNC_ORDER_CONDITION,
    CLEARABLE_SUBSCRIPTION_ATTRS
  );
  try {
    await send(new commands.UpdateItemCommand(input));
  } catch (err) {
    if (err?.name === 'ConditionalCheckFailedException') {
      logLine('sync_superseded', familyId, { source, status: attrs.status });
      return { outcome: 'superseded', attrs };
    }
    throw err;
  }
  return { outcome: 'written', attrs };
}
