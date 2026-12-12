import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Folder cache is bound to the active Google account email — mock the
// googleAuth functions driveService consults so tests can simulate
// known/unknown accounts and account switches.
const mockGetGoogleAccountEmail = vi.fn(() => 'a@example.com' as string | null);
const mockFetchGoogleUserEmail = vi.fn(async (_token: string) => 'a@example.com' as string | null);

const mockInvalidateAccessToken = vi.fn();

vi.mock('../googleAuth', () => ({
  getGoogleAccountEmail: () => mockGetGoogleAccountEmail(),
  fetchGoogleUserEmail: (token: string) => mockFetchGoogleUserEmail(token),
  invalidateAccessToken: () => mockInvalidateAccessToken(),
}));

import {
  getOrCreateAppFolder,
  createFile,
  updateFile,
  readFile,
  getFileModifiedTime,
  getFileMetadata,
  listFilePermissions,
  listBeanpodFiles,
  deleteFile,
  shareFileWithEmail,
  clearFolderCache,
  setPublicLinkPermission,
  DriveApiError,
  DriveFileNotFoundError,
  DriveTimeoutError,
  requestTimeoutMs,
  isDrivePropertyLimit,
} from '../driveService';
import { classifyTransientFailure } from '@/utils/transientFailure';

const mockToken = 'mock-access-token';

function mockFetch(response: Record<string, unknown>, status = 200) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => response,
    text: async () => JSON.stringify(response),
  });
}

