/**
 * The calendar file import's planner (plan 2026-12-03, Testing Plan item 2). Events come
 * through the REAL reader (`readIcs` + `applyRange`) from hand-written, invented calendar
 * text, so these tests exercise the shapes the planner actually receives.
 */
import { describe, expect, it } from 'vitest';
import { readIcs } from '../ics/readIcs';
import { applyRange, type RangedImportEvent } from '../ics/toImportEvents';
import {
  activityCount,
  buildChildDraft,
  finalizeCandidates,
  planFileImport,
  rangeStartYmd,
  remoteCheckWindow,
  suggestedFileCategory,
  type PlanFileImportInput,
} from '../planFileImport';
import { computePushHash } from '../activityEventBody';
import { buildEventDescription } from '../eventDescription';
import {
  deterministicEventId,
  isDeterministicEventId,
} from '@/services/calendar/providers/google/deterministicEventId';
import { planReconcile } from '../reconcilePlan';
import { NOTES_MAX_CHARS } from '@/constants/calendarFileImport';
import type { SourceEvent } from '@/services/calendar/CalendarClient';
import type { CalendarEventLink, CreateFamilyActivityInput, FamilyActivity } from '@/types/models';
import type { FinalizedCandidate } from '../planFileImport';
import { TEST_HASH_CTX } from './helpers/hashContext';

const ZONE = 'UTC';
const FAMILY = 'fam-test';
const RANGE_START = '2026-01-01';

async function eventsFrom(vevents: string[][], rangeStart = RANGE_START) {
  const lines = ['BEGIN:VCALENDAR', 'PRODID:-//Example Corp//Test//EN'];
  for (const v of vevents) lines.push('BEGIN:VEVENT', ...v, 'END:VEVENT');
  lines.push('END:VCALENDAR');
  const r = await readIcs(lines.join('\r\n'), { homeZone: ZONE, familyId: FAMILY });
  if (r.kind !== 'ok') throw new Error(`read failed: ${JSON.stringify(r)}`);
  return applyRange(r.events, rangeStart, ZONE);
}

function input(
  events: RangedImportEvent[],
  over: Partial<PlanFileImportInput> = {}
): PlanFileImportInput {
  return {
    events,
    existingActivityIds: new Set(),
    existingLinks: [],
    remoteEventsByConnection: {},
    defaults: { memberId: 'm-me', homeTimeZone: ZONE },
    ownEventIdRules: [{ derive: deterministicEventId, isDerived: isDeterministicEventId }],
    ...over,
  };
}

const ONE_OFF = (uid: string, title: string, day = '20260310') => [
  `UID:${uid}`,
  `SUMMARY:${title}`,
  `DTSTART:${day}T150000Z`,
  `DTEND:${day}T160000Z`,
];

const remote = (over: Partial<SourceEvent>): SourceEvent => ({
  id: 'g-1',
  isOrganizer: true,
  start: { dateTime: '2026-03-10T15:00:00Z' },
  ...over,
});

describe('rangeStartYmd', () => {
  it.each([
    ['2026-12-03', 3, '2026-09-03'],
    ['2026-12-03', 6, '2026-06-03'],
    ['2026-12-03', 9, '2026-03-03'],
    ['2026-12-03', 12, '2025-12-03'],
    ['2026-05-31', 3, '2026-02-28'],
    ['2028-05-31', 3, '2028-02-29'],
    ['2026-01-15', 3, '2025-10-15'],
  ])('%s minus %i months is %s', (today, months, want) => {
    expect(rangeStartYmd(today, months)).toBe(want);
  });
});

