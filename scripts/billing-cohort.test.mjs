import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';
import {
  BILLING_TABLE,
  PLAN_LINK_BASE,
  REGISTRY_TABLE,
  TOKEN_ATTRS,
  cohortUpdate,
  firstTenUpdate,
  isExplicitInstant,
  issueToken,
  issueTokenRefusal,
  issueTokenUpdate,
  parseArgs,
  planTokenLink,
  preV1Update,
  selectPreV1Targets,
  snapshotPreV1Update,
  trialEndsAtUpdate,
} from './billing-cohort.mjs';
import { SUBSCRIBED_STATUSES } from '../infrastructure/lambda/registry/entitlement.mjs';
import { hash as lambdaHash, mintPlanToken } from '../infrastructure/lambda/billing/ddb.mjs';
// The billing Lambda's DynamoDB double EVALUATES conditions and SET expressions (including a SET
// copied from another attribute), so `--issue-token` is exercised against its real expression.
import {
  GetItemCommand,
  UpdateItemCommand,
  fakeDdb,
} from '../infrastructure/lambda/billing/__tests__/fakes.mjs';

const FAMILY_ID = '11111111-2222-4333-8444-555555555555';

/**
 * The attributes the billing Lambda owns (the sync, the claim, refresh). A PutItem, or a SET that
 * names one of these, would erase a subscription or a claimed token. (`--issue-token` writes the
 * claim's three token attributes on purpose; it has its own tests below.)
 */
const FOREIGN_ATTRS = [
  'status',
  'plan',
  'interval',
  'currency',
  'currentPeriodEnd',
  'stripeCustomerId',
  'stripeSubscriptionId',
  'cancelAt',
  'updatedAt',
  'syncReadAt',
  'refreshedAt',
  'planTokenHash',
  'tokenClaimedAt',
  'claimedSubscriptionId',
];

/**
 * The attributes an update WRITES (the left side of each SET clause), not the ones its condition
 * or a copied right-hand side reads.
 */
function writtenAttrs(input) {
  return input.UpdateExpression.replace(/^SET /, '')
    .split(',')
    .map((clause) => input.ExpressionAttributeNames[clause.split('=')[0].trim()]);
}

describe('billing-cohort: write discipline (UpdateItem SET on own attributes only)', () => {
  const builders = {
    snapshot: snapshotPreV1Update(FAMILY_ID),
    preV1: preV1Update(FAMILY_ID),
    firstTen: firstTenUpdate(FAMILY_ID),
    trialEndsAt: trialEndsAtUpdate(FAMILY_ID, '2027-01-01'),
  };

  it.each(Object.entries(builders))('%s is a SET on the billing table by familyId', (_n, input) => {
    expect(input.TableName).toBe(BILLING_TABLE);
    expect(input.Key).toEqual({ familyId: FAMILY_ID });
    expect(input.UpdateExpression).toMatch(/^SET /);
    expect(input.UpdateExpression).not.toMatch(/\b(REMOVE|DELETE|ADD)\b/);
  });

  it.each(Object.entries(builders))('%s never writes another writer’s attribute', (_n, input) => {
    const written = writtenAttrs(input);
    expect(written.length).toBeGreaterThan(0);
    for (const attr of written) expect(FOREIGN_ATTRS).not.toContain(attr);
  });

  it('the snapshot never overwrites an existing cohort (so first_ten is never downgraded)', () => {
    expect(builders.snapshot.ConditionExpression).toBe('attribute_not_exists(#cohort)');
    expect(builders.snapshot.ExpressionAttributeValues[':cohort']).toBe('pre_v1');
  });

  it('--pre-v1 is guarded by default (never downgrades first_ten); --force overwrites', () => {
    expect(builders.preV1.ConditionExpression).toBe('attribute_not_exists(#cohort)');
    expect(preV1Update(FAMILY_ID, { force: true }).ConditionExpression).toBeUndefined();
    expect(preV1Update(FAMILY_ID, { force: true }).ExpressionAttributeValues[':cohort']).toBe(
      'pre_v1'
    );
  });

  it('all cohort writes share one builder', () => {
    expect(builders.snapshot).toEqual(cohortUpdate(FAMILY_ID, 'pre_v1', { condition: true }));
    expect(builders.preV1).toEqual(builders.snapshot);
    expect(builders.firstTen).toEqual(cohortUpdate(FAMILY_ID, 'first_ten', { condition: false }));
  });

  it('first_ten is unconditional (it upgrades pre_v1)', () => {
    expect(builders.firstTen.ConditionExpression).toBeUndefined();
    expect(builders.firstTen.ExpressionAttributeValues[':cohort']).toBe('first_ten');
  });

  it('normalises the trial override to a full ISO string', () => {
    expect(builders.trialEndsAt.ExpressionAttributeValues[':trialEndsAt']).toBe(
      '2027-01-01T00:00:00.000Z'
    );
  });
});

