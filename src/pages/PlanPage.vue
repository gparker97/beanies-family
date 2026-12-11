<script setup lang="ts">
/**
 * Settings → Plan (#95 Phase 5): pick a plan, pay inside the page, land the plan token.
 *
 * WEB ONLY. The route is unreachable on iOS and Android (router `webOnly` guard); nothing here
 * may be linked from a native surface. Mockup: docs/mockups/pricing-plan-and-read-only-2026-09-30.html
 * (functionality first, design tweaks later, per the approval).
 *
 * Three views, chosen by `entitlementStore.state`:
 *   * choosing (beta / trial / read-only): currency pills, the cohort line, two plan cards
 *     (radio group), the interval toggle on the full plan, and the embedded checkout below;
 *   * claiming: right after `onComplete`, while the plan token is fetched and stored;
 *   * active: the plan, renewal date, magic-beans line, Manage plan / Receipts (the Customer
 *     Portal, via `usePlanPortal`), or the reconnect line when the family's plan token is lost
 *     and nothing on this device can restore it (`PlanPortalActions`).
 *
 * The claim is the one step money depends on: `claim` returns the token ONCE, and the only
 * other copy is the hash in the billing row. The page carries NO claim logic: it saves the
 * completed checkout session on this device (`pendingClaim`) and asks the one orchestrator,
 * `entitlementStore.recoverPlanToken('plan_page')` (`planTokenRecovery`), to land it, then
 * renders from the outcome. The orchestrator claims, keeps the token before writing it, writes it
 * only into its own family's file, and reports a failed claim (`claim_failed`, critical when it
 * cannot recover).
 *
 * THE PLAN LINK. A token lost for good is replaced by ops, who email the paying owner a link to
 * this page (`node scripts/billing-cohort.mjs --issue-token <familyId> --apply`). `planLink`
 * takes it off the address bar (before the router starts, and on any later navigation) and holds
 * it for this tab, through a sign-in too; the orchestrator reads it on every run, checks the
 * family and the token, and the store says what happened. This page lands again whenever a link
 * arrives, so one opened in a tab already showing it is checked at once.
 */
import { computed, onMounted, ref, watch } from 'vue';
import {
  PRICES,
  TRIAL_DAYS,
  familyPrice,
  type CurrencyCode,
  type PlanId,
  type PlanInterval,
} from '@beanies/brand/pricing';
import { useTranslation } from '@/composables/useTranslation';
import { useEntitlementStore } from '@/stores/entitlementStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useFamilyContextStore } from '@/stores/familyContextStore';
import { BILLING_UI_SURFACE } from '@/composables/usePlanPortal';
import PlanPortalActions from '@/components/billing/PlanPortalActions.vue';
import PlanChoiceCard from '@/components/billing/PlanChoiceCard.vue';
import AllowanceMeter from '@/components/billing/AllowanceMeter.vue';
import BeanieIcon from '@/components/ui/BeanieIcon.vue';
import { useAppBack } from '@/composables/useAppBack';
import { usePlanLimits } from '@/composables/usePlanLimits';
import type { UIStringKey } from '@/services/translation/uiStrings';
import { usePlanSummary } from '@/composables/usePlanSummary';
import { formatUiDateTime, formatUiInstantDate } from '@/utils/uiLocale';
import type { CheckoutSession } from '@/services/billing/billingApi';
import { hasSavedClaim, saveCheckoutSession } from '@/services/billing/pendingClaim';
import { planLinksReceived } from '@/services/billing/planLink';
import type { RecoveryOutcome } from '@/services/billing/planTokenRecovery';
import { logEvent } from '@/services/telemetry';
import { showToast } from '@/composables/useToast';
import { fillTemplate } from '@/utils/fillTemplate';
import BaseButton from '@/components/ui/BaseButton.vue';
import StripeCheckoutFrame from '@/components/billing/StripeCheckoutFrame.vue';

const { t, currentLanguage } = useTranslation();
const entitlementStore = useEntitlementStore();
const settingsStore = useSettingsStore();
const familyContextStore = useFamilyContextStore();
const planSummary = usePlanSummary();
const { goBack } = useAppBack();

const familyId = computed(() => familyContextStore.activeFamilyId);

// ── Choosing ────────────────────────────────────────────────────────────────
const CURRENCIES: CurrencyCode[] = ['USD', 'SGD'];
const currency = ref<CurrencyCode>(settingsStore.settings.baseCurrency === 'SGD' ? 'SGD' : 'USD');
const plan = ref<PlanId>('full');
const interval = ref<PlanInterval>('year');
const table = computed(() => PRICES[currency.value]);
const cohort = computed(() => entitlementStore.cohort);

