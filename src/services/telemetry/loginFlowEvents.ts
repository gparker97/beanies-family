/**
 * Typed telemetry facade for the `login-flow` surface (2026-08-28 login rethink).
 *
 * One narrow function per event name, wrapping `logEvent`. No view or service calls
 * `logEvent` with a hand-typed `login-flow` event string — the headline metric
 * (first-try prove success rate) is only trustworthy if payload shapes can't drift per
 * call site.
 *
 * Context discipline: every field below rides on ALREADY-ALLOWLISTED context keys
 * (`action`, `kind`, `detail`, `error_code`, `stage`, `route_path` — see
 * ALLOWED_CONTEXT_KEYS in
 * diagnosticContext.ts), so no store-declaration change ships with this surface. Member
 * NAMES never appear here — ids are truncated to tails where needed, names not at all.
 */

import { logEvent, type LogLevel } from '@/services/telemetry/logEvent';
import type { DurableSaveOutcome } from '@/stores/syncStore';
import type { DeliveryKind } from '@/services/telemetry/deepLinkEvents';
// Type-only, mirroring the `DeliveryKind` import above. `linkMint` decides the hint reason and
// emits nothing itself; importing the type rather than re-declaring it keeps the two in step
// while leaving that file's no-telemetry contract visibly intact.
import type { HintReason } from '@/services/auth/linkMint';

const SURFACE = 'login-flow';

function emit(level: LogLevel, message: string, context: Record<string, unknown>): void {
  logEvent({ level, surface: SURFACE, message, context });
}

/** Which prove methods the single decision engine resolved for a member, and from what. */
export function emitProveMethodsResolved(payload: {
  /** Ordered method kinds, e.g. ['biometric','password']. */
  methods: string[];
  /** Where the person list came from: 'roster' | 'credential-records' | 'open-pod'. */
  rosterSource: string;
  /** Probe failures that degraded a method away (empty when all probes ran clean). */
  errorCode?: string;
  /**
   * Phase 4 straggler signal: a WEB passkey registration exists for the member but
   * the retired method was withheld. Rides `detail` (allowlisted) — measures how
   * many users still lean on the deleted PRF path.
   */
  prfWithheld?: boolean;
  /**
   * Cold credential offers withheld because the envelope could not prove they would
   * work (`'password'` / `'passphrase'`). The counter that says the fail-closed rule is
   * doing something — a non-zero rate alongside zero unlock failures is the fix working.
   */
  suppressed?: string[];
  /** Whether the envelope's capabilities were readable at decision time. */
  capsKnown?: boolean;
}): void {
  const suppressed = payload.suppressed?.length
    ? payload.suppressed.map((k) => `+suppressed:${k}`).join('')
    : '';
  const caps =
    payload.capsKnown === undefined ? '' : `+caps:${payload.capsKnown ? 'known' : 'unknown'}`;
  emit('info', 'prove_methods_resolved', {
    action: 'resolved',
    detail:
      (payload.methods.join(',') || 'none') +
      (payload.prfWithheld ? '+prf-withheld' : '') +
      suppressed +
      caps,
    kind: payload.rosterSource,
    ...(payload.errorCode ? { error_code: payload.errorCode } : {}),
  });
}

/**
 * The envelope's capabilities could not be read, so every credential-specific offer
 * failed closed. Distinguishes "we never tried" from "we tried and it failed" — without
 * it the fail-closed path is invisible and looks identical to a family that genuinely
 * has no password.
 */
export function emitEnvelopeCapabilitiesUnknown(reason: 'not-staged' | 'stage-failed'): void {
  emit('warn', 'envelope_capabilities_unknown', {
    action: 'caps_unknown',
    error_code: reason,
  });
}

/**
 * A re-read changed what the envelope can be opened with — i.e. a credential written on
 * another device was not visible here until now. A DIAGNOSTIC, not a correctness
 * mechanism: capabilities are derived, so the re-read is already reflected.
 *
 * ⚠️ `detail` carries THREE BOOLEANS and nothing else. No kit ids, no member ids, no
 * family id, no counts. This surface fires pre-auth and `detail` is unstructured, so the
 * encoding is fixed here and must not grow a field.
 */
