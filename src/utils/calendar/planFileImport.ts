/**
 * Decide what a calendar file import (.ics) would do, without doing any of it (plan
 * 2026-12-03, Approach section 3 and 4). Pure and synchronous, so a change of look-back,
 * a ticked box or a category edit re-plans instantly and every rule is unit-testable.
 *
 * Input: the reader's events after `applyRange`, what the pod already holds, and what each
 * connected Google calendar already holds. Output: the review list.
 *
 * ## The no-duplicate rules
 * - **Already in beanies** (shown, never offered): the event's derived id is already an
 *   activity; or its UID's local part is an event id this pod pushed or linked
 *   (`beaniesEventIds`: the Google import's events and this pod's own pushes); or the remote
 *   event its UID matches already has a link; or, as a second net for an event beanies pushed
 *   whose UID did not survive the trip (plan 2026-12-09 section 5), its notes end with
 *   beanies' own footer naming an activity in the pod. Two events sharing a UID in one file
 *   keep the first.
 * - **Remote match, by UID only.** A candidate whose UID equals a connected calendar's event
 *   `uid` (a master: no `seriesId`, not canceled) is linked to that event, one
 *   link per connection that holds it, ALWAYS `origin: 'external'`: the file's copy is lossy,
 *   so beanies never writes to an event that was already in Google. No title or time
 *   matching: a false match would silently stop that event syncing forever.
 *
 * ## Writing
 * `lastPushedHash` must come from the FINAL draft (after the person's category and
 * assignee choices), so it is not computed here: `finalizeCandidates` does it at commit,
 * exactly as `calendarImportStore.commit` does for the Google import.
 */

import type {
  ActivityCategory,
  CalendarEventLink,
  CreateCalendarEventLinkInput,
  CreateFamilyActivityInput,
  ISODateString,
  UUID,
} from '@/types/models';
import type { SourceEvent } from '@/services/calendar/CalendarClient';
import type { OwnEventIds } from '@/services/calendar/providers/types';
import { suggestActivityCategory } from '@/utils/categorySuggest';
import { isOccasionCategory } from '@/utils/occasions';
import { OVERRIDE_INVALID_KEYS } from '@/utils/activityDerivedKeys';
import { addDaysYmd } from '@/utils/date';
import { shiftSpan } from './activityDays';
import { computePushHash, type PushHashContext } from './activityEventBody';
import { beaniesEventIds } from './beaniesEventIds';
import {
  beaniesMayDelete,
  pushHashContextForLink,
  remoteEventIdField,
  remoteEventIdOf,
} from './linkOwnership';
import { activityIdFromSyncedDescription } from './eventDescription';
import { draftFromEvent } from './planImport';
import type { ImportProblem, RangedImportEvent } from './ics/toImportEvents';

/** The fallback category when the title names none (or names an occasion). */
export const FILE_IMPORT_DEFAULT_CATEGORY: ActivityCategory = 'other_activity';

/** The cannot-import reasons a person may bring in as one-time events instead. Only a
 *  repeat beanies cannot express still has a usable start; the others have no times. */
export const ONE_TIME_REASONS = ['unsupported-repeat'] as const;
export type OneTimeReason = (typeof ONE_TIME_REASONS)[number];

export function isOneTimeReason(reason: ImportProblem): reason is OneTimeReason {
  return (ONE_TIME_REASONS as readonly string[]).includes(reason);
}

/** Every cannot-import reason, in the order the review lists them. */
export const IMPORT_PROBLEMS: readonly ImportProblem[] = [
  'unsupported-repeat',
  'canceled',
  'no-start',
  'unreadable-times',
];

/** A link a candidate will be written with (its `lastPushedHash` is added at commit). */
export interface PlannedLink {
  connectionId: string;
  googleEventId: string;
  origin: 'external';
}

/** A per-occurrence override child of a candidate series, in `materializeOverride`'s shape. */
export interface PlannedChild {
  /** The derived child id (`['ical-uid', familyId, uid, occurrenceYmd]`). */
  id: UUID;
  /** The master occurrence it replaces. */
  occurrenceYmd: string;
  /** `skip`: a skipped date (an inactive child). `edit`: an edited single occurrence. */
  kind: 'skip' | 'edit';
  /** For an edit: the occurrence's own title, notes, location and times. */
  overlay?: Partial<CreateFamilyActivityInput>;
  /** The child as it would be written from the master's planned draft (for display). */
  draft: CreateFamilyActivityInput;
}

