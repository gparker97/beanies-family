/**
 * Offline queue for photo uploads.
 *
 * Distinct from `offlineQueue.ts` (which is a single-slot `.beanpod`
 * replacement): this queue holds multiple independent upload operations,
 * each with its own compressed Blob and target entity metadata.
 *
 * Storage: IndexedDB `beanies-photo-queue-{familyId}`, store `uploads`,
 * keyPath `id`. Survives tab close. Cleared on sign-out via
 * `deletePhotoQueueDatabase` (called from `database.ts:deleteFamilyDatabase`).
 *
 * Flush: registers a single `window.addEventListener('online', ...)` per
 * module lifetime. On online, iterates pending entries and invokes the
 * handler photoStore registered via `setFlushHandler`. Entries are removed
 * only on successful handler completion; failures stay queued for the
 * next online event.
 *
 * Retry (#95 R5.27): a drain with a failure re-arms ONE timer on a capped backoff, 5 s doubling
 * to 5 min (`retryBackoff`), never a fixed 5 s forever. A clean drain and the `online` event
 * reset it. While the family is read-only nothing drains at all (`skipWhileReadOnly`) and no
 * timer is armed: every upload would be refused, so retrying would only re-upload to Drive.
 * `photoStore` drains again when the family becomes writable.
 */

import { logEvent } from '@/services/telemetry';
import { ReadOnlyError, skipWhileReadOnly } from '@/services/automerge/worker/writeGate';
import { failureBackoff } from '@/utils/backoff';

const DB_PREFIX = 'beanies-photo-queue-';
const STORE_NAME = 'uploads';
const DB_VERSION = 1;

/** Soft cap — photoStore warns via toast when the queue hits this depth. */
export const QUEUE_SOFT_CAP = 20;

export interface QueuedPhotoUpload {
  id: string; // random UUID for the queue entry
  photoId: string; // the eventual PhotoAttachment.id
  entityCollection: string; // e.g. 'activities', 'familyMembers'
  entityId: string; // the entity whose photoIds we'll push to
  blob: Blob;
  filename: string; // the Drive object name, e.g. 'beanies-photo-<photoId>.jpg'
  mime: string;
  width: number;
  height: number;
  sizeBytes: number;
  fileName?: string; // original user filename (PDFs) — preserved across the offline path
  createdBy?: string;
  createdAt: number; // epoch ms
  /** The family the upload belongs to. Absent on entries queued before 2026-10. */
  familyId?: string;
}

/**
 * Drains one entry. `familyId` is the family the drain was started for: the handler must
 * refuse (throw, so the entry stays queued) when that is no longer the active family.
 */
type FlushHandler = (entry: QueuedPhotoUpload, familyId: string) => Promise<void>;

let currentFamilyId: string | null = null;
let dbPromise: Promise<IDBDatabase> | null = null;
let flushHandler: FlushHandler | null = null;
let isListening = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
/** The drain retry ladder: 5 s doubling to 5 min. Reset by a clean drain and by `online`. */
const retryBackoff = failureBackoff({ baseMs: 5_000, maxMs: 300_000 });
/** Failed drains in a row, for the retry event's attempt number. Reset with `retryBackoff`. */
let failedDrains = 0;

function resetRetryBackoff(): void {
  retryBackoff.succeed();
  failedDrains = 0;
}

/**
 * Bind the queue to a family. Opens the IDB database and attaches the
 * online listener. Call on sign-in after the Automerge doc is loaded.
 */
export function setActiveFamily(familyId: string): void {
  // Round 3: re-binding the SAME family keeps its handle (a drain in flight holds it); a
  // different family closes the old one, which would otherwise block that queue's delete.
  if (currentFamilyId !== familyId || !dbPromise) {
    retireHandle(currentFamilyId, dbPromise);
    dbPromise = null;
    currentFamilyId = familyId;
    bindDB();
  }
  startListening();
  // Attempt an immediate flush in case entries are already pending.
  if (navigator.onLine && flushHandler) {
    flushInBackground();
  }
}

/**
 * Open the bound family's database if no handle is held: on activation, and again on the
 * next flush or enqueue after an open that failed (the failed handle is forgotten, so a
 * transient failure does not need a fresh `setActiveFamily` to recover). Returns the handle,
 * or null when no family is bound.
 */
