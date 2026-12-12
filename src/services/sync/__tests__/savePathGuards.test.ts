/**
 * Save-path guards from the 2026-10-03 data-layer audit (C4, C12, C13): the write race
 * check, the captured-state abort, the no-key deferral, the Force Save repair over a torn
 * local file, the load() telemetry, and the pending save a cancelled pick restores.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { BeanpodFileV4 } from '@/types/syncFileV4';

vi.mock('@/services/sync/capabilities', () => ({
  supportsFileSystemAccess: vi.fn(() => false),
  isNative: vi.fn(() => false),
}));
vi.mock('@/services/sync/fileHandleStore', () => ({
  getFileHandle: vi.fn(async () => null),
  verifyPermission: vi.fn(async () => true),
  getProviderConfig: vi.fn(async () => null),
}));
vi.mock('@/services/sync/fileSync', async (importOriginal) => ({
  beanpodVersionFor: (await importOriginal<typeof import('@/services/sync/fileSync')>())
    .beanpodVersionFor,
  reEncryptEnvelope: vi.fn((env: BeanpodFileV4) => JSON.stringify(env)),
  parseBeanpodV4: vi.fn((text: string) => JSON.parse(text) as BeanpodFileV4),
  openFilePicker: vi.fn(async () => null),
}));
vi.mock('@/services/indexeddb/database', () => ({
  getActiveFamilyId: vi.fn(() => 'fam'),
  clearUnpushedAtSignOutMarker: vi.fn(),
}));
vi.mock('@/services/familyContext', () => ({ createFamilyWithId: vi.fn(async () => {}) }));
vi.mock('@/services/automerge/worker/docClient', () => ({
  setFamilyKey: vi.fn(),
  persistEnvelope: vi.fn(async () => {}),
  exportEncryptedPayload: vi.fn(async () => ({ payload: 'p==', heads: ['h'], lineage: null })),
  mergeRemoteEnvelope: vi.fn(async () => ({ action: 'merged', dirty: false, remoteHeads: ['h'] })),
  setLocalChangeHandler: vi.fn(),
  setCachePersistFailedHandler: vi.fn(),
  noteRemoteBaseline: vi.fn(),
  logMergeTerminus: vi.fn(),
  getHeads: vi.fn(async () => ({ heads: ['h'] })),
  documentHoldsCacheOf: vi.fn(() => true),
}));
vi.mock('@/services/sync/offlineQueue', () => ({
  enqueueOfflineSave: vi.fn(),
  enqueueSeqNow: vi.fn(() => 0),
  noteSaveLanded: vi.fn(),
  setFlushProvider: vi.fn(),
  setResaveHandler: vi.fn(),
}));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/services/telemetry', () => ({ logEvent: vi.fn() }));
vi.mock('@/stores/translationStore', () => ({
  useTranslationStore: () => ({ t: (k: string) => k }),
}));
vi.mock('@/composables/useToast', () => ({ showToast: vi.fn() }));
vi.mock('@/utils/beanpodFilename', () => ({ isConflictFilename: vi.fn(() => false) }));

import * as syncService from '../syncService';
import * as docClient from '@/services/automerge/worker/docClient';
import { logEvent } from '@/services/telemetry';
import { CorruptPayloadError, RemoteMergeError } from '@/types/sync';
import { clearUnpushedAtSignOutMarker } from '@/services/indexeddb/database';
import { envelopeFingerprint } from '../envelopeMerge';

const KEY = {} as CryptoKey;

function envelope(over: Partial<BeanpodFileV4> = {}): BeanpodFileV4 {
  return {
    version: '4.0',
    familyId: 'fam',
    familyName: 'Fam',
    keyId: 'k',
    wrappedKeys: {},
    passkeyWrappedKeys: {},
    inviteKeys: {},
    encryptedPayload: 'payload',
    ...over,
  };
}

/** A Drive-shaped provider with a scripted revision counter (and, optionally, content ids). */
function drive(opts: { probe: string; ack: string; probeContent?: string; ackContent?: string }) {
  return {
    type: 'google_drive' as const,
    read: vi.fn(async () => JSON.stringify(envelope())),
    write: vi.fn(async (): Promise<{ revision: string | null; contentId?: string | null }> => ({
      revision: opts.ack,
      contentId: opts.ackContent ?? null,
    })),
    getLastModified: vi.fn(async () => null),
    getRemoteMarker: vi.fn(
      async (): Promise<{ revision: string; modifiedTime: null; contentId?: string | null }> => ({
        revision: opts.probe,
        modifiedTime: null,
        contentId: opts.probeContent ?? null,
      })
    ),
    getDisplayName: () => 'pod.beanpod',
    getFileId: () => 'file',
    getAccountEmail: () => null,
    supportsLocalPolling: () => false,
  };
}