describe('driveService', () => {
  beforeEach(() => {
    clearFolderCache();
    vi.restoreAllMocks();
    // Reset email mocks to the default account between tests.
    mockGetGoogleAccountEmail.mockReturnValue('a@example.com');
    mockFetchGoogleUserEmail.mockResolvedValue('a@example.com');
  });

  describe('getOrCreateAppFolder', () => {
    it('returns existing folder ID if found', async () => {
      globalThis.fetch = mockFetch({
        files: [{ id: 'folder-123', name: 'beanies.family' }],
      });

      const id = await getOrCreateAppFolder(mockToken);
      expect(id).toBe('folder-123');
      expect(fetch).toHaveBeenCalledOnce();
    });

    it('retries once then creates folder if not found', async () => {
      let callCount = 0;
      globalThis.fetch = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount <= 2) {
          // Both searches return empty
          return {
            ok: true,
            status: 200,
            json: async () => ({ files: [] }),
          };
        }
        // Create folder
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'new-folder-456' }),
        };
      });

      const id = await getOrCreateAppFolder(mockToken);
      expect(id).toBe('new-folder-456');
      // 3 calls: initial search, retry search (after 1s delay), create
      expect(fetch).toHaveBeenCalledTimes(3);

      // Third call should be POST (create)
      const createCall = (fetch as ReturnType<typeof vi.fn>).mock.calls[2]!;
      expect(createCall[1]?.method).toBe('POST');
    });

    it('finds folder on retry without creating a new one', async () => {
      let callCount = 0;
      globalThis.fetch = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          // First search returns empty
          return {
            ok: true,
            status: 200,
            json: async () => ({ files: [] }),
          };
        }
        // Retry finds the folder
        return {
          ok: true,
          status: 200,
          json: async () => ({ files: [{ id: 'found-on-retry', name: 'beanies.family' }] }),
        };
      });

      const id = await getOrCreateAppFolder(mockToken);
      expect(id).toBe('found-on-retry');
      // Only 2 calls: initial search + retry search (no create)
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('picks folder with files when duplicates exist', async () => {
      let callCount = 0;
      globalThis.fetch = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          // Search returns 2 folders
          return {
            ok: true,
            status: 200,
            json: async () => ({
              files: [
                { id: 'empty-folder', name: 'beanies.family' },
                { id: 'folder-with-files', name: 'beanies.family' },
              ],
            }),
          };
        }
        if (callCount === 2) {
          // First folder has no files
          return {
            ok: true,
            status: 200,
            json: async () => ({ files: [] }),
          };
        }
        // Second folder has files
        return {
          ok: true,
          status: 200,
          json: async () => ({ files: [{ id: 'file-1' }] }),
        };
      });

      const id = await getOrCreateAppFolder(mockToken);
      expect(id).toBe('folder-with-files');
    });

    it('caches folder ID across calls', async () => {
      globalThis.fetch = mockFetch({
        files: [{ id: 'folder-cached', name: 'beanies.family' }],
      });

      await getOrCreateAppFolder(mockToken);
      await getOrCreateAppFolder(mockToken);
      expect(fetch).toHaveBeenCalledOnce(); // Only one API call
    });

    it('cache is honored only when the active account email matches', async () => {
      globalThis.fetch = mockFetch({
        files: [{ id: 'folder-A', name: 'beanies.family' }],
      });

      // First call as account A — caches folder-A under email A
      mockGetGoogleAccountEmail.mockReturnValue('a@example.com');
      const id1 = await getOrCreateAppFolder(mockToken);
      expect(id1).toBe('folder-A');
      expect(fetch).toHaveBeenCalledOnce();

      // Second call as account A — cache hit, no new fetch
      const id2 = await getOrCreateAppFolder(mockToken);
      expect(id2).toBe('folder-A');
      expect(fetch).toHaveBeenCalledOnce();

      // Third call as account B — cache miss, re-discovers under B's Drive
      mockGetGoogleAccountEmail.mockReturnValue('b@example.com');
      globalThis.fetch = mockFetch({
        files: [{ id: 'folder-B', name: 'beanies.family' }],
      });
      const id3 = await getOrCreateAppFolder(mockToken);
      expect(id3).toBe('folder-B');
      expect(fetch).toHaveBeenCalledOnce(); // (counter reset by the new mockFetch above)
    });

    it('does not return a cached folder ID when active account email cannot be resolved', async () => {
      // Seed cache with a known folder under account A
      globalThis.fetch = mockFetch({
        files: [{ id: 'folder-A', name: 'beanies.family' }],
      });
      mockGetGoogleAccountEmail.mockReturnValue('a@example.com');
      await getOrCreateAppFolder(mockToken);

      // Now simulate userinfo failure (no email available) — should
      // re-discover instead of returning the cached A folder.
      mockGetGoogleAccountEmail.mockReturnValue(null);
      mockFetchGoogleUserEmail.mockResolvedValue(null);
      globalThis.fetch = mockFetch({
        files: [{ id: 'folder-rediscovered', name: 'beanies.family' }],
      });
      const id = await getOrCreateAppFolder(mockToken);
      expect(id).toBe('folder-rediscovered');
    });

    it('persists the cache as JSON with the account email tag', async () => {
      globalThis.fetch = mockFetch({
        files: [{ id: 'folder-persist', name: 'beanies.family' }],
      });
      await getOrCreateAppFolder(mockToken);
      const stored = localStorage.getItem('beanies_drive_folder_id');
      expect(stored).toBeTruthy();
      const parsed = JSON.parse(stored!);
      expect(parsed).toEqual({ folderId: 'folder-persist', accountEmail: 'a@example.com' });
    });

    it('clearFolderCache wipes both module memory and localStorage', async () => {
      globalThis.fetch = mockFetch({
        files: [{ id: 'folder-clear', name: 'beanies.family' }],
      });
      await getOrCreateAppFolder(mockToken);
      expect(localStorage.getItem('beanies_drive_folder_id')).toBeTruthy();

      clearFolderCache();
      expect(localStorage.getItem('beanies_drive_folder_id')).toBeNull();

      // Next call must re-discover (no cached folder in memory either).
      globalThis.fetch = mockFetch({
        files: [{ id: 'folder-after-clear', name: 'beanies.family' }],
      });
      const id = await getOrCreateAppFolder(mockToken);
      expect(id).toBe('folder-after-clear');
    });
  });

  describe('createFile', () => {
    it('sends multipart upload with metadata and string content (default octet-stream mime for .beanpod)', async () => {
      globalThis.fetch = mockFetch({ id: 'file-new', name: 'test.beanpod' });

      const result = await createFile(mockToken, 'folder-1', 'test.beanpod', '{"data":"test"}');
      expect(result).toEqual({ fileId: 'file-new', name: 'test.beanpod' });

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(call[0]).toContain('uploadType=multipart');
      expect(call[1]?.method).toBe('POST');
      const body = await (call[1]?.body as Blob).text();
      expect(body).toContain('test.beanpod');
      expect(body).toContain('{"data":"test"}');
      // Default mime type used in metadata + part header — .beanpod V4 is
      // encrypted binary, not JSON. Tagging as JSON broke Drive's "Open with..."
      // matching for the Marketplace SDK integration.
      expect(body).toContain('"mimeType":"application/octet-stream"');
      expect(body).toContain('Content-Type: application/octet-stream');
    });

    it('sends multipart upload with Blob content and explicit mime', async () => {
      globalThis.fetch = mockFetch({ id: 'file-photo', name: 'beanies-photo-abc.jpg' });

      const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]); // JPEG SOI header
      const blob = new Blob([bytes], { type: 'image/jpeg' });
      const result = await createFile(
        mockToken,
        'folder-1',
        'beanies-photo-abc.jpg',
        blob,
        'image/jpeg'
      );
      expect(result).toEqual({ fileId: 'file-photo', name: 'beanies-photo-abc.jpg' });

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      // Body is a Blob containing the binary content sandwiched between the metadata and trailer parts.
      const bodyBlob = call[1]?.body as Blob;
      const bodyText = await bodyBlob.text();
      expect(bodyText).toContain('beanies-photo-abc.jpg');
      expect(bodyText).toContain('"mimeType":"image/jpeg"');
      expect(bodyText).toContain('Content-Type: image/jpeg');
    });
  });

  describe('getFileMetadata', () => {
    it('fetches requested fields', async () => {
      globalThis.fetch = mockFetch({ thumbnailLink: 'https://lh3.googleusercontent.com/abc=s220' });

      const meta = await getFileMetadata(mockToken, 'file-1', 'thumbnailLink');
      expect(meta.thumbnailLink).toBe('https://lh3.googleusercontent.com/abc=s220');

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(call[0]).toContain('file-1');
      expect(call[0]).toContain('fields=thumbnailLink');
    });

    it('throws DriveFileNotFoundError on 404', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: { message: 'Not found' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await expect(getFileMetadata(mockToken, 'missing', 'parents')).rejects.toThrow(
        DriveFileNotFoundError
      );
    });

    it('throws DriveFileNotFoundError on 403 (permission)', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              message: 'Permission denied',
              errors: [{ reason: 'insufficientPermissions' }],
            },
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const err = await getFileMetadata(mockToken, 'forbidden', 'parents').catch((e: unknown) => e);
      expect(err).toBeInstanceOf(DriveFileNotFoundError);
      // The refusal keeps Google's reason, so telemetry can still name it.
      expect((err as DriveFileNotFoundError).reason).toBe('insufficientPermissions');
    });

    it('🔴 a 403 storageQuotaExceeded (a FULL Drive) is NOT a missing file', async () => {
      // A full Drive says nothing about the file. As a `DriveFileNotFoundError`
      // it flipped photos to "missing" and read as "no permission" to the pod.
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              message: "The user's Drive storage quota has been exceeded.",
              errors: [{ reason: 'storageQuotaExceeded' }],
            },
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        )
      );

      const err = await createFile(mockToken, 'folder-1', 'family.beanpod', '{}').catch(
        (e: unknown) => e
      );
      expect(err).toBeInstanceOf(DriveApiError);
      expect(err).not.toBeInstanceOf(DriveFileNotFoundError);
      expect((err as DriveApiError).status).toBe(403);
      expect((err as DriveApiError).reason).toBe('storageQuotaExceeded');
    });

    it.each(['rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded', 'dailyLimitExceeded'])(
      '🔴 a 403 %s is NOT a missing file',
      async (reason) => {
        // Google answers throttling with 403. Reporting it as "file not found"
        // makes `photoStore.markUnresolved` flip a healthy photo to "missing"
        // app-wide — and a burst of per-photo metadata calls is precisely how a
        // family earns a `userRateLimitExceeded` in the first place.
        globalThis.fetch = vi
          .fn()
          .mockResolvedValue(
            new Response(
              JSON.stringify({ error: { message: 'Rate Limit Exceeded', errors: [{ reason }] } }),
              { status: 403, headers: { 'Content-Type': 'application/json' } }
            )
          );

        const err = await getFileMetadata(mockToken, 'throttled', 'parents').catch(
          (e: unknown) => e
        );
        expect(err).toBeInstanceOf(DriveApiError);
        expect(err).not.toBeInstanceOf(DriveFileNotFoundError);
        expect((err as DriveApiError).status).toBe(403);
        expect((err as DriveApiError).reason).toBe(reason);
      }
    );

    it('a 403 with an unreadable body stays a missing file', async () => {
      // Conservative default: without a reason we cannot know, so keep the
      // pre-fix answer rather than guessing "throttle".
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response('not json at all', {
          status: 403,
          headers: { 'Content-Type': 'text/plain' },
        })
      );

      await expect(getFileMetadata(mockToken, 'weird', 'parents')).rejects.toThrow(
        DriveFileNotFoundError
      );
    });
  });

  describe('listFilePermissions', () => {
    it('returns the permissions array', async () => {
      globalThis.fetch = mockFetch({
        permissions: [
          { id: 'p1', type: 'user', role: 'writer', emailAddress: 'alice@example.com' },
          { id: 'p2', type: 'user', role: 'writer', emailAddress: 'bob@example.com' },
        ],
      });

      const perms = await listFilePermissions(mockToken, 'folder-1');
      expect(perms).toHaveLength(2);
      expect(perms[0]?.emailAddress).toBe('alice@example.com');
    });

    it('returns [] when permissions are missing in response', async () => {
      globalThis.fetch = mockFetch({});
      const perms = await listFilePermissions(mockToken, 'folder-1');
      expect(perms).toEqual([]);
    });
  });

  describe('updateFile with app properties (the stale-file stamp, R2.10)', () => {
    const stamp = { 'bfs.l': '1|none', 'bfs.h0': 'a'.repeat(64), 'bfs.h1': null };

    it('is one multipart PATCH: the properties (nulls kept, to delete) and the same content', async () => {
      globalThis.fetch = mockFetch({ version: '7', md5Checksum: 'abc', headRevisionId: 'rev-7' });
      const ack = await updateFile(mockToken, 'file-1', 'POD', undefined, stamp);
      expect(ack).toEqual({ version: '7', md5Checksum: 'abc', headRevisionId: 'rev-7' });
      const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]! as [
        string,
        RequestInit,
      ];
      expect(url).toContain('uploadType=multipart');
      expect(url).toContain('fields=version,headRevisionId,md5Checksum');
      expect(init.method).toBe('PATCH');
      expect((init.headers as Record<string, string>)['Content-Type']).toMatch(
        /^multipart\/related; boundary=/
      );
      const body = await (init.body as Blob).text();
      expect(body).toContain(JSON.stringify({ appProperties: stamp }));
      expect(body).toContain('Content-Type: application/octet-stream\r\n\r\nPOD\r\n');
    });

    it('without properties it is the plain media upload, byte for byte', async () => {
      globalThis.fetch = mockFetch({ version: '7' });
      await updateFile(mockToken, 'file-1', 'POD');
      const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]! as [
        string,
        RequestInit,
      ];
      expect(url).toContain('uploadType=media');
      expect(init.body).toBe('POD');
    });

    it.each(['propertyLengthLimitExceeded', 'propertyCountLimitExceeded'])(
      'a 403 %s is a property refusal, never a missing file',
      async (reason) => {
        globalThis.fetch = vi
          .fn()
          .mockResolvedValue(
            new Response(
              JSON.stringify({ error: { code: 403, message: 'limit', errors: [{ reason }] } }),
              { status: 403, headers: { 'Content-Type': 'application/json' } }
            )
          );
        const err = await updateFile(mockToken, 'file-1', 'POD', undefined, stamp).catch((e) => e);
        expect(err).toBeInstanceOf(DriveApiError);
        expect(err).not.toBeInstanceOf(DriveFileNotFoundError);
        expect(isDrivePropertyLimit(err)).toBe(true);
      }
    );
  });

  describe('updateFile', () => {
    it('patches file content with default octet-stream Content-Type', async () => {
      globalThis.fetch = mockFetch({});

      await updateFile(mockToken, 'file-1', '{"updated":"data"}');

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(call[0]).toContain('file-1');
      expect(call[0]).toContain('uploadType=media');
      expect(call[1]?.method).toBe('PATCH');
      expect(call[1]?.body).toBe('{"updated":"data"}');
      // Content-Type on uploadType=media IS the file's stored mimeType. Drive
      // overwrites metadata to match this header on every save.
      const headers = call[1]?.headers as Record<string, string>;
      expect(headers['Content-Type']).toBe('application/octet-stream');
    });

    it('respects an explicit contentMimeType', async () => {
      globalThis.fetch = mockFetch({});

      await updateFile(mockToken, 'file-1', 'binary-blob', 'image/jpeg');

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      const headers = call[1]?.headers as Record<string, string>;
      expect(headers['Content-Type']).toBe('image/jpeg');
    });

    it('asks for md5Checksum in the ack and returns it beside the version (requirement 11)', async () => {
      globalThis.fetch = mockFetch({ version: '42', md5Checksum: 'abc123' });

      await expect(updateFile(mockToken, 'file-1', 'x')).resolves.toEqual({
        version: '42',
        md5Checksum: 'abc123',
      });
      const url = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string;
      expect(url).toContain('fields=version,headRevisionId,md5Checksum');
    });

    it('answers a null checksum for an absent or non-string one, never a guess', async () => {
      globalThis.fetch = mockFetch({ version: '42' });
      await expect(updateFile(mockToken, 'file-1', 'x')).resolves.toEqual({
        version: '42',
        md5Checksum: null,
      });
      globalThis.fetch = mockFetch({ version: '42', md5Checksum: 7 });
      await expect(updateFile(mockToken, 'file-1', 'x')).resolves.toEqual({
        version: '42',
        md5Checksum: null,
      });
    });
  });

  describe('patchFileMetadata', () => {
    it('PATCHes metadata fields without touching content', async () => {
      const { patchFileMetadata } = await import('../driveService');
      globalThis.fetch = mockFetch({});

      await patchFileMetadata(mockToken, 'file-legacy', {
        mimeType: 'application/octet-stream',
      });

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      // Hits the regular Drive API (not the upload endpoint) — content is preserved.
      expect(call[0]).toContain('/drive/v3/files/file-legacy');
      expect(call[0]).not.toContain('uploadType=');
      expect(call[1]?.method).toBe('PATCH');
      const headers = call[1]?.headers as Record<string, string>;
      expect(headers['Content-Type']).toBe('application/json');
      const body = JSON.parse(call[1]?.body as string);
      expect(body).toEqual({ mimeType: 'application/octet-stream' });
    });
  });

  describe('readFile', () => {
    it('returns file content', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => '{"version":"4.0","data":{}}',
      });

      const content = await readFile(mockToken, 'file-1');
      expect(content).toBe('{"version":"4.0","data":{}}');

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(call[0]).toContain('alt=media');
    });

    it('returns null for empty file', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => '',
      });

      const content = await readFile(mockToken, 'file-1');
      expect(content).toBeNull();
    });
  });

  describe('getFileModifiedTime', () => {
    it('returns modifiedTime from metadata', async () => {
      globalThis.fetch = mockFetch({ modifiedTime: '2026-02-26T12:00:00Z' });

      const time = await getFileModifiedTime(mockToken, 'file-1');
      expect(time).toBe('2026-02-26T12:00:00Z');

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(call[0]).toContain('fields=modifiedTime');
    });

    it('throws on error (no longer swallowed)', async () => {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network error'));

      await expect(getFileModifiedTime(mockToken, 'file-1')).rejects.toThrow('Network error');
    });

    it('throws DriveApiError on 404', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ error: { message: 'File not found' } }),
      });

      await expect(getFileModifiedTime(mockToken, 'file-1')).rejects.toThrow(DriveApiError);
    });
  });

  describe('listBeanpodFiles', () => {
    it('returns file list sorted by modifiedTime', async () => {
      const files = [
        { id: 'f1', name: 'family.beanpod', modifiedTime: '2026-02-26T12:00:00Z', ownedByMe: true },
        {
          id: 'f2',
          name: 'backup.beanpod',
          modifiedTime: '2026-02-25T12:00:00Z',
          ownedByMe: false,
        },
      ];
      globalThis.fetch = mockFetch({ files });

      const result = await listBeanpodFiles(mockToken, 'folder-1');
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        fileId: 'f1',
        name: 'family.beanpod',
        modifiedTime: '2026-02-26T12:00:00Z',
        ownedByMe: true,
      });
    });

    it('falls back to Drive-wide search when folder is empty', async () => {
      let callCount = 0;
      globalThis.fetch = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          // Folder-based search returns empty
          return {
            ok: true,
            status: 200,
            json: async () => ({ files: [] }),
          };
        }
        // Drive-wide fallback also returns empty
        return {
          ok: true,
          status: 200,
          json: async () => ({ files: [] }),
        };
      });

      const result = await listBeanpodFiles(mockToken, 'folder-1');
      expect(result).toHaveLength(0);
      // 2 calls: folder search + Drive-wide fallback
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('finds files via Drive-wide fallback when folder search fails', async () => {
      let callCount = 0;
      globalThis.fetch = vi.fn().mockImplementation(async () => {
        callCount++;
        if (callCount === 1) {
          // Folder-based search returns empty
          return {
            ok: true,
            status: 200,
            json: async () => ({ files: [] }),
          };
        }
        // Drive-wide fallback finds the file
        return {
          ok: true,
          status: 200,
          json: async () => ({
            files: [
              {
                id: 'f1',
                name: 'family.beanpod',
                modifiedTime: '2026-03-01T12:00:00Z',
                parents: ['correct-folder'],
              },
            ],
          }),
        };
      });

      const result = await listBeanpodFiles(mockToken, 'wrong-folder');
      expect(result).toHaveLength(1);
      expect(result[0]!.fileId).toBe('f1');
    });
  });

  describe('setPublicLinkPermission', () => {
    it('POSTs type=anyone, role=reader to the file permissions endpoint', async () => {
      globalThis.fetch = mockFetch({ id: 'perm-123' });
      await setPublicLinkPermission(mockToken, 'file-xyz');

      const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(url).toContain('/files/file-xyz/permissions');
      expect(init?.method).toBe('POST');
      const body = JSON.parse(init?.body as string);
      expect(body).toEqual({ type: 'anyone', role: 'reader' });
    });

    it('surfaces 403 as DriveFileNotFoundError for callers to branch on', async () => {
      globalThis.fetch = mockFetch({ error: { message: 'forbidden' } }, 403);
      await expect(setPublicLinkPermission(mockToken, 'file-denied')).rejects.toBeInstanceOf(
        DriveFileNotFoundError
      );
    });
  });

  describe('deleteFile', () => {
    it('sends DELETE request', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, status: 204 });

      await deleteFile(mockToken, 'file-to-delete');

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(call[0]).toContain('file-to-delete');
      expect(call[1]?.method).toBe('DELETE');
    });
  });

  describe('shareFileWithEmail', () => {
    it('calls correct endpoint with POST', async () => {
      globalThis.fetch = mockFetch({ id: 'perm-1' });

      await shareFileWithEmail(mockToken, 'file-123', 'user@example.com');

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(call[0]).toContain('/files/file-123/permissions');
      // Google's automatic "shared a file with you" email is suppressed — the
      // invitee joins via our custom invite link, not the Drive email.
      expect(call[0]).toContain('sendNotificationEmail=false');
      expect(call[1]?.method).toBe('POST');
      const body = JSON.parse(call[1]?.body as string);
      expect(body).toEqual({
        type: 'user',
        role: 'writer',
        emailAddress: 'user@example.com',
      });
    });

    it('default role is writer', async () => {
      globalThis.fetch = mockFetch({ id: 'perm-2' });

      await shareFileWithEmail(mockToken, 'file-123', 'user@example.com');

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      const body = JSON.parse(call[1]?.body as string);
      expect(body.role).toBe('writer');
    });

    it('throws DriveApiError on failure', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ error: { message: 'Forbidden' } }),
      });

      await expect(shareFileWithEmail(mockToken, 'file-123', 'user@example.com')).rejects.toThrow(
        DriveApiError
      );
    });

    it('trims email whitespace', async () => {
      globalThis.fetch = mockFetch({ id: 'perm-3' });

      await shareFileWithEmail(mockToken, 'file-123', '  user@example.com  ');

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      const body = JSON.parse(call[1]?.body as string);
      expect(body.emailAddress).toBe('user@example.com');
    });
  });

  describe('error handling', () => {
    it('throws DriveApiError on non-2xx response', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ error: { message: 'Forbidden' } }),
      });

      await expect(readFile(mockToken, 'file-1')).rejects.toThrow(DriveApiError);
      await expect(readFile(mockToken, 'file-1')).rejects.toThrow('Forbidden');
    });

    it('DriveApiError includes status code', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { message: 'Unauthorized' } }),
      });

      try {
        await readFile(mockToken, 'file-1');
      } catch (e) {
        expect(e).toBeInstanceOf(DriveApiError);
        expect((e as DriveApiError).status).toBe(401);
      }
    });

    it('includes Authorization header in requests', async () => {
      // Use a response with files so we don't trigger the fallback search
      globalThis.fetch = mockFetch({
        files: [{ id: 'f1', name: 'test.beanpod', modifiedTime: '2026-03-01T00:00:00Z' }],
      });

      await listBeanpodFiles(mockToken, 'folder-1');

      const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0]!;
      expect(call[1]?.headers?.Authorization).toBe(`Bearer ${mockToken}`);
    });
  });
});