export function emitEnvelopeCapabilitiesChanged(payload: {
  before: { password: boolean; passphrase: boolean; kit: boolean };
  after: { password: boolean; passphrase: boolean; kit: boolean };
}): void {
  const enc = (c: { password: boolean; passphrase: boolean; kit: boolean }) =>
    `p${+c.password}f${+c.passphrase}k${+c.kit}`;
  emit('warn', 'envelope_capabilities_changed', {
    action: 'caps_changed',
    detail: `${enc(payload.before)}->${enc(payload.after)}`,
  });
}

/** Outcome of one prove attempt — emitted on success too, so the RATE is measurable. */
export function emitProveOutcome(payload: {
  method: string; // 'biometric' | 'password' | 'tap-through' | ...
  ok: boolean;
  /** 'cancelled' for a user-dismissed prompt; an error name otherwise. */
  errorCode?: string;
  /** 0 = first-offered method; >0 = the user fell back N times before this attempt. */
  fallbackDepth: number;
}): void {
  emit(payload.ok ? 'info' : 'warn', 'prove_outcome', {
    action: payload.ok ? 'ok' : (payload.errorCode ?? 'error'),
    kind: payload.method,
    detail: `depth=${payload.fallbackDepth}`,
    ...(payload.errorCode && !payload.ok ? { error_code: payload.errorCode } : {}),
  });
}

/** The `open` state entered its recovery sub-state instead of a credential surface. */
export function emitOpenFetchRecovery(payload: {
  reason: string; // 'auth' | 'permission' | 'not-found' | 'network' | ...
}): void {
  emit('info', 'open_fetch_recovery', { action: 'recovery', kind: payload.reason });
}

/**
 * A link was minted. ONE emitter for both kinds — the 15-minute device link and the
 * 7-day magic link — because they share a funnel and a second emitter is a second shape
 * that can drift.
 *
 * `ok=false` means the wrap never reached the durable file and the link was WITHHELD
 * (the R2-F15 rule: a QR whose key is not on Drive is a dead QR).
 *
 * ⚠️ RENAMED from `device_link_minted` to `link_minted`. A deliberate, one-time break in
 * event continuity, safe only because the measured baseline was ZERO — the device-link
 * path had never been used in production, not once, so nothing is lost. Any saved
 * CloudWatch query or dashboard on `device_link_*` must move to `link_*`.
 */
/**
 * The facts a mint knows BEFORE it runs.
 *
 * ⚠️ NO `hint` FIELD, AND ITS ABSENCE IS THE DESIGN. Whether a `login_hint` was attached is only
 * known once the mint has returned, while `link_mint_started` fires before it. Putting `hint` in
 * here would mean the start event either carried nothing useful or carried the PREVIOUS mint's
 * value — a stale field that reads as real. So the hint is passed separately, by the one emit
 * that can actually know it. See `mintDetail`.
 */
export interface MintFacts {
  /** Which entry point. `settings` | `profile-menu` | `creation` | `join`. */
  origin: string;
  /** Whether the person minted for themselves or for another member. */
  target: 'self' | 'other';
}

/**
 * The ONE encoder for the mint funnel's `detail` string.
 *
 * Four sites emit this funnel and two of them already hand-built their `detail` inline, so a
 * fifth field would have had to be added in four places and would have drifted the first time
 * one was missed. `detail` is already allowlisted, which is why the new facts ride here instead
 * of becoming context keys: a new key would mean updating `ALLOWED_CONTEXT_KEYS`,
 * `PrivacyInfo.xcprivacy`, the store Data-Safety answers and `privacy.astro`. Avoiding that gate
 * is deliberate.
 *
 * ⚠️ NO EMAIL, NO MEMBER ID, NO NAME, NO TOKEN. Only the enum and the boolean below. This
 * surface fires pre-auth and `detail` is unstructured.
 */
