/**
 * Settings → Family Data, when the OAuth proxy refused this build (stale-file protection R1).
 *
 * ⚠️ THE DEFECT THIS PINS (browser walk, 2026-12-12): the slab printed the proxy's raw text
 * ("Token exchange failed: HTTP 426 ...") beside a Reconnect button, and Reconnect then failed
 * with "Could not reconnect. Try again.". A reconnect ends in a code exchange the proxy refuses
 * the same way, so it can never work. The slab now says what the pod-access banner says and
 * offers the same update action.
 */
import { ref } from 'vue';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';

const { runAppUpdateActionMock } = vi.hoisted(() => ({
  runAppUpdateActionMock: vi.fn(async () => {}),
}));

vi.mock('@/utils/appUpdateAction', () => ({ runAppUpdateAction: runAppUpdateActionMock }));
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/settings', query: {}, name: 'Settings' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@/composables/useConfirm', () => ({
  alert: vi.fn(async () => {}),
  confirm: vi.fn(async () => true),
}));
vi.mock('@/composables/useReauth', () => ({
  requireReauth: vi.fn(async () => true),
  canStepUp: () => false,
}));
vi.mock('@/services/automerge/projection', () => ({ list: () => [], getSettings: () => ({}) }));
vi.mock('@/services/analytics/plausible', () => ({ track: vi.fn() }));
// The Family Data drawer is gated on `familyDataReachable`; see SettingsPage.importError.test.ts.
vi.mock('@/composables/usePermissions', () => ({
  usePermissions: () => ({ canManagePod: ref(true), isOwner: ref(true), isAdult: ref(true) }),
}));
vi.mock('@/composables/useCalendarsCardSummary', () => ({
  useCalendarsCardSummary: () => ({ description: 'calendars' }),
}));
vi.mock('@/composables/useCalendarFileImports', () => ({
  useCalendarFileImports: () => ({ imports: { value: [] } }),
}));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/services/indexeddb/database', () => ({ deleteFamilyDatabase: vi.fn(async () => {}) }));
vi.mock('@/services/sync/fileHandleStore', () => ({ getProviderConfig: vi.fn(async () => null) }));
vi.mock('@/stores/familyContextStore', () => ({
  useFamilyContextStore: () => ({ activeFamilyId: 'fam-1', deleteLocalFamily: vi.fn() }),
}));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({ signOutAndClearData: vi.fn(), currentMember: null }),
}));

import SettingsPage from '@/pages/SettingsPage.vue';
import { useSyncStore } from '@/stores/syncStore';

const SlotStub = { template: '<div><slot /></div>' };
const ButtonStub = {
  emits: ['click'],
  template: '<button type="button" @click="$emit(\'click\')"><slot /></button>',
};

const RAW_PROXY_TEXT =
  'Token exchange failed: HTTP 426 app_update_required: This version is too old';

async function mountFamilyData() {
  const wrapper = mount(SettingsPage, {
    shallow: true,
    global: {
      stubs: {
        BeanieFormModal: SlotStub,
        BaseModal: SlotStub,
        BaseButton: ButtonStub,
        transition: false,
      },
    },
  });
  await flushPromises();
  (wrapper.vm as unknown as { showFamilyData: boolean }).showFamilyData = true;
  await flushPromises();
  return wrapper;
}

describe('SettingsPage: Family Data when this build was refused as too old', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setActivePinia(createPinia());
    const sync = useSyncStore() as unknown as Record<string, unknown>;
    // A configured Google Drive family whose last save failed with the proxy's refusal.
    sync.isConfigured = true;
    sync.storageProviderType = 'google_drive';
    sync.error = RAW_PROXY_TEXT;
  });

  it('shows the translated update message and the update action, never Reconnect', async () => {
    (useSyncStore() as unknown as Record<string, unknown>).podAccessError = {
      ok: false,
      code: 'APP_TOO_OLD',
    };
    const wrapper = await mountFamilyData();
    const text = wrapper.text();

    expect(text).toContain('podAccess.error.appTooOld');
    expect(text).not.toContain(RAW_PROXY_TEXT);
    expect(text).not.toContain('settings.reconnectDrive');
    expect(text).not.toContain('settings.forceSave');

    const update = wrapper
      .findAll('button')
      .find((b) => b.text() === 'podAccess.recovery.updateApp');
    expect(update).toBeDefined();
    await update!.trigger('click');
    expect(runAppUpdateActionMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the raw error and Reconnect for any other save failure (control)', async () => {
    const wrapper = await mountFamilyData();
    const text = wrapper.text();

    expect(text).toContain(RAW_PROXY_TEXT);
    expect(text).toContain('settings.reconnectDrive');
    expect(text).not.toContain('podAccess.recovery.updateApp');
  });
});
