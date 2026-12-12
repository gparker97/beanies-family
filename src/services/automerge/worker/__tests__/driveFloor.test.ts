/**
 * The Drive floor's pure decisions (stale-file protection R2.8 to R2.10, `driveFloor.ts`):
 * the one raise, the target-heads check and its cause, the stamp's wire format, the row codec
 * and the content tag. No worker, no Drive, no mocks (Structure rule 2).
 */
import { describe, expect, it } from 'vitest';
import {
  assessRemote,
  contentTagOfPayload,
  contentTagOfText,
  decodeDriveStamp,
  decodeFloorRow,
  encodeDriveStamp,
  encodeFloorRow,
  lineageKeyOf,
  raiseFloor,
  staleEventId,
  STAMP_HEAD_CAP,
  type FloorFacts,
} from '../driveFloor';

const h = (c: string) => c.repeat(64);
const [H1, H2, H3, H4] = [h('1'), h('2'), h('3'), h('4')];
const floor = (heads: string[], marker: string | null = 'md5:m', lineage = 'none'): FloorFacts => ({
  lineage,
  heads: [...heads].sort(),
  marker,
});
const facts = (nextCoversPrev: boolean, prevCoversNext: boolean, holdsNext = true) => ({
  holdsNext,
  nextCoversPrev: () => nextCoversPrev,
  prevCoversNext: () => prevCoversNext,
});

describe('lineageKeyOf', () => {
  it('names a lineage; null is never compacted; unknown is never guessed', () => {
    expect(lineageKeyOf(null)).toBe('none');
    expect(lineageKeyOf({ id: 'L', seq: 2 })).toBe('L:2');
    expect(lineageKeyOf(undefined)).toBeNull();
  });
});

describe('raiseFloor: the one raise (R2.9)', () => {
  it('a first record, and a lineage change, start fresh (the only resets)', () => {
    expect(
      raiseFloor(null, { lineage: 'none', heads: [H2, H1], marker: 'md5:a' }, facts(false, false))
    ).toEqual({ kind: 'raised', reset: true, facts: floor([H1, H2], 'md5:a') });
    expect(
      raiseFloor(floor([H1]), { lineage: 'L:1', heads: [H3], marker: null }, facts(false, false))
    ).toEqual({ kind: 'raised', reset: true, facts: floor([H3], null, 'L:1') });
  });

  it('refuses heads the document lacks, and no heads', () => {
    expect(
      raiseFloor(
        floor([H1]),
        { lineage: 'none', heads: [H2], marker: null },
        facts(true, false, false)
      )
    ).toEqual({ kind: 'refused', reason: 'heads-not-held' });
    expect(
      raiseFloor(null, { lineage: 'none', heads: [], marker: null }, facts(true, false))
    ).toEqual({ kind: 'refused', reason: 'no-heads' });
  });

  it('newer heads replace the floor with their marker', () => {
    expect(
      raiseFloor(floor([H1]), { lineage: 'none', heads: [H2], marker: 'md5:b' }, facts(true, false))
    ).toEqual({ kind: 'raised', reset: false, facts: floor([H2], 'md5:b') });
  });

  it('never lowers: older heads keep the floor and clear the marker (Drive holds older bytes)', () => {
    expect(
      raiseFloor(
        floor([H2], 'md5:b'),
        { lineage: 'none', heads: [H1], marker: 'md5:a' },
        facts(false, true)
      )
    ).toEqual({ kind: 'raised', reset: false, facts: floor([H2], null) });
    expect(
      raiseFloor(
        floor([H2], null),
        { lineage: 'none', heads: [H1], marker: 'md5:a' },
        facts(false, true)
      )
    ).toEqual({ kind: 'unchanged', facts: floor([H2], null) });
  });

  it('concurrent heads take the union, with no marker', () => {
    expect(
      raiseFloor(
        floor([H1]),
        { lineage: 'none', heads: [H2], marker: 'md5:b' },
        facts(false, false)
      )
    ).toEqual({ kind: 'raised', reset: false, facts: floor([H1, H2], null) });
  });

  it('the same heads keep a known marker, and learn one when it was unknown', () => {
    expect(
      raiseFloor(
        floor([H1], 'md5:a'),
        { lineage: 'none', heads: [H1], marker: null },
        facts(true, true)
      )
    ).toEqual({ kind: 'unchanged', facts: floor([H1], 'md5:a') });
    expect(
      raiseFloor(
        floor([H1], null),
        { lineage: 'none', heads: [H1], marker: 'md5:a' },
        facts(true, true)
      )
    ).toEqual({ kind: 'raised', reset: false, facts: floor([H1], 'md5:a') });
  });

  it('asks the second history question only when the first one says no', () => {
    let asked = 0;
    raiseFloor(
      floor([H1]),
      { lineage: 'none', heads: [H2], marker: null },
      {
        holdsNext: true,
        nextCoversPrev: () => true,
        prevCoversNext: () => {
          asked++;
          return false;
        },
      }
    );
    expect(asked).toBe(0);
  });
});

