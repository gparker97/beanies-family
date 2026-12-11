/**
 * The magic-bean meter, as two verbs.
 *
 * WHY A SEAM AND NOT FIVE INSERTIONS
 * `index.mjs` is one linear validate-then-call function and its own comment says why that
 * matters: "keeping this validation section flat is why it stays readable". The meter needs to
 * act at five points — consume a grant before the upstream call, pass a kind hint into the
 * prompt, tighten the shape check, count, and issue a grant — each knowing which table, which
 * attribute, and in what order. Five scattered touch points in a 320-line handler is the shape
 * that half-updates. So the handler learns `openRead` and `closeRead`, and everything else
 * lives behind them.
 *
 * The ordering invariant that must never be lost — count BEFORE grant, grant only if the count
 * landed — is enforced inside `closeRead`, where it can be unit-tested without a handler
 * fixture.
 */

import { COUNT_FAILED_PREFIX, COUNT_SKIPPED_PREFIX, countUsage } from './countUsage.mjs';
import { USAGE_ATTRS } from './ddb.mjs';
import { ALLOWANCE_CONFIG_ERROR_PREFIX, ALLOWANCE_STORE_ERROR_PREFIX } from './allowance.mjs';
import {
  PASS_OPENING_TASKS,
  PASS_SPENDING_TASK,
  PASS_STORE_ERROR_PREFIX,
  openPass,
  spendPass,
} from './documentPass.mjs';
import {
  GRANT_MISMATCH_PREFIX,
  refusalAllowsHint,
  GRANT_SIZE_MISMATCH_PREFIX,
  SHARE_KINDS,
  consumeGrant,
  issueGrant,
  sourceFingerprint,
  validateCorrection,
  validateCorrectionToken,
} from './correctionGrant.mjs';

// One import site for both arms. `sourceFingerprint` is re-exported here rather than imported
// straight from `correctionGrant.mjs` by the handler, because `openRead` stopped taking a
// `source` (#49) and the caller that still HAS the plaintext now has to hash it itself.
export { SHARE_KINDS, sourceFingerprint, validateCorrection, validateCorrectionToken };
// The document-pass envelope parser (WP3), from the same import site, so both arms validate
// `doc` with one function.
export { parseDoc } from './documentPass.mjs';

/**
 * ⚠️ The log prefixes that have a CloudWatch metric filter. `meter.test.mjs` asserts each of
 * these appears verbatim in `modules/ai-extract/main.tf`.
 *
 * This map is ONLY the alarming ones. `[ai-extract] ok task=` and the limiter's
 * `rate_limited limit=` are triage lines with no filter; an "every prefix the Lambda logs"
 * assertion would fail on those and then get weakened to nothing.
 */
export const ALARMING_PREFIXES = Object.freeze({
  // ⚠️ IMPORTED, never re-typed. These used to be fresh literals, so `meter.test.mjs` asserted
  // the COPIES against terraform: changing the string a `console.error` actually emits left
  // every test green while the metric filter matched nothing — an alarm that silently stopped
  // firing, which looks exactly like an alarm with nothing to report.
  countFailed: COUNT_FAILED_PREFIX,
  countSkipped: COUNT_SKIPPED_PREFIX,
  grantMismatch: GRANT_MISMATCH_PREFIX,
  grantSizeMismatch: GRANT_SIZE_MISMATCH_PREFIX,
  // #95: the allowance pre-check failed open, so managed reads are going through unchecked.
  allowanceStoreError: ALLOWANCE_STORE_ERROR_PREFIX,
  // #120: AI_FULL_ALLOWANCE_PER_DAY is unset or malformed, so the Full allowance fell back.
  allowanceConfigError: ALLOWANCE_CONFIG_ERROR_PREFIX,
  // WP3: a document pass could not be spent or opened, so statement pages are being charged.
  passStoreError: PASS_STORE_ERROR_PREFIX,
});