/** A persisted baseline row as the codec writes it (requirement 11: `c` and `e` always present). */
const rowOf = (
  r: string | null,
  h: string | null,
  c: string | null = null,
  e: string | null = null
): string => JSON.stringify({ r, h, c, e });

/**
 * Requirement 15: the envelope fingerprint a landed write or merge records. Drive's file and
 * ours are the same `envelope()` here, so the merge and the write record the same value.
 */
const heldFp = (): Promise<string> => envelopeFingerprint(envelope());

const committed = (): string[] =>
  vi.mocked(docClient.noteRemoteBaseline).mock.calls.map((c) => c[0] as string);

const advanceDetails = (): unknown[] =>
  vi
    .mocked(logEvent)
    .mock.calls.filter((c) => (c[0].context as { action?: string }).action === 'write-advance')
    .map((c) => (c[0].context as { detail?: unknown }).detail);

const actions = (): unknown[] =>
  vi
    .mocked(logEvent)
    .mock.calls.map((c) => (c[0].context as { action?: unknown } | undefined)?.action);

beforeEach(() => {
  vi.clearAllMocks();
  syncService.reset();
});

// L4 (browser re-walk, 2026-12-12): a startup flush ran the save with no family key (the family's
// data had been cleared, or the device was not unlocked yet) and reported "resave declined".
describe("the offline queue's resave", () => {
  it("defers as 'no-key' when no family key is installed, and never reaches the provider", async () => {
    const { setResaveHandler } = await import('@/services/sync/offlineQueue');
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    syncService.setProvider(p as never, 'fam');

    const resave = vi.mocked(setResaveHandler).mock.calls.at(-1)![0]!;
    expect(await resave()).toBe('no-key');
    expect(p.read).not.toHaveBeenCalled();
    expect(p.write).not.toHaveBeenCalled();

    syncService.setFamilyKey(KEY, envelope());
    await expect(resave()).resolves.toBe(true); // with a key it is the ordinary save
  });
});

describe('write race detection (audit C4)', () => {
  it('WITHOUT a content id, a revision that jumped by MORE than one is logged as write-raced and re-merged once', async () => {
    const p = drive({ probe: 'ver:10', ack: 'ver:13' });
    // The file really is at the ack's revision once the write lands.
    p.write.mockImplementation(async () => {
      p.getRemoteMarker.mockImplementation(async () => ({
        revision: 'ver:13',
        modifiedTime: null,
      }));
      return { revision: 'ver:13' };
    });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());

    await expect(syncService.save()).resolves.toBe(true); // the write DID land
    expect(actions()).toContain('write-raced');
    // Round 3: the raced ack neither certifies nor NULLS the baseline. The last commit is
    // still the pre-write merge's (the probe revision), never `{r:null}`.
    expect(committed()).not.toContain(rowOf(null, null));
    expect(committed().at(-1)).toBe(rowOf('ver:10', 'h', null, await heldFp()));

    // The scheduled re-merge reads again (the file's revision moved past the baseline's),
    // compares heads in the merge, and only THEN commits the file's revision.
    await vi.waitFor(() => expect(p.read).toHaveBeenCalledTimes(2));
    const fp = await heldFp();
    await vi.waitFor(() => expect(committed().at(-1)).toBe(rowOf('ver:13', 'h', null, fp)));
    expect(committed()).not.toContain(rowOf(null, null));
    expect(p.write).toHaveBeenCalledTimes(1);
  });

  it('our OWN write (+1) is not a race, and commits the baseline as before', async () => {
    const p = drive({ probe: 'ver:10', ack: 'ver:11' });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());

    await expect(syncService.save()).resolves.toBe(true);
    expect(actions()).not.toContain('write-raced');
    // Round 3: the success path logs its advance too, so a race RATE is measurable.
    const advance = vi
      .mocked(logEvent)
      .mock.calls.find((c) => (c[0].context as { action?: string }).action === 'write-advance');
    expect(advance?.[0].context).toMatchObject({ detail: 'advance=1' });
    expect(vi.mocked(docClient.noteRemoteBaseline).mock.calls.at(-1)?.[0]).toBe(
      rowOf('ver:11', 'h', null, await heldFp())
    );
  });
});

