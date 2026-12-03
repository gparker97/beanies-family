/**
 * The import read (#94). Two things here are load-bearing and must not drift:
 *
 *  1. `singleEvents=false`. A recurring series has to arrive as ONE master with its
 *     RRULE, or the import creates N copies of a weekly swim lesson.
 *  2. `showDeleted=true` + `eventTypes=default` (the Google import; the calendar file
 *     import's check, `allEventTypes`, sends neither). Google records a REMOVED occurrence
 *     as a separate cancelled instance rather than as an EXDATE on the master, so
 *     without the first the planner cannot tell a clean weekly series from one the
 *     family has been pruning. The second keeps Working Location / OOO / Focus Time
 *     out of the review list.
 *  3. `attendees` is NOT in the field mask. Not requesting the guest list is the
 *     entire mechanism by which other people's email addresses stay out of the
 *     family's encrypted file. A reviewer widening this mask "for completeness"
 *     would silently break a privacy promise, so the test states it as a promise.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createGoogleCalendarClient } from '../googleCalendarClient';
import { type TokenProvider } from '../CalendarClient';

const provider: TokenProvider = {
  async getAccessToken() {
    return 'token-1';
  },
  invalidate() {},
};

function jsonResponse(status: number, body: unknown = {}): Response {
  return { status, ok: status >= 200 && status < 300, json: async () => body } as Response;
}

describe('googleCalendarClient.listEventsForImport', () => {
  beforeEach(() => vi.restoreAllMocks());
  // `restoreAllMocks` does NOT undo `stubGlobal`. Without this the stubbed fetch
  // outlives the file and the next suite to run in this worker talks to it.
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function callOnce(
    body: unknown = { items: [] },
    includeMeetingUrl = false,
    allEventTypes?: boolean
  ) {
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(200, body));
    vi.stubGlobal('fetch', fetchMock);
    const client = createGoogleCalendarClient(provider);
    const { events: out, truncated } = await client.listEventsForImport(
      'conn-1',
      'primary',
      '2026-09-11T00:00:00Z',
      '2027-09-11T00:00:00Z',
      { includeMeetingUrl, ...(allEventTypes !== undefined ? { allEventTypes } : {}) }
    );
    return { out, truncated, url: new URL(String(fetchMock.mock.calls[0][0]), 'https://x') };
  }

  it('does NOT expand recurring events, so a series arrives as one master', async () => {
    const { url } = await callOnce();
    expect(url.searchParams.get('singleEvents')).toBe('false');
  });

  it('NEVER requests attendees', async () => {
    const { url } = await callOnce();
    const fields = url.searchParams.get('fields') ?? '';
    expect(fields).not.toMatch(/attendee/i);
  });

  it('requests exactly the content an activity needs, and nothing more', async () => {
    const { url } = await callOnce();
    const fields = url.searchParams.get('fields') ?? '';
    for (const wanted of [
      'nextPageToken',
      'summary',
      'description',
      'location',
      'start',
      'end',
      'recurrence',
      'recurringEventId',
    ]) {
      expect(fields, `expected ${wanted} in the mask`).toContain(wanted);
    }
    // Booleans about the signed-in user, not identities.
    expect(fields).toContain('organizer(self)');
    expect(fields).toContain('creator(self)');
  });

  it('passes the window through', async () => {
    const { url } = await callOnce();
    expect(url.searchParams.get('timeMin')).toBe('2026-09-11T00:00:00Z');
    expect(url.searchParams.get('timeMax')).toBe('2027-09-11T00:00:00Z');
  });

  it('ASKS FOR deleted items, because that is how Google records a removed occurrence', async () => {
    const { url } = await callOnce();
    expect(url.searchParams.get('showDeleted')).toBe('true');
  });

  it('asks only for real events, not Working Location / OOO / Focus Time', async () => {
    const { url } = await callOnce();
    expect(url.searchParams.get('eventTypes')).toBe('default');
  });

  it('reads every event type and no deleted items for the file import check (allEventTypes)', async () => {
    // A Google export carries out-of-office, focus-time and from-Gmail events; the file
    // import's UID check must see them or it pushes them back as copies. Its planner
    // discards canceled items, and tombstones would only eat into the page cap.
    const { url } = await callOnce({ items: [] }, false, true);
    expect(url.searchParams.has('eventTypes')).toBe(false);
    expect(url.searchParams.has('showDeleted')).toBe(false);
    const off = await callOnce({ items: [] }, false, false);
    expect(off.url.searchParams.getAll('eventTypes')).toEqual(['default']);
    expect(off.url.searchParams.getAll('showDeleted')).toEqual(['true']);
  });

  it("the Google one-time import's request is byte-for-byte what it was before the file check", async () => {
    const mask =
      'nextPageToken,items(id,summary,description,location,start,end,recurrence,status,recurringEventId,organizer(self),creator(self))';
    const expected = new URLSearchParams({
      timeMin: '2026-09-11T00:00:00Z',
      timeMax: '2027-09-11T00:00:00Z',
      singleEvents: 'false',
      showDeleted: 'true',
      eventTypes: 'default',
      maxResults: '250',
      fields: mask,
    }).toString();
    expect((await callOnce()).url.search).toBe(`?${expected}`);
    expect((await callOnce({ items: [] }, false, false)).url.search).toBe(`?${expected}`);
  });

  it('requests and returns the event UID for the file import check only', async () => {
    const { out, url, truncated } = await callOnce(
      {
        items: [
          { id: 'a', iCalUID: 'swim-1@example.test', start: { date: '2026-09-15' } },
          { id: 'b', start: { date: '2026-09-15' } },
        ],
      },
      false,
      true
    );
    expect(url.searchParams.get('fields') ?? '').toContain('iCalUID');
    expect((await callOnce()).url.searchParams.get('fields') ?? '').not.toContain('iCalUID');
    expect(out[0]!.iCalUid).toBe('swim-1@example.test');
    expect(out[1]).not.toHaveProperty('iCalUid');
    expect(truncated).toBe(false);
  });

  it('flattens organizer.self into isOrganizer', async () => {
    const { out } = await callOnce({
      items: [
        { id: 'a', start: { date: '2026-09-15' }, organizer: { self: true } },
        { id: 'b', start: { date: '2026-09-15' }, organizer: { self: false } },
        { id: 'c', start: { date: '2026-09-15' }, creator: { self: true } },
      ],
    });
    expect(out.map((e) => [e.id, e.isOrganizer])).toEqual([
      ['a', true],
      ['b', false],
      ['c', true],
    ]);
  });

  it('drops a cancelled MASTER and an item with no start, without throwing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { out } = await callOnce({
      items: [
        { id: 'ok', start: { date: '2026-09-15' } },
        { id: 'gone', status: 'cancelled', start: { date: '2026-09-15' } },
        { id: 'broken' },
      ],
    });
    expect(out.map((e) => e.id)).toEqual(['ok']);
    // Never a silent drop.
    expect(warn).toHaveBeenCalled();
  });

  it('requests the exact mask in both meeting-link states (#150 P4)', async () => {
    const base =
      'nextPageToken,items(id,summary,description,location,start,end,recurrence,status,recurringEventId,organizer(self),creator(self)';
    expect((await callOnce()).url.searchParams.get('fields')).toBe(`${base})`);
    expect((await callOnce({ items: [] }, true)).url.searchParams.get('fields')).toBe(
      `${base},hangoutLink,conferenceData(entryPoints(entryPointType,uri)))`
    );
    expect((await callOnce({ items: [] }, false, true)).url.searchParams.get('fields')).toBe(
      `${base.replace('items(id,', 'items(id,iCalUID,')})`
    );
  });

  it('with meeting links off, never derives a meetingUrl even if Google sends one', async () => {
    const { out } = await callOnce({
      items: [
        {
          id: 'call',
          start: { date: '2026-09-15' },
          hangoutLink: 'https://meet.google.com/abc-defg-hij',
        },
        { id: 'bad', start: { date: '2026-09-15' }, hangoutLink: 'javascript:alert(1)' },
      ],
    });
    for (const ev of out) {
      expect(ev).not.toHaveProperty('meetingUrl');
      expect(ev).not.toHaveProperty('meetingUrlRejected');
      expect(ev).not.toHaveProperty('hangoutLink');
    }
  });

  it('requests the meeting-link fields and keeps only the derived meetingUrl (#150 P4)', async () => {
    const { out, url } = await callOnce(
      {
        items: [
          {
            id: 'call',
            start: { date: '2026-09-15' },
            hangoutLink: 'https://meet.google.com/abc-defg-hij',
            conferenceData: {
              entryPoints: [{ entryPointType: 'video', uri: 'https://zoom.us/j/123' }],
            },
          },
          { id: 'bad', start: { date: '2026-09-15' }, hangoutLink: 'javascript:alert(1)' },
          // A tombstone is picked explicitly too: nothing raw rides along on it.
          {
            id: 'm_20260922',
            status: 'cancelled',
            recurringEventId: 'm',
            conferenceData: { entryPoints: [{ entryPointType: 'video', uri: 'https://x.test' }] },
          },
        ],
      },
      true
    );
    expect(url.searchParams.get('fields')).toContain(
      'hangoutLink,conferenceData(entryPoints(entryPointType,uri))'
    );
    // The video entry point wins over hangoutLink.
    expect(out[0]!.meetingUrl).toBe('https://zoom.us/j/123');
    expect(out[0]).not.toHaveProperty('conferenceData');
    expect(out[0]).not.toHaveProperty('hangoutLink');
    expect(out[1]).not.toHaveProperty('meetingUrl');
    expect(out[1]!.meetingUrlRejected).toBe(true);
    expect(out[2]).toEqual({
      id: 'm_20260922',
      status: 'cancelled',
      recurringEventId: 'm',
      isOrganizer: false,
    });
  });

  it('KEEPS a cancelled instance, which is the signal an occurrence was removed', async () => {
    const { out } = await callOnce({
      items: [
        { id: 'm', start: { date: '2026-09-15' }, recurrence: ['RRULE:FREQ=WEEKLY'] },
        { id: 'm_20260922', status: 'cancelled', recurringEventId: 'm' },
      ],
    });
    // No `start` on a cancelled instance, and it still has to survive the read:
    // the planner needs its `recurringEventId` to refuse the master.
    expect(out.map((e) => e.id)).toEqual(['m', 'm_20260922']);
  });

  it('pages through nextPageToken', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          nextPageToken: 'p2',
          items: [{ id: 'a', start: { date: '2026-09-15' } }],
        })
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { items: [{ id: 'b', start: { date: '2026-09-16' } }] })
      );
    vi.stubGlobal('fetch', fetchMock);

    const client = createGoogleCalendarClient(provider);
    const { events: out, truncated } = await client.listEventsForImport('c', 'primary', 'a', 'b');

    expect(out.map((e) => e.id)).toEqual(['a', 'b']);
    expect(truncated).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('pageToken=p2');
  });
});

describe('listCalendars carries accessRole for the import chooser', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('passes through the role so read-only feeds can be greyed out', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse(200, {
        items: [
          { id: 'primary', summary: 'Me', primary: true, accessRole: 'owner' },
          { id: 'hols', summary: 'Holidays', accessRole: 'reader' },
        ],
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const out = await createGoogleCalendarClient(provider).listCalendars('c');
    expect(out.map((c) => c.accessRole)).toEqual(['owner', 'reader']);
  });
});
