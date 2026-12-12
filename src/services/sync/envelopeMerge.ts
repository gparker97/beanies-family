/**
 * Envelope key-dict merge helpers.
 *
 * `BeanpodFileV4` carries key holders outside the encrypted payload. They are
 * enumerated in ONE place — `ENVELOPE_KEY_DICTS` below — which both
 * `preserveLocalKeyDicts` and `keyDictSize` iterate. Do not restate the list here or
 * anywhere else: a second list is a second thing to forget, and forgetting one used to
 * mean silently destroying key material on the first merge. The one holder NOT in that
 * registry is `recoveryPassphrase`, which is a scalar wrap rather than a map and keeps
 * its own explicit line in both functions.
 *
 * They're not CRDT-merged. Whenever an in-memory envelope is replaced by a
 * fetched one (Drive read, cache load, background sync), the just-mutated
 * local entries must be preserved or the corresponding member/invite/passkey
 * becomes unusable — that's the divergence root cause we're closing. The
 * helpers below are the single source of truth for that merge.
 *
 * Deletions: a plain union cannot express one, so a revoked wrap would be restored by the
 * next merge. Revocations are therefore recorded as TOMBSTONES in `revokedKeys` (tracker
 * #77) — a grow-only set merged by union — and every merge through `mergeEnvelopes` drops
 * the entries they name (`applyRevokedKeys`). Removing an entry locally without a
 * tombstone still does nothing durable. Stale-file protection R5 adds two rules to that same
 * filter: an EPOCH tombstone drops everything a member (or one member's slot) held before a
 * time, and an entry whose own `expiresAt` is a day past is dropped with no tombstone at all.
 * Which tombstone a revocation writes is decided here, by the kind of slot
 * (`revocationTombstonesForMember`, `revocationTombstonesForCredential`).
 *
 * ⚠️ Keep this module PURE (no telemetry, no stores): the Automerge worker imports it
 * (`worker/cache.ts`). Callers log what `mergeEnvelopes` reports.
 */

import type { BeanpodFileV4, EnvelopeTombstone } from '@/types/syncFileV4';
import { canonicalJson } from '@/utils/canonicalJson';
import { sha256Hex } from '@/utils/encoding';

/**
 * The same envelope WITHOUT its encrypted payload.
 *
 * A long-lived or CACHED in-memory envelope has no business holding the bytes:
 * the payload is the worker's concern, and re-serialisation always supplies
 * fresh bytes via `reEncryptEnvelope`, which overwrites the field anyway.
 * Keeping it pinned a ~5.5MB base64 string for the whole session — and worse,
 * `cache.persistEnvelope` JSON.stringify'd the entire thing into IndexedDB on
 * every key change, so it was a multi-megabyte write on the poll path too.
 *
 * Returns a fresh envelope — never mutates its input, matching `mergeKeyDict`.
 *
 * Guarded at both boundaries so a stripped envelope can never be mistaken for a
 * real one: `parseBeanpodV4` rejects an empty payload from a FILE, and
 * `docClient.postRaw` rejects one crossing the worker RPC.
 */
export function withoutPayload(env: BeanpodFileV4): BeanpodFileV4 {
  return { ...env, encryptedPayload: '' };
}

/**
 * Fingerprint of everything in the envelope EXCEPT the payload (requirement 15):
 * SHA-256 hex of its sorted-key JSON. Every non-payload field counts, so every
 * key dict in `ENVELOPE_KEY_DICTS`, `recoveryPassphrase`, `revokedKeys` and any
 * field added later are covered with no list to maintain (a count, like
 * `keyDictSize`, is blind to an in-place rotation; this is not). Key order never
 * counts. The clean skip on tab hide rests on it: equal fingerprints mean this
 * device holds no key material the file lacks.
 *
 * The canonical text is taken synchronously, at the call; only the hash is
 * awaited, so an envelope changed after the call cannot leak into the result.
 * Rejects when `crypto.subtle` is unavailable; callers treat that as "no
 * fingerprint", which means "upload".
 */
export function envelopeFingerprint(env: BeanpodFileV4): Promise<string> {
  return sha256Hex(canonicalJson(withoutPayload(env)) ?? '');
}

/**
 * Merge two key dictionaries with local-wins semantics. Returns a fresh
 * object — never mutates inputs. Either side may be undefined.
 */
export function mergeKeyDict<T>(
  remote: Record<string, T> | undefined,
  local: Record<string, T> | undefined
): Record<string, T> | undefined {
  if (!remote && !local) return undefined;
  return { ...(remote ?? {}), ...(local ?? {}) };
}

/**
 * Do two envelopes belong to the same family? A local side that does not is DISCARDED by
 * every merge here (audit C3) — see `mergeEnvelopes`.
 */
export function sameFamily(
  incoming: Pick<BeanpodFileV4, 'familyId'>,
  local: Pick<BeanpodFileV4, 'familyId'> | null | undefined
): boolean {
  return !!local && local.familyId === incoming.familyId;
}

/**
 * A `createdAt` for a mint into a `newest-wins` slot: `max(now, previous + 1ms)`.
 *
 * `pickNewerByCreatedAt` resolves an exact tie to the incoming side, and a device whose
 * clock is behind the one that wrote the entry it replaces would otherwise stamp OLDER and
 * lose the merge, leaving the replaced credential alive. `clamped` says the wall clock was
 * behind the previous stamp — the caller logs it (`clock-behind-peer`); this module stays
 * pure because the worker imports it.
 *
 * ⚠️ Monotonic only against the entry the CALLER passes. A remote entry nobody has merged
 * yet is invisible here; `observeRemote` before the mint is what closes that.
 */
export function monotonicCreatedAt(
  previous: string | undefined,
  nowMs: number = Date.now()
): { createdAt: string; clamped: boolean } {
  const prevMs = previous ? Date.parse(previous) : NaN;
  if (Number.isNaN(prevMs) || nowMs > prevMs) {
    return { createdAt: new Date(nowMs).toISOString(), clamped: false };
  }
  return { createdAt: new Date(prevMs + 1).toISOString(), clamped: true };
}

