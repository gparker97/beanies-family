/**
 * Stripe is the source of truth (ADR-038 amendment, plan 2026-12-11 R1). Subscription state
 * reaches the billing row by SYNC, never by trusting one event:
 *
 *   * `syncFamilyFromStripe` lists the family's customer's subscriptions, keeps those whose
 *     `metadata.familyId` is this family, picks the best with `pickSubscription`, and writes ITS
 *     current state through `writeSubscription` (the one writer, `subscription.mjs`). Callers:
 *     the claim (its session's subscription is the hint; the token is minted only when that one
 *     is current), the webhook (an event is only a hint that something changed),
 *     `POST /billing/refresh`, and the reconciler below.
 *   * `reconcileAll` runs every 6 hours (EventBridge `{ task: 'reconcile' }`, the same Lambda).
 *     Pass 1 syncs every row that has a Stripe customer; pass 2 syncs subscriptions created in the
 *     last 48 hours whose family has no row or another subscription (a first purchase whose
 *     webhook AND claim were both lost). A row it changes means a webhook was lost: alarmed.
 *
 * AN EMPTY LIST IS NEVER "CANCELLED". A wrong-mode key, a deleted customer or a subscription
 * without metadata would otherwise take a paid plan away; no match writes nothing and, on a
 * subscribed row, alarms (`sync_no_match`).
 *
 * This file must not import `index.mjs` (that imports this one). Shared pieces live in the leaf.
 */

import { getRow, hash, scanAll } from './ddb.mjs';
import { BillingUpstreamError, listSubscriptions, retrieveSubscription } from './stripeApi.mjs';
import {
  BILLING_ROW_STALE_PREFIX,
  RECONCILE_FAILED_PREFIX,
  RECONCILE_HEARTBEAT_PREFIX,
  RECONCILE_REPAIRED_PREFIX,
  RECONCILE_TRUNCATED_PREFIX,
  SYNC_NO_MATCH_PREFIX,
} from './alarms.mjs';
import {
  SUBSCRIBED_STATUSES,
  TERMINAL_STATUSES,
  UUID_RE,
  env,
  idOf,
  logLine,
  logUpstream,
  subscriptionChanged,
  writeSubscription,
} from './subscription.mjs';

// ── Tuning ───────────────────────────────────────────────────────────────────

/** `SUBSCRIBED_STATUSES`, best first. Pinned to the set by the reconcile test. */
export const SUBSCRIBED_RANK = Object.freeze(['active', 'trialing', 'past_due']);
/** How far back the reconciler's second pass lists new subscriptions. */
export const RECENT_WINDOW_MS = 48 * 60 * 60 * 1000;
/** A subscribed row this many days past its period end, after a sync, is reported stale. */
export const PERIOD_STALE_GRACE_DAYS = 3;
/**
 * Time a sweep keeps in hand: it starts no new row with less than this left. One row is at most
 * two Stripe calls (a hint retrieve and the list, 8 s timeout each) plus DynamoDB, so the run
 * ends with a log line instead of being killed by the function timeout with none.
 */
export const RECONCILE_RESERVE_MS = 20_000;
/** Page caps (100 subscriptions or one 1 MB scan page each). Hitting one is logged, alarmed. */
export const CUSTOMER_PAGE_CAP = 10;
export const RECENT_PAGE_CAP = 10;
export const SCAN_PAGE_CAP = 50;

const DAY_MS = 24 * 60 * 60 * 1000;
const defaultStripe = Object.freeze({ listSubscriptions, retrieveSubscription });

const NO_MATCH_REMEDIATION =
  'Stripe lists no subscription carrying this family in metadata.familyId under its customer, so ' +
  'nothing was written (an empty list never cancels a plan). Check that STRIPE_SECRET_KEY is the ' +
  "right mode for this table, that the customer still exists, and the subscription's " +
  'metadata.familyId in the Stripe Dashboard.';
const REPAIRED_REMEDIATION =
  'The reconciler changed this row, so Stripe moved on and no webhook told us. Check the live ' +
  "webhook endpoint's delivery log in the Stripe Dashboard (failed or disabled deliveries) and " +
  'the [billing] webhook_* lines. The row is now correct; nothing else to do for this family.';
const ROW_FAILED_REMEDIATION =
  'One row could not be synced; the sweep continued with the rest and retries this row in 6 hours. ' +
  'A billing_upstream_error line beside this one means Stripe; otherwise check the billing table ' +
  'grants (dynamodb:GetItem / UpdateItem).';
const SCAN_FAILED_REMEDIATION =
  'The sweep could not scan the billing table and did nothing (no reconcile_done, so the ' +
  'heartbeat alarm follows). Check BILLING_TABLE_NAME and dynamodb:Scan on the billing table.';
