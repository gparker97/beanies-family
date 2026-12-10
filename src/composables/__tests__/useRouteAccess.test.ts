/**
 * `useRouteAccess` (`canReach`, the nav / What's New gate) and `useRouteAccessWatch` (the
 * reactive backstop), against a real router with the production meta flags.
 *
 *  - `canReach` equals `usePermissions().canViewFinances` / `canViewWhoOwnsWhat` exactly,
 *    including the owner's boot-window fallback.
 *  - The backstop moves a member off a page whose permission was revoked while it was open,
 *    or that was reached before the roster loaded, and does NOTHING until the roster settled
 *    with a resolved member (an empty-settled pod is a recovery state, not a lack of access).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { defineComponent, nextTick } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { setActivePinia, createPinia, type Pinia } from 'pinia';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import type { FamilyMember } from '@/types/models';

const { logEvent } = vi.hoisted(() => ({ logEvent: vi.fn() }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent }));

import { useRouteAccess, useRouteAccessWatch } from '@/composables/useRouteAccess';
import { usePermissions } from '@/composables/usePermissions';
import { useFamilyStore } from '@/stores/familyStore';
import { useAuthStore } from '@/stores/authStore';

const Page = defineComponent({ render: () => null });

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/nook', name: 'Nook', component: Page },
      { path: '/dashboard', name: 'Dashboard', component: Page, meta: { requiresFinance: true } },
      {
        path: '/who-owns-what',
        name: 'WhoOwnsWhat',
        component: Page,
        meta: { requiresWhoOwnsWhat: true },
      },
      { path: '/no-access', name: 'NoAccess', component: Page },
    ],
  });
}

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

let pinia: Pinia;
let router: Router;

/** Run `fn` inside a component so the composables can inject the router. */
function within<T>(fn: () => T): T {
  let out!: T;
  mount(
    defineComponent({
      setup() {
        out = fn();
        return () => null;
      },
    }),
    { global: { plugins: [pinia, router] } }
  );
  return out;
}

function seat(who: FamilyMember | null, opts: { settled?: boolean } = {}): void {
  const familyStore = useFamilyStore();
  familyStore.members = who ? [member('owner', { role: 'owner' }), who] : [];
  familyStore.currentMemberId = who?.id ?? null;
  if (opts.settled ?? true) familyStore.settleRosterLoad();
}

function setKid(over: Partial<FamilyMember>): void {
  const familyStore = useFamilyStore();
  familyStore.members = familyStore.members.map((m) => (m.id === 'kid' ? { ...m, ...over } : m));
}

beforeEach(async () => {
  pinia = createPinia();
  setActivePinia(pinia);
  router = makeRouter();
  await router.push('/nook');
  logEvent.mockClear();
});

describe('canReach', () => {
  it('a child without the permission cannot reach Who Owns What, deep links included', () => {
    seat(member('kid', { ageGroup: 'child' }));
    const { canReach } = within(() => useRouteAccess());
    expect(canReach('/who-owns-what')).toBe(false);
    expect(canReach('/who-owns-what?card=tooth-fairy-duty')).toBe(false);
    expect(canReach('/nook')).toBe(true);
    expect(canReach('/somewhere-unknown')).toBe(true);
  });

  it('a child with the permission, a grown-up and the owner can', () => {
    for (const who of [
      member('kid', { ageGroup: 'child', canViewWhoOwnsWhat: true }),
      member('mum'),
      member('boss', { role: 'owner' }),
    ]) {
      seat(who);
      expect(within(() => useRouteAccess()).canReach('/who-owns-what')).toBe(true);
    }
  });

  it('keeps the owner boot-window fallback (no roster yet, owner session)', () => {
    seat(null, { settled: false });
    useAuthStore().currentUser = { memberId: 'boss', email: 'x@y.z', role: 'owner' };
    expect(within(() => useRouteAccess()).canReach('/who-owns-what')).toBe(true);
  });

  it.each([
    ['a child', member('kid', { ageGroup: 'child', canViewFinances: false })],
    ['a grown-up with finances off', member('mum', { canViewFinances: false })],
    ['a grown-up with finances on', member('mum', { canViewFinances: true })],
    ['a pod manager', member('mum', { canViewFinances: false, canManagePod: true })],
    ['a child with Who Owns What', member('kid', { ageGroup: 'child', canViewWhoOwnsWhat: true })],
  ])('equals usePermissions exactly for %s', (_label, who) => {
    seat(who);
    const { canReach, perms } = within(() => ({ ...useRouteAccess(), perms: usePermissions() }));
    expect(canReach('/dashboard')).toBe(perms.canViewFinances.value);
    expect(canReach('/who-owns-what')).toBe(perms.canViewWhoOwnsWhat.value);
  });
});

describe('useRouteAccessWatch (the backstop)', () => {
  const blockedEvents = () =>
    logEvent.mock.calls
      .map((c) => c[0] as { surface: string; message: string; context: unknown })
      .filter((e) => e.message === 'route blocked');

  it('moves a child to No Access when the permission is revoked while the page is open', async () => {
    seat(member('kid', { ageGroup: 'child', canViewWhoOwnsWhat: true }));
    await router.push('/who-owns-what');
    within(() => useRouteAccessWatch());
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('WhoOwnsWhat');

    setKid({ canViewWhoOwnsWhat: false });
    await nextTick();
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('NoAccess');
    expect(blockedEvents()).toEqual([
      {
        level: 'info',
        surface: 'who-owns-what-access',
        message: 'route blocked',
        context: { route_path: '/who-owns-what', detail: 'revoked-while-open' },
      },
    ]);
  });

  it('moves a child off a page reached before the roster loaded (a cold boot on the URL)', async () => {
    seat(member('kid', { ageGroup: 'child' }), { settled: false });
    await router.push('/who-owns-what');
    within(() => useRouteAccessWatch());
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('WhoOwnsWhat'); // not settled: waits

    useFamilyStore().settleRosterLoad();
    await nextTick();
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('NoAccess');
    expect(blockedEvents().map((e) => e.context)).toEqual([
      { route_path: '/who-owns-what', detail: 'loaded-without-permission' },
    ]);
  });

  it('covers finance routes too', async () => {
    seat(member('mum', { canViewFinances: true }));
    await router.push('/dashboard');
    within(() => useRouteAccessWatch());
    const familyStore = useFamilyStore();
    familyStore.members = familyStore.members.map((m) =>
      m.id === 'mum' ? { ...m, canViewFinances: false } : m
    );
    await nextTick();
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('NoAccess');
    expect(blockedEvents().map((e) => e.surface)).toEqual(['finance-access']);
  });

  it('does nothing while currentMember is undefined, even once the roster has settled', async () => {
    // An owner whose pod settled EMPTY is the recoverable state `usePodRecovery` handles.
    seat(null);
    useAuthStore().currentUser = { memberId: 'boss', email: 'x@y.z', role: 'owner' };
    await router.push('/who-owns-what');
    within(() => useRouteAccessWatch());
    await nextTick();
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('WhoOwnsWhat');
    expect(blockedEvents()).toEqual([]);
  });

  it('leaves a permitted member alone', async () => {
    seat(member('mum'));
    await router.push('/who-owns-what');
    within(() => useRouteAccessWatch());
    await nextTick();
    await flushPromises();
    expect(router.currentRoute.value.name).toBe('WhoOwnsWhat');
  });
});
