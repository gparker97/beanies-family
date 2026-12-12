/**
 * Removing a passkey from Settings: the family-wide revocation (the store writer that lands the
 * slot-wide tombstone in the envelope and the document, R5.21) runs on every confirmed removal,
 * before and regardless of this device's own cleanup.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import PasskeySettings from '../PasskeySettings.vue';

const h = vi.hoisted(() => ({
  order: [] as string[],
  removePasskey: vi.fn(),
  removeSecrets: vi.fn(),
  reportError: vi.fn(),
  confirm: vi.fn(async () => true),
}));

vi.mock('@/services/auth/passkeyService', () => ({
  canEnrollBiometric: vi.fn(async () => false),
  listRegisteredPasskeys: vi.fn(async () => []),
  removePasskey: h.removePasskey,
  renamePasskey: vi.fn(),
}));
vi.mock('@/services/sync/capabilities', () => ({ isNative: () => false }));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({ currentUser: { memberId: 'm-1' } }),
}));
vi.mock('@/stores/syncStore', () => ({
  useSyncStore: () => ({ removePasskeySecretsForCredential: h.removeSecrets }),
}));
vi.mock('@/composables/useConfirm', () => ({ confirm: h.confirm }));
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('@/utils/errorReporter', () => ({ reportError: h.reportError }));

async function removeCred() {
  const w = mount(PasskeySettings, { global: { stubs: { BaseCard: true, BaseButton: true } } });
  await flushPromises();
  const setup = (w.vm.$ as unknown as { setupState: Record<string, unknown> }).setupState;
  await (setup.handleRemove as (id: string) => Promise<void>)('cred-1');
  return setup;
}

describe('PasskeySettings: removing a passkey', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.order.length = 0;
    h.confirm.mockResolvedValue(true);
    h.removeSecrets.mockImplementation(() => h.order.push('revoke'));
    h.removePasskey.mockImplementation(async () => {
      h.order.push('device');
    });
  });

  it('revokes through the store writer, then cleans up this device', async () => {
    await removeCred();
    expect(h.removeSecrets).toHaveBeenCalledWith('cred-1');
    expect(h.order).toEqual(['revoke', 'device']);
  });

  it('a device cleanup that throws still leaves the revocation written, and is reported', async () => {
    h.removePasskey.mockRejectedValue(new Error('keystore unavailable'));
    const setup = await removeCred();

    expect(h.removeSecrets).toHaveBeenCalledWith('cred-1');
    expect(h.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'passkey-settings',
        severity: 'warning',
        context: { action: 'remove_passkey_failed' },
      })
    );
    expect(setup.statusMessage).toEqual({ text: 'error.generic', type: 'error' });
  });

  it('a cancelled confirm changes nothing', async () => {
    h.confirm.mockResolvedValue(false);
    await removeCred();
    expect(h.removeSecrets).not.toHaveBeenCalled();
    expect(h.removePasskey).not.toHaveBeenCalled();
  });
});
