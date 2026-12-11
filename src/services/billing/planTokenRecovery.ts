/**
 * Put a paying family's plan token in its family file (#95 WP2, R2.11-R2.13).
 *
 * THE ONE ORCHESTRATOR. Every way a token reaches the file runs through `recoverPlanToken`: the
 * automatic run (the entitlement store's watcher), a Plan page visit, a completed checkout, the
 * page's retry, and a plan link ops emailed (read here from the tab, `readPlanLink`, by every
 * run). Nothing else claims or writes `settings.planToken`.
 *
 * WHY. The token is the family's proof of payment to the billing and AI Lambdas: without it the
 * Customer Portal cannot open and the AI allowance falls back to basic. The billing Lambda hands
 * a token out ONCE and keeps only its hash, so a token that never reached the file (a claim that
 * failed after payment) or that left it (an old build's whole-settings write, S1) is gone unless
 * this device kept something, or ops issues a new one.
 *
 * THE ORDER
 *   1. STORED       an unstored token: a claim returned it, the file write failed or was
 *                   deferred (the family was not the active one);
 *   2. CLAIM        the saved checkout session. A claim that answers with no token, or a terminal
 *                   refusal (`mismatch`, `no_subscription`, `unknown_family`, `invalid_request`, or
 *                   `not_complete` on a session older than a day), DELETES the saved session and
 *                   falls through, so an abandoned checkout is not re-claimed every session.
 *   Steps 3 and 4 act only for a PAID family (stores authoritative, state active, plan known):
 *   3. DEVICE COPY  the token as this device last saw it in the file, when the file has none.
 *                   Skipped while this tab holds a plan link for the family, whichever run comes
 *                   first: the server keeps ONE hash and ops minted the link's token after any
 *                   copy was taken, so a different copy can only be stale, and checking it would
 *                   spend the 15-second refresh throttle the link's check needs;
 *   4. LINK         the plan link ops emailed the paying owner
 *                   (`node scripts/billing-cohort.mjs --issue-token <familyId> --apply`), taken off
 *                   the address bar and held for this tab by `planLink`. Once the server confirms
 *                   it, it is written EVEN OVER a different file token: ops has just made it the
 *                   family's one token. (Restoring the family's own confirmed token buys and
 *                   cancels nothing, so any member's run may land it; only the Plan page itself
 *                   is adults only.)
 *   5. HISTORY      LAST, and like step 3 only while the file has no token and no link waits: the
 *                   values `settings.planToken` has held in this family's document history
 *                   (`pastPlanTokens`, a worker read run at most once per family per session). An
 *                   old build's whole-settings write orphans the token's map but not its change,
 *                   so a device that never kept a copy can still find it. Newest first, each
 *                   confirmed before it is written, ONE per run, the runs chained one per throttle
 *                   window (see ONE RE-RUN); a refused one is never asked again this session. Not
 *                   found after a compaction (the history
 *                   before it is gone), nor on a document that never held the token.
 *
 * FIVE RULES, each enforced in ONE place:
 *   - FAMILY-BOUND WRITE (`land`). Every write is the caller's `setPlanTokenFor(familyId, token)`
 *     (`settingsStore`), which refuses unless that family is the active one. A refused write
 *     leaves the token where it was for that family on this device: a token the server handed out
 *     is kept (`pendingClaim`) BEFORE the write is attempted, a stored candidate is never moved,
 *     and a link stays held until it is settled.
 *   - VERIFY BEFORE WRITE (`trusted`, `verify`). A token the server handed out in THIS run is
 *     written as it is. A stored candidate (the unstored slot, the device copy, a link, a value
 *     from the history) is first checked with `POST /billing/refresh { planToken }` and written
 *     only on `tokenOk: true`, except an unstored token minted in this session when the file has
 *     no token. So an old token can never overwrite a working one. Every `tokenOk: false` is
 *     remembered for the session (`refused`), so no source asks about that token again.
 *   - A LINK IS FOR ONE FAMILY (`runOrder`). A link for a family other than the one whose file is
 *     loaded is turned away with nothing checked or written, and the person is told.
 *   - THE LATCH (`guardedRun`). The automatic run runs once per family per session; the gate is
 *     read before the latch is taken, and every `deferred` exit releases it, in one `finally`: the
 *     family's file is not available (another family active, the file unloaded), or its plan is
 *     not yet known while this device still holds something to land.
 *   - ONE RE-RUN (`stopUnchecked`). A check that could not be made (throttled, or the call failed)
 *     STOPS the run, keeps the candidate, and schedules ONE re-run just past the billing route's
 *     15-second throttle (`RECHECK_DELAY_MS`); a re-run never schedules another. A link is told
 *     it could not be checked only when no re-run is coming to check it. The history step stops
 *     the same way, without asking, when this run has already checked a token (the window is
 *     spent) or its candidate was refused with more left, so each run checks at most one history
 *     candidate; but ITS re-runs chain, one per window, until the list is done or one is accepted.
 *     The chain is bounded by `HISTORY_RERUNS` per family per session (the five-candidate cap,
 *     `PAST_PLAN_TOKENS_LIMIT`, plus two for checks that could not be made), never by the list:
 *     once it is spent, the candidates left count as nothing and the reconnect line shows.
 *
 * Every run for a family is serialised: two concurrent claims could each spend what the other
 * needs. A plain async module: no Vue lifecycle, no store import. The caller passes what it reads
 * (`docToken`, `paid`) and how to write (`setPlanTokenFor`), read again after every await. Never
 * logs a token, a client secret, or a link.
 */
