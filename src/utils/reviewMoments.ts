/**
 * The store review ask's "good moment" seam (plan 2026-12-04, store reviews), kept in a
 * dependency-free module so the publishers (`trackFeature` in the analytics module, the to-do
 * store) never import the orchestrator, the router or a store. Mirrors `appUpdateSignals.ts`.
 *
 * One subscriber (`useStoreReviewAsk`, native only), so a single slot rather than a listener
 * list. No handler (web, tests) means a no-op.
 *
 * ⚠️ `logEvent`, NOT `reportError`, for a throwing handler: `reportError` would add
 * `@/services/telemetry` and the automerge write gate to the analytics module's import graph
 * (`errorReporter.ts`). `logEvent` is already in that graph.
 */
import type { ReviewSignal } from '@/utils/storeReviewCadence';
import { logEvent } from '@/services/telemetry/logEvent';

type ReviewMomentHandler = (signal: ReviewSignal) => void;

let handler: ReviewMomentHandler | null = null;

/** Install (or clear, with `null`) the one subscriber. */
export function setReviewMomentHandler(fn: ReviewMomentHandler | null): void {
  handler = fn;
}

/**
 * A user-initiated, successful moment happened. Called from inside store actions right after a
 * successful write, so it must never throw: a throwing handler is caught and logged here, and
 * this catch is the handler's only containment.
 */
export function signalReviewMoment(signal: ReviewSignal): void {
  const fn = handler;
  if (!fn) return;
  try {
    fn(signal);
  } catch (e) {
    console.warn('[reviewMoments] handler threw (contained):', e);
    logEvent({
      level: 'warn',
      surface: 'store-review',
      message: 'review moment handler threw',
      context: { action: 'handler-threw', kind: signal },
      error: e,
    });
  }
}
