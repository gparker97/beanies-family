/**
 * Stale-file protection R5.22 / R5.23 through the real store: the document's revocation mirror
 * flows back into the envelope at the adoption that follows the worker merge, sign-in with a
 * password the document revokes is refused with the translated message (never a generic
 * "wrong password"), and every revocation writer lands its tombstones in BOTH copies.
 *
 * The worker is mocked; its merge outcome is handed to the real `documentRevocations` holder
 * exactly as the `docClient.mergeRemoteEnvelope` facade does.
 */
import { setActivePinia, createPinia } from 'pinia';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { BeanpodFileV4, EnvelopeTombstone } from '@/types/syncFileV4';

vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));

const docMirror = vi.hoisted(() => ({ value: {} as Record<string, EnvelopeTombstone> }));

vi.mock('@/services/sync/fileHandleStore', () => ({
  storeProviderConfig: vi.fn(async () => {}),
  clearFileHandleForFamily: vi.fn(async () => {}),
  getProviderConfig: vi.fn(async () => null),
  clearProviderConfig: vi.fn(async () => {}),
  storeFileHandle: vi.fn(async () => {}),
  getFileHandle: vi.fn(async () => null),
  clearFileHandle: vi.fn(async () => {}),
  verifyPermission: vi.fn(async () => true),
  hasValidFileHandle: vi.fn(async () => false),
}));
vi.mock('@/services/indexeddb/database', () => ({
  getActiveFamilyId: vi.fn(() => 'fam-1'),
  setActiveFamily: vi.fn(async () => {}),
  closeDatabase: vi.fn(async () => {}),
  deleteFamilyDatabase: vi.fn(async () => {}),
}));
vi.mock('@/services/familyContext', () => ({
  createNewFamily: vi.fn(),
  activateFamily: vi.fn(async () => null),
  getAllFamilies: vi.fn(async () => []),
  getLastActiveFamily: vi.fn(async () => null),
  createFamilyWithId: vi.fn(async () => ({ id: 'fam-1', name: 'Test' })),
  hasActiveFamily: vi.fn(() => true),
}));
vi.mock('@/services/sync/fileSync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/sync/fileSync')>()),
  tryUnwrapFamilyKey: vi.fn(async () => ({ familyKey: {} as CryptoKey, memberIds: ['m-1'] })),
}));
vi.mock('@/services/google/googleAuth', () => ({
  initializeAuth: vi.fn(async () => {}),
  whenRedirectAuthSettled: vi.fn(async () => {}),
  isTokenValid: vi.fn(() => true),
  onTokenAcquired: vi.fn(() => () => {}),
  onAppUpdateRequired: vi.fn(() => () => {}),
  onTokenPermanentlyExpired: vi.fn(() => () => {}),
}));
vi.mock('@/services/sync/syncService', async () => {
  const defaults = await import('@/services/sync/__mocks__/syncService');
  return {
    ...defaults,
    onStateChange: vi.fn(() => () => {}),
    getProviderType: vi.fn(() => 'google_drive'),
    getProviderFamilyId: vi.fn(() => 'fam-1'),
    setProvider: vi.fn(),
    setFamilyKey: vi.fn(),
  };
});
vi.mock('@/services/sync/providers/googleDriveProvider', () => ({
  GoogleDriveProvider: {
    fromExisting: vi.fn(() => ({ type: 'google_drive' })),
    createNew: vi.fn(),
  },
}));
vi.mock('@/services/automerge/worker/docClient', async () => {
  const { noteDocumentRevocations } = await import('@/services/sync/documentRevocations');
  return {
    setFamilyKey: vi.fn(async () => {}),
    initAndLoadCache: vi.fn(async () => ({ loaded: true, remoteBaseline: null })),
    // What the facade does with a real outcome: hand the document's mirror to the holder.
    mergeRemoteEnvelope: vi.fn(async (envelope: BeanpodFileV4, familyId: string | null) => {
      const revocations = { revocations: docMirror.value, present: true, unreadable: 0 };
      noteDocumentRevocations(familyId ?? envelope.familyId, revocations);
      return {
        action: 'merged' as const,
        heads: [],
        dirty: false,
        changed: true,
        remoteHeads: [],
        revocations,
      };
    }),
    mutate: vi.fn(async () => ({ written: 1 })),
    persistEnvelope: vi.fn(async () => {}),
    verifyEnvelope: vi.fn(async () => {}),
    exportEncryptedPayload: vi.fn(async () => ({ payload: 'base64==' })),
    dropDoc: vi.fn(async () => {}),
    reset: vi.fn(async () => {}),
    clearCache: vi.fn(async () => {}),
    setLocalChangeHandler: vi.fn(),
    setCachePersistFailedHandler: vi.fn(),
    logMergeTerminus: vi.fn(),
    noteRemoteBaseline: vi.fn(),
  };
});

