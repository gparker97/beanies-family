/**
 * Which document may be merged with which, and what to do when they disagree.
 *
 * Pure — no I/O, no module state, like `remoteBaseline.ts` beside it.
 *
 * ⚠️ THE INVARIANT: a document may only be CRDT-merged with a document of the
 * same LINEAGE. Anything else is adopted wholesale, or refused — never merged.
 *
 * `Automerge.from(Automerge.toJS(doc))` is the only way to drop history in
 * Automerge 3.x, and it mints brand-new object ids. The compacted document
 * therefore shares no ancestry with the original, so a merge is a map-level
 * conflict rather than a reconciliation. And merging one into a peer still on the original history is NOT a coin flip.
 * `Automerge.from` renumbers every opId, and Automerge breaks a map-write tie
 * by opId COUNTER before it falls back to the actor id. A collection added by a
 * later `migrateDoc` therefore carries a HIGH counter in the old lineage and a
 * LOW one in the compacted pod, so the OLD lineage wins DETERMINISTICALLY.
 * Measured over 60 trials: the compactor's post-compaction edits were destroyed
 * 60/60 in `recipes` (added by a later migration) and 29/60 in `accounts`
 * (created in the first change, where the counters tie and the actor id decides).
 * The earlier "200/200" and "~50% coin flip" figures both came from
 * single-collection probes, which can only ever exhibit the tie case.
 */
import type { PodLineage } from '@/types/models';
import type { PodBlockMessageKey, RemoteBlocker } from '@/types/sync';

/**
 * A document's lineage stamp as `compactDoc` writes it (C1, data-layer audit 2026-10-03):
 * the identity plus the heads of the SOURCE document the compaction was built from.
 *
 * `fromHeads` is what lets the compactor tell "the remote is the history I compacted" from
 * "a peer wrote to the old lineage after I compacted". Without it the `ours-newer` verdict
 * published the compacted document over those peer edits, and every peer then adopted it.
 * Optional: absent on every lineage minted before it shipped, on a restore stamp, and on any
 * pod a legacy build compacted. Absent means today's behaviour, never a block.
 *
 * #117 writer flip: `fromHeads` is ALSO the rebase's freshness proof. A dirty peer that holds
 * every one of them (`Automerge.hasHeads`) holds every change the compactor folded, so its
 * foreign Counter keys are compared to the fold ledger; a peer missing any (or a target without
 * `fromHeads`) carries only its own unsynced growth on foreign keys (the baseline rule), because
 * its copy may be stale in either direction. The inherited `restoreSeq`
 * (`PodLineage`) selects the restore rule instead. Neither field affects `compareLineage`.
 */
export interface CompactionLineage extends PodLineage {
  fromHeads?: string[];
}

/** How the two lineages relate. A fact, with no policy in it. */
export type LineageVerdict = 'same' | 'adopt-remote' | 'ours-newer' | 'conflict';

/** What the caller should DO. The four things a caller can actually perform. */
export type LineageAction = 'merge' | 'adopt' | 'rebase' | 'publish-local' | 'block';

/**
 * What this device can PROVE about its own document.
 *
 * ⚠️ Deliberately NOT "open vs mid-session". A wall-clock phase gets both ends
 * wrong: a peer's FIRST post-compaction sync arrives through the ordinary poll
 * path, so classifying that as "mid-session, block" means every peer in the
 * fleet latches and none ever adopts — a compaction could never propagate. And
 * it blocks the rollback route, because re-opening the pre-compaction file
 * looks like "ours is newer".
 *
 *  - `clean`     — our document provably holds nothing the remote has not seen.
 *  - `dirty`     — it might. Never adopt over this.
 *  - `user-file` — the human explicitly chose these bytes, having been shown
 *                  what is lost. That IS the decision the guard exists to
 *                  demand, so it never blocks.
 *
 * ⚠️ `user-file` IS PRODUCED ONLY WHERE A HUMAN WAS SHOWN WHAT IT DISCARDS AND
 * ACTED ON IT, and a producer that does not meet that test is a data-loss
 * change. There are two, and in both the choice travels as an ARGUMENT on the
 * call that obtained it, never as module state:
 *
 *   1. `syncStore.useRemoteFileOverLocalDocument`: the lineage banner's single
 *      "Load Family File" button, whose banner message names the loss (no second
 *      confirm: the device is latched and the loss is already unavoidable), and
 *      `LocalDocUnreadableBanner`, behind a `confirm({variant:'danger'})`.
 *   2. `SettingsPage`'s Load-another-family-data-file decrypt, behind "this
 *      will replace all local data with the contents of the selected file".
 *      This is the ROLLBACK route, which is why it needs the one context that
 *      can never dead-end.
 *
 * It was briefly armed by `rebindPodFile` as well, which is WRONG:
 * `rebindPodFile` is the generic access repair for PERMISSION_DENIED,
 * FILE_NOT_FOUND, CANONICAL_MISMATCH and NO_HOME (plus the save-failure banner),
 * and in none of those is the human answering a lineage question. `user-file`
 * never blocks and `adopt` destroys the local document, so a canonical-mismatch
 * repair would silently discard work that lived only in the private copy — and
 * `conflict` × `user-file` = `adopt` is precisely the choice the banner refuses
 * to offer. `podAccess.ts` states the rule: verification may REPORT a problem,
 * never RESOLVE one.
 *
 * ⚠️ THE ROLLBACK IS WIRED, and producer 2 is what wires it. Re-pointing at a
 * pre-compaction `.beanpod` compares `ours-newer`, which under any other
 * context resolves to `publish-local` — the device would republish its
 * compacted document straight over the file the family just chose, with no
 * block and so no banner to recover from. `ours-newer` × `user-file` = `adopt`
 * is what makes the restore actually restore. Do NOT close any remaining gap by
 * arming an access repair; the test is the surface the person acted on, not the
 * caller.
 */