export function mintDetail(facts: MintFacts, hint?: HintReason): string {
  const parts = [`origin=${facts.origin}`, `target=${facts.target}`];
  if (hint) parts.push(`hint=${hint === 'ok' ? 1 : 0}`, `hintreason=${hint}`);
  return parts.join(';');
}

export function emitLinkMinted(payload: {
  kind: 'device' | 'magic';
  ok: boolean;
  errorCode?: string;
  /**
   * Where the mint came from, as `origin=<where>` — `creation`, `join`, `settings`,
   * `profile-menu`. For a magic link it may also record whether it replaced one.
   *
   * Applies to BOTH kinds. It said "magic links only" until the device link gained its
   * own entry points; a device mint now carries an origin too, which is what makes
   * "where do people actually add a device from" answerable.
   */
  detail?: string;
}): void {
  emit(payload.ok ? 'info' : 'warn', 'link_minted', {
    action: payload.ok ? 'minted' : 'publish_failed',
    kind: payload.kind,
    ...(payload.errorCode ? { error_code: payload.errorCode } : {}),
    ...(payload.detail ? { detail: payload.detail } : {}),
  });
}

/**
 * A mint STARTED. The denominator for `link_minted`.
 *
 * ⚠️ WITHOUT THIS, A HANG IS INVISIBLE. `link_minted` fires only on settle, so a mint that
 * never returns emits nothing at all and looks identical in CloudWatch to one nobody
 * attempted. greg's 45-second spinner produced zero events; his stopwatch was the only
 * instrument that could see it.
 */
export function emitLinkMintStarted(payload: { kind: 'device' | 'magic'; detail?: string }): void {
  emit('info', 'link_mint_started', {
    action: 'started',
    kind: payload.kind,
    ...(payload.detail ? { detail: payload.detail } : {}),
  });
}

/**
 * A mint was tapped while one was already running.
 *
 * ⚠️ DELIBERATELY NOT A `link_minted` SETTLE. The mint alarm is
 * `count(link_mint_started) - count(link_minted)`, so a settle with no matching start makes
 * that expression negative — and a second tap is exactly what someone does to a mint that
 * appears hung, i.e. it would break the alarm in the one case it exists for.
 */
export function emitLinkMintReentered(payload: {
  kind: 'device' | 'magic';
  detail?: string;
}): void {
  emit('warn', 'link_mint_reentered', {
    action: 'reentered',
    kind: payload.kind,
    ...(payload.detail ? { detail: payload.detail } : {}),
  });
}

/**
 * A link was redeemed — or refused — on the receiving device.
 *
 * ⚠️ `ok: true` fires from the login machine's single `done` branch, NOT from the
 * redeem itself. `useJoinFlow`'s own comment explains why: `link-ready` hands off to the
 * standard login machine, which still has to show a picker and prove a PIN, so counting
 * a success there "would look healthy during exactly the failure it exists to surface".
 * That is also what finally gives the DEVICE link a denominator, which it has never had.
 */
export function emitLinkRedeemed(payload: {
  kind: 'device' | 'magic';
  ok: boolean;
  errorCode?: string;
}): void {
  emit(payload.ok ? 'info' : 'warn', 'link_redeemed', {
    action: payload.ok ? 'ok' : 'failed',
    kind: payload.kind,
    ...(payload.errorCode ? { error_code: payload.errorCode } : {}),
  });
}

/**
 * ⚠️ NO join-started / join-completed emitter here, deliberately. `joinStepEvents.ts`
 * already owns the join funnel on the `join-flow` surface: `watchJoinSteps` emits EVERY
 * step transition and `emitJoinCompleted` is already called at the end of a successful
 * join. A CloudWatch sweep that looked only at `login-flow` concluded the join funnel
 * was uninstrumented; it is not, it is on the other surface. Adding a parallel pair here
 * would have been two shapes for one funnel — the exact drift this facade exists to stop.
 * Magic-link vs device-link vs invite is distinguished by `kind` on `emitLinkRedeemed`.
 */

