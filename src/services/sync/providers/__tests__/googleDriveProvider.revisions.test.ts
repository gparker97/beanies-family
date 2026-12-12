/**
 * The Drive provider's revision methods (restore points, stale-file protection R3): bound into
 * a `RevisionStore` only when all five exist, each call on the silent token with one silent
 * refresh on a 401 (never a popup), and failures thrown raw for `restorePoints.ts` to classify.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  getValidTokenSilent: vi.fn(async () => 'token-a'),
  attemptSilentRefresh: vi.fn(async (): Promise<string | null> => null),
  requestAccessToken: vi.fn(),
  listRevisions: vi.fn(),
  readFile: vi.fn(),
  updateRevision: vi.fn(),
  deleteRevision: vi.fn(),
  getFileMetadata: vi.fn(),
}));

vi.mock('@/services/google/googleAuth', async (orig) => ({
  ...(await orig<typeof import('@/services/google/googleAuth')>()),
  getValidTokenSilent: () => m.getValidTokenSilent(),
  attemptSilentRefresh: () => m.attemptSilentRefresh(),
  requestAccessToken: () => m.requestAccessToken(),
}));
vi.mock('@/services/google/driveService', async (orig) => ({
  ...(await orig<typeof import('@/services/google/driveService')>()),
  listRevisions: (...a: unknown[]) => m.listRevisions(...a),
  readFile: (...a: unknown[]) => m.readFile(...a),
  updateRevision: (...a: unknown[]) => m.updateRevision(...a),
  deleteRevision: (...a: unknown[]) => m.deleteRevision(...a),
  getFileMetadata: (...a: unknown[]) => m.getFileMetadata(...a),
}));

const { GoogleDriveProvider } = await import('../googleDriveProvider');
const { createMemoryProvider } = await import('../memoryProvider');
const { getRevisionStore } = await import('../../storageProvider');
const { DriveApiError, DriveFileNotFoundError } = await import('@/services/google/driveService');
const { TokenExpiredError } = await import('@/services/google/googleAuth');

beforeEach(() => {
  vi.clearAllMocks();
  m.getValidTokenSilent.mockResolvedValue('token-a');
  m.attemptSilentRefresh.mockResolvedValue(null);
});

const provider = () => new GoogleDriveProvider('file-1', 'family.beanpod');

describe('GoogleDriveProvider revisions', () => {
  it('offers a revision store; a provider without the five methods offers none', () => {
    expect(getRevisionStore(provider())).not.toBeNull();
    expect(getRevisionStore({ type: 'local' } as never)).toBeNull();
    expect(getRevisionStore(createMemoryProvider())).toBeNull();
  });

  it('each call goes to this file with the silent token', async () => {
    const store = getRevisionStore(provider())!;
    m.listRevisions.mockResolvedValue([
      { id: 'r1', modifiedTime: null, keepForever: false, size: 1 },
    ]);
    m.readFile.mockResolvedValue('{"version":"4.0"}');
    m.getFileMetadata.mockResolvedValue({ headRevisionId: 'r1' });
    expect(await store.list()).toHaveLength(1);
    expect(await store.read('r1')).toBe('{"version":"4.0"}');
    await store.pin('r1');
    await store.delete('r0');
    expect(await store.headRevisionId()).toBe('r1');
    expect(m.listRevisions).toHaveBeenCalledWith('token-a', 'file-1');
    expect(m.readFile).toHaveBeenCalledWith('token-a', 'file-1', 'r1');
    expect(m.updateRevision).toHaveBeenCalledWith('token-a', 'file-1', 'r1', { keepForever: true });
    expect(m.deleteRevision).toHaveBeenCalledWith('token-a', 'file-1', 'r0');
    expect(m.getFileMetadata).toHaveBeenCalledWith('token-a', 'file-1', 'headRevisionId');
  });

  it('a missing head id reads as null', async () => {
    m.getFileMetadata.mockResolvedValue({});
    expect(await getRevisionStore(provider())!.headRevisionId()).toBeNull();
  });

  it('a 401 gets one silent refresh, then the call again; never a popup', async () => {
    m.listRevisions
      .mockRejectedValueOnce(new DriveApiError('expired', 401))
      .mockResolvedValueOnce([]);
    m.attemptSilentRefresh.mockResolvedValueOnce('token-b');
    expect(await getRevisionStore(provider())!.list()).toEqual([]);
    expect(m.listRevisions).toHaveBeenLastCalledWith('token-b', 'file-1');
    expect(m.requestAccessToken).not.toHaveBeenCalled();
  });

  it('a 401 the silent refresh cannot fix is TokenExpiredError', async () => {
    m.listRevisions.mockRejectedValue(new DriveApiError('expired', 401));
    await expect(getRevisionStore(provider())!.list()).rejects.toBeInstanceOf(TokenExpiredError);
    expect(m.requestAccessToken).not.toHaveBeenCalled();
  });

  it('a 403/404 is thrown raw for the caller to classify', async () => {
    m.updateRevision.mockRejectedValue(new DriveFileNotFoundError('forbidden', 403));
    await expect(getRevisionStore(provider())!.pin('r1')).rejects.toBeInstanceOf(
      DriveFileNotFoundError
    );
    expect(m.attemptSilentRefresh).not.toHaveBeenCalled();
  });
});
