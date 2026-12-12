/**
 * Shared Vitest auto-mock for the stale-file coordinator. `vi.mock('@/services/sync/staleFileRepair')`
 * (no factory) picks it up.
 *
 * `driveHoldsDevice` defaults to "Drive holds everything" so a suite keeps today's delete
 * behaviour; a suite that wants the keep overrides it with
 * `mockResolvedValue({ holds: false, reason: 'local_ahead' })`.
 */
import { vi } from 'vitest';
import type { HoldsAnswer } from '../staleFileRepair';

export const driveHoldsDevice = vi.fn(async (): Promise<HoldsAnswer> => ({
  holds: true,
  reason: 'drive_holds',
}));
export const decideHoldsDevice = vi.fn();
export const decideFromFloor = vi.fn();
export const installStaleFileRepair = vi.fn();
export const driveMetaFor = vi.fn(() => undefined);
export const writeStampFor = vi.fn(() => null);
export const noteConfirmedWrite = vi.fn();
export const noteHealReport = vi.fn();
export const onOutcome = vi.fn();
export const setRepairNoticeSink = vi.fn();
export const noticeRepair = vi.fn();
export const setTargetNotHeldHandler = vi.fn();
export const scheduleRestoreResume = vi.fn();
export const cancelRestoreResumes = vi.fn();
export const resetStaleFileRepairForTests = vi.fn();