/**
 * Has an invite-style package (`expiresAt`) expired at `nowMs`? THE expiry rule: the redeem
 * paths (`magicLink.ts`, `useJoinFlow.ts`, re-exported from `inviteService.ts`, where it used
 * to live) and the merge's expiry drop (`applyRevokedKeys`) read this one definition. It lives
 * here because this module is pure and eagerly loaded, while `inviteService` pulls
 * `familyKeyService` and is imported lazily on purpose. An unparseable `expiresAt` is never
 * expired (`NaN <= n` is false), which is what the redeem paths have always done.
 */
export function isInviteExpired(expiresAt: string, nowMs: number = Date.now()): boolean {
  return new Date(expiresAt).getTime() <= nowMs;
}

/**
 * How long after its `expiresAt` an entry survives the merge (stale-file protection R5.22): a
 * device whose clock runs ahead of the minter's must not drop a link someone is still allowed
 * to redeem. Past the allowance the entry is dropped on that fact alone, with no tombstone, so
 * the grow-only tombstone set grows at the rate of human revocations, not one per expired link.
 */
export const EXPIRY_DROP_ALLOWANCE_MS = 24 * 60 * 60 * 1000;

/**
 * Local-wins merge of the three envelope key dicts. Returns a fresh envelope.
 *
 * Use whenever an in-memory envelope is replaced by a fetched one — preserves
 * any locally-added entries the fetched source doesn't have yet (e.g. a
 * wrappedKey added in this session but not yet pushed). The local side is by
 * definition the just-mutated truth we're about to push; remote-only entries
 * still survive.
 *
 * `local` may be null/undefined (initial decrypt, fresh sign-in) — in that
 * case `incoming` is returned unchanged.
 */
/**
 * Envelope fields that are MAPS of wraps — DERIVED FROM THE TYPE, not from a list.
 * Selects exactly the dicts whose values carry a `wrapped: string`.
 */
export type EnvelopeKeyDictField = {
  [K in keyof BeanpodFileV4]-?: NonNullable<BeanpodFileV4[K]> extends Record<
    string,
    { wrapped: string }
  >
    ? K
    : never;
}[keyof BeanpodFileV4];

/**
 * How collisions on the same key resolve.
 *  - `local-wins`  : the just-mutated local entry is the truth we are about to push.
 *  - `newest-wins` : per-entry `createdAt` arbitration. REQUIRED for any dict whose
 *                    entries are ROTATED in place, because under `local-wins` a peer
 *                    still holding the pre-rotation entry wins the merge and
 *                    republishes the dead wrap — i.e. the rotation silently un-happens.
 */
export type MergeRule = 'local-wins' | 'newest-wins';

/**
 * How an entry in a dict names the member it belongs to, for `member:<id>` tombstones:
 *  - `'key'`            : the dict KEY is the memberId.
 *  - `'value.memberId'` : the value carries an (optional) `memberId`.
 *  - `null`             : family-scoped or unattributable — never touched by a member
 *                         tombstone (only a slot tombstone can revoke these).
 */
export type MemberAttribution = 'key' | 'value.memberId' | null;

/**
 * Every envelope wrap dict, how its collisions resolve, whether the field is REQUIRED on
 * `BeanpodFileV4`, and how its entries are attributed to a member (`attributedBy`).
 *
 * ⚠️ Adding a dict to `BeanpodFileV4` without adding it here is a TYPE ERROR —
 * `satisfies Record<EnvelopeKeyDictField, …>` demands every field be present. That is
 * the whole point: this used to be two hand-written lists (one here, one in
 * `keyDictSize`) and omitting a dict from either failed silently.
 *
 * `required` preserves an asymmetry that predates the registry and must not drift: the
 * three original dicts are written as `{}` when absent on both sides, while an optional
 * dict absent on both sides is OMITTED ENTIRELY — the key must not appear at all.
 *
 * ⚠️ What the guard does NOT prove: a future dict whose package has no `wrapped` field
 * (tombstones, say) is not selected by `EnvelopeKeyDictField` and escapes the check.
 *
 * Annotated rather than `as const satisfies` on purpose. The annotation gives the same
 * exhaustiveness (every field of the union must be present, and an unknown key is an
 * excess-property error) while WIDENING `rule` to `MergeRule`. Under `as const`, TS
 * narrows `spec.rule` to the literals the registry happens to hold today, so the
 * `newest-wins` branch below becomes an "unintentional comparison" type error until some
 * dict uses it — which would force a new dict to add a branch as well as a line, the
 * exact coupling this registry exists to remove.
 */
export const ENVELOPE_KEY_DICTS: Record<
  EnvelopeKeyDictField,
  { rule: MergeRule; required: boolean; attributedBy: MemberAttribution }
> = {
  wrappedKeys: { rule: 'local-wins', required: true, attributedBy: 'key' },
  passkeyWrappedKeys: { rule: 'local-wins', required: true, attributedBy: 'value.memberId' },
  // Keyed by token hash; a package carries no memberId, so it can only be revoked by slot.
  inviteKeys: { rule: 'local-wins', required: true, attributedBy: null },
  recoveryKeys: { rule: 'local-wins', required: false, attributedBy: null },
  // ⚠️ MUST be 'newest-wins'. Under 'local-wins' a peer still holding the pre-rotation
  // entry wins the merge and republishes the dead wrap — the Settings "create a new
  // link" action becomes a no-op that looks like it worked. This is the whole of
  // revocation; see envelopeMerge.test.ts, which asserts the rule directly.
  memberLinkKeys: { rule: 'newest-wins', required: false, attributedBy: 'key' },
  // ⚠️ MUST be 'newest-wins' for the same reason as memberLinkKeys: entries are replaced
  // in place at one key per member, so under 'local-wins' a peer holding a stale approval
  // would win the merge and republish it. `required: false` because every dict added after
  // the original three is optional — an envelope that gains `deviceApprovalKeys: {}` where
  // it previously had no key at all serialises differently and is a different file on Drive.
  deviceApprovalKeys: { rule: 'newest-wins', required: false, attributedBy: 'key' },
};

/**
 * Union of keys; per key the NEWER `createdAt` wins. Delegates to
 * `pickNewerByCreatedAt`, so a missing `createdAt` sorts oldest and a one-sided entry
 * survives — identical semantics to the scalar passphrase arbitration.
 */
export function mergeNewestWinsDict<T extends { createdAt?: string }>(
  remote: Record<string, T> | undefined,
  local: Record<string, T> | undefined
): Record<string, T> | undefined {
  if (!remote && !local) return undefined;
  const out: Record<string, T> = { ...(remote ?? {}) };
  for (const [k, v] of Object.entries(local ?? {})) {
    const winner = pickNewerByCreatedAt(out[k], v);
    if (winner) out[k] = winner;
  }
  return out;
}