import { claim, refresh, BillingApiError, type RefreshAnswer } from './billingApi';
import {
  clearCheckoutSession,
  clearDeviceCopy,
  clearUnstoredToken,
  hasSavedClaim,
  keptThisSession,
  noteTokenInFamilyFile,
  readCheckoutSession,
  readDeviceCopy,
  readUnstoredToken,
  rememberUnstoredToken,
} from './pendingClaim';
import { clearPlanLink, readPlanLink } from './planLink';
import { logEvent } from '@/services/telemetry';
import { reportError } from '@/utils/errorReporter';
import type { PastPlanTokensResult } from '@/services/automerge/worker/protocol';

const SURFACE = 'entitlement';
/** The Plan page's surface: `claim_ok`, `claim_failed` (which pages) and the plan link events. */
const UI_SURFACE = 'billing-ui' as const;

/** A saved checkout still `not_complete` after this long was abandoned (R2.12). */
export const STALE_SESSION_MS = 24 * 60 * 60 * 1000;

/**
 * When the single re-run after a check that could not be made runs: just past the billing
 * route's 15-second per-family throttle, which a throttled answer does not extend.
 */
export const RECHECK_DELAY_MS = 16_000;

/**
 * The history step's re-runs per family per session, its chain's hard bound: one for each
 * candidate the worker can return (`PAST_PLAN_TOKENS_LIMIT`, 5; not imported, as that module
 * loads Automerge) plus two for checks that could not be made, which keep their candidate.
 */
export const HISTORY_RERUNS = 5 + 2;

/** Claim refusals no retry can fix. `not_complete` joins them once the session is a day old. */
const TERMINAL_CLAIM_CODES: ReadonlySet<string> = new Set([
  'mismatch',
  'no_subscription',
  'unknown_family',
  'invalid_request',
]);

export type RecoveryTrigger = 'auto' | 'plan_page';
export type RecoverySource = 'stored' | 'claim' | 'device_copy' | 'link' | 'history';
/** What a token check is about. */
type Checked = 'stored' | 'device_copy' | 'link' | 'history';
export type RecoveryStep = RecoverySource;
/** The first run of the order, or a delayed re-run (`stopUnchecked`). */
type Attempt = 'first' | 'retry';

/**
 * What this run decided about a plan link, so the person can be told:
 *   - `accepted`      the server confirmed it and it is in the family file;
 *   - `invalid`       the server refused it (or it is malformed): nothing written, link dropped;
 *   - `unchecked`     it could not be checked or written, and no re-run is coming: kept for the
 *                     next run in this tab (a Plan page visit, or the automatic run);
 *   - `wrong_family`  it names another family: nothing checked or written, link dropped.
 */
export type LinkNote = 'accepted' | 'invalid' | 'unchecked' | 'wrong_family';

export type RecoveryOutcome = {
  /** Set when this run dropped the saved checkout session, so the Plan page can say why. */
  claim?: 'already_claimed' | 'refused';
  /** Set when this run decided on a plan link (`LinkNote`). */
  link?: LinkNote;
} & /** The token is in the family file. */ (
  | { outcome: 'recovered'; source: RecoverySource }
  /** A step failed, or a check could not be made, for a reason a later run may not share. */
  | { outcome: 'failed'; step: RecoveryStep }
  /** Nothing to do, or nothing could be tried. */
  | { outcome: 'nothing' }
  /**
   * Put off, with what this device holds kept for a later run: the family's file is not
   * available now (another family is active, or it is unloaded), or its plan is not yet known.
   */
  | { outcome: 'deferred' }
  /** The automatic run already ran for this family this session. */
  | { outcome: 'latched' }
);

