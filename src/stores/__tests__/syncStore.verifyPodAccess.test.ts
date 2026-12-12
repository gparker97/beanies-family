/**
 * Tests for syncStore.verifyPodAccess — the VERIFY-ONLY replacement for the
 * former `establishDurableHomeAfterLoad` re-home action.
 *
 * ## What these tests exist to prevent
 *
 * Until 2026-08-10 this code path answered "is this file my home?" with "do I own
 * this Drive file?". For every non-owner family member the answer is *no* — the
 * family's `.beanpod` is owned by the inviter and shared with edit access — so the
 * app silently minted them a private copy, seeded it with the live document (hence
 * identical-looking data), and their family's data diverged with no symptom until
 * someone noticed their to-dos never reached anyone else.
 *
 * The two tests that pinned that behaviour as CORRECT are inverted below:
 *   - "re-homes a FOREIGN Drive file"        -> now: KEEPS a foreign editable file
 *   - "re-homes conservatively when the      -> now: KEEPS the binding and reports
 *      ownership fetch throws"
 *
 * The load-bearing assertion across the whole file is `mockCreateNew` never being
 * called. `verifyPodAccess` MUTATES NOTHING: it reports, and the user chooses a
 * recovery that restores access to the ORIGINAL file.
 *
 * Heavy mock scaffolding mirrors syncStore.migrate.test.ts (syncStore imports a
 * large dependency graph; only the modules this action touches get behaviour).
 */
import { setActivePinia, createPinia, type Pinia } from 'pinia';
import { UnsupportedBeanpodVersionError } from '@/types/sync';
import { parseBeanpodV4 } from '@/services/sync/fileSync';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Settings, GlobalSettings } from '@/types/models';

const {
  mockSave,
  mockSetProvider,
  mockGetProvider,
  mockGetProviderFamilyId,
  mockGetProviderType,
  mockSelectNativeLocalFile,
  mockCreateNew,
  mockFromExisting,
  mockReportError,
  mockLogEvent,
  mockRegisterFamily,
  mockIsNative,
  mockIsTokenValid,
  mockGetFileMetadata,
  mockResolveExistingBeanpod,
  mockLookupFamily,
  mockSearchBeanpodFilesGlobal,
  mockTryGetSilentToken,
  mockLookupFamilyResult,
  mockWasRefusedAsAppTooOld,
} = vi.hoisted(() => ({
  mockSave: vi.fn(async () => true),
  mockSetProvider: vi.fn(),
  mockGetProvider: vi.fn(() => null as unknown),
  mockGetProviderFamilyId: vi.fn<() => string | null>(() => null),
  mockGetProviderType: vi.fn<() => string | null>(() => null),
  mockSelectNativeLocalFile: vi.fn(async () => true),
  mockCreateNew: vi.fn(),
  mockFromExisting: vi.fn(),
  mockReportError: vi.fn(),
  mockLogEvent: vi.fn(),
  mockRegisterFamily: vi.fn(async () => {}),
  mockIsNative: vi.fn(() => false),
  mockIsTokenValid: vi.fn(() => false),
  mockGetFileMetadata: vi.fn(async () => ({ capabilities: { canEdit: true }, trashed: false })),
  mockResolveExistingBeanpod: vi.fn(),
  mockLookupFamily: vi.fn(),
  mockSearchBeanpodFilesGlobal: vi.fn(async () => [] as unknown[]),
  mockTryGetSilentToken: vi.fn(async () => 'mock-token' as string | null),
  mockLookupFamilyResult: vi.fn(async () => ({ status: 'absent' }) as unknown),
  mockWasRefusedAsAppTooOld: vi.fn(() => false),
}));

const { DriveApiErrorMock, DriveFileNotFoundErrorMock } = vi.hoisted(() => {
  class DriveApiErrorMock extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }
  class DriveFileNotFoundErrorMock extends DriveApiErrorMock {}
  return { DriveApiErrorMock, DriveFileNotFoundErrorMock };
});

// Mutable Drive-availability flags (isGoogleDriveAvailable = drive && oauthProxy).
const featuresState = { drive: true, oauthProxy: true };

const defaultSettings: Settings = {
  id: 'app_settings',
  baseCurrency: 'USD',
  displayCurrency: 'USD',
  exchangeRates: [],
  exchangeRateAutoUpdate: true,
  exchangeRateLastFetch: null,
  theme: 'light',
  language: 'en',
  syncEnabled: false,
  autoSyncEnabled: true,
  encryptionEnabled: false,
  aiProvider: 'none',
  aiApiKeys: {},
  preferredCurrencies: [],
  customInstitutions: [],
  onboardingCompleted: true,
  createdAt: '2024-01-01',
  updatedAt: '2024-01-01',
};
const settingsState: { current: Settings } = { current: { ...defaultSettings } };

vi.mock('@/services/automerge/repositories/settingsRepository', () => ({
  getDefaultSettings: () => ({ ...defaultSettings }),
  getSettings: vi.fn(async () => ({ ...settingsState.current })),
  saveSettings: vi.fn(async (partial: Partial<Settings>) => {
    settingsState.current = { ...settingsState.current, ...partial, id: 'app_settings' };
    return { ...settingsState.current };
  }),
}));

