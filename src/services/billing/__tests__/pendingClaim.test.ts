/**
 * pendingClaim (#95 WP2, R2.12): what a device keeps so a paid plan's token is never lost
 * between the payment and the family file. Storage per family, the one-time move from the old
 * `sessionStorage` key, the in-memory fallback when storage refuses, and `clearPendingClaim`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const logEvent = vi.fn();
vi.mock('@/services/telemetry', () => ({ logEvent: (...a: unknown[]) => logEvent(...a) }));

import {
  __resetPendingClaimForTesting,
  clearCheckoutSession,
  clearPendingClaim,
  hasSavedClaim,
  keptThisSession,
  noteTokenInFamilyFile,
  readCheckoutSession,
  readDeviceCopy,
  readUnstoredToken,
  rememberUnstoredToken,
  saveCheckoutSession,
} from '../pendingClaim';
import { __resetPlanLinkForTesting, readPlanLink } from '../planLink';

const FAM = 'fam-1';
const OTHER = 'fam-2';
const SESSION = { sessionId: 'cs_test_1', clientSecret: 'cs_test_1_secret_x' };

/**
 * Swap the global `localStorage` for one that delegates to the real store except where a test
 * makes a method throw (happy-dom's methods are not on a prototype a spy could reach).
 */
function storageWith(over: Partial<Record<'getItem' | 'setItem' | 'removeItem', () => never>>) {
  const real = window.localStorage;
  const calls = { setItem: 0 };
  vi.stubGlobal('localStorage', {
    getItem: over.getItem ?? ((k: string) => real.getItem(k)),
    setItem:
      over.setItem ??
      ((k: string, v: string) => {
        calls.setItem += 1;
        real.setItem(k, v);
      }),
    removeItem: over.removeItem ?? ((k: string) => real.removeItem(k)),
  });
  return calls;
}
const refuse = () => {
  throw new Error('storage refused');
};

function actions(): string[] {
  return logEvent.mock.calls.map(
    (c) => (c[0] as { context?: { action?: string } }).context?.action ?? ''
  );
}

