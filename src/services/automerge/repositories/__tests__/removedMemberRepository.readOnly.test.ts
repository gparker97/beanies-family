/**
 * Member removal in a read-only family (#95 R5.29), through the REAL data path: docClient's
 * write gate, the inline backend, and the projection.
 *
 * `familyStore.deleteMember` makes two doc writes: the row delete + removal record
 * (`removeMemberAndRecord`, one batch) and the removed member's Drive token copy
 * (`removeDriveConnectionByAccount`). Both must land while the gate blocks family-data writes,
 * with no read-only toast; an ordinary family-data write in the same state is still refused, so
 * the test proves the bypass is narrow rather than the gate being off.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('@/composables/useToast', () => ({ showToast: vi.fn() }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));

import { showToast } from '@/composables/useToast';
import { installInlineBackend } from '../../worker/__tests__/inlineHarness';
import { mutate, ReadOnlyError } from '../../worker/docClient';
import { setWriteGate, __resetWriteGateForTesting } from '../../worker/writeGate';
import { removeMemberAndRecord, getAllRemovedMembers } from '../removedMemberRepository';
import { getAllFamilyMembers } from '../familyMemberRepository';
import {
  driveConnectionId,
  getDriveConnectionByAccount,
  removeDriveConnectionByAccount,
} from '../driveRepository';

const NOW = '2026-12-11T10:00:00.000Z';

async function seed(): Promise<void> {
  const member = (id: string, name: string) => ({
    op: 'set' as const,
    collection: 'familyMembers' as const,
    id,
    entity: { id, name, role: 'member', color: '#AED6F1', createdAt: NOW, updatedAt: NOW },
  });
  await mutate({
    op: 'batch',
    ops: [
      member('owner-1', 'Owner'),
      member('kid-1', 'Kid'),
      {
        op: 'set',
        collection: 'driveConnections',
        id: driveConnectionId('kid@example.com'),
        entity: {
          id: driveConnectionId('kid@example.com'),
          provider: 'google_drive',
          accountEmail: 'kid@example.com',
          refreshToken: 'test-token',
          issuedAt: null,
          createdAt: NOW,
          updatedAt: NOW,
        },
      },
    ],
  } as never);
}

describe('member removal while read-only', () => {
  beforeEach(async () => {
    __resetWriteGateForTesting();
    vi.clearAllMocks();
    await installInlineBackend();
    await seed();
    setWriteGate(() => ({ block: true, wouldBlock: true }));
  });

  afterEach(() => {
    __resetWriteGateForTesting();
  });

  it('removes the row and records the removal in one change, with no read-only toast', async () => {
    await expect(removeMemberAndRecord('kid-1', 'owner-1')).resolves.toBeUndefined();

    const members = (await getAllFamilyMembers()).map((m) => m.id);
    expect(members).toEqual(['owner-1']);
    const records = await getAllRemovedMembers();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ id: 'kid-1', removedByMemberId: 'owner-1' });
    expect(showToast).not.toHaveBeenCalled();
  });

  it("drops the removed member's Drive token copy (a device credential, not family data)", async () => {
    expect(await getDriveConnectionByAccount('kid@example.com')).toBeTruthy();
    await removeDriveConnectionByAccount('kid@example.com');
    expect(await getDriveConnectionByAccount('kid@example.com')).toBeFalsy();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('still refuses an ordinary family-data write in the same state (the bypass is narrow)', async () => {
    await expect(
      mutate({ op: 'patch', collection: 'familyMembers', id: 'owner-1', patch: { name: 'X' } })
    ).rejects.toBeInstanceOf(ReadOnlyError);
    expect(showToast).toHaveBeenCalledTimes(1);
  });
});