/**
 * Decide, before the model runs, whether this read is free and what kind it is correcting.
 *
 * Called immediately before the upstream fetch — AFTER every pre-model refusal (401/413/400/429)
 * has already returned. Before the model is what stops two concurrent replays both getting a
 * free read; after the refusals is what stops a rate-limited or malformed correction silently
 * spending its grant on a request that never reached a model.
 *
 * ⚠️ A grant spent on a read that then FAILS is not given back, and that is a decision rather
 * than an omission. An earlier version refunded in the handler's `finally`; because a grant is
 * bound to the family and the document but NOT to a task, that turned the wrong-kind
 * 502 into an unbounded loop of free, uncounted, billable model calls — a meter bypass strictly
 * worse than the cost it removed. It also could not help the person it refunded: the banner
 * closes its host review modal before the re-read starts, so by the time a refund lands there is
 * no surface left to spend it from. The accepted trade stands: a correction lost to an upstream
 * failure costs the family a bean on the retry, and the fences stay simple enough to reason about.
 *
 * ⚠️ Takes `srcHash`, NOT `source`. The sealed arm (#49) forwards ciphertext and has no source to
 * fingerprint, so the hash is computed by whoever DOES have the plaintext: the legacy arm calls
 * `sourceFingerprint(source)` itself, the sealed arm reads it off the envelope. Deliberately one
 * parameter with one meaning rather than accepting either — a dual-mode signature would make this
 * shared meter the place where two transport arms became visible, which is exactly where that
 * knowledge must not leak to.
 *
 * ⚠️ THE DOCUMENT PASS (WP3) IS SPENT HERE TOO, for the same two placement reasons: after the
 * refusals (a rate-limited page must not spend one) and before the model (two concurrent pages
 * cannot both spend the last one, because the spend is one conditional write). Only for a read
 * with NO correction, a `docId`, and `task === 'statement'`. A spent pass is not given back if the
 * read then fails, exactly like a grant. A pass that cannot be spent (none, exhausted, expired, or
 * a store error) leaves the read on the normal CHARGED path: it fails toward billing.
 *
 * @returns {{ free: boolean, passSpent: boolean, reason: string|undefined, kindHint: string|undefined, srcHash: string|null, srcBytes: number|null, arm: string|null, docId: string|null, wasCorrection: boolean }}
 */
