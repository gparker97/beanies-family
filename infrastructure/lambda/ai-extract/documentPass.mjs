/* global process */
/**
 * One bean per document: the statement page pass (WP3, R3.16 to R3.18).
 *
 * THE PROMISE. A bank statement costs one magic bean however many pages it has, up to the tier's
 * page limit. The client reads a statement one unit at a time (`statementExtraction.ts`), and every
 * unit is its own request here, so without this each page was a bean.
 *
 * HOW. The first CHARGED read that carries a document id opens a PASS for that family and document:
 * `STATEMENT_PAGES[tier]` follow-on reads. A follow-on read of the same document with
 * `task: 'statement'` spends one page of the pass instead of a bean. A read beyond the pass is
 * charged as a normal bean, and that bean opens a fresh pass: every charged read with a document id
 * REPLACES the earlier pass (R3.18). So a second attempt at the same statement inside the hour costs
 * one bean, not one per page.
 *
 * MODELLED ON `correctionGrant.mjs`, on purpose, on three axes:
 *   same table      the RATE table. Its hourly TTL horizon is already a pass's lifetime, and hourly
 *                   rows do not belong in the usage table (billing evidence, PITR, deletion guard).
 *   same style      every guard in ONE conditional write, so two concurrent pages cannot both spend
 *                   the last page of a pass, and a pass that has lapsed cannot be spent while the
 *                   TTL reaper (which can lag ~48h) has not yet removed it.
 *   same direction  every failure falls toward BILLING. A pass that cannot be spent or opened means
 *                   the page is charged. A page spent on a read that then fails upstream is not
 *                   given back: the same decision as grants (`meter.mjs` openRead), for the same
 *                   reason (a refund path is a loop of free, uncounted, billable model calls).
 *
 * WHY A SERVER PASS AND NOT A CLIENT FLAG. A client that could say "this page is a follow-on" IS the
 * meter bypass. A pass exists only because a bean was counted, so the most a modified client can do
 * is spend a pass on reads that are not statement pages: bounded at the tier cap per bean, which is
 * exactly what an honest statement costs. That is why only `task: 'statement'` SPENDS, and only the
 * tasks in PASS_OPENING_TASKS OPEN.
 *
 *   open   after a charged read with `doc.id` whose task is in PASS_OPENING_TASKS has been COUNTED
 *          (count BEFORE pass, the grant ordering invariant). `share` is in the set because an
 *          unhinted share read may classify as a statement, and then the classify bean IS the
 *          statement's bean.
 *   spend  only `task: 'statement'` with `doc.id`. A request carrying `correction` never spends and
 *          never opens a pass, and a free task never opens one (it counted no bean).
 *
 * NO OPENER-KIND BRANCH. A pass is always the full cap, so a statement opened by its own first page
 * has one spare page. The spare matters because a spent page is not given back on a failed read.
 *
 * WRITE SHAPE. Both writes are `UpdateItem`. The plan specified an unconditional `PutItem` to open a
 * pass; an unconditional `UpdateItem` that SETs both attributes upserts the same row with the same
 * result, and it is what the Lambda role already holds on the RATE table (`dynamodb:UpdateItem`
 * only, `modules/ai-extract/main.tf`), so no IAM change ships with this.
 */

import { logLine } from './allowance.mjs';
import { hash, marshalKey, passKey, resolveClient } from './ddb.mjs';

/**
 * Follow-on reads per document, by tier. ⚠️ Must equal `STATEMENT_PAGES` in
 * `packages/brand/pricing.ts` (what the app and pricing page promise);
 * `lambdaContractParity.test.ts` pins this export to it. Every Lambda is its own zip, so this is a
 * mirror, not an import.
 *
 * The trial cap is the product rule (statements over 5 pages are refused up front by the client
 * when enforcement is on). The paid caps equal the client's existing 12-page statement cap.
 */
export const STATEMENT_PAGES = Object.freeze({ trial: 5, basic: 12, full: 12 });

/** The only task that may SPEND a pass. */
export const PASS_SPENDING_TASK = 'statement';

/** The tasks whose charged read may OPEN a pass. `share` is the classify task. */
export const PASS_OPENING_TASKS = Object.freeze(['statement', 'share']);

/** A pass only has to outlive one statement read, unit by unit. The RATE table's horizon. */
export const PASS_TTL_SECONDS = 3600;

