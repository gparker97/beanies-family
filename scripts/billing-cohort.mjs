#!/usr/bin/env node
/**
 * Admin writes to the billing table (#95): cohorts, trial overrides, and a new plan token for a
 * paying family that lost its own.
 *
 * The billing row has three writers with DISJOINT attributes: the billing Lambda's Stripe sync
 * (subscription fields), its claim (token hash, claim time, claimed subscription) and this script
 * (`cohort`, `trialEndsAt`). Every write here is an UpdateItem, never a PutItem: a PutItem would
 * erase the subscription the sync wrote, and the next registry GET would compute a paying family
 * as trial or read-only. See docs/plans/2026-09-30-pricing-entitlement-read-only.md.
 *
 * ONE DELIBERATE EXCEPTION: `--issue-token` writes the claim's three token attributes, minted by
 * the claim's own `mintPlanToken` (imported from the Lambda, not restated), so the row it leaves is
 * indistinguishable from a claimed one. It replaces the public reclaim route removed on
 * 2026-12-11 (anyone who knew a family id could win its window).
 *
 * Run modes (dry-run by default: prints every row it would touch and writes nothing):
 *   node scripts/billing-cohort.mjs --snapshot-pre-v1 [--apply]
 *       Scan the prod registry; for every live (non-tombstoned) family, set cohort = pre_v1 on
 *       its billing row WHERE NO COHORT IS SET YET. Idempotent, and never downgrades first_ten.
 *       Run once, at launch, per the pricing runbook.
 *   node scripts/billing-cohort.mjs --pre-v1 <familyId> [--apply] [--force]
 *       Set cohort = pre_v1 (the 50%-for-life coupon) on ONE family, only where it has no cohort
 *       (never downgrades first_ten). --force overwrites an existing cohort on purpose.
 *   node scripts/billing-cohort.mjs --first-ten <familyId> [--apply]
 *       Set cohort = first_ten ($1/mo, $12/yr Prices). Overwrites pre_v1 on purpose.
 *   node scripts/billing-cohort.mjs --trial-ends-at <familyId> <iso> [--apply]
 *       Pin this family's trial end (the prod soak lever on greg's test family, and the only
 *       support lever for extending a trial). Counts before launch too: an override runs this
 *       family's trial clock even while V1_LAUNCH_AT is unset. The ISO instant must carry an
 *       explicit offset (`Z` or `+08:00`); a zone-less time would be read in the operator's
 *       local zone and write the wrong instant to prod.
 *   node scripts/billing-cohort.mjs --issue-token <familyId> [--apply]
 *       Mint a NEW plan token for a SUBSCRIBED family whose token was lost from its family file,
 *       write its hash (one conditional UpdateItem), and print ONE link carrying it:
 *       https://app.beanies.family/settings/plan#family=<familyId>&token=<token>
 *       The family's previous token stops working. Send the link only to the paying owner's
 *       email (the Stripe customer's address); the app confirms it with POST /billing/refresh and
 *       saves it into the family file. The token is printed to stdout once and written nowhere
 *       else (no log file, CloudWatch or Slack; AWS sees only its hash). Without --apply it is a
 *       dry run: it prints what would change, mints nothing and prints no token. Refuses a family
 *       with no billing row, or not subscribed, on the read and again by the write's condition.
 *
 * Requires AWS creds in env (same profile as terraform apply: `source ~/.beanies-tf.env`).
 *
 * Tables (hardcoded,; change if names differ):
 *   registry: beanies-family-registry-prod
 *   billing:  beanies-family-billing-prod   (must exist: apply modules/billing first)
 */

import { pathToFileURL } from 'node:url';
// The one parse rule for billing-row dates: whatever the registry's `computeEntitlement` accepts
// as `trialEndsAt` is what this script may write. (The script runs from the repo checkout.)
import {
  SUBSCRIBED_STATUSES,
  isNeverFinishedRow,
  isValidInstant,
} from '../infrastructure/lambda/registry/entitlement.mjs';
// The claim's own mint (32 random bytes, base64url, sha256 hex): imported so the two cannot drift.
import { mintPlanToken } from '../infrastructure/lambda/billing/ddb.mjs';

export const REGISTRY_TABLE = 'beanies-family-registry-prod';
export const BILLING_TABLE = 'beanies-family-billing-prod';
const REGION = 'ap-southeast-1';

