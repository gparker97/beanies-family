import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import ContactText from '../ContactText.vue';

const logEvent = vi.hoisted(() => vi.fn());
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent }));

function mountInParent(props: { text: string; kind?: 'phone' | 'email' | 'auto' }) {
  const parentClick = vi.fn();
  const wrapper = mount({
    components: { ContactText },
    setup: () => ({ props, parentClick }),
    template: '<div data-testid="parent" @click="parentClick"><ContactText v-bind="props" /></div>',
  });
  return { wrapper, parentClick };
}

describe('ContactText', () => {
  beforeEach(() => logEvent.mockClear());

  it('renders a phone link', () => {
    const { wrapper } = mountInParent({ text: '+65 9123 4567', kind: 'phone' });
    const a = wrapper.get('a');
    expect(a.attributes('href')).toBe('tel:+6591234567');
    expect(a.attributes('target')).toBeUndefined();
    expect(a.text()).toBe('+65 9123 4567');
  });

  it('renders an email link', () => {
    const { wrapper } = mountInParent({ text: 'a+b@x.sg', kind: 'email' });
    expect(wrapper.get('a').attributes('href')).toBe('mailto:a%2Bb@x.sg');
  });

  it('links both parts of mixed text and keeps the text', () => {
    const { wrapper } = mountInParent({ text: 'Coach Lee 9123 4567 or lee@club.sg' });
    const links = wrapper.findAll('a');
    expect(links.map((l) => l.attributes('href'))).toEqual(['tel:91234567', 'mailto:lee@club.sg']);
    expect(wrapper.text()).toBe('Coach Lee 9123 4567 or lee@club.sg');
  });

  it('stays plain when nothing is a contact', () => {
    expect(mountInParent({ text: 'Mon 3-4pm' }).wrapper.find('a').exists()).toBe(false);
    expect(mountInParent({ text: 'call me', kind: 'phone' }).wrapper.find('a').exists()).toBe(
      false
    );
    expect(mountInParent({ text: 'nope', kind: 'email' }).wrapper.text()).toBe('nope');
  });

  it('does not bubble the click, and logs only the kind', async () => {
    const { wrapper, parentClick } = mountInParent({ text: 'lee@club.sg' });
    await wrapper.get('a').trigger('click');
    expect(parentClick).not.toHaveBeenCalled();
    expect(logEvent).toHaveBeenCalledTimes(1);
    expect(logEvent).toHaveBeenCalledWith({
      level: 'info',
      surface: 'contact-link',
      message: 'contact link tapped',
      context: { kind: 'email' },
    });
  });

  it('lets a click on plain text through to the parent', async () => {
    const { wrapper, parentClick } = mountInParent({ text: 'Coach Lee' });
    await wrapper.get('[data-testid=parent]').trigger('click');
    expect(parentClick).toHaveBeenCalledTimes(1);
  });
});