const basicPrice = computed(() => familyPrice(table.value, 'basic', 'year', cohort.value));
const fullPrice = computed(() => familyPrice(table.value, 'full', interval.value, cohort.value));
const fullMonthly = computed(() => familyPrice(table.value, 'full', 'month', cohort.value).price);
// The handwritten thank-you beside each half price (the silk cohort line explains the discount).
const priceNoteKey = computed(() =>
  cohort.value === 'pre_v1' ? ('plan.cohort.page.preV1.note' as const) : undefined
);

const INTERVALS: PlanInterval[] = ['year', 'month'];
const BASIC_BULLETS = [
  'plan.bullets.basic1',
  'plan.bullets.basic2',
  'plan.bullets.basic3',
] as const;
// The Full allowance is a Terraform value served live (#120): the number when it is known, a
// wordless line when it is not, so the page never states a stale figure.
const { fullPerDay } = usePlanLimits();
const FULL_BULLETS = computed<UIStringKey[]>(() => [
  fullPerDay.value === null ? 'plan.bullets.full1Fallback' : 'plan.bullets.full1',
  'plan.bullets.full2',
  'plan.bullets.fullFlights',
  'plan.bullets.full3',
]);

function choose(next: PlanId): void {
  plan.value = next;
  if (next === 'basic') interval.value = 'year';
}
function chooseCycle(next: PlanInterval): void {
  choose('full');
  interval.value = next;
}

const subtitle = computed(() => {
  switch (entitlementStore.state) {
    case 'trial':
      return fillTemplate(t('plan.page.subtitle.trial'), {
        day: entitlementStore.trialDay ?? 1,
        total: TRIAL_DAYS,
        dateTime: entitlementStore.trialEndsAt
          ? (formatUiDateTime(entitlementStore.trialEndsAt, currentLanguage.value) ??
            entitlementStore.trialEndsAt)
          : '',
      });
    case 'read_only':
      // The read-only band above already says WHY (trial ended, lapsed or stale), so this adds only
      // the way forward, and nothing at all for a stale family (no checkout is offered to it).
      return entitlementStore.isStale ? '' : t('plan.page.subtitle.readOnly');
    case 'active':
      if (planSummary.phase.value === 'pastDue') return t('plan.page.subtitle.pastDue');
      if (planSummary.phase.value === 'ending' && entitlementStore.cancelAt) {
        return fillTemplate(t('plan.page.subtitle.ending'), {
          date: formatUiInstantDate(entitlementStore.cancelAt, currentLanguage.value) ?? '',
        });
      }
      return t('plan.page.subtitle.active');
    case 'beta':
      return t('plan.page.subtitle.beta');
    default:
      return t('plan.page.loading');
  }
});

const cohortLine = computed<{ lead: string; bold: string; tail: string } | null>(() => {
  if (cohort.value === 'pre_v1') {
    return {
      lead: t('plan.cohort.page.preV1.lead'),
      bold: t('plan.cohort.page.preV1.bold'),
      tail: t('plan.cohort.page.noCode'),
    };
  }
  if (cohort.value === 'first_ten') {
    return {
      lead: t('plan.cohort.page.firstTen.lead'),
      bold: fillTemplate(t('plan.cohort.page.firstTen.bold'), {
        price: table.value.firstTenMonthly,
      }),
      tail: t('plan.cohort.page.noCode'),
    };
  }
  return null;
});

// ── Claiming ────────────────────────────────────────────────────────────────
/**
 * The landing view, KEYED BY FAMILY: it shows only while its family is the active one, so a
 * family switch shows the new family's page at once, and `show` (the only writer) ignores an
 * answer for a family that is no longer active. `show` clears or replaces it on every path.
 */
const landing = ref<{ familyId: string; state: 'working' | 'failed' } | null>(null);
const claimState = computed<'idle' | 'working' | 'failed'>(() =>
  landing.value && landing.value.familyId === familyId.value ? landing.value.state : 'idle'
);
/** The latest `show` call: an earlier call's answer never overwrites a later call's view. */
let latestLand = 0;

async function onCheckoutComplete(session: CheckoutSession): Promise<void> {
  // Kept on this device BEFORE the claim (R2.12): a reload, a closed tab or a dismissed failure
  // must not lose the proof of payment.
  const id = familyId.value;
  if (!id) return;
  saveCheckoutSession(id, session);
  await land();
}

/**
 * Run the recovery order for the active family and render its outcome: on a visit (the family
 * watcher below), when a plan link arrives, after a completed checkout, and on the retry. A plan
 * link this tab holds is read by the orchestrator; what happened to it is told by the store's
 * toast, so the page never waits on it.
 */
