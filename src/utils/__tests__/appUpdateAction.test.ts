import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  native: false,
  platform: 'web' as 'web' | 'ios' | 'android',
  storeUrl: null as string | null,
  check: vi.fn(),
  showToast: vi.fn(),
  reportError: vi.fn(),
  openExternal: vi.fn(),
  refused: false,
  probe: vi.fn(async () => false),
}));

vi.mock('@/services/sync/capabilities', () => ({
  isNative: () => h.native,
  getPlatform: () => h.platform,
}));
vi.mock('@/services/appUpdate/storeUrl', () => ({ storeUrlFor: () => h.storeUrl }));
vi.mock('@/utils/webUpdate', () => ({ runUpdateCheck: h.check }));
vi.mock('@/composables/useToast', () => ({ showToast: h.showToast }));
vi.mock('@/utils/errorReporter', () => ({ reportError: h.reportError }));
vi.mock('@/utils/openExternal', () => ({ openExternal: h.openExternal }));
vi.mock('@/stores/translationStore', () => ({
  useTranslationStore: () => ({ t: (k: string) => k }),
}));
vi.mock('@/services/google/googleAuth', () => ({
  wasRefusedAsAppTooOld: () => h.refused,
  probeAppUpdateRefusal: h.probe,
}));

import { runAppUpdateAction } from '../appUpdateAction';

beforeEach(() => {
  vi.clearAllMocks();
  h.native = false;
  h.platform = 'web';
  h.storeUrl = null;
  h.refused = false;
  h.probe.mockResolvedValue(false);
});

describe('runAppUpdateAction', () => {
  it('native opens the store listing synchronously, before any await', () => {
    h.native = true;
    h.platform = 'ios';
    h.storeUrl = 'https://store.example/beanies';
    const p = runAppUpdateAction();
    expect(h.openExternal).toHaveBeenCalledWith('https://store.example/beanies');
    expect(h.check).not.toHaveBeenCalled();
    return p;
  });

  it('native with no store url reports and toasts', async () => {
    h.native = true;
    h.platform = 'android';
    await runAppUpdateAction();
    expect(h.openExternal).not.toHaveBeenCalled();
    expect(h.reportError).toHaveBeenCalledWith(
      expect.objectContaining({ surface: 'app-update', severity: 'warning' })
    );
    expect(h.showToast).toHaveBeenCalledWith('warning', 'error.generic');
  });

  it('web: reloading does nothing further', async () => {
    h.check.mockResolvedValue('reloading');
    await runAppUpdateAction();
    expect(h.check).toHaveBeenCalledWith({ trigger: 'visible', userRequested: true });
    expect(h.showToast).not.toHaveBeenCalled();
    expect(h.reportError).not.toHaveBeenCalled();
  });

  it('web: current shows the already-up-to-date toast', async () => {
    h.check.mockResolvedValue('current');
    await runAppUpdateAction();
    expect(h.showToast).toHaveBeenCalledWith('info', 'appUpdate.alreadyCurrent');
    expect(h.reportError).not.toHaveBeenCalled();
  });

  it.each(['unavailable', 'deferred', 'failed'])(
    'web: %s reports and toasts generic',
    async (r) => {
      h.check.mockResolvedValue(r);
      await runAppUpdateAction();
      expect(h.reportError).toHaveBeenCalledWith(
        expect.objectContaining({ surface: 'app-update', severity: 'warning' })
      );
      expect(h.showToast).toHaveBeenCalledWith('warning', 'error.generic');
    }
  );

  // L1: refused by the proxy (R1) with nothing newer to load. "Already up to date" read as if the
  // problem were solved while the banner said saving had stopped.
  describe('the proxy refused this build (R1)', () => {
    beforeEach(() => {
      h.refused = true;
    });

    it('web, nothing newer, the probe still refused: says so honestly, never "already current"', async () => {
      h.check.mockResolvedValue('current');
      await runAppUpdateAction();
      expect(h.probe).toHaveBeenCalledWith('tap');
      expect(h.showToast).toHaveBeenCalledWith('info', 'appUpdate.noNewerVersion');
      expect(h.showToast).not.toHaveBeenCalledWith('info', 'appUpdate.alreadyCurrent');
    });

    it('web, nothing newer, the probe accepted: saving resumes and the app is current', async () => {
      h.check.mockResolvedValue('current');
      h.probe.mockResolvedValue(true);
      await runAppUpdateAction();
      expect(h.showToast).toHaveBeenCalledWith('info', 'appUpdate.alreadyCurrent');
    });

    it('web, a newer version: reloads and never probes', async () => {
      h.check.mockResolvedValue('reloading');
      await runAppUpdateAction();
      expect(h.probe).not.toHaveBeenCalled();
    });

    it('native: the store opens in the tap, then one probe goes through', async () => {
      h.native = true;
      h.platform = 'android';
      h.storeUrl = 'https://store.example/beanies';
      await runAppUpdateAction();
      expect(h.openExternal).toHaveBeenCalledWith('https://store.example/beanies');
      expect(h.probe).toHaveBeenCalledWith('tap');
    });
  });

  it('not refused: the tap never probes the proxy', async () => {
    h.check.mockResolvedValue('current');
    await runAppUpdateAction();
    expect(h.probe).not.toHaveBeenCalled();
  });

  it('never rejects when the check throws', async () => {
    h.check.mockRejectedValue(new Error('boom'));
    await expect(runAppUpdateAction()).resolves.toBeUndefined();
    expect(h.reportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'update action failed', severity: 'warning' })
    );
    expect(h.showToast).toHaveBeenCalledWith('warning', 'error.generic');
  });
});
