/**
 * `activityIdFromSyncedDescription`, the inverse of the footer `buildEventDescription` writes
 * (plan 2026-12-09 section 5). Every positive case reads the BUILDER's own output, so the two
 * cannot drift apart unnoticed. Also `syncedActivityIdIn`, the family-scoped form of it
 * (plan 2026-12-13 section 1).
 */
import { describe, expect, it } from 'vitest';
import type { FamilyActivity } from '@/types/models';
import { stripHtml } from '../ics/toImportEvents';
import {
  activityIdFromSyncedDescription,
  buildEventDescription,
  SYNCED_MARKER,
  syncedActivityIdIn,
} from '../eventDescription';

const ID = 'a1b2c3d4-e5f6-4789-a0b1-c2d3e4f5a6b7';

function makeActivity(overrides: Partial<FamilyActivity> = {}): FamilyActivity {
  return {
    id: ID,
    title: 'Soccer practice',
    date: '2026-06-10',
    recurrence: 'none',
    category: 'sports',
    feeSchedule: 'none',
    reminderMinutes: 0,
    isActive: true,
    createdBy: 'm0',
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    ...overrides,
  } as FamilyActivity;
}

const SPARSE = makeActivity();
const RICH = makeActivity({
  assigneeIds: ['m1'],
  dropoffMemberId: 'm2',
  instructorName: 'Coach Lee',
  feeAmount: 80,
  feeCurrency: 'SGD',
  link: 'https://club.example.com/soccer?term=2',
  notes: `Bring shin guards\n${SYNCED_MARKER} is how the app labels its events`,
});

const NAMES = new Map([
  ['m1', 'Mia'],
  ['m2', 'Dad'],
]);

const describeFor = (activity: FamilyActivity, appOrigin: string) =>
  buildEventDescription(activity, { memberName: (id) => NAMES.get(id), appOrigin });

describe('activityIdFromSyncedDescription', () => {
  it.each(['https://app.beanies.family', 'http://localhost:5173', 'https://beanies.example.org/'])(
    "reads the id back from the builder's footer (origin %s)",
    (origin) => {
      expect(activityIdFromSyncedDescription(describeFor(SPARSE, origin))).toBe(ID);
      expect(activityIdFromSyncedDescription(describeFor(RICH, origin))).toBe(ID);
    }
  );

  it('tolerates CRLF line ends, padding and trailing blank lines', () => {
    const text = describeFor(RICH, 'https://app.beanies.family');
    const mangled = `${text.replace(/\n/g, '\r\n').replace(SYNCED_MARKER, `  ${SYNCED_MARKER} `)}\r\n\r\n`;
    expect(activityIdFromSyncedDescription(mangled)).toBe(ID);
  });

  it('reads a calendar app that turned the footer into HTML, once stripped as the import does', () => {
    const url = `https://app.beanies.family/activities?activity=${ID}`;
    const html = `Bring shin guards<br><br>${SYNCED_MARKER}<br><a href="${url}">${url}</a>`;
    expect(activityIdFromSyncedDescription(stripHtml(html))).toBe(ID);
  });

  it.each([
    ['nothing', undefined],
    ['an empty text', ''],
    ['no marker', `Notes\nhttps://app.beanies.family/activities?activity=${ID}`],
    ['the marker alone', SYNCED_MARKER],
    [
      'the footer not last',
      `${SYNCED_MARKER}\nhttps://app.beanies.family/activities?activity=${ID}\nAdded later`,
    ],
    ['a last line that is not a URL', `${SYNCED_MARKER}\nactivities?activity=${ID}`],
    ['another path', `${SYNCED_MARKER}\nhttps://app.beanies.family/todo?activity=${ID}`],
    ['another parameter', `${SYNCED_MARKER}\nhttps://app.beanies.family/activities?view=${ID}`],
    ['an empty id', `${SYNCED_MARKER}\nhttps://app.beanies.family/activities?activity=`],
  ])('is null for %s', (_label, text) => {
    expect(activityIdFromSyncedDescription(text)).toBeNull();
  });
});

describe('syncedActivityIdIn', () => {
  const FOOTER = describeFor(RICH, 'https://app.beanies.family');

  it('is the footer id when the family holds that activity', () => {
    expect(syncedActivityIdIn(FOOTER, new Set(['other', ID]))).toBe(ID);
  });

  it('is null when the footer names an activity this family does not hold (another pod)', () => {
    expect(syncedActivityIdIn(FOOTER, new Set(['other']))).toBeNull();
    expect(syncedActivityIdIn(FOOTER, new Set())).toBeNull();
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['an empty text', ''],
    ['the footer not last', `${FOOTER}\nAdded later`],
  ])('is null for %s, even when the set holds the id', (_label, text) => {
    expect(syncedActivityIdIn(text, new Set([ID]))).toBeNull();
  });
});