function bindDB(): Promise<IDBDatabase> | null {
  if (!dbPromise && currentFamilyId) {
    const handle = openDB(currentFamilyId);
    dbPromise = handle;
    // A failed open (quota, private mode, a blocked upgrade) is logged, never an unhandled
    // rejection, and forgets the dead handle so the next activation, flush or enqueue
    // reopens it through here.
    handle.catch((e: unknown) => {
      logEvent({
        level: 'warn',
        surface: 'photo-upload-flush',
        message: 'photo queue database could not be opened',
        error: e,
        context: { action: 'open-failed', error_code: errorCode(e) },
      });
      if (dbPromise === handle) dbPromise = null;
    });
  }
  return dbPromise;
}

/**
 * Clear the active family reference (e.g. on sign-out).
 * Does NOT delete the database — call `deletePhotoQueueDatabase` for that.
 */
export function clearActiveFamily(): void {
  stopListening();
  // Close, not just forget: a leaked connection blocks `deletePhotoQueueDatabase` (sign-out,
  // forget family) for as long as the tab lives. A drain still running on it finishes its
  // current entry, then stops at the family check.
  retireHandle(currentFamilyId, dbPromise);
  dbPromise = null;
  currentFamilyId = null;
}

/**
 * Close a handle the module no longer names. A drain still running for that family holds it
 * to remove the entry it is finishing, so the close waits for that drain to settle.
 */
function retireHandle(familyId: string | null, handle: Promise<IDBDatabase> | null): void {
  const running = familyId ? inFlightFlush.get(familyId) : undefined;
  if (running) void running.finally(() => closeHandle(handle));
  else closeHandle(handle);
}

/** Close a queue handle once it opens; an open that failed has nothing to close. */
function closeHandle(handle: Promise<IDBDatabase> | null): void {
  if (!handle) return;
  handle.then(
    (db) => db.close(),
    () => {}
  );
}

/**
 * Register the handler that drains a queued entry (photoStore provides this).
 * Must successfully complete Drive upload + Automerge mutation before resolving.
 */
export function setFlushHandler(handler: FlushHandler): void {
  flushHandler = handler;
  // If entries are already pending and we're online, flush immediately.
  if (navigator.onLine && currentFamilyId) {
    flushInBackground();
  }
}

/**
 * Enqueue a photo upload. Returns the queue entry id.
 */
export async function enqueueUpload(
  entry: Omit<QueuedPhotoUpload, 'id' | 'createdAt'>
): Promise<string> {
  const id = crypto.randomUUID();
  const full: QueuedPhotoUpload = { ...entry, id, createdAt: Date.now() };
  if (entry.familyId && entry.familyId !== currentFamilyId) {
    throw new Error('photoUploadQueue: the entry belongs to a family the queue is not bound to.');
  }
  const db = await requireDB();
  await withStore(db, 'readwrite', (store) => store.put(full));
  return id;
}

/**
 * List all pending entries (optionally scoped to one entity).
 */
export async function getPending(
  entityCollection?: string,
  entityId?: string
): Promise<QueuedPhotoUpload[]> {
  if (!dbPromise) return [];
  const db = await dbPromise;
  const all = await withStore<QueuedPhotoUpload[]>(db, 'readonly', (store) => store.getAll());
  if (!entityCollection || !entityId) return all;
  return all.filter((e) => e.entityCollection === entityCollection && e.entityId === entityId);
}

/**
 * Remove a single entry (e.g. after successful flush or manual cancel).
 */
export async function removeFromQueue(id: string): Promise<void> {
  if (!dbPromise) return;
  const db = await dbPromise;
  await withStore(db, 'readwrite', (store) => store.delete(id));
}

/** The drain in progress PER FAMILY, so overlapping triggers share one pass (`flushQueue`). */
const inFlightFlush = new Map<string, Promise<void>>();

/**
 * Attempt to drain every pending entry through the registered handler.
 * Successful entries are removed; failures stay queued.
 *
 * Single-flight (C11): `setActiveFamily`, `setFlushHandler`, the `online` event, the retry
 * timer and `photoStore.activate` can all fire within the same tick, and two concurrent
 * drains handed the SAME entry to the handler twice — two Drive files for one photo. A call
 * that lands while a drain is running joins that drain's promise instead.
 */
