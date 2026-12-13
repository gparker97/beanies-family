/**
 * The stray sweep's pure classifier (plan 2026-12-13 section 3). Every footer is the
 * BUILDER's own output (`buildEventDescription`), so the classifier and the push cannot
 * drift apart unnoticed. Titles and ids are invented.
 */
import { describe, expect, it } from 'vitest';
import type { FamilyActivity } from '@/types/models';
import type { SourceEvent } from '@/services/calendar/CalendarClient';
import { buildEventDescription } from '../eventDescription';
import {
  buildStrayContext,
  classifyFooterEvent,
  planStraySweep,
  sweepDetail,
  type FooterVerdict,
  type StrayContext,
} from '../strayEvents';

const PIANO = '0f1e2d3c-4b5a-4968-8776-655443322110';
const SWIM = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const BAKE_SALE = '9e8d7c6b-5a49-4382-9170-6f5e4d3c2b1a';
const OTHER_POD = '77777777-8888-4999-aaaa-bbbbbbbbbbbb';

const WEEKLY = ['RRULE:FREQ=WEEKLY;BYDAY=SU'];

function makeActivity(overrides: Partial<FamilyActivity>): FamilyActivity {
  return {
    id: PIANO,
    title: 'Robin piano',
    date: '2026-09-06',
    recurrence: 'weekly',
    daysOfWeek: [0],
    category: 'music',
    feeSchedule: 'none',
    reminderMinutes: 0,
    isActive: true,
    createdBy: 'm0',
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    ...overrides,
  } as FamilyActivity;
}

const ACTIVITIES = [
  makeActivity({ id: PIANO, title: 'Robin piano' }),
  makeActivity({ id: SWIM, title: '  Ivy swim club  ', recurrence: 'biweekly' }),
  makeActivity({ id: BAKE_SALE, title: 'School bake sale', recurrence: 'none' }),
];

/** The derived id of PIANO's own event, and an adopted event linked under a sibling connection. */
const OWN_IDS = new Set(['own-derived-piano', 'adopted-swim-sibling']);

const CTX: StrayContext = buildStrayContext(ACTIVITIES, OWN_IDS);

function footerFor(activityId: string, notes?: string): string {
  return buildEventDescription(makeActivity({ id: activityId, notes }), {
    memberName: () => undefined,
    appOrigin: 'https://app.beanies.family',
  });
}

/** A split-off copy of PIANO: every proof holds, so by default it is a stray. */
function ev(overrides: Partial<SourceEvent> = {}): SourceEvent {
  return {
    id: 'g-split-1',
    summary: 'Robin piano',
    description: footerFor(PIANO, 'Bring the green book'),
    start: { dateTime: '2026-10-04T16:00:00+08:00' },
    end: { dateTime: '2026-10-04T17:00:00+08:00' },
    recurrence: WEEKLY,
    isOrganizer: true,
    ...overrides,
  };
}

describe('buildStrayContext', () => {
  it('records the pushed title and whether each activity repeats', () => {
    expect(CTX.activityById.get(PIANO)).toEqual({ title: 'Robin piano', repeats: true });
    expect(CTX.activityById.get(SWIM)).toEqual({ title: '  Ivy swim club  ', repeats: true });
    expect(CTX.activityById.get(BAKE_SALE)).toEqual({ title: 'School bake sale', repeats: false });
    expect(CTX.ownEventIds).toBe(OWN_IDS);
  });
});

describe('classifyFooterEvent: one case per verdict', () => {
  it.each<[FooterVerdict, Partial<SourceEvent>, string | undefined]>([
    ['stray', {}, PIANO],
    ['cancelled', { status: 'cancelled' }, undefined],
    ['instance', { id: 'g-split-1_20261011', seriesId: 'g-split-1' }, undefined],
    ['own', { id: 'own-derived-piano' }, undefined],
    ['own', { id: 'adopted-swim-sibling', description: footerFor(SWIM) }, undefined],
    ['no-footer', { description: 'Bring the green book' }, undefined],
    ['no-footer', { description: undefined }, undefined],
    ['orphan', { description: footerFor(OTHER_POD) }, undefined],
    ['mismatch', { summary: 'Robin piano (moved)' }, PIANO],
    ['not-split', { recurrence: undefined }, PIANO],
    ['not-organizer', { isOrganizer: false }, PIANO],
  ])('%s', (verdict, overrides, activityId) => {
    expect(classifyFooterEvent(ev(overrides), CTX)).toEqual(
      activityId ? { verdict, activityId } : { verdict }
    );
  });

  it('matches the title trimmed on both sides', () => {
    const swimSplit = ev({ summary: 'Ivy swim club ', description: footerFor(SWIM) });
    expect(classifyFooterEvent(swimSplit, CTX)).toEqual({ verdict: 'stray', activityId: SWIM });
  });

  it('treats a missing title as a mismatch', () => {
    expect(classifyFooterEvent(ev({ summary: undefined }), CTX).verdict).toBe('mismatch');
  });

  it('treats an empty repeat list as not a split', () => {
    expect(classifyFooterEvent(ev({ recurrence: [] }), CTX).verdict).toBe('not-split');
  });
});