export const COHORTS = Object.freeze({ preV1: 'pre_v1', firstTen: 'first_ten' });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * An explicit zone at the end of a date-time: `Z` or `+HH:MM` / `-HH:MM`. Required because
 * `Date.parse('2027-01-15T09:00:00')` is LOCAL time, so the same command would write different
 * instants from Singapore and from London.
 */
const EXPLICIT_OFFSET_RE = /T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/i;

/** True for an ISO instant the registry can parse AND that names its own offset. */
export function isExplicitInstant(value) {
  return typeof value === 'string' && EXPLICIT_OFFSET_RE.test(value) && isValidInstant(value);
}

// ── Update builders (pure; the write discipline lives here and is unit-tested) ──────────────
//
// Each returns the UpdateItem input minus the SDK marshalling, so the test can assert that the
// expression names this script's attributes and nothing else.

/**
 * The one cohort write. `condition: true` adds `attribute_not_exists(#cohort)` so an existing
 * cohort is never overwritten; `false` overwrites on purpose.
 */
export function cohortUpdate(familyId, cohort, { condition } = { condition: true }) {
  return {
    TableName: BILLING_TABLE,
    Key: { familyId },
    UpdateExpression: 'SET #cohort = :cohort',
    ...(condition ? { ConditionExpression: 'attribute_not_exists(#cohort)' } : {}),
    ExpressionAttributeNames: { '#cohort': 'cohort' },
    ExpressionAttributeValues: { ':cohort': cohort },
  };
}

/** cohort = pre_v1, only where no cohort exists: the snapshot never downgrades first_ten. */
export function snapshotPreV1Update(familyId) {
  return cohortUpdate(familyId, COHORTS.preV1, { condition: true });
}

/** cohort = pre_v1 on one named family. Guarded (never overwrites a cohort) unless `force`. */
export function preV1Update(familyId, { force = false } = {}) {
  return cohortUpdate(familyId, COHORTS.preV1, { condition: !force });
}

/** cohort = first_ten, unconditionally (upgrading a pre_v1 family is the point). */
export function firstTenUpdate(familyId) {
  return cohortUpdate(familyId, COHORTS.firstTen, { condition: false });
}

/** trialEndsAt = the override, normalised to a full ISO string (what entitlement.mjs parses). */
export function trialEndsAtUpdate(familyId, iso) {
  return {
    TableName: BILLING_TABLE,
    Key: { familyId },
    UpdateExpression: 'SET #trialEndsAt = :trialEndsAt',
    ExpressionAttributeNames: { '#trialEndsAt': 'trialEndsAt' },
    ExpressionAttributeValues: { ':trialEndsAt': new Date(iso).toISOString() },
  };
}

/** Where an issued token is opened. The Plan page reads both values from the fragment, which a
 * browser never sends to a server. */
export const PLAN_LINK_BASE = 'https://app.beanies.family/settings/plan';

/** The one link `--issue-token` prints. Both values are URL-safe (a UUID, base64url). */
export function planTokenLink(familyId, planToken) {
  return `${PLAN_LINK_BASE}#family=${familyId}&token=${planToken}`;
}

/**
 * The attributes the claim's mint sets (billing `index.mjs` `handleClaim`), and so exactly the ones
 * `--issue-token` sets. `claimedSubscriptionId` matters: without it, a later claim from a checkout
 * session the app still holds would pass the claim's mint condition and replace the issued token.
 */
export const TOKEN_ATTRS = Object.freeze([
  'planTokenHash',
  'tokenClaimedAt',
  'claimedSubscriptionId',
]);

/**
 * ONE conditional UpdateItem for an issued token: the new hash, the claim time, and
 * `claimedSubscriptionId` COPIED from the row's own `stripeSubscriptionId` at write time (so a
 * stale read can never stamp an old subscription). Only on an existing row in a subscribed status
 * with a subscription id: the condition is the guard that holds at write time, since the read
 * before it can be stale. `ALL_OLD` lets a refused write say why.
 */