export function flushQueue(): Promise<void> {
  if (!currentFamilyId || !flushHandler) return Promise.resolve();
  const familyId = currentFamilyId;
  const db = bindDB();
  if (!db) return Promise.resolve();
  // Keyed by family (round 3): a drain still finishing for the PREVIOUS family must not be
  // joined by a flush for the new one (it would stop at its next entry and drain nothing).
  const running = inFlightFlush.get(familyId);
  if (running) return running;
  // Never rejects: a handle that failed to open, or a store read that failed, is logged here
  // so a fire-and-forget trigger cannot surface it as an unhandled rejection.
  const run = drainOnce(familyId, db)
    .catch((e: unknown) => {
      logEvent({
        level: 'warn',
        surface: 'photo-upload-flush',
        message: 'photo queue drain could not read the queue',
        error: e,
        context: { action: 'drain-failed', error_code: errorCode(e) },
      });
    })
    .finally(() => {
      if (inFlightFlush.get(familyId) === run) inFlightFlush.delete(familyId);
    });
  inFlightFlush.set(familyId, run);
  return run;
}

/**
 * One pass over `familyId`'s queue, against the database handle captured when it started
 * (round 3). The family can change mid-drain (a switch, a sign-out): every entry is checked
 * against the ACTIVE family before it is handed over, the drain stops at the first mismatch,
 * and removal goes to the captured database, never to whatever `dbPromise` names by then.
 */
async function drainOnce(familyId: string, dbHandle: Promise<IDBDatabase>): Promise<void> {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  // Read-only: every upload would be refused, so nothing drains and no timer is armed (R5.27).
  // `photoStore` drains again when the family becomes writable.
  if (skipWhileReadOnly('photo-upload-flush')) return;
  const db = await dbHandle;
  const entries = await withStore<QueuedPhotoUpload[]>(db, 'readonly', (store) => store.getAll());
  if (entries.length === 0) {
    resetRetryBackoff();
    return;
  }

  logEvent({
    level: 'info',
    surface: 'photo-upload-flush',
    message: 'draining pending photo uploads',
    context: { action: 'drain-start', file_count: entries.length },
  });
  let anyFailed = false;
  for (const entry of entries) {
    const handler = flushHandler;
    if (currentFamilyId !== familyId || !handler) {
      logEvent({
        level: 'info',
        surface: 'photo-upload-flush',
        message: 'drain stopped: the active family changed',
        context: { action: 'drain-stopped-family-changed' },
      });
      return;
    }
    if (entry.familyId && entry.familyId !== familyId) {
      // Filed under the wrong family's queue: never uploaded into this family, never deleted
      // (it is still someone's photo). Logged so a stranded entry is visible.
      logEvent({
        level: 'warn',
        surface: 'photo-upload-flush',
        message: 'skipped a queued upload that belongs to another family',
        context: { action: 'drain-skipped-foreign-entry' },
      });
      continue;
    }
    try {
      await handler(entry, familyId);
      await withStore(db, 'readwrite', (store) => store.delete(entry.id));
    } catch (e) {
      if (e instanceof ReadOnlyError) {
        // The family turned read-only mid-drain (the refusal is already logged). Stop: every
        // later entry would be refused too. Not a failure, so no retry is armed; `photoStore`
        // drains again when the family is writable.
        logEvent({
          level: 'info',
          surface: 'photo-upload-flush',
          message: 'drain stopped: the family turned read-only',
          context: { action: 'drain-stopped-read-only' },
        });
        return;
      }
      console.warn('[photoUploadQueue] Flush failed for entry', entry.id, e);
      anyFailed = true;
      // Previously console-only — a genuine silent-failure gap. Surface to the
      // diagnostic firehose so stuck photo uploads are visible/queryable.
      logEvent({
        level: 'warn',
        surface: 'photo-upload-flush',
        message: `photo upload flush failed: ${e instanceof Error ? e.message : String(e)}`,
        error: e,
        context: { action: 'photo-upload-flush' },
      });
    }
  }

  if (!anyFailed) {
    resetRetryBackoff();
    return;
  }
  // Something failed (typically because we're offline again): retry on the capped backoff so we
  // don't sit idle until the next online event, and never hammer Drive every 5 s forever.
  if (currentFamilyId === familyId) {
    // One clock read for both, so the delay armed (and logged) is exactly the ladder's step.
    const now = performance.now();
    const startsEpisode = retryBackoff.fail(now);
    failedDrains += 1;
    const delay = retryBackoff.delayMs(now);
    // The first failure of an episode is the warning; the later retries are counted, not raised.
    logEvent({
      level: startsEpisode ? 'warn' : 'info',
      surface: 'photo-upload-flush',
      message: 'photo queue retry scheduled',
      context: {
        action: 'retry-scheduled',
        consecutive_failures: failedDrains,
        detail: `next_delay_ms=${delay}`,
      },
    });
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (navigator.onLine) flushInBackground();
    }, delay);
  }
}

