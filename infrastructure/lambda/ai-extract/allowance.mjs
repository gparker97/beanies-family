/* global process, Buffer */
/**
 * The magic-beans allowance (#95 Phase 4): how many CHARGED reads a family may make per period.
 *
 * ── What it decides ────────────────────────────────────────────────────────────────────
 *
 * One tier per request, from ONE billing-table read, then the family's usage for that tier's
 * period, then allowed or not:
 *
 *   full   subscribed (active | trialing | past_due), on the `full` plan, AND the request carries
 *          the family's plan token (sha256 matches `planTokenHash`). `AI_FULL_ALLOWANCE_PER_DAY`
 *          a UTC day (Terraform-fed, #120; see `readFullPerDay`).
 *   basic  subscribed without that: the basic plan, or a full plan whose token is missing or
 *          wrong. 1 a UTC month.
 *   trial  everything else, INCLUDING a family whose trial has ended. 1 a UTC day.
 *
 * ⚠️ THE TOKEN ALONE NEVER MAKES A READ `full`. Every paying family is issued a token at claim,
 * basic ones included, so "subscribed + matching token" without the plan check would hand a basic
 * subscriber the full daily allowance. The token proves the caller is the family; the row's `plan` says
 * what the family bought. Both are required.
 *
 * ⚠️ NO TRIAL CLOCK HERE, and no registry read. This Lambda has no Origin-keyed dev/prod table
 * split (RATE_TABLE / USAGE_TABLE are single names) while the registry picks its table by Origin,
 * so a registry read would need a second copy of `tableForOrigin`. The consequence is deliberate
 * and documented in the plan: a family whose trial has ended keeps the 1-a-day floor server-side,
 * and the client's write gate (plus the magic-beans door refusing to send while read-only) is what
 * stops them. The exposure is one hand-made read a day.
 *
 * ⚠️ THE DAY AND MONTH ARE UTC, because the usage table's sort key is the UTC day
 * (`countUsage.mjs` `dayIso`). `resetsAt` is therefore the next UTC midnight or UTC month start,
 * and the client renders it in LOCAL time (decided 2026-09-30: "keep UTC, show local reset time").
 *
 * ⚠️ THE PRE-CHECK RACES THE COUNT. This reads before the model; `closeRead` counts after it. Two
 * simultaneous reads at `limit - 1` can both pass and overrun by one. Accepted: the hourly rate
 * limiter bounds it, and closing it needs a reservation write per read.
 *
 * Only charged reads are summed: `n` (USAGE_ATTRS.charged) for the per-day tiers, and `b`
 * (USAGE_ATTRS.basic, written beside `n` on a charged read made on basic) for basic's month, so a
 * family that buys basic mid-month starts at "0 of 1 used" (R3.23). `c` (a correction we gave
 * away), `f` (a free task) and `p` (a statement page under a document pass) are our cost, never
 * the family's; summing the row would bill families for our mistakes.
 *
 * ⚠️ BASIC'S COUNT RESTARTED AT THE DEPLOY THAT ADDED `b`. Reads earlier that month sit under `n`
 * only, so a basic family may get one extra bean in the deploy month. Accepted in the plan.
 *
 * ── Contract (the same as `rateLimit.mjs` `checkLimits`) ───────────────────────────────
 *
 * NEVER THROWS. Unset table ⇒ `{ allowed: true }`, silently (a valid configuration: it keeps the
 * handler suite off a real DynamoDB call and a self-host off billing). A store failure FAILS OPEN
 * with one `console.error` carrying `ALLOWANCE_STORE_ERROR_PREFIX` (a CloudWatch metric filter in
 * `modules/ai-extract/main.tf` alarms on it) and a remediation sentence. Failing closed would take
 * every managed read down with a DynamoDB blip; the route throttle and rate limiter stay in front.
 *
 * DRY-RUN BY DEFAULT. `AI_ALLOWANCE_ENFORCE` must be exactly `'true'` to refuse. Otherwise a read
 * over the limit logs `allowance_would_deny` and goes through: that line is the soak signal.
 *
 * THE CANARY (R8.43). `AI_ALLOWANCE_ENFORCE_FAMILIES`, a comma-separated list of family ids, forces
 * enforcement for the listed families only, so one test family can be truly capped on prod while
 * the fleet stays in dry run. It is permanent (the only way to test enforcement on one family), not
 * soak scaffolding. See `familyIdSet` below.
 */