export interface RecoveryArgs {
  familyId: string;
  trigger: RecoveryTrigger;
  /**
   * The token in this family's file NOW: `null` absent, `undefined` the file is not loaded or
   * the family is no longer the active one.
   */
  docToken: () => string | null | undefined;
  /** Stores authoritative, state `active`, plan known, family active. Read before each paid step. */
  paid: () => boolean;
  /**
   * `settingsStore.setPlanTokenFor`: `'family_not_active'` (nothing written) unless `familyId`
   * is the active family; throws when the write fails.
   */
  setPlanTokenFor: (familyId: string, token: string) => Promise<'written' | 'family_not_active'>;
  /**
   * `docClient.findPastPlanTokens`: the values `settings.planToken` has held in this family's
   * document history, read in the worker. Asked only by the last step, at most once per family
   * per session (`searched`).
   */
  pastPlanTokens: (familyId: string) => Promise<PastPlanTokensResult>;
  /** The outcome of each delayed re-run this run led to: one, or the history's chain. */
  onLateOutcome?: (outcome: RecoveryOutcome) => void;
  /** Injectable clock (tests). */
  now?: () => number;
}

const NOTHING: RecoveryOutcome = { outcome: 'nothing' };
const DEFERRED: RecoveryOutcome = { outcome: 'deferred' };

/** What one token check (`verify`) found. */
type Verdict =
  | { kind: 'ok' }
  | { kind: 'bad' }
  /** A definite answer that says nothing about the token (`no_row`, or no `tokenOk`). */
  | { kind: 'unknown' }
  /** Not checked: `failure` is the thrown error, or `null` when throttled. */
  | { kind: 'unchecked'; failure: unknown };

const OK: Verdict = { kind: 'ok' };

/** Families the automatic run has run for this session (released only by `guardedRun`). */
const autoRan = new Set<string>();
/** Each family's pending re-run (at most one at a time; only the history's re-runs chain). */
const rechecks = new Map<string, ReturnType<typeof setTimeout>>();
/** The history re-runs each family has had scheduled this session (at most `HISTORY_RERUNS`). */
const historyReruns = new Map<string, number>();
/** The tail of each family's serialised runs. */
const chains = new Map<string, Promise<unknown>>();
/** Failed claims per family this session: a Plan page's second failure pages. */
const claimFailures = new Map<string, number>();
/** Each family's history candidates, newest first, once its one search this session is done. */
const searched = new Map<string, string[]>();
/** Tokens the server refused (`tokenOk: false`) this session, per family: never asked again. */
const refused = new Map<string, Set<string>>();

/** Run the recovery order. Never throws; every failure is classified and logged. */
export function recoverPlanToken(a: RecoveryArgs): Promise<RecoveryOutcome> {
  if (a.trigger === 'auto') {
    // Read BEFORE the latch is taken: the watcher calls on every token change, and a call with
    // nothing to do must not use up the session's one run.
    if (!autoGate(a)) return Promise.resolve(NOTHING);
    if (autoRan.has(a.familyId)) return Promise.resolve({ outcome: 'latched' });
    autoRan.add(a.familyId);
  }
  return guardedRun(a, 'first');
}

/**
 * Does this device still hold something the order could land for this family (a link, an
 * unstored token, a saved checkout, or, while the file has no token, a device copy or a history
 * candidate not yet refused that a run can still reach)? The plan card's reconnect line shows only
 * when it does not (`entitlementStore.needsReconnect`). Before the history is searched it counts
 * as nothing, so a family with no history sees the line exactly as before the history step
 * existed; and once its chain is spent (`historyWaits`) it counts as nothing again.
 */
export function hasRecoveryCandidate(familyId: string, docToken: string | null): boolean {
  if (readPlanLink()?.familyId === familyId) return true;
  if (hasSavedClaim(familyId)) return true;
  if (docToken !== null) return false;
  return readDeviceCopy(familyId) !== null || historyWaits(familyId);
}

// ── Gates ───────────────────────────────────────────────────────────────────

/** The automatic run: the file loaded, and a link to settle or a paid family's empty file. */
function autoGate(a: RecoveryArgs): boolean {
  const doc = a.docToken();
  if (doc === undefined) return false;
  // A link for any family: this family's to land, or another's to turn away.
  if (readPlanLink()) return true;
  return doc === null && a.paid();
}

/** An unstored token written unchecked: minted THIS session, and the file holds no other token. */
function trusted(a: RecoveryArgs): boolean {
  return keptThisSession(a.familyId) && a.docToken() === null;
}

// ── The run ─────────────────────────────────────────────────────────────────

/** Run `fn` once every earlier run for this family has settled. */
function serialise<T>(familyId: string, fn: () => Promise<T>): Promise<T> {
  const previous = chains.get(familyId) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  // The chain only orders runs: `run`'s rejection still reaches its caller.
  const tail = run.then(
    () => undefined,
    () => undefined
  );
  chains.set(familyId, tail);
  void tail.then(() => {
    if (chains.get(familyId) === tail) chains.delete(familyId);
  });
  return run;
}

