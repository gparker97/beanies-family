/**
 * What this device keeps, per family, so a paid plan's token is never lost between the payment
 * and the family file (#95 WP2, R2.12). Three `localStorage` values, and this module is the only
 * code that touches them:
 *
 *   - the SAVED CHECKOUT SESSION (`sessionId`, `clientSecret`, when it was saved): the proof a
 *     claim needs. It used to live in a module variable on the Plan page, so a reload or a
 *     dismissed failure lost it and the claim could never be retried;
 *   - the UNSTORED TOKEN: what a claim returned but `setPlanTokenFor` has not yet written to the
 *     family file. The billing Lambda hands a token out ONCE, so it is kept before the write is
 *     attempted and removed only after it succeeded. It used to be `sessionStorage` (one tab);
 *     the old key is read once and moved here (`readUnstoredToken`);
 *   - the DEVICE COPY: the token as this device last saw it in the family file. If an old build
 *     wipes the token from the file, the copy restores it (verified with the server first, in
 *     `planTokenRecovery`) with no ops step.
 *
 * (A plan link ops emailed is held per TAB, in `sessionStorage`, by `planLink`, not here.)
 *
 * WHICH SESSION KEPT IT. `keptThisSession` says whether the unstored token was written by THIS
 * page load (rather than read back from an earlier one). Recovery writes an unstored token minted
 * this session unchecked when the file has none, and checks any other first.
 *
 * All three are removed with `clearPendingClaim` wherever the family's entitlement cache is
 * removed from this device (`familyContext.deleteLocalFamily`: an untrusted sign-out, Start over,
 * forgetting the family), because the copy is a portal credential with a stated lifetime.
 *
 * EVERY VALUE ALSO LIVES IN MEMORY. A refused write (Safari private mode, quota, storage off) is
 * logged and the in-memory copy still covers a retry in this session, exactly as the Plan page's
 * old module variable did. Reads prefer memory, then storage.
 *
 * Every storage failure keeps the Plan page's existing events: `token_remember_failed` on a write
 * or removal, `token_recall_failed` on a read. Nothing here ever logs a token or a client secret.
 */
import { logEvent } from '@/services/telemetry';
import { clearPlanLink, readPlanLink } from './planLink';

/** The Plan page's surface (`BILLING_UI_SURFACE` in `usePlanPortal`); a service cannot import a composable. */
const SURFACE = 'billing-ui';

export interface SavedCheckoutSession {
  sessionId: string;
  clientSecret: string;
  /** Epoch ms when the checkout completed on this device. A `not_complete` older than a day is dead. */
  savedAt: number;
}

const sessionKey = (familyId: string) => `beanies:planClaim:session:${familyId}`;
/** Same name the Plan page used in `sessionStorage`; now in `localStorage`. */
const unstoredKey = (familyId: string) => `beanies:planToken:pending:${familyId}`;
const deviceCopyKey = (familyId: string) => `beanies:planToken:device:${familyId}`;

/** The in-memory mirror of every key, so a refused write still covers this session. */
const memory = new Map<string, string>();
/** The keys this page load wrote (`keptThisSession`); a value read back from storage is not in it. */
const keptNow = new Set<string>();
/** Families whose old `sessionStorage` key has been looked at this session (one read each). */
const migrated = new Set<string>();

function rememberFailed(message: string, err: unknown): void {
  logEvent({
    level: 'warn',
    surface: SURFACE,
    message,
    context: { action: 'token_remember_failed' },
    error: err,
  });
}

function recallFailed(message: string, err: unknown): void {
  logEvent({
    level: 'warn',
    surface: SURFACE,
    message,
    context: { action: 'token_recall_failed' },
    error: err,
  });
}

/** `fresh: false` only for a value carried over from an earlier session (the old session store). */
function put(key: string, value: string, what: string, fresh = true): void {
  memory.set(key, value);
  if (fresh) keptNow.add(key);
  else keptNow.delete(key);
  try {
    localStorage.setItem(key, value);
  } catch (err) {
    // The in-memory copy still covers a retry in this session.
    rememberFailed(`${what} could not be remembered on this device`, err);
  }
}

function get(key: string, what: string): string | null {
  const held = memory.get(key);
  if (held !== undefined) return held;
  try {
    return localStorage.getItem(key);
  } catch (err) {
    recallFailed(`${what} could not be read back`, err);
    return null;
  }
}

function drop(key: string, what: string): void {
  memory.delete(key);
  keptNow.delete(key);
  try {
    localStorage.removeItem(key);
  } catch (err) {
    rememberFailed(`${what} could not be removed from this device`, err);
  }
}

// ── The saved checkout session ──────────────────────────────────────────────

export function saveCheckoutSession(
  familyId: string,
  session: { sessionId: string; clientSecret: string },
  now: number = Date.now()
): void {
  const saved: SavedCheckoutSession = {
    sessionId: session.sessionId,
    clientSecret: session.clientSecret,
    savedAt: now,
  };
  put(sessionKey(familyId), JSON.stringify(saved), 'the completed checkout session');
}

