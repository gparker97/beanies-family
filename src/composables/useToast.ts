import { ref } from 'vue';
import { reportError } from '@/utils/errorReporter';
import type { PagingSurface } from '@/utils/pagingPolicy';
import { useTranslationStore } from '@/stores/translationStore';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastActionBase {
  /** Label rendered on the action button (e.g. "Undo"). */
  actionLabel?: string;
  /**
   * Handler invoked when the user clicks the action button. The toast
   * dismisses first, then the handler runs. Errors are caught and
   * surfaced as a separate error toast — no silent failures.
   */
  actionFn?: () => void | Promise<void>;
  /**
   * Makes the toast's text tappable: tapping it dismisses the toast, then runs this
   * (e.g. open the item the toast is about). Independent of the action button, which
   * keeps its own job (e.g. Undo). Errors are surfaced like `actionFn`'s.
   */
  openFn?: () => void | Promise<void>;
  /**
   * Override the auto-dismiss delay (ms). Useful when an action button
   * is present and the user needs more time to react (e.g., 6000 for
   * an Undo flow). Error toasts ignore this — they stay sticky.
   */
  durationMs?: number;
  /**
   * Skip the automatic error reporter for this toast. Use ONLY for
   * validation / user-recoverable errors (e.g. clipboard permission
   * denied, stale URL filter). System errors that warrant support
   * notification should NOT set this — that's the default behavior.
   *
   * No-op for non-error toasts (success/info/warning never report).
   */
  silent?: boolean;
  /**
   * Extra structured context for the error report. Filtered through the
   * reporter's allowlist before send — anything not on the allowlist is
   * dropped with a console.warn.
   */
  context?: Record<string, unknown>;
  /**
   * The Error object, if any. Lets the reporter ship the stack trace.
   * Pass when you have one; safe to omit.
   */
  error?: unknown;
}

/**
 * Toast options. `critical: true` pages #beanies-errors (`severity: 'critical'`) and so, exactly
 * as on `reportError`, requires a `surface` on the paging allowlist (`utils/pagingPolicy.ts`).
 * Set it ONLY for genuinely fatal / user-blocking errors that must reach a human (e.g. a save
 * that failed and lost the user's work). Default: the error is captured in telemetry + console
 * but does NOT page, and the toast omits the "Support has been notified" line. No-op for
 * non-error toasts and when `silent` is set.
 *
 * `surface` overrides the report surface; unset falls back to a generic 'app'. Kebab-case:
 * 'create-activity', 'drive-sync-write', etc.
 */
export type ToastActionOptions = ToastActionBase &
  ({ critical: true; surface: PagingSurface } | { critical?: false; surface?: string });

export interface Toast {
  id: number;
  type: ToastType;
  title: string;
  message?: string;
  timestamp: number;
  actionLabel?: string;
  actionFn?: () => void | Promise<void>;
  openFn?: () => void | Promise<void>;
  /** True if the reporter was fired for this toast. Drives the
   *  "Support has been notified" line in the toast component. */
  reported: boolean;
}

let nextId = 0;
const MAX_VISIBLE = 5;
const AUTO_DISMISS_MS = 5000;
/** How long a toast carrying an Undo action stays up: long enough to react. */
export const UNDO_TOAST_MS = 6000;

/**
 * The options for a success toast that offers Undo: the shared "Undo" label, the handler, and
 * the Undo duration (`UNDO_TOAST_MS`). Pass the result as `showToast`'s `options`. A handler that
 * throws or rejects is caught by the toast (an error toast plus the console), never silent.
 */
export function undoToast(actionFn: () => void | Promise<void>): ToastActionOptions {
  return {
    actionLabel: useTranslationStore().t('action.undo'),
    actionFn,
    durationMs: UNDO_TOAST_MS,
  };
}

// Module-level state — shared across all callers
const toasts = ref<Toast[]>([]);

/**
 * Show a toast notification.
 *
 * Error toasts are sticky (require manual dismiss). Success/info/warning
 * toasts auto-dismiss after 5s by default, or after `options.durationMs`
 * when supplied — callers adding an Undo affordance should bump this to
 * 6000 so users have time to react.
 *
 * An optional `actionLabel` + `actionFn` renders a secondary action
 * button in the toast (e.g., "Undo"). The action handler runs AFTER
 * the toast dismisses; exceptions it throws are caught and re-surfaced
 * as an error toast + console.error — never silent.
 *
 * Returns the toast's id (for `dismissToast`). A deduped call returns the id of
 * the live toast it matched.
 */
