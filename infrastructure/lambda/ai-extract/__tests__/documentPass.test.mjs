/* global process */
/**
 * The document pass (WP3): one bean per statement. `node --test` with an INJECTED client, the
 * `correctionGrant` / `rateLimit` pattern; there is no aws-sdk-client-mock in this repo.
 *
 * The cases that matter most, because getting any of them wrong is silent:
 *   - every failure (no pass, exhausted, expired, store down) falls toward BILLING;
 *   - a spend is ONE conditional write, so two pages cannot both take the last page;
 *   - opening replaces any earlier pass (a re-read inside the hour costs one bean, not one a page);
 *   - a store error logs under the alarmed prefix, and the family id is never logged raw.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import {
  DOC_ID_RE,
  PASS_OPENING_TASKS,
  PASS_SPENDING_TASK,
  PASS_STORE_ERROR_PREFIX,
  PASS_TTL_SECONDS,
  STATEMENT_PAGES,
  openPass,
  parseDoc,
  spendPass,
} from '../documentPass.mjs';
import { hash, passKey } from '../ddb.mjs';
import { ALARMING_PREFIXES } from '../meter.mjs';

const FAMILY = 'fam-pass-01';
const DOC = 'd'.repeat(64);
const NOW = Date.UTC(2026, 11, 11, 9, 0);
const NOW_S = Math.floor(NOW / 1000);
const RATE = 'beanies-ai-rate-test';

class UpdateItemCommand {
  constructor(input) {
    this.input = input;
  }
}

function conditionFailed(item) {
  const err = new Error('The conditional request failed');
  err.name = 'ConditionalCheckFailedException';
  if (item !== undefined) err.Item = item;
  return err;
}

/** Records every command; `reply(cmd)` decides the outcome (default: an empty success). */
function recorder(reply = () => ({})) {
  const sent = [];
  return {
    sent,
    ddb: {
      commands: { UpdateItemCommand },
      send: async (cmd) => {
        sent.push(cmd.input);
        return reply(cmd);
      },
    },
  };
}

/**
 * A pass table that EVALUATES the two expressions `documentPass.mjs` sends, so the lifecycle is
 * proven against the semantics rather than against the strings. Unknown shapes fail the test.
 */
function passTable() {
  const rows = new Map();
  return {
    rows,
    ddb: {
      commands: { UpdateItemCommand },
      send: async ({ input }) => {
        const pk = input.Key.pk.S;
        const v = input.ExpressionAttributeValues;
        if (input.UpdateExpression === 'SET #left = :left, #exp = :ttl') {
          rows.set(pk, { left: Number(v[':left'].N), exp: Number(v[':ttl'].N) });
          return {};
        }
        if (input.UpdateExpression === 'SET #left = #left - :one') {
          const row = rows.get(pk);
          const now = Number(v[':now'].N);
          if (!row || !(row.left > Number(v[':zero'].N)) || !(row.exp > now)) {
            throw conditionFailed(
              row
                ? { left: { N: String(row.left) }, expires_at: { N: String(row.exp) } }
                : undefined
            );
          }
          row.left -= Number(v[':one'].N);
          return { Attributes: { left: { N: String(row.left) } } };
        }
        throw new Error(`unexpected expression: ${input.UpdateExpression}`);
      },
    },
  };
}

const capture = () => {
  const out = { log: [], error: [], warn: [] };
  const original = { log: console.log, error: console.error, warn: console.warn };
  console.log = (...a) => out.log.push(a.map(String).join(' '));
  console.error = (...a) => out.error.push(a.map(String).join(' '));
  console.warn = (...a) => out.warn.push(a.map(String).join(' '));
  out.restore = () => Object.assign(console, original);
  out.json = (msg) => out.log.map((l) => JSON.parse(l)).filter((l) => l.msg === msg);
  return out;
};

let io;
beforeEach(() => {
  process.env.RATE_TABLE = RATE;
  io = capture();
});
afterEach(() => {
  io.restore();
  delete process.env.RATE_TABLE;
});