describe('planFileImport: candidates and ranges', () => {
  it('offers a one-time event in range, with a guessed category and Everyone', async () => {
    const events = await eventsFrom([ONE_OFF('soccer-1@example.test', 'Soccer practice')]);
    const plan = planFileImport(input(events));
    expect(plan.candidates).toHaveLength(1);
    const c = plan.candidates[0]!;
    expect(c.key).toBe(events[0]!.activityId);
    expect(c.draft).toMatchObject({
      title: 'Soccer practice',
      date: '2026-03-10',
      startTime: '15:00',
      endTime: '16:00',
      recurrence: 'none',
      assigneeIds: [],
      createdBy: 'm-me',
      isActive: true,
    });
    expect(c.suggestedCategory).toBe(suggestedFileCategory('Soccer practice'));
    expect(c.suggestedCategory).not.toBe('other_activity');
    expect(c.draft.category).toBe(c.suggestedCategory);
    expect(c.links).toEqual([]);
  });

  it('never applies an occasion category, and falls back to Other', () => {
    expect(suggestedFileCategory("Grandma's birthday")).toBe('other_activity');
    expect(suggestedFileCategory('Qwzx plinth')).toBe('other_activity');
    expect(suggestedFileCategory('')).toBe('other_activity');
  });

  it('counts a past one-time event before the range as out of range', async () => {
    const events = await eventsFrom([ONE_OFF('old@example.test', 'Old thing', '20251010')]);
    const plan = planFileImport(input(events));
    expect(plan.candidates).toHaveLength(0);
    expect(plan.outOfRange).toBe(1);
  });

  it('look-back decides what a past event is offered under', async () => {
    const vevents = [ONE_OFF('mid@example.test', 'Piano', '20260715')];
    const narrow = await eventsFrom(vevents, rangeStartYmd('2026-12-03', 3));
    const wide = await eventsFrom(vevents, rangeStartYmd('2026-12-03', 6));
    expect(planFileImport(input(narrow)).outOfRange).toBe(1);
    expect(planFileImport(input(wide)).candidates).toHaveLength(1);
  });

  it('leaves out a COUNT-ended series that finished before the range', async () => {
    const events = await eventsFrom([
      [
        'UID:swim-done@example.test',
        'SUMMARY:Swim term',
        'DTSTART:20250901T150000Z',
        'DTEND:20250901T160000Z',
        'RRULE:FREQ=WEEKLY;COUNT=5',
      ],
    ]);
    const plan = planFileImport(input(events));
    expect(plan.candidates).toHaveLength(0);
    expect(plan.outOfRange).toBe(1);
  });

  it('brings a series begun years ago in once, re-anchored inside the range', async () => {
    const events = await eventsFrom([
      [
        'UID:swim-long@example.test',
        'SUMMARY:Swim club',
        'DTSTART:20190107T150000Z',
        'DTEND:20190107T160000Z',
        'RRULE:FREQ=WEEKLY;BYDAY=MO',
      ],
    ]);
    const plan = planFileImport(input(events));
    expect(plan.candidates).toHaveLength(1);
    const d = plan.candidates[0]!.draft;
    expect(d.date >= RANGE_START).toBe(true);
    expect(new Date(`${d.date}T00:00:00Z`).getUTCDay()).toBe(1);
    expect(d.rule).toMatchObject({ unit: 'week', interval: 1 });
    expect(d.recurrence).not.toBe('none');
  });

  it('keeps imported notes within the cap', async () => {
    const long = 'x'.repeat(NOTES_MAX_CHARS + 500);
    const events = await eventsFrom([
      [...ONE_OFF('notes@example.test', 'Club night'), `DESCRIPTION:${long}`],
    ]);
    const d = planFileImport(input(events)).candidates[0]!.draft;
    expect(d.notes!.length).toBeLessThanOrEqual(NOTES_MAX_CHARS);
  });
});