/** The saved session, or null. A value of the wrong shape is removed and reported once. */
export function readCheckoutSession(familyId: string): SavedCheckoutSession | null {
  const raw = get(sessionKey(familyId), 'the completed checkout session');
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<SavedCheckoutSession> | null;
    if (
      v &&
      typeof v.sessionId === 'string' &&
      v.sessionId &&
      typeof v.clientSecret === 'string' &&
      v.clientSecret &&
      typeof v.savedAt === 'number' &&
      Number.isFinite(v.savedAt)
    ) {
      return { sessionId: v.sessionId, clientSecret: v.clientSecret, savedAt: v.savedAt };
    }
    throw new Error('unexpected shape');
  } catch (err) {
    recallFailed('the saved checkout session was unreadable; removed', err);
    drop(sessionKey(familyId), 'the completed checkout session');
    return null;
  }
}

export function clearCheckoutSession(familyId: string): void {
  drop(sessionKey(familyId), 'the completed checkout session');
}

// ── The unstored token ──────────────────────────────────────────────────────

export function rememberUnstoredToken(familyId: string, token: string): void {
  put(unstoredKey(familyId), token, 'the pending plan token');
}

/**
 * The token a claim returned that the family file does not hold yet, or null.
 * The first read for a family in a session also moves the old `sessionStorage` copy (the Plan
 * page kept it there before WP2) into `localStorage`.
 */
export function readUnstoredToken(familyId: string): string | null {
  const key = unstoredKey(familyId);
  const current = get(key, 'the pending plan token');
  if (current) return current;
  if (migrated.has(familyId)) return null;
  migrated.add(familyId);
  let old: string | null = null;
  try {
    old = sessionStorage.getItem(key);
  } catch (err) {
    recallFailed('the pending plan token could not be read back from the old session store', err);
    return null;
  }
  if (!old) return null;
  // Older than this page load (the tab survived a reload): not kept THIS session.
  put(key, old, 'the pending plan token', false);
  try {
    sessionStorage.removeItem(key);
  } catch (err) {
    rememberFailed('the old session copy of the pending plan token could not be removed', err);
  }
  logEvent({
    level: 'info',
    surface: SURFACE,
    message: 'pending plan token moved from the session store',
    context: { action: 'token_recovered', detail: 'session_storage_migrated' },
  });
  return old;
}

export function clearUnstoredToken(familyId: string): void {
  drop(unstoredKey(familyId), 'the pending plan token');
}

// ── The device copy ─────────────────────────────────────────────────────────

/**
 * This device has seen `token` in the family file: keep it (no write when unchanged). Also drops
 * an unstored token that IS this token, since it has landed.
 */
export function noteTokenInFamilyFile(familyId: string, token: string): void {
  // eslint-disable-next-line security/detect-possible-timing-attacks -- compares two values this device already holds in its own storage; nothing remote can time it.
  if (get(deviceCopyKey(familyId), 'the device copy of the plan token') !== token) {
    put(deviceCopyKey(familyId), token, 'the device copy of the plan token');
  }
  // eslint-disable-next-line security/detect-possible-timing-attacks -- compares two values this device already holds in its own storage; nothing remote can time it.
  if (get(unstoredKey(familyId), 'the pending plan token') === token) {
    clearUnstoredToken(familyId);
  }
}

export function readDeviceCopy(familyId: string): string | null {
  return get(deviceCopyKey(familyId), 'the device copy of the plan token');
}

export function clearDeviceCopy(familyId: string): void {
  drop(deviceCopyKey(familyId), 'the device copy of the plan token');
}

/**
 * Was this family's unstored token written by THIS page load? False for a value read back from
 * storage (an earlier session) or moved from the old session store.
 */
export function keptThisSession(familyId: string): boolean {
  return keptNow.has(unstoredKey(familyId));
}

// ── Lifetime ────────────────────────────────────────────────────────────────

/** Is anything saved that a recovery could land (an unstored token or a saved session)? */
export function hasSavedClaim(familyId: string): boolean {
  return readUnstoredToken(familyId) !== null || readCheckoutSession(familyId) !== null;
}

/**
 * Forget everything this module keeps for a family (sign-out, forgetting the family), and a plan
 * link this tab holds for it. Never throws.
 */
export function clearPendingClaim(familyId: string): void {
  clearCheckoutSession(familyId);
  clearUnstoredToken(familyId);
  clearDeviceCopy(familyId);
  if (readPlanLink()?.familyId === familyId) clearPlanLink();
  try {
    sessionStorage.removeItem(unstoredKey(familyId));
  } catch (err) {
    rememberFailed('the old session copy of the pending plan token could not be removed', err);
  }
}

/** Test seam, and a reload as far as this module knows: memory, the migration latch, `keptNow`. */
export function __resetPendingClaimForTesting(): void {
  memory.clear();
  migrated.clear();
  keptNow.clear();
}
