/**
 * The two composable choke points that name a Who Owns What card outside the page:
 *  - `useTodoCardLink().resolveCardLink` (the to-do chip, "Made by", Linked Card, Repeats,
 *    the reminders roster) returns null,
 *  - `useCardDefaultHint().holdsHint` ("{name} holds {card} in Who Owns What." in the meal
 *    edit, the new-list sheet and the magic to-do drawer) returns '',
 * for a viewer who may not see Who Owns What (`responsibilityStore.canView`), and the same
 * values as before for one who may. The default holder itself (`holderFor`) is data and still
 * applies.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, currentLanguage: { value: 'en' } }),
}));
vi.mock('@/composables/useMemberInfo', () => ({
  useMemberInfo: () => ({ getMemberName: (id: string) => (id === 'm-dad' ? 'Dad' : '') }),
}));

const TOOTH = {
  id: 'tooth',
  custom: { name: 'Tooth Fairy Duty', emoji: '🦷' },
  splitMode: 'single',
  parts: [{ key: 'main', holderId: 'm-dad' }],
  state: null,
};
const store = vi.hoisted(() => ({ canView: true }));
vi.mock('@/stores/responsibilityStore', () => ({
  useResponsibilityStore: () => ({
    get canView() {
      return store.canView;
    },
    cardById: (id: string) => (id === 'tooth' ? TOOTH : undefined),
    defaultHolderFor: () => ({ memberId: 'm-dad', cardId: 'tooth' }),
  }),
}));

import { useTodoCardLink } from '@/composables/useTodoCardLink';
import { useCardDefaultHint } from '@/composables/useCardDefaultHint';

const target = { kind: 'listTemplate', key: 'grocery' } as const;

beforeEach(() => {
  setActivePinia(createPinia());
  store.canView = true;
});

describe('resolveCardLink', () => {
  it('names the card for a viewer who may see Who Owns What', () => {
    expect(useTodoCardLink().resolveCardLink({ cardId: 'tooth', cardPartKey: 'main' })).toEqual({
      cardId: 'tooth',
      name: 'Tooth Fairy Duty',
      emoji: '🦷',
      partCaption: '',
      holderName: 'Dad',
    });
  });

  it('is null for a viewer who may not, so no surface names the card', () => {
    store.canView = false;
    expect(useTodoCardLink().resolveCardLink({ cardId: 'tooth', cardPartKey: 'main' })).toBeNull();
  });
});

describe('holdsHint', () => {
  it('explains the default for a viewer who may see Who Owns What', () => {
    expect(useCardDefaultHint().holdsHint(target)).toBe('whoOwnsWhat.default.holds');
  });

  it("is '' for a viewer who may not, while the default holder still applies", () => {
    store.canView = false;
    const { holdsHint, holderFor } = useCardDefaultHint();
    expect(holdsHint(target)).toBe('');
    expect(holdsHint(target, 'm-dad')).toBe('');
    expect(holderFor(target)).toEqual({ memberId: 'm-dad', cardId: 'tooth' });
  });
});
