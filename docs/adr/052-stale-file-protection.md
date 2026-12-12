# ADR-052: Stale-file protection

- **Status:** Accepted
- **Date:** 2026-12-12
- **Related:** ADR-024 (join-flow errors), ADR-032 (doc worker), ADR-039 (patch-style writes), ADR-044 (version floors); tracker #77 (revocation tombstones)
- **Plan:** `~/projects/beanies-ops/docs/plans/2026-12-11-stale-file-protection.md`
- **Runbooks:** `~/projects/beanies-ops/docs/runbooks/stale-writer.md`, `~/projects/beanies-ops/docs/runbooks/stale-file-cutoff.md`

## Context

In December 2026 one production family's Drive file was overwritten twice in a week by web builds from July and August 2026. Those builds accept only file version `4.0`, today's files are `6.0`, so they swallow the failed read and upload their months-old cached document over the Drive file with a plain `PATCH`. Their settings save also replaces the whole settings map, so once a current device merged the stale file, newer settings (the plan token, the home time zone) vanished. The file shrank twice.

The requirement is that an old file must never be able to overwrite newer data or give back access that was removed. Four facts shape the answer:

1. Drive has no conditional write. `If-Match` is ignored and v3 returns no etag, so a save is read, merge, export, upload with nothing conditional across it.
2. A merge is a union, so a current device that still holds the newer changes loses nothing by merging a stale file and can republish. What a plain merge cannot bring back is a value inside a map an old build replaced wholesale, and anything held by no device.
3. The envelope's key dictionaries are unions too, so a stale-only wrap returns unless a tombstone names it. The family key is never rotated, so a returned wrap is real access.
4. Every Drive token, for every build since March 2026, is issued by the OAuth proxy Lambda. Old and new builds send identical requests, so the proxy could not tell them apart.

A first attempt, a "stale-writer quarantine", was built the same day without a plan and removed after review found six defects, two of them new ways to lose data. The cause was structural: one fact ("Drive holds a file we do not trust") was taught separately to six code paths.

## Decision

"Never" is delivered as four layers, each closing what the one before cannot.

**Layer 1: the cutoff, at the token proxy.** Every build from this release sends `app_version` on both proxy requests. The proxy has a minimum version and a separate enforce switch: unset does nothing (self-hosters unaffected), set with enforce off logs what it would refuse (report-only), and enforce exactly `"true"` refuses a request whose version is missing, unreadable or below the floor with HTTP 426 `app_update_required` and a readable description, before calling Google. The wording was chosen against a 39-entry fixture of the substrings that make old builds delete their refresh token or mis-classify the failure. A build from this release that is refused shows an update message, keeps its token and does not loop. The floor setting is a Terraform variable with validation; an invalid value fails open.

**Layer 2: the Drive floor and the one predicate.** Each family database on each device keeps one record of facts: the heads this device knows Drive has held (only ever raised), the lineage, and the write marker of its last confirmed write. Nothing stores "behind": it is computed at the worker merge from the remote and the floor, every time. Every save also stamps the document's heads (and lineage) into the Drive file's private app properties, which old builds leave untouched, so any device, including a fresh one, can see that content lacks heads it once held. The test is containment, never equality, so a save whose stamp could not be written is not mistaken for a stale write. One predicate, `driveHoldsDevice()`, decides every delete of the local copy (sign-out, Clear Data, eviction): true only when a metadata read made just now shows Drive's content id is the floor's write marker and the local heads equal the floor heads. Anything unknown keeps the copy and shows the existing unsaved-work confirm with the reason.

**Layer 3: restore points.** The first save of each 24 hours pins that Drive revision (`keepRevisionForever`), up to 40, pruned by `revisions.delete` (Drive cannot unpin a non-head revision), never deleting the head. When neither the remote nor this device holds the target heads (the floor plus the stamped heads), the coordinator lists the revisions, downloads newest first, merges each revision's document payload (never its key dictionaries) until the target is held or the list is exhausted, heals, and saves. A restore runs at most once per event, is bounded, and resumes from a stored record after a closed tab.

**Layer 4: heal and revocation epochs.** At the one document merge (`mergeDocs`), a map known to be key-merged that a remote change replaced is detected from the merge's own operations, and the displaced map's values are written back into the winner by a three-way rule (base, ours, winner), key by key, recursing into nested key-merged maps, so it never fights a later edit. Each displacement is healed once per healing device, recorded in a ledger of flat `displacement|actor` keys. A fresh device runs the same detector once over the whole history. A law test fails any op that assigns a new object over an existing map or list. For access, a new tombstone form, the epoch (`epoch:member:<memberId>:<revokedAtMs>`), revokes everything created before a time for a member's reused slots; single-use slots (passkey, invite, recovery kit) keep slot tombstones; expiry needs no tombstone because entries carry `expiresAt`. Tombstones are mirrored into the encrypted document (`revocations`) and unioned back into the envelope after decryption.

