/**
 * Calendar permission and the calendar list for the Apple Calendar import (plan 2026-12-09,
 * #160, Approach §6). The ONE owner of the DeviceCalendar plugin's status, request, list and
 * settings calls; the import store calls only `readEvents`, and never holds permission state.
 *
 * Used by the device chooser, which is a pure view over `state`:
 *
 *   checking ─▶ notAsked ─(request)─▶ granted{calendars} | refused{status}
 *            ─▶ granted{calendars}
 *            ─▶ refused{status}       denied, restricted or write-only (iOS 17 "Add Events
 *                                     Only", which cannot read anything)
 *            ─▶ unavailable           not the native iOS app, the plugin is missing, or an
 *                                     iPhone app running on a Mac
 *            ─▶ error{code}           any other plugin failure; never a spinner forever
 *
 * Rules (each one is a decision recorded in the plan):
 * - Off the native iOS app the plugin is NEVER called: `unavailable` at once.
 * - The permission prompt is shown only by `request()`, which the chooser calls after the
 *   person taps Continue on the explainer. Never on open.
 * - The status is read every time the import opens (this composable is created with the
 *   chooser), and again when the app returns to the foreground, but ONLY while `refused`:
 *   in `granted` a re-list on its own would be noise (the chooser asks for one only when a
 *   read finds its calendars gone, and keeps the person's ticks across it), and in `checking` it could race
 *   the system prompt. iOS restarts the app when the permission changes in Settings, so a
 *   reopen lands on a fresh read. No `App.addListener`: `useToday().isVisible` is the app's
 *   one wake signal.
 * - The Birthdays calendar is filtered out here and never reaches the chooser.
 *
 * Diagnostics (surface `calendar-import`, `kind: 'device'`, counts and fixed codes only;
 * never a calendar title or account name): `device_access` (`detail` = `<before>><after>`
 * status), `device_calendars` (`count`, `detail` = `normal:N|subscribed:N|accounts:N`),
 * `device_access_failed` (reportError, or warn for `UNIMPLEMENTED`), `device_settings_opened`,
 * `device_settings_failed`.
 */
import { shallowRef, watch, type Ref } from 'vue';
import { useToday } from '@/composables/useToday';
import { useTranslation } from '@/composables/useTranslation';
import { showToast } from '@/composables/useToast';
import {
  DeviceCalendar,
  deviceCalendarErrorCode,
  isDeviceCalendarPlatform,
  type DeviceCalendarInfo,
  type DeviceCalendarStatus,
} from '@/services/native/deviceCalendarPlugin';
import { logEvent } from '@/services/telemetry/logEvent';
import { reportError } from '@/utils/errorReporter';

const SURFACE = 'calendar-import';
const KIND = 'device';

/** Capacitor's rejection code when a plugin has no implementation on this platform. */
const UNIMPLEMENTED = 'UNIMPLEMENTED';

/** The statuses that mean "beanies cannot read the calendars, and Settings can change that". */
export type DeviceCalendarRefusal = Extract<
  DeviceCalendarStatus,
  'denied' | 'restricted' | 'writeOnly'
>;

export type DeviceCalendarAccessState =
  | { kind: 'checking' }
  | { kind: 'notAsked' }
  | { kind: 'granted'; calendars: DeviceCalendarInfo[] }
  | { kind: 'refused'; status: DeviceCalendarRefusal }
  | { kind: 'unavailable' }
  | { kind: 'error'; code: string };

export interface DeviceCalendarAccess {
  state: Readonly<Ref<DeviceCalendarAccessState>>;
  /** Show the system prompt (only from `notAsked`, after the explainer's Continue). */
  request: () => Promise<void>;
  /** Read the status (and, when granted, the calendars) again: the chooser's Try Again, and
   *  after the store reports `not-authorized` or `stale` mid-read. */
  recheck: () => Promise<void>;
  /** Open this app's page in iOS Settings; on failure a toast gives the manual path. */
  openSettings: () => Promise<void>;
}

const REFUSALS: readonly string[] = ['denied', 'restricted', 'writeOnly'];

/** The fields the chooser reads. Anything else in an entry is taken as sent. */
function isCalendarInfo(value: unknown): value is DeviceCalendarInfo {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    typeof c.title === 'string' &&
    typeof c.account === 'string' &&
    (c.kind === 'normal' || c.kind === 'subscribed' || c.kind === 'birthday')
  );
}

