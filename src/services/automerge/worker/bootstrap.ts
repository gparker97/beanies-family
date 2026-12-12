/**
 * ADR-032 — one-time main-thread wiring for the doc worker / inline fallback.
 * Called once at app startup (main.ts) before mount.
 */
import { isFlagEnabled } from '@/config/flags';
import * as docClient from './docClient';
import { inlineExecutor, setInlineSignalHandler } from './inlineBridge';
import { seedRemoteBaseline } from '@/services/sync/syncService';
import { installStaleFileRepair } from '@/services/sync/staleFileRepair';
import { installRestorePoints } from '@/services/sync/restorePoints';
import { endSessionClearedElsewhere } from '@/composables/useSignOut';

let bootstrapped = false;

export function bootstrapDocClient(): void {
  if (bootstrapped) return;
  bootstrapped = true;

  // Inline fallback: the SAME applyAndProject on the main thread when the worker
  // can't spawn, dies, or is flagged off.
  docClient.setInlineExecutor(inlineExecutor);
  // Its signals land in the SAME handler the worker's do, so a signal is handled in
  // one place whichever realm raised it (#100).
  setInlineSignalHandler(docClient.receiveSignal);

  // Another tab deleted this family's cache (#100): end this tab's session. Wired
  // here, beside the other one-time docClient handlers, rather than in a component:
  // it must fire whatever is mounted, and it never needs unwiring. It never rejects.
  docClient.setCacheReleasedHandler(() => void endSessionClearedElsewhere());

  // Stale-file protection: every merge outcome to the one coordinator (plan 2026-12-11),
  // and the restore from restore points it starts when a merge cannot hold the target.
  installStaleFileRepair();
  installRestorePoints();

  // Worker-death re-hydration: reload the doc from the encrypted cache after a
  // respawn (docClient re-posts the retained key first).
  //
  // Forward the baseline row it returns — including `null`. On a `recovered` load
  // the worker DELETES the durable row on purpose (the rebuilt doc may have lost
  // the post-last-save tail), and dropping the result here would leave main's
  // in-memory baseline intact and misleading. Since #65 that object also carries
  // the Drive-heads fingerprint, so a truncated doc can match its own recorded
  // fingerprint and skip the read it most needs.
  docClient.setRehydrator((familyId) =>
    docClient
      .initAndLoadCache(familyId)
      .then((res) => {
        seedRemoteBaseline(res.remoteBaseline);
      })
      .then(() => undefined)
  );

  // docWorker kill-switch. `COMMITTED_FLAGS.docWorker` is TRUE, so prod runs the
  // real worker and inline is the spawn-failure fallback — not the other way
  // round, as this comment claimed until 2026-09-07. The distinction matters:
  // the inline path has no RPC deadline at all, so it is the branch where an
  // unbounded await hangs hardest.
  if (!isFlagEnabled('docWorker')) docClient.forceInlineMode();

  // Backgrounding cache flush — narrows the ≤debounce last-edit-loss window. On
  // FOREGROUND, probe the worker: a backgrounded mobile PWA may have had its worker
  // OS-reaped without firing `onerror`, so proactively recover it here (the internal
  // guards in checkWorkerLiveness make this a no-op when there's nothing to probe)
  // rather than letting the user's first real RPC hit a 45 s timeout.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        // Failure is already classified + reported by docClient's notifyFailure
        // policy — swallow the rejection so the same failure doesn't ALSO report
        // via main.ts's global unhandledrejection catch-all (double firehose).
        docClient.flush().catch(() => {});
        return;
      }
      void docClient.checkWorkerLiveness();
    });
  }
}
