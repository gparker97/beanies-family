/**
 * The permission guard (`router/index.ts`): one meta-driven guard for `requiresFinance` and
 * `requiresWhoOwnsWhat`, predicates from `ROUTE_REQUIREMENTS`.
 *
 * Runs the PRODUCTION router so a renamed path or a dropped meta flag cannot silently fail
 * open. The lazy pages are stubbed; only the guards matter here.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import type { FamilyMember } from '@/types/models';

const page = vi.hoisted(() => ({ default: { render: () => null } }));
vi.mock('@/pages/WhoOwnsWhatPage.vue', () => page);
vi.mock('@/pages/NoAccessPage.vue', () => page);
vi.mock('@/pages/DashboardPage.vue', () => page);
vi.mock('@/pages/AccountsPage.vue', () => page);
vi.mock('@/pages/FamilyNookPage.vue', () => page);

const { logEvent } = vi.hoisted(() => ({ logEvent: vi.fn() }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent }));

import router from '@/router';
import { useFamilyStore } from '@/stores/familyStore';
import { useAuthStore } from '@/stores/authStore';
import { failedRequirement, routeRequirements } from '@/utils/routeAccess';

function member(id: string, over: Partial<FamilyMember> = {}): FamilyMember {
  return {
    id,
    name: id,
    role: 'member',
    ageGroup: 'adult',
    color: '#000',
    ...over,
  } as FamilyMember;
}

/** Sign `who` in as the current member of a roster with an owner. */
function seat(who: FamilyMember | null, sessionRole: 'owner' | 'member' = 'member'): void {
  const familyStore = useFamilyStore();
  const authStore = useAuthStore();
  familyStore.members = who ? [member('owner', { role: 'owner' }), who] : [];
  familyStore.currentMemberId = who?.id ?? null;
  authStore.isAuthenticated = true;
  authStore.currentUser = { memberId: who?.id ?? 'ghost', email: 'x@y.z', role: sessionRole };
}

async function visit(path: string): Promise<string | undefined> {
  // From a neutral page each time, so `from.path !== to.path` like a real arrival.
  await router.push('/no-access');
  logEvent.mockClear();
  await router.push(path);
  return router.currentRoute.value.name as string | undefined;
}

const accessEvents = () =>
  logEvent.mock.calls
    .map((c) => c[0] as { surface: string; message: string; context: unknown })
    .filter((e) => e.surface === 'who-owns-what-access');

beforeEach(() => {
  setActivePinia(createPinia());
  logEvent.mockClear();
});

describe('every gated route', () => {
  it('Who Owns What carries requiresWhoOwnsWhat (deep links included)', () => {
    expect(router.resolve('/who-owns-what').meta.requiresWhoOwnsWhat).toBe(true);
    expect(router.resolve('/who-owns-what?card=tooth-fairy-duty').meta.requiresWhoOwnsWhat).toBe(
      true
    );
  });

  it('is unreachable for a bare child, so a gate cannot silently fail open', () => {
    const child = member('kid', { ageGroup: 'child', canViewFinances: false });
    const gated = router.getRoutes().filter((r) => routeRequirements(r.meta).length > 0);
    expect(gated.map((r) => r.path)).toContain('/who-owns-what');
    expect(gated.map((r) => r.path)).toContain('/dashboard');
    for (const r of gated) {
      expect(failedRequirement(routeRequirements(r.meta), child), r.path).not.toBeNull();
    }
  });
});

describe('the guard: Who Owns What', () => {
  it('blocks a child without the permission, and logs why', async () => {
    seat(member('kid', { ageGroup: 'child' }));
    expect(await visit('/who-owns-what?card=tooth-fairy-duty')).toBe('NoAccess');
    expect(accessEvents()).toEqual([
      {
        level: 'info',
        surface: 'who-owns-what-access',
        message: 'route blocked',
        context: { route_path: '/who-owns-what', detail: 'child-no-permission' },
      },
    ]);
  });

  it('lets a child with the permission in, and logs the allowed visit', async () => {
    seat(member('kid', { ageGroup: 'child', canViewWhoOwnsWhat: true }));
    expect(await visit('/who-owns-what')).toBe('WhoOwnsWhat');
    expect(accessEvents().map((e) => [e.message, e.context])).toEqual([
      ['route allowed', { route_path: '/who-owns-what', detail: 'child-with-permission' }],
    ]);
  });

  it('lets a grown-up in without logging (no decision was made)', async () => {
    seat(member('mum'));
    expect(await visit('/who-owns-what')).toBe('WhoOwnsWhat');
    expect(accessEvents()).toEqual([]);
  });

  it('blocks a signed-in non-owner session with no member record yet (fail closed)', async () => {
    seat(null, 'member');
    expect(await visit('/who-owns-what')).toBe('NoAccess');
    expect(accessEvents().map((e) => e.context)).toEqual([
      { route_path: '/who-owns-what', detail: 'no-member' },
    ]);
  });

  it('lets an owner session through in the boot window, before the roster loads', async () => {
    seat(null, 'owner');
    expect(await visit('/who-owns-what')).toBe('WhoOwnsWhat');
  });
});

describe('the guard: finances, unchanged', () => {
  it.each([
    [
      'a child without finances',
      member('kid', { ageGroup: 'child', canViewFinances: false }),
      'NoAccess',
    ],
    ['a grown-up with finances off', member('mum', { canViewFinances: false }), 'NoAccess'],
    ['a member with finances on', member('mum', { canViewFinances: true }), 'Dashboard'],
    ['a pod manager', member('mum', { canViewFinances: false, canManagePod: true }), 'Dashboard'],
  ] as const)('%s', async (_label, who, expected) => {
    seat(who);
    expect(await visit('/dashboard')).toBe(expected);
    // The finance branch logs nothing new.
    expect(accessEvents()).toEqual([]);
  });

  it('an owner session in the boot window reaches finances', async () => {
    seat(null, 'owner');
    expect(await visit('/accounts')).toBe('Accounts');
  });

  it('a non-owner session with no member record is blocked', async () => {
    seat(null, 'member');
    expect(await visit('/accounts')).toBe('NoAccess');
  });
});