const RECENT_FAILED_REMEDIATION =
  'The sweep could not list recent Stripe subscriptions, so a first purchase whose webhook and ' +
  'claim were both lost is not repaired this run. Pass 1 (existing customers) still ran.';
const TRUNCATED_REMEDIATION =
  'The sweep stopped early (a page cap or its time budget); the rest waits for the next run. ' +
  'If this repeats, raise the function timeout or the cap in reconcile.mjs.';
const STALE_REMEDIATION =
  "A subscribed row is past its period end even after a sync. The registry still answers 'active' " +
  '(a paid plan is never taken away on stale data). Compare the row with the subscription in the ' +
  'Stripe Dashboard; a sync_no_match or reconcile_failed line for this family usually explains it.';

// ── Pick ─────────────────────────────────────────────────────────────────────

function rankOf(status) {
  const i = SUBSCRIBED_RANK.indexOf(status);
  if (i >= 0) return i;
  // Other non-terminal (`unpaid`, `incomplete`, `paused`) before terminal.
  return TERMINAL_STATUSES.has(status) ? SUBSCRIBED_RANK.length + 1 : SUBSCRIBED_RANK.length;
}

/**
 * The family's current subscription among `subs`, or null. PURE. Only subscriptions whose
 * `metadata.familyId` is this family count. Ranking: active > trialing > past_due > other
 * non-terminal > terminal; a tie goes to the latest `created`.
 */
export function pickSubscription(subs, familyId) {
  const want = String(familyId ?? '').toLowerCase();
  if (!want) return null;
  let best = null;
  for (const sub of Array.isArray(subs) ? subs : []) {
    if (!sub || typeof sub.id !== 'string') continue;
    if (String(sub.metadata?.familyId ?? '').toLowerCase() !== want) continue;
    if (!best) {
      best = sub;
      continue;
    }
    const a = rankOf(sub.status);
    const b = rankOf(best.status);
    if (a < b || (a === b && (sub.created ?? 0) > (best.created ?? 0))) best = sub;
  }
  return best;
}

// ── Sync ─────────────────────────────────────────────────────────────────────

/** Every page of one listing, up to `pageCap` pages. */
async function listAll(stripe, params, pageCap) {
  const data = [];
  let startingAfter;
  for (let page = 0; page < pageCap; page++) {
    const body = await stripe.listSubscriptions({ ...params, startingAfter });
    const pageData = Array.isArray(body?.data) ? body.data : [];
    data.push(...pageData);
    if (!body?.has_more || pageData.length === 0) return { data, truncated: false };
    startingAfter = pageData.at(-1).id;
  }
  return { data, truncated: true };
}

/**
 * True when a LISTED subscription carries what `subscriptionAttrs` reads off its first item
 * (the price, for `lookup_key`, and `current_period_end`). Top-level fields are always present.
 * Not verified against the pinned API version yet (plan spike S3); when it is false the sync
 * retrieves the picked subscription instead of writing a partial state.
 */
function carriesItemFields(sub) {
  const item = sub?.items?.data?.[0];
  return (
    !!item &&
    !!item.price &&
    typeof item.price === 'object' &&
    typeof item.current_period_end === 'number'
  );
}

function logTruncated(stage, familyId, fields) {
  const detail = Object.entries(fields)
    .map(([k, v]) => `${k}=${v}`)
    .join(' ');
  console.error(`${RECONCILE_TRUNCATED_PREFIX} stage=${stage} ${detail}\n${TRUNCATED_REMEDIATION}`);
  logLine('reconcile_truncated', familyId, { stage, ...fields });
}

/**
 * Bring one family's billing row in line with Stripe. Throws on a Stripe or store failure (the
 * caller decides: the webhook answers 500 so Stripe retries, the claim and refresh answer
 * 502/500, the reconciler logs and moves on).
 *
 * @param {string} familyId
 * @param {{ hintSubscriptionId?: string, source: 'claim'|'webhook'|'refresh'|'reconcile' }} opts
 *   `hintSubscriptionId`: the subscription a claim, an event or a sweep is about. It supplies
 *   the customer when the row has none (a first purchase), and it is always a candidate, so a
 *   subscription under a different customer than the row's is still seen.
 * @param {{ ddb?: object, stripe?: object, now?: () => number }} [deps]
 * @returns {Promise<{ outcome: 'written'|'superseded'|'no_match'|'no_customer', changed: boolean,
 *   previous: object|null, picked: object|null, attrs: object|null, candidates: object[] }>}
 *   `candidates`: every subscription the pick saw (the customer's list plus the hint), so the
 *   claim can see a second subscription still billing the family.
 */