export interface FileImportCandidate {
  /** The master's derived activity id. */
  key: UUID;
  event: RangedImportEvent;
  /** The master's activity fields, with the suggested category and Everyone (`[]`). */
  draft: CreateFamilyActivityInput;
  children: PlannedChild[];
  /** One per connected calendar that already holds this event (by UID). */
  links: PlannedLink[];
  /** The guessed category (never an occasion), or `FILE_IMPORT_DEFAULT_CATEGORY`. */
  suggestedCategory: ActivityCategory;
  /** Brought in as a one-time event because its repeat cannot be expressed. */
  oneTime: boolean;
}

/** A row shown but not offered (already here, or cannot be imported). */
export interface FileImportRow {
  key: UUID;
  event: RangedImportEvent;
  /** The activity fields it would have, when its times are readable (for display). */
  draft: CreateFamilyActivityInput | null;
}

export interface FileImportDefaults {
  /** The member running the import: creator of every activity. */
  memberId: UUID;
  /** The family's resolved home zone, the one `readIcs`/`applyRange` used. */
  homeTimeZone: string;
}

export interface PlanFileImportInput {
  events: readonly RangedImportEvent[];
  /** Every activity id in the pod (the projection, not a store array). */
  existingActivityIds: ReadonlySet<string>;
  /** Every calendar event link in the pod, across all connections. */
  existingLinks: readonly Pick<CalendarEventLink, 'googleEventId' | 'activityId' | 'origin'>[];
  /** What each connection's destination calendar holds, keyed by connection id. */
  remoteEventsByConnection: Readonly<Record<string, readonly SourceEvent[]>>;
  /** The own-event-id rules of every provider (`ownEventIdRules()`), for recognising an
   *  event this pod pushed by its UID's local part. */
  ownEventIdRules: readonly OwnEventIds[];
  defaults: FileImportDefaults;
  /** Reason groups the person chose to bring in as one-time events. */
  oneTimeReasons?: ReadonlySet<OneTimeReason>;
}

export interface FileImportPlan {
  candidates: FileImportCandidate[];
  alreadyHere: FileImportRow[];
  /** Every reason has a list (possibly empty). */
  cannot: Record<ImportProblem, FileImportRow[]>;
  /** Per one-time reason: how many events would actually arrive (start inside the range,
   *  readable, not already here). 0 once that reason has been included. */
  oneTimeAvailable: Record<OneTimeReason, number>;
  /** Events outside the chosen range, left out. */
  outOfRange: number;
  /** In-range events whose time zone was not recognised and was read as home time. */
  zoneGuessed: number;
  /** Events dropped because an earlier event in the file had the same UID. */
  duplicateUids: number;
  /** Candidates linked to an event already in a connected calendar. */
  matched: number;
  /** Events recognised as already here ONLY by beanies' footer in their notes (none of the
   *  id, UID or link tests matched): tells whether that second net earns its keep. */
  ownByNotes: number;
}

function emptyCannot(): Record<ImportProblem, FileImportRow[]> {
  return { 'unsupported-repeat': [], canceled: [], 'no-start': [], 'unreadable-times': [] };
}

/** The category a title suggests, never an occasion (those carry special behaviour). */
export function suggestedFileCategory(title: string): ActivityCategory {
  const guess = title ? suggestActivityCategory(title)?.value : undefined;
  return guess && !isOccasionCategory(guess) ? guess : FILE_IMPORT_DEFAULT_CATEGORY;
}

/** The part of a UID before its `@`: what a derived event id (Google: `deterministicEventId`)
 *  and Google's own ids look like. */
function uidLocalPart(uid: string): string {
  const at = uid.indexOf('@');
  return at >= 0 ? uid.slice(0, at) : uid;
}

/**
 * An override child built from its master's draft exactly as `materializeOverride` builds
 * one in the app: the master minus `OVERRIDE_INVALID_KEYS`, a one-off, `parentActivityId`
 * set, `originalOccurrenceDate` only when the occurrence moved. A skipped date is the same
 * child, inactive (the app's delete-this-occurrence). Pure.
 */