export async function openRead({
  familyId,
  srcHash = null,
  /**
   * The SIZE the Lambda measured for this read's SOURCE. Required on BOTH arms.
   *
   * ⚠️ It is not the request body, and the difference is not cosmetic: the correction re-read
   * carries an extra `correction` field the paid read did not, so measuring the envelope put
   * every short text share outside its own ±5% band. The legacy arm measures the source's own
   * length; the sealed arm measures the ciphertext. See `arm` below for why those two must never
   * be compared with each other.
   *
   * ⚠️ This is the unforgeable half of the sealed arm's source binding. `srcHash` there is
   * client-supplied, so on its own it can be forged to buy a free EXPENSIVE read with a cheap
   * one. See GRANT_BYTES_TOLERANCE in correctionGrant.mjs.
   */
  srcBytes = null,
  /**
   * Which arm measured `srcBytes`: `'legacy'` or `'sealed'`. Required, because the two measure
   * different quantities (the source's own length vs the sealed ciphertext) and a grant earned under one
   * must never be spent against the other's number. See the ARM note in correctionGrant.mjs.
   */
  arm = null,
  correction,
  /**
   * The validated document id from the envelope's `doc.id` (`parseDoc`), or null. Carried on the
   * read so `closeRead` can open a pass after the bean is counted.
   */
  docId = null,
  /** The request's task label. Only `PASS_SPENDING_TASK` may spend a pass. */
  task,
  now = Date.now(),
  ddb,
} = {}) {
  if (!correction) {
    // ⚠️ `task` is client-supplied on the sealed arm. The fence is that only `statement` spends,
    // and only after a bean was COUNTED for this family and document opened the pass: the most a
    // modified client gains is the tier cap of reads per bean, which is what a statement costs.
    const passSpent =
      docId !== null && task === PASS_SPENDING_TASK
        ? (await spendPass({ familyId, docId, now, ddb })).spent
        : false;
    return {
      free: false,
      passSpent,
      kindHint: undefined,
      srcHash,
      srcBytes,
      arm,
      docId,
      wasCorrection: false,
    };
  }

  const verdict = await consumeGrant({ familyId, correction, srcHash, srcBytes, arm, now, ddb });
  return {
    free: verdict.free,
    // A correction never spends a pass, and `docId: null` below means it can never open one.
    passSpent: false,
    // WHY the grant was not spent, so the handler can tell a genuine refusal from the kill
    // switch and from a store outage. Those three must not share an outcome: only the first
    // means "do not read this".
    reason: verdict.reason,
    // ⚠️ The hint is honoured when a grant was spent, OR when the grant could not be honoured
    // for a reason that is OUR doing and a client cannot manufacture — see
    // `GRANT_REFUSAL_POLICY`. Anything else gets no hint, because accepting one unconditionally
    // lets any client bias every extraction by sending a token that does not exist, which is
    // the "what IS this?" guess the one-surface work exists to remove.
    //
    // ⚠️ THE SECOND CLAUSE IS NOT OPTIONAL. Without it a soft refusal produces the worst of
    // both: the family is CHARGED and the model gets no hint, so at temperature 0 on the same
    // bytes it returns the same wrong answer. A plain 409 is kinder than that, because it at
    // least charges nothing. Soft-refusing and dropping the hint is a combination that should
    // not exist; the policy table is what keeps the two decisions together.
    kindHint: verdict.free || refusalAllowsHint(verdict.reason) ? correction.to : undefined,
    srcHash,
    srcBytes,
    arm,
    docId: null,
    wasCorrection: true,
  };
}

/**
 * Tasks the family is never charged for, each with the largest SOURCE (`read.srcBytes`) that is
 * still free. A read of one of these tasks is counted on `USAGE_ATTRS.freeTask`, not `charged`.
 *
 * ⚠️ WHY A SIZE BOUND. On the sealed arm `task` is a client-supplied label this Lambda cannot
 * verify: the body is ciphertext. So "dedupe" alone cannot make a read free, or anyone holding the
 * bundle's api key could label a 1 MB statement read "dedupe". The bound is the part a caller
 * cannot lie about: `srcBytes` is what THIS Lambda measured. A tampered client can still get
 * SMALL free reads; the accepted controls are this bound, the unchanged per-family and per-IP rate
 * limits (which count free reads too), and the visible `f` counter in `pull_ai_usage.mjs`.
 *
 * `dedupe` (#116, ✨ Find Duplicates) — the client caps the serialized line payload at
 * `DEDUPE_MAX_PAYLOAD_BYTES` = 8,000 UTF-8 bytes (`src/composables/useFindDuplicates.ts`). The
 * sealed request the Lambda measures is `JSON.stringify({ model, messages, temperature })` of
 * the real dedupe prompt, plus EHBP's 4-byte length prefix and 16-byte AEAD tag. Worst case:
 *   · the payload is re-escaped inside the request JSON, and a payload made of `"` and `\` doubles
 *     (each becomes `\"` / `\\`), so at most 2 × 8,000 = 16,000 bytes;
 *   · the fixed prompt and request wrapper (system text, JSON shape, fence, instruction,
 *     `temperature`) measured 2,000 bytes on 2026-09-30 (PROMPT_VERSION 2026-09-30.1);
 *   · the model id, assumed ≤ 128 bytes (today's `gemma4-31b` is 10), and the seal's 20 bytes.
 * 16,000 + 2,000 + 128 + 20 ≈ 18,150 bytes worst case (typical weeks are 4-8 KB sealed), so
 * 24,576 (24 KiB) leaves ~6.4 KB, about a third, for prompt growth.
 *
 * ⚠️ SEALED ARM ONLY. The legacy plaintext arm is charged for every task, `dedupe` included: every
 * client that still calls it predates the sealed arm and so predates ✨ Find Duplicates, so no real
 * dedupe read ever arrives there. A free legacy `dedupe` would only ever serve a tampered caller,
 * and on that arm the bound would be 24 KB of PLAINTEXT sent to the model for nothing.
 * `lambdaContractParity.test.ts` builds the REAL messages from worst-case lines and asserts they
 * fit under this number with margin, so prompt growth fails CI rather than quietly charging.
 */