import { timingSafeEqual } from 'node:crypto';

import { dayIso } from './countUsage.mjs';
import { USAGE_ATTRS, hash, marshalKey, resolveClient, usageKey } from './ddb.mjs';

/**
 * The allowance per tier, built by `planAllowance()`. Trial and Basic are fixed here and ⚠️ must
 * equal `MAGIC_BEANS` in `packages/brand/pricing.ts` (the numbers the pricing page sells);
 * `lambdaContractParity.test.ts` asserts it. It lives HERE rather than in the registry's
 * entitlement module because this Lambda is its only consumer and every Lambda is its own zip.
 *
 * The Full per-day value is NOT in the repo (#120). Terraform feeds it from
 * `TF_VAR_ai_full_allowance_per_day` (greg's private `~/.beanies-tf.env`) as the env var
 * `AI_FULL_ALLOWANCE_PER_DAY`, read at CALL time like `tables()` and `enforce`, so changing it is
 * one apply and no release. The site and the app learn it from `GET /ai-allowance-limits`
 * (`publicLimits()` below; the consumer twin is `packages/brand/planLimits.ts`).
 *
 * ⚠️ A missing or malformed value FAILS CLOSED to `FULL_PER_DAY_FALLBACK`, the last enforced value:
 * never unlimited (an undefined `limit` would make `used >= limit` false forever) and never a
 * refusal. EVERY read that falls back logs under `ALLOWANCE_CONFIG_ERROR_PREFIX`, which a CloudWatch
 * metric filter alarms on, so the alarm stays in ALARM for as long as any warm container serves the
 * fallback (the route throttle bounds the volume), and every limits read reports
 * `source: 'fallback'` until it is fixed.
 */
export const FULL_PER_DAY_FALLBACK = 10;

/**
 * ⚠️ The exact prefix the CloudWatch metric filter matches (`allowance_config_error` in
 * `modules/ai-extract/main.tf`). It is in `meter.mjs` `ALARMING_PREFIXES`, so `meter.test.mjs`
 * fails if the two drift.
 */
export const ALLOWANCE_CONFIG_ERROR_PREFIX = '[ai-extract] allowance_config_error';

const ALLOWANCE_CONFIG_REMEDIATION =
  'Set TF_VAR_ai_full_allowance_per_day to a positive whole number in ~/.beanies-tf.env (template: ' +
  'infrastructure/.beanies-tf.env.example), then plan and apply module.ai_extract as described in ' +
  'docs/runbooks/pricing-launch.md "Changing the magic beans allowance".';

/** Longest raw env value echoed into a log line. A real value is a few digits. */
const MAX_LOGGED_RAW_CHARS = 64;

/**
 * The raw env value the `allowance_config_loaded` line was last logged for. A sentinel to start, so
 * an UNSET variable (raw `undefined`) still logs on the first read. Latching on the raw value means
 * a cold start logs the success line exactly once, and a test that changes the env logs again
 * without a reset hook. ⚠️ The error line is NOT latched: it fires on every fallback read, so the
 * alarm cannot return to OK while the value is still broken.
 */
const NOT_YET_LOGGED = Symbol('not-yet-logged');
let lastLoggedRaw = NOT_YET_LOGGED;

/** Only a plain run of decimal digits is a whole number here: no sign, exponent, hex or decimals. */
const WHOLE_NUMBER = /^\d+$/;