/**
 * Requirement 12: Drive advances `version` on its own after an upload, so "+2" with a
 * content id on the ack is not evidence of a race. The write commits clean, and the
 * re-merge's probe settles it on content: one metadata call, no download, unless a peer
 * really wrote after us.
 */
describe('a false race costs one probe, not a download (requirement 12)', () => {
  it('own bytes: commits the ack clean, the re-merge probe answers unchanged, nothing is read again', async () => {
    const p = drive({
      probe: 'ver:10',
      probeContent: 'md5:old',
      ack: 'ver:13',
      ackContent: 'md5:ours',
    });
    p.write.mockImplementation(async () => {
      // After the upload Drive still holds our bytes; only `version` drifted.
      p.getRemoteMarker.mockImplementation(async () => ({
        revision: 'ver:14',
        modifiedTime: null,
        contentId: 'md5:ours',
      }));
      return { revision: 'ver:13', contentId: 'md5:ours' };
    });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());

    await expect(syncService.save()).resolves.toBe(true);
    expect(actions()).not.toContain('write-raced');
    expect(committed().at(-1)).toBe(rowOf('ver:13', 'h', 'md5:ours', await heldFp()));
    expect(clearUnpushedAtSignOutMarker).toHaveBeenCalledWith('fam');

    await vi.waitFor(() => expect(advanceDetails()).toContain('advance=3;confirmed=own-bytes'));
    expect(p.read).toHaveBeenCalledTimes(1); // the pre-save read only
    expect(p.getRemoteMarker).toHaveBeenCalledTimes(2); // pre-save probe + the confirm
    expect(committed().at(-1)).toBe(rowOf('ver:13', 'h', 'md5:ours', await heldFp())); // the drift is not persisted
  });

  it('peer after: the re-merge probe sees other bytes, reads and merges as today', async () => {
    const p = drive({
      probe: 'ver:10',
      probeContent: 'md5:old',
      ack: 'ver:13',
      ackContent: 'md5:ours',
    });
    p.write.mockImplementation(async () => {
      p.getRemoteMarker.mockImplementation(async () => ({
        revision: 'ver:14',
        modifiedTime: null,
        contentId: 'md5:peer',
      }));
      return { revision: 'ver:13', contentId: 'md5:ours' };
    });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());

    await expect(syncService.save()).resolves.toBe(true);
    await vi.waitFor(() => expect(advanceDetails()).toContain('advance=3;confirmed=peer-after'));
    expect(p.read).toHaveBeenCalledTimes(2);
    const fp = await heldFp();
    await vi.waitFor(() => expect(committed().at(-1)).toBe(rowOf('ver:14', 'h', 'md5:peer', fp)));
    expect(p.write).toHaveBeenCalledTimes(1);
  });

  it('a malformed ack (no revision) re-probes and commits NULL heads AND a NULL content id', async () => {
    const p = drive({ probe: 'ver:10', probeContent: 'md5:old', ack: 'unused' });
    p.write.mockImplementation(async () => {
      p.getRemoteMarker.mockImplementation(async () => ({
        revision: 'ver:15',
        modifiedTime: null,
        contentId: 'md5:maybe-a-peer',
      }));
      return { revision: null, contentId: null };
    });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());

    await expect(syncService.save()).resolves.toBe(true);
    expect(committed().at(-1)).toBe(rowOf('ver:15', null, null));
  });
});

describe('state captured at doSave entry (audit C4/C3)', () => {
  it('ABORTS without writing, latching or counting a failure when the provider changes mid-save', async () => {
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    // A sign-out lands while the worker is serialising.
    vi.mocked(docClient.exportEncryptedPayload).mockImplementationOnce(async () => {
      syncService.reset();
      return { payload: 'p==', heads: ['h'], lineage: null } as never;
    });

    await expect(syncService.save()).resolves.toBe(false);
    expect(p.write).not.toHaveBeenCalled();
    expect(syncService.getConsecutiveSaveFailures()).toBe(0);
    expect(syncService.isRemoteBlocked()).toBeNull();
    expect(actions()).toContain('aborted-provider-changed');
  });
});

