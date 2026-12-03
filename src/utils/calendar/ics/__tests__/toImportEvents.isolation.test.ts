import { describe, expect, it, vi } from 'vitest';
import { parseIcs } from '../parseIcs';
import { ImportIdError, toImportEvents } from '../toImportEvents';

// Make the shared converter THROW for one specific date, to prove a throw inside one
// VEVENT is contained to that event (the per-event try/catch), not just a null return.
vi.mock('../../activityToGoogleEvent', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../activityToGoogleEvent')>();
  return {
    ...real,
    googleTimesToActivityFields: (...args: Parameters<typeof real.googleTimesToActivityFields>) => {
      if (args[0]?.dateTime?.startsWith('2026-01-13')) throw new Error('boom');
      return real.googleTimesToActivityFields(...args);
    },
  };
});

const text = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT',
  'UID:explodes',
  'DTSTART:20260113T100000Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:fine',
  'DTSTART:20260114T100000Z',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

function events() {
  const parsed = parseIcs(text, { maxEvents: 10 });
  if (parsed.kind !== 'ok') throw new Error('parse');
  return parsed.events;
}

describe('toImportEvents: isolation', () => {
  it('an event whose conversion throws is counted as unreadable times; the rest import', async () => {
    const out = await toImportEvents(events(), { homeZone: 'UTC', familyId: 'f' });
    expect(out.map((e) => [e.uid, e.problem])).toEqual([
      ['explodes', 'unreadable-times'],
      ['fine', undefined],
    ]);
    expect(out[0]!.activityId).toMatch(/^[0-9a-f]{8}-/);
  });

  it('a digest failure rejects with ImportIdError (classified as no-crypto upstream)', async () => {
    const spy = vi.spyOn(crypto.subtle, 'digest').mockRejectedValue(new Error('no subtle'));
    try {
      await expect(
        toImportEvents(events(), { homeZone: 'UTC', familyId: 'f' })
      ).rejects.toBeInstanceOf(ImportIdError);
    } finally {
      spy.mockRestore();
    }
  });
});