/**
 * The Full per-day limit, parsed from the env on every call (one regex and one `Number()`; no memo,
 * so the value can never go stale behind a warm container). The ONLY reader of the env var.
 *
 * Accepts only a plain digit string (`"1e1"`, `"0x19"`, `"25.0"` and `" 25 "` all fall back), then
 * requires `n >= 1` and a safe integer.
 *
 * @returns {{ perDay: number, source: 'env' | 'fallback' }}
 */
function readFullPerDay() {
  const raw = process.env.AI_FULL_ALLOWANCE_PER_DAY;
  let reason = null;
  let n = NaN;
  if (raw === undefined || String(raw).trim() === '') {
    reason = 'unset';
  } else {
    n = WHOLE_NUMBER.test(String(raw)) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(n) || n < 1) reason = 'not_a_positive_whole_number';
  }
  const result = reason
    ? { perDay: FULL_PER_DAY_FALLBACK, source: 'fallback' }
    : { perDay: n, source: 'env' };

  if (reason) {
    const why = reason === 'unset' ? 'unset' : 'not a positive whole number';
    console.error(
      `${ALLOWANCE_CONFIG_ERROR_PREFIX}: AI_FULL_ALLOWANCE_PER_DAY is ${why}, so the Full plan ` +
        `allowance fell back to ${FULL_PER_DAY_FALLBACK} a day.\n${ALLOWANCE_CONFIG_REMEDIATION}`,
      { raw: raw === undefined ? null : String(raw).slice(0, MAX_LOGGED_RAW_CHARS), reason }
    );
  }
  if (raw !== lastLoggedRaw) {
    lastLoggedRaw = raw;
    // The success-path line (on the fallback too), so the live value is visible per cold start.
    logLine('allowance_config_loaded', undefined, {
      full_per_day: result.perDay,
      source: result.source,
    });
  }
  return result;
}

/** The frozen per-tier table for a given Full per-day value. */
function allowanceTable(fullPerDay) {
  return Object.freeze({
    trial: Object.freeze({ perDay: 1 }),
    basic: Object.freeze({ perMonth: 1 }),
    full: Object.freeze({ perDay: fullPerDay }),
  });
}

/**
 * The allowance per tier, with the Full value read from the env NOW.
 *
 * @returns {Readonly<{ trial: { perDay: number }, basic: { perMonth: number }, full: { perDay: number } }>}
 */
export function planAllowance() {
  return allowanceTable(readFullPerDay().perDay);
}

/** Billing statuses that count as paying. `past_due` is still paying (Smart Retries running). */
export const SUBSCRIBED_STATUSES = Object.freeze(new Set(['active', 'trialing', 'past_due']));

/** The body discriminator for the usage read on the shared POST route (no new API path). */
export const ALLOWANCE_PROTOCOL = 'allowance';

/** The canary env var (R8.43). Terraform `ai_allowance_enforce_families` feeds it. */
export const ENFORCE_FAMILIES_ENV = 'AI_ALLOWANCE_ENFORCE_FAMILIES';

/** The registry's `UUID_RE` (`registry/owner.mjs`), case-insensitive. A Lambda is its own zip. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A comma-separated env var of family ids: each entry trimmed, checked with `UUID_RE` and
 * lowercased. An entry that is not a UUID is dropped and logged, so a typo can never match a
 * family; Terraform's validation on the variable is the first layer.
 *
 * ⚠️ A COPY of the registry's `familyIdSet` (`registry/index.mjs`), with the same behaviour and the
 * same test table, because every Lambda is its own zip. Change both or neither. The one difference
 * is the log prefix (`[ai-extract]`).
 */
export function familyIdSet(name) {
  const ids = new Set();
  for (const raw of (process.env[name] || '').split(',')) {
    const id = raw.trim();
    if (id === '') continue;
    if (UUID_RE.test(id)) ids.add(id.toLowerCase());
    else {
      console.error(
        `[ai-extract] ${name}: dropped an entry that is not a UUID (${JSON.stringify(id.slice(0, 64))}); no family matches it.`
      );
    }
  }
  return ids;
}