describe('planFileImport: override children', () => {
  const SERIES = [
    'UID:lessons@example.test',
    'SUMMARY:Guitar lesson',
    'DTSTART:20260105T150000Z',
    'DTEND:20260105T160000Z',
    'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20260330T235959Z',
    'EXDATE:20260119T150000Z',
  ];
  const EDIT = [
    'UID:lessons@example.test',
    'RECURRENCE-ID:20260126T150000Z',
    'SUMMARY:Guitar lesson (moved)',
    'DTSTART:20260127T170000Z',
    'DTEND:20260127T180000Z',
  ];

  it('writes a skipped date as an inactive child and an edit as a moved child', async () => {
    const events = await eventsFrom([SERIES, EDIT]);
    const plan = planFileImport(input(events));
    expect(plan.candidates).toHaveLength(1);
    const c = plan.candidates[0]!;
    const ev = events[0]!;
    expect(c.children).toHaveLength(2);

    const skip = c.children.find((ch) => ch.kind === 'skip')!;
    expect(skip.id).toBe(ev.skippedActivityIds['2026-01-19']);
    expect(skip.draft).toMatchObject({
      date: '2026-01-19',
      isActive: false,
      recurrence: 'none',
      parentActivityId: c.key,
      title: 'Guitar lesson',
    });
    expect(skip.draft).not.toHaveProperty('rule');
    expect(skip.draft.originalOccurrenceDate).toBeUndefined();

    const edit = c.children.find((ch) => ch.kind === 'edit')!;
    expect(edit.id).toBe(ev.edits[0]!.activityId);
    expect(edit.draft).toMatchObject({
      title: 'Guitar lesson (moved)',
      date: '2026-01-27',
      startTime: '17:00',
      isActive: true,
      parentActivityId: c.key,
      originalOccurrenceDate: '2026-01-26',
      category: c.draft.category,
    });
    expect(edit.draft).not.toHaveProperty('rule');
    expect(activityCount([c])).toBe(3);
  });

  it('skips a child whose id is already in the pod', async () => {
    const events = await eventsFrom([SERIES, EDIT]);
    const skipId = events[0]!.skippedActivityIds['2026-01-19']!;
    const plan = planFileImport(input(events, { existingActivityIds: new Set([skipId]) }));
    expect(plan.candidates[0]!.children.map((c) => c.kind)).toEqual(['edit']);
  });

  it('buildChildDraft clears what the edited occurrence does not have', () => {
    const master = {
      title: 'Camp',
      date: '2026-06-01',
      endDate: '2026-06-03',
      isAllDay: true,
      notes: 'Bring a hat',
      recurrence: 'weekly',
      category: 'other_activity',
      feeSchedule: 'none',
      reminderMinutes: 0,
      isActive: true,
      createdBy: 'm-me',
    } as unknown as CreateFamilyActivityInput;
    const child = buildChildDraft(master, 'master-id', {
      kind: 'edit',
      occurrenceYmd: '2026-06-08',
      overlay: { title: 'Camp', date: '2026-06-08', isAllDay: true },
    });
    expect(child.notes).toBeUndefined();
    expect(child.endDate).toBeUndefined();
    const skip = buildChildDraft(master, 'master-id', {
      kind: 'skip',
      occurrenceYmd: '2026-06-08',
    });
    // A multi-day repeat's skipped occurrence keeps its span.
    expect(skip.endDate).toBe('2026-06-10');
  });
});

describe('planFileImport: already in beanies', () => {
  it('recognises the derived id already in the pod (a second import of the same file)', async () => {
    const events = await eventsFrom([ONE_OFF('again@example.test', 'Dentist')]);
    const plan = planFileImport(
      input(events, { existingActivityIds: new Set([events[0]!.activityId]) })
    );
    expect(plan.candidates).toHaveLength(0);
    expect(plan.alreadyHere.map((r) => r.key)).toEqual([events[0]!.activityId]);
  });

  it('recognises an event this pod pushed (its UID is the deterministic event id)', async () => {
    const ownActivity = '6f1c2b9a-1d2e-4f3a-9b8c-7d6e5f4a3b2c';
    const uid = `${deterministicEventId(ownActivity)}@google.com`;
    const events = await eventsFrom([ONE_OFF(uid, 'Pushed by us')]);
    const plan = planFileImport(input(events, { existingActivityIds: new Set([ownActivity]) }));
    expect(plan.alreadyHere).toHaveLength(1);
    expect(plan.candidates).toHaveLength(0);
  });

  it('recognises an event the Google import linked (the link holds its Google id)', async () => {
    const events = await eventsFrom([ONE_OFF('abc123googleid@google.com', 'Linked before')]);
    const plan = planFileImport(
      input(events, {
        existingActivityIds: new Set(['a-adopted']),
        existingLinks: [
          { googleEventId: 'abc123googleid', activityId: 'a-adopted', origin: 'adopted' },
        ],
      })
    );
    expect(plan.alreadyHere).toHaveLength(1);
  });

  it("offers another pod's pushed event as an ordinary candidate", async () => {
    const otherPods = `${deterministicEventId('0e1d2c3b-4a59-4687-9a1b-2c3d4e5f6071')}@google.com`;
    const events = await eventsFrom([ONE_OFF(otherPods, 'From another family')]);
    const plan = planFileImport(input(events));
    expect(plan.candidates).toHaveLength(1);
  });

  it('lists already-here and cannot-import rows by date then title, like the candidates', async () => {
    // The review groups consecutive rows by month: file order would repeat month headers.
    const events = await eventsFrom([
      ONE_OFF('h-may@example.test', 'Here in May', '20260512'),
      ONE_OFF('h-mar-b@example.test', 'B here in March', '20260310'),
      ONE_OFF('h-mar-a@example.test', 'A here in March', '20260310'),
      ['UID:c-may', 'SUMMARY:Canceled May', 'DTSTART:20260520T150000Z', 'STATUS:CANCELLED'],
      ['UID:c-mar', 'SUMMARY:Canceled March', 'DTSTART:20260320T150000Z', 'STATUS:CANCELLED'],
    ]);
    const here = events.filter((e) => e.uid.startsWith('h-')).map((e) => e.activityId);
    const plan = planFileImport(input(events, { existingActivityIds: new Set(here) }));
    expect(plan.alreadyHere.map((r) => r.draft?.title)).toEqual([
      'A here in March',
      'B here in March',
      'Here in May',
    ]);
    expect(plan.cannot.canceled.map((r) => r.event.summary)).toEqual([
      'Canceled March',
      'Canceled May',
    ]);
  });

  it('keeps the first of two events sharing a UID', async () => {
    const events = await eventsFrom([
      ONE_OFF('dup@example.test', 'First'),
      ONE_OFF('dup@example.test', 'Second', '20260311'),
    ]);
    const plan = planFileImport(input(events));
    expect(plan.candidates.map((c) => c.draft.title)).toEqual(['First']);
    expect(plan.duplicateUids).toBe(1);
  });
});