export async function syncFamilyFromStripe(
  familyId,
  { hintSubscriptionId, source } = {},
  deps = {}
) {
  const { ddb, stripe = defaultStripe, now = () => Date.now() } = deps;
  const previous = await getRow(env().billingTable, familyId, ddb);
  // BEFORE the first Stripe read: the ordering stamp (`subscription.mjs` header).
  const readAt = new Date(now()).toISOString();
  const done = (result) => {
    logLine('billing_synced', familyId, {
      source,
      outcome: result.outcome,
      changed: result.changed,
      status: result.attrs?.status ?? null,
    });
    return result;
  };

  let customerId = previous?.stripeCustomerId ?? null;
  let hinted = null;
  if (!customerId && hintSubscriptionId) {
    hinted = await stripe.retrieveSubscription(hintSubscriptionId);
    customerId = idOf(hinted?.customer);
  }
  if (!customerId) {
    return done({
      outcome: 'no_customer',
      changed: false,
      previous,
      picked: null,
      attrs: null,
      candidates: [],
    });
  }

  const listed = await listAll(stripe, { customerId }, CUSTOMER_PAGE_CAP);
  if (listed.truncated) {
    logTruncated('customer_list', familyId, { source, listed: listed.data.length });
  }
  const candidates = [...listed.data];
  if (hintSubscriptionId && !candidates.some((s) => s?.id === hintSubscriptionId)) {
    hinted ??= await stripe.retrieveSubscription(hintSubscriptionId);
    if (hinted) candidates.push(hinted);
  }

  const best = pickSubscription(candidates, familyId);
  if (!best) {
    if (SUBSCRIBED_STATUSES.has(previous?.status)) {
      console.error(
        `${SYNC_NO_MATCH_PREFIX} source=${source} familyHash=${hash(familyId)} listed=${candidates.length} row_status=${previous.status}\n${NO_MATCH_REMEDIATION}`
      );
    }
    logLine('sync_no_match', familyId, {
      source,
      listed: candidates.length,
      row_status: previous?.status ?? null,
    });
    return done({
      outcome: 'no_match',
      changed: false,
      previous,
      picked: null,
      attrs: null,
      candidates,
    });
  }

  let picked = best;
  if (!carriesItemFields(best)) {
    logLine('sync_retrieved', familyId, { source, reason: 'list_incomplete' });
    picked = await stripe.retrieveSubscription(best.id);
  }
  const { outcome, attrs } = await writeSubscription(familyId, picked, {
    readAt,
    source,
    ddb,
    now: new Date(now()),
  });
  const changed = outcome === 'written' && subscriptionChanged(previous, attrs);
  return done({ outcome, changed, previous, picked, attrs, candidates });
}

// ── Sweep ────────────────────────────────────────────────────────────────────

/**
 * The 6-hourly sweep. Sequential; every row is isolated (one failure never stops the rest).
 * NEVER throws: every failure is a `[billing] reconcile_failed` line. Ends with
 * `reconcile_done` (decision line + heartbeat) unless the Scan itself failed.
 *
 * @param {{ ddb?: object, stripe?: object, now?: () => number, deadlineAt?: number }} [deps]
 *   `deadlineAt`: epoch ms at which the function is killed (the handler derives it from
 *   `context.getRemainingTimeInMillis()`).
 */
