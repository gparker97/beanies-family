/* global process, Buffer */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  handler as rawHandler,
  parseLookupKey,
  subscriptionAttrs,
  routePathOf,
  ROUTES,
} from '../index.mjs';
import { __setDdbClientForTests, mintPlanToken } from '../ddb.mjs';
import {
  GetItemCommand,
  UpdateItemCommand,
  fakeDdb as sharedFakeDdb,
  fakeStripe,
  marshalRow,
  restoreFetch,
  subscriptionRoutes,
} from './fakes.mjs';
// The ops script that issues a lost plan token writes the claim's attributes; its write is
// checked here against the claim and refresh it must agree with.
import { issueTokenUpdate } from '../../../../scripts/billing-cohort.mjs';

// DynamoDB is injected through the module seam, exactly as prod resolves it; the second handler
// argument is the runtime `context` (read only for the reconcile task's time budget).
const handler = (event, ddb, context) => {
  __setDdbClientForTests(ddb ?? null);
  return rawHandler(event, context);
};
import { computeSignature } from '../webhookSignature.mjs';
import { __resetPriceCacheForTests, STRIPE_API_VERSION } from '../stripeApi.mjs';
import { ALARMING_PREFIXES, RECONCILE_HEARTBEAT_PREFIX } from '../alarms.mjs';

const API_KEY = 'reg-key';
const FAMILY = '11111111-2222-4333-8444-555555555555';
const OTHER = '99999999-2222-4333-8444-555555555555';
const BILLING = 'billing-table';
const REGISTRY = 'registry-table';
const REGISTRY_DEV = 'registry-dev-table';
const WHSEC = 'whsec_test';
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

const originalLog = console.log;
const originalError = console.error;
const originalWarn = console.warn;

/** The shared DynamoDB double (`fakes.mjs`), with this suite's three tables. */
function fakeDdb({ registry = {}, registryDev = {}, billing = {}, ...rest } = {}) {
  return sharedFakeDdb({
    tables: { [REGISTRY]: registry, [REGISTRY_DEV]: registryDev, [BILLING]: billing },
    ...rest,
  });
}

const evt = ({
  path,
  body,
  headers = {},
  method = 'POST',
  origin = 'https://app.beanies.family',
  base64 = false,
}) => ({
  requestContext: { http: { method, path } },
  headers: { origin, ...headers },
  body: body === undefined ? '{}' : typeof body === 'string' ? body : JSON.stringify(body),
  isBase64Encoded: base64,
});
const keyed = { 'x-api-key': API_KEY };
const json = (res) => JSON.parse(res.body);

const SUB = (over = {}) => ({
  id: 'sub_1',
  status: 'active',
  customer: 'cus_1',
  metadata: { familyId: FAMILY },
  cancel_at_period_end: false,
  cancel_at: null,
  items: {
    data: [
      {
        current_period_end: 1_900_000_000,
        price: { id: 'price_1', lookup_key: 'list.full.year.usd' },
      },
    ],
  },
  ...over,
});