describe('the constants the client mirrors', () => {
  it('STATEMENT_PAGES is trial 5, basic 12, full 12, and frozen', () => {
    assert.deepEqual({ ...STATEMENT_PAGES }, { trial: 5, basic: 12, full: 12 });
    assert.ok(Object.isFrozen(STATEMENT_PAGES));
  });

  it('only `statement` spends; only `statement` and `share` open', () => {
    assert.equal(PASS_SPENDING_TASK, 'statement');
    assert.deepEqual([...PASS_OPENING_TASKS], ['statement', 'share']);
    assert.ok(Object.isFrozen(PASS_OPENING_TASKS));
  });

  it('a pass lives one hour, the RATE table horizon', () => {
    assert.equal(PASS_TTL_SECONDS, 3600);
  });

  it('the store-error prefix is in ALARMING_PREFIXES, so the ops drift test pins it', () => {
    assert.equal(PASS_STORE_ERROR_PREFIX, '[ai-extract] pass_store_error');
    assert.ok(Object.values(ALARMING_PREFIXES).includes(PASS_STORE_ERROR_PREFIX));
  });
});

describe('parseDoc: the envelope field', () => {
  it('absent (undefined or null) is the ordinary case: no id, no fault', () => {
    assert.deepEqual(parseDoc(undefined), { docId: null, fault: false });
    assert.deepEqual(parseDoc(null), { docId: null, fault: false });
  });

  it('a 64-character lowercase hex id is accepted as is', () => {
    assert.deepEqual(parseDoc({ id: DOC }), { docId: DOC, fault: false });
    const real = hash('a real statement');
    assert.deepEqual(parseDoc({ id: real }), { docId: real, fault: false });
  });

  for (const [label, doc] of [
    ['a string', 'x'],
    ['a number', 7],
    ['an array', [DOC]],
    ['an object with no id', {}],
    ['a numeric id', { id: 5 }],
    ['an upper-case id', { id: 'D'.repeat(64) }],
    ['63 hex characters', { id: 'a'.repeat(63) }],
    ['65 hex characters', { id: 'a'.repeat(65) }],
    ['a non-hex id', { id: 'g'.repeat(64) }],
    ['a padded id', { id: ` ${'a'.repeat(63)}` }],
    ['a huge id', { id: 'a'.repeat(5_000_000) }],
  ]) {
    it(`${label} is a fault, never silently ignored`, () => {
      assert.deepEqual(parseDoc(doc), { docId: null, fault: true });
    });
  }

  it('DOC_ID_RE is anchored', () => {
    assert.ok(!DOC_ID_RE.test(`${DOC}\n`));
    assert.ok(!DOC_ID_RE.test(`x${DOC}`));
  });
});

