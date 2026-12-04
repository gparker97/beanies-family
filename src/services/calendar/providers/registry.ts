// The calendar provider registry (#157): the ONE place provider modules are registered,
// and the one place a record's `provider` is resolved to its module. Runtime only; the
// contract lives in `types.ts`.
//
// Modules are imported STATICALLY, never with `import()`: a consent popup must open
// inside the tap's user activation, and `providerFor(id).auth` must add no await.
//
// A record whose `provider` this build does not register (written by a NEWER build) is
// invisible to this build: the stores read records through `supportedCalendarRecords` /
// `isSupportedCalendarProvider`, so such a record is never pushed, read, listed or cleaned
// up, and `providerFor` is reached for it only through a programming error.

import { logEvent } from '@/services/telemetry';
import { reportError } from '@/utils/errorReporter';
import type { CalendarConnection, CalendarProvider } from '@/types/models';
import type { CalendarClient } from '../CalendarClient';
import type {
  CalendarConnectResult,
  CalendarCredentialAuth,
  CalendarGrantKind,
  CalendarProviderModule,
  CalendarRecordKind,
  OwnEventIds,
} from './types';
import { googleCalendarProvider } from './google';

const SURFACE = 'calendar-provider';

/** The providers this build ships, in registration order. Their ids equal the
 *  `CALENDAR_PROVIDERS` ids (`constants/calendarProviders.ts`); a test pins that. */
export const CALENDAR_PROVIDER_MODULES: readonly CalendarProviderModule[] = [
  googleCalendarProvider,
];

interface Entry {
  /** The module as `providerFor` hands it out: its `client()` returns the cached client. */
  module: CalendarProviderModule;
  /** The session's client, built on first use. */
  cached: CalendarClient | null;
  /** A client injected by a test, preferred over `cached`. */
  override: CalendarClient | null;
  builtIn: boolean;
}

const entries = new Map<string, Entry>();

function register(source: CalendarProviderModule, builtIn: boolean): void {
  const entry: Entry = {
    cached: null,
    override: null,
    builtIn,
    module: {
      ...source,
      client: () => {
        if (entry.override) return entry.override;
        if (!entry.cached) entry.cached = source.client();
        return entry.cached;
      },
    },
  };
  entries.set(source.id, entry);
}

for (const module of CALENDAR_PROVIDER_MODULES) register(module, true);

/** Record ids already logged as skipped this session (cleared by `resetCalendarClients`). */
const skippedLogged = new Set<string>();
/** Provider ids already reported missing this session (cleared by `resetCalendarClients`). */
const missingReported = new Set<string>();

/** A provider value fit for telemetry: a short id, never arbitrary content. */
function sanitizeProvider(value: unknown): string {
  return typeof value === 'string' && /^[a-z0-9_-]{1,32}$/.test(value) ? value : 'invalid';
}

/**
 * Report (once per id per session) and throw: a provider id reached a lookup this build
 * cannot answer. A plain `Error`, never a `CalendarApiError`, so no reconcile branch can
 * mistake it for a payload rejection or a view refusal.
 */
function programmingError(action: string, id: unknown, what: string): never {
  const detail = sanitizeProvider(id);
  const key = `${action}:${detail}`;
  if (!missingReported.has(key)) {
    missingReported.add(key);
    reportError({
      surface: SURFACE,
      severity: 'error',
      message: `Calendar provider ${what} is not available in this build`,
      context: { action, detail },
    });
  }
  throw new Error(`calendar provider ${what} is not available in this build (${detail})`);
}

/** Is this a provider this build registers? The one narrowing point to `CalendarProvider`. */
export function isSupportedCalendarProvider(value: unknown): value is CalendarProvider {
  return typeof value === 'string' && entries.has(value);
}

/**
 * The module for a provider id. For an id this build does not register, reports
 * `provider-missing` once and throws a plain `Error` (a programming error: the stores'
 * guard keeps unsupported records away from here). Callers do not catch it.
 */
export function providerFor(id: string): CalendarProviderModule {
  const entry = entries.get(id);
  if (!entry) return programmingError('provider-missing', id, 'module');
  return entry.module;
}

/** The client for the record a capability acts on (a connection, a view account, the
 *  pending credential). */
export function clientFor(record: { provider: string }): CalendarClient {
  return providerFor(record.provider).client();
}

/**
 * The consent facet of a credential-based provider. Reports and throws exactly like
 * `providerFor` when the provider is unknown or has no `auth` facet, so call sites need
 * no optional chaining.
 */
export function authFor(id: string): CalendarCredentialAuth {
  const auth = providerFor(id).auth;
  if (!auth) return programmingError('provider-auth-missing', id, 'sign-in');
  return auth;
}

/** The calendar a connection writes to: its stored destination, else its provider's
 *  default (Google: `'primary'`). */
