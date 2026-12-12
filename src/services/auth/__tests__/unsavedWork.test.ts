/**
 * C6: what a destructive delete would lose. The rule these pin: an answer that cannot be
 * had reads as AT RISK, never as clean, because a wrong "clean" costs someone their work.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({
  held: { holds: true, reason: 'drive_holds' } as { holds: boolean; reason: string },
  blocked: null as { blockCode: string } | null,
  photos: 0,
  photosThrow: false,
  marker: false,
}));

vi.mock('@/services/sync/syncService', () => ({
  isRemoteBlocked: vi.fn(() => h.blocked),
}));
// R2.11: the live family is measured by `driveHoldsDevice()`, which never throws (unknown keeps).
vi.mock('@/services/sync/staleFileRepair', () => ({
  driveHoldsDevice: vi.fn(async () => h.held),
}));
vi.mock('@/services/indexeddb/database', () => ({
  countQueuedPhotoUploads: vi.fn(async () => {
    if (h.photosThrow) throw new Error('idb');
    return h.photos;
  }),
  hasUnpushedAtSignOutMarker: vi.fn(() => h.marker),
}));
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));

import {
  combineUnsavedWork,
  hasUnsavedWork,
  measureFamilyAtRest,
  measureLiveFamily,
  NOTHING_UNSAVED,
  probeCauseFromOutcome,
} from '@/services/auth/unsavedWork';

beforeEach(() => {
  Object.assign(h, {
    held: { holds: true, reason: 'drive_holds' },
    blocked: null,
    photos: 0,
    photosThrow: false,
    marker: false,
  });
});

describe('measureLiveFamily', () => {
  it('a pushed document with no queued photos is clean', async () => {
    const r = await measureLiveFamily('fam-1');
    expect(r).toEqual(NOTHING_UNSAVED);
    expect(hasUnsavedWork(r)).toBe(false);
  });

  it('names each thing at risk: unpushed changes, queued photos, an unreadable file', async () => {
    h.held = { holds: false, reason: 'local_ahead' };
    h.photos = 3;
    h.blocked = { blockCode: 'payload' };
    const r = await measureLiveFamily('fam-1');
    expect(r).toEqual({
      unsavedFamilies: 1,
      photoUploads: 3,
      remoteBlocked: true,
      unknown: false,
      // A measurement never runs a save; the store that ran one stamps the cause.
      saveFailure: null,
      keepReason: 'local_ahead',
    });
    expect(hasUnsavedWork(r)).toBe(true);
  });

  it('a probe that fails reads as at risk, never as clean', async () => {
    h.held = { holds: false, reason: 'floor_unreadable' };
    expect(await measureLiveFamily('fam-1')).toMatchObject({
      unsavedFamilies: 1,
      keepReason: 'floor_unreadable',
    });
    h.held = { holds: true, reason: 'drive_holds' };
    h.photosThrow = true;
    expect((await measureLiveFamily('fam-1')).unknown).toBe(true);
  });

  it('3: Drive holding less than this device keeps the copy, with the reason (R2.11)', async () => {
    for (const reason of ['drive_behind', 'drive_changed', 'unreachable', 'not_recorded']) {
      h.held = { holds: false, reason };
      const r = await measureLiveFamily('fam-1');
      expect(hasUnsavedWork(r)).toBe(true);
      expect(r.keepReason).toBe(reason);
    }
  });
});

describe('measureFamilyAtRest (forget family on the picker)', () => {
  it('the marker a sign-out left when it KEPT the database is the answer', async () => {
    h.marker = true;
    expect(await measureFamilyAtRest('fam-2')).toMatchObject({ unsavedFamilies: 1 });
  });

  it('queued photos alone are at risk', async () => {
    h.photos = 1;
    expect(hasUnsavedWork(await measureFamilyAtRest('fam-2'))).toBe(true);
  });
});

it('combineUnsavedWork adds counts and ORs the flags', () => {
  expect(
    combineUnsavedWork(
      {
        unsavedFamilies: 1,
        photoUploads: 2,
        remoteBlocked: false,
        unknown: true,
        saveFailure: null,
      },
      {
        unsavedFamilies: 1,
        photoUploads: 1,
        remoteBlocked: true,
        unknown: false,
        saveFailure: null,
      }
    )
  ).toEqual({
    unsavedFamilies: 2,
    photoUploads: 3,
    remoteBlocked: true,
    unknown: true,
    saveFailure: null,
  });
});

it('combineUnsavedWork keeps the first save-failure cause', () => {
  const r = (saveFailure: 'auth' | 'timeout' | null) => ({
    unsavedFamilies: 0,
    photoUploads: 0,
    remoteBlocked: false,
    unknown: false,
    saveFailure,
  });
  expect(combineUnsavedWork(r('auth'), r('timeout')).saveFailure).toBe('auth');
  expect(combineUnsavedWork(r(null), r('timeout')).saveFailure).toBe('timeout');
  expect(combineUnsavedWork(r(null), r(null)).saveFailure).toBeNull();
});

it('probeCauseFromOutcome maps no-provider to no-home and passes the rest through', () => {
  expect(probeCauseFromOutcome('no-provider')).toBe('no-home');
  expect(probeCauseFromOutcome('auth')).toBe('auth');
  expect(probeCauseFromOutcome('transient')).toBe('transient');
  expect(probeCauseFromOutcome('error')).toBe('error');
  expect(probeCauseFromOutcome(null)).toBeNull();
});

it('a failed save with nothing dirty still reads clean (hasUnsavedWork ignores the cause)', () => {
  expect(hasUnsavedWork({ ...NOTHING_UNSAVED, saveFailure: 'auth' })).toBe(false);
});
