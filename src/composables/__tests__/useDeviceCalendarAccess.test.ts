/**
 * Calendar permission and the calendar list for the Apple Calendar import (plan 2026-12-09,
 * #160): the state for every status and every rejection, the platform gate, the foreground
 * re-check that runs only while refused, the route to iOS Settings, and the diagnostics.
 *
 * The plugin object is faked; the module's real `isDeviceCalendarPlatform` and
 * `deviceCalendarErrorCode` run against a mocked `capabilities`, exactly as in the app.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { effectScope, nextTick, type EffectScope } from 'vue';
import { flushPromises } from '@vue/test-utils';
import type { DeviceCalendarInfo } from '@/services/native/deviceCalendarPlugin';
import { ALLOWED_CONTEXT_KEYS } from '@/utils/diagnosticContext';

const platform = vi.hoisted(() => ({ value: 'ios' as 'web' | 'ios' | 'android' }));
vi.mock('@/services/sync/capabilities', () => ({
  isNative: () => platform.value !== 'web',
  getPlatform: () => platform.value,
}));

const plugin = vi.hoisted(() => ({
  status: vi.fn(),
  requestAccess: vi.fn(),
  listCalendars: vi.fn(),
  openSettings: vi.fn(),
}));
vi.mock('@/services/native/deviceCalendarPlugin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/native/deviceCalendarPlugin')>()),
  DeviceCalendar: plugin,
}));

const day = vi.hoisted(() => ({ isVisible: null as null | { value: boolean } }));
vi.mock('@/composables/useToday', async () => {
  const { ref } = await import('vue');
  day.isVisible = ref(true);
  return { useToday: () => ({ isVisible: day.isVisible }) };
});

const h = vi.hoisted(() => ({ logEvent: vi.fn(), reportError: vi.fn(), showToast: vi.fn() }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: h.logEvent }));
vi.mock('@/utils/errorReporter', () => ({ reportError: h.reportError }));
vi.mock('@/composables/useToast', () => ({ showToast: h.showToast }));
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import { useDeviceCalendarAccess } from '../useDeviceCalendarAccess';

const CALENDARS: DeviceCalendarInfo[] = [
  {
    id: 'c1',
    title: 'Secret Family Calendar',
    account: 'iCloud',
    accountKind: 'caldav',
    kind: 'normal',
    colorHex: '#1BADF8',
  },
  {
    id: 'c2',
    title: 'Work',
    account: 'someone@example.test',
    accountKind: 'exchange',
    kind: 'normal',
    colorHex: null,
  },
  {
    id: 'c3',
    title: 'US Holidays',
    account: 'Other',
    accountKind: 'subscribed',
    kind: 'subscribed',
    colorHex: '#00FF00',
  },
  {
    id: 'c4',
    title: 'Birthdays',
    account: 'Other',
    accountKind: 'birthdays',
    kind: 'birthday',
    colorHex: null,
  },
];

let scope: EffectScope | null = null;
async function open() {
  scope = effectScope();
  const access = scope.run(() => useDeviceCalendarAccess())!;
  await flushPromises();
  return access;
}

const logged = (action: string) =>
  h.logEvent.mock.calls
    .map(([e]) => e as { level: string; surface: string; context: Record<string, unknown> })
    .filter((e) => e.context.action === action);

const rejection = (code: string) => Object.assign(new Error(code), { code });

describe('useDeviceCalendarAccess', () => {
  beforeEach(() => {
    platform.value = 'ios';
    day.isVisible!.value = true;
    for (const fn of [...Object.values(plugin), ...Object.values(h)]) fn.mockReset();
    plugin.status.mockResolvedValue({ status: 'notDetermined' });
    plugin.requestAccess.mockResolvedValue({ status: 'granted' });
    plugin.listCalendars.mockResolvedValue({ calendars: CALENDARS });
    plugin.openSettings.mockResolvedValue(undefined);
  });

  afterEach(() => {
    scope?.stop();
    scope = null;
  });

  describe('off the native iOS app', () => {
    it.each(['web', 'android'] as const)(
      '%s: unavailable at once, the plugin never called',
      async (p) => {
        platform.value = p;
        const access = await open();
        expect(access.state.value).toEqual({ kind: 'unavailable' });
        await access.request();
        await access.recheck();
        await access.openSettings();
        for (const fn of Object.values(plugin)) expect(fn).not.toHaveBeenCalled();
        expect(access.state.value).toEqual({ kind: 'unavailable' });
      }
    );
  });

  it('reads the status on open and never shows the prompt by itself', async () => {
    const access = await open();
    expect(access.state.value).toEqual({ kind: 'notAsked' });
    expect(plugin.status).toHaveBeenCalledTimes(1);
    expect(plugin.requestAccess).not.toHaveBeenCalled();
    expect(logged('device_access')[0]!.context.detail).toBe('none>notDetermined');
  });

  it('starts in checking while the first read is in flight', () => {
    plugin.status.mockReturnValue(new Promise(() => {}));
    scope = effectScope();
    const access = scope.run(() => useDeviceCalendarAccess())!;
    expect(access.state.value).toEqual({ kind: 'checking' });
  });

  it('request: prompts, then lists the calendars without the Birthdays calendar', async () => {
    const access = await open();
    await access.request();
    expect(plugin.requestAccess).toHaveBeenCalledTimes(1);
    expect(access.state.value).toEqual({ kind: 'granted', calendars: CALENDARS.slice(0, 3) });
    expect(logged('device_access').map((e) => e.context.detail)).toEqual([
      'none>notDetermined',
      'notDetermined>granted',
    ]);
    const [calendars] = logged('device_calendars');
    expect(calendars!.context).toMatchObject({
      count: 3,
      detail: 'normal:2|subscribed:1|accounts:3',
      kind: 'device',
    });
    expect(calendars!.surface).toBe('calendar-import');
  });

  it('lists at once when access was already granted', async () => {
    plugin.status.mockResolvedValue({ status: 'granted' });
    const access = await open();
    expect(access.state.value).toMatchObject({ kind: 'granted' });
    expect(plugin.requestAccess).not.toHaveBeenCalled();
    expect(logged('device_access')[0]!.context.detail).toBe('none>granted');
  });

  it('a device with no calendars is granted with an empty list, not an error', async () => {
    plugin.status.mockResolvedValue({ status: 'granted' });
    plugin.listCalendars.mockResolvedValue({ calendars: [CALENDARS[3]] });
    const access = await open();
    expect(access.state.value).toEqual({ kind: 'granted', calendars: [] });
    expect(logged('device_calendars')[0]!.context).toMatchObject({
      count: 0,
      detail: 'normal:0|subscribed:0|accounts:0',
    });
  });

  it.each(['denied', 'restricted', 'writeOnly'] as const)('%s is refused', async (status) => {
    plugin.status.mockResolvedValue({ status });
    const access = await open();
    expect(access.state.value).toEqual({ kind: 'refused', status });
    expect(plugin.listCalendars).not.toHaveBeenCalled();
  });

  it('a prompt the person refuses lands on refused', async () => {
    plugin.requestAccess.mockResolvedValue({ status: 'denied' });
    const access = await open();
    await access.request();
    expect(access.state.value).toEqual({ kind: 'refused', status: 'denied' });
    expect(logged('device_access').at(-1)!.context.detail).toBe('notDetermined>denied');
  });

  it('an iPhone app on a Mac is unavailable', async () => {
    plugin.status.mockResolvedValue({ status: 'unavailable' });
    const access = await open();
    expect(access.state.value).toEqual({ kind: 'unavailable' });
  });

  describe('rejections', () => {
    it('UNIMPLEMENTED (no plugin in this build) is unavailable, logged at warn, not reported', async () => {
      plugin.status.mockRejectedValue(rejection('UNIMPLEMENTED'));
      const access = await open();
      expect(access.state.value).toEqual({ kind: 'unavailable' });
      const [failed] = logged('device_access_failed');
      expect(failed!.level).toBe('warn');
      expect(failed!.context).toMatchObject({ error_code: 'UNIMPLEMENTED', kind: 'device' });
      expect(h.reportError).not.toHaveBeenCalled();
    });

    it('any other failure is an error with its code, and is reported', async () => {
      plugin.status.mockRejectedValue(rejection('read-failed'));
      const access = await open();
      expect(access.state.value).toEqual({ kind: 'error', code: 'read-failed' });
      expect(h.reportError).toHaveBeenCalledTimes(1);
      expect(h.reportError.mock.calls[0]![0]).toMatchObject({
        surface: 'calendar-import',
        severity: 'error',
        context: { action: 'device_access_failed', kind: 'device', error_code: 'read-failed' },
      });
    });

    it('a failed prompt is an error too', async () => {
      plugin.requestAccess.mockRejectedValue(rejection('boom'));
      const access = await open();
      await access.request();
      expect(access.state.value).toEqual({ kind: 'error', code: 'boom' });
    });

    it('a rejection with no code is reported as unknown', async () => {
      plugin.status.mockRejectedValue('nope');
      const access = await open();
      expect(access.state.value).toEqual({ kind: 'error', code: 'unknown' });
    });

    it('permission withdrawn between the status and the list is refused, not an error', async () => {
      plugin.status.mockResolvedValue({ status: 'granted' });
      plugin.listCalendars.mockRejectedValue(rejection('not-authorized'));
      const access = await open();
      expect(access.state.value).toEqual({ kind: 'refused', status: 'denied' });
      expect(logged('device_access').at(-1)!.context.detail).toBe('granted>denied');
      expect(h.reportError).not.toHaveBeenCalled();
    });

    it('a list reply without a calendar array is an error, never "no calendars"', async () => {
      plugin.status.mockResolvedValue({ status: 'granted' });
      plugin.listCalendars.mockResolvedValue({});
      const access = await open();
      expect(access.state.value).toEqual({ kind: 'error', code: 'malformed' });
      expect(h.reportError).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['a null entry', [null]],
      ['an entry with no string id', [{ ...CALENDARS[0], id: 7 }]],
      ['an entry of an unknown kind', [{ ...CALENDARS[0], kind: 'mystery' }]],
    ])('a list holding %s is a malformed error, never stuck checking', async (_name, calendars) => {
      plugin.status.mockResolvedValue({ status: 'granted' });
      plugin.listCalendars.mockResolvedValue({ calendars });
      const access = await open();
      expect(access.state.value).toEqual({ kind: 'error', code: 'malformed' });
      expect(h.reportError).toHaveBeenCalledTimes(1);
      expect(h.reportError.mock.calls[0]![0]).toMatchObject({
        context: { action: 'device_access_failed', kind: 'device', error_code: 'malformed' },
      });
    });

    it('a status this build does not know is an error', async () => {
      plugin.status.mockResolvedValue({ status: 'fullAccess' });
      const access = await open();
      expect(access.state.value).toEqual({ kind: 'error', code: 'unknown-status' });
    });

    it('Try Again (recheck) reads the status afresh', async () => {
      plugin.status.mockRejectedValueOnce(rejection('read-failed'));
      const access = await open();
      expect(access.state.value.kind).toBe('error');
      await access.recheck();
      expect(access.state.value).toEqual({ kind: 'notAsked' });
    });
  });

  describe('back in the foreground', () => {
    async function wake(): Promise<void> {
      day.isVisible!.value = false;
      await nextTick();
      day.isVisible!.value = true;
      await nextTick();
      await flushPromises();
    }

    it('re-reads the status while refused, and lands on the list once allowed', async () => {
      plugin.status.mockResolvedValueOnce({ status: 'denied' });
      const access = await open();
      expect(access.state.value.kind).toBe('refused');
      plugin.status.mockResolvedValue({ status: 'granted' });
      await wake();
      expect(plugin.status).toHaveBeenCalledTimes(2);
      expect(access.state.value).toMatchObject({ kind: 'granted' });
    });

    it.each([
      ['granted', { status: 'granted' }],
      ['notAsked', { status: 'notDetermined' }],
    ])('does nothing while %s', async (_label, reply) => {
      plugin.status.mockResolvedValue(reply);
      await open();
      await wake();
      expect(plugin.status).toHaveBeenCalledTimes(1);
      expect(plugin.listCalendars.mock.calls.length).toBeLessThanOrEqual(1);
    });

    it('does nothing while checking (the system prompt may be up)', async () => {
      const access = await open();
      plugin.requestAccess.mockReturnValue(new Promise(() => {}));
      void access.request();
      await flushPromises();
      expect(access.state.value).toEqual({ kind: 'checking' });
      await wake();
      expect(plugin.status).toHaveBeenCalledTimes(1);
    });
  });

  it('a slow answer never overwrites a newer one', async () => {
    let resolveFirst!: (v: { status: string }) => void;
    plugin.status.mockReturnValueOnce(new Promise((r) => (resolveFirst = r)));
    plugin.status.mockResolvedValueOnce({ status: 'denied' });
    scope = effectScope();
    const access = scope.run(() => useDeviceCalendarAccess())!;
    await access.recheck();
    expect(access.state.value).toEqual({ kind: 'refused', status: 'denied' });
    resolveFirst({ status: 'granted' });
    await flushPromises();
    expect(access.state.value).toEqual({ kind: 'refused', status: 'denied' });
    expect(plugin.listCalendars).not.toHaveBeenCalled();
  });

  describe('openSettings', () => {
    it('opens iOS Settings and logs it', async () => {
      plugin.status.mockResolvedValue({ status: 'denied' });
      const access = await open();
      await access.openSettings();
      expect(plugin.openSettings).toHaveBeenCalledTimes(1);
      expect(logged('device_settings_opened')).toHaveLength(1);
      expect(h.showToast).not.toHaveBeenCalled();
    });

    it('on failure: a toast with the manual path, logged at warn', async () => {
      plugin.status.mockResolvedValue({ status: 'denied' });
      plugin.openSettings.mockRejectedValue(rejection('settings-failed'));
      const access = await open();
      await access.openSettings();
      expect(h.showToast).toHaveBeenCalledWith(
        'warning',
        'calendarDevice.settingsFailed.title',
        'calendarDevice.settingsFailed.message'
      );
      const [failed] = logged('device_settings_failed');
      expect(failed!.level).toBe('warn');
      expect(failed!.context.error_code).toBe('settings-failed');
      expect(h.reportError).not.toHaveBeenCalled();
    });
  });

  it('logs only allowlisted keys, and never a calendar title or account', async () => {
    plugin.listCalendars.mockRejectedValueOnce(rejection('read-failed'));
    const access = await open();
    await access.request(); // list fails: error
    await access.request(); // list succeeds
    await access.openSettings();
    const events = [
      ...h.logEvent.mock.calls.map(([e]) => e as { context: Record<string, unknown> }),
      ...h.reportError.mock.calls.map(([e]) => e as { context: Record<string, unknown> }),
    ];
    expect(events.length).toBeGreaterThan(3);
    for (const e of events) {
      for (const k of Object.keys(e.context)) expect(ALLOWED_CONTEXT_KEYS.has(k)).toBe(true);
      const text = JSON.stringify(e);
      expect(text).not.toContain('Secret Family Calendar');
      expect(text).not.toContain('@example.test');
      expect(text).not.toContain('iCloud');
    }
  });
});
