/**
 * PhotoViewer: Escape goes through the app's Escape stack (#154), so one press closes only the
 * topmost layer; the arrow keys still step through the photos; the optional `#actions`
 * slot is drawn on the photo, read-only included; and a non-image document gets the
 * no-preview panel, saves under its stored name and type, and is never offered Replace.
 *
 * The Escape cases mount the REAL `BaseModal`: it is what puts the viewer on the stack (via
 * `useFullscreenOverlay`), so a stub would test nothing. They also pin that the viewer is ONE
 * layer, not two (it once registered a token of its own on top of BaseModal's).
 */
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PhotoViewer from '../PhotoViewer.vue';
import {
  __resetEscapeCloseForTests,
  escapeLayerCount,
  useEscapeClose,
} from '@/composables/useEscapeClose';

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
const store = vi.hoisted(() => ({
  photos: {} as Record<string, { mime: string; fileName?: string; sizeBytes?: number }>,
  isUnresolved: vi.fn((_id: string) => false),
  getPublicUrl: vi.fn((id: string) => `https://example.test/${id}`),
  markUnresolved: vi.fn(),
  getFileBlob: vi.fn(),
  replacePhotoFile: vi.fn(),
}));
vi.mock('@/stores/photoStore', () => ({ usePhotoStore: () => store }));
const { deliverFile } = vi.hoisted(() => ({ deliverFile: vi.fn() }));
vi.mock('@/utils/deliverFile', () => ({ deliverFile }));
vi.mock('@/utils/pdfRender', () => ({ pdfToPageImages: vi.fn() }));

/** BaseModal's teleport and transitions are not under test: draw the body while open. */
const BaseModalStub = {
  name: 'BaseModal',
  props: ['open'],
  emits: ['close'],
  template: '<div v-if="open" class="modal"><slot /><slot name="footer" /></div>',
};

function mountViewer(props: Record<string, unknown> = {}, slots: Record<string, string> = {}) {
  return mount(PhotoViewer, {
    props: { open: true, photoIds: ['a', 'b', 'c'], readOnly: true, ...props },
    slots,
    global: { stubs: { BaseModal: BaseModalStub, BeanieIcon: true, BeanieSpinner: true } },
  });
}

/** The real BaseModal (teleported to <body>), so Escape runs through its stack registration. */
function mountWithRealModal(props: Record<string, unknown> = {}) {
  return mount(PhotoViewer, {
    props: { open: true, photoIds: ['a', 'b', 'c'], readOnly: true, ...props },
    global: { stubs: { BeanieIcon: true, BeanieSpinner: true } },
  });
}

