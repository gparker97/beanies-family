import { mount } from '@vue/test-utils';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { ReleaseNote } from '@/content/release-notes';
import type { AppNotification } from '@/types/notifications';

const { push, close, openExternal, getReleaseNote } = vi.hoisted(() => ({
  push: vi.fn(),
  close: vi.fn(),
  openExternal: vi.fn(),
  getReleaseNote: vi.fn(),
}));

vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ push, currentRoute: { value: { fullPath: '/nook' } } }),
}));
vi.mock('@/stores/notificationsStore', () => ({ useNotificationsStore: () => ({ close }) }));
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('@/composables/useBeanieText', () => ({
  useBeanieText: () => ({ txt: (v: { en: string; beanie: string }) => v.en }),
}));
vi.mock('@/utils/openExternal', () => ({ openExternal }));
vi.mock('@/utils/marketing', () => ({ MARKETING_URL: 'https://beanies.family' }));
vi.mock('@/content/release-notes', () => ({ getReleaseNote }));
// "Try it" shows only where this member can go; the paths in `blocked` are not reachable.
const blocked = vi.hoisted(() => new Set<string>());
vi.mock('@/composables/useRouteAccess', () => ({
  useRouteAccess: () => ({ canReach: (path: string) => !blocked.has(path) }),
}));

import WhatsNewBody from '../WhatsNewBody.vue';

const bilingual = (s: string) => ({ en: s, beanie: s.toLowerCase() });

const base: ReleaseNote = { version: '2026.05.27', date: '2026-05-27', month: '27 may 2026' };

const single: ReleaseNote = {
  ...base,
  summary: bilingual('Notifications are here!'),
  features: [
    {
      icon: '🔔',
      title: bilingual('Notifications are here!'),
      description: bilingual('A bell that keeps track of what needs you.'),
    },
  ],
};

const multi: ReleaseNote = {
  ...base,
  features: [
    {
      title: bilingual('More room'),
      description: bilingual('The calendar sits flush.'),
      tryItRoute: '/activities',
    },
    { title: bilingual('Update notes'), description: bilingual('Every update leaves a note.') },
    { title: bilingual('A gift'), description: bilingual('Updates feel like a celebration.') },
  ],
};

const note: AppNotification = {
  id: 'whats-new:2026.05.27',
  kind: 'whats-new',
  title: '27 may 2026',
  occurredAt: '2026-05-27T00:00:00.000Z',
  sourceId: '2026.05.27',
  read: false,
};

beforeEach(() => {
  getReleaseNote.mockReset();
  blocked.clear();
});