const defaultGlobalSettings: GlobalSettings = {
  id: 'global_settings',
  theme: 'light',
  language: 'en',
  lastActiveFamilyId: null,
  exchangeRates: [],
  exchangeRateAutoUpdate: true,
  exchangeRateLastFetch: null,
  isTrustedDevice: false,
  trustedDevicePromptShown: false,
};
const globalSettingsState: { current: GlobalSettings } = { current: { ...defaultGlobalSettings } };
vi.mock('@/services/indexeddb/repositories/globalSettingsRepository', () => ({
  getDefaultGlobalSettings: () => ({ ...defaultGlobalSettings }),
  getGlobalSettings: vi.fn(async () => ({ ...globalSettingsState.current })),
  saveGlobalSettings: vi.fn(async (partial: Partial<GlobalSettings>) => {
    globalSettingsState.current = {
      ...globalSettingsState.current,
      ...partial,
      id: 'global_settings',
    };
    return { ...globalSettingsState.current };
  }),
  setGlobalTheme: vi.fn(),
  setGlobalLanguage: vi.fn(),
  setLastActiveFamilyId: vi.fn(),
  updateGlobalExchangeRates: vi.fn(async () => ({ ...globalSettingsState.current })),
}));

vi.mock('@/services/sync/syncService', async () => {
  const defaults = await import('../../services/sync/__mocks__/syncService');
  return {
    ...defaults,
    save: (...a: unknown[]) => (mockSave as (...x: unknown[]) => unknown)(...a),
    setProvider: (...a: unknown[]) => mockSetProvider(...a),
    getProvider: () => mockGetProvider(),
    getProviderFamilyId: () => mockGetProviderFamilyId(),
    getProviderType: () => mockGetProviderType(),
    selectNativeLocalFile: (...a: unknown[]) =>
      (mockSelectNativeLocalFile as (...x: unknown[]) => Promise<boolean>)(...a),
    onStateChange: vi.fn(() => () => {}),
  };
});

vi.mock('@/services/sync/capabilities', () => ({
  getSyncCapabilities: () => ({
    fileSystemAccess: true,
    showSaveFilePicker: true,
    showOpenFilePicker: true,
    webCrypto: true,
    googleDrive: true,
    manualSync: true,
  }),
  canAutoSync: () => true,
  isNative: () => mockIsNative(),
}));

vi.mock('@/config/features', () => ({
  get features() {
    return featuresState;
  },
}));

// syncStore imports `isDemoSession` from reviewDemo, whose module-load reads
// `features.reviewDemo` — which trips this file's hoisted-const features mock (TDZ).
// Stub it with a MUTABLE ref so the demo-suppression tests can flip it.
const demoRef = vi.hoisted(() => ({ value: false }));
vi.mock('@/utils/reviewDemo', () => ({ isDemoSession: demoRef }));

vi.mock('@/services/sync/fileSync', async (importOriginal) => ({
  // The version DERIVATION is real even where the writers are mocked: a

  // test-local `'4.0'` here would hide the one regression the derivation

  // exists to prevent (a compacted pod written as 4.0).

  beanpodVersionFor: (await importOriginal<typeof import('@/services/sync/fileSync')>())
    .beanpodVersionFor,
  reEncryptEnvelope: vi.fn(async () => '{"version":"4.0"}'),
  parseBeanpodV4: vi.fn(() => ({})),
  createBeanpodV4: vi.fn(async () => '{"version":"4.0"}'),
  tryUnwrapFamilyKey: vi.fn(async () => null),
}));

vi.mock('@/services/sync/providers/googleDriveProvider', () => ({
  GoogleDriveProvider: {
    createNew: (...a: unknown[]) => mockCreateNew(...a),
    fromExisting: (...a: unknown[]) => mockFromExisting(...a),
  },
}));
vi.mock('@/services/sync/providers/localProvider', () => ({
  LocalStorageProvider: { fromSavePicker: vi.fn() },
}));

vi.mock('@/services/sync/fileHandleStore', () => ({
  storeFileHandle: vi.fn(async () => {}),
  getFileHandle: vi.fn(async () => null),
  clearFileHandle: vi.fn(async () => {}),
  clearFileHandleForFamily: vi.fn(async () => {}),
  verifyPermission: vi.fn(async () => true),
  hasValidFileHandle: vi.fn(async () => false),
  getProviderConfig: vi.fn(async () => null),
  storeProviderConfig: vi.fn(async () => {}),
  clearProviderConfig: vi.fn(async () => {}),
}));

vi.mock('@/services/google/googleAuth', () => ({
  whenRedirectAuthSettled: vi.fn(async () => {}),
  initializeAuth: vi.fn(async () => {}),
  migratePendingRefreshToken: vi.fn(async () => {}),
  requestAccessToken: vi.fn(async () => 'mock-token'),
  onTokenPermanentlyExpired: vi.fn(() => () => {}),
  onTokenAcquired: vi.fn(() => () => {}),
  fetchGoogleUserEmail: vi.fn(async () => null),
  isSilentRefreshPending: vi.fn(() => false),
  isTokenValid: () => mockIsTokenValid(),
  isUserCancellation: () => false,
  tryGetSilentToken: (...a: unknown[]) =>
    (mockTryGetSilentToken as (...x: unknown[]) => Promise<string | null>)(...a),
  wasRefusedAsAppTooOld: () => mockWasRefusedAsAppTooOld(),
  // ⚠️ SETS `name`, exactly as the real class does. A double that omits a field
  // production guarantees is not a cheaper double, it is a wrong one — this one
  // hid nothing only while the classifier used `instanceof`.
  TokenExpiredError: class TokenExpiredError extends Error {
    constructor(message?: string) {
      super(message);
      this.name = 'TokenExpiredError';
    }
  },
}));