describe("planFileImport: beanies' footer in the notes (second net, plan 2026-12-09)", () => {
  const OWN = '7c6b5a49-3827-4615-9a0b-1c2d3e4f5a6b';
  /** The description beanies pushed with, escaped as an iCalendar TEXT value. */
  const footerNotes = (activityId: string, origin = 'https://app.beanies.family') =>
    buildEventDescription(
      {
        id: activityId,
        title: 'Swimming',
        date: '2026-03-10',
        notes: 'Goggles, towel',
      } as unknown as FamilyActivity,
      { memberName: () => undefined, appOrigin: origin }
    )
      .replace(/\\/g, '\\\\')
      .replace(/[,;]/g, (c) => `\\${c}`)
      .replace(/\n/g, '\\n');
  const pushed = (uid: string, activityId: string, origin?: string) => [
    ...ONE_OFF(uid, 'Swimming'),
    `DESCRIPTION:${footerNotes(activityId, origin)}`,
  ];

  it('is already here when only the footer names an activity in the pod, and is counted', async () => {
    const events = await eventsFrom([pushed('copied-elsewhere@example.test', OWN)]);
    expect(events[0]!.description).toContain(OWN);
    const plan = planFileImport(input(events, { existingActivityIds: new Set([OWN]) }));
    expect(plan.candidates).toHaveLength(0);
    expect(plan.alreadyHere.map((r) => r.key)).toEqual([events[0]!.activityId]);
    expect(plan.ownByNotes).toBe(1);
  });

  it('accepts a development footer as well as the production one', async () => {
    const events = await eventsFrom([pushed('dev@example.test', OWN, 'http://localhost:5173')]);
    const plan = planFileImport(input(events, { existingActivityIds: new Set([OWN]) }));
    expect(plan.ownByNotes).toBe(1);
  });

  it('offers the event when the footer names an activity the pod does not hold', async () => {
    const events = await eventsFrom([pushed('other-pod@example.test', OWN)]);
    const plan = planFileImport(input(events));
    expect(plan.candidates).toHaveLength(1);
    expect(plan.ownByNotes).toBe(0);
  });

  it('does not count an event another test already recognises', async () => {
    const uid = `${deterministicEventId(OWN)}@google.com`;
    const events = await eventsFrom([pushed(uid, OWN)]);
    const plan = planFileImport(input(events, { existingActivityIds: new Set([OWN]) }));
    expect(plan.alreadyHere).toHaveLength(1);
    expect(plan.ownByNotes).toBe(0);
  });

  it('is 0 on a plan with no footers at all', async () => {
    const events = await eventsFrom([ONE_OFF('plain@example.test', 'Dentist')]);
    expect(planFileImport(input(events)).ownByNotes).toBe(0);
  });
});

