/**
 * PhotoThumbnail: anything that is not an image draws the document tile with its short type,
 * and never asks the store for an image URL; an image still does.
 */
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PhotoThumbnail from '../PhotoThumbnail.vue';

const STRINGS: Record<string, string> = {
  'photos.document.tile': '{type} document',
  'photos.document.tileNamed': '{type} document: {name}',
  'photos.document.generic': 'File',
  'photos.document.genericNamed': 'File: {name}',
};
vi.mock('@/composables/useTranslation', () => ({
  // eslint-disable-next-line security/detect-object-injection -- test fixture
  useTranslation: () => ({ t: (key: string) => STRINGS[key] ?? key }),
}));

const store = vi.hoisted(() => ({
  photos: {} as Record<string, { mime: string; fileName?: string }>,
  getPublicUrl: vi.fn((id: string) => `https://example.test/${id}`),
  isUnresolved: vi.fn(() => false),
  markUnresolved: vi.fn(),
}));
vi.mock('@/stores/photoStore', () => ({ usePhotoStore: () => store }));

function mountThumb(photoId: string) {
  return mount(PhotoThumbnail, {
    props: { photoId },
    global: { stubs: { BeanieIcon: true, BeanieSpinner: true } },
  });
}

beforeEach(() => {
  store.getPublicUrl.mockClear();
  store.photos = {
    doc: {
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      fileName: 'packing list.docx',
    },
    pdf: { mime: 'application/pdf', fileName: 'tickets.pdf' },
    odd: { mime: 'application/x-unknown' },
    oddNamed: { mime: 'application/x-unknown', fileName: 'notes' },
    img: { mime: 'image/jpeg' },
  };
});

describe('PhotoThumbnail', () => {
  it('draws a document as the tile with its type, and requests no image URL', () => {
    const w = mountThumb('doc');
    const tile = w.find('[role="img"]');
    expect(tile.exists()).toBe(true);
    expect(tile.text()).toContain('DOCX');
    expect(tile.attributes('aria-label')).toBe('DOCX document: packing list.docx');
    expect(tile.attributes('title')).toBe('packing list.docx');
    expect(w.find('img').exists()).toBe(false);
    expect(store.getPublicUrl).not.toHaveBeenCalled();
  });

  it('draws a PDF as the tile too', () => {
    const w = mountThumb('pdf');
    expect(w.find('[role="img"]').text()).toContain('PDF');
    expect(store.getPublicUrl).not.toHaveBeenCalled();
  });

  it('falls back to the generic label for a type it cannot name', () => {
    const w = mountThumb('odd');
    const tile = w.find('[role="img"]');
    expect(tile.text()).toContain('File');
    expect(tile.attributes('aria-label')).toBe('File');
    expect(store.getPublicUrl).not.toHaveBeenCalled();
  });

  it('names a generic file plainly, "File: <name>"', () => {
    const w = mountThumb('oddNamed');
    expect(w.find('[role="img"]').attributes('aria-label')).toBe('File: notes');
  });

  it('still loads an image through the store', async () => {
    const w = mountThumb('img');
    await w.vm.$nextTick();
    expect(store.getPublicUrl).toHaveBeenCalledWith('img', 'thumb');
    expect(w.find('img').attributes('src')).toBe('https://example.test/img');
    expect(w.find('[role="img"]').exists()).toBe(false);
  });
});
