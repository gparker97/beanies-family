# ADR-051: Calendar providers behind one interface

- **Status:** Accepted
- **Date:** 2026-12-04
- **Related:** ADR-044, ADR-048, ADR-050; tracker #157 (the layer), #160 (the next provider, a device calendar)
- **Plan:** `~/projects/beanies-ops/docs/plans/2026-12-04-calendar-provider-layer.md`

## Context

Calendar sync was written against Google. The push engine, the clash, view and import stores, the pure planners and the Settings cards all spoke Google's event resource, Google's `'primary'` calendar alias and Google's deterministic event ids. A second calendar app (an Apple device calendar is next, #160) could not be added without touching every one of them, and a provider with a different shape (it assigns its own ids, has no sign-in, has no per-event sharing flags) would have been forced into Google's.

## Decision

1. **iCalendar is the neutral vocabulary.** The events the engine writes and reads (`CalendarEventBody`, `SourceEvent`, `ViewSourceEvent`, `EventOccurrence`, in `services/calendar/CalendarClient.ts`) follow RFC 5545 semantics: an all-day `date` has an exclusive end, a `dateTime` carries a zone or an offset, recurrence is RRULE text. The write side is strict; the read side stays loose so a malformed item still reaches the existing malformed and unreadable counters. Google's resource shape exists only inside `providers/google/googleWire.ts`, and the mapper keeps the bytes it sent before the layer.
2. **The push interface is operation-level.** `CalendarClient` exposes `createEvent`, `updateEvent`, `deleteEvent`, `eventExists`, `listOccurrences`, `updateOccurrence`, `cancelOccurrence`, `restoreOccurrence`, `listCalendars` and the read operations, not "insert then patch". The engine never composes Google's calls.
3. **`createEvent` is idempotent per (calendar, activityId) and the provider decides the id.** A repeat (a crash before the link was recorded, or a second device pushing the same activity) must not create a second event and returns the same id. Google derives the id from the activity id and updates in place when it exists; a provider that assigns its own ids must find the event it made before creating another (a tag on the event, or a map).
4. **Remote ids are opaque and stay in `googleEventId`.** The persisted `CalendarEventLink.googleEventId` now holds "the provider's opaque event or occurrence handle". The name is kept on purpose: renaming a persisted Automerge field means a migration, and builds from before this one read and write that field (a new field would drift from it on a shared family file). Code reads and writes it only through `remoteEventIdOf` and `remoteEventIdField` in `utils/calendar/linkOwnership.ts`, so a later rename is one place.
5. **Calendar ids never collide across providers, and a device-bound provider always stores a destination.** Google ids are email-shaped or end in `@group.calendar.google.com`; a device calendar uses UUIDs, so one same-calendar rule (`connectEligibility.resolveCalendarId`) stays valid across providers. The `'primary'` alias and its email resolution are Google's only; a device-bound provider always stores a non-empty `destinationCalendarId`. Every "no destination stored" fallback goes through `destinationCalendarOf(connection)`, which falls back to the provider's `defaultCalendarId`.
6. **A provider is one module in `providers/registry.ts`.** `CalendarProviderModule` (`providers/types.ts`) has an `id`, a lazy `client()`, `defaultCalendarId`, and the required `releaseCredential` and `canListCalendars` (a device-bound provider makes them a no-op and `true`, so a disconnect never needs a provider check). Two facets are optional: `ownEventIds` (only a provider whose event ids beanies chooses; otherwise own-event recognition rests on links) and `auth` (only a credential-based provider; a device-bound one has no sign-in). Capabilities choose the module from the record they act on (`providerFor`, `clientFor`, `authFor`), never a hard-wired provider. A per-connection decision uses that connection's own id rule; only clash, view and file import, which span every provider, use the set from `ownEventIdRules()`.
7. **A record from a provider this build does not know is invisible to it.** `supportedCalendarRecords` filters connections, view accounts and viewed calendars at the four store reads, and every id-based entry point that writes or reads remotely resolves its record through the guard before it acts (`supportedConnectionById` in the sync store, the same account check for a viewed calendar in the view store; a consent that lands on a connection of another provider is refused), so a stray id never reaches `providerFor` and a newer build's record is never written. Each skipped record is logged once per session (`calendar-provider`, `unsupported-provider-skipped`). The limit: only builds from this one onward have the guard. Older builds still treat every connection as Google, so #160 must handle an Apple record reaching an older build.
8. **The view-read guard is shared.** `assertViewedPair` (`services/calendar/viewReadGuard.ts`) is called first by every provider's `listEventsForView`, so no provider can read a calendar the family did not add.
9. **The boundary is lint-enforced.** Calendar-feature code (stores, utils, composables, Settings and planner calendar components) may not import `providers/google/**` or `services/google/**`; the Google provider may not import the registry or `pendingConsent` (a cycle). Tests are exempt. See `eslint.config.js`.

## How to add a provider

1. Add `providers/<name>/` with a client implementing `CalendarClient` (idempotent `createEvent`; classified `CalendarApiError`s; `deleteEvent` and `eventExists` idempotent; call `assertViewedPair` first in `listEventsForView`) and an `index.ts` exporting a `CalendarProviderModule`. Import only `providers/types.ts` and the neutral modules, never the registry.
2. Register the module in `CALENDAR_PROVIDER_MODULES` and add its id to `CalendarProvider` (`types/models.ts`) and an entry to `CALENDAR_PROVIDERS` (`constants/calendarProviders.ts`, which carries its mark). `registry.test.ts` fails if the two lists drift.
3. Decide the facets: `ownEventIds` only if beanies chooses its ids; `auth` only if it signs in. Give it a non-empty default destination if it is device-bound.
4. Add its connect UI (the current modal is the Google consent modal), and run the shared provider contract tests against it.

## Consequences

- Google behaves as before: the same requests, bodies, key order and log messages; this was verified with golden wire tests written before the move.
- A new provider is a module plus its client and connect UI, not a change through the engine and the stores.
- `googleEventId` is a misleading name until a migration is worth doing; the accessor contains the damage.
- A build older than this one that meets a non-Google connection will treat it as Google. Nothing ships such a record until #160.
- The UI copy and the connect modal stay Google-labelled; making them provider-aware belongs to #160.
