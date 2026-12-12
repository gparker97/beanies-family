/**
 * LoadPodView's recovery-kit redeem against stale-file protection R5.23: the kit is an envelope
 * entry keyed by its kit id, so the store is told which one opened the file, and a refusal
 * because the family's document revokes it says access was removed, never "wrong code".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import LoadPodView from '@/components/login/LoadPodView.vue';
import { useSyncStore } from '@/stores/syncStore';
import { useTranslationStore } from '@/stores/translationStore';
import { getSourceText } from '@/services/translation/uiStrings';
import type { BeanpodFileV4 } from '@/types/syncFileV4';

const h = vi.hoisted(() => ({ emitKitRedeemed: vi.fn() }));

vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));
vi.mock('@/services/telemetry/loginFlowEvents', () => ({
  emitEnvelopeCapabilitiesChanged: vi.fn(),
  emitProveMethodsResolved: vi.fn(),
  emitColdUnlockStarted: vi.fn(),
  emitKitRedeemed: h.emitKitRedeemed,
}));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/services/auth/recoveryKit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/auth/recoveryKit')>()),
  parseKitInput: (code: string) => code,
  redeemRecoveryKit: vi.fn(async () => ({
    ok: true,
    familyKey: {} as CryptoKey,
    kitId: 'kit-1',
  })),
}));

const env = {
  version: '4.0',
  familyId: 'fam-1',
  familyName: 'Beans',
  keyId: 'k',
  wrappedKeys: {},
  passkeyWrappedKeys: {},
  inviteKeys: {},
  recoveryKeys: { 'kit-1': { salt: 's', wrapped: 'w', createdAt: '2026-09-01T00:00:00.000Z' } },
  encryptedPayload: 'x',
} as BeanpodFileV4;

async function redeemWith(
  opened: Awaited<ReturnType<ReturnType<typeof useSyncStore>['openPodWithFamilyKey']>>
) {
  setActivePinia(createPinia());
  useTranslationStore().setBeanieMode(false);
  const sync = useSyncStore();
  // @ts-expect-error: test seam, the staged envelope the kit redeems against.
  sync.pendingEncryptedFile = { envelope: env, fileName: 'f.beanpod' };
  const open = vi.spyOn(sync, 'openPodWithFamilyKey').mockResolvedValue(opened);
  const w = mount(LoadPodView, {
    global: {
      stubs: {
        GoogleDriveFilePicker: true,
        ColdSignInPanel: true,
        RecoveryKitLink: true,
        NoPodEmptyState: true,
        LoginChoiceCard: true,
        BeanieSpinner: true,
        Teleport: true,
      },
    },
  });
  const setup = (w.vm.$ as unknown as { setupState: Record<string, unknown> }).setupState;
  setup.kitCodeInput = 'ABCD-EFGH';
  await (setup.handleKitRedeem as () => Promise<void>)();
  return { setup, open };
}

describe('LoadPodView: a recovery kit the document revokes (R5.23)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('names the kit that opened the file', async () => {
    const { open } = await redeemWith({ ok: false, reason: 'revoked' });
    expect(open).toHaveBeenCalledWith(expect.anything(), {
      kind: 'wrap',
      field: 'recoveryKeys',
      key: 'kit-1',
    });
  });

  it('says access was removed, not a wrong code, and reports revoked', async () => {
    const { setup } = await redeemWith({ ok: false, reason: 'revoked' });
    expect(setup.formError).toBe(getSourceText('password.credentialRevoked'));
    expect(h.emitKitRedeemed).toHaveBeenCalledWith({
      outcome: 'decrypt-failed',
      errorCode: 'revoked',
    });
  });

  it('a plain decrypt failure keeps the ordinary copy', async () => {
    const { setup } = await redeemWith({ ok: false, reason: 'decrypt' });
    expect(setup.formError).toBe(getSourceText('password.decryptionError'));
  });
});
