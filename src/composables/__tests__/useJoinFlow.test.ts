import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Module mocks ────────────────────────────────────────────────────────────

const mockRoute = { fullPath: '/', path: '/', query: {} as Record<string, unknown> };
type RouteTarget = { path: string; query: Record<string, unknown> };
const mockRouterReplace = vi.fn(async (_to: RouteTarget) => {});
vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => ({ replace: mockRouterReplace }),
}));

const mockAuthStore = {
  joinFamily: vi.fn(async () => ({ success: true })),
};
vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => mockAuthStore,
}));

const familyMembers: Array<{
  id: string;
  requiresPassword: boolean;
  isPet: boolean;
  name?: string;
  email?: string;
}> = [];
vi.mock('@/stores/familyStore', () => ({
  useFamilyStore: () => ({
    get members() {
      return familyMembers;
    },
  }),
}));

const familyContextStore = {
  activeFamilyId: null as string | null,
};
vi.mock('@/stores/familyContextStore', () => ({
  useFamilyContextStore: () => familyContextStore,
}));

const mockSyncStore = {
  loadFromGoogleDrive: vi.fn(async () => ({ success: true })),
  decryptPendingFile: vi.fn(async () => ({ success: true })),
  decryptPendingFileWithKey: vi.fn(async () => ({ success: true })),
  wrapFamilyKeyForMember: vi.fn(async () => {}),
  syncNow: vi.fn(async () => {}),
  syncNowBounded: vi.fn(async () => true),
  pendingEncryptedFile: null as { envelope?: { inviteKeys?: Record<string, unknown> } } | null,
  envelope: null as { familyId?: string } | null,
  error: null as string | null,
};
vi.mock('@/stores/syncStore', () => ({
  useSyncStore: () => mockSyncStore,
}));

const mockRegistry = {
  isConfigured: true,
  entry: null as { provider?: string; displayPath?: string; familyName?: string } | null,
};
vi.mock('@/services/registry/registryService', () => ({
  lookupFamily: vi.fn(async () => mockRegistry.entry),
}));
vi.mock('@/config/features', () => ({
  features: {
    get registry() {
      return mockRegistry.isConfigured;
    },
    drive: false,
    inviteGate: false,
    slackInvite: false,
    slackPodCreate: false,
    errorReporter: false,
    marketingUrl: false,
    analytics: false,
  },
  canInviteFamily: () => false,
  getDeploymentMode: () => 'self-host-limited',
  getDeploymentBadge: () => ({ icon: '🏠', labelKey: 'selfHost.badge.community', docsUrl: '#' }),
  SELF_HOSTING_DOCS_URL: '#',
}));

const mockInvite = {
  hash: vi.fn(async (token: string) => `hash:${token}`),
  redeem: vi.fn(async () => 'family-key'),
  expired: vi.fn(() => false),
};
vi.mock('@/services/crypto/inviteService', async () => {
  const actual = await vi.importActual<typeof import('@/services/crypto/inviteService')>(
    '@/services/crypto/inviteService'
  );
  return {
    ...actual,
    hashInviteToken: (token: string) => mockInvite.hash(token),
    redeemInviteToken: () => mockInvite.redeem(),
    isInviteExpired: () => mockInvite.expired(),
  };
});

const mockGoogleAuth = {
  completeRedirect: vi.fn(async () => null),
  silent: vi.fn(async () => null as string | null),
  email: 'actual@example.com' as string | null,
  redirectAuth: false,
  refusedAsTooOld: false,
};
vi.mock('@/services/google/googleAuth', () => ({
  ensureRedirectAuthSettled: () => mockGoogleAuth.completeRedirect(),
  tryGetSilentToken: () => mockGoogleAuth.silent(),
  wasRefusedAsAppTooOld: () => mockGoogleAuth.refusedAsTooOld,
  getGoogleAccountEmail: () => mockGoogleAuth.email,
  shouldUseRedirectAuth: () => mockGoogleAuth.redirectAuth,
}));

type PickFailureReason =
  'config' | 'load' | 'open' | 'auth' | 'iframe' | 'timeout' | 'popup-blocked';
type PickResult =
  | { kind: 'picked'; fileId: string; fileName: string }
  | { kind: 'cancelled' }
  // Distinct from `cancelled`: the page is navigating to Google, the user did nothing.
  | { kind: 'redirecting' }
  | { kind: 'failed'; reason: PickFailureReason; message?: string };
type PickOpts = { chooseAccount?: boolean; loginHint?: string } | undefined;
const mockPick = vi.fn<(opts?: PickOpts) => Promise<PickResult>>(async () => ({
  kind: 'cancelled',
}));
vi.mock('@/composables/usePickBeanpodFile', () => ({
  usePickBeanpodFile: () => ({
    isPicking: { value: false },
    pickError: { value: null },
    pick: (opts?: PickOpts) => mockPick(opts),
  }),
}));