describe('billing-cohort: arguments', () => {
  it('is dry-run unless --apply is given', () => {
    expect(parseArgs(['--snapshot-pre-v1'])).toEqual({ mode: 'snapshot', apply: false });
    expect(parseArgs(['--snapshot-pre-v1', '--apply']).apply).toBe(true);
    expect(parseArgs(['--apply', '--first-ten', FAMILY_ID])).toEqual({
      mode: 'first-ten',
      familyId: FAMILY_ID,
      apply: true,
    });
  });

  it('parses --pre-v1 for one family', () => {
    expect(parseArgs(['--pre-v1', FAMILY_ID])).toEqual({
      mode: 'pre-v1',
      familyId: FAMILY_ID,
      apply: false,
      force: false,
    });
    expect(parseArgs(['--pre-v1', FAMILY_ID, '--force', '--apply'])).toMatchObject({
      apply: true,
      force: true,
    });
    expect(() => parseArgs(['--first-ten', FAMILY_ID, '--force'])).toThrow(/only to --pre-v1/);
    expect(() => parseArgs(['--snapshot-pre-v1', '--force'])).toThrow(/only to --pre-v1/);
    expect(() =>
      parseArgs(['--trial-ends-at', FAMILY_ID, '2027-01-01T00:00:00Z', '--force'])
    ).toThrow(/only to --pre-v1/);
    expect(cohortUpdate(FAMILY_ID, 'pre_v1').ConditionExpression).toBeDefined();
    expect(() => parseArgs(['--pre-v1'])).toThrow(/exactly one familyId/);
    expect(preV1Update(FAMILY_ID).ExpressionAttributeValues).toEqual({ ':cohort': 'pre_v1' });
  });

  it('parses each single-family mode', () => {
    expect(parseArgs(['--trial-ends-at', FAMILY_ID, '2027-01-01T00:00:00Z'])).toMatchObject({
      mode: 'trial-ends-at',
      familyId: FAMILY_ID,
      iso: '2027-01-01T00:00:00Z',
    });
  });

  it('refuses a malformed familyId, a bad date, extra arguments and unknown flags', () => {
    expect(() => parseArgs(['--first-ten', 'nope'])).toThrow(/UUID/);
    expect(() => parseArgs(['--trial-ends-at', FAMILY_ID, 'soon'])).toThrow(/offset is required/);
    expect(() => parseArgs(['--snapshot-pre-v1', FAMILY_ID])).toThrow(/no arguments/);
    expect(() => parseArgs(['--frist-ten', FAMILY_ID])).toThrow(/Unknown flag/);
    expect(() => parseArgs([])).toThrow(/No command/);
  });
});

describe('billing-cohort: --trial-ends-at needs an explicit offset', () => {
  it('accepts Z and +/-HH:MM offsets', () => {
    for (const ok of [
      '2027-01-15T00:00:00Z',
      '2027-01-15T00:00:00.000Z',
      '2027-01-15T09:00:00+08:00',
      '2027-01-15T09:00-05:00',
    ]) {
      expect(isExplicitInstant(ok)).toBe(true);
      expect(parseArgs(['--trial-ends-at', FAMILY_ID, ok]).iso).toBe(ok);
    }
  });

  it('refuses a zone-less date-time (it would parse in the operator’s local zone)', () => {
    for (const bad of ['2027-01-15T09:00:00', '2027-01-15', '2027-01-15T09:00:00+0800']) {
      expect(isExplicitInstant(bad)).toBe(false);
      expect(() => parseArgs(['--trial-ends-at', FAMILY_ID, bad])).toThrow(/offset is required/);
    }
  });

  it('refuses an explicit-offset string that does not parse', () => {
    expect(isExplicitInstant('2027-13-45T99:00:00Z')).toBe(false);
  });
});

