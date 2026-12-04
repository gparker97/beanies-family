import { describe, it, expect, vi, beforeEach } from 'vitest';
import { STORE_REVIEW_URL } from '@beanies/brand/nav';

const platform = vi.hoisted(() => ({ value: 'ios' as 'web' | 'ios' | 'android' }));
vi.mock('@/services/sync/capabilities', () => ({ getPlatform: () => platform.value }));

const h = vi.hoisted(() => ({
  openExternal: vi.fn(),
  showToast: vi.fn(),
  reportError: vi.fn(),
  logEvent: vi.fn(),
}));
vi.mock('@/utils/openExternal', () => ({ openExternal: h.openExternal }));
vi.mock('@/composables/useToast', () => ({ showToast: h.showToast }));
vi.mock('@/utils/errorReporter', () => ({ reportError: h.reportError }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: h.logEvent }));
vi.mock('@/stores/translationStore', () => ({
  useTranslationStore: () => ({ t: (k: string) => `t:${k}` }),
}));

import { openStoreReview, storeReviewUrl } from '../storeReview';
import { loadStoreReviewState } from '../storeReviewState';
import { MARKETING_URL } from '../marketing';

describe('storeReviewUrl', () => {
  it('sends native platforms to the store review destination and web to /review', () => {
    expect(storeReviewUrl('ios')).toBe(STORE_REVIEW_URL.ios);
    expect(storeReviewUrl('ios')).toContain('action=write-review');
    expect(storeReviewUrl('android')).toBe(STORE_REVIEW_URL.android);
    expect(storeReviewUrl('web')).toBe(`${MARKETING_URL}/review`);
  });
});

describe('openStoreReview', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.values(h).forEach((f) => f.mockReset());
    platform.value = 'ios';
  });

  it('opens, stamps lastAskedAt on native and logs the open', () => {
    openStoreReview('settings');
    expect(h.openExternal).toHaveBeenCalledWith(STORE_REVIEW_URL.ios);
    expect(loadStoreReviewState().lastAskedAt).toEqual(expect.any(String));
    expect(h.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'store-review',
        context: { action: 'open', kind: 'settings', os: 'ios' },
      })
    );
  });

  it('opens before it stamps or logs (the gesture rule)', () => {
    const order: string[] = [];
    h.openExternal.mockImplementation(() => order.push('open'));
    h.logEvent.mockImplementation(() => order.push('log'));
    openStoreReview('card');
    expect(order).toEqual(['open', 'log']);
  });

  it('never stamps on web', () => {
    platform.value = 'web';
    openStoreReview('feedback');
    expect(h.openExternal).toHaveBeenCalledWith(`${MARKETING_URL}/review`);
    expect(loadStoreReviewState().lastAskedAt).toBeUndefined();
  });

  it('reports, toasts and does not stamp when the open throws', () => {
    platform.value = 'android';
    h.openExternal.mockImplementation(() => {
      throw new Error('no anchor');
    });
    expect(() => openStoreReview('card')).not.toThrow();
    expect(h.reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'store-review',
        severity: 'warning',
        context: expect.objectContaining({ action: 'open-failed' }),
      })
    );
    expect(h.showToast).toHaveBeenCalledWith('warning', 't:error.generic');
    expect(loadStoreReviewState().lastAskedAt).toBeUndefined();
    expect(h.logEvent.mock.calls[0][0].context).toMatchObject({ action: 'open', detail: 'failed' });
  });
});