async function land(): Promise<void> {
  const id = familyId.value;
  if (!id) return;
  await show(id, hasSavedClaim(id), () => entitlementStore.recoverPlanToken('plan_page'));
}

/**
 * THE ONE RENDERER of a landing: this page's own run (`land`), or the outcome of a run it did not
 * start that reaches the failed view (the store's `lastRecovery` watcher below). While a checkout
 * THIS device completed is being landed (`saved`) the page shows the claiming view, so no
 * checkout is offered to a family that has just paid.
 */
async function show(
  id: string,
  saved: boolean,
  outcomeOf: () => Promise<RecoveryOutcome>
): Promise<void> {
  const run = ++latestLand;
  const current = () => run === latestLand && familyId.value === id;
  landing.value = saved ? { familyId: id, state: 'working' } : null;
  let next: 'failed' | null = null;
  try {
    const outcome = await outcomeOf();
    // Another family's page, or a later call, owns the view now.
    if (!saved || !current()) return;
    next = await render(id, outcome, current);
  } catch (err) {
    // The orchestrator never throws, so this is a bug; whatever is saved stays for the retry.
    logEvent({
      level: 'error',
      surface: BILLING_UI_SURFACE,
      message: 'plan landing threw; the retry is offered',
      context: { action: 'plan_landing_threw' },
      error: err,
    });
    next = hasSavedClaim(id) ? 'failed' : null;
  } finally {
    // Every path ends the working state: a later call has set its own.
    if (run === latestLand) {
      landing.value = next && familyId.value === id ? { familyId: id, state: next } : null;
    }
  }
}

/** What the page shows for a landing's outcome: `'failed'` (the retry view) or nothing. */
async function render(
  id: string,
  outcome: RecoveryOutcome,
  current: () => boolean
): Promise<'failed' | null> {
  // A token a plan link landed is not a checkout landing: the store has said so already.
  const landedCheckout = outcome.outcome === 'recovered' && outcome.source !== 'link';
  if (landedCheckout || outcome.claim === 'already_claimed') {
    await recheckAfterClaim();
    if (current()) showToast('success', t('plan.claim.done.title'), t('plan.claim.done.message'));
    return null;
  }
  if (outcome.claim === 'refused') {
    showToast('error', t('plan.claim.permanent.title'), t('plan.claim.permanent.message'));
    return null;
  }
  // Still something to land (a failure the orchestrator has reported, or the file was not ready):
  // offer the retry rather than a checkout. Otherwise the saved claim is spent and the page is
  // the page.
  return hasSavedClaim(id) ? 'failed' : null;
}

/**
 * After a claim lands: `recheck`, not a bare refresh, so billing syncs the row from Stripe first
 * and a webhook that was lost or is still in flight cannot leave this page on the old state
 * (R4.26). The claiming view stays up meanwhile. A failed re-check is not a failed claim (the
 * token is stored), but it is never silent: the page may show the old plan until the next ask.
 */
async function recheckAfterClaim(): Promise<void> {
  let result: 'checked' | 'failed';
  let error: unknown;
  try {
    result = await entitlementStore.recheck();
  } catch (err) {
    result = 'failed';
    error = err;
  }
  if (result === 'checked') return;
  logEvent({
    level: 'warn',
    surface: BILLING_UI_SURFACE,
    message:
      'plan token stored but the plan could not be re-checked; the page may show the old plan',
    context: { action: 'claim_refresh_failed' },
    ...(error ? { error } : {}),
  });
}

/** Leave the failed view; the saved session and any unstored token stay for the next visit. */
function dismissClaim(): void {
  latestLand += 1;
  landing.value = null;
}

// ── Active ──────────────────────────────────────────────────────────────────
const cohortShort = computed(() =>
  cohort.value === 'pre_v1'
    ? t('plan.cohort.preV1')
    : cohort.value === 'first_ten'
      ? t('plan.cohort.firstTen')
      : null
);

// Every visit, every family the page comes to show, and every plan link that arrives (one opened
// in a tab already on this page changes only the fragment, so the route does not change) runs the
// recovery order again (R2.12): a token an earlier claim returned that the file never got, then
// the checkout this device completed whose claim failed, was dismissed or was cut off by a reload
// (both kept on this device), then, for a paid family, a plan link or this device's copy.
watch([familyId, planLinksReceived], () => void land(), { immediate: true });