/**
 * Delete the entire queue database (sign-out cleanup).
 */
export async function deletePhotoQueueDatabase(familyId: string): Promise<void> {
  // Close any open handle for this family before deleting.
  if (currentFamilyId === familyId && dbPromise) {
    try {
      const db = await dbPromise;
      db.close();
    } catch (e) {
      // The open itself failed (quota, private mode): nothing to close, but the delete below
      // still runs. Logged, because a queue that cannot be opened is also one that cannot drain.
      logEvent({
        level: 'warn',
        surface: 'photo-upload-flush',
        message: 'photo queue handle could not be closed before delete',
        error: e,
        context: { action: 'queue-close-failed' },
      });
    }
    dbPromise = null;
    // Unbind too: `bindDB` reopens a bound family's missing handle on the next flush or
    // enqueue, which here would recreate the queue this call is deleting.
    currentFamilyId = null;
  }
  // Never rejects: sign-out must not stall on queue cleanup. A refused or blocked delete is
  // reported so a queue that survives sign-out (and would flush under the next sign-in of a
  // DIFFERENT family on this device) is visible in the firehose.
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_PREFIX + familyId);
    req.onsuccess = () => resolve();
    req.onerror = () => {
      logEvent({
        level: 'warn',
        surface: 'photo-upload-flush',
        message: 'photo queue database delete failed',
        error: req.error,
        context: { action: 'queue-delete-failed', error_code: 'error' },
      });
      resolve();
    };
    req.onblocked = () => {
      logEvent({
        level: 'warn',
        surface: 'photo-upload-flush',
        message: 'photo queue database delete blocked by another tab',
        context: { action: 'queue-delete-failed', error_code: 'blocked' },
      });
      resolve();
    };
  });
}

// --- internals ---

function openDB(familyId: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_PREFIX + familyId, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function requireDB(): Promise<IDBDatabase> {
  const handle = bindDB();
  if (!handle) {
    throw new Error('photoUploadQueue: no family bound. Call setActiveFamily() before enqueueing.');
  }
  try {
    return await handle;
  } catch (e) {
    throw new Error(`photoUploadQueue: the queue database could not be opened (${errorCode(e)}).`, {
      cause: e,
    });
  }
}

function withStore<T = void>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const store = tx.objectStore(STORE_NAME);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.onerror = () => reject(tx.error);
  });
}

function handleOnline(): void {
  // Back online is a fresh start: the next failure begins a new episode at 5 s.
  resetRetryBackoff();
  flushInBackground();
}

/** Fire-and-forget drain. `flushQueue` already logs its own failures; this catch is the floor. */
function flushInBackground(): void {
  flushQueue().catch((e: unknown) => {
    logEvent({
      level: 'warn',
      surface: 'photo-upload-flush',
      message: 'background photo queue flush failed',
      error: e,
      context: { action: 'drain-failed', error_code: errorCode(e) },
    });
  });
}

function errorCode(e: unknown): string {
  return e instanceof Error ? e.name || 'Error' : 'unknown';
}

function startListening(): void {
  if (isListening) return;
  window.addEventListener('online', handleOnline);
  isListening = true;
}

function stopListening(): void {
  if (!isListening) return;
  window.removeEventListener('online', handleOnline);
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  isListening = false;
}

// Exported for tests only.
export const __internals = {
  async reset(): Promise<void> {
    stopListening();
    if (dbPromise) {
      try {
        const db = await dbPromise;
        db.close();
      } catch {
        // ignore
      }
    }
    dbPromise = null;
    currentFamilyId = null;
    flushHandler = null;
    inFlightFlush.clear();
    resetRetryBackoff();
  },
};
