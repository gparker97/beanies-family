/**
 * Google Drive REST API client.
 *
 * Direct fetch calls — no SDK dependency, zero bundle impact.
 * All functions require a valid access token from googleAuth.ts.
 */

import { getGoogleAccountEmail, fetchGoogleUserEmail, invalidateAccessToken } from './googleAuth';
import {
  extractGoogleError,
  isGoogleStorageQuotaReason,
  isGoogleThrottleReason,
} from '@/utils/googleApiError';
import { sameAccount } from '@/utils/email';
import { utf8ByteLength } from '@/utils/encoding';
import { delay } from '@/utils/timing';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const APP_FOLDER_NAME = 'beanies.family';
const FOLDER_CACHE_KEY = 'beanies_drive_folder_id';

/**
 * Folder cache, tagged with the Google account email it was discovered
 * for. Folder IDs are scoped per Drive account — caching one account's
 * folder ID and reusing it under another account's token leads to
 * Picker / Drive API queries hitting the wrong Drive. The accountEmail
 * tag makes the cache self-validating: on every read, we verify the
 * cached email matches the active account.
 */
type CachedFolder = { folderId: string; accountEmail: string };
let cachedFolder: CachedFolder | null = null;

// Restore folder cache from localStorage on module load. Schema-validated
// so legacy string-only entries (from a previous app version) are
// silently discarded and re-discovered on next use.
try {
  const stored = localStorage.getItem(FOLDER_CACHE_KEY);
  if (stored) {
    const parsed = JSON.parse(stored) as Partial<CachedFolder>;
    if (parsed && typeof parsed.folderId === 'string' && typeof parsed.accountEmail === 'string') {
      cachedFolder = { folderId: parsed.folderId, accountEmail: parsed.accountEmail };
    } else {
      // Legacy or malformed entry — drop it.
      localStorage.removeItem(FOLDER_CACHE_KEY);
    }
  }
} catch {
  // Either localStorage is unavailable or the stored value isn't valid
  // JSON (e.g. a legacy bare-string entry). Treat as cold cache; the
  // next successful discovery will rewrite the entry in the new format.
  try {
    localStorage.removeItem(FOLDER_CACHE_KEY);
  } catch {
    // localStorage unavailable
  }
}

/**
 * Resolve the active Google account email. Cheap if already cached;
 * falls back to a userinfo fetch on first call. Returns null if both
 * the cache and the fetch fail (rare — e.g. revoked token).
 */
async function resolveActiveAccountEmail(token: string): Promise<string | null> {
  return getGoogleAccountEmail() ?? (await fetchGoogleUserEmail(token));
}

/**
 * Get or create the beanies.family app folder on Google Drive.
 * Caches the folder ID in memory and localStorage, tagged with the
 * Google account email it belongs to.
 *
 * Resilience measures:
 * - Retries folder search once (1s delay) before creating a new folder
 * - Detects duplicate folders and picks the one with files
 * - Persists folder ID + email to localStorage to avoid re-discovery on refresh
 * - Re-discovers when the cached email doesn't match the active account,
 *   protecting against folder leaks across Google accounts
 */
