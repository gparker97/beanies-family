/**
 * The route-permission map (`utils/routeAccess`) and the Who Owns What predicate it uses.
 *
 * `canMemberSeeWhoOwnsWhat` is the ONE rule: grown-ups always, a child only when a grown-up
 * turned it on (or made them a pod manager), pets never, and no member fails closed. An ABSENT
 * flag reads OFF, which is what hides the feature from every existing child with no migration.
 */
import { describe, it, expect } from 'vitest';
import { canMemberSeeWhoOwnsWhat } from '@/composables/useMemberInfo';
import { ROUTE_REQUIREMENTS, failedRequirement, routeRequirements } from '@/utils/routeAccess';
import type { FamilyMember } from '@/types/models';

function member(over: Partial<FamilyMember>): FamilyMember {
  return { id: 'm', name: 'M', role: 'member', ageGroup: 'adult', ...over } as FamilyMember;
}

describe('canMemberSeeWhoOwnsWhat: the truth table', () => {
  it.each([
    ['the owner', member({ role: 'owner' }), true],
    [
      'an owner with a stale child ageGroup (owner is always a grown-up)',
      member({ role: 'owner', ageGroup: 'child' }),
      true,
    ],
    ['a grown-up member', member({}), true],
    [
      'a grown-up with the flag stored false (never stored for adults; ignored)',
      member({ canViewWhoOwnsWhat: false }),
      true,
    ],
    ['a child with NO stored flag (every existing child)', member({ ageGroup: 'child' }), false],
    [
      'a child a grown-up turned it on for',
      member({ ageGroup: 'child', canViewWhoOwnsWhat: true }),
      true,
    ],
    ['a child with it turned off', member({ ageGroup: 'child', canViewWhoOwnsWhat: false }), false],
    [
      'a child pod manager (manage implies everything)',
      member({ ageGroup: 'child', canManagePod: true }),
      true,
    ],
    ['a pet', member({ isPet: true }), false],
    [
      'a pet with the flag somehow set',
      member({ isPet: true, ageGroup: 'child', canViewWhoOwnsWhat: true }),
      false,
    ],
    ['no member (the wall, an unsettled roster)', null, false],
    ['undefined (currentMember during boot)', undefined, false],
  ] as const)('%s', (_label, m, expected) => {
    expect(canMemberSeeWhoOwnsWhat(m)).toBe(expected);
  });
});

describe('ROUTE_REQUIREMENTS', () => {
  it('requiresFinance keeps the guard rule exactly: owner, pod manager or the finance flag', () => {
    const fin = ROUTE_REQUIREMENTS.requiresFinance;
    expect(fin(member({ role: 'owner' }))).toBe(true);
    expect(fin(member({ canManagePod: true }))).toBe(true);
    expect(fin(member({ canViewFinances: true }))).toBe(true);
    expect(fin(member({ canViewFinances: false }))).toBe(false);
    expect(fin(member({ ageGroup: 'child' }))).toBe(false);
  });

  it('every predicate is null-safe and fails closed', () => {
    for (const predicate of Object.values(ROUTE_REQUIREMENTS)) {
      expect(predicate(null)).toBe(false);
      expect(predicate(undefined)).toBe(false);
    }
  });

  it('routeRequirements reads the meta flags; failedRequirement names the first one failed', () => {
    expect(routeRequirements({})).toEqual([]);
    expect(routeRequirements({ requiresWhoOwnsWhat: true })).toEqual(['requiresWhoOwnsWhat']);
    expect(routeRequirements({ requiresFinance: false })).toEqual([]);
    const child = member({ ageGroup: 'child' });
    expect(failedRequirement(['requiresWhoOwnsWhat'], child)).toBe('requiresWhoOwnsWhat');
    expect(failedRequirement(['requiresWhoOwnsWhat'], member({}))).toBeNull();
    expect(failedRequirement([], child)).toBeNull();
  });

  it('requiresAdult: the owner and adult members pass; a child or a pet fails (Plan route)', () => {
    const adult = ROUTE_REQUIREMENTS.requiresAdult;
    expect(adult(member({ role: 'owner' }))).toBe(true);
    expect(adult(member({}))).toBe(true);
    expect(adult(member({ ageGroup: 'child' }))).toBe(false);
    expect(failedRequirement(['requiresAdult'], member({ ageGroup: 'child' }))).toBe(
      'requiresAdult'
    );
    expect(routeRequirements({ requiresAdult: true })).toEqual(['requiresAdult']);
  });
});
