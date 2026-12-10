/**
 * `familyStore.updateMember` logs `permission changed` ONCE per permission key the write
 * actually flipped (surface `member-permissions`, context `{ action: <key>, detail: on|off }`),
 * so the edit-member form and the bean page's permissions card need no call site each. A
 * failed or refused write logs nothing, and credential writes (`updateMemberCredentials`) never
 * log a permission.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

vi.mock('@/services/automerge/repositories/familyMemberRepository', () => ({
  getAllFamilyMembers: vi.fn(),
  getFamilyMemberById: vi.fn(),
  createFamilyMember: vi.fn(),
  updateFamilyMember: vi.fn(),
  deleteFamilyMember: vi.fn(),
  getFamilyMemberByEmail: vi.fn(),
  getOwner: vi.fn(),
}));
vi.mock('@/services/automerge/projection', () => ({ getById: vi.fn() }));
vi.mock('@/services/automerge/worker/docClient', () => ({ mutate: vi.fn() }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
const { logEvent } = vi.hoisted(() => ({ logEvent: vi.fn() }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent }));
const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('@/composables/useToast', () => ({ showToast }));

import * as familyRepo from '@/services/automerge/repositories/familyMemberRepository';
import { useFamilyStore } from '@/stores/familyStore';
import type { FamilyMember } from '@/types/models';

function member(id: string, over?: Partial<FamilyMember>): FamilyMember {
  return {
    id,
    name: id,
    role: 'member',
    ageGroup: 'child',
    color: '#000',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    canViewFinances: false,
    canEditActivities: true,
    canManagePod: false,
    ...over,
  } as FamilyMember;
}

const permissionEvents = () =>
  logEvent.mock.calls
    .map((c) => c[0] as { surface: string; message: string; context: unknown })
    .filter((e) => e.surface === 'member-permissions');

describe('familyStore.updateMember: permission changed', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    vi.mocked(familyRepo.updateFamilyMember).mockImplementation(
      async (id, input) =>
        ({ ...useFamilyStore().members.find((m) => m.id === id)!, ...input }) as FamilyMember
    );
  });

  it('logs once per changed key, with on / off, and nothing for an unchanged key', async () => {
    const store = useFamilyStore();
    store.members = [member('kid')];
    await store.updateMember('kid', {
      canViewWhoOwnsWhat: true, // absent before: reads OFF, so this is a change
      canEditActivities: false,
      canViewFinances: false, // spelled out, unchanged
    });
    expect(permissionEvents()).toEqual([
      {
        level: 'info',
        surface: 'member-permissions',
        message: 'permission changed',
        context: { action: 'canViewWhoOwnsWhat', detail: 'on' },
      },
      {
        level: 'info',
        surface: 'member-permissions',
        message: 'permission changed',
        context: { action: 'canEditActivities', detail: 'off' },
      },
    ]);
  });

  it('a write that changes no permission (a rename) logs nothing', async () => {
    const store = useFamilyStore();
    store.members = [member('kid')];
    await store.updateMember('kid', { name: 'Mia' });
    expect(permissionEvents()).toEqual([]);
  });

  it('a failed write logs no change (wrapAsync reports it, labelled with its action)', async () => {
    const store = useFamilyStore();
    store.members = [member('kid')];
    vi.mocked(familyRepo.updateFamilyMember).mockRejectedValueOnce(new Error('disk full'));
    expect(await store.updateMember('kid', { canViewWhoOwnsWhat: true })).toBeNull();
    expect(permissionEvents()).toEqual([]);
    expect(showToast).toHaveBeenCalledWith(
      'error',
      'disk full',
      undefined,
      expect.objectContaining({
        surface: 'family-members',
        context: { action: 'familyStore:updateMember' },
      })
    );
  });

  it('a credential write never logs a permission', async () => {
    const store = useFamilyStore();
    store.members = [member('kid')];
    await store.updateMemberCredentials('kid', { pinHash: 'h' });
    expect(permissionEvents()).toEqual([]);
  });
});