const mockReportError = vi.fn();
vi.mock('@/utils/errorReporter', () => ({
  reportError: (input: unknown) => mockReportError(input),
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

function setUrl(path: string): void {
  // The composable reads `${window.location.origin}${route.fullPath}` and
  // hands it to parseInviteLink. jsdom's location is `http://localhost:3000/`
  // by default, which is fine.
  mockRoute.fullPath = path;
  // `path` and `query` are what the `authError` strip rebuilds the URL from, so they have to
  // agree with `fullPath` or that test would assert against a route no router would produce.
  const [bare, search = ''] = path.split('?');
  mockRoute.path = bare;
  mockRoute.query = Object.fromEntries(new URLSearchParams(search));
}

function reset(): void {
  vi.clearAllMocks();
  familyMembers.length = 0;
  familyContextStore.activeFamilyId = null;
  mockSyncStore.pendingEncryptedFile = null;
  mockSyncStore.envelope = null;
  mockSyncStore.error = null;
  mockRegistry.isConfigured = true;
  mockRegistry.entry = null;
  mockInvite.hash = vi.fn(async (token: string) => `hash:${token}`);
  mockInvite.redeem = vi.fn(async () => 'family-key');
  mockInvite.expired = vi.fn(() => false);
  mockGoogleAuth.completeRedirect = vi.fn(async () => null);
  mockGoogleAuth.silent = vi.fn(async () => null);
  mockGoogleAuth.email = 'actual@example.com';
  mockGoogleAuth.redirectAuth = false;
  mockGoogleAuth.refusedAsTooOld = false;
  setUrl('/');
}

import type { JoinErrorCode } from '../useJoinFlow';

const ALL_ERROR_CODES: JoinErrorCode[] = [
  'OAUTH_REDIRECT_FAILED',
  'OAUTH_SCOPE_DENIED',
  'OAUTH_POPUP_BLOCKED',
  'PICKER_SCRIPT_LOAD_FAILED',
  'PICKER_FAILED',
  'PICKER_IFRAME_BLOCKED',
  'PICKER_TIMEOUT',
  'PICKER_UNAVAILABLE',
  'PICKER_AUTH_FAILED',
  'FILE_READ_FAILED',
  'FILE_DECRYPT_FAILED',
  'FILE_TOO_LARGE',
  'FILE_CORRUPT',
  'FILE_NEWER_VERSION',
  'FILE_OLDER_VERSION',
  'FILE_FAMILY_MISMATCH',
  'INVITE_TOKEN_EXPIRED',
  'INVITE_TOKEN_INVALID',
  // Magic link: three codes rather than one shared "link didn't work", because the way
  // OUT differs for each and a person holding a dead link is on a device that cannot
  // create a new one themselves.
  'MAGIC_LINK_REVOKED',
  'MAGIC_LINK_NOT_FOUND',
  'MAGIC_LINK_EXPIRED',
  'MAGIC_LINK_KEY_ROTATED',
  'MAGIC_LINK_INCOMPLETE',
  'INVITE_LINK_UNPARSEABLE',
  'NO_UNCLAIMED_MEMBERS',
  'MEMBER_ALREADY_CLAIMED',
  'CREDENTIAL_REVOKED',
  'APP_TOO_OLD',
];

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('useJoinFlow', () => {
  beforeEach(reset);

  describe('JOIN_ERRORS registry', () => {
    it('a newer-version file offers exactly the Update action', async () => {
      const { JOIN_ERRORS } = await import('../useJoinFlow');
      expect(JOIN_ERRORS.FILE_NEWER_VERSION.recoveries).toEqual(['updateApp']);
    });

    it('has an entry for every JoinErrorCode (exhaustiveness guard)', async () => {
      const { JOIN_ERRORS } = await import('../useJoinFlow');
      const keys = Object.keys(JOIN_ERRORS).sort();
      expect(keys).toEqual([...ALL_ERROR_CODES].sort());
    });

    it('every entry has a non-empty messageKey, a recoveries array, and a valid severity', async () => {
      const { JOIN_ERRORS } = await import('../useJoinFlow');
      for (const code of ALL_ERROR_CODES) {
        const entry = JOIN_ERRORS[code];
        expect(entry.messageKey, `entry ${code}.messageKey`).toBeTruthy();
        // Empty recoveries are legitimate when the only real remedy is
        // out-of-band (e.g. INVITE_TOKEN_INVALID — ask the inviter for
        // a new link; NO_UNCLAIMED_MEMBERS — ask a family admin to add
        // you). The prose copy carries the action; we no longer offer
        // a dead-end "Ask for a new invite" button that resets the
        // flow to a useless picker CTA.
        expect(Array.isArray(entry.recoveries), `entry ${code}.recoveries`).toBe(true);
        expect(['warning', 'critical'], `entry ${code}.severity`).toContain(entry.severity);
      }
    });
  });

  describe('init — URL parsing', () => {
    it('parses familyId, provider, fileId, fileName, token, hint from the URL', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      const url = buildInviteLink({
        familyId: 'fam-123',
        token: 'tok-abc',
        provider: 'google_drive',
        fileId: 'drive-file-1',
        fileName: 'family.beanpod',
        inviteeEmail: 'wife@example.com',
      });
      setUrl(url.replace('http://localhost:3000', ''));

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      // No silent token → init defers to user-gesture CTA.
      mockGoogleAuth.silent = vi.fn(async () => null);
      await flow.init();

      expect(flow.targetFamilyId.value).toBe('fam-123');
      expect(flow.targetProvider.value).toBe('google_drive');
      expect(flow.targetFileId.value).toBe('drive-file-1');
      expect(flow.targetFileName.value).toBe('family.beanpod');
      expect(flow.inviteToken.value).toBe('tok-abc');
      expect(flow.inviteEmailHint.value).toBe('wife@example.com');
    });

    it('with no URL params, lands on awaiting-auth (instructions screen)', async () => {
      setUrl('/join');
      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      expect(flow.currentStep.value).toBe('awaiting-auth');
      expect(flow.currentError.value).toBeNull();
    });
  });

  describe('init — happy path with silent auto-load', () => {
    it('loads file directly when fileId is in URL and silent token works', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'tok',
          provider: 'google_drive',
          fileId: 'drive-1',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = {
        envelope: { inviteKeys: { 'hash:tok': { wrapped: 'w', salt: 's', expiresAt: 'never' } } },
      };
      familyMembers.push({ id: 'm1', requiresPassword: true, isPet: false, name: 'wife' });
      mockSyncStore.envelope = { familyId: 'fam' };

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(mockSyncStore.loadFromGoogleDrive).toHaveBeenCalledWith('drive-1', expect.any(String));
      expect(mockSyncStore.decryptPendingFileWithKey).toHaveBeenCalled();
      expect(flow.currentStep.value).toBe('pick-member');
      expect(flow.currentError.value).toBeNull();
    });

    it('defers to user gesture when no silent token is available', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          provider: 'google_drive',
          fileId: 'drive-1',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => null);

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentStep.value).toBe('awaiting-auth');
      expect(mockPick).not.toHaveBeenCalled();
    });
  });

  describe('init — auto-load 404 → silent picker fallback (deferred)', () => {
    it('a 404-shaped error from auto-load defers to user gesture, not auto-Picker', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          provider: 'google_drive',
          fileId: 'drive-1',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({ success: false, status: 404 }));
      mockSyncStore.error = 'File not found: drive-1';

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      // 404 is treated as "needs pick" → defers to gesture (non-gesture init).
      expect(flow.currentStep.value).toBe('awaiting-auth');
      expect(mockPick).not.toHaveBeenCalled();
    });
  });

  describe('the two OAuth codes that were declared and never emitted', () => {
    it('records OAUTH_SCOPE_DENIED when Google returns them with an error', async () => {
      // ⚠️ Declining the consent prompt used to be completely invisible: the callback page threw
      // away the invite URL and sent them to `/`, so there was no error for the user, nothing in
      // the firehose, and no way to tell it apart from someone wandering off.
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      const link = buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
        'http://localhost:3000',
        ''
      );
      setUrl(`${link}${link.includes('?') ? '&' : '?'}authError=access_denied`);

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('OAUTH_SCOPE_DENIED');
    });

    it('strips authError from the URL, so one decline does not poison the invite link', async () => {
      // ⚠️ `authError` rides the invite URL — the link in the joiner's messages, which they
      // will tap again. Left in place it short-circuits `init` on EVERY later visit, including
      // the one right after they grant consent successfully, so no later success is ever
      // redeemed. One decline killed the link permanently.
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      const link = buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
        'http://localhost:3000',
        ''
      );
      setUrl(`${link}${link.includes('?') ? '&' : '?'}authError=access_denied`);

      const { useJoinFlow } = await import('../useJoinFlow');
      await useJoinFlow().init();

      expect(mockRouterReplace).toHaveBeenCalledTimes(1);
      const target = mockRouterReplace.mock.calls[0][0];
      expect(target.query.authError).toBeUndefined();
      // Everything else survives, or the strip would cost them the invite itself.
      expect(target.query.fam).toBe('fam');
      // `replace`, never `push`: the back button must not walk them into the poisoned URL again.
      expect(target.path).toBe(mockRoute.path);
    });

    it('tells a Google outage apart from a user declining', async () => {
      /**
       * ⚠️ A DECLINE AND AN OUTAGE ARE NOT THE SAME EVENT. Every `?authError=` collapsed into
       * `OAUTH_SCOPE_DENIED` — "please try again and allow Drive access", filed as a
       * deliberately de-paged `warning`. So a Google-side `server_error`, or an `invalid_scope`
       * from a real console misconfiguration, told the joiner to do something that could not
       * help and told on-call nothing at all.
       */
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      const link = buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
        'http://localhost:3000',
        ''
      );

      setUrl(`${link}&authError=access_denied`);
      const { useJoinFlow } = await import('../useJoinFlow');
      const declined = useJoinFlow();
      await declined.init();
      expect(declined.currentError.value?.code).toBe('OAUTH_SCOPE_DENIED');

      setUrl(`${link}&authError=server_error`);
      const failed = useJoinFlow();
      await failed.init();
      expect(failed.currentError.value?.code).toBe('OAUTH_REDIRECT_FAILED');
    });

    it('puts the Google error where the firehose can actually read it', async () => {
      // `reason` is not in ALLOWED_CONTEXT_KEYS and is stripped; `recordError` builds its
      // detail from `context.message`. The one discriminating value was being dropped.
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      const link = buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
        'http://localhost:3000',
        ''
      );
      setUrl(`${link}&authError=temporarily_unavailable`);

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      expect(flow.currentError.value?.context).toMatchObject({
        message: 'temporarily_unavailable',
      });
    });

    it('arms the retry button, which the only offered recovery depends on', async () => {
      // `OAUTH_SCOPE_DENIED` declares exactly one recovery, `retry`, and `handleRetry` re-fires
      // `lastFailedAction`. On this path nothing ever assigned it, so the single way forward
      // rendered as a live control that did nothing.
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      const link = buildInviteLink({
        familyId: 'fam',
        provider: 'google_drive',
        fileId: 'f-1',
      }).replace('http://localhost:3000', '');
      setUrl(`${link}&authError=access_denied`);

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      expect(flow.currentError.value?.code).toBe('OAUTH_SCOPE_DENIED');

      mockPick.mockResolvedValueOnce({
        kind: 'picked',
        fileId: 'f-1',
        fileName: 'family.beanpod',
      });
      await flow.handleRetry();

      // It did something. Before the fix this assertion failed with zero calls.
      expect(mockPick).toHaveBeenCalled();
    });
  });

  describe('the iOS consent loop (the reported production bug)', () => {
    /**
     * ⚠️ THE REGRESSION TEST FOR THE REPORTED BUG.
     *
     * A joiner on iOS/PWA completes Google consent, is returned to the join page, taps the only
     * CTA — and is sent back to Google consent. Forever. No error, no telemetry.
     *
     * The loop: `tryAutoLoadByFileId` 404s (a fresh `drive.file` grant cannot reach the INVITER's
     * file — expected on a first join), returns 'needs-pick'. The old code read that as "the
     * cached account must be wrong" and set `chooseAccount: true`, which SKIPS the silent-token
     * fast path, which on a redirect-auth platform fires a full-page `startRedirectAuth` — so the
     * Picker is never reached and the user lands back where they started.
     *
     * The category error: on a FIRST JOIN, 'needs-pick' is the expected state. The joiner has
     * never picked the file, so of course `drive.file` cannot reach it. Only the Picker can fix
     * that; another consent round cannot.
     *
     * `'needs-pick'` is only reachable WITH a live silent token (`useJoinFlow.ts:565-566` returns
     * 'auth' when the token is falsy), so `chooseAccount: false` is guaranteed to find one and go
     * straight to the Picker.
     */
    async function arriveAtNeedsPick(redirectPlatform: boolean) {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          provider: 'google_drive',
          fileId: 'inviter-file-1',
          inviteeEmail: 'husband@example.com',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.redirectAuth = redirectPlatform;
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token-from-redirect');
      // The inviter's file is not reachable by this fresh grant — a 404 is the EXPECTED first-join
      // state, not evidence of a wrong account.
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({ success: false, status: 404 }));
      mockSyncStore.error = 'File not found: inviter-file-1';

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      return flow;
    }

    it('does NOT force consent on a first-join needs-pick, so the Picker is reachable on iOS', async () => {
      const flow = await arriveAtNeedsPick(true);
      expect(flow.currentStep.value).toBe('awaiting-auth');

      mockPick.mockResolvedValueOnce({
        kind: 'picked',
        fileId: 'inviter-file-1',
        fileName: 'family.beanpod',
      });
      await flow.handleAuthTap();

      // The whole fix. `chooseAccount: true` here skips the silent token, which on a redirect
      // platform navigates the page away instead of opening the Picker — the closed loop.
      //
      // ⚠️ BOTH PROPERTIES, ASSERTED TOGETHER, because they are the two halves of one
      // decision and the risk is that a later change collapses them. The join needs the
      // `consent` prompt so Google returns a refresh token (without it Drive dies an hour
      // after joining), and `chooseAccount: true` would produce exactly that prompt — while
      // also reintroducing the loop. `offlineAccess` is the flag that buys the prompt
      // WITHOUT the silent-token bypass, so seeing them asserted side by side is the point.
      expect(mockPick).toHaveBeenCalledWith(
        expect.objectContaining({ chooseAccount: false, offlineAccess: true })
      );
    });

    // ⚠️ THE "best-effort silent reconnect" TEST LIVED HERE AND COULD NOT FAIL. This file
    // `vi.mock`s `usePickBeanpodFile` wholesale, so `tryReconnectSilently` never ran: deleting
    // the guard it named left it green. Moved to `usePickBeanpodFile.test.ts`, which mocks the
    // layer BELOW the code under test and can actually observe the behaviour.

    it('does not regress the desktop popup path', async () => {
      const flow = await arriveAtNeedsPick(false);
      mockPick.mockResolvedValueOnce({
        kind: 'picked',
        fileId: 'inviter-file-1',
        fileName: 'family.beanpod',
      });
      await flow.handleAuthTap();
      expect(mockPick).toHaveBeenCalledWith(expect.objectContaining({ chooseAccount: false }));
    });
  });

  describe('handleAuthTap — Picker fires on user gesture', () => {
    it('opens Picker, loads file, decrypts, advances to pick-member', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'tok',
          provider: 'google_drive',
          inviteeEmail: 'wife@example.com',
        }).replace('http://localhost:3000', '')
      );
      mockPick.mockResolvedValueOnce({
        kind: 'picked',
        fileId: 'picked-1',
        fileName: 'family.beanpod',
      });
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = {
        envelope: { inviteKeys: { 'hash:tok': { wrapped: 'w', salt: 's', expiresAt: 'never' } } },
      };
      mockSyncStore.envelope = { familyId: 'fam' };
      familyMembers.push({ id: 'm1', requiresPassword: true, isPet: false });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      await flow.handleAuthTap();

      // `objectContaining`: the call also carries `resolveWithoutPicker`, the hook that
      // retries the direct `fileId` read before the Picker opens. What these tests pin is
      // the account/hint behaviour, not the full option bag.
      expect(mockPick).toHaveBeenCalledWith(
        expect.objectContaining({
          chooseAccount: false,
          loginHint: 'wife@example.com',
        })
      );
      expect(flow.currentStep.value).toBe('pick-member');
      expect(flow.currentError.value).toBeNull();
    });

    it('cancelled Picker (null return) re-shows the awaiting-auth CTA without an error', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
          'http://localhost:3000',
          ''
        )
      );
      mockPick.mockResolvedValueOnce({ kind: 'cancelled' });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      await flow.handleAuthTap();

      expect(flow.currentError.value).toBeNull();
      expect(flow.currentStep.value).toBe('awaiting-auth');
    });
  });

  describe('Picker discriminated-union → JoinErrorCode mapping', () => {
    async function setupAndTap(pickResult: {
      kind: 'failed';
      reason: PickFailureReason;
      message?: string;
    }) {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
          'http://localhost:3000',
          ''
        )
      );
      mockPick.mockResolvedValueOnce(pickResult);

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      await flow.handleAuthTap();
      return flow;
    }

    it("'config' reason → PICKER_UNAVAILABLE (was PICKER_SCRIPT_LOAD_FAILED, which lied)", async () => {
      // ⚠️ INVERTED. `config` means THIS BUILD has no `VITE_GOOGLE_API_KEY`, and the old mapping
      // rendered that as "check your internet connection and try again" — a sentence with no
      // relationship to the cause, shown to a user who can do nothing about it either way.
      const flow = await setupAndTap({
        kind: 'failed',
        reason: 'config',
        message: 'VITE_GOOGLE_API_KEY is not configured',
      });
      expect(flow.currentError.value?.code).toBe('PICKER_UNAVAILABLE');
      expect(flow.currentError.value?.context).toMatchObject({
        reason: 'config',
        message: 'VITE_GOOGLE_API_KEY is not configured',
      });
    });

    it("'load' reason → PICKER_SCRIPT_LOAD_FAILED", async () => {
      const flow = await setupAndTap({ kind: 'failed', reason: 'load', message: 'net::ERR' });
      expect(flow.currentError.value?.code).toBe('PICKER_SCRIPT_LOAD_FAILED');
    });

    it("'open' reason → PICKER_FAILED (carries underlying message)", async () => {
      const flow = await setupAndTap({
        kind: 'failed',
        reason: 'open',
        message: "Cannot read properties of undefined (reading 'PickerBuilder')",
      });
      expect(flow.currentError.value?.code).toBe('PICKER_FAILED');
      expect(flow.currentError.value?.context).toMatchObject({
        reason: 'open',
        message: "Cannot read properties of undefined (reading 'PickerBuilder')",
      });
    });

    it("'auth' reason → PICKER_AUTH_FAILED (was PICKER_FAILED, which blamed the wrong thing)", async () => {
      // ⚠️ INVERTED. Auth failed BEFORE the Picker was ever reached, so blaming the Picker sent
      // both the user and whoever read the telemetry after the wrong component.
      const flow = await setupAndTap({ kind: 'failed', reason: 'auth', message: 'Auth failed' });
      expect(flow.currentError.value?.code).toBe('PICKER_AUTH_FAILED');
    });

    it("'popup-blocked' reason → OAUTH_POPUP_BLOCKED (a code that was declared and never emitted)", async () => {
      const flow = await setupAndTap({ kind: 'failed', reason: 'popup-blocked' });
      expect(flow.currentError.value?.code).toBe('OAUTH_POPUP_BLOCKED');
    });

    /**
     * ⚠️ SPLIT FROM `open` ON PURPOSE (2026-09-18, #98), AND THIS TEST IS WHAT KEEPS THEM SPLIT.
     * `open` is a throw out of build()/setVisible: a genuine fault, still 'critical'. `iframe` is
     * the frame never calling back, which on the installed iOS app happens BY CONSTRUCTION
     * (the `capacitor://` document origin is not a validatable JavaScript origin). Since the
     * bootstrap probe now detects that at 8s instead of 30s, strictly MORE of them reach the
     * alert channel, so re-merging these two would page a developer for a platform condition on
     * every failed join.
     */
    it("'iframe' reason → PICKER_IFRAME_BLOCKED, at 'warning' (not PICKER_FAILED)", async () => {
      const flow = await setupAndTap({ kind: 'failed', reason: 'iframe' });
      expect(flow.currentError.value?.code).toBe('PICKER_IFRAME_BLOCKED');
      const { JOIN_ERRORS } = await import('../useJoinFlow');
      expect(JOIN_ERRORS.PICKER_IFRAME_BLOCKED.severity).toBe('warning');
      // The genuine-fault sibling keeps the critical banner tint (it no longer pages).
      expect(JOIN_ERRORS.PICKER_FAILED.severity).toBe('critical');
    });

    it("'open' reason still → PICKER_FAILED", async () => {
      const flow = await setupAndTap({ kind: 'failed', reason: 'open' });
      expect(flow.currentError.value?.code).toBe('PICKER_FAILED');
    });

    it("'timeout' reason → PICKER_TIMEOUT", async () => {
      const flow = await setupAndTap({ kind: 'failed', reason: 'timeout' });
      expect(flow.currentError.value?.code).toBe('PICKER_TIMEOUT');
    });

    /**
     * ⚠️ THE GAP THIS SUITE HAD. Every case above asserts `currentError.code` and none of them
     * asserted `currentStep`, so nothing caught that a FAILED pick left the step at
     * 'authenticating' forever. In `JoinPodView` the spinner renders on
     * `isBusy && !currentErrorView` (false once an error exists) and the CTA renders only on
     * 'awaiting-auth' (also false), so NEITHER rendered: the joiner lost the "Choose your data
     * file" button at precisely the moment they needed it, and the only way on was a recovery
     * button in the error banner.
     *
     * The reason must be 'failed', NOT 'cancelled': `AwaitingReason` drives user-facing copy, and
     * telling someone who hit an error that they cancelled is simply untrue.
     */
    it.each<PickFailureReason>(['iframe', 'timeout', 'open', 'load', 'auth', 'config'])(
      'a failed pick (%s) returns the step to awaiting-auth so the CTA survives',
      async (reason) => {
        const flow = await setupAndTap({ kind: 'failed', reason });
        expect(flow.currentStep.value).toBe('awaiting-auth');
        expect(flow.awaitingReason.value).toBe('failed');
        // The banner is still there too: the step move must not clear the error.
        expect(flow.currentError.value).not.toBeNull();
      }
    );
  });

  /**
   * The redundant-read memo. The ordinary init-then-tap sequence used to issue up to THREE
   * IDENTICAL Drive reads for the same file with the same token: `init()` → `runCloudFlow(false)`,
   * the tap's `runCloudFlow(true)`, and `resolveWithoutPicker` inside `doPickAndLoad`. The second
   * and third are deliberate (the pre-auth read runs before a token exists), so only a read that
   * would REPLAY a known answer with the SAME token is skipped.
   */
  describe('tryAutoLoadByFileId — the redundant-read memo', () => {
    async function setup404Join() {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          provider: 'google_drive',
          fileId: 'drive-1',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({ success: false, status: 404 }));
      mockSyncStore.error = 'File not found: drive-1';
    }

    it('does not replay an identical read for the same (fileId, token)', async () => {
      await setup404Join();
      mockPick.mockResolvedValueOnce({ kind: 'cancelled' });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      const afterInit = mockSyncStore.loadFromGoogleDrive.mock.calls.length;
      await flow.handleAuthTap();

      // The pre-auth read happened once; the tap's two further reads carry the SAME token and the
      // same fileId, so they replay the remembered verdict instead of hitting Drive again.
      expect(afterInit).toBe(1);
      expect(mockSyncStore.loadFromGoogleDrive.mock.calls.length).toBe(1);
      // And the verdict is preserved: it still routes to the Picker.
      expect(mockPick).toHaveBeenCalled();
    });

    it('DOES read again when the token changed (a genuine account-switch recovery)', async () => {
      await setup404Join();
      mockPick.mockResolvedValueOnce({ kind: 'cancelled' });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      // `usePickBeanpodFile` runs `tryReconnectSilently` before `tryGetSilentToken`, which can
      // mint a token for a DIFFERENT account. That retry is a real recovery and must not be
      // suppressed by a coarser "it already said needs-pick" rule.
      mockGoogleAuth.silent = vi.fn(async () => 'a-different-account-token');
      await flow.handleAuthTap();

      expect(mockSyncStore.loadFromGoogleDrive.mock.calls.length).toBeGreaterThan(1);
    });

    /**
     * ⚠️ THE MODULE-SCOPE REGRESSION. `tryAutoLoadByFileId` takes no arguments and reads
     * `targetFileId` from closure, so the memo MUST live inside `useJoinFlow()`. At module scope
     * it would leak across join attempts and across tests, which is the failure mode this kind of
     * optimisation usually ships with.
     */
    it('two useJoinFlow instances do not share a memo', async () => {
      await setup404Join();

      const { useJoinFlow } = await import('../useJoinFlow');
      const first = useJoinFlow();
      await first.init();
      expect(mockSyncStore.loadFromGoogleDrive.mock.calls.length).toBe(1);

      const second = useJoinFlow();
      await second.init();
      // A fresh flow has no memory of the first one's verdict, so it reads for itself.
      expect(mockSyncStore.loadFromGoogleDrive.mock.calls.length).toBe(2);
    });
  });

  describe('recordError → reportError (Slack alerting plumbing)', () => {
    async function setupBasicGoogleDriveJoin() {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
          'http://localhost:3000',
          ''
        )
      );
    }

    it('fires reportError on PICKER_FAILED with the underlying message in the body', async () => {
      await setupBasicGoogleDriveJoin();
      mockPick.mockResolvedValueOnce({
        kind: 'failed',
        reason: 'open',
        message: 'google.picker is undefined',
      });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      await flow.handleAuthTap();

      expect(flow.currentError.value?.code).toBe('PICKER_FAILED');
      expect(mockReportError).toHaveBeenCalledTimes(1);
      const call = mockReportError.mock.calls[0]?.[0] as {
        surface: string;
        message: string;
        severity: string;
        context: Record<string, unknown>;
      };
      expect(call.surface).toBe('join-flow:PICKER_FAILED');
      expect(call.message).toContain('google.picker is undefined');
      // PICKER_FAILED keeps its red banner tint but its impact is `degraded`
      // (2026-10-15 paging policy), so recordError reports it at warning.
      expect(call.severity).toBe('warning');
      expect(call.context).toMatchObject({ error_code: 'PICKER_FAILED' });
    });

    /**
     * REQUIREMENT 1 OF THE PLAN, and the edit that satisfies it lives HERE rather than in
     * `drivePicker.ts` (which emits no events from `pickBeanpodFile` at all). Without these two
     * keys a `PICKER_TIMEOUT` in CloudWatch cannot be attributed to a platform: the UA that
     * `enrichAndRedact` already stamps as `browser` cannot separate the native WKWebView from
     * Mobile Safari, because Capacitor sets no `appendUserAgent` and the WKWebView UA IS a Safari
     * UA. That distinction is the entire (a)-versus-(b) question this work exists to answer.
     *
     * Asserted on EVERY join error, not just the picker ones, because the spread is in
     * `recordError` and that is deliberate: one edit, every code.
     */
    it('attaches the platform pair to every join error report', async () => {
      await setupBasicGoogleDriveJoin();
      mockPick.mockResolvedValueOnce({ kind: 'failed', reason: 'timeout', message: 'no callback' });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      await flow.handleAuthTap();

      expect(flow.currentError.value?.code).toBe('PICKER_TIMEOUT');
      const call = mockReportError.mock.calls[0]?.[0] as { context: Record<string, unknown> };
      // Both keys are already on ALLOWED_CONTEXT_KEYS and already mirrored in the Lambda, so no
      // allowlist edit and no store re-declaration was needed.
      expect(call.context).toHaveProperty('os');
      expect(call.context).toHaveProperty('detail');
      expect(typeof call.context.os).toBe('string');
      expect(typeof call.context.detail).toBe('string');
    });

    it('fires reportError on INVITE_TOKEN_INVALID (previously silent)', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'tok',
          provider: 'google_drive',
          fileId: 'drive-1',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      // No matching key for the token's hash → INVITE_TOKEN_INVALID
      mockSyncStore.pendingEncryptedFile = {
        envelope: { inviteKeys: { 'hash:other': {} as unknown as Record<string, unknown> } },
      };

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('INVITE_TOKEN_INVALID');
      expect(mockReportError).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: 'join-flow:INVITE_TOKEN_INVALID',
          context: expect.objectContaining({ error_code: 'INVITE_TOKEN_INVALID' }),
        })
      );
    });

    it('TAILS the invite token and file id — they must never reach the firehose whole', async () => {
      // The leak this guards: `file_id_tail` and `invite_token_tail` are on the telemetry
      // allowlist, so their values reach CloudWatch and, on a critical, Slack. They were
      // assigned RAW despite the `_tail` names, which published a live 24h invite token on
      // every join error. Long values here on purpose — `tail()` returns short strings
      // unchanged, so a 3-character fixture would pass against the unfixed code.
      const FULL_TOKEN = 'inv_9f3a91c4e85b2d06a7c1f94e3b8d52a0';
      // Low-entropy on purpose: a realistic-looking Drive id trips the no-secrets lint,
      // and length is the only property this test needs from it.
      const FULL_FILE_ID = 'drive-000000000011111111112222222222';
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: FULL_TOKEN,
          provider: 'google_drive',
          fileId: FULL_FILE_ID,
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = {
        envelope: { inviteKeys: { 'hash:other': {} as unknown as Record<string, unknown> } },
      };

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      const ctx = (mockReportError.mock.calls[0]?.[0] as { context: Record<string, unknown> })
        .context;

      // The assertion that actually matters: the secret is not in there.
      expect(ctx.invite_token_tail).not.toBe(FULL_TOKEN);
      expect(String(ctx.invite_token_tail)).not.toContain(FULL_TOKEN);
      expect(ctx.file_id_tail).not.toBe(FULL_FILE_ID);
      // ...and what IS there is the last four, which is all triage ever needed.
      expect(ctx.invite_token_tail).toBe('\u2026' + FULL_TOKEN.slice(-4));
      expect(ctx.file_id_tail).toBe('\u2026' + FULL_FILE_ID.slice(-4));
    });

    it('does NOT fire reportError on the cancelled path', async () => {
      await setupBasicGoogleDriveJoin();
      mockPick.mockResolvedValueOnce({ kind: 'cancelled' });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      await flow.handleAuthTap();

      expect(flow.currentError.value).toBeNull();
      expect(mockReportError).not.toHaveBeenCalled();
    });
  });

  describe('runCloudFlow — force consent on needs-pick fallthrough', () => {
    it("does NOT force consent when tryAutoLoadByFileId returns 'needs-pick' (was inverted)", async () => {
      // ⚠️ THIS TEST ASSERTED THE OPPOSITE, AND IT PINNED A PRODUCTION BUG AS INTENDED BEHAVIOUR.
      //
      // It was written on the theory that a 404 from the silent token proves the cached account
      // is wrong, so the account chooser should be forced. On a FIRST JOIN that is false: the
      // joiner has never picked the file, so their `drive.file` grant cannot reach the inviter's
      // file by construction. 404 is the expected state.
      //
      // Forcing consent skipped the silent-token path, which on iOS/PWA fired a full-page
      // redirect instead of opening the Picker — the closed loop two iPhone users hit in
      // production. The assertion is inverted here rather than deleted, so the reversal is
      // recorded where the next reader will look.
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          provider: 'google_drive',
          fileId: 'drive-target',
          inviteeEmail: 'invitee@example.com',
        }).replace('http://localhost:3000', '')
      );
      // Silent token present → tryAutoLoadByFileId runs
      mockGoogleAuth.silent = vi.fn(async () => 'wrong-account-token');
      // Drive returns 404-ish → 'needs-pick'
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({ success: false, status: 404 }));
      mockSyncStore.error = 'File not found';
      mockPick.mockResolvedValueOnce({ kind: 'cancelled' });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      await flow.handleAuthTap();

      expect(mockPick).toHaveBeenCalled();
      const lastCallArgs = mockPick.mock.calls.at(-1)?.[0];
      expect(lastCallArgs).toMatchObject({
        chooseAccount: false,
        loginHint: 'invitee@example.com',
      });
    });

    it("does NOT force consent on the regular 'auth' fallthrough (no silent token)", async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
          'http://localhost:3000',
          ''
        )
      );
      mockGoogleAuth.silent = vi.fn(async () => null);
      mockPick.mockResolvedValueOnce({ kind: 'cancelled' });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      await flow.handleAuthTap();

      expect(mockPick).toHaveBeenCalled();
      const lastCallArgs = mockPick.mock.calls.at(-1)?.[0];
      expect(lastCallArgs?.chooseAccount).toBe(false);
    });
  });

  describe('FILE_READ_FAILED error context (mismatch composition)', () => {
    it('includes hintEmail and actualEmail when load fails AND emails differ', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          provider: 'google_drive',
          fileId: 'drive-1',
          inviteeEmail: 'wife@example.com',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockGoogleAuth.email = 'someone-else@example.com';
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({ success: false }));
      mockSyncStore.error = 'Permission denied';

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('FILE_READ_FAILED');
      expect(flow.currentError.value?.context).toMatchObject({
        hintEmail: 'wife@example.com',
        actualEmail: 'someone-else@example.com',
        error: 'Permission denied',
      });
    });

    it('stays silent (no error) when load succeeds even if emails differ', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'tok',
          provider: 'google_drive',
          fileId: 'drive-1',
          inviteeEmail: 'wife@example.com',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockGoogleAuth.email = 'someone-else@example.com';
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = {
        envelope: { inviteKeys: { 'hash:tok': { wrapped: 'w', salt: 's', expiresAt: 'never' } } },
      };
      mockSyncStore.envelope = { familyId: 'fam' };
      familyMembers.push({ id: 'm1', requiresPassword: true, isPet: false });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value).toBeNull();
      expect(flow.currentStep.value).toBe('pick-member');
    });
  });

  describe('FILE_FAMILY_MISMATCH', () => {
    it('fires when the loaded file belongs to a different family', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam-A',
          token: 'tok',
          provider: 'google_drive',
          fileId: 'drive-1',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = {
        envelope: { inviteKeys: { 'hash:tok': { wrapped: 'w', salt: 's', expiresAt: 'never' } } },
      };
      mockSyncStore.envelope = { familyId: 'fam-B' }; // different family!
      familyMembers.push({ id: 'm1', requiresPassword: true, isPet: false });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('FILE_FAMILY_MISMATCH');
      expect(flow.currentError.value?.context).toMatchObject({
        expected: 'fam-A',
        actual: 'fam-B',
      });
    });
  });

  describe('INVITE_TOKEN_EXPIRED / INVITE_TOKEN_INVALID', () => {
    it('expired invite token fires INVITE_TOKEN_EXPIRED', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'tok',
          provider: 'google_drive',
          fileId: 'drive-1',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = {
        envelope: {
          inviteKeys: { 'hash:tok': { wrapped: 'w', salt: 's', expiresAt: 'past' } },
        },
      };
      mockInvite.expired = vi.fn(() => true);

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('INVITE_TOKEN_EXPIRED');
    });

    it('unknown invite-token hash fires INVITE_TOKEN_INVALID', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'wrong-token',
          provider: 'google_drive',
          fileId: 'drive-1',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = {
        envelope: {
          // Different hash than the URL's token will produce.
          inviteKeys: { 'hash:other-token': { wrapped: 'w', salt: 's', expiresAt: 'never' } },
        },
      };

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('INVITE_TOKEN_INVALID');
    });
  });

  describe('FILE_DECRYPT_FAILED', () => {
    it('fires when redeemInviteToken throws', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'tok',
          provider: 'google_drive',
          fileId: 'drive-1',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = {
        envelope: { inviteKeys: { 'hash:tok': { wrapped: 'w', salt: 's', expiresAt: 'never' } } },
      };
      mockInvite.redeem = vi.fn(async () => {
        throw new Error('redeem boom');
      });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('FILE_DECRYPT_FAILED');
      expect(flow.currentError.value?.context?.error).toContain('redeem boom');
    });
  });

  // Stale-file protection R5.23: the file's envelope still held the link, the family's document
  // revokes it. The store refuses; the join flow names its credential and shows the refusal.
  describe('CREDENTIAL_REVOKED (the document revokes the link)', () => {
    const REFUSED = {
      success: false,
      error: 'Credential revoked',
      errorKey: 'password.credentialRevoked',
      credentialRevoked: true,
    };

    async function openLink(params: { magicLink?: boolean; memberId?: string }, envelope: object) {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'tok',
          provider: 'google_drive',
          fileId: 'drive-1',
          ...params,
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = { envelope };
      vi.mocked(mockSyncStore.decryptPendingFileWithKey).mockResolvedValueOnce(REFUSED as never);

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      return flow;
    }

    it('a joining link names its inviteKeys entry, and the refusal is shown at warning', async () => {
      const flow = await openLink(
        {},
        { inviteKeys: { 'hash:tok': { wrapped: 'w', salt: 's', expiresAt: 'never' } } }
      );

      expect(mockSyncStore.decryptPendingFileWithKey).toHaveBeenCalledWith('family-key', {
        kind: 'wrap',
        field: 'inviteKeys',
        key: 'hash:tok',
      });
      expect(flow.currentError.value?.code).toBe('CREDENTIAL_REVOKED');
      expect(mockReportError).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'warning',
          context: expect.objectContaining({ error_code: 'CREDENTIAL_REVOKED' }),
        })
      );
    });

    it('a magic link names its memberLinkKeys entry', async () => {
      const flow = await openLink(
        { magicLink: true, memberId: 'mem-7' },
        {
          keyId: 'k',
          memberLinkKeys: {
            'mem-7': {
              wrapped: 'w',
              salt: 's',
              expiresAt: 'never',
              tokenHash: 'hash:tok',
              keyId: 'k',
              createdAt: '2026-09-01T00:00:00.000Z',
            },
          },
        }
      );

      expect(mockSyncStore.decryptPendingFileWithKey).toHaveBeenCalledWith('family-key', {
        kind: 'wrap',
        field: 'memberLinkKeys',
        key: 'mem-7',
      });
      expect(flow.currentError.value?.code).toBe('CREDENTIAL_REVOKED');
    });

    it('renders the shared revoked-sign-in sentence, with no button', async () => {
      const { JOIN_ERRORS } = await import('../useJoinFlow');
      expect(JOIN_ERRORS.CREDENTIAL_REVOKED).toMatchObject({
        messageKey: 'password.credentialRevoked',
        recoveries: [],
        impact: 'degraded',
      });
    });
  });

  describe('NO_UNCLAIMED_MEMBERS', () => {
    it('fires when every member is already claimed', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'tok',
          provider: 'google_drive',
          fileId: 'drive-1',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = {
        envelope: { inviteKeys: { 'hash:tok': { wrapped: 'w', salt: 's', expiresAt: 'never' } } },
      };
      mockSyncStore.envelope = { familyId: 'fam' };
      // No unclaimed members.
      familyMembers.push({ id: 'm1', requiresPassword: false, isPet: false });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('NO_UNCLAIMED_MEMBERS');
    });
  });

  describe('link-ready (Phase 4 device link, lk=1)', () => {
    it('a link-mode invite lands on link-ready instead of pick-member — even with no unclaimed members', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'tok',
          provider: 'google_drive',
          fileId: 'drive-1',
          linkMode: true, // → lk=1 on the wire
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => 'silent-token');
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = {
        envelope: { inviteKeys: { 'hash:tok': { wrapped: 'w', salt: 's', expiresAt: 'never' } } },
      };
      mockSyncStore.envelope = { familyId: 'fam' };
      // Every member already claimed — the claim flow would error, but link mode
      // serves EVERY member via the standard login machine, so no error fires.
      familyMembers.push({ id: 'm1', requiresPassword: false, isPet: false });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.linkMode.value).toBe(true);
      expect(flow.currentStep.value).toBe('link-ready');
      expect(flow.currentError.value).toBeNull();
    });
  });

  describe('handleSelectMember + handleSubmitPin (Phase 4: PIN-based claim)', () => {
    it('selecting a member moves to set-password; submitting the PIN succeeds and finishes', async () => {
      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      // Skip init — directly drive the post-load steps.
      familyMembers.push({ id: 'm1', requiresPassword: true, isPet: false, name: 'wife' });

      flow.handleSelectMember(familyMembers[0]! as never);
      expect(flow.currentStep.value).toBe('set-pin');
      expect(flow.selectedMember.value?.id).toBe('m1');

      const ok = await flow.handleSubmitPin('482913');
      expect(ok).toBe(true);
      expect(mockAuthStore.joinFamily).toHaveBeenCalledWith({
        memberId: 'm1',
        pin: '482913',
        familyId: '',
      });
      // Phase 4: NO envelope password wrap is created any more — the claim is
      // doc-side hash + device unlock wrap, both inside authStore.joinFamily.
      expect(mockSyncStore.wrapFamilyKeyForMember).not.toHaveBeenCalled();
      // ⚠️ ONE publish, not two. The join used to `syncNow(true)` for the PIN hash and then
      // publish the WHOLE pod again for the link wrap ~200ms later. The second upload queued
      // behind the first on the save mutex, which is how a joiner on a good connection was
      // told "your link wasn't saved". The claim now rides the mint's single publish.
      expect(mockSyncStore.syncNow).not.toHaveBeenCalledWith(true);
      // This harness has no family key, so the mint cannot publish — and that is precisely
      // when the fallback must carry the claim rather than leaving it to the autosave timer.
      // The invariant under test is that exactly one of the two paths always publishes it.
      expect(mockSyncStore.syncNowBounded).toHaveBeenCalled();
    });

    it('regresses to set-password if joinFamily fails', async () => {
      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      familyMembers.push({ id: 'm1', requiresPassword: true, isPet: false });
      mockAuthStore.joinFamily = vi.fn(async () => ({ success: false, error: 'wrong pin' }));

      flow.handleSelectMember(familyMembers[0]! as never);
      const ok = await flow.handleSubmitPin('000000');

      expect(ok).toBe(false);
      expect(flow.currentStep.value).toBe('set-pin');
      expect(flow.currentError.value?.code).toBe('FILE_DECRYPT_FAILED');
      expect(mockSyncStore.wrapFamilyKeyForMember).not.toHaveBeenCalled();
    });

    it('a claim conflict sends the joiner back to the grid with its own copy (C10)', async () => {
      // Someone else claimed this member first; joinFamily refused to overwrite their PIN.
      // Retrying the same form can only fail again, and "ask for a new link" is untrue.
      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      familyMembers.push({ id: 'm1', requiresPassword: true, isPet: false });
      mockAuthStore.joinFamily = vi.fn(async () => ({
        success: false,
        error: 'join.error.memberClaimed',
        code: 'claim_conflict' as const,
      }));

      flow.handleSelectMember(familyMembers[0]! as never);
      const ok = await flow.handleSubmitPin('123456');

      expect(ok).toBe(false);
      expect(flow.currentError.value?.code).toBe('MEMBER_ALREADY_CLAIMED');
      expect(flow.currentStep.value).toBe('pick-member');
      expect(flow.selectedMember.value).toBeNull();
    });
  });

  describe('handleLocalFileLoaded — the invite is the credential', () => {
    /**
     * The local-file route used to skip the invite redemption entirely and open a PASSWORD
     * modal, on BOTH `success` and `needsPassword`. So a joiner holding a valid invite was
     * asked for a password instead — and a family born since 0.13R2 has no `wrappedKeys`
     * at all, so that field could never open their file. The three Drive routes always
     * redeemed the invite; only this one did not.
     */
    it('redeems the invite token and advances, without asking for a password', async () => {
      const { useJoinFlow } = await import('../useJoinFlow');
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(`${buildInviteLink({ familyId: 'fam', fileName: 'f.beanpod' })}&t=tok`);
      const flow = useJoinFlow();
      await flow.init();
      familyMembers.push({ id: 'm1', requiresPassword: false, isPet: false });
      mockSyncStore.envelope = { familyId: 'fam' };

      await flow.handleLocalFileLoaded();

      expect(mockSyncStore.decryptPendingFile).not.toHaveBeenCalled();
      expect(flow.currentError.value?.code).not.toBe('FILE_DECRYPT_FAILED');
    });

    it('a link with NO token is not a join at all', async () => {
      // Joining is only ever via an invite link. Anyone else holding this family's file is
      // signing in, which is a different surface — so this must not offer a credential.
      const { useJoinFlow } = await import('../useJoinFlow');
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(buildInviteLink({ familyId: 'fam', fileName: 'f.beanpod' }));
      const flow = useJoinFlow();
      await flow.init();

      await flow.handleLocalFileLoaded();

      expect(flow.currentError.value?.code).toBe('INVITE_TOKEN_INVALID');
      expect(mockSyncStore.decryptPendingFile).not.toHaveBeenCalled();
    });
  });

  describe('handleTryAnotherDevice + currentInviteUrl', () => {
    it('toggles showShareFallback and exposes a buildable invite URL', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'tok',
          provider: 'google_drive',
          fileId: 'drive-1',
          inviteeEmail: 'wife@example.com',
        }).replace('http://localhost:3000', '')
      );
      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.showShareFallback.value).toBe(false);
      flow.handleTryAnotherDevice();
      expect(flow.showShareFallback.value).toBe(true);
      expect(flow.currentInviteUrl.value).toContain('fam=fam');
      expect(flow.currentInviteUrl.value).toContain('t=tok');
    });
  });

  describe('handleRetry', () => {
    it('clears the error and re-runs the last failed action', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
          'http://localhost:3000',
          ''
        )
      );
      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      // First tap: Picker fails to load file.
      mockPick.mockResolvedValueOnce({ kind: 'picked', fileId: 'picked-1', fileName: 'f.beanpod' });
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({ success: false }));
      mockSyncStore.error = 'boom';
      await flow.handleAuthTap();
      expect(flow.currentError.value?.code).toBe('FILE_READ_FAILED');

      // Retry: Picker now picks something else and load succeeds.
      mockPick.mockResolvedValueOnce({ kind: 'picked', fileId: 'picked-2', fileName: 'f.beanpod' });
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = null; // no pending → just advanceAfterFileLoaded
      mockSyncStore.envelope = { familyId: 'fam' };
      familyMembers.push({ id: 'm1', requiresPassword: true, isPet: false });

      await flow.handleRetry();
      expect(flow.currentError.value).toBeNull();
      expect(flow.currentStep.value).toBe('pick-member');
    });
  });

  describe('handleSignInDifferent', () => {
    it('forces consent + login_hint and re-attempts the load', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          token: 'tok',
          provider: 'google_drive',
          inviteeEmail: 'wife@example.com',
        }).replace('http://localhost:3000', '')
      );
      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      mockPick.mockResolvedValueOnce({ kind: 'picked', fileId: 'p', fileName: 'f.beanpod' });
      mockSyncStore.loadFromGoogleDrive = vi.fn(async () => ({
        success: false,
        needsPassword: true,
      }));
      mockSyncStore.pendingEncryptedFile = {
        envelope: { inviteKeys: { 'hash:tok': { wrapped: 'w', salt: 's', expiresAt: 'never' } } },
      };
      mockSyncStore.envelope = { familyId: 'fam' };
      familyMembers.push({ id: 'm1', requiresPassword: true, isPet: false });

      await flow.handleSignInDifferent();

      // `objectContaining`: the call also carries `resolveWithoutPicker`, the hook that
      // retries the direct `fileId` read before the Picker opens. What these tests pin is
      // the account/hint behaviour, not the full option bag.
      expect(mockPick).toHaveBeenCalledWith(
        expect.objectContaining({
          chooseAccount: true,
          loginHint: 'wife@example.com',
        })
      );
      expect(flow.currentStep.value).toBe('pick-member');
    });
  });

  describe('OAUTH_REDIRECT_FAILED', () => {
    it('fires when completeRedirectAuth throws during init', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
          'http://localhost:3000',
          ''
        )
      );
      mockGoogleAuth.completeRedirect = vi.fn(async () => {
        throw new Error('redirect oh no');
      });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('OAUTH_REDIRECT_FAILED');
      expect(flow.currentError.value?.context?.error).toContain('redirect oh no');
    });
  });

  // Stale-file protection R1: the OAuth proxy refuses THIS BUILD a token. Every join step that
  // asks for one must show the update, never a retry or a different account.
  describe('APP_TOO_OLD (the proxy refused this build)', () => {
    const REFUSAL =
      'Token exchange failed: HTTP 426 \u2014 app_update_required: This version of beanies.family is too old to save your family\u2019s data safely.';

    it('offers exactly the Update action and does not page', async () => {
      const { JOIN_ERRORS } = await import('../useJoinFlow');
      expect(JOIN_ERRORS.APP_TOO_OLD).toMatchObject({
        messageKey: 'join.error.appTooOld',
        recoveries: ['updateApp'],
        impact: 'degraded',
      });
    });

    it('a refused redirect code exchange is recorded as APP_TOO_OLD, at warning', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
          'http://localhost:3000',
          ''
        )
      );
      mockGoogleAuth.completeRedirect = vi.fn(async () => {
        throw new Error(REFUSAL);
      });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('APP_TOO_OLD');
      expect(mockReportError).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'warning',
          context: expect.objectContaining({ error_code: 'APP_TOO_OLD' }),
        })
      );
    });

    it('a Picker sign-in the proxy refused is APP_TOO_OLD, not PICKER_AUTH_FAILED', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
          'http://localhost:3000',
          ''
        )
      );
      mockPick.mockResolvedValueOnce({ kind: 'failed', reason: 'auth', message: REFUSAL });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();
      await flow.handleAuthTap();

      expect(flow.currentError.value?.code).toBe('APP_TOO_OLD');
    });

    it('a refused silent refresh stops before a sign-in the proxy would refuse too', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({
          familyId: 'fam',
          provider: 'google_drive',
          fileId: 'drive-1',
        }).replace('http://localhost:3000', '')
      );
      mockGoogleAuth.silent = vi.fn(async () => null);
      mockGoogleAuth.refusedAsTooOld = true;

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('APP_TOO_OLD');
      expect(flow.currentStep.value).not.toBe('awaiting-auth');
      expect(mockSyncStore.loadFromGoogleDrive).not.toHaveBeenCalled();
      expect(mockPick).not.toHaveBeenCalled();
    });

    it('an ordinary failure keeps its own code', async () => {
      const { buildInviteLink } = await import('@/services/crypto/inviteService');
      setUrl(
        buildInviteLink({ familyId: 'fam', provider: 'google_drive' }).replace(
          'http://localhost:3000',
          ''
        )
      );
      mockGoogleAuth.completeRedirect = vi.fn(async () => {
        throw new Error('Token exchange failed: HTTP 400 \u2014 invalid_grant');
      });

      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      await flow.init();

      expect(flow.currentError.value?.code).toBe('OAUTH_REDIRECT_FAILED');
    });
  });

  describe('buildDiagnosticReport', () => {
    it('returns valid JSON with device + step + error fields', async () => {
      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      const blob = await flow.buildDiagnosticReport();
      const parsed = JSON.parse(blob);
      expect(parsed.device.userAgent).toBeDefined();
      expect(parsed.step).toBe('lookup');
      expect(parsed.error).toBeNull();
      expect(parsed.timestamp).toBeDefined();
      // urlTokenHash is null when no invite token was parsed from the URL.
      expect(parsed.envelope.urlTokenHash).toBeNull();
    });
  });

  describe('clearError', () => {
    it('resets currentError to null', async () => {
      const { useJoinFlow } = await import('../useJoinFlow');
      const flow = useJoinFlow();
      flow.currentError.value = { code: 'FILE_READ_FAILED' };
      flow.clearError();
      expect(flow.currentError.value).toBeNull();
    });
  });
});