import { useSyncStore } from '@/stores/syncStore';
import * as docClient from '@/services/automerge/worker/docClient';
import * as syncService from '@/services/sync/syncService';
import { logEvent } from '@/services/telemetry/logEvent';
import { resetDocumentRevocationsForTests } from '@/services/sync/documentRevocations';
import {
  epochRevocationKey,
  revocationKey,
  slotTombstoneEntryKey,
  type OpeningCredential,
} from '@/services/sync/envelopeMerge';
import type { StorageProvider } from '@/services/sync/storageProvider';

const EPOCH_MS = Date.parse('2026-10-01T00:00:00.000Z');
const REVOKED_AT = new Date(EPOCH_MS).toISOString();

/** A STALE file: it lost every tombstone, and still carries what they revoked. */
const staleEnvelope = (): BeanpodFileV4 => ({
  version: '4.0',
  familyId: 'fam-1',
  familyName: 'Test',
  keyId: 'k',
  wrappedKeys: {
    'm-1': { salt: 'AAAA', wrapped: 'BBBB' },
    'm-2': { salt: 'CCCC', wrapped: 'DDDD' },
  },
  passkeyWrappedKeys: { cred1: { wrapped: 'pk', hkdfSalt: 'h', memberId: 'm-2' } },
  inviteKeys: {},
  encryptedPayload: 'base64==',
});

function localProvider(): StorageProvider {
  return {
    type: 'local',
    persist: vi.fn(async () => {}),
    read: vi.fn(async () => ''),
    write: vi.fn(async () => {}),
    getDisplayName: () => 'family.beanpod',
    getFileId: () => null,
    getAccountEmail: () => null,
    getLastModified: vi.fn(async () => null),
    isReady: vi.fn(async () => true),
    requestAccess: vi.fn(async () => true),
    clearPersisted: vi.fn(async () => {}),
    disconnect: vi.fn(async () => {}),
  } as unknown as StorageProvider;
}

async function openWith(mirror: Record<string, EnvelopeTombstone>) {
  docMirror.value = mirror;
  const sync = useSyncStore();
  sync.isConfigured = true;
  sync.pendingEncryptedFile = { envelope: staleEnvelope(), provider: localProvider() };
  const result = await sync.decryptPendingFile('pw');
  return { sync, result };
}

const recordCalls = () =>
  vi
    .mocked(docClient.mutate)
    .mock.calls.filter(([op]) => op.op === 'named' && op.name === 'recordRevocations');

