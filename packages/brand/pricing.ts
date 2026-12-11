/**
 * The one place a price lives.
 *
 * Also imported directly by Node (the beanies-metrics skill's ROI maths, via Node 24 type
 * stripping), so this file must stay erasable TypeScript only: no enums, namespaces, parameter
 * properties or other syntax that needs transpiling, and no import Node cannot resolve.
 *
 * The rendered plans table, the client-side currency switcher, the early-family
 * discount lines and the FAQPage JSON-LD all read from here, so a price change
 * is one edit and cannot drift between the number a person sees and the number
 * a crawler indexes. Adding a currency is one entry in `PRICES`; the page renders
 * a switcher button per entry and nothing else knows the list.
 *
 * SHARED (#95): moved here from `web/src/lib/pricing.ts` (now a re-export shim) so
 * the app's Settings plan card and the marketing site cannot quote different
 * numbers. `TRIAL_DAYS` is also asserted equal to the registry Lambda's copy in
 * `src/services/ai/__tests__/lambdaContractParity.test.ts`.
 *
 * Positioning (research, 2026-09-10): family-organiser annual mean $70.62
 * (n=7, ex-Maple); $84.99 is +20.3%, the top of the agreed 15-20% premium band.
 *
 * MODEL (revised 2026-09-11): there is no free tier. A 90-day trial of the whole
 * app (AI capped at one magic bean a day) lands on read-only until a plan is chosen. Two
 * plans: `basic` is YEARLY ONLY, because $2.99/mo loses money to the 15% store
 * cut plus twelve transaction fees; `full` raises it to a daily allowance served live (`planLimits.ts`). Free
 * forever still exists, but as self-hosting, not as a tier.
 *
 * NOT a paid perk: photo storage. `PhotoAttachment` holds a `driveFileId`, so
 * photo bytes live in the family's OWN Drive and the .beanpod carries only
 * metadata. We neither pay for that storage nor control the quota, so "more
 * room for photos" was a promise the architecture contradicts. Removed
 * 2026-09-12.
 */
export type CurrencyCode = 'USD' | 'SGD';

export interface PriceTable {
  /** Button label on the switcher. */
  label: string;
  /** beanies basic. Sold by the year only - see the MODEL note above. */
  basicYearly: string;
  /** basicYearly / 12, for the "works out to" line. */
  basicPerMonth: string;
  /** The magic beans plan (`full` in code and Stripe lookup keys). */
  fullYearly: string;
  fullMonthly: string;
  /** fullYearly / 12, ROUNDED - it is only ever rendered behind a "~". The
   *  basic equivalent is exact because 30/12 is exactly 2.50. */
  fullPerMonth: string;
  /** The 50%-off-for-life figures for families who joined before v1. */
  halfBasicYearly: string;
  halfFullYearly: string;
  halfFullMonthly: string;
  /** The founding price for the first ten families (Stripe cohort `first_ten`): its own
   *  Prices, not a discount, on both plans. Retired from the public page; the app still
   *  shows it to a family greg marked with `scripts/billing-cohort.mjs --first-ten`. */
  firstTenMonthly: string;
  firstTenYearly: string;
  /** Yearly saving against 12x monthly on the full plan, already rounded. */
  savePct: number;
}

export const PRICES: Record<CurrencyCode, PriceTable> = {
  USD: {
    label: 'USD $',
    basicYearly: '$30',
    basicPerMonth: '$2.50',
    fullYearly: '$84.99',
    fullMonthly: '$9.99',
    fullPerMonth: '$7',
    halfBasicYearly: '$15',
    halfFullYearly: '$42.49',
    halfFullMonthly: '$4.99',
    firstTenMonthly: '$1',
    firstTenYearly: '$12',
    savePct: 29,
  },
  SGD: {
    label: 'SGD S$',
    basicYearly: 'S$39',
    basicPerMonth: 'S$3.25',
    fullYearly: 'S$110',
    fullMonthly: 'S$13',
    fullPerMonth: 'S$9',
    halfBasicYearly: 'S$19.50',
    halfFullYearly: 'S$55',
    halfFullMonthly: 'S$6.50',
    firstTenMonthly: 'S$1.35',
    firstTenYearly: 'S$16.20',
    savePct: 29,
  },
};

