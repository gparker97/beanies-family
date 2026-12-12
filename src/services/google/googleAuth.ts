/**
 * Google OAuth 2.0 via Authorization Code + PKCE.
 *
 * Replaces the GIS implicit grant flow with PKCE for long-lived refresh tokens.
 * Token exchange and refresh happen via a Lambda proxy at api.beanies.family
 * (keeps client_secret server-side). Refresh tokens are stored per-family in
 * IndexedDB and survive page refresh, browser restarts, and device reboots.
 *
 * Public API surface is intentionally preserved from the GIS implementation
 * to minimize downstream changes.
 */

import { generateCodeVerifier, generateCodeChallenge } from './pkce';
import { exchangeCodeForTokens, refreshAccessToken } from './oauthProxy';
import {
  APP_UPDATE_REQUIRED_CODE,
  isAppUpdateRequired,
  isPermanentRefreshFailure,
  isRefreshRejection,
  googleOAuthErrorCode,
} from './refreshFailure';
import { revokeGrant, logTokenLifecycle } from './googleRevoke';
import { encodeRedirectState, type RedirectMode, type RedirectGrant } from './redirectState';
import { stashPickerSelection, PICKER_REDIRECT_RESULT_KEY } from './pickerRedirect';
import {
  storeGoogleRefreshToken,
  getGoogleRefreshToken,
  clearGoogleRefreshToken,
  clearProviderConfig,
  getLastGoogleAccount,
  setLastGoogleAccount,
  type StoredRefreshToken,
  type LastGoogleAccount,
} from '@/services/sync/fileHandleStore';
import { getActiveFamilyId } from '@/services/indexeddb/database';
import { reportError } from '@/utils/errorReporter';
import { logEvent } from '@/services/telemetry';
import {
  DriveConsentDeniedError,
  OAuthRoundTripAbandonedError,
  type OAuthAbandonReason,
} from '@/types/sync';
import { withTimeout } from '@/utils/timing';
import { BACKOFF_MAX_MS, failureBackoff } from '@/utils/backoff';
import { Browser } from '@capacitor/browser';
import { App as CapacitorApp, type URLOpenListenerEvent } from '@capacitor/app';
import { isNative, isIosOrIpadOs, isStandalone, getPlatform } from '@/services/sync/capabilities';
import {
  NATIVE_REDIRECT_URI,
  nativeOAuthTransport,
  nativeOAuthParams,
} from '@/constants/nativeOAuth';
import {
  classifyOAuthError,
  POPUP_AUTH_TIMEOUT_NAME,
  POPUP_BLOCKED_MESSAGE,
} from '@/services/google/oauthError';

/**
 * Exported because the system-browser Picker request must send THIS SCOPE ALONE. Google's onepick
 * rule is explicit — "only the drive.file scope is permitted for these apps and it can't be
 * combined with any other scope" — and a probe confirmed the return carries exactly it. Exporting
 * the symbol is what stops the picker call site retyping the URL and drifting from this one.
 * ⚠️ Never `DRIVE_SCOPES` for that request: it adds `userinfo.email` and Google would reject it.
 */
export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const USERINFO_EMAIL_SCOPE = 'https://www.googleapis.com/auth/userinfo.email';
// Default (Drive) scope set. buildAuthUrl uses this unless a caller passes an
// explicit scope (the calendar grant passes its own — see startRedirectAuth).
// Exported so the unified reconnect coordinator can build the Drive+Calendar
// scope union for a single consent (tracker #62, commit 5).
export const DRIVE_SCOPES = `${DRIVE_FILE_SCOPE} ${USERINFO_EMAIL_SCOPE}`;
const USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v2/userinfo';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

// Key used to temporarily store a refresh token before a family is active
const PENDING_FAMILY_KEY = '__pending__';

// Native OAuth redirect — the https App Link / Universal Link Google redirects
// to. It MUST stay an https URL: the OAuth client is a Web-application type,
// which rejects custom schemes ("must use either http or https").
//
// The return then reaches the app on one of TWO transports (see
// `nativeOAuthTransport`): the verified link itself on Android, or — because
// Apple fires Universal Links only on user-initiated taps — a custom-scheme hop
// from the bridge page at that URL on iOS. Both land in
// `handleNativeAuthRedirect`. See ADR-029 and
// docs/plans/2026-08-06-ios-oauth-custom-scheme-bridge.md.

// Shared sessionStorage key for the one-time OAuth code, written by the web
// callback (OAuthCallbackPage) AND the native deep-link handler, and read+cleared
// by completeRedirectAuth. One named symbol so the two transports can't drift.
export const REDIRECT_AUTH_CODE_KEY = 'beanies_redirect_auth_code';

// Grant-namespaced code key for a pending CALENDAR redirect (P2). Co-located with
// the Drive key so the two transports' slots are defined in one place and can
// never drift into the same string. `calendarAuth` re-exports this as
// `CALENDAR_REDIRECT_CODE_KEY`; the native deep-link handler writes it directly
// (constructing it here avoids a googleAuth→calendarAuth import cycle).
export const REDIRECT_AUTH_CODE_KEY_CALENDAR = `${REDIRECT_AUTH_CODE_KEY}:calendar`;

// The THIRD redirect slot, `…:picker`, is declared in `services/google/pickerRedirect.ts` rather
// than here, because it parks a picked FILE ID LIST, not a one-time code, and nothing in this
// module reads it. Noted here so all three slots stay discoverable from one place.

// In-memory token state
let accessToken: string | null = null;
let expiresAt: number = 0;
// 2026-05-20: single-object structure (token + issuedAt) replaced a loose
// `refreshToken: string | null` + ad-hoc `tokenIssuedAt` pair. Coherence
// between the two fields must hold across 3 read sites, 4 write sites, and
// 2 in-memory clear sites — the compiler can't enforce a parallel pair, so
// the structural shape makes the invariant impossible to break.
let currentRefreshToken: StoredRefreshToken | null = null;
let currentFamilyId: string | null = null;

// Deduplication: only one popup auth flow runs at a time.
// Without this, concurrent calls each open the same popup (same window name),
// but generate different PKCE verifiers — the first listener catches the code
// meant for the second verifier, causing "Invalid code verifier" errors.
let pendingAuthPromise: Promise<string> | null = null;
/** True from the moment `requestAccessToken` opens the consent popup until it closes or hands off.
 *  `pendingAuthPromise` is only assigned after the silent attempts, while the popup is already
 *  on screen, so `isInteractiveOAuthPending` reads this too. */
let interactivePopupOpen = false;

// Cached Google account email. `cachedEmailToken` records the ACCESS TOKEN the
// email was verified against via userinfo — so a primed guess (from persisted
// provider config, which may name a DIFFERENT account, e.g. the file owner) is
// never mistaken for the currently-signed-in account. See `fetchGoogleUserEmail`.
let cachedEmail: string | null = null;
let cachedEmailToken: string | null = null;

// Session-epoch guard. Bumped exactly once per session teardown
// (`clearGoogleSessionState` / `revokeToken`). Each async token-acquisition seam
// snapshots it at the start and discards its result if the epoch advanced while
// the network round-trip was in flight — so a token that resolves AFTER a
// sign-out can never be committed into the cleared (or next) session. See
// docs/plans/2026-06-14-session-epoch-guard-google-token.md.
let sessionEpoch = 0;

/** Current session epoch — consumed by driveTokenRecovery to guard its
 *  doc→local adopt boundary across an async read. */
export function getSessionEpoch(): number {
  return sessionEpoch;
}

/**
 * True if the session that started an acquisition (its `epochAtStart`) is still
 * current. On a stale epoch (a sign-out/teardown interleaved): best-effort revoke
 * the just-issued access token — a live Google credential that must die with the
 * session — and return false so the caller discards WITHOUT committing. The
 * `logEvent` (level 'info' — an EXPECTED discard) makes it observable, never a
 * silent drop. (The level 'error' `auth-epoch-leak` backstop in
 * `notifyTokenAcquired` is the separate "a guard was MISSED" signal.)
 */
function isSessionStillCurrent(epochAtStart: number, accessTokenToRevoke: string): boolean {
  if (epochAtStart === sessionEpoch) return true;
  fetch(`${GOOGLE_REVOKE_URL}?token=${accessTokenToRevoke}`, { method: 'POST' }).catch(() => {});
  logEvent({
    level: 'info',
    surface: 'auth-epoch-discard',
    message: 'discarded a Google token that resolved after sign-out (session epoch advanced)',
  });
  return false;
}

/**
 * Cancellation-shaped message used when an interactive acquisition is discarded
 * because the session was torn down mid-flow. `performPopupAuth` returns `string`
 * (string-or-throw), so it routes a discard through this channel; `isUserCancellation`
 * matches `user_cancel`, so callers treat it as benign abandonment. Centralized here
 * (one named constant) rather than re-derived as an inline literal at the throw site.
 */
const SESSION_DISCARDED_CANCEL = 'user_cancel: signed out during sign-in — token discarded';

/**
 * Where the refresh token being committed came from.
 *
 * ⚠️ ONE REQUIRED FIELD, NOT TWO OPTIONAL FLAGS, and that is the point. "Did
 * Google mint this token in this response, or are we re-homing one we already
 * hold?" is a SINGLE fact that two separate call-site decisions depend on (the
 * `issuedAt` stamp and the `op: 'mint'` counter). Encoding it as two optional
 * booleans with defaults means a future persisting seam can set half of it and
 * be silently wrong — and `migratePendingRefreshToken` below exists because
 * someone got exactly the `issuedAt` half wrong once already. Required, so a new
 * seam cannot inherit a default that is wrong for it; a union, so the next
 * variation adds a member rather than a third boolean.
 */
type RefreshTokenOrigin =
  /** Google issued this refresh token in THIS response. Stamp it `now`; count the mint. */
  | { kind: 'minted' }
  /**
   * Re-homing a token we already hold (adopted from the beanpod mirror). Carry the
   * source `issuedAt` LITERALLY and do not count a mint — see the two call-site
   * comments in `commitAcquiredToken`.
   */
  | { kind: 'adopted'; issuedAt: number | null };

/**
 * The single token-commit chokepoint shared by the three *persisting* acquisition
 * seams (silent auth-code, popup, redirect). Centralizes, in one place a future
 * seam can't skip: the pre-commit epoch re-check, the in-memory + IndexedDB writes,
 * the POST-PERSIST epoch re-check + rollback, the auto-refresh schedule, and the
 * subscriber notify.
 *
 * Post-persist rollback closes a TOCTOU: `storeGoogleRefreshToken` (db.put) and a
 * concurrent sign-out's `clearGoogleRefreshToken` (db.delete) are independent
 * auto-committing IDB ops on the same key, so a sign-out landing *during* the put
 * could leave a refresh token on disk for a torn-down session (a cold-start zombie).
 * Re-checking the epoch after the await and clearing on a stale epoch prevents that.
 *
 * Behaviour keyed on `interactive`:
 *  - interactive (popup/redirect, prompt=consent): a persist failure THROWS (the
 *    caller surfaces it); a missing refresh token is reported (consent should yield one).
 *  - silent (auth-code): a persist failure is swallowed + logged (non-critical — the
 *    next cold start just can't silent-refresh); a missing refresh token is expected.
 *
 * The seam still owns its own pre-exchange scope check and `epochAtStart` snapshot —
 * this helper is the commit step only.
 *
 * @returns `{ committed: true, token }` on success, or `{ committed: false }` when the
 *   session was torn down (the access token was best-effort revoked by
 *   `isSessionStillCurrent`/the rollback, and any persisted refresh token rolled back).
 */
async function commitAcquiredToken(args: {
  tokens: { access_token: string; expires_in: number; refresh_token?: string };
  interactive: boolean;
  epochAtStart: number;
  storageKey: string;
  refreshTokenOrigin: RefreshTokenOrigin;
}): Promise<{ committed: true; token: string } | { committed: false }> {
  const { tokens, interactive, epochAtStart, storageKey, refreshTokenOrigin } = args;

  // Pre-commit guard: discard if a sign-out cleared the session while the exchange
  // was in flight (best-effort revoke + info log happen inside isSessionStillCurrent).
  if (!isSessionStillCurrent(epochAtStart, tokens.access_token)) return { committed: false };

  accessToken = tokens.access_token;
  expiresAt = Date.now() + tokens.expires_in * 1000;

  let wrotePersisted = false;
  if (tokens.refresh_token) {
    // ⚠️ AN ADOPTED TOKEN KEEPS ITS SOURCE AGE. Re-stamping `Date.now()` on a
    // token we are merely re-homing invents a fresh age for a possibly-old
    // credential, which falsifies `refreshTokenAgeMs` in the `invalid_grant`
    // diagnostic below — the field that surfaces revocation patterns.
    // `migratePendingRefreshToken` already carries its source `issuedAt`
    // literally for this same reason.
    const issuedAt =
      refreshTokenOrigin.kind === 'adopted' ? refreshTokenOrigin.issuedAt : Date.now();
    currentRefreshToken = { token: tokens.refresh_token, issuedAt };
    try {
      await storeGoogleRefreshToken(storageKey, tokens.refresh_token, { issuedAt });
      wrotePersisted = true;
    } catch (e) {
      if (interactive) throw e; // surface to the caller (existing popup/redirect behaviour)
      // Silent: non-critical — the next cold start just can't silent-refresh. Surface
      // to the firehose to catch IDB-write regressions before reconnect-banner cascades.
      console.warn('[googleAuth] silent: failed to persist refresh token (non-critical)', e);
      logEvent({
        level: 'warn',
        surface: 'refresh-token-persist',
        message: `silent: failed to persist refresh token: ${e instanceof Error ? e.message : String(e)}`,
        error: e,
        context: { action: 'persist-refresh-token' },
      });
    }
  } else if (interactive) {
    // Consent should have returned a refresh token; if not, offline access wasn't
    // established. Surface instead of silently continuing.
    reportError({
      surface: 'auth-no-refresh-token',
      severity: 'warning',
      message: 'interactive auth returned no refresh token; offline access not established',
    });
  }

  // Post-persist re-check (closes the persist-ordering TOCTOU). An advanced epoch
  // means a sign-out interleaved during the IDB write above — roll back: revoke the
  // live access token, clear the just-written refresh token, and null in-memory. No
  // subscriber/email side-effects have run yet, so there is nothing else to undo.
  if (epochAtStart !== sessionEpoch) {
    fetch(`${GOOGLE_REVOKE_URL}?token=${tokens.access_token}`, { method: 'POST' }).catch(() => {});
    if (wrotePersisted) {
      try {
        await clearGoogleRefreshToken(storageKey);
      } catch (e) {
        console.warn('[googleAuth] post-persist rollback: failed to clear refresh token', e);
      }
    }
    accessToken = null;
    expiresAt = 0;
    currentRefreshToken = null;
    logEvent({
      level: 'info',
      surface: 'auth-epoch-discard',
      message:
        'discarded a Google token whose session was torn down during the refresh-token persist (post-persist rollback)',
    });
    return { committed: false };
  }

  // Count the mint only now that it has COMMITTED (survived the post-persist
  // rollback above) — logging earlier over-counted a token that was immediately
  // discarded/revoked. A refresh_token in the response means Google minted a new
  // grant (this Drive chokepoint never handles calendar); the success-side
  // counterpart to the revoke events for fleet-wide token-pressure (#62).
  //
  // ⚠️ AN ADOPTED TOKEN IS NOT A MINT. `tryCandidateRefreshToken` synthesizes a
  // `refresh_token` into the response (Google's refresh endpoint returns none) to
  // re-home a token the fleet already holds, so counting it here would inflate the
  // #62 token-pressure metric on exactly the devices this heals. The adopt has its
  // own counter: `candidate-accepted` on the `drive-token-adopt` surface.
  if (tokens.refresh_token && refreshTokenOrigin.kind === 'minted') {
    logTokenLifecycle({
      grant: 'drive',
      op: 'mint',
      outcome: 'ok',
      trigger: interactive ? 'interactive' : 'silent',
    });
  }

  scheduleAutoRefresh(tokens.expires_in);
  // Fire-and-forget: never block token return on subscriber work. The epoch-leak
  // backstop inside notifyTokenAcquired stays as the "a guard was MISSED" signal.
  notifyTokenAcquired(tokens.access_token, interactive, epochAtStart).catch(() => {});

  return { committed: true, token: tokens.access_token };
}

// Expiry callbacks — fire from the scheduled-refresh timer when the
// pre-expiry refresh attempt fails AND the cause is permanent. Transient
// (network blip / 5xx / `pendingSilentRefresh` race) does NOT fire these
// — we let the next visibility wake or caller try again silently.
type ExpiryCallback = () => void;
const expiryCallbacks: ExpiryCallback[] = [];
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

// Permanent-failure callbacks — fire when the silent-refresh path is no
// longer recoverable on its own. Two trigger conditions:
//
//   1. `invalid_grant` — refresh token revoked by Google or the user at
//      accounts.google.com. Definitive, fires immediately.
//   2. Retry-exhaustion streak — `SILENT_REFRESH_FAILURE_ESCALATION_THRESHOLD`
//      consecutive `attemptSilentRefresh` calls have failed after exhausting
//      their internal 3-attempt retry budget. Catches the case where each
//      individual failure looks transient (network/5xx/proxy hiccup) but the
//      system as a whole isn't recovering — without this, the reconnect
//      surface never appears and the user has to discover the dead state
//      manually via Settings.
//
// Subscribers should be idempotent. Counter resets on any successful token
// acquisition (silent or interactive) via `notifyTokenAcquired`, and the
// reconnect surface auto-clears via the existing `onTokenAcquired` self-heal
// path — so a recovered transient blip doesn't leave a stale banner.
type PermanentFailureCallback = () => void;
const permanentFailureCallbacks: PermanentFailureCallback[] = [];

// Counter persistence — sessionStorage-backed (per-tab, survives reload,
// cleans up on tab close) so reload-loops accumulate failures correctly.
// Same persistence tier as the offline queue. If sessionStorage is
// unavailable (private mode, quota), we fall back to in-memory counting
// and warn once per session — never silently skip the escalation path.
const FAILURE_COUNTER_KEY = 'beanies_silent_refresh_failures';

/**
 * One tab-scoped value this module mirrors to sessionStorage, named for its warn-once report.
 * In-memory state is always the primary source; sessionStorage only carries it across a reload.
 */
interface SessionStorageUse {
  /** The `reportError` surface for a storage failure. */
  surface: string;
  /** What the failure costs, for the console line. */
  consequence: string;
  /** The report's message noun: `sessionStorage <op> failed; <subject> persistence unavailable`. */
  subject: string;
}
const FAILURE_COUNTER_STORAGE: SessionStorageUse = {
  surface: 'silent-refresh-counter-storage',
  consequence:
    'silent-refresh failure counter will not survive page reloads. Falls back to in-memory counting.',
  subject: 'counter',
};
// ONE flag for every use, deliberately: a throwing sessionStorage is one fact about the tab (private
// mode, quota), so it is reported once, by whichever use hits it first, not once per value.
let storageWarnedThisSession = false;

function loadFailureCounter(): number {
  try {
    const v =
      typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(FAILURE_COUNTER_KEY) : null;
    return v ? Math.max(0, parseInt(v, 10) || 0) : 0;
  } catch (e) {
    warnStorageOnce(FAILURE_COUNTER_STORAGE, 'read', e);
    return 0;
  }
}
function persistFailureCounter(n: number): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(FAILURE_COUNTER_KEY, String(n));
    }
  } catch (e) {
    warnStorageOnce(FAILURE_COUNTER_STORAGE, 'write', e);
  }
}
function warnStorageOnce(use: SessionStorageUse, op: 'read' | 'write', err: unknown): void {
  if (storageWarnedThisSession) return;
  storageWarnedThisSession = true;
  console.warn(`[googleAuth] sessionStorage ${op} failed — ${use.consequence}`, err);
  reportError({
    surface: use.surface,
    message: `sessionStorage ${op} failed; ${use.subject} persistence unavailable`,
    error: err instanceof Error ? err : new Error(String(err)),
  });
}

// ── Sticky redirect preference (create's popup-blocked fallback) ─────────────
//
// Once the create flow has seen its popup blocked behind a person's tap, this tab treats itself
// as a redirect surface for every later Google sign-in, through `shouldUseRedirectAuth()`.
//
// ⚠️ THE ONE WRITER IS `preferRedirectAuth()`, AND ITS ONE CALLER IS `connectDriveStorage`'s
// popup-blocked arm. The popup opener only OBSERVES a block: it cannot tell a tap from a
// gesture-less background `requestAccessToken` (the photo sweep after a laptop sleep), and
// recording there would silently flip a healthy desktop tab to redirect sign-in.
//
// The in-memory flag is the primary source, so the current page redirects next even when
// sessionStorage throws. It is LOADED ONCE here at module init (like the counter above), so
// `shouldUseRedirectAuth()` stays a synchronous read with no storage I/O. sessionStorage, never
// localStorage: a new session tries the popup again, and a blocked desktop session does not
// poison the device for good. Rollback is one line: drop the read in `shouldUseRedirectAuth()`.
const REDIRECT_PREFERENCE_KEY = 'beanies_prefer_redirect_auth';
const REDIRECT_PREFERENCE_STORAGE: SessionStorageUse = {
  surface: 'redirect-preference-storage',
  consequence:
    'the redirect sign-in preference will not survive a page reload. Falls back to in-memory.',
  subject: 'redirect preference',
};

function loadRedirectPreference(): boolean {
  try {
    return (
      typeof sessionStorage !== 'undefined' &&
      sessionStorage.getItem(REDIRECT_PREFERENCE_KEY) === '1'
    );
  } catch (e) {
    warnStorageOnce(REDIRECT_PREFERENCE_STORAGE, 'read', e);
    return false;
  }
}

let redirectAuthPreferred = loadRedirectPreference();

/** Whether this tab has recorded the redirect preference. Read inside `shouldUseRedirectAuth`. */
export function isRedirectAuthPreferred(): boolean {
  return redirectAuthPreferred;
}

/**
 * Record that this tab must use full-page redirect sign-in from now on (see the block above).
 * Call ONLY behind a person's tap whose popup the browser blocked. Idempotent; logs
 * `redirect_preferred` once per tab.
 */