// The failed view offers to retry something a run this page did not start can settle: the one
// delayed re-run after a check that could not be made, or the automatic run. Its outcome is
// rendered through `show`, so a token stored 16 seconds later ends "Try Again" with the same
// recheck and toast as a retry. Only from the failed view: a landing in progress renders its own.
watch(
  () => entitlementStore.lastRecovery,
  (latest) => {
    if (!latest || claimState.value !== 'failed' || latest.familyId !== familyId.value) return;
    void show(latest.familyId, true, async () => latest.outcome);
  }
);

// A visit to this page is a deliberate "show me my plan": ask the registry now rather than show
// the hourly cache, so a cancel or card change made elsewhere (the portal, another device) is
// what the family sees. Forced (past the 5-minute floor); the GET is cheap and the visit is rare.
onMounted(() => {
  void entitlementStore.refresh({ force: true });
});

const view = computed<'loading' | 'stale' | 'choosing' | 'claiming' | 'active'>(() => {
  if (claimState.value !== 'idle') return 'claiming';
  // No answer yet (a new device before the forced refresh lands): never mount a checkout for a
  // family that may well be paying; wait for the state.
  if (!entitlementStore.state) return 'loading';
  // An unverified cached answer (offline too long): that family may be paying too, so no
  // checkout is offered, exactly as "See plans" hides for it.
  if (entitlementStore.isStale) return 'stale';
  // A family that becomes active while choosing (a webhook landed first, another device paid)
  // moves off the checkout here, so it cannot pay twice. A saved checkout session is NOT dropped
  // then: it is how this device still claims the token (`planTokenRecovery`).
  return entitlementStore.state === 'active' ? 'active' : 'choosing';
});
</script>