export const FREE_TASK_MAX_BYTES = new Map([['dedupe', 24_576]]);

/**
 * The line a charged free task logs (see `usageAttrFor`). Exported so the tests assert the string
 * the Lambda actually emits.
 *
 * ⚠️ NOT in `ALARMING_PREFIXES` yet, on purpose: that map is only prefixes with a CloudWatch
 * metric filter in `modules/ai-extract/main.tf` (and `meter.test.mjs` fails otherwise), and no
 * existing filter means this. Borrowing one would page with the wrong runbook (e.g. "usage-count
 * write failed" sends the on-call to DynamoDB permissions). To alarm on it, add a filter +
 * alarm for this exact prefix to main.tf, then add it to `ALARMING_PREFIXES`.
 */
export const FREE_TASK_CHARGED_PREFIX = '[ai-extract] free task charged';

/**
 * Which usage attribute a read is counted on. An early-return ladder, most specific first:
 *   1. a correction the grant paid for → `corrected` (our cost, whatever the task);
 *   1b. a statement page a document pass paid for → `pass` (WP3; the statement's bean was counted
 *      on `n` by the read that opened the pass);
 *   2. a free task on the SEALED arm within its measured size bound → `freeTask`;
 *   3. everything else → `charged`, including a free task on the legacy arm or OVER its bound,
 *      which warns: it is either a client that outgrew the bound (raise it, with the parity
 *      test) or someone borrowing the label.
 *
 * ⚠️ `Number.isFinite`, not a bare `<=`: `srcBytes` defaults to `null`, and `null <= N` is true in
 * JavaScript, so an unmeasured read would otherwise be free.
 */
export function usageAttrFor(read, task) {
  const { attr, warning } = classifyUsage(read, task);
  if (warning) console.warn(`${FREE_TASK_CHARGED_PREFIX}: ${warning}`);
  return attr;
}

/**
 * The ladder above as a pure decision: the attribute, plus the reason a free task is being
 * charged (or none). Split out so the allowance pre-check (#95) can ask "will this read cost a
 * bean?" BEFORE the model without logging the free-task warning twice for one read.
 */
function classifyUsage(read, task) {
  if (read?.free) return { attr: USAGE_ATTRS.corrected };
  // `=== true`, not truthiness: only `openRead`'s own spend result may make a page free.
  if (read?.passSpent === true) return { attr: USAGE_ATTRS.pass };
  const bound = FREE_TASK_MAX_BYTES.get(task);
  if (bound === undefined) return { attr: USAGE_ATTRS.charged };
  if (read?.arm !== 'sealed') {
    return {
      attr: USAGE_ATTRS.charged,
      warning: `not the sealed arm task=${task} arm=${read?.arm}`,
    };
  }
  if (Number.isFinite(read.srcBytes) && read.srcBytes <= bound) {
    return { attr: USAGE_ATTRS.freeTask };
  }
  return {
    attr: USAGE_ATTRS.charged,
    warning: `over its size bound task=${task} bytes=${read.srcBytes} bound=${bound}`,
  };
}