export function preferRedirectAuth(): void {
  if (redirectAuthPreferred) return;
  redirectAuthPreferred = true;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(REDIRECT_PREFERENCE_KEY, '1');
    }
  } catch (e) {
    warnStorageOnce(REDIRECT_PREFERENCE_STORAGE, 'write', e);
  }
  logEvent({
    level: 'info',
    surface: 'google-auth',
    message: 'this tab now prefers redirect sign-in',
    context: { action: 'redirect_preferred' },
  });
}

let consecutiveSilentRefreshFailures = loadFailureCounter();
// 2 retry-exhausted failures = 6 OAuth proxy fetches across two
// `attemptSilentRefresh` calls. Plenty of patience for transients while
// reaching the user fast on real failures.
/**
 * How many CONSECUTIVE transiently-exhausted silent refreshes before we accept
 * that the path is simply dead and raise the reconnect surface anyway.
 *
 * Deliberately far above the rejection threshold. A rejection is Google telling
 * us the grant is refused, which is worth acting on twice; a transient failure
 * is usually a tunnel or a flaky minute, and acting on it costs the user a
 * consent screen they did not need. But "transient forever" is not transient,
 * and escalation trigger 2 in the module header exists precisely for it.
 *
 * Each run is a full 5-attempt ladder (~22.5s), so this is a sustained dead
 * state, not a bad moment. NOT persisted across reloads, unlike the rejection
 * counter: a reload is itself a recovery attempt and a fresh tab deserves a
 * fresh benefit of the doubt.
 */
const TRANSIENT_EXHAUSTION_ESCALATION_THRESHOLD = 6;
let consecutiveTransientExhaustions = 0;

const SILENT_REFRESH_FAILURE_ESCALATION_THRESHOLD = 2;

function firePermanentFailureCallbacks(): void {
  permanentFailureCallbacks.forEach((cb) => {
    try {
      cb();
    } catch (err) {
      console.warn('[googleAuth] Permanent-failure callback error:', err);
    }
  });
}

// Token-acquisition callbacks. Fires after every successful access-token
// acquisition (popup, silent refresh, redirect). Subscribers receive the
// resolved Google account email (best-effort fetch), the token string,
// and an `interactive` flag indicating whether the acquisition came from
// a user-driven flow (popup / redirect) vs. a background silent refresh.
// The interactive flag lets the account-assertion subsystem distinguish
// a deliberate "switch account" acquisition from an incidental silent
// refresh that happened to fire during the switch flow.
type AcquiredCallback = (email: string | null, token: string, interactive: boolean) => void;
const acquiredCallbacks: AcquiredCallback[] = [];

/**
 * Check if Google Drive integration is configured (client ID set in env)
 */
export function isGoogleAuthConfigured(): boolean {
  return !!getClientId();
}

// The two OAuth string predicates moved to `oauthError.ts`, beside `isOAuthPolicyBlock` and their
// shared ordering contract, so the create-flow classifier can use them without importing this
// module. Re-exported here so no existing importer changes.
export { isUserCancellation, isPopupBlocked } from '@/services/google/oauthError';

/**
 * Whether the current browser should skip popup-based OAuth and use full-page
 * redirect auth instead. Two cases trigger this:
 *
 * **1. Any iOS / iPadOS WebKit browser** — Safari, Chrome-on-iOS,
 * Edge-on-iOS, etc. (they all run WebKit). A `window.open()` on iOS opens a
 * *new tab*, not a true popup, and `postMessage` from that tab back to the
 * opener is unreliable — worse, on a fresh tab the OAuth *continuation*
 * after the account chooser runs into iOS cookie / ITP partitioning and
 * Google returns a generic `invalid_request` 400 ("The server cannot
 * process the request because it is malformed"). Standalone-PWA iOS users
 * already worked because they were on the redirect path (case 2) — that's
 * the "works on some iPhones, not others" split a real user (Shaun, May
 * 2026) hit. Full-page redirect keeps everything in the one top-level
 * window, no cross-tab message, no fresh-tab cookie partition.
 *
 * **2. Any installed PWA in standalone display-mode** (Android Chrome,
 * Edge, …) — popups opened from a standalone PWA either fail to open or
 * open in a different browser context, so the `postMessage` bridge can't
 * reach back to the PWA window.
 *
 * History note: an earlier version routed *all* iOS through redirect, then
 * was narrowed to standalone-only because redirect-auth's ITP top-level
 * navigation was suspected of breaking the Google Picker iframe's auth
 * context (the cookie-consent → "API developer key invalid" chain). That
 * concern only ever affected the *load-existing-pod* picker, never
 * create-pod / connect-Drive; and the popup path's failure modes (above)
 * are worse and more common. If the Picker concern resurfaces on iOS it's
 * handled at the picker, not by reverting this. See ADR — iOS redirect OAuth.
 *
 * **3. A tab whose create popup was blocked**: `preferRedirectAuth()` records it, for this tab
 * only (sessionStorage), so no later sign-in in the tab re-hits the blocker.
 *
 * Safe to call at module/SSR time: returns false if `navigator`,
 * `window`, or `matchMedia` is missing.
 */
export function shouldUseRedirectAuth(): boolean {
  if (typeof window === 'undefined') return false;
  // Native (Capacitor): popups can't bridge postMessage back into the WebView,
  // and Google redirects to the verified App Link which the OS routes into the
  // app (appUrlOpen) — never to a popup. iOS/iPadOS WebKit: popup/new-tab OAuth
  // is fragile. Installed/standalone PWA: the popup→postMessage bridge is broken.
  // This is the single source of truth for "use redirect auth"; callers must not
  // re-test these separately. Detection primitives live in capabilities.ts.
  // See ADR-029. The last term is the tab's sticky preference, recorded only by create's
  // popup-blocked fallback (`preferRedirectAuth`); an in-memory read, no storage I/O.
  return isNative() || isIosOrIpadOs() || isStandalone() || isRedirectAuthPreferred();
}

/**
 * Try to obtain a valid access token without any interactive UI (no popup,
 * no redirect). Returns the token if cached or recoverable via silent
 * refresh, or null if interactive auth is required. Safe to call from
 * non-gesture contexts (page mount, background tasks).
 */
export async function tryGetSilentToken(): Promise<string | null> {
  if (isTokenValid()) return accessToken;
  return attemptSilentRefresh();
}

/**
 * Prime the in-memory refresh token (and family id) so the next
 * `attemptSilentRefresh()` uses it. Pure state setter — no I/O, no recovery
 * logic — exposed so `driveTokenRecovery` can seed a refresh token recovered
 * from the encrypted beanpod before a silent refresh, without reaching into
 * this module's private state. The caller is responsible for also persisting it
 * to the local store (`storeGoogleRefreshToken`) if it should survive a reload.
 */
export function primeRefreshToken(familyId: string, stored: StoredRefreshToken): void {
  currentFamilyId = familyId;
  currentRefreshToken = stored;
}

function getClientId(): string {
  return import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
}

/**
 * The single source of truth for the OAuth `redirect_uri`, native-aware. Both
 * `buildAuthUrl` and the token exchange MUST call this so the authorize request
 * and the code→token exchange always agree (a mismatch ⇒ HTTP 400
 * `redirect_uri_mismatch`). Exported so the calendar auth layer reuses the SAME
 * resolution instead of duplicating a web-only variant — a duplicate that
 * silently 400'd every native calendar exchange (authorize used `/oauth/native`,
 * the exchange used `/oauth/callback`). See ADR-029.
 */
export function getRedirectUri(): string {
  // Native uses the verified App Link (registered on the Web OAuth client).
  if (isNative()) return NATIVE_REDIRECT_URI;
  return `${window.location.origin}/oauth/callback`;
}

/**
 * Initialize auth for a family — loads stored refresh token from IndexedDB
 * AND installs the visibility-change wake listener (idempotent).
 * Call this once after login, before any Drive operations.
 */
export async function initializeAuth(familyId: string): Promise<void> {
  // Binding a (possibly different) family starts a fresh auth identity. A
  // revocation latch carried over from the previous family would mislabel this
  // family's by-design "no token stored" state as a revocation incident.
  if (currentFamilyId !== familyId) clearSessionFailureLatches();
  currentFamilyId = familyId;
  const stored = await getGoogleRefreshToken(familyId);
  if (stored) {
    currentRefreshToken = stored;
    console.warn('[googleAuth] Loaded refresh token for family', familyId);
  } else {
    // Family key empty — rescue a token orphaned under __pending__ by a
    // redirect-auth reconnect (completeRedirectAuth stores under __pending__
    // when the family isn't bound yet at App-init Step 2b). This is the
    // self-heal path; it runs on every cold boot via syncStore.initialize().
    // Wrap ONLY the migrate call: `getGoogleRefreshToken` above already reports
    // its own IDB read errors, and syncStore.initialize() only console.warns an
    // initializeAuth rejection — without this we'd lose the firehose signal.
    try {
      const rescued = await migratePendingRefreshToken(familyId);
      if (rescued) {
        logEvent({
          level: 'info',
          surface: 'auth-init',
          message: 'rescued orphaned pending refresh token → family key',
          context: { family_id: familyId },
        });
      } else {
        logEvent({
          level: 'warn',
          surface: 'auth-init',
          message: 'startup: no refresh token under family or pending key',
          context: { family_id: familyId },
        });
      }
    } catch (e) {
      reportError({
        surface: 'auth-init',
        message: 'pending-token rescue failed',
        error: e,
      });
    }
  }
  // Different-account sign-in reset (#62): if the account authenticating now
  // differs from the one that last authenticated, revoke + clear the DEPARTED
  // account's stale token state. DISPATCHED (not awaited): the new session never
  // depends on it (it targets the OLD account + writes a breadcrumb for the NEXT
  // sign-in), and dispatching keeps EVERYTHING — including a possible userinfo
  // fetch on a warm re-init — off the load-bearing bind path (code-review
  // finding). `reconcileDepartedAccount` wraps its whole body in try/catch, so it
  // can never reject; the `void` is safe.
  void reconcileDepartedAccount(familyId);
  installAuthWakeListener();
}

/**
 * Detect a different-account sign-in and, if so, dispatch a teardown of the
 * previously-authenticated (departed) account's token artifacts (#62).
 *
 * The teardown targets ONLY the previous family's token slot (`prev.familyId`),
 * never the family just bound (`familyId`) — the `prev.familyId !== familyId`
 * guard makes that impossible, so it can never clobber the new session, the
 * cold-boot re-bind, or the same-family in-app account switch. Detection uses the
 * OAuth-verified email (no network call on cold boot → no-op) and never throws
 * out: `initializeAuth` is load-bearing on every cold boot.
 */
async function reconcileDepartedAccount(familyId: string): Promise<void> {
  try {
    const newEmail = await ensureVerifiedGoogleAccountEmail();
    if (!newEmail) return; // cold boot / no live session → not an account change
    const prev = getLastGoogleAccount();
    if (prev && prev.familyId !== familyId && prev.email.toLowerCase() !== newEmail.toLowerCase()) {
      logEvent({
        level: 'info',
        surface: 'account-switch-reset',
        message: 'different account signed in — resetting the departed account',
        context: { action: 'teardown-departed-account' },
      });
      // DISPATCHED, not awaited: touches only the departed account and is
      // offline-durable/idempotent. Awaiting would put an old-account network
      // revoke on the load-bearing bind path (every cold boot / load awaits it).
      void teardownDepartedAccount(prev);
    } else {
      logEvent({
        level: 'info',
        surface: 'account-switch-reset',
        message: 'same account (or first sign-in) — no teardown',
        context: { action: 'noop-same-account' },
      });
    }
    setLastGoogleAccount(newEmail, familyId); // refresh the breadcrumb either way
  } catch (e) {
    // Detection must NEVER break the bind.
    logEvent({
      level: 'warn',
      surface: 'account-switch-reset',
      message: 'departed-account reconcile failed (non-blocking)',
      error: e instanceof Error ? e : new Error(String(e)),
      context: { action: 'reconcile-error' },
    });
  }
}

/**
 * Best-effort teardown of a departed Google account's token artifacts (#62).
 * Every step is keyed on `prev.familyId` and no-ops if that slot is already
 * empty (a stale/deleted-family breadcrumb can only cause a no-op, never data
 * loss). Each step is independently guarded so one failure never skips the rest.
 * The `.beanpod` mirror is NOT cleared here — the departed family's doc is not
 * resident on a cross-family switch; that is covered by the full-sign-out clear
 * (authStore) + the per-account `matchesBoundAccount` recovery guard.
 */
async function teardownDepartedAccount(prev: LastGoogleAccount): Promise<void> {
  // 1. Revoke the old grant (whole-grant: kills old Drive + Calendar together).
  // ✅ SURVIVING REVOKE 1 of 4 (audit 2026-09-08). Safe: a genuinely DIFFERENT
  // Google account is taking over this device, so the departing account's grant
  // is not one anybody here still wants. Whole-grant is the intent, not a
  // side effect.
  try {
    const stored = await getGoogleRefreshToken(prev.familyId);
    await revokeGrant(stored?.token, { grant: 'drive', trigger: 'account-change' });
  } catch (e) {
    reportError({
      surface: 'account-switch-reset',
      severity: 'warning',
      message: 'departed-account grant revoke failed',
      error: e instanceof Error ? e : new Error(String(e)),
      context: { action: 'teardown-revoke', family_id: prev.familyId },
    });
  }
  // 2. Clear the old IndexedDB (+ localStorage mirror) refresh token.
  try {
    await clearGoogleRefreshToken(prev.familyId);
    logEvent({
      level: 'info',
      surface: 'account-switch-reset',
      message: 'departed-account refresh token cleared',
      context: { action: 'cleared-token', family_id: prev.familyId },
    });
  } catch (e) {
    reportError({
      surface: 'account-switch-reset',
      severity: 'warning',
      message: 'departed-account token clear failed',
      error: e instanceof Error ? e : new Error(String(e)),
      context: { action: 'teardown-token', family_id: prev.familyId },
    });
  }
  // 3. Reset the old provider-config binding so a later return can't resurrect
  //    the stale bound account.
  try {
    await clearProviderConfig(prev.familyId);
    logEvent({
      level: 'info',
      surface: 'account-switch-reset',
      message: 'departed-account provider config cleared',
      context: { action: 'cleared-config', family_id: prev.familyId },
    });
  } catch (e) {
    reportError({
      surface: 'account-switch-reset',
      severity: 'warning',
      message: 'departed-account config clear failed',
      error: e instanceof Error ? e : new Error(String(e)),
      context: { action: 'teardown-config', family_id: prev.familyId },
    });
  }
}

// Window of time before `expiresAt` that triggers a proactive refresh on
// tab-wake / page-mount. 2 min absorbs the typical 5–30s of wake-handler
// latency without refreshing more often than necessary.
const WAKE_REFRESH_THRESHOLD_MS = 120_000;
let wakeListenerInstalled = false;
let wakeListenerHandler: (() => void) | null = null;

// Wake events that should trigger a silent refresh if the access token is
// near or past expiry. Each event covers a real-world recovery path that
// the others miss:
//
//   - `visibilitychange` — tab becomes visible (the original handler).
//   - `focus`            — cross-window/cross-tab focus restore on
//                          Chrome desktop (visibilitychange doesn't always
//                          fire for window-to-window switches).
//   - `pageshow`         — BFCache restore on mobile Safari/Chrome after
//                          device sleep/wake (load-bearing on mobile —
//                          neither visibilitychange nor focus fires here).
//   - `online`           — network recovery after offline. Cheap;
//                          deduplicated via `pendingSilentRefresh`.
//
// All triggers funnel through the same `refreshIfStale` callback and are
// coalesced by the `pendingSilentRefresh` dedupe in `attemptSilentRefresh`.
type WakeEventBinding = readonly [target: EventTarget, event: string];
function getWakeEventBindings(): readonly WakeEventBinding[] {
  // Resolved at install/teardown time, not module-eval time, so we don't
  // crash in non-DOM contexts (vitest happy-dom, SSR).
  return [
    [document, 'visibilitychange'],
    [window, 'focus'],
    [window, 'pageshow'],
    [window, 'online'],
  ] as const;
}

/**
 * Install a `visibilitychange` listener that proactively refreshes the
 * access token when the tab becomes visible AND the token expires within
 * `WAKE_REFRESH_THRESHOLD_MS`. Idempotent — safe to call from every
 * `initializeAuth` invocation.
 *
 * Why this exists: the scheduled-refresh `setTimeout` is module-level
 * state that dies on full page reload AND is throttled while the tab is
 * hidden. A user who leaves the tab open overnight returns to an expired
 * access token; without this listener, the next sync attempt or file
 * poll fires `getValidTokenSilent`, which throws `TokenExpiredError`,
 * which bubbles up — and even though our refresh-token flow can recover
 * silently, the failure surfaces visibly to the user. This listener runs
 * the silent refresh **before** any sync code can race.
 *
 * Idempotency notes:
 *   - The `wakeListenerInstalled` guard prevents stacked listeners
 *   - `attemptSilentRefresh` is internally deduplicated via
 *     `pendingSilentRefresh`, so concurrent triggers (visibility +
 *     scheduled-timer) don't double-fetch
 *   - We also fire once at install time, which covers full page reload
 *     and the SW-update reload path ("get fresh beans" banner).
 */
function installAuthWakeListener(): void {
  if (wakeListenerInstalled) return;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  wakeListenerInstalled = true;

  const refreshIfStale = (): void => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!currentRefreshToken) return;
    const willExpireSoon = Date.now() + WAKE_REFRESH_THRESHOLD_MS >= expiresAt;
    if (!willExpireSoon) return;
    void attemptSilentRefresh().catch(() => {
      // Errors are already logged inside performSilentRefresh; swallow
      // so the listener never throws into the browser's event loop.
    });
  };

  wakeListenerHandler = refreshIfStale;
  for (const [target, event] of getWakeEventBindings()) {
    target.addEventListener(event, refreshIfStale);
  }
  // Fire once on install — covers cold boot / full reload / SW update,
  // where module state has been wiped and the access token is null.
  refreshIfStale();
}

/**
 * Test-only — remove all wake listeners and reset install state. Used by
 * vitest's `afterEach` to clean up before `vi.resetModules()` discards
 * the module, preventing stale listeners from accumulating across test
 * cases. Production code never calls this.
 */
export function __resetWakeListenerForTesting(): void {
  if (wakeListenerHandler && typeof document !== 'undefined' && typeof window !== 'undefined') {
    for (const [target, event] of getWakeEventBindings()) {
      target.removeEventListener(event, wakeListenerHandler);
    }
  }
  wakeListenerHandler = null;
  wakeListenerInstalled = false;
}

/**
 * Migrate a pending refresh token to a real family-scoped key.
 *
 * During login-page OAuth (no family yet), the refresh token is stored under
 * a temporary pending key. Once a family is adopted/created from the Drive
 * file, call this to move the token to the family-scoped key and update
 * in-memory state.
 */
export async function migratePendingRefreshToken(familyId: string): Promise<boolean> {
  const pending = await getGoogleRefreshToken(PENDING_FAMILY_KEY);
  if (!pending) return false;

  // INVARIANT: migrate ONLY when the family key is empty — never clobber a good
  // family token with a (possibly stale) pending one. A redirect-auth reconnect
  // writes a FRESH token under __pending__ while the family key is empty (the
  // bad token, if any, was already cleared on invalid_grant), so this guard
  // still migrates the case that matters. See the 2026-05-20 plan.
  const existing = await getGoogleRefreshToken(familyId);
  if (existing) return false;

  // Move to the family-scoped key. Forward `pending.issuedAt` LITERALLY —
  // including `null` for legacy bare-string pending entries. Coercing to
  // `Date.now()` here would invent a fresh timestamp for a possibly-old
  // token and mask the revocation patterns the diagnostic is meant to
  // surface (2026-05-20).
  await storeGoogleRefreshToken(familyId, pending.token, { issuedAt: pending.issuedAt });
  await clearGoogleRefreshToken(PENDING_FAMILY_KEY);

  // Update in-memory state
  currentFamilyId = familyId;
  currentRefreshToken = pending;
  console.warn('[googleAuth] Migrated pending refresh token to family', familyId);
  return true;
}

/**
 * Backward compatibility — no-op. Previously loaded the GIS script.
 * Consumers can safely call this; it does nothing in the PKCE flow.
 */
export async function loadGIS(): Promise<void> {
  // No-op — PKCE does not require external scripts
}

/**
 * The native refusal kinds already reported this session. Once per kind: a lapsed
 * grant makes every per-photo caller refuse, and an unthrottled warn per call would
 * spend the shared `native-oauth` rate budget the redirect diagnostics need.
 */
const nativeRefusalsLogged = new Set<string>();

function noteNativeRefusal(
  detail: 'choose-account' | 'force-consent' | 'refresh-failed' | 'no-refresh-token'
): void {
  if (nativeRefusalsLogged.has(detail)) return;
  nativeRefusalsLogged.add(detail);
  logEvent({
    level: 'warn',
    surface: 'native-oauth',
    message: 'native token request needs a reconnect; no popup on native',
    context: { action: 'native-interactive-refused', detail },
  });
}

/**
 * Whether an interactive `requestAccessToken(options)` call will open the OAuth popup (web popup
 * transport): with a valid cached token and no account chooser it returns the token silently and
 * nothing opens. The one source for that decision; the create flow's connect seam reads it before
 * the call to pre-stash a "popup in flight" resume reason, so a reload mid-popup can be explained.
 */
export function willOpenConsentPopup(options?: {
  forceConsent?: boolean;
  chooseAccount?: boolean;
}): boolean {
  // Mirrors `requestAccessToken`'s refusal of a build the proxy refused (R1): nothing opens.
  if (refusedAsAppTooOldThisSession) return false;
  // Mirrors `requestAccessToken`'s `wantsFreshGrant`: either flag clears the cached token first.
  return Boolean(options?.forceConsent || options?.chooseAccount) || !isTokenValid();
}

