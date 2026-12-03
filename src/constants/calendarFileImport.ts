/**
 * Limits and options for importing a calendar file (.ics), in one place so the reader, the
 * planner, the store and the modal can never disagree. See
 * `~/projects/beanies-ops/docs/plans/2026-12-03-calendars-area-and-calendar-file-import.md`.
 *
 * The size limits (`MAX_FILE_BYTES`, `MAX_FILE_EVENTS`, `MAX_IMPORT_ACTIVITIES`) and the slice
 * size are PROVISIONAL, pending the P0 measurement (pod bytes and load time at 1,000 / 5,000 /
 * 10,000 imported activities, and reading a 10 MB file in slices on a mid-range phone). Change
 * them here once measured; nothing else hardcodes them.
 */

/** Look-back choices offered in review, in months. All upcoming events always come in. */
export const LOOK_BACK_MONTH_OPTIONS = [3, 6, 9, 12] as const;
export type LookBackMonths = (typeof LOOK_BACK_MONTH_OPTIONS)[number];

/** The look-back a fresh review starts on. */
export const DEFAULT_LOOK_BACK_MONTHS: LookBackMonths = 12;

/** Largest file read at all, in bytes. Provisional, pending measurement. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Most VEVENT components the reader accepts before refusing the file as too large.
 *  Provisional, pending measurement. */
export const MAX_FILE_EVENTS = 20_000;

/** Most activities (masters plus their override children) one import may write.
 *  Provisional, pending measurement. */
export const MAX_IMPORT_ACTIVITIES = 2_000;

/** Caps on imported prose. Every character costs about one CRDT operation forever (#124). */
export const NOTES_MAX_CHARS = 2_000;
export const TITLE_MAX_CHARS = 200;
export const LOCATION_MAX_CHARS = 300;

/** Activities written per Automerge change while committing. A master and its override
 *  children always share a chunk. */
export const COMMIT_CHUNK_SIZE = 250;

/** Events read (and normalised) between yields to the main thread. Provisional, pending
 *  measurement: a worker is added only if one slice exceeds 50 ms. */
export const READ_SLICE_EVENTS = 200;
