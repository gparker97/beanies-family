# ADR-050: Calendar file import: derived identity, and links written with the activity

- **Status:** Accepted
- **Date:** 2026-12-03
- **Related:** ADR-044, ADR-048; tracker #159 (builds the base for #160, and does not need #157)
- **Plan:** `~/projects/beanies-ops/docs/plans/2026-12-03-calendars-area-and-calendar-file-import.md`

## Context

Families moving from another calendar app can export a standard calendar file (`.ics`). #159 imports that file into ordinary activities. Three things make this more than a parser:

1. Every activity with no `CalendarEventLink` is pushed to every connected Google calendar by the reconcile, on this build and on every older build still syncing the same family file. Importing an export of a calendar that is already connected would write every event back as a duplicate.
2. The same file can be imported twice, on two devices, or again after a partial failure.
3. An import has to be removable later without deleting anything the family has since made its own.

## Decision

1. **The activity id is derived from the event.** `uuidFromParts(['ical-uid', familyId, uid])` for an event, with the occurrence date appended for a skipped or edited occurrence. A second import finds the ids present and adds nothing; two devices converge; a failed import is completed by choosing the file again. The family id is part of the hash because the Google event id is derived from the activity id and a conflicting insert becomes a patch: without it, two families importing one file onto a shared Google calendar would overwrite each other's events. The prefix is `ical-uid`, not anything file-specific, so a later provider that speaks the same format (#160) mints the same ids. No provider-named field is added to an activity.
2. **A match is by UID, and its link is written in the same change as the activity.** Before review, each connected calendar is read over the import's span and events are matched on `iCalUID` only. There is no title or time matching: a wrong match would silently stop an event syncing. A matched activity is created together with one link per matching connection. A link is data older builds already understand, so it is the only safeguard that holds across versions; a new "do not push" field would be ignored by them.
3. **Matched links are always `external`.** The file's copy is lossy (notes are stripped and capped, and the export may be older than the event), so beanies never writes to an event that was already in the calendar. Edits made in beanies to those events are not sent to that calendar. Events that were not there are pushed and stay in sync as usual.
4. **If a connected calendar cannot be read, or the read is cut short, the import waits.** Importing blind is the one path that can duplicate.
5. **Removal is by batch, and conservative.** A `calendarFileImports` record per import and an `importId` on each activity it wrote. An activity is removed only when it and its children still carry `createdAt === updatedAt === importedAt`, have no trip, photos or references from lists, to-dos, transactions or recurring items. The equality with the record's `importedAt` is load-bearing: an older build's series split copies `importId` onto a new series with fresh, equal timestamps, and only that comparison keeps the split from being removed. It must never be relaxed to `createdAt === updatedAt`.
6. **The reader is hand-written and narrow.** A tokenizer with a property allowlist, the CLDR Windows zone map, and the existing `parseRecurrence` and recurrence engine. Time zone definitions inside the file are not interpreted; a zone that cannot be resolved is read as the family's home time and counted. A series that began before the look-back is re-anchored onto an in-range occurrence so the engine never expands from a years-old start.
7. **The push is unchanged.** A rule to stop a reconcile pass on a rate-limit refusal was built and then withdrawn in review: each pass restarts from the head of its task list, so stopping early could stall the tail after a large import. Reordering the reconcile is its own piece of work.

## Consequences

- The no-duplicate guarantee covers calendars connected at the time of the import. A calendar connected afterwards receives every unlinked activity, as it does for any activity.
- An event that reached the calendar by a route that changed its UID is not recognised and is pushed as new.
- The new collection costs older builds one projection rebuild when it first appears (ADR-048's trade), and only for families that use the import.
- A large import pushes many events at once; a rate-limit refusal is retried on later passes exactly as for any activity today.
- File size and per-import limits (`src/constants/calendarFileImport.ts`) are provisional until family-file growth per imported event is measured.
