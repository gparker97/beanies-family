/**
 * What this family may do right now: beta, trial, active or read-only (#95).
 *
 * THE SERVER DECIDES; THIS STORE ONLY REMEMBERS
 * The registry GET computes the entitlement (`infrastructure/lambda/registry/entitlement.mjs`,
 * the only place the trial and lapse rules live). This store never computes a trial clock. It
 * applies exactly two rules to the cached answer, both of which only ever take access AWAY:
 *   1. an OPEN-ENDED answer (`active` or `beta`: neither carries a server end date) older than
 *      `OFFLINE_GRACE_DAYS` is treated as `read_only` (`stale`) until the next successful
 *      refresh, so a lapsed family cannot stay paid, and a family cannot sit out launch in beta,
 *      by staying offline. `trial` is never cut short by it (it has its own end date), and
 *      `read_only` needs nothing;
 *   2. a `trial` answer whose `trialEndsAt` has passed is `read_only`, connected or not.
 *
 * THE DEVICE CLOCK IS NOT TRUSTED FOR SERVER DATES
 * Each answer records `clockOffsetMs = serverTime - fetchedAt`. Rule 2 and `trialDaysLeft`
 * compare against a SERVER date (`trialEndsAt`), so they read the server-corrected clock
 * `Date.now() + clockOffsetMs`: a device clock set a day fast cannot end a trial a day early.
 * Rule 1 is an AGE, and needs no correction: it is plain `now - fetchedAt`, both on the device
 * clock, so a clock that is consistently fast or slow ages the answer at the true rate.
 *
 * HOW THE ANSWER ARRIVES
 * The observer installed on `registryService` sees every successful registry GET (the four
 * `syncStore` call sites and this store's own `refresh()`), so `syncStore` needs no edit and
 * any GET it makes also refreshes the plan. `syncStore.checkCanonicalPod` makes one per family
 * per session on EVERY provider (local-file included) once a provider is set and the device is
 * online, then latches. It has two triggers: App init's boot health check, which every
 * successful open reaches (cache-first included), and `verifyPodAccess` on sign-in. Until
 * 2026-10-05 only the sign-in trigger existed, so a returning device read its plan from cache
 * until the hourly poll (`docs/plans/2026-10-05-boot-registry-check.md`).
 *
 * This store starts its own lookups in exactly ONE place, `ask(reason)`, and for these reasons:
 *   - `activation`: a family became active and this device has NO usable cache for it;
 *   - `poll`: the hourly tick while the tab is visible (no immediate fire: at boot that would
 *     double `checkCanonicalPod`'s GET for every family with a cache);
 *   - `visible`: the app became visible again or was resumed (`useToday().lastVisibleAt`, the
 *     app's single visibility sink, which also hears Capacitor's `resume` on native), so the
 *     second parent's device shows a plan bought on the first within a minute of coming back
 *     (R4.24). Its own 60-second floor, not the 5-minute one;
 *   - `online`: the device came back online, so a stale read-only family recovers at once, as
 *     its copy promises;
 *   - `force` (and `manual`): the public `refresh()`, forced by Phase 5 right after a claim,
 *     and by `recheck()` ("Check Again") after it has asked billing to sync from Stripe.
 * The gate reads the active family and connectivity at call time, shares an in-flight ask,
 * keeps a 5-minute floor between asks for every reason but `force` and `visible`, and logs each
 * ask it actually starts.
 *
 * THE CLOCK TICKS EVERY MINUTE WHILE VISIBLE (R4.25), with no request, so a trial that ends
 * while the app is open turns read-only within a minute of its end, not at the next hourly ask.
 *
 * ALWAYS INSTANTIATED (App.vue), NEVER FLAG-GATED
 * The flag gates surfaces and action, not observation: `wouldBeReadOnly` must be computed in
 * prod before the flag ships, or the dry-run soak has nothing to measure.
 *
 * `isReadOnly` is the ONLY value that acts. It needs all three: the flag, the server's
 * `enforced`, and an effective state of `read_only`.
 */
