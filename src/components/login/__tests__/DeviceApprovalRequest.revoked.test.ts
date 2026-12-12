/**
 * Device approval, requester side, against stale-file protection R5.23: the approval is an
 * envelope entry keyed by its approver, so the store is told exactly which one opened the file,
 * and a refusal because the family's document revokes it is said as such, not as "that didn't
 * work".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import DeviceApprovalRequest from '../DeviceApprovalRequest.vue';

const h = vi.hoisted(() => ({
  tick: null as null | (() => Promise<void>),
  openPodWithFamilyKey: vi.fn(),
  emitOutcome: vi.fn(),
}));

const FUTURE = '2099-01-01T00:00:00.000Z';

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('@/composables/usePollWhileVisible', () => ({
  usePollWhileVisible: (fn: () => Promise<void>) => {
    h.tick = fn;
    return { stop: vi.fn() };
  },
}));
vi.mock('@/utils/qrCode', () => ({ renderQr: vi.fn(async () => ({ dataUrl: 'data:qr' })) }));
vi.mock('@/services/crypto/deviceApproval', () => ({
  createApprovalRequest: vi.fn(async () => ({ publicKeyB64: 'pub', fingerprint: '12-34' })),
  unwrapApproval: vi.fn(async () => ({}) as CryptoKey),
  APPROVAL_EXPIRY_MS: 180_000,
}));
vi.mock('@/services/sync/syncService', () => ({
  remoteChanged: vi.fn(async () => ({ modifiedTime: null })),
}));
vi.mock('@/services/telemetry/loginFlowEvents', () => ({
  emitDeviceApprovalRequested: vi.fn(),
  emitDeviceApprovalOutcome: h.emitOutcome,
}));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/stores/syncStore', () => ({
  useSyncStore: () => ({
    familyKey: null,
    loadFromFile: vi.fn(async () => ({ success: false })),
    pendingEncryptedFile: {
      envelope: {
        deviceApprovalKeys: {
          'approver-1': {
            salt: 's',
            wrapped: 'w',
            approverPublicKey: 'p',
            publicKeyHash: 'h',
            createdAt: '2026-09-01T00:00:00.000Z',
            expiresAt: FUTURE,
          },
        },
      },
    },
    openPodWithFamilyKey: h.openPodWithFamilyKey,
  }),
}));

async function mountAndPoll() {
  const onApproved = vi.fn();
  const wrapper = mount(DeviceApprovalRequest, {
    props: { onApproved },
    global: {
      stubs: { BeanieSpinner: true, StatusPill: true, ApprovalCodeCheck: true },
    },
  });
  await flushPromises();
  await h.tick?.();
  await flushPromises();
  return { wrapper, onApproved };
}

describe('DeviceApprovalRequest: the R5.23 sign-in refusal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.tick = null;
  });

  it('names the approval it opened with, keyed by its approver', async () => {
    h.openPodWithFamilyKey.mockResolvedValue({ ok: true });
    const { onApproved } = await mountAndPoll();

    expect(h.openPodWithFamilyKey).toHaveBeenCalledWith(expect.anything(), {
      kind: 'wrap',
      field: 'deviceApprovalKeys',
      key: 'approver-1',
    });
    expect(onApproved).toHaveBeenCalledTimes(1);
  });

  it('a revoked approval says access was removed, and reports revoked', async () => {
    h.openPodWithFamilyKey.mockResolvedValue({ ok: false, reason: 'revoked' });
    const { wrapper, onApproved } = await mountAndPoll();

    const failed = wrapper.find('[data-testid="approval-failed"]');
    expect(failed.text()).toContain('password.credentialRevoked');
    expect(failed.text()).not.toContain('deviceApproval.failed');
    expect(onApproved).not.toHaveBeenCalled();
    expect(h.emitOutcome).toHaveBeenCalledWith({
      side: 'requester',
      outcome: 'failed',
      errorCode: 'revoked',
    });
  });

  it('any other failure keeps the ordinary copy', async () => {
    h.openPodWithFamilyKey.mockResolvedValue({ ok: false, reason: 'decrypt' });
    const { wrapper } = await mountAndPoll();

    expect(wrapper.find('[data-testid="approval-failed"]').text()).toContain(
      'deviceApproval.failed'
    );
  });
});
