/**
 * Device-local state for the store review ask (plan 2026-12-04, store reviews).
 *
 * ⚠️ IMPORTS ONLY storage, the cadence module and the error reporter: never a composable, a
 * store, the router or a native plugin. The feedback popup reads `lastAskedAt` from here for
 * its 7-day gap, and it must not pull the review orchestrator into its graph (the hazard
 * `services/appUpdate/storeUrl.ts` documents).
 */
import { STORAGE_KEYS } from '@/constants/storageKeys';
import { readStoredJson, writeStoredJson } from '@/utils/storedJson';
import { parseStoreReviewState, type StoreReviewDeviceState } from '@/utils/storeReviewCadence';
import { reportError } from '@/utils/errorReporter';

const LABEL = 'store-review';

/** Reported once per session: a device whose storage refuses writes would otherwise flood. */
let writeFailureReported = false;

/** This device's state; missing or corrupt reads as `{}` (`readStoredJson` already warns). */
export function loadStoreReviewState(): StoreReviewDeviceState {
  const read = readStoredJson(STORAGE_KEYS.STORE_REVIEW, LABEL);
  return read.kind === 'ok' ? parseStoreReviewState(read.value) : {};
}

/**
 * Persist the state. Returns `false` when storage refused the write; the caller decides what
 * that means. ⚠️ A failed pre-stamp aborts the ask (fail closed): otherwise a device whose
 * storage refuses writes would be asked every session.
 */
export function saveStoreReviewState(s: StoreReviewDeviceState): boolean {
  const res = writeStoredJson(STORAGE_KEYS.STORE_REVIEW, s, LABEL);
  if (res.ok) return true;
  if (!writeFailureReported) {
    writeFailureReported = true;
    reportError({
      surface: 'store-review',
      severity: 'warning',
      message: 'store-review state write failed',
      error: res.error,
      context: { action: 'state-write-failed' },
    });
  }
  return false;
}

/** Test-only: forget the once-per-session report flag. Never called in app code. */
export function __resetStoreReviewStateForTests(): void {
  writeFailureReported = false;
}
