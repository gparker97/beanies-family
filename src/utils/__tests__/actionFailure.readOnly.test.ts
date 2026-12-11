/**
 * The "the store refused" reporters add no second toast when the read-only gate already spoke
 * (#95 R5.29): the gate's one info toast explains the refusal; an error toast on top would
 * contradict it. Writable, they still report as before.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

const showToast = vi.hoisted(() => vi.fn());
vi.mock('@/composables/useToast', () => ({ showToast }));

import { reportRecurringItemActionFailed, reportSessionActionFailed } from '../actionFailure';
import { setWriteGate, __resetWriteGateForTesting } from '@/services/automerge/worker/writeGate';

describe('actionFailure while read-only', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    showToast.mockClear();
  });
  afterEach(() => __resetWriteGateForTesting());

  it.each([
    ['reportSessionActionFailed', reportSessionActionFailed],
    ['reportRecurringItemActionFailed', reportRecurringItemActionFailed],
  ])('%s stays quiet while the gate blocks, and reports when writable', (_name, report) => {
    setWriteGate(() => ({ block: true, wouldBlock: true }));
    report();
    expect(showToast).not.toHaveBeenCalled();

    // Dry-run only: the write was not refused, so a failure is a real failure.
    setWriteGate(() => ({ block: false, wouldBlock: true }));
    report();
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(showToast.mock.calls[0]![0]).toBe('error');
  });
});
