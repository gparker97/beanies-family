// @vitest-environment node
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
// ADR-032: the doc lives in the worker; drive the REAL inline backend (docClient
// → applyAndProject → projection) on the main thread and seed via set ops.
import { installInlineBackend } from '@/services/automerge/worker/__tests__/inlineHarness';
import { mutate } from '@/services/automerge/worker/docClient';

// Minimal window / navigator stubs (same as photoStore.test.ts).
if (typeof globalThis.navigator === 'undefined') {
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: true } as unknown as Navigator,
    writable: true,
    configurable: true,
  });
}
if (typeof globalThis.window === 'undefined') {
  Object.defineProperty(globalThis, 'window', {
    value: {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as Window,
    writable: true,
    configurable: true,
  });
}

vi.mock('@/services/google/googleAuth', () => ({
  requestAccessToken: vi.fn().mockResolvedValue('mock-token'),
}));

const driveMocks = vi.hoisted(() => {
  class DriveFileNotFoundError extends Error {
    readonly status: number;
    constructor(message: string, status: number) {
      super(message);
      this.name = 'DriveFileNotFoundError';
      this.status = status;
    }
  }
  class DriveApiError extends DriveFileNotFoundError {}
  return {
    createFile: vi.fn(),
    deleteFile: vi.fn(),
    deletePermission: vi.fn(async () => undefined),
    downloadFileBlob: vi.fn(),
    findOrCreateFolder: vi.fn(),
    getFileMetadata: vi.fn(),
    listFilePermissions: vi.fn(async () => []),
    listFilesInFolder: vi.fn(async () => []),
    setPublicLinkPermission: vi.fn(async () => undefined),
    DriveApiError,
    DriveFileNotFoundError,
  };
});

vi.mock('@/services/google/driveService', () => ({
  createFile: driveMocks.createFile,
  deleteFile: driveMocks.deleteFile,
  deletePermission: driveMocks.deletePermission,
  downloadFileBlob: driveMocks.downloadFileBlob,
  findOrCreateFolder: driveMocks.findOrCreateFolder,
  getFileMetadata: driveMocks.getFileMetadata,
  listFilePermissions: driveMocks.listFilePermissions,
  listFilesInFolder: driveMocks.listFilesInFolder,
  setPublicLinkPermission: driveMocks.setPublicLinkPermission,
  DriveApiError: driveMocks.DriveApiError,
  DriveFileNotFoundError: driveMocks.DriveFileNotFoundError,
}));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));
// The document write gate reads the persisted update floor; drive it per test.
const floorGate = vi.hoisted(() => ({ verdict: 'open' as 'open' | 'closed' | 'unknown' }));
vi.mock('@/services/appUpdate/updateFloorStore', () => ({
  floorVerdict: () => floorGate.verdict,
}));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));

vi.mock('@/services/photos/photoCompression', () => ({
  compress: vi.fn(async () => ({
    blob: new Blob([new Uint8Array([1])], { type: 'image/jpeg' }),
    width: 800,
    height: 600,
    mime: 'image/jpeg',
  })),
  CompressionError: class extends Error {},
}));

vi.mock('@/stores/syncStore', () => ({
  useSyncStore: () => ({ driveFileId: 'beanpod-file-1' }),
}));

vi.mock('@/stores/familyContextStore', () => ({
  useFamilyContextStore: () => ({ activeFamilyId: 'fam-usephotos-test' }),
}));
// `photoStore.activate` watches the family turning writable again (#95 R5.27).
vi.mock('@/stores/entitlementStore', () => ({
  useEntitlementStore: () => ({ isReadOnly: false }),
}));

// useToast / useTranslation return trivial stubs so we can count calls.
const toastCalls: Array<{
  type: string;
  title: string;
  options?: { surface?: string; context?: Record<string, unknown>; error?: unknown };
}> = [];
vi.mock('@/composables/useToast', () => {
  const showToast = (
    type: string,
    title: string,
    _message?: string,
    options?: { surface?: string; context?: Record<string, unknown>; error?: unknown }
  ) => toastCalls.push({ type, title, options });
  // `showToast` itself too: the read-only gate's one toast is the module export.
  return { useToast: () => ({ showToast }), showToast };
});
vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import { usePhotos, MAX_PHOTOS_PER_SET } from '../usePhotos';
import { setWriteGate } from '@/services/automerge/worker/writeGate';
import { logEvent } from '@/services/telemetry/logEvent';
import { reportError } from '@/utils/errorReporter';
import { ATTACHMENT_MAX_BYTES } from '@/utils/attachmentFilePolicy';
import { usePhotoStore } from '@/stores/photoStore';
import {
  __internals as queueInternals,
  deletePhotoQueueDatabase,
} from '@/services/sync/photoUploadQueue';