export async function getOrCreateAppFolder(token: string): Promise<string> {
  // Cache hit only when the email tag matches the active account.
  // If we can't resolve the active email (e.g. userinfo fails), treat
  // the cache as cold — safer to re-discover than to return a folder
  // that may belong to a different Drive.
  const activeEmail = await resolveActiveAccountEmail(token);
  if (cachedFolder && activeEmail && cachedFolder.accountEmail === activeEmail) {
    return cachedFolder.folderId;
  }

  const folders = await searchAppFolders(token);

  if (folders.length === 1) {
    return cacheFolderId(folders[0]!.id, activeEmail);
  }

  if (folders.length > 1) {
    // Multiple folders found — pick the one that contains files
    console.warn(
      `[driveService] ${folders.length} "${APP_FOLDER_NAME}" folders found — resolving duplicates`
    );
    const bestId = await pickFolderWithFiles(token, folders);
    return cacheFolderId(bestId, activeEmail);
  }

  // No folder found — retry once after 1s (API eventual consistency)
  console.warn('[driveService] App folder not found, retrying in 1s...');
  await delay(1000);
  const retryFolders = await searchAppFolders(token);

  if (retryFolders.length > 0) {
    console.warn('[driveService] App folder found on retry');
    const bestId =
      retryFolders.length > 1
        ? await pickFolderWithFiles(token, retryFolders)
        : retryFolders[0]!.id;
    return cacheFolderId(bestId, activeEmail);
  }

  // Still not found — create a new folder
  console.warn('[driveService] Creating new app folder');
  const createRes = await driveRequest(token, `${DRIVE_API}/files`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: APP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  const createData = await createRes.json();
  return cacheFolderId(createData.id, activeEmail);
}

/**
 * Create a new file in the app folder.
 *
 * Accepts string, Blob, or Uint8Array content. For binary content
 * (photos), pass the blob + its MIME type (e.g. 'image/jpeg'). Default
 * MIME is 'application/octet-stream' which fits .beanpod V4 envelopes
 * (encrypted binary). Tagging .beanpods as application/json (the previous
 * default) made Drive's "Open with..." matcher fall back to "unknown" type
 * because the bytes don't validate as JSON, which in turn blocked the
 * Marketplace SDK Drive integration from surfacing.
 */
export async function createFile(
  token: string,
  folderId: string,
  fileName: string,
  content: string | Blob | Uint8Array,
  contentMimeType: string = 'application/octet-stream'
): Promise<{ fileId: string; name: string }> {
  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: contentMimeType,
  };

  // Use multipart upload for metadata + content in one request.
  const { body, contentType } = multipartBody(metadata, content, contentMimeType);
  const res = await driveRequest(
    token,
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name`,
    { method: 'POST', headers: { 'Content-Type': contentType }, body }
  );

  const data = await res.json();
  return { fileId: data.id, name: data.name };
}

/**
 * The one multipart body (metadata part + content part) for `createFile` and the stamped
 * `updateFile`. A Blob, so binary content passes through unmangled.
 */
function multipartBody(
  metadata: object,
  content: string | Blob | Uint8Array,
  contentMimeType: string
): { body: Blob; contentType: string } {
  const boundary = '---beanies-upload-boundary';
  const metadataPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${contentMimeType}\r\n\r\n`;
  const trailer = `\r\n--${boundary}--`;
  // Cast content to BlobPart — TS's Uint8Array generic (ArrayBufferLike vs ArrayBuffer)
  // is stricter than the runtime Blob constructor actually requires.
  const body = new Blob([metadataPart, content as BlobPart, trailer]);
  return { body, contentType: `multipart/related; boundary=${boundary}` };
}

/** What a content update's response says about the write (best-effort, never a guess). */
export interface UpdateFileAck {
  version: string | null;
  md5Checksum: string | null;
  /** The new head revision's id (the revision a restore point pins, R3.13), when returned. */
  headRevisionId?: string;
}

/**
 * Update an existing file's content.
 *
 * On `uploadType=media`, the request's Content-Type header IS the file's
 * stored MIME type — Drive will overwrite the metadata mimeType to match.
 * Default 'application/octet-stream' for .beanpod (encrypted binary); pass
 * an explicit mime for other content.
 */
export async function updateFile(
  token: string,
  fileId: string,
  content: string,
  contentMimeType: string = 'application/octet-stream',
  /**
   * Private app properties to write WITH the content (the stale-file stamp, R2.10): the update
   * becomes one multipart request, which Drive applies atomically, so a refused property
   * writes no content either. Absent: the plain media upload, byte for byte as before. A
   * `null` value deletes that key (updates merge key by key).
   */
  appProperties?: Record<string, string | null>
): Promise<UpdateFileAck> {
  // Ask for the resulting revision counter IN the write response (#61 C14b),
  // so there is no separate post-write metadata read for a peer's write to race.
  // `md5Checksum` (requirement 11) identifies the bytes Drive stored for THIS
  // write: `version` keeps advancing on Drive's side after an upload, the
  // checksum does not.
  const url = (uploadType: 'media' | 'multipart') =>
    `${DRIVE_UPLOAD_API}/files/${fileId}?uploadType=${uploadType}&fields=version,headRevisionId,md5Checksum`;
  let res: Response;
  if (appProperties) {
    const { body, contentType } = multipartBody({ appProperties }, content, contentMimeType);
    res = await driveRequest(token, url('multipart'), {
      method: 'PATCH',
      headers: { 'Content-Type': contentType },
      body,
    });
  } else {
    res = await driveRequest(token, url('media'), {
      method: 'PATCH',
      headers: { 'Content-Type': contentMimeType },
      body: content,
    });
  }
  // The write has already SUCCEEDED (driveRequest resolved). Parsing the ack
  // body is best-effort ONLY: a malformed/empty response must never turn a
  // successful 2-3MB save into a failure — and because googleDriveProvider wraps
  // this call in withRetry, a throw here would re-upload the whole file. Any
  // parse failure degrades to { version: null } => the next open re-reads
  // (safe direction), never a lost or duplicated save.
  try {
    const data = (await res.json()) as {
      version?: string | null;
      md5Checksum?: unknown;
      headRevisionId?: unknown;
    };
    // A non-string checksum is "no content id", which keeps the version basis.
    const md5Checksum = typeof data.md5Checksum === 'string' ? data.md5Checksum : null;
    const headRevisionId =
      typeof data.headRevisionId === 'string' && data.headRevisionId ? data.headRevisionId : null;
    return {
      version: data.version ?? null,
      md5Checksum,
      ...(headRevisionId ? { headRevisionId } : {}),
    };
  } catch (err) {
    console.warn(
      '[driveService.updateFile] write succeeded but ack body was unparseable; baseline not advanced (next open re-reads, no data at risk)',
      err
    );
    return { version: null, md5Checksum: null };
  }
}

/**
 * Patch a Drive file's metadata fields (does NOT touch content).
 *
 * Used to migrate legacy .beanpod files that were uploaded with the wrong
 * mimeType ('application/json'). Idempotent: calling with the file's
 * current mimeType is a no-op from Drive's perspective.
 */
export async function patchFileMetadata(
  token: string,
  fileId: string,
  fields: Record<string, unknown>
): Promise<void> {
  await driveRequest(token, `${DRIVE_API}/files/${fileId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  });
}

/**
 * Read a file's content, or (with `revisionId`) the content one of its revisions stored
 * (`revisions.get?alt=media`, byte-identical to that write, spike S1; restore points R3.14).
 */
export async function readFile(
  token: string,
  fileId: string,
  revisionId?: string
): Promise<string | null> {
  // Cache-bust with timestamp to avoid Google CDN serving stale content
  // (critical for invite flows where file was just updated by another session)
  const cb = `_cb=${Date.now()}`;
  const path = revisionId
    ? `${DRIVE_API}/files/${fileId}/revisions/${encodeURIComponent(revisionId)}`
    : `${DRIVE_API}/files/${fileId}`;
  const res = await driveRequest(token, `${path}?alt=media&${cb}`);
  const text = await res.text();
  return text || null;
}

// ─── Revisions (restore points, stale-file protection R3; request shapes from spike S1) ───

/** One `revisions.list` entry, as the provider contract wants it (`RevisionInfo`). */
export interface DriveRevision {
  id: string;
  modifiedTime: string | null;
  keepForever: boolean;
  size: number | null;
}

/** Pages read at most: 5 x 200 revisions. Drive keeps unpinned revisions only for a while. */
const REVISION_LIST_MAX_PAGES = 5;

/**
 * Every revision of a file, OLDEST FIRST (the order Drive lists them in, spike S1). A 403 or
 * 404 arrives as `DriveFileNotFoundError` like any other file call; the caller classifies it.
 */
export async function listRevisions(token: string, fileId: string): Promise<DriveRevision[]> {
  const out: DriveRevision[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < REVISION_LIST_MAX_PAGES; page++) {
    const params = new URLSearchParams({
      fields: 'nextPageToken,revisions(id,modifiedTime,keepForever,size)',
      pageSize: '200',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await driveRequest(token, `${DRIVE_API}/files/${fileId}/revisions?${params}`);
    const data = (await res.json()) as { nextPageToken?: unknown; revisions?: unknown };
    for (const r of Array.isArray(data.revisions) ? data.revisions : []) {
      const rev = r as {
        id?: unknown;
        modifiedTime?: unknown;
        keepForever?: unknown;
        size?: unknown;
      };
      if (typeof rev.id !== 'string' || !rev.id) continue;
      const size = Number(rev.size);
      out.push({
        id: rev.id,
        modifiedTime: typeof rev.modifiedTime === 'string' ? rev.modifiedTime : null,
        keepForever: rev.keepForever === true,
        size: Number.isFinite(size) && size >= 0 ? size : null,
      });
    }
    if (typeof data.nextPageToken !== 'string' || !data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return out;
}

/** `revisions.update`: today only `{ keepForever: true }` (a pin). */
export async function updateRevision(
  token: string,
  fileId: string,
  revisionId: string,
  fields: { keepForever: true }
): Promise<void> {
  await driveRequest(
    token,
    `${DRIVE_API}/files/${fileId}/revisions/${encodeURIComponent(revisionId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    }
  );
}

/**
 * `revisions.delete`, permanent. ⚠️ On the HEAD revision Drive answers 204 and the file's
 * content silently reverts to the previous revision (spike S1); the only caller is the prune,
 * whose decision can never name the head (`restorePoints.decidePrune`).
 */
export async function deleteRevision(
  token: string,
  fileId: string,
  revisionId: string
): Promise<void> {
  await driveRequest(
    token,
    `${DRIVE_API}/files/${fileId}/revisions/${encodeURIComponent(revisionId)}`,
    {
      method: 'DELETE',
    }
  );
}

/**
 * Download a file's binary content as a Blob. Used by the photo layer
 * when we need a reliable local URL for `<img>` — Drive's public
 * `thumbnailLink` URLs carry short-lived tokens that rotate within
 * minutes, so a bearer-authorized GET + `URL.createObjectURL` avoids
 * that whole class of "photo vanishes on reload" bugs. Throws
 * `DriveFileNotFoundError` on 404/403 via the shared `driveRequest` path.
 */
export async function downloadFileBlob(token: string, fileId: string): Promise<Blob> {
  const res = await driveRequest(token, `${DRIVE_API}/files/${fileId}?alt=media`);
  return await res.blob();
}

/**
 * Get a file's modified time (lightweight metadata-only call for polling).
 */
export async function getFileModifiedTime(token: string, fileId: string): Promise<string | null> {
  const res = await driveRequest(token, `${DRIVE_API}/files/${fileId}?fields=modifiedTime`);
  const data = await res.json();
  return data.modifiedTime ?? null;
}

/**
 * Fetch arbitrary file metadata fields.
 * Pass a comma-separated `fields` string, e.g. 'thumbnailLink' or 'parents,name'.
 * Throws DriveFileNotFoundError on 404/403 so callers can flag missing files cleanly.
 */
export async function getFileMetadata(
  token: string,
  fileId: string,
  fields: string
): Promise<Record<string, unknown>> {
  const url = `${DRIVE_API}/files/${fileId}?fields=${encodeURIComponent(fields)}`;
  const res = await driveRequest(token, url);
  return (await res.json()) as Record<string, unknown>;
}

/**
 * Resolve the `.beanpod`'s parent folder ID — the canonical app folder for
 * this family. Cached module-locally for the session so repeat callers don't
 * refetch. Returns null if the file has no parent (root-level) or the lookup
 * fails (network / permission). Callers treat folder-level operations as
 * best-effort; failure is non-fatal.
 *
 * Used by:
 *   - Invite flow: share parent folder with new beanies (so photos uploaded
 *     by any member are accessible to everyone).
 *   - Folder-share migration: ensure existing beanies have folder access too.
 */
let cachedAppFolderId: string | null = null;
export async function resolveCanonicalFolderId(
  token: string,
  fileId: string
): Promise<string | null> {
  if (cachedAppFolderId) return cachedAppFolderId;
  try {
    const meta = await getFileMetadata(token, fileId, 'parents');
    const parents = meta.parents as string[] | undefined;
    cachedAppFolderId = parents?.[0] ?? null;
    return cachedAppFolderId;
  } catch (e) {
    console.warn('[driveService] Could not resolve canonical folder', e);
    return null;
  }
}

/**
 * Reset the canonical-folder cache. Call when the active family changes
 * (e.g. on sign-out, on switch-family). Otherwise the cache survives the
 * session, which is the desired behaviour for the active family.
 */
export function clearCanonicalFolderCache(): void {
  cachedAppFolderId = null;
}

/**
 * List a file's permissions (who it's shared with).
 * Used by the app-folder migration sweep to detect which family members
 * don't yet have folder access.
 */
export async function listFilePermissions(
  token: string,
  fileId: string
): Promise<Array<{ id: string; type: string; role: string; emailAddress?: string }>> {
  const url = `${DRIVE_API}/files/${fileId}/permissions?fields=permissions(id,type,role,emailAddress)`;
  const res = await driveRequest(token, url);
  const data = await res.json();
  return data.permissions ?? [];
}

/**
 * Delete one permission from a file or folder (tracker #77 — removing a member).
 *
 * The file's creator can do this under `drive.file` for files and folders the app made; a
 * different actor may be refused (403), which the caller reports rather than hides.
 */
export async function deletePermission(
  token: string,
  fileId: string,
  permissionId: string
): Promise<void> {
  await driveRequest(token, `${DRIVE_API}/files/${fileId}/permissions/${permissionId}`, {
    method: 'DELETE',
  });
}

/**
 * Remove every `user` permission on `fileId` whose email matches one of `emails`
 * (case-insensitive), NEVER the owner's. Per-permission failures are counted, not thrown,
 * so one refused delete does not stop the rest; `lastStatus` carries the last HTTP status
 * seen for the caller's log. Listing failure DOES throw: with no list nothing was checked.
 */
export async function revokeEmailsFromFile(
  token: string,
  fileId: string,
  emails: readonly string[]
): Promise<{ deleted: number; failed: number; lastStatus?: number }> {
  const permissions = await listFilePermissions(token, fileId);
  const targets = permissions.filter(
    (p) =>
      p.type === 'user' && p.role !== 'owner' && emails.some((e) => sameAccount(e, p.emailAddress))
  );
  let deleted = 0;
  let failed = 0;
  let lastStatus: number | undefined;
  for (const p of targets) {
    try {
      await deletePermission(token, fileId, p.id);
      deleted++;
    } catch (e) {
      failed++;
      const status = (e as { status?: unknown }).status;
      if (typeof status === 'number') lastStatus = status;
      console.warn('[driveService] permission delete failed', { fileId, status, error: e });
    }
  }
  return { deleted, failed, lastStatus };
}

/**
 * A `.beanpod` file as surfaced by the listing/search helpers.
 *
 * `ownedByMe` is the discriminator the adopt-existing recovery relies on
 * (2026-06-19): a same-name collision the authenticating account OWNS can be
 * adopted; one owned by another account never is. Drive returns it on the
 * `ownedByMe` field; we thread it through `mapFileResults` so it isn't dropped.
 */
export interface BeanpodFileEntry {
  fileId: string;
  name: string;
  modifiedTime: string;
  ownedByMe: boolean;
}

/**
 * List .beanpod files in the app folder.
 * If folder-based search returns empty, falls back to a Drive-wide search
 * for .beanpod files (handles broken folder associations).
 */
// ⚠️ NOT filtered for safety copies.
// The pre-create collision check must see every file in the folder.
export async function listBeanpodFiles(
  token: string,
  folderId: string
): Promise<BeanpodFileEntry[]> {
  const query = `'${folderId}' in parents and trashed=false`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id,name,modifiedTime,ownedByMe)&orderBy=modifiedTime desc`;

  const res = await driveRequest(token, url);
  const data = await res.json();
  const files = mapFileResults(data.files);

  if (files.length > 0) {
    console.warn(`[driveService] Found ${files.length} file(s) in app folder`);
    return files;
  }

  // Folder-based search returned empty — try Drive-wide fallback
  console.warn('[driveService] No files in app folder, trying Drive-wide .beanpod search...');
  return searchBeanpodFilesGlobal(token);
}

/**
 * Search for .beanpod files across the entire Drive (fallback when folder search fails).
 * If files are found outside the app folder, updates the cached folder ID to the
 * file's actual parent so subsequent operations use the correct folder.
 */
export async function searchBeanpodFilesGlobal(token: string): Promise<BeanpodFileEntry[]> {
  const query = `name contains '.beanpod' and trashed=false`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id,name,modifiedTime,parents,ownedByMe)&orderBy=modifiedTime desc`;

  const res = await driveRequest(token, url);
  const data = await res.json();
  const rawFiles = data.files ?? [];

  if (rawFiles.length > 0) {
    console.warn(`[driveService] Drive-wide search found ${rawFiles.length} .beanpod file(s)`);
    // Update folder cache to the first file's parent folder, tagged with
    // the active account email so the cache stays per-account.
    const firstParent = rawFiles[0].parents?.[0];
    if (firstParent && firstParent !== cachedFolder?.folderId) {
      console.warn(`[driveService] Updating folder cache to ${firstParent}`);
      const activeEmail = await resolveActiveAccountEmail(token);
      cacheFolderId(firstParent, activeEmail);
    }
  }

  return rawFiles.map(
    (f: { id: string; name: string; modifiedTime: string; ownedByMe?: boolean }) => ({
      fileId: f.id,
      name: f.name,
      modifiedTime: f.modifiedTime,
      ownedByMe: f.ownedByMe ?? false,
    })
  );
}

/**
 * List files in a folder, optionally filtered by a `name contains` fragment.
 * Generic sibling-object lister for ADR-032 Plan B change-log chunks (returns id
 * + name only; the caller maps name → id). Single page (pageSize 1000) — the
 * change-log is compaction-bounded well below that.
 */
export async function listFilesInFolder(
  token: string,
  folderId: string,
  nameContains?: string
): Promise<{ id: string; name: string }[]> {
  let query = `'${folderId}' in parents and trashed=false`;
  if (nameContains) query += ` and name contains '${nameContains.replace(/'/g, "\\'")}'`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=1000`;
  const res = await driveRequest(token, url);
  const data = await res.json();
  return (data.files ?? []).map((f: { id: string; name: string }) => ({ id: f.id, name: f.name }));
}

/**
 * Delete a file from Google Drive.
 */
export async function deleteFile(token: string, fileId: string): Promise<void> {
  await driveRequest(token, `${DRIVE_API}/files/${fileId}`, {
    method: 'DELETE',
  });
}

/**
 * Share a file with another user via email (Google Drive permissions API).
 *
 * `sendNotificationEmail=false` suppresses Google's automatic "shared a file
 * with you" email. The invitee joins via our custom invite link (which is the
 * only path that actually opens beanies) — the Google email just linked to Drive
 * and confused people, so we don't send it. The file still appears in the
 * invitee's Drive "Shared with me"; they simply aren't emailed about it.
 */
export async function shareFileWithEmail(
  token: string,
  fileId: string,
  email: string,
  role: 'reader' | 'writer' = 'writer'
): Promise<void> {
  await driveRequest(
    token,
    `${DRIVE_API}/files/${fileId}/permissions?sendNotificationEmail=false`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'user', role, emailAddress: email.trim() }),
    }
  );
}

/**
 * Mark a Drive file as anyone-with-link readable. Used by photo upload
 * paths (photoStore) so family members whose `drive.file` scope doesn't
 * cover the file can still fetch bytes via direct CDN URL — see
 * ADR-021 "public-link access" section for the privacy analysis.
 *
 * Idempotent: Drive returns 200 if the `anyone`/`reader` grant is
 * already present. Callers should treat 403 as "not the file's owner,
 * skip" (some other member will run this on their own files).
 */
export async function setPublicLinkPermission(token: string, fileId: string): Promise<void> {
  await driveRequest(token, `${DRIVE_API}/files/${fileId}/permissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'anyone', role: 'reader' }),
  });
}

