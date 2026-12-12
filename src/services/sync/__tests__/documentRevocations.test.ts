/**
 * The main-side holder of the document's revocation mirror (stale-file protection R5.23):
 * grow-only per family, and a missing or unreadable map never blocks anything, it is logged
 * once (plan WP5 error path: "sign-in is not blocked by a mirror that cannot be read").
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));

import { logEvent } from '@/services/telemetry/logEvent';
import {
  documentRevocationsFor,
  noteDocumentRevocations,
  resetDocumentRevocationsForTests,
} from '../documentRevocations';

const T = '2026-10-01T00:00:00.000Z';
const read = (revocations: Record<string, { revokedAt: string }>, extra = {}) => ({
  revocations,
  present: true,
  unreadable: 0,
  ...extra,
});

describe('documentRevocations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDocumentRevocationsForTests();
  });

  it('unions every read per family and never forgets a tombstone', () => {
    noteDocumentRevocations('fam-1', read({ a: { revokedAt: T } }));
    noteDocumentRevocations('fam-1', read({ b: { revokedAt: T } }));
    noteDocumentRevocations('fam-1', read({}));
    noteDocumentRevocations('fam-2', read({ c: { revokedAt: T } }));
    expect(Object.keys(documentRevocationsFor('fam-1') ?? {}).sort()).toEqual(['a', 'b']);
    expect(Object.keys(documentRevocationsFor('fam-2') ?? {})).toEqual(['c']);
    expect(documentRevocationsFor(null)).toBeUndefined();
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('a missing or unreadable map is logged once per family and still keeps what it could read', () => {
    noteDocumentRevocations('fam-1', read({}, { present: false }));
    noteDocumentRevocations('fam-1', read({}, { present: false }));
    noteDocumentRevocations('fam-1', read({ a: { revokedAt: T } }, { unreadable: 2 }));
    noteDocumentRevocations('fam-1', read({}, { unreadable: 1 }));
    expect(vi.mocked(logEvent).mock.calls.map(([e]) => e.context)).toEqual([
      { action: 'document_revocations_unreadable', kind: 'missing', count: 0 },
      { action: 'document_revocations_unreadable', kind: 'unreadable', count: 2 },
    ]);
    expect(Object.keys(documentRevocationsFor('fam-1') ?? {})).toEqual(['a']);
  });

  it('an outcome without the field (an older worker, a test double) records nothing', () => {
    noteDocumentRevocations('fam-1', undefined);
    expect(documentRevocationsFor('fam-1')).toBeUndefined();
    expect(logEvent).not.toHaveBeenCalled();
  });
});