export function preserveLocalKeyDicts(
  incoming: BeanpodFileV4,
  local: BeanpodFileV4 | null | undefined
): BeanpodFileV4 {
  // A different family's envelope contributes nothing (audit C3; see `mergeEnvelopes`).
  if (!local || !sameFamily(incoming, local)) return incoming;

  // Every dict comes from the ONE registry. A dict added to the type but not to
  // `ENVELOPE_KEY_DICTS` fails type-check rather than being silently dropped here.
  const dicts: Partial<Pick<BeanpodFileV4, EnvelopeKeyDictField>> = {};
  for (const field of Object.keys(ENVELOPE_KEY_DICTS) as EnvelopeKeyDictField[]) {
    const spec = ENVELOPE_KEY_DICTS[field];
    // The registry's keys are a closed union, but indexing with it produces a union of
    // Record types that no single generic call can accept. Both helpers only read keys
    // and spread values, so the shape is irrelevant to them.
    const incomingDict = incoming[field] as Record<string, never> | undefined;
    const localDict = local[field] as Record<string, never> | undefined;
    const merged =
      spec.rule === 'newest-wins'
        ? mergeNewestWinsDict(incomingDict, localDict)
        : mergeKeyDict(incomingDict, localDict);

    if (merged) {
      // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
      dicts[field] = merged as never;
    } else if (spec.required) {
      // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
      dicts[field] = {} as never;
    }
    // Optional + absent on both sides: deliberately NOT written, so the key stays
    // absent rather than appearing as `{}`. Asserted in envelopeMerge.test.ts.
  }

  // Scalar, so it is not in the registry: NEWEST-wins by createdAt (review F2 —
  // unconditional local-wins let any device still holding the old wrap in memory revert
  // a passphrase changed elsewhere on its next fetch+push). A wrap with no createdAt
  // sorts oldest; a side missing the field entirely loses to any present wrap, so a
  // local-only passphrase still survives an incoming envelope that lacks one.
  const passphrase = pickNewerByCreatedAt(incoming.recoveryPassphrase, local.recoveryPassphrase);
  // Not a wrap dict (no `wrapped`), so not in the registry: merged explicitly, like the
  // passphrase. A union — a tombstone either side has seen must survive.
  const revokedKeys = mergeRevokedKeys(incoming.revokedKeys, local.revokedKeys);

  return {
    ...incoming,
    ...dicts,
    ...(passphrase ? { recoveryPassphrase: passphrase } : {}),
    ...(revokedKeys ? { revokedKeys } : {}),
  };
}

/**
 * Newest-wins arbitration by `createdAt`, for one wrap on each side.
 *
 * Generalised from the passphrase-only version so the scalar passphrase and every
 * `newest-wins` dict entry share ONE rule rather than two that can drift. Semantics are
 * unchanged and pinned by the existing passphrase tests: a wrap with no `createdAt`
 * sorts oldest, a one-sided wrap survives, and an exact tie goes to `incoming`.
 */
function pickNewerByCreatedAt<T extends { createdAt?: string }>(
  incoming: T | undefined,
  local: T | undefined
): T | undefined {
  if (!incoming) return local;
  if (!local) return incoming;
  const ts = (w: T) => w.createdAt ?? '';
  return ts(local) > ts(incoming) ? local : incoming;
}

/**
 * Total number of entries across every envelope key dict, plus the scalar passphrase.
 *
 * Used to detect whether `preserveLocalKeyDicts` carried local-only key entries into a
 * merged envelope — i.e. whether this device holds key material the remote file does
 * not yet have. That state cannot show up in the Automerge-heads-derived `dirty` flag
 * (keys live in the envelope, not the document), so it needs its own signal or a passkey
 * enrolled while offline would never be published. See the "rides the next successful
 * save" contract in `PasskeySettings.vue`.
 *
 * ⚠️ THIS IS A COUNT, AND ITS CALLER COMPARES IT WITH A STRICT `>`
 * (`syncStore`: `keyDictSize(merged) > keyDictSize(remoteEnvelope)`). So it detects an
 * ADDED entry and nothing else. Overwriting an existing key — every rotation, every
 * revocation — leaves the count IDENTICAL and is invisible here. Anything that replaces
 * an entry in place must publish explicitly; do not rely on this signal for it.
 */
export function keyDictSize(envelope: BeanpodFileV4 | null | undefined): number {
  if (!envelope) return 0;
  let n = 0;
  for (const field of Object.keys(ENVELOPE_KEY_DICTS) as EnvelopeKeyDictField[]) {
    // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
    n += Object.keys(envelope[field] ?? {}).length;
  }
  // Scalar, so it is not in the registry.
  return n + (envelope.recoveryPassphrase ? 1 : 0);
}

// ── Revocation tombstones (tracker #77) and epochs (stale-file protection R5) ──────

/** `member:<memberId>` — every entry attributed to the member, in every attributing dict. */
export function memberRevocationKey(memberId: string): string {
  return `member:${memberId}`;
}

/**
 * `<field>:<entryKey>` (slot-wide) or `<field>:<entryKey>:<wrapped>` (value-pinned).
 * The pinned value is IN the key so two tombstones pinning different wraps of one slot
 * can never collide and shadow each other (unclaim → re-claim → unclaim).
 */
export function revocationKey(
  field: EnvelopeKeyDictField,
  entryKey: string,
  pinnedWrapped?: string
): string {
  return pinnedWrapped === undefined
    ? `${field}:${entryKey}`
    : `${field}:${entryKey}:${pinnedWrapped}`;
}

/**
 * The inverse of `revocationKey` for SLOT-WIDE tombstones only: the entry key of a
 * `<field>:<entryKey>` tombstone on `field`, or `null` for a value-pinned key, a member
 * key, or another field. Lives beside `revocationKey` so the two cannot drift (tracker
 * #99 reads kit tombstones back into the Manage Kits list). Safe because entry keys
 * (hex kit ids, member ids, base64url hashes) never contain `:`.
 */
export function slotTombstoneEntryKey(
  field: EnvelopeKeyDictField,
  tombstoneKey: string
): string | null {
  const parts = tombstoneKey.split(':');
  return parts.length === 2 && parts[0] === field && parts[1] !== '' ? parts[1] : null;
}