export function buildChildDraft(
  master: CreateFamilyActivityInput,
  masterId: UUID,
  child: Pick<PlannedChild, 'kind' | 'occurrenceYmd' | 'overlay'>
): CreateFamilyActivityInput {
  const clone = JSON.parse(JSON.stringify(master)) as Record<string, unknown>;
  for (const key of OVERRIDE_INVALID_KEYS) delete clone[key];
  if (child.kind === 'skip') {
    return {
      ...clone,
      date: child.occurrenceYmd,
      endDate: shiftSpan(master, child.occurrenceYmd),
      recurrence: 'none',
      parentActivityId: masterId,
      isActive: false,
    } as CreateFamilyActivityInput;
  }
  const overlay = child.overlay ?? {};
  const date = overlay.date ?? child.occurrenceYmd;
  return {
    ...clone,
    // Explicit `undefined`s clear what the master had and the occurrence does not
    // (stripped at write), so an edited occurrence never keeps the series' notes or span.
    title: overlay.title ?? '',
    notes: overlay.notes,
    location: overlay.location,
    isAllDay: overlay.isAllDay,
    startTime: overlay.startTime,
    endTime: overlay.endTime,
    endDate: overlay.endDate,
    date,
    recurrence: 'none',
    parentActivityId: masterId,
    ...(date !== child.occurrenceYmd ? { originalOccurrenceDate: child.occurrenceYmd } : {}),
    isActive: true,
  } as CreateFamilyActivityInput;
}

/**
 * The first day of the range, `months` before `todayYmd` (home zone). A day the earlier
 * month lacks clamps to that month's last day (31 May minus 3 months is 28 or 29 Feb).
 */
export function rangeStartYmd(todayYmd: string, months: number): string {
  const [y, m, d] = todayYmd.slice(0, 10).split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) - months;
  const year = Math.floor(total / 12);
  const month = total - year * 12; // 0-based
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** The last day an activity draft occupies (series end, span end, or its date). */
function lastDayOf(draft: CreateFamilyActivityInput): string {
  return (draft.recurrenceEndDate ?? draft.endDate ?? draft.date).slice(0, 10);
}

/**
 * The span to read each connected calendar over, as ISO instants: from the day before the
 * range start to the day after the latest day any offered event (or today) occupies. Google
 * returns a repeating master whenever any instance overlaps, so a series begun years ago is
 * found without a years-long read. The extra day each side absorbs any home-zone offset.
 */
export function remoteCheckWindow(
  plan: Pick<FileImportPlan, 'candidates' | 'cannot'>,
  rangeStart: string,
  todayYmd: string
): { timeMin: string; timeMax: string; latestYmd: string } {
  let latest = todayYmd.slice(0, 10);
  const consider = (d: CreateFamilyActivityInput | null) => {
    if (!d) return;
    const last = lastDayOf(d);
    if (last > latest) latest = last;
  };
  for (const c of plan.candidates) {
    consider(c.draft);
    for (const child of c.children) consider(child.draft);
  }
  // Events the person may still bring in as one-time are checked too, so including them
  // later never needs a second read.
  for (const reason of ONE_TIME_REASONS) for (const row of plan.cannot[reason]) consider(row.draft);
  return {
    timeMin: `${addDaysYmd(rangeStart, -1)}T00:00:00.000Z`,
    timeMax: `${addDaysYmd(latest, 2)}T00:00:00.000Z`,
    latestYmd: latest,
  };
}

/** A shown-but-not-offered row's date and title, as the review displays them. */
function rowDate(r: FileImportRow): string {
  return r.draft?.date ?? r.event.startYmd ?? '';
}
function rowTitle(r: FileImportRow): string {
  return r.draft?.title ?? r.event.summary ?? '';
}

/** Sort rows in place by date then title, as the candidates are. */
function sortRows(rows: FileImportRow[]): void {
  rows.sort(
    (a, b) => rowDate(a).localeCompare(rowDate(b)) || rowTitle(a).localeCompare(rowTitle(b))
  );
}

