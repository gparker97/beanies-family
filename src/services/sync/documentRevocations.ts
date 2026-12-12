/**
 * The document's revocation mirror, as main has seen it (stale-file protection R5.23).
 *
 * Every revocation is written twice: into the envelope's `revokedKeys` and into the encrypted
 * document's root `revocations` map (`worker/revocationsMirror.ts`). A stale envelope can lose
 * a tombstone; the document, which merges as a CRDT, cannot. The worker merge returns the
 * document's map on its outcome, the `docClient.mergeRemoteEnvelope` facade hands it here, and
 * the envelope adoption that follows every merge reads it back (`documentRevocationsFor`) and
 * unions it into the merge (`mergeEnvelopes`' `documentRevocations`). That is the one way the
 * mirror flows back into an envelope.
 *
 * Held per family and only ever UNIONED, never replaced: tombstones are grow-only, so a set
 * this device saw earlier is a subset of the current one, never a contradiction of it. Being
 * behind can only mean revoking less, which is exactly the behaviour before the mirror existed.
 *
 * A missing or unreadable map never blocks anything: the envelope's own tombstones still
 * apply. It is logged once per family per session (a per-merge warn would be a heartbeat).
 */
import { logEvent } from '@/services/telemetry/logEvent';
import { mergeRevokedKeys, type DocumentRevocations } from '@/services/sync/envelopeMerge';
import type { EnvelopeTombstone } from '@/types/syncFileV4';

const seen = new Map<string, Record<string, EnvelopeTombstone>>();
const degradedReported = new Set<string>();

/**
 * Record the document's revocations from one worker merge outcome. `undefined` (a test double,
 * or a worker older than this module across a hot reload) records nothing.
 */
export function noteDocumentRevocations(
  familyId: string | null | undefined,
  outcome: DocumentRevocations | undefined
): void {
  if (!familyId || !outcome) return;
  if (!outcome.present || outcome.unreadable > 0) {
    const reportKey = `${familyId}:${outcome.present ? 'unreadable' : 'missing'}`;
    if (!degradedReported.has(reportKey)) {
      degradedReported.add(reportKey);
      logEvent({
        level: 'warn',
        surface: 'envelope-revocation',
        message: 'document_revocations_unreadable',
        context: {
          action: 'document_revocations_unreadable',
          kind: outcome.present ? 'unreadable' : 'missing',
          count: outcome.unreadable,
        },
      });
    }
  }
  if (Object.keys(outcome.revocations).length === 0) return;
  seen.set(familyId, mergeRevokedKeys(seen.get(familyId), outcome.revocations) ?? {});
}

/** Every tombstone this session has read from `familyId`'s document, or `undefined`. */
export function documentRevocationsFor(
  familyId: string | null | undefined
): Record<string, EnvelopeTombstone> | undefined {
  return familyId ? seen.get(familyId) : undefined;
}

/** Tests only: forget everything recorded. */
export function resetDocumentRevocationsForTests(): void {
  seen.clear();
  degradedReported.clear();
}