describe('classifyFooterEvent: the cases the delete proofs exist for', () => {
  it('leaves a hand-copied event whose title was changed (mismatch)', () => {
    const copy = ev({ id: 'g-hand-copy', summary: 'Robin piano exam' });
    expect(classifyFooterEvent(copy, CTX)).toEqual({ verdict: 'mismatch', activityId: PIANO });
  });

  it('leaves an event whose footer names an activity not in this family (orphan)', () => {
    const otherPod = ev({ id: 'g-other-pod', description: footerFor(OTHER_POD) });
    expect(classifyFooterEvent(otherPod, CTX)).toEqual({ verdict: 'orphan' });
  });

  it('leaves a one-off copy of a repeating activity (not-split)', () => {
    const extraSession = ev({ id: 'g-extra-session', recurrence: undefined });
    expect(classifyFooterEvent(extraSession, CTX)).toEqual({
      verdict: 'not-split',
      activityId: PIANO,
    });
  });

  it('leaves a repeating event whose activity does not repeat (not-split)', () => {
    const repeating = ev({
      id: 'g-bake-sale-series',
      summary: 'School bake sale',
      description: footerFor(BAKE_SALE),
    });
    expect(classifyFooterEvent(repeating, CTX)).toEqual({
      verdict: 'not-split',
      activityId: BAKE_SALE,
    });
  });
});

describe('classifyFooterEvent: check order', () => {
  // Each event fails two proofs and must get the EARLIER verdict.
  it.each<[FooterVerdict, Partial<SourceEvent>]>([
    ['cancelled', { status: 'cancelled', seriesId: 'g-split-1' }],
    ['instance', { seriesId: 'own-derived-piano', id: 'own-derived-piano' }],
    ['own', { id: 'own-derived-piano', description: undefined }],
    ['no-footer', { description: 'no footer', summary: 'Something else' }],
    ['orphan', { description: footerFor(OTHER_POD), isOrganizer: false }],
    ['mismatch', { summary: 'Robin piano exam', recurrence: undefined }],
    ['not-split', { recurrence: undefined, isOrganizer: false }],
  ])('%s wins', (verdict, overrides) => {
    expect(classifyFooterEvent(ev(overrides), CTX).verdict).toBe(verdict);
  });
});

describe('planStraySweep', () => {
  const events: SourceEvent[] = [
    ev({ id: 'g-split-1' }),
    ev({ id: 'g-split-2' }),
    ev({ id: 'g-swim-split', summary: 'Ivy swim club', description: footerFor(SWIM) }),
    ev({ id: 'own-derived-piano' }),
    ev({ id: 'g-split-1_20261011', seriesId: 'g-split-1' }),
    ev({ id: 'g-gone', status: 'cancelled' }),
    ev({ id: 'g-dentist', summary: 'Dentist', description: undefined }),
    ev({ id: 'g-other-pod', description: footerFor(OTHER_POD) }),
    ev({ id: 'g-hand-copy', summary: 'Robin piano exam' }),
    ev({ id: 'g-extra-session', recurrence: undefined }),
    ev({ id: 'g-shared', isOrganizer: false }),
  ];

  it('groups several strays of one activity together, in list order', () => {
    const { straysByActivity } = planStraySweep(events, CTX);
    expect([...straysByActivity.keys()]).toEqual([PIANO, SWIM]);
    expect(straysByActivity.get(PIANO)!.map((e) => e.id)).toEqual(['g-split-1', 'g-split-2']);
    expect(straysByActivity.get(SWIM)!.map((e) => e.id)).toEqual(['g-swim-split']);
  });

  it('counts every verdict, zeros included', () => {
    expect(planStraySweep(events, CTX).tally).toEqual({
      stray: 3,
      'no-footer': 1,
      own: 1,
      instance: 1,
      cancelled: 1,
      orphan: 1,
      mismatch: 1,
      'not-split': 1,
      'not-organizer': 1,
    });
    expect(planStraySweep([], CTX).tally).toEqual({
      stray: 0,
      'no-footer': 0,
      own: 0,
      instance: 0,
      cancelled: 0,
      orphan: 0,
      mismatch: 0,
      'not-split': 0,
      'not-organizer': 0,
    });
  });

  it('groups nothing when no event is a stray', () => {
    const { straysByActivity } = planStraySweep(events.slice(3), CTX);
    expect(straysByActivity.size).toBe(0);
  });
});

describe('sweepDetail', () => {
  it('writes the tally with short keys, then the extras in the order given', () => {
    const { tally } = planStraySweep(
      [
        ev(),
        ev({ id: 'g-dentist', description: undefined }),
        ev({ id: 'g-shared', isOrganizer: false }),
      ],
      CTX
    );
    expect(sweepDetail(tally, { conn: 'a1b2', norepair: 0, badid: 2, failed: 1, trunc: 0 })).toBe(
      'scanned=3 stray=1 orphan=0 mismatch=0 notsplit=0 notorg=1 conn=a1b2 norepair=0 badid=2 failed=1 trunc=0'
    );
  });

  it('writes only the tally when there are no extras', () => {
    expect(sweepDetail(planStraySweep([], CTX).tally, {})).toBe(
      'scanned=0 stray=0 orphan=0 mismatch=0 notsplit=0 notorg=0'
    );
  });
});