/**
 * A document id is a sha256 hex digest: the client sends the statement's source hash, and every
 * digest in this system is lowercase hex (`ddb.mjs` `hash`, the client's `sha256HexOfParts`).
 * Strict, because it becomes part of a DynamoDB key and a bound key cannot ValidationException.
 */
export const DOC_ID_RE = /^[0-9a-f]{64}$/;

/**
 * ⚠️ The exact prefix the CloudWatch metric filter matches (`pass_store_error` in
 * `modules/ai-extract/main.tf`). It is in `meter.mjs` `ALARMING_PREFIXES`, which the ops repo's
 * alarm-prefix test pins against Terraform.
 *
 * A pass store error means pages are being CHARGED that should ride a pass: families on the trial
 * run out of beans mid-statement. That is the failure direction we chose, and it must page.
 */
export const PASS_STORE_ERROR_PREFIX = '[ai-extract] pass_store_error';

const PASS_STORE_REMEDIATION =
  'Check the RATE_TABLE env var and table in modules/ai-extract/main.tf, and the Lambda role: ' +
  'dynamodb:UpdateItem on the rate table (aws_iam_role_policy.rate_table).';

/**
 * Parse the optional `doc` field of a request envelope. NEVER THROWS.
 *
 * Absent (`undefined` or `null`) is the ordinary case: every client built before WP3 and every read
 * that is not a document. Anything else must be a plain object whose `id` is a document id;
 * otherwise the arm refuses the request with a 400, before any billable work, like its other input
 * refusals. A present but malformed `doc` is never silently ignored: ignoring it would charge every
 * page of a statement whose client believed it was sending a valid id.
 *
 * @returns {{ docId: string | null, fault: boolean }}
 */
export function parseDoc(doc) {
  if (doc === undefined || doc === null) return { docId: null, fault: false };
  if (typeof doc !== 'object' || Array.isArray(doc)) return { docId: null, fault: true };
  const { id } = doc;
  // Length first: O(1), and it bounds the regex work on a caller-supplied string.
  if (typeof id !== 'string' || id.length !== 64 || !DOC_ID_RE.test(id)) {
    return { docId: null, fault: true };
  }
  return { docId: id, fault: false };
}

/** The doc id, hashed again and shortened: enough to correlate lines, never the source hash. */
const docTag = (docId) => hash(docId).slice(0, 12);

/**
 * Which guard refused a spend, from the item `ALL_OLD` returns on the thrown error.
 *
 * `none` when there is no item (no pass was ever opened for this document, or it was reaped).
 * Note the same known limit as grants: a runtime whose SDK predates `ALL_OLD` (v3.400) returns no
 * item for EVERY refusal, which reads as `none` here. Normal operation either way; not alarmed.
 */
function refusalReason(item, nowSeconds) {
  if (!item || typeof item !== 'object') return 'none';
  // Only claim `expired` when the attribute proves it (a missing one is NaN, never <= now).
  if (item.expires_at?.N && Number(item.expires_at.N) <= nowSeconds) return 'expired';
  if (!(Number(item.left?.N) > 0)) return 'exhausted';
  // Never name a guard you cannot prove refused.
  return 'unknown';
}

/**
 * Spend one page of a document's pass, if it has one left.
 *
 * ONE conditional `UpdateItem`: `SET left = left - 1` if `left > 0 AND expires_at > now`. A missing
 * row fails the condition (a comparison on an absent attribute is false), so a spend never creates
 * a row.
 *
 * NEVER THROWS. `{ spent: true, left }`, or `{ spent: false, reason }`; `spent: false` means charge
 * the page normally, which is the outcome for every failure, including an unavailable store.
 *
 * @param {object}  args
 * @param {string=} args.familyId  Raw id; hashed into the key, never logged.
 * @param {string=} args.docId     A validated document id (`parseDoc`).
 * @param {number=} args.now       Epoch ms, injectable.
 * @param {object=} args.ddb       `{ send, commands }` stub, the `checkLimits` seam.
 */