/** One serialised run. Never rejects. */
async function guardedRun(a: RecoveryArgs, attempt: Attempt): Promise<RecoveryOutcome> {
  let out: RecoveryOutcome = NOTHING;
  try {
    out = await serialise(a.familyId, () => runOrder(a, attempt));
  } catch (err) {
    // Every step classifies its own failures, so this is a bug in this module or a caller's dep.
    reportError({
      surface: SURFACE,
      message: '[billing] plan token recovery threw',
      error: err,
      severity: 'error',
      context: { action: 'plan_token_recovery_failed', detail: 'threw', kind: a.trigger },
    });
    out = { outcome: 'failed', step: 'stored' };
  } finally {
    // THE ONE PLACE the automatic latch is released: whatever step stopped because this family's
    // file was not available, or its plan was not yet known while this device holds something
    // to land (`deferred`), the run once they arrive must run the order again.
    const fileGone = a.docToken() === undefined;
    if (out.outcome === 'deferred' || fileGone) {
      if (autoRan.delete(a.familyId)) {
        logEvent({
          level: 'info',
          surface: SURFACE,
          message:
            "plan token recovery put off: the family's file or plan is not available yet; latch released",
          context: {
            action: 'plan_token_recovery_deferred',
            detail: fileGone ? 'file_unavailable' : 'plan_unknown',
            kind: a.trigger,
            stage: attempt,
          },
        });
      }
    }
  }
  return out;
}

