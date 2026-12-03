/**
 * A small iCalendar (RFC 5545) TOKENIZER for the calendar file import. Pure: no logging, no
 * DOM, no I/O, no dependency.
 *
 * It does exactly four things: unfolds continuation lines, splits each content line into
 * `NAME;PARAM=...:VALUE` (honoring quoted parameter values), unescapes TEXT values, and
 * tracks `BEGIN`/`END` nesting. Only the VEVENT properties in {@link ICS_EVENT_PROPERTIES}
 * are kept; everything else (alarms, attendees, attachments, colors, `X-ALT-DESC`, ...) is
 * skipped without its parameters even being parsed, so it can never reach the family's pod.
 * Meaning (time zones, repeats, ids) is `toImportEvents`' job.
 *
 * Non-goals, deliberately:
 * - VTIMEZONE definitions are not read. A `TZID` is resolved by name (IANA or Windows); one
 *   that only the file's own VTIMEZONE could explain is read as floating and counted.
 * - VTODO, VJOURNAL, VFREEBUSY and VALARM are skipped.
 * - RDATE is carried through but never expanded (the importer refuses it).
 * - No validation of property values beyond what the importer needs.
 *
 * Hostile-file limits: nesting is a loop with a depth limit (never recursion), the scan stops
 * at the caller's event limit and reports `too-large`, a single value is capped, and every
 * error carries a LINE NUMBER and a KIND only, never the line's text (the error reaches
 * Slack through the caller's report).
 */

/** The VEVENT properties kept. Everything else is skipped unread. */
export const ICS_EVENT_PROPERTIES = [
  'UID',
  'SUMMARY',
  'DESCRIPTION',
  'LOCATION',
  'DTSTART',
  'DTEND',
  'DURATION',
  'RRULE',
  'EXDATE',
  'RDATE',
  'EXRULE',
  'RECURRENCE-ID',
  'STATUS',
] as const;
export type IcsEventPropertyName = (typeof ICS_EVENT_PROPERTIES)[number];

/** Deepest `BEGIN` nesting accepted (VCALENDAR > VEVENT > VALARM is 3). */
export const MAX_COMPONENT_DEPTH = 8;

/** Longest single value kept, in characters; anything past it is dropped. Notes are capped
 *  far lower later; this only bounds memory and time on a hostile file. */
export const MAX_VALUE_CHARS = 65_536;

/** One kept property: its raw (or, for TEXT, unescaped) value and its parameters. Parameter
 *  names are upper-cased; quoted values are unquoted; a multi-value parameter keeps its commas. */
export interface IcsProperty {
  value: string;
  params: Readonly<Record<string, string>>;
}

/** One VEVENT, holding only the allowlisted properties. */
export interface IcsEvent {
  /** 1-based line the VEVENT began on. For diagnostics only; never shown or logged with text. */
  line: number;
  uid?: IcsProperty;
  summary?: IcsProperty;
  description?: IcsProperty;
  location?: IcsProperty;
  dtstart?: IcsProperty;
  dtend?: IcsProperty;
  duration?: IcsProperty;
  recurrenceId?: IcsProperty;
  status?: IcsProperty;
  /** Repeatable properties keep every occurrence, in file order. */
  rrule: IcsProperty[];
  exdate: IcsProperty[];
  rdate: IcsProperty[];
  exrule: IcsProperty[];
}

export type IcsReadErrorKind =
  /** The first content line is not `BEGIN:VCALENDAR`. */
  | 'not-calendar'
  /** More VEVENTs than the caller's limit. */
  | 'too-large'
  /** `BEGIN` nested deeper than {@link MAX_COMPONENT_DEPTH}. */
  | 'too-deep'
  /** An `END` that does not close the open component. */
  | 'unbalanced';

/** A fatal reader error: a kind and a line number, never the line's text. */
export interface IcsReadError {
  kind: IcsReadErrorKind;
  line: number;
}

/** How the scan ended (the generator's return value). */
export type IcsScanEnd =
  | {
      kind: 'ok';
      prodId?: string;
      method?: string;
      /** Number of VEVENT components seen (equal to the events yielded). */
      eventCount: number;
      /** The text ended inside an open component (a cut-off download). Events completed
       *  before the cut were yielded; the open one was dropped. */
      incomplete: boolean;
      /** Content lines that could not be split into name and value, skipped. */
      skippedLines: number;
    }
  | { kind: 'error'; error: IcsReadError };

export interface IcsScanOptions {
  /** Stop and report `too-large` when a VEVENT beyond this many begins. */
  maxEvents: number;
  /** Updated before each yield with the read position, for a progress bar. */
  cursor?: { pos: number; len: number };
}