import { defineStore } from 'pinia';
import { computed, ref, shallowRef, watch, onScopeDispose } from 'vue';
import { TRIAL_DAYS } from '@beanies/brand/pricing';
import type { Entitlement, EntitlementState, RegistryEntry } from '@/types/models';
import { addRegistryEntryObserver, lookupFamilyResult } from '@/services/registry/registryService';
import { readEntitlementCache, writeEntitlementCache } from '@/services/billing/entitlementCache';
import { docVersion, isDocLoaded } from '@/services/automerge/docService';
import { setWriteGate } from '@/services/automerge/worker/writeGate';
import { getSettings as projectionGetSettings } from '@/services/automerge/projection';
import { logEvent } from '@/services/telemetry';
import { isPricingAvailable } from '@/services/billing/pricingGate';
import { refresh as billingRefresh, BillingApiError } from '@/services/billing/billingApi';
import { noteTokenInFamilyFile } from '@/services/billing/pendingClaim';
import {
  recoverPlanToken as runPlanTokenRecovery,
  hasRecoveryCandidate,
  type LinkNote,
  type RecoveryOutcome,
} from '@/services/billing/planTokenRecovery';
import type { UIStringKey } from '@/services/translation/uiStrings';
import { showToast, type ToastType } from '@/composables/useToast';
import { storesAuthoritative } from '@/services/automerge/loadMaintenance';
import { useOnline } from '@/composables/useOnline';
import { usePollWhileVisible } from '@/composables/usePollWhileVisible';
import { useToday } from '@/composables/useToday';
import { OFFLINE_GRACE_DAYS } from '@/constants/entitlement';
import { useFamilyContextStore } from './familyContextStore';
import { useTranslationStore } from './translationStore';

const SURFACE = 'entitlement';
const DAY_MS = 24 * 60 * 60 * 1000;
/** How long an open-ended cached answer is honoured without the registry. Plan requirement 5. */
export const OFFLINE_GRACE_MS = OFFLINE_GRACE_DAYS * DAY_MS;
/** The floor between two registry asks started here, for every reason except `force`. */
export const REFRESH_MIN_INTERVAL_MS = 5 * 60 * 1000;
/** 60 min, not 15: a 14-day rule and a 90-day clock do not care about minutes, and the
 *  registry GET route has no throttle of its own. */
export const ENTITLEMENT_POLL_MS = 60 * 60 * 1000;
/** The floor between two `visible` asks: coming back to the app re-asks at most once a minute. */
export const VISIBLE_MIN_INTERVAL_MS = 60 * 1000;
/** How often the offline rules' clock ticks while visible (no request). */
export const ENTITLEMENT_TICK_MS = 60 * 1000;
/** The surface of "Check Again" and the post-checkout recheck (`recheck`). */
const PLAN_SURFACE = 'plan';

/**
 * What the person is told about a plan link (#95 WP2), whichever run decided it: a Plan page
 * visit, the automatic run once the file loaded, or the one delayed re-run. Never red: nothing
 * here is destructive or a form error.
 */
const LINK_TOASTS: Record<LinkNote, { type: ToastType; title: UIStringKey; message: UIStringKey }> =
  {
    accepted: {
      type: 'success',
      title: 'plan.link.accepted.title',
      message: 'plan.link.accepted.message',
    },
    invalid: {
      type: 'warning',
      title: 'plan.link.invalid.title',
      message: 'plan.link.invalid.message',
    },
    unchecked: {
      type: 'warning',
      title: 'plan.link.unchecked.title',
      message: 'plan.link.unchecked.message',
    },
    wrong_family: {
      type: 'warning',
      title: 'plan.link.wrongFamily.title',
      message: 'plan.link.wrongFamily.message',
    },
  };

/** The live store's registry observer remover (module scope: survives store re-creation). */
let removeEntryObserver: (() => void) | null = null;