describe('round 3: the unpushed-at-signout marker is cleared once a save certifies the cache', () => {
  it('a certified write from a document that replayed this family cache clears the marker', async () => {
    const p = drive({ probe: 'ver:10', ack: 'ver:11' });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    await expect(syncService.save()).resolves.toBe(true);
    expect(clearUnpushedAtSignOutMarker).toHaveBeenCalledWith('fam');
  });

  it('NOT when the document did not replay the cache cleanly, and NOT on a raced write', async () => {
    vi.mocked(docClient.documentHoldsCacheOf).mockReturnValueOnce(false);
    const p = drive({ probe: 'ver:10', ack: 'ver:11' });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    await expect(syncService.save()).resolves.toBe(true);
    expect(clearUnpushedAtSignOutMarker).not.toHaveBeenCalled();

    syncService.reset();
    const raced = drive({ probe: 'ver:10', ack: 'ver:13' });
    syncService.setProvider(raced as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    await expect(syncService.save()).resolves.toBe(true);
    expect(clearUnpushedAtSignOutMarker).not.toHaveBeenCalled();
  });
});

describe('the marker on a non-Drive (local/native) save', () => {
  const local = () => ({
    type: 'local' as const,
    read: vi.fn(async () => null),
    write: vi.fn(async () => undefined),
    getLastModified: vi.fn(async () => null),
    getDisplayName: () => 'pod.beanpod',
    getFileId: () => null,
    getAccountEmail: () => null,
    supportsLocalPolling: () => false,
  });

  it('a landed local write clears the marker too (the local file IS the family file)', async () => {
    syncService.setProvider(local() as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    await expect(syncService.save()).resolves.toBe(true);
    expect(clearUnpushedAtSignOutMarker).toHaveBeenCalledWith('fam');
  });

  it('a marker that cannot be cleared is logged, and the save still lands', async () => {
    vi.mocked(clearUnpushedAtSignOutMarker).mockImplementationOnce(() => {
      throw new Error('storage gone');
    });
    syncService.setProvider(local() as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    await expect(syncService.save()).resolves.toBe(true);
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'sync-save',
        context: { action: 'marker-clear-failed', error_code: 'Error' },
      })
    );
  });
});

