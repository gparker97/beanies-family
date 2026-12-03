import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES } from '@/constants/calendarFileImport';
import { decodeCalendarBytes, readCalendarFile } from '../readCalendarFile';

const CAL = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';

function fileOf(bytes: BlobPart, name = 'calendar.ics'): File {
  return new File([bytes], name, { type: '' });
}

function utf16(text: string, littleEndian: boolean): Uint8Array {
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = littleEndian ? 0xff : 0xfe;
  out[1] = littleEndian ? 0xfe : 0xff;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    out[2 + i * 2] = littleEndian ? c & 0xff : c >> 8;
    out[3 + i * 2] = littleEndian ? c >> 8 : c & 0xff;
  }
  return out;
}

describe('readCalendarFile', () => {
  it('reads a calendar by content, whatever the file is called', async () => {
    const r = await readCalendarFile(fileOf(CAL, 'export.txt'));
    expect(r).toEqual({ kind: 'ok', text: CAL, bytes: CAL.length, encoding: 'utf-8' });
  });

  it('accepts leading whitespace before BEGIN:VCALENDAR', async () => {
    expect((await readCalendarFile(fileOf(`\r\n  ${CAL}`))).kind).toBe('ok');
  });

  it('strips a UTF-8 byte-order mark', async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(CAL)]);
    const r = await readCalendarFile(fileOf(bytes));
    expect(r).toMatchObject({ kind: 'ok', text: CAL, encoding: 'utf-8' });
  });

  it('decodes UTF-16 when a UTF-16 byte-order mark says so (both orders)', () => {
    expect(decodeCalendarBytes(utf16(CAL, true))).toMatchObject({
      kind: 'ok',
      text: CAL,
      encoding: 'utf-16le',
    });
    expect(decodeCalendarBytes(utf16(CAL, false))).toMatchObject({
      kind: 'ok',
      text: CAL,
      encoding: 'utf-16be',
    });
  });

  it('bad bytes never fail the read (non-fatal decoder)', () => {
    const bytes = new Uint8Array([...new TextEncoder().encode(CAL), 0xff, 0xfe, 0x80]);
    const r = decodeCalendarBytes(bytes);
    expect(r.kind).toBe('ok');
  });

  it('too large is refused before reading', async () => {
    const big = fileOf('x');
    Object.defineProperty(big, 'size', { value: MAX_FILE_BYTES + 1 });
    let read = false;
    big.arrayBuffer = () => {
      read = true;
      return Promise.resolve(new ArrayBuffer(0));
    };
    expect(await readCalendarFile(big)).toEqual({ kind: 'too-large', bytes: MAX_FILE_BYTES + 1 });
    expect(read).toBe(false);
  });

  it('empty: no bytes, or only whitespace', async () => {
    expect(await readCalendarFile(fileOf(''))).toEqual({ kind: 'empty' });
    expect(await readCalendarFile(fileOf('  \r\n\t'))).toEqual({ kind: 'empty' });
  });

  it('not a calendar: other text, and a zip (Google exports a zip to unzip first)', async () => {
    expect(await readCalendarFile(fileOf('<html><body>hi</body></html>'))).toEqual({
      kind: 'not-calendar',
      looksLikeZip: false,
    });
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    expect(await readCalendarFile(fileOf(zip))).toEqual({
      kind: 'not-calendar',
      looksLikeZip: true,
    });
    // A calendar mentioned later in the text is not a calendar file.
    expect((await readCalendarFile(fileOf(`hello\n${CAL}`))).kind).toBe('not-calendar');
  });

  it('unreadable when the platform refuses the bytes', async () => {
    const f = fileOf(CAL);
    f.arrayBuffer = () => Promise.reject(new Error('NotReadableError'));
    expect(await readCalendarFile(f)).toEqual({ kind: 'unreadable', errorCode: 'read-failed' });
  });
});