/**
 * Request an OAuth access token via PKCE popup flow.
 *
 * If a valid token exists, returns it immediately.
 * If a refresh token is available, tries silent refresh first.
 * Otherwise, opens the Google consent popup (web only: on native it never opens a
 * popup or iframe, and a request that would need one throws `TokenExpiredError`).
 *
 * Concurrent calls are deduplicated — only one popup auth flow runs at a time.
 * Additional callers receive the same promise. This prevents PKCE verifier
 * mismatches when the same popup window is reused by a second call.
 *
 * @param options.forceConsent - Re-ask for permissions on the SAME account (`prompt=consent`).
 *   ⚠️ This SUPPRESSES the account chooser. For "let me pick a different account", pass
 *   `chooseAccount` instead.
 * @param options.loginHint - Email to pre-fill Google's account chooser
 *   with (e.g. the user's expected Google account). Helps users with
 *   multiple Google accounts pick the right one and reduces account drift.
 */
export async function requestAccessToken(options?: {
  forceConsent?: boolean;
  /**
   * Show Google's account chooser.
   *
   * ⚠️ Distinct from `forceConsent`, which maps to `prompt='consent'` and SUPPRESSES the
   * chooser. The two read like synonyms and are opposites; a caller wanting "let me pick a
   * different account" needs this one.
   */
  chooseAccount?: boolean;
  /**
   * Ask for OFFLINE ACCESS: add `consent` to the prompt so Google returns a refresh token.
   *
   * ⚠️ DELIBERATELY NOT PART OF `wantsFreshGrant`. It changes the prompt on a call that was
   * ALREADY going interactive, and nothing else. Every silent path above still runs first.
   * That distinction is the whole safety argument: the iOS closed consent loop was caused by
   * skipping the silent token (which forces a full-page redirect instead of opening the
   * Picker), not by the prompt value, and `useJoinFlow`'s own test pins `chooseAccount: false`
   * on that path for exactly this reason.
   *
   * Why a joiner needs it: Google returns a `refresh_token` only when the prompt includes
   * `consent`. A joiner whose account has already granted these scopes elsewhere — their
   * phone, another browser — gets an access token and nothing to refresh it with, so Drive
   * quietly stops working about an hour after they join. `auth-no-refresh-token` is the
   * warning that fires when that happens today.
   *
   * Scoped to the join / first-grant path on purpose. Widening the app-wide default would
   * re-prompt every ordinary token acquisition, which is a far bigger behaviour change.
   */
  offlineAccess?: boolean;
  loginHint?: string;
  // Optional OAuth scope string. Defaults to DRIVE_SCOPES (existing callers
  // unchanged). The unified reconnect (tracker #62, commit 5) passes the
  // Drive+Calendar union so ONE popup consent restores both grants.
  scope?: string;
}): Promise<string> {
  // Fast paths that don't need deduplication
  const clientId = getClientId();
  if (!clientId) {
    throw new Error(
      'Google Client ID not configured. Set VITE_GOOGLE_CLIENT_ID in your .env file.'
    );
  }

  // The proxy refused this build this session (R1): every exchange a consent screen would end in
  // is refused the same way, so open nothing and hand back the update-required error.
  if (refusedAsAppTooOldThisSession) throw appTooOldTokenError();

  // ⚠️ NO POPUP, AND NO SILENT IFRAME, ON NATIVE. Capacitor Android hands every
  // WebView navigation whose host is not the app's to the OS as an ACTION_VIEW
  // intent, so the web path's `window.open('about:blank')` opened FULL CHROME on a
  // blank page, and the silent auth-code iframe would open Chrome on Google's URL.
  // The popup could never complete here either: native interactive auth is the
  // system-browser redirect (`startRedirectAuth`). Shipped as a blank Chrome page on
  // every Android cold start once the photo public-link sweep began asking for a
  // token in the background (2026-10-05). On native the only paths are the cached
  // token and the refresh token; anything more is a reconnect, which callers
  // already handle from `TokenExpiredError`.
  //
  // ABOVE the `wantsFreshGrant` clear, deliberately: a fresh grant cannot be
  // obtained here, so refusing must not first throw away a working token. And the
  // refresh is attempted without checking `currentRefreshToken`, because
  // `attemptSilentRefresh` reloads it from IndexedDB on a cold start.
  if (isNative()) {
    const freshGrant = Boolean(options?.forceConsent || options?.chooseAccount);
    if (!freshGrant) {
      if (isTokenValid()) return accessToken!;
      const silentToken = await attemptSilentRefresh();
      if (silentToken) return silentToken;
      // A reconnect can land while this request waited on the refresh above.
      if (isTokenValid()) return accessToken!;
      // The refresh above was refused as too old (R1): name that, never a plain reconnect.
      if (refusedAsAppTooOldThisSession) throw appTooOldTokenError();
    }
    noteNativeRefusal(
      options?.chooseAccount
        ? 'choose-account'
        : options?.forceConsent
          ? 'force-consent'
          : currentRefreshToken
            ? 'refresh-failed'
            : 'no-refresh-token'
    );
    throw new TokenExpiredError();
  }

  // ⚠️ `chooseAccount` MUST BYPASS EVERY SILENT PATH BELOW, not just the consent screen.
  // "Sign in with a different account" is only ever reached by someone who is already signed
  // in — so the cached token is valid, the refresh token works, and the silent auth-code
  // exchange succeeds. Each one returns a token for the account they are trying to leave, and
  // the chooser never opens. Honouring the `prompt` alone would have left the escape hatch as
  // dead as the bug it exists to escape.
  const wantsFreshGrant = Boolean(options?.forceConsent || options?.chooseAccount);

  // If forcing consent, clear existing token so we don't short-circuit (`willOpenConsentPopup`
  // folds the same two flags in, so its answer below matches this clear).
  if (wantsFreshGrant) {
    clearTokenState();
  }

  // Return cached token if still valid. `willOpenConsentPopup` is THE predicate for "this call
  // opens a window": the create flow's connect seam pre-stashes a resume reason on it, so the two
  // sites must never drift.
  if (!willOpenConsentPopup(options)) {
    return accessToken!;
  }

  // Deduplicate concurrent popup auth flows (check before opening popup)
  //
  // ⚠️ BUT NOT FOR `chooseAccount`. This was the one silent path the bypass above missed,
  // and it is the worst of them because it runs AFTER `clearTokenState()` has already thrown
  // the tokens away. Any popup already in flight — a background reconnect, a sibling surface,
  // the user's own earlier tap still sitting on Google's screen — and "sign in with a
  // different account" hands back THAT flow's token: `performPopupAuth` never runs, the
  // chooser never opens, `prompt=select_account consent` is never sent, and Settings then
  // calls `handleGoogleReconnected()` believing the switch happened. The invariant stated
  // above says every silent path; this is one.
  if (pendingAuthPromise && !options?.chooseAccount) {
    console.warn('[googleAuth] Auth flow already in progress — joining existing request');
    return pendingAuthPromise;
  }

  // Open a blank popup IMMEDIATELY — before any async work — to preserve
  // the user-gesture context. Mobile browsers block window.open() calls
  // that happen inside async callbacks (the gesture is "consumed" by the
  // microtask). If silent refresh succeeds, we close the unused popup.
  // Only open when there's no cached token (checked above) and we may need
  // interactive auth. Throws synchronously if popup is blocked.
  const popup = openBlankPopup();
  interactivePopupOpen = true;

  try {
    // Try silent refresh first (if we have a refresh token)
    if (currentRefreshToken && !options?.chooseAccount) {
      const silentToken = await attemptSilentRefresh();
      if (silentToken) {
        // Don't need the popup after all — close it
        if (!popup.closed) popup.close();
        return silentToken;
      }
    }

    // Try silent auth-code (handles the Marketplace-installed case where
    // scopes are pre-granted at install time). forceConsent skips this —
    // the caller is explicitly asking for a fresh consent flow.
    if (!wantsFreshGrant && !refusedAsAppTooOldThisSession) {
      const silentToken = await attemptSilentAuthCode(clientId);
      if (silentToken) {
        if (!popup.closed) popup.close();
        return silentToken;
      }
    }

    // ⚠️ A SILENT PATH ABOVE WAS REFUSED AS TOO OLD (R1), and the consent popup would end in a
    // code exchange refused the same way. Before this, a joiner whose Google account already held
    // the grant had the silent auth-code exchange refused, swallowed as "non-critical", and then
    // a consent screen and a second refused exchange from the same tap.
    if (refusedAsAppTooOldThisSession) {
      if (!popup.closed) popup.close();
      throw appTooOldTokenError();
    }

    const promise = performPopupAuth(clientId, popup, options);
    pendingAuthPromise = promise;

    try {
      return await promise;
    } finally {
      // Only clear if this is still the active promise
      if (pendingAuthPromise === promise) {
        pendingAuthPromise = null;
      }
    }
  } finally {
    // Every exit: a silent success closed the popup, and `waitForAuthCode` closes it on its own
    // settle, so the consent window is no longer this call's to wait on.
    interactivePopupOpen = false;
  }
}

/**
 * Attempt a fully-silent OAuth authorization-code flow via a hidden iframe.
 *
 * Used for the Marketplace-installed case: when a user installs beanies.family
 * from the Google Workspace Marketplace, Google grants the listing's scopes
 * (drive.file + userinfo.email) at install time. A subsequent OAuth call from
 * our app with prompt=none will then return an authorization code without
 * showing any consent UI — eliminating the "second SSO" Google's review team
 * flagged.
 *
 * Returns the access token on success, or null if silent auth is not possible
 * (no Google session, scopes not pre-granted, X-Frame blocked the iframe,
 * timed out, or any other failure mode). Callers fall back to interactive
 * popup auth on null.
 *
 * Listener model: the iframe's OAuthCallbackPage detects iframe context (no
 * window.opener, but window.parent !== window) and posts to window.parent.
 * We listen for the same `oauth-callback` message type as the popup flow;
 * timing is sequential (silent runs to completion before popup auth begins),
 * so the two listeners don't collide.
 */
async function attemptSilentAuthCode(clientId: string): Promise<string | null> {
  const epochAtStart = sessionEpoch;
  let codeVerifier: string;
  let codeChallenge: string;
  try {
    codeVerifier = generateCodeVerifier();
    codeChallenge = await generateCodeChallenge(codeVerifier);
  } catch (e) {
    console.warn('[googleAuth] silent: PKCE setup failed', e);
    return null;
  }

  const authUrl = buildAuthUrl(clientId, codeChallenge, 'none');

  const code = await new Promise<string | null>((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.setAttribute('aria-hidden', 'true');

    let resolved = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    function cleanup() {
      window.removeEventListener('message', handler);
      if (timer) clearTimeout(timer);
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }

    function handler(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== 'oauth-callback') return;
      if (resolved) return;
      resolved = true;
      cleanup();
      if (event.data.error) {
        // Expected silent-fail signals: login_required, consent_required,
        // interaction_required. Logged at info level — they're normal for
        // direct-signup users who haven't pre-granted scopes.
        console.info('[googleAuth] silent auth-code returned non-fatal error:', event.data.error);
        resolve(null);
        return;
      }
      if (event.data.code) {
        resolve(event.data.code);
        return;
      }
      resolve(null);
    }

    window.addEventListener('message', handler);

    // Cap the wait. Silent flows resolve in ~1s typically; 5s leaves plenty
    // of headroom while keeping the about:blank popup visible only briefly
    // when silent is going to fail.
    timer = setTimeout(() => {
      if (resolved) return;
      resolved = true;
      cleanup();
      console.info('[googleAuth] silent auth-code attempt timed out');
      resolve(null);
    }, 5000);

    iframe.src = authUrl;
    document.body.appendChild(iframe);
  });

  if (!code) return null;

  try {
    const tokens = await exchangeDriveCode({
      code,
      codeVerifier,
      redirectUri: getRedirectUri(),
      clientId,
    });

    if (tokens.scope && !tokens.scope.includes('drive.file')) {
      console.info('[googleAuth] silent auth-code returned without drive.file scope');
      return null;
    }

    // Commit via the shared chokepoint (epoch re-check → persist → post-persist
    // rollback → schedule → notify). interactive=false: a missing refresh token is
    // expected for silent flows and a persist failure is non-fatal.
    const result = await commitAcquiredToken({
      tokens,
      interactive: false,
      epochAtStart,
      storageKey: currentFamilyId ?? PENDING_FAMILY_KEY,
      refreshTokenOrigin: { kind: 'minted' },
    });
    if (!result.committed) return null;

    console.info(
      `[googleAuth] silent auth-code succeeded — token acquired without consent prompt (expires in ${tokens.expires_in}s)`
    );
    return result.token;
  } catch (e) {
    console.warn('[googleAuth] silent auth-code token exchange failed (non-critical)', e);
    return null;
  }
}

/**
 * Internal: perform the actual popup OAuth flow. Callers should go through
 * requestAccessToken() which handles caching, silent refresh, and deduplication.
 */
async function performPopupAuth(
  clientId: string,
  popup: Window,
  options?: {
    forceConsent?: boolean;
    chooseAccount?: boolean;
    offlineAccess?: boolean;
    loginHint?: string;
    scope?: string;
  }
): Promise<string> {
  const epochAtStart = sessionEpoch;
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = await generateCodeChallenge(codeVerifier);

  // ⚠️ `chooseAccount` WINS over `forceConsent`, because they request opposite screens and only
  // one caller ever asks for the chooser explicitly. `forceConsent` remains the default shape for
  // recovery surfaces that want a fresh permission grant on the SAME account.
  //
  // ⚠️ AND `chooseAccount` ASKS FOR BOTH, not for `select_account` alone. `prompt` is a
  // space-delimited list, and a bare `select_account` suppresses the `refresh_token`: the very
  // person using the chooser is picking a second Google account that has usually ALREADY
  // granted the scopes, so Google returns an access token and nothing to refresh it with. The
  // switch appears to work, and every later cold start needs a fresh consent. Asking for
  // `consent` alongside it keeps offline access on the account they just chose.
  const prompt = options?.chooseAccount
    ? 'select_account consent'
    : options?.forceConsent
      ? 'consent'
      : options?.offlineAccess
        ? // Same pair as `chooseAccount`, for a caller that needs a REFRESH TOKEN but has no
          // reason to think the signed-in account is wrong. The chooser still shows (this is
          // a first grant on this device, so naming the account is useful), and `consent`
          // is what makes Google hand back offline access. See `offlineAccess`.
          'select_account consent'
        : // Unchanged default. Not widened to include `consent` here: that would re-prompt
          // every ordinary token acquisition in the app, which is a far larger behaviour
          // change than this fix, and nothing observed points at it.
          'select_account';

  // ⚠️ NO REVOKE-BEFORE-MINT HERE. Removed 2026-09-08; do not reinstate without
  // reading this comment and `docs/investigations/2026-09-08-compaction-fallout.md`.
  //
  // This used to revoke the prior token whenever `forceConsent` was set, to keep
  // the account's live-token count flat under Google's ~100-token FIFO cap (#62).
  // The cost was far larger than the benefit: Google's revoke endpoint is
  // WHOLE-GRANT for the (user, client_id) pair (see `googleRevoke.ts` header), and
  // Drive and Calendar share one client_id, so every reconnect killed the grant on
  // EVERY device of that account and on the calendar too. Since #62 the fleet
  // converges on one mirrored refresh token per family (`driveTokenRecovery.ts`),
  // so one revoke here put every other device into a consent screen, whose own
  // revoke then killed this one: a ping-pong that cost greg a re-consent every few
  // hours across four devices.
  //
  // What we gave up, stated plainly: nothing keeps the token pool flat on a forced
  // consent any more. Judged the better trade — the eviction needs ~100 accumulated
  // tokens for one account, while the revoke was deterministic on every reconnect,
  // and the `explicit-disconnect` / `account-change` revokes still tidy the pool.
  //
  // ⚠️ NARROWER THAN IT FIRST LOOKED. The `signout` pair lives in `revokeToken`,
  // which has NO production caller, so nothing revokes on an ordinary sign-out.
  // The real margin under the #62 cap is therefore smaller than this trade-off
  // assumed, and the watch-item below will trip sooner. If eviction turns out to
  // be real, the fix is a token-hygiene pass, NOT a revoke here; Google offers no
  // narrower revoke than whole-grant.
  //
  // Watch `token_op: 'revoke'` + `token_outcome: 'skipped'` against
  // `surface: 'drive-token-silent-reconnect'` failures. If both climb together, the
  // #62 cap is biting and this decision needs revisiting.
  if (options?.forceConsent) {
    logTokenLifecycle({
      grant: 'drive',
      op: 'revoke',
      outcome: 'skipped',
      reason: 'reconnect-revoke-removed',
      trigger: 'reconnect',
    });
  }

  const authUrl = buildAuthUrl(
    clientId,
    codeChallenge,
    prompt,
    options?.loginHint,
    undefined,
    options?.scope
  );
  const code = await waitForAuthCode(popup, authUrl);

  const tokens = await exchangeDriveCode({
    code,
    codeVerifier,
    redirectUri: getRedirectUri(),
    clientId,
  });

  // Validate that Drive file scope was granted (Google granular consent lets users deselect it)
  if (tokens.scope && !tokens.scope.includes('drive.file')) {
    clearTokenState();
    // Typed so callers branch on `instanceof` and route the user to a clear
    // "allow file access" reconnect prompt rather than a silent dead-end
    // (2026-06-19, finding 3).
    throw new DriveConsentDeniedError(
      'Google Drive file access was not granted. Please allow file access when prompted.'
    );
  }

  // Commit via the shared chokepoint. interactive=true: a persist failure throws
  // (surfaced to the caller) and a missing refresh token is reported. Interactive
  // connect/reconnect callers force prompt=consent, so Google returns a
  // refresh_token; when no family is active yet (login page) it is stored under the
  // pending key so it survives the page refresh (see `initializeAuth`).
  const result = await commitAcquiredToken({
    tokens,
    interactive: true,
    epochAtStart,
    storageKey: currentFamilyId ?? PENDING_FAMILY_KEY,
    refreshTokenOrigin: { kind: 'minted' },
  });
  if (!result.committed) {
    // Signed out mid-flow — benign. This function's contract is string-or-throw, so
    // route the discard through the shared cancellation channel (isUserCancellation
    // matches SESSION_DISCARDED_CANCEL); callers treat it as abandonment. The access
    // token was already best-effort revoked inside commitAcquiredToken.
    throw new Error(SESSION_DISCARDED_CANCEL);
  }

  console.warn(`[googleAuth] Token acquired via PKCE, expires in ${tokens.expires_in}s`);
  return result.token;
}

/**
 * Check if the current token is still valid
 */
export function isTokenValid(): boolean {
  return !!accessToken && Date.now() < expiresAt;
}

/**
 * Drop the cached ACCESS token (never the refresh token), so the next
 * acquisition actually asks Google instead of trusting the local clock.
 *
 * ⚠️ THIS IS WHAT MAKES "RECONNECT" MEAN SOMETHING when the grant was revoked on
 * ANOTHER device. `isTokenValid()` is a pure local expiry check: it never
 * contacts Google, so a token revoked elsewhere keeps reading valid until its own
 * TTL lapses. Every reconnect path short-circuits on it —
 * `tryReconnectSilently` returns true at its FIRST line — so the user pressed
 * reconnect, nothing was acquired, the banner was dismissed, and the very next
 * request 401'd again. An infinite human loop with a success message on top.
 *
 * Call this wherever a 401 has just been OBSERVED. The refresh token is
 * deliberately untouched: it may well still be good, and the silent path should
 * get the chance to use it before anyone is shown a consent screen.
 */
export function invalidateAccessToken(): void {
  accessToken = null;
  expiresAt = 0;
}

/**
 * Get the current access token. Returns null if not valid.
 */
export function getAccessToken(): string | null {
  return isTokenValid() ? accessToken : null;
}

// Deduplication: only one silent refresh runs at a time.
let pendingSilentRefresh: Promise<string | null> | null = null;

// ─── Silent refresh diagnostic capture ───────────────────────────────────────
//
// The cold-start-reconnect-escalation surface only knows that silent refresh
// "failed" — not which failure mode (Lambda cold start, iOS wake-network race,
// refresh-token revocation that isn't classifying as invalid_grant, etc.).
// `performSilentRefresh` records each attempt's duration + error classification
// here so the escalation alert can attach the diagnostic context.
//
// Lifecycle: set on every full failure of `performSilentRefresh` (so the most
// recent attempt is what the next escalation reports). Cleared on success so
// stale diagnostics never get attached to a fresh failure.

export interface SilentRefreshAttemptDiagnostic {
  attempt: number;
  durationMs: number;
  classification: 'app-update-required' | 'permanent' | 'timeout' | 'network' | 'http' | 'unknown';
  errorName: string;
  errorMessage: string;
  /**
   * Google's machine-readable OAuth code (`invalid_grant`, `invalid_client`, …), or absent.
   *
   * ⚠️ STRUCTURED, NOT LEFT IN THE PROSE. `errorMessage` is truncated at 120 chars and is free
   * text Google can reword; this is what a CloudWatch filter can actually key on. It is the
   * field that tells one family's revoked grant (`invalid_grant`) apart from our OAuth client
   * being broken for everyone (`invalid_client`) — which otherwise look identical in aggregate.
   */
  googleErrorCode?: string;
}

/**
 * Why a silent refresh could not produce a token.
 *
 * `hadRefreshToken` alone cannot distinguish these: the permanent branch CLEARS
 * the stored token, so every refresh after the first one this session takes the
 * `!currentRefreshToken` early return and reports `hadRefreshToken: false` —
 * byte-for-byte identical to a user who never connected Drive. That ambiguity
 * hid a week of real revocations behind a "by design" suppression in
 * `syncStore.scheduleColdStartReconnectEscalation`.
 */
export type SilentRefreshReason =
  /** No token has ever been stored — user never connected Drive. By design; not an incident. */
  | 'no-token-stored'
  /** Google rejected the refresh token (`invalid_grant`). A real incident. */
  | 'revoked'
  /**
   * Every retry attempt failed and the LAST one was a 4xx rejection from Google.
   * Counts toward escalation. Renamed in meaning on 2026-09-08: it used to cover
   * every exhausted run whatever the cause.
   */
  | 'exhausted'
  /**
   * Every retry attempt failed for a transient reason (network, timeout, 5xx).
   * Deliberately does NOT count toward escalation, because escalating raises the
   * reconnect surface and reconnecting forces a Google consent screen — a real
   * cost to impose for a dropped connection. See `refreshFailure.isRefreshRejection`.
   */
  | 'exhausted-transient'
  /**
   * The OAuth proxy refused THIS BUILD as too old to save safely (HTTP 426
   * `app_update_required`, stale-file protection R1). The refresh token is kept, nothing is
   * retried and nothing escalates: neither a retry nor a reconnect can fix it, only an update.
   */
  | 'app-update-required';