**The response is "merge, restore, heal, republish", never "refuse the file".** Merging is always safe because a merge is a union. The removed attempt refused the stale file, and every code path that met a refused file needed its own branch. Here every path (sign-in, unlock, poll, refresh, save, hydrate, join, family switch) already passes through the one worker merge and inherits the behavior. The coordinator (`services/sync/staleFileRepair.ts`) is the only main-thread place that starts a restore, logs a repair event or hands a notice to the toast; `docClient` stays a facade.

**What the family sees.** A repair that put everything back (a heal that wrote a value, a restore, or a republish over a stale write) shows one calm toast, once per event per device. Two current devices overwriting each other in the same window is ordinary sync: logged and republished, never announced. A repair that fell short shows a message that stays until dismissed, saying some recent changes may be missing, to keep the device signed in and to contact support, and pages `#beanies-errors` as critical. The surface is `stale-file` in `pagingPolicy.ts` and the telemetry Lambda's `SLACK_ESCALATE_SURFACES`; detections and completed repairs are warnings or below and page nobody.

**What is behind the `driveRestorePoints` flag.** The Drive stamp and the restore points, committed off in production. They depend on Drive behaviors verified only with a different OAuth client on the owner's account: the stamp surviving a content-only upload, the revision and pin operations, and the property limits. Not yet verified: the same operations under the app's own client and the `drive.file` scope, on a file another member created and shared through the Picker, a second account with writer access, and the iOS and Android builds reading the same private properties. Until greg's two-account check passes the flag stays off, and every Drive save is the plain media upload, byte for byte as before. The floor, the merge-time check, `driveHoldsDevice()`, the heal and revocation epochs do not depend on the flag.

## Consequences

- A current device that holds newer data can no longer lose it to a stale file, delete its copy while Drive holds less, or lose a value an old build replaced wholesale.
- Old builds cannot get a Drive token once the proxy floor is enforced, so they cannot write at all. Most people on an old build will not read the message (a looping "session expired" prompt on web, a redirect loop on iOS, nothing on native); outreach to stragglers happens before enforce.
- Sign-out while offline on a device that had saved everything now shows the unsaved-work confirm, because it can no longer be proven that Drive still holds the data (accepted, Decision 1).
- Two version floors now exist, the prompt floor (`min-app-version.json`, asks a build to update) and the proxy floor (refuses a token). The rule for every future raise is: prompt floor first, soak, then proxy floor, never the proxy floor above the prompt floor.
- Code that exists only for builds older than this fix carries a comment naming its removal condition (the sunset list is in the cutoff runbook).

## Alternatives considered

- **Conditional Drive writes.** Not available: `If-Match` is ignored and v3 returns no etag (spike S1).
- **Refuse or quarantine a stale file.** Tried and removed. Refusing a file that a union merge handles safely created a branch per code path and two new ways to lose data.
- **A stored "behind" flag.** Rejected: a stored flag can go stale or be wiped (defects 1 and 2 of the removed attempt). "Behind" is computed from facts at each merge.
- **Separate snapshot files instead of pinned revisions.** Rejected: other members cannot reach files the app created for someone else under `drive.file`.
- **An in-file writer floor.** Not needed: the proxy is the only lever old builds obey.
- **A whole-field revocation epoch (`*`) and a `createdAt` backfill.** Rejected: one revocation could lock every other member out, and no writer needs either.
- **Forcing old web tabs to update** (a self-destroying service worker, `Clear-Site-Data`). Rejected: the first reloads every current tab and turns offline launch off, and `Clear-Site-Data` with `storage` deletes IndexedDB and unsaved work. The cutoff stops old tabs writing; getting them updated is outreach.

## Residual risks

- A fresh device reading a stale envelope written by a device that never saw a revocation, when no restore point predates it.
- The family key is never rotated, so revocation only binds honest clients, and restore points keep up to 40 days of older envelopes on Drive, readable by anyone the file is still shared with (tracked as its own issue).
- The version field can be spoofed: this guards stale code, not attackers.
- Clock skew can drop a re-claimed wrap (fails closed), and during the soak a member who re-claims on an older build writes a wrap with no `createdAt`, which a member epoch drops (fails closed; they re-claim on a current build).
- An old build's absolute balance edit over counter fields reads wrong and is not healed. Arrays and whole entities replaced wholesale are reported, not healed.
- An old copy that already holds an access token can write for up to about an hour after enforce.
- Builds before 2026-10-15 post critical errors to Slack straight from the browser when refused, so the telemetry Lambda cannot silence them; the lever is rotating the Slack webhook.
- Pruning deletes pinned revisions permanently, so a restore reaches back only as far as the 40 newest pins.
