// Google Calendar integration (#32) repositories — connections + activity↔event
// links. Both ride the generic `createAutomergeRepository` factory (id/timestamps
// /CRDT-change handled there); no hand-rolled persistence. Connections are
// family-wide and carry the refresh token; links map an activity to the Google
// event beanies created for it within a connection.

import { createAutomergeRepository, stripUndefined, toPlain } from '../automergeRepository';
import { getById as projectionGetById, list as projectionList } from '../projection';
import { mutate } from '../worker/docClient';
import { toISODateString } from '@/utils/date';
import { beaniesMayDelete } from '@/utils/calendar/linkOwnership';
import { generateUUID } from '@/utils/id';
import type { MutationOp } from '../worker/protocol';
import { ImportNotVisibleError } from './importErrors';
import type { CreateFamilyActivityInput, FamilyActivity, ISODateString } from '@/types/models';
import type {
  CalendarFileImport,
  CreateCalendarFileImportInput,
  CalendarConnection,
  CreateCalendarConnectionInput,
  UpdateCalendarConnectionInput,
  CalendarEventLink,
  CreateCalendarEventLinkInput,
  UpdateCalendarEventLinkInput,
} from '@/types/models';

// ── Connections ────────────────────────────────────────────────────────────

const connectionsRepo = createAutomergeRepository<
  'calendarConnections',
  CalendarConnection,
  CreateCalendarConnectionInput,
  UpdateCalendarConnectionInput
>('calendarConnections');

export const getAllCalendarConnections = connectionsRepo.getAll;
export const getCalendarConnectionById = connectionsRepo.getById;
export const createCalendarConnection = connectionsRepo.create;
export const updateCalendarConnection = connectionsRepo.update;
export const removeCalendarConnection = connectionsRepo.remove;

// ── Event links ────────────────────────────────────────────────────────────

const linksRepo = createAutomergeRepository<
  'calendarEventLinks',
  CalendarEventLink,
  CreateCalendarEventLinkInput,
  UpdateCalendarEventLinkInput
>('calendarEventLinks');

/**
 * Composite link id — `${connectionId}:${activityId}`. Deterministic so creation
 * is idempotent (cross-device: two devices creating the same link converge on the
 * same key) and lookups are O(1).
 */
export function calendarEventLinkId(connectionId: string, activityId: string): string {
  return `${connectionId}:${activityId}`;
}

export const getAllCalendarEventLinks = linksRepo.getAll;
export const updateCalendarEventLink = linksRepo.update;
export const removeCalendarEventLink = linksRepo.remove;

export function getCalendarEventLink(
  connectionId: string,
  activityId: string
): Promise<CalendarEventLink | undefined> {
  return linksRepo.getById(calendarEventLinkId(connectionId, activityId));
}

/** Upsert-by-id create using the composite key (idempotent across devices). */
export function createCalendarEventLink(
  input: CreateCalendarEventLinkInput
): Promise<CalendarEventLink> {
  return linksRepo.createWithId(calendarEventLinkId(input.connectionId, input.activityId), input);
}

export function removeCalendarEventLinkById(
  connectionId: string,
  activityId: string
): Promise<boolean> {
  return linksRepo.remove(calendarEventLinkId(connectionId, activityId));
}

/**
 * Forget a link reconcile judged ORPHANED (its activity was gone when the plan was made),
 * unless the activity is back now. Reconcile plans from a snapshot and applies later; a
 * calendar file import re-run in between re-creates the same derived activity id, and so the
 * same link id (`${connectionId}:${activityId}`), which is valid again and must stay.
 * Resolves false when the link was kept (or was already gone).
 */
export async function removeOrphanedCalendarEventLink(
  connectionId: string,
  activityId: string
): Promise<boolean> {
  if (projectionGetById('activities', activityId)) return false;
  return linksRepo.remove(calendarEventLinkId(connectionId, activityId));
}

/** All links for a connection — used by disconnect/GC to find this connection's events. */
export async function getCalendarEventLinksForConnection(
  connectionId: string
): Promise<CalendarEventLink[]> {
  const all = await getAllCalendarEventLinks();
  return all.filter((l) => l.connectionId === connectionId);
}

// ── One-time import (#94) ──────────────────────────────────────────────────

