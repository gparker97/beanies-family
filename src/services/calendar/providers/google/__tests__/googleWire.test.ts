// `googleWire` (#157): the neutral body ↔ Google JSON mapping, both directions. The OUT
// direction is asserted as RAW JSON strings, because the key order is part of the bytes
// Google receives (the golden wire tests pin the same bytes end to end).
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { CalendarEventBody } from '@/services/calendar/CalendarClient';
import {
  GOOGLE_CANCEL_INSTANCE_BODY,
  googlePrivacy,
  toEventTimes,
  toGoogleInstanceBody,
  toGoogleResource,
  toSourceEvents,
  toViewSourceEvents,
} from '../googleWire';

const TIMED: CalendarEventBody = {
  summary: 'Swim',
  description: 'Bring goggles',
  location: 'Pool',
  start: { dateTime: '2026-06-10T09:00:00', timeZone: 'Asia/Singapore' },
  end: { dateTime: '2026-06-10T10:00:00', timeZone: 'Asia/Singapore' },
  recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=WE'],
};

afterEach(() => vi.restoreAllMocks());

describe('googleWire OUT: neutral body → Google resource', () => {
  it('builds the resource in the order Google has always received it', () => {
    expect(JSON.stringify(toGoogleResource(TIMED))).toBe(
      '{"summary":"Swim","description":"Bring goggles",' +
        '"start":{"dateTime":"2026-06-10T09:00:00","timeZone":"Asia/Singapore"},' +
        '"end":{"dateTime":"2026-06-10T10:00:00","timeZone":"Asia/Singapore"},' +
        '"recurrence":["RRULE:FREQ=WEEKLY;BYDAY=WE"],' +
        '"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed","location":"Pool"}'
    );
  });

  it('keeps `recurrence: []` on a single event (so a patch clears a stale rule) and omits an absent location', () => {
    const body: CalendarEventBody = {
      summary: 'Dentist',
      start: { date: '2026-06-10' },
      end: { date: '2026-06-11' },
      recurrence: [],
    };
    expect(JSON.stringify(toGoogleResource(body))).toBe(
      '{"summary":"Dentist","start":{"date":"2026-06-10"},"end":{"date":"2026-06-11"},' +
        '"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}'
    );
  });

  it('the insert body puts the id first, then the resource', () => {
    expect(JSON.stringify({ id: 'b0123', ...toGoogleResource(TIMED) })).toMatch(
      /^\{"id":"b0123","summary":"Swim","description":"Bring goggles","start":/
    );
  });

  it('an instance body carries no `recurrence` at all (Google 400s on its presence)', () => {
    const { recurrence: _r, ...occurrence } = TIMED;
    expect(JSON.stringify(toGoogleInstanceBody(occurrence))).toBe(
      '{"summary":"Swim","description":"Bring goggles",' +
        '"start":{"dateTime":"2026-06-10T09:00:00","timeZone":"Asia/Singapore"},' +
        '"end":{"dateTime":"2026-06-10T10:00:00","timeZone":"Asia/Singapore"},' +
        '"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed","location":"Pool"}'
    );
  });

  it('a body that still carries `recurrence` never leaks it onto an instance', () => {
    expect(JSON.stringify(toGoogleInstanceBody(TIMED))).not.toContain('recurrence');
  });

  it('the cancel body is exactly {"status":"cancelled"}', () => {
    expect(JSON.stringify(GOOGLE_CANCEL_INSTANCE_BODY)).toBe('{"status":"cancelled"}');
  });
});

describe('googleWire IN: Google items → neutral events', () => {
  it('times: renames recurringEventId to seriesId and maps transparency', () => {
    const [time] = toEventTimes(
      [
        {
          id: 'i1',
          recurringEventId: 'm1',
          transparency: 'transparent',
          start: { dateTime: '2026-06-10T09:00:00Z' },
          end: { dateTime: '2026-06-10T10:00:00Z' },
        },
      ],
      'primary'
    );
    expect(time).toEqual({
      id: 'i1',
      seriesId: 'm1',
      startMs: Date.parse('2026-06-10T09:00:00Z'),
      endMs: Date.parse('2026-06-10T10:00:00Z'),
      transparent: true,
    });
  });

  it('times: warns (word for word) and skips a malformed item', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(toEventTimes([{ id: 'bad' }], 'cal-1')).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      '[calendarClash] events.list item has no usable start/end; skipping',
      { calendarId: 'cal-1', eventId: 'bad' }
    );
  });

  it('import: maps iCalUID to uid, recurringEventId to seriesId, and organizer to isOrganizer', () => {
    const [event] = toSourceEvents(
      [
        {
          id: 'e1',
          iCalUID: 'swim-1@example.test',
          recurringEventId: 'm1',
          summary: 'Swim',
          start: { date: '2026-06-10' },
          end: { date: '2026-06-11' },
          status: 'confirmed',
          creator: { self: true },
        },
      ],
      'primary',
      false
    );
    expect(event).toEqual({
      id: 'e1',
      summary: 'Swim',
      description: undefined,
      location: undefined,
      start: { date: '2026-06-10' },
      end: { date: '2026-06-11' },
      recurrence: undefined,
      status: 'confirmed',
      seriesId: 'm1',
      isOrganizer: true,
      uid: 'swim-1@example.test',
    });
  });

  it('import: keeps a cancelled instance as a bare tombstone, drops a cancelled master', () => {
    const out = toSourceEvents(
      [
        { id: 'gone', status: 'cancelled' },
        { id: 'm_1', status: 'cancelled', recurringEventId: 'm', summary: 'x' },
      ],
      'primary',
      true
    );
    expect(out).toEqual([{ id: 'm_1', status: 'cancelled', seriesId: 'm', isOrganizer: false }]);
  });

  it('import: warns (word for word) and skips an item with no start', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(toSourceEvents([{ id: 'broken' }], 'cal-1', false)).toEqual([]);
    expect(warn).toHaveBeenCalledWith('[calendarImport] events.list item has no start; skipping', {
      calendarId: 'cal-1',
      eventId: 'broken',
    });
  });

  it('view: renames to the neutral fields and keeps nothing else', () => {
    const [event] = toViewSourceEvents(
      [
        {
          id: 'v1',
          recurringEventId: 'm1',
          status: 'confirmed',
          eventType: 'default',
          summary: 'Lunch',
          location: 'Cafe',
          start: { dateTime: '2026-06-10T12:00:00Z' },
          end: { dateTime: '2026-06-10T13:00:00Z' },
          transparency: 'opaque',
          visibility: 'default',
          htmlLink: 'https://calendar.google.com/event?eid=v1',
        },
      ],
      false
    );
    expect(event).toEqual({
      id: 'v1',
      seriesId: 'm1',
      status: 'confirmed',
      summary: 'Lunch',
      location: 'Cafe',
      start: { dateTime: '2026-06-10T12:00:00Z' },
      end: { dateTime: '2026-06-10T13:00:00Z' },
      transparent: false,
      privacy: 'default',
      webLink: 'https://calendar.google.com/event?eid=v1',
    });
  });

  it('view: a meeting link is derived only when asked', () => {
    const item = { id: 'v1', hangoutLink: 'https://meet.google.com/abc-defg-hij' };
    expect(toViewSourceEvents([item], false)[0]).not.toHaveProperty('meetingUrl');
    expect(toViewSourceEvents([item], true)[0]!.meetingUrl).toBe(
      'https://meet.google.com/abc-defg-hij'
    );
  });

  it.each([
    [undefined, undefined, 'default'],
    ['default', 'fromGmail', 'default'],
    ['public', 'default', 'default'],
    ['private', 'default', 'private'],
    ['confidential', undefined, 'private'],
    ['private', 'fromGmail', 'private-auto'],
    ['confidential', 'fromGmail', 'private-auto'],
  ] as const)('privacy: visibility %s + eventType %s → %s', (visibility, eventType, privacy) => {
    expect(googlePrivacy({ visibility, eventType })).toBe(privacy);
  });
});
