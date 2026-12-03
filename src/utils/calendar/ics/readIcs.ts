/**
 * Read calendar text into {@link ImportEvent}s on the MAIN thread, in time slices: the
 * tokenizer and the normaliser both hand control back to the event loop every
 * `READ_SLICE_EVENTS` events, so a 10 MB file never freezes the app. One execution path, no
 * worker, so there is no fallback, retry or crash handling to maintain (the plan's P0 spike
 * adds a worker only if one slice exceeds 50 ms).
 *
 * Pure apart from yielding: no logging. Every outcome is a typed result the caller maps to a
 * message and a log event; an error carries a kind and (for a reader error) a line number,
 * never file text.
 */

import { MAX_FILE_EVENTS, READ_SLICE_EVENTS } from '@/constants/calendarFileImport';
import { scanIcs, type IcsEvent, type IcsReadErrorKind } from './parseIcs';
import type { CalendarFileRejection } from './readCalendarFile';
import { ImportIdError, toImportEvents, type ImportEvent } from './toImportEvents';

/** Where the file came from, as a fixed enum safe to log (`detail` on `file_read`). */
export type SourceApp = 'google' | 'apple' | 'outlook' | 'timetree' | 'cozi' | 'other';

/** The exporting app, from the calendar's PRODID. Order matters: specific names first. */
export function sourceAppFromProdId(prodId: string | undefined): SourceApp {
  const p = (prodId ?? '').toLowerCase();
  if (p.includes('timetree')) return 'timetree';
  if (p.includes('cozi')) return 'cozi';
  if (p.includes('google')) return 'google';
  if (p.includes('apple')) return 'apple';
  if (p.includes('microsoft') || p.includes('outlook')) return 'outlook';
  return 'other';
}

export type ReadIcsErrorKind =
  | IcsReadErrorKind
  /** A well-formed calendar with no VEVENT at all. */
  | 'empty'
  /** `crypto.subtle` failed, so no id could be derived (`error_code: 'no-crypto'`). */
  | 'no-crypto'
  /** Anything else thrown while reading; `cause` holds it for the caller's report. */
  | 'reader-threw';

export type ReadIcsResult =
  | {
      kind: 'ok';
      events: ImportEvent[];
      prodId?: string;
      sourceApp: SourceApp;
      method?: string;
      /** VEVENT components in the file (before edits were folded into their series). */
      eventCount: number;
      /** The file ended inside an open component; completed events were kept. */
      incomplete: boolean;
      /** Content lines skipped as unsplittable. */
      skippedLines: number;
    }
  | { kind: 'aborted' }
  | {
      kind: 'error';
      error: { kind: ReadIcsErrorKind; line?: number };
      sourceApp?: SourceApp;
      cause?: unknown;
    };

export interface ReadIcsOptions {
  homeZone: string;
  familyId: string;
  /** Overall progress, 0 to 1: the first half is tokenizing, the second normalising. */
  onProgress?: (fraction: number) => void;
  /** Aborting resolves `{ kind: 'aborted' }` at the next slice boundary. */
  signal?: AbortSignal;
  /** Override the event limit (tests). Defaults to `MAX_FILE_EVENTS`. */
  maxEvents?: number;
}

/** Thrown at a slice boundary when the signal has fired; caught below as `aborted`. */
class ReadAborted extends Error {
  constructor() {
    super('calendar file read aborted');
    this.name = 'ReadAborted';
  }
}

const yieldToEventLoop = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** Map a read error to the message the person sees. */
export function rejectionFor(kind: ReadIcsErrorKind): CalendarFileRejection {
  if (kind === 'not-calendar' || kind === 'too-large' || kind === 'empty') return kind;
  return 'unreadable';
}

export async function readIcs(text: string, options: ReadIcsOptions): Promise<ReadIcsResult> {
  const { signal, onProgress } = options;
  const checkpoint = async (fraction: number): Promise<void> => {
    if (signal?.aborted) throw new ReadAborted();
    onProgress?.(Math.max(0, Math.min(1, fraction)));
    await yieldToEventLoop();
    if (signal?.aborted) throw new ReadAborted();
  };

  try {
    if (signal?.aborted) return { kind: 'aborted' };
    const cursor = { pos: 0, len: text.length };
    const scan = scanIcs(text, { maxEvents: options.maxEvents ?? MAX_FILE_EVENTS, cursor });
    const raw: IcsEvent[] = [];
    let end;
    for (;;) {
      const step = scan.next();
      if (step.done) {
        end = step.value;
        break;
      }
      raw.push(step.value);
      if (raw.length % READ_SLICE_EVENTS === 0) {
        await checkpoint(cursor.len ? (0.5 * cursor.pos) / cursor.len : 0);
      }
    }
    if (end.kind === 'error') {
      return { kind: 'error', error: { kind: end.error.kind, line: end.error.line } };
    }
    const sourceApp = sourceAppFromProdId(end.prodId);
    if (end.eventCount === 0) return { kind: 'error', error: { kind: 'empty' }, sourceApp };
    await checkpoint(0.5);

    const events = await toImportEvents(raw, {
      homeZone: options.homeZone,
      familyId: options.familyId,
      method: end.method,
      onSlice: (done, total) => checkpoint(0.5 + (total ? (0.5 * done) / total : 0.5)),
    });
    onProgress?.(1);
    return {
      kind: 'ok',
      events,
      ...(end.prodId ? { prodId: end.prodId } : {}),
      sourceApp,
      ...(end.method ? { method: end.method } : {}),
      eventCount: end.eventCount,
      incomplete: end.incomplete,
      skippedLines: end.skippedLines,
    };
  } catch (err) {
    if (err instanceof ReadAborted) return { kind: 'aborted' };
    if (err instanceof ImportIdError) return { kind: 'error', error: { kind: 'no-crypto' } };
    return { kind: 'error', error: { kind: 'reader-threw' }, cause: err };
  }
}
