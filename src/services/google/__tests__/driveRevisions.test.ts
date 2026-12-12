/**
 * The Drive revision calls behind restore points (stale-file protection R3, request shapes
 * from spike S1): list (paginated, oldest first, validated), read one revision's bytes, pin
 * (`keepForever`), delete. A 403/404 arrives as `DriveFileNotFoundError` like every file call;
 * a throttle 403 does not. No network: `fetch` is a stub.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../googleAuth', () => ({
  getGoogleAccountEmail: () => 'person@example.test',
  fetchGoogleUserEmail: async () => 'person@example.test',
  invalidateAccessToken: vi.fn(),
}));

import {
  DriveApiError,
  DriveFileNotFoundError,
  deleteRevision,
  listRevisions,
  readFile,
  updateRevision,
} from '../driveService';

const TOKEN = 'token-for-tests';
const realFetch = globalThis.fetch;

function respond(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

function stubFetch(...replies: ReturnType<typeof respond>[]) {
  const fn = vi.fn();
  for (const r of replies) fn.mockResolvedValueOnce(r);
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}

const urlOf = (fn: ReturnType<typeof vi.fn>, call = 0) => String(fn.mock.calls.at(call)![0]);
const initOf = (fn: ReturnType<typeof vi.fn>, call = 0) =>
  (fn.mock.calls.at(call)![1] ?? {}) as RequestInit;

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('listRevisions', () => {
  it('reads every page, oldest first, and keeps only well-formed entries', async () => {
    const fn = stubFetch(
      respond({
        revisions: [
          { id: 'r1', modifiedTime: '2026-11-01T00:00:00.000Z', keepForever: true, size: '120' },
          { id: 7 },
          { modifiedTime: 'no id' },
        ],
        nextPageToken: 'page-2',
      }),
      respond({ revisions: [{ id: 'r2', size: 'n/a' }] })
    );
    expect(await listRevisions(TOKEN, 'file-1')).toEqual([
      { id: 'r1', modifiedTime: '2026-11-01T00:00:00.000Z', keepForever: true, size: 120 },
      { id: 'r2', modifiedTime: null, keepForever: false, size: null },
    ]);
    expect(urlOf(fn)).toContain('/files/file-1/revisions?');
    expect(decodeURIComponent(urlOf(fn))).toContain(
      'fields=nextPageToken,revisions(id,modifiedTime,keepForever,size)'
    );
    expect(urlOf(fn, 1)).toContain('pageToken=page-2');
  });

  it('stops after five pages', async () => {
    const page = () => respond({ revisions: [], nextPageToken: 'more' });
    const fn = stubFetch(page(), page(), page(), page(), page(), page());
    await listRevisions(TOKEN, 'file-1');
    expect(fn).toHaveBeenCalledTimes(5);
  });

  it('a refused 403 or a 404 is DriveFileNotFoundError; a throttle 403 is not', async () => {
    const refusal = {
      error: { message: 'no', errors: [{ reason: 'insufficientFilePermissions' }] },
    };
    stubFetch(respond(refusal, 403));
    await expect(listRevisions(TOKEN, 'file-1')).rejects.toBeInstanceOf(DriveFileNotFoundError);
    stubFetch(respond({ error: { message: 'gone' } }, 404));
    await expect(listRevisions(TOKEN, 'file-1')).rejects.toMatchObject({ status: 404 });
    const throttle = { error: { message: 'slow', errors: [{ reason: 'userRateLimitExceeded' }] } };
    stubFetch(respond(throttle, 403));
    const err = await listRevisions(TOKEN, 'file-1').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DriveApiError);
    expect(err).not.toBeInstanceOf(DriveFileNotFoundError);
  });
});

describe('one revision: read, pin, delete', () => {
  it('reads a revision’s bytes from its own URL', async () => {
    const fn = stubFetch(respond('{"version":"4.0"}'));
    expect(await readFile(TOKEN, 'file-1', 'rev/1')).toBe('{"version":"4.0"}');
    expect(urlOf(fn)).toContain('/files/file-1/revisions/rev%2F1?alt=media');
  });

  it('a plain read still reads the file', async () => {
    const fn = stubFetch(respond('{"version":"4.0"}'));
    await readFile(TOKEN, 'file-1');
    expect(urlOf(fn)).toMatch(/\/files\/file-1\?alt=media/);
  });

  it('pins with a PATCH of keepForever, and deletes with a DELETE', async () => {
    const fn = stubFetch(respond({}), respond({}, 204));
    await updateRevision(TOKEN, 'file-1', 'r9', { keepForever: true });
    await deleteRevision(TOKEN, 'file-1', 'r3');
    expect(urlOf(fn)).toContain('/files/file-1/revisions/r9');
    expect(initOf(fn)).toMatchObject({
      method: 'PATCH',
      body: JSON.stringify({ keepForever: true }),
    });
    expect(urlOf(fn, 1)).toContain('/files/file-1/revisions/r3');
    expect(initOf(fn, 1)).toMatchObject({ method: 'DELETE' });
  });
});
