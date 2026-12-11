// The read pre-flight (#95 WP3): before a CHARGED managed read asks for consent, ask the proxy how
// many magic beans are left, and refuse with the right words when the read could not go through,
// instead of letting the family consent, wait and meet a 402.
//
// WHERE IT RUNS. Only where the managed proxy serves the read: never on their own key (unlimited)
// or on-device, never for a free task, never for a correction re-read (free by grant). Every
// charged entry point calls it before consent: the share and in-app document and text reads
// (`useSharedDocumentIngest`, `MagicBeansDoor`), the statement branch (`preflightStatement`, with
// the page count) and a statement's "read it anyway" (`statementImportStore`). NOT a link, shared
// or refetched (`useRecipeRefetch`): a page that declares its recipe is answered with no model
// call, so a refusal there could block a read that costs nothing; the proxy's 402 is the gate.
//
// IT NEVER BLOCKS ON ITSELF. The proxy enforces the allowance whatever this says, so the
// pre-flight only ever saves a family a wasted consent:
//   - the usage read failed (offline, throttled, store down): proceed, `preflight_skipped`;
//   - the proxy is not enforcing (`enforced: false`, or an older proxy that does not say):
//     proceed, and log `preflight_would_refuse` when it WOULD have refused, which is the
//     measurement that says enforcement can be switched on;
//   - anything else thrown (a bug here): `reportError` at warning, proceed.
//
// THE RULES (`judgePreflight` and `statementPageCap`, pure, so the matrix is unit-tested without a
// proxy):
//   - too_long: a trial family's statement whose WHOLE page count is over `STATEMENT_PAGES.trial`,
//     and only while nothing of it has been sent: the message says "nothing was sent, and no magic
//     bean was used". The paid tiers' allowance equals the reader's own 12-page cap, so it never
//     refuses there;
//   - no_beans: none left for the period, unless a pass for this document is already open (an
//     earlier charged read of the same document named it, so its pages are covered);
//   - the pages one bean covers: with a pass open (the bean is already spent), or for a statement
//     with no page count (text: its chunk count is not a length the family can see or split), a
//     long statement is READ up to `STATEMENT_PAGES[tier]` units instead of refused, and the review
//     says the rest were not read. Only while enforcing: otherwise today's 12-page reader runs
//     unchanged.

import { STATEMENT_PAGES } from '@beanies/brand/pricing';
import { useAiCapability } from './useAiCapability';
import { useExtractionErrorToast } from './useExtractionErrorToast';
import { useFamilyContextStore } from '@/stores/familyContextStore';
import { fetchAllowance } from '@/services/ai/providers/managedProvider';
import { ExtractionProviderError, type AllowanceUsage } from '@/services/ai/types';
import { logEvent } from '@/services/telemetry/logEvent';
import { reportError } from '@/utils/errorReporter';

const SURFACE = 'read-preflight';

/** The allowlisted `plan` key's enum (basic | full | null), exactly as the quota prompt logs it. */
const paidTier = (usage: AllowanceUsage) =>
  usage.tier === 'basic' || usage.tier === 'full' ? usage.tier : null;

/**
 * A statement about to be read. `pages` is the document's WHOLE page count (a PDF's `pageCount`,
 * or the number of photos), unknown for text.
 */
export interface StatementPreflightRequest {
  kind: 'statement';
  pages?: number;
  /**
   * An earlier CHARGED read of this same document named it (`doc.id`): the unhinted classify
   * read, or the first read a "not right? → Transactions" corrects. Its pass covers the pages.
   */
  passOpen?: boolean;
  /**
   * This same action has already sent the document once (the unhinted classify read), so its
   * bean is spent and the too-long line ("nothing was sent") would be false.
   */
  sent?: boolean;
}

/** What is about to be read. */
export type PreflightRequest =
  /** Any charged read of one thing (a document, a page, a link). */
  { kind: 'read' } | StatementPreflightRequest;

export type PreflightRefusal =
  | { reason: 'no_beans'; usage: AllowanceUsage }
  | { reason: 'too_long'; pages: number; limit: number };

/**
 * A statement pre-flight's answer. `ok: false`: refused, and the family has been told. `pageCap`:
 * read no more than this many pages or text chunks (what one bean covers, `statementPageCap`), so
 * no unit is charged past the bean; absent, the reader's own cap applies.
 */
export type StatementPreflight = { ok: false } | { ok: true; pageCap?: number };

/** Would this read be refused? Pure: the rules only, whatever the proxy enforces. */
export function judgePreflight(
  usage: AllowanceUsage,
  request: PreflightRequest
): PreflightRefusal | null {
  const statement = request.kind === 'statement' ? request : null;
  const passOpen = statement?.passOpen === true;
  if (
    statement &&
    !passOpen &&
    !statement.sent &&
    usage.tier === 'trial' &&
    typeof statement.pages === 'number' &&
    statement.pages > STATEMENT_PAGES.trial
  ) {
    return { reason: 'too_long', pages: statement.pages, limit: STATEMENT_PAGES.trial };
  }
  if (!passOpen && usage.used >= usage.limit) return { reason: 'no_beans', usage };
  return null;
}

