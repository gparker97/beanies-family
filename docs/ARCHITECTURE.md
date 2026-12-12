# Architecture Overview

> **Last updated:** 2026-03-04

## High-Level Architecture

beanies.family is a **local-first, single-page application** (SPA) built with Vue 3. All family data lives in an **Automerge CRDT document** (in memory), encrypted with a per-family AES-256-GCM key and persisted to both a local IndexedDB cache and a cloud `.beanpod` V4 file. Authentication uses the family key model — each member's password (or passkey PRF) unwraps the shared family key via AES-KW.

### Architecture Pattern: MVO (Model / View / Orchestrator)

The app follows the **MVO** pattern — not MVC. The distinction matters because Pinia stores and composables do far more than traditional controllers: they orchestrate multi-step async workflows across the CRDT layer, encryption, IndexedDB persistence, Google Drive sync, and UI state.

| Layer            | Implementation                                                                 | Responsibility                                                                                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Model**        | Automerge CRDT document (source of truth) + Pinia stores (reactive projection) | Hold and mutate data. The Automerge doc is the durable model; stores expose reactive computed state derived from it.                                                                                                   |
| **View**         | Vue 3 components (`src/pages/`, `src/components/`)                             | Render state reactively and emit user intents. Views never call services or repositories directly — they always go through stores.                                                                                     |
| **Orchestrator** | Pinia stores (`src/stores/`) + composables (`src/composables/`)                | Coordinate workflows: user action → CRDT mutation → bump `docVersion` → trigger persistence (IndexedDB) → trigger sync (Drive). Handle error recovery, retry logic, conflict resolution, and cross-store coordination. |

Vue's reactivity system means views subscribe to state directly — there is no controller explicitly pushing data to the view. This is the defining characteristic of MVO over MVC: the orchestrator manages _workflows_, not _request/response cycles_.

```
┌──────────────────────────────────────────────────────────────┐
│                         Browser                              │
│                                                              │
│  ┌──────────┐   ┌──────────┐   ┌──────────────────────────┐ │
│  │ Vue 3    │──▶│ Pinia    │──▶│ Automerge Repository     │ │
│  │ Pages    │   │ Stores   │   │ Factory (CRDT in RAM)    │ │
│  └──────────┘   └──────────┘   └────────────┬─────────────┘ │
│       │                                      │               │
│       ▼                          ┌───────────┴────────────┐  │
│  ┌──────────┐                    │  Doc Service           │  │
│  │ Vue      │                    │  (docVersion shallowRef│  │
│  │ Router   │                    │   + changeDoc/mergeDoc)│  │
│  └──────────┘                    └───────────┬────────────┘  │
│                                   ┌──────────┴──────────┐    │
│                                   ▼                     ▼    │
│                          ┌──────────────┐   ┌─────────────┐  │
│                          │ Persistence  │   │ Sync Service │  │
│                          │ Cache (IDB)  │   │ (File/Drive) │  │
│                          └──────────────┘   └──────┬──────┘  │
│                                                    │         │
│                                       ┌────────────▼───────┐ │
│                                       │ Family Key Service │ │
│                                       │ (AES-GCM + AES-KW)│ │
│                                       └────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
                          │
          ┌───────────────┼───────────────┬───────────────┐
          ▼               ▼               ▼               ▼
    ┌──────────┐    ┌──────────┐    ┌─────────┐    ┌──────────┐
    │ Local    │    │ Google   │    │Exchange │    │ zh.ts    │
    │ .beanpod │    │ Drive    │    │Rate API │    │ (lazy)   │
    │ File     │    │ (PKCE)   │    │ (CDN)   │    │ chunk    │
    └──────────┘    └──────────┘    └─────────┘    └──────────┘
```

## Data Flow

1. **User actions** trigger Vue component methods
2. Components call **Pinia store actions** (never repositories directly)
3. Stores call **Automerge repository** methods which mutate the in-memory CRDT document
4. Mutations bump `docVersion` (a `shallowRef`), triggering Vue reactivity
5. A debounced persist callback (500ms) encrypts the Automerge binary with the family key and writes to the IndexedDB cache
6. If sync is enabled, data changes trigger **debounced saves** (2s) to the `.beanpod` V4 file (local or Google Drive)

