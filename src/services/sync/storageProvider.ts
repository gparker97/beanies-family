/**
 * StorageProvider interface — abstracts file storage backends.
 *
 * Both local filesystem (File System Access API) and Google Drive
 * implement this interface, making the sync engine backend-agnostic.
 */
import type { TransientFailure } from '@/utils/transientFailure';
import type { DriveStamp } from '@/services/automerge/worker/driveFloor';

/**
 * Cheap metadata probe result (#61): a monotonic revision counter (null when the
 * backend has none) plus mtime, from ONE round-trip. Part of the provider
 * contract, so it lives HERE (the abstraction), not in the guard feature module.
 */
export interface RemoteMarker {
  revision: string | null;
  modifiedTime: string | null;
  /**
   * The file's CONTENT identifier, namespaced (`md5:<hex>`, see
   * `toStoredContentId`), or absent/null when the backend has none. Only Drive
   * sets it. Opaque here: every comparison of it lives in `remoteBaseline.ts`
   * (`compareMarkers`) and, against the Drive floor's write marker, in
   * `staleFileRepair.decideHoldsDevice`.
   */
  contentId?: string | null;
}

/** The ack a `write()` returns (#61): the revision the file is at after our write. */
export interface WriteAck {
  revision: string | null;
  /** The content id of the bytes Drive stored for this write (see {@link RemoteMarker}). */
  contentId?: string | null;
  /** The new head revision's id (Drive only): the revision a restore point pins (R3.13). */
  headRevisionId?: string | null;
  /**
   * The bytes did NOT reach the backend — they were queued for when the
   * connection returns.
   *
   * ⚠️ IT EXISTS BECAUSE A QUEUED WRITE USED TO LOOK LIKE A SUCCESSFUL ONE.
   * `GoogleDriveProvider.write` catches a network failure, enqueues, and
   * returns — so `doSave` ran on to `recordSaveSuccess()` and the save-complete
   * callbacks stamped a fresh "Last Saved" for a write that never left the
   * device. An offline user was told their work was safe on Drive while it sat
   * in a session-storage queue.
   *
   * A caller that sees this must NOT record a save success, and must not treat
   * anything downstream (a revision, a baseline) as established.
   */
  queued?: true;
  /**
   * Set with `queued`: the transient class that queued it (`timeout` / `server` /
   * `network`, from `classifyTransientFailure`). `doSave` logs it as `detail` on
   * `save-queued`, so a pod that keeps timing out is distinguishable from an offline
   * device in telemetry.
   */
  queuedReason?: TransientFailure;
}

export interface StorageProvider {
  /** Provider type identifier */
  readonly type: 'local' | 'google_drive';

  /**
   * Write content to the storage backend.
   *
   * Returns a {@link WriteAck} carrying the file's resulting revision when the
   * backend can report one (Drive); a `void`-returning implementation still
   * satisfies this, so the three non-Drive providers and every test double need
   * no change (#61 C14b). `doSave` is the ONLY reader and narrows the union
   * explicitly (`ack ? ack.revision : null`) — nothing else touches it.
   *
   * `stamp` (stale-file protection R2.10): the lineage and heads of the document being
   * written, for the backend to keep beside the content. Only Drive stores one (in the
   * file's private app properties); every other provider ignores it. `null` or absent: no
   * stamp, and the upload is exactly the unstamped one.
   */
  write(content: string, stamp?: DriveStamp | null): Promise<WriteAck | void>;

  /** Read content from the storage backend. Returns null if file is empty or missing. */
  read(): Promise<string | null>;

  /** Get last-modified timestamp (lightweight check for polling). Returns ISO string or null. */
  getLastModified(): Promise<string | null>;

  /** Check if the provider is ready (has permission / valid token) */
  isReady(): Promise<boolean>;

  /** Request access from the user (permission prompt or OAuth). Must be called from user gesture. */
  requestAccess(): Promise<boolean>;

  /** Persist provider config to IndexedDB for session restore */
  persist(familyId: string): Promise<void>;

  /** Clear persisted provider config from IndexedDB */
  clearPersisted(familyId: string): Promise<void>;

  /** Clean up provider resources */
  disconnect(): Promise<void>;

  /** Human-readable display name (filename or "Google Drive") */
  getDisplayName(): string;

  /** Google Drive file ID, or null for local provider */
  getFileId(): string | null;

  /** Cloud account email (e.g. Google account), or null for local/unknown */
  getAccountEmail(): string | null;

  /**
   * Whether this provider can detect external changes via inexpensive local
   * polling. Implementations returning `true` opt into the per-tick
   * `fetchAndMergeRemote` loop — the sync engine wires up a
   * `usePollWhileVisible` watcher when such a provider becomes active.
   *
   * `LocalStorageProvider` returns true (FSA `getLastModified()` is O(1) OS
   * metadata, cheap to poll). `GoogleDriveProvider` returns false (an HTTP
   * call every 15s is the wrong shape for Drive — it uses save-time
   * `fetchAndMergeRemote` instead). Optional method; treat absent as false.
   */
  supportsLocalPolling?(): boolean;