describe('pendingClaim', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    __resetPendingClaimForTesting();
    __resetPlanLinkForTesting();
    logEvent.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps the checkout session in localStorage per family, so a reload still has it', () => {
    saveCheckoutSession(FAM, SESSION, 1000);
    __resetPendingClaimForTesting(); // a reload: memory gone, storage stays
    expect(readCheckoutSession(FAM)).toEqual({ ...SESSION, savedAt: 1000 });
    expect(readCheckoutSession(OTHER)).toBeNull();
    expect(hasSavedClaim(FAM)).toBe(true);
    clearCheckoutSession(FAM);
    expect(readCheckoutSession(FAM)).toBeNull();
    expect(hasSavedClaim(FAM)).toBe(false);
  });

  it('removes a saved session of the wrong shape and reports it once', () => {
    localStorage.setItem(`beanies:planClaim:session:${FAM}`, '{"sessionId":"x"}');
    expect(readCheckoutSession(FAM)).toBeNull();
    expect(localStorage.getItem(`beanies:planClaim:session:${FAM}`)).toBeNull();
    expect(actions()).toEqual(['token_recall_failed']);
  });

  it('moves the old sessionStorage token into localStorage once, and only once', () => {
    sessionStorage.setItem(`beanies:planToken:pending:${FAM}`, 'old-tab-token');
    expect(readUnstoredToken(FAM)).toBe('old-tab-token');
    expect(localStorage.getItem(`beanies:planToken:pending:${FAM}`)).toBe('old-tab-token');
    expect(sessionStorage.getItem(`beanies:planToken:pending:${FAM}`)).toBeNull();
    // Read again: from the new home, with no second move.
    expect(readUnstoredToken(FAM)).toBe('old-tab-token');
    expect(actions().filter((a) => a === 'token_recovered')).toHaveLength(1);
    // A family with nothing in either store reads null.
    expect(readUnstoredToken(OTHER)).toBeNull();
  });

  it('keeps every value in memory when storage refuses, and logs token_remember_failed', () => {
    storageWith({ setItem: refuse });
    rememberUnstoredToken(FAM, 'tok');
    saveCheckoutSession(FAM, SESSION, 5);
    expect(readUnstoredToken(FAM)).toBe('tok');
    expect(readCheckoutSession(FAM)?.sessionId).toBe(SESSION.sessionId);
    expect(actions().filter((a) => a === 'token_remember_failed')).toHaveLength(2);
  });

  it('logs token_recall_failed when storage cannot be read, and never a value', () => {
    rememberUnstoredToken(FAM, 'tok-value-1');
    __resetPendingClaimForTesting(); // memory gone, so the read must reach storage
    storageWith({ getItem: refuse });
    expect(readDeviceCopy(FAM)).toBeNull();
    expect(readUnstoredToken(FAM)).toBeNull();
    expect(actions()).toContain('token_recall_failed');
    expect(JSON.stringify(logEvent.mock.calls)).not.toContain('tok-value-1');
  });

  it('keeps a device copy of the token the family file holds, and drops an unstored token that landed', () => {
    rememberUnstoredToken(FAM, 'tok-a');
    noteTokenInFamilyFile(FAM, 'tok-a');
    expect(readDeviceCopy(FAM)).toBe('tok-a');
    expect(readUnstoredToken(FAM)).toBeNull();
    // A DIFFERENT unstored token (a resubscribe) is not the one that landed: it stays.
    rememberUnstoredToken(FAM, 'tok-b');
    noteTokenInFamilyFile(FAM, 'tok-a');
    expect(readUnstoredToken(FAM)).toBe('tok-b');
  });

  it('does not rewrite an unchanged device copy', () => {
    noteTokenInFamilyFile(FAM, 'tok-a');
    const calls = storageWith({});
    noteTokenInFamilyFile(FAM, 'tok-a');
    expect(calls.setItem).toBe(0);
    noteTokenInFamilyFile(FAM, 'tok-b');
    expect(calls.setItem).toBe(1);
  });

  it('says whether the unstored token was kept by THIS session, not read back from an earlier one', () => {
    rememberUnstoredToken(FAM, 'tok');
    expect(keptThisSession(FAM)).toBe(true);
    expect(keptThisSession(OTHER)).toBe(false);
    __resetPendingClaimForTesting(); // a reload
    expect(readUnstoredToken(FAM)).toBe('tok');
    expect(keptThisSession(FAM)).toBe(false);
    // A value moved from the old session store survived a reload: not this session's either.
    sessionStorage.setItem(`beanies:planToken:pending:${OTHER}`, 'old-tab-token');
    expect(readUnstoredToken(OTHER)).toBe('old-tab-token');
    expect(keptThisSession(OTHER)).toBe(false);
  });

  it('keeps no refused-token slot: the reclaim gate it served is gone (#95 WP2)', () => {
    noteTokenInFamilyFile(FAM, 'tok-a');
    rememberUnstoredToken(FAM, 'tok-b');
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.some((k) => k?.includes(':refused:'))).toBe(false);
  });

  it('clearPendingClaim forgets every key for that family, the old session key and its held plan link included, and no other family', () => {
    saveCheckoutSession(FAM, SESSION);
    rememberUnstoredToken(FAM, 'tok');
    noteTokenInFamilyFile(FAM, 'tok-file');
    sessionStorage.setItem(`beanies:planToken:pending:${FAM}`, 'old');
    sessionStorage.setItem('beanies:planLink', JSON.stringify({ familyId: FAM, token: 'tok-l' }));
    noteTokenInFamilyFile(OTHER, 'other-tok');

    clearPendingClaim(FAM);
    __resetPendingClaimForTesting();
    __resetPlanLinkForTesting();

    expect(readCheckoutSession(FAM)).toBeNull();
    expect(readUnstoredToken(FAM)).toBeNull();
    expect(readDeviceCopy(FAM)).toBeNull();
    expect(sessionStorage.getItem(`beanies:planToken:pending:${FAM}`)).toBeNull();
    expect(readPlanLink()).toBeNull();
    expect(readDeviceCopy(OTHER)).toBe('other-tok');
  });

  it('clearPendingClaim leaves a plan link held for ANOTHER family alone', () => {
    sessionStorage.setItem('beanies:planLink', JSON.stringify({ familyId: OTHER, token: 'tok-l' }));
    __resetPlanLinkForTesting();
    clearPendingClaim(FAM);
    expect(readPlanLink()).toEqual({ familyId: OTHER, token: 'tok-l' });
  });
});