/**
 * Regression guard for the invite token surviving a full-page OAuth redirect.
 *
 * WHY THIS EXISTS. A privacy tidy-up added a `router.replace` in `parseUrl` that removed
 * `t=` from the address bar once the token was in memory. It looked harmless. It was not:
 * `usePickBeanpodFile` composes the OAuth returnPath as
 * `${window.location.pathname}${window.location.search}`, read from the LIVE address bar,
 * and that returnPath is the ONLY carrier of the token across a redirect — nothing stashes
 * it anywhere else.
 *
 * So on every redirect-auth platform (iPhone, iPad, installed PWA, native shell) the
 * joiner would have gone to Google, consented, come back with an empty token, had the
 * decrypt silently skipped, and landed on "contact a family admin" — indistinguishable
 * from the consent-loop bug that had just been fixed.
 *
 * Nothing in the suite could catch it, which is the actual lesson. These tests make the
 * URL contract explicit so the next person who wants to tidy it has to argue with a test
 * rather than with a comment.
 */
describe('the invite token must survive a full-page OAuth redirect', () => {
  it('parseUrl does NOT rewrite the URL to remove the token', async () => {
    mockRouterReplace.mockClear();
    mockRoute.fullPath = '/join?fam=fam-1&t=tok-abc&p=google_drive';
    mockRoute.path = '/join';
    mockRoute.query = { fam: 'fam-1', t: 'tok-abc', p: 'google_drive' };

    const { useJoinFlow } = await import('../useJoinFlow');
    const flow = useJoinFlow();
    flow.parseUrl();

    // The token is read into memory...
    expect(flow.inviteToken.value).toBe('tok-abc');
    // ...and MUST still be in the URL, because the OAuth returnPath is built from it.
    const strippedToken = mockRouterReplace.mock.calls.some(
      ([to]) => to?.query && 't' in to.query && to.query.t === undefined
    );
    expect(strippedToken).toBe(false);
  });

  it('a magic link keeps its token and member id in the URL too', async () => {
    mockRouterReplace.mockClear();
    mockRoute.fullPath = '/join?fam=fam-1&t=tok-xyz&ml=1&m=mem-7';
    mockRoute.path = '/join';
    mockRoute.query = { fam: 'fam-1', t: 'tok-xyz', ml: '1', m: 'mem-7' };

    const { useJoinFlow } = await import('../useJoinFlow');
    const flow = useJoinFlow();
    flow.parseUrl();

    expect(flow.inviteToken.value).toBe('tok-xyz');
    expect(flow.magicLinkMemberId.value).toBe('mem-7');
    const strippedToken = mockRouterReplace.mock.calls.some(
      ([to]) => to?.query && 't' in to.query && to.query.t === undefined
    );
    expect(strippedToken).toBe(false);
  });
});