// Moved to `importErrors.ts` (#107) so the statement import throws the same class; re-exported
// here so existing importers and their tests keep one import path.
export { ImportNotVisibleError };

export interface ImportEntry {
  activity: CreateFamilyActivityInput;
  /** Everything but `activityId`, which this function mints and fills in. */
  link: Omit<CreateCalendarEventLinkInput, 'activityId'>;
}

/**
 * Write imported activities AND their calendar links in ONE Automerge change.
 *
 * The atomicity is not a nicety, it closes a duplicate-creating hole. If the
 * activities landed and the links did not, the next reconcile would see pushable
 * activities with no links, take the "never pushed" branch, and INSERT fresh
 * events beside the user's originals: exactly the duplication this whole feature
 * exists to prevent. An activity with no link is the dangerous state; a link with
 * no activity is the benign one (the reconcile plan collects it as an `unlink`).
 * One batch makes the dangerous state unrepresentable, so there is no
 * partial-success path to design for and no compensating delete to get wrong.
 *
 * `createLists` is the precedent for the shape, but it cannot be reused: it mints
 * its ids internally and returns them only after the batch has committed, so a
 * link could not reference its activity inside the SAME change. Here the activity
 * ids are generated up front for that reason.
 *
 * The link is REQUIRED in the type: for the Google import an activity without one is
 * the dangerous state above. The calendar file import, whose unmatched events are meant
 * to be pushed, has its own entry point (`createFileImportedActivities`).
 */
export async function createImportedActivities(entries: ImportEntry[]): Promise<FamilyActivity[]> {
  // An empty batch is a pointless change, projection delta and sync payload.
  if (!entries.length) return [];
  return writeImportBatch(
    entries.map((entry) => ({ id: generateUUID(), activity: entry.activity, links: [entry.link] })),
    toISODateString(new Date())
  );
}

/** One activity of an import batch with its (zero or more) links. */
interface ImportBatchItem {
  id: string;
  activity: CreateFamilyActivityInput;
  links: ReadonlyArray<Omit<CreateCalendarEventLinkInput, 'activityId'>>;
}

/**
 * The shared body of both imports: one `set` per activity and per link, plus any extra
 * ops, in ONE Automerge change; then the projection check. Every activity and link is
 * stamped with `now`.
 */
async function writeImportBatch(
  items: readonly ImportBatchItem[],
  now: ISODateString,
  extraOps: readonly MutationOp[] = []
): Promise<FamilyActivity[]> {
  const ops: MutationOp[] = [];
  const activities: FamilyActivity[] = [];

  for (const item of items) {
    const activityId = item.id;
    const activity = toPlain(
      stripUndefined({
        ...(item.activity as Record<string, unknown>),
        id: activityId,
        createdAt: now,
        updatedAt: now,
      })
    ) as unknown as FamilyActivity;
    activities.push(activity);
    ops.push({ op: 'set', collection: 'activities', id: activityId, entity: activity });

    for (const input of item.links) {
      const linkId = calendarEventLinkId(input.connectionId, activityId);
      const link = toPlain(
        stripUndefined({
          ...(input as Record<string, unknown>),
          activityId,
          id: linkId,
          createdAt: now,
          updatedAt: now,
        })
      ) as unknown as CalendarEventLink;
      ops.push({ op: 'set', collection: 'calendarEventLinks', id: linkId, entity: link });
    }
  }
  ops.push(...extraOps);

  await mutate({ op: 'batch', ops });

  // Guards the PROJECTION DELTA, not the write: a `set` cannot silently no-op, but
  // a write that never landed where readers look would otherwise be recorded as a
  // success here and surface much later as inexplicably missing activities. Same
  // reasoning as `createLists`. Callers must NOT tell the user "nothing was
  // imported", because a retry would make a second set.
  const missing = activities.filter((a) => !projectionGetById('activities', a.id));
  if (missing.length) throw new ImportNotVisibleError(missing.length, activities.length);

  return activities;
}

// ── Calendar file import (plan 2026-12-03) ─────────────────────────────────

const fileImportsRepo = createAutomergeRepository<
  'calendarFileImports',
  CalendarFileImport,
  CreateCalendarFileImportInput
>('calendarFileImports');

