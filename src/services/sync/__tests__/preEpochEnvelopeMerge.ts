/**
 * A FROZEN COPY of the two envelope-merge functions as builds before stale-file protection R5
 * ship them (commit ef7a186d, `envelopeMerge.ts`): `applyRevokedKeys` and `mergeEnvelopes`,
 * logic verbatim, comments trimmed. Test-only, so the backward-compatibility tests can run the
 * code an older device actually runs against envelopes this build writes:
 *  - an unknown tombstone key (an `epoch:` key) is unioned by `mergeRevokedKeys` and matched by
 *    nothing, so it is inert there and never drops an entry;
 *  - such a build re-adds an epoch- or expiry-dropped entry from its own copy, and the merge on
 *    a current device must not answer with a save (R5.22), or the two would loop.
 *
 * The helpers both versions share (`preserveLocalKeyDicts`, `keyDictSize`, `mergeRevokedKeys`,
 * the key builders, the registry) are unchanged by R5 and imported from the live module. Never
 * edit the logic below to match a later change: its value is that it does not move.
 */
import type { BeanpodFileV4 } from '@/types/syncFileV4';
import {
  ENVELOPE_KEY_DICTS,
  keyDictSize,
  memberRevocationKey,
  mergeRevokedKeys,
  preserveLocalKeyDicts,
  revocationKey,
  sameFamily,
  type EnvelopeKeyDictField,
  type MemberAttribution,
} from '../envelopeMerge';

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

export function preEpochApplyRevokedKeys(envelope: BeanpodFileV4): {
  envelope: BeanpodFileV4;
  filtered: number;
} {
  const revoked = envelope.revokedKeys;
  if (!revoked || Object.keys(revoked).length === 0) return { envelope, filtered: 0 };

  let filtered = 0;
  const next: BeanpodFileV4 = { ...envelope };
  for (const field of Object.keys(ENVELOPE_KEY_DICTS) as EnvelopeKeyDictField[]) {
    const dict = envelope[field] as Record<string, { wrapped: string }> | undefined;
    if (!dict) continue;
    const { attributedBy } = ENVELOPE_KEY_DICTS[field];
    let kept: Record<string, { wrapped: string }> | null = null;
    for (const [entryKey, value] of Object.entries(dict)) {
      const memberId = entryMemberId(attributedBy, entryKey, value);
      const drop =
        value.wrapped !== '' &&
        (revocationKey(field, entryKey) in revoked ||
          revocationKey(field, entryKey, value.wrapped) in revoked ||
          (memberId !== undefined && memberRevocationKey(memberId) in revoked));
      if (drop) {
        filtered++;
        kept ??= { ...dict };
        delete kept[entryKey];
      }
    }
    if (kept) (next as unknown as Record<string, unknown>)[field] = kept;
  }
  return filtered === 0 ? { envelope, filtered: 0 } : { envelope: next, filtered };
}

export function preEpochMergeEnvelopes(
  incoming: BeanpodFileV4,
  localIn: BeanpodFileV4 | null | undefined
): { envelope: BeanpodFileV4; needsPublish: boolean; filtered: number } {
  const local = sameFamily(incoming, localIn) ? localIn : null;
  const revokedKeys = mergeRevokedKeys(incoming.revokedKeys, local?.revokedKeys);
  const incomingClean = preEpochApplyRevokedKeys({ ...incoming, revokedKeys });
  const localClean = local ? preEpochApplyRevokedKeys({ ...local, revokedKeys }).envelope : local;
  const envelope = preserveLocalKeyDicts(incomingClean.envelope, localClean);
  const incomingTombstones = incoming.revokedKeys ?? {};
  const hasNewTombstone = Object.keys(revokedKeys ?? {}).some((k) => !(k in incomingTombstones));
  const needsPublish =
    keyDictSize(envelope) > keyDictSize(incomingClean.envelope) ||
    hasNewTombstone ||
    incomingClean.filtered > 0;
  return { envelope, needsPublish, filtered: preEpochApplyRevokedKeys(incoming).filtered };
}