/** The person picker rendered from credential records because the roster was missing. */
export function emitRosterFallbackUsed(): void {
  emit('warn', 'roster_fallback_used', { action: 'fallback' });
}

/** One sign-out ran. Confirms no tier ever revokes; local token deletion only on 2-untrusted/3/start-over. */
export function emitSignoutTier(payload: {
  tier: 'switch-person' | 'sign-out' | 'sign-out-clear' | 'cleared-elsewhere' | 'start-over';
  trusted: boolean;
  tokensKept: boolean;
}): void {
  emit('info', 'signout_tier', {
    action: payload.tier,
    kind: payload.trusted ? 'trusted' : 'untrusted',
    detail: payload.tokensKept ? 'tokens-kept' : 'tokens-cleared',
  });
}

/**
 * Where the person was told their family's cached data is STILL in this browser (#100):
 * a delete another tab could not release in time. The user-visible outcome, counted
 * separately from `docClient.clearCache`'s worker-level `delete-blocked`, because the
 * toast type is `warning`, which never auto-reports.
 */
export function emitCacheKept(
  kind:
    | 'sign-out'
    | 'sign-out-clear'
    | 'clear-data'
    | 'forget-family'
    | 'delete-family'
    | 'evicted'
    | 'start-over'
): void {
  emit('warn', 'cache_kept', { action: 'cache_kept', kind });
}

/**
 * The Settings "Disconnect Google everywhere" action ran — the ONLY revoke site left.
 * Emitted once, just before the revoke, after the save-first probe: `detail` says whether the
 * device was clean or the person chose to discard unsaved work, and `errorCode` carries the
 * probe's save-failure cause when there was one. Keep is the confirm's own
 * `unsaved_discard_declined kind=disconnect-google`, never this event.
 */
export function emitExplicitRevokeUsed(detail: 'clean' | 'discarded', errorCode?: string): void {
  emit('warn', 'explicit_revoke_used', {
    action: 'explicit_revoke',
    detail,
    ...(errorCode ? { error_code: errorCode } : {}),
  });
}

/** The roster-cache refresh failed (non-fatal; picker degrades to credential records). */
export function emitRosterRefreshFailed(errorCode: string): void {
  emit('warn', 'roster_cache_refresh_failed', {
    action: 'refresh_failed',
    error_code: errorCode,
  });
}

/**
 * A recovery-kit redemption reached a terminal state.
 *
 * Moved onto the facade because it had been hand-typed at three `logEvent` call sites in
 * `LoadPodView` — and, more to the point, TWO of its terminal branches emitted nothing at
 * all: the decrypt failure after a kit that unwrapped fine, and the handler's outer
 * `catch`, which was `console.error` only. So a kit that opened the envelope and then
 * failed to open the pod was invisible in the firehose, which is precisely the case this
 * issue exists to understand.
 *
 * Emitted on the SUCCESS path too, so a redemption *rate* is measurable rather than a
 * failure count.
 */
export function emitKitRedeemed(payload: {
  outcome: 'ok' | 'accepted-pod-open' | 'failed' | 'decrypt-failed' | 'redeem-threw';
  errorCode?: string;
}): void {
  const ok = payload.outcome === 'ok' || payload.outcome === 'accepted-pod-open';
  emit(ok ? 'info' : 'warn', 'kit_redeemed', {
    action: payload.outcome,
    ...(payload.errorCode ? { error_code: payload.errorCode } : {}),
  });
}

/**
 * Someone arrived on a cold surface that asks them to get back into a beanpod.
 *
 * This is the DENOMINATOR the headline metric has never had. `magicLink.ts:5-9` records
 * that 6 of 22 families redeemed a kit on a cold device — but with no count of how many
 * families reached a cold surface at all, "27%" cannot be compared before and after this
 * change. `kind` carries which surface, which is what separates the cold-phone case from
 * the cold-laptop one.
 */
export function emitColdUnlockStarted(payload: { surface: string }): void {
  emit('info', 'cold_unlock_started', { action: 'started', kind: payload.surface });
}