<template>
  <!-- No data-testid on this root: the router-view forwards its own `app-content` onto page roots. -->
  <div class="space-y-6">
    <!-- This page is reached from Settings; give the way back, like the Bean Pod pages do. -->
    <button
      type="button"
      class="font-outfit text-primary-500 dark:text-accent-lift inline-flex items-center gap-1 text-sm font-semibold hover:underline"
      data-testid="plan-back"
      @click="goBack('/settings')"
    >
      <BeanieIcon name="chevron-left" size="xs" />
      {{ t('plan.backToSettings') }}
    </button>
    <header
      class="dark:from-surface-overlay dark:to-surface-raised rounded-[var(--sq)] bg-gradient-to-br from-[rgba(174,214,241,0.35)] to-[rgba(241,93,34,0.08)] px-5 py-5 sm:px-8 sm:py-7"
    >
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1
            class="font-outfit text-secondary-500 dark:text-ink text-2xl leading-tight font-bold sm:text-3xl"
          >
            {{ t('plan.title') }}
          </h1>
          <p
            v-if="subtitle"
            class="text-secondary-400 dark:text-ink-soft mt-1 text-sm"
            data-testid="plan-subtitle"
          >
            {{ subtitle }}
          </p>
        </div>
        <div
          v-if="view === 'choosing'"
          role="group"
          :aria-label="t('plan.currency.label')"
          class="flex gap-2"
        >
          <button
            v-for="c in CURRENCIES"
            :key="c"
            type="button"
            :aria-pressed="currency === c"
            :data-testid="`plan-currency-${c}`"
            class="rounded-full border px-3 py-1 text-xs font-semibold transition-colors"
            :class="
              currency === c
                ? 'border-primary-500 text-primary-500 dark:text-accent-lift dark:bg-surface-overlay bg-[var(--tint-orange-8)]'
                : 'text-secondary-400 dark:text-ink-soft dark:border-line-strong border-secondary-200'
            "
            @click="currency = c"
          >
            {{ PRICES[c].label }}
          </button>
        </div>
      </div>
    </header>

    <!-- ── Active ─────────────────────────────────────────────────────────── -->
    <section
      v-if="view === 'active'"
      data-testid="plan-active"
      class="dark:bg-surface-raised rounded-[var(--sq)] bg-white p-5 shadow-[var(--card-shadow)]"
    >
      <div class="flex items-center justify-between gap-3">
        <h2 class="font-outfit text-secondary-500 dark:text-ink text-lg font-semibold">
          {{ planSummary.name.value ?? t('plan.title') }}
        </h2>
        <span
          data-testid="plan-active-pill"
          class="dark:bg-surface-overlay rounded-full px-2.5 py-1 text-xs font-semibold"
          :class="
            planSummary.pill.value.tone === 'success'
              ? 'dark:text-success-lift bg-[var(--tint-success-10)] text-[#1e8449]'
              : 'text-primary-500 dark:text-accent-lift bg-[var(--tint-orange-8)]'
          "
        >
          {{ t(planSummary.pill.value.key) }}
        </span>
      </div>
      <p
        v-if="planSummary.body.value"
        data-testid="plan-active-body"
        class="text-secondary-400 dark:text-ink-soft mt-3 text-sm"
      >
        {{ planSummary.body.value }}
      </p>
      <p v-if="cohortShort" class="text-secondary-400 dark:text-ink-soft mt-2 text-sm">
        {{ cohortShort }}
      </p>
      <AllowanceMeter />

      <PlanPortalActions fine-print />
    </section>

    <!-- ── Claiming ───────────────────────────────────────────────────────── -->
    <section
      v-else-if="view === 'claiming'"
      data-testid="plan-claiming"
      class="dark:bg-surface-raised rounded-[var(--sq)] bg-white p-5 text-center shadow-[var(--card-shadow)]"
    >
      <template v-if="claimState === 'working'">
        <p class="text-secondary-500 dark:text-ink text-sm">{{ t('plan.claim.working') }}</p>
      </template>
      <template v-else>
        <p class="text-secondary-500 dark:text-ink text-sm font-semibold">
          {{ t('plan.claim.failed.title') }}
        </p>
        <p class="text-secondary-400 dark:text-ink-soft mt-2 text-sm">
          {{ t('plan.claim.failed.message') }}
        </p>
        <div class="mt-4 flex flex-wrap justify-center gap-2">
          <BaseButton data-testid="plan-claim-retry" @click="land">{{
            t('plan.claim.retry')
          }}</BaseButton>
          <BaseButton variant="ghost" data-testid="plan-claim-dismiss" @click="dismissClaim">{{
            t('plan.claim.dismiss')
          }}</BaseButton>
        </div>
      </template>
    </section>

    <!-- ── Not yet known / unverified: nothing to buy here ─────────────────── -->
    <template v-else-if="view === 'loading' || view === 'stale'" />

    <!-- ── Choosing ───────────────────────────────────────────────────────── -->
    <template v-else>
      <p
        v-if="cohortLine"
        data-testid="plan-cohort-line"
        class="text-secondary-500 dark:text-ink rounded-2xl bg-[var(--tint-silk-20)] px-4 py-2.5 text-sm dark:bg-[rgb(174_214_241/12%)]"
      >
        <span aria-hidden="true">🌱</span>
        {{ cohortLine.lead }}
        <strong class="dark:text-silk-lift font-semibold text-[#2c6a93]">{{
          cohortLine.bold
        }}</strong>
        {{ cohortLine.tail }}
      </p>

      <div role="radiogroup" :aria-label="t('plan.select.aria')" class="grid gap-4 md:grid-cols-2">
        <PlanChoiceCard
          plan="basic"
          :selected="plan === 'basic'"
          name-key="plan.name.basic"
          for-key="plan.basic.for"
          :price="basicPrice.price"
          :list="basicPrice.list"
          per-key="plan.per.year"
          :note-key="priceNoteKey"
          :bullets="BASIC_BULLETS"
          @choose="choose"
        />
        <PlanChoiceCard
          plan="full"
          :selected="plan === 'full'"
          name-key="plan.name.full"
          for-key="plan.full.for"
          :price="fullPrice.price"
          :list="fullPrice.list"
          :per-key="interval === 'month' ? 'plan.per.month' : 'plan.per.year'"
          :note-key="priceNoteKey"
          :bullets="FULL_BULLETS"
          :vars="{ count: fullPerDay }"
          @choose="choose"
        >
          <div
            role="group"
            :aria-label="t('plan.cycle.label')"
            class="dark:bg-surface-overlay mt-3 inline-flex rounded-xl bg-[var(--tint-slate-5)] p-0.5 text-xs font-semibold"
          >
            <button
              v-for="cycle in INTERVALS"
              :key="cycle"
              type="button"
              :aria-pressed="interval === cycle"
              :data-testid="`plan-cycle-${cycle}`"
              class="rounded-lg px-3 py-1.5 transition-colors"
              :class="
                interval === cycle
                  ? 'text-secondary-500 dark:text-ink dark:bg-surface-raised bg-white shadow-sm'
                  : 'text-secondary-400 dark:text-ink-soft'
              "
              @click.stop="chooseCycle(cycle)"
            >
              {{
                cycle === 'year'
                  ? t('plan.cycle.yearly')
                  : fillTemplate(t('plan.cycle.monthly'), { price: fullMonthly })
              }}
            </button>
          </div>
        </PlanChoiceCard>
      </div>

      <StripeCheckoutFrame
        v-if="familyId"
        :family-id="familyId"
        :plan="plan"
        :interval="interval"
        :currency="currency === 'SGD' ? 'sgd' : 'usd'"
        @complete="onCheckoutComplete"
      />
    </template>
  </div>
</template>
