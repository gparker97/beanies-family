/**
 * Pod-access taxonomy tests.
 *
 * The load-bearing assertion in this file is the LAST one: no entry in
 * `POD_ACCESS_ERRORS` may offer a recovery that creates a `.beanpod`. That is the
 * binding product constraint from the 2026-08-10 incident, and a test is the only
 * thing that keeps it true once someone is deep in a future bug and a "just make
 * a new one" fallback looks tempting.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  POD_ACCESS_ERRORS,
  classifyDriveFailure,
  evaluatePodMetadata,
  isDriveStorageFull,
  isTokenExpiredError,
  type PodAccessErrorCode,
} from '../podAccess';
import { DriveApiError, DriveFileNotFoundError } from '@/services/google/driveService';
import { TokenExpiredError } from '@/services/google/googleAuth';
import { UnsupportedBeanpodVersionError, CorruptPayloadError } from '@/types/sync';

const ALL_CODES: PodAccessErrorCode[] = [
  'OFFLINE',
  'PERMISSION_DENIED',
  'CONSENT_EXPIRED',
  'FILE_NOT_FOUND',
  'VERIFY_UNAVAILABLE',
  'CANONICAL_MISMATCH',
  'NO_HOME',
  'FILE_NEWER_VERSION',
  'FILE_OLDER_VERSION',
  'APP_TOO_OLD',
];

function setOnline(value: boolean): void {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a Drive THROTTLE is not a permission problem', () => {
  // Google answers rate limiting with 403. Before the reason rode along on the
  // error, a throttle on a `.beanpod` read told a family at `critical` severity
  // that they lacked permission to their own family file, and offered them
  // `pickFamilyFile` — which can fork the pod.
  it.each(['rateLimitExceeded', 'userRateLimitExceeded', 'quotaExceeded', 'dailyLimitExceeded'])(
    '🔴 403 %s → VERIFY_UNAVAILABLE, not PERMISSION_DENIED',
    (reason) => {
      expect(classifyDriveFailure({ status: 403, reason })).toBe('VERIFY_UNAVAILABLE');
    }
  );

  it('🔴 a genuine 403 is STILL permission denied', () => {
    expect(classifyDriveFailure({ status: 403, reason: 'insufficientPermissions' })).toBe(
      'PERMISSION_DENIED'
    );
    expect(classifyDriveFailure({ status: 403 })).toBe('PERMISSION_DENIED');
  });
});

describe('a FULL Drive is not a permission problem either', () => {
  it('🔴 403 storageQuotaExceeded → VERIFY_UNAVAILABLE, not PERMISSION_DENIED', () => {
    // PERMISSION_DENIED offers `pickFamilyFile`, which can fork the pod and
    // cannot free a byte of space.
    expect(classifyDriveFailure({ status: 403, reason: 'storageQuotaExceeded' })).toBe(
      'VERIFY_UNAVAILABLE'
    );
    expect(
      classifyDriveFailure(new DriveApiError('storage full', 403, 'storageQuotaExceeded'))
    ).toBe('VERIFY_UNAVAILABLE');
  });

  it('isDriveStorageFull reads status AND reason, duck-typed', () => {
    expect(isDriveStorageFull({ status: 403, reason: 'storageQuotaExceeded' })).toBe(true);
    expect(isDriveStorageFull(new DriveApiError('full', 403, 'storageQuotaExceeded'))).toBe(true);
  });

  it.each([
    ['a throttle', { status: 403, reason: 'quotaExceeded' }],
    ['a refusal', { status: 403, reason: 'insufficientPermissions' }],
    ['a 403 with no reason', { status: 403 }],
    ['the reason on another status', { status: 400, reason: 'storageQuotaExceeded' }],
    ['a plain Error', new Error('storageQuotaExceeded')],
    ['null', null],
  ])('🔴 isDriveStorageFull is false for %s', (_label, e) => {
    expect(isDriveStorageFull(e)).toBe(false);
  });
});

describe('isTokenExpiredError', () => {
  it('reads the name or the message contract, never the class', () => {
    expect(isTokenExpiredError({ name: 'TokenExpiredError' })).toBe(true);
    expect(isTokenExpiredError(new Error('silent refresh failed: no grant'))).toBe(true);
    expect(isTokenExpiredError(new Error('something else'))).toBe(false);
    expect(isTokenExpiredError(undefined)).toBe(false);
  });
});

describe('classifyDriveFailure', () => {
  it('reports an HTTP STATUS over `navigator.onLine`, because a status proves we got through', () => {
    // ⚠️ THIS ASSERTION IS REVERSED FROM THE ONE IT REPLACES, and the old
    // premise was simply untrue. It read: "even a 404 is reported as offline —
    // the file may be perfectly fine and simply unreachable". But all three of
    // these errors are constructed in exactly one place, `driveRequest`, and
    // only AFTER `res.ok` came back false — i.e. Google answered. You cannot
    // receive a 404 while offline.
    //
    // It mattered most for 401. `navigator.onLine` is unreliable in Capacitor
    // and Android WebViews, so a browser wrongly reporting offline sent a real
    // consent expiry to OFFLINE, and every caller that branches on auth — the
    // Drive restore among them — fell through to a generic dead end instead of
    // offering the reconnect that fixes it.
    setOnline(false);
    expect(classifyDriveFailure(new DriveApiError('unauthorized', 401))).toBe('CONSENT_EXPIRED');
    expect(classifyDriveFailure(new DriveFileNotFoundError('forbidden', 403))).toBe(
      'PERMISSION_DENIED'
    );
    expect(classifyDriveFailure(new DriveFileNotFoundError('gone', 404))).toBe('FILE_NOT_FOUND');
  });

  it('STILL reports offline for a failure that carries no status', () => {
    // A 408 is thrown from the abort path, before any response — so it proves
    // nothing about connectivity and offline remains the better message. Same
    // for a bare network error.
    setOnline(false);
    expect(classifyDriveFailure(new DriveApiError('Request timed out', 408))).toBe('OFFLINE');
    expect(classifyDriveFailure(new Error('Failed to fetch'))).toBe('OFFLINE');
  });

  it('classifies a token expiry WITHOUT depending on the class surviving a mock', () => {
    // ⚠️ 29 test files replace `@/services/google/googleAuth` wholesale and
    // export no `TokenExpiredError`. An `instanceof` here evaluated
    // `instanceof undefined` and threw "Right-hand side of instanceof is not
    // callable" from a module those tests never touched. A duck-typed `name`
    // check cannot break that way — this plain object proves it.
    setOnline(true);
    expect(classifyDriveFailure({ name: 'TokenExpiredError' })).toBe('CONSENT_EXPIRED');
    expect(classifyDriveFailure({ name: 'SomethingElse' })).toBe('VERIFY_UNAVAILABLE');
    expect(classifyDriveFailure(null)).toBe('VERIFY_UNAVAILABLE');
    expect(classifyDriveFailure(undefined)).toBe('VERIFY_UNAVAILABLE');
  });

  it.each([
    ['403 → permission denied', new DriveFileNotFoundError('forbidden', 403), 'PERMISSION_DENIED'],
    ['404 → file not found', new DriveFileNotFoundError('missing', 404), 'FILE_NOT_FOUND'],
    ['401 → consent expired', new DriveApiError('unauthorized', 401), 'CONSENT_EXPIRED'],
    ['408 → verify unavailable', new DriveApiError('Request timed out', 408), 'VERIFY_UNAVAILABLE'],
    ['500 → verify unavailable', new DriveApiError('server error', 500), 'VERIFY_UNAVAILABLE'],
    ['unknown → verify unavailable', new Error('what'), 'VERIFY_UNAVAILABLE'],
  ] as const)('%s', (_label, error, expected) => {
    setOnline(true);
    expect(classifyDriveFailure(error)).toBe(expected);
  });

  it('discriminates 403 from 404 by status, not by class', () => {
    setOnline(true);
    // driveService throws DriveFileNotFoundError for BOTH — switching on
    // instanceof would collapse a sharing-revoked into a file-deleted and send
    // the user hunting for a file that is still exactly where it was.
    const forbidden = new DriveFileNotFoundError('forbidden', 403);
    const missing = new DriveFileNotFoundError('missing', 404);
    expect(forbidden).toBeInstanceOf(DriveFileNotFoundError);
    expect(missing).toBeInstanceOf(DriveFileNotFoundError);
    expect(classifyDriveFailure(forbidden)).not.toBe(classifyDriveFailure(missing));
  });

  it('classifies a token-expiry as consent expired', () => {
    setOnline(true);
    expect(classifyDriveFailure(new TokenExpiredError('silent refresh failed'))).toBe(
      'CONSENT_EXPIRED'
    );
  });
});

describe('evaluatePodMetadata', () => {
  it('accepts a file the member can edit but does NOT own', () => {
    // The whole point: ownership is never consulted. This is every non-owner
    // member's normal, healthy state.
    expect(evaluatePodMetadata({ capabilities: { canEdit: true }, trashed: false })).toBeNull();
  });

  it('reads canEdit from the NESTED capabilities object', () => {
    // `capabilities/canEdit` is nested in the Drive response. Reading a flat
    // `meta.canEdit` yields undefined on every healthy file — a silent, universal
    // false positive. This pins the shape.
    const flatShape = { canEdit: true, trashed: false } as unknown as {
      capabilities?: { canEdit?: boolean };
      trashed?: boolean;
    };
    expect(evaluatePodMetadata(flatShape)).toBe('VERIFY_UNAVAILABLE');
  });

  it('reports a revoked file as permission denied', () => {
    expect(evaluatePodMetadata({ capabilities: { canEdit: false }, trashed: false })).toBe(
      'PERMISSION_DENIED'
    );
  });

  it('reports a trashed file as not found, even when still editable', () => {
    expect(evaluatePodMetadata({ capabilities: { canEdit: true }, trashed: true })).toBe(
      'FILE_NOT_FOUND'
    );
  });

  it('reports unreadable metadata as unavailable, not denied', () => {
    // No arm of the verification mutates anything, so failing closed buys no
    // safety here and would only manufacture false criticals for a parse problem.
    expect(evaluatePodMetadata(null)).toBe('VERIFY_UNAVAILABLE');
    expect(evaluatePodMetadata({})).toBe('VERIFY_UNAVAILABLE');
  });
});

describe('POD_ACCESS_ERRORS registry', () => {
  it('lists EVERY code in ALL_CODES, so the loops below cannot skip one', () => {
    // ⚠️ A loop over a hand-written list is not an exhaustiveness test. A code
    // added to the registry but not to this array was checked by nothing.
    expect([...ALL_CODES].sort()).toEqual(Object.keys(POD_ACCESS_ERRORS).sort());
  });

  it('has an entry, a banner tint and an impact for every code', () => {
    for (const code of ALL_CODES) {
      expect(POD_ACCESS_ERRORS[code], code).toBeDefined();
      expect(POD_ACCESS_ERRORS[code].severity, code).toMatch(/^(warning|critical)$/);
      expect(POD_ACCESS_ERRORS[code].impact, code).toMatch(
        /^(data-at-risk|journey-blocked|security|degraded)$/
      );
    }
  });

  it('pages only for data divergence (the 2026-10-15 paging policy)', () => {
    // A member writing to a non-canonical pod is live data divergence; every other code is
    // shown to the person with a recovery and does not page.
    const paging = ALL_CODES.filter((c) => POD_ACCESS_ERRORS[c].impact !== 'degraded');
    expect(paging).toEqual(['CANONICAL_MISMATCH']);
    // The banner tint is unchanged: NO_HOME still renders red.
    expect(POD_ACCESS_ERRORS.NO_HOME.severity).toBe('critical');
  });

  it('NEVER offers a recovery that creates a new file', () => {
    // The binding constraint. Every recovery must restore access to the ORIGINAL
    // file; creating a second copy is what caused the incident this module exists
    // to prevent. If this fails, do not relax the assertion — remove the recovery.
    // `pickFamilyFileOtherAccount` added 2026-09-17. It is the SAME `rebindPodFile` call as
    // `pickFamilyFile`, reached through Google's account chooser, for the family whose pod
    // broke because the browser holds the wrong Google session. It cannot create a file:
    // `useDriveFileReselect` only ever rebinds to a fileId the user picked.
    const ALLOWED = new Set([
      'retry',
      'reconnectAccount',
      'pickFamilyFile',
      'pickFamilyFileOtherAccount',
      'switchToCanonical',
      // Updates the app; never touches the family file.
      'updateApp',
    ]);
    for (const code of ALL_CODES) {
      for (const action of POD_ACCESS_ERRORS[code].recoveries) {
        expect(ALLOWED.has(action), `${code} → ${action}`).toBe(true);
        expect(String(action).toLowerCase()).not.toMatch(/creat|new|duplicat|copy/);
      }
    }
  });
});

describe('classifyDriveFailure and a file from a newer beanies', () => {
  it('returns FILE_NEWER_VERSION for the typed error even while offline (the ordering pin)', () => {
    // A typed, definite classification must outrank ambient network state.
    setOnline(false);
    expect(classifyDriveFailure(new UnsupportedBeanpodVersionError('6.0'))).toBe(
      'FILE_NEWER_VERSION'
    );
  });
  it('does not page for it, and offers the update button', () => {
    expect(POD_ACCESS_ERRORS.FILE_NEWER_VERSION.impact).toBe('degraded');
    expect(POD_ACCESS_ERRORS.FILE_NEWER_VERSION.recoveries).toEqual(['updateApp']);
  });
  it('still reads a plain offline failure as OFFLINE', () => {
    setOnline(false);
    expect(classifyDriveFailure(new Error('fetch failed'))).toBe('OFFLINE');
  });
});

describe('classifyDriveFailure — the version arms', () => {
  it('still names a NEWER file, above the offline check', () => {
    expect(classifyDriveFailure(new UnsupportedBeanpodVersionError('9.0'))).toBe(
      'FILE_NEWER_VERSION'
    );
  });

  /**
   * ⚠️ IT USED TO BE A RETRYABLE WARNING. `needsAppUpdate` is false for a file
   * from the past, so it fell past the version arm, past the network and auth
   * arms, and landed on `VERIFY_UNAVAILABLE` — endless retry on a file no retry
   * can open. It now has its own code, with no recovery button, because no
   * button in the app can fix it.
   */
  it('names an OLDER file rather than offering an endless retry', () => {
    expect(classifyDriveFailure(new UnsupportedBeanpodVersionError('3.0'))).toBe(
      'FILE_OLDER_VERSION'
    );
  });

  it('does NOT claim a version problem for a corrupt or too-large file', () => {
    // Those are answered by the arms below, not by the version table.
    expect(classifyDriveFailure(new CorruptPayloadError('bad', 'materialize', null))).toBe(
      'VERIFY_UNAVAILABLE'
    );
  });
});