const EPOCH_PREFIX = 'epoch';
const MEMBER_SCOPE = 'member';

/** What an epoch names: the member in every attributing dict, or the member's slot in one. */
export type EpochScope = typeof MEMBER_SCOPE | EnvelopeKeyDictField;

/**
 * `epoch:<scope>:<memberId>:<revokedAtMs>` (R5.21): everything `scope` attributes to
 * `memberId` whose `createdAt` is not after `revokedAtMs` is dropped at every merge. Only for
 * REUSED slots, which are exactly the member-keyed ones: an unclaim (`'member'`), or one
 * member's magic link or device approval (the dict). The time is epoch milliseconds, so the
 * "no `:` inside a component" rule `revocationKey` and `slotTombstoneEntryKey` rely on holds.
 * Build one through `revocationTombstonesForMember` / `revocationTombstonesForCredential`,
 * which decide the form; nothing else should call this.
 */
export function epochRevocationKey(
  scope: EpochScope,
  memberId: string,
  revokedAtMs: number
): string {
  return `${EPOCH_PREFIX}:${scope}:${memberId}:${revokedAtMs}`;
}

/** Can `name` hold an epoch: `'member'`, or a registry dict that attributes entries? */
function isEpochScope(name: string): name is EpochScope {
  if (name === MEMBER_SCOPE) return true;
  if (!Object.prototype.hasOwnProperty.call(ENVELOPE_KEY_DICTS, name)) return false;
  return ENVELOPE_KEY_DICTS[name as EnvelopeKeyDictField].attributedBy !== null;
}

/**
 * The inverse of `epochRevocationKey`, or `null` for any other key. A scope this build does not
 * know (a dict a later build added) or one that cannot attribute an entry is `null` too, so a
 * malformed or future epoch is inert here rather than misread.
 */
export function parseEpochKey(
  key: string
): { scope: EpochScope; memberId: string; atMs: number } | null {
  const parts = key.split(':');
  if (parts.length !== 4 || parts[0] !== EPOCH_PREFIX) return null;
  const [, scope = '', memberId = '', ms = ''] = parts;
  if (memberId === '' || !/^\d{1,15}$/.test(ms) || !isEpochScope(scope)) return null;
  return { scope, memberId, atMs: Number(ms) };
}

/** `'<scope>:<memberId>'` → the latest epoch naming it. Built once per filter pass. */
type EpochIndex = ReadonlyMap<string, number>;

function epochIndex(revoked: Record<string, EnvelopeTombstone>): EpochIndex {
  const out = new Map<string, number>();
  for (const key of Object.keys(revoked)) {
    const epoch = parseEpochKey(key);
    if (!epoch) continue;
    const id = `${epoch.scope}:${epoch.memberId}`;
    const previous = out.get(id);
    if (previous === undefined || epoch.atMs > previous) out.set(id, epoch.atMs);
  }
  return out;
}

/** The latest epoch that names an entry of `field` attributed to `memberId`, if any. */
function latestEpochMs(
  epochs: EpochIndex,
  field: EnvelopeKeyDictField,
  memberId: string
): number | undefined {
  const member = epochs.get(`${MEMBER_SCOPE}:${memberId}`);
  const slot = epochs.get(`${field}:${memberId}`);
  if (member === undefined) return slot;
  return slot === undefined ? member : Math.max(member, slot);
}

/** An entry's `createdAt` in ms; `NaN` when absent or unparseable, which sorts OLDEST. */
function createdAtMs(value: unknown): number {
  const createdAt = (value as { createdAt?: unknown } | null)?.createdAt;
  return typeof createdAt === 'string' ? Date.parse(createdAt) : NaN;
}

/**
 * Why `applyRevokedKeys` drops an entry, in precedence order:
 *  - `tombstone`: a `member:`, slot-wide or value-pinned tombstone names it. Builds since #77
 *    honour these too, so the file carrying one is worth a save to clean it.
 *  - `epoch`: an epoch that names it is not before its `createdAt` (absent = oldest).
 *  - `expired`: its own `expiresAt` is past, beyond `EXPIRY_DROP_ALLOWANCE_MS`.
 * The last two never ask for a save (R5.22): a build older than this one understands neither
 * rule and re-adds the entry from its own copy on every merge, so a save asked for here would
 * have two devices overwriting each other on every poll.
 */
type DropReason = 'tombstone' | 'epoch' | 'expired';

function dropReason(
  field: EnvelopeKeyDictField,
  entryKey: string,
  value: { wrapped: string },
  revoked: Record<string, EnvelopeTombstone>,
  epochs: EpochIndex,
  nowMs: number
): DropReason | null {
  // An entry with no key material is never dropped, by anything: that is the shape of the
  // `memberLinkKeys` newest-wins revocation overwrite, and it has to stay in the file for an OLD
  // client, which ignores `revokedKeys`, to lose the merge to it.
  if (value.wrapped === '') return null;
  // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
  const memberId = entryMemberId(ENVELOPE_KEY_DICTS[field].attributedBy, entryKey, value);
  if (
    revocationKey(field, entryKey) in revoked ||
    revocationKey(field, entryKey, value.wrapped) in revoked ||
    (memberId !== undefined && memberRevocationKey(memberId) in revoked)
  ) {
    return 'tombstone';
  }
  if (memberId !== undefined) {
    const epochMs = latestEpochMs(epochs, field, memberId);
    // `!(a > b)`, not `a <= b`: a missing stamp is NaN, and NaN must read as "not after".
    if (epochMs !== undefined && !(createdAtMs(value) > epochMs)) return 'epoch';
  }
  const expiresAt = (value as { expiresAt?: unknown }).expiresAt;
  if (
    typeof expiresAt === 'string' &&
    isInviteExpired(expiresAt, nowMs - EXPIRY_DROP_ALLOWANCE_MS)
  ) {
    return 'expired';
  }
  return null;
}