vi.mock('@/services/google/driveService', () => ({
  searchBeanpodFilesGlobal: (...a: unknown[]) =>
    (mockSearchBeanpodFilesGlobal as (...x: unknown[]) => Promise<unknown[]>)(...a),
  clearFolderCache: vi.fn(),
  getAppFolderId: vi.fn(() => null),
  getFileMetadata: (...a: unknown[]) =>
    (mockGetFileMetadata as (...x: unknown[]) => Promise<Record<string, unknown>>)(...a),
  // `status`-carrying, because classifyDriveFailure discriminates 403 from 404 by
  // status and BOTH arrive as DriveFileNotFoundError from the real service.
  DriveApiError: DriveApiErrorMock,
  DriveFileNotFoundError: DriveFileNotFoundErrorMock,
}));

vi.mock('@/services/sync/connectStorage', () => ({
  beginDriveAuthRedirectIfNeeded: vi.fn(async () => false),
  // The registry probe's Drive-auth gate. `proceed` = a token is already in hand, which is what
  // every case in this suite assumes.
  gateCreateDriveAuth: vi.fn(async () => ({ kind: 'proceed' })),
  resolveExistingBeanpod: (...a: unknown[]) => mockResolveExistingBeanpod(...a),
}));

vi.mock('@/services/telemetry/logEvent', () => ({
  logEvent: (...a: unknown[]) => mockLogEvent(...a),
}));

vi.mock('@/services/sync/offlineQueue', () => ({ clearQueue: vi.fn() }));
// Only `verifyEnvelope` is replaced (the worker cannot run here), so a rebind can
// reach its success path; every other docClient export is the real one.
vi.mock('@/services/automerge/worker/docClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/automerge/worker/docClient')>()),
  verifyEnvelope: vi.fn(async () => undefined),
}));
vi.mock('@/services/indexeddb/database', () => ({
  getActiveFamilyId: vi.fn(() => 'family-123'),
  closeDatabase: vi.fn(async () => {}),
}));
vi.mock('@/services/registry/registryService', () => ({
  // syncStore installs the registry owner-sync observer at setup.
  addRegistryEntryObserver: () => () => {},
  registerFamily: (...a: unknown[]) =>
    (mockRegisterFamily as (...x: unknown[]) => Promise<void>)(...a),
  removeFamily: vi.fn(async () => {}),
  lookupFamily: (...a: unknown[]) =>
    (mockLookupFamily as (...x: unknown[]) => Promise<unknown>)(...a),
  lookupFamilyResult: (...a: unknown[]) =>
    (mockLookupFamilyResult as (...x: unknown[]) => Promise<unknown>)(...a),
}));
vi.mock('@/services/auth/passkeyService', () => ({
  // familyStore's roster watcher calls this; an absent export on the double is a
  // TypeError inside a void-ed watcher, i.e. an unhandled rejection.
  reconcileDeviceKeysWithRoster: vi.fn(async () => {}),
}));
vi.mock('@/utils/errorReporter', () => ({
  reportError: (...a: unknown[]) => mockReportError(...a),
}));

vi.mock('@/stores/familyStore', () => ({
  useFamilyStore: () => ({ members: [], loadMembers: vi.fn(async () => {}) }),
}));
vi.mock('@/stores/accountsStore', () => ({
  useAccountsStore: () => ({ accounts: [], loadAccounts: vi.fn(async () => {}) }),
}));
vi.mock('@/stores/transactionsStore', () => ({
  useTransactionsStore: () => ({ transactions: [], loadTransactions: vi.fn(async () => {}) }),
}));
vi.mock('@/stores/assetsStore', () => ({
  useAssetsStore: () => ({ assets: [], loadAssets: vi.fn(async () => {}) }),
}));
vi.mock('@/stores/goalsStore', () => ({
  useGoalsStore: () => ({ goals: [], loadGoals: vi.fn(async () => {}) }),
}));
vi.mock('@/stores/recurringStore', () => ({
  useRecurringStore: () => ({ recurringItems: [], loadRecurringItems: vi.fn(async () => {}) }),
}));
vi.mock('@/stores/todoStore', () => ({
  useTodoStore: () => ({ todos: [], loadTodos: vi.fn(async () => {}) }),
}));
vi.mock('@/stores/activityStore', () => ({
  useActivityStore: () => ({ activities: [], loadActivities: vi.fn(async () => {}) }),
}));
vi.mock('@/stores/syncHighlightStore', () => ({
  useSyncHighlightStore: () => ({
    snapshotBeforeReload: vi.fn(),
    detectChanges: vi.fn(),
    clearHighlights: vi.fn(),
  }),
}));
// Mutable: the canonical check reads the active family at call time and again
// after its lookup, so the no-family and family-switch cases need to move it.
const familyCtx = vi.hoisted(() => ({
  activeFamilyId: 'family-123' as string | null,
  activeFamilyName: 'Test Family',
}));
vi.mock('@/stores/familyContextStore', () => ({
  useFamilyContextStore: () => familyCtx,
}));

import { useSyncStore } from '@/stores/syncStore';
import { TokenExpiredError } from '@/services/google/googleAuth';

function makeDriveProvider() {
  return {
    type: 'google_drive' as const,
    persist: vi.fn(async () => {}),
    getDisplayName: () => 'Test Family.beanpod',
    getFileId: () => 'drive-file-id',
  };
}

