/**
 * The ONE read-only refusal (#95, R5): the toast a person sees and the `read-only-gate` event,
 * for every write the gate refuses. `docClient.assertWritable` calls it for a family-data write
 * that reached `mutate`; a store calls it directly for work that must stop BEFORE anything
 * leaves the device (a photo upload to Drive, a manual calendar sync), so there is one toast
 * implementation and one event shape whichever way a refusal arrives.
 *
 * WHY A LEAF OF ITS OWN
 *   - Not `writeGate.ts`: that module is dependency-free by contract (its one import is the
 *     telemetry barrel), and this one needs the toast and the translation helper.
 *   - Not exported from `docClient`: roughly thirty suites replace `docClient` with a factory
 *     mock, and a store reading an export the mock does not define throws at the call. Stores
 *     import this file directly.
 *
 * It refuses only on `block`. Under `wouldBlock` (the dry-run soak) it logs `would_block` once
 * per kind per session and answers false, exactly as `skipWhileReadOnly` and the `mutate` gate
 * do, so nothing changes for a caller before enforcement is switched on.
 */
import { readWriteGate } from './writeGate';
import { showToast } from '@/composables/useToast';
import { tr } from '@/services/translation/tr';
import { logEvent } from '@/services/telemetry/logEvent';

/** Kinds already logged as `would_block` this session (one event per kind, not per write). */
const wouldBlockLogged = new Set<string>();

/**
 * Refuse `kind` of work while the family is read-only. True = refused: the info toast has been
 * shown (unless `quiet`) and `blocked` logged, so the caller stops and says nothing more. False =
 * go ahead (writable, no gate installed, or only the dry-run verdict).
 */
export function refuseIfReadOnly(kind: string, opts: { quiet?: boolean } = {}): boolean {
  const verdict = readWriteGate();
  if (!verdict) return false;

  if (verdict.block) {
    if (!opts.quiet) {
      showToast(
        'info',
        tr('readOnly.toast.title', 'Read-only for now'),
        tr(
          'readOnly.toast.message',
          "beanies.family is read-only right now, so this change wasn't saved. Everything is still yours."
        )
      );
    }
    logEvent({
      level: 'info',
      surface: 'read-only-gate',
      message: 'write refused: the family is read-only',
      context: { action: 'blocked', kind },
    });
    return true;
  }

  if (verdict.wouldBlock && !wouldBlockLogged.has(kind)) {
    wouldBlockLogged.add(kind);
    logEvent({
      level: 'info',
      surface: 'read-only-gate',
      message: 'write would be refused once enforcement is on (dry-run)',
      context: { action: 'would_block', kind },
    });
  }
  return false;
}

/** Test-only: forget which kinds have logged `would_block`. */
export function __resetReadOnlyRefusalForTesting(): void {
  wouldBlockLogged.clear();
}