export function issueTokenUpdate(familyId, planTokenHash, nowIso = new Date().toISOString()) {
  const statuses = [...SUBSCRIBED_STATUSES];
  return {
    TableName: BILLING_TABLE,
    Key: { familyId },
    UpdateExpression:
      'SET #planTokenHash = :planTokenHash, #tokenClaimedAt = :tokenClaimedAt, ' +
      '#claimedSubscriptionId = #stripeSubscriptionId',
    // `attribute_exists(#stripeSubscriptionId)`: the SET copies it, and a copy of a missing
    // attribute is a ValidationException, not a refusal.
    ConditionExpression:
      'attribute_exists(#familyId) AND attribute_exists(#stripeSubscriptionId) AND ' +
      `#status IN (${statuses.map((_, i) => `:status${i}`).join(', ')})`,
    ExpressionAttributeNames: {
      '#familyId': 'familyId',
      '#planTokenHash': 'planTokenHash',
      '#tokenClaimedAt': 'tokenClaimedAt',
      '#claimedSubscriptionId': 'claimedSubscriptionId',
      '#stripeSubscriptionId': 'stripeSubscriptionId',
      '#status': 'status',
    },
    ExpressionAttributeValues: {
      ':planTokenHash': planTokenHash,
      ':tokenClaimedAt': nowIso,
      ...Object.fromEntries(statuses.map((st, i) => [`:status${i}`, st])),
    },
    ReturnValuesOnConditionCheckFailure: 'ALL_OLD',
  };
}

/**
 * Why a billing row cannot take an issued token, or null when it can: the write's condition as a
 * sentence. Asked of the read (dry run and --apply alike) and of the ALL_OLD row a refused write
 * returns, so both refusals name the same reasons.
 */
export function issueTokenRefusal(row) {
  if (!row) return 'it has no billing row';
  if (!SUBSCRIBED_STATUSES.has(row.status)) {
    return `it is not subscribed (status=${row.status ?? '(none)'})`;
  }
  if (!row.stripeSubscriptionId) return 'its billing row has no stripeSubscriptionId';
  return null;
}

/**
 * Which live registry families the snapshot writes. Mirrors the write's
 * `attribute_not_exists(#cohort)` condition EXACTLY: a family qualifies only when its billing row
 * is missing or has no `cohort` attribute at all. A DynamoDB NULL attribute (`cohort: null` after
 * unmarshall) EXISTS, so the condition would refuse it; it is listed as untouched, not written.
 * Tombstoned registry rows (`deletedAt`) are skipped entirely, and so are never-finished sign-up
 * starts (#125: no pod exists, so there is no cohort to snapshot); those are listed under
 * `skippedNeverFinished`.
 */
export function selectPreV1Targets(registry, billing) {
  const billingOf = new Map(billing.map((b) => [b.familyId, b]));
  const notDeleted = registry.filter((r) => !r.deletedAt);
  const skippedNeverFinished = notDeleted.filter(isNeverFinishedRow);
  const live = notDeleted.filter((r) => !isNeverFinishedRow(r));
  const toWrite = [];
  const already = [];
  for (const reg of live) {
    const row = billingOf.get(reg.familyId);
    if (row && Object.hasOwn(row, 'cohort')) already.push({ reg, cohort: row.cohort });
    else toWrite.push(reg);
  }
  return { live, toWrite, already, skippedNeverFinished };
}

// ── Argument parsing ──────────────────────────────────────────────────────────────────────

const USAGE = `Usage:
  node scripts/billing-cohort.mjs --snapshot-pre-v1 [--apply]
  node scripts/billing-cohort.mjs --pre-v1 <familyId> [--apply] [--force]
  node scripts/billing-cohort.mjs --first-ten <familyId> [--apply]
  node scripts/billing-cohort.mjs --trial-ends-at <familyId> <iso-with-offset> [--apply]
      e.g. 2027-01-15T00:00:00Z; counts before launch too (runs this family's trial clock)
  node scripts/billing-cohort.mjs --issue-token <familyId> [--apply]
      a new plan token for a SUBSCRIBED family that lost its own; prints the link for the owner`;