export const DEFAULT_CURRENCY: CurrencyCode = 'USD';

/** The two plans and the two billing intervals the billing Lambda accepts (#95). */
export type PlanId = 'basic' | 'full';
export type PlanInterval = 'month' | 'year';
export type PlanCohort = 'pre_v1' | 'first_ten';

/**
 * The price a family actually pays, from ONE table: list, half price (pre_v1) or the founding
 * price (first_ten). Returns the list price beside it so a page can strike it through. `basic`
 * is yearly only (the MODEL note above), so `basic` + `month` is never asked for.
 */
export function familyPrice(
  table: PriceTable,
  plan: PlanId,
  interval: PlanInterval,
  cohort: PlanCohort | null
): { price: string; list: string } {
  const list =
    plan === 'basic'
      ? table.basicYearly
      : interval === 'month'
        ? table.fullMonthly
        : table.fullYearly;
  if (cohort === 'first_ten') {
    return { price: interval === 'month' ? table.firstTenMonthly : table.firstTenYearly, list };
  }
  if (cohort === 'pre_v1') {
    const price =
      plan === 'basic'
        ? table.halfBasicYearly
        : interval === 'month'
          ? table.halfFullMonthly
          : table.halfFullYearly;
    return { price, list };
  }
  return { price: list, list };
}

/** Structured data wants a bare number, not a display string. Derived from
 *  PRICES rather than retyped, so the JSON-LD cannot drift from the page. */
export const numericPrice = (price: string): string => price.replace(/[^0-9.]/g, '');

/**
 * The v1 launch offer on /pricing: a Stripe promotion code a family types at checkout, for the
 * first `families` who redeem it: `pctOff` off the first year on any plan, monthly or yearly
 * (live coupon `V1_LAUNCH_20_12MO`: `percent_off`, `repeating` 12 months, no `applies_to`). The
 * billing Lambda shows the code field on every list-price checkout, and Stripe cannot vary a
 * coupon by interval, so a whole-year percentage is what keeps monthly and yearly fair. The page
 * states these figures, so they live here and not in the markup; the live coupon and promotion
 * code must match them.
 */
export const V1_COUPON = { code: 'beaniev1', pctOff: 20, families: 100 } as const;

/** Length of the everything-included trial that starts at v1. */
export const TRIAL_DAYS = 90;

/** Magic beans allowances. The trial gets a taste; basic keeps one a month so
 *  the feature is discoverable rather than invisible. The Full plan's daily number is
 *  deliberately absent: it is a Terraform value served live (`planLimits.ts`, #120). */
export const MAGIC_BEANS = { trialPerDay: 1, basicPerMonth: 1 } as const;

/**
 * The longest statement one bean reads, per tier (pages in the document). One bean reads one
 * document on every plan; a trial statement over the cap is refused up front, a paid one over
 * 12 pages is truncated as before. Mirrored by the ai-extract Lambda (`documentPass.mjs`).
 */
export const STATEMENT_PAGES = { trial: 5, basic: 12, full: 12 } as const;

/** Competitor pricing cited on the page. Dated on purpose: a dated figure ages
 *  into a historical fact, an undated one ages into a false claim. */
export const COZI = { adFreeYearly: '$39', aiYearly: '$79', checked: 'sep 2026' } as const;

/**
 * The Full plan's daily allowance is a live Terraform value (`planLimits.ts`), so FAQ copy never
 * states it. An answer carries this token instead: the visible FAQ renders it as a live
 * `data-bean-limit` span ("25 a day"), and the FAQPage JSON-LD, which runs no script, gets the
 * wordless fallback. A hard-coded "ten a day" sat here after the limit moved to 25 (2026-10-08).
 */
export const FULL_BEANS_TOKEN = '{fullBeansPerDay}';
export const FULL_BEANS_FALLBACK = 'plenty every day';
export const FULL_BEANS_LIVE_TEMPLATE = '{count} a day';