/**
 * Will `closeRead` count this read against the family's allowance (`n`)? The allowance pre-check
 * (#95) runs only when it will: a free correction, a free task and a pass-covered statement page
 * (WP3) spend no bean, so refusing them for being over the allowance would break the promise each
 * makes ("this one is free"; "the statement is one bean").
 *
 * ⚠️ This is why the allowance check sits AFTER `openRead` rather than beside `checkLimits`:
 * whether a correction is free is only known once its grant has been evaluated. A read that is
 * not free consumed nothing in `openRead`, so a refusal after it loses the family nothing.
 */
export function chargesABean(read, task) {
  return classifyUsage(read, task).attr === USAGE_ATTRS.charged;
}

/**
 * Count the read, then issue a correction grant if one is warranted.
 *
 * Awaited before the 200 returns. Lambda freezes the execution environment the moment the
 * handler returns, so a fire-and-forget write frequently never lands AND never logs its own
 * failure — a silent, unalertable undercount.
 *
 * ⚠️ WHERE THE BEAN IS SPENT DIFFERS BY ARM, and the difference is user-visible (#49).
 *
 * On the LEGACY arm this is called after the answer has been parsed and shape-checked, so a read
 * that produced nothing usable is counted in neither column.
 *
 * On the SEALED arm the Lambda cannot read the answer at all, so it is called on any successful
 * response from the enclave. A model that returns unparseable JSON therefore COSTS A BEAN there,
 * where today it costs nothing. That is a real, small regression and it was accepted knowingly:
 * every alternative routes through the client declaring "that did not parse", and a
 * client-declared refund is a meter bypass by construction. The rule on the sealed arm is "a bean
 * is spent when the enclave answered", not "when we could read the answer". Timeouts and refusals
 * still cost nothing on both arms, because a non-200 upstream never reaches here.
 *
 * ⚠️ It takes no `result`. It used to derive `resultKind` for the grant's kind-binding, which #49
 * removed because the sealed arm has no result to read. Do not reintroduce the parameter for the
 * legacy arm's benefit: a grant that behaved differently depending on which arm issued it is a
 * far worse thing to reason about than the guard that was lost.
 *
 * ⚠️ THE DOCUMENT PASS OPENS HERE (WP3), under the same ordering invariant as the grant: count
 * BEFORE pass, and a pass only if the count landed. An uncounted read must not buy free pages. It
 * opens only for a CHARGED read (never a correction, a free task or a pass-covered page) that
 * carried a document id and whose task is in `PASS_OPENING_TASKS`, which keeps a modified client
 * from getting extra reads per bean out of any other read type.
 *
 * `tier` is the allowance tier the arm's pre-check resolved for this read (undefined when the
 * pre-check did not run or failed open). It decides two things: the basic-only usage attribute
 * (R3.23, in `countUsage`) and the pass size (`openPass`, which falls to the trial cap when unknown).
 *
 * @returns {{ token: string }|undefined} spread into the 200 body as `correction`.
 */
export async function closeRead(read, { familyId, task, tier, now = Date.now(), ddb } = {}) {
  // A free read still gets RECORDED, on its own attribute. `n` is what an allowance is spent
  // against; `c`, `f` and `p` are our cost, not the family's. See `usageAttrFor`.
  const attr = usageAttrFor(read, task);
  const counted = await countUsage({ familyId, attr, tier, now, ddb });

  if (
    counted &&
    attr === USAGE_ATTRS.charged &&
    !read?.wasCorrection &&
    typeof read?.docId === 'string' &&
    PASS_OPENING_TASKS.includes(task)
  ) {
    // Never throws; a failure is logged under the alarmed pass prefix and the next pages are
    // charged. Awaited for the reason `countUsage` is: Lambda freezes the moment we return.
    await openPass({ familyId, docId: read.docId, tier, now, ddb });
  }

  return issueGrant({
    familyId,
    task,
    srcHash: read?.srcHash,
    srcBytes: read?.srcBytes ?? null,
    arm: read?.arm ?? null,
    counted,
    wasCorrection: Boolean(read?.wasCorrection),
    now,
    ddb,
  });
}
