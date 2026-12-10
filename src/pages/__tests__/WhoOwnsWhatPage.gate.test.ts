/**
 * Who Owns What paints nothing for a viewer who may not see it. The router and the live
 * route watch move such a viewer to No Access, but both wait for a resolved member, so the
 * page's own root gate is what keeps the deck (the 81 built-in cards, tooth fairy included)
 * off the screen for a session that has not resolved one.
 */
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { reactive, type Ref } from 'vue';

const gate = vi.hoisted(() => ({ allowed: undefined as unknown as Ref<boolean> }));

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
});

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('@/composables/useToast', () => ({ showToast: vi.fn(() => 1), dismissToast: vi.fn() }));
vi.mock('@/composables/useConfirm', () => ({ confirm: vi.fn(), confirmChoice: vi.fn() }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));
vi.mock('@/composables/usePermissions', async () => {
  const vue = await import('vue');
  gate.allowed = vue.ref(false);
  const yes = vue.ref(true);
  return {
    usePermissions: () => ({
      isOwner: yes,
      canManagePod: yes,
      canViewFinances: yes,
      canEditActivities: yes,
      canViewWhoOwnsWhat: gate.allowed,
      isAdult: yes,
      rosterLoaded: yes,
    }),
  };
});
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock('@/stores/familyStore', () => ({
  useFamilyStore: () => ({ members: [], sortedHumans: [] }),
}));
const stats = { total: 2, deck: 1, held: 1, waiting: 0, skipped: 0, unsorted: 1, splitCount: 0 };
const store = reactive({
  canDeal: false,
  isLoaded: true,
  isFirstDeal: false,
  resolved: [],
  viewerCards: [],
  stats,
  viewerStats: stats,
  customCount: 0,
  rhythmWeeks: 4,
  moves: [],
  checkIns: [],
  cardById: () => undefined,
  viewerCardById: () => undefined,
  load: vi.fn(),
});
vi.mock('@/stores/responsibilityStore', () => ({ useResponsibilityStore: () => store }));

import WhoOwnsWhatPage from '@/pages/WhoOwnsWhatPage.vue';

enableAutoUnmount(afterEach);

const mountPage = () =>
  mount(WhoOwnsWhatPage, {
    global: {
      stubs: {
        OverflowMenu: true,
        PageWelcomeSubtitle: true,
        TogglePillGroup: { template: '<div data-testid="who-owns-what-views" />' },
        AddEntityButton: true,
        SheetExportActions: true,
        DeckOverview: { template: '<div data-testid="deck-overview" />' },
        FirstDealEmptyState: true,
        DeckGrid: { template: '<div data-testid="deck-grid" />' },
        CardViewDrawer: true,
        CardEditDrawer: true,
        CheckInDrawer: true,
      },
    },
  });

describe('WhoOwnsWhatPage viewer gate', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    gate.allowed.value = false;
  });

  it('paints nothing for a viewer who may not see Who Owns What', () => {
    const w = mountPage();
    expect(w.find('[data-testid]').exists()).toBe(false);
    expect(w.text()).toBe('');
  });

  it('paints the page once the viewer is allowed, and clears it again on revoke', async () => {
    const w = mountPage();
    gate.allowed.value = true;
    await w.vm.$nextTick();
    expect(w.find('[data-testid="who-owns-what-views"]').exists()).toBe(true);

    gate.allowed.value = false;
    await w.vm.$nextTick();
    expect(w.find('[data-testid]').exists()).toBe(false);
  });
});
