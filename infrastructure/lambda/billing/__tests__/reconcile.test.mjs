/* global process */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  pickSubscription,
  syncFamilyFromStripe,
  reconcileAll,
  SUBSCRIBED_RANK,
  RECONCILE_RESERVE_MS,
  SCAN_PAGE_CAP,
} from '../reconcile.mjs';
import { SUBSCRIBED_STATUSES, TERMINAL_STATUSES, writeSubscription } from '../subscription.mjs';
import { ALARMING_PREFIXES, RECONCILE_HEARTBEAT_PREFIX } from '../alarms.mjs';
import { BillingUpstreamError } from '../stripeApi.mjs';
import { fakeDdb } from './fakes.mjs';

const BILLING = 'billing-table';
const F1 = '11111111-2222-4333-8444-555555555555';
const F2 = '22222222-2222-4333-8444-555555555555';
const F3 = '33333333-2222-4333-8444-555555555555';
const NOW = Date.parse('2026-12-11T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
/** Long before the sweep's 48-hour window, so pass 2 ignores it unless a test says otherwise. */
const OLD = Math.floor((NOW - 400 * DAY) / 1000);
const RECENT = Math.floor((NOW - 3_600_000) / 1000);
const PERIOD_END = Math.floor((NOW + 300 * DAY) / 1000);

const sub = (id, status, over = {}) => {
  const { familyId = F1, customer = 'cus_1', created = OLD, periodEnd = PERIOD_END } = over;
  return {
    id,
    status,
    customer,
    created,
    metadata: familyId === null ? {} : { familyId },
    cancel_at: null,
    cancel_at_period_end: false,
    items: {
      data: [{ current_period_end: periodEnd, price: { lookup_key: 'list.full.year.usd' } }],
    },
    ...(over.extra ?? {}),
  };
};

/** The row a correct sync of `s` leaves (the fields `subscriptionChanged` compares). */
const rowFor = (familyId, s, over = {}) => ({
  familyId,
  status: s.status,
  plan: 'full',
  interval: 'year',
  currency: 'usd',
  currentPeriodEnd: new Date(s.items.data[0].current_period_end * 1000).toISOString(),
  stripeCustomerId: s.customer,
  stripeSubscriptionId: s.id,
  ...over,
});

/** An injected Stripe over `subs()`, paginated like the real list, counting calls. */
function stripeOver(subs, { listFails, pageSize = 100, onCall } = {}) {
  const calls = { list: [], retrieve: [] };
  return {
    calls,
    stripe: {
      async listSubscriptions(params) {
        calls.list.push(params);
        onCall?.();
        if (listFails?.(params)) throw new BillingUpstreamError('list_subscriptions', 503, 'down');
        const all = subs().filter(
          (s) =>
            (!params.customerId || s.customer === params.customerId) &&
            (params.createdGte === undefined || s.created >= params.createdGte)
        );
        const from = params.startingAfter
          ? all.findIndex((s) => s.id === params.startingAfter) + 1
          : 0;
        const data = all.slice(from, from + pageSize);
        return { object: 'list', data, has_more: from + data.length < all.length };
      },
      async retrieveSubscription(id) {
        calls.retrieve.push(id);
        onCall?.();
        const s = subs().find((x) => x.id === id);
        if (!s)
          throw new BillingUpstreamError('retrieve_subscription', 404, 'No such subscription');
        return s;
      },
    },
  };
}

const originalLog = console.log;
const originalError = console.error;
const originalWarn = console.warn;
let logs;
let errors;
let warns;
const decisions = (msg) =>
  logs
    .filter((l) => l.startsWith('{'))
    .map((l) => JSON.parse(l))
    .filter((l) => l.msg === msg);

beforeEach(() => {
  process.env.BILLING_TABLE_NAME = BILLING;
  logs = [];
  errors = [];
  warns = [];
  console.log = (...a) => logs.push(a.map(String).join(' '));
  console.error = (...a) => errors.push(a.map(String).join(' '));
  console.warn = (...a) => warns.push(a.map(String).join(' '));
});
afterEach(() => {
  console.log = originalLog;
  console.error = originalError;
  console.warn = originalWarn;
  delete process.env.BILLING_TABLE_NAME;
});

describe('pickSubscription (pure)', () => {
  // Tier = rank class: active > trialing > past_due > other non-terminal > terminal.
  const TIER = {
    active: 0,
    trialing: 1,
    past_due: 2,
    unpaid: 3,
    incomplete: 3,
    paused: 3,
    canceled: 4,
    incomplete_expired: 4,
  };
  const statuses = Object.keys(TIER);

  it('ranks every status pair, whatever the order and whichever is newer', () => {
    for (const a of statuses) {
      for (const b of statuses) {
        if (a === b) continue;
        for (const [ca, cb] of [
          [100, 200],
          [200, 100],
        ]) {
          const sa = sub('sub_a', a, { created: ca });
          const sb = sub('sub_b', b, { created: cb });
          const want =
            TIER[a] < TIER[b] ? 'sub_a' : TIER[b] < TIER[a] ? 'sub_b' : ca > cb ? 'sub_a' : 'sub_b';
          for (const list of [
            [sa, sb],
            [sb, sa],
          ]) {
            assert.equal(pickSubscription(list, F1)?.id, want, `${a}@${ca} vs ${b}@${cb}`);
          }
        }
      }
    }
  });

  it('a tie goes to the latest `created`', () => {
    const list = [
      sub('sub_1', 'active', { created: 10 }),
      sub('sub_3', 'active', { created: 30 }),
      sub('sub_2', 'active', { created: 20 }),
    ];
    assert.equal(pickSubscription(list, F1).id, 'sub_3');
  });

  it('counts only this family (case-insensitive id), and answers null when nothing matches', () => {
    const list = [
      sub('sub_other', 'active', { familyId: F2 }),
      sub('sub_none', 'active', { familyId: null }),
      null,
      { status: 'active', metadata: { familyId: F1 } },
      sub('sub_mine', 'canceled'),
    ];
    assert.equal(pickSubscription(list, F1).id, 'sub_mine', 'a foreign active never wins');
    assert.equal(pickSubscription(list, F1.toUpperCase()).id, 'sub_mine');
    assert.equal(pickSubscription(list, F3), null);
    assert.equal(pickSubscription([], F1), null);
    assert.equal(pickSubscription(undefined, F1), null);
  });

  it('its preference order is exactly SUBSCRIBED_STATUSES, and nothing terminal is in it', () => {
    assert.deepEqual([...SUBSCRIBED_RANK].sort(), [...SUBSCRIBED_STATUSES].sort());
    for (const s of TERMINAL_STATUSES) assert.equal(SUBSCRIBED_STATUSES.has(s), false);
  });
});

describe('syncFamilyFromStripe', () => {
  const deps = (t, s, now = () => NOW) => ({ ddb: t.ddb, stripe: s.stripe, now });

  it('no customer and no hint is a logged no-op: no Stripe call, no write', async () => {
    const t = fakeDdb({ tables: { [BILLING]: { [F1]: { familyId: F1, cohort: 'pre_v1' } } } });
    const s = stripeOver(() => []);
    const r = await syncFamilyFromStripe(F1, { source: 'refresh' }, deps(t, s));
    assert.equal(r.outcome, 'no_customer');
    assert.equal(r.changed, false);
    assert.equal(s.calls.list.length + s.calls.retrieve.length, 0);
    assert.equal(t.updates().length, 0);
    assert.deepEqual(
      decisions('billing_synced').map((l) => [l.source, l.outcome, l.changed]),
      [['refresh', 'no_customer', false]]
    );
  });

  it('a hint alone (no row) supplies the customer: retrieve, list, write', async () => {
    const t = fakeDdb();
    const active = sub('sub_1', 'active');
    const s = stripeOver(() => [sub('sub_0', 'canceled'), active]);
    const r = await syncFamilyFromStripe(
      F1,
      { hintSubscriptionId: 'sub_1', source: 'webhook' },
      deps(t, s)
    );
    assert.equal(r.outcome, 'written');
    assert.equal(r.changed, true);
    assert.equal(r.picked.id, 'sub_1');
    assert.deepEqual(s.calls.retrieve, ['sub_1']);
    assert.equal(s.calls.list[0].customerId, 'cus_1');
    const row = t.tables[BILLING][F1];
    assert.equal(row.status, 'active');
    assert.equal(row.stripeCustomerId, 'cus_1');
    assert.equal(row.syncReadAt, new Date(NOW).toISOString());
  });

  it('reports changed only when the plan state moved', async () => {
    const active = sub('sub_1', 'active');
    const t = fakeDdb({ tables: { [BILLING]: { [F1]: rowFor(F1, active) } } });
    const s = stripeOver(() => [active]);
    const same = await syncFamilyFromStripe(F1, { source: 'reconcile' }, deps(t, s));
    assert.equal(
      same.outcome,
      'written',
      'an unchanged state is still written (it renews the stamp)'
    );
    assert.equal(same.changed, false);
    const s2 = stripeOver(() => [sub('sub_1', 'past_due')]);
    const moved = await syncFamilyFromStripe(
      F1,
      { source: 'reconcile' },
      deps(t, s2, () => NOW + 1)
    );
    assert.equal(moved.changed, true);
    assert.equal(moved.previous.status, 'active');
    assert.equal(t.tables[BILLING][F1].status, 'past_due');
  });

  it('no matching subscription writes NOTHING; on a subscribed row it alarms (an empty list is never "cancelled")', async () => {
    const paying = rowFor(F1, sub('sub_1', 'active'), { planTokenHash: 'h' });
    for (const listed of [[], [sub('sub_x', 'active', { familyId: F2 })]]) {
      errors = [];
      logs = [];
      const t = fakeDdb({ tables: { [BILLING]: { [F1]: { ...paying } } } });
      const r = await syncFamilyFromStripe(
        F1,
        { source: 'reconcile' },
        deps(
          t,
          stripeOver(() => listed)
        )
      );
      assert.equal(r.outcome, 'no_match');
      assert.equal(t.updates().length, 0, 'nothing written');
      assert.deepEqual(t.tables[BILLING][F1], paying);
      assert.equal(errors.filter((e) => e.startsWith(ALARMING_PREFIXES.syncNoMatch)).length, 1);
      assert.equal(decisions('sync_no_match')[0].row_status, 'active');
    }
    // A row that is not subscribed logs the decision but does not alarm.
    errors = [];
    logs = [];
    const lapsed = fakeDdb({
      tables: { [BILLING]: { [F1]: { ...paying, status: 'canceled' } } },
    });
    await syncFamilyFromStripe(
      F1,
      { source: 'reconcile' },
      deps(
        lapsed,
        stripeOver(() => [])
      )
    );
    assert.equal(decisions('sync_no_match').length, 1);
    assert.equal(errors.filter((e) => e.startsWith(ALARMING_PREFIXES.syncNoMatch)).length, 0);
  });

  it('the syncReadAt condition refuses a read older than the one on the row', async () => {
    const t = fakeDdb({
      tables: {
        [BILLING]: {
          [F1]: {
            ...rowFor(F1, sub('sub_1', 'active')),
            syncReadAt: new Date(NOW + 60_000).toISOString(),
          },
        },
      },
    });
    const r = await syncFamilyFromStripe(
      F1,
      { source: 'webhook' },
      deps(
        t,
        stripeOver(() => [sub('sub_1', 'canceled')])
      )
    );
    assert.equal(r.outcome, 'superseded');
    assert.equal(r.changed, false);
    assert.equal(t.tables[BILLING][F1].status, 'active', 'the fresher state stands');
    assert.equal(decisions('sync_superseded')[0].source, 'webhook');
    assert.equal(errors.length, 0, 'superseded is not an error');
  });

  it('two interleaved writers: the one that READ first cannot write last (claim included)', async () => {
    const t = fakeDdb();
    const opts = (readAt, source) => ({ readAt, source, ddb: t.ddb });
    const t1 = new Date(NOW).toISOString();
    const t2 = new Date(NOW + 5).toISOString();
    // The later read lands first...
    const b = await writeSubscription(F1, sub('sub_1', 'canceled'), opts(t2, 'reconcile'));
    assert.equal(b.outcome, 'written');
    // ...and the earlier read (a claim's retrieve) arrives late: refused.
    const a = await writeSubscription(F1, sub('sub_1', 'active'), opts(t1, 'claim'));
    assert.equal(a.outcome, 'superseded');
    assert.equal(t.tables[BILLING][F1].status, 'canceled');
    // An equal instant is not ordered, so it is allowed.
    const c = await writeSubscription(F1, sub('sub_1', 'past_due'), opts(t2, 'refresh'));
    assert.equal(c.outcome, 'written');
    await assert.rejects(
      () => writeSubscription(F1, sub('sub_1', 'active'), { ddb: t.ddb }),
      TypeError
    );
  });

  it('retrieves the picked subscription when the listed copy lacks its item fields', async () => {
    const full = sub('sub_1', 'active');
    const bare = { ...full, items: { object: 'list', data: [] } };
    let listing = true;
    const t = fakeDdb({
      tables: { [BILLING]: { [F1]: { familyId: F1, stripeCustomerId: 'cus_1' } } },
    });
    const s = stripeOver(() => [listing ? bare : full]);
    const listSubscriptions = s.stripe.listSubscriptions;
    s.stripe.listSubscriptions = async (p) => {
      const out = await listSubscriptions(p);
      listing = false;
      return out;
    };
    const r = await syncFamilyFromStripe(F1, { source: 'refresh' }, deps(t, s));
    assert.equal(r.outcome, 'written');
    assert.deepEqual(s.calls.retrieve, ['sub_1']);
    assert.equal(decisions('sync_retrieved')[0].reason, 'list_incomplete');
    assert.equal(t.tables[BILLING][F1].plan, 'full');
    assert.equal(t.tables[BILLING][F1].currentPeriodEnd, new Date(PERIOD_END * 1000).toISOString());
  });

  it('follows the list across pages', async () => {
    const many = Array.from({ length: 150 }, (_, i) =>
      sub(`sub_${String(i).padStart(3, '0')}`, 'canceled', { created: OLD + i })
    );
    many[140] = sub('sub_140', 'active', { created: OLD });
    const t = fakeDdb({
      tables: { [BILLING]: { [F1]: { familyId: F1, stripeCustomerId: 'cus_1' } } },
    });
    const s = stripeOver(() => many);
    const r = await syncFamilyFromStripe(F1, { source: 'reconcile' }, deps(t, s));
    assert.equal(s.calls.list.length, 2);
    assert.equal(s.calls.list[1].startingAfter, 'sub_099');
    assert.equal(r.picked.id, 'sub_140');
  });

  it('a Stripe failure propagates to the caller (the webhook answers 500, the sweep moves on)', async () => {
    const t = fakeDdb({
      tables: { [BILLING]: { [F1]: { familyId: F1, stripeCustomerId: 'cus_1' } } },
    });
    const s = stripeOver(() => [], { listFails: () => true });
    await assert.rejects(
      () => syncFamilyFromStripe(F1, { source: 'webhook' }, deps(t, s)),
      BillingUpstreamError
    );
    assert.equal(t.updates().length, 0);
  });
});

describe('reconcileAll', () => {
  const heartbeat = () => logs.filter((l) => l.startsWith(`${RECONCILE_HEARTBEAT_PREFIX} {`));

  it('isolates rows: one failure never stops the rest, and the summary counts are right', async () => {
    const a = sub('sub_1', 'active', { customer: 'cus_1' });
    const b = sub('sub_2', 'active', { customer: 'cus_2', familyId: F2 });
    const c = sub('sub_3', 'canceled', { customer: 'cus_3', familyId: F3 });
    const t = fakeDdb({
      tables: {
        [BILLING]: {
          [F1]: rowFor(F1, a),
          [F2]: rowFor(F2, b),
          [F3]: rowFor(F3, c, { status: 'active' }), // Stripe says cancelled: a lost webhook
        },
      },
    });
    const s = stripeOver(() => [a, b, c], { listFails: (p) => p.customerId === 'cus_2' });
    const r = await reconcileAll({ ddb: t.ddb, stripe: s.stripe, now: () => NOW });
    assert.equal(r.ok, true);
    assert.equal(r.rows, 2);
    assert.equal(r.changed, 1);
    assert.equal(r.failed, 1);
    assert.equal(
      t.tables[BILLING][F3].status,
      'canceled',
      'the row after the failure still synced'
    );
    const failedLine = errors.find((e) => e.startsWith(ALARMING_PREFIXES.reconcileFailed));
    assert.match(failedLine, new RegExp(`stage=row familyHash=${sha(F2)}`));
    assert.ok(
      errors.some((e) => e.startsWith(ALARMING_PREFIXES.upstreamError)),
      'a Stripe failure also writes billing_upstream_error'
    );
    const repaired = warns.filter((w) => w.startsWith(ALARMING_PREFIXES.reconcileRepaired));
    assert.equal(repaired.length, 1);
    assert.match(repaired[0], /from=active to=canceled/);
    assert.deepEqual(decisions('reconcile_repaired')[0], {
      msg: 'reconcile_repaired',
      family_id_hash: sha(F3),
      from_status: 'active',
      to_status: 'canceled',
      subscription_switched: false,
    });
    const done = decisions('reconcile_done');
    assert.equal(done.length, 1);
    assert.equal(done[0].rows, 2);
    assert.equal(done[0].failed, 1);
    assert.equal(typeof done[0].ms, 'number');
    assert.equal(heartbeat().length, 1);
  });

  it('skips rows without a customer, and follows the scan across pages', async () => {
    const a = sub('sub_1', 'active', { customer: 'cus_1' });
    const b = sub('sub_2', 'active', { customer: 'cus_2', familyId: F2 });
    const t = fakeDdb({
      scanPageSize: 1,
      tables: {
        [BILLING]: {
          [F1]: rowFor(F1, a),
          [F3]: { familyId: F3, cohort: 'pre_v1' },
          [F2]: rowFor(F2, b),
        },
      },
    });
    const s = stripeOver(() => [a, b]);
    const r = await reconcileAll({ ddb: t.ddb, stripe: s.stripe, now: () => NOW });
    assert.equal(r.rows, 2);
    assert.equal(t.calls.filter((c) => c.kind === 'scan').length, 3);
    assert.equal(r.truncated, false);
  });

  it('a failed Scan logs reconcile_failed stage=scan and writes NO heartbeat', async () => {
    const t = fakeDdb({
      fail: (cmd) => (cmd.kind === 'scan' ? new Error('AccessDenied: dynamodb:Scan') : undefined),
    });
    const r = await reconcileAll({
      ddb: t.ddb,
      stripe: stripeOver(() => []).stripe,
      now: () => NOW,
    });
    assert.equal(r.ok, false);
    assert.equal(r.stage, 'scan');
    assert.ok(errors.some((e) => e.startsWith(`${ALARMING_PREFIXES.reconcileFailed} stage=scan`)));
    assert.equal(decisions('reconcile_done').length, 0);
    assert.equal(heartbeat().length, 0);
  });

  it('a scan that hits its page cap is truncated (alarmed) and the sweep still completes', async () => {
    const rows = {};
    for (let i = 0; i <= SCAN_PAGE_CAP; i++) {
      const id = `${String(i).padStart(8, '0')}-2222-4333-8444-555555555555`;
      rows[id] = { familyId: id, cohort: 'pre_v1' };
    }
    const t = fakeDdb({ scanPageSize: 1, tables: { [BILLING]: rows } });
    const r = await reconcileAll({
      ddb: t.ddb,
      stripe: stripeOver(() => []).stripe,
      now: () => NOW,
    });
    assert.equal(r.truncated, true);
    assert.ok(
      errors.some((e) => e.startsWith(`${ALARMING_PREFIXES.reconcileTruncated} stage=scan`))
    );
    assert.equal(heartbeat().length, 1);
  });

  it('stops for time with RECONCILE_RESERVE_MS in hand, says how far it got, and still writes the heartbeat', async () => {
    let clock = NOW;
    const subs = [F1, F2, F3].map((f, i) =>
      sub(`sub_${i}`, 'active', { familyId: f, customer: `cus_${i}` })
    );
    const t = fakeDdb({
      tables: {
        [BILLING]: Object.fromEntries(
          subs.map((s) => [s.metadata.familyId, rowFor(s.metadata.familyId, s)])
        ),
      },
    });
    // Every Stripe call takes 6 s of the budget.
    const s = stripeOver(() => subs, { onCall: () => (clock += 6_000) });
    const r = await reconcileAll({
      ddb: t.ddb,
      stripe: s.stripe,
      now: () => clock,
      deadlineAt: NOW + RECONCILE_RESERVE_MS + 10_000,
    });
    assert.equal(r.rows, 2);
    assert.equal(r.truncated, true);
    const line = errors.find((e) => e.startsWith(ALARMING_PREFIXES.reconcileTruncated));
    assert.match(line, /stage=rows reason=deadline done=2 remaining=1/);
    assert.equal(
      s.calls.list.filter((p) => p.createdGte !== undefined).length,
      0,
      'pass 2 skipped'
    );
    assert.equal(decisions('reconcile_done')[0].truncated, true);
    assert.equal(heartbeat().length, 1);
  });

  it('reports a subscribed row that is still past its period end after the sync (billing_row_stale)', async () => {
    const stale = sub('sub_1', 'active', { periodEnd: Math.floor((NOW - 5 * DAY) / 1000) });
    const fresh = sub('sub_2', 'active', {
      familyId: F2,
      customer: 'cus_2',
      periodEnd: Math.floor((NOW - 2 * DAY) / 1000),
    });
    const ended = sub('sub_3', 'canceled', {
      familyId: F3,
      customer: 'cus_3',
      periodEnd: Math.floor((NOW - 30 * DAY) / 1000),
    });
    const t = fakeDdb({
      tables: {
        [BILLING]: { [F1]: rowFor(F1, stale), [F2]: rowFor(F2, fresh), [F3]: rowFor(F3, ended) },
      },
    });
    const r = await reconcileAll({
      ddb: t.ddb,
      stripe: stripeOver(() => [stale, fresh, ended]).stripe,
      now: () => NOW,
    });
    assert.equal(r.stale, 1);
    const lines = errors.filter((e) => e.startsWith(ALARMING_PREFIXES.billingRowStale));
    assert.equal(lines.length, 1);
    assert.match(lines[0], new RegExp(`familyHash=${sha(F1)} status=active days_past=5`));
    assert.equal(decisions('billing_row_stale')[0].family_id_hash, sha(F1));
  });

  it('a subscribed row Stripe no longer lists stays as it is, and is reported stale once its period is long gone', async () => {
    const row = rowFor(F1, sub('sub_1', 'active'), {
      currentPeriodEnd: new Date(NOW - 10 * DAY).toISOString(),
    });
    const t = fakeDdb({ tables: { [BILLING]: { [F1]: { ...row } } } });
    const r = await reconcileAll({
      ddb: t.ddb,
      stripe: stripeOver(() => []).stripe,
      now: () => NOW,
    });
    assert.equal(r.changed, 0);
    assert.deepEqual(t.tables[BILLING][F1], row);
    assert.ok(errors.some((e) => e.startsWith(ALARMING_PREFIXES.syncNoMatch)));
    assert.equal(decisions('billing_row_stale')[0].outcome, 'no_match');
  });

  it('pass 2 repairs a first purchase whose webhook and claim were both lost, and skips what is already covered', async () => {
    const covered = sub('sub_1', 'active', { created: RECENT }); // F1, synced by pass 1
    const lost = sub('sub_2', 'active', { familyId: F2, customer: 'cus_2', created: RECENT });
    const current = sub('sub_3', 'active', { familyId: F3, customer: 'cus_3', created: RECENT });
    const foreign = sub('sub_4', 'active', { familyId: null, customer: 'cus_4', created: RECENT });
    const t = fakeDdb({
      tables: {
        [BILLING]: {
          [F1]: rowFor(F1, covered),
          // F3's row already names its subscription but has no customer, so pass 1 skipped it.
          [F3]: { familyId: F3, stripeSubscriptionId: 'sub_3' },
        },
      },
    });
    const s = stripeOver(() => [covered, lost, current, foreign]);
    const r = await reconcileAll({ ddb: t.ddb, stripe: s.stripe, now: () => NOW });
    assert.equal(r.recent, 4);
    assert.equal(r.rows, 2, 'F1 in pass 1, F2 in pass 2');
    assert.equal(r.changed, 1);
    assert.equal(t.tables[BILLING][F2].status, 'active', 'the lost purchase is now on the table');
    assert.equal(t.tables[BILLING][F2].stripeCustomerId, 'cus_2');
    assert.deepEqual(
      s.calls.list.filter((p) => p.customerId).map((p) => p.customerId),
      ['cus_1', 'cus_2'],
      'covered, current and foreign subscriptions cost no further Stripe call'
    );
    assert.equal(
      s.calls.list.find((p) => p.createdGte !== undefined).createdGte,
      Math.floor((NOW - 48 * 3_600_000) / 1000)
    );
  });

  it('a failed recent listing is reported, and the sweep still writes the heartbeat', async () => {
    const a = sub('sub_1', 'active');
    const t = fakeDdb({ tables: { [BILLING]: { [F1]: rowFor(F1, a) } } });
    const s = stripeOver(() => [a], { listFails: (p) => p.createdGte !== undefined });
    const r = await reconcileAll({ ddb: t.ddb, stripe: s.stripe, now: () => NOW });
    assert.equal(r.ok, true);
    assert.equal(r.rows, 1);
    assert.equal(r.failed, 1);
    assert.ok(
      errors.some((e) => e.startsWith(`${ALARMING_PREFIXES.reconcileFailed} stage=recent_list`))
    );
    assert.equal(heartbeat().length, 1);
  });

  it('a store failure on one row is counted, never thrown', async () => {
    const a = sub('sub_1', 'active');
    const b = sub('sub_2', 'active', { familyId: F2, customer: 'cus_2' });
    const t = fakeDdb({
      tables: { [BILLING]: { [F1]: rowFor(F1, a), [F2]: rowFor(F2, b) } },
      fail: (cmd) =>
        cmd.kind === 'get' && cmd.input.Key.familyId.S === F1 ? new Error('throttled') : undefined,
    });
    const r = await reconcileAll({
      ddb: t.ddb,
      stripe: stripeOver(() => [a, b]).stripe,
      now: () => NOW,
    });
    assert.equal(r.failed, 1);
    assert.equal(r.rows, 1);
    assert.equal(decisions('reconcile_failed')[0].action, 'ddb');
  });
});
