/**
 * BeanPermissionsPanel: the bean page's permissions card (2026-12-10).
 *
 * Stateless: the switches come from the store's member, a tap sends ONE patch of only the
 * changed keys, every switch is locked while it is in flight, and a failed save (`null`) leaves
 * the switch as stored with no toast of its own (the store already toasted and reported).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import BeanPermissionsPanel from '@/components/pod/BeanPermissionsPanel.vue';
import type { FamilyMember } from '@/types/models';

const canManagePod = ref(true);
const updateMember = vi.fn();
const showToast = vi.fn();

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/composables/usePermissions', () => ({
  usePermissions: () => ({ canManagePod }),
}));
vi.mock('@/stores/familyStore', () => ({
  useFamilyStore: () => ({ updateMember }),
}));
vi.mock('@/composables/useToast', () => ({
  showToast: (...args: unknown[]) => showToast(...args),
}));

const child: FamilyMember = {
  id: 'kid',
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

const mountPanel = (member: FamilyMember) => mount(BeanPermissionsPanel, { props: { member } });

const sw = (w: ReturnType<typeof mountPanel>, key: string) =>
  w.find(`[data-testid="member-permission-${key}"]`);

beforeEach(() => {
  canManagePod.value = true;
  updateMember.mockReset();
  showToast.mockReset();
});

describe('BeanPermissionsPanel', () => {
  it('shows the card to a pod manager looking at a child', () => {
    expect(mountPanel(child).find('[data-testid="member-permissions-card"]').exists()).toBe(true);
  });

  it('is hidden from someone who cannot manage the pod', () => {
    canManagePod.value = false;
    expect(mountPanel(child).html()).not.toContain('member-permissions-card');
  });

  it('is hidden for a pet and for the owner', () => {
    expect(mountPanel({ ...child, isPet: true }).html()).not.toContain('member-permissions-card');
    expect(mountPanel({ ...child, role: 'owner', ageGroup: 'adult' }).html()).not.toContain(
      'member-permissions-card'
    );
  });

  it('sends one patch with only the tapped key, then a quiet saved toast', async () => {
    updateMember.mockResolvedValue({ ...child, canViewWhoOwnsWhat: true });
    const w = mountPanel(child);
    await sw(w, 'canViewWhoOwnsWhat').trigger('click');
    await flushPromises();
    expect(updateMember).toHaveBeenCalledTimes(1);
    expect(updateMember).toHaveBeenCalledWith('kid', { canViewWhoOwnsWhat: true });
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith('success', 'memberPermissions.saved');
  });

  it('manage on for a child is still one patch, carrying every key that changed', async () => {
    updateMember.mockResolvedValue(child);
    const w = mountPanel(child);
    await sw(w, 'canManagePod').trigger('click');
    await flushPromises();
    expect(updateMember).toHaveBeenCalledTimes(1);
    // canEditActivities was already on, so it is not re-sent. Who owns what is never part of
    // it: the manager flag already grants it, so nothing outlives turning manage off again.
    expect(updateMember).toHaveBeenCalledWith('kid', {
      canViewFinances: true,
      canManagePod: true,
    });
  });

  it('never stores who owns what for a grown-up, even when manage is turned on', async () => {
    updateMember.mockResolvedValue(child);
    const w = mountPanel({ ...child, ageGroup: 'adult' });
    expect(sw(w, 'canViewWhoOwnsWhat').exists()).toBe(false);
    await sw(w, 'canManagePod').trigger('click');
    await flushPromises();
    const patch = updateMember.mock.calls[0]![1] as Record<string, unknown>;
    expect('canViewWhoOwnsWhat' in patch).toBe(false);
  });

  it('locks every switch while the save is in flight', async () => {
    let resolve!: (v: FamilyMember | null) => void;
    updateMember.mockReturnValue(new Promise((r) => (resolve = r)));
    const w = mountPanel(child);
    await sw(w, 'canViewFinances').trigger('click');
    for (const s of w.findAll('[role="switch"]')) {
      expect(s.attributes('disabled')).toBeDefined();
    }
    resolve(child);
    await flushPromises();
    expect(sw(w, 'canViewFinances').attributes('disabled')).toBeUndefined();
  });

  it('a failed save (null) leaves the switch as stored and adds no toast of its own', async () => {
    updateMember.mockResolvedValue(null);
    const w = mountPanel(child);
    await sw(w, 'canViewWhoOwnsWhat').trigger('click');
    await flushPromises();
    expect(updateMember).toHaveBeenCalledTimes(1);
    expect(sw(w, 'canViewWhoOwnsWhat').attributes('aria-checked')).toBe('false');
    expect(w.find('[data-testid="member-permissions-heads-up"]').exists()).toBe(false);
    expect(showToast).not.toHaveBeenCalled();
  });
});