async function runOrder(a: RecoveryArgs, attempt: Attempt): Promise<RecoveryOutcome> {
  const { familyId } = a;
  const now = a.now ?? Date.now;
  const gone = () => a.docToken() === undefined;
  let claimNote: 'already_claimed' | 'refused' | undefined;
  let linkNote: LinkNote | undefined;
  const end = (o: RecoveryOutcome): RecoveryOutcome => ({
    ...o,
    ...(claimNote ? { claim: claimNote } : {}),
    ...(linkNote ? { link: linkNote } : {}),
  });
  // Has this run asked the server about a token? Then the family's refresh window is spent.
  let checked = false;
  const check = (token: string, what: Checked): Promise<Verdict> => {
    checked = true;
    return verify(a, token, what);
  };

  if (gone()) return DEFERRED;

  // A link for another family: turned away before anything is asked. The family whose file is
  // loaded is the active one, so the judgement is never made against a family still loading.
  const heldLink = readPlanLink();
  if (heldLink && heldLink.familyId !== familyId) {
    linkEvent(a, 'info', 'plan_link_rejected', 'wrong_family');
    settleLink();
    linkNote = 'wrong_family';
  }

  // 1. An unstored token. A lapsed-then-resubscribed family's file still holds the OLD token,
  //    so "the file has a token" is not "the right token": a different one is checked.
  const unstored = readUnstoredToken(familyId) || null;
  if (unstored !== null && unstored === a.docToken()) {
    clearUnstoredToken(familyId); // It landed (an earlier run, or this device's write synced back).
  } else if (unstored !== null) {
    const verdict = trusted(a) ? OK : await check(unstored, 'stored');
    if (gone()) return end(DEFERRED);
    if (verdict.kind === 'ok') {
      const out = await land(a, unstored, 'stored');
      // The checkout that minted it is spent; a claim of it would only answer `already_claimed`.
      if (out.outcome === 'recovered') clearCheckoutSession(familyId);
      return end(out);
    }
    if (verdict.kind === 'unchecked') {
      return end(stopUnchecked(a, attempt, 'stored', verdict.failure));
    }
    if (verdict.kind === 'bad') discard(a, 'stored', 'stale');
    // `unknown`: kept, and the order goes on.
  }

  // 2. The saved checkout session.
  const session = readCheckoutSession(familyId);
  if (session) {
    let minted: string | undefined;
    let answered = false;
    try {
      minted = (
        await claim({ familyId, sessionId: session.sessionId, clientSecret: session.clientSecret })
      ).planToken;
      answered = true;
    } catch (err) {
      const code = err instanceof BillingApiError ? err.code : 'unknown';
      const terminal =
        TERMINAL_CLAIM_CODES.has(code) ||
        (code === 'not_complete' && now() - session.savedAt > STALE_SESSION_MS);
      reportClaimFailure(a, err, code, terminal);
      // Transient (network, throttle, upstream) or a payment still settling: keep the session and
      // stop here; the next visit or start claims again.
      if (!terminal) return end({ outcome: 'failed', step: 'claim' });
      dropSession(a, 'refused', code);
      claimNote = 'refused';
    }
    if (answered) {
      claimFailures.delete(familyId);
      const token = typeof minted === 'string' && minted ? minted : null;
      logEvent({
        level: 'info',
        surface: UI_SURFACE,
        message: 'plan claimed',
        context: {
          action: 'claim_ok',
          detail: token ? 'token_issued' : 'already_claimed',
          kind: a.trigger,
        },
      });
      if (token) {
        // Kept BEFORE the file write: the claim hands the token out once.
        rememberUnstoredToken(familyId, token);
        clearCheckoutSession(familyId);
        return end(await land(a, token, 'claim'));
      }
      // Already claimed, or not the family's current subscription: it can never mint again.
      dropSession(a, 'already_claimed');
      claimNote = 'already_claimed';
    }
    if (gone()) return end(DEFERRED);
  }

  // Steps 3 to 5 act only for a paid family. Not paid yet with something still held for this
  // family (a link, a device copy, a history candidate): put off, so the latch is released and
  // the run once the plan is known does them.
  if (!a.paid()) {
    return end(hasRecoveryCandidate(familyId, a.docToken() ?? null) ? DEFERRED : NOTHING);
  }
  // Read here, after every await: a link held in this tab goes before the device copy.
  const link = readPlanLink();
  const linkToken = link?.familyId === familyId ? link.token : null;

  // 3. This device's copy, then 5. the history: only when the file has no token and no link waits.
  if (linkToken === null) {
    const copy = a.docToken() === null ? readDeviceCopy(familyId) || null : null;
    if (copy !== null) {
      const verdict = await check(copy, 'device_copy');
      if (gone()) return end(DEFERRED);
      if (verdict.kind === 'ok') return end(await land(a, copy, 'device_copy'));
      if (verdict.kind === 'unchecked') {
        return end(stopUnchecked(a, attempt, 'device_copy', verdict.failure));
      }
      // No verdict (`no_row`): nothing can be confirmed for this family now, the history included.
      if (verdict.kind === 'unknown') return end(NOTHING);
      discard(a, 'device_copy', 'stale');
    }
    return end(await fromHistory(a, attempt, checked));
  }

  // 4. The plan link.
  if (linkToken === a.docToken()) {
    // Already in the file (another device landed it, or the link was opened twice).
    linkEvent(a, 'info', 'plan_link_accepted', 'already_stored');
    settleLink();
    linkNote = 'accepted';
    return end(NOTHING);
  }
  const verdict = await check(linkToken, 'link');
  if (gone()) return end(DEFERRED);
  if (verdict.kind === 'unchecked') {
    // `invalid_request`: the server will never take this token (a mangled link). Anything else
    // (throttled, offline, upstream) is kept for the one re-run.
    const malformed =
      verdict.failure instanceof BillingApiError && verdict.failure.code === 'invalid_request';
    if (!malformed) {
      const out = stopUnchecked(a, attempt, 'link', verdict.failure);
      // Told only when no re-run is coming to check it again (this was the re-run, or none
      // could be scheduled): a warning 16 seconds before a success is noise.
      if (!rechecks.has(familyId)) linkNote = 'unchecked';
      return end(out);
    }
  }
  if (verdict.kind !== 'ok') {
    // Refused; malformed; or no verdict, which for a link means the family has no billing row.
    // No later answer makes this link work: nothing is written and the link is dropped.
    const why =
      verdict.kind === 'bad' ? 'refused' : verdict.kind === 'unknown' ? 'no_verdict' : 'malformed';
    linkEvent(a, 'warn', 'plan_link_rejected', 'invalid', { stage: why });
    settleLink();
    linkNote = 'invalid';
    return end(NOTHING);
  }
  linkEvent(a, 'info', 'plan_link_accepted', 'verified');
  // Written over whatever the file holds: the server has just said this token is the one.
  const out = await land(a, linkToken, 'link');
  if (out.outcome === 'recovered') {
    // The device copy follows at once (the store's watcher would too, once the write projects).
    noteTokenInFamilyFile(familyId, linkToken);
    linkEvent(a, 'info', 'plan_link_stored', 'link');
    settleLink();
    linkNote = 'accepted';
  } else if (out.outcome === 'failed') {
    // The write failed: still held, so the next Plan page visit checks and writes it again.
    linkEvent(a, 'warn', 'plan_link_rejected', 'unchecked', { stage: 'write_failed' });
    linkNote = 'unchecked';
  }
  return end(out);
}

// ── The link ────────────────────────────────────────────────────────────────

type LinkAction = 'plan_link_accepted' | 'plan_link_rejected' | 'plan_link_stored';
const LINK_MESSAGES: Record<LinkAction, string> = {
  plan_link_accepted: 'plan link accepted by the billing server',
  plan_link_rejected: 'plan link not used',
  plan_link_stored: 'plan link token stored in the family file',
};