const key = (k: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
const shownSrc = (w: ReturnType<typeof mountViewer>) => w.find('img').attributes('src');

beforeEach(() => {
  __resetEscapeCloseForTests();
  store.photos = {};
  store.isUnresolved.mockImplementation(() => false);
  store.getPublicUrl.mockClear();
  store.getFileBlob.mockReset();
  deliverFile.mockReset();
});

describe('PhotoViewer', () => {
  it('closes on one Escape, through BaseModal, as exactly one layer on the stack', async () => {
    const before = escapeLayerCount();
    const w = mountWithRealModal({ open: false });
    await w.setProps({ open: true });
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull();
    expect(escapeLayerCount()).toBe(before + 1);

    key('Escape');
    expect(w.emitted('close')).toHaveLength(1);

    // The parent closes it in answer: the stack is back where it started.
    await w.setProps({ open: false });
    expect(escapeLayerCount()).toBe(before);
    w.unmount();
  });

  it('one Escape closes only the viewer, not the layer it was opened over', async () => {
    // The layer underneath registered first (as the wall's scrapbook does), then the photo.
    const underneath = vi.fn();
    const wrapper = mount({
      setup() {
        useEscapeClose(ref(true), underneath);
        return {};
      },
      template: '<div />',
    });
    const w = mountWithRealModal({ open: false });
    await w.setProps({ open: true });

    key('Escape');
    expect(w.emitted('close')).toHaveLength(1);
    expect(underneath).not.toHaveBeenCalled();
    w.unmount();
    wrapper.unmount();
  });

  it('is not on the stack while closed', () => {
    const w = mountWithRealModal({ open: false });
    expect(escapeLayerCount()).toBe(0);
    key('Escape');
    expect(w.emitted('close')).toBeUndefined();
    w.unmount();
  });

  it('the arrow keys still step through the photos', async () => {
    // Opened after mount, as every caller does: the open watch resolves the first photo.
    const w = mountViewer({ open: false });
    await w.setProps({ open: true });
    expect(shownSrc(w)).toContain('/a');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await w.vm.$nextTick();
    expect(shownSrc(w)).toContain('/b');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await w.vm.$nextTick();
    expect(shownSrc(w)).toContain('/a');
    w.unmount();
  });

  it('draws the #actions slot on the photo, even read-only', () => {
    const w = mountViewer({ photoIds: ['a'] }, { actions: '<button class="act">go</button>' });
    expect(w.find('.act').exists()).toBe(true);
    w.unmount();
  });

  it('draws nothing extra without the slot and with a single photo', () => {
    const w = mountViewer({ photoIds: ['a'] });
    expect(w.find('.act').exists()).toBe(false);
    // No pips for one photo and no slot: the bottom stack is not drawn at all.
    expect(w.find('[style*="safe-area-inset-bottom"]').exists()).toBe(false);
    w.unmount();
  });

  describe('a non-image document', () => {
    const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    function mountDoc(props: Record<string, unknown> = {}) {
      store.photos = {
        doc: { mime: DOCX, fileName: 'packing list', sizeBytes: 2 * 1_048_576 },
      };
      return mountViewer({ photoIds: ['doc'], open: false, ...props });
    }

    it('shows the no-preview panel with name, type and size, and requests no image URL', async () => {
      const w = mountDoc();
      await w.setProps({ open: true });
      const panel = w.find('[data-testid="no-preview-panel"]');
      expect(panel.exists()).toBe(true);
      expect(panel.text()).toContain('packing list.docx');
      expect(panel.text()).toContain('DOCX');
      expect(panel.text()).toContain('2.0 MB');
      expect(panel.text()).toContain('photos.pdf.previewFailed');
      expect(w.find('img').exists()).toBe(false);
      expect(store.getPublicUrl).not.toHaveBeenCalled();
      expect(store.getFileBlob).not.toHaveBeenCalled();
      w.unmount();
    });

    it('the panel button saves with the stored name and type, never the blob type', async () => {
      store.getFileBlob.mockResolvedValue(new Blob(['x'], { type: 'application/octet-stream' }));
      const w = mountDoc();
      await w.setProps({ open: true });
      await w.find('[data-testid="no-preview-panel"] button').trigger('click');
      await flushPromises();
      expect(store.getFileBlob).toHaveBeenCalledWith('doc');
      expect(deliverFile).toHaveBeenCalledTimes(1);
      expect(deliverFile.mock.calls[0]![0]).toMatchObject({
        filename: 'packing list.docx',
        mimeType: DOCX,
        kind: 'document',
      });
      w.unmount();
    });

    it('a missing document is never offered Replace', async () => {
      store.isUnresolved.mockImplementation(() => true);
      const w = mountDoc({ readOnly: false });
      await w.setProps({ open: true });
      const labels = w.findAll('button').map((b) => b.text());
      expect(labels).not.toContain('photos.replace');
      expect(labels).toContain('action.close');
      w.unmount();
    });

    it('a missing image is still offered Replace', async () => {
      store.photos = { pic: { mime: 'image/jpeg' } };
      store.isUnresolved.mockImplementation(() => true);
      const w = mountViewer({ photoIds: ['pic'], open: false, readOnly: false });
      await w.setProps({ open: true });
      expect(w.findAll('button').map((b) => b.text())).toContain('photos.replace');
      w.unmount();
    });

    it('opens on the given index', async () => {
      store.photos = { pic: { mime: 'image/jpeg' }, doc: { mime: DOCX } };
      const w = mountViewer({ photoIds: ['doc', 'pic'], open: false, initialIndex: 1 });
      await w.setProps({ open: true });
      expect(shownSrc(w)).toContain('/pic');
      w.unmount();
    });
  });
});