describe('planFileImport: remote matches (UID only, always external)', () => {
  it('links a candidate to the event its UID matches, external, never by title', async () => {
    const events = await eventsFrom([
      ONE_OFF('match@example.test', 'Match me'),
      ONE_OFF('nomatch@example.test', 'Same title elsewhere'),
    ]);
    const plan = planFileImport(
      input(events, {
        remoteEventsByConnection: {
          c1: [
            remote({ id: 'g-match', uid: 'match@example.test', summary: 'Match me' }),
            // Same title and time but a different UID: NOT a match.
            remote({ id: 'g-other', uid: 'zzz@example.test', summary: 'Same title elsewhere' }),
          ],
        },
      })
    );
    const byTitle = Object.fromEntries(plan.candidates.map((c) => [c.draft.title, c]));
    expect(byTitle['Match me']!.links).toEqual([
      { connectionId: 'c1', googleEventId: 'g-match', origin: 'external' },
    ]);
    expect(byTitle['Same title elsewhere']!.links).toEqual([]);
    expect(plan.matched).toBe(1);
  });

  it('writes one link per connection that holds the event', async () => {
    const events = await eventsFrom([ONE_OFF('both@example.test', 'In both')]);
    const plan = planFileImport(
      input(events, {
        remoteEventsByConnection: {
          c1: [remote({ id: 'g-a', uid: 'both@example.test' })],
          c2: [remote({ id: 'g-b', uid: 'both@example.test' })],
        },
      })
    );
    expect(plan.candidates[0]!.links).toEqual([
      { connectionId: 'c1', googleEventId: 'g-a', origin: 'external' },
      { connectionId: 'c2', googleEventId: 'g-b', origin: 'external' },
    ]);
  });

  it('ignores modified instances and canceled events', async () => {
    const events = await eventsFrom([ONE_OFF('inst@example.test', 'Instance only')]);
    const plan = planFileImport(
      input(events, {
        remoteEventsByConnection: {
          c1: [
            remote({ id: 'g-i', uid: 'inst@example.test', seriesId: 'g-master' }),
            remote({ id: 'g-x', uid: 'inst@example.test', status: 'cancelled' }),
          ],
        },
      })
    );
    expect(plan.candidates[0]!.links).toEqual([]);
  });

  it('treats a matched remote event that is already linked as already in beanies', async () => {
    const events = await eventsFrom([ONE_OFF('linked@example.test', 'Linked remote')]);
    const plan = planFileImport(
      input(events, {
        existingActivityIds: new Set(['a-live']),
        existingLinks: [{ googleEventId: 'g-linked', activityId: 'a-live', origin: 'external' }],
        remoteEventsByConnection: {
          c1: [remote({ id: 'g-linked', uid: 'linked@example.test' })],
        },
      })
    );
    expect(plan.alreadyHere).toHaveLength(1);
    expect(plan.candidates).toHaveLength(0);
  });

  it('ignores an imported-event link whose activity is gone (a removed import, before reconcile)', async () => {
    // The import was removed: the activity is gone, its `external` link waits for a
    // reconcile to forget it, and the Google event stays. Re-importing the same file must
    // offer the event again, linked to that same Google event.
    const events = await eventsFrom([ONE_OFF('again@example.test', 'Removed then re-imported')]);
    const id = events[0]!.activityId;
    const plan = planFileImport(
      input(events, {
        existingLinks: [{ googleEventId: 'g-again', activityId: id, origin: 'external' }],
        remoteEventsByConnection: {
          c1: [remote({ id: 'g-again', uid: 'again@example.test' })],
        },
      })
    );
    expect(plan.alreadyHere).toHaveLength(0);
    expect(plan.candidates.map((c) => c.links)).toEqual([
      [{ connectionId: 'c1', googleEventId: 'g-again', origin: 'external' }],
    ]);
  });

  it('still honours a beanies-created link whose activity is gone (reconcile will delete it)', async () => {
    // Its Google event is about to be deleted: linking a re-import to it would leave the
    // activity pointing at nothing, so it stays "already here" until reconcile has run.
    const ownActivity = '6f1c2b9a-1d2e-4f3a-9b8c-7d6e5f4a3b2c';
    const pushedId = deterministicEventId(ownActivity);
    const events = await eventsFrom([ONE_OFF(`${pushedId}@google.com`, 'Pushed, then deleted')]);
    const plan = planFileImport(
      input(events, {
        existingLinks: [{ googleEventId: pushedId, activityId: ownActivity }],
      })
    );
    expect(plan.alreadyHere).toHaveLength(1);
  });
});