describe('the document mirror at sign-in and adoption (R5.23)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    resetDocumentRevocationsForTests();
  });

  it('refuses a password the document revokes, with the translated message, and adopts nothing', async () => {
    const { sync, result } = await openWith({
      [epochRevocationKey('member', 'm-1', EPOCH_MS)]: { revokedAt: REVOKED_AT },
    });
    expect(result).toMatchObject({
      success: false,
      errorKey: 'password.credentialRevoked',
    });
    expect(result.errorKey).not.toBe('password.decryptionError');
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'envelope-revocation',
        message: 'revoked_credential_refused',
        context: { action: 'revoked_credential_refused', kind: 'wrappedKeys' },
      })
    );
    expect(sync.envelope).toBeNull();
    expect(syncService.setFamilyKey).not.toHaveBeenCalled();
    // Nothing was unlocked before: the worker forgets the key and the merged document.
    expect(docClient.reset).toHaveBeenCalledTimes(1);
    expect(sync.pendingEncryptedFile).not.toBeNull();
  });

  it('two members sharing a password: only the revoked one is dropped from "who you are"', async () => {
    const { tryUnwrapFamilyKey } = await import('@/services/sync/fileSync');
    vi.mocked(tryUnwrapFamilyKey).mockResolvedValueOnce({
      familyKey: {} as CryptoKey,
      memberIds: ['m-1', 'm-2'],
    });
    const { result } = await openWith({
      [epochRevocationKey('member', 'm-2', EPOCH_MS)]: { revokedAt: REVOKED_AT },
    });
    expect(result).toMatchObject({ success: true, memberIds: ['m-1'] });
    expect(docClient.reset).not.toHaveBeenCalled();
  });

  it('a mirror that names someone else never blocks this member, and flows back into the envelope', async () => {
    const mirror = {
      [epochRevocationKey('member', 'm-2', EPOCH_MS)]: { revokedAt: REVOKED_AT },
      [revocationKey('passkeyWrappedKeys', 'cred1')]: { revokedAt: REVOKED_AT },
    };
    const { sync, result } = await openWith(mirror);
    expect(result).toMatchObject({ success: true, memberIds: ['m-1'] });
    // The adoption after the merge unioned the mirror and dropped what it revokes.
    const adopted = sync.envelope!;
    expect(Object.keys(adopted.revokedKeys ?? {}).sort()).toEqual(Object.keys(mirror).sort());
    expect(Object.keys(adopted.wrappedKeys)).toEqual(['m-1']);
    expect(adopted.passkeyWrappedKeys).toEqual({});
  });

  it('with no mirror the open is exactly as before', async () => {
    const { sync, result } = await openWith({});
    expect(result).toMatchObject({ success: true, memberIds: ['m-1'] });
    expect(sync.envelope!.revokedKeys).toBeUndefined();
    expect(Object.keys(sync.envelope!.wrappedKeys).sort()).toEqual(['m-1', 'm-2']);
  });
});

describe('every revocation writer lands in both copies (R5.22 / R5.23)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    resetDocumentRevocationsForTests();
  });

  it('unclaim: a member epoch in the envelope and the same tombstones in the document', async () => {
    const { sync } = await openWith({});
    sync.retireMemberKeyMaterial('m-2', 'unclaim');
    const env = sync.envelope!;
    const epochKey = Object.keys(env.revokedKeys ?? {}).find((k) =>
      k.startsWith('epoch:member:m-2:')
    );
    expect(epochKey).toBeDefined();
    expect(env.wrappedKeys['m-2']).toBeUndefined();
    expect(env.passkeyWrappedKeys.cred1).toBeUndefined();
    await vi.waitFor(() => expect(recordCalls()).toHaveLength(1));
    const [op, opts] = recordCalls()[0]!;
    expect(op).toMatchObject({
      args: { tombstones: expect.objectContaining({ [epochKey!]: expect.anything() }) },
    });
    expect(opts).toEqual({ system: true });
  });

  it('passkey removal: the slot-wide tombstone, mirrored, and the wrap is gone', async () => {
    const { sync } = await openWith({});
    sync.removePasskeySecretsForCredential('cred1');
    const env = sync.envelope!;
    expect(env.passkeyWrappedKeys.cred1).toBeUndefined();
    expect(
      Object.keys(env.revokedKeys ?? {}).map((k) => slotTombstoneEntryKey('passkeyWrappedKeys', k))
    ).toContain('cred1');
    await vi.waitFor(() => expect(recordCalls()).toHaveLength(1));
    expect(syncService.triggerDebouncedSave).toHaveBeenCalled();
  });

  it('passkey removal of a credential the envelope holds no wrap for writes nothing', async () => {
    const { sync } = await openWith({});
    sync.removePasskeySecretsForCredential('native-only');
    expect(sync.envelope!.revokedKeys).toBeUndefined();
    await Promise.resolve();
    expect(recordCalls()).toHaveLength(0);
  });

  it('a password rotation stays envelope-only (its rollback must be able to lift it), and the new wrap is stamped', async () => {
    const { sync } = await openWith({});
    await sync.setMemberWrappedKey('m-1', { salt: 'EEEE', wrapped: 'FFFF' });
    const env = sync.envelope!;
    expect(env.revokedKeys).toHaveProperty(revocationKey('wrappedKeys', 'm-1', 'BBBB'));
    expect(env.wrappedKeys['m-1']?.wrapped).toBe('FFFF');
    expect(env.wrappedKeys['m-1']?.createdAt).toEqual(expect.any(String));
    await Promise.resolve();
    expect(recordCalls()).toHaveLength(0);
  });

  it('a re-claim after an unclaim is stamped past the epoch and survives it', async () => {
    const { sync } = await openWith({});
    sync.retireMemberKeyMaterial('m-2', 'unclaim');
    const epochKey = Object.keys(sync.envelope!.revokedKeys ?? {}).find((k) =>
      k.startsWith('epoch:member:m-2:')
    )!;
    await sync.setMemberWrappedKey('m-2', { salt: 'GGGG', wrapped: 'HHHH' });
    const reclaimed = sync.envelope!.wrappedKeys['m-2']!;
    expect(reclaimed.wrapped).toBe('HHHH');
    expect(Date.parse(reclaimed.createdAt!)).toBeGreaterThan(Number(epochKey.split(':')[3]));
    // And a merge of the stale file (still holding the old wrap) keeps the re-claim.
    const adopted = sync.replaceEnvelope(staleEnvelope());
    expect(adopted.wrappedKeys['m-2']?.wrapped).toBe('HHHH');
  });
});