export interface SilentRefreshDiagnostics {
  attempts: SilentRefreshAttemptDiagnostic[];
  hadRefreshToken: boolean;
  consecutiveFailures: number;
  /** Discriminates a genuine revocation from the by-design "never connected" state. */
  reason?: SilentRefreshReason;
  // Age of the refresh token at the moment a permanent-failure (`invalid_grant`)
  // classification was recorded. Helps surface revocation patterns (Google
  // revoking after N days of disuse, password change, etc.). Null when the
  // failure was not permanent OR the token's `issuedAt` was unknown (legacy
  // bare-string IDB / localStorage entry). Always null for non-permanent
  // failures since those don't clear the token.
  refreshTokenAgeMs?: number | null;
}

let lastSilentRefreshDiagnostics: SilentRefreshDiagnostics | null = null;

/**
 * Set the moment Google rejects a refresh token as `invalid_grant`. Read by the
 * `!currentRefreshToken` early return so that, once the permanent branch has
 * cleared the token, later refreshes this session still report `'revoked'`
 * instead of masquerading as the by-design `'no-token-stored'` state.
 *
 * MUST be cleared wherever the session identity changes, not only on success:
 * a flag left set across a sign-out or a family switch would mislabel the NEXT
 * family's genuinely by-design "never connected Drive" state as an incident and
 * page Slack for it. Reset points: successful acquisition (`notifyTokenAcquired`),
 * session teardown (`clearGoogleSessionState`, `revokeToken`), and family bind
 * (`initializeAuth`).
 */
let sawPermanentFailureThisSession = false;

/**
 * Reset the per-session latches: the revocation latch above and the proxy-refusal latch
 * (`refusedAsAppTooOldThisSession`, R1). Both belong to one session identity, and a token
 * acquired means the proxy accepted this build again, so both clear at the same points.
 */
function clearSessionFailureLatches(): void {
  sawPermanentFailureThisSession = false;
  refusedAsAppTooOldThisSession = false;
  // The refusal's probe schedule belongs to the refusal: no timer, no allowance, ladder reset.
  if (appTooOldProbeTimer) clearTimeout(appTooOldProbeTimer);
  appTooOldProbeTimer = null;
  appTooOldProbeAllowed = false;
  appTooOldProbeBackoff.succeed();
}

/** Returns diagnostics for the most recent failed silent refresh, or null
 *  if the most recent attempt succeeded (or none has happened this session). */
export function getLastSilentRefreshDiagnostics(): SilentRefreshDiagnostics | null {
  return lastSilentRefreshDiagnostics;
}

/**
 * The OAuth proxy refused THIS BUILD this session (stale-file protection R1). Once set, no silent
 * path asks the proxy (`performSilentRefresh`, `tryCandidateRefreshToken` and `requestAccessToken`
 * answer from here), which is what stops the 10-second poll from sending a refresh to the proxy on
 * every tick.
 *
 * ⚠️ NOT PERMANENT (L1). A floor set too high and then lowered would otherwise leave an always-on
 * device (the wall tablet) unable to save until someone reloads it. ONE probe goes through to the
 * proxy (`probeAppUpdateRefusal`): when the person taps the update action, and on the interval
 * ladder below. A probe the proxy accepts acquires a token, and an acquisition clears this latch
 * (`clearSessionFailureLatches`), so the token subscribers re-derive the pod-access banner and
 * flush the queued save. Also cleared where a new session starts; an update reloads the page.
 */
let refusedAsAppTooOldThisSession = false;

/**
 * When the latch lets an interval probe through: 10, 20, 40, then every 60 minutes after each
 * refusal (the shared failure ladder), so a refused build costs the proxy at most one request an
 * hour once settled. Never the 10-second poll's cadence.
 */
const APP_TOO_OLD_PROBE_LADDER = { baseMs: 10 * 60_000, maxMs: BACKOFF_MAX_MS } as const;
const appTooOldProbeBackoff = failureBackoff(APP_TOO_OLD_PROBE_LADDER);
let appTooOldProbeTimer: ReturnType<typeof setTimeout> | null = null;
/** One request may pass the latch: set by a probe, spent by the first refresh that asks. */
let appTooOldProbeAllowed = false;
let appTooOldProbeFlight: Promise<boolean> | null = null;

/** Whether the proxy refused this build this session (R1). The one fact every caller reads. */
export function wasRefusedAsAppTooOld(): boolean {
  return refusedAsAppTooOldThisSession;
}

/** Spend the one request a probe lets past the latch, if there is one (L1). */
function takeAppTooOldProbe(): boolean {
  if (!appTooOldProbeAllowed) return false;
  appTooOldProbeAllowed = false;
  return true;
}

/** Arm the next interval probe at the ladder's current step (L1). */
function armAppTooOldProbe(): void {
  if (appTooOldProbeTimer) clearTimeout(appTooOldProbeTimer);
  appTooOldProbeTimer = setTimeout(() => {
    appTooOldProbeTimer = null;
    void probeAppUpdateRefusal('interval');
  }, appTooOldProbeBackoff.delayMs());
}

/**
 * Ask the proxy once whether it accepts this build again (L1): the update action's tap, and the
 * interval timer. Single flight, never rejects. Answers true when the latch is clear afterwards
 * (a token was acquired, so saving resumes through the token subscribers); false while the proxy
 * still refuses, after which the next interval probe waits one ladder step longer.
 */
export function probeAppUpdateRefusal(trigger: 'tap' | 'interval'): Promise<boolean> {
  if (!refusedAsAppTooOldThisSession) return Promise.resolve(true);
  appTooOldProbeFlight ??= runAppTooOldProbe(trigger).finally(() => {
    appTooOldProbeFlight = null;
  });
  return appTooOldProbeFlight;
}

async function runAppTooOldProbe(trigger: 'tap' | 'interval'): Promise<boolean> {
  const epochAtStart = sessionEpoch;
  if (appTooOldProbeTimer) clearTimeout(appTooOldProbeTimer);
  appTooOldProbeTimer = null;
  appTooOldProbeAllowed = true;
  let asked = false;
  try {
    // A refresh already in flight started before the allowance and answers from the latch: wait
    // for it, then ask only if nothing spent the allowance meanwhile (a refresh that did is the
    // probe, and the call below joins it through the dedup).
    if (pendingSilentRefresh) await pendingSilentRefresh;
    if (refusedAsAppTooOldThisSession && sessionEpoch === epochAtStart) {
      await attemptSilentRefresh();
    }
    asked = !appTooOldProbeAllowed;
  } catch (e) {
    // `attemptSilentRefresh` resolves null on every failure it knows; a throw is a defect in it,
    // logged here and treated as an unanswered probe (the next one is armed below).
    logEvent({
      level: 'warn',
      surface: 'google-auth',
      message: 'the app-too-old probe threw',
      error: e instanceof Error ? e : undefined,
      context: { action: 'app-too-old-probe', detail: `trigger=${trigger};outcome=threw` },
    });
  } finally {
    appTooOldProbeAllowed = false;
  }
  // The session ended mid-probe: a new session owns its own latch and schedule.
  if (sessionEpoch !== epochAtStart) return false;
  const accepted = !refusedAsAppTooOldThisSession;
  const outcome = accepted ? 'accepted' : asked ? 'refused' : 'unanswered';
  // Both outcomes, so the probe RATE and the recovery are measurable on `google-auth`.
  logEvent({
    level: 'info',
    surface: 'google-auth',
    message: 'probed the OAuth proxy after an app-too-old refusal',
    context: { action: 'app-too-old-probe', detail: `trigger=${trigger};outcome=${outcome}` },
  });
  if (!accepted) {
    appTooOldProbeBackoff.fail();
    armAppTooOldProbe();
  }
  return accepted;
}

type AppUpdateRequiredCallback = () => void;
const appUpdateRequiredCallbacks: AppUpdateRequiredCallback[] = [];

/**
 * Register for the moment the proxy first refuses this build in a session (R1), whichever path
 * met it (a save's refresh, the poll's, the scheduled pre-expiry refresh, a code exchange). Fires
 * once per session; `syncStore` re-derives the pod-access banner from it. Returns an unsubscribe.
 */
export function onAppUpdateRequired(callback: AppUpdateRequiredCallback): () => void {
  appUpdateRequiredCallbacks.push(callback);
  return () => {
    const index = appUpdateRequiredCallbacks.indexOf(callback);
    if (index > -1) appUpdateRequiredCallbacks.splice(index, 1);
  };
}

/**
 * Record a proxy refusal of this build. The one site every path the proxy refuses on passes
 * through: both refresh classification sites (`performSilentRefresh`, `tryCandidateRefreshToken`)
 * and the Drive code exchange (`exchangeDriveCode`). It sets the session latch, drops the cached
 * access token (so every Drive call stops at once with the error `podAccess` names `APP_TOO_OLD`,
 * rather than writing for the few minutes the token has left while the banner says saving
 * stopped), logs once, and tells the subscribers. A warning, never a page: the person is shown
 * the update action and the refusal is the server working as designed.
 */
function noteAppUpdateRequired(
  source: 'refresh' | 'candidate-probe' | 'exchange',
  message: string
): void {
  console.warn(`[googleAuth] The OAuth proxy refused this build (${source}): ${message}`);
  // Already refused: a probe met the refusal again, and `runAppTooOldProbe` steps the ladder.
  if (refusedAsAppTooOldThisSession) return;
  refusedAsAppTooOldThisSession = true;
  appTooOldProbeBackoff.fail();
  armAppTooOldProbe();
  invalidateAccessToken();
  logEvent({
    level: 'warn',
    surface: 'google-auth',
    message: 'the OAuth proxy refused this app version as too old to save; an update is required',
    context: { action: APP_UPDATE_REQUIRED_CODE, detail: source },
  });
  appUpdateRequiredCallbacks.forEach((cb) => {
    try {
      cb();
    } catch (err) {
      console.warn('[googleAuth] App-update-required callback error:', err);
    }
  });
}

/**
 * The Drive grant's code exchange: `exchangeCodeForTokens`, plus the note of a proxy refusal of
 * this build (R1) that the refresh path already records. Every Drive exchange site goes through
 * here (silent auth-code, popup, redirect completion), so the exchange path is logged once, on
 * the same `google-auth` event. The error is rethrown unchanged: each site's own handling still
 * decides what the person sees (`classifyCreateDriveFailure`, the join registry, `podAccess`).
 */
async function exchangeDriveCode(
  params: Parameters<typeof exchangeCodeForTokens>[0]
): ReturnType<typeof exchangeCodeForTokens> {
  try {
    return await exchangeCodeForTokens(params);
  } catch (e) {
    if (isAppUpdateRequired(e)) {
      noteAppUpdateRequired('exchange', e instanceof Error ? e.message : String(e));
    }
    throw e;
  }
}

/**
 * The `TokenExpiredError` a token getter throws after a refusal. It keeps the class's
 * "silent refresh failed" contract (every auth-transient classifier still reads it as a token
 * problem) and carries the proxy's code, so `podAccess.classifyDriveFailure` names it
 * `APP_TOO_OLD` (an update action) instead of `CONSENT_EXPIRED` (a reconnect that the proxy
 * would refuse the same way).
 */
function appTooOldTokenError(): TokenExpiredError {
  return new TokenExpiredError(
    `Google token refused by the OAuth proxy (${APP_UPDATE_REQUIRED_CODE}: this app version is too old to save); silent refresh failed`
  );
}

/** Classify a refresh-attempt failure for the diagnostic alert. The labels
 *  guide the structural fix: 'timeout' → Lambda cold start / network too
 *  slow; 'network' → wake-time stack race; 'http' → proxy returned non-2xx
 *  (often invalid_grant or 5xx); 'permanent' → refresh token revoked. */
function classifySilentRefreshError(e: unknown): SilentRefreshAttemptDiagnostic['classification'] {
  const msg = e instanceof Error ? e.message : String(e);
  // ⚠️ FIRST. The proxy's 426 also reads `HTTP 426`, which the `http` arm below would retry
  // and the escalation counter would count, while the token is fine and only an update helps.
  if (isAppUpdateRequired(msg)) return 'app-update-required';
  // Shared with the calendar token provider — one rule, one home.
  if (isPermanentRefreshFailure(msg)) {
    return 'permanent';
  }
  if (msg.includes('timed out after') || msg.includes('AbortError')) return 'timeout';
  if (
    msg.includes('Failed to fetch') ||
    msg.includes('Load failed') ||
    msg.includes('NetworkError')
  ) {
    return 'network';
  }
  if (/HTTP [45]\d\d/.test(msg) || msg.includes('OAuth refresh failed')) return 'http';
  return 'unknown';
}

/**
 * Whether a silent token refresh is currently in flight. Read by callers
 * that want to coalesce or defer their own UI signals while recovery is
 * underway (e.g. the save-failure banner waits out this window before
 * alarming the user).
 */
export function isSilentRefreshPending(): boolean {
  return pendingSilentRefresh !== null;
}

/**
 * Whether an interactive OAuth round trip is in flight: a native browser-sheet trip that has not
 * settled, or the web consent popup (open from `openBlankPopup` onwards, before the single-flight
 * promise exists). Read beside `isSilentRefreshPending` so the
 * save-failure banner does not alarm while the user is mid-consent. A full-page redirect leaves
 * the document, so it needs no flag.
 */
export function isInteractiveOAuthPending(): boolean {
  return liveTrip() !== null || pendingAuthPromise !== null || interactivePopupOpen;
}

/**
 * Attempt a silent token refresh using the stored refresh token.
 * Returns the new access token on success, or null if interactive auth is required.
 * Concurrent calls are deduplicated — only one refresh runs at a time.
 */
export async function attemptSilentRefresh(): Promise<string | null> {
  if (pendingSilentRefresh) return pendingSilentRefresh;

  const promise = performSilentRefresh();
  pendingSilentRefresh = promise;
  try {
    return await promise;
  } finally {
    if (pendingSilentRefresh === promise) pendingSilentRefresh = null;
  }
}

/**
 * What Google said about a candidate refresh token.
 *
 * `rejected` means Google REFUSED THE GRANT. Nothing else is a rejection — see
 * the classifier in `tryCandidateRefreshToken` for why a bare 4xx is not.
 */
export type CandidateTokenOutcome = 'accepted' | 'rejected' | 'transient';

/**
 * The verdict plus the code behind it.
 *
 * `errorCode` exists so the adopt telemetry never has to GUESS. On a rejection it
 * is the wording Google actually used (`isPermanentRefreshFailure` matches
 * `invalid_grant` OR `expired or revoked`); on a transient failure it is the
 * matched `HTTP 4xx`, if any, so a proxy-side request defect stays queryable and
 * cannot be mistaken for a dead grant.
 */
export interface CandidateTokenResult {
  outcome: CandidateTokenOutcome;
  errorCode?: string;
}

/**
 * Try a CANDIDATE refresh token against Google and install it ONLY if Google
 * accepts it. Never throws.
 *
 * ⚠️ THIS EXISTS BECAUSE ADOPTING BEFORE VALIDATING DESTROYS WORKING CREDENTIALS.
 * `driveTokenRecovery` used to persist a mirrored token into IndexedDB and prime
 * it into memory BEFORE anything asked Google about it. When Google then answered
 * `invalid_grant`, the permanent branch cleared the store — so a device that had
 * arrived holding a perfectly good token left holding none, and was shown a
 * consent screen it did not need. Because the mirror is SHARED, every device in
 * the family met the same dead token and the same fate. That is the re-consent
 * storm.
 *
 * Three prior fixes tried to GUESS which token was better from `issuedAt`
 * ("strictly newer", "provably older", a rollback) and all three failed, because
 * `issuedAt: number | null` is a documented live shape on both sides and unknown
 * age is not evidence of staleness. This asks the only authority instead. A
 * refused candidate then costs nothing, which is what the rollback attempt was
 * reaching for and could not achieve.
 *
 * Deliberately does NOT join the `pendingSilentRefresh` dedup: that dedups
 * "refresh the current token", a different question from "is this specific
 * candidate any good". It must stay callable from inside a permanent-failure
 * callback without deadlocking (`syncStore.attemptSilentSelfRecovery`). The
 * consequence — a second writer of `currentRefreshToken` outside the dedup — is
 * closed by the token-identity guard in `performSilentRefresh`'s permanent branch.
 *
 * @param expectedEpoch The caller's epoch, captured BEFORE its async reads. Not
 *   re-snapshotted here: a later snapshot would silently narrow the guard window
 *   the caller deliberately opened.
 */
export async function tryCandidateRefreshToken(
  familyId: string,
  candidate: StoredRefreshToken,
  expectedEpoch: number
): Promise<CandidateTokenResult> {
  try {
    // Preflight, before any network call. `performSilentRefresh` has the same
    // guard: without it a misconfigured build sends `client_id: ''`, the proxy
    // answers 4xx, and a BUILD ERROR is reported as "Google refused your token".
    const clientId = getClientId();
    if (!clientId) {
      reportError({
        surface: 'drive-token-adopt',
        severity: 'warning',
        message:
          'candidate probe skipped — VITE_GOOGLE_CLIENT_ID is unset; Google recovery is disabled for this build. See docs/SELF_HOSTING.md',
      });
      return { outcome: 'transient' };
    }

    // The proxy already refused this build this session (R1): it would refuse this probe the same
    // way, so ask nothing and keep everything as it is, exactly as the refused arm below does.
    if (refusedAsAppTooOldThisSession) {
      return { outcome: 'transient', errorCode: APP_UPDATE_REQUIRED_CODE };
    }

    const tokens = await refreshAccessToken({ refreshToken: candidate.token, clientId });

    // Google accepted it. Commit through the ONE persisting chokepoint, which
    // owns the pre-commit epoch check, the IndexedDB write, the post-persist
    // rollback, the auto-refresh schedule and the subscriber notify. The
    // `refresh_token` is synthesized — Google's refresh endpoint returns none,
    // and re-homing this candidate is the entire point — so the origin says
    // `adopted` and the commit neither re-stamps its age nor counts a mint.
    const result = await commitAcquiredToken({
      tokens: { ...tokens, refresh_token: candidate.token },
      interactive: false,
      epochAtStart: expectedEpoch,
      storageKey: familyId,
      refreshTokenOrigin: { kind: 'adopted', issuedAt: candidate.issuedAt },
    });
    if (!result.committed) return { outcome: 'transient' }; // signed out mid-probe; nothing installed

    // Only now: the module is bound to this family. `commitAcquiredToken` takes a
    // `storageKey` but deliberately never assigns `currentFamilyId` (its three
    // other callers pass `currentFamilyId ?? PENDING_FAMILY_KEY`, so folding it in
    // would set '__pending__'). Without this the permanent branch would later skip
    // `clearGoogleRefreshToken` and a genuinely revoked token would never leave IDB.
    // Set AFTER the commit succeeds, so the failure arms below stay mutation-free.
    currentFamilyId = familyId;
    lastSilentRefreshDiagnostics = null;
    return { outcome: 'accepted' };
  } catch (e) {
    // ⚠️ FIRST: the proxy refused this BUILD, not the candidate. Rejecting the candidate would
    // let a caller discard a token Google never saw, and the generic warning below would file a
    // designed refusal as an unexplained probe failure. Transient keeps everything as it is.
    if (isAppUpdateRequired(e)) {
      noteAppUpdateRequired('candidate-probe', e instanceof Error ? e.message : String(e));
      return { outcome: 'transient', errorCode: APP_UPDATE_REQUIRED_CODE };
    }
    // ⚠️ `isPermanentRefreshFailure` ALONE. It is this module's own definition of
    // "Google refused this grant" — `classifySilentRefreshError` treats nothing
    // else as `'permanent'` and files every other 4xx as `'http'`, i.e. TRANSIENT
    // AND RETRIED. Using `isRefreshRejection` here (the escalation-counter
    // predicate, which matches any 4xx bar 403/408/429) would make this probe
    // strictly more destructive than the real permanent branch: a proxy-side
    // `HTTP 400 invalid_request` would permanently strand the straggler device
    // that has no local token, which today persists the mirrored copy and heals
    // on the next wake.
    if (isPermanentRefreshFailure(e)) {
      // Report the wording Google actually used, not a hardcoded assumption —
      // `candidate-refused` is the event triage keys on.
      const msg = e instanceof Error ? e.message : String(e);
      return {
        outcome: 'rejected',
        errorCode: msg.includes('invalid_grant') ? 'invalid_grant' : 'expired_or_revoked',
      };
    }

    // Everything else is transient — but never SILENTLY transient. A persistent
    // proxy misconfiguration or an unexpected throw would otherwise hide inside
    // the ordinary network-flakiness bucket forever; `getApiBaseUrl`'s own error
    // message already names the env var and the doc that fixes it.
    reportError({
      surface: 'drive-token-adopt',
      severity: 'warning',
      message: 'candidate probe could not be completed',
      error: e instanceof Error ? e : new Error(String(e)),
    });
    // Carry the 4xx, when there is one, so a proxy-side request defect (an
    // `HTTP 400 invalid_request`, say) is queryable on the adopt events rather
    // than hiding in the generic network-flakiness bucket forever.
    const status = /HTTP (\d{3})/.exec(e instanceof Error ? e.message : String(e))?.[1];
    return { outcome: 'transient', ...(status ? { errorCode: `HTTP ${status}` } : {}) };
  }
}