describe('round 3, item 1: the key swap aborts a straddling save; whenIdle waits for it', () => {
  it('a save already running when the hold is taken completes under its family (no swap yet)', async () => {
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    let release: (() => void) | null = null;
    // The cross-family decrypt takes its hold while the worker is serialising; the key has
    // not moved, so this save is still family A's and lands.
    vi.mocked(docClient.exportEncryptedPayload).mockImplementationOnce(async () => {
      release = syncService.holdSaves('cross-family-decrypt');
      return { payload: 'p==', heads: ['h'], lineage: null } as never;
    });
    await expect(syncService.save()).resolves.toBe(true);
    expect(p.write).toHaveBeenCalledTimes(1);
    expect(actions()).not.toContain('aborted-provider-changed');
    release!();
  });

  it('a straggler past the key swap aborts (abort-held), writing nothing, and release re-arms it', async () => {
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    let release: (() => void) | null = null;
    vi.mocked(docClient.exportEncryptedPayload).mockImplementationOnce(async () => {
      release = syncService.holdSaves('cross-family-decrypt');
      syncService.advanceHoldEpoch(); // the worker key swap
      return { payload: 'p==', heads: ['h'], lineage: null } as never;
    });
    await expect(syncService.save()).resolves.toBe(false);
    expect(p.write).not.toHaveBeenCalled();
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        context: { action: 'aborted-provider-changed', stage: 'export', detail: 'abort-held' },
      })
    );
    expect(syncService.cancelPendingSave()).toBe(false); // held, not armed yet
    release!(); // the previous family is back: the aborted intent re-arms
    expect(syncService.cancelPendingSave()).toBe(true);
  });

  it.each([
    ['the ack revision', { revision: 'ver:2' }],
    ['the re-probed marker (unparseable ack)', undefined],
  ])('a write that lands after the key swap commits no baseline (%s)', async (_label, ack) => {
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    let release: (() => void) | null = null;
    p.write.mockImplementation(async () => {
      release = syncService.holdSaves('cross-family-decrypt');
      syncService.advanceHoldEpoch(); // the worker key swap lands inside the write
      p.getRemoteMarker.mockImplementation(async () => ({ revision: 'ver:2', modifiedTime: null }));
      return ack as never;
    });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    await expect(syncService.save()).resolves.toBe(true); // the write DID land
    expect(p.write).toHaveBeenCalledTimes(1);
    // Only the pre-write merge's baseline (the probe revision); nothing for our write.
    const committed = vi.mocked(docClient.noteRemoteBaseline).mock.calls.map((c) => String(c[0]));
    expect(committed.every((c) => !c.includes('ver:2'))).toBe(true);
    expect(actions()).not.toContain('write-advance');
    release!();
  });

  it('the swap latch clears with the hold, so the next save merges and lands', async () => {
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    const release = syncService.holdSaves('cross-family-decrypt');
    syncService.advanceHoldEpoch();
    release();
    // Hold lifted: the swap latch clears, so an ordinary save merges again.
    await expect(syncService.save()).resolves.toBe(true);
  });

  it('whenIdle resolves only after the running save settles, and logs the wait', async () => {
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    let land: (() => void) | null = null;
    p.write.mockImplementation(
      () => new Promise((resolve) => (land = () => resolve({ revision: 'ver:2' })))
    );
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    const saving = syncService.save();
    await vi.waitFor(() => expect(p.write).toHaveBeenCalled());
    let idle = false;
    const waiting = syncService.whenIdle().then(() => (idle = true));
    await new Promise((r) => setTimeout(r, 0));
    expect(idle).toBe(false);
    land!();
    await waiting;
    await saving;
    expect(idle).toBe(true);
    expect(actions()).toContain('await-idle');
  });

  it('no remote merge runs while a hold is live', async () => {
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    const release = syncService.holdSaves('cross-family-decrypt');
    await expect(syncService.save()).resolves.toBe(false); // held
    expect(p.read).not.toHaveBeenCalled();
    expect(docClient.mergeRemoteEnvelope).not.toHaveBeenCalled();
    release();
  });
});