/** An answer split around the token, for the visible FAQ. `after` is null when there is none. */
export function splitFaqAnswer(a: string): { before: string; after: string | null } {
  const i = a.indexOf(FULL_BEANS_TOKEN);
  return i === -1
    ? { before: a, after: null }
    : { before: a.slice(0, i), after: a.slice(i + FULL_BEANS_TOKEN.length) };
}

/** An answer as plain text, for structured data. */
export const faqAnswerText = (a: string): string =>
  a.replaceAll(FULL_BEANS_TOKEN, FULL_BEANS_FALLBACK);

export interface PricingFaq {
  id: string;
  q: string;
  /** Plain text. Rendered as one paragraph and reused verbatim in the JSON-LD. */
  a: string;
}

/**
 * Written in greg's voice and reviewed by him. Plain strings on purpose: the
 * same text feeds the visible accordion and the FAQPage schema, and HTML in
 * here would have to be stripped for one of them.
 */
export const PRICING_FAQS: PricingFaq[] = [
  {
    id: 'trial-is-everything',
    q: 'do i really get everything in the app for 90 days?',
    a: "you do - all the features across the entire app for your whole family. the only cap is magic beans (beanies ai), where you'll get one read per day.",
  },
  {
    id: 'after-90-days',
    q: 'what happens when the 90 days are up?',
    a: "beanies becomes read-only. everything's still there and still yours, you just can't add to it until you pick a plan. export works any time, paid or not. and if beanies isn't for you, take your data and go. no hard feelings.",
  },
  {
    id: 'subscribe-early',
    q: 'if i subscribe before my trial period is done, what happens to the trial period?',
    a: "start a plan now and billing begins today, and your plan's magic beans replace the trial's one a day: the magic beans plan gives you more every day, and beanies basic gives you one a month. wait, and nothing is charged unless you start a plan. when the trial ends, beanies becomes read-only until you pick one.",
  },
  {
    id: 'one-magic-bean',
    q: 'what counts as one magic bean?',
    a: `one magic bean (which is one ai read) is one document, invitation, itinerary, recipe, etc. a bank statement is one bean too, however many pages it has: up to ${STATEMENT_PAGES.trial} pages on the trial and up to ${STATEMENT_PAGES.full} on a paid plan, and beanies tells you before it reads if one is too long. finding duplicates in a shopping list is free and never uses a bean. with the trial you get one per day, the magic beans plan gives you {fullBeansPerDay}, and with beanies basic you get one each month. bring your own key and there's no limit from me at all.`,
  },
  {
    id: 'compare-to-cozi',
    q: 'how does this compare to cozi?',
    a: `as of this writing (in ${COZI.checked}), cozi's ad-free plan is ${COZI.adFreeYearly} a year and beanies basic is ${PRICES.USD.basicYearly}. their ai plan is ${COZI.aiYearly} and the magic beans plan is ${PRICES.USD.fullYearly}. we're about five dollars more, which is roughly due to beanies providing privacy rather than advertising. cozi has a free tier which runs on ads, while we have a ${TRIAL_DAYS} day trial period (and we'll never have ads).`,
  },
  {
    id: 'when-is-v1',
    q: 'when is v1 coming?',
    a: 'v1 is here, you lucky devil! after months on end of early mornings and late nights spent troubleshooting, fixing bugs, implementing user feedback, and writing silly songs (more on this later), beanies.family v1 is officially available for everyone!',
  },
  {
    id: 'data-if-i-leave',
    q: 'what happens to my data if i stop paying, or leave?',
    a: "nothing happens to it. it's your own encrypted file, not on my server, so there's nothing for me to lock or delete. stop paying and beanies goes read-only. export everything whenever you like, or take the file and go.",
  },
  {
    id: 'self-host',
    q: 'can i just run it myself for free?',
    a: "yes. it's open source, and self-hosting is free, forever, no strings. you'll need somewhere to run it and a bit of patience, but you'll never see a bill from me.",
  },
  {
    id: 'other-currencies',
    q: 'will there be other currencies?',
    a: "yes. usd and sgd first, because that's where most beanies live right now. others as families ask for them. the price is the price wherever you are - nobody pays more for being somewhere else.",
  },
];
