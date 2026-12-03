/**
 * Read a chosen file into text for the calendar file import, deciding by CONTENT (never by
 * extension or MIME type, which phones report unreliably). Pure apart from reading the
 * `File`; no logging. The caller maps each result to its message and its `file_rejected`
 * `error_code`.
 *
 * Steps: size check before reading; bytes; decode without ever throwing on bad bytes
 * (`TextDecoder` non-fatal: a stray byte becomes U+FFFD rather than failing the import),
 * UTF-8 by default with its BOM stripped, UTF-16 when a UTF-16 BOM says so; then a sniff for
 * `BEGIN:VCALENDAR` after leading whitespace.
 *
 * "empty" here means a file with no text at all. A real calendar that holds zero VEVENTs is
 * decided after parsing: `readIcs` returns `{ kind: 'error', error: { kind: 'empty' } }`.
 */

import { MAX_FILE_BYTES } from '@/constants/calendarFileImport';

/** The four things the person can be told about a file that will not import. */
export type CalendarFileRejection = 'not-calendar' | 'empty' | 'too-large' | 'unreadable';

export type ReadCalendarFileResult =
  | { kind: 'ok'; text: string; bytes: number; encoding: 'utf-8' | 'utf-16le' | 'utf-16be' }
  | { kind: 'too-large'; bytes: number }
  | { kind: 'empty' }
  /** `looksLikeZip`: a zip (Google's export) was chosen; the message says to unzip it first. */
  | { kind: 'not-calendar'; looksLikeZip: boolean }
  /** `read-failed`: the bytes could not be read (a cloud placeholder, revoked permission).
   *  `decode-failed`: this engine has no decoder for the file's encoding. */
  | { kind: 'unreadable'; errorCode: 'read-failed' | 'decode-failed' };

/** How far into the text the `BEGIN:VCALENDAR` sniff looks. */
const SNIFF_CHARS = 1024;

function encodingOf(bytes: Uint8Array): 'utf-8' | 'utf-16le' | 'utf-16be' {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  return 'utf-8';
}

/** Decode `bytes` as calendar text. Pure; exported for tests. */
export function decodeCalendarBytes(
  bytes: Uint8Array
): Exclude<ReadCalendarFileResult, { kind: 'too-large' }> {
  if (bytes.length === 0) return { kind: 'empty' };
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return { kind: 'not-calendar', looksLikeZip: true };
  }
  const encoding = encodingOf(bytes);
  let text: string;
  try {
    // Non-fatal, and the decoder consumes a matching BOM itself (`ignoreBOM` is false).
    text = new TextDecoder(encoding, { fatal: false }).decode(bytes);
  } catch {
    // Only reachable when the engine has no decoder for the label (RangeError): classified.
    return { kind: 'unreadable', errorCode: 'decode-failed' };
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (text.trim() === '') return { kind: 'empty' };
  if (!/^\s*BEGIN:VCALENDAR/i.test(text.slice(0, SNIFF_CHARS))) {
    return { kind: 'not-calendar', looksLikeZip: false };
  }
  return { kind: 'ok', text, bytes: bytes.length, encoding };
}

/** Read and check a chosen file. Never rejects. */
export async function readCalendarFile(file: File): Promise<ReadCalendarFileResult> {
  if (file.size > MAX_FILE_BYTES) return { kind: 'too-large', bytes: file.size };
  if (file.size === 0) return { kind: 'empty' };
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    // Classified: the platform refused the bytes (cloud placeholder, revoked permission).
    return { kind: 'unreadable', errorCode: 'read-failed' };
  }
  if (buffer.byteLength > MAX_FILE_BYTES) return { kind: 'too-large', bytes: buffer.byteLength };
  return decodeCalendarBytes(new Uint8Array(buffer));
}