/** Union of two tombstone sets; on a key collision the EARLIEST `revokedAt` wins. */
export function mergeRevokedKeys(
  a: Record<string, EnvelopeTombstone> | undefined,
  b: Record<string, EnvelopeTombstone> | undefined
): Record<string, EnvelopeTombstone> | undefined {
  if (!a && !b) return undefined;
  const out: Record<string, EnvelopeTombstone> = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b ?? {})) {
    // eslint-disable-next-line security/detect-object-injection -- keys come from the tombstone set itself
    const existing = out[k];
    // eslint-disable-next-line security/detect-object-injection -- as above
    if (!existing || v.revokedAt < existing.revokedAt) out[k] = v;
  }
  return out;
}

function entryMemberId(
  attributedBy: MemberAttribution,
  entryKey: string,
  value: unknown
): string | undefined {
  if (attributedBy === 'key') return entryKey;
  if (attributedBy === 'value.memberId') {
    const id = (value as { memberId?: unknown } | null)?.memberId;
    return typeof id === 'string' ? id : undefined;
  }
  return undefined;
}

/** What one filter pass dropped, by reason (see `DropReason`). */
export interface RevocationDrops {
  /** Dropped by a tombstone (`member:`, slot-wide, value-pinned). Worth a save. */
  filtered: number;
  /** Dropped only by an epoch. Never a save on its own account (R5.22). */
  epochDropped: number;
  /** Dropped only as expired past the allowance. Never a save on its own account (R5.22). */
  expiredDropped: number;
}

const DROP_COUNTER: Record<DropReason, keyof RevocationDrops> = {
  tombstone: 'filtered',
  epoch: 'epochDropped',
  expired: 'expiredDropped',
};

/**
 * Drop every entry a tombstone or an epoch in `revokedKeys` names, and every entry expired past
 * the allowance (R5.22). Pure; returns a fresh envelope (the input itself when nothing was
 * dropped) and the drops by reason. Every adoption site reaches this through `mergeEnvelopes`,
 * and the two that hold an envelope no merge has seen (`syncStore.stagePendingFile` and
 * `revokeEnvelopeEntries`) call it directly, so a new rule here reaches all of them.
 *
 * An entry whose `wrapped` is `''` holds no key material and is NEVER dropped: see `dropReason`.
 */
export function applyRevokedKeys(
  envelope: BeanpodFileV4,
  nowMs: number = Date.now()
): { envelope: BeanpodFileV4 } & RevocationDrops {
  const revoked = envelope.revokedKeys ?? {};
  const epochs = epochIndex(revoked);
  const drops: RevocationDrops = { filtered: 0, epochDropped: 0, expiredDropped: 0 };
  let next: BeanpodFileV4 | null = null;
  for (const field of Object.keys(ENVELOPE_KEY_DICTS) as EnvelopeKeyDictField[]) {
    // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
    const dict = envelope[field] as Record<string, { wrapped: string }> | undefined;
    if (!dict) continue;
    let kept: Record<string, { wrapped: string }> | null = null;
    for (const [entryKey, value] of Object.entries(dict)) {
      const reason = dropReason(field, entryKey, value, revoked, epochs, nowMs);
      if (!reason) continue;
      // eslint-disable-next-line security/detect-object-injection -- reason is a closed union
      drops[DROP_COUNTER[reason]]++;
      kept ??= { ...dict };
      // eslint-disable-next-line security/detect-object-injection -- entryKey is an own key of dict
      delete kept[entryKey];
    }
    if (!kept) continue;
    next ??= { ...envelope };
    // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
    (next as unknown as Record<string, unknown>)[field] = kept;
  }
  return { envelope: next ?? envelope, ...drops };
}

/**
 * Is the entry at `field[entryKey]` revoked: dropped by a tombstone or an epoch in the
 * envelope's own `revokedKeys`? Expiry is not revocation and answers `false` (the redeem paths
 * report it as expiry). For the sign-in refusal (R5.23): pass an envelope whose `revokedKeys`
 * already includes the document's mirror (`withDocumentRevocations`).
 */
export function isEntryRevoked(
  envelope: BeanpodFileV4,
  field: EnvelopeKeyDictField,
  entryKey: string
): boolean {
  // eslint-disable-next-line security/detect-object-injection -- registry key, then the caller's entry key
  const value = (envelope[field] as Record<string, { wrapped: string }> | undefined)?.[entryKey];
  if (!value) return false;
  const revoked = envelope.revokedKeys ?? {};
  const reason = dropReason(field, entryKey, value, revoked, epochIndex(revoked), Date.now());
  return reason === 'tombstone' || reason === 'epoch';
}

/**
 * The document's revocation mirror (R5.23), as the worker read it: the root `revocations` map,
 * validated. `present: false` means the document has no map (a pod no current build has
 * migrated); `unreadable` counts entries that are not tombstones. Either way the envelope's own
 * tombstones still apply, exactly as before the mirror existed.
 */
export interface DocumentRevocations {
  revocations: Record<string, EnvelopeTombstone>;
  present: boolean;
  unreadable: number;
}

/**
 * Validate a plain copy of the document's `revocations` map. Pure, so the worker (which reads
 * the map) and the tests share it. Only `revokedAt` is required; the two optional fields are kept
 * only when they are strings, so nothing but an `EnvelopeTombstone` can reach the union.
 */
export function parseDocumentRevocations(raw: unknown): DocumentRevocations {
  if (raw === undefined || raw === null) return { revocations: {}, present: false, unreadable: 0 };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { revocations: {}, present: true, unreadable: 1 };
  }
  const revocations: Record<string, EnvelopeTombstone> = {};
  let unreadable = 0;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const t = value as Partial<Record<keyof EnvelopeTombstone, unknown>> | null;
    const readable =
      t !== null &&
      typeof t === 'object' &&
      typeof t.revokedAt === 'string' &&
      (t.wrapped === undefined || typeof t.wrapped === 'string') &&
      (t.revokedBy === undefined || typeof t.revokedBy === 'string');
    if (!readable) {
      unreadable++;
      continue;
    }
    // eslint-disable-next-line security/detect-object-injection -- key is an own key of the map being copied
    revocations[key] = {
      revokedAt: t.revokedAt as string,
      ...(typeof t.wrapped === 'string' ? { wrapped: t.wrapped } : {}),
      ...(typeof t.revokedBy === 'string' ? { revokedBy: t.revokedBy } : {}),
    };
  }
  return { revocations, present: true, unreadable };
}