export async function spendPass({ familyId, docId, now = Date.now(), ddb } = {}) {
  const table = process.env.RATE_TABLE;
  // Unset table: a valid configuration (the handler suite, a self-host), silent like every other
  // RATE_TABLE reader in this Lambda. The page is charged.
  if (!table) return { spent: false, reason: 'disabled' };
  // No family or no valid id: nothing to key on. The arms only call with a parsed id, and a read
  // with no family is charged and reported by `countUsage` under its own alarmed prefix.
  if (!familyId || typeof docId !== 'string' || !DOC_ID_RE.test(docId)) {
    return { spent: false, reason: 'missing' };
  }

  const nowSeconds = Math.floor(now / 1000);
  try {
    const { send, commands } = await resolveClient(ddb);
    const { UpdateItemCommand } = commands;
    const out = await send(
      new UpdateItemCommand({
        TableName: table,
        Key: marshalKey(passKey(familyId, docId)),
        UpdateExpression: 'SET #left = #left - :one',
        // BOTH guards in one condition. `#exp > :now` is not redundant with the TTL: DynamoDB's
        // reaper can lag ~48h, and the hour is the pass's stated lifetime.
        ConditionExpression: '#left > :zero AND #exp > :now',
        // EVERY name aliased: `left` is a DynamoDB reserved word, and a ValidationException here
        // would read as a store error and charge every page of every statement.
        ExpressionAttributeNames: { '#left': 'left', '#exp': 'expires_at' },
        ExpressionAttributeValues: {
          ':one': { N: '1' },
          ':zero': { N: '0' },
          ':now': { N: String(nowSeconds) },
        },
        ReturnValues: 'UPDATED_NEW',
        // The old item on a conditional failure, so `pass_refused` can say which guard fired.
        ReturnValuesOnConditionCheckFailure: 'ALL_OLD',
      })
    );
    const left = Number(out?.Attributes?.left?.N);
    logLine('pass_spent', familyId, {
      doc: docTag(docId),
      left: Number.isFinite(left) ? left : null,
    });
    return { spent: true, left: Number.isFinite(left) ? left : null };
  } catch (err) {
    if (err?.name === 'ConditionalCheckFailedException') {
      const reason = refusalReason(err?.Item, nowSeconds);
      // Normal operation: the first page of every statement has no pass yet, and a long one runs
      // out. Not alarmed; the rate of `pass_refused` against `pass_spent` is the signal.
      logLine('pass_refused', familyId, { doc: docTag(docId), reason });
      return { spent: false, reason };
    }
    console.error(
      `${PASS_STORE_ERROR_PREFIX}: a document pass could not be spent, so this statement page ` +
        `was CHARGED.\n${PASS_STORE_REMEDIATION}`,
      err
    );
    return { spent: false, reason: 'store_error' };
  }
}

/**
 * Open (or replace) a document's pass after a charged read was COUNTED.
 *
 * An UNCONDITIONAL write: a bean was just counted for this document, so a fresh pass is always
 * owed, and it replaces any earlier one (R3.18). `left = STATEMENT_PAGES[tier]`, TTL one hour.
 *
 * `tier` is what the allowance pre-check resolved for the read that paid. When it is unknown (the
 * allowance is unconfigured, or its store failed open), the pass opens at the TRIAL cap: the fewest
 * free pages, so the unknown case falls toward billing like every other failure here.
 *
 * NEVER THROWS. A failure logs under the alarmed prefix and means the next pages are charged.
 *
 * @returns {Promise<{ opened: boolean, left?: number }>}
 */
export async function openPass({ familyId, docId, tier, now = Date.now(), ddb } = {}) {
  const table = process.env.RATE_TABLE;
  if (!table) return { opened: false };
  if (!familyId || typeof docId !== 'string' || !DOC_ID_RE.test(docId)) return { opened: false };

  const known = typeof tier === 'string' && Object.hasOwn(STATEMENT_PAGES, tier);
  const left = known ? STATEMENT_PAGES[tier] : STATEMENT_PAGES.trial;
  try {
    const { send, commands } = await resolveClient(ddb);
    const { UpdateItemCommand } = commands;
    await send(
      new UpdateItemCommand({
        TableName: table,
        Key: marshalKey(passKey(familyId, docId)),
        UpdateExpression: 'SET #left = :left, #exp = :ttl',
        ExpressionAttributeNames: { '#left': 'left', '#exp': 'expires_at' },
        ExpressionAttributeValues: {
          ':left': { N: String(left) },
          ':ttl': { N: String(Math.floor(now / 1000) + PASS_TTL_SECONDS) },
        },
      })
    );
    logLine('pass_opened', familyId, { doc: docTag(docId), tier: known ? tier : 'unknown', left });
    return { opened: true, left };
  } catch (err) {
    console.error(
      `${PASS_STORE_ERROR_PREFIX}: a document pass could not be opened, so the rest of this ` +
        `statement will be CHARGED page by page.\n${PASS_STORE_REMEDIATION}`,
      err
    );
    return { opened: false };
  }
}