describe('a save with no family key is deferred, not dropped (audit C12)', () => {
  it('logs save-deferred-no-key once and setFamilyKey re-arms it', async () => {
    vi.useFakeTimers();
    try {
      const p = drive({ probe: 'ver:1', ack: 'ver:2' });
      syncService.setProvider(p as never, 'fam');
      await expect(syncService.saveNow()).resolves.toBe(false);
      await expect(syncService.saveNow()).resolves.toBe(false);
      expect(actions().filter((a) => a === 'save-deferred-no-key')).toHaveLength(1);

      syncService.setFamilyKey(KEY, envelope());
      expect(actions()).toContain('save-deferred-rearmed');
      await vi.advanceTimersByTimeAsync(3_000);
      // The save's envelope fingerprint (requirement 15) is a real digest, which
      // resolves off the fake clock: wait for the save the timer started.
      await syncService.whenIdle();
      expect(p.write).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Force Save over a corrupt LOCAL pod (audit C13)', () => {
  function local() {
    return {
      type: 'local' as const,
      read: vi.fn(async () => null),
      write: vi.fn(async () => undefined),
      getLastModified: vi.fn(async () => null),
      getDisplayName: () => 'pod.beanpod',
      getFileId: () => null,
      getAccountEmail: () => null,
      supportsLocalPolling: () => false,
    };
  }
  const corrupt = () => new CorruptPayloadError('torn', 'load', 'fam');

  it('an ordinary save stays refused by the corrupt-payload latch', async () => {
    const p = local();
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    syncService.noteRemoteBlocked(corrupt());

    await expect(syncService.save()).resolves.toBe(false);
    expect(p.write).not.toHaveBeenCalled();
  });

  it('the user’s Force Save writes over it and clears the latch', async () => {
    const p = local();
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    syncService.noteRemoteBlocked(corrupt());

    await expect(syncService.save({ repairCorruptLocal: true })).resolves.toBe(true);
    expect(p.write).toHaveBeenCalledTimes(1);
    expect(syncService.isRemoteBlocked()).toBeNull();
    expect(actions()).toContain('force-save-over-corrupt-local');
  });

  it('never bypasses a MERGE block, even on Force Save', async () => {
    const p = local();
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    const merge = new RemoteMergeError(new Error('duplicate seq 2 found for actor abc'));
    syncService.noteRemoteBlocked(merge);

    await expect(syncService.save({ repairCorruptLocal: true })).resolves.toBe(false);
    expect(p.write).not.toHaveBeenCalled();
  });

  it('never bypasses on Drive', async () => {
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    syncService.noteRemoteBlocked(corrupt());

    await expect(syncService.save({ repairCorruptLocal: true })).resolves.toBe(false);
    expect(p.write).not.toHaveBeenCalled();
  });
});

describe('load() telemetry (audit C12)', () => {
  it('a typed NotFoundError is an EMPTY pod (null, no lastError) and is logged', async () => {
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    p.read.mockRejectedValueOnce(Object.assign(new Error('gone'), { name: 'NotFoundError' }));
    syncService.setProvider(p as never, 'fam');

    await expect(syncService.load()).resolves.toBeNull();
    expect(syncService.getState().lastError).toBeNull();
    expect(actions()).toContain('read-not-found');
  });

  it('an error that merely MENTIONS JSON is a failure now, not a silent "no file"', async () => {
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    p.read.mockRejectedValueOnce(new Error('Unexpected token in JSON from proxy'));
    syncService.setProvider(p as never, 'fam');

    await expect(syncService.load()).resolves.toBeNull();
    expect(syncService.getState().lastError).toContain('JSON');
    expect(actions()).toContain('read-failed');
  });
});

describe('a cancelled pick restores the pending save it cancelled (audit C12)', () => {
  it('openAndLoadFile: Escape on the picker puts the armed save back', async () => {
    vi.useFakeTimers();
    try {
      const p = drive({ probe: 'ver:1', ack: 'ver:2' });
      syncService.setProvider(p as never, 'fam');
      syncService.setFamilyKey(KEY, envelope());
      syncService.triggerDebouncedSave();

      const r = await syncService.openAndLoadFile(); // fallback picker resolves null = cancel
      expect(r.cancelled).toBe(true);
      await vi.advanceTimersByTimeAsync(3_000);
      await syncService.whenIdle(); // the save's digest resolves off the fake clock
      expect(p.write).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('nothing armed, nothing restored', async () => {
    vi.useFakeTimers();
    try {
      const p = drive({ probe: 'ver:1', ack: 'ver:2' });
      syncService.setProvider(p as never, 'fam');
      syncService.setFamilyKey(KEY, envelope());
      await syncService.openAndLoadFile();
      await vi.advanceTimersByTimeAsync(3_000);
      expect(p.write).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('write perf context and queued class (save-queued / save failed)', () => {
  const ctxOf = (action: string) =>
    vi
      .mocked(logEvent)
      .mock.calls.map((c) => c[0])
      .find((e) => (e.context as { action?: string } | undefined)?.action === action)?.context as
      Record<string, unknown> | undefined;

  it('save-queued carries the queued class as detail plus the document size and write duration', async () => {
    const p = drive({ probe: 'ver:10', ack: 'ver:11' });
    p.write.mockImplementation(
      async () =>
        ({
          revision: null,
          queued: true,
          queuedReason: 'timeout',
        }) as never
    );
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());

    await expect(syncService.save()).resolves.toBe(false);

    const ctx = ctxOf('save-queued');
    expect(ctx).toMatchObject({ detail: 'timeout' });
    expect(ctx?.perf_doc_bytes).toBeGreaterThan(0);
    expect(typeof ctx?.perf_duration_ms).toBe('number');
  });

  it('write-advance carries the same perf fields', async () => {
    syncService.setProvider(drive({ probe: 'ver:10', ack: 'ver:11' }) as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    await expect(syncService.save()).resolves.toBe(true);
    const ctx = ctxOf('write-advance');
    expect(ctx?.perf_doc_bytes).toBeGreaterThan(0);
    expect(typeof ctx?.perf_duration_ms).toBe('number');
  });

  it('a failure in the WRITE phase carries perf; a pre-write (merge-phase) failure does not', async () => {
    const failing = drive({ probe: 'ver:10', ack: 'ver:11' });
    failing.write.mockRejectedValue(new Error('boom'));
    syncService.setProvider(failing as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    await expect(syncService.save()).resolves.toBe(false);
    const writeCtx = ctxOf('write-failed');
    expect(writeCtx?.perf_doc_bytes).toBeGreaterThan(0);
    expect(typeof writeCtx?.perf_duration_ms).toBe('number');

    vi.clearAllMocks();
    syncService.reset();
    const mergeFail = drive({ probe: 'ver:10', ack: 'ver:11' });
    vi.mocked(docClient.mergeRemoteEnvelope).mockRejectedValueOnce(new Error('merge boom'));
    syncService.setProvider(mergeFail as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    await expect(syncService.save()).resolves.toBe(false);
    const mergeCtx = ctxOf('refused-remote-blocked');
    expect(mergeCtx).toBeDefined();
    expect(mergeCtx).not.toHaveProperty('perf_doc_bytes');
    expect(mergeCtx).not.toHaveProperty('perf_duration_ms');
    expect(mergeFail.write).not.toHaveBeenCalled();
  });
});

describe('single-flight save() with one trailing run (#127)', () => {
  /** A Drive provider whose probe always matches the last acked revision, so every save is a clean +1. */
  function sequencedDrive() {
    let rev = 1;
    const p = drive({ probe: 'ver:1', ack: 'ver:2' });
    p.getRemoteMarker.mockImplementation(async () => ({
      revision: `ver:${rev}`,
      modifiedTime: null,
    }));
    const pendingLands: Array<() => void> = [];
    p.write.mockImplementation(
      () =>
        new Promise((resolve) => {
          pendingLands.push(() => {
            rev += 1;
            resolve({ revision: `ver:${rev}` });
          });
        })
    );
    return { p, land: () => pendingLands.shift()?.() };
  }

  it('three concurrent save() calls run exactly one in-flight and one trailing upload', async () => {
    const { p, land } = sequencedDrive();
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());

    const first = syncService.save();
    const second = syncService.save();
    const third = syncService.save();
    expect(second).toBe(third); // the same trailing run

    await vi.waitFor(() => expect(p.write).toHaveBeenCalledTimes(1));
    land();
    await expect(first).resolves.toBe(true);

    await vi.waitFor(() => expect(p.write).toHaveBeenCalledTimes(2));
    land();
    await expect(second).resolves.toBe(true);
    await expect(third).resolves.toBe(true);
    expect(p.write).toHaveBeenCalledTimes(2); // never a third upload
    const coalesced = vi
      .mocked(logEvent)
      .mock.calls.find((c) => (c[0].context as { action?: unknown })?.action === 'coalesced');
    expect(coalesced?.[0].context).toMatchObject({ action: 'coalesced', count: 2 });
  });

  it("a caller during the in-flight run gets the TRAILING run's boolean, even when the first fails", async () => {
    const { p, land } = sequencedDrive();
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());
    p.write.mockImplementationOnce(() => Promise.reject(new Error('write exploded')));

    const first = syncService.save();
    const trailing = syncService.save();
    await expect(first).resolves.toBe(false); // the failed run reports false
    await vi.waitFor(() => expect(p.write).toHaveBeenCalledTimes(2));
    land();
    await expect(trailing).resolves.toBe(true);
  });

  it('whenIdle waits for the trailing run, not just the in-flight one', async () => {
    const { p, land } = sequencedDrive();
    syncService.setProvider(p as never, 'fam');
    syncService.setFamilyKey(KEY, envelope());

    const first = syncService.save();
    const trailing = syncService.save();
    await vi.waitFor(() => expect(p.write).toHaveBeenCalledTimes(1));

    let idle = false;
    const waiting = syncService.whenIdle().then(() => (idle = true));
    land();
    await first;
    await new Promise((r) => setTimeout(r, 0));
    expect(idle).toBe(false); // the trailing run is still in flight

    await vi.waitFor(() => expect(p.write).toHaveBeenCalledTimes(2));
    land();
    await trailing;
    await waiting;
    expect(idle).toBe(true);
  });
});
