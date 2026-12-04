// The calendar provider registry (#157): the module list, the unknown-provider guard and
// its once-per-session telemetry, the programming-error lookups, and the test seams.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { logEventMock, reportErrorMock } = vi.hoisted(() => ({
  logEventMock: vi.fn(),
  reportErrorMock: vi.fn(),
}));
vi.mock('@/services/telemetry', () => ({ logEvent: logEventMock }));
vi.mock('@/utils/errorReporter', () => ({ reportError: reportErrorMock }));

import { CALENDAR_PROVIDERS } from '@/constants/calendarProviders';
import { makeCalendarClientStub } from '@/services/calendar/__tests__/fakeCalendarClient';
import type { CalendarProviderModule } from '../types';
import {
  CALENDAR_PROVIDER_MODULES,
  authFor,
  clientFor,
  destinationCalendarOf,
  isSupportedCalendarProvider,
  ownEventIdRules,
  providerFor,
  registerCalendarProviderForTesting,
  resetCalendarClients,
  setCalendarClientForTesting,
  supportedCalendarRecords,
  unregisterCalendarProviderForTesting,
} from '../registry';
import { googleCalendarProvider } from '../google';

/** A credential-less test module (no `auth`, no derived ids), like a device provider. */
function deviceModule(id = 'test-device'): CalendarProviderModule {
  return {
    id,
    client: () => makeCalendarClientStub(),
    defaultCalendarId: 'device-default',
    releaseCredential: async () => {},
    canListCalendars: () => true,
  };
}

beforeEach(() => {
  resetCalendarClients();
  logEventMock.mockClear();
  reportErrorMock.mockClear();
});

afterEach(() => {
  unregisterCalendarProviderForTesting('test-device');
  resetCalendarClients();
});

describe('the module list', () => {
  it('registers exactly the providers the chooser offers, in the same order', () => {
    expect(CALENDAR_PROVIDER_MODULES.map((m) => m.id)).toEqual(CALENDAR_PROVIDERS.map((p) => p.id));
  });

  it('every registered id is supported, and nothing else is', () => {
    for (const { id } of CALENDAR_PROVIDER_MODULES)
      expect(isSupportedCalendarProvider(id)).toBe(true);
    expect(isSupportedCalendarProvider('outlook')).toBe(false);
    expect(isSupportedCalendarProvider(undefined)).toBe(false);
    expect(isSupportedCalendarProvider(42)).toBe(false);
  });
});

describe('providerFor / authFor: a programming error, reported once', () => {
  it('returns the module for a registered id', () => {
    expect(providerFor('google').id).toBe('google');
    expect(providerFor('google').auth).toBe(googleCalendarProvider.auth);
    expect(authFor('google')).toBe(googleCalendarProvider.auth);
  });

  it('throws a plain Error for an unknown id, and reports it once per session', () => {
    expect(() => providerFor('outlook')).toThrow(Error);
    expect(() => providerFor('outlook')).toThrow(/not available in this build \(outlook\)/);
    expect(reportErrorMock).toHaveBeenCalledTimes(1);
    expect(reportErrorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'calendar-provider',
        severity: 'error',
        context: { action: 'provider-missing', detail: 'outlook' },
      })
    );
    // The error is never a CalendarApiError, so no reconcile branch can classify it.
    try {
      providerFor('outlook');
    } catch (err) {
      expect((err as Error).constructor).toBe(Error);
    }

    resetCalendarClients();
    expect(() => providerFor('outlook')).toThrow();
    expect(reportErrorMock).toHaveBeenCalledTimes(2);
  });

  it('never ships an arbitrary value in telemetry', () => {
    expect(() => providerFor('Not A Provider <script>')).toThrow(/\(invalid\)/);
    expect(reportErrorMock.mock.calls[0]![0].context).toEqual({
      action: 'provider-missing',
      detail: 'invalid',
    });
  });

  it('authFor throws for a provider with no consent facet, reported as provider-auth-missing', () => {
    registerCalendarProviderForTesting(deviceModule());
    expect(() => authFor('test-device')).toThrow(Error);
    expect(() => authFor('test-device')).toThrow();
    expect(reportErrorMock).toHaveBeenCalledTimes(1);
    expect(reportErrorMock.mock.calls[0]![0].context).toEqual({
      action: 'provider-auth-missing',
      detail: 'test-device',
    });
  });
});

