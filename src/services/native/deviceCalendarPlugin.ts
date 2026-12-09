// Registration of the first-party native `DeviceCalendar` plugin (iOS only; see
// `ios/App/App/DeviceCalendarPlugin.swift`). It READS the calendars already on the iPhone or
// iPad (EventKit) for the one-time Apple Calendar import (plan 2026-12-09, tracker #160).
// There is no write method, by design: nothing in the person's calendar is ever changed.
//
// The types below are the CONTRACT between the Swift plugin and the pure adapter
// (`src/utils/calendar/device/deviceEventsToIcsEvents.ts`). The Swift is deliberately dumb
// (read, serialise, return); every decision is made in TypeScript, where it is unit-tested.
// `registerPlugin<T>` is an unchecked cast, so the adapter validates every record it is handed
// (`parseDeviceRecords`) instead of trusting these types.
//
// WHAT MAY CROSS THE BRIDGE: title, notes, location, times, zone, status, repeat rules and
// identifiers. Never attendees, organiser, URL, alarms or structured location.
//
// Called from exactly two places: `useDeviceCalendarAccess` (status, request, list, settings)
// and `calendarFileImportStore.chooseDeviceCalendars` (`readEvents` only).
import { registerPlugin } from '@capacitor/core';
import { getPlatform, isNative } from '@/services/sync/capabilities';

/**
 * Calendar permission as iOS reports it.
 * - `granted`: full access (reading needs it; write-only access cannot read anything).
 * - `writeOnly`: the person granted "Add Events Only" (iOS 17+); treated like a refusal.
 * - `unavailable`: an iPhone app running on a Mac (`ProcessInfo.isiOSAppOnMac`).
 */
export type DeviceCalendarStatus =
  'notDetermined' | 'granted' | 'denied' | 'restricted' | 'writeOnly' | 'unavailable';

/** `normal`: an ordinary calendar. `subscribed`: a read-only feed (holidays). `birthday`: the
 *  contacts-derived Birthdays calendar, which the import never offers. */
export type DeviceCalendarKind = 'normal' | 'subscribed' | 'birthday';

export interface DeviceCalendarInfo {
  /** `EKCalendar.calendarIdentifier`. Opaque; only ever handed back to `readEvents`. */
  id: string;
  title: string;
  /** The account the calendar belongs to, as iOS names it ("iCloud", "Exchange", an email). */
  account: string;
  /** `EKSourceType` as a word: `local` | `exchange` | `caldav` | `mobileme` | `subscribed` |
   *  `birthdays` | `other`. Diagnostic only (counted, never shown). */
  accountKind: string;
  kind: DeviceCalendarKind;
  /** `#RRGGBB`, or null when the colour cannot be read. */
  colorHex: string | null;
}

/** One weekday of a rule. `day` is 1 (Sunday) to 7 (Saturday), as EventKit numbers them;
 *  `week` is 0 for "every", else the ordinal (1 to 5, or -1 for last). */
export interface DeviceRuleDay {
  day: number;
  week: number;
}

/** One `EKRecurrenceRule`, as plain fields. The adapter builds the RRULE text. */
export interface DeviceRecurrenceRule {
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number;
  daysOfWeek: DeviceRuleDay[];
  daysOfMonth: number[];
  monthsOfYear: number[];
  weeksOfYear: number[];
  daysOfYear: number[];
  setPositions: number[];
  /** The rule's end. At most one of these three is set; none means it never ends.
   *  `untilMs` on a timed series, `untilYmd` (device calendar) on an all-day one. */
  untilMs?: number;
  untilYmd?: string;
  count?: number;
}

/** Fields shared by both record kinds. Text fields are truncated natively to `maxTextChars`. */
interface DeviceRecordBase {
  calendarId: string;
  /** `calendarItemExternalIdentifier`. Very likely the iCalendar UID; shared by every
   *  occurrence of a series; may be EMPTY (a local calendar, or before the first sync). */
  externalId: string;
  title: string;
  notes: string;
  location: string;
  isAllDay: boolean;
  /** `EKEventStatus` as a word: `none` | `confirmed` | `tentative` | `canceled`. */
  status: string;
  /** TIMED values: epoch milliseconds, plus the event's zone (IANA id, or null when floating). */
  startMs?: number;
  endMs?: number;
  tzid?: string | null;
  /** ALL-DAY values: `YYYY-MM-DD` in the device calendar. `endYmd` is EXCLUSIVE (the day after
   *  the last day), computed natively so a zone difference cannot shift the day. */
  startYmd?: string;
  endYmd?: string;
}