export function showToast(
  type: ToastType,
  title: string,
  message?: string,
  options?: ToastActionOptions
): number {
  // Dedupe: if an identical toast is already live, ignore the duplicate so a
  // repeated trigger (e.g. tapping a failing button) doesn't stack the same
  // message. Runs BEFORE the reportError block below so a duplicated error
  // toast never double-pages #beanies-errors. INTERACTIVE toasts are exempt —
  // a toast carrying an `actionFn` (e.g. Undo) may pair an identical message
  // with a DISTINCT action, and dropping it would silently lose that action.
  // We therefore dedupe only when neither the incoming nor the live toast has
  // an action. (`message` may be undefined on both — strict `===` handles it.)
  if (!options?.actionFn) {
    const duplicate = toasts.value.find(
      (t) => t.type === type && t.title === title && t.message === message && !t.actionFn
    );
    if (duplicate) {
      // Freshen the displayed timestamp; the original auto-dismiss timer stands.
      duplicate.timestamp = Date.now();
      return duplicate.id;
    }
  }

  // Auto-report system errors. Wrapped in try/catch — a reporter failure
  // must NEVER prevent the toast from rendering. The user always sees
  // their error, even if the reporter itself bugs out.
  let reported = false;
  if (type === 'error' && !options?.silent) {
    try {
      // The toast's `title` is the error class name (e.g. "Couldn't save");
      // `message` is the user-facing detail, included as the reporter's
      // `message` so support sees the full toast text in the report. If the
      // caller passed an Error, its stack is attached separately.
      const reportMessage = message ? `${title} — ${message}` : title;
      // Toasts are user-visible but not automatically fatal: page only when the caller marks
      // this critical (which the option type allows only on a paging surface). Otherwise
      // telemetry + console capture it without paging support.
      // Only the surface/severity pair differs; the union keeps `critical` tied to a
      // paging surface without a cast.
      const report = options?.critical
        ? { severity: 'critical' as const, surface: options.surface }
        : { surface: options?.surface ?? 'app' };
      reportError({
        ...report,
        message: reportMessage,
        error: options?.error,
        context: options?.context,
      });
      // `reported` drives the "Support has been notified" line — keep it
      // truthful: a human is paged only when this toast was critical.
      reported = !!options?.critical;
    } catch (e) {
      console.warn('[useToast] reportError threw — toast still rendering:', e);
    }
  }

  const toast: Toast = {
    id: nextId++,
    type,
    title,
    message,
    timestamp: Date.now(),
    actionLabel: options?.actionLabel,
    actionFn: options?.actionFn,
    openFn: options?.openFn,
    reported,
  };

  toasts.value.push(toast);

  // Enforce max visible — remove oldest non-error toasts first
  while (toasts.value.length > MAX_VISIBLE) {
    const oldestDismissable = toasts.value.find((t) => t.type !== 'error');
    if (oldestDismissable) {
      toasts.value = toasts.value.filter((t) => t.id !== oldestDismissable.id);
    } else {
      // All are errors — remove oldest
      toasts.value.shift();
    }
  }

  // Auto-dismiss non-error toasts after `durationMs` (or default)
  if (type !== 'error') {
    const delay = options?.durationMs ?? AUTO_DISMISS_MS;
    setTimeout(() => {
      dismissToast(toast.id);
    }, delay);
  }

  return toast.id;
}

export function dismissToast(id: number): void {
  toasts.value = toasts.value.filter((t) => t.id !== id);
}

/**
 * Is this toast still on screen with its action? False once it has expired, been
 * dismissed, or had its action used (each removes it from the list).
 */
export function hasToastAction(id: number): boolean {
  return toasts.value.some((t) => t.id === id && !!t.actionFn);
}

/**
 * Fire the toast's bound action (if any), then dismiss it. Runs the
 * handler AFTER dismissal so the toast doesn't linger while the action
 * resolves. Catches thrown exceptions and surfaces them as an error
 * toast + console.error — callers' wrapAsync-wrapped actions already
 * surface their own errors, but this guard covers unwrapped handlers
 * and guarantees no silent failure.
 */
export function invokeToastAction(id: number): Promise<void> {
  return runAfterDismiss(id, toasts.value.find((t) => t.id === id)?.actionFn);
}

/** Tapping the toast's text: dismiss it, then run its `openFn` (same error guard). */
export function invokeToastOpen(id: number): Promise<void> {
  return runAfterDismiss(id, toasts.value.find((t) => t.id === id)?.openFn);
}

async function runAfterDismiss(
  id: number,
  fn: (() => void | Promise<void>) | undefined
): Promise<void> {
  dismissToast(id);
  if (!fn) return;
  try {
    await fn();
  } catch (err) {
    console.error('[useToast] toast action handler threw:', err);
    // Translate the failure copy, but degrade to English if Pinia isn't active
    // yet — `invokeToastAction` is a foundational util that must never crash on
    // a translation lookup (it would swallow the user's error feedback).
    let title = 'Something went wrong';
    let help = err instanceof Error ? err.message : 'Please try again.';
    try {
      const tStore = useTranslationStore();
      title = tStore.t('toast.actionFailed.title');
      if (!(err instanceof Error)) help = tStore.t('toast.actionFailed.help');
    } catch {
      // Pinia not available — keep the English fallback above.
    }
    showToast('error', title, help);
  }
}

export function useToast() {
  return { toasts, showToast, dismissToast, invokeToastAction, invokeToastOpen };
}
