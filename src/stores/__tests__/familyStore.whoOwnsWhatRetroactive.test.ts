/**
 * "Who Owns What hidden from kids" is RETROACTIVE BY READ: no migration, no backfill. A child
 * record with no `canViewWhoOwnsWhat` reads as OFF, so every existing family gets the default
 * the first time a device loads the updated app, and loading writes nothing.
 *
 * Runs through the REAL repository `applyDefaults` and projection (the legacy-admin suite's
 * shape): a default added there for this field would quietly turn it on for every child, or a
 * backfill would write once per member on every device.
 */
import { setActivePinia, createPinia } from 'pinia';
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@/services/automerge/repositories/removedMemberRepository', () => ({
  getAllRemovedMembers: vi.fn(async () => []),
  removeMemberAndRecord: vi.fn(async () => {}),
}));
vi.mock('@/services/automerge/worker/docClient', () => ({ mutate: vi.fn() }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: vi.fn(() => ({ currentUser: null, updateCurrentUserRole: vi.fn() })),
}));

import { useFamilyStore } from '../familyStore';
import { canMemberSeeWhoOwnsWhat } from '@/composables/useMemberInfo';
import { applyDelta, markAuthoritative, resetProjection } from '@/services/automerge/projection';
import { mutate } from '@/services/automerge/worker/docClient';
import {
  __resetLoadMaintenanceForTesting,
  __whenLoadMaintenanceIdleForTesting,
  runLoadMaintenance,
} from '@/services/automerge/loadMaintenance';

function seed(row: Record<string, unknown>): void {
  applyDelta({
    kind: 'upsert',
    collection: 'familyMembers',
    id: row.id as string,
    entity: {
      name: String(row.id),
      email: `${String(row.id)}@example.com`,
      color: '#000',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      passwordHash: 'h',
      ...row,
    } as never,
  });
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  resetProjection();
  __resetLoadMaintenanceForTesting();
});

describe('canViewWhoOwnsWhat is retroactive by read', () => {
  it('a child with no stored flag reads OFF, and neither the load nor maintenance writes it', async () => {
    seed({ id: 'owner', role: 'owner', ageGroup: 'adult', createdAt: '2025-01-01T00:00:00.000Z' });
    seed({ id: 'kid', role: 'member', ageGroup: 'child' });
    seed({ id: 'mum', role: 'member', ageGroup: 'adult' });

    const store = useFamilyStore();
    await store.loadMembers();
    markAuthoritative();
    runLoadMaintenance('reload');
    await __whenLoadMaintenanceIdleForTesting();

    expect(mutate).not.toHaveBeenCalled();
    const kid = store.members.find((m) => m.id === 'kid')!;
    expect('canViewWhoOwnsWhat' in kid).toBe(false); // absent, never defaulted
    expect(canMemberSeeWhoOwnsWhat(kid)).toBe(false);
    // Grown-ups derive it; nothing is stored for them either.
    const mum = store.members.find((m) => m.id === 'mum')!;
    expect('canViewWhoOwnsWhat' in mum).toBe(false);
    expect(canMemberSeeWhoOwnsWhat(mum)).toBe(true);
  });

  it('a stored true survives the read', async () => {
    seed({ id: 'owner', role: 'owner', ageGroup: 'adult', createdAt: '2025-01-01T00:00:00.000Z' });
    seed({ id: 'kid', role: 'member', ageGroup: 'child', canViewWhoOwnsWhat: true });
    const store = useFamilyStore();
    await store.loadMembers();
    expect(canMemberSeeWhoOwnsWhat(store.members.find((m) => m.id === 'kid'))).toBe(true);
  });
});
