/**
 * The two sources the calendar import pipeline serves (plan 2026-12-09, #160): a calendar
 * FILE (`.ics`, #159) and the calendars on this DEVICE (Apple Calendar on an iPhone or iPad,
 * read once through EventKit). Both run through the same store, review screen and import
 * identity; only the four strings that need the source's noun differ, and they live here so
 * the store (its messages) and the modal (its title and reading line) read one table.
 *
 * Every other import string is worded to be true for both sources. Values are translation
 * keys, never literal text.
 */
import type { UIStringKey } from '@/services/translation/uiStrings';

export type ImportSource = 'file' | 'device';

export const IMPORT_SOURCE_COPY: Record<
  ImportSource,
  Record<'title' | 'reading' | 'unreadable' | 'empty', UIStringKey>
> = {
  file: {
    title: 'calendarFile.title',
    reading: 'calendarFile.reading',
    unreadable: 'calendarFile.error.unreadable',
    empty: 'calendarFile.error.empty',
  },
  device: {
    title: 'calendarDevice.title',
    reading: 'calendarDevice.reading',
    unreadable: 'calendarDevice.error.unreadable',
    empty: 'calendarDevice.empty',
  },
};

/** Decorative glyph per source (header, message slabs). Not text, so not translated. */
export const IMPORT_SOURCE_GLYPH: Record<ImportSource, string> = { file: '📄', device: '🗓️' };