  /**
   * Cheap metadata probe: a monotonic revision counter (null when the backend
   * has none) plus mtime, in ONE round-trip (#61 C14a). When absent, the sync
   * layer falls back to `getLastModified()` in one place, so providers without
   * a revision (local / capacitor / memory) are untouched. Only Google Drive
   * implements it (Drive's `version` field). The returned revision is already
   * namespaced (`ver:` prefix) — an opaque string compared with `!==` only.
   * Drive also returns its `md5Checksum` as `contentId` (requirement 11).
   */
  getRemoteMarker?(): Promise<RemoteMarker>;

  // ─── Plan B (ADR-032) incremental change-log — optional multi-object API ─────
  //
  // A provider that can store sibling objects beside the `.beanpod` (Google Drive
  // app-folder files, a local sibling directory) implements ALL FOUR to opt into
  // incremental delta sync. A provider missing any of them stays whole-doc-only
  // (graceful, logged degradation) — `getAuxStore()` returns null for it.

  /** List the names of every aux object (change-log chunks) for this family. */
  listAux?(): Promise<string[]>;
  /** Read one aux object's content, or null if absent (pruned/never-written). */
  readAux?(name: string): Promise<string | null>;
  /** Create/overwrite one aux object (chunks are immutable — name never reused). */
  writeAux?(name: string, content: string): Promise<void>;
  /** Delete one aux object (compaction). A no-op if already absent. */
  deleteAux?(name: string): Promise<void>;

  // ─── Restore points (stale-file protection R3) — optional revision API ──────
  //
  // A provider that keeps a version history of the family file (Google Drive) implements ALL
  // FIVE to offer restore points; `getRevisionStore()` returns null for any other provider, so
  // local, Capacitor and memory files have none. Called only from `restorePoints.ts`.

  /** The file's revisions, OLDEST FIRST, as Drive lists them (spike S1). */
  listRevisions?(): Promise<RevisionInfo[]>;
  /** One revision's content (the bytes that write stored), or null when empty. */
  readRevision?(revisionId: string): Promise<string | null>;
  /** Keep this revision forever (`keepForever: true`): a restore point. */
  pinRevision?(revisionId: string): Promise<void>;
  /**
   * Delete one revision, permanently. ⚠️ Deleting the HEAD revision reverts the file's content
   * to the previous one (spike S1): only `restorePoints.decidePrune` may choose what goes here.
   */
  deleteRevision?(revisionId: string): Promise<void>;
  /** A fresh metadata read of the file's head revision id (the prune's guard), or null. */
  getHeadRevisionId?(): Promise<string | null>;
}

/** One entry of a file's revision list (restore points, R3). */
export interface RevisionInfo {
  id: string;
  /** When that write landed (ISO, server clock), or null when not reported. */
  modifiedTime: string | null;
  /** Pinned: Drive keeps it until it is deleted. */
  keepForever: boolean;
  /** Stored bytes, when reported (used to bound a restore before downloading). */
  size: number | null;
}

/** The five revision methods bound together, or null when the provider has no history. */
export interface RevisionStore {
  list(): Promise<RevisionInfo[]>;
  read(revisionId: string): Promise<string | null>;
  pin(revisionId: string): Promise<void>;
  delete(revisionId: string): Promise<void>;
  headRevisionId(): Promise<string | null>;
}

export function getRevisionStore(p: StorageProvider): RevisionStore | null {
  if (
    p.listRevisions &&
    p.readRevision &&
    p.pinRevision &&
    p.deleteRevision &&
    p.getHeadRevisionId
  ) {
    return {
      list: () => p.listRevisions!(),
      read: (id) => p.readRevision!(id),
      pin: (id) => p.pinRevision!(id),
      delete: (id) => p.deleteRevision!(id),
      headRevisionId: () => p.getHeadRevisionId!(),
    };
  }
  return null;
}

export type StorageProviderType = StorageProvider['type'];

/** The four aux methods bound together, or null if the provider is whole-doc-only. */
export interface AuxStore {
  list(): Promise<string[]>;
  read(name: string): Promise<string | null>;
  write(name: string, content: string): Promise<void>;
  delete(name: string): Promise<void>;
}

/** Bind a provider's optional aux methods into an `AuxStore`, or null if it
 * doesn't implement the full set (→ the family stays on the whole-doc path). */
export function getAuxStore(p: StorageProvider): AuxStore | null {
  if (p.listAux && p.readAux && p.writeAux && p.deleteAux) {
    return {
      list: () => p.listAux!(),
      read: (name) => p.readAux!(name),
      write: (name, content) => p.writeAux!(name, content),
      delete: (name) => p.deleteAux!(name),
    };
  }
  return null;
}