/** `envelope` with the document's mirror unioned into its tombstones (R5.23). */
export function withDocumentRevocations(
  envelope: BeanpodFileV4,
  documentRevocations: Record<string, EnvelopeTombstone> | undefined
): BeanpodFileV4 {
  if (!documentRevocations || Object.keys(documentRevocations).length === 0) return envelope;
  return {
    ...envelope,
    revokedKeys: mergeRevokedKeys(envelope.revokedKeys, documentRevocations),
  };
}

/**
 * What opened a family file, for the sign-in refusal (R5.23). Every route that decrypts a staged
 * file names one (`decryptPendingFileWithKey` requires it), so no route can skip the check.
 *
 * - `wrap`: an envelope entry, named by its dict and entry key: a password (`wrappedKeys`,
 *   member id), a magic link (`memberLinkKeys`, member id), a joining link (`inviteKeys`, token
 *   hash), a recovery kit (`recoveryKeys`, kit id), a device approval (`deviceApprovalKeys`,
 *   approver id). These are what tombstones and epochs revoke.
 * - `device`: a key this device holds outside the envelope: the PIN's device wrap, the
 *   biometric keystore, the trusted-device cache. ⚠️ NO TOMBSTONE OR EPOCH APPLIES TO IT, BY
 *   DECISION. None of them is an entry in any envelope dict, so no tombstone can name one; the
 *   trusted-device cache is not even member-attributed; and none carries a `createdAt`, so an
 *   epoch would count it as older than every cutoff and lock out a member who re-claimed on this
 *   very device. The revocation that does apply to them, MEMBER REMOVAL, is enforced from the
 *   same merged document by the #77 roster gate: `authStore.gateProvenMember` after a PIN or
 *   biometric open and `familyStore`'s `rejectSession('member-removed')` for a cached-key
 *   session, both of which also evict the member's device credentials. An unclaim reaches the
 *   PIN wrap through the cleared `pinHash` / bumped `pinVersion`. Refusing here would pre-empt
 *   that eviction and leave the dead credentials on the device.
 */
export type OpeningCredential =
  { kind: 'wrap'; field: EnvelopeKeyDictField; key: string } | { kind: 'device' };

/**
 * The sign-in refusal's decision (R5.23): which of `credentials` (what just opened `envelope`)
 * are revoked once the document's mirror joins the envelope's own tombstones. Non-empty only
 * when the file's envelope had lost a tombstone the document still holds (the envelope's own are
 * applied when the file is staged); the caller refuses when it names every credential. A
 * `device` credential is never named (see `OpeningCredential`), and a missing mirror names
 * nothing, exactly as before the mirror existed.
 */
export function credentialsRevokedByDocument(
  envelope: BeanpodFileV4,
  credentials: readonly OpeningCredential[],
  documentRevocations: Record<string, EnvelopeTombstone> | undefined
): OpeningCredential[] {
  if (!documentRevocations || credentials.length === 0) return [];
  const view = withDocumentRevocations(envelope, documentRevocations);
  return credentials.filter((c) => c.kind === 'wrap' && isEntryRevoked(view, c.field, c.key));
}

/**
 * THE envelope merge (tracker #77): `preserveLocalKeyDicts` (union + tombstone union),
 * then `applyRevokedKeys`, plus whether the result must be PUBLISHED.
 *
 * `needsPublish` is true when this side holds something the incoming file lacks — more
 * key entries (the old `keyDictSize >` signal), a tombstone the file has not got — or when
 * the incoming file still carried entries a TOMBSTONE revokes (an old client re-published
 * them), so a save cleans the file. A count alone can never see a revocation: filtering one
 * entry and adding one tombstone leaves every count where it was.
 *
 * ⚠️ AN EPOCH OR EXPIRY DROP NEVER SETS IT (R5.22). Builds older than epochs re-add such an
 * entry from their own copy on every merge; asking for a save here would have a current and an
 * older device overwriting each other on every poll until the cutoff. The entry is still
 * dropped from what this device adopts and from every file it writes. The size comparison uses
 * both sides after the SAME filter, so a drop never reads as "this side holds more".
 *
 * `documentRevocations` (R5.23) is the encrypted document's mirror of the tombstones, as the
 * worker merge just read it. It joins the union like a third side, so a tombstone a stale
 * envelope lost comes back (and, being absent from the file, asks for the save that restores
 * it). `nowMs` is the one clock reading both sides are filtered at.
 *
 * `filtered` counts entries the incoming file carries against ITS OWN tombstones — the
 * old-client resurrection metric. `epochDropped` / `expiredDropped` count what the incoming file
 * carried that the epoch and expiry rules dropped. Pure; the caller logs all three (the worker
 * imports this module).
 */
export function mergeEnvelopes(
  incoming: BeanpodFileV4,
  localIn: BeanpodFileV4 | null | undefined,
  opts: { documentRevocations?: Record<string, EnvelopeTombstone>; nowMs?: number } = {}
): { envelope: BeanpodFileV4; needsPublish: boolean } & RevocationDrops {
  const nowMs = opts.nowMs ?? Date.now();
  // ⚠️ A LOCAL SIDE FROM ANOTHER FAMILY IS NO LOCAL SIDE AT ALL (audit C3). The union below
  // has no notion of whose keys it is carrying, so loading family B's file while signed into
  // A used to union A's wrapped keys, invites and recovery passphrase into B's envelope and
  // publish them in B's file. Treated exactly like a fresh decrypt: the incoming envelope
  // stands alone. `familyId` is a required field on both sides, so a mismatch is never a
  // missing-value accident.
  const local = sameFamily(incoming, localIn) ? localIn : null;
  // An empty mirror is no mirror: unioning `{}` would add `revokedKeys: {}` to a file that had
  // none, which is a different file on Drive for nothing.
  const fromDocument =
    opts.documentRevocations && Object.keys(opts.documentRevocations).length > 0
      ? opts.documentRevocations
      : undefined;
  // ⚠️ FILTER EACH SIDE BEFORE THE UNION, not after. `local-wins` would otherwise let a
  // REVOKED local entry shadow a LIVE incoming one in the same slot — a stale peer's
  // pre-unclaim wrap beating the re-claimed member's new one — and the filter would then
  // drop the survivor, leaving the slot empty and publishing that loss.
  const revokedKeys = mergeRevokedKeys(
    mergeRevokedKeys(incoming.revokedKeys, local?.revokedKeys),
    fromDocument
  );
  const incomingClean = applyRevokedKeys({ ...incoming, revokedKeys }, nowMs);
  const localClean = local ? applyRevokedKeys({ ...local, revokedKeys }, nowMs).envelope : local;
  const envelope = preserveLocalKeyDicts(incomingClean.envelope, localClean);
  const incomingTombstones = incoming.revokedKeys ?? {};
  const hasNewTombstone = Object.keys(revokedKeys ?? {}).some((k) => !(k in incomingTombstones));
  // `incomingClean.filtered` is what the file still carries that a tombstone revokes; its
  // surviving size is the fair baseline for "this side holds more" (the raw file's size
  // would hide a local addition behind a revoked entry).
  const needsPublish =
    keyDictSize(envelope) > keyDictSize(incomingClean.envelope) ||
    hasNewTombstone ||
    incomingClean.filtered > 0;
  // The METRIC counts only what the file's OWN tombstones drop — an entry an old client
  // re-published against a revocation the file already records. Entries dropped by a
  // tombstone only this side holds are just an ordinary revocation on its way out.
  return {
    envelope,
    needsPublish,
    filtered: applyRevokedKeys(incoming, nowMs).filtered,
    epochDropped: incomingClean.epochDropped,
    expiredDropped: incomingClean.expiredDropped,
  };
}