/**
 * The most units (pages, photos or text chunks) a statement read may send while the proxy is
 * enforcing: `STATEMENT_PAGES[tier]`, the size of the pass one bean opens, so no unit is ever
 * charged a second bean. `undefined`: no cap beyond the reader's own. Pure.
 *
 *   - a pass already open (an earlier charged read spent the bean): the pass's size;
 *   - no page count (text, or a prepared correction): the statement's own first unit is the bean
 *     and opens the pass, so one bean covers one more than this. The SAME cap as above all the
 *     same, so every capped read is one rule ("the first N"), and the spare covers a unit that
 *     fails (a spent page is not given back). Read to the cap, never refused: a chunk count is not
 *     a length the family can see or split, and the chunks are known before consent;
 *   - a known page count and no pass: none here. `judgePreflight` refuses a trial one over the
 *     cap before anything is sent, and the paid caps equal the reader's own 12.
 */
export function statementPageCap(
  usage: AllowanceUsage,
  request: StatementPreflightRequest
): number | undefined {
  if (usage.enforced !== true || !usage.tier) return undefined;
  if (!request.passOpen && typeof request.pages === 'number') return undefined;
  return STATEMENT_PAGES[usage.tier];
}

export function useReadPreflight() {
  const { tier, planToken } = useAiCapability();
  const familyContextStore = useFamilyContextStore();
  const { reportPreflightRefusal } = useExtractionErrorToast();

  /**
   * The one check both doors share. `ok`: go ahead. `usage`: what the proxy said, when it was
   * asked and answered (the statement door reads the pass's size off it). Never throws.
   */
  async function check(
    request: PreflightRequest
  ): Promise<{ ok: boolean; usage?: AllowanceUsage }> {
    const GO = { ok: true };
    // Their own key or on-device: nothing is counted, so there is nothing to ask.
    if (tier.value !== 'managed') return GO;
    const familyId = familyContextStore.activeFamilyId;
    // No family: the read's own family fence (`resolveBillableFamilyId`) refuses it, with words.
    if (!familyId) return GO;
    const pages = request.kind === 'statement' ? request.pages : undefined;
    const base = {
      detail: request.kind,
      ...(typeof pages === 'number' ? { count: pages } : {}),
    };

    let usage: AllowanceUsage;
    try {
      usage = await fetchAllowance({
        familyId,
        ...(planToken.value ? { planToken: planToken.value } : {}),
      });
    } catch (err) {
      if (err instanceof ExtractionProviderError) {
        // Offline, throttled, the store down: the proxy still enforces, so go ahead.
        logEvent({
          level: 'info',
          surface: SURFACE,
          message: 'pre-flight skipped: usage unavailable',
          context: {
            action: 'preflight_skipped',
            kind: 'usage_unavailable',
            error_code: err.code,
            ...base,
          },
        });
        return GO;
      }
      reportError({
        surface: SURFACE,
        message: '[read-preflight] the usage check threw; the read goes ahead unchecked',
        error: err,
        severity: 'warning',
        context: { action: 'preflight_failed', ...base },
      });
      return GO;
    }

    try {
      const refusal = judgePreflight(usage, request);
      if (usage.enforced !== true) {
        if (usage.enforced === undefined) {
          // An older proxy that does not say: read as "not enforcing", and say so.
          logEvent({
            level: 'info',
            surface: SURFACE,
            message: 'pre-flight skipped: the proxy did not say whether it enforces',
            context: { action: 'preflight_skipped', kind: 'no_enforced_field', ...base },
          });
        }
        if (refusal) {
          logEvent({
            level: 'info',
            surface: SURFACE,
            message: 'pre-flight would have refused (not enforced)',
            context: {
              action: 'preflight_would_refuse',
              kind: refusal.reason,
              plan: paidTier(usage),
              ...base,
            },
          });
        }
        return { ok: true, usage };
      }
      if (!refusal) {
        // The success rate's denominator: refusals alone cannot give a rate.
        logEvent({
          level: 'debug',
          surface: SURFACE,
          message: 'pre-flight ok',
          context: { action: 'preflight_ok', plan: paidTier(usage), ...base },
        });
        return { ok: true, usage };
      }
      logEvent({
        level: 'info',
        surface: SURFACE,
        message: 'pre-flight refused the read before consent',
        context: {
          action: 'preflight_refused',
          kind: refusal.reason,
          plan: paidTier(usage),
          ...base,
        },
      });
      reportPreflightRefusal(refusal);
      return { ok: false, usage };
    } catch (err) {
      reportError({
        surface: SURFACE,
        message: '[read-preflight] judging the usage threw; the read goes ahead unchecked',
        error: err,
        severity: 'warning',
        context: { action: 'preflight_failed', ...base },
      });
      return GO;
    }
  }

  /**
   * `true`: go ahead (ask consent, read). `false`: refused; the family has been told and nothing
   * was sent. Never throws.
   */
  async function preflight(request: PreflightRequest): Promise<boolean> {
    return (await check(request)).ok;
  }

  /**
   * The statement branch's door: refused (told), or go ahead, with the cap one bean covers when
   * one applies (`statementPageCap`). Never throws.
   */
  async function preflightStatement(
    request: StatementPreflightRequest
  ): Promise<StatementPreflight> {
    const { ok, usage } = await check(request);
    if (!ok) return { ok: false };
    const pageCap = usage ? statementPageCap(usage, request) : undefined;
    return pageCap === undefined ? { ok: true } : { ok: true, pageCap };
  }

  return { preflight, preflightStatement };
}