/** Build the review list. Pure. */
export function planFileImport(input: PlanFileImportInput): FileImportPlan {
  const { defaults } = input;
  const oneTimeReasons = input.oneTimeReasons ?? new Set<OneTimeReason>();
  const existing = input.existingActivityIds;
  // A link whose activity is gone and that reconcile will only FORGET (an imported event
  // beanies never created: `!beaniesMayDelete`) says nothing about what is here: its Google
  // event stays. Counting it would list a removed import's matched events as "already
  // here", with no way to bring them back, until a reconcile ran on the device holding that
  // calendar. A gone activity's beanies-created link still counts: reconcile is about to
  // delete that Google event, so nothing may be linked to it.
  const liveLinks = input.existingLinks.filter(
    (l) => existing.has(l.activityId) || beaniesMayDelete(l)
  );
  const ownEventIds = beaniesEventIds(existing, liveLinks, input.ownEventIdRules);
  const linkedGoogleIds = new Set(liveLinks.map(remoteEventIdOf));

  // UID → remote master, per connection. Instances share their master's UID, and a
  // canceled event is gone, so only live masters are matched.
  const remoteByUid = new Map<string, Map<string, SourceEvent>>();
  for (const [connectionId, events] of Object.entries(input.remoteEventsByConnection)) {
    const byUid = new Map<string, SourceEvent>();
    for (const r of events) {
      if (!r.uid || r.seriesId || r.status === 'cancelled') continue;
      if (!byUid.has(r.uid)) byUid.set(r.uid, r);
    }
    remoteByUid.set(connectionId, byUid);
  }

  const draftDefaults = { memberId: defaults.memberId, homeTimeZone: defaults.homeTimeZone };
  const candidates: FileImportCandidate[] = [];
  const alreadyHere: FileImportRow[] = [];
  const cannot = emptyCannot();
  const oneTimeAvailable: Record<OneTimeReason, number> = { 'unsupported-repeat': 0 };
  let outOfRange = 0;
  let zoneGuessed = 0;
  let duplicateUids = 0;
  let ownByNotes = 0;
  const seen = new Set<string>();

  /** The master draft, with the file import's own choices over the Google defaults. */
  const masterDraft = (ev: RangedImportEvent, oneTime: boolean) => {
    const converted = draftFromEvent(ev, draftDefaults, {
      forceUnsupported: oneTime,
      rule: oneTime ? undefined : ev.rule,
    });
    if (!converted.ok) return null;
    const category = suggestedFileCategory(converted.draft.title);
    return {
      draft: { ...converted.draft, category, assigneeIds: [] } as CreateFamilyActivityInput,
      category,
    };
  };

  for (const ev of input.events) {
    // Two events sharing a UID derive the same id: the first wins, as the reader orders them.
    if (seen.has(ev.activityId)) {
      duplicateUids += 1;
      continue;
    }
    seen.add(ev.activityId);

    // A repeat beanies cannot express is listed whatever its start (its end is unknown);
    // only those whose start is in range can come in as one-time.
    const unsupported = ev.problem === 'unsupported-repeat';
    if (ev.outOfRange && !unsupported) {
      outOfRange += 1;
      continue;
    }
    if (!ev.outOfRange && ev.zoneGuessed) zoneGuessed += 1;

    const matches: Array<{ connectionId: string; remote: SourceEvent }> = [];
    for (const [connectionId, byUid] of remoteByUid) {
      const remote = byUid.get(ev.uid);
      if (remote) matches.push({ connectionId, remote });
    }

    const hereById =
      existing.has(ev.activityId) ||
      ownEventIds.has(uidLocalPart(ev.uid)) ||
      matches.some((m) => linkedGoogleIds.has(m.remote.id));
    // Counted only when it alone decides, so the count says whether the net is needed.
    const notesId = hereById ? null : activityIdFromSyncedDescription(ev.description);
    const hereByNotes = notesId !== null && existing.has(notesId);
    if (hereByNotes) ownByNotes += 1;
    if (hereById || hereByNotes) {
      alreadyHere.push({
        key: ev.activityId,
        event: ev,
        draft: masterDraft(ev, false)?.draft ?? null,
      });
      continue;
    }

    let oneTime = false;
    if (ev.problem) {
      const included = isOneTimeReason(ev.problem) && oneTimeReasons.has(ev.problem);
      const row = masterDraft(ev, true);
      const eligible = isOneTimeReason(ev.problem) && !ev.outOfRange && row !== null;
      if (!(included && eligible)) {
        cannot[ev.problem].push({ key: ev.activityId, event: ev, draft: row?.draft ?? null });
        if (eligible && isOneTimeReason(ev.problem)) oneTimeAvailable[ev.problem] += 1;
        continue;
      }
      oneTime = true;
    }

    const master = masterDraft(ev, oneTime);
    if (!master) {
      cannot['unreadable-times'].push({ key: ev.activityId, event: ev, draft: null });
      continue;
    }

    const children: PlannedChild[] = [];
    if (!oneTime && ev.rule) {
      for (const ymd of ev.skippedYmds) {
        const id = ev.skippedActivityIds[ymd];
        if (!id || existing.has(id)) continue;
        const spec = { kind: 'skip' as const, occurrenceYmd: ymd };
        children.push({ id, ...spec, draft: buildChildDraft(master.draft, ev.activityId, spec) });
      }
      for (const edit of ev.edits) {
        if (!edit.occurrenceYmd || existing.has(edit.activityId)) continue;
        const converted = draftFromEvent(edit, draftDefaults, { forceUnsupported: true });
        if (!converted.ok) continue; // the reader already dropped unreadable edits
        const { title, notes, location, date, endDate, isAllDay, startTime, endTime } =
          converted.draft;
        const spec = {
          kind: 'edit' as const,
          occurrenceYmd: edit.occurrenceYmd,
          overlay: { title, notes, location, date, endDate, isAllDay, startTime, endTime },
        };
        children.push({
          id: edit.activityId,
          ...spec,
          draft: buildChildDraft(master.draft, ev.activityId, spec),
        });
      }
    }

    candidates.push({
      key: ev.activityId,
      event: ev,
      draft: master.draft,
      children,
      links: matches.map((m) => ({
        connectionId: m.connectionId,
        googleEventId: m.remote.id,
        origin: 'external' as const,
      })),
      suggestedCategory: master.category,
      oneTime,
    });
  }

  // Every list by date then title: the review groups consecutive rows by month.
  candidates.sort(
    (a, b) => a.draft.date.localeCompare(b.draft.date) || a.draft.title.localeCompare(b.draft.title)
  );
  sortRows(alreadyHere);
  for (const reason of IMPORT_PROBLEMS) sortRows(cannot[reason]);

  return {
    candidates,
    alreadyHere,
    cannot,
    oneTimeAvailable,
    outOfRange,
    zoneGuessed,
    duplicateUids,
    matched: candidates.filter((c) => c.links.length > 0).length,
    ownByNotes,
  };
}