export type LineageContext = 'clean' | 'dirty' | 'user-file';

/** Thrown by `guardLineage` when the two documents must not be combined. */
export class PodLineageError extends Error implements RemoteBlocker {
  readonly verdict: LineageVerdict;
  /**
   * Diagnostic only, and deliberately NOT part of `blockCode` or any message:
   * the user sees the same block either way. It records that the policy asked
   * for a rebase and the rebase could not run, which is the one thing a soak
   * needs to distinguish broken machinery from a correct refusal. Set by
   * `lineageBlockError`, carried across the worker boundary by the codec below.
   */
  // ⚠️ `declare`, so the class field emits NO definition. Under
  // `useDefineForClassFields` a bare `rebaseUnavailable?: boolean` is defined
  // as an own property valued `undefined` on EVERY instance, which makes
  // `'rebaseUnavailable' in err` and `{...err}` report it as present on every
  // ordinary block. The flag must be absent unless something sets it.
  declare rebaseUnavailable?: boolean;
  /**
   * Diagnostic only, like `rebaseUnavailable` (and `declare`d for the same reason): the
   * verdict was `ours-newer`, but the remote holds changes the compaction never saw, so
   * publishing would have destroyed them (C1). Set by `lineageBlockError`.
   */
  declare remoteMovedAfterCompaction?: boolean;
  /**
   * Diagnostic only: why a requested rebase did not run and what each baseline looked like,
   * as the worker's `formatRebaseUnavailable` writes it (`reason=…,committed=…,source=…`).
   * A plain string so this module stays value-free. Set only with `rebaseUnavailable`.
   */
  declare unavailableDetail?: string;
  constructor(verdict: LineageVerdict, message: string) {
    super(message);
    // ⚠️ LITERAL, never `new.target.name`. The worker error registry keys on
    // `err.name` and the prod build minifies, so a derived name would arrive
    // mangled and the `instanceof` dispatch on main would silently degrade.
    this.name = 'PodLineageError';
    this.verdict = verdict;
  }

  /** `RemoteBlocker`: the short, stable code for `error_code`. */
  get blockCode(): string {
    return this.verdict;
  }

  /** A lineage mismatch is a fact about the two documents; a retry cannot change it. */
  get latches(): boolean {
    return true;
  }

  /**
   * `RemoteBlocker`: which inline message the sync bar shows.
   *
   * Two, because the two blocking verdicts have different actions. An
   * `adopt-remote` block is recoverable by the user (the banner's one "Load
   * Family File" button); a `conflict` is not something they can resolve, and
   * the honest copy says so rather than sending them round a loop.
   */
  get inlineMessageKey(): PodBlockMessageKey {
    return this.verdict === 'conflict' ? 'podLineage.conflictInline' : 'podLineage.unsyncedInline';
  }
}

export function compareLineage(
  remote: PodLineage | null,
  local: PodLineage | null
): LineageVerdict {
  if (!remote && !local) return 'same'; // the whole fleet, today
  if (remote && local && remote.id === local.id) return 'same';
  if (!local) return 'adopt-remote'; // remote has been compacted; we have not
  if (!remote) return 'ours-newer'; // we compacted; the remote is pre-compaction
  if (remote.seq > local.seq) return 'adopt-remote';
  if (remote.seq < local.seq) return 'ours-newer';
  // Same generation, different identity: two devices compacted concurrently.
  // A machine cannot pick between them and must not try.
  return 'conflict';
}

/**
 * THE policy, as one table.
 *
 * A switch at each of the three consumers would be the same policy written
 * three times, drifting independently the first time a fifth verdict or a
 * fourth context appears. Consumers switch on the four ACTIONS they can
 * actually perform; this module owns what the verdicts MEAN.
 *
 * Three properties worth naming, because each one was got wrong in a draft:
 *  1. the whole `same` column is `merge` — a never-compacted pod behaves
 *     byte-for-byte as it does today, in every context, by the shape of the
 *     table rather than by inspection;
 *  2. `adopt-remote` + `clean` adopts EVERYWHERE, including on the poll path.
 *     That is the only route by which a compaction reaches a peer;
 *  3. `user-file` never blocks. Without it the guard refuses the
 *     pre-compaction `.beanpod` that is the only rollback route — the guard
 *     would have made the recovery it mandates impossible.
 */