describe('WhatsNewBody — headline + detail blocks', () => {
  it('single feature: centred block with lead emoji, headline + detail, no update count', () => {
    getReleaseNote.mockReturnValue(single);
    const w = mount(WhatsNewBody, { props: { notification: note } });
    expect(w.find('.wn-list.single').exists()).toBe(true);
    expect(w.find('.wn-item-emoji').text()).toBe('🔔');
    expect(w.find('.wn-item-title').text()).toBe('Notifications are here!');
    expect(w.find('.wn-item-desc').text()).toContain('keeps track of what needs you');
    expect(w.find('.wn-message').exists()).toBe(false);
    expect(w.find('.wn-kick').text()).not.toContain('whatsNew.updateCount');
  });

  it('multiple features: a beanstalk list (no single class), one block each, with the update count', () => {
    getReleaseNote.mockReturnValue(multi);
    const w = mount(WhatsNewBody, { props: { notification: note } });
    const list = w.find('.wn-list');
    expect(list.exists()).toBe(true);
    expect(list.classes()).not.toContain('single');
    expect(w.findAll('.wn-item')).toHaveLength(3);
    expect(w.find('.wn-item-emoji').exists()).toBe(false);
    expect(w.find('.wn-kick').text()).toContain('whatsNew.updateCount');
  });

  it('summary-only release (no features): falls back to the centred message', () => {
    getReleaseNote.mockReturnValue({
      ...base,
      summary: bilingual('Minor fixes and improvements.'),
    });
    const w = mount(WhatsNewBody, { props: { notification: note } });
    expect(w.find('.wn-message').text()).toBe('Minor fixes and improvements.');
    expect(w.find('.wn-list').exists()).toBe(false);
  });

  it('a feature with tryItRoute renders "try it" and navigates + closes the drawer on click', async () => {
    getReleaseNote.mockReturnValue(multi);
    const w = mount(WhatsNewBody, { props: { notification: note } });
    const tryIt = w.find('.wn-tryit');
    expect(tryIt.exists()).toBe(true);
    await tryIt.trigger('click');
    expect(close).toHaveBeenCalled();
    // The push follows the drawer's history pop (`pushFromDrawer`).
    window.dispatchEvent(new PopStateEvent('popstate'));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/activities'));
  });

  it('hides "try it" for a route this member cannot reach, and keeps the note itself', () => {
    getReleaseNote.mockReturnValue(multi);
    blocked.add('/activities');
    const w = mount(WhatsNewBody, { props: { notification: note } });
    expect(w.find('.wn-tryit').exists()).toBe(false);
    expect(w.text()).toContain('More room');
  });

  it('the primary Done button closes the panel', async () => {
    getReleaseNote.mockReturnValue(single);
    const w = mount(WhatsNewBody, { props: { notification: note } });
    const done = w.find('.wn-done');
    expect(done.exists()).toBe(true);
    await done.trigger('click');
    expect(close).toHaveBeenCalled();
  });

  it('"see all updates" opens the marketing whats-new page externally', async () => {
    getReleaseNote.mockReturnValue(single);
    const w = mount(WhatsNewBody, { props: { notification: note } });
    await w.find('.wn-seeall').trigger('click');
    expect(openExternal).toHaveBeenCalledWith('https://beanies.family/help/whats-new');
  });

  it('a feature cta renders a button that opens the external href in a new tab', async () => {
    const HREF = 'https://beanies.family/help/security/magic';
    getReleaseNote.mockReturnValue({
      ...base,
      features: [
        {
          title: bilingual('Magic'),
          description: bilingual('Let beanies read your stuff.'),
          cta: { label: bilingual('Learn more about magic beans'), href: HREF },
        },
      ],
    });
    const w = mount(WhatsNewBody, { props: { notification: note } });
    const cta = w.find('.wn-tryit');
    expect(cta.exists()).toBe(true);
    expect(cta.text()).toContain('Learn more about magic beans');
    await cta.trigger('click');
    expect(openExternal).toHaveBeenCalledWith(HREF);
  });

  it('a descriptionLink turns the matching phrase into an inline external link', async () => {
    const HREF = 'https://beanies.family/help/security/magic';
    getReleaseNote.mockReturnValue({
      ...base,
      features: [
        {
          title: bilingual('Magic'),
          description: bilingual(
            'Nothing is sent first, and you can read how it stays secure here.'
          ),
          descriptionLink: { phrase: bilingual('how it stays secure'), href: HREF },
        },
      ],
    });
    const w = mount(WhatsNewBody, { props: { notification: note } });
    const link = w.find('.wn-inline-link');
    expect(link.exists()).toBe(true);
    expect(link.text()).toBe('how it stays secure');
    expect(w.find('.wn-item-desc').text()).toContain('Nothing is sent first');
    await link.trigger('click');
    expect(openExternal).toHaveBeenCalledWith(HREF);
  });

  it('a descriptionLink whose phrase is absent degrades to plain text (no link)', () => {
    getReleaseNote.mockReturnValue({
      ...base,
      features: [
        {
          title: bilingual('Magic'),
          description: bilingual('A plain sentence.'),
          descriptionLink: { phrase: bilingual('not present'), href: 'https://x' },
        },
      ],
    });
    const w = mount(WhatsNewBody, { props: { notification: note } });
    expect(w.find('.wn-inline-link').exists()).toBe(false);
    expect(w.find('.wn-item-desc').text()).toBe('A plain sentence.');
  });
});
