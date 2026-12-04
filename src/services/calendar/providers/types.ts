// The calendar provider contract (#157). TYPES ONLY: this file imports nothing from
// `registry.ts` or any provider, so a provider can depend on it without a cycle, and the
// stores can name the connect-result types without importing a provider.
//
// A provider is one module (`CalendarProviderModule`) registered in `registry.ts`. Every
// capability picks the module from the record it acts on (a connection, a view account,
// the pending credential), never a hard-wired provider.

import type { CalendarClient } from '../CalendarClient';

// ── Consent (credential-based providers) ────────────────────────────────────

/**
 * Which grant a calendar consent asks for (view-only calendars, plan 2026-11-17).
 *
 *  - `sync`: push beanies' own events to a calendar the account owns.
 *  - `view`: read events on calendars someone else owns and has shared with the account.
 *    A view grant never doubles as a sync grant, nor the reverse.
 */
export type CalendarGrantKind = 'sync' | 'view';

export type CalendarAuthErrorCode =
  | 'not_configured' // the provider's client id is missing from this build
  | 'popup_blocked' // the browser blocked the consent window
  | 'cancelled' // the person closed the window / declined
  | 'missing_scope' // granular consent dropped the permission the grant needs
  | 'no_refresh_token' // no offline access granted
  | 'exchange_failed' // token exchange / network error
  | 'account_mismatch'; // re-consented as a DIFFERENT account than the record holds

export interface CalendarConnectSuccess {
  status: 'connected';
  email: string | null;
  refreshToken: string;
  grantedScopes: string[];
}
export interface CalendarConnectFailure {
  status: 'failed';
  code: CalendarAuthErrorCode;
  message: string;
}
/**
 * The consent flow handed off to a full-page or system-browser redirect. The page is
 * navigating away (web) or the system browser is open (native); there is no synchronous
 * result, and completion resumes after the redirect (`completeRedirect`). Callers treat
 * this as "in flight": no success toast, no error toast.
 */
export interface CalendarConnectRedirecting {
  status: 'redirecting';
}
export type CalendarConnectResult =
  CalendarConnectSuccess | CalendarConnectFailure | CalendarConnectRedirecting;

/** Why a calendar credential is being released (the `token_trigger` telemetry value). */
export type CalendarRevokeTrigger = 'reconnect' | 'disconnect' | 'abandon';

/** What releasing a credential needs to know (see `CalendarProviderModule.releaseCredential`). */
export interface ReleaseCredentialInput {
  refreshToken: string | undefined;
  accountEmail: string | null | undefined;
  trigger: CalendarRevokeTrigger;
  /** The connection or view account being removed or reconnected: never counts as
   *  sharing the credential with itself. */
  exceptId?: string;
}

/**
 * The consent methods of a CREDENTIAL-based provider (Google). Reached only from the
 * connect, reconnect, hold and resume flows, through `authFor(provider)`. A device-bound
 * provider (one OS permission, no sign-in) has no auth facet.
 */
export interface CalendarCredentialAuth {
  /** Does consent on this surface hand off to a redirect (and never resolve on web)? The
   *  stores read it to log `redirecting` BEFORE calling `beginConsent`. */
  usesRedirect(): boolean;
  /** The account to pre-select for a FRESH sync connect, when one is known. */
  suggestedLoginHint(): string | undefined;
  /**
   * Run (popup) or start (redirect) a consent. Opens a popup with NO `await` before it,
   * so the tap's user activation still holds. Never catches: each caller keeps its own
   * failure path.
   */
  beginConsent(i: {
    kind: CalendarGrantKind;
    mode: 'create' | 'reconnect';
    loginHint?: string;
    returnPath: string;
  }): Promise<CalendarConnectResult>;
  /** Finish a redirect consent of this kind. `null` when no code of this provider's is
   *  pending (the common no-op). */
  completeRedirect(kind: CalendarGrantKind): Promise<CalendarConnectResult | null>;
  /** Record that a calendar credential was minted (token-lifecycle telemetry). */
  logMint(trigger: 'connect' | 'reconnect'): void;
}

// ── Own events ──────────────────────────────────────────────────────────────

/**
 * How a provider whose event ids BEANIES chooses recognises its own events without a
 * link. Providers that assign their own ids omit it; own-event recognition then rests on
 * the links.
 */
export interface OwnEventIds {
  /** The event id beanies gives an activity's event. Throws on a blank activity id. */
  derive(activityId: string): string;
  /** Is this an id `derive` produces (a beanies event whose link may be lost)? */
  isDerived(eventId: string): boolean;
}

// ── The module ──────────────────────────────────────────────────────────────

/**
 * One calendar provider. Registered statically in `registry.ts`; reached through
 * `providerFor(record.provider)` / `clientFor(record)`.
 */
export interface CalendarProviderModule {
  /** The persisted `provider` value of its records. A string, so test providers need no
   *  cast; `isSupportedCalendarProvider` is the one narrowing point to `CalendarProvider`. */
  id: string;
  /**
   * Build this provider's client. The REGISTRY calls it once per session and caches the
   * result (dropped by `resetCalendarClients()`), so every capability shares one client
   * (and one token cache) per provider. Callers reach it only through
   * `providerFor(id).client()` / `clientFor(record)`.
   */
  client(): CalendarClient;
  /**
   * The calendar a connection writes to when it stores no destination (Google:
   * `'primary'`, an alias Google resolves). A device-bound provider always stores a
   * non-empty destination. It must be an ALIAS that `listCalendars` never returns as an
   * id: the calendar chooser rewrites a stored destination equal to it to the calendar
   * flagged `primary`.
   */
  defaultCalendarId: string;
  /**
   * Give up a credential the family no longer uses (disconnect, view removal, abandoned
   * consent, the old token on reconnect). Fire-and-forget, never throws. Google: the
   * guarded whole-grant revoke. A device-bound provider: a no-op.
   */
  releaseCredential(i: ReleaseCredentialInput): void;
  /** Can this credential list the account's calendars? Google: the calendar-list scope was
   *  granted. A device-bound provider: always. */
  canListCalendars(grantedScopes: readonly string[]): boolean;
  /** Present when beanies chooses this provider's event ids. */
  ownEventIds?: OwnEventIds;
  /** Present for a credential-based provider. */
  auth?: CalendarCredentialAuth;
}

/** Which kind of record the unknown-provider guard skipped. */
export type CalendarRecordKind = 'connection' | 'view-account' | 'viewed-calendar';