describe('syncStore.verifyPodAccess', () => {
  let pinia: Pinia;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    vi.clearAllMocks();
    featuresState.drive = true;
    featuresState.oauthProxy = true;
    mockIsTokenValid.mockReturnValue(true);
    mockTryGetSilentToken.mockResolvedValue('mock-token');
    mockWasRefusedAsAppTooOld.mockReturnValue(false);
    mockGetFileMetadata.mockResolvedValue({ capabilities: { canEdit: true }, trashed: false });
    mockLookupFamilyResult.mockResolvedValue({ status: 'absent' });
    mockGetProviderFamilyId.mockReturnValue('family-123');
    mockGetProviderType.mockReturnValue('google_drive');
    mockGetProvider.mockReturnValue(makeDriveProvider());
    familyCtx.activeFamilyId = 'family-123';
  });

  // ── The inverted tests: the exact behaviour that caused the incident ───────

  it('KEEPS a Drive file owned by ANOTHER account when the member can edit it', async () => {
    // The regression test. This is every non-owner family member's normal state:
    // the family file is owned by the inviter and shared with edit access.
    // The old code re-homed here, silently forking the family's data.
    const store = useSyncStore();
    mockGetFileMetadata.mockResolvedValue({ capabilities: { canEdit: true }, trashed: false });

    const result = await store.verifyPodAccess();

    expect(result).toEqual({ ok: true });
    expect(mockCreateNew).not.toHaveBeenCalled();
    expect(store.podAccessError).toBeNull();
    expect(mockLogEvent).toHaveBeenCalledWith(
      expect.objectContaining({ context: expect.objectContaining({ action: 'kept-home' }) })
    );
  });

  it('never asks Drive about ownership', async () => {
    // `ownedByMe` must not appear anywhere on a load path again — it is not a
    // writability signal, and treating it as one is the whole bug.
    const store = useSyncStore();
    await store.verifyPodAccess();

    const fields = mockGetFileMetadata.mock.calls.map((c) => String((c as unknown[])[2]));
    expect(fields).toEqual(['capabilities/canEdit,trashed']);
    expect(fields.join()).not.toContain('ownedByMe');
  });

  it('KEEPS the binding when the metadata probe throws, and reports instead', async () => {
    // Previously commented "conservative re-home". Forking a family's data on a
    // transient Drive 5xx is the least conservative outcome available.
    const store = useSyncStore();
    mockGetFileMetadata.mockRejectedValue(new DriveApiErrorMock('server error', 500));

    const result = await store.verifyPodAccess();

    expect(result).toEqual(expect.objectContaining({ ok: false, code: 'VERIFY_UNAVAILABLE' }));
    expect(mockCreateNew).not.toHaveBeenCalled();
    expect(mockSetProvider).not.toHaveBeenCalled();
    expect(store.podAccessError?.code).toBe('VERIFY_UNAVAILABLE');
  });

  // ── The rest of the taxonomy ──────────────────────────────────────────────

  it('keeps a local/native provider without touching the network', async () => {
    const store = useSyncStore();
    mockGetProviderType.mockReturnValue('local');

    expect(await store.verifyPodAccess()).toEqual({ ok: true });
    expect(mockGetFileMetadata).not.toHaveBeenCalled();
  });

  it('reports NO_HOME when the provider belongs to a different family', async () => {
    const store = useSyncStore();
    mockGetProviderFamilyId.mockReturnValue('another-family');

    const result = await store.verifyPodAccess();

    expect(result).toEqual({ ok: false, code: 'NO_HOME' });
    expect(mockGetFileMetadata).not.toHaveBeenCalled();
    expect(mockCreateNew).not.toHaveBeenCalled();
  });

  it('reports NO_HOME when no provider is installed (the restored-backup case)', async () => {
    const store = useSyncStore();
    mockGetProvider.mockReturnValue(null);

    expect(await store.verifyPodAccess()).toEqual({ ok: false, code: 'NO_HOME' });
    expect(mockCreateNew).not.toHaveBeenCalled();
  });

  it('reports PERMISSION_DENIED when sharing has been revoked', async () => {
    const store = useSyncStore();
    mockGetFileMetadata.mockResolvedValue({ capabilities: { canEdit: false }, trashed: false });

    expect(await store.verifyPodAccess()).toEqual(
      expect.objectContaining({ ok: false, code: 'PERMISSION_DENIED' })
    );
    expect(mockCreateNew).not.toHaveBeenCalled();
  });

  it('reports FILE_NOT_FOUND when the file is in the bin', async () => {
    const store = useSyncStore();
    mockGetFileMetadata.mockResolvedValue({ capabilities: { canEdit: true }, trashed: true });

    expect(await store.verifyPodAccess()).toEqual(
      expect.objectContaining({ ok: false, code: 'FILE_NOT_FOUND' })
    );
  });

  it('reports CONSENT_EXPIRED without popping an interactive OAuth dialog', async () => {
    // A background durability check must never interrupt a load with a consent
    // prompt — hence tryGetSilentToken, never requestAccessToken.
    const store = useSyncStore();
    mockTryGetSilentToken.mockResolvedValue(null);

    expect(await store.verifyPodAccess()).toEqual({ ok: false, code: 'CONSENT_EXPIRED' });
    expect(mockGetFileMetadata).not.toHaveBeenCalled();
  });

  it('reports APP_TOO_OLD, not CONSENT_EXPIRED, when the proxy refused this build its token', async () => {
    // Stale-file protection R1: a reconnect would end in a code exchange the proxy refuses the
    // same way, so the banner must offer the update (`APP_TOO_OLD` -> `updateApp`).
    const store = useSyncStore();
    mockTryGetSilentToken.mockResolvedValue(null);
    mockWasRefusedAsAppTooOld.mockReturnValue(true);

    expect(await store.verifyPodAccess()).toEqual({ ok: false, code: 'APP_TOO_OLD' });
    expect(store.podAccessError).toEqual({ ok: false, code: 'APP_TOO_OLD' });
    expect(mockGetFileMetadata).not.toHaveBeenCalled();
    // Logged at the registry's non-paging severity, like every pod-access result.
    expect(mockReportError).not.toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'critical' })
    );
  });

  // L2 (second review, 2026-12-12): `onAppUpdateRequired` fires once and its verify returns early
  // when one is in flight. That in-flight verify already held a token, so its metadata read came
  // back fine and wrote `null`: no banner and no critical save status while every save was refused.
  it('an ok verify that was in flight when the proxy refused this build cannot clear the refusal', async () => {
    const store = useSyncStore();
    type Meta = { capabilities: { canEdit: boolean }; trashed: boolean };
    let releaseMeta: (v: Meta) => void = () => {};
    mockGetFileMetadata.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseMeta = resolve;
        })
    );
    const first = store.verifyPodAccess();
    await vi.waitFor(() => expect(mockGetFileMetadata).toHaveBeenCalled());

    // The refusal lands mid-verify; the subscriber's verify finds one in flight and returns.
    mockWasRefusedAsAppTooOld.mockReturnValue(true);
    await store.verifyPodAccess();
    releaseMeta({ capabilities: { canEdit: true }, trashed: false });

    expect(await first).toEqual({ ok: false, code: 'APP_TOO_OLD' });
    expect(store.podAccessError).toEqual({ ok: false, code: 'APP_TOO_OLD' });
    expect(store.appUpdateRequired).toBe(true);
  });

  it('a refusal latch does not touch a family whose home is not on Drive', async () => {
    const store = useSyncStore();
    mockGetProviderType.mockReturnValue('local');
    mockWasRefusedAsAppTooOld.mockReturnValue(true);

    expect(await store.verifyPodAccess()).toEqual({ ok: true });
    expect(store.podAccessError).toBeNull();
  });

  it('maps a token expiry to CONSENT_EXPIRED', async () => {
    const store = useSyncStore();
    mockGetFileMetadata.mockRejectedValue(new TokenExpiredError('silent refresh failed'));

    expect(await store.verifyPodAccess()).toEqual(
      expect.objectContaining({ ok: false, code: 'CONSENT_EXPIRED' })
    );
  });

  // ── Canonical-pod detection ───────────────────────────────────────────────

  it('raises CANONICAL_MISMATCH when writing to a file that is not the family pod', async () => {
    // The in-app symptom the incident had no way to surface.
    const store = useSyncStore();
    mockLookupFamilyResult.mockResolvedValue({
      status: 'found',
      entry: {
        familyId: 'family-123',
        provider: 'google_drive',
        fileId: 'THE-REAL-FAMILY-FILE',
        displayPath: 'Family.beanpod',
        updatedAt: '2026-08-10',
      },
    });

    await store.verifyPodAccess();
    await vi.waitFor(() => expect(store.podAccessError?.code).toBe('CANONICAL_MISMATCH'));
    expect(store.podAccessError?.data?.canonicalFileId).toBe('THE-REAL-FAMILY-FILE');
    expect(mockCreateNew).not.toHaveBeenCalled();
  });

  it('stays silent when the registry is UNAVAILABLE (fail-open)', async () => {
    // A registry hiccup must never accuse someone of working on a copy.
    const store = useSyncStore();
    mockLookupFamilyResult.mockResolvedValue({ status: 'unavailable' });

    await store.verifyPodAccess();
    await new Promise((r) => setTimeout(r, 0));
    expect(store.podAccessError).toBeNull();
  });

  it('stays silent when the family has no registry row', async () => {
    const store = useSyncStore();
    mockLookupFamilyResult.mockResolvedValue({ status: 'absent' });

    await store.verifyPodAccess();
    await new Promise((r) => setTimeout(r, 0));
    expect(store.podAccessError).toBeNull();
  });

  it('checks the canonical pod at most once per family per session', async () => {
    // verifyPodAccess runs on every sign-in and every banner retry, so an unguarded
    // check turns a retry loop into a registry request loop.
    const store = useSyncStore();
    await store.verifyPodAccess();
    await store.verifyPodAccess();
    await store.verifyPodAccess();
    await new Promise((r) => setTimeout(r, 0));
    expect(mockLookupFamilyResult).toHaveBeenCalledTimes(1);
  });

  it('shares the latch between the boot trigger and a later sign-in', async () => {
    // The boot health check reads the registry; a sign-in in the same session must
    // not GET again.
    const store = useSyncStore();
    await store.checkCanonicalPod('boot');
    await store.verifyPodAccess();
    await new Promise((r) => setTimeout(r, 0));
    expect(mockLookupFamilyResult).toHaveBeenCalledTimes(1);
  });

  // ── The boot trigger (2026-10-05: a returning device never read the registry) ──

  /** The `canonical-check` events logged so far, as `[action, detail]` pairs. */
  function canonicalEvents(): Array<[unknown, unknown]> {
    return mockLogEvent.mock.calls
      .map((c) => c[0] as { surface?: string; context?: { action?: unknown; detail?: unknown } })
      .filter((e) => e.surface === 'canonical-check')
      .map((e) => [e.context?.action, e.context?.detail]);
  }

  const MISMATCH_ENTRY = {
    status: 'found',
    entry: {
      familyId: 'family-123',
      provider: 'google_drive',
      fileId: 'THE-REAL-FAMILY-FILE',
      displayPath: 'Family.beanpod',
      updatedAt: '2026-08-10',
    },
  };

  it('pins the registry read for a LOCAL provider (it feeds entitlement and Counter policy)', async () => {
    // Narrowing the check to Drive would silently stop plan and Counter-policy
    // delivery to every local family.
    mockGetProviderType.mockReturnValue('local');
    mockLookupFamilyResult.mockResolvedValue({
      status: 'found',
      entry: { familyId: 'family-123', provider: 'local', updatedAt: '2026-10-05' },
    });
    const store = useSyncStore();
    await store.checkCanonicalPod('boot');
    expect(mockLookupFamilyResult).toHaveBeenCalledTimes(1);
    expect(canonicalEvents()).toEqual([['found', 'boot']]);
  });

  it('does not GET or latch while offline at boot, so a later sign-in still checks', async () => {
    const store = useSyncStore();
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    try {
      await store.checkCanonicalPod('boot');
    } finally {
      onLine.mockRestore();
    }
    expect(mockLookupFamilyResult).not.toHaveBeenCalled();
    expect(canonicalEvents()).toEqual([['skipped-offline', 'boot']]);

    await store.verifyPodAccess();
    await new Promise((r) => setTimeout(r, 0));
    expect(mockLookupFamilyResult).toHaveBeenCalledTimes(1);
  });

  it('does not GET or latch at boot with no provider installed', async () => {
    // Only the boot trigger reaches this gate: verifyPodAccess returns NO_HOME first.
    mockGetProvider.mockReturnValue(null);
    const store = useSyncStore();
    await store.checkCanonicalPod('boot');
    expect(mockLookupFamilyResult).not.toHaveBeenCalled();
    expect(canonicalEvents()).toEqual([['skipped-no-provider', 'boot']]);

    mockGetProvider.mockReturnValue(makeDriveProvider());
    await store.checkCanonicalPod('boot');
    expect(mockLookupFamilyResult).toHaveBeenCalledTimes(1);
  });

  it('never compares a provider that belongs to ANOTHER family', async () => {
    mockGetProviderFamilyId.mockReturnValue('some-other-family');
    mockLookupFamilyResult.mockResolvedValue(MISMATCH_ENTRY);
    const store = useSyncStore();
    await store.checkCanonicalPod('boot');
    expect(mockLookupFamilyResult).not.toHaveBeenCalled();
    expect(store.podAccessError).toBeNull();
    expect(canonicalEvents()).toEqual([['skipped-no-provider', 'boot']]);
  });

  it('logs one canonical-check event per run, with outcome and trigger, and none when latched', async () => {
    familyCtx.activeFamilyId = null;
    const store = useSyncStore();
    await store.checkCanonicalPod('boot');
    familyCtx.activeFamilyId = 'family-123';

    mockLookupFamilyResult.mockResolvedValueOnce({ status: 'unavailable' });
    await store.checkCanonicalPod('boot');
    await store.checkCanonicalPod('pod-access'); // latched: not logged

    expect(canonicalEvents()).toEqual([
      ['skipped-no-family', 'boot'],
      ['unavailable', 'boot'],
    ]);
  });

  it.each([
    ['absent', { status: 'absent' }],
    [
      'found',
      {
        status: 'found',
        entry: {
          familyId: 'family-123',
          provider: 'google_drive',
          fileId: 'drive-file-id',
          updatedAt: '2026-10-05',
        },
      },
    ],
    ['mismatch', MISMATCH_ENTRY],
  ])('reports %s from the lookup answer', async (outcome, answer) => {
    mockLookupFamilyResult.mockResolvedValue(answer);
    const store = useSyncStore();
    await store.checkCanonicalPod('pod-access');
    expect(canonicalEvents()).toEqual([[outcome, 'pod-access']]);
  });

  it('drops an answer that lands after the session moved on (superseded)', async () => {
    // A sign-out or family switch during the boot GET must never raise the old
    // family's mismatch in the new session.
    let answer!: (v: unknown) => void;
    mockLookupFamilyResult.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const store = useSyncStore();
    const running = store.checkCanonicalPod('boot');
    await vi.waitFor(() => expect(mockLookupFamilyResult).toHaveBeenCalledTimes(1));

    store.resetState();
    answer(MISMATCH_ENTRY);
    await running;

    expect(store.podAccessError).toBeNull();
    expect(canonicalEvents()).toEqual([['superseded', 'boot']]);
  });

  it('a successful rebind re-arms the latch, so the next verify compares the new file', async () => {
    // The pod moved, so the once-per-session answer is stale. Without the re-arm a boot
    // answer dropped as `superseded` by the rebind's provider swap left the session
    // marked checked, and a rebind onto a copy was never compared.
    const store = useSyncStore();
    await store.checkCanonicalPod('boot');
    expect(mockLookupFamilyResult).toHaveBeenCalledTimes(1);

    store.familyKey = {} as CryptoKey;
    store.envelope = { familyId: 'family-123' } as never;
    mockFromExisting.mockReturnValueOnce({
      ...makeDriveProvider(),
      read: async () => '{"version":"4.0"}',
    });
    vi.mocked(parseBeanpodV4).mockReturnValueOnce({ familyId: 'family-123' } as never);
    const result = await store.rebindPodFile('file-new', 'Family.beanpod');
    expect(result.ok).toBe(true);

    await store.verifyPodAccess();
    await vi.waitFor(() => expect(mockLookupFamilyResult).toHaveBeenCalledTimes(2));
    store.resetState(); // stops the file polling the successful rebind started
  });

  // ── A boot-raised mismatch is never silently lost ──────────────────────────

  it('re-derives a boot mismatch when a later ok verify replaces it', async () => {
    mockLookupFamilyResult.mockResolvedValue(MISMATCH_ENTRY);
    const store = useSyncStore();
    await store.checkCanonicalPod('boot');
    expect(store.podAccessError?.code).toBe('CANONICAL_MISMATCH');

    await store.verifyPodAccess();
    await vi.waitFor(() => expect(store.podAccessError?.code).toBe('CANONICAL_MISMATCH'));
    expect(mockLookupFamilyResult).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['CONSENT_EXPIRED', () => mockTryGetSilentToken.mockResolvedValueOnce(null)],
    [
      'VERIFY_UNAVAILABLE',
      () => mockTryGetSilentToken.mockRejectedValueOnce(new Error('token layer threw')),
    ],
  ])(
    're-derives a boot mismatch after a %s verify and then an ok one',
    async (failureCode, failNextVerify) => {
      mockLookupFamilyResult.mockResolvedValue(MISMATCH_ENTRY);
      const store = useSyncStore();
      await store.checkCanonicalPod('boot');

      failNextVerify();
      await store.verifyPodAccess();
      expect(store.podAccessError?.code).toBe(failureCode);
      expect(mockLookupFamilyResult).toHaveBeenCalledTimes(1);

      await store.verifyPodAccess();
      await vi.waitFor(() => expect(store.podAccessError?.code).toBe('CANONICAL_MISMATCH'));
      expect(mockLookupFamilyResult).toHaveBeenCalledTimes(2);
    }
  );

  // ── The invariant ─────────────────────────────────────────────────────────

  it('NEVER creates a .beanpod, whatever the outcome', async () => {
    const store = useSyncStore();
    const scenarios: Array<() => void> = [
      () =>
        mockGetFileMetadata.mockResolvedValue({ capabilities: { canEdit: false }, trashed: false }),
      () =>
        mockGetFileMetadata.mockResolvedValue({ capabilities: { canEdit: true }, trashed: true }),
      () => mockGetFileMetadata.mockRejectedValue(new DriveFileNotFoundErrorMock('gone', 404)),
      () => mockGetFileMetadata.mockRejectedValue(new DriveFileNotFoundErrorMock('nope', 403)),
      () => mockGetFileMetadata.mockRejectedValue(new DriveApiErrorMock('timeout', 408)),
      () => mockTryGetSilentToken.mockResolvedValue(null),
      () => mockGetProvider.mockReturnValue(null),
    ];
    for (const scenario of scenarios) {
      vi.clearAllMocks();
      mockGetProviderFamilyId.mockReturnValue('family-123');
      mockGetProviderType.mockReturnValue('google_drive');
      mockGetProvider.mockReturnValue(makeDriveProvider());
      mockTryGetSilentToken.mockResolvedValue('mock-token');
      scenario();
      await store.verifyPodAccess();
      expect(mockCreateNew).not.toHaveBeenCalled();
      expect(mockSelectNativeLocalFile).not.toHaveBeenCalled();
    }
  });

  // ── Fix A (2026-08-20): config-heal total failure must NOT page for the review
  //    demo — it has no durable storage provider and nothing to reconnect, and a
  //    reviewer reload was repeatedly paging `sync-config-total-failure` to Slack.
  const pagedTotalFailure = () =>
    mockReportError.mock.calls.some(
      (c) => (c[0] as { surface?: string })?.surface === 'sync-config-total-failure'
    );

  const noRegistryHomeWarns = () =>
    mockLogEvent.mock.calls.filter(
      (c) =>
        (c[0] as { surface?: string; context?: { action?: string } })?.surface ===
          'sync-config-total-failure' &&
        (c[0] as { context?: { action?: string } }).context?.action === 'no-registry-home'
    );

  // ── 2026-10-15: a registry with no Drive home (the family discarded by Start over, or one
  //    that never finished) is a countable warn, not a reconnect failure report.
  it('a registry miss logs a no-registry-home warn, keeps the reconnect affordance, reports nothing', async () => {
    demoRef.value = false;
    mockGetProviderType.mockReturnValue(null); // no provider installed → heal proceeds
    mockLookupFamilyResult.mockResolvedValue({ status: 'absent' }); // nothing to rebuild from
    const store = useSyncStore();

    await store.attemptSilentConfigHeal('family-123');

    expect(pagedTotalFailure()).toBe(false);
    expect(noRegistryHomeWarns()).toHaveLength(1);
    expect(noRegistryHomeWarns()[0]![0]).toMatchObject({
      level: 'warn',
      message: 'no registry home to heal from',
      context: { action: 'no-registry-home', registry_had_file_id: false },
    });
    expect(store.configHealFailed).toBe(true);
  });

  it('a Drive registry entry with no fileId is also no-registry-home, never a report', async () => {
    demoRef.value = false;
    mockGetProviderType.mockReturnValue(null);
    mockLookupFamilyResult.mockResolvedValue({
      status: 'found',
      entry: { familyId: 'family-123', provider: 'google_drive', fileId: null },
    });
    const store = useSyncStore();

    await store.attemptSilentConfigHeal('family-123');

    expect(pagedTotalFailure()).toBe(false);
    expect(noRegistryHomeWarns()[0]![0]).toMatchObject({
      context: { registry_had_file_id: false, provider_type: 'google_drive' },
    });
    expect(store.configHealFailed).toBe(true);
  });

  it('reports sync-config-total-failure at error, once, when a Drive home cannot be reinstalled', async () => {
    demoRef.value = false;
    mockGetProviderType.mockReturnValue(null);
    mockLookupFamilyResult.mockResolvedValue({
      status: 'found',
      entry: { familyId: 'family-123', provider: 'google_drive', fileId: 'drive-file-id' },
    });
    mockFromExisting.mockImplementation(() => {
      throw new Error('install failed');
    });
    const store = useSyncStore();

    // Burn the retry budget: each failed install re-arms until the budget is spent.
    try {
      for (let i = 0; i < 10; i++) await store.attemptSilentConfigHeal('family-123');
    } finally {
      mockFromExisting.mockReset();
    }

    const reports = mockReportError.mock.calls.filter(
      (c) => (c[0] as { surface?: string })?.surface === 'sync-config-total-failure'
    );
    expect(reports).toHaveLength(1);
    expect(reports[0]![0]).toMatchObject({ severity: 'error' });
    expect(noRegistryHomeWarns()).toHaveLength(0);
  });

  // A signed-out boot still heals: the discarded-family registry miss only warns, and a sealed
  // session that expired must not lose its heal (same-family sign-in never re-runs `initialize()`).
  it.each([
    ['signed-out boot still heals', false],
    ['signed-in boot heals a lost provider config', true],
  ])('%s', async (_label, isAuthenticated) => {
    demoRef.value = false;
    mockGetProviderType.mockReturnValue(null);
    const { useAuthStore } = await import('@/stores/authStore');
    const auth = useAuthStore();
    auth.podCreated = true; // `restorePodCreated` reads an absent flag as true
    auth.isAuthenticated = isAuthenticated;
    const store = useSyncStore();

    await store.initialize();

    expect(mockLookupFamilyResult).toHaveBeenCalledWith('family-123');
    expect(pagedTotalFailure()).toBe(false);
  });

  it('does NOT page sync-config-total-failure for a review-demo session', async () => {
    demoRef.value = true; // in-memory demo: nothing to reconnect
    mockGetProviderType.mockReturnValue(null);
    mockLookupFamilyResult.mockResolvedValue({ status: 'absent' });
    const store = useSyncStore();

    await store.attemptSilentConfigHeal('family-123');

    expect(pagedTotalFailure()).toBe(false);
    demoRef.value = false; // don't leak demo state into other tests
  });
});