type SingleField =
  | 'uid'
  | 'summary'
  | 'description'
  | 'location'
  | 'dtstart'
  | 'dtend'
  | 'duration'
  | 'recurrenceId'
  | 'status';
type MultiField = 'rrule' | 'exdate' | 'rdate' | 'exrule';

const SINGLE_FIELD = new Map<string, SingleField>([
  ['UID', 'uid'],
  ['SUMMARY', 'summary'],
  ['DESCRIPTION', 'description'],
  ['LOCATION', 'location'],
  ['DTSTART', 'dtstart'],
  ['DTEND', 'dtend'],
  ['DURATION', 'duration'],
  ['RECURRENCE-ID', 'recurrenceId'],
  ['STATUS', 'status'],
]);
const MULTI_FIELD = new Map<string, MultiField>([
  ['RRULE', 'rrule'],
  ['EXDATE', 'exdate'],
  ['RDATE', 'rdate'],
  ['EXRULE', 'exrule'],
]);
/** Properties whose value type is TEXT, so `\n`, `\,`, `\;` and `\\` are unescaped. */
const TEXT_PROPERTIES = new Set(['SUMMARY', 'DESCRIPTION', 'LOCATION']);

/** RFC 5545 TEXT unescape: `\\` `\;` `\,` `\n` `\N`. An unknown escape keeps its character. */
export function unescapeText(raw: string): string {
  if (!raw.includes('\\')) return raw;
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\' || i === raw.length - 1) {
      out += ch;
      continue;
    }
    const next = raw[++i];
    out += next === 'n' || next === 'N' ? '\n' : next;
  }
  return out;
}