describe('driveRequest — a 401 drops the cached access token', () => {
  /**
   * ⚠️ THE ROOT CAUSE THIS PROTECTS. `isTokenValid()` is a LOCAL CLOCK CHECK. It
   * compares `expiresAt` and never contacts Google, so a grant revoked on
   * another device kept reading as valid for the rest of its local TTL — and
   * roughly fifteen consumers trust that answer, including
   * `tryReconnectSilently`, which returned true at its first line without
   * acquiring anything. The user pressed Reconnect, was told "Reconnected", and
   * the next request 401'd identically.
   *
   * This is the only place in the app that learns Google has refused, so it is
   * the only place that can say so. Fixing it at a UI button instead covered one
   * of those fifteen consumers and destroyed working tokens doing it.
   */
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetGoogleAccountEmail.mockReturnValue('a@example.com');
  });

  it('invalidates when Google rejects the token', async () => {
    global.fetch = mockFetch({ error: { message: 'Invalid Credentials' } }, 401);
    await expect(readFile(mockToken, 'file-1')).rejects.toThrow(DriveApiError);
    expect(mockInvalidateAccessToken).toHaveBeenCalledTimes(1);
  });

  it('clears UNCONDITIONALLY, because a revocation kills the whole grant', async () => {
    // ⚠️ A COMPARE-AND-CLEAR VARIANT WAS TRIED AND REVERTED. Only clearing when
    // the cached token still equals the failed one looks safer under concurrency
    // — but Google's revoke kills every token of the grant at once, so a late
    // 401 from a superseded token means the replacement is dead too. Skipping
    // the clear there leaves `isTokenValid()` blessing a dead grant for up to an
    // hour, which is the exact loop this hook exists to break. A redundant
    // refresh is the cheaper mistake.
    global.fetch = mockFetch({ error: { message: 'Invalid Credentials' } }, 401);
    await expect(readFile('some-other-token', 'file-1')).rejects.toThrow(DriveApiError);
    expect(mockInvalidateAccessToken).toHaveBeenCalledTimes(1);
  });

  it('does so on EVERY Drive call, not just reads — there is one door', async () => {
    // The provider holds no `fetch` of its own; write, read and the metadata
    // probe all arrive here. A per-call-site fix would have missed two of three.
    global.fetch = mockFetch({ error: { message: 'Invalid Credentials' } }, 401);
    await expect(getFileModifiedTime(mockToken, 'file-1')).rejects.toThrow(DriveApiError);
    expect(mockInvalidateAccessToken).toHaveBeenCalledTimes(1);
  });

  it('leaves the token alone on a 404 — a missing file is not a dead grant', async () => {
    global.fetch = mockFetch({ error: { message: 'File not found' } }, 404);
    await expect(readFile(mockToken, 'file-1')).rejects.toThrow(DriveFileNotFoundError);
    expect(mockInvalidateAccessToken).not.toHaveBeenCalled();
  });

  it('leaves the token alone on a 403, a 500 and a success', async () => {
    global.fetch = mockFetch({ error: { message: 'Forbidden' } }, 403);
    await expect(readFile(mockToken, 'file-1')).rejects.toThrow(DriveFileNotFoundError);

    global.fetch = mockFetch({ error: { message: 'Backend error' } }, 500);
    await expect(readFile(mockToken, 'file-1')).rejects.toThrow(DriveApiError);

    global.fetch = mockFetch({ ok: true });
    await getFileModifiedTime(mockToken, 'file-1');

    expect(mockInvalidateAccessToken).not.toHaveBeenCalled();
  });
});