/**
 * Get the cached app folder ID (null if not yet resolved).
 */
export function getAppFolderId(): string | null {
  return cachedFolder?.folderId ?? null;
}

/**
 * Clear the cached folder (used on disconnect).
 */
export function clearFolderCache(): void {
  cachedFolder = null;
  try {
    localStorage.removeItem(FOLDER_CACHE_KEY);
  } catch {
    // Ignore
  }
}

// --- Internal helpers ---

/**
 * Cache folder ID in memory and localStorage, tagged with the account
 * email it belongs to. Skips persistence if the email is unknown — a
 * folder ID without an account tag would defeat the cross-account
 * leak protection. The folder is still returned to the caller; we just
 * don't persist it.
 */
function cacheFolderId(id: string, accountEmail: string | null): string {
  if (!accountEmail) {
    // No email available — return the freshly-discovered folder but don't
    // cache it. Next call will re-discover, which is fine.
    return id;
  }
  cachedFolder = { folderId: id, accountEmail };
  try {
    localStorage.setItem(FOLDER_CACHE_KEY, JSON.stringify(cachedFolder));
  } catch {
    // Ignore — localStorage may not be available
  }
  return id;
}

/** Search for all beanies.family folders on Drive. */
/**
 * Find (or create) a subfolder by name under a given parent folder.
 *
 * Idempotent: returns the first existing match rather than creating a
 * second folder if the name is already there. Used for the `data/`
 * hierarchy under the app root — e.g. `data/<familyId>/photos/`.
 *
 * NOTE: this trusts caller-supplied names. Callers must never embed
 * raw user input without sanitizing for single-quotes (Drive query
 * syntax) or slashes (Drive treats names as opaque, but slashes in
 * the UI are confusing).
 */