/**
 * The parsed canary list, memoised on the RAW env value. The registry parses once at cold start;
 * this Lambda reads its env at call time (the `tables()` / `enforce` convention, so `node --test`
 * can vary it in one process). Memoising on the raw string gives both: a dropped entry logs once
 * per cold start in production, and a test that changes the env is re-parsed without a reset hook.
 */
let canaryRaw = Symbol('not-yet-parsed');
let canaryIds = new Set();
function canaryFamilies() {
  const raw = process.env[ENFORCE_FAMILIES_ENV];
  if (raw !== canaryRaw) {
    canaryRaw = raw;
    canaryIds = familyIdSet(ENFORCE_FAMILIES_ENV);
  }
  return canaryIds;
}

/** Is this family on the enforcement canary list? Case-insensitive, like the registry. */
function isCanaryFamily(familyId) {
  return typeof familyId === 'string' && canaryFamilies().has(familyId.toLowerCase());
}

/**
 * Is the allowance enforced for this family? The fleet switch (exactly `'true'`) OR the canary.
 * Read at call time, like `tables()`, so a flip is one apply and no release.
 */
export function enforcedFor(familyId) {
  return process.env.AI_ALLOWANCE_ENFORCE === 'true' || isCanaryFamily(familyId);
}

/**
 * ⚠️ The exact prefix the CloudWatch metric filter matches (`allowance_store_unavailable` in
 * `modules/ai-extract/main.tf`). It is in `meter.mjs` `ALARMING_PREFIXES`, so `meter.test.mjs`
 * fails if the two drift.
 */
export const ALLOWANCE_STORE_ERROR_PREFIX = '[ai-extract] allowance_store_error';

const ALLOWANCE_STORE_REMEDIATION =
  'Check the BILLING_TABLE_NAME and USAGE_TABLE env vars in modules/ai-extract/main.tf, that both tables ' +
  'exist, and the Lambda role: dynamodb:GetItem on the billing table, dynamodb:GetItem and ' +
  'dynamodb:Query on the usage table.';

/**
 * Longest id we will put in a DynamoDB key. Real family ids are UUIDs (36 chars). The bound keeps
 * a hostile 5 KB `familyId` from turning into a ValidationException, which would read as a store
 * failure and fire the alarm on demand.
 */
const MAX_ID_CHARS = 128;
/** A plan token is 43 chars of base64url. Anything much longer is not one. */
const MAX_TOKEN_CHARS = 256;

/**
 * Constant-time string comparison. `timingSafeEqual` throws on unequal lengths, so the length is
 * checked first (a length leak is fine: every sha256 hex digest is 64 chars).
 */