describe('driveRequest — the deadline is sized to the request body (#127)', () => {
  /**
   * ⚠️ WHY THE DEADLINE IS SIZED. The timer clears when response headers
   * arrive, and Drive answers an upload only after it has the whole body, so
   * the deadline caps the ENTIRE upload. A flat 15 s needed ~1.5 Mbps sustained
   * uplink for a 2.85 MB pod; a phone on a congested link failed every save and
   * the retries repeated the same impossible upload.
   */
  const MiB = 1024 * 1024;

  describe('requestTimeoutMs', () => {
    it.each([
      ['a bodyless request', 0, 15_000],
      ['one byte', 1, 16_000],
      ['exactly 64 KiB', 64 * 1024, 16_000],
      ['one byte over 64 KiB', 64 * 1024 + 1, 17_000],
      ['a 2.85 MB pod', Math.round(2.85 * MiB), 61_000],
      ['a 20 MB body (capped)', 20 * MiB, 180_000],
    ])('%s → %i bytes → %i ms', (_label, bytes, expected) => {
      expect(requestTimeoutMs(bytes)).toBe(expected);
    });

    it('never exceeds the 180 s cap', () => {
      expect(requestTimeoutMs(Number.MAX_SAFE_INTEGER)).toBe(180_000);
    });
  });

  describe('abort', () => {
    /** A fetch that never answers, and rejects the way browsers do when its signal aborts. */
    function hangingFetch() {
      return vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('The operation was aborted.', 'AbortError'))
            );
          })
      );
    }

    /** Start a request, run fake time to its deadline, and return what it rejected with. */
    async function timeoutOf(send: () => Promise<unknown>): Promise<DriveTimeoutError> {
      const settled = send().then(
        () => {
          throw new Error('expected the request to time out');
        },
        (e: unknown) => e as DriveTimeoutError
      );
      await vi.advanceTimersByTimeAsync(180_000);
      return settled;
    }

    beforeEach(() => {
      vi.useFakeTimers();
      globalThis.fetch = hangingFetch() as unknown as typeof fetch;
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('throws DriveTimeoutError (408, timedOut) carrying the deadline and the bytes sent', async () => {
      const pod = 'x'.repeat(Math.round(2.85 * MiB));
      const e = await timeoutOf(() => updateFile(mockToken, 'file-1', pod));

      expect(e).toBeInstanceOf(DriveTimeoutError);
      expect(e).toBeInstanceOf(DriveApiError);
      expect(e.name).toBe('DriveTimeoutError');
      expect(e.status).toBe(408);
      expect(e.timedOut).toBe(true);
      expect(e.bodyBytes).toBe(pod.length);
      expect(e.timeoutMs).toBe(61_000);
      expect(classifyTransientFailure(e)).toBe('timeout');
    });

    it('does not fire before the sized deadline', async () => {
      const pod = 'x'.repeat(Math.round(2.85 * MiB));
      let rejected = false;
      const p = updateFile(mockToken, 'file-1', pod).catch((e: unknown) => {
        rejected = true;
        return e;
      });

      await vi.advanceTimersByTimeAsync(60_999);
      expect(rejected).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect(rejected).toBe(true);
      expect(await p).toBeInstanceOf(DriveTimeoutError);
    });

    it('a bodyless read keeps the 15 s deadline', async () => {
      const e = await timeoutOf(() => readFile(mockToken, 'file-1'));
      expect(e.bodyBytes).toBe(0);
      expect(e.timeoutMs).toBe(15_000);
    });

    it('measures a string body in UTF-8 bytes, not UTF-16 code units', async () => {
      const content = '保存'.repeat(1000); // 2000 code units, 6000 bytes
      const e = await timeoutOf(() => updateFile(mockToken, 'file-1', content));
      expect(e.bodyBytes).toBe(6000);
    });

    it('measures a Blob body by its size (a photo / new-pod createFile, no call-site change)', async () => {
      const photo = new Blob([new Uint8Array(200 * 1024)], { type: 'image/jpeg' });
      const e = await timeoutOf(() =>
        createFile(mockToken, 'folder-1', 'beanies-photo-abc.jpg', photo, 'image/jpeg')
      );
      // The multipart body is metadata + photo + trailer, all one Blob.
      expect(e.bodyBytes).toBeGreaterThan(200 * 1024);
      expect(e.bodyBytes).toBeLessThan(200 * 1024 + 1024);
      expect(e.timeoutMs).toBe(requestTimeoutMs(e.bodyBytes));
      expect(e.timeoutMs).toBe(19_000);
    });

    it('measures ArrayBuffer and typed-array bodies by byteLength', async () => {
      // `updateFile` hands its content straight to `fetch` as the body; the casts
      // drive a binary body through the one shared `driveRequest` door.
      const view = new Uint8Array(100 * 1024);
      const fromView = await timeoutOf(() =>
        updateFile(mockToken, 'file-1', view as unknown as string)
      );
      expect(fromView.bodyBytes).toBe(100 * 1024);

      const fromBuffer = await timeoutOf(() =>
        updateFile(mockToken, 'file-1', view.buffer as unknown as string)
      );
      expect(fromBuffer.bodyBytes).toBe(100 * 1024);
      expect(fromBuffer.timeoutMs).toBe(17_000);
    });

    it('the message states the transport fact only, never what a caller will do next', async () => {
      const e = await timeoutOf(() => updateFile(mockToken, 'file-1', 'abc'));
      expect(e.message).toBe(
        'Drive request timed out after 16000 ms (3 bytes sent) — slow or stalled connection'
      );
      // driveService is called directly by callers that do not queue or retry.
      expect(e.message).not.toMatch(/queue|retr|offline|will /i);
    });

    it('a non-abort fetch rejection passes through untouched', async () => {
      const offline = new TypeError('Load failed');
      globalThis.fetch = vi.fn().mockRejectedValue(offline);
      await expect(readFile(mockToken, 'file-1')).rejects.toBe(offline);
    });
  });
});
