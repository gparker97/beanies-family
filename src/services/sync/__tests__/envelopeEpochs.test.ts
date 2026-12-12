/**
 * Stale-file protection R5: revocation epochs, the expiry drop, the builders that pick a
 * tombstone form by the kind of slot, and the document mirror's flow back into an envelope.
 * Pure-function table tests (plan Structure rule 2): every clock is passed in, nothing is mocked.
 *
 * Backward compatibility is the crux, so the old build is not imagined: `preEpochEnvelopeMerge.ts`
 * is a frozen copy of the merge as builds before R5 run it.
 */
import { describe, it, expect } from 'vitest';
import type { BeanpodFileV4, EnvelopeTombstone, WrappedMemberKey } from '@/types/syncFileV4';
import {
  applyRevokedKeys,
  ENVELOPE_KEY_DICTS,
  epochRevocationKey,
  EXPIRY_DROP_ALLOWANCE_MS,
  isEntryRevoked,
  isInviteExpired,
  credentialsRevokedByDocument,
  type OpeningCredential,
  mergeEnvelopes,
  parseDocumentRevocations,
  parseEpochKey,
  revocationKey,
  revocationTombstonesForCredential,
  revocationTombstonesForMember,
  slotTombstoneEntryKey,
  stampPastEpochs,
  type EnvelopeKeyDictField,
} from '../envelopeMerge';
import { isInviteExpired as inviteServiceIsInviteExpired } from '@/services/crypto/inviteService';
import { preEpochApplyRevokedKeys, preEpochMergeEnvelopes } from './preEpochEnvelopeMerge';