export function safeEqual(a, b) {
  const left = Buffer.from(String(a), 'utf8');
  const right = Buffer.from(String(b), 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/**
 * Which allowance a billing row + request token earns. Pure, so the tier table is testable
 * without a client.
 *
 * @param {{ status?: string, plan?: string, planTokenHash?: string } | null} billing
 * @param {string | undefined} planToken
 * @returns {'trial' | 'basic' | 'full'}
 */
export function tierFor(billing, planToken) {
  if (!billing || !SUBSCRIBED_STATUSES.has(billing.status)) return 'trial';
  const tokenMatches =
    typeof planToken === 'string' &&
    planToken.length > 0 &&
    typeof billing.planTokenHash === 'string' &&
    safeEqual(hash(planToken), billing.planTokenHash);
  return billing.plan === 'full' && tokenMatches ? 'full' : 'basic';
}

/** `{ period, limit }` for a tier, straight from `planAllowance()` (or a table already read). */
function periodFor(tier, table = planAllowance()) {
  const rule = table[tier];
  return rule.perMonth !== undefined
    ? { period: 'month', limit: rule.perMonth }
    : { period: 'day', limit: rule.perDay };
}

/** The next UTC midnight, or the first instant of the next UTC month. ISO. */
export function resetsAtFor(period, now) {
  const d = new Date(now);
  const at =
    period === 'month'
      ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)
      : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return new Date(at).toISOString();
}

/** The allowance tables, read at CALL time (the `countUsage.mjs` convention). */
function tables() {
  return { billing: process.env.BILLING_TABLE_NAME, usage: process.env.USAGE_TABLE };
}

const asString = (attr) => (typeof attr?.S === 'string' ? attr.S : undefined);
const asCount = (attr) => {
  const n = Number(attr?.N ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * The raw numbers: tier, period, limit, used, resetsAt. THROWS on a store failure; the two public
 * verbs below own the catch, so each keeps its own failure posture.
 */
async function computeUsage({ familyId, planToken, now, ddb, table }) {
  const { send, commands } = await resolveClient(ddb);
  const { GetItemCommand, QueryCommand } = commands;
  const today = dayIso(now);
  const key = usageKey(familyId, today);

  // Billing rows are keyed on the raw family id (the registry's key). An over-long id cannot be a
  // real family, so it skips the lookup and gets the trial floor rather than a ValidationException.
  const readBilling = async () => {
    if (familyId.length > MAX_ID_CHARS) return null;
    const { Item } = await send(
      new GetItemCommand({
        TableName: table.billing,
        Key: { familyId: { S: familyId } },
        // Strongly consistent: a family that has just paid must not read as trial.
        ConsistentRead: true,
        // `status` is a DynamoDB reserved word; alias all three rather than remember which.
        ProjectionExpression: '#status, #plan, #hash',
        ExpressionAttributeNames: {
          '#status': 'status',
          '#plan': 'plan',
          '#hash': 'planTokenHash',
        },
      })
    );
    return Item
      ? {
          status: asString(Item.status),
          plan: asString(Item.plan),
          planTokenHash: asString(Item.planTokenHash),
        }
      : null;
  };

  // Today's `n`, read BESIDE the billing row rather than after it: two of the three tiers are
  // per-day, so this is the answer most of the time and the pre-check costs one round trip, not
  // two. `n` ONLY (see the header); `#n` because a bare short name is a reserved-word gamble.
  const readToday = async () => {
    const { Item } = await send(
      new GetItemCommand({
        TableName: table.usage,
        Key: marshalKey(key),
        ConsistentRead: true,
        ProjectionExpression: '#n',
        ExpressionAttributeNames: { '#n': USAGE_ATTRS.charged },
      })
    );
    return asCount(Item?.[USAGE_ATTRS.charged]);
  };

  // Either rejecting rejects the whole computation, which the caller's catch turns into its own
  // failure posture (fail open for a check, "unavailable" for a read).
  const [billing, todayUsed] = await Promise.all([readBilling(), readToday()]);

  const token =
    typeof planToken === 'string' && planToken.length <= MAX_TOKEN_CHARS ? planToken : undefined;
  const tier = tierFor(billing, token);
  const { period, limit } = periodFor(tier);

  let used = todayUsed;
  if (period === 'month') {
    // Only the basic tier pays for this Query. A month is at most 31 day items of one counter
    // each, far below a 1 MB page, but the loop costs nothing and means a page boundary can never
    // silently undercount.
    //
    // ⚠️ `b`, NOT `n` (R3.23). `b` is written beside `n` only on a charged read made while the
    // family was on basic (`countUsage`), so trial reads earlier in the month do not count against
    // the one basic bean the family just bought. Summing `n` here showed "0 of 1 left" to a family
    // that bought basic after a trial read the same month.
    used = 0;
    let startKey;
    let pages = 0;
    do {
      const page = await send(
        new QueryCommand({
          TableName: table.usage,
          KeyConditionExpression: '#pk = :pk AND begins_with(#sk, :month)',
          ExpressionAttributeNames: { '#pk': 'pk', '#sk': 'sk', '#b': USAGE_ATTRS.basic },
          ExpressionAttributeValues: {
            ':pk': { S: key.pk },
            // `d#YYYY-MM`: the UTC calendar month of today's UTC day.
            ':month': { S: `d#${today.slice(0, 7)}` },
          },
          ProjectionExpression: '#b',
          ConsistentRead: true,
          ...(startKey ? { ExclusiveStartKey: startKey } : {}),
        })
      );
      for (const item of page?.Items ?? []) used += asCount(item?.[USAGE_ATTRS.basic]);
      startKey = page?.LastEvaluatedKey;
      pages += 1;
    } while (startKey && pages < 10);
  }

  return { tier, period, limit, used, resetsAt: resetsAtFor(period, now) };
}

/**
 * One structured JSON line, the registry's `entitlement_computed` shape. Hash only, never the id.
 * A family-less line (`familyId` undefined: config, public limits) carries no `family_id_hash`
 * rather than the sha256 of the string "undefined". Exported for `documentPass.mjs`, so the pass
 * lines share this one shape rather than a second spelling of it.
 */
export function logLine(msg, familyId, fields) {
  const family = familyId === undefined ? {} : { family_id_hash: hash(familyId) };
  // eslint-disable-next-line no-console -- structured success-path decision line, read by CloudWatch
  console.log(JSON.stringify({ msg, ...family, ...fields }));
}

/**
 * The body of the keyless `GET /ai-allowance-limits` (#120): the three public numbers and where
 * the Full one came from. The ONLY builder of this shape; `index.mjs` routes to it and adds
 * nothing. ⚠️ Must match `parsePlanLimits` in `packages/brand/planLimits.ts` (the consumer twin;
 * a Lambda is its own zip and cannot import it). No family data, no store access.
 *
 * Logs `allowance_limits_read` on every call, so the read rate and the live value are visible.
 *
 * @returns {{ trial: { period: 'day', limit: number }, basic: { period: 'month', limit: number },
 *   full: { period: 'day', limit: number }, source: 'env' | 'fallback' }}
 */
export function publicLimits() {
  const { perDay, source } = readFullPerDay();
  const table = allowanceTable(perDay);
  const body = {
    trial: periodFor('trial', table),
    basic: periodFor('basic', table),
    full: periodFor('full', table),
    source,
  };
  logLine('allowance_limits_read', undefined, {
    outcome: 'ok',
    full_per_day: body.full.limit,
    source,
  });
  return body;
}

/** Only a string id within bounds can key a usage row. Absent ⇒ nothing to count against. */
function usableFamilyId(familyId) {
  return typeof familyId === 'string' && familyId.length > 0 ? familyId : undefined;
}

/**
 * Decide one CHARGED read. Called by both arms after `openRead`, and only when the read will be
 * counted on `n` (a free correction or a free task is never refused for being over the allowance:
 * it does not spend one).
 *
 * NEVER THROWS. Returns:
 *   `{ allowed: true }`                                        unset table, or no family id
 *   `{ allowed: true, degraded: true }`                        the store failed; allowed, alarmed
 *   `{ allowed, used, limit, period, resetsAt, tier, enforced }` a real decision
 *
 * @param {object}   args
 * @param {string=}  args.familyId  Raw id from the request. Hashed before it touches a usage key or
 *                                  a log line; used raw only as the billing table's key.
 * @param {string=}  args.planToken The family's plan token, when the client holds one.
 * @param {boolean=} args.enforce   Refuse over the limit. Defaults to `enforcedFor(familyId)`: the
 *                                  fleet switch (`AI_ALLOWANCE_ENFORCE === 'true'`) or the canary
 *                                  list, read at call time. A boolean here overrides both (tests).
 * @param {number=}  args.now       Epoch ms, injectable.
 * @param {object=}  args.ddb       `{ send, commands }` stub, the `checkLimits` seam.
 */
export async function checkAllowance({ familyId, planToken, enforce, now = Date.now(), ddb } = {}) {
  const table = tables();
  if (!table.billing || !table.usage) return { allowed: true };

  // No family id: an old cached bundle. There is no usage row to count against (countUsage skips
  // it too, and says so loudly under COUNT_SKIPPED_PREFIX, which is the alarm for this case).
  const family = usableFamilyId(familyId);
  if (!family) return { allowed: true };

  const canary = isCanaryFamily(family);
  const enforced = typeof enforce === 'boolean' ? enforce : enforcedFor(family);

  let usage;
  try {
    usage = await computeUsage({ familyId: family, planToken, now, ddb, table });
  } catch (err) {
    console.error(
      `${ALLOWANCE_STORE_ERROR_PREFIX}: the allowance could not be read, so this read was ` +
        `ALLOWED unchecked.\n${ALLOWANCE_STORE_REMEDIATION}`,
      err
    );
    return { allowed: true, degraded: true };
  }

  const over = usage.used >= usage.limit;
  const allowed = !over || !enforced;
  const numbers = {
    tier: usage.tier,
    period: usage.period,
    used: usage.used,
    limit: usage.limit,
  };

  if (over) logLine(enforced ? 'allowance_denied' : 'allowance_would_deny', family, numbers);
  // The success-path line, on EVERY decision, so the deny and would-deny RATES are measurable.
  // `canary` (R8.43): whether the family is on the enforcement canary list, so a canary refusal is
  // told apart from a fleet one in CloudWatch.
  logLine('allowance_checked', family, { ...numbers, allowed, enforced, canary });

  return { allowed, ...usage, enforced };
}

/**
 * The usage read behind `protocol: 'allowance'`. Never refuses anything: it is a read, so the
 * client can show "N of M left". NEVER THROWS; returns a discriminated result.
 *
 * `enforced` (WP3, R3.19) tells the client's pre-flight whether a refusal would be real: `true`
 * refuses up front, `false` only logs `preflight_would_refuse`. Canary-aware, the same answer
 * `checkAllowance` would act on for this family. An older Lambda omits it, and the client reads a
 * missing field as `false`.
 *
 * @returns {Promise<{ ok: true, usage: { used, limit, period, resetsAt, tier, enforced } }
 *   | { ok: false, reason: 'no_family' | 'unconfigured' | 'store_error' }>}
 */
export async function readAllowance({ familyId, planToken, now = Date.now(), ddb } = {}) {
  const family = usableFamilyId(familyId);
  if (!family) return { ok: false, reason: 'no_family' };
  const table = tables();
  if (!table.billing || !table.usage) return { ok: false, reason: 'unconfigured' };
  try {
    const usage = await computeUsage({ familyId: family, planToken, now, ddb, table });
    const enforced = enforcedFor(family);
    logLine('allowance_read', family, {
      tier: usage.tier,
      period: usage.period,
      used: usage.used,
      limit: usage.limit,
      enforced,
    });
    return { ok: true, usage: { ...usage, enforced } };
  } catch (err) {
    console.error(
      `${ALLOWANCE_STORE_ERROR_PREFIX}: the usage read failed, so the client was told usage is ` +
        `unavailable.\n${ALLOWANCE_STORE_REMEDIATION}`,
      err
    );
    return { ok: false, reason: 'store_error' };
  }
}

/**
 * The 402 body, shared by both arms so the client parses one shape. `tier` rides along so the
 * client's `quota_prompt_shown` event can name the plan without a second request.
 */
export function allowanceRefusalBody(verdict) {
  return {
    error: 'Magic beans allowance reached',
    code: 'allowance_exceeded',
    used: verdict.used,
    limit: verdict.limit,
    period: verdict.period,
    resetsAt: verdict.resetsAt,
    tier: verdict.tier,
  };
}