describe('spendPass', () => {
  it('is ONE conditional UpdateItem on pass#<sha256(family)>#<docId>, every name aliased', async () => {
    const r = recorder(() => ({ Attributes: { left: { N: '3' } } }));
    const out = await spendPass({ familyId: FAMILY, docId: DOC, now: NOW, ddb: r.ddb });

    assert.deepEqual(out, { spent: true, left: 3 });
    assert.equal(r.sent.length, 1);
    const [input] = r.sent;
    assert.equal(input.TableName, RATE);
    assert.deepEqual(input.Key, { pk: { S: `pass#${hash(FAMILY)}#${DOC}` } });
    assert.deepEqual(passKey(FAMILY, DOC), { pk: `pass#${hash(FAMILY)}#${DOC}` });
    assert.equal(input.UpdateExpression, 'SET #left = #left - :one');
    assert.equal(input.ConditionExpression, '#left > :zero AND #exp > :now');
    assert.deepEqual(input.ExpressionAttributeNames, { '#left': 'left', '#exp': 'expires_at' });
    assert.equal(input.ExpressionAttributeValues[':now'].N, String(NOW_S));
    assert.equal(input.ReturnValuesOnConditionCheckFailure, 'ALL_OLD');
    assert.deepEqual(io.json('pass_spent'), [
      { msg: 'pass_spent', family_id_hash: hash(FAMILY), doc: hash(DOC).slice(0, 12), left: 3 },
    ]);
  });

  for (const [reason, item] of [
    ['none', undefined],
    ['exhausted', { left: { N: '0' }, expires_at: { N: String(NOW_S + 600) } }],
    ['expired', { left: { N: '4' }, expires_at: { N: String(NOW_S - 1) } }],
    ['unknown', { left: { N: '4' }, expires_at: { N: String(NOW_S + 600) } }],
  ]) {
    it(`a refused spend names ${reason}, charges (spent: false), and is not an error`, async () => {
      const r = recorder(() => {
        throw conditionFailed(item);
      });
      const out = await spendPass({ familyId: FAMILY, docId: DOC, now: NOW, ddb: r.ddb });
      assert.deepEqual(out, { spent: false, reason });
      assert.deepEqual(
        io.json('pass_refused').map((l) => l.reason),
        [reason]
      );
      assert.equal(io.error.length, 0, 'normal operation, never the alarmed prefix');
    });
  }

  it('a store failure CHARGES the page and logs the alarmed prefix with remediation', async () => {
    const r = recorder(() => {
      throw new Error('AccessDeniedException');
    });
    const out = await spendPass({ familyId: FAMILY, docId: DOC, now: NOW, ddb: r.ddb });
    assert.deepEqual(out, { spent: false, reason: 'store_error' });
    assert.equal(io.error.length, 1);
    assert.ok(io.error[0].startsWith(PASS_STORE_ERROR_PREFIX));
    assert.match(io.error[0], /dynamodb:UpdateItem/);
    assert.match(io.error[0], /CHARGED/);
    assert.ok(![...io.error, ...io.log].join(' ').includes(FAMILY), 'never the raw family id');
  });

  it('an unset table is a silent no-op that charges', async () => {
    delete process.env.RATE_TABLE;
    const r = recorder();
    assert.deepEqual(await spendPass({ familyId: FAMILY, docId: DOC, now: NOW, ddb: r.ddb }), {
      spent: false,
      reason: 'disabled',
    });
    assert.equal(r.sent.length, 0);
    assert.equal(io.log.length + io.error.length + io.warn.length, 0);
  });

  it('no family or an invalid id never reaches DynamoDB', async () => {
    const r = recorder();
    for (const args of [{ docId: DOC }, { familyId: FAMILY }, { familyId: FAMILY, docId: 'x' }]) {
      const out = await spendPass({ ...args, now: NOW, ddb: r.ddb });
      assert.deepEqual(out, { spent: false, reason: 'missing' });
    }
    assert.equal(r.sent.length, 0);
  });
});

describe('openPass', () => {
  it('is an UNCONDITIONAL write of the tier cap with a one-hour TTL', async () => {
    for (const [tier, left] of [
      ['trial', 5],
      ['basic', 12],
      ['full', 12],
    ]) {
      const r = recorder();
      const out = await openPass({ familyId: FAMILY, docId: DOC, tier, now: NOW, ddb: r.ddb });
      assert.deepEqual(out, { opened: true, left }, tier);
      const [input] = r.sent;
      assert.equal(input.ConditionExpression, undefined, 'a fresh pass is always owed');
      assert.equal(input.UpdateExpression, 'SET #left = :left, #exp = :ttl');
      assert.deepEqual(input.ExpressionAttributeNames, { '#left': 'left', '#exp': 'expires_at' });
      assert.equal(input.ExpressionAttributeValues[':left'].N, String(left));
      assert.equal(input.ExpressionAttributeValues[':ttl'].N, String(NOW_S + 3600));
      assert.deepEqual(input.Key, { pk: { S: `pass#${hash(FAMILY)}#${DOC}` } });
    }
    assert.deepEqual(
      io.json('pass_opened').map((l) => [l.tier, l.left]),
      [
        ['trial', 5],
        ['basic', 12],
        ['full', 12],
      ]
    );
  });

  it('an unknown tier opens at the TRIAL cap (the fewest free pages) and says so', async () => {
    for (const tier of [undefined, 'constructor', 'FULL', 7]) {
      const r = recorder();
      const out = await openPass({ familyId: FAMILY, docId: DOC, tier, now: NOW, ddb: r.ddb });
      assert.deepEqual(out, { opened: true, left: STATEMENT_PAGES.trial }, String(tier));
    }
    assert.ok(io.json('pass_opened').every((l) => l.tier === 'unknown' && l.left === 5));
  });

  it('a store failure logs the alarmed prefix and never throws', async () => {
    const r = recorder(() => {
      throw new Error('throttled');
    });
    const out = await openPass({
      familyId: FAMILY,
      docId: DOC,
      tier: 'full',
      now: NOW,
      ddb: r.ddb,
    });
    assert.deepEqual(out, { opened: false });
    assert.equal(io.error.length, 1);
    assert.ok(io.error[0].startsWith(PASS_STORE_ERROR_PREFIX));
    assert.equal(io.json('pass_opened').length, 0);
  });

  it('an unset table, no family or an invalid id writes nothing', async () => {
    const r = recorder();
    await openPass({ docId: DOC, tier: 'full', now: NOW, ddb: r.ddb });
    await openPass({ familyId: FAMILY, docId: 'nope', tier: 'full', now: NOW, ddb: r.ddb });
    delete process.env.RATE_TABLE;
    await openPass({ familyId: FAMILY, docId: DOC, tier: 'full', now: NOW, ddb: r.ddb });
    assert.equal(r.sent.length, 0);
  });
});