export function useDeviceCalendarAccess(): DeviceCalendarAccess {
  const { t } = useTranslation();
  const supported = isDeviceCalendarPlatform();
  const state = shallowRef<DeviceCalendarAccessState>(
    supported ? { kind: 'checking' } : { kind: 'unavailable' }
  );
  /** The last status the plugin reported: the `<before>` half of `device_access`. `none` until
   *  the first read of this open. */
  let lastStatus = 'none';
  /** Bumped by every run, so a slow answer can never overwrite a newer one. */
  let generation = 0;

  function log(level: 'info' | 'warn', action: string, context: Record<string, unknown> = {}) {
    logEvent({
      level,
      surface: SURFACE,
      message: action,
      context: { action, kind: KIND, ...context },
    });
  }

  /** Record a status change (`device_access`) and remember it as the next `<before>`. */
  function access(status: string): void {
    log('info', 'device_access', { detail: `${lastStatus}>${status}` });
    lastStatus = status;
  }

  /** Classify a plugin rejection. `step` names the call (status, request, list). */
  function fail(error: unknown, step: string): void {
    const code = deviceCalendarErrorCode(error);
    if (code === UNIMPLEMENTED) {
      // The plugin is not in this build (a native build older than the plugin). Nothing the
      // person can act on: the chooser shows the same sentence as on the web.
      log('warn', 'device_access_failed', { error_code: code, detail: step });
      state.value = { kind: 'unavailable' };
    } else if (code === 'unavailable') {
      // An iPhone app running on a Mac.
      access('unavailable');
      state.value = { kind: 'unavailable' };
    } else if (code === 'not-authorized') {
      // Permission withdrawn between the status read and the list: say so, never "error".
      access('denied');
      state.value = { kind: 'refused', status: 'denied' };
    } else {
      reportError({
        surface: SURFACE,
        severity: 'error',
        message: `calendar device import: ${step} failed (${code})`,
        error,
        context: { action: 'device_access_failed', kind: KIND, error_code: code, detail: step },
      });
      state.value = { kind: 'error', code };
    }
  }

  async function list(mine: number): Promise<void> {
    let result: Awaited<ReturnType<typeof DeviceCalendar.listCalendars>>;
    try {
      result = await DeviceCalendar.listCalendars();
    } catch (error) {
      if (mine === generation) fail(error, 'list');
      return;
    }
    if (mine !== generation) return;
    // `registerPlugin` is an unchecked cast: a reply without a list is a plugin/JS mismatch,
    // shown as an error with a way forward rather than as "no calendars".
    const listed: unknown = result?.calendars;
    if (!Array.isArray(listed) || !listed.every(isCalendarInfo)) {
      fail({ code: 'malformed' }, 'list');
      return;
    }
    // An entry without an id could be ticked but never read.
    const offered = listed.filter((c) => c.kind !== 'birthday' && c.id !== '');
    const normal = offered.filter((c) => c.kind === 'normal').length;
    const accounts = new Set(offered.map((c) => c.account)).size;
    log('info', 'device_calendars', {
      count: offered.length,
      detail: `normal:${normal}|subscribed:${offered.length - normal}|accounts:${accounts}`,
    });
    state.value = { kind: 'granted', calendars: offered };
  }

  /** One status read (or, with `prompt`, the system prompt), settled into `state`. */
  async function run(prompt: boolean): Promise<void> {
    if (!supported) {
      state.value = { kind: 'unavailable' };
      return;
    }
    const mine = ++generation;
    state.value = { kind: 'checking' };
    let status: DeviceCalendarStatus;
    try {
      ({ status } = prompt ? await DeviceCalendar.requestAccess() : await DeviceCalendar.status());
    } catch (error) {
      if (mine === generation) fail(error, prompt ? 'request' : 'status');
      return;
    }
    if (mine !== generation) return;
    if (status === 'granted') {
      access(status);
      await list(mine);
    } else if (status === 'notDetermined') {
      access(status);
      state.value = { kind: 'notAsked' };
    } else if (REFUSALS.includes(status)) {
      access(status);
      state.value = { kind: 'refused', status: status as DeviceCalendarRefusal };
    } else if (status === 'unavailable') {
      access(status);
      state.value = { kind: 'unavailable' };
    } else {
      // A status this build does not know: a plugin/JS mismatch, never guessed at.
      fail({ code: 'unknown-status' }, prompt ? 'request' : 'status');
    }
  }

  const recheck = (): Promise<void> => run(false);
  const request = (): Promise<void> => run(true);

  async function openSettings(): Promise<void> {
    if (!supported) return;
    try {
      await DeviceCalendar.openSettings();
      log('info', 'device_settings_opened');
    } catch (error) {
      log('warn', 'device_settings_failed', { error_code: deviceCalendarErrorCode(error) });
      showToast(
        'warning',
        t('calendarDevice.settingsFailed.title'),
        t('calendarDevice.settingsFailed.message')
      );
    }
  }

  // Back from iOS Settings without a restart (the person looked but changed nothing, or iOS
  // kept the app alive): read the status again, but only from the refused screen.
  watch(useToday().isVisible, (visible) => {
    if (visible && state.value.kind === 'refused') void recheck();
  });

  void recheck();

  return { state, request, recheck, openSettings };
}
