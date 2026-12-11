# billing Lambda (#95)

The one place beanies.family talks to Stripe. Zero-dependency Node on `nodejs20.x`; Terraform in `infrastructure/modules/billing/`. Design and rationale: ADR-038, `docs/plans/2026-09-30-pricing-entitlement-read-only.md`; launch order: `docs/runbooks/pricing-launch.md`.

| Route (POST)                | Auth              | Does                                                         |
| --------------------------- | ----------------- | ------------------------------------------------------------ |
| `/billing/checkout-session` | `x-api-key`       | Picks the Price by `lookup_key` + cohort, creates an Embedded Checkout session |
| `/billing/claim`            | `x-api-key`       | Verifies the completed session, syncs the family from Stripe (the session's subscription as the hint), mints the plan token ONCE and only when that subscription is the family's current one; `{}` otherwise (a replayed old checkout, or a second subscription still billing). Any second subscription of the family still billing beside the current one logs the alarmed `[billing] duplicate_subscription` line and posts the ids to #beanies-leavers, after the mint and only while the claim can still answer inside API Gateway's 30 s (`slack_post_skipped` / `slack_post_failed` `reason=claim_deadline` otherwise) |
| `/billing/portal-session`   | `x-api-key` + plan token in the body | Creates a Customer Portal session |
| `/billing/webhook`          | `Stripe-Signature` only | Syncs the family from Stripe (lists the customer's subscriptions, picks one) and writes its current state; `charge.refunded` / `charge.dispute.created` only post a #beanies-leavers line |
| `/billing/refresh`          | `x-api-key`       | Syncs this family from Stripe now (15 s throttle, never creates a row); `{ changed }`, `{ throttled: true }` or `{ changed: false, reason: 'no_row' }`, plus `tokenOk` when a `planToken` is sent; with a `planToken`, a failed sync still answers `{ changed: false, tokenOk, syncFailed: true }` (the token check needs no Stripe) |

A lost plan token has no route: ops runs `scripts/billing-cohort.mjs --issue-token <familyId> --apply`, which mints it exactly as the claim does (`ddb.mjs` `mintPlanToken`, the same three attributes) and prints a link for the paying owner; the app confirms it with `/billing/refresh` (`tokenOk`). Runbook: `docs/runbooks/pricing-launch.md`.

The same Lambda also runs the reconciler when invoked by EventBridge with `{ "task": "reconcile" }`: it syncs every row that has a Stripe customer, then the subscriptions created in the last 48 hours, and ends with the `[billing] reconcile_done` heartbeat.

Files: `index.mjs` (routing, handlers), `subscription.mjs` (the one subscription writer `writeSubscription`, ordered by `syncReadAt`), `reconcile.mjs` (`pickSubscription`, `syncFamilyFromStripe`, `reconcileAll`), `stripeApi.mjs` (REST client, pinned `STRIPE_API_VERSION`), `webhookSignature.mjs` (HMAC + `safeEqual`), `ddb.mjs` (`UpdateItem SET` discipline), `alarms.mjs` (prefixes pinned to the Terraform by test), `slack.mjs` (the subscription Slack lines and the refund/dispute notice: `formatSubscriptionMessage`, `formatChargeNotice`, `postToSlack`).

Slack routing is by kind (`index.mjs` `webhookFor`): `created` posts to #beanies-joiners (`SLACK_JOINERS_WEBHOOK_URL`); `cancel_scheduled`, `ended` and `duplicate_subscription` post to #beanies-leavers (`SLACK_LEAVERS_WEBHOOK_URL`). `cancel_scheduled` is decided from the event's `data.previous_attributes` (the update that scheduled the cancel), not from the row, which refresh and the reconciler also write. An unset URL skips that kind's line (`slack_post_skipped reason=no_url`) and never falls back to the other channel; `slack_posted` / `slack_post_failed` / `slack_post_skipped` carry `channel: 'joiners' | 'leavers'`. `slackEscape`, `familyIdentity`, `postToSlack`, `PLAN_LABELS` and `SLACK_TIMEOUT_MS` have a verbatim twin in `../registry/slack.mjs`, pinned by `../registry/slackTwinDrift.test.mjs`; change both together.

```bash
npm run test:lambda      # node:test, mocked fetch + DynamoDB
```

## Sandbox testing: the deployed sandbox lane (default)

Prod holds the LIVE key pair and refuses localhost origins (`dev_origin`). Sandbox testing goes to
a second instance of this Lambda, `module.billing_sandbox` (added 2026-10-20):

- routes `POST /sandbox/billing/{checkout-session,claim,portal-session,webhook,refresh}` on the same API
  (`ROUTE_PREFIX=/sandbox`; `routePathOf` strips it, so routing is identical);
- the SANDBOX key pair only, with `STRIPE_MODE=sandbox`. Terraform's precondition refuses a live key
  for it, and the handler's `mode_mismatch` guard refuses every request if one slips through;
- localhost origins only (`sandbox_origin` refuses any other, `app.beanies.family` included);
- localhost-created families only (`live_family` refuses a family that exists in the PROD
  registry, so a real pod opened on `npm run dev` can never pick up a sandbox plan token);
- its own billing table, `beanies-family-billing-sandbox`. The registry reads it for dev-origin
  GETs, so a sandbox purchase shows as `active` on dev;
- the Stripe sandbox webhook endpoint points at `/sandbox/billing/webhook`;
- its metrics go to `beanies-family/billing-sandbox` and it has no alarms, so sandbox noise never
  pages.

`npm run dev` needs `VITE_BILLING_BASE_URL=https://api.beanies.family/sandbox` and a `pk_test_`
publishable key in `.env`; a dev build refuses checkout otherwise (`src/config/features.ts`).
Removal path: the plan, `~/projects/beanies-ops/docs/plans/2026-10-20-sandbox-billing-lane-and-test-isolation.md`.

## Iterating on the handler before a deploy (the local harness)

```bash
source ~/.beanies-tf.env                                   # the SANDBOX pair by name + AWS profile
npm run billing:local                                      # http://localhost:8787, the lane's sandbox table
stripe listen --forward-to localhost:8787/billing/webhook  # optional; prints a whsec_ to export as STRIPE_WEBHOOK_SECRET
VITE_BILLING_BASE_URL=http://localhost:8787 npm run dev    # the Plan page now talks to the harness
```

`local.mjs` wraps `handler` in a synthetic HTTP API v2 event and runs it with the lane's guards
(`STRIPE_MODE=sandbox`: `mode_mismatch`, `sandbox_origin`, `live_family`). It reads the sandbox
billing table (default `beanies-family-billing-sandbox`; it refuses a `-prod` table), looks
localhost families up in the DEV registry, and reads the PROD registry only for the `live_family`
existence check, all with your AWS profile. It reads the sandbox pair by name and refuses a live
key outright. It is never packaged (the archive excludes it). Without `stripe listen`, sandbox
webhooks still reach the deployed lane, which writes the same table.
`stripe trigger customer.subscription.updated --add subscription:metadata.familyId=<uuid>`
exercises the webhook path.
