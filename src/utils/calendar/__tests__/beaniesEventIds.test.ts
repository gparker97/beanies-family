/**
 * The beanies-origin event ids (plan 2026-11-17, A4): the derived id of every
 * activity PLUS every link's remote id, so pushed, adopted and imported events are
 * all recognised. Before this, the clash nudge only knew the derived ids, so an
 * adopted event (a foreign Google id) could clash with its own activity.
 *
 * Since #157 the derivation rules come in as a parameter (one per provider that derives
 * its ids), so this pure module never imports a provider.
 */
import { describe, it, expect, vi } from 'vitest';
import { beaniesEventIds } from '../beaniesEventIds';
import type { OwnEventIds } from '@/services/calendar/providers/types';
import {
  deterministicEventId,
  isDeterministicEventId,
} from '@/services/calendar/providers/google/deterministicEventId';

const GOOGLE: OwnEventIds = { derive: deterministicEventId, isDerived: isDeterministicEventId };

describe('beaniesEventIds', () => {
  it('holds the deterministic id of every activity', () => {
    const ids = beaniesEventIds(['11111111-2222-3333-4444-555555555555'], [], [GOOGLE]);
    expect(ids).toEqual(new Set([deterministicEventId('11111111-2222-3333-4444-555555555555')]));
  });

  it('adds every link id: pushed, adopted, imported and instance ids', () => {
    const ids = beaniesEventIds(
      [],
      [
        { googleEventId: 'bpushedmaster' },
        { googleEventId: 'familys-own-adopted-event' },
        { googleEventId: 'imported-invitee-event' },
        { googleEventId: 'bseries_20261120T150000Z' },
      ],
      [GOOGLE]
    );
    expect([...ids].sort()).toEqual(
      [
        'bpushedmaster',
        'bseries_20261120T150000Z',
        'familys-own-adopted-event',
        'imported-invitee-event',
      ].sort()
    );
  });

  it('skips a blank activity id and hands it to onInvalid instead of throwing', () => {
    const onInvalid = vi.fn();
    const ids = beaniesEventIds(['', 'abcdef01'], [{ googleEventId: '' }], [GOOGLE], onInvalid);
    expect(ids).toEqual(new Set([deterministicEventId('abcdef01')]));
    expect(onInvalid).toHaveBeenCalledTimes(1);
    expect(onInvalid.mock.calls[0]![0]).toBe('');
  });

  it('without onInvalid a blank id is still skipped, never thrown', () => {
    expect(() => beaniesEventIds(['  '], [], [GOOGLE])).not.toThrow();
  });

  it('with no deriving provider, only the links count', () => {
    expect(beaniesEventIds(['abcdef01'], [{ googleEventId: 'evt-1' }], [])).toEqual(
      new Set(['evt-1'])
    );
  });

  it("adds every rule's derived id, and reports an invalid activity id once", () => {
    const other: OwnEventIds = {
      derive: (id) => {
        if (!id.trim()) throw new Error('blank');
        return `x-${id}`;
      },
      isDerived: (id) => id.startsWith('x-'),
    };
    const onInvalid = vi.fn();
    const ids = beaniesEventIds(['abcdef01', ''], [], [GOOGLE, other], onInvalid);
    expect(ids).toEqual(new Set([deterministicEventId('abcdef01'), 'x-abcdef01']));
    expect(onInvalid).toHaveBeenCalledTimes(1);
  });
});