## Layer Responsibilities

### Pages (`src/pages/`)

- Full-page Vue components, one per route
- Consume Pinia stores for state and actions
- Handle user interactions and form submissions
- All routes lazy-loaded for code splitting

### Stores (`src/stores/`)

- Pinia stores using Composition API style
- Single source of truth for reactive state
- Orchestrate business logic (e.g., updating account balance on transaction)
- Call Automerge repository methods for CRUD

### Services (`src/services/`)

- **automerge/**: Document service (singleton CRDT), repository factory, persistence cache
- **sync/**: File System Access API integration, Google Drive storage, file handle persistence, sync coordination
- **crypto/**: AES-GCM encryption with PBKDF2 key derivation, family key service (AES-KW wrapping), invite token service
- **auth/**: Password hashing (`passwordService.ts`), passkey/WebAuthn support (`passkeyService.ts`)
- **google/**: OAuth PKCE proxy client (`oauthProxy.ts`), Drive API client (`driveService.ts`)
- **exchangeRate/**: Free currency API integration with fallback
- **recurring/**: Recurring transaction processor (runs on app startup)
- **translation/**: `uiStrings.ts` (en, beanie) plus `zh.ts` (Chinese), loaded by `translationStore` through a lazy `import('./zh')` chunk; no network call (ADR-040)
- **indexeddb/**: Registry database, active family tracking, database cleanup utilities

### Composables (`src/composables/`)

- `useCurrencyDisplay`: Currency conversion and formatting with exchange rate lookups
- `useExchangeRates`: Exchange rate management and auto-update
- `useTranslation`: Translation with IndexedDB caching and beanie mode
- `usePrivacyMode`: Global privacy toggle (mask/reveal financial figures)
- `useCountUp`: Animated number transitions with ease-out cubic easing
- `useReducedMotion`: Respects `prefers-reduced-motion` system preference
- `useCelebration`: Singleton celebration triggers (toasts + modals)
- `useConfirm`: Singleton branded confirmation dialogs (`confirm()` / `alert()`)
- `useSounds`: Web Audio API synthesised sound effects (zero bundle size)
- `useInstitutionOptions`: Merges predefined + custom institutions for combobox
- `useMemberAvatar`: Maps member gender/age to avatar variant + PNG path
- `useClipboard`: Cross-browser clipboard write with fallback

### Constants (`src/constants/`)

- `icons.ts`: Central registry of ~72 beanie-styled SVG icon definitions
- `navigation.ts`: Shared `NavItemDef[]` consumed by sidebar (and future mobile nav)
- `avatars.ts`: Avatar variant → PNG path mappings
- `institutions.ts`: 22 predefined global banks for combobox
- `categories.ts`: Income/expense category definitions
- `currencies.ts`: Supported currencies with metadata

### UI Components (`src/components/ui/`)

- Base components: BaseButton, BaseCard, BaseCombobox, BaseInput, BaseModal, BaseSelect, BaseMultiSelect
- Brand components: BeanieIcon, BeanieAvatar, BeanieSpinner, ConfirmModal, CelebrationOverlay, EmptyStateIllustration
- Consistent styling via Tailwind CSS 4 utility classes with brand design tokens

## Data Storage

### Automerge Document (`FamilyDocument`)

All family data lives in a single Automerge CRDT document per family. Collections use `Record<string, Entity>` maps (not arrays) for clean CRDT merge semantics:

| Collection        | Entity Type      | Notes                                                         |
| ----------------- | ---------------- | ------------------------------------------------------------- |
| familyMembers     | FamilyMember     | Keyed by member UUID                                          |
| accounts          | Account          | Keyed by account UUID                                         |
| transactions      | Transaction      | Keyed by transaction UUID                                     |
| assets            | Asset            | Keyed by asset UUID                                           |
| goals             | Goal             | Keyed by goal UUID                                            |
| budgets           | Budget           | Keyed by budget UUID                                          |
| recurringItems    | RecurringItem    | Keyed by item UUID                                            |
| todos             | TodoItem         | Keyed by todo UUID                                            |
| activities        | FamilyActivity   | Keyed by activity UUID                                        |
| vacations         | FamilyVacation   | Keyed by vacation UUID                                        |
| photos            | PhotoAttachment  | Metadata only — bytes live in Drive (see Photo Storage below) |
| favorites         | Favorite         | Per-member content (The Pod — see below)                      |
| sayings           | Saying           | Per-member content (The Pod)                                  |
| memberNotes       | MemberNote       | Per-member content (The Pod)                                  |
| allergies         | Allergy          | Per-member, severity-sorted (The Pod)                         |
| medications       | Medication       | Per-member, optional bottle photos (The Pod)                  |
| recipes           | Recipe           | Family-wide, 1–4 photos each (The Pod)                        |
| cookLogs          | CookLog          | Family-wide, `recipeId` ref, 5-star rating (The Pod)          |
| emergencyContacts | EmergencyContact | Family-wide phonebook (The Pod)                               |
| settings          | Settings         | Singleton (direct property)                                   |

### Automerge Persistence Cache

Each family's Automerge binary is encrypted and cached in IndexedDB: `beanies-automerge-{familyId}`. This cache is ephemeral — deleted on sign-out. It enables fast startup without re-reading the cloud file.

### Registry Database

A shared `beanies-registry` database stores cross-family metadata:

| Object Store       | Purpose                                                          |
| ------------------ | ---------------------------------------------------------------- |
| families           | Family list (id, name, createdAt)                                |
| userFamilyMappings | Maps auth users to families                                      |
| globalSettings     | Device-level prefs (theme, language, rates, cached family keys)  |
| passkeys           | WebAuthn passkey registrations (device-level, survives sign-out) |

### File Handle Database

`beanies-file-handles` (version 1) stores File System Access API handles per family using `syncFile-{familyId}` keys. Also stores Google OAuth refresh tokens (`googleRefreshToken-{familyId}`) and provider config (`providerConfig-{familyId}`).

### Photo Storage

Photo bytes live in the user's Google Drive inside the **shared** `beanies.family` app folder — the same folder the `.beanpod` lives in. The Automerge document holds only `PhotoAttachment` metadata (`driveFileId`, dimensions, mime, timestamps, optional `createdBy`, optional `deletedAt` tombstone). Thumbnails and full-size renders are served directly from Drive's `thumbnailLink` CDN (`=s400` and `=s2048` respectively) — no client-side thumbnail generation, no IndexedDB blob cache.

- **Not encrypted.** `.beanpod` is AES-GCM encrypted because it holds structured sensitive data; photos are different and live in the user's own Drive, which the user already trusts for every other Drive-stored file. See [ADR-021](adr/021-photo-storage.md).
- **Multi-member access via folder sharing.** The invite flow shares the `.beanpod`'s parent folder with each invitee. A one-time migration sweep (triggered when `syncStore.driveFileId` becomes available) back-fills folder shares for existing families.
- **Offline queue.** `beanies-photo-queue-{familyId}` IndexedDB holds compressed blobs that were staged for upload while offline. The queue self-drains on the `online` event and is dropped on sign-out alongside other family caches.
- **Missing-photo handling.** 404/403 from Drive flips a runtime `unresolved` flag on the photo. The UI shows a broken-image tile and the viewer surfaces Replace (swap `driveFileId`, keep UUID) / Remove (tombstone) actions. The flag is not persisted.

`src/stores/photoStore.ts` is the orchestrator (MVO-style) that coordinates compress → upload → Automerge write → entity.photoIds. Integration plans (activities, family avatars, todos) register their collection name via `registerPhotoCollection(name)` so the zero-reference GC sweep can cascade.

### The Pod (Family hub)

**The Pod** replaces the old Family page with a six-capability hub backed by 8 per-type Automerge collections, all routed under `/pod/*`:

| Route                     | Page                    | Surface                                                                      |
| ------------------------- | ----------------------- | ---------------------------------------------------------------------------- |
| `/pod`                    | `MeetTheBeansPage`      | Member roster with live highlights + sayings / cookbook rails + sidebar      |
| `/pod/:memberId/:tab?`    | `BeanDetailPage`        | Per-member: Overview / Favorites / Sayings / Allergies / Medications / Notes |
| `/pod/safety`             | `CareSafetyPage`        | Cross-family allergies + active medications + 3 key contacts preview         |
| `/pod/cookbook`           | `FamilyCookbookPage`    | Recipe grid + cookbook-wide stats                                            |
| `/pod/cookbook/:recipeId` | `RecipeDetailPage`      | Recipe with ingredients / steps / notes / cook log + "I cooked this"         |
| `/pod/contacts`           | `EmergencyContactsPage` | Family phonebook — sitters, grandparents, doctors, custom categories         |
| `/pod/scrapbook`          | `FamilyScrapbookPage`   | Merged feed of favorites + sayings + notes across every bean                 |

**Per-type collections over a discriminated union.** Each of the 8 Pod entities (Favorite, Saying, MemberNote, Allergy, Medication, Recipe, CookLog, EmergencyContact) has its own top-level collection + its own `useXxxStore` + its own repository via the `createAutomergeRepository` factory. See [ADR-022](adr/022-pod-architecture.md#1-per-type-automerge-collections-not-one-unified-scrapbookitems-map).

**Photo integrations** reuse ADR-021 end-to-end. Recipes (up to 4 photos), medications (bottle photo, max 1), cook logs (dish photo, max 1), and family-member avatars (1, optional) each call `registerPhotoCollection(name)` so `photoStore.gcOrphans` cascades.

**Pet Beans** are `FamilyMember` records with `isPet: true` — same shape as humans, no email / permissions / invite UI surfaced, auto-pick the `pet-dog` avatar variant via `getMemberAvatarVariant({ ..., isPet })`. Counted in the roster but excluded from invitable-member counts and the Drive folder-share migration.

**Sidebar**: desktop `AppSidebar` and the phone `MobileHamburgerMenu` both render one `AppNavMenu` over three flat accordion sections from `NAV_SECTIONS` (The Treehouse, The Piggy Bank, The Bean Pod). The active row is the most specific nav item for the route (`activeNavItem`). Open/closed state is module-scoped in `useSidebarAccordion` and persisted to `localStorage`, so both surfaces stay in sync; `AppNavMenu` reveals the current route's section on every route change and mount.

**Accent font.** Caveat (handwritten) joins Outfit + Inter as a third brand-sanctioned typeface — saying quotes, polaroid captions, recipe notes only. Never UI chrome. See [ADR-022 §3](adr/022-pod-architecture.md#3-caveat-font-as-a-third-brand-sanctioned-accent).

**Page composition.** Every Pod aggregator page (MeetTheBeans right sidebar, BeanOverview tab) imports `familyStore` only — each sub-module (`OverviewAllergiesModule`, `HeadsUpAllergies`, etc.) imports its own domain store. Prevents god-pages that fan-in 5+ stores.

See [ADR-022](adr/022-pod-architecture.md) for the full decision record covering Pod architecture.

## Entity Relationships

```
FamilyMember (1) ──────▶ (N) Account
                               │
                               ├──▶ (N) Transaction
                               │         │
                               │         └── toAccountId? (transfer target)
                               │
                               └──▶ (N) RecurringItem ──generates──▶ Transaction
                                         (recurringItemId link)

FamilyMember (1) ──────▶ (N) Asset
                                    └── loan? (embedded AssetLoan)

FamilyMember (0..1) ───▶ (N) Goal
                               (memberId null = family-wide)
```

## Key Patterns

### Currency Handling

- All amounts stored with their **original currency** code
- A **display currency** (user setting) is used for aggregated views
- Conversion happens on-demand in the `useCurrencyDisplay` composable
- Exchange rates fetched from free API, cached in settings, refreshed every 24h
- Multi-hop conversion supported (e.g., SGD→USD→EUR via base currencies)

### Automerge-First Architecture

- **Automerge CRDT in memory is the source of truth** — IndexedDB is an encrypted ephemeral cache, deleted on sign-out
- The `.beanpod` V4 file is the durable encrypted copy (local file or Google Drive)
- **V4 beanpod format**: JSON envelope with `version: '4.0'`, `familyId`, `familyName`, `keyId`, per-member `wrappedKeys`, `passkeyWrappedKeys`, `inviteKeys`, and `encryptedPayload` (AES-GCM encrypted Automerge binary)
- **CRDT merge** for cross-device sync: Automerge handles all conflict resolution automatically
- Debounced persistence (500ms for cache, 2s for file save) after mutations
- Sync guards validate `familyId` on save, load, and decrypt to prevent cross-family data leakage
- See [ADR-018](adr/018-automerge-crdt-migration.md) for the migration decision

### App-open sequence and load-time work

1. **Path 1a (local cache).** `loadFromPersistenceCache` posts the projection-snapshot RPC first and the authoritative rebuild second (serial worker FIFO). A snapshot hit fills the stores through `reloadAllStores` and lifts the loading gate at once (`onEarlyPaint`); the `BackgroundSyncBar` shows "refreshing" until the rebuild lands. A miss (absent, version, collections, error) falls through to the rebuild. The rebuild sets `lastSync`; when it did not re-push a projection (heads and build match the snapshot) the second store reload is skipped.
2. **Path 1b (Drive).** With no usable cache, `loadFromFile` reads and decrypts the `.beanpod`, installs the document and reloads the stores.
3. **`open-paint`** fires once, the first time the stores hold data on either path (`snapshot`, `cache`, `drive` or `direct`). See PERFORMANCE.md.
4. **Load-time maintenance runs last.** `reloadAllStores` then calls `runLoadMaintenance`, which runs the registered writers once the stores come from the authoritative document.

**Rule: store loaders are read-only.** A loader that awaits a document write makes the open wait for the whole rebuild, because every write queues behind it in the worker. Writers that act on load (daily list reset, to-do roll, recurring items, chore mark sweep, family roles, linked-loan migration) register with `registerLoadMaintenance` in `src/services/automerge/loadMaintenance.ts` and run after the authoritative load, never awaited by the reload. Automatic writers guard their own entry on `storesAuthoritative`.

**Load-phase guard.** `reloadAllStores` brackets its loaders with `beginLoadPhase` / `endLoadPhase`. A `docClient.mutate` inside one is a defect: unit tests throw and fail, production still sends the write and reports `load-phase-write` once per session. See [ADR-047](adr/047-load-time-writers-after-authoritative-load.md) and [ADR-032](adr/032-off-main-thread-automerge.md).

### Reload only when the content changed

The Drive change probe (`remoteBaseline.ts`, `compareMarkers`) is the one comparator for "did the file change". Everything below sits on the same open and poll sequence as above.

- **Content id first.** The probe and the upload acknowledgement carry Drive's `md5Checksum`, stored as `md5:<hex>`. When both sides have one, equal ids mean unchanged whatever `version` says, and a different id means read. Without an id on either side (legacy baseline rows, the local-file, Capacitor and memory providers) the comparison falls back to the `version` counter. Every upload re-encrypts with a fresh IV, so new bytes always get a new id.
- **A `version` jump is not a race by itself.** Drive keeps advancing `version` after an upload while the bytes stay the same. A write whose `version` advance is above 1 is committed as clean when its acknowledgement carries a content id, and the follow-up probe decides: `unchanged` when Drive still holds our own bytes, `changed` only when a peer wrote after us.
- **The boot read is skipped when nothing changed.** On path 1a, a baseline with a content id probes first; equal content and equal document heads mean no download and no second Automerge load, whatever the baseline's age. Differing or unknown heads always read, because an inequality cannot tell "ahead" from "behind". The one-hour trust window survives only for baselines without a content id.
- **A read does not stamp the baseline until its merge is confirmed.** `load()` keeps its pre-read probe in a pending marker and leaves the baseline alone. `confirmRemoteMerged(heads, envelopeFp)` learns the marker and commits straight after the merge; it commits nothing when a newer baseline commit landed meanwhile, and nulls the revision when the probe failed. Why: a save that fires while the download is still running used to see the freshly stamped baseline, answer "unchanged", skip its own read and upload without the lineage guard ever running. With the marker pending, that save compares against the previous baseline, reads and merges for itself (logged as `read-overlap`), and so passes the lineage guard before writing.
- **Hidden tabs do not poll.** The 10 s Drive poll runs only while the document is visible, and a tab probes at once each time it becomes visible. The always-on wall holds a wake lock and stays visible, so it keeps polling.
- **The save on tab hide and unload skips only when nothing changed.** Only those two callers pass `skipIfClean`. The skip needs the document heads to equal the committed baseline's and the envelope fingerprint to equal the one recorded at the last landed write or merge, with no save pending, in flight, queued offline or failed. Document and envelope must both match. See the 2026-11-15 addendum to [ADR-032](adr/032-off-main-thread-automerge.md). Every other save path still uploads.

### Write-path rule: the worker reconciles

- Stores and repositories send **whole-value `patch`es** plus a `base`. The repository attaches `base` from the projection automatically (`patchOp` in `automergeRepository.ts`; `saveSettings` for settings), so call sites do not pass it.
- The doc worker **reconciles** each patch into fine-grained writes (per-key assignment, `splice` insert/remove/move), so concurrent edits to the same list, photo set, loan or settings array both survive a merge. See `src/services/automerge/worker/reconcile.ts`.
- **Never hand-build a CRDT op at a call site**, and never rebuild-and-reassign an array or object. Send the new value and let the worker work out the edits.
- `set` is for **creates and whole-invariant entities only** (for example responsibility cards). It replaces the entity whole by design.
- Edit modals send only what the user changed: pass `snapshot` to `useFormModal` and save with `formDiff.changes(payload)`, which diffs against a snapshot taken when the form opened.
- **Balances, goal progress and loan balances are adjusted, never absolute-written.** Send the delta through the repository's relative op (`incrementBalance`, `applyContribution`, `applyLoanPayment`); the worker folds the adjustment into a merge-safe Counter (ADR-039 Phase 2 addendum). A rebase replaces increments with put-only carry registers, and whether Counters are written at all is a registry-served switch, default off (ADR-039 writer flip addendum).
- See [ADR-039](adr/039-fine-grained-crdt-writes.md) for the four laws, the `base` contract and the accepted residuals.

### Recurring Transactions

- `RecurringItem` is a template, not a transaction itself
- Processor runs on app startup, generates transactions for all due dates since last processed
- Supports daily, monthly (day-of-month), and yearly (month + day) frequencies
- Day-of-month capped to actual days in month (e.g., 31st → 28th in February)
- Generated transactions are linked back via `recurringItemId`

### Navigation Architecture

- Navigation items defined once in `src/constants/navigation.ts` as a shared `NavItemDef[]`
- `PRIMARY_NAV_ITEMS` (7 items) and `SECONDARY_NAV_ITEMS` (2 items) exported for consumers
- Desktop sidebar (`AppSidebar.vue`) consumes these constants with emoji icons and active state styling
- Designed for reuse by future mobile bottom nav and hamburger menu (see v5 UI proposal)
- Each item has: `labelKey` (i18n), `path` (route), `emoji` (icon), `section` (primary/secondary)

### Authentication

- **Family key model**: A random 256-bit AES-GCM family key encrypts the Automerge document. Each member's key is wrapped individually via AES-KW (see [ADR-019](adr/019-family-key-encryption.md)):
  - **Password path**: PBKDF2 (iteration count recorded with each wrap, see ADR-041) derives an AES-KW wrapping key → unwraps the family key
  - **Passkey PRF path**: Authenticator PRF output → HKDF → AES-KW key → unwraps family key directly (true passwordless)
  - **Invite token path**: PBKDF2 from one-time token → AES-KW key → unwraps family key for new members (24h expiry)
- **Single password**: Member password both proves identity and unwraps the family key — no separate file decrypt step
- **Biometric login (passkeys)**: WebAuthn with PRF extension replaces password entirely on supported platforms
  - Passkey registrations stored in registry DB (device-level, survives sign-out)
  - Password changes re-wrap the family key (no need to re-encrypt entire document)
  - See [ADR-015](adr/015-passkey-biometric-authentication.md) for the passkey decision
- **Trusted device mode**: Family key cached in `globalSettings.cachedFamilyKeys` for passwordless re-entry on personal devices
- **Member lifecycle**: Owner creates member → generates invite link (magic link + QR) → new member redeems token and sets password
- Per-family database isolation prevents cross-user data leakage
- No cloud auth dependencies — the `.beanpod` file IS the auth database

### Calendar file import

A calendar file (`.ics`) is read entirely on the device (see [ADR-050](adr/050-calendar-file-import-identity-and-linked-at-creation.md)). The pipeline is pure functions under a store, the same shape as the Google one-time import and the statement import:

`readCalendarFile` (size and content check) → `readIcs` (`parseIcs` tokenizer + `toImportEvents`, time-sliced on the main thread) → `applyRange` (look-back) → `planFileImport` (dedupe, drafts, remote matches) → `calendarFileImportStore` (review state) → `calendarRepository.createFileImportedActivities` (chunked; each activity and its calendar links in one change).

- **Identity** is derived, never random: an activity id is a hash of the family id and the event's UID, so importing the same file twice, or on two devices, converges on the same records.
- **No duplicates in a connected calendar**: before review, each connected calendar is read and events are matched by UID. A matched activity is written together with an `external` link in the same change, which is the only safeguard older builds honour. If a calendar cannot be read, the import waits.
- **Removal**: each batch has a `calendarFileImports` record and stamps `importId` on its activities. Removing an import deletes only activities untouched since the import and not in use elsewhere (`planImportRemoval`).

### Calendar providers

Every calendar capability (push, one-time import, file-import duplicate check, clash check, view-only reads) goes through one provider-neutral `CalendarClient` interface, with events expressed in iCalendar terms (see [ADR-051](adr/051-calendar-providers-behind-one-interface.md)). A provider is one module registered in `services/calendar/providers/registry.ts`; stores and utils reach it with `clientFor(record)` and `authFor(provider)`, chosen from the record they act on, and never import a provider directly (an ESLint zone enforces it). Google is the first provider, in `providers/google/`. A record from a provider this build does not register is skipped, not an error.

### Stale-file protection

An old copy of the family file must never overwrite newer data or bring back revoked access (full decision and rejected alternatives in [ADR-052](adr/052-stale-file-protection.md)). Drive has no conditional write, and a merge is a union, so the design is four layers and one response, "merge, restore, heal, republish", never "refuse the file":

1. **Cutoff** (`infrastructure/lambda/oauth`): every build sends `app_version`; the proxy can refuse a build below a floor with HTTP 426 `app_update_required` before calling Google. Optional and off by default.
2. **Floor and predicate** (`services/automerge/worker/driveFloor.ts`, `services/sync/staleFileRepair.ts`): one stored record of facts per family (heads Drive has held, lineage, last confirmed write marker); "Drive is behind" is computed at the worker merge, never stored. `driveHoldsDevice()` is the one keep-or-delete decision for sign-out, Clear Data and eviction. Saves stamp the document heads into the Drive file's private properties so a device with no floor can still tell a stale write (flag `driveRestorePoints`).
3. **Restore points** (`services/sync/restorePoints.ts`, flag `driveRestorePoints`): the first save of each 24 hours pins a Drive revision; when no device holds the newer data, the coordinator merges revision payloads (never key dictionaries) newest first until the target heads are held.
4. **Heal and revocation epochs** (`services/automerge/worker/healDisplaced.ts`, `services/sync/envelopeMerge.ts`): at the one document merge, values in a key-merged map that a remote change replaced wholesale are written back by a three-way rule; revocations of reused slots are epochs, mirrored into the encrypted document.

`services/sync/staleFileRepair.ts` is the single main-thread coordinator: it receives every merge outcome through one listener on `docClient`, starts restores, logs every event on surface `stale-file`, and hands each repair to `services/sync/repairNotice.ts`, which shows the calm toast once per event per device (a repair that fell short shows a message that stays until dismissed and pages as critical). Operations: `~/projects/beanies-ops/docs/runbooks/stale-writer.md` and `stale-file-cutoff.md`.

## Observability & Diagnostics

Two complementary telemetry surfaces share one enrichment/redaction core
(`src/utils/diagnosticContext.ts`) — see [ADR-027](adr/027-diagnostic-logging-telemetry.md):

- **Critical errors → Slack** (`src/utils/errorReporter.ts`): toasts, Vue render
  errors, unhandled rejections. Strict allowlist, two-layer dedup, fire-and-forget.
- **Full diagnostic firehose → AWS** (`src/services/telemetry/`): `logEvent()`
  captures the `debug|info|warn|error` stream, batches it (offline-aware queue),
  and POSTs to `POST /logs` on the shared API → telemetry Lambda → its own
  90-day CloudWatch log group. `reportError` also emits a `logEvent`, so every
  Slack error is queryable historically. Query via Logs Insights filtering
  `t = "beanlog"` (the AWS CLI works from a Claude session for triage).
- **Privacy**: the firehose is PII-free — it correlates by `family_id` (random
  UUID), never email. The shared allowlist is re-enforced server-side in the
  Lambda as defense-in-depth. Disclosed in the `zero-knowledge-architecture`
  Help Center article.
- **Alerting** is the client→Slack webhook today; a server-side CloudWatch
  metric-filter → Alarm path is designed-for but deferred (ADR-027).

## Testing

- **Unit tests**: Vitest with happy-dom, files co-located as `*.test.ts`
- **E2E tests**: Playwright with Chromium/Firefox/WebKit, page object model pattern
- **E2E structure**: `e2e/specs/` for tests, `e2e/page-objects/` for page abstractions, `e2e/helpers/` for IndexedDB utilities
- **Linting**: ESLint + Prettier + Stylelint with Husky pre-commit hooks

## UI Design System

The app follows the **Nook UI** design system (v5 proposal: `docs/brand/beanies-ui-framework-proposal-v5.html`):

- **Shape language**: Squircle corners (24px+ radius) on all containers
- **Shadows**: Diffused and subtle (`--card-shadow`, `--card-hover-shadow`)
- **Typography**: Outfit for headings/amounts, Inter for body/data
- **Brand colors**: Heritage Orange (CTAs), Deep Slate (anchor), Sky Silk (calm), Terracotta (warmth), Cloud White (space)
- **Theme skill**: `.claude/skills/beanies-theme.md` — comprehensive design reference (always consult before any UI work)

### Modal System (Three-Tier)

All modals must use the established three-tier architecture. See `.claude/skills/beanies-theme.md` for full specs.

| Tier | Component             | Use Case                                  |
| ---- | --------------------- | ----------------------------------------- |
| 1    | `BaseModal.vue`       | View-only content, custom layouts         |
| 2    | `BeanieFormModal.vue` | All create/edit forms (extends BaseModal) |
| 3    | `ConfirmModal.vue`    | Confirmation dialogs (via `useConfirm()`) |

**Key conventions:**

- Form modals use `BeanieFormModal` with emoji icon box (44×44), Cloud White body, gradient save button
- View/Edit dual-mode: read-only in BaseModal, edit in BeanieFormModal (see `TodoViewEditModal.vue`)
- Shared form components: `FormFieldGroup`, `FamilyChipPicker`, `EmojiPicker`, `AmountInput`, `ConditionalSection`
- Delete confirmations: always via `useConfirm()` composable with `variant: 'danger'`
- Orange gradient for finance forms, purple gradient for to-do forms