describe('planFileImport: cannot import and one-time', () => {
  const UNSUPPORTED = (uid: string, start: string) => [
    `UID:${uid}`,
    'SUMMARY:Odd repeat',
    `DTSTART:${start}T150000Z`,
    `DTEND:${start}T160000Z`,
    'RRULE:FREQ=MONTHLY;BYSETPOS=-1;BYDAY=FR',
  ];

  it('groups reasons and counts how many can come in as one-time (start in range only)', async () => {
    const events = await eventsFrom([
      UNSUPPORTED('odd-in@example.test', '20260306'),
      UNSUPPORTED('odd-old@example.test', '20240105'),
      ['UID:nostart@example.test', 'SUMMARY:No start'],
      [...ONE_OFF('gone@example.test', 'Called off'), 'STATUS:CANCELLED'],
    ]);
    const plan = planFileImport(input(events));
    expect(plan.candidates).toHaveLength(0);
    expect(plan.cannot['unsupported-repeat']).toHaveLength(2);
    expect(plan.cannot['no-start']).toHaveLength(1);
    expect(plan.cannot.canceled).toHaveLength(1);
    expect(plan.oneTimeAvailable['unsupported-repeat']).toBe(1);
  });

  it('brings the eligible ones in as one-time events on their original start', async () => {
    const events = await eventsFrom([
      UNSUPPORTED('odd-in@example.test', '20260306'),
      UNSUPPORTED('odd-old@example.test', '20240105'),
    ]);
    const plan = planFileImport(
      input(events, { oneTimeReasons: new Set(['unsupported-repeat'] as const) })
    );
    expect(plan.candidates).toHaveLength(1);
    expect(plan.candidates[0]).toMatchObject({ oneTime: true, children: [] });
    expect(plan.candidates[0]!.draft).toMatchObject({ date: '2026-03-06', recurrence: 'none' });
    expect(plan.candidates[0]!.draft.rule).toBeUndefined();
    expect(plan.cannot['unsupported-repeat']).toHaveLength(1);
    expect(plan.oneTimeAvailable['unsupported-repeat']).toBe(0);
  });
});

describe('finalizeCandidates and remoteCheckWindow', () => {
  it('applies the final category and assignees, stamps importId, hashes from the final draft', async () => {
    const events = await eventsFrom([ONE_OFF('fin@example.test', 'Soccer practice')]);
    const plan = planFileImport(
      input(events, {
        remoteEventsByConnection: { c1: [remote({ id: 'g-fin', uid: 'fin@example.test' })] },
      })
    );
    const c = plan.candidates[0]!;
    const pushHash = { memberName: () => 'Sam', hashZone: 'UTC' };
    const [out] = finalizeCandidates([c], {
      importId: 'imp-1',
      categoryOverrides: { [c.key]: 'music' },
      assigneeIds: ['m-kid'],
      pushHash,
      lastPushedAt: '2026-12-03T00:00:00.000Z',
    });
    const master = out!.entries[0]!;
    expect(master.id).toBe(c.key);
    expect(master.activity).toMatchObject({
      category: 'music',
      assigneeIds: ['m-kid'],
      importId: 'imp-1',
    });
    // External links never fold the home zone (`pushHashContextForLink`).
    const expected = computePushHash(master.activity as never, { ...pushHash, hashZone: '' });
    expect(master.links).toEqual([
      {
        connectionId: 'c1',
        googleEventId: 'g-fin',
        origin: 'external',
        lastPushedHash: expected,
        lastPushedAt: '2026-12-03T00:00:00.000Z',
      },
    ]);
  });

  it('gives every child the importId and the master its final category', async () => {
    const events = await eventsFrom([
      [
        'UID:fin-series@example.test',
        'SUMMARY:Choir',
        'DTSTART:20260105T150000Z',
        'DTEND:20260105T160000Z',
        'RRULE:FREQ=WEEKLY;UNTIL=20260302T235959Z',
        'EXDATE:20260112T150000Z',
      ],
    ]);
    const c = planFileImport(input(events)).candidates[0]!;
    const [out] = finalizeCandidates([c], {
      importId: 'imp-2',
      categoryOverrides: { [c.key]: 'music' },
      assigneeIds: [],
      pushHash: { memberName: () => undefined, hashZone: '' },
      lastPushedAt: '2026-12-03T00:00:00.000Z',
    });
    expect(out!.entries).toHaveLength(2);
    const child = out!.entries[1]!;
    expect(child.activity).toMatchObject({ importId: 'imp-2', category: 'music', isActive: false });
    expect(child.links).toEqual([]);
  });

  it('reads from the day before the range to the day after the latest event (or today)', async () => {
    const events = await eventsFrom([ONE_OFF('w@example.test', 'Far future', '20270415')]);
    const plan = planFileImport(input(events));
    const w = remoteCheckWindow(plan, RANGE_START, '2026-12-03');
    expect(w.timeMin).toBe('2025-12-31T00:00:00.000Z');
    expect(w.timeMax).toBe('2027-04-17T00:00:00.000Z');
    const none = remoteCheckWindow(planFileImport(input([])), RANGE_START, '2026-12-03');
    expect(none.timeMax).toBe('2026-12-05T00:00:00.000Z');
  });
});

