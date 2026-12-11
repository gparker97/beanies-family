/**
 * settingsStore.setPlanTokenFor (#95 WP2): the ONE write of `settings.planToken`, bound to its
 * family. It writes only while that family is the active one on both the family context and
 * the data layer (a switch moves the data layer first), and a failed write throws so the
 * caller keeps the token.
 */
import { setActivePinia, createPinia } from 'pinia';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { reactive } from 'vue';

const h = vi.hoisted(() => ({
  saveSettings: vi.fn(async (patch: Record<string, unknown>) => ({ id: 'app_settings', ...patch })),
  dataLayerFamily: 'fam-1' as string | null,
}));
const familyContext = reactive({ activeFamilyId: 'fam-1' as string | null });

vi.mock('@/composables/useToast', () => ({
  showToast: vi.fn(),
  useToast: () => ({ toasts: [], dismissToast: vi.fn() }),
}));
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/services/indexeddb/repositories/globalSettingsRepository', () => ({
  getDefaultGlobalSettings: () => ({ id: 'global_settings', theme: 'light', language: 'en' }),
  getGlobalSettings: vi.fn(async () => ({ id: 'global_settings', theme: 'light', language: 'en' })),
  saveGlobalSettings: vi.fn(async (patch: Record<string, unknown>) => ({
    id: 'global_settings',
    ...patch,
  })),
}));
vi.mock('@/services/automerge/repositories/settingsRepository', () => ({
  getDefaultSettings: () => ({ id: 'app_settings', language: 'en', theme: 'light' }),
  getSettings: vi.fn(async () => ({ id: 'app_settings', language: 'en', theme: 'light' })),
  saveSettings: h.saveSettings,
}));
vi.mock('@/services/automerge/docService', () => ({ isDocLoaded: () => true }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/services/indexeddb/database', () => ({
  getActiveFamilyId: () => h.dataLayerFamily,
}));
vi.mock('@/stores/familyContextStore', () => ({ useFamilyContextStore: () => familyContext }));

import { useSettingsStore } from '@/stores/settingsStore';

describe('settingsStore.setPlanTokenFor', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    h.saveSettings.mockClear();
    h.dataLayerFamily = 'fam-1';
    familyContext.activeFamilyId = 'fam-1';
  });

  it('writes the token while its family is the active one', async () => {
    const store = useSettingsStore();
    await expect(store.setPlanTokenFor('fam-1', 'tok')).resolves.toBe('written');
    expect(h.saveSettings).toHaveBeenCalledWith({ planToken: 'tok' });
    expect(store.settings.planToken).toBe('tok');
  });

  it.each([
    ['another family is active', () => (familyContext.activeFamilyId = 'fam-2')],
    ['the data layer has already switched', () => (h.dataLayerFamily = 'fam-2')],
    ['no family is active', () => (familyContext.activeFamilyId = null)],
  ])('refuses, writing nothing, when %s', async (_n, arrange) => {
    arrange();
    const store = useSettingsStore();
    await expect(store.setPlanTokenFor('fam-1', 'tok')).resolves.toBe('family_not_active');
    expect(h.saveSettings).not.toHaveBeenCalled();
  });

  it('does not show the written settings as the next family’s when a switch lands during the write', async () => {
    const store = useSettingsStore();
    h.saveSettings.mockImplementationOnce(async (patch) => {
      familyContext.activeFamilyId = 'fam-2';
      return { id: 'app_settings', ...patch };
    });
    await expect(store.setPlanTokenFor('fam-1', 'tok')).resolves.toBe('written');
    expect(store.settings.planToken).toBeUndefined();
  });

  it('throws when the write fails, so the caller keeps the token', async () => {
    h.saveSettings.mockRejectedValueOnce(new Error('doc write failed'));
    const store = useSettingsStore();
    await expect(store.setPlanTokenFor('fam-1', 'tok')).rejects.toThrow('doc write failed');
  });
});