function setOnlineStatus(online: boolean): void {
  Object.defineProperty(globalThis.navigator, 'onLine', {
    configurable: true,
    get: () => online,
  });
}

function makeFile(name = 'photo.jpg', type = 'image/jpeg'): File {
  return new File([new Uint8Array([0xff])], name, { type });
}

describe('usePhotos', () => {
  const FAMILY_ID = 'fam-usephotos-test';

  beforeEach(async () => {
    toastCalls.length = 0;
    floorGate.verdict = 'open';
    vi.mocked(logEvent).mockClear();
    vi.mocked(reportError).mockClear();
    setActivePinia(createPinia());
    await installInlineBackend();
    setOnlineStatus(true);

    driveMocks.createFile.mockReset().mockResolvedValue({ fileId: 'drive-1', name: 'x' });
    driveMocks.deleteFile.mockReset().mockResolvedValue(undefined);
    driveMocks.downloadFileBlob.mockReset().mockResolvedValue(new Blob());
    driveMocks.findOrCreateFolder.mockReset().mockResolvedValue('folder-nested');
    driveMocks.getFileMetadata.mockReset().mockResolvedValue({ parents: ['folder-1'] });

    // Seed an activity that will own the photos.
    await mutate({
      op: 'set',
      collection: 'activities',
      id: 'act-1',
      entity: { id: 'act-1', photoIds: [] },
    });

    const store = usePhotoStore();
    await store.activate(FAMILY_ID);
  });

  afterEach(async () => {
    await queueInternals.reset();
    await deletePhotoQueueDatabase(FAMILY_ID);
  });

  it('add appends online uploads to the entity and returns their IDs', async () => {
    const photoIds = ref<string[]>([]);
    const { add, photos } = usePhotos({
      collection: 'activities',
      entityId: ref('act-1'),
      photoIds,
      updatePhotoIds: (ids) => {
        photoIds.value = ids;
      },
    });

    const ids = await add([makeFile('a.jpg'), makeFile('b.jpg')]);

    expect(ids).toHaveLength(2);
    // Both the Automerge doc AND the caller's photoIds ref should now
    // contain the new ids. Previously the composable only mutated
    // Automerge on add and left callers to re-read from the doc, but
    // form modals hold a local photoIds ref (so Save knows what to
    // persist) and that ref needs to sync — otherwise a just-uploaded
    // photo doesn't render until the drawer is closed + reopened.
    const actual = usePhotoStore().photos;
    expect(Object.keys(actual)).toHaveLength(2);
    expect(photoIds.value).toEqual(ids);
    expect(photos.value).toHaveLength(2);
  });

  it('read-only: the gate speaks once; usePhotos adds no toast and skips the rest of the batch', async () => {
    const photoIds = ref<string[]>([]);
    const updatePhotoIds = vi.fn();
    const { add, uploading } = usePhotos({
      collection: 'activities',
      entityId: ref('act-1'),
      photoIds,
      updatePhotoIds,
    });
    const addPhoto = vi.spyOn(usePhotoStore(), 'addPhoto');
    setWriteGate(() => ({ block: true, wouldBlock: true }));

    const ids = await add([makeFile('a.jpg'), makeFile('b.jpg')]);

    expect(ids).toEqual([]);
    expect(addPhoto).toHaveBeenCalledTimes(1);
    expect(driveMocks.createFile).not.toHaveBeenCalled();
    expect(updatePhotoIds).not.toHaveBeenCalled();
    // The only toast is the gate's own (one, info), never usePhotos' "upload failed".
    expect(toastCalls.map((c) => c.type)).toEqual(['info']);
    expect(reportError).not.toHaveBeenCalled();
    expect(uploading.value).toBe(0);
  });

  it('enforces the 4-photo cap', async () => {
    const photoIds = ref<string[]>(['p1', 'p2', 'p3', 'p4']);
    const { add, atCap, canAdd } = usePhotos({
      collection: 'activities',
      entityId: ref('act-1'),
      photoIds,
      updatePhotoIds: (ids) => {
        photoIds.value = ids;
      },
    });
    expect(atCap.value).toBe(true);
    expect(canAdd.value).toBe(false);
    const ids = await add([makeFile()]);
    expect(ids).toHaveLength(0);
    // Max-reached toast uses the pluralized copy for N > 1. Titles go
    // through the test's `t()` stub as-is (key + interpolation), so we
    // match by prefix to stay tolerant of the {n} substitution.
    expect(toastCalls.some((c) => c.title.startsWith('photos.maxReached'))).toBe(true);
  });

  it('stops adding once remaining slots are filled', async () => {
    const photoIds = ref<string[]>(['p1', 'p2', 'p3']);
    const { add } = usePhotos({
      collection: 'activities',
      entityId: ref('act-1'),
      photoIds,
      updatePhotoIds: (ids) => {
        photoIds.value = ids;
      },
    });
    const ids = await add([makeFile(), makeFile(), makeFile()]);
    expect(ids).toHaveLength(1); // only 1 slot left of 4
  });

  it('rejects a disallowed file with a toast and does not upload it', async () => {
    const photoIds = ref<string[]>([]);
    const { add } = usePhotos({
      collection: 'activities',
      entityId: ref('act-1'),
      photoIds,
      updatePhotoIds: (ids) => {
        photoIds.value = ids;
      },
    });
    const ids = await add([makeFile('setup.exe', 'application/x-msdownload')]);
    expect(ids).toHaveLength(0);
    expect(driveMocks.createFile).not.toHaveBeenCalled();
    expect(toastCalls.some((c) => c.title === 'photos.invalidType')).toBe(true);
  });

  it('accepts HEIC by extension even without MIME type', async () => {
    const photoIds = ref<string[]>([]);
    const { add } = usePhotos({
      collection: 'activities',
      entityId: ref('act-1'),
      photoIds,
      updatePhotoIds: (ids) => {
        photoIds.value = ids;
      },
    });
    const ids = await add([makeFile('vacation.HEIC', '')]);
    expect(ids).toHaveLength(1);
  });

  it('remove detaches from the caller first, then tombstones an unreferenced photo', async () => {
    const photoIds = ref<string[]>(['p-keep', 'p-delete']);
    const updates: string[][] = [];
    const { remove } = usePhotos({
      collection: 'activities',
      entityId: ref('act-1'),
      photoIds,
      updatePhotoIds: (ids) => {
        updates.push([...ids]);
        photoIds.value = ids;
      },
    });

    // Seed a record so markDeleted has something to tombstone.
    await mutate({
      op: 'set',
      collection: 'photos',
      id: 'p-delete',
      entity: {
        id: 'p-delete',
        driveFileId: 'x',
        mime: 'image/jpeg',
        width: 1,
        height: 1,
        sizeBytes: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });

    await remove('p-delete');
    expect(updates[0]).toEqual(['p-keep']);
    const store = usePhotoStore();
    expect(store.photos['p-delete']!.deletedAt).toBeDefined();
  });

  it('remove does NOT tombstone a photo another host still references (C11)', async () => {
    await mutate({
      op: 'set',
      collection: 'activities',
      id: 'act-other',
      entity: { id: 'act-other', photoIds: ['p-shared'] },
    });
    await mutate({
      op: 'set',
      collection: 'photos',
      id: 'p-shared',
      entity: {
        id: 'p-shared',
        driveFileId: 'x',
        mime: 'image/jpeg',
        width: 1,
        height: 1,
        sizeBytes: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
    const photoIds = ref<string[]>(['p-shared']);
    const { remove } = usePhotos({
      collection: 'activities',
      entityId: ref('act-1'),
      photoIds,
      updatePhotoIds: (ids) => {
        photoIds.value = ids;
      },
    });

    await remove('p-shared');

    expect(photoIds.value).toEqual([]);
    expect(usePhotoStore().photos['p-shared']!.deletedAt).toBeUndefined();
  });

  it('MAX_PHOTOS_PER_SET is 4', () => {
    expect(MAX_PHOTOS_PER_SET).toBe(4);
  });

  describe('documents and the attachment file policy', () => {
    const enc = (text: string): Uint8Array => new TextEncoder().encode(text);
    function pdfFile(name = 'doc.pdf', size = 100, type = 'application/pdf'): File {
      const bytes = new Uint8Array(size);
      bytes.set(enc('%PDF-'));
      return new File([bytes], name, { type });
    }
    const docxFile = (name = 'form.docx'): File =>
      new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])], name, { type: '' });
    const exeFile = (name = 'setup.exe', type = 'application/x-msdownload'): File =>
      new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], name, { type });

    function setup(max?: number) {
      const photoIds = ref<string[]>([]);
      const api = usePhotos({
        collection: 'activities',
        entityId: ref('act-1'),
        photoIds,
        updatePhotoIds: (ids) => {
          photoIds.value = ids;
        },
        max,
      });
      return { api, photoIds };
    }

    function rejectedEvents(): Array<Record<string, unknown>> {
      return vi
        .mocked(logEvent)
        .mock.calls.map((c) => c[0])
        .filter((e) => e.surface === 'photo-upload' && e.context?.action === 'rejected')
        .map((e) => e.context ?? {});
    }

    it('accepts a valid PDF on any surface (no opt-in)', async () => {
      const ids = await setup().api.add([pdfFile()]);
      expect(ids).toHaveLength(1);
      expect(driveMocks.createFile).toHaveBeenCalledTimes(1);
    });

    it('a mixed batch: the right files reach the store, one toast and one event per reason', async () => {
      const big = pdfFile('big.pdf', ATTACHMENT_MAX_BYTES + 1);
      const { api } = setup(8);

      const ids = await api.add([
        makeFile('a.jpg'),
        pdfFile(),
        docxFile(),
        exeFile(),
        exeFile('page.html', 'text/html'),
        big,
      ]);

      expect(ids).toHaveLength(3);
      const mimes = driveMocks.createFile.mock.calls.map((c) => c[4]);
      expect(mimes).toEqual([
        'image/jpeg',
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ]);
      expect(toastCalls.filter((c) => c.title === 'photos.invalidType')).toHaveLength(1);
      expect(toastCalls.filter((c) => c.title === 'photos.fileTooLarge')).toHaveLength(1);
      expect(rejectedEvents()).toEqual([
        { action: 'rejected', detail: 'type', count: 2 },
        { action: 'rejected', detail: 'size', count: 1 },
      ]);
    });

    it('respects the free slots across a mixed batch', async () => {
      const { api } = setup(2);
      const ids = await api.add([exeFile(), pdfFile(), docxFile(), makeFile('later.jpg')]);
      expect(ids).toHaveLength(2);
      expect(driveMocks.createFile).toHaveBeenCalledTimes(2);
    });

    it('refuses an empty file with its own message', async () => {
      const ids = await setup().api.add([new File([], 'empty.pdf', { type: 'application/pdf' })]);
      expect(ids).toHaveLength(0);
      expect(toastCalls.some((c) => c.title === 'photos.fileEmpty')).toBe(true);
    });

    it('rejects a non-PDF masquerading as .pdf (magic-byte check)', async () => {
      const fake = new File([new Uint8Array([0x00, 0x01, 0x02])], 'fake.pdf', {
        type: 'application/pdf',
      });
      const ids = await setup().api.add([fake]);
      expect(ids).toHaveLength(0);
      expect(toastCalls.some((c) => c.title === 'photos.invalidType')).toBe(true);
    });

    it('attaches a PDF the Android picker typed application/octet-stream', async () => {
      const ids = await setup().api.add([pdfFile('document', 100, 'application/octet-stream')]);
      expect(ids).toHaveLength(1);
      expect(driveMocks.createFile.mock.calls[0]![4]).toBe('application/pdf');
    });

    it('with the write gate closed: a PDF attaches, a DOCX gets the type message and a gated event', async () => {
      floorGate.verdict = 'closed';
      const ids = await setup().api.add([pdfFile(), docxFile()]);
      expect(ids).toHaveLength(1);
      expect(toastCalls.filter((c) => c.title === 'photos.invalidType')).toHaveLength(1);
      expect(rejectedEvents()).toEqual([{ action: 'rejected', detail: 'gated', count: 1 }]);
    });

    it('shows one type toast when both type and gated refusals are in the batch', async () => {
      floorGate.verdict = 'closed';
      await setup().api.add([docxFile(), exeFile()]);
      expect(toastCalls.filter((c) => c.title === 'photos.invalidType')).toHaveLength(1);
      expect(rejectedEvents()).toHaveLength(2);
    });

    it('an unreadable file toasts uploadFailed and is reported as a warning with its error', async () => {
      const unreadable = pdfFile();
      const boom = new Error('NotReadableError');
      vi.spyOn(unreadable, 'slice').mockImplementation(() => {
        throw boom;
      });
      const ids = await setup().api.add([unreadable]);
      expect(ids).toHaveLength(0);
      expect(toastCalls.some((c) => c.title === 'photos.uploadFailed')).toBe(true);
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({ surface: 'photo-upload', severity: 'warning', error: boom })
      );
    });

    it('logs an upload failure with allowlisted keys only (action + kind)', async () => {
      driveMocks.createFile
        .mockReset()
        .mockRejectedValueOnce(new Error('Drive upload failed: 400'));
      await setup().api.add([pdfFile()]);
      // The error toast auto-reports with these options; nothing off the allowlist (no file
      // name, mime or size) rides along.
      const toast = toastCalls.find((c) => c.title === 'photos.uploadFailed');
      expect(toast?.type).toBe('error');
      expect(toast?.options?.surface).toBe('photo-upload');
      expect(toast?.options?.context).toEqual({ action: 'upload-failed', kind: 'pdf' });
      expect(toast?.options?.error).toBeInstanceOf(Error);
    });
  });

  describe('queue-fallback awareness (transient online failures)', () => {
    it('shows info toast and does NOT call updatePhotoIds when the upload is queued (transient 503)', async () => {
      const photoIds = ref<string[]>([]);
      const updates: string[][] = [];
      const { add } = usePhotos({
        collection: 'activities',
        entityId: ref('act-1'),
        photoIds,
        updatePhotoIds: (ids) => {
          updates.push([...ids]);
          photoIds.value = ids;
        },
      });

      driveMocks.createFile
        .mockReset()
        .mockRejectedValueOnce(new Error('Drive upload failed: 503 Service Unavailable'));

      const ids = await add([makeFile('flaky.jpg')]);

      expect(ids).toHaveLength(1);
      // updatePhotoIds is the path that emits to the form's local photoIds ref.
      // Queued uploads must NOT trigger this — the pending tile renders via
      // `pending` instead, and the doc record is written when the queue flushes.
      expect(updates).toHaveLength(0);
      // User-facing surface: info toast (queued), not error.
      expect(toastCalls.some((c) => c.type === 'info' && c.title === 'photos.queuedOffline')).toBe(
        true
      );
      expect(toastCalls.every((c) => c.title !== 'photos.uploadFailed')).toBe(true);
      expect(toastCalls.every((c) => c.title !== 'photos.queueFailed')).toBe(true);
    });

    it('shows error toast with photos.queueFailed when the queue write itself fails', async () => {
      const photoIds = ref<string[]>([]);
      const { add } = usePhotos({
        collection: 'activities',
        entityId: ref('act-1'),
        photoIds,
        updatePhotoIds: (ids) => {
          photoIds.value = ids;
        },
      });

      // Transient Drive failure → fallback to queue → queue ALSO fails.
      driveMocks.createFile
        .mockReset()
        .mockRejectedValueOnce(new Error('Drive upload failed: 503'));
      // Force the photo queue to throw on enqueue by stomping its enqueueUpload
      // mid-test. queueInternals.reset() in afterEach cleans up.
      const queueModule = await import('@/services/sync/photoUploadQueue');
      const enqueueSpy = vi
        .spyOn(queueModule, 'enqueueUpload')
        .mockRejectedValueOnce(new Error('IndexedDB quota exceeded'));

      const ids = await add([makeFile('quota.jpg')]);

      enqueueSpy.mockRestore();
      expect(ids).toHaveLength(0); // upload genuinely failed end-to-end
      expect(toastCalls.some((c) => c.type === 'error' && c.title === 'photos.queueFailed')).toBe(
        true
      );
    });

    it('shows error toast with photos.uploadFailed on a non-transient failure (Drive 400)', async () => {
      const photoIds = ref<string[]>([]);
      const { add } = usePhotos({
        collection: 'activities',
        entityId: ref('act-1'),
        photoIds,
        updatePhotoIds: (ids) => {
          photoIds.value = ids;
        },
      });

      driveMocks.createFile
        .mockReset()
        .mockRejectedValueOnce(new Error('Drive upload failed: 400 Bad Request'));

      const ids = await add([makeFile('bad.jpg')]);

      expect(ids).toHaveLength(0);
      expect(toastCalls.some((c) => c.type === 'error' && c.title === 'photos.uploadFailed')).toBe(
        true
      );
      expect(toastCalls.every((c) => c.title !== 'photos.queueFailed')).toBe(true);
    });
  });
});