const T0 = Date.parse('2026-10-01T00:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();
/** "Now" for every filter below: well after T0, so the fixtures read as a real timeline. */
const NOW_MS = T0 + 30 * 24 * HOUR;
const FUTURE = iso(NOW_MS + 7 * 24 * HOUR);

function env(overrides: Partial<BeanpodFileV4> = {}): BeanpodFileV4 {
  return {
    version: '4.0',
    familyId: 'fam',
    familyName: 'Fam',
    keyId: 'k1',
    wrappedKeys: {},
    passkeyWrappedKeys: {},
    inviteKeys: {},
    encryptedPayload: 'x',
    ...overrides,
  };
}

/** One entry of `field` for `memberId`, shaped the way that dict holds it. */
function entryFor(
  field: EnvelopeKeyDictField,
  memberId: string,
  wrapped: string,
  createdAt?: string
): [string, Record<string, unknown>] {
  const stamp = createdAt === undefined ? {} : { createdAt };
  switch (field) {
    case 'wrappedKeys':
      return [memberId, { salt: 's', wrapped, ...stamp }];
    case 'passkeyWrappedKeys':
      return [`cred-${wrapped}`, { wrapped, hkdfSalt: 'h', memberId, ...stamp }];
    case 'memberLinkKeys':
      return [
        memberId,
        { salt: 's', wrapped, tokenHash: 't', keyId: 'k1', expiresAt: FUTURE, ...stamp },
      ];
    case 'deviceApprovalKeys':
      return [
        memberId,
        {
          salt: 's',
          wrapped,
          approverPublicKey: 'p',
          publicKeyHash: 'h',
          expiresAt: FUTURE,
          ...stamp,
        },
      ];
    default:
      throw new Error(`not a member-attributed dict: ${field}`);
  }
}

/** `env` with one dict set by its (union-typed) name. */
function withDict(
  field: EnvelopeKeyDictField,
  dict: Record<string, unknown>,
  overrides: Partial<BeanpodFileV4> = {}
): BeanpodFileV4 {
  return { ...env(overrides), [field]: dict } as unknown as BeanpodFileV4;
}

const ATTRIBUTING = (Object.keys(ENVELOPE_KEY_DICTS) as EnvelopeKeyDictField[]).filter(
  (f) => ENVELOPE_KEY_DICTS[f].attributedBy !== null
);

// ── The key form ────────────────────────────────────────────────────────────────────────────

describe('epoch keys', () => {
  it('round-trip for the member scope and every attributing dict', () => {
    for (const scope of ['member', ...ATTRIBUTING] as const) {
      expect(parseEpochKey(epochRevocationKey(scope, 'm1', T0))).toEqual({
        scope,
        memberId: 'm1',
        atMs: T0,
      });
    }
  });

  it('are colon-safe: the time is epoch milliseconds, never an ISO string', () => {
    expect(epochRevocationKey('member', 'm1', T0).split(':')).toHaveLength(4);
  });

  it('a malformed key, a single-use dict or a scope this build does not know is inert', () => {
    for (const key of [
      `epoch:member:m1`,
      `epoch:member:m1:${T0}:extra`,
      `epoch:member::${T0}`,
      `epoch:member:m1:${iso(T0)}`,
      `epoch:inviteKeys:m1:${T0}`,
      `epoch:recoveryKeys:m1:${T0}`,
      `epoch:someFutureDict:m1:${T0}`,
      `epoch:constructor:m1:${T0}`,
      revocationKey('wrappedKeys', 'm1'),
    ]) {
      expect(parseEpochKey(key), key).toBeNull();
    }
    const unknown = env({
      wrappedKeys: { m1: { salt: 's', wrapped: 'w' } },
      revokedKeys: { [`epoch:someFutureDict:m1:${NOW_MS}`]: { revokedAt: iso(NOW_MS) } },
    });
    expect(applyRevokedKeys(unknown, NOW_MS).envelope.wrappedKeys.m1).toBeDefined();
  });
});

// ── The epoch filter, every attributing dict ─────────────────────────────────────────────────

describe('a member epoch (unclaim) drops only that member, only what predates it', () => {
  const EPOCH = T0 + 10 * 24 * HOUR;
  const before = iso(EPOCH - HOUR);
  const after = iso(EPOCH + HOUR);

  it.each(ATTRIBUTING)('%s: older and unstamped entries of A drop; B and newer A stay', (field) => {
    const revokedKeys = {
      [epochRevocationKey('member', 'A', EPOCH)]: { revokedAt: iso(EPOCH) },
    };
    for (const aStamp of [before, undefined]) {
      for (const bStamp of [before, undefined]) {
        const base = withDict(
          field,
          Object.fromEntries([
            entryFor(field, 'A', 'a', aStamp),
            entryFor(field, 'B', 'b', bStamp),
          ]),
          { revokedKeys }
        );
        const { envelope, epochDropped, filtered } = applyRevokedKeys(base, NOW_MS);
        const left = Object.values(envelope[field] as Record<string, { wrapped: string }>);
        expect(left.map((v) => v.wrapped)).toEqual(['b']);
        expect(epochDropped).toBe(1);
        expect(filtered).toBe(0);
      }
    }
    const newer = withDict(field, Object.fromEntries([entryFor(field, 'A', 'a', after)]), {
      revokedKeys,
    });
    expect(applyRevokedKeys(newer, NOW_MS).envelope).toBe(newer);
  });

  it('an epoch for member A never drops member B, with or without createdAt (no lockout)', () => {
    const base = env({
      wrappedKeys: {
        B: { salt: 's', wrapped: 'b-legacy' },
        C: { salt: 's', wrapped: 'c-old', createdAt: iso(T0) },
      },
      passkeyWrappedKeys: {
        credB: { wrapped: 'pk-b', hkdfSalt: 'h', memberId: 'B' },
        credLegacy: { wrapped: 'pk-legacy', hkdfSalt: 'h' },
      },
      revokedKeys: { [epochRevocationKey('member', 'A', NOW_MS)]: { revokedAt: iso(NOW_MS) } },
    });
    const { envelope, epochDropped } = applyRevokedKeys(base, NOW_MS);
    expect(envelope).toBe(base);
    expect(epochDropped).toBe(0);
  });

  it('the LATEST epoch naming a member decides', () => {
    const base = env({
      wrappedKeys: { A: { salt: 's', wrapped: 'between', createdAt: iso(T0 + 2 * HOUR) } },
      revokedKeys: {
        [epochRevocationKey('member', 'A', T0 + HOUR)]: { revokedAt: iso(T0 + HOUR) },
        [epochRevocationKey('member', 'A', T0 + 3 * HOUR)]: { revokedAt: iso(T0 + 3 * HOUR) },
      },
    });
    expect(applyRevokedKeys(base, NOW_MS).envelope.wrappedKeys.A).toBeUndefined();
  });

  it('a slot epoch drops that one slot of the member, nothing else of theirs', () => {
    const base = withDict(
      'memberLinkKeys',
      Object.fromEntries([entryFor('memberLinkKeys', 'A', 'link-a', iso(T0))]),
      {
        wrappedKeys: { A: { salt: 's', wrapped: 'pw-a' } },
        revokedKeys: {
          [epochRevocationKey('memberLinkKeys', 'A', T0 + HOUR)]: { revokedAt: iso(T0 + HOUR) },
        },
      }
    );
    const { envelope } = applyRevokedKeys(base, NOW_MS);
    expect(envelope.memberLinkKeys?.A).toBeUndefined();
    expect(envelope.wrappedKeys.A?.wrapped).toBe('pw-a');
  });

  it('never drops a keyless entry (the old-client magic-link overwrite)', () => {
    const base = env({
      memberLinkKeys: {
        A: {
          salt: '',
          wrapped: '',
          tokenHash: '',
          keyId: 'k1',
          createdAt: iso(T0),
          expiresAt: iso(0),
        },
      },
      revokedKeys: { [epochRevocationKey('member', 'A', NOW_MS)]: { revokedAt: iso(NOW_MS) } },
    });
    expect(applyRevokedKeys(base, NOW_MS).envelope.memberLinkKeys?.A).toBeDefined();
  });
});

// ── The builders pick the form by the kind of slot ───────────────────────────────────────────

describe('revocation builders (R5.22): the slot kind decides the form', () => {
  const now = iso(NOW_MS);

  it.each(['passkeyWrappedKeys', 'inviteKeys', 'recoveryKeys'] as const)(
    '%s is single-use: the slot-wide tombstone, nothing else',
    (field) => {
      const { tombstones, epochClamped } = revocationTombstonesForCredential(
        env(),
        field,
        'slot1',
        { now, revokedBy: 'owner' }
      );
      expect(tombstones).toEqual({
        [revocationKey(field, 'slot1')]: { revokedAt: now, revokedBy: 'owner' },
      });
      expect(epochClamped).toBe(false);
    }
  );

  it.each(['wrappedKeys', 'memberLinkKeys', 'deviceApprovalKeys'] as const)(
    '%s is reused: a slot epoch (plus the pre-epoch pinned form), and a later mint survives',
    (field) => {
      const [key, held] = entryFor(field, 'A', 'held', iso(T0));
      const base = withDict(field, { [key]: held });
      const { tombstones } = revocationTombstonesForCredential(base, field, 'A', { now });
      expect(Object.keys(tombstones).sort()).toEqual(
        [epochRevocationKey(field, 'A', NOW_MS), revocationKey(field, 'A', 'held')].sort()
      );
      const revoked = applyRevokedKeys({ ...base, revokedKeys: tombstones }, NOW_MS).envelope;
      expect((revoked[field] as Record<string, unknown> | undefined)?.A).toBeUndefined();

      // The member's next mint in the same slot, written through the chokepoint's stamp.
      const [, fresh] = entryFor(field, 'A', 'fresh');
      const { value } = stampPastEpochs(
        revoked,
        field,
        'A',
        fresh as { wrapped: string },
        NOW_MS + HOUR
      );
      const reminted = { ...revoked, [field]: { A: value } } as unknown as BeanpodFileV4;
      // A stale peer still holding the old wrap of the slot merges in: the new one wins.
      const stale = base;
      for (const merged of [
        mergeEnvelopes(stale, reminted, { nowMs: NOW_MS }).envelope,
        mergeEnvelopes(reminted, stale, { nowMs: NOW_MS }).envelope,
      ]) {
        expect((merged[field] as Record<string, { wrapped: string }>).A?.wrapped).toBe('fresh');
      }
    }
  );

  it('a removed passkey cannot come back from a stale copy of the slot, either direction', () => {
    const held = env({
      passkeyWrappedKeys: { cred1: { wrapped: 'pk', hkdfSalt: 'h', memberId: 'A' } },
    });
    const { tombstones } = revocationTombstonesForCredential(held, 'passkeyWrappedKeys', 'cred1', {
      now,
    });
    const removed = applyRevokedKeys({ ...held, revokedKeys: tombstones }, NOW_MS).envelope;
    for (const merged of [
      mergeEnvelopes(held, removed, { nowMs: NOW_MS }),
      mergeEnvelopes(removed, held, { nowMs: NOW_MS }),
    ]) {
      expect(merged.envelope.passkeyWrappedKeys.cred1).toBeUndefined();
    }
  });

  it('the epoch is stamped past an entry minted on a clock ahead of the revoker', () => {
    const ahead = NOW_MS + HOUR;
    const base = env({ wrappedKeys: { A: { salt: 's', wrapped: 'w', createdAt: iso(ahead) } } });
    const { tombstones, epochClamped } = revocationTombstonesForMember(base, 'A', {
      mode: 'unclaim',
      now,
    });
    expect(epochClamped).toBe(true);
    expect(tombstones).toHaveProperty(epochRevocationKey('member', 'A', ahead + 1));
    expect(
      applyRevokedKeys({ ...base, revokedKeys: tombstones }, NOW_MS).envelope.wrappedKeys.A
    ).toBeUndefined();
  });

  it('unclaim writes the member epoch and, until the cutoff, the pre-epoch pinned forms', () => {
    const base = env({
      wrappedKeys: { A: { salt: 's', wrapped: 'pw-a' } },
      passkeyWrappedKeys: { credA: { wrapped: 'pk-a', hkdfSalt: 'h', memberId: 'A' } },
    });
    const { tombstones } = revocationTombstonesForMember(base, 'A', { mode: 'unclaim', now });
    expect(Object.keys(tombstones).sort()).toEqual(
      [
        epochRevocationKey('member', 'A', NOW_MS),
        revocationKey('wrappedKeys', 'A', 'pw-a'),
        revocationKey('passkeyWrappedKeys', 'credA', 'pk-a'),
      ].sort()
    );
  });

  it('removal keeps the member tombstone and writes no epoch', () => {
    const { tombstones } = revocationTombstonesForMember(env(), 'A', { mode: 'remove', now });
    expect(Object.keys(tombstones).some((k) => k.startsWith('epoch:'))).toBe(false);
    expect(tombstones).toHaveProperty('member:A');
  });

  it('no builder ever writes a whole-field epoch', () => {
    const base = env({ wrappedKeys: { A: { salt: 's', wrapped: 'w' } } });
    const all = {
      ...revocationTombstonesForMember(base, 'A', { mode: 'unclaim', now }).tombstones,
      ...revocationTombstonesForCredential(base, 'memberLinkKeys', 'A', { now }).tombstones,
    };
    for (const key of Object.keys(all).filter((k) => k.startsWith('epoch:'))) {
      expect(parseEpochKey(key)?.memberId).toBe('A');
    }
  });
});

// ── The expiry drop ──────────────────────────────────────────────────────────────────────────

describe('expiry drop (R5.22): an entry past its own expiresAt by more than a day', () => {
  const at = (ms: number) => ({ salt: 's', wrapped: 'w', expiresAt: iso(ms) });

  it('keeps an entry inside the 24 hour allowance and drops one past it, with no tombstone', () => {
    const base = env({
      inviteKeys: {
        justExpired: at(NOW_MS - EXPIRY_DROP_ALLOWANCE_MS + HOUR),
        longExpired: at(NOW_MS - EXPIRY_DROP_ALLOWANCE_MS - HOUR),
        live: at(NOW_MS + HOUR),
        unparseable: { salt: 's', wrapped: 'w', expiresAt: 'not-a-date' },
      },
    });
    const { envelope, expiredDropped, filtered, epochDropped } = applyRevokedKeys(base, NOW_MS);
    expect(Object.keys(envelope.inviteKeys).sort()).toEqual(['justExpired', 'live', 'unparseable']);
    expect(expiredDropped).toBe(1);
    expect(filtered + epochDropped).toBe(0);
    expect(envelope.revokedKeys).toBeUndefined();
  });

  it('applies to magic links and device approvals too, never to a wrap without expiresAt', () => {
    const old = iso(NOW_MS - 3 * EXPIRY_DROP_ALLOWANCE_MS);
    const expired = (field: EnvelopeKeyDictField) => {
      const [key, value] = entryFor(field, 'A', 'x', iso(T0));
      return { [key]: { ...value, expiresAt: old } };
    };
    const base = withDict('deviceApprovalKeys', expired('deviceApprovalKeys'), {
      wrappedKeys: { A: { salt: 's', wrapped: 'pw' } },
      memberLinkKeys: expired('memberLinkKeys') as BeanpodFileV4['memberLinkKeys'],
    });
    const { envelope, expiredDropped } = applyRevokedKeys(base, NOW_MS);
    expect(envelope.memberLinkKeys).toEqual({});
    expect(envelope.deviceApprovalKeys).toEqual({});
    expect(envelope.wrappedKeys.A).toBeDefined();
    expect(expiredDropped).toBe(2);
  });

  it('uses the one expiry rule the redeem paths use (re-exported, not copied)', () => {
    expect(inviteServiceIsInviteExpired).toBe(isInviteExpired);
  });
});

// ── The publish signal and the save loop ─────────────────────────────────────────────────────

describe('epoch and expiry drops never ask for a save (R5.22)', () => {
  const EPOCH = T0 + HOUR;
  const epoch = { [epochRevocationKey('member', 'A', EPOCH)]: { revokedAt: iso(EPOCH) } };
  const expiredInvite = { salt: 's', wrapped: 'inv', expiresAt: iso(T0) };

  it('a file still carrying an epoch- or expiry-dropped entry: dropped, counted, no publish', () => {
    const current = env({ wrappedKeys: { B: { salt: 's', wrapped: 'b' } }, revokedKeys: epoch });
    const file = env({
      wrappedKeys: { A: { salt: 's', wrapped: 'a-old' }, B: { salt: 's', wrapped: 'b' } },
      inviteKeys: { inv: expiredInvite },
      revokedKeys: epoch,
    });
    const result = mergeEnvelopes(file, current, { nowMs: NOW_MS });
    expect(result.envelope.wrappedKeys.A).toBeUndefined();
    expect(result.envelope.inviteKeys.inv).toBeUndefined();
    expect(result).toMatchObject({
      needsPublish: false,
      filtered: 0,
      epochDropped: 1,
      expiredDropped: 1,
    });
  });

  it('this side holding the dropped entry does not read as "this side holds more" either', () => {
    const file = env({ wrappedKeys: { B: { salt: 's', wrapped: 'b' } }, revokedKeys: epoch });
    const stale = env({
      wrappedKeys: { A: { salt: 's', wrapped: 'a-old' }, B: { salt: 's', wrapped: 'b' } },
      inviteKeys: { inv: expiredInvite },
      revokedKeys: epoch,
    });
    expect(mergeEnvelopes(file, stale, { nowMs: NOW_MS }).needsPublish).toBe(false);
  });

  it('a current device and a pre-epoch device sharing one file settle: no save loop', () => {
    // The pre-epoch device still holds an expired invite and an epoch-dropped wrap of A; the
    // current device has neither. Each poll: merge the file in, save only when asked to.
    let file = env({ wrappedKeys: { B: { salt: 's', wrapped: 'b' } }, revokedKeys: epoch });
    let current = file;
    let old = env({
      wrappedKeys: { A: { salt: 's', wrapped: 'a-old' }, B: { salt: 's', wrapped: 'b' } },
      inviteKeys: { inv: expiredInvite },
    });
    const saves: string[] = [];
    for (let round = 0; round < 5; round++) {
      const o = preEpochMergeEnvelopes(file, old);
      old = o.envelope;
      if (o.needsPublish) {
        file = old;
        saves.push(`old@${round}`);
      }
      const c = mergeEnvelopes(file, current, { nowMs: NOW_MS });
      current = c.envelope;
      if (c.needsPublish) {
        file = current;
        saves.push(`current@${round}`);
      }
      // What the current device adopts and writes never carries either entry.
      expect(current.wrappedKeys.A).toBeUndefined();
      expect(current.inviteKeys.inv).toBeUndefined();
    }
    // The old build re-adds its copy once (it always has); nothing answers it, and it settles.
    expect(saves).toEqual(['old@0']);
    // The old build kept the epoch it cannot read, so the tombstone never leaves the file.
    expect(file.revokedKeys).toEqual(epoch);
  });
});

// ── Builds older than epochs ─────────────────────────────────────────────────────────────────

describe('a build without epochs reading a file that has them', () => {
  const withEpochs = () =>
    env({
      wrappedKeys: { A: { salt: 's', wrapped: 'a' }, B: { salt: 's', wrapped: 'b' } },
      revokedKeys: {
        [epochRevocationKey('member', 'A', NOW_MS)]: { revokedAt: iso(NOW_MS) },
        [epochRevocationKey('memberLinkKeys', 'B', NOW_MS)]: { revokedAt: iso(NOW_MS) },
      },
    });

  it('treats the epoch keys as inert: nothing is dropped, nobody is locked out', () => {
    expect(preEpochApplyRevokedKeys(withEpochs())).toEqual({ envelope: withEpochs(), filtered: 0 });
  });

  it('its other readers of the tombstone set (recovery-kit listing, kit log) skip them too', () => {
    // `slotTombstoneEntryKey` is unchanged by R5; an epoch key has four parts, never two.
    for (const key of Object.keys(withEpochs().revokedKeys ?? {})) {
      for (const field of Object.keys(ENVELOPE_KEY_DICTS) as EnvelopeKeyDictField[]) {
        expect(slotTombstoneEntryKey(field, key)).toBeNull();
      }
    }
  });

  it('unions them like any tombstone, so they survive its saves for current devices', () => {
    const merged = preEpochMergeEnvelopes(env(), withEpochs()).envelope;
    expect(Object.keys(merged.revokedKeys ?? {}).sort()).toEqual(
      Object.keys(withEpochs().revokedKeys ?? {}).sort()
    );
  });
});

// ── The document mirror (R5.23) ──────────────────────────────────────────────────────────────

describe('the document revocation mirror', () => {
  const EPOCH = T0 + HOUR;
  const mirror: Record<string, EnvelopeTombstone> = {
    [epochRevocationKey('member', 'A', EPOCH)]: { revokedAt: iso(EPOCH) },
    [revocationKey('passkeyWrappedKeys', 'credA')]: { revokedAt: iso(EPOCH) },
  };
  /** A stale envelope that lost both tombstones and still carries what they revoked. */
  const stale = () =>
    env({
      wrappedKeys: { A: { salt: 's', wrapped: 'a-old' }, B: { salt: 's', wrapped: 'b' } },
      passkeyWrappedKeys: { credA: { wrapped: 'pk', hkdfSalt: 'h', memberId: 'A' } },
    });

  it('a tombstone lost from the envelope comes back from the document, and asks for the save that restores it', () => {
    for (const local of [null, stale()]) {
      const result = mergeEnvelopes(stale(), local, { documentRevocations: mirror, nowMs: NOW_MS });
      expect(result.envelope.wrappedKeys.A).toBeUndefined();
      expect(result.envelope.passkeyWrappedKeys.credA).toBeUndefined();
      expect(result.envelope.wrappedKeys.B?.wrapped).toBe('b');
      expect(Object.keys(result.envelope.revokedKeys ?? {}).sort()).toEqual(
        Object.keys(mirror).sort()
      );
      expect(result.needsPublish).toBe(true);
    }
  });

  it('nothing to union means the merge is exactly as before', () => {
    const a = mergeEnvelopes(stale(), null, { nowMs: NOW_MS });
    const b = mergeEnvelopes(stale(), null, { documentRevocations: {}, nowMs: NOW_MS });
    expect(b).toEqual(a);
  });

  const pw = (id: string): OpeningCredential => ({ kind: 'wrap', field: 'wrappedKeys', key: id });

  it('sign-in refusal: names only the credentials the document revokes', () => {
    expect(credentialsRevokedByDocument(stale(), [pw('A'), pw('B')], mirror)).toEqual([pw('A')]);
    expect(credentialsRevokedByDocument(stale(), [pw('B')], mirror)).toEqual([]);
    expect(credentialsRevokedByDocument(stale(), [pw('A')], undefined)).toEqual([]);
    // Any dict: a tombstone names the entry, whatever kind of credential it is.
    const pk: OpeningCredential = { kind: 'wrap', field: 'passkeyWrappedKeys', key: 'credA' };
    expect(credentialsRevokedByDocument(stale(), [pk], mirror)).toEqual([pk]);
    // A key this device holds is never named, even with a mirror revoking its member.
    expect(credentialsRevokedByDocument(stale(), [{ kind: 'device' }], mirror)).toEqual([]);
    // A re-claim stamped after the epoch is not refused.
    const { value } = stampPastEpochs(
      { ...stale(), revokedKeys: mirror },
      'wrappedKeys',
      'A',
      { salt: 's', wrapped: 'a-new' },
      NOW_MS
    );
    const reclaimed = env({ wrappedKeys: { A: value } });
    expect(credentialsRevokedByDocument(reclaimed, [pw('A')], mirror)).toEqual([]);
    // Expiry is not revocation.
    expect(
      isEntryRevoked(
        env({ inviteKeys: { i: { salt: 's', wrapped: 'w', expiresAt: iso(0) } } }),
        'inviteKeys',
        'i'
      )
    ).toBe(false);
  });

  it('parseDocumentRevocations keeps only tombstones and counts the rest', () => {
    expect(parseDocumentRevocations(undefined)).toEqual({
      revocations: {},
      present: false,
      unreadable: 0,
    });
    expect(parseDocumentRevocations([])).toEqual({ revocations: {}, present: true, unreadable: 1 });
    expect(
      parseDocumentRevocations({
        ok: { revokedAt: 'x', wrapped: 'w', revokedBy: 'm', extra: 1 },
        noTime: { wrapped: 'w' },
        badWrapped: { revokedAt: 'x', wrapped: 7 },
        notAnObject: 'x',
      })
    ).toEqual({
      revocations: { ok: { revokedAt: 'x', wrapped: 'w', revokedBy: 'm' } },
      present: true,
      unreadable: 3,
    });
  });
});

// ── The write-time stamp (R5.21) ─────────────────────────────────────────────────────────────

describe('stampPastEpochs', () => {
  const epoch = (ms: number) => ({
    [epochRevocationKey('member', 'A', ms)]: { revokedAt: iso(ms) },
  });

  it('stamps an unstamped wrap with now when no epoch names it', () => {
    expect(stampPastEpochs(env(), 'wrappedKeys', 'A', { salt: 's', wrapped: 'w' }, NOW_MS)).toEqual(
      {
        value: { salt: 's', wrapped: 'w', createdAt: iso(NOW_MS) },
        clamped: false,
      }
    );
  });

  it('clamps past an epoch the clock has not reached, and says so', () => {
    const base = env({ revokedKeys: epoch(NOW_MS + HOUR) });
    expect(stampPastEpochs(base, 'wrappedKeys', 'A', { salt: 's', wrapped: 'w' }, NOW_MS)).toEqual({
      value: { salt: 's', wrapped: 'w', createdAt: iso(NOW_MS + HOUR + 1) },
      clamped: true,
    });
  });

  it('keeps a stamp already after the epoch; leaves other members, single-use dicts and keyless entries alone', () => {
    const base = env({ revokedKeys: epoch(T0) });
    const own = { salt: 's', wrapped: 'w', createdAt: iso(T0 + 1) };
    expect(stampPastEpochs(base, 'wrappedKeys', 'A', own, NOW_MS).value).toBe(own);
    const invite = { salt: 's', wrapped: 'w', expiresAt: FUTURE };
    expect(stampPastEpochs(base, 'inviteKeys', 'A', invite, NOW_MS).value).toBe(invite);
    const keyless = {
      salt: '',
      wrapped: '',
      tokenHash: '',
      keyId: 'k',
      createdAt: iso(0),
      expiresAt: iso(0),
    };
    expect(stampPastEpochs(base, 'memberLinkKeys', 'A', keyless, NOW_MS).value).toBe(keyless);
    const otherMember: WrappedMemberKey = { salt: 's', wrapped: 'w' };
    expect(stampPastEpochs(base, 'wrappedKeys', 'B', otherMember, NOW_MS).value.createdAt).toBe(
      iso(NOW_MS)
    );
  });
});