describe('the pass lifecycle, against a table that evaluates the expressions', () => {
  it('open (trial), spend to zero, then refused as exhausted', async () => {
    const t = passTable();
    await openPass({ familyId: FAMILY, docId: DOC, tier: 'trial', now: NOW, ddb: t.ddb });
    const spends = [];
    for (let i = 0; i < 6; i++) {
      spends.push(await spendPass({ familyId: FAMILY, docId: DOC, now: NOW, ddb: t.ddb }));
    }
    assert.deepEqual(
      spends.map((s) => s.spent),
      [true, true, true, true, true, false]
    );
    assert.deepEqual(
      spends.slice(0, 5).map((s) => s.left),
      [4, 3, 2, 1, 0]
    );
    assert.equal(spends[5].reason, 'exhausted');
  });

  it('a pass past its hour is refused as expired, even if the reaper has not run', async () => {
    const t = passTable();
    await openPass({ familyId: FAMILY, docId: DOC, tier: 'full', now: NOW, ddb: t.ddb });
    const later = NOW + PASS_TTL_SECONDS * 1000;
    const out = await spendPass({ familyId: FAMILY, docId: DOC, now: later, ddb: t.ddb });
    assert.deepEqual(out, { spent: false, reason: 'expired' });
  });

  it('no pass for this document (or this family) is refused as none, and creates no row', async () => {
    const t = passTable();
    await openPass({ familyId: FAMILY, docId: DOC, tier: 'full', now: NOW, ddb: t.ddb });
    const otherDoc = await spendPass({
      familyId: FAMILY,
      docId: 'e'.repeat(64),
      now: NOW,
      ddb: t.ddb,
    });
    const otherFamily = await spendPass({ familyId: 'fam-x', docId: DOC, now: NOW, ddb: t.ddb });
    assert.deepEqual(otherDoc, { spent: false, reason: 'none' });
    assert.deepEqual(otherFamily, { spent: false, reason: 'none' });
    assert.equal(t.rows.size, 1, 'a refused spend never writes');
  });

  it('re-opening REPLACES the pass: a fresh cap, a fresh hour', async () => {
    const t = passTable();
    await openPass({ familyId: FAMILY, docId: DOC, tier: 'trial', now: NOW, ddb: t.ddb });
    for (let i = 0; i < 5; i++)
      await spendPass({ familyId: FAMILY, docId: DOC, now: NOW, ddb: t.ddb });
    const later = NOW + 30 * 60 * 1000;
    await openPass({ familyId: FAMILY, docId: DOC, tier: 'trial', now: later, ddb: t.ddb });
    const row = t.rows.get(`pass#${hash(FAMILY)}#${DOC}`);
    assert.deepEqual(row, { left: 5, exp: Math.floor(later / 1000) + 3600 });
  });
});