// Stale-file protection, plan 2026-12-11 R1.4: the OAuth proxy refused THIS BUILD a token.
describe('classifyDriveFailure and a build the OAuth proxy refuses (APP_TOO_OLD)', () => {
  // What `googleAuth.getValidTokenSilent` throws after a refusal: a TokenExpiredError that keeps
  // the class's "silent refresh failed" contract and carries the proxy's code.
  const getterError = () =>
    new TokenExpiredError(
      'Google token refused by the OAuth proxy (app_update_required: this app version is too old to save); silent refresh failed'
    );

  it('names it APP_TOO_OLD, not CONSENT_EXPIRED (a reconnect would be refused the same way)', () => {
    expect(isTokenExpiredError(getterError())).toBe(true);
    expect(classifyDriveFailure(getterError())).toBe('APP_TOO_OLD');
  });

  it('outranks navigator.onLine: the proxy answered, so the device is online', () => {
    setOnline(false);
    expect(classifyDriveFailure(getterError())).toBe('APP_TOO_OLD');
  });

  it("reads the proxy's raw refusal messages too", () => {
    expect(
      classifyDriveFailure(new Error('Token refresh failed: HTTP 426 — app_update_required: x'))
    ).toBe('APP_TOO_OLD');
    expect(classifyDriveFailure(new Error('Token exchange failed: app_update_required: x'))).toBe(
      'APP_TOO_OLD'
    );
  });

  it('offers only the update action, never a reconnect, and does not page', () => {
    expect(POD_ACCESS_ERRORS.APP_TOO_OLD.recoveries).toEqual(['updateApp']);
    expect(POD_ACCESS_ERRORS.APP_TOO_OLD.severity).toBe('warning');
    expect(POD_ACCESS_ERRORS.APP_TOO_OLD.impact).toBe('degraded');
    expect(POD_ACCESS_ERRORS.APP_TOO_OLD.messageKey).toBe('podAccess.error.appTooOld');
  });

  it('leaves an ordinary token lapse on CONSENT_EXPIRED', () => {
    expect(classifyDriveFailure(new TokenExpiredError())).toBe('CONSENT_EXPIRED');
  });
});