/** They left a cold surface without getting in. The other half of the denominator. */
export function emitColdUnlockAbandoned(payload: { surface: string }): void {
  emit('warn', 'cold_unlock_abandoned', { action: 'abandoned', kind: payload.surface });
}

/**
 * A device-approval request was displayed by a cold device (W4 / pull mode).
 *
 * Paired with `emitDeviceApprovalOutcome` so the drop-off between "showed a code" and
 * "was let in" is measurable — that gap is the whole question for this flow.
 */
export function emitDeviceApprovalRequested(): void {
  emit('info', 'device_approval_requested', { action: 'requested' });
}

/**
 * Every way a device approval can end, from BOTH sides of it.
 *
 * ⚠️ TWO ACTORS, ONE EVENT, AND THE TYPE IS WHAT KEEPS THEM STRAIGHT. The cold device that
 * ASKED and the signed-in device that ANSWERED both end up here, and their vocabularies do
 * not overlap: only a requester can be `expired` (its own window ran out), only an approver
 * can be `published`. Splitting into two event names was considered and rejected — the
 * approver's five failure codes already live on this event, so a split would either strand
 * them or force a migration for no operational gain.
 *
 * `side` is a COMPILE-TIME DISCRIMINANT ONLY and is never emitted, so no new context key
 * ships and no store data-collection declaration changes. Its whole job is that an approver
 * emission does not compile without `delivery`, and a requester emission does not compile
 * with it.
 */
export type RequesterErrorCode =
  | 'no_pending'
  | 'payload'
  | 'decrypt'
  // The family's document revokes the approval (stale-file protection R5.23).
  | 'revoked'
  | 'poll_failed'
  | 'qr_unavailable'
  | 'request_failed';

export type ApproverErrorCode =
  | 'no_family_key'
  | 'request_dismissed'
  | 'request_superseded'
  | 'gate_declined'
  | 'publish_failed'
  | 'approve_threw'
  | 'timeout'
  | 'unknown';

export type DeviceApprovalOutcomeEvent =
  | { side: 'requester'; outcome: 'ok' | 'expired' | 'failed'; errorCode?: RequesterErrorCode }
  | {
      side: 'approver';
      outcome: 'published' | 'unconfirmed' | 'rejected' | 'abandoned' | 'failed';
      /**
       * How the key reached the approver.
       *
       * ⚠️ THIS FIELD REPLACED `approval_interstitial_dismissed`, WHICH WAS THE ONLY SIGNAL
       * THAT COULD EVER REVEAL A LIVE PHISHING ATTEMPT. That event counted people backing
       * out of a blocking "did you actually scan this?" step; the step is now a warning
       * callout inside the compare panel, so there is nothing left to back out OF.
       *
       * It is replaced by two things that are strictly more informative. First, this field:
       * because it rides on EVERY approver outcome, per-transport rejection AND success
       * rates are now computable, which the old event could never do — it had no
       * denominator. Second, `outcome: 'rejected'` with `kind` anything other than
       * `in-app-scan` is the direct successor signal: someone was handed a link they did not
       * scan and DELIBERATELY DECLINED IT. A rise there means the same thing a rise in the
       * old event meant. If deep links dominate legitimate approvals and rejections stay at
       * zero, the warning is friction and should be deleted rather than left to be tapped
       * through.
       *
       * ⚠️ `'rejected'` MEANS THE REJECT BUTTON, AND ONLY THAT — which is why `'abandoned'`
       * exists beside it. Backing out of the PIN pad, mistyping it, being interrupted, or
       * hitting a gate that could not run are all common and none of them is a judgement
       * about the request; they used to land on `'rejected'` and would have swamped the one
       * number this trade is supposed to be decided by. Do not merge them back, and do not
       * write the phishing query as `action = 'rejected'` without meaning the button.
       */
      delivery: DeliveryKind | null;
      errorCode?: ApproverErrorCode;
    };