/**
 * The epoch time for a revocation of what `scope` attributes to `memberId`: now, but strictly
 * after every live entry it names that this device can see (`monotonicCreatedAt`). A revoker
 * whose clock is behind the device that minted the entry would otherwise write an epoch that
 * sorts BEFORE it and drops nothing. `clamped` says the wall clock was behind; the caller logs it
 * (`clock-behind-peer`), this module stays pure.
 */
function epochTimeFor(
  envelope: BeanpodFileV4,
  scope: EpochScope,
  memberId: string,
  nowMs: number
): { atMs: number; clamped: boolean } {
  let latest = Number.NEGATIVE_INFINITY;
  for (const field of Object.keys(ENVELOPE_KEY_DICTS) as EnvelopeKeyDictField[]) {
    if (scope !== MEMBER_SCOPE && scope !== field) continue;
    // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
    const { attributedBy } = ENVELOPE_KEY_DICTS[field];
    if (!attributedBy) continue;
    // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
    const dict = (envelope[field] ?? {}) as Record<string, { wrapped: string }>;
    for (const [key, value] of Object.entries(dict)) {
      if (value.wrapped === '' || entryMemberId(attributedBy, key, value) !== memberId) continue;
      const ms = createdAtMs(value);
      if (ms > latest) latest = ms;
    }
  }
  const previous = Number.isFinite(latest) ? new Date(latest).toISOString() : undefined;
  const { createdAt, clamped } = monotonicCreatedAt(previous, nowMs);
  return { atMs: Date.parse(createdAt), clamped };
}

/**
 * THE `createdAt` for a wrap written into a member-attributed dict (R5.21): the caller's stamp
 * (or now, when the wrap type predates `createdAt`), clamped to strictly after the latest epoch
 * that names the entry. A device that has seen an unclaim and then re-wraps the member must
 * stamp a wrap that survives it; one that has not seen it stamps its own clock and is dropped
 * when the epoch arrives (fails closed). `clamped` says the clock or stamp sorted at or before
 * the epoch; the caller logs it (`clock-behind-peer`). Dicts that attribute nothing carry no
 * epochs and are returned untouched.
 */
export function stampPastEpochs<T extends { wrapped: string }>(
  envelope: BeanpodFileV4,
  field: EnvelopeKeyDictField,
  entryKey: string,
  value: T,
  nowMs: number = Date.now()
): { value: T; clamped: boolean } {
  // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
  const { attributedBy } = ENVELOPE_KEY_DICTS[field];
  // An entry with no key material (the magic-link revocation overwrite) is never dropped by an
  // epoch, so it keeps exactly the stamp its writer chose.
  if (!attributedBy || value.wrapped === '') return { value, clamped: false };
  const memberId = entryMemberId(attributedBy, entryKey, value);
  const epochMs =
    memberId === undefined
      ? undefined
      : latestEpochMs(epochIndex(envelope.revokedKeys ?? {}), field, memberId);
  const own = createdAtMs(value);
  if (Number.isFinite(own) && (epochMs === undefined || own > epochMs)) {
    return { value, clamped: false };
  }
  const { createdAt, clamped } = monotonicCreatedAt(
    epochMs === undefined ? undefined : new Date(epochMs).toISOString(),
    Number.isFinite(own) ? own : nowMs
  );
  // Every attributed wrap type declares an optional `createdAt` (`syncFileV4.ts`).
  return { value: { ...value, createdAt } as T, clamped };
}

/** What a tombstone builder hands back to the revocation writer (`syncStore.revokeEnvelopeEntries`). */
export interface RevocationTombstones {
  tombstones: Record<string, EnvelopeTombstone>;
  /** The epoch had to be stamped past an entry minted on a clock ahead of this one. */
  epochClamped: boolean;
}

/**
 * The tombstones that revoke a member's key material. ONE OF THE TWO BUILDER ENTRY POINTS
 * (the other, `revocationTombstonesForCredential`, revokes one credential); the form is decided
 * here by the kind of slot, never by a call site (R5.22).
 *
 * - `'remove'`: `member:<id>` (every attributed entry, seen or not) plus a slot tombstone
 *   for EVERY `inviteKeys` entry (invites carry no memberId, and an invite the merge has not
 *   yet expired still opens with its token). Also a slot tombstone for every `recoveryKeys` kit
 *   whose `createdBy` is the member (kits are family-scoped, so the member tombstone cannot
 *   reach them).
 * - `'unclaim'`: a MEMBER EPOCH (R5.21): everything attributed to the member and minted no later
 *   than now drops, in every attributing dict, including a wrap this device never saw (an older
 *   wrap of the same slot that a stale file would otherwise refill the slot with). The member
 *   stays, and a re-claim's new wrap is stamped after the epoch (`stampPastEpochs`), so it
 *   survives. A legacy entry with no `createdAt` counts as oldest and drops: that is this
 *   member's access, and the epoch names nobody else.
 *   SUNSET: beside the epoch it still writes the pre-epoch VALUE-PINNED tombstones for the
 *   member's current password and passkey wraps, because builds older than epochs ignore an
 *   epoch. Stop writing them once the enforced proxy floor (`OAUTH_MIN_APP_VERSION`) is a build
 *   that reads epochs; reading them stays forever.
 *
 * `unattributedPasskeys` counts passkey wraps with no `memberId` (legacy): they cannot be
 * attributed and are left alone, but the count is logged.
 */