describe('supportedCalendarRecords: the unknown-provider guard', () => {
  const connections = [
    { id: 'c-google', provider: 'google' },
    { id: 'c-new', provider: 'outlook' },
    { id: 'c-bad', provider: { evil: true } },
  ];

  it('keeps supported records and drops the rest', () => {
    expect(supportedCalendarRecords(connections, 'connection').map((c) => c.id)).toEqual([
      'c-google',
    ]);
  });

  it('logs each dropped record ONCE per session, with a sanitized provider', () => {
    supportedCalendarRecords(connections, 'connection');
    supportedCalendarRecords(connections, 'connection');
    expect(logEventMock).toHaveBeenCalledTimes(2);
    expect(logEventMock.mock.calls.map((c) => c[0].context)).toEqual([
      { action: 'unsupported-provider-skipped', kind: 'connection', detail: 'outlook' },
      { action: 'unsupported-provider-skipped', kind: 'connection', detail: 'invalid' },
    ]);
    expect(logEventMock.mock.calls[0]![0]).toMatchObject({
      surface: 'calendar-provider',
      level: 'info',
    });

    // The same id under another kind is a different record.
    supportedCalendarRecords([{ id: 'c-new', provider: 'outlook' }], 'view-account');
    expect(logEventMock).toHaveBeenCalledTimes(3);

    // A new session logs again.
    resetCalendarClients();
    supportedCalendarRecords(connections, 'connection');
    expect(logEventMock).toHaveBeenCalledTimes(5);
  });

  it('a viewed calendar is judged by its account, and kept when the account is missing', () => {
    const accounts: Record<string, { provider: unknown }> = {
      'acc-google': { provider: 'google' },
      'acc-new': { provider: 'outlook' },
    };
    const viewed = [
      { id: 'v1', accountId: 'acc-google' },
      { id: 'v2', accountId: 'acc-new' },
      { id: 'v3', accountId: 'acc-gone' },
    ];
    const kept = supportedCalendarRecords(viewed, 'viewed-calendar', (v) => accounts[v.accountId]);
    expect(kept.map((v) => v.id)).toEqual(['v1', 'v3']);
    expect(logEventMock).toHaveBeenCalledTimes(1);
    expect(logEventMock.mock.calls[0]![0].context).toEqual({
      action: 'unsupported-provider-skipped',
      kind: 'viewed-calendar',
      detail: 'outlook',
    });
  });
});

describe('clients and helpers', () => {
  it('builds one client per provider per session; reset drops it', () => {
    const first = clientFor({ provider: 'google' });
    expect(clientFor({ provider: 'google' })).toBe(first);
    resetCalendarClients();
    expect(clientFor({ provider: 'google' })).not.toBe(first);
  });

  it('setCalendarClientForTesting injects a client; null and reset both clear it', () => {
    const stub = makeCalendarClientStub();
    setCalendarClientForTesting(stub);
    expect(providerFor('google').client()).toBe(stub);
    setCalendarClientForTesting(null);
    expect(providerFor('google').client()).not.toBe(stub);
    setCalendarClientForTesting(stub);
    resetCalendarClients();
    expect(providerFor('google').client()).not.toBe(stub);
  });

  it('destinationCalendarOf: the stored destination, else the provider default', () => {
    expect(destinationCalendarOf({ provider: 'google', destinationCalendarId: 'fam' })).toBe('fam');
    // A blank stored value (never chosen) falls back to the provider's default.
    expect(destinationCalendarOf({ provider: 'google', destinationCalendarId: '' })).toBe(
      'primary'
    );
  });

  it('ownEventIdRules lists only providers that derive their ids', () => {
    registerCalendarProviderForTesting(deviceModule());
    expect(ownEventIdRules()).toEqual([googleCalendarProvider.ownEventIds]);
  });

  it('a test provider registers and unregisters; a built-in one cannot be replaced or removed', () => {
    registerCalendarProviderForTesting(deviceModule());
    expect(isSupportedCalendarProvider('test-device')).toBe(true);
    expect(
      destinationCalendarOf({ provider: 'test-device' as never, destinationCalendarId: '' })
    ).toBe('device-default');
    unregisterCalendarProviderForTesting('test-device');
    expect(isSupportedCalendarProvider('test-device')).toBe(false);

    expect(() => registerCalendarProviderForTesting(deviceModule('google'))).toThrow();
    expect(() => unregisterCalendarProviderForTesting('google')).toThrow();
  });
});