/** One plan link decision, on the Plan page's surface. Never the token or the URL. */
function linkEvent(
  a: RecoveryArgs,
  level: 'info' | 'warn',
  action: LinkAction,
  detail: string,
  extra: Record<string, string> = {}
): void {
  logEvent({
    level,
    surface: UI_SURFACE,
    message: LINK_MESSAGES[action],
    context: { action, detail, kind: a.trigger, ...extra },
  });
}

/** A link is settled (stored, refused, or another family's): forget it in this tab. */
function settleLink(): void {
  clearPlanLink();
}

// ── The history ─────────────────────────────────────────────────────────────

/**
 * 5. The values `settings.planToken` has held in this family's document history, for a paid
 * family whose loaded file has no token, after every other source. `checkedThisRun`: this run
 * has already asked the server about a token, so the family's 15-second refresh window is spent
 * and the candidate goes to the next re-run instead (`stopUnchecked`, which asks nothing).
 */
async function fromHistory(
  a: RecoveryArgs,
  attempt: Attempt,
  checkedThisRun: boolean
): Promise<RecoveryOutcome> {
  const { familyId } = a;
  if (a.docToken() === undefined) return DEFERRED;
  if (a.docToken() !== null || !a.paid()) return NOTHING;
  const fresh = !searched.has(familyId);
  if (fresh) await searchHistory(a);
  if (a.docToken() === undefined) return DEFERRED;

  const left = historyLeft(familyId);
  if (left.length === 0) {
    // Found, but every value was already refused this session (the device copy, most often).
    const found = searched.get(familyId)?.length ?? 0;
    if (fresh && found > 0) historyNoneValid(a, found);
    return NOTHING;
  }
  if (checkedThisRun) return stopUnchecked(a, attempt, 'history', null);

  const token = left[0]!;
  const verdict = await verify(a, token, 'history');
  if (a.docToken() === undefined) return DEFERRED;
  if (verdict.kind === 'ok') {
    const out = await land(a, token, 'history');
    if (out.outcome === 'recovered') {
      // The device copy follows at once (the store's watcher would too, once the write projects).
      noteTokenInFamilyFile(familyId, token);
      logEvent({
        level: 'info',
        surface: UI_SURFACE,
        message: "plan token restored from the family file's history",
        // `count`: which candidate it was, 1 being the newest value the history held.
        context: {
          action: 'plan_token_history_restored',
          count: (searched.get(familyId) ?? []).indexOf(token) + 1,
          kind: a.trigger,
        },
      });
    }
    return out;
  }
  if (verdict.kind === 'unchecked') return stopUnchecked(a, attempt, 'history', verdict.failure);
  // No verdict (`no_row`): kept; no candidate can be confirmed for this family now.
  if (verdict.kind === 'unknown') return NOTHING;
  // Refused (`verify` remembered it): the next one, if any, on the chain's next re-run.
  if (left.length > 1) return stopUnchecked(a, attempt, 'history', null);
  historyNoneValid(a, searched.get(familyId)?.length ?? 0);
  return NOTHING;
}

/**
 * The family's one history search this session. Recorded in `searched` (an empty list when the
 * read failed, so a failing read is not repeated), except when it says nothing about this family:
 * the family left during it, or the worker holds another family's document.
 */
async function searchHistory(a: RecoveryArgs): Promise<void> {
  let found: PastPlanTokensResult;
  try {
    found = await a.pastPlanTokens(a.familyId);
  } catch (err) {
    if (a.docToken() === undefined) return; // the family left: its own run searches again
    searched.set(a.familyId, []);
    reportError({
      surface: UI_SURFACE,
      message: "[billing] plan token recovery: the family file's history could not be read",
      error: err,
      severity: 'warning',
      context: { action: 'plan_token_history_failed', kind: a.trigger },
    });
    return;
  }
  if (!found.familyMatch) {
    logEvent({
      level: 'info',
      surface: UI_SURFACE,
      message: "plan token history not searched: the worker holds another family's document",
      context: {
        action: 'plan_token_history_searched',
        detail: 'family_mismatch',
        kind: a.trigger,
      },
    });
    return;
  }
  searched.set(a.familyId, found.tokens);
  logEvent({
    level: 'info',
    surface: UI_SURFACE,
    message: "plan token history searched in the family file's change history",
    context: {
      action: 'plan_token_history_searched',
      count: found.tokens.length,
      perf_duration_ms: Math.round(found.durationMs),
      perf_doc_changes: found.changes,
      kind: a.trigger,
    },
  });
}

/** The family's history candidates not yet refused, newest first (`[]` before its search). */
function historyLeft(familyId: string): string[] {
  const no = refused.get(familyId);
  return (searched.get(familyId) ?? []).filter((token) => !no?.has(token));
}