/** Parse argv into one command, or throw with the reason and the usage text. */
export function parseArgs(argv) {
  const fail = (why) => {
    throw new Error(`${why}\n\n${USAGE}`);
  };
  const apply = argv.includes('--apply');
  const force = argv.includes('--force');
  const [flag, ...params] = argv.filter((a) => a !== '--apply' && a !== '--force');
  const requireFamilyId = (id) => {
    if (!id || !UUID_RE.test(id)) fail(`Expected a familyId (UUID), got "${id ?? ''}".`);
    return id;
  };

  switch (flag) {
    case '--snapshot-pre-v1':
      if (force) fail('--force applies only to --pre-v1.');
      if (params.length) fail(`--snapshot-pre-v1 takes no arguments.`);
      return { mode: 'snapshot', apply };
    case '--pre-v1':
      if (params.length !== 1) fail('--pre-v1 takes exactly one familyId.');
      return { mode: 'pre-v1', familyId: requireFamilyId(params[0]), apply, force };
    case '--first-ten':
      if (force) fail('--force applies only to --pre-v1.');
      if (params.length !== 1) fail('--first-ten takes exactly one familyId.');
      return { mode: 'first-ten', familyId: requireFamilyId(params[0]), apply };
    case '--trial-ends-at': {
      if (force) fail('--force applies only to --pre-v1.');
      if (params.length !== 2) fail('--trial-ends-at takes a familyId and an ISO date.');
      const iso = params[1];
      if (!isExplicitInstant(iso)) {
        fail(
          `"${iso}" is not an ISO-8601 date-time with an explicit offset. An offset is required ` +
            '(e.g. 2027-01-15T00:00:00Z or 2027-01-15T09:00:00+08:00); a zone-less time is read ' +
            'in your local zone and would write the wrong instant.'
        );
      }
      return { mode: 'trial-ends-at', familyId: requireFamilyId(params[0]), iso, apply };
    }
    case '--issue-token':
      if (force) fail('--force applies only to --pre-v1.');
      if (params.length !== 1) fail('--issue-token takes exactly one familyId.');
      return { mode: 'issue-token', familyId: requireFamilyId(params[0]), apply };
    default:
      return fail(flag ? `Unknown flag "${flag}".` : 'No command given.');
  }
}

// ── AWS ───────────────────────────────────────────────────────────────────────────────────

async function aws() {
  const ddb = await import('@aws-sdk/client-dynamodb');
  const util = await import('@aws-sdk/util-dynamodb');
  return { ...ddb, ...util, client: new ddb.DynamoDBClient({ region: REGION }) };
}

async function scanAll(sdk, tableName) {
  const items = [];
  let key;
  do {
    const out = await sdk.client.send(
      new sdk.ScanCommand({ TableName: tableName, ExclusiveStartKey: key })
    );
    for (const it of out.Items ?? []) items.push(sdk.unmarshall(it));
    key = out.LastEvaluatedKey;
  } while (key);
  return items;
}

async function getRow(sdk, tableName, familyId) {
  const { Item } = await sdk.client.send(
    new sdk.GetItemCommand({
      TableName: tableName,
      Key: sdk.marshall({ familyId }),
      ConsistentRead: true,
    })
  );
  return Item ? sdk.unmarshall(Item) : null;
}

/** Marshal a builder's plain input for the SDK and send it. */
function sendUpdate(sdk, input) {
  return sdk.client.send(
    new sdk.UpdateItemCommand({
      ...input,
      Key: sdk.marshall(input.Key),
      ExpressionAttributeValues: sdk.marshall(input.ExpressionAttributeValues),
    })
  );
}

const fmtFamily = (reg) =>
  `${reg.familyId}  ${(reg.familyName || '(no name)').padEnd(28)} ${(reg.ownerEmail || '(no email)').padEnd(36)} created=${(reg.createdAt || '?').slice(0, 10)}`;

/**
 * Single-family modes act only on a LIVE registry family: a typo'd id would otherwise create a
 * billing row for a family that does not exist, and a tombstoned family has asked to be gone.
 */
async function requireLiveFamily(sdk, familyId) {
  const reg = await getRow(sdk, REGISTRY_TABLE, familyId);
  if (!reg) throw new Error(`No registry row for ${familyId} in ${REGISTRY_TABLE}. Check the id.`);
  if (reg.deletedAt) {
    throw new Error(`${familyId} is tombstoned (deletedAt=${reg.deletedAt}). Refusing to write.`);
  }
  return reg;
}

// ── Modes ─────────────────────────────────────────────────────────────────────────────────

