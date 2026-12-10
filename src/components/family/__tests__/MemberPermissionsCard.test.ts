/**
 * MemberPermissionsCard: the shared "What {name} can see and do" card (2026-12-10).
 *
 * Pins the rules that live in the card so neither host can get them wrong: the who-owns-what
 * row is a child's only, the heads-up note follows that switch, manage-implies-all turns on
 * only the rows the card shows, and the owner's rows cannot change.
 */
import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import MemberPermissionsCard, {
  permissionValuesOf,
  type PermissionValues,
} from '@/components/family/MemberPermissionsCard.vue';
import type { FamilyMember } from '@/types/models';

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const OFF: PermissionValues = {
  canViewWhoOwnsWhat: false,
  canViewFinances: false,
  canEditActivities: false,
  canManagePod: false,
};

interface CardProps {
  name?: string;
  isChild?: boolean;
  isOwnerMember?: boolean;
  modelValue?: PermissionValues;
  variant?: 'form' | 'panel';
  busy?: boolean;
}

function mountCard(props: CardProps = {}) {
  return mount(MemberPermissionsCard, {
    props: {
      name: 'Mia',
      isChild: true,
      modelValue: OFF,
      variant: 'form',
      ...props,
    },
  });
}

const sw = (w: ReturnType<typeof mountCard>, key: keyof PermissionValues) =>
  w.find(`[data-testid="member-permission-${key}"]`);

function lastEmit(w: ReturnType<typeof mountCard>): PermissionValues {
  const events = w.emitted('update:modelValue')!;
  return events[events.length - 1]![0] as PermissionValues;
}

describe('MemberPermissionsCard', () => {
  it('shows the who-owns-what row for a child, first, with all four rows', () => {
    const w = mountCard({ isChild: true });
    const ids = w
      .findAll('[role="switch"]')
      .map((s) => s.attributes('data-testid'))
      .filter(Boolean);
    expect(ids).toEqual([
      'member-permission-canViewWhoOwnsWhat',
      'member-permission-canViewFinances',
      'member-permission-canEditActivities',
      'member-permission-canManagePod',
    ]);
    expect(w.text()).toContain('memberPermissions.whoOwnsWhat.desc');
  });

  it('never renders the who-owns-what row for a grown-up', () => {
    const w = mountCard({ isChild: false });
    expect(sw(w, 'canViewWhoOwnsWhat').exists()).toBe(false);
    expect(w.findAll('[role="switch"]')).toHaveLength(3);
  });

  it('shows the heads-up note only while who-owns-what is on', async () => {
    const w = mountCard();
    expect(w.find('[data-testid="member-permissions-heads-up"]').exists()).toBe(false);

    await sw(w, 'canViewWhoOwnsWhat').trigger('click');
    expect(lastEmit(w)).toEqual({ ...OFF, canViewWhoOwnsWhat: true });

    await w.setProps({ modelValue: lastEmit(w) });
    const note = w.find('[data-testid="member-permissions-heads-up"]');
    expect(note.exists()).toBe(true);
    expect(note.text()).toContain('memberPermissions.headsUp.lead');
    expect(note.text()).toContain('memberPermissions.headsUp.body');
  });

  it('manage on for a child never stores who owns what (the manager flag already grants it)', async () => {
    const w = mountCard({ isChild: true });
    await sw(w, 'canManagePod').trigger('click');
    expect(lastEmit(w)).toEqual({
      canViewWhoOwnsWhat: false,
      canViewFinances: true,
      canEditActivities: true,
      canManagePod: true,
    });
  });

  it('manage on for a grown-up turns on only the rendered rows, never who owns what', async () => {
    const w = mountCard({ isChild: false });
    await sw(w, 'canManagePod').trigger('click');
    expect(lastEmit(w)).toEqual({
      canViewWhoOwnsWhat: false,
      canViewFinances: true,
      canEditActivities: true,
      canManagePod: true,
    });
  });

  it('while manage is on, the other rows show on and are locked, whatever is stored', () => {
    // A child manager whose stored who-owns-what flag is false still has it (the predicate
    // grants it), so the card must show what is effectively true.
    const w = mountCard({ modelValue: { ...OFF, canManagePod: true } });
    for (const key of ['canViewWhoOwnsWhat', 'canViewFinances', 'canEditActivities'] as const) {
      expect(sw(w, key).attributes('aria-checked')).toBe('true');
      expect(sw(w, key).attributes('disabled')).toBeDefined();
    }
    expect(sw(w, 'canManagePod').attributes('disabled')).toBeUndefined();
  });

  it('locks every row on for the owner, and a tap emits nothing', async () => {
    const w = mountCard({ isChild: false, isOwnerMember: true });
    for (const s of w.findAll('[role="switch"]')) {
      expect(s.attributes('aria-checked')).toBe('true');
      expect(s.attributes('disabled')).toBeDefined();
    }
    await sw(w, 'canViewFinances').trigger('click');
    expect(w.emitted('update:modelValue')).toBeUndefined();
  });

  it('locks every row while busy', () => {
    const w = mountCard({ busy: true });
    for (const s of w.findAll('[role="switch"]')) {
      expect(s.attributes('disabled')).toBeDefined();
    }
  });

  it('falls back to a neutral title before a name is typed', () => {
    expect(mountCard({ name: '  ' }).text()).toContain('memberPermissions.titleUnnamed');
    expect(mountCard({ name: 'Mia' }).text()).toContain('memberPermissions.title');
  });

  it('uses the panel subtitle and a section heading in the panel variant', () => {
    const w = mountCard({ variant: 'panel' });
    expect(w.text()).toContain('memberPermissions.subtitle.panel');
    expect(w.find('h2').exists()).toBe(true);
  });
});

describe('permissionValuesOf', () => {
  const base: FamilyMember = {
    id: 'm1',
    name: 'Mia',
    email: 'x@temp.beanies.family',
    gender: 'female',
    ageGroup: 'child',
    role: 'member',
    color: '#3b82f6',
    requiresPassword: true,
    canViewFinances: false,
    canEditActivities: true,
    canManagePod: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  it('reads an absent who-owns-what flag as OFF for a child (the retroactive default)', () => {
    expect(permissionValuesOf(base).canViewWhoOwnsWhat).toBe(false);
    expect(permissionValuesOf({ ...base, canViewWhoOwnsWhat: true }).canViewWhoOwnsWhat).toBe(true);
  });

  it("never surfaces a grown-up's leftover who-owns-what flag", () => {
    const adult = { ...base, ageGroup: 'adult' as const, canViewWhoOwnsWhat: true };
    expect(permissionValuesOf(adult).canViewWhoOwnsWhat).toBe(false);
  });

  it("reads the owner's flags as on", () => {
    const owner = { ...base, role: 'owner' as const, ageGroup: 'adult' as const };
    expect(permissionValuesOf(owner)).toMatchObject({
      canViewFinances: true,
      canEditActivities: true,
      canManagePod: true,
    });
  });
});