export async function reconcileAll(deps = {}) {
  const { ddb, stripe = defaultStripe, now = () => Date.now(), deadlineAt = Infinity } = deps;
  const started = now();
  const cfg = env();
  const counts = { rows: 0, changed: 0, failed: 0, stale: 0, recent: 0 };
  let truncated = false;
  const outOfTime = () => deadlineAt - now() < RECONCILE_RESERVE_MS;

  const fail = (stage, familyId, err) => {
    counts.failed++;
    if (err instanceof BillingUpstreamError) logUpstream(err, familyId);
    const remediation =
      stage === 'recent_list'
        ? RECENT_FAILED_REMEDIATION
        : stage === 'scan'
          ? SCAN_FAILED_REMEDIATION
          : ROW_FAILED_REMEDIATION;
    console.error(
      `${RECONCILE_FAILED_PREFIX} stage=${stage}${familyId ? ` familyHash=${hash(familyId)}` : ''}\n${remediation}`,
      err?.message ?? err
    );
    logLine('reconcile_failed', familyId, {
      stage,
      action: err instanceof BillingUpstreamError ? err.action : 'ddb',
      http_status: err instanceof BillingUpstreamError ? err.httpStatus : null,
    });
  };

  const checkStale = (familyId, r) => {
    const status = r.attrs?.status ?? r.previous?.status ?? null;
    const periodEnd = r.attrs?.currentPeriodEnd ?? r.previous?.currentPeriodEnd ?? null;
    if (!SUBSCRIBED_STATUSES.has(status) || typeof periodEnd !== 'string') return;
    const daysPast = (now() - Date.parse(periodEnd)) / DAY_MS;
    if (!(daysPast > PERIOD_STALE_GRACE_DAYS)) return;
    counts.stale++;
    console.error(
      `${BILLING_ROW_STALE_PREFIX} familyHash=${hash(familyId)} status=${status} days_past=${Math.floor(daysPast)} outcome=${r.outcome}\n${STALE_REMEDIATION}`
    );
    logLine('billing_row_stale', familyId, {
      status,
      days_past: Math.floor(daysPast),
      outcome: r.outcome,
    });
  };

  /** familyId -> the customer pass 1 (or an earlier pass-2 sync) listed for it. */
  const listedCustomer = new Map();
  const syncOne = async (familyId, hintSubscriptionId) => {
    try {
      const r = await syncFamilyFromStripe(
        familyId,
        { hintSubscriptionId, source: 'reconcile' },
        { ddb, stripe, now }
      );
      counts.rows++;
      listedCustomer.set(
        familyId,
        r.attrs?.stripeCustomerId ?? r.previous?.stripeCustomerId ?? null
      );
      if (r.changed) {
        counts.changed++;
        const from = r.previous?.status ?? 'none';
        console.warn(
          `${RECONCILE_REPAIRED_PREFIX} familyHash=${hash(familyId)} from=${from} to=${r.attrs.status}\n${REPAIRED_REMEDIATION}`
        );
        logLine('reconcile_repaired', familyId, {
          from_status: r.previous?.status ?? null,
          to_status: r.attrs.status,
          subscription_switched:
            (r.previous?.stripeSubscriptionId ?? null) !== r.attrs.stripeSubscriptionId,
        });
      }
      checkStale(familyId, r);
    } catch (err) {
      fail('row', familyId, err);
    }
  };

  // Pass 1: every row with a Stripe customer.
  let ids;
  try {
    const scanned = await scanAll(
      cfg.billingTable,
      {
        filter: 'attribute_exists(#customer)',
        projection: '#familyId',
        names: { '#customer': 'stripeCustomerId', '#familyId': 'familyId' },
        pageCap: SCAN_PAGE_CAP,
      },
      ddb
    );
    ids = scanned.items.map((r) => r.familyId).filter((id) => typeof id === 'string');
    if (scanned.truncated) {
      truncated = true;
      logTruncated('scan', null, { reason: 'page_cap', rows: ids.length });
    }
  } catch (err) {
    fail('scan', null, err);
    return { ok: false, stage: 'scan', ...counts };
  }

  for (let i = 0; i < ids.length; i++) {
    if (outOfTime()) {
      truncated = true;
      logTruncated('rows', null, { reason: 'deadline', done: i, remaining: ids.length - i });
      break;
    }
    await syncOne(ids[i], undefined);
  }

  // Pass 2: subscriptions created in the last 48 hours that pass 1 did not cover.
  if (outOfTime()) {
    // A pass-1 deadline stop has already said so; otherwise this skip needs its own line.
    if (!truncated) {
      truncated = true;
      logTruncated('recent', null, { reason: 'deadline', done: 0, remaining: 'unlisted' });
    }
  } else {
    let recent = [];
    try {
      const listed = await listAll(
        stripe,
        { createdGte: Math.floor((now() - RECENT_WINDOW_MS) / 1000) },
        RECENT_PAGE_CAP
      );
      recent = listed.data;
      if (listed.truncated) {
        truncated = true;
        logTruncated('recent_list', null, { reason: 'page_cap', listed: recent.length });
      }
    } catch (err) {
      fail('recent_list', null, err);
    }
    counts.recent = recent.length;
    for (let i = 0; i < recent.length; i++) {
      const sub = recent[i];
      const familyId = sub?.metadata?.familyId;
      // Not made by our checkout (no family): nothing to sync it into.
      if (!UUID_RE.test(String(familyId))) continue;
      if (outOfTime()) {
        truncated = true;
        logTruncated('recent', null, { reason: 'deadline', done: i, remaining: recent.length - i });
        break;
      }
      // Pass 1 (or an earlier subscription of this family) already listed this customer.
      if (listedCustomer.has(familyId) && listedCustomer.get(familyId) === idOf(sub.customer)) {
        continue;
      }
      let row;
      try {
        row = await getRow(cfg.billingTable, familyId, ddb);
      } catch (err) {
        fail('row', familyId, err);
        continue;
      }
      if (row?.stripeSubscriptionId === sub.id) continue;
      await syncOne(familyId, sub.id);
    }
  }

  const summary = { ...counts, truncated, ms: now() - started };
  logLine('reconcile_done', null, summary);
  // eslint-disable-next-line no-console -- the heartbeat metric filter reads this line
  console.log(`${RECONCILE_HEARTBEAT_PREFIX} ${JSON.stringify(summary)}`);
  return { ok: true, ...summary };
}