export async function findOrCreateFolder(
  token: string,
  name: string,
  parentId: string
): Promise<string> {
  const escaped = name.replace(/'/g, "\\'");
  const query = `name='${escaped}' and mimeType='application/vnd.google-apps.folder' and '${parentId}' in parents and trashed=false`;
  const searchUrl = `${DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id,name)&pageSize=1`;
  const searchRes = await driveRequest(token, searchUrl);
  const searchData = await searchRes.json();
  const existing = searchData.files?.[0];
  if (existing?.id) return existing.id;

  const createRes = await driveRequest(token, `${DRIVE_API}/files`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parentId],
    }),
  });
  const createData = await createRes.json();
  return createData.id;
}

async function searchAppFolders(token: string): Promise<Array<{ id: string; name: string }>> {
  const query = `name='${APP_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const searchUrl = `${DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id,name)`;
  const searchRes = await driveRequest(token, searchUrl);
  const searchData = await searchRes.json();
  return searchData.files ?? [];
}

/**
 * Given multiple candidate folders, pick the one that contains files.
 * Falls back to the first folder if none contain files.
 */
async function pickFolderWithFiles(
  token: string,
  folders: Array<{ id: string; name: string }>
): Promise<string> {
  for (const folder of folders) {
    const query = `'${folder.id}' in parents and trashed=false`;
    const url = `${DRIVE_API}/files?q=${encodeURIComponent(query)}&fields=files(id)&pageSize=1`;
    try {
      const res = await driveRequest(token, url);
      const data = await res.json();
      if (data.files?.length > 0) {
        console.warn(`[driveService] Selected folder ${folder.id} (has files)`);
        return folder.id;
      }
    } catch {
      // Skip this folder on error, try next
    }
  }
  // None had files — use the first one
  console.warn(`[driveService] No folder had files, using first: ${folders[0]!.id}`);
  return folders[0]!.id;
}

/** Map raw Drive API file results to our shape. */
function mapFileResults(
  files: Array<{ id: string; name: string; modifiedTime: string; ownedByMe?: boolean }> | undefined
): BeanpodFileEntry[] {
  return (files ?? []).map((f) => ({
    fileId: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime,
    ownedByMe: f.ownedByMe ?? false,
  }));
}

/** Base timeout for every Drive API request, and the whole of it for a bodyless one (15 s). */
export const DRIVE_REQUEST_TIMEOUT_MS = 15_000;

/**
 * The slowest uplink a request body is budgeted for: 64 KiB/s (~512 kbps).
 * Each started 64 KiB of body adds one second to the deadline.
 */
const MIN_UPLINK_BYTES_PER_SEC = 64 * 1024;

/** The sized deadline never exceeds 3 minutes, however large the body. */
const MAX_REQUEST_TIMEOUT_MS = 180_000;

/**
 * The deadline for a Drive request carrying `bodyBytes` of body, in ms:
 * `15 s + 1 s per started 64 KiB`, capped at 180 s.
 *
 * ⚠️ The timer covers the WHOLE upload. `driveRequest` clears it when response
 * headers arrive, and a server answers only after it has the full body, so a
 * flat 15 s capped every upload at ~1.5 Mbps sustained for a 2.85 MB pod and a
 * slow phone uplink failed every save (#127). Sizing it here, in the one door
 * every Drive call goes through, covers the pod, aux files, photos and a
 * new-pod `createFile` with no call-site change. A bodyless or small JSON
 * request keeps ~15 s. Exported for tests; pure.
 */
export function requestTimeoutMs(bodyBytes: number): number {
  return Math.min(
    MAX_REQUEST_TIMEOUT_MS,
    DRIVE_REQUEST_TIMEOUT_MS + Math.ceil(bodyBytes / MIN_UPLINK_BYTES_PER_SEC) * 1000
  );
}

/** Bytes `fetch` will send for this body. Unknown body types (FormData, streams, none) count as 0. */
function bodyBytes(body: BodyInit | null | undefined): number {
  if (typeof body === 'string') return utf8ByteLength(body);
  if (typeof Blob !== 'undefined' && body instanceof Blob) return body.size;
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return body.byteLength;
  return 0;
}

/**
 * Make a Drive API request with error handling and a body-sized timeout.
 * Throws DriveApiError on non-2xx responses.
 * Throws DriveTimeoutError when the sized deadline (`requestTimeoutMs`) fires
 * before response headers arrive, to prevent indefinite hangs.
 */
async function driveRequest(token: string, url: string, init?: RequestInit): Promise<Response> {
  const bytes = bodyBytes(init?.body);
  const timeoutMs = requestTimeoutMs(bytes);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
  } catch (e) {
    clearTimeout(timeoutId);
    if ((e as Error).name === 'AbortError') {
      throw new DriveTimeoutError(timeoutMs, bytes);
    }
    throw e;
  }
  clearTimeout(timeoutId);

  if (!res.ok) {
    const status = res.status;
    let message: string;
    // `reason` is read, not just `message`. It is the ONLY thing that separates a
    // throttle from a refusal on a 403 — see the guard below and
    // `@/utils/googleApiError`.
    let reason: string | undefined;
    try {
      const { reason: r, message: m } = extractGoogleError(await res.json());
      reason = r;
      message = m ?? `Drive API error ${status}`;
    } catch {
      message = `Drive API error ${status}`;
    }
    // ─── 401: GOOGLE HAS JUST TOLD US THE TOKEN IS DEAD ──────────────────
    //
    // ⚠️ THIS IS THE ONLY PLACE THAT KNOWS IT, so it is the only place that can
    // say so. `isTokenValid()` is a LOCAL CLOCK CHECK — it compares `expiresAt`
    // and never contacts Google — so a grant revoked on another device kept
    // reading as valid here for the rest of its local TTL. Roughly fifteen
    // consumers trust that answer (`getValidToken`, `getValidTokenSilent`,
    // `tryReconnectSilently`, `GoogleDriveProvider.isAuthenticated`, the redirect
    // gate, the syncStore and four login surfaces), so every one of them went on
    // handing out a token Google had already rejected. `tryReconnectSilently`
    // returned true at its first line without acquiring anything, and the user
    // was told "Reconnected" on a dead grant.
    //
    // It was fixed once at a single UI button by invalidating speculatively
    // before every reconnect — which destroyed WORKING tokens when the button was
    // pressed for a non-auth sync error, and drove the escalation counter toward
    // a permanent-failure banner before the consent screen that would have fixed
    // it could even open. Observing the 401 where it actually arrives fixes the
    // class instead: it fires exactly when Google refuses, never otherwise.
    //
    // Every Drive call in the app goes through this function — it holds the only
    // `fetch` in this module and the provider has none of its own — so there is
    // no second door. Safe to call unconditionally: the refresh token is
    // untouched, so the silent path still gets its chance, and the caller's own
    // 401 arm (`attemptSilentRefresh`) installs a fresh token moments later.
    // ⚠️ UNCONDITIONAL, AND A COMPARE-AND-CLEAR VARIANT WAS TRIED AND REVERTED.
    // Clearing only when the cached token still equals the one that failed looks
    // safer under concurrency, but it gets the important case backwards: Google's
    // revocation kills EVERY token of the (user, client_id) grant at once, so a
    // late 401 from a superseded token means the replacement is dead too — and
    // skipping the clear then leaves `isTokenValid()` blessing it for up to an
    // hour, which is the "Reconnected on a dead grant" loop this hook exists to
    // break. The cost of the opposite mistake is one redundant refresh, which
    // succeeds if the grant is live.
    if (status === 401) invalidateAccessToken();

    // ⚠️ A THROTTLE IS NOT A MISSING FILE. Google answers rate limiting with 403,
    // so without this guard "you are going too fast" arrived as
    // `DriveFileNotFoundError` — and `photoStore` reacts to that by calling
    // `markUnresolved`, which flips a healthy photo to "missing" app-wide: the
    // save button vanishes, the footer offers "Replace photo", every thumbnail
    // blanks. One burst of per-photo metadata calls is exactly how a family earns
    // a `userRateLimitExceeded`, so the failure mode was self-inflicted and
    // arrived in bulk. `podAccess` had the matching problem on the other side,
    // telling a family they lacked permission to their own `.beanpod`.
    //
    // One `photoStore` call site was already narrowed to `status === 404` for this
    // reason. That patched one symptom; classifying correctly here fixes the other
    // three without each having to know.
    //
    // A FULL DRIVE (`storageQuotaExceeded`) rides the same arm for the same
    // reason: it is a 403 that says nothing about the file, so as a
    // `DriveFileNotFoundError` it flipped photos to "missing" and told a family
    // with no free space that they lacked permission. Consumers recognise it
    // with `isDriveStorageFull` (`@/utils/podAccess`), duck-typed on `reason`.
    if (status === 403 && (isGoogleThrottleReason(reason) || isGoogleStorageQuotaReason(reason))) {
      throw new DriveApiError(message, status, reason);
    }

    // A refused APP PROPERTY is not a missing file either (spike S1, 2026-12-11): a stamped
    // update over Drive's per-property or per-file limit answers 403 with one of these two
    // reasons, and writes nothing. The provider lands that save with the plain media upload
    // (`isDrivePropertyLimit`); read as "file missing" it would start a relink instead.
    if (status === 403 && isDrivePropertyLimitReason(reason)) {
      throw new DriveApiError(message, status, reason);
    }

    // 404 Not Found or a genuine 403 Forbidden both mean "the file isn't accessible
    // to this caller" — photoStore treats these identically (flags the photo as
    // unresolved). `reason` rides along so telemetry can still name the refusal.
    if (status === 404 || status === 403) {
      throw new DriveFileNotFoundError(message, status, reason);
    }
    // A 400 carries its reason too: `invalidSharingRequest` and `badRequest` are different
    // faults, and the reason is the only part a diagnostic record may carry (the message can
    // quote an email address). Only 400: `isDriveThrottle` (`podAccess.ts`) reads `.reason`
    // without a status, so a reason on a 429 or 5xx would change how sync classifies it.
    throw new DriveApiError(message, status, status === 400 ? reason : undefined);
  }

  return res;
}

const PROPERTY_LIMIT_REASONS = new Set([
  'propertyLengthLimitExceeded',
  'propertyCountLimitExceeded',
]);

function isDrivePropertyLimitReason(reason: string | undefined): boolean {
  return reason !== undefined && PROPERTY_LIMIT_REASONS.has(reason);
}

/** Drive refused a write's app properties (a stamp over its limits); the content was not written. */
export function isDrivePropertyLimit(e: unknown): boolean {
  return e instanceof DriveApiError && e.status === 403 && isDrivePropertyLimitReason(e.reason);
}

/**
 * Custom error class for Drive API errors.
 * Includes the HTTP status code for retry logic.
 */
export class DriveApiError extends Error {
  readonly status: number;
  /**
   * Google's `error.errors[0].reason`, when the body carried one.
   *
   * Load-bearing for 403, which Google uses for BOTH "you may not" and "you are
   * going too fast". Consumers duck-type on `.status` (see `podAccess.ts`), so
   * without the reason riding along they cannot tell a throttle from a refusal
   * and a rate limit reads as "you lack permission to your own family file".
   */
  readonly reason?: string;
  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.reason = reason;
  }
}

/**
 * Thrown when a Drive file can't be found or accessed (404/403).
 * Callers can use `instanceof DriveFileNotFoundError` to handle missing
 * files distinctly from other Drive API errors (e.g. mark a photo as
 * unresolved and show Replace/Remove UI).
 */
export class DriveFileNotFoundError extends DriveApiError {
  constructor(message: string, status: number, reason?: string) {
    super(message, status, reason);
    this.name = 'DriveFileNotFoundError';
  }
}

/**
 * Thrown when OUR sized request deadline (`requestTimeoutMs`) fires before
 * Drive answers. Not a Google 408: status 408 is kept so existing
 * `.status === 408` duck-typing (`podAccess`, `refreshFailure`) still reads it
 * as a timeout, and `timedOut` is what tells it apart from a genuine Google 408
 * in `classifyTransientFailure` (`@/utils/transientFailure`).
 *
 * The message states only the transport fact. It never says what happens next:
 * `driveService` is called directly by stores and flows that do not queue, so
 * caller-specific guidance (retry, queue) belongs at the caller.
 *
 * ⚠️ A timeout does not prove the request did not land: the abort can fire
 * after Drive received the whole body.
 */
export class DriveTimeoutError extends DriveApiError {
  readonly timedOut = true;
  readonly timeoutMs: number;
  readonly bodyBytes: number;
  constructor(timeoutMs: number, bodyBytes: number) {
    super(
      `Drive request timed out after ${timeoutMs} ms (${bodyBytes} bytes sent) — slow or stalled connection`,
      408
    );
    // Literal, never the class name: the prod build minifies, and telemetry
    // reports `error.name` as `error_code`.
    this.name = 'DriveTimeoutError';
    this.timeoutMs = timeoutMs;
    this.bodyBytes = bodyBytes;
  }
}