describe('billing-cohort: snapshot selection mirrors attribute_not_exists(cohort)', () => {
  const id = (n) => `${n}1111111-2222-4333-8444-555555555555`;
  const registry = [
    { familyId: id(1) }, // no billing row
    { familyId: id(2) }, // billing row without cohort
    { familyId: id(3) }, // cohort: NULL attribute (exists; the condition would refuse it)
    { familyId: id(4) }, // first_ten
    { familyId: id(5), deletedAt: '2026-09-09T00:00:00.000Z' }, // tombstoned
  ];
  const billing = [
    { familyId: id(2), status: 'active' },
    { familyId: id(3), cohort: null },
    { familyId: id(4), cohort: 'first_ten' },
    { familyId: id(5) },
  ];

  it('writes only live families whose billing row is missing or has no cohort attribute', () => {
    const { toWrite, already, live } = selectPreV1Targets(registry, billing);
    expect(live).toHaveLength(4);
    expect(toWrite.map((r) => r.familyId)).toEqual([id(1), id(2)]);
    expect(already.map((a) => [a.reg.familyId, a.cohort])).toEqual([
      [id(3), null],
      [id(4), 'first_ten'],
    ]);
  });

  it('skips never-finished sign-up starts (#125) and lists them, so they get no cohort', () => {
    const started = { familyId: id(6), signupStartedAt: '2026-10-07T00:00:00.000Z' };
    const pod = {
      familyId: id(7),
      signupStartedAt: '2026-10-07T00:00:00.000Z',
      createdAt: '2026-10-07T01:00:00.000Z',
    };
    const { toWrite, live, skippedNeverFinished } = selectPreV1Targets(
      [...registry, started, pod],
      billing
    );
    expect(skippedNeverFinished).toEqual([started]);
    expect(live.map((r) => r.familyId)).not.toContain(id(6));
    expect(toWrite.map((r) => r.familyId)).toEqual([id(1), id(2), id(7)]);
  });
});

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const TOKEN_LINK_RE = new RegExp(
  `^${PLAN_LINK_BASE.replace(/[.]/g, '\\.')}#family=${FAMILY_ID}&token=([A-Za-z0-9_-]{43})$`
);
/** The subscription state the Lambda's sync writes; `--issue-token` must leave all of it alone. */
const SUBSCRIPTION_STATE = [
  'status',
  'plan',
  'interval',
  'currency',
  'currentPeriodEnd',
  'stripeCustomerId',
  'stripeSubscriptionId',
  'cancelAt',
  'updatedAt',
  'syncReadAt',
  'refreshedAt',
];

