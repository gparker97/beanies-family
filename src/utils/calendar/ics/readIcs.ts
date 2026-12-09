/**
 * Read calendar text into {@link ImportEvent}s on the MAIN thread, in time slices: the
 * tokenizer and the normaliser both hand control back to the event loop every
 * `READ_SLICE_EVENTS` events, so a 10 MB file never freezes the app. One execution path, no
 * worker, so there is no fallback, retry or crash handling to maintain (the plan's P0 spike
 * adds a worker only if one slice exceeds 50 ms).
 *
 * Two halves: `readIcs` tokenizes the text, then hands the events to `readIcsEvents`, which
 * normalises them. The device-calendar import (plan 2026-12-09, #160) builds tokenizer-shaped
 * events from EventKit records and calls `readIcsEvents` directly, so both sources share the
 * normaliser, its slicing and its typed failures.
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

/** What a read knows about its events besides the events themselves: everything in an `ok`
 *  result but `kind` and `events`. A file's comes from the tokenizer; the device-calendar
 *  import builds its own. */
export type ReadIcsMeta = Omit<Extract<ReadIcsResult, { kind: 'ok' }>, 'kind' | 'events'>;

export interface ReadIcsEventsOptions extends Omit<ReadIcsOptions, 'maxEvents'> {
  /** Where this step's progress starts (0 to 1); it runs from here to 1. `readIcs` passes
   *  0.5, after tokenizing. Default 0: the events are the whole read. */
  progressFrom?: number;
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

/** A slice boundary: abort check, progress report, a yield to the main thread, abort check. */
function checkpointFor(
  options: Pick<ReadIcsOptions, 'signal' | 'onProgress'>
): (fraction: number) => Promise<void> {
  const { signal, onProgress } = options;
  return async (fraction) => {
    if (signal?.aborted) throw new ReadAborted();
    onProgress?.(Math.max(0, Math.min(1, fraction)));
    await yieldToEventLoop();
    if (signal?.aborted) throw new ReadAborted();
  };
}

/** Whatever a read threw, as its typed result. */
function thrownResult(err: unknown): ReadIcsResult {
  if (err instanceof ReadAborted) return { kind: 'aborted' };
  if (err instanceof ImportIdError) return { kind: 'error', error: { kind: 'no-crypto' } };
  return { kind: 'error', error: { kind: 'reader-threw' }, cause: err };
}

/**
 * The normalising half of a read, shared by the calendar file (`readIcs`) and the
 * device-calendar import (tokenizer-shaped events from `deviceEventsToIcsEvents`):
 * {@link IcsEvent}s become {@link ImportEvent}s in time slices, with the same abort, progress
 * and typed failures (`aborted`, `no-crypto`, `reader-threw`). Never rejects.
 */
export async function readIcsEvents(
  raw: IcsEvent[],
  meta: ReadIcsMeta,
  options: ReadIcsEventsOptions
): Promise<ReadIcsResult> {
  const from = Math.max(0, Math.min(1, options.progressFrom ?? 0));
  const span = 1 - from;
  const checkpoint = checkpointFor(options);
  try {
    await checkpoint(from);
    const events = await toImportEvents(raw, {
      homeZone: options.homeZone,
      familyId: options.familyId,
      method: meta.method,
      onSlice: (done, total) => checkpoint(from + (total ? (span * done) / total : span)),
    });
    options.onProgress?.(1);
    return { kind: 'ok', events, ...meta };
  } catch (err) {
    return thrownResult(err);
  }
}

/** Read calendar text: tokenize (the first half of the progress), then {@link readIcsEvents}. */
export async function readIcs(text: string, options: ReadIcsOptions): Promise<ReadIcsResult> {
  const { signal } = options;
  const checkpoint = checkpointFor(options);
  const raw: IcsEvent[] = [];
  let meta: ReadIcsMeta;
  try {
    if (signal?.aborted) return { kind: 'aborted' };
    const cursor = { pos: 0, len: text.length };
    const scan = scanIcs(text, { maxEvents: options.maxEvents ?? MAX_FILE_EVENTS, cursor });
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
    meta = {
      ...(end.prodId ? { prodId: end.prodId } : {}),
      sourceApp,
      ...(end.method ? { method: end.method } : {}),
      eventCount: end.eventCount,
      incomplete: end.incomplete,
      skippedLines: end.skippedLines,
    };
  } catch (err) {
    return thrownResult(err);
  }
  return readIcsEvents(raw, meta, { ...options, progressFrom: 0.5 });
}