describe('what reconcile does with a file import (plan section 3)', () => {
  const STAMP = '2026-01-02T00:00:00.000Z';
  const TODAY = '2026-01-02';

  /** What the repository writes, as reconcile reads it back. */
  function written(out: FinalizedCandidate[]) {
    const activities: FamilyActivity[] = [];
    const links: CalendarEventLink[] = [];
    for (const c of out) {
      for (const e of c.entries) {
        activities.push({
          ...e.activity,
          id: e.id,
          createdAt: STAMP,
          updatedAt: STAMP,
        } as FamilyActivity);
        for (const l of e.links) {
          links.push({
            ...l,
            id: `${l.connectionId}:${e.id}`,
            activityId: e.id,
            createdAt: STAMP,
            updatedAt: STAMP,
          } as CalendarEventLink);
        }
      }
    }
    return { activities, links };
  }

  const SERIES = [
    'UID:recon-series@example.test',
    'SUMMARY:Choir',
    'DTSTART:20260105T150000Z',
    'DTEND:20260105T160000Z',
    'RRULE:FREQ=WEEKLY;UNTIL=20260330T235959Z',
    'EXDATE:20260112T150000Z',
  ];
  const EDIT = [
    'UID:recon-series@example.test',
    'RECURRENCE-ID:20260119T150000Z',
    'SUMMARY:Choir (hall B)',
    'DTSTART:20260119T170000Z',
    'DTEND:20260119T180000Z',
  ];

  it('a matched series and one-off produce zero upserts and zero exceptionUpserts on every connection', async () => {
    const events = await eventsFrom([SERIES, EDIT, ONE_OFF('recon-one@example.test', 'Dentist')]);
    const plan = planFileImport(
      input(events, {
        remoteEventsByConnection: {
          c1: [
            remote({ id: 'g1-series', uid: 'recon-series@example.test' }),
            remote({ id: 'g1-one', uid: 'recon-one@example.test' }),
          ],
          c2: [
            remote({ id: 'g2-series', uid: 'recon-series@example.test' }),
            remote({ id: 'g2-one', uid: 'recon-one@example.test' }),
          ],
        },
      })
    );
    expect(plan.candidates).toHaveLength(2);
    const out = finalizeCandidates(plan.candidates, {
      importId: 'imp-r',
      categoryOverrides: {},
      assigneeIds: [],
      pushHash: TEST_HASH_CTX,
      lastPushedAt: STAMP,
    });
    const { activities, links } = written(out);
    expect(activities.length).toBe(4); // series + skip + edit + one-off
    for (const conn of ['c1', 'c2']) {
      const r = planReconcile(
        activities,
        links.filter((l) => l.connectionId === conn),
        TODAY,
        TEST_HASH_CTX
      );
      expect(r.upserts).toHaveLength(0);
      expect(r.exceptionUpserts).toHaveLength(0);
      expect(r.deletes).toHaveLength(0);
    }
  });

  it('an unmatched candidate IS inserted (it has no link)', async () => {
    const events = await eventsFrom([
      ONE_OFF('recon-match@example.test', 'Matched', '20260310'),
      ONE_OFF('recon-new@example.test', 'Brand new', '20260311'),
    ]);
    const plan = planFileImport(
      input(events, {
        remoteEventsByConnection: {
          c1: [remote({ id: 'g-m', uid: 'recon-match@example.test' })],
        },
      })
    );
    const out = finalizeCandidates(plan.candidates, {
      importId: 'imp-r2',
      categoryOverrides: {},
      assigneeIds: [],
      pushHash: TEST_HASH_CTX,
      lastPushedAt: STAMP,
    });
    const { activities, links } = written(out);
    const r = planReconcile(activities, links, TODAY, TEST_HASH_CTX);
    expect(r.upserts.map((u) => u.activity.title)).toEqual(['Brand new']);
  });
});