describe('assessRemote: target heads, containment and cause (R2.10)', () => {
  const holding =
    (...heads: string[]) =>
    (x: string) =>
      heads.includes(x);

  it.each([
    // [case, floor, stamp, remote holds, behind, cause]
    [
      'healthy: holds floor and stamp',
      floor([H1]),
      { lineage: 'none', heads: [H1] },
      [H1],
      false,
      undefined,
    ],
    [
      'a newer file with an older stamp is healthy',
      floor([H1]),
      { lineage: 'none', heads: [H1] },
      [H1, H2],
      false,
      undefined,
    ],
    [
      'the content lacks its own stamp: stale_write',
      floor([H1]),
      { lineage: 'none', heads: [H2] },
      [H1],
      true,
      'stale_write',
    ],
    [
      'holds its stamp, not our floor: overwrite_race',
      floor([H2]),
      { lineage: 'none', heads: [H3] },
      [H1, H3],
      true,
      'overwrite_race',
    ],
    ['no stamp, behind our floor: no_evidence', floor([H2]), null, [H1], true, 'no_evidence'],
    [
      'a stamp from another lineage is no evidence',
      null,
      { lineage: 'L:9', heads: [H4] },
      [H1],
      false,
      undefined,
    ],
    [
      'a floor from another lineage is no evidence',
      floor([H4], 'md5:x', 'L:9'),
      null,
      [H1],
      false,
      undefined,
    ],
    ['an unparseable stamp is no evidence', null, 'unparseable', [H1], false, undefined],
    ['no floor, no stamp: nothing to judge', null, undefined, [H1], false, undefined],
  ] as const)('%s', (_name, fl, stamp, remoteHeads, behind, cause) => {
    const a = assessRemote({
      floor: fl,
      stamp: stamp as never,
      remoteLineage: 'none',
      remoteHolds: holding(...remoteHeads),
    });
    expect(a.driveBehind).toBe(behind);
    expect(a.cause).toBe(cause);
    if (behind) expect(a.eventId).toBe(staleEventId('none', a.missing));
  });

  it('the event id is the same on every device and in any order', () => {
    expect(staleEventId('none', [H2, H1])).toBe(staleEventId('none', [H1, H2]));
    expect(staleEventId('none', [H1])).not.toBe(staleEventId('L:1', [H1]));
    expect(staleEventId('none', [H1])).toMatch(/^none\|[0-9a-f]{16}$/);
  });
});

describe('the stamp wire format (Assumption 8, spike S1)', () => {
  it('one head per property, each under 124 bytes, at most 30 properties', () => {
    const props = encodeDriveStamp({
      lineage: 'a-long-lineage-id-0123456789:12',
      heads: [H1, H2],
    })!;
    expect(Object.keys(props).length).toBeLessThanOrEqual(30);
    for (const [k, v] of Object.entries(props)) {
      expect(new TextEncoder().encode(k + (v ?? '')).length).toBeLessThanOrEqual(124);
    }
    expect(decodeDriveStamp(props)).toEqual({
      lineage: 'a-long-lineage-id-0123456789:12',
      heads: [H1, H2],
    });
  });

  it('a shorter stamp nulls the leftover keys of a longer one (updates merge key by key)', () => {
    const long = encodeDriveStamp({ lineage: 'none', heads: [H1, H2, H3] })!;
    const short = encodeDriveStamp({ lineage: 'none', heads: [H4] })!;
    expect(Object.keys(short).sort()).toEqual(Object.keys(long).sort());
    expect(short['bfs.h1']).toBeNull();
    expect(short['bfs.h2']).toBeNull();
    const merged = { ...long, ...short }; // what Drive holds after the update
    expect(decodeDriveStamp(merged)).toEqual({ lineage: 'none', heads: [H4] });
  });

  it('more heads than the cap, or a malformed head, goes out unstamped', () => {
    const many = Array.from({ length: STAMP_HEAD_CAP + 1 }, (_, i) => i.toString(16).repeat(64));
    expect(encodeDriveStamp({ lineage: 'none', heads: many })).toBeNull();
    expect(encodeDriveStamp({ lineage: 'none', heads: ['xyz'] })).toBeNull();
  });

  it('reads absent as none, and anything malformed as unparseable', () => {
    expect(decodeDriveStamp(undefined)).toBeNull();
    expect(decodeDriveStamp({ other: 'x' })).toBeNull();
    expect(decodeDriveStamp({ 'bfs.l': '9|none', 'bfs.h0': H1 })).toBe('unparseable');
    expect(decodeDriveStamp({ 'bfs.l': '1|none', 'bfs.h0': 'nope' })).toBe('unparseable');
    expect(decodeDriveStamp({ 'bfs.l': '1|none' })).toBe('unparseable');
  });
});

describe('the floor row', () => {
  it('round-trips the facts and carries the other sub-records untouched', () => {
    const encoded = encodeFloorRow({
      facts: floor([H1]),
      rest: { repair: { eventId: 'e', attempts: 1 } },
    });
    expect(decodeFloorRow(encoded)).toEqual({
      facts: floor([H1]),
      rest: { repair: { eventId: 'e', attempts: 1 } },
    });
  });

  it('an unusable row is set aside with its reason, never guessed', () => {
    expect(decodeFloorRow(null)).toEqual({ facts: null, rest: {} });
    expect(decodeFloorRow('{')).toMatchObject({ facts: null, discarded: 'unparseable' });
    expect(decodeFloorRow('{"v":2,"f":null}')).toMatchObject({ facts: null, discarded: 'version' });
    expect(decodeFloorRow('{"v":1,"f":{"l":"none","h":["short"],"m":null}}')).toMatchObject({
      facts: null,
      discarded: 'unparseable',
    });
  });
});

describe('content identity', () => {
  it('the tag of the raw text equals the tag of the parsed envelope', () => {
    const payload = 'QUJD'.repeat(20);
    const envelope = { version: '4.0', encryptedPayload: payload, familyId: 'f' };
    expect(contentTagOfText(JSON.stringify(envelope))).toBe(contentTagOfPayload(payload));
    // The file as `fileSync` writes it: pretty-printed.
    expect(contentTagOfText(JSON.stringify(envelope, null, 2))).toBe(contentTagOfPayload(payload));
    expect(contentTagOfText('{"version":"4.0"}')).toBeNull();
    expect(contentTagOfPayload('short')).toBeNull();
  });
});