export function destinationCalendarOf(
  connection: Pick<CalendarConnection, 'provider' | 'destinationCalendarId'>
): string {
  return connection.destinationCalendarId || providerFor(connection.provider).defaultCalendarId;
}

/**
 * The own-event-id rules of every registered provider that derives its event ids. Only
 * for sets that span every provider (`beaniesEventIds` for the clash check, view-only
 * calendars and the file import). A per-connection decision uses THAT connection's
 * provider's rule (`providerFor(provider).ownEventIds`), never a union.
 */
export function ownEventIdRules(): readonly OwnEventIds[] {
  const rules: OwnEventIds[] = [];
  for (const { module } of entries.values()) {
    if (module.ownEventIds) rules.push(module.ownEventIds);
  }
  return rules;
}

/**
 * Finish whichever provider's redirect consent is pending. A redirect resume acts on a
 * URL intent that names no provider, so this asks each provider with an `auth` facet in
 * registration order and returns the first that had a code pending, or `null`.
 */
export async function completeAnyRedirect(
  kind: CalendarGrantKind
): Promise<{ provider: CalendarProvider; result: CalendarConnectResult } | null> {
  for (const [id, { module }] of entries) {
    if (!module.auth || !isSupportedCalendarProvider(id)) continue;
    const result = await module.auth.completeRedirect(kind);
    if (result) return { provider: id, result };
  }
  return null;
}

/** A record the unknown-provider guard filters. */
interface ProviderRecord {
  id: string;
  provider: unknown;
}

/**
 * The records this build can act on (Requirement 6 of the #157 plan). A record whose
 * provider is not registered is dropped and logged ONCE per record id per session
 * (`unsupported-provider-skipped`, the sanitized provider in `detail`).
 *
 * Viewed calendars carry no provider: pass `accountOf`. A viewed calendar is dropped only
 * when its account EXISTS with an unsupported provider; one whose account record is
 * missing is kept, so it still shows as needing a reconnect, as before.
 */
export function supportedCalendarRecords<T extends ProviderRecord>(
  records: readonly T[],
  kind: 'connection' | 'view-account'
): T[];
export function supportedCalendarRecords<T extends { id: string }>(
  records: readonly T[],
  kind: 'viewed-calendar',
  accountOf: (record: T) => { provider: unknown } | undefined
): T[];
export function supportedCalendarRecords<T extends { id: string }>(
  records: readonly T[],
  kind: CalendarRecordKind,
  accountOf?: (record: T) => { provider: unknown } | undefined
): T[] {
  return records.filter((record) => {
    let provider: unknown;
    if (accountOf) {
      const account = accountOf(record);
      if (!account) return true;
      provider = account.provider;
    } else {
      provider = (record as unknown as ProviderRecord).provider;
    }
    if (isSupportedCalendarProvider(provider)) return true;
    const key = `${kind}:${record.id}`;
    if (!skippedLogged.has(key)) {
      skippedLogged.add(key);
      logEvent({
        surface: SURFACE,
        level: 'info',
        message: 'Skipped a calendar record from a newer build',
        context: {
          action: 'unsupported-provider-skipped',
          kind,
          detail: sanitizeProvider(provider),
        },
      });
    }
    return false;
  });
}

/**
 * Drop every provider's session client (and its token cache), any test-injected client,
 * and the guard's once-per-session memory. Called once, from `resetStores`, on sign-out
 * and family switch, so a new session mints fresh clients.
 */
export function resetCalendarClients(): void {
  for (const entry of entries.values()) {
    entry.cached = null;
    entry.override = null;
  }
  skippedLogged.clear();
  missingReported.clear();
}

// ── Test seams ──────────────────────────────────────────────────────────────

/** Test seam: inject a client for a provider (default Google); `null` clears it. */
export function setCalendarClientForTesting(
  client: CalendarClient | null,
  provider = 'google'
): void {
  const entry = entries.get(provider);
  if (!entry) throw new Error(`setCalendarClientForTesting: no provider "${provider}"`);
  entry.override = client;
  if (!client) entry.cached = null;
}

/** Test seam: register a provider module (e.g. the Apple-shaped fake, `'test-device'`). */
export function registerCalendarProviderForTesting(module: CalendarProviderModule): void {
  if (entries.get(module.id)?.builtIn) {
    throw new Error(`registerCalendarProviderForTesting: "${module.id}" is a built-in provider`);
  }
  register(module, false);
}

/** Test seam: remove a provider registered with `registerCalendarProviderForTesting`. */
export function unregisterCalendarProviderForTesting(id: string): void {
  const entry = entries.get(id);
  if (!entry) return;
  if (entry.builtIn) {
    throw new Error(`unregisterCalendarProviderForTesting: "${id}" is a built-in provider`);
  }
  entries.delete(id);
}
