/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID: string | undefined;
  readonly VITE_GOOGLE_API_KEY: string | undefined;
  readonly VITE_GOOGLE_PROJECT_NUMBER: string | undefined;
  readonly VITE_REGISTRY_API_URL: string | undefined;
  readonly VITE_REGISTRY_API_KEY: string | undefined;
  readonly VITE_OAUTH_PROXY_URL: string | undefined;
  /** "true" (and only "true") arms the invite gate; anything else leaves it off. */
  readonly VITE_INVITE_GATE: string | undefined;
  readonly VITE_INVITE_BEAN_HASHES: string | undefined;
  readonly VITE_INVITE_WEBHOOK_URL: string | undefined;
  // REVIEW-DEMO: store-review demo bypass. "true" arms it; the hash is a
  // comma-separated list of SHA-256 hex digests of valid codes; EXPIRES is an
  // ISO date parsed as UTC MIDNIGHT — i.e. the first instant the demo is DEAD,
  // so set it to the day AFTER the last day it should work. Armed only on the
  // two mobile release lanes. See src/utils/reviewDemo.ts.
  readonly VITE_REVIEW_DEMO: string | undefined;
  readonly VITE_REVIEW_DEMO_CODE_HASH: string | undefined;
  readonly VITE_REVIEW_DEMO_EXPIRES: string | undefined;
  readonly VITE_SLACK_WEBHOOK_URL: string | undefined;
  readonly VITE_FEEDBACK_WEBHOOK_URL: string | undefined;
  readonly VITE_MARKETING_URL: string | undefined;
  readonly VITE_PLAUSIBLE_DOMAIN: string | undefined;
  /** Open-Meteo "API Standard" key (#134, ADR-043). Set = the customer endpoints with
   *  `&apikey=`; unset or empty = the keyless free endpoints (non-commercial use only). Ships
   *  in the client bundle, so never log it or a URL that carries it. */
  readonly VITE_OPEN_METEO_API_KEY: string | undefined;
  /** Managed-tier AI extraction proxy endpoint (#133). Unset until the Phase-2 backend is deployed. */
  readonly VITE_AI_EXTRACT_URL: string | undefined;
  /** Soft API key sent to the AI extraction proxy (#133). Mirrors VITE_REGISTRY_API_KEY. */
  readonly VITE_AI_EXTRACT_API_KEY: string | undefined;
  readonly VITE_CONTENT_FETCH_URL?: string;
  readonly VITE_CONTENT_FETCH_API_KEY?: string;
  /** Live flight checks proxy endpoint (#143), `https://api.beanies.family/flight-status`. Unset means flights are "Not checked live". */
  readonly VITE_FLIGHT_STATUS_URL?: string;
  /** Soft API key sent to the flight-status proxy (#143). Ships in the bundle; mirrors VITE_CONTENT_FETCH_API_KEY. */
  readonly VITE_FLIGHT_STATUS_API_KEY?: string;
  /** Address suggestions proxy BASE url (#150), `https://api.beanies.family/place-search` (the client adds `/suggest` and `/resolve`). Unset means location fields stay plain text boxes. */
  readonly VITE_PLACE_SEARCH_URL?: string;
  /** Soft API key sent to the place-search proxy (#150). Ships in the bundle; mirrors VITE_FLIGHT_STATUS_API_KEY. */
  readonly VITE_PLACE_SEARCH_API_KEY?: string;
  /** Stripe publishable key (#95). Public by design; unset means the Plan page shows "checkout couldn't load". Web deploy only. */
  readonly VITE_STRIPE_PUBLISHABLE_KEY?: string;
  /** Base URL of the billing routes, resolved in src/config/features.ts (`billingBaseUrl`). Dev builds REQUIRE it (the deployed sandbox lane, https://api.beanies.family/sandbox, or the local harness http://localhost:8787); production builds default to VITE_REGISTRY_API_URL. */
  readonly VITE_BILLING_BASE_URL?: string;
  /** Substack free-subscribe endpoint for the sign-up newsletter opt-in. Cloud release builds only; unset in dev, tests and self-hosts (no checkbox, no request). */
  readonly VITE_NEWSLETTER_SUBSCRIBE_URL?: string;
  /** Build-time flag preview: comma-separated flag ids switched ON in this build (`flags.ts`).
   *  Only ids in `PREVIEWABLE_FLAGS` (`flagRegistry.ts`) are allowed; any other id fails the
   *  build in `vite.config.ts`. Set only by the iOS release workflow's `flag_preview` input,
   *  and only for `testflight` (a parity test pins that). Unset or empty means no preview. */
  readonly VITE_FLAG_PREVIEW?: string;
  /** Set automatically by Vite at build time (CI). Not user-configurable. */
  readonly VITE_BUILD_SHA: string | undefined;
  /** ISO build timestamp, set by Vite at build time. Not user-configurable. */
  readonly VITE_BUILD_TIME: string | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
