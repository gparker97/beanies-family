/**
 * DeviceCalendarChooser (plan 2026-12-09, #160): a pure view over `useDeviceCalendarAccess`.
 * The composable is a controllable stand-in (its own suite covers the plugin); these tests
 * pin what each state shows, which composable action each control calls, the default ticks,
 * and the calendars `read` hands back. The real tick list draws the rows.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { nextTick } from 'vue';
import { mount, enableAutoUnmount } from '@vue/test-utils';
import type { DeviceCalendarInfo } from '@/services/native/deviceCalendarPlugin';
import type { DeviceCalendarAccessState } from '@/composables/useDeviceCalendarAccess';
import DeviceCalendarChooser from '../DeviceCalendarChooser.vue';

const access = vi.hoisted(() => ({
  state: null as null | { value: DeviceCalendarAccessState },
  request: vi.fn(),
  recheck: vi.fn(),
  openSettings: vi.fn(),
}));
vi.mock('@/composables/useDeviceCalendarAccess', async () => {
  const { shallowRef } = await import('vue');
  access.state = shallowRef<DeviceCalendarAccessState>({ kind: 'checking' });
  return {
    useDeviceCalendarAccess: () => ({
      state: access.state,
      request: access.request,
      recheck: access.recheck,
      openSettings: access.openSettings,
    }),
  };
});
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

function cal(over: Partial<DeviceCalendarInfo> & { id: string }): DeviceCalendarInfo {
  return {
    title: over.id,
    account: 'iCloud',
    accountKind: 'caldav',
    kind: 'normal',
    colorHex: '#1BADF8',
    ...over,
  };
}

const CALENDARS: DeviceCalendarInfo[] = [
  cal({ id: 'home', title: 'Home' }),
  cal({ id: 'holidays', title: 'US Holidays', kind: 'subscribed', colorHex: null }),
  cal({ id: 'work', title: '', account: 'Exchange' }),
];

function setState(next: DeviceCalendarAccessState): void {
  access.state!.value = next;
}

enableAutoUnmount(afterEach);

function mountChooser() {
  return mount(DeviceCalendarChooser, {
    global: {
      stubs: {
        BeanieSpinner: { template: '<div data-testid="spinner" />' },
        BaseButton: {
          props: ['disabled', 'variant', 'size'],
          emits: ['click'],
          template:
            '<button class="bb" :disabled="disabled" :data-variant="variant" @click="$emit(\'click\')"><slot /></button>',
        },
      },
    },
  });
}

const testid = (id: string) => `[data-testid="device-calendar-${id}"]`;

beforeEach(() => {
  vi.clearAllMocks();
  setState({ kind: 'checking' });
});

describe('DeviceCalendarChooser', () => {
  it('checking shows the spinner and nothing to press', () => {
    const w = mountChooser();
    expect(w.find(testid('checking')).find('[data-testid="spinner"]').exists()).toBe(true);
    expect(w.findAll('button')).toHaveLength(0);
  });

  it('unavailable shows the pointer sentence with no action', () => {
    setState({ kind: 'unavailable' });
    const w = mountChooser();
    expect(w.get(testid('unavailable')).text()).toBe('calendarDevice.pointer');
    expect(w.findAll('button')).toHaveLength(0);
  });

  it('not asked: one sentence, and Continue asks for permission', async () => {
    setState({ kind: 'notAsked' });
    const w = mountChooser();
    expect(w.get(testid('explainer')).text()).toBe('calendarDevice.explainer');
    expect(access.request).not.toHaveBeenCalled();
    await w.get(testid('continue')).trigger('click');
    expect(w.get(testid('continue')).text()).toBe('action.continue');
    expect(access.request).toHaveBeenCalledTimes(1);
  });

  it('granted lists one tick list per account, ordinary calendars ticked by default', () => {
    setState({ kind: 'granted', calendars: CALENDARS });
    const w = mountChooser();
    const accounts = w.findAll(testid('account'));
    expect(accounts.map((a) => a.find('p').text())).toEqual(['iCloud', 'Exchange']);
    const ticks = w.findAll('li button');
    expect(ticks.map((b) => b.attributes('aria-label'))).toEqual([
      'Home',
      'US Holidays',
      'calendarImport.choose.untitled',
    ]);
    expect(ticks.map((b) => b.attributes('aria-pressed'))).toEqual(['true', 'false', 'true']);
    // The subscribed calendar says why it starts unticked.
    expect(accounts[0]!.findAll('li')[1]!.text()).toContain('calendarDevice.choose.subscribed');
    expect(accounts[0]!.findAll('li')[0]!.text()).not.toContain('calendarDevice.choose.subscribed');
  });

  it('Read Events hands back the ticked calendars, and is disabled with none ticked', async () => {
    setState({ kind: 'granted', calendars: CALENDARS });
    const w = mountChooser();
    const ticks = () => w.findAll('li button');
    await ticks()[1]!.trigger('click'); // tick the holidays
    await ticks()[0]!.trigger('click'); // untick home
    await w.get(testid('read')).trigger('click');
    expect(w.emitted('read')).toEqual([[[CALENDARS[1], CALENDARS[2]]]]);

    await ticks()[1]!.trigger('click');
    await ticks()[2]!.trigger('click');
    expect(w.get(testid('read')).attributes('disabled')).toBeDefined();
    await w.get(testid('read')).trigger('click');
    expect(w.emitted('read')).toHaveLength(1);
  });

  it('a re-list keeps the ticks for calendars still there and defaults only new ones', async () => {
    setState({ kind: 'granted', calendars: CALENDARS });
    const w = mountChooser();
    await w.findAll('li button')[0]!.trigger('click'); // untick Home
    expect(w.findAll('li button')[0]!.attributes('aria-pressed')).toBe('false');

    // A re-check passes through `checking`, then lists Home, the holidays and a new calendar.
    setState({ kind: 'checking' });
    await nextTick();
    const added = cal({ id: 'new-1', title: 'Soccer', account: 'iCloud' });
    setState({ kind: 'granted', calendars: [CALENDARS[0]!, CALENDARS[1]!, added] });
    await nextTick();
    const ticks = w.findAll('li button');
    expect(ticks.map((b) => b.attributes('aria-label'))).toEqual(['Home', 'US Holidays', 'Soccer']);
    // Home stays unticked (the person's choice), the holidays stay unticked, the new one is ticked.
    expect(ticks.map((b) => b.attributes('aria-pressed'))).toEqual(['false', 'false', 'true']);
  });

  it('no calendars on the device is a plain empty state', () => {
    setState({ kind: 'granted', calendars: [] });
    const w = mountChooser();
    expect(w.get(testid('none')).text()).toBe('calendarDevice.noCalendars');
    expect(w.find(testid('read')).exists()).toBe(false);
  });

  it.each([
    ['denied', 'calendarDevice.refused'],
    ['restricted', 'calendarDevice.refused'],
    ['writeOnly', 'calendarDevice.writeOnly'],
  ] as const)('refused (%s) says so plainly and offers Open Settings', async (status, key) => {
    setState({ kind: 'refused', status });
    const w = mountChooser();
    expect(w.get(testid('refused')).text()).toBe(key);
    await w.get(testid('open-settings')).trigger('click');
    expect(access.openSettings).toHaveBeenCalledTimes(1);
  });

  it('error shows the notice slab with Try again, which re-checks', async () => {
    setState({ kind: 'error', code: 'read-failed' });
    const w = mountChooser();
    const slab = w.get(testid('error'));
    expect(slab.attributes('role')).toBe('alert');
    expect(slab.text()).toContain('calendarDevice.error.status');
    expect(slab.text()).not.toContain('read-failed');
    await w.get(testid('retry')).trigger('click');
    expect(access.recheck).toHaveBeenCalledTimes(1);
  });

  it('exposes recheck for the modal to call after a refused read', () => {
    const w = mountChooser();
    (w.vm as unknown as { recheck: () => void }).recheck();
    expect(access.recheck).toHaveBeenCalledTimes(1);
  });

  it('readable text uses ink tokens, never an opacity modifier', () => {
    setState({ kind: 'notAsked' });
    const w = mountChooser();
    const classes = w.get(testid('explainer')).classes();
    expect(classes).toContain('dark:text-ink');
    expect(classes.some((c) => c.includes('opacity') || /\/\d+$/.test(c))).toBe(false);
  });
});
