# ADR-036: The pod lineage lives in the document, never on the envelope

**Status:** Accepted (2026-09-06)
**Supersedes the design in:** `docs/plans/2026-09-05-pod-load-oom-tier2.md` (#90 Phase B)
**Implemented by:** #90 Tier 3, Stage 1

## Context

Compaction (`Automerge.from(Automerge.toJS(doc))`) is the only way to drop
history in Automerge 3.x, and it mints brand-new object ids. A compacted
document therefore shares NO ancestry with the original, so merging the two is a
map-level conflict rather than a reconciliation.

The loss that produces is **deterministic, not probabilistic**. Automerge breaks
a map-write tie by opId COUNTER before it falls back to the actor id, so a
collection added by a later `migrateDoc` carries a high counter in the old
lineage and a low one in the compacted copy: the OLD lineage wins every time.
Measured 60/60 in `recipes` against 29/60 in `accounts`, where the counters tie.
Two earlier figures — "200 out of 200" and "roughly half, a coin flip" — were
both measured on single-collection fixtures, which can only exhibit the tie.

So a guard is required: a document may be CRDT-merged only with a document of
the same lineage. Anything else is adopted wholesale, rebased, or refused.

## The decision

**The lineage identity is a field on the Automerge document, and the comparison
happens inside the doc worker, at the single point where both documents exist.**

Concretely:

1. `FamilyDocument.podLineage: PodLineage | null`. Null, not optional, because
   Automerge refuses to store `undefined`. Read it through `docOps.docLineage`,
   which normalises the legacy absent case in one place.
2. `BeanpodFileV4` carries NO lineage field, and must never carry one again.
3. `guardLineage` has exactly ONE production call site, inside
   `applyAndProject.mergeRemoteEnvelope`, after the decrypt and before any
   merge. A `no-restricted-imports` rule enforces that. (It bans
   `compareLineage` and `lineageAction` too — `guardLineage` composes them, and
   both are now unimported outside their own module and its tests.)
4. Callers pass a required, exhaustive `LineageBasis` describing what THEY can
   prove (`no-local-document` / `user-file` / `baseline` + heads). There is no
   default, because a default is a decision nobody made.

## Why the envelope was wrong, in the terms it actually failed

This is not a preference. It shipped, and it did not work.

The envelope is maintained on THREE tracks that are independent of the document:
`syncStore.envelope`, `syncService.currentEnvelope`, and the worker's envelope
cache, which `setEnvelope` writes on its own. So a device can hold the compacted
file's stamp while its document is still the pre-compaction one.

Worse, the divergence was guaranteed rather than accidental:
`preserveLocalKeyDicts` spreads `...incoming`, so every envelope replacement
overwrites the local stamp with the remote's — INCLUDING on the branch that
exists precisely because our lineage is the newer one.

The guard then compared two envelopes that agreed, returned `same`, and
permitted the merge it exists to prevent. Observed in the field on 2026-09-05:
one session edited offline, another compacted, and the first reconnected and
CRDT-merged across lineages with no block, no adopt and no message.

A lineage is a fact about a HISTORY. Storing it beside the history, in a
structure with its own lifecycle, means the two can disagree — and the guard
believes the metadata.

## Consequences

- **Backwards compatible by construction.** No field on either side compares
  equal, which is the whole fleet today: `same` → `merge`, unchanged behaviour.
- **The envelope's old value stays unread, and that is a DECISION.** A pod
  compacted by the retired Tier-2 code recorded its lineage only there, so after
  this change such a file reads as never-compacted. A reader for it was written
  on 2026-09-06 and removed the same day. It cannot be made correct: the LOCAL
  side has no sound equivalent — our envelope copy drifts from our document,
  which is the whole reason for this ADR — so reading only the remote half makes
  `compareLineage(legacy, null)` answer `adopt-remote` even when the truth is
  `same`. The device that RAN the compaction holds a compacted-but-unstamped
  document beside its own legacy-stamped file, so it blocked on its own pod, and
  the block's only recovery ADOPTS, destroying real same-lineage edits that a
  plain merge would have kept. Strictly worse than reading nothing.
  Distinguishing the two readings needs a shared-ancestry walk over the change
  graph, on the low-memory device this tier exists to spare. The affected
  population is one dev family (`podCompaction` has never shipped enabled), and
  Stage 2's rebase is what makes the remaining case recoverable in general.
- **`user-file` is produced ONLY where a human was shown what it discards and
  acted on it.** Two producers, and a third is a data-loss change:
  1. `syncStore.useRemoteFileOverLocalDocument`, reached from two banners. The
     lineage banner's single "Load Family File" button carries no second
     confirmation: its message names the loss ("Loading the family file may
     remove them"), and the device is latched, saves are refused and a reload
     re-raises the same block, so the loss is already unavoidable and a confirm
     would protect nothing. `LocalDocUnreadableBanner` keeps a danger
     confirmation, because there the loss is unknown.
  2. `SettingsPage`'s Load-another-family-data-file decrypt, which passes
     `userChoseThisFile` from behind "this will replace all local data with the
     contents of the selected file". This is the rollback route, so it needs the
     context that can never dead-end. (Corrected 2026-09-06: this ADR said "exactly
     ONE producer" after the second one had already shipped.)

  It was briefly also armed by `rebindPodFile` — wrong, because that is the shared
  access repair for four `POD_ACCESS_ERRORS` codes plus the save-failure banner,
  none of which asks the human a lineage question, and `user-file` makes `adopt`
  unconditional including for `conflict`. `podAccess.ts` states the rule it broke:
  verification may REPORT a problem, never RESOLVE one.

  ⚠️ **The test is the SURFACE, not the caller.** Both producers pass the intent as
  an argument from the site that showed the person what is discarded and took their
  answer. Ambient state a later
  reader picks up is how three unconfirmed callers inherited this once already.

- **The worker gains a runtime dependency on `podLineage.ts`.** Acceptable: it
  already imported it for the error codec, and that module is pure.
- **`remoteBaseline.ts` must stay value-free from the worker's point of view.**
  The basis therefore carries HEADS, not a fingerprint: main decodes, the worker
  compares.
- **A retry is now correct.** `mergeRemoteEnvelope` is retryable, and the
  verdict is re-derived inside the worker against whatever the rehydrator
  installed, rather than re-issuing a decision main made against a document that
  no longer exists.

## Alternatives rejected

- **Keep the field on the envelope as a "hint".** A field documented as
  untrustworthy is worse than no field: someone reads it. Deleted instead.
- **Make the three envelope copies converge.** That is a larger invariant to
  maintain forever, in service of storing a fact somewhere it does not belong.
- **Compare on main after loading the remote document.** Main does not hold the
  remote document; loading it there would duplicate the decrypt this feature
  exists to make affordable on a low-memory device.

## Addendum (2026-09-06): a compacted document is a 5.0 file, and the version is derived from the lineage at write time

The guard above protects every device that RUNS it. It cannot protect a
device on a build that predates it: such a build has no lineage concept,
CRDT-merges a compacted document with its own pre-compaction history,
deterministically destroys the compactor's edits, and carries the new lineage
id forward so that every guarded device then reads the corruption as `same`.
The first defence was a soak gate (refuse to compact until every recently
active member had logged in on a guard-honouring build). It was per member,
could not see a person's other devices, and asked families to enumerate every
device they own. It is gone.

The structural defence is the file format. A compacted document is written as
envelope **version 5.0**. The deployed pre-guard build's `parseBeanpodV4`
throws on any version other than `'4.0'`, before decrypt and before any merge,
on every path that reads a pod (audited at `c3a6be98`; see
`docs/plans/2026-09-06-compacted-pod-v5-audit/`). So a pre-guard build cannot
merge a compacted pod at all. What it can still do is OVERWRITE one (any save
on a warm-cache stale device; the owner creating a same-named family on a
stale build), which is loud, reverted by the fleet's `ours-newer` to
`publish-local` self-heal, and recoverable from the safety copy. The bump
therefore turns a straggler from "silently corrupts everyone" into "loudly
reverts until the fleet pushes back"; the deploy sequence remains the primary
control.

Three consequences, each a rule:

1. **The version is DERIVED from the document, never carried by spread.**
   `beanpodVersionFor(lineage)` in `fileSync.ts` is the one place a version is
   chosen, and both writers (`reEncryptEnvelope`, `createBeanpodV4`) call it
   with the lineage the worker returns beside the payload (`ExportedPayload`).
   Stamping the envelope once at compaction and letting the spread carry it was
   the obvious design and lasts exactly one round trip: the `kept-local`
   termini adopt the REMOTE envelope, version included
   (`preserveLocalKeyDicts` is `{ ...incoming }`, `envelopeMerge.ts:73`), and
   republish the LOCAL compacted document under it. Do not put a version rule
   in `preserveLocalKeyDicts`; the spread stays, the derivation protects.
2. **The pre-compaction backup pair is 5.0 too** (`compactionBackup`, an
   intent rather than a version). A stale build's picker lists every pod
   Drive-wide, and a person reacting to "sync stopped" could otherwise open the
   safety copy and fork the family onto it.
3. **A restore is a lineage event.** `guardLineage` now returns its verdict
   beside the action, because `POLICY` maps `ours-newer x user-file` and
   `conflict x user-file` both to `adopt` and only the verdict tells a restore
   from a resolved conflict. On a restore the adopted document is stamped with
   `nextLineage` inside the existing install branch, so peers read
   `adopt-remote` and take it rather than republishing over it within one
   poll. Never on a first-load adopt, never on a resolved conflict, never on the
   rebase fallback.

A version newer than a build understands is `UnsupportedBeanpodVersionError`,
a `PayloadLoadError` at `parse` that is never a `CorruptPayloadError` (the class
the cache self-heal deletes on), surfaced through the one discriminator
`payloadErrorKind` and its tables, so every site says "update beanies" and none
pages. The deployed build cannot say that; the family tells them.

## Addendum (2026-12-02): the compaction source is a second rebase baseline

A device with unsaved work that meets a compacted file replays that work onto it
(`rebaseOntoRemote`), measured against the last remote baseline this device
committed. When that baseline is unusable the replay could not run and the device
blocked. Production telemetry showed those blocks were all one family, and the
event did not say why. Two changes follow: every failed replay now states its
reason, and the compacted file itself offers a second baseline.

**The second baseline.** `compactDoc` stamps `podLineage.fromHeads`, the heads of
the document the compaction was built from. If this device's history contains
those heads, then the document at `fromHeads` is the common ancestor of this
device and the compacted file, which is a correct three-way base for a device that
has not yet moved to the new lineage. Everything this device holds beyond it is
exactly what the compacted file lacks.

**Soundness.**

- The compacted file holds the same entities as the source document, with one
  representational difference: `foldDoc` folds Counter registers into absolutes.
  The composer already handles that difference for any pre-compaction baseline
  (`shiftFor`, the ledger pass).
- The precondition `hasHeads(local, fromHeads)` is the existing `fresh` test, so
  the Counter pass runs in `ledger` mode for every key: growth is measured against
  the fold ledger, not against the baseline view. The stale-baseline over-carry
  residual cannot occur on this path, and a repeated Counter carry is idempotent.
- A target more than one generation ahead records the `fromHeads` of the previous
  compacted document, which a pre-compaction device does not hold, so the
  fallback only reaches the immediately preceding lineage. A restore generation
  carries no `fromHeads`, and a later compaction on a restored lineage carries
  `restoreSeq`, which is excluded explicitly so rolled-back amounts stay rolled
  back.
- Changes this device merged from a third peer on the old lineage after the source
  are carried too. They are absent from the compacted file and would otherwise be
  lost, and the three-way rule still refuses to resurrect anything the target
  deleted or overwrite anything the target changed.

**Three preconditions, all required.** The restore rule does not apply
(`restoreSeq` is undefined or not greater than the local lineage's `seq`); the
target lineage carries a non-empty `fromHeads`; and `hasHeads(local, fromHeads)`.
A committed baseline that is usable is always used first and behaves exactly as
before.

**Two modes, chosen by why the committed baseline was unusable.**

- Committed `missing` or `empty`: a full replay from the compaction source, with
  one extra refusal. A replay that would carry an absolute set on a Counter-backed
  field as a shift (top-level, or nested such as `assets.loan.outstandingBalance`)
  does not run (`unprovable-shift`), because a shift is the one carry that is not
  idempotent and without a committed baseline the device cannot prove it has not
  replayed already.
- Committed `not-in-history`: the source is used only to prove the device is
  level. If composing from it yields nothing to replay and no conflicts, the
  target is taken (`rebased`, `replayed: 0`); otherwise the device blocks
  (`document-behind-baseline`). A device that holds the compaction source but not
  its own committed baseline has a baseline that postdates the source, so it
  already moved to the new lineage and its document cache regressed; replaying
  would apply the same work twice.

**The double-replay hazard.** A rebase install only schedules its persist and the
baseline row is written separately, so a force-kill can leave a device that has
already rebased holding its old document again. From the compaction source that
device looks identical to one that never rebased. Replaying twice is harmless for
field edits and Counter carries (idempotent) but not for an absolute set on a
Counter-backed field (shifted again) and not for an entity this device created
that the family has since deleted on the new lineage (set again). The two modes
fence exactly these: `not-in-history` is the signature of the regressed case, so
it never replays, and `missing`/`empty` refuses any shift. Every failure of the
second attempt leaves the worker's document untouched and falls through to the
same block (or `user-file` adopt) as before.

**Another tab already moved on.** A missing committed baseline is not always
"never rebased". When another tab on the same device has already moved the shared
cache to the newer lineage, this tab's open clears its baseline row and fences its
base writes (`lineageFence`). Its merge then arrives with no baseline while the
work it holds has already been replayed once. The selector is told so
(`cacheAhead`), and a compaction-source baseline is then `level-only` whatever the
committed state: the file is taken when this tab is provably level, and it blocks
otherwise.

**Immediate persist.** A replay that used the compaction source pushes its
projection and then awaits the document cache persist (after cancelling the
pending timer) instead of scheduling it, so a force-kill cannot leave the device
on its old document. The wait is bounded like every other persist settle (5
seconds); when it does not settle in time the merge still answers, the persist
keeps running, and the outcome says so (`rebasePersistPending`, logged as
`pod-rebase` / `rebase-persist-pending`). The regressed state then needs a real
storage failure, not only a kill inside the debounce. A replay from the committed
baseline keeps its debounce.

**Accepted residual, stated exactly.** It needs three things together: no
committed baseline (`missing` or `empty`), a cache that regressed after a first
compaction-source replay despite the immediate persist, and a family edit in
between that undid part of that replay. Then, on each open until the cache
persists: an entity this device created offline and the family since deleted is
set again; if that entity is a transaction, it returns without its balance effect,
because the Counter carry is skipped as already held, which is the pairing the
transaction refusal otherwise protects; a goal contribution the device added and
the family removed is re-inserted; and a field the family set back to its original
value is overwritten again. The committed path already carries this class of
residual. It is pinned by a `residual:` test so a later change that fixes or
worsens it is seen.

**The switch.** `COMPACTION_SOURCE_REBASE` (one constant beside
`selectRebaseBaseline`) turns the second attempt off. The selector still reports
the source state, so every diagnostic stays and only the replay is withheld.

**Telemetry.** The `pod-rebase` "rebase unavailable" event carries
`detail=reason=<...>,committed=<usable|missing|empty|not-in-history>,source=<usable|absent|not-in-history|restore-generation>`
where the reasons are `no-usable-baseline`, `document-behind-baseline`,
`unprovable-shift`, `cannot-compose`, `compose-threw`, `apply-threw`,
`migrate-threw`, plus the two deliberate refusals `transactions` and
`ledger-window`. The `pod-lineage` "terminus rebased" event carries
`kind=baseline-own|baseline-src|baseline-src-level|baseline-unknown`
(`baseline-src-level` is a compaction-source take in `level-only` mode), so the
rate at which the second attempt saves a block is measurable, and `baseline-src`
with `replayed > 0` on repeated opens for one family is the signature of the
residual. A block caused by the cache being ahead carries `,cache=ahead` on its
detail, and a compaction-source persist that did not settle in time is logged as
`pod-rebase` / `rebase-persist-pending`. No new context key is introduced.

**Known limits of the two-tab fence (2026-12-02 review, not fixed).** `cacheAhead`
is read from `lineageFence`, which is set only when a tab re-opens its cache and
finds it on a newer lineage. Two consequences are recorded rather than solved.
First, it cannot tell "the other tab replayed my work" from "the other tab only
adopted the file", so a tab that is behind the shared cache and holds work the
other tab never had blocks (the banner), exactly as it did before the second
baseline existed. Second, a tab that never re-opened its cache, or whose re-open
failed after the fence was cleared, has no fence; if it also has no committed
baseline it takes `idempotent-replay` after the other tab already replayed, which
is the accepted residual below reached without a storage failure. The sound fix
is to derive "the cache is on a newer lineage" from the cache itself at merge
time instead of from the fence; it is a follow-up, to be planned on its own.