describe('billing-cohort: --issue-token, the write', () => {
  const input = issueTokenUpdate(FAMILY_ID, 'h'.repeat(64), '2026-12-11T00:00:00.000Z');

  it('is ONE SET of exactly the claim mint attributes, on the billing table by familyId', () => {
    expect(input.TableName).toBe(BILLING_TABLE);
    expect(input.Key).toEqual({ familyId: FAMILY_ID });
    expect(input.UpdateExpression).toMatch(/^SET /);
    expect(input.UpdateExpression).not.toMatch(/\b(REMOVE|DELETE|ADD)\b/);
    expect(writtenAttrs(input).sort()).toEqual([...TOKEN_ATTRS].sort());
    expect(TOKEN_ATTRS).toEqual(['planTokenHash', 'tokenClaimedAt', 'claimedSubscriptionId']);
    for (const attr of SUBSCRIPTION_STATE) expect(writtenAttrs(input)).not.toContain(attr);
  });

  it('stamps the subscription the row holds at write time, and the hash and time it was given', () => {
    expect(input.UpdateExpression).toContain('#claimedSubscriptionId = #stripeSubscriptionId');
    expect(input.ExpressionAttributeValues[':planTokenHash']).toBe('h'.repeat(64));
    expect(input.ExpressionAttributeValues[':tokenClaimedAt']).toBe('2026-12-11T00:00:00.000Z');
  });

  it('is conditional on an existing, subscribed row with a subscription id, and returns ALL_OLD', () => {
    expect(input.ConditionExpression).toMatch(
      /^attribute_exists\(#familyId\) AND attribute_exists\(#stripeSubscriptionId\) AND #status IN \(/
    );
    const admitted = Object.entries(input.ExpressionAttributeValues)
      .filter(([k]) => k.startsWith(':status'))
      .map(([, v]) => v)
      .sort();
    expect(admitted).toEqual([...SUBSCRIBED_STATUSES].sort());
    expect(input.ReturnValuesOnConditionCheckFailure).toBe('ALL_OLD');
  });

  it('names the refusal for each row the condition refuses, and none for a paying row', () => {
    expect(issueTokenRefusal(null)).toMatch(/no billing row/);
    expect(issueTokenRefusal({ status: 'canceled', stripeSubscriptionId: 'sub_1' })).toMatch(
      /not subscribed \(status=canceled\)/
    );
    expect(issueTokenRefusal({ cohort: 'pre_v1' })).toMatch(/not subscribed \(status=\(none\)\)/);
    expect(issueTokenRefusal({ status: 'active' })).toMatch(/no stripeSubscriptionId/);
    for (const status of SUBSCRIBED_STATUSES) {
      expect(issueTokenRefusal({ status, stripeSubscriptionId: 'sub_1' })).toBeNull();
    }
  });

  it('mints exactly as the claim does: the imported mint, 32 bytes as base64url, sha256 hex', () => {
    const { planToken, planTokenHash } = mintPlanToken();
    expect(planToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(planToken, 'base64url')).toHaveLength(32);
    expect(planTokenHash).toBe(sha256(planToken));
    expect(planTokenHash).toBe(lambdaHash(planToken));
    expect(mintPlanToken().planToken).not.toBe(planToken);
  });

  it('builds the one link format the app reads', () => {
    expect(planTokenLink(FAMILY_ID, 'abc_DEF-123')).toBe(
      `https://app.beanies.family/settings/plan#family=${FAMILY_ID}&token=abc_DEF-123`
    );
  });
});

describe('billing-cohort: --issue-token, arguments', () => {
  it('is a dry run unless --apply', () => {
    expect(parseArgs(['--issue-token', FAMILY_ID])).toEqual({
      mode: 'issue-token',
      familyId: FAMILY_ID,
      apply: false,
    });
    expect(parseArgs(['--apply', '--issue-token', FAMILY_ID]).apply).toBe(true);
  });

  it('refuses --force, a bad or missing familyId, extra arguments, and the removed --open-reclaim', () => {
    expect(() => parseArgs(['--issue-token', FAMILY_ID, '--force'])).toThrow(/only to --pre-v1/);
    expect(() => parseArgs(['--issue-token', 'nope'])).toThrow(/UUID/);
    expect(() => parseArgs(['--issue-token'])).toThrow(/exactly one familyId/);
    expect(() => parseArgs(['--issue-token', FAMILY_ID, '--hours', '24'])).toThrow(
      /exactly one familyId/
    );
    expect(() => parseArgs(['--open-reclaim', FAMILY_ID])).toThrow(/Unknown flag/);
  });
});

describe('billing-cohort: --issue-token, end to end against the evaluating DynamoDB double', () => {
  const REG = { familyId: FAMILY_ID, familyName: 'Test family', createdAt: '2026-01-01' };
  const PAYING = {
    familyId: FAMILY_ID,
    status: 'active',
    plan: 'full',
    interval: 'year',
    currency: 'usd',
    cohort: 'pre_v1',
    stripeCustomerId: 'cus_1',
    stripeSubscriptionId: 'sub_2',
    planTokenHash: 'old-hash',
    tokenClaimedAt: '2026-11-07T00:00:00.000Z',
    claimedSubscriptionId: 'sub_1',
  };

  function harness({
    registry = { [FAMILY_ID]: REG },
    billing = { [FAMILY_ID]: PAYING },
    fail,
  } = {}) {
    const t = fakeDdb({
      tables: {
        [REGISTRY_TABLE]: structuredClone(registry),
        [BILLING_TABLE]: structuredClone(billing),
      },
      fail,
    });
    const lines = [];
    const sdk = {
      client: { send: (cmd) => t.ddb.send(cmd) },
      GetItemCommand,
      UpdateItemCommand,
      marshall,
      unmarshall,
    };
    const run = (apply) =>
      issueToken(sdk, { mode: 'issue-token', familyId: FAMILY_ID, apply }, (l) =>
        lines.push(String(l))
      );
    return { t, lines, run, row: () => t.tables[BILLING_TABLE][FAMILY_ID] };
  }

  it('a dry run reads, explains, mints nothing, writes nothing and prints no link', async () => {
    const h = harness();
    await h.run(false);
    expect(h.t.updates()).toHaveLength(0);
    expect(h.row()).toEqual(PAYING);
    const text = h.lines.join('\n');
    expect(text).toMatch(/dry-run/);
    expect(text).toMatch(/no token was minted/);
    expect(text).toMatch(/claimedSubscriptionId sub_1 -> sub_2/);
    expect(text).toMatch(/current plan token stops working/);
    expect(text).not.toContain(PLAN_LINK_BASE);
    expect(text).not.toMatch(/token=/);
  });

  it('--apply writes the three attributes once, leaves the rest of the row, prints the link once', async () => {
    const h = harness();
    await h.run(true);
    expect(h.t.updates()).toHaveLength(1);
    const links = h.lines.filter((l) => l.includes(PLAN_LINK_BASE));
    expect(links).toHaveLength(1);
    const [, token] = links[0].match(TOKEN_LINK_RE);
    expect(h.lines.filter((l) => l.includes(token))).toHaveLength(1);

    const row = h.row();
    expect(row.planTokenHash).toBe(lambdaHash(token));
    expect(row.claimedSubscriptionId).toBe('sub_2');
    expect(Date.parse(row.tokenClaimedAt)).toBeGreaterThan(Date.parse(PAYING.tokenClaimedAt));
    const untouched = { ...row };
    for (const attr of TOKEN_ATTRS) delete untouched[attr];
    const before = { ...PAYING };
    for (const attr of TOKEN_ATTRS) delete before[attr];
    expect(untouched).toEqual(before);

    // AWS only ever sees the hash.
    const sent = JSON.stringify(h.t.updates()[0].input);
    expect(sent).not.toContain(token);
    expect(sent).toContain(lambdaHash(token));

    const note = h.lines[h.lines.indexOf(links[0]) + 1];
    expect(note).toMatch(/REPLACES the family's previous plan token/);
    expect(note).toMatch(/ONLY to the paying owner's email/);
  });

  it('refuses, with no write and no link, a family it must not touch (dry run and --apply alike)', async () => {
    const cases = [
      ['no billing row', { billing: {} }, /REFUSED: .*no billing row/],
      [
        'cancelled',
        { billing: { [FAMILY_ID]: { ...PAYING, status: 'canceled' } } },
        /REFUSED: .*not subscribed \(status=canceled\)/,
      ],
      [
        'no subscription id',
        { billing: { [FAMILY_ID]: { familyId: FAMILY_ID, status: 'active' } } },
        /REFUSED: .*no stripeSubscriptionId/,
      ],
      ['no registry row', { registry: {} }, /No registry row/],
      [
        'tombstoned',
        { registry: { [FAMILY_ID]: { ...REG, deletedAt: '2026-12-01T00:00:00.000Z' } } },
        /tombstoned/,
      ],
    ];
    for (const [name, setup, why] of cases) {
      for (const apply of [false, true]) {
        const h = harness(setup);
        await expect(h.run(apply), `${name} apply=${apply}`).rejects.toThrow(why);
        expect(h.t.updates(), name).toHaveLength(0);
        expect(h.lines.join('\n'), name).not.toContain(PLAN_LINK_BASE);
      }
    }
  });

  it('a row that changes between the read and the write is refused by the condition, and says why', async () => {
    const lapse = (mutate) => (cmd) => {
      if (cmd.kind === 'update') mutate(cmd);
      return undefined;
    };
    const cancelled = harness({
      fail: lapse(() => {
        cancelled.t.tables[BILLING_TABLE][FAMILY_ID].status = 'canceled';
      }),
    });
    await expect(cancelled.run(true)).rejects.toThrow(
      /REFUSED at write time: .*not subscribed \(status=canceled\).*Nothing was written/
    );
    expect(cancelled.row().planTokenHash).toBe('old-hash');
    expect(cancelled.lines.join('\n')).not.toContain(PLAN_LINK_BASE);

    const gone = harness({
      fail: lapse(() => {
        delete gone.t.tables[BILLING_TABLE][FAMILY_ID];
      }),
    });
    await expect(gone.run(true)).rejects.toThrow(/REFUSED at write time: .*no billing row/);
    expect(gone.lines.join('\n')).not.toContain(PLAN_LINK_BASE);
  });
});