export const useEntitlementStore = defineStore('entitlement', () => {
  const familyContextStore = useFamilyContextStore();
  const { isOnline } = useOnline();

  // ── State ──────────────────────────────────────────────────────────────────
  const entitlement = ref<Entitlement | null>(null);
  /** Epoch ms when the registry last answered for the active family, on this device. */
  const fetchedAt = ref<number | null>(null);
  /** Server clock minus device clock at `fetchedAt`; see "THE DEVICE CLOCK IS NOT TRUSTED". */
  const clockOffsetMs = ref(0);
  /**
   * The clock the two offline rules read. A ref, not `Date.now()` inside a computed (which
   * would cache forever): bumped every minute while visible (`ENTITLEMENT_TICK_MS`), on every
   * `ask()` (hourly, on becoming visible, on activation, on coming back online, on a refresh)
   * and on every answer, offline included (the gate bumps it before deciding not to ask).
   */
  const now = ref(Date.now());
  /** The device clock corrected to the server's, as of the last answer. Rule 2 and
   *  `trialDaysLeft` read this; rule 1 (an age) does not. */
  const serverNow = computed(() => now.value + clockOffsetMs.value);

  // ── Derived ────────────────────────────────────────────────────────────────
  const effective = computed<{ state: EntitlementState; stale: boolean } | null>(() => {
    const e = entitlement.value;
    if (!e) return null;
    // Rule 1: open-ended answers expire into "unverified". An age on the device clock alone.
    if ((e.state === 'active' || e.state === 'beta') && fetchedAt.value !== null) {
      if (now.value - fetchedAt.value > OFFLINE_GRACE_MS) {
        return { state: 'read_only', stale: true };
      }
    }
    // Rule 2: a trial ends on its server date, connected or not.
    if (e.state === 'trial' && e.trialEndsAt) {
      const endMs = Date.parse(e.trialEndsAt);
      if (Number.isFinite(endMs) && serverNow.value >= endMs) {
        return { state: 'read_only', stale: false };
      }
    }
    return { state: e.state, stale: false };
  });

  /** The state after the offline rules; `null` until this device has ever heard an answer. */
  const state = computed<EntitlementState | null>(() => effective.value?.state ?? null);
  /** True when `read_only` only because an open-ended answer is older than the grace window. */
  const isStale = computed(() => effective.value?.stale ?? false);
  const reason = computed(() => entitlement.value?.reason ?? null);
  const plan = computed(() => entitlement.value?.plan ?? null);
  const cohort = computed(() => entitlement.value?.cohort ?? null);
  const trialEndsAt = computed(() => entitlement.value?.trialEndsAt ?? null);
  const currentPeriodEnd = computed(() => entitlement.value?.currentPeriodEnd ?? null);
  const cancelAt = computed(() => entitlement.value?.cancelAt ?? null);
  const pastDue = computed(() => entitlement.value?.pastDue === true);
  const interval = computed(() => entitlement.value?.interval ?? null);
  /** #143 Phase 2: the flight-alert token, or null (not eligible, or an older answer). */
  const flightAlertToken = computed(() => entitlement.value?.flightAlertToken ?? null);

  /** Would the client act on a read-only answer? The flag is read at call time (it changes
   *  only on reload), the server's `enforced` per answer. */
  function acts(e: Entitlement | null): boolean {
    return isPricingAvailable() && e?.enforced === true;
  }

  /** Would the client act on the current answer (the pricing flag is on AND the server said
   *  `enforced: true`)? False during the dry-run soak, so a feature gated on the plan treats
   *  everyone as entitled until enforcement starts (#143 live flight checks). */
  const enforces = computed(() => acts(entitlement.value));
  /** The one value that blocks writes (Phase 3) and shows the band. */
  const isReadOnly = computed(() => enforces.value && state.value === 'read_only');
  /** Read-only in every respect except that nothing acts on it: the dry-run soak signal. */
  const wouldBeReadOnly = computed(() => state.value === 'read_only' && !isReadOnly.value);

  /** Whole days left in the trial (0 on the last day's end), or null outside a dated trial. */
  const trialDaysLeft = computed<number | null>(() => {
    if (state.value !== 'trial' || !trialEndsAt.value) return null;
    const endMs = Date.parse(trialEndsAt.value);
    if (!Number.isFinite(endMs)) return null;
    return Math.max(0, Math.ceil((endMs - serverNow.value) / DAY_MS));
  });

  /** "Day N of 90" for the meter, clamped so an override date never reads day 0 or 91. */
  const trialDay = computed<number | null>(() => {
    if (trialDaysLeft.value === null) return null;
    return Math.min(TRIAL_DAYS, Math.max(1, TRIAL_DAYS - trialDaysLeft.value + 1));
  });

  // ── Logging ────────────────────────────────────────────────────────────────
  function logApplied(source: 'server' | 'cache'): void {
    const e = entitlement.value;
    if (!e) return;
    logEvent({
      level: 'info',
      surface: SURFACE,
      message: 'entitlement applied',
      context: {
        action: 'applied',
        kind: source,
        entitlement_state: state.value,
        plan: e.plan,
        dry_run: !acts(e),
        // `stale` is a boolean, not an allowlisted key: it rides the generic `detail`.
        ...(isStale.value ? { detail: 'stale' } : {}),
      },
    });
  }

  /**
   * A paid family whose doc has lost its plan token (#95 Important Notes: an old build's
   * whole-object `setSettings` from another device can drop it). Portal and the `full` AI
   * allowance quietly behave as basic until it is restored, so make it loud, once per family
   * per session, with the fix in the console line; then try to restore it (WP2, R2.11).
   */
  const planTokenMissingLogged = new Set<string>();
  const docPlanToken = computed<string | null | undefined>(() => {
    void docVersion.value;
    // `undefined` = doc not loaded yet, so "absent" cannot be judged.
    if (!isDocLoaded()) return undefined;
    return projectionGetSettings()?.planToken ?? null;
  });

  watch(
    [() => entitlement.value?.plan ?? null, docPlanToken, () => familyContextStore.activeFamilyId],
    ([paidPlan, token, familyId]) => {
      if (!paidPlan || token !== null || !familyId) return;
      if (planTokenMissingLogged.has(familyId)) return;
      planTokenMissingLogged.add(familyId);
      console.error(
        `[entitlement] family ${familyId} has a paid plan but no plan token in its family data; ` +
          'the Customer Portal and the full AI allowance behave as basic until it is restored. ' +
          'The app restores it by itself from what a device kept (planTokenRecovery). If it cannot, ' +
          'issue a new token and email the paying owner the link it prints: ' +
          `node scripts/billing-cohort.mjs --issue-token ${familyId} --apply`
      );
      logEvent({
        level: 'warn',
        surface: SURFACE,
        message: 'paid family has no plan token in its doc',
        context: { action: 'plan_token_missing', plan: paidPlan },
      });
    },
    { immediate: true }
  );

  // ── Plan token recovery (WP2, R2.11-R2.13) ───────────────────────────────────
  // The decisions (what may be written, what is checked first, the plan link's rules, the latch)
  // all live in `planTokenRecovery`; this store supplies what it reads and the family-bound
  // write, and tells the person what a run decided about a plan link.

  /** Paid, as the recovery gate reads it: the stores are authoritative, active, plan known. */
  const paidAndAuthoritative = computed(
    () => storesAuthoritative.value && state.value === 'active' && plan.value !== null
  );

  /**
   * The file token the portal refused in THIS session (`bad_token`), so the plan card stops
   * offering the button that just failed. Memory only: the next session asks again, and a newer
   * token arriving in the file (by sync) is not this one, so the refusal stops applying by itself.
   */
  const refusedFileToken = ref<{ familyId: string; token: string } | null>(null);

  /**
   * A definite server refusal of the file's `token` for `familyId`; never a network failure.
   * Logged either way. Only the portal's changes the plan card: Check Again's (`refresh`) is not
   * something the person tried and saw fail, and this device's file may only be behind.
   */
  function markPlanTokenRefused(familyId: string, token: string, via: 'portal' | 'refresh'): void {
    if (!token) return;
    if (via === 'portal') refusedFileToken.value = { familyId, token };
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: "the billing server refused the family file's plan token",
      context: { action: 'plan_token_refused', detail: via },
    });
  }

  /**
   * The latest recovery outcome and its family, set after EVERY run (a delayed re-run's
   * included), each time as a new object. What this device holds for a recovery (`pendingClaim`,
   * a plan link) is not reactive and only a run changes it, so the reconnect line reads this; and
   * the Plan page re-renders its failed view from it when a run it did not start settles it.
   */
  const lastRecovery = shallowRef<{ familyId: string; outcome: RecoveryOutcome } | null>(null);

  /**
   * The plan card's reconnect line, in place of Manage Plan (R2.13): a paid family (stores
   * authoritative) whose file has no usable token (none, or one refused this session) and for
   * which this device holds nothing a recovery could still land. It clears itself the moment a
   * token arrives, by sync from another device included.
   */
  const needsReconnect = computed(() => {
    void lastRecovery.value;
    const familyId = familyContextStore.activeFamilyId;
    const token = docPlanToken.value;
    if (!familyId || token === undefined || !paidAndAuthoritative.value) return false;
    const refused = refusedFileToken.value;
    const usable = token !== null && !(refused?.familyId === familyId && refused.token === token);
    return !usable && !hasRecoveryCandidate(familyId, token);
  });

  /** The one place a run's outcome is told: published for the page and the line, a link toasted. */
  function applyRecoveryOutcome(familyId: string, outcome: RecoveryOutcome): void {
    lastRecovery.value = { familyId, outcome };
    if (!outcome.link) return;
    const toast = LINK_TOASTS[outcome.link];
    const { t } = useTranslationStore();
    showToast(toast.type, t(toast.title), t(toast.message));
  }

  /**
   * Run the recovery order for the active family: `auto` (the watcher below, once per family per
   * session) or `plan_page` (a Plan page visit, a completed checkout, the page's retry). A plan
   * link this tab holds is read by the orchestrator itself. Never throws.
   */
  async function recoverPlanToken(trigger: 'auto' | 'plan_page'): Promise<RecoveryOutcome> {
    const familyId = familyContextStore.activeFamilyId;
    if (!familyId) return { outcome: 'nothing' };
    const active = () => familyContextStore.activeFamilyId === familyId;
    const outcome = await runPlanTokenRecovery({
      familyId,
      trigger,
      docToken: () => (active() ? docPlanToken.value : undefined),
      paid: () => active() && paidAndAuthoritative.value,
      setPlanTokenFor: async (id, token) => {
        // Lazy: the settings store pulls the whole repository graph, which this store does not need.
        const { useSettingsStore } = await import('@/stores/settingsStore');
        return useSettingsStore().setPlanTokenFor(id, token);
      },
      // The last source: the token's past values in the family file's history, read in the
      // worker. Lazy like the write; quiet, because the orchestrator classifies a failure.
      pastPlanTokens: async (id) => {
        const { findPastPlanTokens } = await import('@/services/automerge/worker/docClient');
        return findPastPlanTokens(id, { quiet: true });
      },
      // A check that could not be made is re-run once, later: its answer is told the same way.
      onLateOutcome: (late) => applyRecoveryOutcome(familyId, late),
    });
    applyRecoveryOutcome(familyId, outcome);
    return outcome;
  }

  // Every change of the paid state, the file's token or the family offers the automatic run once
  // the family's file is loaded; its own gate (read before its latch) decides whether there is
  // anything to do (a paid family's empty file, or a plan link this tab holds).
  watch(
    [paidAndAuthoritative, docPlanToken, () => familyContextStore.activeFamilyId],
    ([, token, familyId]) => {
      if (familyId && token !== undefined) void recoverPlanToken('auto');
    },
    { immediate: true }
  );

  // Whenever this device sees a token in the family file it keeps a copy (WP2's device backup),
  // so an old build that wipes the token from the file cannot take it from this device too.
  watch(
    [docPlanToken, () => familyContextStore.activeFamilyId],
    ([token, familyId]) => {
      if (typeof token === 'string' && token && familyId) noteTokenInFamilyFile(familyId, token);
    },
    { immediate: true }
  );

  // ── Apply ──────────────────────────────────────────────────────────────────
  /** Bumped by every answer applied, so `recheck` can tell "the registry answered" from not. */
  let answersApplied = 0;

  function applyFromServer(familyId: string, e: Entitlement): void {
    answersApplied += 1;
    const at = Date.now();
    const serverMs = Date.parse(e.serverTime);
    // An unparseable serverTime leaves the device clock as the only clock: offset 0.
    const offset = Number.isFinite(serverMs) ? serverMs - at : 0;
    entitlement.value = e;
    fetchedAt.value = at;
    clockOffsetMs.value = offset;
    now.value = at;
    const written = writeEntitlementCache(familyId, {
      entitlement: e,
      fetchedAt: at,
      clockOffsetMs: offset,
    });
    if (!written.ok) {
      // In-memory state is still right for this session; only the next offline launch loses it.
      logEvent({
        level: 'warn',
        surface: SURFACE,
        message: 'entitlement cache write failed',
        context: { action: 'cache_write_failed' },
        error: written.error,
      });
    }
    logApplied('server');
  }

  /** The registry observer. Runs for every successful GET, whichever caller made it. */
  function onRegistryEntry(entry: RegistryEntry): void {
    const familyId = familyContextStore.activeFamilyId;
    // A lookup for some other family (a join, a recovery probe) says nothing about this one.
    if (!familyId || entry.familyId !== familyId) return;
    if (!entry.entitlement) {
      // `null`: the registry could not read the billing table (it logged
      // `entitlement_unavailable`). Absent: a registry Lambda older than #95. Either way keep
      // the cache, whose `fetchedAt` keeps ageing honestly toward the 14-day rule.
      logEvent({
        level: entry.entitlement === null ? 'warn' : 'info',
        surface: SURFACE,
        message: 'registry answered without an entitlement; keeping the cache',
        context: {
          action: 'refresh_failed',
          detail: entry.entitlement === null ? 'entitlement_unavailable' : 'entitlement_absent',
        },
      });
      return;
    }
    applyFromServer(familyId, entry.entitlement);
  }

  /** Load this device's cached answer for `familyId`, returning what the read found. */
  function loadCache(familyId: string | null): 'ok' | 'missing' | 'corrupt' | 'none' {
    entitlement.value = null;
    fetchedAt.value = null;
    clockOffsetMs.value = 0;
    lastAskedAt = null;
    now.value = Date.now();
    if (!familyId) return 'none';
    const cached = readEntitlementCache(familyId);
    if (cached.kind === 'ok') {
      entitlement.value = cached.value.entitlement;
      fetchedAt.value = cached.value.fetchedAt;
      clockOffsetMs.value = cached.value.clockOffsetMs;
      logApplied('cache');
      return 'ok';
    }
    if (cached.kind === 'corrupt') {
      // The cache module has already removed the record, so this fires once, not every open.
      logEvent({
        level: 'warn',
        surface: SURFACE,
        message: 'entitlement cache unreadable; removed and treated as no cache',
        context: { action: 'cache_read_failed', detail: 'corrupt' },
      });
      return 'corrupt';
    }
    // `missing` is the normal first open of a family on a device (or cleared storage), so it
    // is counted at info rather than raised: a warning here would drown the corrupt case.
    logEvent({
      level: 'info',
      surface: SURFACE,
      message: 'no cached entitlement on this device',
      context: { action: 'cache_read_failed', detail: 'missing' },
    });
    return 'missing';
  }

  // ── The one place a lookup starts ──────────────────────────────────────────
  type AskReason = 'activation' | 'poll' | 'visible' | 'online' | 'manual' | 'force';

  /** When `ask()` last started a lookup, device clock; reset per family by `loadCache`. */
  let lastAskedAt: number | null = null;
  let inFlight: { familyId: string; promise: Promise<void> } | null = null;
  /** A forced ask waiting for `inFlight` to finish. Later forces share it rather than chain. */
  let queuedForce: { familyId: string; promise: Promise<void> } | null = null;

  /**
   * The gate. Every lookup this store makes starts here, and nowhere else.
   *
   *   (a) The active family and connectivity are read NOW, never captured by a caller, so a
   *       family switch or a dropped connection between scheduling and running is respected.
   *       Offline it only advances the clock: the cache stays, the grace window bounds it.
   *   (b) An ask already in flight for the same family is shared. A `force` must be answered
   *       by a lookup that STARTED after it was requested (Phase 5's claim), so it queues one
   *       follow-up behind the in-flight ask, and any further force shares that follow-up.
   *   (c) At most one ask per `REFRESH_MIN_INTERVAL_MS` for every reason but `force`, counting
   *       an answer the observer applied from someone else's GET; `visible` has its own, shorter
   *       `VISIBLE_MIN_INTERVAL_MS`. A clock corrected backwards (now before the last ask) reads
   *       as "long ago", so it can never suppress asks.
   *   (d) Each lookup it starts is logged once with its reason.
   */
  function ask(reason: AskReason): Promise<void> {
    now.value = Date.now();
    const familyId = familyContextStore.activeFamilyId;
    if (!familyId || !isOnline.value) return Promise.resolve();

    const pending = inFlight?.familyId === familyId ? inFlight.promise : null;
    if (reason === 'force') {
      if (!pending) return startLookup(familyId, reason);
      if (queuedForce?.familyId === familyId) return queuedForce.promise;
      const promise = pending.then(() => {
        queuedForce = null;
        // Re-enters the gate, so the family and connectivity are read again when it runs.
        return ask('force');
      });
      queuedForce = { familyId, promise };
      return promise;
    }
    if (pending) return pending;

    const last = Math.max(lastAskedAt ?? -Infinity, fetchedAt.value ?? -Infinity);
    if (last !== -Infinity) {
      const elapsed = now.value < last ? Infinity : now.value - last;
      const floor = reason === 'visible' ? VISIBLE_MIN_INTERVAL_MS : REFRESH_MIN_INTERVAL_MS;
      if (elapsed < floor) return Promise.resolve();
    }
    return startLookup(familyId, reason);
  }

  function startLookup(familyId: string, reason: AskReason): Promise<void> {
    lastAskedAt = now.value;
    logEvent({
      level: 'info',
      surface: SURFACE,
      message: 'entitlement ask',
      context: { action: reason },
    });
    const promise = lookup(familyId).finally(() => {
      if (inFlight?.promise === promise) inFlight = null;
    });
    inFlight = { familyId, promise };
    return promise;
  }

  /** One registry GET. The observer applies a `found` answer; this reports the rest. */
  async function lookup(familyId: string): Promise<void> {
    const result = await lookupFamilyResult(familyId);
    if (result.status === 'found') return;
    logEvent({
      // `absent` is a family with no registry row (a self-host, or a family never registered):
      // expected, so info. `unavailable` is the registry failing: a warning.
      level: result.status === 'unavailable' ? 'warn' : 'info',
      surface: SURFACE,
      message: 'entitlement refresh failed; keeping the cache',
      context: { action: 'refresh_failed', detail: result.status },
    });
  }

  /**
   * Public: ask the registry again. `{ force: true }` skips the 5-minute floor and is answered
   * by a lookup that started after the call (Phase 5, right after a claim).
   */
  function refresh(opts: { force?: boolean } = {}): Promise<void> {
    return ask(opts.force ? 'force' : 'manual');
  }

  /**
   * Public: "Check Again" (R4.26), and the Plan page's and the portal return's re-checks. First
   * asks billing to sync this family's row from Stripe (`POST /billing/refresh`), which repairs
   * a lost webhook, then makes a FORCED registry ask, so the answer reflects that sync. It sends
   * the file's plan token too, and logs a `tokenOk: false` (`markPlanTokenRefused`, `refresh`):
   * the server's own `token_ok` line and this one say a family's file holds a stale token. It
   * never runs recovery and never shows the reconnect line.
   *
   * The billing call is best effort: its failure is logged (`recheck_refresh_failed`, plus a
   * console line naming the route and the server log to read) and the registry ask runs anyway.
   * `throttled` (refreshed in the last 15 seconds) and `no_row` (no billing row, so nothing to
   * sync) are success: there was nothing more the server could do.
   *
   * Resolves `'checked'` when the registry answered for this family during the ask, otherwise
   * `'failed'` (offline, the registry down, no active family). A caller must never say "still
   * read-only" on `'failed'`: nothing was confirmed.
   */
  async function recheck(): Promise<'checked' | 'failed'> {
    const familyId = familyContextStore.activeFamilyId;
    if (!familyId) return 'failed';
    let detail: 'changed' | 'unchanged' | 'throttled' | 'no_row' | 'sync_failed' | 'refresh_failed';
    // The file's own token rides along, so its `tokenOk` can reveal a stale token in the file
    // (a claim whose answer was lost leaves the old one).
    const fileToken = docPlanToken.value;
    const sentToken = typeof fileToken === 'string' && fileToken ? fileToken : null;
    try {
      const answer = sentToken
        ? await billingRefresh(familyId, sentToken)
        : await billingRefresh(familyId);
      // `syncFailed` (HTTP 200) still carries a definite `tokenOk`.
      if (sentToken && answer.tokenOk === false) {
        markPlanTokenRefused(familyId, sentToken, 'refresh');
      } else if (
        sentToken &&
        answer.tokenOk === true &&
        refusedFileToken.value?.familyId === familyId &&
        refusedFileToken.value.token === sentToken
      ) {
        refusedFileToken.value = null;
      }
      detail = answer.throttled
        ? 'throttled'
        : answer.reason === 'no_row'
          ? 'no_row'
          : answer.syncFailed
            ? 'sync_failed'
            : answer.changed
              ? 'changed'
              : 'unchanged';
    } catch (err) {
      detail = 'refresh_failed';
      const code = err instanceof BillingApiError ? err.code : 'unknown';
      const httpStatus = err instanceof BillingApiError ? err.httpStatus : 0;
      console.warn(
        `[entitlement] recheck: POST /billing/refresh failed for family ${familyId} (${code}, HTTP ${httpStatus}); ` +
          "asking the registry anyway. If this repeats, read the billing Lambda's refresh_failed log for this family."
      );
      logEvent({
        level: 'warn',
        surface: PLAN_SURFACE,
        message: 'recheck: billing refresh failed; asking the registry anyway',
        context: { action: 'recheck_refresh_failed', error_code: code, http_status: httpStatus },
        error: err,
      });
    }
    const before = answersApplied;
    await ask('force');
    const answered = answersApplied > before;
    logEvent({
      level: answered ? 'info' : 'warn',
      surface: PLAN_SURFACE,
      message: answered ? 'recheck' : 'recheck: the registry did not answer',
      // `detail` is the billing sync's outcome (`changed` is the R4.26 signal); `kind` says
      // whether the registry answered, i.e. whether the screen now reflects a fresh answer.
      context: { action: 'recheck', detail, kind: answered ? 'answered' : 'unanswered' },
    });
    return answered ? 'checked' : 'failed';
  }

  // ── Wiring ─────────────────────────────────────────────────────────────────
  // ONE observer per app: a re-created store (each Pinia in tests) replaces its predecessor's
  // rather than stacking another beside it (review round 1).
  removeEntryObserver?.();
  const removeMine = addRegistryEntryObserver(onRegistryEntry);
  removeEntryObserver = removeMine;
  // A disposed store (`$dispose`, HMR) takes its observer with it (review round 2).
  onScopeDispose(() => {
    removeMine();
    if (removeEntryObserver === removeMine) removeEntryObserver = null;
  });
  // Phase 3: `docClient.mutate` asks this before every family-data write. Read at call time, so
  // it always reflects the current flag, answer and clock; `wouldBlock` feeds the dry-run soak.
  setWriteGate(() => ({ block: isReadOnly.value, wouldBlock: wouldBeReadOnly.value }));

  watch(
    () => familyContextStore.activeFamilyId,
    (familyId) => {
      // Only a family this device knows nothing about is asked straight away. A cached answer
      // is enough until `checkCanonicalPod`'s own GET (every provider, once per session) or
      // the hourly poll; asking here too would double the boot GET for every family.
      const found = loadCache(familyId);
      if (found === 'missing' || found === 'corrupt') void ask('activation');
    },
    { immediate: true }
  );

  // Back online: a stale read-only family's copy promises it recovers when reconnected.
  watch(isOnline, (online) => {
    if (online) void ask('online');
  });

  // No `fireImmediatelyOnVisible`: see "HOW THE ANSWER ARRIVES".
  usePollWhileVisible(() => ask('poll'), ENTITLEMENT_POLL_MS, { surface: SURFACE });

  // The minute tick (R4.25): re-evaluates the rules with no request, so a trial that ends while
  // the app is open turns read-only within a minute rather than at the next hourly ask.
  usePollWhileVisible(
    () => {
      now.value = Date.now();
    },
    ENTITLEMENT_TICK_MS,
    { surface: SURFACE }
  );

  // Back in the foreground (a tab shown again, a PWA woken, a native app resumed): `ask` bumps
  // the clock first, so a trial that ended while hidden shows at once even when the 60-second
  // floor or the connection stops the request itself (R4.24). `useToday` is the app's single
  // visibility sink; the store registers no listener of its own.
  const { lastVisibleAt } = useToday();
  watch(lastVisibleAt, () => void ask('visible'));

  return {
    entitlement,
    fetchedAt,
    state,
    isStale,
    reason,
    plan,
    cohort,
    trialEndsAt,
    currentPeriodEnd,
    cancelAt,
    pastDue,
    interval,
    flightAlertToken,
    enforces,
    isReadOnly,
    wouldBeReadOnly,
    trialDaysLeft,
    trialDay,
    refresh,
    recheck,
    needsReconnect,
    lastRecovery,
    recoverPlanToken,
    markPlanTokenRefused,
  };
});