/** How a device-approval attempt ended. Emitted on success too, so rates are measurable. */
export function emitDeviceApprovalOutcome(event: DeviceApprovalOutcomeEvent): void {
  const isSuccess = event.outcome === 'ok' || event.outcome === 'published';
  emit(isSuccess ? 'info' : 'warn', 'device_approval_outcome', {
    action: event.outcome,
    ...(event.errorCode ? { error_code: event.errorCode } : {}),
    ...(event.side === 'approver' && event.delivery ? { kind: event.delivery } : {}),
  });
}

// ─── Inbound deep links (`inboundLinkBridge`) ────────────────────────────────
//
// ⚠️ THIS GROUP DELIBERATELY BREAKS THE FACADE'S NAMING CONVENTION, and that is not an
// oversight to tidy. Every other function here passes the event name as `message`. These
// four keep the PROSE `message` and snake_case `action` pair the bridge has always
// shipped, because both strings are load-bearing in different places: `action` is what the
// CloudWatch filters and `docs/plans/2026-09-18-device-approval-deeplink-notification.md`
// key on, and `message` is what `logEvent`'s rate limiter buckets on (`logEvent.ts:85-86`,
// `key = surface::normalizeMessage(message)`). Renaming either is a silent observability
// break for zero user benefit. They live on the facade anyway so the payload SHAPES cannot
// drift per call site, which is the rule's actual purpose.

/** A deep link passed the origin and path gates and was handed to the router. */
export function emitInboundLinkRouted(payload: { routePath: string }): void {
  emit('info', 'inbound link routed', {
    action: 'inbound_link_routed',
    route_path: payload.routePath,
  });
}

/**
 * A deep link was rejected before it could drive any app state.
 *
 * ⚠️ THE TWO REASONS GET DIFFERENT `message` STRINGS ON PURPOSE, and this function derives
 * both `level` and `message` from `errorCode` rather than accepting them. One shared
 * message would put both reasons in ONE 50-events-per-minute rate bucket
 * (`logEvent.ts:85-86`), so a device tapping look-alike links could suppress the one
 * genuinely anomalous `foreign-origin` warn — burying the signal this event exists to
 * raise. Separate messages give separate buckets and separate levels while `action` stays
 * single-valued, so the CloudWatch query is still one filter on
 * `action = 'inbound_link_ignored'` with `error_code` as the breakdown.
 */
export function emitInboundLinkIgnored(payload: {
  errorCode: 'path-not-claimed' | 'foreign-origin';
}): void {
  const foreign = payload.errorCode === 'foreign-origin';
  emit(
    foreign ? 'warn' : 'info',
    foreign
      ? 'inbound link from a foreign origin; ignored'
      : 'inbound link path not routable; ignored',
    // ⚠️ NO `route_path` ON EITHER REASON. Both branches reject a URL we did not mint, so
    // the path is attacker-supplied free text in both — and `route_path` is an allowlisted
    // field declared to Apple and Google as collected Diagnostics. `deepLinkEvents.ts`
    // records the incident where untrusted URL content leaked into exactly this field.
    // The value of these events is their RATE; the tripwire test names the path.
    { action: 'inbound_link_ignored', error_code: payload.errorCode }
  );
}

/** `new URL()` threw. Not actionable, but a silent return is how "the link did nothing" becomes untriageable. */
export function emitInboundLinkUnparseable(): void {
  emit('warn', 'inbound link was not a parseable URL', { action: 'inbound_link_unparseable' });
}

/** The launch URL had already been consumed by an earlier JS context; not replayed. */
export function emitLaunchUrlReplaySuppressed(): void {
  emit('info', 'launch url already consumed; not replaying', {
    action: 'launch_url_replay_suppressed',
  });
}

// ── Device trust + the sign-out kit guard (2026-09-23) ─────────────────────────────

export type DeviceTrustSource = 'create' | 'join' | 'prompt' | 'settings' | 'signout-tick';

/**
 * The device's trust flag was written (success path only; the single failure record is
 * the error toast's report, `device_trust_set_failed`). `was` is read BEFORE the write:
 * `create`/`join` with `was:declined` counts how often create or join overrides an
 * explicit "don't trust" made on this device for another family.
 */