/**
 * A one-off event, or a DETACHED occurrence of a series (one that was moved or edited).
 * A detached occurrence carries its ORIGINAL start (`originalStartMs` or `originalStartYmd`)
 * and links to its series by `externalId` only.
 */
export interface DeviceEventRecord extends DeviceRecordBase {
  kind: 'event';
  detached: boolean;
  originalStartMs?: number;
  originalStartYmd?: string;
}

/**
 * One repeating event. Title, notes, location, all-day flag, zone, duration and rules come
 * from the first non-detached occurrence read; only the START comes from the series' first
 * occurrence (`event(withIdentifier:)?.occurrenceDate`), with end = start + that duration.
 */
export interface DeviceSeriesRecord extends DeviceRecordBase {
  kind: 'series';
  /** `eventIdentifier`, the key the Swift grouped the occurrences by. */
  seriesKey: string;
  rules: DeviceRecurrenceRule[];
  /** Starts of the NON-detached occurrences read: ms for a timed series... */
  occurrencesMs?: number[];
  /** ...or `YYYY-MM-DD` for an all-day one. */
  occurrencesYmd?: string[];
  /** True when the first-occurrence lookup returned nothing and the earliest occurrence read
   *  stood in for the series start. */
  seriesStartGuessed: boolean;
}

export type DeviceCalendarRecord = DeviceEventRecord | DeviceSeriesRecord;

export interface ReadDeviceEventsOptions {
  calendarIds: string[];
  startMs: number;
  endMs: number;
  /** Cap on `event` + `series` records; the read stops there and reports `truncated`. */
  maxRecords: number;
  /** Cap applied natively to title, notes and location. */
  maxTextChars: number;
}

export interface ReadDeviceEventsResult {
  /** Typed for callers; validated by `parseDeviceRecords` before use. */
  records: DeviceCalendarRecord[];
  truncated: boolean;
  /** Requested calendar ids that no longer resolve on the device. */
  missingCalendars: number;
}

/**
 * Rejection codes (`error.code`, and repeated as the message):
 * `not-authorized` | `unavailable` | `no-calendars` | `read-failed` | `settings-failed`.
 * On Android and web every call rejects with Capacitor's `UNIMPLEMENTED`; callers gate on
 * `isDeviceCalendarPlatform()` first.
 */
export interface DeviceCalendarPlugin {
  status(): Promise<{ status: DeviceCalendarStatus }>;
  /** Shows the system prompt when the status is `notDetermined`; otherwise returns the status. */
  requestAccess(): Promise<{ status: DeviceCalendarStatus }>;
  listCalendars(): Promise<{ calendars: DeviceCalendarInfo[] }>;
  readEvents(options: ReadDeviceEventsOptions): Promise<ReadDeviceEventsResult>;
  /** Opens this app's page in iOS Settings. */
  openSettings(): Promise<void>;
}

export const DeviceCalendar = registerPlugin<DeviceCalendarPlugin>('DeviceCalendar');

/**
 * True where the device-calendar import can run: the native iOS app. The ONE platform test for
 * this feature (used by the import chooser and the access composable). Not in
 * `capabilities.ts`, which 32 test files mock by hand. An iPhone app running on a Mac also
 * reports `ios`; the plugin answers `unavailable` there.
 */
export function isDeviceCalendarPlatform(): boolean {
  return isNative() && getPlatform() === 'ios';
}

/** The code a plugin rejection carries, or `unknown` when it has none. */
export function deviceCalendarErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const { code, message } = error as { code?: unknown; message?: unknown };
    if (typeof code === 'string' && code) return code;
    if (typeof message === 'string' && message) return message;
  }
  return 'unknown';
}