async function snapshotPreV1(sdk, apply) {
  console.log(`Mode: SNAPSHOT-PRE-V1 ${apply ? '(APPLY)' : '(dry-run)'}`);
  console.log(`Scanning ${REGISTRY_TABLE} and ${BILLING_TABLE}…`);
  const [registry, billing] = await Promise.all([
    scanAll(sdk, REGISTRY_TABLE),
    scanAll(sdk, BILLING_TABLE),
  ]);
  const { live, toWrite, already, skippedNeverFinished } = selectPreV1Targets(registry, billing);

  console.log(
    `Registry rows: ${registry.length} (${registry.filter((r) => r.deletedAt).length} tombstoned, ` +
      `${skippedNeverFinished.length} never finished, skipped)\n`
  );
  console.log(`=== WILL SET cohort=pre_v1: no cohort attribute at all (${toWrite.length}) ===`);
  for (const r of toWrite) console.log(`  ${fmtFamily(r)}`);
  console.log(
    `\n=== HAVE A cohort ATTRIBUTE (any value, NULL included), untouched (${already.length}) ===`
  );
  for (const { reg, cohort } of already) {
    console.log(`  ${fmtFamily(reg)}  cohort=${cohort === null ? 'NULL' : cohort}`);
  }

  if (!apply) {
    console.log('\nDry-run complete. Re-run with --snapshot-pre-v1 --apply to write.');
    return;
  }

  let written = 0;
  const raced = [];
  for (const r of toWrite) {
    try {
      await sendUpdate(sdk, snapshotPreV1Update(r.familyId));
      written++;
      process.stdout.write('.');
    } catch (err) {
      // The condition refused: a cohort landed between the scan and this write (for example
      // --first-ten ran meanwhile). That is the guard doing its job, not a failure, but name the
      // family so the operator can check which cohort it ended up with.
      if (err?.name === 'ConditionalCheckFailedException') {
        raced.push(r.familyId);
        console.log(
          `\n  skipped ${r.familyId}: a cohort attribute was written after the scan (condition refused; left as is)`
        );
        continue;
      }
      throw err;
    }
  }
  console.log(`\nDone. ${written} set to pre_v1; ${raced.length} skipped (listed above).`);
}

async function singleFamily(sdk, cmd) {
  const reg = await requireLiveFamily(sdk, cmd.familyId);
  const before = await getRow(sdk, BILLING_TABLE, cmd.familyId);
  console.log(`Mode: ${cmd.mode.toUpperCase()} ${cmd.apply ? '(APPLY)' : '(dry-run)'}`);
  console.log(`Family:  ${fmtFamily(reg)}`);
  console.log(
    `Billing: ${before ? `cohort=${before.cohort ?? '(none)'} trialEndsAt=${before.trialEndsAt ?? '(none)'} status=${before.status ?? '(none)'} tokenClaimedAt=${before.tokenClaimedAt ?? '(none)'}` : '(no billing row yet; the write creates it)'}`
  );

  let input;
  let refused = false;
  if (cmd.mode === 'pre-v1') {
    input = preV1Update(cmd.familyId, { force: cmd.force });
    const hasCohort = !!before && Object.hasOwn(before, 'cohort');
    const current = hasCohort ? (before.cohort ?? 'NULL') : '(none)';
    if (hasCohort && !cmd.force) {
      console.log(
        `no change: cohort already set (${current}); --apply will be refused by the condition; use --force to overwrite`
      );
      refused = true;
    } else {
      console.log(`Change:  cohort ${current} -> pre_v1`);
    }
    if (cmd.force && hasCohort) {
      console.log(
        `!!! DOWNGRADE/OVERWRITE: --force replaces the current cohort (${current}) with pre_v1 !!!`
      );
    }
  } else if (cmd.mode === 'first-ten') {
    input = firstTenUpdate(cmd.familyId);
    console.log(`Change:  cohort ${before?.cohort ?? '(none)'} -> first_ten`);
  } else if (cmd.mode === 'trial-ends-at') {
    input = trialEndsAtUpdate(cmd.familyId, cmd.iso);
    console.log(
      `Change:  trialEndsAt ${before?.trialEndsAt ?? '(computed)'} -> ${input.ExpressionAttributeValues[':trialEndsAt']}`
    );
  } else {
    console.log();
  }

  if (!cmd.apply) {
    if (!refused) console.log(`\nDry-run complete. Re-run with --apply to write.`);
    return;
  }

  try {
    await sendUpdate(sdk, input);
  } catch (err) {
    if (err?.name === 'ConditionalCheckFailedException') {
      throw new Error(
        `${cmd.familyId} already has a cohort (${before && Object.hasOwn(before, 'cohort') ? (before.cohort ?? 'NULL') : 'set since the read'}); ` +
          'refusing to overwrite it. Re-run with --force to replace it on purpose.'
      );
    }
    throw err;
  }
  console.log('\nDone.');
}