export function revocationTombstonesForMember(
  envelope: BeanpodFileV4,
  memberId: string,
  opts: { mode: 'remove' | 'unclaim'; now: string }
): RevocationTombstones & {
  unattributedPasskeys: number;
  /**
   * Recovery kits with no `createdBy` (minted before attribution existed). They cannot be
   * tied to the departing member and are left alone, but each one may be a code that
   * person holds, so the caller nudges a recovery-passphrase / kit review.
   */
  unattributedKits: number;
} {
  const tombstones: Record<string, EnvelopeTombstone> = {};
  const stamp = (key: string, revokedAt: string, wrapped?: string) => {
    // eslint-disable-next-line security/detect-object-injection -- key built by revocationKey
    tombstones[key] = wrapped === undefined ? { revokedAt } : { revokedAt, wrapped };
  };
  const unattributedPasskeys = Object.values(envelope.passkeyWrappedKeys ?? {}).filter(
    (p) => !p.memberId
  ).length;
  const kits = Object.entries(envelope.recoveryKeys ?? {});
  const unattributedKits = kits.filter(([, k]) => !k.createdBy).length;

  if (opts.mode === 'remove') {
    stamp(memberRevocationKey(memberId), opts.now);
    for (const hash of Object.keys(envelope.inviteKeys ?? {})) {
      stamp(revocationKey('inviteKeys', hash), opts.now);
    }
    // ⚠️ KITS THE MEMBER MINTED LEAVE WITH THEM (audit C10). `recoveryKeys` is
    // family-scoped (`attributedBy: null`), so `member:<id>` never reaches it, and a kit is
    // a printed code that opens the whole pod: without this a removed member kept a working
    // way back in. Slot tombstones, by `createdBy`; unattributed kits are counted instead.
    for (const [kitId, kit] of kits) {
      if (kit.createdBy === memberId) stamp(revocationKey('recoveryKeys', kitId), opts.now);
    }
    return { tombstones, epochClamped: false, unattributedPasskeys, unattributedKits };
  }

  const { atMs, clamped } = epochTimeFor(envelope, MEMBER_SCOPE, memberId, Date.parse(opts.now));
  stamp(epochRevocationKey(MEMBER_SCOPE, memberId, atMs), new Date(atMs).toISOString());
  // SUNSET (see the docblock): the pre-epoch forms, for builds that do not read epochs.
  // eslint-disable-next-line security/detect-object-injection -- memberId is the caller's member
  const own = envelope.wrappedKeys?.[memberId];
  if (own?.wrapped) {
    stamp(revocationKey('wrappedKeys', memberId, own.wrapped), opts.now, own.wrapped);
  }
  for (const [credId, p] of Object.entries(envelope.passkeyWrappedKeys ?? {})) {
    if (p.memberId === memberId && p.wrapped) {
      stamp(revocationKey('passkeyWrappedKeys', credId, p.wrapped), opts.now, p.wrapped);
    }
  }
  return { tombstones, epochClamped: clamped, unattributedPasskeys, unattributedKits };
}

/**
 * The tombstones that revoke ONE credential, `field[entryKey]` (R5.22). The other builder entry
 * point; the form follows from the slot kind and nothing else:
 *  - a REUSED slot (keyed by a member id: `attributedBy: 'key'`, so a magic link, a device
 *    approval, a password wrap) gets a SLOT EPOCH, so the member's next mint in the same slot
 *    survives. SUNSET: plus the pre-epoch value-pinned tombstone for the wrap held there now, for
 *    builds that do not read epochs (removal condition as in `revocationTombstonesForMember`).
 *  - a SINGLE-USE slot (a passkey credential id, an invite token hash, a recovery kit id: never
 *    issued twice) gets the slot-wide tombstone, which already blocks an older copy of the slot.
 * `revokedBy` is attribution only (tracker #99); the merge never reads it.
 */
export function revocationTombstonesForCredential(
  envelope: BeanpodFileV4,
  field: EnvelopeKeyDictField,
  entryKey: string,
  opts: { now: string; revokedBy?: string }
): RevocationTombstones {
  const by = opts.revokedBy ? { revokedBy: opts.revokedBy } : {};
  // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
  if (ENVELOPE_KEY_DICTS[field].attributedBy !== 'key') {
    return {
      tombstones: { [revocationKey(field, entryKey)]: { revokedAt: opts.now, ...by } },
      epochClamped: false,
    };
  }
  const { atMs, clamped } = epochTimeFor(envelope, field, entryKey, Date.parse(opts.now));
  const tombstones: Record<string, EnvelopeTombstone> = {
    [epochRevocationKey(field, entryKey, atMs)]: { revokedAt: new Date(atMs).toISOString(), ...by },
  };
  // eslint-disable-next-line security/detect-object-injection -- registry key, then the caller's entry key
  const held = (envelope[field] as Record<string, { wrapped: string }> | undefined)?.[entryKey];
  if (held?.wrapped) {
    // SUNSET: the pre-epoch form (see the docblock).
    tombstones[revocationKey(field, entryKey, held.wrapped)] = {
      revokedAt: opts.now,
      wrapped: held.wrapped,
      ...by,
    };
  }
  return { tombstones, epochClamped: clamped };
}

/**
 * Does the envelope hold ANY key material attributed to this member, in any dict the
 * registry says can attribute one? Registry-driven, so a new attributed dict is covered
 * without touching the callers.
 */
export function memberHasKeyMaterial(envelope: BeanpodFileV4, memberId: string): boolean {
  for (const field of Object.keys(ENVELOPE_KEY_DICTS) as EnvelopeKeyDictField[]) {
    // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
    const { attributedBy } = ENVELOPE_KEY_DICTS[field];
    if (!attributedBy) continue;
    // eslint-disable-next-line security/detect-object-injection -- key is from the literal registry
    const dict = (envelope[field] ?? {}) as Record<string, { wrapped: string }>;
    for (const [key, value] of Object.entries(dict)) {
      if (value.wrapped !== '' && entryMemberId(attributedBy, key, value) === memberId) return true;
    }
  }
  return false;
}
