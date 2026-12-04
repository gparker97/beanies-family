/**
 * The consent popup opens inside the tap's user activation (#157).
 *
 * A browser only lets a popup open synchronously within a user gesture: any `await`
 * before `connectGoogleCalendar` hands control back to the event loop, the activation
 * is spent, and the popup is blocked. So each tap-driven entry point is called WITHOUT
 * awaiting and the popup mock must ALREADY have been called when the call returns.
 *
 * The sync store's `reconnect` is deliberately not here: it reads its connection from
 * the repository (an `await`) before the consent, and did so before the provider layer
 * too (39287dd6), so it has never been tested this way.
 *
 * On a redirect surface the page navigates away inside `startCalendarRedirectAuth`, so
 * the `redirecting` consent-outcome log must be emitted BEFORE it, or it is lost.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { installInlineBackend } from '@/services/automerge/worker/__tests__/inlineHarness';
import { createCalendarViewAccount } from '@/services/automerge/repositories/calendarViewRepository';
import { makeCalendarClientStub } from '@/services/calendar/__tests__/fakeCalendarClient';
import {
  resetCalendarClients,
  setCalendarClientForTesting,
} from '@/services/calendar/providers/registry';

const h = vi.hoisted(() => ({
  redirect: { value: false },
  logEvent: vi.fn(),
  connectGoogleCalendar: vi.fn(async () => ({
    status: 'failed' as const,
    code: 'cancelled' as const,
    message: '',
  })),
  startCalendarRedirectAuth: vi.fn(async () => {}),
}));

vi.mock('@/services/telemetry', () => ({ logEvent: h.logEvent }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/composables/useToast', () => ({ showToast: vi.fn() }));
vi.mock('@/services/google/googleRevoke', () => ({
  revokeGrant: vi.fn(async () => ({ ok: true, reason: 'revoked' })),
  logTokenLifecycle: vi.fn(),
}));
vi.mock('@/services/google/googleAuth', () => ({
  shouldUseRedirectAuth: () => h.redirect.value,
  getGoogleAccountEmail: () => 'mum@example.com',
}));
vi.mock('@/services/calendar/providers/google/calendarAuth', () => ({
  connectGoogleCalendar: h.connectGoogleCalendar,
  startCalendarRedirectAuth: h.startCalendarRedirectAuth,
  completeCalendarRedirectAuth: vi.fn(async () => null),
}));

import { useCalendarSyncStore } from '../calendarSyncStore';
import { useCalendarViewStore } from '../calendarViewStore';

async function seedViewAccount(): Promise<string> {
  const account = await createCalendarViewAccount({
    provider: 'google',
    accountEmail: 'viewer@example.com',
    refreshToken: 'view-rt',
    grantedScopes: [],
  });
  return account.id;
}

/** The call order of the `redirecting` consent-outcome log. */
function redirectingLogOrder(): number {
  const index = h.logEvent.mock.calls.findIndex(([e]) => {
    const ctx = (e as { context?: { action?: string; detail?: string } }).context;
    return ctx?.action === 'consent-outcome' && ctx.detail === 'redirecting';
  });
  expect(index).toBeGreaterThanOrEqual(0);
  return h.logEvent.mock.invocationCallOrder[index]!;
}

beforeEach(async () => {
  setActivePinia(createPinia());
  await installInlineBackend();
  resetCalendarClients();
  localStorage.setItem('beanies:flag:googleCalendarSync', 'true');
  localStorage.setItem('beanies:flag:viewOnlyCalendars', 'true');
  vi.clearAllMocks();
  h.redirect.value = false;
  setCalendarClientForTesting(makeCalendarClientStub({}));
});

afterEach(() => {
  const view = useCalendarViewStore();
  view.stop();
  view.$dispose();
  useCalendarSyncStore().stop();
  setCalendarClientForTesting(null);
  resetCalendarClients();
  localStorage.clear();
});

describe('consent popup opens synchronously inside the tap', () => {
  it('beginConnect', async () => {
    const pending = useCalendarSyncStore().beginConnect('google');
    expect(h.connectGoogleCalendar).toHaveBeenCalledTimes(1);
    await pending;
  });

  it('beginViewConnect', async () => {
    const pending = useCalendarViewStore().beginViewConnect('google', 'viewer@example.com');
    expect(h.connectGoogleCalendar).toHaveBeenCalledTimes(1);
    await pending;
  });

  it('reconnectViewAccount', async () => {
    const accountId = await seedViewAccount();
    const view = useCalendarViewStore();
    expect(view.accounts.map((a) => a.id)).toEqual([accountId]);
    const pending = view.reconnectViewAccount(accountId);
    expect(h.connectGoogleCalendar).toHaveBeenCalledTimes(1);
    await pending;
  });
});

describe('redirect surface: the redirecting log precedes the hand-off', () => {
  beforeEach(() => {
    h.redirect.value = true;
  });

  it('beginConnect', async () => {
    const pending = useCalendarSyncStore().beginConnect('google');
    expect(h.startCalendarRedirectAuth).toHaveBeenCalledTimes(1);
    expect(redirectingLogOrder()).toBeLessThan(
      h.startCalendarRedirectAuth.mock.invocationCallOrder[0]!
    );
    expect(h.connectGoogleCalendar).not.toHaveBeenCalled();
    await pending;
  });

  it('beginViewConnect', async () => {
    const pending = useCalendarViewStore().beginViewConnect('google', 'viewer@example.com');
    expect(h.startCalendarRedirectAuth).toHaveBeenCalledTimes(1);
    expect(redirectingLogOrder()).toBeLessThan(
      h.startCalendarRedirectAuth.mock.invocationCallOrder[0]!
    );
    expect(h.connectGoogleCalendar).not.toHaveBeenCalled();
    await pending;
  });
});