async function performSilentRefresh(): Promise<string | null> {
  const epochAtStart = sessionEpoch;
  const clientId = getClientId();

  // ⚠️ THE REFUSAL LATCH (R1). The proxy refused this build earlier this session, so asking again
  // only loads the proxy: the 10-second poll, every save and every wake would each send a refresh.
  // The diagnostics keep the reason, so the token getters still throw the error `podAccess` names
  // `APP_TOO_OLD`. No counter moves, as on the refusal. The one exception is a probe's allowance
  // (`probeAppUpdateRefusal`, L1): the first refresh to ask then goes through to the proxy.
  if (refusedAsAppTooOldThisSession && !takeAppTooOldProbe()) {
    lastSilentRefreshDiagnostics = {
      attempts: [],
      hadRefreshToken: !!currentRefreshToken,
      consecutiveFailures: consecutiveSilentRefreshFailures,
      reason: 'app-update-required',
    };
    return null;
  }

  // If in-memory refreshToken was lost (page reload / SW update), try loading
  // from IndexedDB before giving up. This closes the race window where
  // getValidToken() is called before initializeAuth() completes.
  //
  // Wrapped in try/catch: an IDB reject (corruption, schema upgrade race,
  // quota) used to throw past the wake listener's `.catch(() => {})`
  // boundary as a silent failure that prevented the counter from ever
  // incrementing. We now warn + report and continue with no stored token
  // (the caller chain still gets a clean null/`TokenExpiredError` signal).
  if (!currentRefreshToken) {
    // ⚠️ `__pending__` IS PART OF THE LOOKUP, NOT AN AFTERTHOUGHT. Before a family is adopted the
    // refresh token is stored under `PENDING_FAMILY_KEY` (see `commitAcquiredToken`'s
    // `currentFamilyId ?? PENDING_FAMILY_KEY`), and until now the only reader of that key was
    // `migratePendingRefreshToken`, which runs from `initializeAuth(familyId)` and therefore
    // NEVER during a join. So a joiner who came back from any full-page redirect had a perfectly
    // good refresh token sitting in IndexedDB that nothing would look at, and
    // `tryGetSilentToken()` returned null.
    //
    // That is invisible on the auth redirect, because `completeRedirectAuth` exchanges the code
    // and mints a fresh token on arrival. It is fatal on the system-browser PICKER redirect, whose
    // code is deliberately never exchanged (it is `drive.file`-only and would strip
    // `userinfo.email` off the main token) — so the picker return had no way to read the file it
    // had just been granted, and the joiner was bounced back to the start.
    //
    // NARROW BY CONSTRUCTION: the pending key is tried ONLY when no family id resolves, i.e. the
    // pre-family login/join window, which today yields no token at all. It cannot shadow a
    // family-scoped token, and `clearGoogleSessionState` already clears it on sign-out.
    //
    // ⚠️ KNOWN, ACCEPTED, AND WORTH RE-READING IF THIS AREA MISBEHAVES. This is the one place the
    // "adopt only a refresh token Google has accepted" discipline (established for
    // `tryReconnectSilently` and `reconcileDriveTokenWithDoc`) is EXTENDED rather than newly
    // introduced. It was judged safe because the pending slot is written only from local commit
    // chokepoints, never from the shared-document adoption paths, so it cannot carry another
    // member's token. The residual case is narrow and local: start a join on Google account A,
    // abandon it without signing out, then start a DIFFERENT join in the same session intending
    // account B — the stale pending token could be picked up silently. "Use a different Google
    // account" sets `chooseAccount`, which bypasses every silent path, so there is a way out.
    const familyId = currentFamilyId ?? getActiveFamilyId();
    const lookupKey = familyId ?? PENDING_FAMILY_KEY;
    {
      try {
        const stored = await getGoogleRefreshToken(lookupKey);
        if (stored) {
          currentRefreshToken = stored;
          // Only adopt a REAL family id into module state. `__pending__` is a storage slot, not a
          // family, and writing it here would send later `storeGoogleRefreshToken` calls to a key
          // that `migratePendingRefreshToken` would then refuse to migrate.
          if (familyId) currentFamilyId = familyId;
          console.warn(
            `[googleAuth] Recovered refresh token from IndexedDB during silent refresh (${
              familyId ? 'family-scoped' : 'pending'
            })`
          );
        }
      } catch (e) {
        console.error('[googleAuth] Failed to read refresh token from IndexedDB:', e);
        reportError({
          surface: 'silent-refresh-idb-read',
          message: 'Failed to read refresh token from IndexedDB',
          error: e instanceof Error ? e : new Error(String(e)),
          context: { family_id: lookupKey },
        });
      }
    }
  }

  if (!clientId || !currentRefreshToken) {
    // Capture this failure mode too — "no refresh token" means IDB read
    // returned nothing OR session is uninitialised. Useful diagnostic in
    // its own right (it would otherwise show up as a silent null).
    //
    // `reason` disambiguates the two very different states that both land here:
    // a user who never connected Drive (by design), and a session whose token
    // Google revoked moments ago (an incident — the permanent branch below
    // already cleared the token, so we arrive here on every later attempt).
    lastSilentRefreshDiagnostics = {
      attempts: [],
      hadRefreshToken: !!currentRefreshToken,
      consecutiveFailures: consecutiveSilentRefreshFailures,
      // A probe (L1) with nothing to refresh leaves the refusal standing: keep its reason.
      reason: refusedAsAppTooOldThisSession
        ? 'app-update-required'
        : sawPermanentFailureThisSession
          ? 'revoked'
          : 'no-token-stored',
    };
    return null;
  }

  // Retry up to 5× on transient failures with stepped backoff. The total
  // patience window is ~22.5s (1.5 + 3 + 6 + 12 between attempts). Sized to
  // survive Chrome desktop wake-from-sleep on Windows, where the network
  // adapter takes 5–20s to reattach (DHCP renewal, WiFi reassociation, DNS
  // cache rebuild) while `fetch()` already returns `TypeError: Failed to
  // fetch` immediately. The 2026-05-19 cascade (CloudWatch: zero Lambda
  // invocations during two 5min failure windows on a Windows Chrome user
  // with a tab open overnight) confirmed the request never left the client
  // — exactly the wake-race shape. `invalid_grant` is permanent and
  // short-circuits — the refresh token has been revoked at Google's end.
  //
  // Cap protection: do not extend `RETRY_BACKOFF_MS` past 4 entries (5 total
  // attempts) without considering the user-visible "stuck" window. A unit
  // test asserts `MAX_ATTEMPTS <= 5` so a future maintainer doesn't quietly
  // lift this.
  const RETRY_BACKOFF_MS = [1500, 3000, 6000, 12000] as const;
  const MAX_ATTEMPTS = RETRY_BACKOFF_MS.length + 1;
  const diagnosticAttempts: SilentRefreshAttemptDiagnostic[] = [];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const startMs = performance.now();
    // Hoisted out of the `try` so the `catch` can see WHICH token this attempt
    // asked Google about. `null` fails SAFE: if a throw somehow preceded the
    // assignment, the permanent branch's identity check below reads "not the
    // current token" and destroys nothing.
    let tokenAtAttempt: string | null = null;
    try {
      console.warn(
        `[googleAuth] Attempting silent token refresh (attempt ${attempt}/${MAX_ATTEMPTS})...`
      );
      // Re-check per attempt: a concurrent sign-out / clearTokenState() can null
      // `currentRefreshToken` DURING a backoff sleep between attempts (2026-06-19,
      // finding 10). The pre-loop guard only covers attempt 1; without this, a
      // later iteration would dereference null via the `!` below, throw a
      // TypeError, and get MISCLASSIFIED as a transient failure — inflating the
      // consecutive-failure counter toward a false reconnect-banner escalation
      // for a session that no longer exists. A torn-down session is not a
      // refresh failure: bail cleanly.
      if (!currentRefreshToken) {
        console.warn('[googleAuth] Silent refresh aborted: session torn down mid-retry');
        return null;
      }
      tokenAtAttempt = currentRefreshToken.token;
      const tokens = await refreshAccessToken({
        refreshToken: tokenAtAttempt,
        clientId,
      });

      // Discard if a sign-out cleared the session while the refresh was in flight.
      if (!isSessionStillCurrent(epochAtStart, tokens.access_token)) return null;

      accessToken = tokens.access_token;
      expiresAt = Date.now() + tokens.expires_in * 1000;

      // Schedule next auto-refresh
      scheduleAutoRefresh(tokens.expires_in);

      // Notify subscribers (assertion + telemetry hooks). Fire-and-forget.
      // interactive=false — background refresh, no user gesture involved.
      notifyTokenAcquired(tokens.access_token, false, epochAtStart).catch(() => {});

      console.warn('[googleAuth] Silent refresh succeeded');
      // Clear stale diagnostics so a later failure doesn't surface old data.
      lastSilentRefreshDiagnostics = null;
      // A working token means any earlier revocation is history — otherwise a
      // later no-token state would be misreported as `'revoked'`.
      clearSessionFailureLatches();
      return tokens.access_token;
    } catch (e) {
      const durationMs = Math.round(performance.now() - startMs);
      const errorName = e instanceof Error ? e.name : 'UnknownError';
      const errorMessage = e instanceof Error ? e.message : String(e);
      const classification = classifySilentRefreshError(e);
      // Truncate message to keep the Slack payload compact — full message
      // is still in the console log above.
      const googleErrorCode = googleOAuthErrorCode(errorMessage);
      diagnosticAttempts.push({
        attempt,
        durationMs,
        classification,
        errorName,
        errorMessage: errorMessage.length > 120 ? errorMessage.slice(0, 120) + '…' : errorMessage,
        // Omitted rather than set to null when Google named no code — an absent key reads as
        // "we do not know", where a null could be mistaken for "Google sent nothing".
        ...(googleErrorCode ? { googleErrorCode } : {}),
      });

      // The proxy refused THIS BUILD (stale-file protection R1). Not a dead grant and not a
      // transient: no retry (the same build is refused again), the refresh token stays (it is
      // fine), and neither failure counter moves nor do the permanent-failure callbacks fire, so
      // no reconnect prompt is raised (the code exchange would be refused the same way). The
      // token getters turn this reason into an `APP_TOO_OLD` error the pod-access banner renders.
      if (classification === 'app-update-required') {
        noteAppUpdateRequired('refresh', errorMessage);
        lastSilentRefreshDiagnostics = {
          attempts: diagnosticAttempts,
          hadRefreshToken: true,
          consecutiveFailures: consecutiveSilentRefreshFailures,
          reason: 'app-update-required',
        };
        return null;
      }

      const isPermanent = classification === 'permanent';

      if (isPermanent) {
        // ⚠️ THE REFUSED TOKEN IS NOT NECESSARILY THE CURRENT ONE, and the body
        // below destroys whatever is current. `tryCandidateRefreshToken` and
        // `primeRefreshToken` both write `currentRefreshToken` OUTSIDE the
        // `pendingSilentRefresh` dedup, so a good token can be installed while
        // this attempt's fetch is still in flight — and then this branch would
        // delete the credential Google just accepted and raise the reconnect
        // surface on a healthy session.
        //
        // Invalidate where the badness was OBSERVED, and what was observed is a
        // specific token STRING, not a moment in time.
        if (currentRefreshToken?.token !== tokenAtAttempt) {
          logEvent({
            level: 'info',
            surface: 'google-token-lifecycle',
            message: 'ignored an invalid_grant for a refresh token that had already been replaced',
            context: { action: 'permanent-failure-superseded' },
          });
          return null;
        }
        console.warn(
          '[googleAuth] Silent refresh failed (permanent — refresh token revoked):',
          errorMessage
        );
        // Capture age BEFORE clearing — `currentRefreshToken?.issuedAt` after
        // the assignment would always be null. Null = "unknown age" (legacy
        // bare-string entry that pre-dates issuedAt tracking); a number =
        // actual age in ms (helps surface revocation patterns).
        const refreshTokenAgeMs =
          currentRefreshToken?.issuedAt != null ? Date.now() - currentRefreshToken.issuedAt : null;
        currentRefreshToken = null;
        // Latch BEFORE the await: every subsequent silent refresh this session
        // hits the `!currentRefreshToken` early return above, which relies on
        // this flag to report `'revoked'` rather than `'no-token-stored'`.
        sawPermanentFailureThisSession = true;
        if (currentFamilyId) {
          await clearGoogleRefreshToken(currentFamilyId);
        }
        lastSilentRefreshDiagnostics = {
          attempts: diagnosticAttempts,
          hadRefreshToken: true,
          consecutiveFailures: consecutiveSilentRefreshFailures,
          refreshTokenAgeMs,
          reason: 'revoked',
        };
        firePermanentFailureCallbacks();
        return null;
      }

      // Transient failure — retry if attempts remain.
      if (attempt < MAX_ATTEMPTS) {
        const backoffMs = RETRY_BACKOFF_MS[attempt - 1] ?? 3000;
        console.warn(
          `[googleAuth] Silent refresh failed (transient, retrying in ${backoffMs}ms): ${errorMessage}`
        );
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }

      // All retries exhausted. Increment the consecutive-failure counter
      // (persisted across reloads via sessionStorage); when the threshold
      // is crossed, escalate to permanent-failure even though no individual
      // attempt was classified as `invalid_grant`. `>=` (not `===`) protects
      // against a counter-overshoot race; the subscriber
      // (`syncStore.setupTokenExpiryHandler` ref-set) is idempotent.
      //
      // ⚠️ ONLY A 4xx COUNTS (2026-09-08). This used to increment on every
      // exhausted run whatever the cause, on the reasoning that "the user's
      // experience of silent refresh failing forever is the same regardless of
      // cause". That reasoning is wrong in the one way that matters: escalating
      // raises the reconnect surface, and reconnecting FORCES a consent screen.
      // So an ordinary network drop or a proxy 5xx, twice, put the user through
      // a Google consent they did not need — and until 2026-09-08 that consent
      // also revoked the whole grant on every other device. A 4xx means Google
      // actually refused the exchange; anything else is transient and must stay
      // retryable (`refreshFailure.ts` header states this contract).
      // ⚠️ ANY attempt, not just the last. Classifying the run by the final
      // message alone meant four `HTTP 400 — invalid_request` responses followed
      // by one dropped connection read as transient forever. The per-attempt
      // classification is already recorded above; use it.
      const sawRejection = diagnosticAttempts.some((a) => isRefreshRejection(a.errorMessage));

      if (!sawRejection) {
        // Transient, so it does NOT count toward the fast escalation. But it is
        // still counted, on its own much slower streak: escalation trigger 2
        // (see the module header) exists to catch a system that fails only
        // transiently and never recovers — a corporate DNS block, a CORS
        // regression, a long proxy outage. Deleting it outright would let a
        // long-lived tab stop syncing with no signal at all, which is the
        // failure the header explicitly says this trigger prevents.
        consecutiveTransientExhaustions++;
        const dead = consecutiveTransientExhaustions >= TRANSIENT_EXHAUSTION_ESCALATION_THRESHOLD;
        logEvent({
          level: dead ? 'warn' : 'info',
          surface: 'google-token-lifecycle',
          message: dead
            ? 'silent refresh has not recovered from transient failures — escalating'
            : 'silent refresh exhausted transiently — not escalating',
          context: {
            action: dead ? 'transient-streak-escalated' : 'transient-suppressed',
            count: consecutiveTransientExhaustions,
          },
        });
        lastSilentRefreshDiagnostics = {
          attempts: diagnosticAttempts,
          hadRefreshToken: true,
          consecutiveFailures: consecutiveSilentRefreshFailures,
          reason: 'exhausted-transient',
        };
        if (dead) {
          // ⚠️ RESET AFTER FIRING. Without this the counter stays at or above the
          // threshold, so every subsequent ladder also satisfies `dead` and
          // re-raises the reconnect surface — a user on a captive portal could
          // not dismiss it, and the `warn` event per ladder would trip the
          // 50/surface/min client rate cap and start silently dropping the very
          // telemetry this branch exists to provide.
          consecutiveTransientExhaustions = 0;
          firePermanentFailureCallbacks();
        }
        return null;
      }
      consecutiveTransientExhaustions = 0;
      consecutiveSilentRefreshFailures++;
      persistFailureCounter(consecutiveSilentRefreshFailures);
      console.warn(
        `[googleAuth] Silent refresh failed after ${MAX_ATTEMPTS} attempts ` +
          `(consecutive: ${consecutiveSilentRefreshFailures}/${SILENT_REFRESH_FAILURE_ESCALATION_THRESHOLD}): ${errorMessage}`
      );
      lastSilentRefreshDiagnostics = {
        attempts: diagnosticAttempts,
        hadRefreshToken: true,
        consecutiveFailures: consecutiveSilentRefreshFailures,
        reason: 'exhausted',
      };
      if (consecutiveSilentRefreshFailures >= SILENT_REFRESH_FAILURE_ESCALATION_THRESHOLD) {
        // ⚠️ DELIBERATELY NOT RESET, unlike the transient counter beside it, and
        // a 2026-09-09 review round argued it should be. Left alone on purpose:
        // the `>=` re-fire is long-standing, documented and pinned by a test
        // that states the reasoning ("subscribers are idempotent — the syncStore
        // subscriber just sets a ref to true"). The concern raised is real (a
        // re-raise the user cannot dismiss) but establishing whether dismissal
        // actually survives a re-fire needs a behavioural check nobody has run,
        // and inverting a tested invariant on an untested inference is how the
        // last two review rounds' regressions got in. Recorded as a follow-up
        // rather than changed blind.
        console.warn(
          '[googleAuth] Escalating to permanent failure — silent refresh has not recovered'
        );
        firePermanentFailureCallbacks();
      }
      return null;
    }
  }
  return null;
}

/**
 * Check whether we currently hold a refresh token (in memory).
 * Used by other modules to decide whether to force consent on re-auth.
 */
export function hasRefreshToken(): boolean {
  return !!currentRefreshToken;
}

/**
 * Sentinel error thrown by silent-only token paths when the access token
 * has expired and silent refresh has failed. Callers should NOT respond
 * by opening a popup themselves — instead, surface the existing reconnect
 * banner (`syncStore.showGoogleReconnect`) so the user can re-auth via a
 * deliberate click. Background operations must never trigger an unsolicited
 * Google popup.
 */
export class TokenExpiredError extends Error {
  // CLASSIFICATION CONTRACT: the message must contain "silent refresh failed".
  // syncStore's `isAuthTransientSyncError` (/silent refresh failed/i) matches it
  // to classify a failed `loadFromFile()` as a token-expiry so the sign-in flow
  // can offer a focused reconnect. The explicit-message variant in
  // googleDriveProvider.read() ("…token rejected and silent refresh failed")
  // shares the phrase. Keep the phrase if you change this message.
  constructor(message = 'Google access token expired and silent refresh failed') {
    super(message);
    this.name = 'TokenExpiredError';
  }
}

/**
 * Get a valid access token, refreshing if needed.
 * Attempts silent refresh first; falls back to interactive auth.
 *
 * **For user-gesture-triggered call sites only** (button clicks, form
 * submissions). Background operations like sync, file polling, and
 * recurring refreshes must use `getValidTokenSilent()` instead — opening
 * an unsolicited popup mid-operation is the bug class this distinction
 * is here to prevent.
 *
 * When falling back to interactive auth without a refresh token,
 * forces consent so Google issues a new refresh token.
 */
export async function getValidToken(): Promise<string> {
  if (isTokenValid()) return accessToken!;

  // Try silent refresh first (no popup)
  const silentToken = await attemptSilentRefresh();
  if (silentToken) return silentToken;

  // The proxy refused this build (R1): a consent popup would end in a code exchange the proxy
  // refuses the same way, so skip it and hand the caller the update-required error.
  if (wasRefusedAsAppTooOld()) throw appTooOldTokenError();

  // Native has no interactive fallback (see `requestAccessToken`'s native block), and
  // handing over would run a SECOND full refresh on the same token: double the wait,
  // and a double count on the failure counter that escalates to the reconnect banner
  // from a single call. The one attempt above is the whole native answer.
  if (isNative()) {
    noteNativeRefusal(currentRefreshToken ? 'refresh-failed' : 'no-refresh-token');
    throw new TokenExpiredError();
  }

  // Fall back to interactive auth.
  // Force consent when we have no refresh token — Google only issues
  // refresh tokens with prompt=consent, not prompt=select_account.
  return requestAccessToken({ forceConsent: !currentRefreshToken });
}

/**
 * Get a valid access token using silent refresh ONLY. Throws
 * `TokenExpiredError` if the token has expired and silent refresh fails —
 * never opens a Google popup, **and never directly surfaces the reconnect
 * banner**.
 *
 * Use this from any background/non-user-gesture context (Drive sync,
 * polling, recurring refreshes, the wake-time stale-tab refresh).
 *
 * **Banner-firing contract:** the reconnect banner is wired to
 * `onTokenPermanentlyExpired`, which fires in two cases: (1) Google has
 * revoked the refresh token (`invalid_grant`), or (2) silent refresh
 * has failed `SILENT_REFRESH_FAILURE_ESCALATION_THRESHOLD` consecutive
 * times — the system isn't recovering on its own and the user needs a
 * way to re-authenticate. Single transient blips (network jitter, brief
 * 5xx, mid-SW-activation hiccups) do NOT fire the banner; callers that
 * catch `TokenExpiredError` should treat it as "try again later". The
 * next successful silent refresh (auto-fired on `visibilitychange` via
 * `installAuthWakeListener`, or by the next caller through
 * `attemptSilentRefresh`) clears any banner that did appear via the
 * `onTokenAcquired` self-heal path AND resets the failure counter.
 *
 * Why this exists: an unsolicited popup that opens because we couldn't
 * silently refresh is the worst kind of UX — it appears without any
 * action by the user, often gets blocked by browsers (no user gesture in
 * the call stack), and feels like a bug even when auth is healthy.
 */
export async function getValidTokenSilent(): Promise<string> {
  if (isTokenValid()) return accessToken!;
  const silentToken = await attemptSilentRefresh();
  if (silentToken) return silentToken;
  throw wasRefusedAsAppTooOld() ? appTooOldTokenError() : new TokenExpiredError();
}

/**
 * Revoke the current tokens and clear all state.
 *
 * Prefer `clearGoogleSessionState()` for new call sites — it is more
 * thorough (also wipes the pending-family refresh token, which can leak
 * across sign-out cycles when a user signs in with a different account
 * before the previous family was fully adopted).
 */