/** How many activities a set of candidates writes (each master plus its children). */
export function activityCount(candidates: readonly FileImportCandidate[]): number {
  return candidates.reduce((n, c) => n + 1 + c.children.length, 0);
}

export interface FinalizeOptions {
  /** The import record's id, written on every activity as `importId`. */
  importId: UUID;
  /** Per candidate key, the category the person chose in review. */
  categoryOverrides: Readonly<Record<string, ActivityCategory>>;
  /** Who the events are for; empty means the whole family. */
  assigneeIds: readonly UUID[];
  /** From `makePushHashContext()`, the context reconcile itself builds. */
  pushHash: PushHashContext;
  lastPushedAt: ISODateString;
}

/** One activity ready for `createFileImportedActivities`. */
export interface FileImportEntry {
  id: UUID;
  activity: CreateFamilyActivityInput;
  links: Array<Omit<CreateCalendarEventLinkInput, 'activityId'>>;
}

/** A candidate's entries, master first: they are always written in the same chunk. */
export interface FinalizedCandidate {
  key: UUID;
  entries: FileImportEntry[];
}

/**
 * Turn the ticked candidates into the activities and links to write, from the FINAL draft
 * (the person's category and assignees applied). Pure.
 *
 * ⚠️ `lastPushedHash` uses the context reconcile builds, folded per link by the same rule
 * `planReconcile` applies (`pushHashContextForLink`), so the next reconcile computes the
 * same hash. The links are `external`, which reconcile never pushes, so a mismatch could not
 * write to Google; the hash is still right so the record is honest.
 */
export function finalizeCandidates(
  selected: readonly FileImportCandidate[],
  opts: FinalizeOptions
): FinalizedCandidate[] {
  const assigneeIds = [...opts.assigneeIds];
  return selected.map((c) => {
    const master = {
      ...c.draft,
      category: opts.categoryOverrides[c.key] ?? c.draft.category,
      assigneeIds,
      importId: opts.importId,
    } as CreateFamilyActivityInput;
    const hash = c.links.length
      ? computePushHash(
          master as never,
          pushHashContextForLink(opts.pushHash, { origin: 'external' })
        )
      : '';
    const entries: FileImportEntry[] = [
      {
        id: c.key,
        activity: master,
        links: c.links.map((l) => ({
          connectionId: l.connectionId,
          ...remoteEventIdField(l.googleEventId),
          origin: l.origin,
          lastPushedHash: hash,
          lastPushedAt: opts.lastPushedAt,
        })),
      },
    ];
    for (const child of c.children) {
      entries.push({
        id: child.id,
        // `importId` explicitly: `OVERRIDE_INVALID_KEYS` strips it from the clone, because a
        // child made in the app is the family's own edit; this one is the import's.
        activity: { ...buildChildDraft(master, c.key, child), importId: opts.importId },
        links: [],
      });
    }
    return { key: c.key, entries };
  });
}
