/**
 * Log prefixes that have a CloudWatch metric filter + alarm in `modules/billing/main.tf`.
 *
 * Declared in one place and IMPORTED by the handler, so a test (the ops repo's
 * `infrastructure/__tests__/alarm-prefixes.test.mjs`) can read the Terraform and assert every prefix appears there verbatim. A drifted prefix then
 * fails CI instead of silently disarming an alarm (the ai-extract `meter.mjs` pattern).
 *
 * Every value is the START of a `console.*` line written beside the structured `logLine`
 * decision line of the same name. Change a value here and the Terraform pattern together.
 */
export const WEBHOOK_APPLY_FAILED_PREFIX = '[billing] webhook_apply_failed';
export const UPSTREAM_ERROR_PREFIX = '[billing] billing_upstream_error';
/** A bad Stripe-Signature. One is noise (a probe); the alarm wants several in a few minutes. */
export const WEBHOOK_SIGNATURE_FAILED_PREFIX = '[billing] webhook_signature_failed';
export const WEBHOOK_SECRET_UNSET_PREFIX = '[billing] webhook_secret_unset';
export const MODE_MISMATCH_PREFIX = '[billing] mode_mismatch';
export const CLAIM_FAILED_PREFIX = '[billing] claim_failed';
/** The reconciler could not sync a row, scan the table, or list recent subscriptions. */
export const RECONCILE_FAILED_PREFIX = '[billing] reconcile_failed';
/** The reconciler CHANGED a row: Stripe moved on and no webhook told us. A webhook was lost. */
export const RECONCILE_REPAIRED_PREFIX = '[billing] reconcile_repaired';
/** A sweep stopped early: a page cap or the time budget. The rest waits for the next run. */
export const RECONCILE_TRUNCATED_PREFIX = '[billing] reconcile_truncated';
/** Logged only when the row is SUBSCRIBED: Stripe lists nothing for a paying family. */
export const SYNC_NO_MATCH_PREFIX = '[billing] sync_no_match';
/** A subscribed row whose period ended more than `PERIOD_STALE_GRACE_DAYS` ago, after a sync. */
export const BILLING_ROW_STALE_PREFIX = '[billing] billing_row_stale';
/**
 * A claim saw a SECOND subscription of the family still billing beside its current one (two
 * parents checked out at once). Nothing in the app can end it: a person cancels one in Stripe.
 */
export const DUPLICATE_SUBSCRIPTION_PREFIX = '[billing] duplicate_subscription';

export const ALARMING_PREFIXES = Object.freeze({
  webhookApplyFailed: WEBHOOK_APPLY_FAILED_PREFIX,
  upstreamError: UPSTREAM_ERROR_PREFIX,
  webhookSignatureFailed: WEBHOOK_SIGNATURE_FAILED_PREFIX,
  webhookSecretUnset: WEBHOOK_SECRET_UNSET_PREFIX,
  modeMismatch: MODE_MISMATCH_PREFIX,
  claimFailed: CLAIM_FAILED_PREFIX,
  reconcileFailed: RECONCILE_FAILED_PREFIX,
  reconcileRepaired: RECONCILE_REPAIRED_PREFIX,
  reconcileTruncated: RECONCILE_TRUNCATED_PREFIX,
  syncNoMatch: SYNC_NO_MATCH_PREFIX,
  billingRowStale: BILLING_ROW_STALE_PREFIX,
  duplicateSubscription: DUPLICATE_SUBSCRIPTION_PREFIX,
});

/**
 * The reconciler's HEARTBEAT, the one SILENCE alarm here (the flight-status
 * `CLEANUP_HEARTBEAT_PREFIX` pattern): written last by every sweep that got past its Scan, so a
 * dead schedule, a crashing run or a failed Scan all show up as its absence for 24 hours. Not in
 * `ALARMING_PREFIXES`, which alarm on PRESENCE.
 */
export const RECONCILE_HEARTBEAT_PREFIX = '[billing] reconcile_done';