interface ContentLine {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** The property name of a content line (upper-cased), or null when there is none. */
function lineName(s: string): { name: string; end: number } | null {
  let i = 0;
  while (i < s.length && s[i] !== ';' && s[i] !== ':') i++;
  if (i >= s.length) return null;
  const name = s.slice(0, i).trim().toUpperCase();
  return name ? { name, end: i } : null;
}

/**
 * Split `NAME;P1=a;P2="x:y",b:VALUE` from position `from` (just after the name). A colon or
 * semicolon inside double quotes belongs to the parameter value. Null when malformed.
 */
function splitParams(s: string, name: string, from: number): ContentLine | null {
  const params: Record<string, string> = {};
  let i = from;
  while (s[i] === ';') {
    i++;
    const nameStart = i;
    while (i < s.length && s[i] !== '=' && s[i] !== ';' && s[i] !== ':') i++;
    const pname = s.slice(nameStart, i).trim().toUpperCase();
    const values: string[] = [];
    if (s[i] === '=') {
      i++;
      for (;;) {
        if (s[i] === '"') {
          const close = s.indexOf('"', i + 1);
          if (close < 0) return null;
          values.push(s.slice(i + 1, close));
          i = close + 1;
        } else {
          const valueStart = i;
          while (i < s.length && s[i] !== ',' && s[i] !== ';' && s[i] !== ':') i++;
          values.push(s.slice(valueStart, i));
        }
        if (s[i] !== ',') break;
        i++;
      }
    }
    if (pname) params[pname] = values.join(',');
  }
  if (s[i] !== ':') return null;
  return { name, params, value: s.slice(i + 1) };
}

function emptyEvent(line: number): IcsEvent {
  return { line, rrule: [], exdate: [], rdate: [], exrule: [] };
}

/**
 * Scan `text`, yielding each VEVENT as it completes. The return value says how the scan
 * ended. A generator so the caller can yield to the main thread between events
 * (`readIcs`); {@link parseIcs} drains it in one go.
 */
export function* scanIcs(
  text: string,
  options: IcsScanOptions
): Generator<IcsEvent, IcsScanEnd, void> {
  // One pass to normalise line endings: scanning for '\r' per line would be quadratic on a
  // file that has none.
  let src = text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text;
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  const len = src.length;
  if (options.cursor) options.cursor.len = len;
  const lineCap = MAX_VALUE_CHARS + 1024;

  let pos = 0;
  let lineNo = 0;
  let sawCalendar = false;
  const stack: string[] = [];
  let current: IcsEvent | null = null;
  let eventCount = 0;
  let skippedLines = 0;
  let prodId: string | undefined;
  let method: string | undefined;

  while (pos < len) {
    // Read one LOGICAL line: a physical line plus every following line that starts with a
    // space or tab (RFC 5545 folding: drop the line break and that one whitespace character).
    let end = src.indexOf('\n', pos);
    if (end < 0) end = len;
    let line = src.slice(pos, end);
    const startLine = ++lineNo;
    pos = end + 1;
    while (pos < len) {
      const c = src.charCodeAt(pos);
      if (c !== 32 && c !== 9) break;
      let next = src.indexOf('\n', pos);
      if (next < 0) next = len;
      if (line.length < lineCap) line += src.slice(pos + 1, next);
      pos = next + 1;
      lineNo++;
    }
    if (line.trim() === '') continue;

    const head = lineName(line);
    if (!sawCalendar) {
      // Content decides, not the extension: the first real line must open a calendar.
      if (
        !head ||
        head.name !== 'BEGIN' ||
        line
          .slice(head.end + 1)
          .trim()
          .toUpperCase() !== 'VCALENDAR'
      ) {
        return { kind: 'error', error: { kind: 'not-calendar', line: startLine } };
      }
      sawCalendar = true;
    }
    if (!head) {
      skippedLines++;
      continue;
    }

    if (head.name === 'BEGIN' || head.name === 'END') {
      const component = line
        .slice(head.end + 1)
        .trim()
        .toUpperCase();
      if (head.name === 'BEGIN') {
        if (stack.length >= MAX_COMPONENT_DEPTH) {
          return { kind: 'error', error: { kind: 'too-deep', line: startLine } };
        }
        stack.push(component);
        if (component === 'VEVENT' && stack.length === 2 && stack[0] === 'VCALENDAR') {
          if (eventCount >= options.maxEvents) {
            return { kind: 'error', error: { kind: 'too-large', line: startLine } };
          }
          eventCount++;
          current = emptyEvent(startLine);
        }
      } else {
        if (stack.length === 0 || stack[stack.length - 1] !== component) {
          return { kind: 'error', error: { kind: 'unbalanced', line: startLine } };
        }
        stack.pop();
        if (component === 'VEVENT' && current && stack.length === 1) {
          const done = current;
          current = null;
          if (options.cursor) options.cursor.pos = pos;
          yield done;
        }
      }
      continue;
    }

    // Properties of the calendar itself.
    if (stack.length === 1 && stack[0] === 'VCALENDAR') {
      if (head.name === 'PRODID' || head.name === 'METHOD') {
        const parsed = splitParams(line, head.name, head.end);
        if (!parsed) {
          skippedLines++;
          continue;
        }
        if (head.name === 'PRODID') prodId ??= parsed.value.trim();
        else method ??= parsed.value.trim().toUpperCase();
      }
      continue;
    }

    // Only the VEVENT's OWN properties: a VALARM's DESCRIPTION inside it must not count.
    if (!current || stack.length !== 2) continue;
    const single = SINGLE_FIELD.get(head.name);
    const multi = single ? undefined : MULTI_FIELD.get(head.name);
    if (!single && !multi) continue;

    const parsed = splitParams(line, head.name, head.end);
    if (!parsed) {
      skippedLines++;
      continue;
    }
    const capped =
      parsed.value.length > MAX_VALUE_CHARS ? parsed.value.slice(0, MAX_VALUE_CHARS) : parsed.value;
    const prop: IcsProperty = {
      value: TEXT_PROPERTIES.has(head.name) ? unescapeText(capped) : capped.trim(),
      params: parsed.params,
    };
    if (single) {
      // A repeated single-valued property keeps the first, as most readers do.
      current[single] ??= prop;
    } else if (multi) {
      current[multi].push(prop);
    }
  }

  if (!sawCalendar) return { kind: 'error', error: { kind: 'not-calendar', line: lineNo } };
  return {
    kind: 'ok',
    prodId,
    method,
    eventCount,
    incomplete: stack.length > 0,
    skippedLines,
  };
}

/** The whole file at once: every VEVENT plus the calendar's PRODID and METHOD. */
export type IcsParseResult =
  | {
      kind: 'ok';
      prodId?: string;
      method?: string;
      events: IcsEvent[];
      incomplete: boolean;
      skippedLines: number;
    }
  | { kind: 'error'; error: IcsReadError };

/** Drain {@link scanIcs} synchronously. For tests and small inputs; `readIcs` slices it. */
export function parseIcs(text: string, options: IcsScanOptions): IcsParseResult {
  const events: IcsEvent[] = [];
  const scan = scanIcs(text, options);
  for (;;) {
    const step = scan.next();
    if (step.done) {
      const end = step.value;
      if (end.kind === 'error') return end;
      return {
        kind: 'ok',
        prodId: end.prodId,
        method: end.method,
        events,
        incomplete: end.incomplete,
        skippedLines: end.skippedLines,
      };
    }
    events.push(step.value);
  }
}