export async function revokeToken(): Promise<void> {
  // Session teardown: bump the epoch so any in-flight acquisition discards its
  // result, and clear any pending redirect-auth intent (Req 6).
  sessionEpoch++;
  clearRedirectIntent();
  // Per-session revocation latch — see `sawPermanentFailureThisSession`.
  clearSessionFailureLatches();

  // Revoke the GRANT durably via the shared helper (idempotent + offline-durable
  // + observable) instead of a bare best-effort fetch (#62). Prefer the long-lived
  // REFRESH token: an offline sign-out queues the revoke, and a queued ACCESS
  // token would expire before the queue drains and leak the grant. Fall back to
  // the access token when none is in memory. `await` preserves ordering.
  // ✅ SURVIVING REVOKE 2 of 4 (audit 2026-09-08). Safe: the user asked to sign
  // out. Whole-grant is what "sign out of Google" means.
  // ⚠️ BUT `revokeToken` HAS NO PRODUCTION CALLER — grep says only test mocks and
  // prose reference it, and `authStore` states it outright: "the explicit Settings
  // disconnect is the sole revoke site". So this and the arm below are audit
  // stamps on dead code, and the REACHABLE Drive revokes number two, not four.
  // That matters where it is cited as a compensating control; see the note at the
  // popup seam.
  const revokeTarget = currentRefreshToken?.token ?? accessToken;
  if (revokeTarget) {
    await revokeGrant(revokeTarget, { grant: 'drive', trigger: 'signout' });
  } else if (currentFamilyId) {
    // Nothing in memory to revoke (e.g. after a token death cleared
    // `currentRefreshToken`). The persisted refresh token below would otherwise
    // be CLEARED un-revoked, leaking a live grant toward Google's per-account
    // cap (#62c). Read it and revoke it first. Best-effort: `revokeGrant` is
    // idempotent + offline-durable and self-logs via `logTokenLifecycle`.
    // ✅ SURVIVING REVOKE 3 of 4 (audit 2026-09-08). Same sign-out intent as
    // above; this arm only differs in where the token is read from.
    const stored = await getGoogleRefreshToken(currentFamilyId);
    if (stored?.token) {
      await revokeGrant(stored.token, { grant: 'drive', trigger: 'signout' });
    }
  }

  // Clear stored refresh token
  if (currentFamilyId) {
    await clearGoogleRefreshToken(currentFamilyId);
  }

  clearTokenState();
}

/**
 * Wipe the Google session state layers this device holds. Safe to call when
 * no session is active (idempotent). Used by both `signOut` tiers and
 * `googleDriveProvider.disconnect()`.
 *
 * 2026-08-28 login rethink, Phase 5: **no sign-out path revokes the grant at Google any
 * more.** Revoke is whole-grant per (user, client) — empirically it kills EVERY device's
 * tokens for that account (`googleRevoke.ts` header) — so revoking from a device-local
 * action punished every other family member on the account (the cross-device churn the
 * rethink kills). Deleting the LOCAL tokens already makes this device unable to use the
 * grant; a live-but-tokenless grant at Google is only exploitable by someone who already
 * controls the Google account. The ONE user-facing revoke is
 * `disconnectGoogleEverywhere()` below (Settings → "Disconnect Google from beanies
 * everywhere") plus the account-CHANGE teardown (`teardownDepartedAccount`), which must
 * keep its revoke. ADR-031's trusted-device rationale is unchanged; ADR-028's
 * prompt=consent invariant is untouched.
 *
 * `clearLocalTokens`: false (trusted sign-out) keeps the ACTIVE family's persisted
 * refresh token so re-login silently reconnects to Drive with no Google screen; true
 * (untrusted sign-out, clear-data, disconnect) deletes it locally. The `__pending__`
 * family slot is ALWAYS cleared: it can hold a WRONG account's refresh token mid-login
 * (sign in with account B, sign out mid-flow) which would silently resurrect account B
 * on the next session.
 */
export async function clearGoogleSessionState(
  options: { clearLocalTokens?: boolean } = {}
): Promise<void> {
  const { clearLocalTokens = true } = options;

  // Session teardown: bump the epoch FIRST so any acquisition in flight discards
  // its result, and clear any pending redirect-auth intent (Req 6).
  sessionEpoch++;
  clearRedirectIntent();
  // The revocation latch is per-session. Leaving it set across a sign-out would
  // make the NEXT family's by-design "never connected Drive" state report as a
  // revocation incident and page Slack for it.
  clearSessionFailureLatches();

  const familyIdSnapshot = currentFamilyId;

  // 1. Clear in-memory state immediately (synchronous, fast).
  clearTokenState();
  currentFamilyId = null;

  // 2. Clear persisted refresh tokens. The pending-family slot is ALWAYS cleared
  //    (see header). The active family's token is cleared per `clearLocalTokens`.
  //    Promise.allSettled so one failure doesn't leave the other layer dirty.
  await Promise.allSettled([
    familyIdSnapshot && clearLocalTokens
      ? clearGoogleRefreshToken(familyIdSnapshot)
      : Promise.resolve(),
    clearGoogleRefreshToken(PENDING_FAMILY_KEY),
  ]);
}

/**
 * The ONE user-facing whole-grant revoke (Phase 5): Settings → "Disconnect Google from
 * beanies everywhere". For the my-tokens-were-stolen case. Revokes the grant at Google
 * (which disconnects EVERY device on this Google account — the caller's UI says so
 * plainly) and then runs the full local teardown. Google's own account-permissions page
 * remains the out-of-band alternative.
 */
export async function disconnectGoogleEverywhere(): Promise<void> {
  const tokenSnapshot = accessToken;
  const refreshSnapshot = currentRefreshToken?.token ?? null;
  const familyIdSnapshot = currentFamilyId;

  // Prefer the long-lived REFRESH token (an offline-queued revoke of an access token
  // would expire before draining and leak the grant — #62); fall back through the
  // persisted copy, then the access token.
  let target = refreshSnapshot ?? null;
  if (!target && familyIdSnapshot) {
    const stored = await getGoogleRefreshToken(familyIdSnapshot);
    target = stored?.token ?? null;
  }
  target ??= tokenSnapshot;

  if (target) {
    // ✅ SURVIVING REVOKE 4 of 4 (audit 2026-09-08). Safe: `disconnectGoogleEverywhere`
    // is the user asking for exactly this. Whole-grant is the feature.
    // Shared helper: idempotent, offline-durable, observable (#62). Awaited — this is
    // an explicit, deliberate action, not a teardown side effect.
    await revokeGrant(target, { grant: 'drive', trigger: 'explicit-disconnect' });
  }
  await clearGoogleSessionState({ clearLocalTokens: true });
}

/**
 * Register a callback to be notified when the token is about to expire
 * and automatic refresh has failed (the scheduled-timer pre-expiry path,
 * after its own retry budget is exhausted with a transient cause). Most
 * consumers want `onTokenPermanentlyExpired` instead — this hook fires
 * for transients too and should not surface user-visible UI on its own.
 * Returns an unsubscribe function.
 */
export function onTokenExpired(callback: ExpiryCallback): () => void {
  expiryCallbacks.push(callback);
  return () => {
    const index = expiryCallbacks.indexOf(callback);
    if (index > -1) expiryCallbacks.splice(index, 1);
  };
}

/**
 * Register a callback for **permanent** silent-refresh failure — fires
 * only when Google returns `invalid_grant` (the refresh token has been
 * revoked, expired permanently, or the user removed app access at
 * accounts.google.com). This is the only legitimate trigger for the
 * reconnect banner — the user must re-auth interactively because no
 * credential we have can recover. Returns an unsubscribe function.
 */
export function onTokenPermanentlyExpired(callback: PermanentFailureCallback): () => void {
  permanentFailureCallbacks.push(callback);
  return () => {
    const index = permanentFailureCallbacks.indexOf(callback);
    if (index > -1) permanentFailureCallbacks.splice(index, 1);
  };
}

/**
 * Register a callback to be notified after every successful access-token
 * acquisition (popup, silent refresh, redirect). Receives the resolved
 * Google account email (best-effort) and the token string.
 *
 * Used by the account-assertion subsystem to verify the acquired token
 * belongs to the expected member's Google account. Subscribers should
 * be idempotent — the same acquisition may fire callbacks more than
 * once if it's part of a forced re-consent loop.
 *
 * Returns an unsubscribe function.
 */
export function onTokenAcquired(callback: AcquiredCallback): () => void {
  acquiredCallbacks.push(callback);
  return () => {
    const index = acquiredCallbacks.indexOf(callback);
    if (index > -1) acquiredCallbacks.splice(index, 1);
  };
}

/**
 * Internal: notify all token-acquisition subscribers. Fires once per
 * successful acquisition. Email is fetched best-effort; null is passed
 * if userinfo cannot be resolved. The `interactive` flag distinguishes
 * user-driven acquisitions (popup, redirect) from background ones
 * (silent refresh). Subscriber errors are logged but never rethrown —
 * one bad subscriber must not break others.
 */
async function notifyTokenAcquired(
  token: string,
  interactive: boolean,
  expectedEpoch: number
): Promise<void> {
  // Single-chokepoint backstop: every guarded seam returns BEFORE reaching here
  // when its epoch went stale, so a stale epoch observed here means a commit path
  // skipped its `isSessionStillCurrent` guard (e.g. a future 5th acquisition seam
  // added without it). Log loudly and return immediately — before the
  // failure-counter reset and subscriber fan-out below — so a leaked stale
  // acquisition has no side effects beyond this error signal. By design
  // unreachable; reaching it IS the regression signal.
  if (expectedEpoch !== sessionEpoch) {
    logEvent({
      level: 'error',
      surface: 'auth-epoch-leak',
      message:
        'a Google token reached notifyTokenAcquired with a stale session epoch — a commit path is missing its guard',
    });
    return;
  }

  // Any successful acquisition — silent refresh, popup, redirect — breaks
  // the silent-refresh failure streak. Reset before subscribers run so any
  // future refresh failure starts counting fresh from 0.
  consecutiveSilentRefreshFailures = 0;
  consecutiveTransientExhaustions = 0;
  persistFailureCounter(0);
  // Covers the interactive paths (popup / redirect reconnect) that never reach
  // `performSilentRefresh`'s success branch.
  clearSessionFailureLatches();

  if (acquiredCallbacks.length === 0) return;
  const email = await fetchGoogleUserEmail(token);
  for (const cb of acquiredCallbacks) {
    try {
      cb(email, token, interactive);
    } catch (e) {
      console.warn('[googleAuth] tokenAcquired callback error:', e);
    }
  }
}

/** Test-only: exercise `notifyTokenAcquired`'s epoch-leak backstop directly
 *  (the branch is unreachable via the guarded seams by design). */
export function __notifyTokenAcquiredForTesting(
  token: string,
  interactive: boolean,
  expectedEpoch: number
): Promise<void> {
  return notifyTokenAcquired(token, interactive, expectedEpoch);
}

/**
 * Test-only: seed the in-memory token cache.
 *
 * Exists so the `chooseAccount` bypass can be tested at all. The whole point of that flag is
 * that a VALID cached token must not satisfy the request, and there is no other seam that puts
 * one in place without driving a full popup OAuth flow that jsdom cannot host. Production code
 * never calls this.
 */
export function __setTokenForTesting(token: string | null, expiresAtMs: number): void {
  accessToken = token;
  expiresAt = expiresAtMs;
}

// --- Internal helpers ---

function clearTokenState(): void {
  accessToken = null;
  expiresAt = 0;
  currentRefreshToken = null;
  cachedEmail = null;
  cachedEmailToken = null;
  consecutiveSilentRefreshFailures = 0;
  consecutiveTransientExhaustions = 0;
  persistFailureCounter(0);

  // Clean up legacy localStorage token (from GIS flow)
  try {
    localStorage.removeItem('gis_token');
  } catch {
    // Ignore
  }

  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
}

/**
 * The only parameters a caller may add to the authorization URL.
 *
 * These are Google's documented Picker ("onepick") extras. Deliberately a closed union: see the
 * note at the `params.set` loop in `buildAuthUrl` for what an open record would allow.
 */
type PickerAuthParam =
  'trigger_onepick' | 'mimetypes' | 'allow_multiple' | 'file_ids' | 'allow_folder_selection';

function buildAuthUrl(
  clientId: string,
  codeChallenge: string | undefined,
  prompt: string,
  loginHint?: string,
  state?: string,
  // OAuth scope string. Defaults to the Drive set; the calendar grant passes its
  // own scopes in (kept as a param, not imported, so googleAuth never depends on
  // calendarAuth — no import cycle). Pure URL construction; Drive default unchanged.
  scope: string = DRIVE_SCOPES,
  // Extra Google Picker ("onepick") parameters. See `PickerAuthParam` for why the key type is a
  // closed union rather than Record<string, string>.
  extraParams?: Partial<Record<PickerAuthParam, string>>
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri(),
    response_type: 'code',
    scope,
    access_type: 'offline',
    prompt,
  });
  // PKCE challenge — set for popup / silent / native (they always pass one).
  // The iOS web redirect passes NONE: the confidential OAuth proxy adds
  // `client_secret` server-side, so PKCE is not load-bearing there, and the
  // verifier can't survive WebKit bounce-tracking storage clearing anyway.
  // See ADR-026 amendment (2026-06-20).
  if (codeChallenge) {
    params.set('code_challenge', codeChallenge);
    params.set('code_challenge_method', 'S256');
  }
  if (loginHint) params.set('login_hint', loginHint);
  // `state` — carries the NATIVE CSRF token, OR the WEB routing payload
  // (returnPath+mode, encoded via redirectState.ts). The two transports never
  // collide: native sets a CSRF nonce + writes its own sessionStorage stash;
  // web sets the routing payload + writes NO stash.
  if (state) params.set('state', state);
  // ⚠️ APPLIED LAST, WHICH IS WHY THE KEY TYPE IS CLOSED. `params.set` overwrites, so an open
  // `Record<string, string>` would let any future caller silently replace `redirect_uri`, `scope`,
  // `client_id` or `response_type` — the four parameters this module has already had to defend
  // twice (the PKCE invariant below, ADR-026 amendment). With the union, passing `scope` here is a
  // compile error instead of a runtime hijack.
  if (extraParams) {
    for (const [key, value] of Object.entries(extraParams)) {
      if (value !== undefined) params.set(key, value);
    }
  }
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

/**
 * Open a blank centered OAuth popup synchronously, or return `null` when the browser refuses.
 * Must be called in the direct call stack of a user gesture (click/tap), before any `await`, so
 * that mobile browsers don't block it.
 *
 * Contract: "return null and log", never throw. Each caller keeps its own failure shape.
 *
 * ⚠️ A BLOCK IS OBSERVED HERE, NEVER RECORDED. This logs `popup_blocked` with the user-activation
 * state read at this instant (only the opener can read it then), and it fires for EVERY block,
 * background token requests included. It must not call `preferRedirectAuth()`: it cannot tell a
 * tap from a gesture-less `requestAccessToken`, see the sticky-preference block above.
 */
export function openOAuthPopup(windowName: string): Window | null {
  const width = 500;
  const height = 600;
  const left = window.screenX + (window.outerWidth - width) / 2;
  const top = window.screenY + (window.outerHeight - height) / 2;
  const features = `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,resizable=yes`;

  const popup = window.open('about:blank', windowName, features);
  if (!popup) {
    // `info`: a block is the person's browser setting, and the caller surfaces it; the event is
    // for counting blocks and their activation state, not for paging.
    logEvent({
      level: 'info',
      surface: 'google-auth',
      message: 'oauth popup blocked',
      context: { action: 'popup_blocked', detail: `activation=${userActivationState()}` },
    });
  }
  return popup;
}

/**
 * Whether the page still held transient user activation, as a closed `detail` value. `unknown`
 * where the browser has no `navigator.userActivation` (older Safari / Firefox).
 */
function userActivationState(): 'true' | 'false' | 'unknown' {
  const activation = (navigator as Navigator & { userActivation?: { isActive?: boolean } })
    .userActivation;
  if (typeof activation?.isActive !== 'boolean') return 'unknown';
  return activation.isActive ? 'true' : 'false';
}

/** The Drive popup: `openOAuthPopup`, throwing `POPUP_BLOCKED_MESSAGE` on a block. */
function openBlankPopup(): Window {
  const popup = openOAuthPopup('beanies-oauth');
  if (!popup) throw new Error(POPUP_BLOCKED_MESSAGE);
  return popup;
}

// Hard cap on how long we wait for the OAuth popup to post its code back.
// Popups can navigate to Google, fail, and never post a message — and on
// some browsers `popup.closed` never flips for a popup-blocked-then-orphaned
// window — so without this the promise (and the caller's "connecting…"
// state) would hang forever. 2 minutes is generous for a real user typing
// their Google password.
const POPUP_AUTH_TIMEOUT_MS = 120_000;

/**
 * Navigate an already-open popup to the auth URL and wait for the auth code.
 * Returns the authorization code received via postMessage from the callback
 * page. Rejects if the user closes the popup (`Authentication cancelled`) or
 * if no message arrives within `POPUP_AUTH_TIMEOUT_MS` — the caller surfaces
 * + reports that, rather than wedging.
 */
function waitForAuthCode(popup: Window, url: string): Promise<string> {
  // Navigate the pre-opened blank popup to Google's auth URL
  popup.location.href = url;

  return new Promise((resolve, reject) => {
    // Listen for the callback message
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== 'oauth-callback') return;

      cleanup();

      if (event.data.error) {
        reject(new Error(event.data.error));
        return;
      }

      if (event.data.code) {
        resolve(event.data.code);
        return;
      }

      reject(new Error('No authorization code received'));
    }

    // Poll for popup close (user closed it without completing)
    const pollTimer = setInterval(() => {
      if (popup.closed) {
        cleanup();
        reject(new Error('Authentication cancelled'));
      }
    }, 500);

    // Hard timeout — never let a stuck/orphaned popup hang the flow.
    const timeoutTimer = setTimeout(() => {
      cleanup();
      const err = new Error(
        `Google sign-in didn't return after ${POPUP_AUTH_TIMEOUT_MS / 1000}s — the sign-in window may have been closed or blocked. Try again, or use a local file instead.`
      );
      // Named so the create-flow classifier files this deadline as `timeout`, not `unknown`.
      err.name = POPUP_AUTH_TIMEOUT_NAME;
      reject(err);
    }, POPUP_AUTH_TIMEOUT_MS);

    function cleanup() {
      window.removeEventListener('message', onMessage);
      clearInterval(pollTimer);
      clearTimeout(timeoutTimer);
      if (!popup.closed) popup.close();
    }

    window.addEventListener('message', onMessage);
  });
}

/**
 * Schedule automatic token refresh 5 minutes before expiry.
 * On failure, fires expiry callbacks as fallback (e.g., show reconnect toast).
 */
function scheduleAutoRefresh(expiresInSeconds: number): void {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
  }

  // Refresh 5 minutes before expiry, or immediately if less than 5 min remaining
  const refreshMs = Math.max(0, (expiresInSeconds - 300) * 1000);

  refreshTimer = setTimeout(async () => {
    const refreshed = await attemptSilentRefresh();
    if (refreshed) return;

    // Silent refresh failed — notify subscribers (e.g., show reconnect toast)
    expiryCallbacks.forEach((cb) => {
      try {
        cb();
      } catch (e) {
        console.warn('[googleAuth] Expiry callback error:', e);
      }
    });
  }, refreshMs);
}

/**
 * Fetch the Google account email for the authenticated user.
 * Caches the result in-memory so subsequent calls don't hit the network.
 */