describe('the sign-in refusal on every credential route (R5.23)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    resetDocumentRevocationsForTests();
  });

  const FUTURE = '2099-01-01T00:00:00.000Z';
  /** Before the epoch, so an epoch for its member or slot drops it. */
  const CREATED = new Date(EPOCH_MS - 86_400_000).toISOString();

  /** The stale file again, now also carrying one entry of every other credential dict. */
  const everyCredential = (): BeanpodFileV4 => ({
    ...staleEnvelope(),
    inviteKeys: { 'hash-1': { salt: 'S', wrapped: 'INV', expiresAt: FUTURE } },
    memberLinkKeys: {
      'm-1': {
        salt: 'S',
        wrapped: 'LINK',
        expiresAt: FUTURE,
        tokenHash: 'th',
        keyId: 'k',
        createdAt: CREATED,
      },
    },
    recoveryKeys: { 'kit-1': { salt: 'S', wrapped: 'KIT', createdAt: CREATED } },
    deviceApprovalKeys: {
      'm-2': {
        salt: 'S',
        wrapped: 'APPROVAL',
        approverPublicKey: 'pub',
        publicKeyHash: 'pkh',
        createdAt: CREATED,
        expiresAt: FUTURE,
      },
    },
  });

  const stage = (sync: ReturnType<typeof useSyncStore>) => {
    sync.isConfigured = true;
    sync.pendingEncryptedFile = { envelope: everyCredential(), provider: localProvider() };
  };

  const revoked = { revokedAt: REVOKED_AT };
  type Wrap = Extract<OpeningCredential, { kind: 'wrap' }>;
  const routes: Array<[string, Wrap, Record<string, EnvelopeTombstone>]> = [
    [
      'a joining link',
      { kind: 'wrap', field: 'inviteKeys', key: 'hash-1' },
      { [revocationKey('inviteKeys', 'hash-1')]: revoked },
    ],
    [
      'a magic link',
      { kind: 'wrap', field: 'memberLinkKeys', key: 'm-1' },
      { [epochRevocationKey('memberLinkKeys', 'm-1', EPOCH_MS)]: revoked },
    ],
    [
      'a recovery kit',
      { kind: 'wrap', field: 'recoveryKeys', key: 'kit-1' },
      { [revocationKey('recoveryKeys', 'kit-1')]: revoked },
    ],
    [
      'a device approval from a removed member',
      { kind: 'wrap', field: 'deviceApprovalKeys', key: 'm-2' },
      { [epochRevocationKey('member', 'm-2', EPOCH_MS)]: revoked },
    ],
  ];

  it.each(routes)(
    '%s the document revokes is refused, and leaves nothing signed in',
    async (_label, credential, mirror) => {
      docMirror.value = mirror;
      const sync = useSyncStore();
      stage(sync);

      const result = await sync.decryptPendingFileWithKey({} as CryptoKey, credential);

      expect(result).toMatchObject({
        success: false,
        credentialRevoked: true,
        errorKey: 'password.credentialRevoked',
      });
      expect(logEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'envelope-revocation',
          context: { action: 'revoked_credential_refused', kind: credential.field },
        })
      );
      // Nothing adopted: no envelope, no key for saves, no provider. Nothing was unlocked
      // before, so the worker forgets the key and the merged document too.
      expect(sync.envelope).toBeNull();
      expect(sync.familyKey).toBeNull();
      expect(syncService.setFamilyKey).not.toHaveBeenCalled();
      expect(syncService.setProvider).not.toHaveBeenCalled();
      expect(docClient.reset).toHaveBeenCalledTimes(1);
      // The file stays staged: a credential that stands can still open it.
      expect(sync.pendingEncryptedFile).not.toBeNull();
    }
  );

  it.each(routes.filter(([label]) => /kit|approval/.test(label)))(
    'openPodWithFamilyKey answers revoked for %s',
    async (_label, credential, mirror) => {
      docMirror.value = mirror;
      const sync = useSyncStore();
      stage(sync);
      expect(await sync.openPodWithFamilyKey({} as CryptoKey, credential)).toEqual({
        ok: false,
        reason: 'revoked',
      });
    }
  );

  it('a key this device holds (PIN, biometric, trusted device) is never refused here', async () => {
    // Member removal governs it, through the roster gate, not the tombstones.
    docMirror.value = {
      [epochRevocationKey('member', 'm-1', EPOCH_MS)]: revoked,
      [revocationKey('inviteKeys', 'hash-1')]: revoked,
    };
    const sync = useSyncStore();
    stage(sync);
    expect(await sync.decryptPendingFileWithKey({} as CryptoKey, { kind: 'device' })).toEqual({
      success: true,
    });
  });

  it("another member's revocation never blocks", async () => {
    docMirror.value = { [epochRevocationKey('member', 'm-2', EPOCH_MS)]: revoked };
    const sync = useSyncStore();
    stage(sync);
    const result = await sync.decryptPendingFileWithKey({} as CryptoKey, {
      kind: 'wrap',
      field: 'memberLinkKeys',
      key: 'm-1',
    });
    expect(result).toEqual({ success: true });
    expect(docClient.reset).not.toHaveBeenCalled();
  });

  it('once the document is known, a retry is refused before the key reaches the worker', async () => {
    docMirror.value = routes[0]![2];
    const sync = useSyncStore();
    stage(sync);
    await sync.decryptPendingFileWithKey({} as CryptoKey, routes[0]![1]);
    vi.mocked(docClient.setFamilyKey).mockClear();

    const again = await sync.decryptPendingFileWithKey({} as CryptoKey, routes[0]![1]);

    expect(again).toMatchObject({ success: false, credentialRevoked: true });
    expect(docClient.setFamilyKey).not.toHaveBeenCalled();
    expect(docClient.mergeRemoteEnvelope).toHaveBeenCalledTimes(1);
  });

  it('a refusal inside a session already unlocked for this family leaves that session alone', async () => {
    const { sync } = await openWith({});
    const adopted = sync.envelope;
    vi.mocked(docClient.reset).mockClear();
    docMirror.value = routes[0]![2];
    stage(sync);

    const result = await sync.decryptPendingFileWithKey({} as CryptoKey, routes[0]![1]);

    expect(result).toMatchObject({ success: false, credentialRevoked: true });
    expect(docClient.reset).not.toHaveBeenCalled();
    expect(sync.envelope).toBe(adopted);
    expect(sync.familyKey).not.toBeNull();
  });
});