let logs;
let errors;
let warns;
describe('billing Lambda handler', () => {
  beforeEach(() => {
    process.env.BILLING_API_KEY = API_KEY;
    process.env.BILLING_TABLE_NAME = BILLING;
    process.env.REGISTRY_TABLE_NAME = REGISTRY;
    process.env.REGISTRY_DEV_TABLE_NAME = REGISTRY_DEV;
    process.env.STRIPE_SECRET_KEY = 'sk_test_1';
    process.env.STRIPE_WEBHOOK_SECRET = WHSEC;
    process.env.STRIPE_PRE_V1_COUPON = 'PRE_V1_50';
    process.env.CORS_ORIGINS = 'https://app.beanies.family,https://beanies.family';
    delete process.env.DEV_ORIGINS;
    logs = [];
    errors = [];
    warns = [];
    console.log = (...a) => logs.push(a.map(String).join(' '));
    console.error = (...a) => errors.push(a.map(String).join(' '));
    console.warn = (...a) => warns.push(a.map(String).join(' '));
    __resetPriceCacheForTests();
  });
  afterEach(() => {
    restoreFetch();
    console.log = originalLog;
    console.error = originalError;
    console.warn = originalWarn;
    for (const k of [
      'BILLING_API_KEY',
      'BILLING_TABLE_NAME',
      'REGISTRY_TABLE_NAME',
      'REGISTRY_DEV_TABLE_NAME',
      'STRIPE_SECRET_KEY',
      'STRIPE_WEBHOOK_SECRET',
      'STRIPE_PRE_V1_COUPON',
      'CORS_ORIGINS',
      'DEV_ORIGINS',
      'SLACK_JOINERS_WEBHOOK_URL',
      'SLACK_LEAVERS_WEBHOOK_URL',
      'STRIPE_MODE',
      'ROUTE_PREFIX',
    ])
      delete process.env[k];
  });
  const decisions = (msg) =>
    logs
      .filter((l) => l.startsWith('{'))
      .map((l) => JSON.parse(l))
      .filter((l) => l.msg === msg);

  describe('plumbing', () => {
    it('answers OPTIONS 204 and non-POST 405', async () => {
      assert.equal((await handler(evt({ path: ROUTES.claim, method: 'OPTIONS' }))).statusCode, 204);
      assert.equal((await handler(evt({ path: ROUTES.claim, method: 'GET' }))).statusCode, 405);
    });
    it('serves no reclaim route: a lost token is issued by ops, never minted over HTTP', async () => {
      assert.equal(Object.hasOwn(ROUTES, 'reclaim'), false);
      const r = await handler(
        evt({ path: '/billing/reclaim', headers: keyed, body: { familyId: FAMILY } }),
        fakeDdb()
      );
      assert.equal(r.statusCode, 404);
    });
    it('refuses the client routes without the key, and fails closed when the key is unset', async () => {
      for (const path of [ROUTES.checkout, ROUTES.claim, ROUTES.portal, ROUTES.refresh]) {
        assert.equal((await handler(evt({ path, body: {} }))).statusCode, 401, path);
      }
      delete process.env.BILLING_API_KEY;
      assert.equal((await handler(evt({ path: ROUTES.claim, headers: keyed }))).statusCode, 401);
    });
    it('404s an unknown path and 400s bad JSON', async () => {
      assert.equal((await handler(evt({ path: '/billing/nope', headers: keyed }))).statusCode, 404);
      assert.equal(
        (await handler(evt({ path: ROUTES.claim, headers: keyed, body: '{' }))).statusCode,
        400
      );
    });
    it('echoes an allowed origin and falls back to the first for others', async () => {
      const a = await handler(
        evt({ path: ROUTES.claim, method: 'OPTIONS', origin: 'https://beanies.family' })
      );
      assert.equal(a.headers['Access-Control-Allow-Origin'], 'https://beanies.family');
      const b = await handler(
        evt({ path: ROUTES.claim, method: 'OPTIONS', origin: 'https://evil.example' })
      );
      assert.equal(b.headers['Access-Control-Allow-Origin'], 'https://app.beanies.family');
    });
  });

  describe('POST /billing/checkout-session', () => {
    const good = { familyId: FAMILY, plan: 'full', interval: 'year', currency: 'usd' };
    it('validates the body vocabulary and basic-is-yearly', async () => {
      const { ddb } = fakeDdb();
      for (const bad of [
        { ...good, plan: 'gold' },
        { ...good, interval: 'week' },
        { ...good, currency: 'eur' },
        { ...good, familyId: 'x' },
        { ...good, plan: 'basic', interval: 'month' },
      ]) {
        const r = await handler(evt({ path: ROUTES.checkout, headers: keyed, body: bad }), ddb);
        assert.equal(r.statusCode, 400, JSON.stringify(bad));
      }
    });
    it('refuses a dev origin ONLY with a live key; a sandbox key lets localhost check out against the DEV registry', async () => {
      // Sandbox key (the default in beforeEach): localhost is allowed and the family is looked up
      // in the dev registry table, where localhost families register.
      const t = fakeDdb({
        registryDev: { [FAMILY]: { familyId: FAMILY, ownerEmail: 'dev@x.test' } },
      });
      const calls = fakeStripe({
        'GET /v1/prices': { data: [{ id: 'price_1' }] },
        'POST /v1/checkout/sessions': { id: 'cs_1', client_secret: 'cs_1_secret_abc' },
      });
      const r = await handler(
        evt({ path: ROUTES.checkout, headers: keyed, body: good, origin: 'http://localhost:5173' }),
        t.ddb
      );
      assert.equal(r.statusCode, 200, r.body);
      assert.equal(
        new URLSearchParams(calls.find((c) => c.path === '/v1/checkout/sessions').body).get(
          'customer_email'
        ),
        'dev@x.test'
      );

      // Live key: refused before any lookup.
      process.env.STRIPE_SECRET_KEY = 'sk_live_1';
      const live = await handler(
        evt({ path: ROUTES.checkout, headers: keyed, body: good, origin: 'http://localhost:5173' }),
        t.ddb
      );
      assert.equal(live.statusCode, 403);
      assert.equal(json(live).code, 'dev_origin');
      assert.equal(decisions('checkout_refused')[0].reason, 'dev_origin');
      // A restricted live key is a live key too.
      process.env.STRIPE_SECRET_KEY = 'rk_live_1';
      const rk = await handler(
        evt({ path: ROUTES.checkout, headers: keyed, body: good, origin: 'http://localhost:5173' }),
        t.ddb
      );
      assert.equal(json(rk).code, 'dev_origin');
    });
    it('404s an unknown or tombstoned family and 409s an already-subscribed one', async () => {
      const t = fakeDdb({ registry: { [FAMILY]: { familyId: FAMILY, deletedAt: '2026-01-01' } } });
      assert.equal(
        (await handler(evt({ path: ROUTES.checkout, headers: keyed, body: good }), t.ddb))
          .statusCode,
        404
      );
      const s = fakeDdb({
        registry: { [FAMILY]: { familyId: FAMILY } },
        billing: { [FAMILY]: { familyId: FAMILY, status: 'past_due' } },
      });
      const r = await handler(evt({ path: ROUTES.checkout, headers: keyed, body: good }), s.ddb);
      assert.equal(r.statusCode, 409);
      assert.equal(json(r).code, 'already_subscribed');
    });
    it('creates an embedded_page session with the list price, family metadata and customer_email', async () => {
      const t = fakeDdb({ registry: { [FAMILY]: { familyId: FAMILY, ownerEmail: 'o@x.test' } } });
      const calls = fakeStripe({
        'GET /v1/prices': ({ url }) => {
          assert.equal(url.searchParams.get('lookup_keys[0]'), 'list.full.year.usd');
          return { data: [{ id: 'price_list' }] };
        },
        'POST /v1/checkout/sessions/': ({ init }) => {
          const p = new URLSearchParams(init.body);
          assert.equal(
            p.get('metadata[secretHash]'),
            sha('cs_1_secret_abc'),
            'the claim proof is stamped on the session'
          );
          assert.equal(p.get('metadata[familyId]'), FAMILY);
          return { id: 'cs_1' };
        },
        'POST /v1/checkout/sessions': { id: 'cs_1', client_secret: 'cs_1_secret_abc' },
      });
      const r = await handler(
        evt({ path: ROUTES.checkout, headers: keyed, body: { ...good, theme: 'dark' } }),
        t.ddb
      );
      assert.equal(r.statusCode, 200, r.body);
      assert.deepEqual(json(r), { sessionId: 'cs_1', clientSecret: 'cs_1_secret_abc' });
      const create = calls.find((c) => c.path === '/v1/checkout/sessions');
      const p = new URLSearchParams(create.body);
      assert.equal(p.get('ui_mode'), 'embedded_page');
      assert.equal(p.get('redirect_on_completion'), 'never');
      assert.equal(p.get('mode'), 'subscription');
      assert.equal(p.get('client_reference_id'), FAMILY);
      assert.equal(p.get('line_items[0][price]'), 'price_list');
      assert.equal(p.get('line_items[0][quantity]'), '1');
      assert.equal(p.get('metadata[familyId]'), FAMILY);
      assert.equal(p.get('subscription_data[metadata][familyId]'), FAMILY);
      assert.equal(p.get('subscription_data[billing_mode][type]'), 'flexible');
      assert.equal(p.get('customer_email'), 'o@x.test');
      assert.equal(p.get('customer'), null);
      assert.equal(p.get('discounts[0][coupon]'), null);
      assert.equal(
        p.get('allow_promotion_codes'),
        'true',
        'a list-price yearly checkout takes codes'
      );
      assert.equal(p.get('branding_settings[background_color]'), '#1e2a36');
      assert.equal(p.get('return_url'), null);
      assert.equal(create.headers['Stripe-Version'], STRIPE_API_VERSION);
      const d = decisions('checkout_session_created')[0];
      assert.equal(d.family_id_hash, sha(FAMILY));
      assert.equal(d.cohort, null);
      assert.equal(d.theme, 'dark');
    });
    it('pre_v1 buys the list price and adds the coupon; first_ten uses its own lookup key; an existing customer is reused', async () => {
      const t = fakeDdb({
        registry: {
          [FAMILY]: { familyId: FAMILY, ownerEmail: 'o@x.test' },
          [OTHER]: { familyId: OTHER },
        },
        billing: {
          [FAMILY]: {
            familyId: FAMILY,
            cohort: 'pre_v1',
            stripeCustomerId: 'cus_9',
            status: 'canceled',
          },
          [OTHER]: { familyId: OTHER, cohort: 'first_ten' },
        },
      });
      const keys = [];
      const calls = fakeStripe({
        'GET /v1/prices': ({ url }) => {
          keys.push(url.searchParams.get('lookup_keys[0]'));
          return { data: [{ id: `price_${keys.length}` }] };
        },
        'POST /v1/checkout/sessions': { id: 'cs_2', client_secret: 's' },
      });
      const r1 = await handler(
        evt({ path: ROUTES.checkout, headers: keyed, body: { ...good, plan: 'basic' } }),
        t.ddb
      );
      assert.equal(r1.statusCode, 200, r1.body);
      let p = new URLSearchParams(
        calls.filter((c) => c.path === '/v1/checkout/sessions').at(-1).body
      );
      assert.equal(p.get('discounts[0][coupon]'), 'PRE_V1_50');
      assert.equal(p.get('allow_promotion_codes'), null);
      assert.equal(p.get('customer'), 'cus_9');
      assert.equal(p.get('customer_email'), null);
      assert.equal(keys[0], 'list.basic.year.usd', 'the coupon cohort buys the list price');

      const r2 = await handler(
        evt({
          path: ROUTES.checkout,
          headers: keyed,
          body: { ...good, familyId: OTHER, interval: 'month', currency: 'sgd' },
        }),
        t.ddb
      );
      assert.equal(r2.statusCode, 200, r2.body);
      p = new URLSearchParams(calls.filter((c) => c.path === '/v1/checkout/sessions').at(-1).body);
      assert.equal(p.get('discounts[0][coupon]'), null);
      assert.equal(p.get('allow_promotion_codes'), null, 'first_ten is already the founding price');
      assert.equal(keys[1], 'first_ten.full.month.sgd');
    });
    it('a list-price monthly checkout offers the promotion-code field too', async () => {
      const t = fakeDdb({ registry: { [FAMILY]: { familyId: FAMILY, ownerEmail: 'o@x.test' } } });
      const calls = fakeStripe({
        'GET /v1/prices': { data: [{ id: 'price_month' }] },
        'POST /v1/checkout/sessions': { id: 'cs_3', client_secret: 's3' },
      });
      const r = await handler(
        evt({ path: ROUTES.checkout, headers: keyed, body: { ...good, interval: 'month' } }),
        t.ddb
      );
      assert.equal(r.statusCode, 200, r.body);
      const p = new URLSearchParams(
        calls.filter((c) => c.path === '/v1/checkout/sessions').at(-1).body
      );
      assert.equal(p.get('allow_promotion_codes'), 'true');
      assert.equal(p.get('discounts[0][coupon]'), null);
      assert.equal(decisions('checkout_session_created').at(-1).promo_codes, true);
    });
    it('a missing Price is 502 price_missing with the key in the log; a missing coupon is 502 coupon_unset', async () => {
      const t = fakeDdb({
        registry: { [FAMILY]: { familyId: FAMILY } },
        billing: { [FAMILY]: { familyId: FAMILY, cohort: 'pre_v1' } },
      });
      fakeStripe({ 'GET /v1/prices': { data: [] } });
      const r = await handler(evt({ path: ROUTES.checkout, headers: keyed, body: good }), t.ddb);
      assert.equal(r.statusCode, 502);
      assert.equal(json(r).code, 'price_missing');
      assert.equal(decisions('checkout_refused')[0].reason, 'price_missing');
      __resetPriceCacheForTests();
      fakeStripe({ 'GET /v1/prices': { data: [{ id: 'p' }] } });
      delete process.env.STRIPE_PRE_V1_COUPON;
      const r2 = await handler(evt({ path: ROUTES.checkout, headers: keyed, body: good }), t.ddb);
      assert.equal(json(r2).code, 'coupon_unset');
    });
    it('a Stripe failure is 502 billing_upstream and logs the action', async () => {
      const t = fakeDdb({ registry: { [FAMILY]: { familyId: FAMILY } } });
      fakeStripe({ 'GET /v1/prices': { status: 500, body: { error: { message: 'boom' } } } });
      const r = await handler(evt({ path: ROUTES.checkout, headers: keyed, body: good }), t.ddb);
      assert.equal(r.statusCode, 502);
      assert.equal(json(r).code, 'billing_upstream');
      const d = decisions('billing_upstream_error')[0];
      assert.equal(d.action, 'list_prices');
      assert.equal(d.http_status, 500);
    });
    it('a store failure is 500 billing_store, never a raw error', async () => {
      const ddb = {
        commands: { GetItemCommand, UpdateItemCommand },
        send: async () => {
          throw new Error('ddb down');
        },
      };
      const r = await handler(evt({ path: ROUTES.checkout, headers: keyed, body: good }), ddb);
      assert.equal(r.statusCode, 500);
      assert.equal(json(r).code, 'billing_store');
    });
  });

  describe('POST /billing/claim', () => {
    const body = { familyId: FAMILY, sessionId: 'cs_1', clientSecret: 'cs_1_secret_abc' };
    const session = (over = {}) => ({
      id: 'cs_1',
      client_secret: 'cs_1_secret_abc',
      client_reference_id: FAMILY,
      status: 'complete',
      subscription: 'sub_1',
      customer: 'cus_1',
      ...over,
    });
    /** The session, and a Stripe account holding `subs` (the claim syncs: list + hint retrieve). */
    const stripeFor = (sess = session(), subs = [SUB()]) =>
      fakeStripe({ 'GET /v1/checkout/sessions/': sess, ...subscriptionRoutes(() => subs) });

    it('validates the body', async () => {
      const { ddb } = fakeDdb();
      for (const bad of [
        { ...body, sessionId: 'evil' },
        { ...body, clientSecret: '' },
        { ...body, familyId: 'x' },
      ]) {
        assert.equal(
          (await handler(evt({ path: ROUTES.claim, headers: keyed, body: bad }), ddb)).statusCode,
          400
        );
      }
    });
    it('refuses a foreign session (secret or family mismatch) with 403 mismatch and touches nothing', async () => {
      const t = fakeDdb();
      fakeStripe({ 'GET /v1/checkout/sessions/': session({ client_reference_id: OTHER }) });
      const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.equal(r.statusCode, 403);
      assert.equal(json(r).code, 'mismatch');
      fakeStripe({ 'GET /v1/checkout/sessions/': session({ client_secret: 'cs_1_secret_zzz' }) });
      assert.equal(
        (await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb)).statusCode,
        403
      );
      assert.equal(
        t.calls.filter((c) => c.kind === 'update').length,
        0,
        'a refused claim writes nothing'
      );
    });
    it('accepts a completed session that no longer echoes client_secret when the secret hashes to the one stamped on it', async () => {
      const t = fakeDdb();
      stripeFor(
        session({
          client_secret: null,
          metadata: { familyId: FAMILY, secretHash: sha('cs_1_secret_abc') },
        })
      );
      const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.equal(r.statusCode, 200, r.body);
      assert.ok(json(r).planToken);
      const bad = await handler(
        evt({
          path: ROUTES.claim,
          headers: keyed,
          body: { ...body, clientSecret: 'cs_other_secret_x' },
        }),
        t.ddb
      );
      assert.equal(bad.statusCode, 403, 'a secret that is not the one we issued is refused');
      const noHash = fakeDdb();
      fakeStripe({ 'GET /v1/checkout/sessions/': session({ client_secret: null }) });
      const r2 = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), noHash.ddb);
      assert.equal(r2.statusCode, 403, 'a session id alone (no stamped hash) cannot claim');
    });

    it('an unknown session id is 403 mismatch, not a Stripe outage', async () => {
      const t = fakeDdb();
      fakeStripe({
        'GET /v1/checkout/sessions/': {
          status: 404,
          body: { error: { message: 'No such checkout.session', code: 'resource_missing' } },
        },
      });
      const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.equal(r.statusCode, 403);
      assert.equal(json(r).code, 'mismatch');
      assert.equal(decisions('claim_refused')[0].reason, 'unknown_session');
      assert.equal(decisions('billing_upstream_error').length, 0);
    });

    it('a family that subscribes again after a lapse gets a fresh token for the new subscription', async () => {
      const t = fakeDdb({
        billing: {
          [FAMILY]: {
            familyId: FAMILY,
            planTokenHash: 'old',
            tokenClaimedAt: '2026-01-01T00:00:00Z',
            claimedSubscriptionId: 'sub_old',
            status: 'canceled',
          },
        },
      });
      stripeFor();
      const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.equal(r.statusCode, 200, r.body);
      assert.ok(json(r).planToken, 'a new subscription mints again');
      assert.equal(t.tables[BILLING][FAMILY].claimedSubscriptionId, 'sub_1');
      assert.notEqual(t.tables[BILLING][FAMILY].planTokenHash, 'old');
    });

    it('two concurrent claims mint exactly one token (atomic compare-and-set)', async () => {
      const t = fakeDdb();
      stripeFor();
      const [a, b] = await Promise.all([
        handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb),
        handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb),
      ]);
      const tokens = [json(a).planToken, json(b).planToken].filter(Boolean);
      assert.equal(tokens.length, 1, 'exactly one of the two gets a token');
      assert.equal(
        t.tables[BILLING][FAMILY].planTokenHash,
        sha(tokens[0]),
        'and it is the one on the row'
      );
    });

    it('409s an incomplete session', async () => {
      const t = fakeDdb();
      fakeStripe({ 'GET /v1/checkout/sessions/': session({ status: 'open' }) });
      const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.equal(r.statusCode, 409);
      assert.equal(json(r).code, 'not_complete');
    });
    it('lands the subscription, issues the token once, stores only its hash, and preserves the cohort', async () => {
      const t = fakeDdb({
        billing: {
          [FAMILY]: { familyId: FAMILY, cohort: 'pre_v1', trialEndsAt: '2026-12-01T00:00:00Z' },
        },
      });
      stripeFor();
      const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.equal(r.statusCode, 200, r.body);
      const { planToken } = json(r);
      assert.match(planToken, /^[A-Za-z0-9_-]{43}$/);
      const row = t.tables[BILLING][FAMILY];
      assert.equal(row.planTokenHash, sha(planToken));
      assert.ok(row.tokenClaimedAt);
      assert.equal(row.cohort, 'pre_v1', 'the script’s attributes survive');
      assert.equal(row.trialEndsAt, '2026-12-01T00:00:00Z');
      assert.equal(row.status, 'active');
      assert.equal(row.plan, 'full');
      assert.equal(row.interval, 'year');
      assert.equal(row.currency, 'usd');
      assert.equal(row.stripeCustomerId, 'cus_1');
      assert.equal(row.stripeSubscriptionId, 'sub_1');
      assert.equal(row.currentPeriodEnd, '2030-03-17T17:46:40.000Z');
      assert.match(row.syncReadAt, /^\d{4}-/, 'the claim writes through the one ordered writer');
      assert.deepEqual(
        decisions('billing_synced').map((l) => [l.source, l.outcome]),
        [['claim', 'written']],
        'a first claim (no customer on the row yet) finds the customer through its session'
      );
      assert.equal(decisions('claim_ok')[0].detail, 'token_issued');
      assert.ok(!logs.some((l) => l.includes(planToken)), 'the token is never logged');

      const again = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.deepEqual(json(again), {});
      assert.equal(
        t.tables[BILLING][FAMILY].planTokenHash,
        sha(planToken),
        'a second claim does not rotate the token'
      );
      assert.equal(decisions('claim_ok')[1].detail, 'already_claimed');
    });
    it('a replayed OLD checkout cannot overwrite the current subscription or rotate its token', async () => {
      // The family paid for sub_old on this device, the claim never answered, and the session
      // stayed saved (`pendingClaim`). Since then sub_old was cancelled and sub_new bought and
      // claimed on another device. A Plan page visit here replays sub_old's session.
      const current = {
        familyId: FAMILY,
        stripeCustomerId: 'cus_1',
        stripeSubscriptionId: 'sub_new',
        status: 'active',
        plan: 'full',
        planTokenHash: 'h_new',
        tokenClaimedAt: '2026-12-01T00:00:00.000Z',
        claimedSubscriptionId: 'sub_new',
      };
      const t = fakeDdb({ billing: { [FAMILY]: { ...current } } });
      stripeFor(session({ subscription: 'sub_old' }), [
        SUB({ id: 'sub_old', status: 'canceled', created: 1_800_000_000 }),
        SUB({ id: 'sub_new', status: 'active', created: 1_850_000_000 }),
      ]);
      const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.equal(r.statusCode, 200, r.body);
      assert.deepEqual(json(r), {}, "the app's 'drop this session' answer, never a token");
      const row = t.tables[BILLING][FAMILY];
      assert.equal(row.status, 'active', 'the canceled subscription is not written over it');
      assert.equal(row.stripeSubscriptionId, 'sub_new');
      assert.equal(row.planTokenHash, 'h_new', 'the current token is not rotated');
      assert.equal(row.claimedSubscriptionId, 'sub_new');
      assert.deepEqual(decisions('claim_refused')[0], {
        msg: 'claim_refused',
        family_id_hash: sha(FAMILY),
        reason: 'not_current',
        status: 'active',
      });
      assert.equal(decisions('claim_ok').length, 0);
      assert.equal(decisions('duplicate_subscription').length, 0, 'a canceled one bills nothing');
      assert.ok(!errors.some((e) => e.startsWith(ALARMING_PREFIXES.duplicateSubscription)));
    });

    describe('a second subscription still billing (two parents checked out at once)', () => {
      const LEAVERS = 'https://hooks.slack.com/services/T0/B1/leavers';
      beforeEach(() => {
        process.env.SLACK_LEAVERS_WEBHOOK_URL = LEAVERS;
      });
      const both = [
        SUB({ id: 'sub_A', status: 'active', created: 1_800_000_000 }),
        SUB({ id: 'sub_B', status: 'active', created: 1_850_000_000 }),
      ];
      const rowOn = (sub) => ({
        familyId: FAMILY,
        stripeCustomerId: 'cus_1',
        stripeSubscriptionId: sub,
        status: 'active',
        plan: 'full',
        planTokenHash: `h_${sub}`,
        tokenClaimedAt: '2026-12-01T00:00:00.000Z',
        claimedSubscriptionId: sub,
      });
      const run = async (row, sessionSub) => {
        const t = fakeDdb({
          registry: { [FAMILY]: { familyId: FAMILY, familyName: 'The Parkers' } },
          billing: { [FAMILY]: row },
        });
        const calls = fakeStripe({
          'GET /v1/checkout/sessions/': session({ subscription: sessionSub }),
          ...subscriptionRoutes(() => both),
          'POST /services/': {},
        });
        const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
        return { r, t, posts: calls.filter((c) => c.path.startsWith('/services/')) };
      };
      const assertAlarmed = (posts) => {
        const line = errors.find((e) => e.startsWith(ALARMING_PREFIXES.duplicateSubscription));
        assert.ok(line, 'the alarmed console line');
        assert.match(line, new RegExp(`familyHash=${sha(FAMILY)} `));
        assert.match(line, /subscription=sub_A status=active current=sub_B/);
        assert.ok(!line.includes(FAMILY), 'the family id is hashed');
        assert.equal(posts.length, 1);
        assert.equal(posts[0].path, new URL(LEAVERS).pathname, 'to #beanies-leavers');
        const { text } = JSON.parse(posts[0].body);
        assert.match(text, /^:warning: \*Second subscription still billing this family\*/);
        assert.match(text, /\*Family:\* The Parkers/);
        assert.match(text, /second `sub_A` \(active\) · current `sub_B`/);
        assert.equal(decisions('slack_posted')[0].kind, 'duplicate_subscription');
      };

      it('the earlier checkout, refused as not current, still answers {} and alarms', async () => {
        const { r, t, posts } = await run(rowOn('sub_B'), 'sub_A');
        assert.equal(r.statusCode, 200, r.body);
        assert.deepEqual(json(r), {}, 'the claim answer is unchanged');
        assert.equal(t.tables[BILLING][FAMILY].stripeSubscriptionId, 'sub_B');
        assert.equal(t.tables[BILLING][FAMILY].planTokenHash, 'h_sub_B', 'no token rotated');
        assert.equal(decisions('claim_refused')[0].reason, 'not_current');
        assert.deepEqual(decisions('duplicate_subscription'), [
          {
            msg: 'duplicate_subscription',
            family_id_hash: sha(FAMILY),
            subscription_id: 'sub_A',
            status: 'active',
            current_subscription_id: 'sub_B',
            is_session_subscription: true,
          },
        ]);
        assertAlarmed(posts);
      });

      it('the earlier checkout claimed first: the later claim mints and alarms for the earlier one', async () => {
        const { r, t, posts } = await run(rowOn('sub_A'), 'sub_B');
        assert.ok(json(r).planToken, 'the current subscription mints as before');
        assert.equal(t.tables[BILLING][FAMILY].claimedSubscriptionId, 'sub_B');
        assert.equal(decisions('duplicate_subscription')[0].is_session_subscription, false);
        assertAlarmed(posts);
      });

      // API Gateway answers 504 at 30 s while the Lambda runs on; a token minted after that is
      // lost (the retry answers {} and the app drops its session). So the mint comes first and
      // the Slack work can neither stop it nor hold the answer past the gateway.
      for (const slack of ['throws', 'hangs']) {
        it(`mints before the Slack work and answers with the token when the post ${slack}`, async () => {
          const t = fakeDdb({
            registry: { [FAMILY]: { familyId: FAMILY, familyName: 'The Parkers' } },
            billing: { [FAMILY]: rowOn('sub_A') },
          });
          fakeStripe({
            'GET /v1/checkout/sessions/': session({ subscription: 'sub_B' }),
            ...subscriptionRoutes(() => both),
          });
          const stripeFetch = globalThis.fetch;
          const rowsAtPost = [];
          globalThis.fetch = async (url, init) => {
            if (!new URL(url).pathname.startsWith('/services/')) return stripeFetch(url, init);
            rowsAtPost.push({ ...t.tables[BILLING][FAMILY] });
            if (slack === 'throws') throw new Error('socket hang up');
            return new Promise(() => {}); // never settles, and ignores its abort signal
          };
          const e = evt({ path: ROUTES.claim, headers: keyed, body });
          // How long ago the gateway received the request: for `hangs`, early enough to mint
          // (the mint is deferred from 26 s) and ~1.4 s of Slack budget left after it.
          const elapsed = slack === 'hangs' ? 25_600 : 0;
          e.requestContext.timeEpoch = Date.now() - elapsed;
          const r = await handler(e, t.ddb);

          assert.equal(r.statusCode, 200, r.body);
          const { planToken } = json(r);
          assert.ok(planToken, 'the answer still carries the token');
          assert.equal(t.tables[BILLING][FAMILY].planTokenHash, sha(planToken));
          assert.equal(t.tables[BILLING][FAMILY].claimedSubscriptionId, 'sub_B');
          assert.ok(
            errors.some((l) => l.startsWith(ALARMING_PREFIXES.duplicateSubscription)),
            'the alarmed line still lands'
          );
          assert.equal(rowsAtPost.length, 1);
          assert.equal(
            rowsAtPost[0].planTokenHash,
            sha(planToken),
            'the token was on the row before Slack was called'
          );
          assert.equal(
            decisions('slack_post_failed')[0].reason,
            slack === 'throws' ? 'network' : 'claim_deadline'
          );
        });
      }

      it('a claim deferred past the deadline still lands the alarmed line, and posts nothing', async () => {
        const t = fakeDdb({
          registry: { [FAMILY]: { familyId: FAMILY, familyName: 'The Parkers' } },
          billing: { [FAMILY]: rowOn('sub_A') },
        });
        const calls = fakeStripe({
          'GET /v1/checkout/sessions/': session({ subscription: 'sub_B' }),
          ...subscriptionRoutes(() => both),
          'POST /services/': {},
        });
        const e = evt({ path: ROUTES.claim, headers: keyed, body });
        e.requestContext.timeEpoch = Date.now() - 28_000;
        const r = await handler(e, t.ddb);
        assert.equal(r.statusCode, 502, r.body);
        assert.equal(t.tables[BILLING][FAMILY].planTokenHash, 'h_sub_A', 'nothing minted');
        assert.ok(errors.some((l) => l.startsWith(ALARMING_PREFIXES.duplicateSubscription)));
        assert.equal(calls.filter((c) => c.path.startsWith('/services/')).length, 0);
        assert.equal(decisions('slack_post_skipped')[0].reason, 'claim_deadline');
      });
    });

    it('a claim too late to answer inside the gateway mints nothing, answers the retryable 502, and the retry mints', async () => {
      // API Gateway sends the app a 504 at 30 s while the Lambda runs on. A token minted after
      // the deadline would be lost, so the slow claim defers and the app's saved session (kept
      // on `billing_upstream`) claims again.
      const t = fakeDdb();
      stripeFor();
      const late = evt({ path: ROUTES.claim, headers: keyed, body });
      late.requestContext.timeEpoch = Date.now() - 26_500;
      const r = await handler(late, t.ddb);
      assert.equal(r.statusCode, 502, r.body);
      assert.deepEqual(json(r), { error: 'Stripe could not be reached', code: 'billing_upstream' });
      const row = t.tables[BILLING][FAMILY];
      assert.equal(row.planTokenHash, undefined, 'no token on the row');
      assert.equal(row.tokenClaimedAt, undefined);
      assert.equal(row.status, 'active', 'the sync before the mint still landed');
      assert.equal(decisions('claim_deferred')[0].reason, 'claim_deadline');
      assert.ok(warns.some((l) => l.startsWith('[billing] claim_deferred reason=claim_deadline')));
      assert.ok(!errors.some((l) => l.startsWith(ALARMING_PREFIXES.claimFailed)), 'not paged');
      assert.equal(decisions('claim_ok').length, 0);

      const retry = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.equal(retry.statusCode, 200, retry.body);
      const { planToken } = json(retry);
      assert.ok(planToken, 'the session is still claimable');
      assert.equal(t.tables[BILLING][FAMILY].planTokenHash, sha(planToken));
      assert.equal(decisions('claim_ok')[0].detail, 'token_issued');
    });

    it('mints only for the row’s current subscription even when a fresher write lands mid-claim', async () => {
      // Between the claim's sync and its mint, a fresher read (a webhook for a newer
      // subscription) writes the row. The mint condition reads the row, so it refuses.
      const t = fakeDdb({
        fail: (cmd) => {
          if (cmd.kind === 'update' && cmd.input.UpdateExpression.includes('#planTokenHash')) {
            t.tables[BILLING][FAMILY].stripeSubscriptionId = 'sub_newer';
          }
          return undefined;
        },
      });
      stripeFor();
      const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.deepEqual(json(r), {});
      assert.equal(t.tables[BILLING][FAMILY].planTokenHash, undefined, 'nothing minted');
      assert.equal(decisions('claim_refused')[0].reason, 'not_current');
    });

    it('a session whose subscription names no family in Stripe is an alarmed 500, never a token or {}', async () => {
      const t = fakeDdb();
      stripeFor(session(), [SUB({ metadata: { familyId: OTHER } })]);
      const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.equal(r.statusCode, 500, 'the app keeps the session and retries (money was taken)');
      assert.equal(json(r).code, 'billing_store');
      assert.equal(t.tables[BILLING][FAMILY], undefined, 'nothing written, nothing minted');
      assert.equal(decisions('claim_failed')[0].reason, 'no_match');
      const line = errors.find((e) => e.startsWith(ALARMING_PREFIXES.claimFailed));
      assert.match(line, /reason=no_match/);
      assert.match(line, /metadata\.familyId/);
    });

    it('a store failure after payment is 500 with the claim_failed line', async () => {
      const t = fakeDdb({ updateThrows: new Error('ddb') });
      stripeFor();
      const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body }), t.ddb);
      assert.equal(r.statusCode, 500);
      assert.equal(decisions('claim_failed').length, 1);
      const line = errors.find((e) => e.startsWith(ALARMING_PREFIXES.claimFailed));
      assert.ok(line, 'the alarmed console line');
      assert.match(line, /--issue-token <familyId> --apply/, 'the remediation names the real path');
      assert.doesNotMatch(line, /reissue-token|reclaim/);
    });
  });

  describe('POST /billing/portal-session', () => {
    const token = 'A'.repeat(43);
    it('checkout and portal refuse the iOS app origin before any table read or Stripe call', async () => {
      // iOS only: the Android WebView sends the web origin (capacitor.config.ts androidScheme
      // 'https' + hostname), which the server cannot tell from the web; the client gate holds it.
      const t = fakeDdb({
        billing: {
          [FAMILY]: { familyId: FAMILY, planTokenHash: sha(token), stripeCustomerId: 'cus_1' },
        },
      });
      const stripeCalls = fakeStripe({});
      for (const origin of ['capacitor://app.beanies.family']) {
        const c = await handler(
          evt({
            path: ROUTES.checkout,
            headers: keyed,
            body: { familyId: FAMILY, plan: 'full', interval: 'year', currency: 'usd' },
            origin,
          }),
          t.ddb
        );
        assert.equal(c.statusCode, 403, origin);
        assert.equal(json(c).code, 'native_origin');
        const r = await handler(
          evt({
            path: ROUTES.portal,
            headers: keyed,
            body: { familyId: FAMILY, planToken: token },
            origin,
          }),
          t.ddb
        );
        assert.equal(r.statusCode, 403, origin);
        assert.equal(json(r).code, 'native_origin');
      }
      assert.equal(stripeCalls.length, 0, 'a native origin never reaches Stripe');
      assert.equal(decisions('checkout_refused')[0].reason, 'native_origin');
      assert.equal(decisions('portal_refused')[0].reason, 'native_origin');
    });
    it('refuses a bad or missing token with 403, and a family with no customer with 409', async () => {
      const t = fakeDdb({ billing: { [FAMILY]: { familyId: FAMILY, planTokenHash: sha(token) } } });
      let r = await handler(
        evt({
          path: ROUTES.portal,
          headers: keyed,
          body: { familyId: FAMILY, planToken: 'B'.repeat(43) },
        }),
        t.ddb
      );
      assert.equal(r.statusCode, 403);
      assert.equal(json(r).code, 'bad_token');
      r = await handler(
        evt({ path: ROUTES.portal, headers: keyed, body: { familyId: OTHER, planToken: token } }),
        t.ddb
      );
      assert.equal(r.statusCode, 403, 'a forged familyId cannot open another family’s portal');
      r = await handler(
        evt({ path: ROUTES.portal, headers: keyed, body: { familyId: FAMILY, planToken: token } }),
        t.ddb
      );
      assert.equal(r.statusCode, 409);
      assert.equal(json(r).code, 'no_customer');
      assert.equal(
        (
          await handler(
            evt({
              path: ROUTES.portal,
              headers: keyed,
              body: { familyId: FAMILY, planToken: 'short' },
            }),
            t.ddb
          )
        ).statusCode,
        400
      );
    });
    it('creates a portal session for the customer with a return_url on the calling origin', async () => {
      const t = fakeDdb({
        billing: {
          [FAMILY]: { familyId: FAMILY, planTokenHash: sha(token), stripeCustomerId: 'cus_1' },
        },
      });
      const calls = fakeStripe({
        'POST /v1/billing_portal/sessions': {
          url: 'https://billing.stripe.com/p/session?secret=x',
        },
      });
      const r = await handler(
        evt({
          path: ROUTES.portal,
          headers: keyed,
          body: { familyId: FAMILY, planToken: token },
          origin: 'https://beanies.family',
        }),
        t.ddb
      );
      assert.equal(r.statusCode, 200, r.body);
      assert.equal(json(r).url, 'https://billing.stripe.com/p/session?secret=x');
      const p = new URLSearchParams(calls[0].body);
      assert.equal(p.get('customer'), 'cus_1');
      assert.equal(p.get('return_url'), 'https://beanies.family/settings/plan');
      assert.equal(decisions('portal_session_created').length, 1);
    });
  });

  describe('sandbox lane (ROUTE_PREFIX + STRIPE_MODE)', () => {
    const good = { familyId: FAMILY, plan: 'full', interval: 'year', currency: 'usd' };
    const LOCAL = 'http://localhost:5173';
    const sandbox = () => {
      process.env.STRIPE_MODE = 'sandbox';
      process.env.ROUTE_PREFIX = '/sandbox';
    };
    const sessionStripe = () =>
      fakeStripe({
        'GET /v1/prices': { data: [{ id: 'price_1' }] },
        'POST /v1/checkout/sessions': { id: 'cs_1', client_secret: 'cs_1_secret_abc' },
      });

    it('routePathOf strips the prefix, and blanks a path that lacks it', () => {
      const e = (path) => ({ requestContext: { http: { path } } });
      assert.equal(routePathOf(e('/billing/claim'), ''), '/billing/claim');
      assert.equal(routePathOf(e('/sandbox/billing/claim'), '/sandbox'), '/billing/claim');
      assert.equal(routePathOf(e('/billing/claim'), '/sandbox'), '');
      assert.equal(routePathOf(e('/sandboxed/billing/claim'), '/sandbox'), '');
      assert.equal(
        routePathOf({ rawPath: '/sandbox/billing/webhook' }, '/sandbox'),
        '/billing/webhook'
      );
    });

    it('a prefixed instance routes its own paths and 404s the unprefixed prod paths', async () => {
      sandbox();
      const t = fakeDdb({ registryDev: { [FAMILY]: { familyId: FAMILY } } });
      sessionStripe();
      const ok = await handler(
        evt({ path: `/sandbox${ROUTES.checkout}`, headers: keyed, body: good, origin: LOCAL }),
        t.ddb
      );
      assert.equal(ok.statusCode, 200, ok.body);
      // Valid key and body, so the 404 is the router's answer, not an earlier 401/400.
      const prodPath = await handler(
        evt({ path: ROUTES.checkout, headers: keyed, body: good, origin: LOCAL }),
        t.ddb
      );
      assert.equal(prodPath.statusCode, 404);
    });

    it('an unprefixed (prod) instance does not answer a /sandbox path', async () => {
      const t = fakeDdb();
      const r = await handler(
        evt({ path: `/sandbox${ROUTES.claim}`, headers: keyed, body: {} }),
        t.ddb
      );
      assert.equal(r.statusCode, 404);
    });

    it('mode_mismatch refuses every route, the webhook included, in both directions', async () => {
      process.env.STRIPE_MODE = 'sandbox';
      process.env.STRIPE_SECRET_KEY = 'sk_live_1';
      for (const path of [ROUTES.checkout, ROUTES.webhook]) {
        const r = await handler(evt({ path, headers: keyed, body: good }), fakeDdb().ddb);
        assert.equal(r.statusCode, 500, path);
        assert.equal(json(r).code, 'mode_mismatch');
      }
      process.env.STRIPE_MODE = 'live';
      process.env.STRIPE_SECRET_KEY = 'sk_test_1';
      const r = await handler(evt({ path: ROUTES.claim, headers: keyed, body: {} }), fakeDdb().ddb);
      assert.equal(json(r).code, 'mode_mismatch');
      assert.equal(decisions('mode_mismatch').length, 3);
      assert.equal(errors.filter((e) => e.startsWith(ALARMING_PREFIXES.modeMismatch)).length, 3);
      // A matching pair, and an unset mode, are both left alone.
      process.env.STRIPE_SECRET_KEY = 'rk_live_1';
      const live = await handler(
        evt({ path: ROUTES.claim, headers: keyed, body: {} }),
        fakeDdb().ddb
      );
      assert.notEqual(json(live).code, 'mode_mismatch');
      // An unrecognised mode fails closed instead of silently disabling the sandbox guards.
      process.env.STRIPE_MODE = 'Sandbox';
      const typo = await handler(
        evt({ path: ROUTES.claim, headers: keyed, body: {} }),
        fakeDdb().ddb
      );
      assert.equal(json(typo).code, 'mode_mismatch');
      delete process.env.STRIPE_MODE;
      const unset = await handler(
        evt({ path: ROUTES.claim, headers: keyed, body: {} }),
        fakeDdb().ddb
      );
      assert.notEqual(json(unset).code, 'mode_mismatch');
    });

    it('checkout and portal refuse any non-dev origin, a missing Origin included', async () => {
      sandbox();
      const t = fakeDdb({
        registryDev: { [FAMILY]: { familyId: FAMILY } },
        billing: {
          [FAMILY]: {
            familyId: FAMILY,
            planTokenHash: sha('x'.repeat(43)),
            stripeCustomerId: 'cus_1',
          },
        },
      });
      const stripeCalls = sessionStripe();
      for (const origin of ['https://app.beanies.family', undefined]) {
        const c = await handler(
          evt({ path: `/sandbox${ROUTES.checkout}`, headers: keyed, body: good, origin }),
          t.ddb
        );
        assert.equal(c.statusCode, 403, String(origin));
        assert.equal(json(c).code, 'sandbox_origin');
        const p = await handler(
          evt({
            path: `/sandbox${ROUTES.portal}`,
            headers: keyed,
            body: { familyId: FAMILY, planToken: 'x'.repeat(43) },
            origin,
          }),
          t.ddb
        );
        assert.equal(p.statusCode, 403, String(origin));
        assert.equal(json(p).code, 'sandbox_origin');
      }
      assert.equal(stripeCalls.length, 0, 'a refused origin never reaches Stripe');
      assert.equal(decisions('checkout_refused')[0].reason, 'sandbox_origin');
      assert.equal(decisions('portal_refused')[0].reason, 'sandbox_origin');
    });

    it('checkout refuses a family that exists in the PROD registry (live_family); a dev-only family proceeds', async () => {
      sandbox();
      const t = fakeDdb({
        registry: { [FAMILY]: { familyId: FAMILY } },
        registryDev: { [FAMILY]: { familyId: FAMILY }, [OTHER]: { familyId: OTHER } },
      });
      const stripeCalls = sessionStripe();
      const live = await handler(
        evt({ path: `/sandbox${ROUTES.checkout}`, headers: keyed, body: good, origin: LOCAL }),
        t.ddb
      );
      assert.equal(live.statusCode, 403);
      assert.equal(json(live).code, 'live_family');
      assert.equal(decisions('checkout_refused')[0].reason, 'live_family');
      assert.equal(stripeCalls.length, 0);
      const dev = await handler(
        evt({
          path: `/sandbox${ROUTES.checkout}`,
          headers: keyed,
          body: { ...good, familyId: OTHER },
          origin: LOCAL,
        }),
        t.ddb
      );
      assert.equal(dev.statusCode, 200, dev.body);
    });

    it('the live_family check is sandbox-only: prod never reads the registry twice for it', async () => {
      process.env.STRIPE_MODE = 'live';
      process.env.STRIPE_SECRET_KEY = 'sk_live_1';
      const t = fakeDdb({ registry: { [FAMILY]: { familyId: FAMILY } } });
      sessionStripe();
      const r = await handler(evt({ path: ROUTES.checkout, headers: keyed, body: good }), t.ddb);
      assert.equal(r.statusCode, 200, r.body);
      assert.equal(t.calls.filter((c) => c.input.TableName === REGISTRY).length, 1);
    });
  });

  describe('POST /billing/webhook', () => {
    const now = Math.floor(Date.now() / 1000);
    const signed = (payload, { secret = WHSEC, t = now, base64 = false } = {}) => {
      const raw = JSON.stringify(payload);
      const sig = computeSignature(secret, t, raw);
      return evt({
        path: ROUTES.webhook,
        body: base64 ? Buffer.from(raw, 'utf8').toString('base64') : raw,
        base64,
        headers: { 'stripe-signature': `t=${t},v1=${sig}` },
        origin: undefined,
      });
    };
    /** `previous_attributes`: what an `updated` event says changed (Stripe sends it on *.updated). */
    const event = (type, object, previous_attributes) => ({
      id: 'evt_1',
      type,
      data: previous_attributes ? { object, previous_attributes } : { object },
    });
    /** Stripe holds exactly `subs` (re-read on every request, so a test may reassign). */
    let account;
    const stripeAccount = (extra = {}) =>
      fakeStripe({ ...subscriptionRoutes(() => account), ...extra });

    it('needs no x-api-key, and 400s a bad signature without reading the body', async () => {
      const t = fakeDdb();
      fakeStripe({});
      const r = await handler(
        signed(event('customer.subscription.updated', SUB()), { secret: 'whsec_wrong' }),
        t.ddb
      );
      assert.equal(r.statusCode, 400);
      assert.equal(json(r).code, 'bad_signature');
      assert.equal(decisions('webhook_signature_failed')[0].reason, 'mismatch');
      assert.ok(
        warns.some((w) => w.startsWith(ALARMING_PREFIXES.webhookSignatureFailed)),
        'the alarmed console line'
      );
      assert.equal(t.calls.length, 0);
    });
    it('500s when the secret is unset (misconfiguration must page, not silently 400)', async () => {
      delete process.env.STRIPE_WEBHOOK_SECRET;
      const r = await handler(signed(event('customer.subscription.updated', SUB())), fakeDdb().ddb);
      assert.equal(r.statusCode, 500);
      assert.equal(json(r).code, 'webhook_secret_unset');
      assert.ok(errors.some((e) => e.startsWith(ALARMING_PREFIXES.webhookSecretUnset)));
      assert.equal(decisions('webhook_secret_unset').length, 1);
    });
    it('verifies a base64-encoded body on its decoded bytes', async () => {
      const t = fakeDdb();
      account = [SUB()];
      stripeAccount();
      const r = await handler(
        signed(event('customer.subscription.created', SUB()), { base64: true }),
        t.ddb
      );
      assert.equal(r.statusCode, 200, r.body);
    });
    it('ignores unknown types and events without metadata.familyId with 200', async () => {
      const t = fakeDdb();
      fakeStripe({});
      let r = await handler(signed(event('invoice.paid', { id: 'in_1' })), t.ddb);
      assert.equal(r.statusCode, 200);
      assert.equal(decisions('webhook_ignored')[0].reason, 'unknown_type');
      r = await handler(
        signed(event('customer.subscription.updated', SUB({ metadata: {} }))),
        t.ddb
      );
      assert.equal(r.statusCode, 200);
      assert.equal(decisions('webhook_ignored')[1].reason, 'no_family_id');
      assert.equal(t.calls.length, 0);
    });
    it("writes Stripe's CURRENT state, not the event snapshot, so a stale created cannot overwrite an updated", async () => {
      const t = fakeDdb({
        billing: { [FAMILY]: { familyId: FAMILY, cohort: 'first_ten', planTokenHash: 'h' } },
      });
      // Stripe's current truth says `unpaid` on the year plan; the late event claims `incomplete`.
      account = [SUB({ status: 'unpaid' })];
      stripeAccount();
      const r = await handler(
        signed(event('customer.subscription.created', SUB({ status: 'incomplete' }))),
        t.ddb
      );
      assert.equal(r.statusCode, 200, r.body);
      const row = t.tables[BILLING][FAMILY];
      assert.equal(row.status, 'unpaid');
      assert.equal(row.cohort, 'first_ten', 'the script’s attribute survives');
      assert.equal(row.planTokenHash, 'h', 'the claim’s attribute survives');
      assert.match(
        row.syncReadAt,
        /^\d{4}-\d{2}-\d{2}T/,
        'every sync write carries its read stamp'
      );
      const d = decisions('webhook_applied')[0];
      assert.equal(d.kind, 'customer.subscription.created');
      assert.equal(d.status, 'unpaid');
      assert.equal(d.plan, 'full');
      assert.equal(d.outcome, 'written');
      assert.equal(d.superseded, false);
      assert.equal(decisions('webhook_received').length, 1);
      assert.deepEqual(
        decisions('billing_synced').map((l) => [l.source, l.outcome, l.changed]),
        [['webhook', 'written', true]]
      );
    });
    it('an `updated` event for an OLD `unpaid` subscription leaves a row on a current `active` one unchanged (the 2026-12-11 defect)', async () => {
      process.env.SLACK_LEAVERS_WEBHOOK_URL = 'https://hooks.slack.com/services/T0/B1/leavers';
      const current = {
        familyId: FAMILY,
        stripeCustomerId: 'cus_1',
        stripeSubscriptionId: 'sub_new',
        status: 'active',
        plan: 'full',
        planTokenHash: 'h',
      };
      const t = fakeDdb({ billing: { [FAMILY]: { ...current } } });
      account = [
        SUB({ id: 'sub_old', status: 'unpaid', created: 1_800_000_000 }),
        SUB({ id: 'sub_new', status: 'active', created: 1_850_000_000 }),
      ];
      const calls = stripeAccount({ 'POST /services/': {} });
      const r = await handler(
        signed(event('customer.subscription.updated', SUB({ id: 'sub_old', status: 'unpaid' }))),
        t.ddb
      );
      assert.equal(r.statusCode, 200, r.body);
      assert.equal(json(r).superseded, true);
      const row = t.tables[BILLING][FAMILY];
      assert.equal(row.status, 'active', 'the paying subscription survives');
      assert.equal(row.stripeSubscriptionId, 'sub_new');
      assert.equal(calls.filter((c) => c.path.startsWith('/services/')).length, 0, 'no Slack');
      assert.equal(decisions('webhook_applied')[0].superseded, true);
    });
    it('a `deleted` event for an old subscription posts nothing and keeps the current one; a NEW subscription supersedes the row', async () => {
      process.env.SLACK_LEAVERS_WEBHOOK_URL = 'https://hooks.slack.com/services/T0/B1/leavers';
      const t = fakeDdb({
        billing: {
          [FAMILY]: {
            familyId: FAMILY,
            stripeCustomerId: 'cus_1',
            stripeSubscriptionId: 'sub_new',
            status: 'active',
            plan: 'full',
          },
        },
      });
      account = [
        SUB({ id: 'sub_old', status: 'canceled', created: 1_800_000_000 }),
        SUB({ id: 'sub_new', status: 'active', created: 1_850_000_000 }),
      ];
      const calls = stripeAccount({ 'POST /services/': {} });
      const r = await handler(
        signed(event('customer.subscription.deleted', SUB({ id: 'sub_old', status: 'canceled' }))),
        t.ddb
      );
      assert.equal(r.statusCode, 200);
      assert.equal(t.tables[BILLING][FAMILY].status, 'active', 'the current subscription survives');
      assert.equal(t.tables[BILLING][FAMILY].stripeSubscriptionId, 'sub_new');
      assert.equal(calls.filter((c) => c.path.startsWith('/services/')).length, 0, 'no "ended"');
      // A NEW subscription for this family is the best one, so it is written.
      account.push(SUB({ id: 'sub_newer', status: 'active', created: 1_860_000_000 }));
      await handler(
        signed(event('customer.subscription.created', SUB({ id: 'sub_newer' }))),
        t.ddb
      );
      assert.equal(t.tables[BILLING][FAMILY].stripeSubscriptionId, 'sub_newer');
    });
    it('a subscription under a different customer than the row is still a candidate', async () => {
      const t = fakeDdb({
        billing: {
          [FAMILY]: {
            familyId: FAMILY,
            stripeCustomerId: 'cus_old',
            stripeSubscriptionId: 'sub_old',
            status: 'canceled',
          },
        },
      });
      account = [
        SUB({ id: 'sub_old', customer: 'cus_old', status: 'canceled', created: 1_800_000_000 }),
        SUB({ id: 'sub_2', customer: 'cus_2', status: 'active', created: 1_850_000_000 }),
      ];
      stripeAccount();
      await handler(signed(event('customer.subscription.created', SUB({ id: 'sub_2' }))), t.ddb);
      const row = t.tables[BILLING][FAMILY];
      assert.equal(row.stripeSubscriptionId, 'sub_2');
      assert.equal(row.stripeCustomerId, 'cus_2');
      assert.equal(row.status, 'active');
    });

    it('a cancel-at-period-end lands cancelAt; undoing it REMOVES cancelAt; deleted lands canceled', async () => {
      const t = fakeDdb();
      stripeAccount();
      account = [SUB({ cancel_at: 1_900_000_000 })];
      await handler(signed(event('customer.subscription.updated', SUB())), t.ddb);
      assert.equal(t.tables[BILLING][FAMILY].status, 'active');
      assert.equal(t.tables[BILLING][FAMILY].cancelAt, '2030-03-17T17:46:40.000Z');
      // Classic billing mode: cancel_at_period_end → the item's period end.
      account = [SUB({ cancel_at_period_end: true })];
      await handler(signed(event('customer.subscription.updated', SUB())), t.ddb);
      assert.equal(t.tables[BILLING][FAMILY].cancelAt, '2030-03-17T17:46:40.000Z');
      // The family changed its mind in the portal: the attribute is gone, not stale.
      account = [SUB()];
      await handler(signed(event('customer.subscription.updated', SUB())), t.ddb);
      assert.equal(t.tables[BILLING][FAMILY].cancelAt, undefined);
      assert.equal(t.tables[BILLING][FAMILY].status, 'active');
      account = [SUB({ status: 'canceled', cancel_at: 1_900_000_000 })];
      await handler(
        signed(event('customer.subscription.deleted', SUB({ status: 'canceled' }))),
        t.ddb
      );
      assert.equal(t.tables[BILLING][FAMILY].status, 'canceled');
    });
    it('500s (so Stripe retries) when a Stripe read or the write fails, with the alarmed prefix', async () => {
      let t = fakeDdb();
      fakeStripe({
        'GET /v1/subscriptions/': { status: 503, body: { error: { message: 'down' } } },
      });
      let r = await handler(signed(event('customer.subscription.updated', SUB())), t.ddb);
      assert.equal(r.statusCode, 500);
      assert.equal(decisions('webhook_apply_failed')[0].action, 'retrieve_subscription');
      assert.ok(errors.some((e) => e.startsWith(ALARMING_PREFIXES.webhookApplyFailed)));

      t = fakeDdb({ billing: { [FAMILY]: { familyId: FAMILY, stripeCustomerId: 'cus_1' } } });
      fakeStripe({ 'GET /v1/subscriptions$': { status: 503, body: { error: { message: 'x' } } } });
      r = await handler(signed(event('customer.subscription.updated', SUB())), t.ddb);
      assert.equal(r.statusCode, 500);
      assert.equal(decisions('webhook_apply_failed')[1].action, 'list_subscriptions');

      t = fakeDdb({ updateThrows: new Error('ddb') });
      account = [SUB()];
      stripeAccount();
      r = await handler(signed(event('customer.subscription.updated', SUB())), t.ddb);
      assert.equal(r.statusCode, 500);
      assert.equal(decisions('webhook_apply_failed')[2].action, 'ddb_update');
    });

    describe('Slack (#beanies-joiners, #beanies-leavers)', () => {
      const HOOK = 'https://hooks.slack.com/services/T0/B0/secret';
      const LEAVERS_HOOK = 'https://hooks.slack.com/services/T0/B1/leavers';
      beforeEach(() => {
        process.env.SLACK_JOINERS_WEBHOOK_URL = HOOK;
        process.env.SLACK_LEAVERS_WEBHOOK_URL = LEAVERS_HOOK;
      });
      const EXPANDED = (over = {}) =>
        SUB({
          latest_invoice: { id: 'in_1', amount_paid: 2499, total: 2499, currency: 'usd' },
          discounts: [
            {
              id: 'di_1',
              source: {
                type: 'coupon',
                coupon: { id: 'PRE_V1_50', percent_off: 50, duration: 'forever' },
              },
              promotion_code: null,
            },
          ],
          ...over,
        });
      // The row write reads the plain subscription; the Slack path asks for the expanded one.
      const stripeWith = (plain, { slack = { status: 200, body: {} }, expanded } = {}) =>
        fakeStripe({
          ...subscriptionRoutes(() => [plain], { expanded: () => expanded ?? EXPANDED() }),
          'POST /services/': slack,
        });
      const slackPosts = (calls) => calls.filter((c) => c.path.startsWith('/services/'));
      const registry = { [FAMILY]: { familyId: FAMILY, familyName: 'The Parkers' } };

      it('posts once on created, with the family, the expanded retrieve, and never expands the row read', async () => {
        const t = fakeDdb({
          registry,
          billing: { [FAMILY]: { familyId: FAMILY, cohort: 'pre_v1' } },
        });
        const calls = stripeWith(SUB());
        const r = await handler(signed(event('customer.subscription.created', SUB())), t.ddb);
        assert.equal(r.statusCode, 200, r.body);
        const posts = slackPosts(calls);
        assert.equal(posts.length, 1);
        assert.equal(posts[0].path, new URL(HOOK).pathname, 'created goes to #beanies-joiners');
        const { text } = JSON.parse(posts[0].body);
        assert.match(text, /^:tada: \*New subscription\*/);
        assert.match(text, /\*Family:\* The Parkers · id …55555555/);
        assert.match(text, /\*Charged:\* USD 24\.99/);
        assert.match(text, /\*Cohort:\* pre_v1/);
        const subReads = calls.filter((c) => c.path.startsWith('/v1/subscriptions/'));
        assert.equal(subReads.length, 2);
        assert.equal(subReads[0].query, '', 'the sync retrieve is unexpanded');
        const expand = new URLSearchParams(subReads[1].query);
        assert.deepEqual(
          [expand.get('expand[0]'), expand.get('expand[1]'), expand.get('expand[2]')],
          ['latest_invoice', 'discounts.source.coupon', 'discounts.promotion_code']
        );
        assert.equal(decisions('slack_posted')[0].kind, 'created');
        assert.equal(decisions('slack_posted')[0].channel, 'joiners');
        assert.equal(t.tables[BILLING][FAMILY].status, 'active');
      });

      it('falls back to the DEV registry and the owner email domain when there is no name', async () => {
        const t = fakeDdb({
          registryDev: { [FAMILY]: { familyId: FAMILY, ownerEmail: 'someone@example.com' } },
        });
        const calls = stripeWith(SUB());
        await handler(signed(event('customer.subscription.created', SUB())), t.ddb);
        const { text } = JSON.parse(slackPosts(calls)[0].body);
        assert.match(text, /\*Family:\* owner @example\.com · id …55555555/);
        assert.doesNotMatch(text, /someone@/);
      });

      it('posts for the update that scheduled the cancel only: not a plain update, not a later one while it is pending', async () => {
        const t = fakeDdb({
          registry,
          billing: {
            [FAMILY]: { familyId: FAMILY, stripeSubscriptionId: 'sub_1', status: 'active' },
          },
        });
        let calls = stripeWith(SUB());
        await handler(signed(event('customer.subscription.updated', SUB())), t.ddb);
        assert.equal(slackPosts(calls).length, 0, 'a renewal / payment-method change is quiet');

        const cancelled = SUB({ cancel_at: 1_900_000_000 });
        calls = stripeWith(cancelled);
        await handler(
          signed(event('customer.subscription.updated', cancelled, { cancel_at: null })),
          t.ddb
        );
        const posts = slackPosts(calls);
        assert.equal(posts.length, 1);
        assert.equal(posts[0].path, new URL(LEAVERS_HOOK).pathname, 'a cancel goes to leavers');
        assert.match(
          JSON.parse(posts[0].body).text,
          /^:wave: \*Subscription cancelled, ends 2030-03-17\*/
        );
        assert.equal(decisions('slack_posted')[0].channel, 'leavers');

        calls = stripeWith(cancelled);
        await handler(
          signed(
            event('customer.subscription.updated', cancelled, { default_payment_method: 'pm_0' })
          ),
          t.ddb
        );
        assert.equal(slackPosts(calls).length, 0, 'another update while the cancel is pending');
        await handler(
          signed(event('customer.subscription.updated', cancelled, { cancel_at: 1_890_000_000 })),
          t.ddb
        );
        assert.equal(slackPosts(calls).length, 0, 'a changed end date');
      });

      it('posts the cancel even when a refresh recorded it on the row before the webhook landed', async () => {
        // The parent cancels in the portal; the Plan page's refresh syncs first and writes
        // cancelAt for the same subscription. The row can no longer tell; the event can.
        const t = fakeDdb({
          registry,
          billing: {
            [FAMILY]: {
              familyId: FAMILY,
              stripeCustomerId: 'cus_1',
              stripeSubscriptionId: 'sub_1',
              status: 'active',
              plan: 'full',
              interval: 'year',
              currency: 'usd',
              currentPeriodEnd: '2030-03-17T17:46:40.000Z',
              cancelAt: '2030-03-17T17:46:40.000Z',
            },
          },
        });
        const cancelled = SUB({ cancel_at: 1_900_000_000 });
        const calls = stripeWith(cancelled);
        await handler(
          signed(event('customer.subscription.updated', cancelled, { cancel_at: null })),
          t.ddb
        );
        const posts = slackPosts(calls);
        assert.equal(posts.length, 1);
        assert.equal(posts[0].path, new URL(LEAVERS_HOOK).pathname);
        assert.equal(decisions('slack_posted')[0].kind, 'cancel_scheduled');
        assert.equal(decisions('billing_synced')[0].changed, false, 'the row already had it');
      });

      it('posts on deleted', async () => {
        const t = fakeDdb({ registry });
        const calls = stripeWith(SUB({ status: 'canceled', ended_at: 1_900_000_000 }), {
          expanded: EXPANDED({ status: 'canceled', ended_at: 1_900_000_000 }),
        });
        const r = await handler(
          signed(event('customer.subscription.deleted', SUB({ status: 'canceled' }))),
          t.ddb
        );
        assert.equal(r.statusCode, 200);
        const posts = slackPosts(calls);
        assert.equal(posts.length, 1);
        assert.equal(posts[0].path, new URL(LEAVERS_HOOK).pathname, 'an end goes to leavers');
        assert.match(
          JSON.parse(posts[0].body).text,
          /^:no_entry: \*Subscription ended\*[^]*\*Ended:\* 2030-03-17/
        );
        assert.equal(decisions('slack_posted')[0].kind, 'ended');
        assert.equal(decisions('slack_posted')[0].channel, 'leavers');
      });

      /**
       * A DynamoDB whose first subscription write meets `fresher` already on the row: another
       * source (the claim, the post-claim refresh) read Stripe AFTER this webhook's sync began and
       * wrote first, so this write is refused as `superseded`. The webhook's row read came before.
       */
      const losingTheRace = (seed, fresher) => {
        let raced = false;
        const t = fakeDdb({
          registry,
          billing: seed ? { [FAMILY]: { familyId: FAMILY, ...seed } } : {},
          fail: (cmd) => {
            if (raced || cmd.kind !== 'update') return undefined;
            if (!cmd.input.UpdateExpression.includes('#syncReadAt')) return undefined;
            raced = true;
            t.tables[BILLING][FAMILY] = {
              familyId: FAMILY,
              ...fresher,
              syncReadAt: new Date(Date.now() + 60_000).toISOString(),
            };
            return undefined;
          },
        });
        return t;
      };

      it('posts created even when its write loses the ordering race to the claim; a redelivery posts again', async () => {
        const t = losingTheRace(null, {
          stripeCustomerId: 'cus_1',
          stripeSubscriptionId: 'sub_1',
          status: 'active',
          plan: 'full',
        });
        const calls = stripeWith(SUB());
        const r = await handler(signed(event('customer.subscription.created', SUB())), t.ddb);
        assert.equal(r.statusCode, 200, r.body);
        assert.deepEqual(json(r), { ok: true });
        const d = decisions('webhook_applied')[0];
        assert.equal(d.outcome, 'superseded', 'this write lost the race');
        assert.equal(d.superseded, false, 'but the event is about the current subscription');
        assert.equal(decisions('sync_superseded').length, 1);
        const posts = slackPosts(calls);
        assert.equal(posts.length, 1, 'the new subscriber is announced');
        assert.equal(posts[0].path, new URL(HOOK).pathname, 'to #beanies-joiners');
        assert.equal(decisions('slack_posted')[0].kind, 'created');
        // A duplicate delivery of the same event posts again, exactly as before this build.
        await handler(signed(event('customer.subscription.created', SUB())), t.ddb);
        assert.equal(slackPosts(calls).length, 2);
      });

      it('posts a cancel whose write lost the race to a refresh that landed after the row read', async () => {
        const t = losingTheRace(
          { stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_1', status: 'active' },
          {
            stripeCustomerId: 'cus_1',
            stripeSubscriptionId: 'sub_1',
            status: 'active',
            cancelAt: '2030-03-17T17:46:40.000Z',
          }
        );
        const cancelled = SUB({ cancel_at: 1_900_000_000 });
        const calls = stripeWith(cancelled);
        await handler(
          signed(event('customer.subscription.updated', cancelled, { cancel_at: null })),
          t.ddb
        );
        assert.equal(decisions('webhook_applied')[0].outcome, 'superseded');
        const posts = slackPosts(calls);
        assert.equal(posts.length, 1);
        assert.equal(posts[0].path, new URL(LEAVERS_HOOK).pathname);
        assert.equal(decisions('slack_posted')[0].kind, 'cancel_scheduled');
      });

      it('an event for an OLD subscription posts nothing, whether or not its write won the race', async () => {
        const currentRow = {
          stripeCustomerId: 'cus_1',
          stripeSubscriptionId: 'sub_new',
          status: 'active',
          plan: 'full',
        };
        const account = [
          SUB({ id: 'sub_old', status: 'canceled', created: 1_800_000_000 }),
          SUB({ id: 'sub_new', status: 'active', created: 1_850_000_000 }),
        ];
        for (const lost of [false, true]) {
          logs = [];
          const t = lost
            ? losingTheRace(currentRow, currentRow)
            : fakeDdb({ registry, billing: { [FAMILY]: { familyId: FAMILY, ...currentRow } } });
          const calls = fakeStripe({
            ...subscriptionRoutes(() => account),
            'POST /services/': {},
          });
          for (const type of ['customer.subscription.deleted', 'customer.subscription.created']) {
            const r = await handler(
              signed(event(type, SUB({ id: 'sub_old', status: 'canceled' }))),
              t.ddb
            );
            assert.deepEqual(json(r), { ok: true, superseded: true }, `${type} lost=${lost}`);
          }
          assert.equal(slackPosts(calls).length, 0, `lost=${lost}: no "ended", no "created"`);
          assert.equal(t.tables[BILLING][FAMILY].stripeSubscriptionId, 'sub_new');
          assert.equal(
            decisions('webhook_applied')[0].outcome,
            lost ? 'superseded' : 'written',
            'both write outcomes are covered'
          );
        }
      });

      it('an unset leavers URL skips with channel=leavers and never falls back to joiners', async () => {
        delete process.env.SLACK_LEAVERS_WEBHOOK_URL;
        const t = fakeDdb({ registry });
        const calls = stripeWith(SUB({ status: 'canceled', ended_at: 1_900_000_000 }));
        const r = await handler(
          signed(event('customer.subscription.deleted', SUB({ status: 'canceled' }))),
          t.ddb
        );
        assert.equal(r.statusCode, 200);
        assert.equal(slackPosts(calls).length, 0, 'nothing reaches the joiners hook');
        const skipped = decisions('slack_post_skipped')[0];
        assert.equal(skipped.kind, 'ended');
        assert.equal(skipped.channel, 'leavers');
        assert.equal(skipped.reason, 'no_url');
      });

      it('never fails the webhook when Slack returns 500 or times out', async () => {
        let t = fakeDdb({ registry });
        let calls = stripeWith(SUB(), { slack: { status: 500, body: {} } });
        let r = await handler(signed(event('customer.subscription.created', SUB())), t.ddb);
        assert.equal(r.statusCode, 200, r.body);
        assert.equal(slackPosts(calls).length, 1);
        let failed = decisions('slack_post_failed');
        assert.equal(failed[0].reason, 'http_error');
        assert.equal(failed[0].http_status, 500);
        assert.equal(failed[0].channel, 'joiners');
        assert.ok(warns.some((w) => w.startsWith('[billing] slack_post_failed')));

        t = fakeDdb({ registry });
        let signal;
        calls = stripeWith(SUB(), {
          slack: ({ init }) => {
            signal = init.signal;
            return Object.assign(new Error('The operation was aborted due to timeout'), {
              name: 'TimeoutError',
            });
          },
        });
        r = await handler(signed(event('customer.subscription.created', SUB())), t.ddb);
        assert.equal(r.statusCode, 200, r.body);
        assert.ok(signal instanceof AbortSignal, 'the Slack post carries a timeout signal');
        failed = decisions('slack_post_failed');
        assert.equal(failed[1].reason, 'timeout');
        assert.equal(t.tables[BILLING][FAMILY].status, 'active', 'the row write stands');
      });

      it('still posts, with less detail, when the expanded retrieve fails', async () => {
        const t = fakeDdb({ registry });
        const calls = stripeWith(SUB(), {
          expanded: { status: 400, body: { error: { message: 'bad expand' } } },
        });
        const r = await handler(signed(event('customer.subscription.created', SUB())), t.ddb);
        assert.equal(r.statusCode, 200);
        const { text } = JSON.parse(slackPosts(calls)[0].body);
        assert.match(text, /\*Charged:\* unknown/);
        const d = decisions('slack_detail_failed')[0];
        assert.equal(d.detail, 'subscription');
        assert.equal(d.http_status, 400);
      });

      it('reads SLACK_JOINERS_WEBHOOK_URL at call time: unset skips the post and says so', async () => {
        delete process.env.SLACK_JOINERS_WEBHOOK_URL;
        const t = fakeDdb({ registry });
        const calls = stripeWith(SUB());
        const r = await handler(signed(event('customer.subscription.created', SUB())), t.ddb);
        assert.equal(r.statusCode, 200);
        assert.equal(slackPosts(calls).length, 0);
        assert.equal(
          calls.filter((c) => c.path.startsWith('/v1/subscriptions/')).length,
          1,
          'only the sync retrieve, no expanded one'
        );
        assert.equal(decisions('slack_post_skipped')[0].reason, 'no_url');
        assert.equal(decisions('slack_post_skipped')[0].channel, 'joiners');
      });
    });

    describe('refund and dispute notices (charge.refunded, charge.dispute.created)', () => {
      const LEAVERS_HOOK = 'https://hooks.slack.com/services/T0/B1/leavers';
      beforeEach(() => {
        process.env.SLACK_LEAVERS_WEBHOOK_URL = LEAVERS_HOOK;
      });
      const CHARGE = (over = {}) => ({
        id: 'ch_1',
        object: 'charge',
        customer: 'cus_1',
        amount: 2499,
        amount_refunded: 2499,
        currency: 'usd',
        refunded: true,
        metadata: {},
        ...over,
      });
      const DISPUTE = (over = {}) => ({
        id: 'dp_1',
        object: 'dispute',
        charge: 'ch_1',
        amount: 2499,
        currency: 'usd',
        reason: 'fraudulent',
        metadata: {},
        ...over,
      });
      const registry = { [FAMILY]: { familyId: FAMILY, familyName: 'The Testers' } };
      const billing = { [FAMILY]: { familyId: FAMILY, status: 'active', plan: 'full' } };
      const posts = (calls) => calls.filter((c) => c.path.startsWith('/services/'));

      it('a refund posts ONE notice to leavers naming the family, and changes no row', async () => {
        const t = fakeDdb({ registry, billing: structuredClone(billing) });
        account = [SUB()];
        const calls = stripeAccount({ 'POST /services/': {} });
        const r = await handler(signed(event('charge.refunded', CHARGE())), t.ddb);
        assert.equal(r.statusCode, 200, r.body);
        const sent = posts(calls);
        assert.equal(sent.length, 1);
        assert.equal(sent[0].path, new URL(LEAVERS_HOOK).pathname);
        const { text } = JSON.parse(sent[0].body);
        assert.match(text, /^:money_with_wings: \*Payment refunded\*/);
        assert.match(text, /The Testers · id …55555555/);
        assert.match(text, /\*Refunded:\* USD 24\.99/);
        assert.match(text, /customer `cus_1` · charge `ch_1`/);
        assert.equal(t.updates().length, 0, 'no state change');
        assert.deepEqual(t.tables[BILLING][FAMILY], billing[FAMILY]);
        const n = decisions('webhook_notified')[0];
        assert.equal(n.kind, 'charge.refunded');
        assert.equal(n.reason, 'resolved');
        assert.equal(n.posted, true);
        assert.equal(n.family_id_hash, sha(FAMILY));
      });

      it('a dispute reads its charge for the customer, then the family', async () => {
        const t = fakeDdb({ registry });
        account = [SUB()];
        const calls = stripeAccount({
          'GET /v1/charges/': CHARGE(),
          'POST /services/': {},
        });
        const r = await handler(signed(event('charge.dispute.created', DISPUTE())), t.ddb);
        assert.equal(r.statusCode, 200, r.body);
        assert.equal(calls.filter((c) => c.path === '/v1/charges/ch_1').length, 1);
        const { text } = JSON.parse(posts(calls)[0].body);
        assert.match(text, /^:rotating_light: \*Payment disputed\*/);
        assert.match(text, /reason fraudulent/);
        assert.match(text, /The Testers/);
        assert.equal(decisions('webhook_notified')[0].reason, 'resolved');
        assert.equal(t.updates().length, 0);
      });

      it('an unresolved family still posts, with the Stripe ids', async () => {
        const t = fakeDdb();
        account = [SUB({ metadata: {} })];
        const calls = stripeAccount({ 'POST /services/': {} });
        const r = await handler(signed(event('charge.refunded', CHARGE())), t.ddb);
        assert.equal(r.statusCode, 200);
        const { text } = JSON.parse(posts(calls)[0].body);
        assert.match(text, /\*Family:\* unknown \(no subscription/);
        assert.match(text, /customer `cus_1` · charge `ch_1`/);
        const n = decisions('webhook_notified')[0];
        assert.equal(n.reason, 'family_unresolved');
        assert.equal(n.family_id_hash, null);
      });

      it('a failed family lookup still posts', async () => {
        const t = fakeDdb();
        const calls = fakeStripe({
          'GET /v1/subscriptions$': { status: 503, body: { error: { message: 'down' } } },
          'POST /services/': {},
        });
        const r = await handler(signed(event('charge.refunded', CHARGE())), t.ddb);
        assert.equal(r.statusCode, 200);
        assert.equal(posts(calls).length, 1);
        assert.match(JSON.parse(posts(calls)[0].body).text, /the Stripe lookup failed/);
        assert.equal(decisions('webhook_notified')[0].reason, 'lookup_failed');
        assert.equal(decisions('webhook_notify_lookup_failed')[0].action, 'list_subscriptions');
      });

      it('an unset leavers URL (the sandbox lane) is a logged skip and a 200', async () => {
        delete process.env.SLACK_LEAVERS_WEBHOOK_URL;
        const t = fakeDdb();
        account = [SUB()];
        const calls = stripeAccount({ 'POST /services/': {} });
        const r = await handler(signed(event('charge.refunded', CHARGE())), t.ddb);
        assert.equal(r.statusCode, 200);
        assert.equal(posts(calls).length, 0);
        assert.equal(decisions('slack_post_skipped')[0].kind, 'charge.refunded');
        assert.equal(decisions('webhook_notified')[0].posted, false);
      });

      it('a post that fails answers 500, so Stripe redelivers the notice', async () => {
        const t = fakeDdb();
        account = [SUB()];
        stripeAccount({ 'POST /services/': { status: 500, body: {} } });
        const r = await handler(signed(event('charge.refunded', CHARGE())), t.ddb);
        assert.equal(r.statusCode, 500);
        assert.equal(json(r).code, 'notify_failed');
        assert.equal(decisions('slack_post_failed')[0].kind, 'charge.refunded');
        assert.equal(decisions('webhook_notified').length, 0);
        assert.equal(t.updates().length, 0);
      });
    });
  });

  describe('POST /billing/refresh', () => {
    const TOKEN = 'T'.repeat(43);
    const ROW = (over = {}) => ({
      familyId: FAMILY,
      stripeCustomerId: 'cus_1',
      stripeSubscriptionId: 'sub_1',
      status: 'active',
      plan: 'full',
      planTokenHash: sha(TOKEN),
      ...over,
    });
    const refresh = (body, t, origin) =>
      handler(evt({ path: ROUTES.refresh, headers: keyed, body, origin }), t.ddb);

    it('validates the body', async () => {
      const t = fakeDdb();
      for (const bad of [
        { familyId: 'x' },
        { familyId: FAMILY, planToken: 'short' },
        { familyId: FAMILY, planToken: 42 },
      ]) {
        assert.equal((await refresh(bad, t)).statusCode, 400, JSON.stringify(bad));
      }
      assert.equal(t.calls.length, 0);
    });

    it('no row answers { changed: false, reason: no_row } and writes NOTHING (refresh never mints a row)', async () => {
      const t = fakeDdb();
      const calls = fakeStripe({});
      const r = await refresh({ familyId: FAMILY }, t);
      assert.equal(r.statusCode, 200);
      assert.deepEqual(json(r), { changed: false, reason: 'no_row' });
      assert.equal(t.updates().length, 0);
      assert.equal(t.tables[BILLING][FAMILY], undefined);
      assert.equal(calls.length, 0);
      assert.equal(decisions('refresh_no_row').length, 1);
    });

    it('lands a cancel whose webhook never arrived', async () => {
      const t = fakeDdb({ billing: { [FAMILY]: ROW() } });
      fakeStripe(subscriptionRoutes(() => [SUB({ status: 'canceled' })]));
      const r = await refresh({ familyId: FAMILY }, t);
      assert.equal(r.statusCode, 200, r.body);
      assert.deepEqual(json(r), { changed: true });
      const row = t.tables[BILLING][FAMILY];
      assert.equal(row.status, 'canceled');
      assert.match(row.refreshedAt, /^\d{4}-/);
      assert.equal(decisions('refresh_ok')[0].changed, true);
      assert.equal(decisions('billing_synced')[0].source, 'refresh');
    });

    it('answers { changed: false } when Stripe agrees, and is a no-op for a row with no customer yet', async () => {
      const t = fakeDdb({
        billing: {
          [FAMILY]: ROW({
            currentPeriodEnd: '2030-03-17T17:46:40.000Z',
            interval: 'year',
            currency: 'usd',
          }),
          [OTHER]: { familyId: OTHER, cohort: 'pre_v1' },
        },
      });
      const calls = fakeStripe(subscriptionRoutes(() => [SUB()]));
      assert.deepEqual(json(await refresh({ familyId: FAMILY }, t)), { changed: false });
      const before = calls.length;
      assert.deepEqual(json(await refresh({ familyId: OTHER }, t)), { changed: false });
      assert.equal(calls.length, before, 'no customer: nothing to ask Stripe');
      assert.equal(decisions('billing_synced').at(-1).outcome, 'no_customer');
    });

    it('throttles a second refresh inside 15 seconds (no Stripe call), and allows one after', async () => {
      const t = fakeDdb({ billing: { [FAMILY]: ROW() } });
      const calls = fakeStripe(subscriptionRoutes(() => [SUB()]));
      assert.equal((await refresh({ familyId: FAMILY }, t)).statusCode, 200);
      const stripeCalls = calls.length;
      const second = await refresh({ familyId: FAMILY, planToken: TOKEN }, t);
      assert.equal(second.statusCode, 200);
      assert.deepEqual(json(second), { throttled: true }, 'no tokenOk on a throttled answer');
      assert.equal(calls.length, stripeCalls);
      assert.equal(decisions('refresh_throttled').length, 1);
      t.tables[BILLING][FAMILY].refreshedAt = new Date(Date.now() - 16_000).toISOString();
      assert.equal(json(await refresh({ familyId: FAMILY }, t)).throttled, undefined);
    });

    it('checks a device copy of the plan token (constant-time), and says nothing without one', async () => {
      const t = fakeDdb({ billing: { [FAMILY]: ROW() } });
      fakeStripe(subscriptionRoutes(() => [SUB()]));
      const ok = await refresh({ familyId: FAMILY, planToken: TOKEN }, t);
      assert.equal(json(ok).tokenOk, true);
      t.tables[BILLING][FAMILY].refreshedAt = '2000-01-01T00:00:00.000Z';
      const stale = await refresh({ familyId: FAMILY, planToken: 'S'.repeat(43) }, t);
      assert.equal(json(stale).tokenOk, false);
      assert.equal(decisions('refresh_ok')[1].token_ok, false);
      t.tables[BILLING][FAMILY].refreshedAt = '2000-01-01T00:00:00.000Z';
      assert.equal('tokenOk' in json(await refresh({ familyId: FAMILY }, t)), false);
      assert.ok(!logs.some((l) => l.includes(TOKEN)), 'the token is never logged');
    });

    it('a store error on the throttle write is 500 refresh_failed; a Stripe failure is 502 billing_upstream', async () => {
      const t = fakeDdb({
        billing: { [FAMILY]: ROW() },
        fail: (cmd) =>
          cmd.kind === 'update' && cmd.input.UpdateExpression.includes('#refreshedAt')
            ? new Error('ddb down')
            : undefined,
      });
      const r = await refresh({ familyId: FAMILY }, t);
      assert.equal(r.statusCode, 500);
      assert.equal(json(r).code, 'refresh_failed');
      assert.equal(decisions('refresh_failed')[0].stage, 'throttle');

      const u = fakeDdb({ billing: { [FAMILY]: ROW() } });
      fakeStripe({ 'GET /v1/subscriptions$': { status: 503, body: { error: { message: 'x' } } } });
      const up = await refresh({ familyId: FAMILY }, u);
      assert.equal(up.statusCode, 502);
      assert.equal(json(up).code, 'billing_upstream');
    });

    it('with a device copy, a failed sync still answers the token check (it needs no Stripe)', async () => {
      // Stripe down: the copy is checked, the upstream failure is still logged and alarmed.
      const t = fakeDdb({ billing: { [FAMILY]: ROW() } });
      fakeStripe({ 'GET /v1/subscriptions$': { status: 503, body: { error: { message: 'x' } } } });
      const up = await refresh({ familyId: FAMILY, planToken: TOKEN }, t);
      assert.equal(up.statusCode, 200, up.body);
      assert.deepEqual(json(up), { changed: false, tokenOk: true, syncFailed: true });
      assert.ok(errors.some((e) => e.startsWith(ALARMING_PREFIXES.upstreamError)));
      assert.equal(decisions('billing_upstream_error')[0].action, 'list_subscriptions');
      assert.deepEqual(decisions('refresh_failed')[0], {
        msg: 'refresh_failed',
        family_id_hash: sha(FAMILY),
        stage: 'sync',
        token_ok: true,
      });
      assert.equal(t.tables[BILLING][FAMILY].status, 'active', 'nothing written');

      // A store failure in the sync's write: a stale copy is still reported as stale.
      const s = fakeDdb({
        billing: { [FAMILY]: ROW() },
        fail: (cmd) =>
          cmd.kind === 'update' && cmd.input.UpdateExpression.includes('#syncReadAt')
            ? new Error('ddb down')
            : undefined,
      });
      fakeStripe(subscriptionRoutes(() => [SUB()]));
      const store = await refresh({ familyId: FAMILY, planToken: 'S'.repeat(43) }, s);
      assert.equal(store.statusCode, 200, store.body);
      assert.deepEqual(json(store), { changed: false, tokenOk: false, syncFailed: true });
      assert.equal(decisions('refresh_failed')[1].token_ok, false);
      assert.ok(errors.some((e) => e.startsWith('[billing] refresh_failed stage=sync')));

      // Without a device copy the same store failure is still 500 refresh_failed.
      s.tables[BILLING][FAMILY].refreshedAt = '2000-01-01T00:00:00.000Z';
      const plain = await refresh({ familyId: FAMILY }, s);
      assert.equal(plain.statusCode, 500);
      assert.equal(json(plain).code, 'refresh_failed');
      assert.ok(!logs.some((l) => l.includes(TOKEN)), 'the token is never logged');
    });

    it('echoes the iOS app origin in CORS when it is configured, and serves it (Android is the web origin)', async () => {
      process.env.CORS_ORIGINS = 'https://app.beanies.family,capacitor://app.beanies.family';
      const t = fakeDdb();
      for (const origin of ['capacitor://app.beanies.family', 'https://app.beanies.family']) {
        const r = await refresh({ familyId: FAMILY }, t, origin);
        assert.equal(r.statusCode, 200, `${origin}: refresh is not a purchase route`);
        assert.equal(r.headers['Access-Control-Allow-Origin'], origin);
      }
    });
  });

  describe('a token issued by billing-cohort.mjs --issue-token', () => {
    /** Apply the script's write to the fake table, marshalled as the SDK would send it. */
    const issue = async (t) => {
      const { planToken, planTokenHash } = mintPlanToken();
      const input = issueTokenUpdate(FAMILY, planTokenHash);
      await t.ddb.send(
        new UpdateItemCommand({
          ...input,
          TableName: BILLING,
          Key: marshalRow(input.Key),
          ExpressionAttributeValues: marshalRow(input.ExpressionAttributeValues),
        })
      );
      return planToken;
    };

    it('survives a later claim of the same subscription, and refresh confirms it (tokenOk)', async () => {
      // The claim failed after payment (the subscription landed, the mint did not), ops issued a
      // token, and then the app's saved checkout session retries the claim.
      const t = fakeDdb({
        billing: {
          [FAMILY]: {
            familyId: FAMILY,
            status: 'active',
            stripeCustomerId: 'cus_1',
            stripeSubscriptionId: 'sub_1',
          },
        },
      });
      const planToken = await issue(t);
      const issued = { ...t.tables[BILLING][FAMILY] };
      assert.equal(issued.planTokenHash, sha(planToken));
      assert.equal(issued.claimedSubscriptionId, 'sub_1');
      assert.match(issued.tokenClaimedAt, /^\d{4}-\d{2}-\d{2}T/);

      fakeStripe({
        'GET /v1/checkout/sessions/': {
          id: 'cs_1',
          client_secret: 'cs_1_secret_abc',
          client_reference_id: FAMILY,
          status: 'complete',
          subscription: 'sub_1',
        },
        ...subscriptionRoutes(() => [SUB()]),
      });
      const claim = await handler(
        evt({
          path: ROUTES.claim,
          headers: keyed,
          body: { familyId: FAMILY, sessionId: 'cs_1', clientSecret: 'cs_1_secret_abc' },
        }),
        t.ddb
      );
      assert.deepEqual(json(claim), {}, 'already_claimed');
      assert.equal(t.tables[BILLING][FAMILY].planTokenHash, sha(planToken));
      assert.equal(decisions('claim_ok')[0].detail, 'already_claimed', 'not "not_current"');

      const ok = await handler(
        evt({ path: ROUTES.refresh, headers: keyed, body: { familyId: FAMILY, planToken } }),
        t.ddb
      );
      assert.equal(ok.statusCode, 200, ok.body);
      assert.equal(json(ok).tokenOk, true);
      assert.ok(!logs.some((l) => l.includes(planToken)), 'the token is never logged');
    });

    it('replaces the previous token: refresh answers tokenOk false for the old one', async () => {
      const OLD = 'O'.repeat(43);
      const t = fakeDdb({
        billing: {
          [FAMILY]: {
            familyId: FAMILY,
            status: 'active',
            stripeCustomerId: 'cus_1',
            stripeSubscriptionId: 'sub_1',
            planTokenHash: sha(OLD),
            tokenClaimedAt: '2026-11-07T00:00:00.000Z',
            claimedSubscriptionId: 'sub_1',
          },
        },
      });
      await issue(t);
      fakeStripe(subscriptionRoutes(() => [SUB()]));
      const r = await handler(
        evt({ path: ROUTES.refresh, headers: keyed, body: { familyId: FAMILY, planToken: OLD } }),
        t.ddb
      );
      assert.equal(json(r).tokenOk, false);
    });
  });

  describe('the reconcile task ({ task: "reconcile" })', () => {
    const context = { getRemainingTimeInMillis: () => 110_000 };

    it('runs the sweep before the HTTP method check, and writes the heartbeat', async () => {
      const t = fakeDdb({
        billing: {
          [FAMILY]: { familyId: FAMILY, stripeCustomerId: 'cus_1', status: 'active' },
          [OTHER]: { familyId: OTHER, cohort: 'pre_v1' },
        },
      });
      fakeStripe(subscriptionRoutes(() => [SUB({ status: 'canceled' })]));
      const r = await handler({ task: 'reconcile' }, t.ddb, context);
      assert.equal(r.ok, true);
      assert.equal(r.rows, 1, 'only the row with a customer');
      assert.equal(r.changed, 1);
      assert.equal(t.tables[BILLING][FAMILY].status, 'canceled');
      assert.ok(logs.some((l) => l.startsWith(`${RECONCILE_HEARTBEAT_PREFIX} {`)));
      assert.equal(decisions('reconcile_done').length, 1);
      assert.ok(warns.some((w) => w.startsWith(ALARMING_PREFIXES.reconcileRepaired)));
    });

    it('refuses on mode_mismatch and on an unset table, logging the line, without sweeping', async () => {
      process.env.STRIPE_MODE = 'sandbox';
      process.env.STRIPE_SECRET_KEY = 'sk_live_1';
      let t = fakeDdb();
      assert.deepEqual(await handler({ task: 'reconcile' }, t.ddb, context), {
        ok: false,
        code: 'mode_mismatch',
      });
      assert.ok(errors.some((e) => e.startsWith(ALARMING_PREFIXES.modeMismatch)));
      assert.equal(t.calls.length, 0);
      delete process.env.STRIPE_MODE;
      delete process.env.BILLING_TABLE_NAME;
      t = fakeDdb();
      assert.deepEqual(await handler({ task: 'reconcile' }, t.ddb, context), {
        ok: false,
        code: 'table_unset',
      });
      assert.equal(t.calls.length, 0);
      assert.equal(decisions('reconcile_done').length, 0);
    });

    it('an HTTP request cannot reach it: the body is a string, not the event', async () => {
      const t = fakeDdb({ billing: { [FAMILY]: { familyId: FAMILY, stripeCustomerId: 'cus_1' } } });
      fakeStripe({});
      const r = await handler(
        evt({ path: ROUTES.refresh, headers: keyed, body: { task: 'reconcile' } }),
        t.ddb,
        context
      );
      assert.equal(r.statusCode, 400);
      assert.equal(t.calls.filter((c) => c.kind === 'scan').length, 0);
    });
  });

  describe('pure helpers', () => {
    it('parseLookupKey accepts the four-part vocabulary and nothing else', () => {
      assert.deepEqual(parseLookupKey('list.full.month.usd'), {
        cohort: null,
        plan: 'full',
        interval: 'month',
        currency: 'usd',
      });
      assert.deepEqual(parseLookupKey('first_ten.basic.year.sgd'), {
        cohort: 'first_ten',
        plan: 'basic',
        interval: 'year',
        currency: 'sgd',
      });
      for (const bad of [
        'gold.full.year.usd',
        'list.full.year',
        'list.full.year.usd.x',
        'list.full.week.usd',
        undefined,
        7,
      ])
        assert.equal(parseLookupKey(bad), null, String(bad));
    });
    it('subscriptionAttrs reads current_period_end from the item and tolerates a malformed price', () => {
      const a = subscriptionAttrs(
        SUB({
          customer: { id: 'cus_obj' },
          items: { data: [{ current_period_end: 0, price: { lookup_key: 'nonsense' } }] },
        }),
        new Date('2026-10-01T00:00:00Z')
      );
      assert.equal(a.plan, null);
      assert.equal(a.currentPeriodEnd, '1970-01-01T00:00:00.000Z');
      assert.equal(a.stripeCustomerId, 'cus_obj');
      assert.equal(a.updatedAt, '2026-10-01T00:00:00.000Z');
      assert.equal(subscriptionAttrs({ id: 's', status: 'active' }).currentPeriodEnd, null);
    });
  });
});