/**
 * Is a history candidate still to be asked: some are left, and a re-run is pending or the chain
 * may still schedule one? Once its re-runs are spent the rest count as nothing, so the reconnect
 * line shows instead of waiting on a check no run will make.
 */
function historyWaits(familyId: string): boolean {
  if (historyLeft(familyId).length === 0) return false;
  return rechecks.has(familyId) || (historyReruns.get(familyId) ?? 0) < HISTORY_RERUNS;
}

/** Every value the history held was refused: the reconnect line shows, as with no history. */
function historyNoneValid(a: RecoveryArgs, found: number): void {
  logEvent({
    level: 'warn',
    surface: UI_SURFACE,
    message: "no value in the family file's history is the family's plan token",
    context: { action: 'plan_token_history_none_valid', count: found, kind: a.trigger },
  });
}

// ── The write ───────────────────────────────────────────────────────────────

/**
 * Write the token through the family-bound `setPlanTokenFor`. Refused (the family is not the
 * active one) or failed, the token stays where it was for this family on this device: a token the
 * server handed out was kept before this ran, a stored candidate was never moved, and a link stays
 * held until it is settled.
 */
async function land(
  a: RecoveryArgs,
  token: string,
  source: RecoverySource
): Promise<RecoveryOutcome> {
  let result: 'written' | 'family_not_active' = 'family_not_active';
  if (a.docToken() !== undefined) {
    try {
      result = await a.setPlanTokenFor(a.familyId, token);
    } catch (err) {
      reportError({
        surface: SURFACE,
        message: '[billing] plan token recovery: the token could not be written to the family file',
        error: err,
        severity: 'error',
        context: { action: 'plan_token_recovery_failed', detail: source, kind: a.trigger },
      });
      return { outcome: 'failed', step: source };
    }
  }
  if (result !== 'written') {
    logEvent({
      level: 'info',
      surface: SURFACE,
      message: "plan token not written: its family's file is not available; kept for it",
      context: { action: 'plan_token_store_deferred', detail: source, kind: a.trigger },
    });
    return DEFERRED;
  }
  clearUnstoredToken(a.familyId);
  logEvent({
    level: 'info',
    surface: SURFACE,
    message: 'plan token recovered',
    // `source` is not an allowlisted context key; the step rides `detail`, the trigger `kind`.
    context: { action: 'plan_token_recovered', detail: source, kind: a.trigger },
  });
  return { outcome: 'recovered', source };
}

// ── The check ───────────────────────────────────────────────────────────────

/** The one token check: `POST /billing/refresh { planToken }`. */
async function verify(a: RecoveryArgs, token: string, what: Checked): Promise<Verdict> {
  let answer: RefreshAnswer;
  try {
    answer = await refresh(a.familyId, token);
  } catch (err) {
    return { kind: 'unchecked', failure: err ?? new Error('refresh rejected') };
  }
  // `syncFailed: true` (the Stripe sync failed, the token compare did not) still answers the
  // question asked here: a `tokenOk` is a `tokenOk`.
  if (answer.tokenOk === true) return OK;
  if (answer.tokenOk === false) {
    // Not the family's token: no source asks about it again this session.
    const no = refused.get(a.familyId) ?? new Set<string>();
    refused.set(a.familyId, no.add(token));
    return { kind: 'bad' };
  }
  if (answer.throttled) return { kind: 'unchecked', failure: null };
  logEvent({
    level: 'info',
    surface: SURFACE,
    message: 'a plan token check answered without a verdict',
    context: {
      action: 'token_check_inconclusive',
      detail: what,
      error_code: answer.reason === 'no_row' ? 'no_row' : 'no_answer',
      kind: a.trigger,
    },
  });
  return { kind: 'unknown' };
}

/**
 * A check could not be made. Stop the run, keeping the candidate, and schedule ONE re-run past
 * the throttle, only when none is pending for the family. Every source but the history: only a
 * first attempt schedules, so it can never loop. The history: any run schedules the next while
 * the family's `HISTORY_RERUNS` last, so its list is walked one candidate per window and the
 * chain ends at that bound. `failure` is `null` for a throttle: answered as throttled, or (the
 * history step) not asked because this run has already used the family's refresh window.
 */