/**
 * `rebindPodFile` is the shared repair behind four `POD_ACCESS_ERRORS` codes
 * and the save-failure banner. It moves the family's REGISTRY POINTER on
 * success, so what it accepts propagates to every member.
 */
describe('syncStore.rebindPodFile — the compaction safety copy', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it('REFUSES our own backup, which passes the family-id check by construction', async () => {
    // ⚠️ THE FORK VECTOR. The safety copy IS this family, so the only content
    // gate waves it through — and on success `registerCurrentFamily` moves the
    // pointer, so every other member is healed onto the backup. Reachable by
    // tapping the row above the right one in a picker. That is the ADR-033
    // failure this primitive exists to prevent.
    const store = useSyncStore();
    store.familyKey = {} as CryptoKey;
    store.envelope = { familyId: 'family-123' } as never;

    const result = await store.rebindPodFile('file-abc', 'parker (before compacting).beanpod');

    expect(result.ok).toBe(false);
    // It never even reads the file: the name alone settles it.
    expect(mockFromExisting).not.toHaveBeenCalled();
  });

  it('reports a NEWER-version file at warning with its own code, never critical', async () => {
    // The report's severity comes from the registry's `impact`, not a literal:
    // "please update beanies" must not page Slack. `classifyDriveFailure`
    // reads the typed error through the base-class member, first.
    const store = useSyncStore();
    store.familyKey = {} as CryptoKey;
    store.envelope = { familyId: 'family-123' } as never;
    mockFromExisting.mockReturnValueOnce({ read: async () => '{"version":"6.0"}' });
    vi.mocked(parseBeanpodV4).mockImplementationOnce(() => {
      throw new UnsupportedBeanpodVersionError('6.0', 'family-123');
    });

    const result = await store.rebindPodFile('file-abc', 'parker.beanpod');

    expect(result.ok).toBe(false);
    const report = mockReportError.mock.calls
      .map((c) => c[0] as { surface: string; severity: string; context: { error_code: string } })
      .find((r) => r.surface === 'pod-access');
    expect(report?.severity).toBe('warning');
    expect(report?.context.error_code).toBe('FILE_NEWER_VERSION');
  });

  it('still accepts an ordinary pod file', async () => {
    const store = useSyncStore();
    store.familyKey = {} as CryptoKey;
    store.envelope = { familyId: 'family-123' } as never;

    await store.rebindPodFile('file-abc', 'parker.beanpod');

    // Reached the read — whatever happens after is the existing behaviour.
    expect(mockFromExisting).toHaveBeenCalled();
  });
});
