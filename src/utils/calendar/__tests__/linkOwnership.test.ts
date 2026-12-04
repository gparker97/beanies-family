/**
 * The two predicates that stand between the one-time import (#94) and deleting a
 * family's real Google events.
 */
import { describe, it, expect } from 'vitest';

import {
  beaniesMayDelete,
  beaniesMayPush,
  hashFoldsHomeZone,
  remoteEventIdField,
  remoteEventIdOf,
} from '../linkOwnership';
import type { CalendarEventLink } from '@/types/models';

const link = (origin?: CalendarEventLink['origin']): CalendarEventLink => ({
  id: 'c1:a1',
  connectionId: 'c1',
  activityId: 'a1',
  googleEventId: 'g1',
  lastPushedHash: 'h',
  lastPushedAt: '2026-09-11T00:00:00.000Z',
  origin,
  createdAt: '2026-09-11T00:00:00.000Z',
  updatedAt: '2026-09-11T00:00:00.000Z',
});

describe('beaniesMayDelete', () => {
  it('allows deleting an event beanies created (no origin)', () => {
    expect(beaniesMayDelete(link(undefined))).toBe(true);
  });

  it('REFUSES for an adopted event, because the family had it before beanies did', () => {
    expect(beaniesMayDelete(link('adopted'))).toBe(false);
  });

  it('REFUSES for an external event, which belongs to whoever created it', () => {
    expect(beaniesMayDelete(link('external'))).toBe(false);
  });
});

describe('beaniesMayPush', () => {
  it('allows pushing an event beanies created', () => {
    expect(beaniesMayPush(link(undefined))).toBe(true);
  });

  it('ALLOWS pushing an adopted event, which is the point of adopting it', () => {
    // An adopted event is patched in place, so the family keeps exactly one copy.
    expect(beaniesMayPush(link('adopted'))).toBe(true);
  });

  it('refuses to push an external event', () => {
    expect(beaniesMayPush(link('external'))).toBe(false);
  });
});

describe('the two axes are genuinely independent', () => {
  // If these ever collapse into one boolean, adoption breaks: an adopted event must
  // be writable but not deletable, which a single flag cannot express.
  it('adopted is writable but NOT deletable', () => {
    expect(beaniesMayPush(link('adopted'))).toBe(true);
    expect(beaniesMayDelete(link('adopted'))).toBe(false);
  });
});

describe('hashFoldsHomeZone', () => {
  it('folds for an event beanies created', () => {
    expect(hashFoldsHomeZone(link(undefined))).toBe(true);
  });

  it('folds when there is no link yet (beanies is about to create the event)', () => {
    expect(hashFoldsHomeZone(undefined)).toBe(true);
  });

  it('does NOT fold for an adopted event: a zone-only re-push would rewrite the family’s own event', () => {
    expect(hashFoldsHomeZone(link('adopted'))).toBe(false);
  });

  it('does NOT fold for an external event, which beanies never pushes', () => {
    expect(hashFoldsHomeZone(link('external'))).toBe(false);
  });
});

describe('remoteEventIdOf / remoteEventIdField (#157, D5)', () => {
  it("reads the provider's opaque id from the persisted `googleEventId` field", () => {
    expect(remoteEventIdOf(link())).toBe(link().googleEventId);
  });

  it('writes the same persisted field, and nothing else', () => {
    expect(remoteEventIdField('evt-1')).toEqual({ googleEventId: 'evt-1' });
    expect(Object.keys(remoteEventIdField('evt-1'))).toEqual(['googleEventId']);
  });

  it('round-trips', () => {
    expect(remoteEventIdOf(remoteEventIdField('evt-2'))).toBe('evt-2');
  });
});
