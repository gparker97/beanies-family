import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const reportError = vi.hoisted(() => vi.fn());
vi.mock('@/utils/errorReporter', () => ({ reportError }));

import {
  loadStoreReviewState,
  saveStoreReviewState,
  __resetStoreReviewStateForTests,
} from '../storeReviewState';
import { STORAGE_KEYS } from '@/constants/storageKeys';

describe('storeReviewState', () => {
  beforeEach(() => {
    localStorage.clear();
    reportError.mockClear();
    __resetStoreReviewStateForTests();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads missing state as empty', () => {
    expect(loadStoreReviewState()).toEqual({});
  });

  it('reads corrupt JSON as empty', () => {
    localStorage.setItem(STORAGE_KEYS.STORE_REVIEW, '{oops');
    expect(loadStoreReviewState()).toEqual({});
  });

  it('round-trips and shape-checks', () => {
    expect(saveStoreReviewState({ streakDay: '2026-12-01', streakLen: 2 })).toBe(true);
    localStorage.setItem(
      STORAGE_KEYS.STORE_REVIEW,
      JSON.stringify({ streakDay: '2026-12-01', streakLen: 'x' })
    );
    expect(loadStoreReviewState()).toEqual({ streakDay: '2026-12-01' });
  });

  it('returns false and reports once per session when storage refuses the write', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(saveStoreReviewState({ streakLen: 1 })).toBe(false);
    expect(saveStoreReviewState({ streakLen: 2 })).toBe(false);
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(reportError.mock.calls[0][0]).toMatchObject({
      surface: 'store-review',
      severity: 'warning',
      context: { action: 'state-write-failed' },
    });
  });
});