export function emitDeviceTrustSet(payload: {
  source: DeviceTrustSource;
  trusted: boolean;
  was: 'trusted' | 'declined' | 'unset';
}): void {
  emit('info', 'device_trust_set', {
    action: payload.source,
    kind: payload.trusted ? 'on' : 'off',
    detail: `was:${payload.was}`,
  });
}

/**
 * A post-sign-in auth prompt was shown. `slotBypassed` is true when the prompt is the
 * unpreemptable trust question and another surface already held the interruption slot.
 * "Always ask" is measurable from this: every untrusted first sign-in produces a
 * `kind: 'trust'` shown event.
 */
export function emitAuthPromptShown(id: string, slotBypassed: boolean): void {
  emit('info', 'auth_prompt_shown', {
    action: 'shown',
    kind: id,
    detail: slotBypassed ? 'slot:bypassed' : 'slot:claimed',
  });
}

/**
 * One confirmed menu sign-out was checked against the kit guard. `trusted` is the trust
 * the user CHOSE on the confirm's tick (the guard is decided before the tick is applied).
 */
export function emitKitGuard(payload: {
  shown: boolean;
  tier: 'sign-out' | 'clear';
  trusted: boolean;
  via: 'saved' | 'acknowledged' | 'legacy' | 'none';
  passphrase: boolean;
}): void {
  emit('info', 'kit_guard', {
    action: payload.shown ? 'shown' : 'skipped',
    kind: payload.tier,
    detail: `${payload.trusted ? 'trusted' : 'untrusted'}+via:${payload.via}+pp:${payload.passphrase ? 1 : 0}`,
  });
}

/** How a shown kit guard was resolved. `sign_out_anyway` is the one to alert on later. */
/** `superseded`: another tab cleared the family while the guard was open (#100), so the
 * guard closed without the person choosing anything. Kept apart from `cancelled`. */
export function emitKitGuardOutcome(
  outcome: 'kit_saved' | 'sign_out_anyway' | 'cancelled' | 'superseded'
): void {
  emit(outcome === 'sign_out_anyway' ? 'warn' : 'info', 'kit_guard_outcome', { action: outcome });
}

/** A confirmed recovery kit did not reach the family file (confirm push or a retry). */
export function emitKitConfirmNotSynced(): void {
  emit('warn', 'kit_confirm_not_synced', { action: 'kit_confirm_not_synced' });
}

/**
 * One outcome event for invalidating a recovery kit from Manage Kits (tracker #99), in
 * the `reauth_outcome` / `kit_redeemed` shape: the outcome in `action`, the refusal in
 * `error_code`, the push result on `save_status` (as `removal_not_published` does). `kind`
 * separates a plain Invalidate from the Replace-the-last-kit flow. No kit or member ids:
 * `count` is the live kits remaining, which is what the last-kit rate is read from.
 */
export function emitKitInvalidateOutcome(payload: {
  outcome: 'invalidated' | 'refused' | 'not_synced';
  kind: 'invalidate' | 'replace';
  errorCode?: 'not_authorized' | 'last_kit' | 'no_envelope' | 'error' | 'confirm_not_synced';
  saveStatus?: DurableSaveOutcome;
  liveRemaining?: number;
  /**
   * Whether the remote was merged in before the last-kit guard ran. `false` means the
   * guard counted a possibly stale envelope (offline, slow Drive); carried as
   * `detail: 'unobserved'` so a later lock-out report can tell fresh from stale.
   */
  observed?: boolean;
}): void {
  emit(payload.outcome === 'invalidated' ? 'info' : 'warn', 'kit_invalidate_outcome', {
    action: payload.outcome,
    kind: payload.kind,
    ...(payload.errorCode ? { error_code: payload.errorCode } : {}),
    ...(payload.saveStatus ? { save_status: payload.saveStatus } : {}),
    ...(payload.liveRemaining !== undefined ? { count: payload.liveRemaining } : {}),
    ...(payload.observed === false ? { detail: 'unobserved' } : {}),
  });
}
