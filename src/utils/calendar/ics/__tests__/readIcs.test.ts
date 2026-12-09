import { describe, expect, it, vi } from 'vitest';
import { repoFile } from '@/test/repoFile';
import { READ_SLICE_EVENTS } from '@/constants/calendarFileImport';
import type { IcsEvent } from '../parseIcs';
import {
  readIcs,
  readIcsEvents,
  rejectionFor,
  sourceAppFromProdId,
  type ReadIcsMeta,
} from '../readIcs';

const FIXTURES = 'src/utils/calendar/ics/__tests__/fixtures';
const OPTS = { homeZone: 'America/New_York', familyId: 'fam-1' };

function manyEvents(n: number): string {
  const lines = ['BEGIN:VCALENDAR', 'PRODID:-//Example//EN'];
  for (let i = 0; i < n; i++) {
    lines.push('BEGIN:VEVENT', `UID:e${i}`, 'DTSTART:20261015T140000Z', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

describe('sourceAppFromProdId', () => {
  it.each([
    ['-//Google Inc//Google Calendar 70.9054//EN', 'google'],
    ['-//Apple Inc.//macOS 15.1//EN', 'apple'],
    ['-//Microsoft Corporation//Outlook 16.0 MIMEDIR//EN', 'outlook'],
    ['-//TimeTree Exporter//example//EN', 'timetree'],
    ['-//Cozi Inc//Cozi Calendar//EN', 'cozi'],
    ['-//Example Corp//Something//EN', 'other'],
    [undefined, 'other'],
  ] as const)('%s -> %s', (prodId, app) => {
    expect(sourceAppFromProdId(prodId)).toBe(app);
  });
});

describe('rejectionFor', () => {
  it('maps every read error onto the four messages', () => {
    expect(rejectionFor('not-calendar')).toBe('not-calendar');
    expect(rejectionFor('empty')).toBe('empty');
    expect(rejectionFor('too-large')).toBe('too-large');
    expect(rejectionFor('too-deep')).toBe('unreadable');
    expect(rejectionFor('unbalanced')).toBe('unreadable');
    expect(rejectionFor('no-crypto')).toBe('unreadable');
    expect(rejectionFor('reader-threw')).toBe('unreadable');
  });
});

describe('readIcs', () => {
  it('reads a fixture end to end with its source app', async () => {
    const r = await readIcs(repoFile(`${FIXTURES}/google-calendar.ics`), OPTS);
    expect(r).toMatchObject({ kind: 'ok', sourceApp: 'google', method: 'PUBLISH', eventCount: 5 });
    // The edited occurrence folds into its series.
    expect(r.kind === 'ok' && r.events).toHaveLength(4);
  });

  it('a calendar with no events is empty', async () => {
    const r = await readIcs(
      'BEGIN:VCALENDAR\r\nPRODID:-//Apple Inc.//x//EN\r\nEND:VCALENDAR',
      OPTS
    );
    expect(r).toEqual({ kind: 'error', error: { kind: 'empty' }, sourceApp: 'apple' });
  });

  it('reader errors carry kind and line, never text', async () => {
    expect(await readIcs('hello there', OPTS)).toEqual({
      kind: 'error',
      error: { kind: 'not-calendar', line: 1 },
    });
    expect(await readIcs(manyEvents(5), { ...OPTS, maxEvents: 4 })).toMatchObject({
      kind: 'error',
      error: { kind: 'too-large' },
    });
  });

  it('yields to the main thread between slices and reports rising progress up to 1', async () => {
    const progress: number[] = [];
    const timeout = vi.spyOn(globalThis, 'setTimeout');
    try {
      const r = await readIcs(manyEvents(READ_SLICE_EVENTS * 3), {
        ...OPTS,
        onProgress: (f) => progress.push(f),
      });
      expect(r.kind).toBe('ok');
      expect(timeout.mock.calls.length).toBeGreaterThanOrEqual(5);
    } finally {
      timeout.mockRestore();
    }
    expect(progress.at(-1)).toBe(1);
    expect(progress.every((p, i) => i === 0 || p >= progress[i - 1]!)).toBe(true);
    expect(progress.every((p) => p >= 0 && p <= 1)).toBe(true);
  });

  it('aborts at the next slice boundary', async () => {
    const controller = new AbortController();
    const r = await readIcs(manyEvents(READ_SLICE_EVENTS * 3), {
      ...OPTS,
      signal: controller.signal,
      onProgress: () => controller.abort(),
    });
    expect(r).toEqual({ kind: 'aborted' });
  });

  it('an already-aborted signal reads nothing', async () => {
    const controller = new AbortController();
    controller.abort();
    expect(await readIcs(manyEvents(1), { ...OPTS, signal: controller.signal })).toEqual({
      kind: 'aborted',
    });
  });

  it('a digest failure is no-crypto', async () => {
    const spy = vi.spyOn(crypto.subtle, 'digest').mockRejectedValue(new Error('no subtle'));
    try {
      expect(await readIcs(manyEvents(2), OPTS)).toEqual({
        kind: 'error',
        error: { kind: 'no-crypto' },
      });
    } finally {
      spy.mockRestore();
    }
  });
});

describe('readIcsEvents', () => {
  /** Tokenizer-shaped one-off events, as the device-calendar adapter builds them. */
  function rawEvents(n: number): IcsEvent[] {
    return Array.from({ length: n }, (_, i) => ({
      line: 0,
      uid: { value: `dev-${i}`, params: {} },
      summary: { value: `Event ${i}`, params: {} },
      dtstart: { value: '20261015T140000', params: { TZID: 'America/New_York' } },
      dtend: { value: '20261015T150000', params: { TZID: 'America/New_York' } },
      rrule: [],
      exdate: [],
      rdate: [],
      exrule: [],
    }));
  }
  const META: ReadIcsMeta = {
    sourceApp: 'apple',
    eventCount: 2,
    incomplete: false,
    skippedLines: 0,
  };

  it('normalises tokenizer-shaped events and returns the meta it was given', async () => {
    const r = await readIcsEvents(rawEvents(2), META, OPTS);
    expect(r).toMatchObject({ kind: 'ok', ...META });
    expect(r.kind === 'ok' && r.events.map((e) => e.summary)).toEqual(['Event 0', 'Event 1']);
  });

  it('reports progress from progressFrom up to 1, rising, yielding between slices', async () => {
    const progress: number[] = [];
    const r = await readIcsEvents(rawEvents(READ_SLICE_EVENTS * 2), META, {
      ...OPTS,
      progressFrom: 0.5,
      onProgress: (f) => progress.push(f),
    });
    expect(r.kind).toBe('ok');
    expect(progress[0]).toBe(0.5);
    expect(progress.at(-1)).toBe(1);
    expect(progress.length).toBeGreaterThan(2);
    expect(progress.every((p, i) => i === 0 || p >= progress[i - 1]!)).toBe(true);
  });

  it('starts its progress at 0 by default', async () => {
    const progress: number[] = [];
    await readIcsEvents(rawEvents(1), META, { ...OPTS, onProgress: (f) => progress.push(f) });
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
  });

  it('an already-aborted signal reads nothing, and an abort mid-read stops at a slice', async () => {
    const before = new AbortController();
    before.abort();
    expect(await readIcsEvents(rawEvents(1), META, { ...OPTS, signal: before.signal })).toEqual({
      kind: 'aborted',
    });

    const during = new AbortController();
    let calls = 0;
    const r = await readIcsEvents(rawEvents(READ_SLICE_EVENTS * 2), META, {
      ...OPTS,
      signal: during.signal,
      onProgress: () => {
        calls += 1;
        if (calls === 2) during.abort();
      },
    });
    expect(r).toEqual({ kind: 'aborted' });
  });

  it('a digest failure is no-crypto', async () => {
    const spy = vi.spyOn(crypto.subtle, 'digest').mockRejectedValue(new Error('no subtle'));
    try {
      expect(await readIcsEvents(rawEvents(2), META, OPTS)).toEqual({
        kind: 'error',
        error: { kind: 'no-crypto' },
      });
    } finally {
      spy.mockRestore();
    }
  });

  it('anything else thrown is reader-threw, with its cause', async () => {
    const boom = new Error('boom');
    const r = await readIcsEvents(rawEvents(1), META, {
      ...OPTS,
      onProgress: () => {
        throw boom;
      },
    });
    expect(r).toEqual({ kind: 'error', error: { kind: 'reader-threw' }, cause: boom });
  });

  it('an empty list is an ok read with no events', async () => {
    expect(await readIcsEvents([], { ...META, eventCount: 0 }, OPTS)).toMatchObject({
      kind: 'ok',
      events: [],
      eventCount: 0,
    });
  });
});