const POLICY: Record<LineageVerdict, Record<LineageContext, LineageAction>> = {
  same: { clean: 'merge', dirty: 'merge', 'user-file': 'merge' },
  // ⚠️ `dirty` REBASES (Stage 3, R1) — it does not block. The peer's unsynced
  // work is replayed onto the new lineage instead of the family being asked to
  // give it up. Every way that replay can fail falls back to this cell's old
  // value, so the rebase can only ever lose LESS than the block it replaced.
  // ⚠️ `user-file` REBASES TOO, and getting this wrong made the DELIBERATE
  // choice the destructive one. With `dirty` rebasing, a peer that did nothing
  // kept every offline edit — while a peer whose owner explicitly picked the
  // file (which our own copy tells them to do) had the lot discarded by
  // `adopt`. The column exists so an explicit choice never BLOCKS; `rebase`
  // does not block either, so there was never an argument for losing the work.
  // The worker falls back to `adopt` here — not to the block — because the
  // human already said "replace what is on this device".
  'adopt-remote': { clean: 'adopt', dirty: 'rebase', 'user-file': 'rebase' },
  'ours-newer': { clean: 'publish-local', dirty: 'publish-local', 'user-file': 'adopt' },
  conflict: { clean: 'block', dirty: 'block', 'user-file': 'adopt' },
};

export function lineageAction(verdict: LineageVerdict, ctx: LineageContext): LineageAction {
  return POLICY[verdict][ctx];
}

const WHY: Record<LineageVerdict, string> = {
  same: 'same lineage',
  'adopt-remote': 'the remote pod has been compacted and this device has unsaved changes',
  'ours-newer': 'this device holds an unpublished compaction and the remote has moved',
  conflict:
    'two devices reorganised this pod independently (a concurrent compaction, or two restores)',
};

/**
 * Compare, apply the policy, and THROW on `block`.
 *
 * Returns one of the three non-blocking actions, so no caller re-maps the
 * verdict and no caller can forget a case.
 *
 * Termini (keep this list in step with the tests):
 *   1. syncStore.replaceDocWithCacheRecovery   (cache recovery + file adopt)
 *   2. syncStore.hydrateFromEnvelope           (background recovery)
 *   3. syncService.fetchAndMergeRemote         (poll + pre-save)
 */
// ⚠️ THE LINT RULE HAS ONE HOLE: `no-restricted-imports` sees static and
// namespace imports, not `await import('@/services/sync/podLineage')`. Probed
// live 2026-09-07. Nothing does that today, and the structural backstop is that
// both documents exist only in the worker, but do not treat the rule as total.
export function guardLineage(
  remote: PodLineage | null,
  local: PodLineage | null,
  ctx: LineageContext
): { action: Exclude<LineageAction, 'block'>; verdict: LineageVerdict } {
  const verdict = compareLineage(remote, local);
  const action = lineageAction(verdict, ctx);
  if (action === 'block') throw lineageBlockError(verdict);
  // BOTH halves, because the one caller needs both and must not recompute
  // either: `POLICY` maps `ours-newer x user-file` AND `conflict x user-file`
  // to `adopt`, and only the first is a RESTORE that must mint a new lineage
  // generation so the fleet adopts it rather than reverting it.
  return { action, verdict };
}

/**
 * The block, as a factory — so the copy has ONE source.
 *
 * The worker raises the same error when a REBASE turns out to be unavailable
 * (no usable baseline, a refusal, or a throw; `unavailableDetail` says which),
 * and the user must not be able to tell the two apart: both mean "these two
 * documents cannot be combined here, and your work is still yours".
 */
export function lineageBlockError(
  verdict: LineageVerdict,
  /**
   * The policy said `rebase` and the rebase could not run, so the block is a
   * FALLBACK rather than the policy's own answer. The two are byte-identical to
   * the user and were byte-identical in CloudWatch too, which made the soak
   * unjudgeable: "the rebase machinery is broken" and "the guard correctly
   * refused" looked the same. Carried on the error so the ONE main-thread
   * chokepoint (`docClient.mergeRemoteEnvelope`) can tell them apart.
   */
  opts?: {
    rebaseUnavailable?: boolean;
    remoteMovedAfterCompaction?: boolean;
    unavailableDetail?: string;
  }
): PodLineageError {
  const err = new PodLineageError(verdict, `Pod lineage blocked: ${WHY[verdict]}`);
  if (opts?.rebaseUnavailable) err.rebaseUnavailable = true;
  if (opts?.remoteMovedAfterCompaction) err.remoteMovedAfterCompaction = true;
  if (opts?.unavailableDetail) err.unavailableDetail = opts.unavailableDetail;
  return err;
}