export const getAllCalendarFileImports = fileImportsRepo.getAll;
export const getCalendarFileImportById = fileImportsRepo.getById;

/** One activity of a calendar file import, under its DERIVED id, with its links (if any). */
export interface FileImportBatchEntry {
  id: string;
  activity: CreateFamilyActivityInput;
  links: ReadonlyArray<Omit<CreateCalendarEventLinkInput, 'activityId'>>;
}

/**
 * Write one chunk of a calendar file import: activities AND every link of each, plus the
 * import record when given (chunk 0), in ONE Automerge change.
 *
 * - Ids are derived from the event UID, so an id already in the projection (an earlier
 *   import, another device, an earlier chunk of a retried import) is SKIPPED, never
 *   overwritten: a whole-entity `set` would wipe the family's edits to it.
 * - Every activity is stamped `createdAt = updatedAt = stampedAt`, the one timestamp the
 *   caller passes to every chunk and records as `importedAt`. Removal reads "unchanged since
 *   the import" from that equality.
 * - A matched event's links travel in the SAME change as its activity: the only safeguard
 *   an older build honours against pushing a duplicate (plan section 3).
 * - The record is built here (the store never constructs raw mutation ops) and written
 *   whenever it is given, so no activity ever carries an `importId` without its record.
 *
 * Returns the activities written and how many stale imported-event links were deleted (for
 * the caller's diagnostics). Throws `ImportNotVisibleError` when the change committed but is
 * not in the projection (a retry is SAFE here: the ids are derived).
 */
export async function createFileImportedActivities(
  entries: readonly FileImportBatchEntry[],
  opts: { stampedAt: ISODateString; importRecord?: CreateCalendarFileImportInput & { id: string } }
): Promise<{ activities: FamilyActivity[]; staleLinksRemoved: number }> {
  const fresh = entries.filter((e) => !projectionGetById('activities', e.id));
  const extraOps: MutationOp[] = [];
  // A removed import leaves its imported-event links for reconcile to forget. Re-imported
  // under the same derived id before that, such a link would come back to life: written
  // again (a `set` on the same id) when the event still matches, fine; but when it no longer
  // matches, the stale `external` link would silently stop the new activity ever syncing.
  // So a fresh entry's leftover imported-event link that this entry does not rewrite is
  // deleted in the same change. A beanies-created leftover is kept: it still names the
  // Google event beanies pushed for this very id, so reconcile updates it, not a copy.
  const rewritten = new Set(
    fresh.flatMap((e) => e.links.map((l) => calendarEventLinkId(l.connectionId, e.id)))
  );
  const freshIds = new Set(fresh.map((e) => e.id));
  for (const link of projectionList('calendarEventLinks')) {
    if (!freshIds.has(link.activityId) || beaniesMayDelete(link)) continue;
    if (rewritten.has(link.id)) continue;
    extraOps.push({ op: 'delete', collection: 'calendarEventLinks', id: link.id });
  }
  const staleLinksRemoved = extraOps.length;
  if (opts.importRecord) {
    const record = toPlain(
      stripUndefined({
        ...opts.importRecord,
        createdAt: opts.stampedAt,
        updatedAt: opts.stampedAt,
      })
    ) as unknown as CalendarFileImport;
    extraOps.push({ op: 'set', collection: 'calendarFileImports', id: record.id, entity: record });
  }
  if (!fresh.length && !extraOps.length) return { activities: [], staleLinksRemoved: 0 };
  const activities = await writeImportBatch(fresh, opts.stampedAt, extraOps);
  return { activities, staleLinksRemoved };
}

/**
 * Remove a calendar file import: the given activities AND the import record in ONE
 * change, so no Imported row is ever left whose Remove does nothing. The activity ids come
 * from `planImportRemoval` (unchanged and unreferenced only); their links are left for
 * reconcile, which deletes beanies-pushed events and only forgets `external` ones. A
 * missing id is a no-op.
 */
export async function removeFileImport(
  importId: string,
  activityIds: readonly string[]
): Promise<void> {
  const ops: MutationOp[] = activityIds.map((id) => ({
    op: 'delete',
    collection: 'activities',
    id,
  }));
  ops.push({ op: 'delete', collection: 'calendarFileImports', id: importId });
  await mutate({ op: 'batch', ops });
}