/**
 * `--issue-token`: a new plan token for a paying family whose own was lost. The token exists only
 * in this process and in the one link printed to stdout: AWS receives only its hash, nothing is
 * logged, and a dry run never mints. Every refusal (no registry row, tombstoned, no billing row,
 * not subscribed, the write's condition) throws before anything is printed beyond the row.
 * `out` is stdout; the test passes a collector.
 */
export async function issueToken(sdk, cmd, out = console.log) {
  const reg = await requireLiveFamily(sdk, cmd.familyId);
  const before = await getRow(sdk, BILLING_TABLE, cmd.familyId);
  out(`Mode: ISSUE-TOKEN ${cmd.apply ? '(APPLY)' : '(dry-run)'}`);
  out(`Family:  ${fmtFamily(reg)}`);
  const refusal = issueTokenRefusal(before);
  if (refusal) {
    throw new Error(
      `REFUSED: ${cmd.familyId}: ${refusal}. A plan token is only for a family on ` +
        `${[...SUBSCRIBED_STATUSES].join(' / ')} with a subscription. Nothing was written and no ` +
        'token was minted.'
    );
  }
  out(
    `Billing: status=${before.status} plan=${before.plan ?? '(none)'} ` +
      `customer=${before.stripeCustomerId ?? '(none)'} subscription=${before.stripeSubscriptionId}`
  );
  out(
    `Change:  planTokenHash ${before.planTokenHash ? '(set)' : '(none)'} -> the hash of a new token`
  );
  out(`         tokenClaimedAt ${before.tokenClaimedAt ?? '(none)'} -> now`);
  out(
    `         claimedSubscriptionId ${before.claimedSubscriptionId ?? '(none)'} -> ` +
      `${before.stripeSubscriptionId} (the row's stripeSubscriptionId at write time)`
  );
  if (before.planTokenHash) {
    out(
      'Note:    the current plan token stops working; a device still holding it fails Manage ' +
        'Plan until the new one is saved.'
    );
  }

  if (!cmd.apply) {
    out(
      '\nDry-run complete: no token was minted. Re-run with --apply to mint it and print the link.'
    );
    return;
  }

  const { planToken, planTokenHash } = mintPlanToken();
  const input = issueTokenUpdate(cmd.familyId, planTokenHash);
  try {
    await sendUpdate(sdk, input);
  } catch (err) {
    if (err?.name === 'ConditionalCheckFailedException') {
      const now = err.Item ? sdk.unmarshall(err.Item) : null;
      throw new Error(
        `REFUSED at write time: ${cmd.familyId} changed since the read ` +
          `(${issueTokenRefusal(now) ?? 'the condition refused it'}). Nothing was written and ` +
          'the minted token was discarded. Re-run to see the row now.'
      );
    }
    throw err;
  }
  out(
    `\nDone. ${cmd.familyId} has a new plan token ` +
      `(tokenClaimedAt=${input.ExpressionAttributeValues[':tokenClaimedAt']}).\n`
  );
  out(planTokenLink(cmd.familyId, planToken));
  out(
    "\nThis link REPLACES the family's previous plan token. Send it ONLY to the paying owner's " +
      "email (the Stripe customer's address)."
  );
}

async function main(argv) {
  let cmd;
  try {
    cmd = parseArgs(argv);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
  const sdk = await aws();
  if (cmd.mode === 'snapshot') await snapshotPreV1(sdk, cmd.apply);
  else if (cmd.mode === 'issue-token') await issueToken(sdk, cmd);
  else await singleFamily(sdk, cmd);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => {
    const remediation =
      err?.name === 'ResourceNotFoundException'
        ? `\nA table is missing: apply modules/billing (terraform) so ${BILLING_TABLE} exists.`
        : err?.name === 'CredentialsProviderError' || err?.name === 'UnrecognizedClientException'
          ? '\nNo usable AWS credentials: `source ~/.beanies-tf.env` and retry.'
          : '';
    console.error('FATAL:', err, remediation);
    process.exit(1);
  });
}