function stopUnchecked(
  a: RecoveryArgs,
  attempt: Attempt,
  what: Checked,
  failure: unknown
): RecoveryOutcome {
  const chain = what === 'history';
  const chained = historyReruns.get(a.familyId) ?? 0;
  const willRetry =
    !rechecks.has(a.familyId) && (chain ? chained < HISTORY_RERUNS : attempt === 'first');
  const stage = willRetry ? 'retry_scheduled' : attempt;
  const code = failure instanceof BillingApiError ? failure.code : 'unknown';
  if (failure !== null) {
    reportError({
      surface: SURFACE,
      message: `[billing] plan token recovery: a token check could not be made (${code})`,
      error: failure,
      severity: 'error',
      context: {
        action: 'plan_token_recovery_failed',
        detail: what,
        error_code: code,
        http_status: failure instanceof BillingApiError ? failure.httpStatus : 0,
        kind: a.trigger,
        stage,
      },
    });
  } else {
    logEvent({
      level: attempt === 'retry' ? 'warn' : 'info',
      surface: SURFACE,
      message: 'a plan token check was throttled, or would be; recovery stops here',
      context: { action: 'token_check_unchecked', detail: what, kind: a.trigger, stage },
    });
  }
  if (what === 'link') {
    // Kept, not dropped: the one re-run (or the next Plan page visit in this tab) asks again.
    linkEvent(a, attempt === 'retry' ? 'warn' : 'info', 'plan_link_rejected', 'unchecked', {
      stage,
      error_code: failure === null ? 'throttled' : code,
    });
  }
  if (chain && !willRetry && chained >= HISTORY_RERUNS) {
    // The chain is spent with candidates unasked: they count as nothing now (`historyWaits`).
    logEvent({
      level: 'warn',
      surface: UI_SURFACE,
      message:
        'plan token history re-runs spent with candidates unchecked; the reconnect line shows',
      context: {
        action: 'plan_token_history_spent',
        count: historyLeft(a.familyId).length,
        kind: a.trigger,
      },
    });
  }
  if (willRetry) {
    const { familyId } = a;
    if (chain) historyReruns.set(familyId, chained + 1);
    rechecks.set(
      familyId,
      setTimeout(() => {
        rechecks.delete(familyId);
        void guardedRun(a, 'retry').then((late) => a.onLateOutcome?.(late));
      }, RECHECK_DELAY_MS)
    );
  }
  return { outcome: 'failed', step: what };
}

function discard(a: RecoveryArgs, what: 'stored' | 'device_copy', why: string): void {
  if (what === 'stored') clearUnstoredToken(a.familyId);
  else clearDeviceCopy(a.familyId);
  logEvent({
    level: 'info',
    surface: SURFACE,
    message: "a kept plan token is not the family's current one; discarded",
    context: { action: 'token_discarded', detail: what, stage: why, kind: a.trigger },
  });
}

// ── The saved session ───────────────────────────────────────────────────────

function dropSession(a: RecoveryArgs, why: 'already_claimed' | 'refused', code?: string): void {
  clearCheckoutSession(a.familyId);
  logEvent({
    level: why === 'refused' ? 'warn' : 'info',
    surface: SURFACE,
    message: 'saved checkout session dropped: it can never mint a token',
    context: {
      action: 'saved_session_dropped',
      detail: why,
      kind: a.trigger,
      ...(code ? { error_code: code } : {}),
    },
  });
}

/**
 * A claim of a checkout this device completed failed: money was taken and the plan's token is
 * not here. It pages (critical) for a Plan page claim no retry can fix, or one that failed
 * before in this session; a single dropped connection or 429 is not "money taken, plan lost".
 */
function reportClaimFailure(a: RecoveryArgs, err: unknown, code: string, terminal: boolean): void {
  const failures = (claimFailures.get(a.familyId) ?? 0) + 1;
  claimFailures.set(a.familyId, failures);
  console.error(
    `[billing] payment completed but the plan token was not issued or stored for family ${a.familyId} (${code}). ` +
      (terminal
        ? 'The claim can never succeed; the saved checkout session was dropped. '
        : 'The checkout session stays on this device and the claim is retried on the next Plan page visit or app start. ') +
      'Check the billing Lambda logs for claim_refused; if the token cannot be claimed, issue a new one and email ' +
      `the paying owner the link it prints: node scripts/billing-cohort.mjs --issue-token ${a.familyId} --apply`
  );
  const base = {
    surface: UI_SURFACE,
    message: `[billing] claim failed after a completed checkout (${code})`,
    error: err,
    context: {
      action: 'claim_failed',
      error_code: code,
      http_status: err instanceof BillingApiError ? err.httpStatus : 0,
      detail: terminal ? 'session_dropped' : 'session_kept',
      kind: a.trigger,
    },
  };
  if (a.trigger === 'plan_page' && (terminal || failures > 1)) {
    reportError({ ...base, severity: 'critical' });
  } else {
    reportError({ ...base, severity: terminal ? 'warning' : 'error' });
  }
}

/** Test seam: forget the latches, any pending re-run, any queued runs and the history state. */
export function __resetPlanTokenRecoveryForTesting(): void {
  autoRan.clear();
  for (const timer of rechecks.values()) clearTimeout(timer);
  rechecks.clear();
  chains.clear();
  claimFailures.clear();
  searched.clear();
  refused.clear();
  historyReruns.clear();
}