export async function fetchGoogleUserEmail(token: string): Promise<string | null> {
  // Return the cache ONLY if it was verified against THIS exact token. A primed
  // value (`setGoogleAccountEmail`, from persisted provider config) is a guess
  // that can name a different Google account than the one `token` belongs to —
  // e.g. the file-owner account on a shared family, which then falsely trips the
  // account-mismatch assertion after a clean sign-in (#62, iOS "wrong account"
  // toast). Only a userinfo response for this token proves the account.
  if (cachedEmail && cachedEmailToken === token) return cachedEmail;

  try {
    const res = await fetch(USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return cachedEmail; // network/userinfo failure → best-known value
    const data = (await res.json()) as { email?: string };
    if (data.email) {
      cachedEmail = data.email;
      cachedEmailToken = token; // verified against this token
    }
    return cachedEmail;
  } catch {
    return cachedEmail;
  }
}

/**
 * The cached email ONLY when it was proven against THIS exact token.
 *
 * ⚠️ `fetchGoogleUserEmail` IS NOT THIS. Its fast path checks the token, but all three of
 * its failure paths (`!res.ok`, a throw, an empty `data.email`) fall back to returning
 * `cachedEmail` with no token check at all — a deliberate "best-known value" for callers that
 * only want a label. That fallback can be a PRIMED guess: `GoogleDriveProvider.fromExisting`
 * calls `setGoogleAccountEmail`, which the #62 notes record can hold the FILE OWNER's address
 * rather than the signed-in user's.
 *
 * Any caller that makes a decision on WHICH ACCOUNT this is must use this instead, and treat
 * `null` as "unknown" rather than falling back. `getVerifiedGoogleAccountEmail` is not enough
 * either: it only asserts that SOME token verified the cache, not this one.
 */
export function getEmailVerifiedForToken(token: string): string | null {
  return cachedEmailToken === token ? cachedEmail : null;
}

/**
 * Get the cached Google account email. Returns null if not yet fetched.
 */
export function getGoogleAccountEmail(): string | null {
  return cachedEmail;
}

/**
 * Get the cached Google account email ONLY when it has been verified against a
 * real access token by `fetchGoogleUserEmail` (i.e. `cachedEmailToken` is set).
 * Returns null for a primed/unverified guess (`setGoogleAccountEmail` nulls the
 * token) or when nothing is cached. Used by the account-binding heal, which must
 * never rebind to an unverified guess (see the proven-access heal in syncStore).
 */
export function getVerifiedGoogleAccountEmail(): string | null {
  return cachedEmailToken ? cachedEmail : null;
}

/**
 * Resolve the OAuth-verified account email, fetching it if necessary. Right after
 * an interactive consent commits, the verify (`fetchGoogleUserEmail`) runs
 * fire-and-forget inside `notifyTokenAcquired`, so `getVerifiedGoogleAccountEmail()`
 * can briefly still be null. The unified reconnect fan-out (tracker #62, commit 5)
 * needs the authoritative account to match calendar connections, so this awaits a
 * fresh verify against the current in-memory access token when the cache is not
 * yet verified. Returns null only when there is no verified email AND no live
 * token to verify against. Never throws.
 */
export async function ensureVerifiedGoogleAccountEmail(): Promise<string | null> {
  if (cachedEmailToken && cachedEmail) return cachedEmail;
  if (accessToken) return fetchGoogleUserEmail(accessToken);
  return null;
}

/**
 * Set the cached Google account email (used when restoring from persisted config).
 */
export function setGoogleAccountEmail(email: string | null): void {
  cachedEmail = email;
  // A primed guess is NOT verified against any token, so the next
  // `fetchGoogleUserEmail(token)` refetches to confirm the real account.
  cachedEmailToken = null;
}

// --- Redirect-based OAuth (mobile fallback) ---

// Shared sessionStorage key for the pre-redirect stash (native PKCE verifier +
// returnPath + CSRF state + grant). Exported so the calendar sibling completion
// can read the native verifier + grant tag without duplicating the string.
export const REDIRECT_AUTH_KEY = 'beanies_redirect_auth';

/**
 * Clear any pending redirect-auth intent. Called on session teardown so an
 * abandoned/signed-out redirect finds no intent when it returns post-reload and
 * `completeRedirectAuth` no-ops — the redirect equivalent of the in-memory epoch
 * guard, which cannot bridge a full page reload.
 *
 * Residual limitation (by design, not a regression): the `sessionEpoch` counter is
 * in-memory and resets to 0 on a full reload, so it cannot guard a redirect that
 * returns *after* a reload. Clearing the intent keys here is the only bridge. If the
 * removal itself fails (private-mode / disabled storage), an abandoned intent can
 * survive the reload and be completed into a torn-down session — so we surface the
 * failure (warn + reportError) rather than swallowing it. This reduces, but cannot
 * fully eliminate, the cross-reload window.
 */
function clearRedirectIntent(): void {
  try {
    sessionStorage.removeItem(REDIRECT_AUTH_CODE_KEY);
    sessionStorage.removeItem(REDIRECT_AUTH_KEY);
    // The third slot. The pointer comment beside the key declarations advertises all three as
    // discoverable together, so they are torn down together too: a parked file selection
    // outliving a sign-out in the same tab would be consumed by whoever picks next.
    sessionStorage.removeItem(PICKER_REDIRECT_RESULT_KEY);
  } catch (e) {
    console.warn('[googleAuth] failed to clear redirect-auth intent on teardown', e);
    reportError({
      surface: 'redirect-intent-clear',
      severity: 'warning',
      message:
        'Failed to clear pending redirect-auth intent on teardown; an abandoned redirect could complete after a reload',
      error: e instanceof Error ? e : new Error(String(e)),
    });
  }
}

interface RedirectAuthState {
  codeVerifier: string;
  returnPath: string;
  /** CSRF state — present only for the native deep-link transport (absent on web). */
  state?: string;
  /**
   * Which Google grant this native redirect belongs to (P2). Absent ⇒ `'drive'`
   * (byte-compatible with a pre-P2 stash). The native deep-link handler routes
   * completion by this: `'calendar'` stashes the code for the calendar sibling
   * completion instead of committing a Drive token.
   */
  grant?: RedirectGrant;
}

/** Options for a redirect-auth flow. Drive callers omit these (defaults preserve
 *  the exact pre-P2 behavior); the calendar grant passes both. */
export interface RedirectAuthOptions {
  /** Which Google grant; default `'drive'`. Encoded into the web `state` and the
   *  native stash so the completion routes to the right subsystem. */
  grant?: RedirectGrant;
  /** OAuth scope string; default the Drive set. Calendar passes its own scopes. */
  scope?: string;
  /**
   * OAuth `prompt`. Defaults to `'consent'`, which is what every caller wanted until one wanted
   * the ACCOUNT CHOOSER.
   *
   * ⚠️ `'consent'` re-asks for permissions on the account already signed in; `'select_account'`
   * is the one that lets a person pick a different one. This was hardcoded to `'consent'`, so
   * the redirect path could not offer the chooser at all — which is half of why a joiner signed
   * into the wrong Google account had no way out.
   *
   * ⚠️ BUT `'select_account'` ALONE BREAKS OFFLINE ACCESS, which is why the combined value
   * exists and is the one every real caller should pass. The invariant below is not negotiable:
   * Google returns a `refresh_token` only with `prompt=consent` + `access_type=offline`. Ask for
   * `select_account` on its own and a second Google account that has ALREADY granted the scopes
   * — the common case for the very person using the chooser — comes back with no refresh token
   * at all. `commitAcquiredToken` files a warning and carries on, the join completes, and then
   * every later cold start has no token to refresh: a consent prompt every single session. That
   * is the failure class this work set out to remove.
   *
   * `prompt` is a SPACE-DELIMITED list (OpenID Connect core §3.1.2.1), so `'select_account
   * consent'` asks for both and is the only value that gets a chooser AND a refresh token.
   */
  prompt?: 'consent' | 'select_account' | 'select_account consent';
  /**
   * Extra Google Picker ("onepick") URL parameters, e.g. `{ trigger_onepick: 'true' }`.
   * Key type is a closed union; see `buildAuthUrl`.
   */
  extraParams?: Partial<Record<PickerAuthParam, string>>;
}

/**
 * Start a redirect-based OAuth flow (for mobile where popups are blocked).
 * After auth, OAuthCallbackPage redirects back to `returnPath`.
 *
 * INVARIANT: redirect auth ALWAYS asks for `consent`, on its own or alongside
 * `select_account`. Every caller establishes offline Drive access (reconnect,
 * connect-pod, switch-account, re-pick a .beanpod), and Google only returns a
 * refresh_token with prompt=consent + access_type=offline. A caller that needs
 * the account CHOOSER passes `prompt: 'select_account consent'` — never a bare
 * 'select_account', which suppresses the refresh token and costs the user a
 * consent screen on every later cold start.
 * See docs/plans/2026-05-20-google-refresh-token-persistence-fix.md.
 *
 * On native every call arms a round trip that `awaitNativeOAuthReturn()` can read. Only three
 * callers await it: `connectStorage.gateCreateDriveAuth` (for `connectDriveStorage` and the
 * registry probe) and `useGoogleReconnect.reconnect`. The others — `usePickBeanpodFile` (join,
 * both calls), `calendarAuth`, `unifiedReconnect`, `SettingsPage.handleSwitchGoogleAccount` and
 * the Drive-load picker — do NOT await: their trips are settled and dropped deliberately, because
 * their continuations are marker-driven (`LOAD_DRIVE_PATH`, the calendar stash + returnPath) or
 * boot-driven. ⚠️ Do not add an await to one of them without removing its marker, or its
 * continuation runs twice: once in place and once on the marker.
 *
 * @param returnPath Same-origin relative path to land on after the redirect.
 * @param loginHint  Optional email to pre-fill Google's chooser with.
 * @param mode       Which onboarding flow this is (create/join/reconnect).
 *                   REQUIRED so the compiler flags every call site; carried in
 *                   the web `state` payload (ignored for native routing).
 * @param opts       Grant + scope (P2). Omitted by Drive callers → Drive default,
 *                   byte-identical to pre-P2. Calendar passes `{grant:'calendar',
 *                   scope}` so the URL carries calendar scopes and the completion
 *                   routes to the calendar sibling, never the Drive token.
 */
export async function startRedirectAuth(
  returnPath: string,
  loginHint: string | undefined,
  mode: RedirectMode,
  opts: RedirectAuthOptions = {}
): Promise<void> {
  const clientId = getClientId();
  if (!clientId) throw new Error('Google Client ID not configured');

  const grant: RedirectGrant = opts.grant ?? 'drive';
  const scope = opts.scope; // undefined ⇒ buildAuthUrl's Drive default

  // DELIBERATELY NOT GATED ON THE REFUSAL LATCH (R1, decided in L5). Every caller is a person's
  // tap, and the round trip makes ONE code exchange: it is that tap's probe, the same allowance
  // the update action gets (`probeAppUpdateRefusal`). On the web the page leaves, so the exchange
  // runs in a fresh module whose latch is clear anyway, exactly like a reload; on native an
  // accepted exchange clears the latch through `notifyTokenAcquired`, and a refused one is noted
  // once more (`exchangeDriveCode`) without stepping anything.

  // ⚠️ NO REVOKE-BEFORE-MINT HERE. Removed 2026-09-08 for the reasons spelled out
  // at the popup seam in `requestAccessToken` above; read that comment first.
  //
  // The comment that stood here claimed "a Drive reconnect never disturbs a live
  // calendar grant". That was FALSE while this revoke existed: the endpoint is
  // whole-grant per (user, client_id), and Drive and Calendar share a client_id,
  // so this line killed the calendar token on every device too. It is true now,
  // as a property of the code rather than an aspiration.
  if (grant === 'drive') {
    logTokenLifecycle({
      grant: 'drive',
      op: 'revoke',
      outcome: 'skipped',
      reason: 'reconnect-revoke-removed',
      trigger: 'reconnect',
    });
  }

  if (isNative()) {
    // NATIVE: opens the system browser and returns via a deep link — the
    // verified App Link on Android, or a custom-scheme hop from the bridge page
    // on iOS (Apple fires Universal Links only on taps, never on an OAuth
    // redirect). Native storage is NOT bounce-cleared (the OS routes the
    // deep-link back into this WebView), so it keeps PKCE + a CSRF `state`
    // nonce + the sessionStorage stash.
    //
    // The `state` nonce is the PRIMARY authenticity control, not
    // defense-in-depth: the custom scheme is invokable by any installed app or
    // web page, so it is what distinguishes our return from a spoof. Do not
    // prune it. `mode` is not used for native routing — `returnPath` rides in
    // the stash. `generateCodeVerifier()` is a CSPRNG high-entropy string.
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = await generateCodeChallenge(codeVerifier);
    const state = generateCodeVerifier();
    sessionStorage.setItem(
      REDIRECT_AUTH_KEY,
      JSON.stringify({
        codeVerifier,
        returnPath,
        state,
        // ⚠️ GRANT-GENERIC, NOT `=== 'calendar'`. The literal that used to be here would have
        // silently dropped a picker grant from the stash, and the native handler reads the grant
        // from THIS stash (not from the decoded `state`), so the picker return would have fallen
        // through to the Drive arm and committed a scope-stripped token. Drive is still the one
        // omitted, so its stash stays byte-identical to pre-P2.
        ...(grant === 'drive' ? {} : { grant }),
      } satisfies RedirectAuthState)
    );
    // ⚠️ `opts.prompt`, not a hardcoded `'consent'`. The native WebView needs the account
    // chooser for exactly the same reason the web redirect does: "sign in with a different
    // account" is unreachable without it, and `prompt=consent` actively SUPPRESSES it.
    // ⚠️ THE NATIVE BRANCH ALWAYS SENDS A PKCE `code_challenge`, which the verified onepick probe
    // did not. It should be inert, because a picker code is never exchanged, but it is an
    // unverified deviation from the one configuration observed to work; it is a named watch item
    // on the TestFlight run rather than a `grant`-shaped exception here, which would cost more
    // than it protects.
    const authUrl = buildAuthUrl(
      clientId,
      codeChallenge,
      opts.prompt ?? 'consent',
      loginHint,
      state,
      scope,
      opts.extraParams
    );
    // ⚠️ ARM BEFORE OPENING. `Browser.open` resolves immediately and nothing unloads, so the
    // caller's stack survives and awaits `awaitNativeOAuthReturn()` next. Arming first means a
    // sheet dismissed FASTER than the open resolves still has a trip to settle.
    armNativeTrip();
    try {
      await Browser.open({ url: authUrl });
    } catch (e) {
      // The sheet never opened. Settle so an awaiting seam does not wait for a trip that cannot
      // happen, then rethrow into the caller's own try/catch exactly as before.
      settleNativeTrip(
        { kind: 'failed', error: e instanceof Error ? e : new Error(String(e)) },
        'open_failed'
      );
      throw e;
    }
    // Pairs with the `return_*` / `complete` events so a started-but-never-
    // returned flow shows up as an ABSENCE in CloudWatch. This is the signal
    // that would have caught the iOS Universal-Link handoff failure on build 7
    // instead of two blind TestFlight iterations.
    logEvent({
      level: 'info',
      surface: 'native-oauth',
      message: 'native oauth started',
      context: { action: 'start' },
    });
    return;
  }

  // WEB (iOS Safari / installed PWA): carry the routing through the OAuth
  // `state` param so it survives WebKit bounce-tracking storage clearing across
  // the cross-site redirect (app → accounts.google.com → app). Write NO
  // sessionStorage stash and use NO PKCE verifier.
  //
  // INVARIANT (do not break): no `code_verifier` on this path is safe ONLY
  // because the confidential OAuth proxy adds `client_secret` server-side, so an
  // intercepted code can't be redeemed. If any token exchange ever bypasses that
  // proxy, PKCE MUST return here. See ADR-026 amendment (2026-06-20).
  const stateParam = encodeRedirectState({ returnPath, mode, grant });
  const authUrl = buildAuthUrl(
    clientId,
    undefined,
    opts.prompt ?? 'consent',
    loginHint,
    stateParam,
    scope,
    opts.extraParams
  );
  window.location.href = authUrl;
}

/**
 * Complete a redirect-based OAuth flow. Call on page mount to check if we're
 * returning from a redirect auth. Returns the access token if a pending auth
 * was completed, or null if there was no pending auth.
 */
export async function completeRedirectAuth(): Promise<string | null> {
  // Snapshot captures a same-page-load teardown during the code exchange below.
  // (The cross-reload orphan case — sign-out before the redirect returns — is
  // handled separately: teardown clears the intent keys, so the read above
  // finds nothing and we no-op.)
  const epochAtStart = sessionEpoch;
  const code = sessionStorage.getItem(REDIRECT_AUTH_CODE_KEY);
  const stateJson = sessionStorage.getItem(REDIRECT_AUTH_KEY);

  // The new web transport carries routing in the OAuth `state` param (consumed
  // by OAuthCallbackPage) and leaves NO sessionStorage stash, so a present
  // `code` with no stash is the happy path — not a no-op. Only a missing `code`
  // means "nothing to complete."
  if (!code) return null;

  // Clean up immediately to prevent re-processing
  sessionStorage.removeItem(REDIRECT_AUTH_CODE_KEY);
  sessionStorage.removeItem(REDIRECT_AUTH_KEY);

  const clientId = getClientId();
  if (!clientId) throw new Error('Google Client ID not configured');

  // Two arms (there is no third):
  //  - NATIVE hand-off — the native OAuth return leaves a stash with a
  //    `codeVerifier` → exchange WITH the verifier (PKCE). Web never writes this
  //    stash any more: the one-release legacy web transport was removed on
  //    2026-09-30 (docs/plans/2026-06-20-ios-oauth-bounce-state-param.md).
  //  - WEB — no stash → exchange WITHOUT a verifier (the confidential proxy
  //    secures the code via client_secret).
  let codeVerifier: string | undefined;
  if (stateJson) {
    try {
      const state: RedirectAuthState = JSON.parse(stateJson);
      codeVerifier = state.codeVerifier;
    } catch (e) {
      // A corrupt stash must not strand the user — fall through to the
      // no-verifier exchange (the confidential proxy still secures the code).
      console.warn('[googleAuth] redirect-auth stash unparseable; exchanging without verifier', e);
    }
  }

  const tokens = await exchangeDriveCode({
    code,
    codeVerifier,
    redirectUri: getRedirectUri(),
    clientId,
  });

  if (tokens.scope && !tokens.scope.includes('drive.file')) {
    // Typed so the App.vue boot redirect-completion path can branch on
    // `instanceof` and route to the consent-denied reconnect screen
    // (2026-06-19, finding 3) instead of a silent dead-end.
    throw new DriveConsentDeniedError('Google Drive file access was not granted.');
  }

  // Commit via the shared chokepoint. interactive=true: a persist failure throws and
  // a missing refresh token is reported (`startRedirectAuth` forces prompt=consent, so
  // a refresh_token should be present).
  const result = await commitAcquiredToken({
    tokens,
    interactive: true,
    epochAtStart,
    storageKey: currentFamilyId ?? PENDING_FAMILY_KEY,
    refreshTokenOrigin: { kind: 'minted' },
  });
  if (!result.committed) return null;

  console.warn(`[googleAuth] Token acquired via redirect PKCE, expires in ${tokens.expires_in}s`);
  return result.token;
}

// ─── Redirect-auth settlement (ADR-032 iOS init-race fix) ────────────────────
//
// The post-consent reload runs App.vue init, which flips the reactive auth state
// (driving the resume/family-list consumer) BEFORE it awaits `completeRedirectAuth`
// — so a consumer can read `isTokenValid()===false` while the code↔token exchange
// is still in flight and misclassify "token still settling" as a hard auth
// failure (the first-attempt sign-in bug). Fix: every token consumer awaits this
// shared, memoized settlement first. See docs/plans/2026-07-07-ios-redirect-auth-race.md.

// One code→token fetch + commit. Matches the 20s bound App.vue's init used before
// this shared primitive owned the redirect-auth completion timeout.
const REDIRECT_AUTH_SETTLE_TIMEOUT_MS = 20_000;

// Per-page-load memo. REJECT-STICKY BY DESIGN: `completeRedirectAuth` removes the
// one-time code on entry, so a failed exchange is unrecoverable without a fresh
// redirect (= a new page load, which resets this module state). Do NOT convert
// this to a retry-on-reject scheme — retrying a consumed code always fails.
let redirectSettlePromise: Promise<string | null> | null = null;
/** True from the moment the exchange starts until it settles either way. */
let redirectSettleInFlight = false;

/**
 * The single web-side funnel for redeeming a pending redirect `code`. Memoized
 * per page load: the first caller runs the one-shot `completeRedirectAuth()`
 * (bounded by `withTimeout`); all concurrent/subsequent callers await the SAME
 * promise, so the one-time code is redeemed exactly once and every awaiter sees
 * the same settled result. No-op (`null`) on native — the `appUrlOpen` listener
 * owns redemption there (ADR-029). Rejects with the same typed errors
 * `completeRedirectAuth` throws (`DriveConsentDeniedError`, …), so App.vue's boot
 * branch is unchanged.
 *
 * INVARIANT: the returned promise MUST be consumed by a synchronous `await` or
 * `.then` at the call site (never stored bare for a later tick) — that is what
 * keeps the reject-sticky memo from ever sitting handler-less and tripping
 * unhandled-rejection detection.
 *
 * For the BOOT OWNER (App.vue) and `useJoinFlow` (via `tryStep`), which surface
 * the typed error. Consumers making a `!isTokenValid()` decision should use the
 * non-throwing `whenRedirectAuthSettled()` instead.
 */
export function ensureRedirectAuthSettled(): Promise<string | null> {
  if (isNative()) return Promise.resolve(null);
  if (!redirectSettlePromise) {
    redirectSettlePromise = withTimeout(
      completeRedirectAuth(),
      REDIRECT_AUTH_SETTLE_TIMEOUT_MS,
      'completeRedirectAuth() timed out — redirect-auth settle exceeded budget'
    );
    redirectSettleInFlight = true;
    const settled = () => {
      redirectSettleInFlight = false;
    };
    // Bookkeeping only: the rejection itself is surfaced by the awaiting boot owner.
    redirectSettlePromise.then(settled, settled);
  }
  return redirectSettlePromise;
}

/**
 * READ-ONLY: is a redirect sign-in still to be redeemed, or being redeemed right now?
 *
 * For callers that must merely stay out of the way (the web updater must not reload
 * the page under an exchange). Unlike `whenRedirectAuthSettled()` this NEVER starts
 * the exchange: awaiting that function from a boot-time poll could redeem the one-time
 * code before App.vue has set the family id and registered the account assertion.
 * True while a one-time code sits in sessionStorage (Drive or calendar) or the
 * exchange is in flight. A storage read that throws answers false (nothing readable
 * means nothing to protect) and says so on the console.
 */
export function isRedirectAuthUnsettled(): boolean {
  if (isNative()) return false;
  if (redirectSettleInFlight) return true;
  try {
    return (
      sessionStorage.getItem(REDIRECT_AUTH_CODE_KEY) !== null ||
      sessionStorage.getItem(REDIRECT_AUTH_CODE_KEY_CALENDAR) !== null
    );
  } catch (e) {
    console.warn('[googleAuth] redirect-code probe could not read sessionStorage:', e);
    return false;
  }
}

/**
 * Non-throwing consumer wrapper: await settlement before a synchronous
 * `!isTokenValid()` decision, without letting a genuine exchange failure reject
 * the caller. The failure is NOT swallowed — it is logged here (one central
 * breadcrumb) and independently surfaced to the user by App.vue's boot handler,
 * which awaits the same memo. Consumers then fall through to their existing
 * failure/redirect UI. THIS is the function consumer guards should call.
 *
 * Guard pattern: any new synchronous `!isTokenValid()` gate that can run at
 * post-redirect boot before a token is acquired must be preceded by
 * `await whenRedirectAuthSettled();`.
 */
export function whenRedirectAuthSettled(): Promise<void> {
  return ensureRedirectAuthSettled().then(
    () => {},
    (e) =>
      console.warn(
        '[googleAuth] redirect-auth settle failed before a token gate; treating token as absent. ' +
          "A genuine consent/exchange failure is surfaced by App.vue's boot handler. See ADR-026.",
        e
      )
  );
}

/**
 * Test-only — reset the redirect-settle memo so each case starts clean without a
 * full `vi.resetModules()`. Mirrors `__resetWakeListenerForTesting` /
 * `__resetNativeAuthForTesting`. Production code never calls this.
 */
export function __resetRedirectSettleForTesting(): void {
  redirectSettlePromise = null;
  redirectSettleInFlight = false;
}

// ─── Native (Capacitor) round-trip settlement ───────────────────────────────
//
// ⚠️ WHY THIS EXISTS. On native, `Browser.open()` resolves immediately and NOTHING UNLOADS: the
// WebView, the component, the composable instance and the awaiting call stack all survive the OAuth
// round trip. That is why nothing remounts — and it is also why a seam that returns `'redirecting'`
// throws away a perfectly good continuation. Before this, five separate marker + latch + watcher
// machines existed to reconstruct a stack frame that was never lost, and two `/code-review max`
// rounds found defects inside each other's fixes in them.
//
// So: arm a trip before opening the sheet, settle it from every arm of the deep-link handler (plus
// a closed-sheet signal for the case where no deep link ever comes), and let the seam simply await.

/** How a native round trip ended. `failed.error` is the SAME error the popup path would have
 *  thrown (`DriveConsentDeniedError`, `OAuthRoundTripAbandonedError`, or the raw exchange error),
 *  so a seam's existing catch classifies it with no new code. */
export type NativeOAuthOutcome = ({ kind: 'completed' } | { kind: 'failed'; error: Error }) & {
  /**
   * A settling event name for arms that do NOT log one themselves. `settleNativeTrip` logs only
   * when given an action, so that one start never yields two settling events — which means an arm
   * that stays silent leaves CloudWatch with `start` → `return_*` → nothing, the very
   * started-but-never-returned ambiguity the `start` counter exists to remove.
   */
  action?: string;
};

/** Sheet closed with no deep link: how long to wait for one before calling it dismissed. Long
 *  enough for Android's visibilitychange→appUrlOpen ordering, short enough not to feel stuck. */
const NATIVE_DISMISS_GRACE_MS = 2500;

interface NativeTrip {
  promise: Promise<NativeOAuthOutcome>;
  resolve: (o: NativeOAuthOutcome) => void;
  /** Set the moment our deep link is seen: from then on a closing sheet is the RETURN, not a dismissal. */
  returned: boolean;
  /** Set by `settleNativeTrip`. A settled trip STAYS in `nativeTrip` until the next arm, so a seam
   *  that reaches its await AFTER the settle still reads the outcome instead of a bogus
   *  "nothing armed" (the window between `Browser.open` resolving and the gate's await). */
  settled: boolean;
  graceTimer: ReturnType<typeof setTimeout> | null;
}
let nativeTrip: NativeTrip | null = null;
let browserFinishedHandle: { remove: () => Promise<void> } | null = null;
let visibilityHandler: (() => void) | null = null;

/** The ONE liveness predicate every signal consults: armed and not yet settled. */
function liveTrip(): NativeTrip | null {
  return nativeTrip && !nativeTrip.settled ? nativeTrip : null;
}

function abandoned(reason: OAuthAbandonReason): NativeOAuthOutcome {
  return { kind: 'failed', error: new OAuthRoundTripAbandonedError(reason) };
}

/** Arm ONE trip. A second start while one is LIVE supersedes it with a dismissal rather than
 *  hanging its awaiter; a SETTLED trip is simply replaced — it has been read, or never will be. */
function armNativeTrip(): void {
  if (liveTrip()) settleNativeTrip(abandoned('dismissed'), 'superseded');
  let resolve!: NativeTrip['resolve'];
  const promise = new Promise<NativeOAuthOutcome>((r) => (resolve = r));
  nativeTrip = { promise, resolve, returned: false, settled: false, graceTimer: null };
}

/** A closed-sheet signal. Inert unless a trip is live, un-returned and not already in grace. */
function onSheetClosed(signal: 'browser-finished' | 'visible'): void {
  const trip = liveTrip();
  if (!trip || trip.returned || trip.graceTimer) return;
  trip.graceTimer = setTimeout(() => {
    trip.graceTimer = null;
    settleNativeTrip(abandoned('dismissed'), `dismissed_${signal}`);
  }, NATIVE_DISMISS_GRACE_MS);
}

/** Our deep link arrived. Cancels a running grace: the sheet closing WAS the return. */
function markNativeReturn(): void {
  const trip = liveTrip();
  if (!trip) return;
  trip.returned = true;
  if (trip.graceTimer) clearTimeout(trip.graceTimer);
  trip.graceTimer = null;
}

/** Resolve the live trip, if any — never twice. `action` is logged ONLY for outcomes the handler
 *  does not log itself (dismissals, supersessions, a failed open) so one start never yields two
 *  settling events. */
function settleNativeTrip(outcome: NativeOAuthOutcome, action?: string): void {
  const trip = liveTrip();
  if (!trip) return;
  trip.settled = true;
  if (trip.graceTimer) clearTimeout(trip.graceTimer);
  trip.graceTimer = null;
  if (action) {
    logEvent({
      level: 'info',
      surface: 'native-oauth',
      message: `native oauth ${action}`,
      context: { action },
    });
  }
  trip.resolve(outcome);
}

/**
 * Wait for the native round trip `startRedirectAuth` just started. ALWAYS settles: the deep link
 * settles it on every arm (and on a throw out of the arms), and a closed sheet with no deep link
 * settles it as dismissed after the grace. NEVER rejects — most trips (picker, calendar, join,
 * unified reconnect, switch account) are armed and never awaited, and a rejection nobody awaits
 * is an unhandled rejection. A seam throws `failed.error` into its own catch if it wants to.
 *
 * ⚠️ ON NATIVE THIS MUST DIRECTLY FOLLOW `startRedirectAuth`. A settled trip stays readable until
 * the next arm, so a caller that forgot to start would read the PREVIOUS trip's outcome; the
 * report below fires only when nothing has ever been armed.
 */
export function awaitNativeOAuthReturn(): Promise<NativeOAuthOutcome> {
  if (!nativeTrip) {
    reportError({
      surface: 'native-oauth',
      severity: 'error',
      message:
        'awaitNativeOAuthReturn() called with no round trip armed — on native it must directly follow startRedirectAuth',
    });
    return Promise.resolve({
      kind: 'failed',
      error: new Error('No Google sign-in is in progress'),
    });
  }
  return nativeTrip.promise;
}

/**
 * The two "the sheet is gone" signals. Both consult `liveTrip()`, so they are inert when nothing
 * is armed and after a return (`markNativeReturn` runs BEFORE our own `Browser.close()`).
 *
 * `browserFinished` — both platforms. iOS fires it from `safariViewControllerDidFinish` /
 * `presentationControllerDidDismiss`: USER dismissals only; our `Browser.close()` calls
 * `dismiss(animated:)` directly, which invokes neither. Android fires it from an event group over
 * TAB_HIDDEN + onPause, which its own comment calls a heuristic — hence the backstop.
 *
 * `visibilitychange → visible` — ⚠️ ANDROID BY DEFAULT; on iOS ONLY when `browserFinished`
 * failed to install. Custom Tabs are a separate activity, so MainActivity is paused while the tab
 * is up and `visible` can only mean the tab is gone (or the deep link is landing, which
 * `returned` covers). On iOS the sheet is a modal over the SAME view controller, and `visible`
 * ALSO fires when the app returns from the background with the sheet still presented — a phone
 * call mid-consent — which would settle a live trip as dismissed under an open sheet.
 *
 * ⚠️ WHICH IS EXACTLY WHY THE FAILED-INSTALL CASE GETS IT ANYWAY. Without a fallback, an iOS
 * device whose `browserFinished` install rejected has NO dismissal signal at all — the one hole
 * left in the "always settles" invariant this whole design rests on. A closed sheet would then
 * leave the awaiting seam's busy envelope latched for good, and the escapable `'redirecting'`
 * phase that used to cover that case has been deleted. A rare false dismissal beats a screen
 * nobody can leave.
 */
function installSheetClosedListeners(): void {
  const installVisibilityBackstop = () => {
    if (visibilityHandler) return; // never stack two
    visibilityHandler = () => {
      if (document.visibilityState === 'visible') onSheetClosed('visible');
    };
    document.addEventListener('visibilitychange', visibilityHandler);
  };

  void Browser.addListener('browserFinished', () => onSheetClosed('browser-finished'))
    .then((h) => {
      browserFinishedHandle = h;
    })
    .catch((e) => {
      reportError({
        surface: 'native-oauth',
        severity: 'warning',
        message:
          'browserFinished listener failed to install; falling back to the visibilitychange backstop (already installed on Android, so this only changes iOS)',
        error: e,
      });
      installVisibilityBackstop();
    });
  if (getPlatform() === 'android') installVisibilityBackstop();
}

// ─── Native (Capacitor) deep-link OAuth completion ──────────────────────────
// On native, startRedirectAuth opens the system browser; Google redirects to
// NATIVE_REDIRECT_URI, which reaches the app as an `appUrlOpen` event on one of
// two transports: the verified App Link directly (Android), or a custom-scheme
// hop from the bridge page at that URL (iOS, because Apple fires Universal
// Links only on user-initiated taps — never on an OAuth redirect, which instead
// loads the app inside SFSafariViewController). This listener validates the
// CSRF `state`, hands
// the code to the shared completeRedirectAuth(), then asks the host (App.vue) to
// navigate to the stored returnPath — the same resume-setup continuation the web
// full-page redirect produces. The @capacitor/browser + @capacitor/app plugin
// usage is confined to this module (ADR-029).

let nativeAuthListenerInstalled = false;
let nativeAuthListenerHandle: { remove: () => Promise<void> } | null = null;

/**
 * Install the native OAuth deep-link listener. Idempotent (mirrors
 * `installAuthWakeListener`'s guard, so a future `App.vue` remount can't stack a
 * second listener that double-consumes the code). `onComplete(returnPath)` runs
 * after a successful exchange so the host can navigate — kept out of this
 * service to avoid a router import / layering cycle. No-op on web.
 */
export function installNativeAuthListener(onComplete: (returnPath: string) => void): void {
  if (nativeAuthListenerInstalled) return;
  if (!isNative()) return;
  nativeAuthListenerInstalled = true;

  void CapacitorApp.addListener('appUrlOpen', (event: URLOpenListenerEvent) => {
    void handleNativeAuthRedirect(event.url, onComplete);
  }).then((handle) => {
    nativeAuthListenerHandle = handle;
  });

  // Installed HERE, once, rather than lazily per trip: this function already carries the
  // idempotence guard and the native-only check, and both signals are inert when nothing is armed.
  installSheetClosedListeners();
}

/** Handle one `appUrlOpen`. Exported for unit tests; not part of the public API. */
export async function handleNativeAuthRedirect(
  url: string,
  onComplete: (returnPath: string) => void
): Promise<void> {
  // Only our OAuth redirect, on either transport; ignore any other deep link.
  // One call yields both the guard and the telemetry label, so they can never
  // disagree about what counts as our URL. Exact-match, so a look-alike such as
  // `.../oauth/nativexyz` is rejected (a plain startsWith accepted it).
  const transport = nativeOAuthTransport(url);
  if (!transport) return;

  // A SECOND delivery of a return the live trip already has. Android delivers `appUrlOpen` twice
  // ~330 ms apart; the first delivery has already handed the code to the exchange, which removed
  // the pending-auth stash, so letting this one through would read "nothing pending" and settle a
  // trip that is about to succeed as failed. Ignore it: the first delivery owns the settle.
  //
  // ⚠️ READ THE RETAINED TRIP, NOT `liveTrip()`. The picker and calendar arms settle synchronously
  // after `Browser.close()`, well inside Android's ~330 ms re-delivery, so by the time the
  // duplicate lands the trip is settled and `liveTrip()` is null. A settled trip stays in
  // `nativeTrip` until the next arm, and its `returned` flag still says "this return was taken".
  if (nativeTrip?.returned) {
    logEvent({
      level: 'info',
      surface: 'native-oauth',
      message: 'duplicate return ignored',
      context: { action: 'duplicate_return' },
    });
    return;
  }

  // ⚠️ BEFORE THE BODY, which closes the sheet: our own `Browser.close()` must never be read as a
  // dismissal by the closed-sheet listeners.
  markNativeReturn();

  let outcome: NativeOAuthOutcome;
  try {
    outcome = await completeNativeAuthRedirect(url, transport, onComplete);
  } catch (e) {
    // Every arm returns an outcome; a throw here is a bug in the body, not a flow outcome. Settle
    // anyway so an awaiting seam never hangs on it — this also closes the pre-existing unhandled
    // rejection at the `void`ed listener call site.
    reportError({
      surface: 'native-oauth',
      severity: 'error',
      message: 'native OAuth completion threw outside its arms',
      error: e,
    });
    outcome = { kind: 'failed', error: e instanceof Error ? e : new Error(String(e)) };
  }
  settleNativeTrip(outcome, outcome.action);
}

/** The body: every existing arm, side effect and log, returning its outcome instead of `void`. */
async function completeNativeAuthRedirect(
  url: string,
  transport: NonNullable<ReturnType<typeof nativeOAuthTransport>>,
  onComplete: (returnPath: string) => void
): Promise<NativeOAuthOutcome> {
  // Scheme-agnostic: `new URL()` yields host='oauth', pathname='/native' for the
  // custom scheme, so params must not be derived from it. Cannot throw.
  const params = nativeOAuthParams(url);
  const code = params.get('code');
  // The bridge forwards Google's query string verbatim, so `error_description` arrives here as it
  // does on the web callback page; the same rule classifies both (`classifyOAuthError`).
  const oauthError = classifyOAuthError(params.get('error'), params.get('error_description'));
  const returnedState = params.get('state');

  logEvent({
    level: 'info',
    surface: 'native-oauth',
    message: 'native oauth return received',
    context: { action: `return_${transport}` },
  });

  const stateJson = sessionStorage.getItem(REDIRECT_AUTH_KEY);
  // Close the system browser tab (best-effort — it may already be gone). On iOS
  // the SFSafariViewController is still presented over the app when the
  // custom-scheme hop lands, so this is what dismisses it.
  await Browser.close().catch(() => {});

  // No native auth in flight (cold-launch by a stray/duplicate/spoofed link):
  // benign — never drive an exchange off an unexpected link.
  if (!stateJson) {
    logEvent({
      level: 'info',
      surface: 'native-oauth',
      message: 'deep link with no pending auth — ignored',
      context: { action: 'no_pending' },
    });
    return abandoned('no-pending');
  }

  // The stash is attacker-reachable state now that a custom scheme can invoke
  // this handler, and an unparseable stash used to throw into the `void`-ed
  // promise at the listener call site (an unhandled rejection). Treat corrupt
  // exactly like "nothing in flight": clear it and stop.
  let stored: RedirectAuthState;
  try {
    stored = JSON.parse(stateJson) as RedirectAuthState;
  } catch {
    await clearGoogleSessionState();
    logEvent({
      level: 'info',
      surface: 'native-oauth',
      message: 'pending-auth stash was unparseable — cleared, no exchange attempted',
      context: { action: 'stash_unparseable' },
    });
    return abandoned('no-pending');
  }

  // CSRF: the echoed state must match what we stored. Mismatch ⇒ discard.
  // This is the PRIMARY authenticity control, not defense-in-depth: since the
  // custom-scheme bridge landed, any installed app or web page can invoke this
  // handler with arbitrary params. Do not prune it.
  if (!stored.state || stored.state !== returnedState) {
    await clearGoogleSessionState();
    reportError({
      surface: 'native-oauth-state-mismatch',
      severity: 'error',
      message: 'native OAuth deep-link state mismatch — code discarded',
    });
    return { kind: 'failed', error: new Error('Google sign-in return failed its state check') };
  }

  // PICKER grant: the system-browser Google Picker returning a file selection.
  //
  // ⚠️ THIS ARM IS FIRST AFTER THE CSRF CHECK, AND THAT ORDER IS LOAD-BEARING. Each of the three
  // arms below would do something actively harmful to a picker return:
  //   - `error` calls `clearGoogleSessionState()`, so a joiner who CLOSED the file chooser would
  //     be signed out of Google for changing their mind;
  //   - `!code` files a `reportError`, paging a developer for the same non-event;
  //   - the Drive fallthrough runs `completeRedirectAuth()`, which would exchange the
  //     `drive.file`-ONLY code and commit it over the app's main Drive token, silently stripping
  //     `userinfo.email` and breaking account resolution — the one outcome this whole mechanism
  //     must never produce.
  //
  // ⚠️ AND IT MUST NOT CALL `clearGoogleSessionState()`, which all three neighbouring arms do.
  // That is a full Google teardown (in-memory tokens AND the persisted refresh token), and the
  // picker's entire premise is that the app's EXISTING Drive token survives to read the picked
  // file. Clear the stash only. Unlike calendar, nothing downstream needs this stash's PKCE
  // verifier, because a picker code is never exchanged.
  if (stored.grant === 'picker') {
    sessionStorage.removeItem(REDIRECT_AUTH_KEY);
    // `params` is a verbatim parse of the deep link and `nativeBridgeUrl` forwards the whole
    // query string byte-identically, so `picked_file_ids` arrives intact. Logs its own failure.
    stashPickerSelection(params.get('picked_file_ids'), 'native');
    onComplete(stored.returnPath);
    // Named because `stashPickerSelection` logs on its OWN surface, not `native-oauth`.
    return { kind: 'completed', action: 'complete_picker' };
  }

  // OAuth error on the redirect: clear pending state either way. A BARE access_denied (the person
  // declined consent) is benign: an abandon, no reportError. Anything else (including a DESCRIBED
  // access_denied, which may be a localized decline or an unverified app's test-user restriction)
  // is settled as a failure carrying Google's string, NOT an abandon, so each consumer classifies
  // it: the create flow's `classifyCreateDriveFailure` files any access_denied as `cancelled` and
  // only Google's explicit policy codes as `app-blocked`. Same rule as the web callback page
  // (`classifyOAuthError`).
  //
  // ⚠️ MOVED BELOW THE CSRF CHECK (was above it). Two reasons. It let any installed app invoke
  // the custom scheme with `?error=x` during a live auth and force a session teardown without
  // ever matching the nonce; and a picker decline answered with `error=access_denied` would have
  // signed a joiner out for closing a file chooser. One rule now holds: nothing branches on the
  // stash before the state check. DELIBERATE DELTA: an error return that FAILS the check now
  // reports `native-oauth-state-mismatch` (severity 'error', which does not page) instead of
  // silently clearing. Genuine declines echo our `state` per OAuth 2.0 and are unaffected.
  if (oauthError) {
    await clearGoogleSessionState();
    if (oauthError.kind === 'declined') {
      logEvent({
        level: 'info',
        surface: 'native-oauth',
        message: `oauth declined on deep link: ${oauthError.message}`,
        context: { action: 'declined' },
      });
      return abandoned('declined');
    }
    logEvent({
      level: 'warn',
      surface: 'native-oauth',
      message: `oauth error on deep link: ${oauthError.message}`,
      context: { action: 'oauth-error' },
    });
    return { kind: 'failed', error: new Error(oauthError.message) };
  }

  if (!code) {
    await clearGoogleSessionState();
    reportError({
      surface: 'native-oauth',
      severity: 'error',
      message: 'native OAuth deep link had neither code nor error',
    });
    return {
      kind: 'failed',
      error: new Error('Google sign-in returned neither a code nor an error'),
    };
  }

  // CALENDAR grant (P2): do NOT run the Drive completion or commit a Drive token.
  // Stash the code under the calendar key and navigate to returnPath; the calendar
  // resume there runs `completeCalendarRedirectAuth` (which reads the PKCE verifier
  // from THIS stash — so we leave REDIRECT_AUTH_KEY in place for it) and commits to
  // the CalendarConnection. No exchange race: only the returnPath resume redeems.
  if (stored.grant === 'calendar') {
    sessionStorage.setItem(REDIRECT_AUTH_CODE_KEY_CALENDAR, code);
    onComplete(stored.returnPath);
    // Named because this arm logs nothing of its own — the calendar resume at `returnPath` does.
    return { kind: 'completed', action: 'complete_calendar' };
  }

  // Hand the code to the shared completion (the same exchange the web flow runs).
  sessionStorage.setItem(REDIRECT_AUTH_CODE_KEY, code);
  /** The exchange's own failure, if any. `null` means the token IS committed. */
  let exchangeError: Error | null = null;
  try {
    await completeRedirectAuth();
    // Success counter — emitted so the FAILURE RATE is measurable. An event
    // that only fires on failure can't tell you how often the flow works.
    logEvent({
      level: 'info',
      surface: 'native-oauth',
      message: 'native oauth completed',
      context: { action: 'complete' },
    });
  } catch (e) {
    // ⚠️ NO RESUME-REASON STASH ANY MORE. The awaiting seam receives this error ITSELF and
    // classifies it in place, so a hint written here could only ever be read by the wrong flow
    // later (a declined Drive LOAD leaving "allow file access" for the next create screen). The
    // web boot path still stashes for its reload — that is `App.vue`'s job, not this one's.
    const isConsentDenied = e instanceof DriveConsentDeniedError;
    reportError({
      surface: 'native-oauth',
      severity: isConsentDenied ? 'warning' : 'error',
      message: 'native OAuth code exchange failed',
      error: e,
      // ⚠️ `error_code`, NOT a `consent_denied` boolean. `consent_denied` is NOT in
      // `ALLOWED_CONTEXT_KEYS`, so `redactContext` strips it before the event leaves the device —
      // the field would never have reached CloudWatch and the denial RATE would stay unmeasurable.
      // (`App.vue` has been dropping the same key silently; fixing that is a separate change.)
      context: { error_code: isConsentDenied ? 'drive-consent-denied' : 'exchange-failed' },
    });
    exchangeError = e instanceof Error ? e : new Error(String(e));
  }

  // ⚠️ OUTSIDE THE EXCHANGE'S try, AND CALLED EXACTLY ONCE. It used to sit on both the success
  // and the failure arm INSIDE that try, so a navigation sink that threw (App.vue's
  // `router.replace`) was caught by the exchange's catch — which then filed a false
  // `exchange-failed` against a token that had just been committed, called this a SECOND time,
  // threw again, and handed the awaiting seam `failed` on a live connection. The person
  // re-consented for nothing.
  //
  // Landing on `returnPath` either way matches web, which always returns there after the
  // full-page redirect; on native it resolves as a duplicate navigation.
  try {
    onComplete(stored.returnPath);
  } catch (e) {
    // A navigation failure is not an auth failure. Report it and keep the exchange's verdict.
    reportError({
      surface: 'native-oauth',
      severity: 'warning',
      message: 'navigating to the OAuth returnPath threw',
      error: e,
    });
  }

  return exchangeError ? { kind: 'failed', error: exchangeError } : { kind: 'completed' };
}

/** Test-only — remove the native auth listeners + reset install state and any armed trip. */
export function __resetNativeAuthForTesting(): void {
  nativeRefusalsLogged.clear();
  void nativeAuthListenerHandle?.remove();
  nativeAuthListenerHandle = null;
  nativeAuthListenerInstalled = false;
  // ⚠️ CLEAR THE GRACE TIMER, not just the trip. Under fake timers a pending dismissal from the
  // previous case would otherwise fire into the next one and settle ITS trip.
  if (nativeTrip?.graceTimer) clearTimeout(nativeTrip.graceTimer);
  nativeTrip = null;
  void browserFinishedHandle?.remove();
  browserFinishedHandle = null;
  if (visibilityHandler) document.removeEventListener('visibilitychange', visibilityHandler);
  visibilityHandler = null;
}
