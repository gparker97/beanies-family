/**
 * Shared diagnostic-context core — the single source of truth for the privacy
 * allowlist, context redaction, message normalization, identity/environment
 * enrichment, and stack extraction.
 *
 * Used by the telemetry firehose (`src/services/telemetry/*`, which ships to
 * AWS), and through it by `src/utils/errorReporter.ts` (the typed severity gate
 * in front of the firehose; paging is the telemetry Lambda's decision).
 *
 * Dependency direction is one-way: errorReporter and telemetry import FROM
 * here; this module imports nothing from either, so there is no import cycle.
 * (The `APP_VERSION` constant it reads imports nothing, so no cycle there either.)
 *
 * Privacy contract:
 *   - Strict allowlist for context fields (NOT a blocklist). No email ever
 *     leaves the client. The family name is the only PII allowed, and only on
 *     critical reports (`enrichAndRedact(..., { includeFamilyName: true })`, set
 *     by `reportError` so the Lambda's Slack page can name the family). Every
 *     other event correlates by `family_id` (a random UUID, non-PII) instead.
 *   - Stack traces ship as-is (Error.stack contains function@file:line, no
 *     local variable values).
 *
 * IMPORTANT — server mirror: the telemetry Lambda
 * (`infrastructure/lambda/telemetry/index.mjs`) keeps a COPY of
 * `ALLOWED_CONTEXT_KEYS` and re-enforces it as defense-in-depth. A pinned
 * unit test in the Lambda fails if the two lists drift. When you add a key
 * here, mirror it there.
 */

import { APP_VERSION } from '@/constants/appVersion';
import { getDeviceInfo, tail } from '@/utils/diagnostics';
import { useFamilyContextStore } from '@/stores/familyContextStore';
import { useSyncStore } from '@/stores/syncStore';
// The state holder only (it imports nothing but `storedJson`). The orchestrator that logs,
// `services/telemetry/onboardingAttempt.ts`, must never be imported here: see the
// dependency-direction note above.
import { currentCreateAttempt } from '@/utils/createAttemptState';

// ─── Privacy: context allowlist ──────────────────────────────────────────────

/**
 * The ONLY field names allowed in a redacted context payload. Anything else is
 * dropped + console.warn before send. Enforced as a unit-test contract, so
 * adding a new context field requires explicit opt-in here AND the test
 * continues to pass.
 *
 * The family name is the only PII allowed, and it ships only on critical
 * reports (gated by `includeFamilyName` in `enrichAndRedact`, which only
 * `reportError` sets, for `severity: 'critical'`). No email key exists here:
 * the client never reads or sends one. Everything else correlates by
 * `family_id` (a random UUID).
 * Add new fields only after confirming they cannot carry user-typed content
 * (transaction descriptions, activity titles, member names, etc.).
 *
 * MIRROR: `infrastructure/lambda/telemetry/index.mjs` has a copy of this set,
 * pinned by a Lambda test. Update both together.
 *
 * APP-STORE DECLARATION: the fields transmitted here are declared to Apple &
 * Google. If you add/remove a field (or change which path it ships on), update
 * the data-collection table in `docs/runbooks/native-store-submission.md` and
 * its consumers (ios/App/App/PrivacyInfo.xcprivacy, the store Data-Safety/App-
 * Privacy answers, and web/src/pages/privacy.astro) so they can't drift.
 */
export const ALLOWED_CONTEXT_KEYS = new Set<string>([
  'family_id',
  'family_name',
  'route_path',
  'route_name',
  'from_path',
  'action',
  'error_code',
  // An activity record's random id (2026-09-27): which activity a calendar
  // diagnostic is about (an odd all-day record, an activity store failure). A
  // per-record UUID in the already-declared "Other Diagnostic Data" category:
  // never a title, a member or a date. Several `activityStore` reports passed it
  // before it was listed, and it was silently stripped.
  'activity_id',
  // Beanie wall sizing (#96, surface 'beanie-wall'). Four coarse integers, no
  // identifier value beyond what a user-agent string already exposes, and no
  // user-typed content can reach them. They exist because `wall_room_gate_closed`
  // could previously say only THAT the wall was refused, never which floor
  // rejected the device or by how much — which is why an 8" tablet being turned
  // away needed a research pass instead of a CloudWatch filter.
  // DECLARED to Apple & Google as collected Diagnostics; see the runbook.
  'viewport_w',
  'viewport_h',
  'screen_w',
  'screen_h',
  // Meal Planner (#27, surface 'meal-planner'). All PII-free fixed enums/bools —
  // no recipe names, notes, guest names, or member names ever ship: `kind`
  // (recipe|eat_out|leftovers|skip|other), `slot` (breakfast|lunch|dinner|snack),
  // `quick_add` (bool), `share_scope` (day|week), `overwrote` (bool). Same
  // Diagnostics category already declared to the stores. Also reused by
  // 'card-art' / 'nav-glyph' (ImageGlyph): the file name of an app-bundled
  // /brand/ illustration that failed to load, never anything else (see the
  // runbook's "brand art fallback" declaration).
  'kind',
  'slot',
  'quick_add',
  'share_scope',
  'overwrote',
  // Recipe capture (#72, surfaces 'recipe-extract' / 'recipe-fetch'). Three keys only —
  // `action`, `kind` and `error_code` above are REUSED rather than duplicated per feature.
  // All PII-free: `extraction_path` is a fixed enum naming which rung of the capture ladder
  // produced the recipe (document|jsonld|page_text|youtube_link_followed|youtube_description),
  // and the two counts are small integers. NEVER log the URL, the page text, the description,
  // the dish name or any recipe content. Same Diagnostics category already declared.
  'extraction_path',
  'inferred_count',
  'ingredient_count',
  // Plan export (#67, surface 'plan-export', reused by #66). Both PII-free fixed
  // enums — no plan content ever ships: `format` (image|pdf), `stage`
  // (render|rasterize|pdf|deliver). Same Diagnostics category already declared.
  // Reused by the magic-beans FAB composer (#119), still fixed enums: `format`
  // (phone|desktop) on 'magic-beans-capture' `capture opened`; `stage` (composer on
  // that event, commit on the door's consent decline, applied|unsupported on
  // 'quick-add-composer' keyboard avoidance).
  'format',
  'stage',
  'http_status',
  'provider_type',
  'file_id_tail',
  'invite_token_tail',
  'build_sha',
  'browser',
  'os',
  'online',
  'connection_type',
  'save_failure_level',
  // Sidebar save-status indicator transitions (surface: 'save-status', added
  // 2026-08-06). `save_status` is a fixed enum (saving|critical|degraded|saved|
  // hidden); `consecutive_failures` is a small integer count. No user content.
  'save_status',
  'consecutive_failures',
  'drive_file_not_found',
  'context_build_error',
  'vue_info',
  'component',
  // The report's real severity ('warning' | 'error' | 'critical'), injected by
  // `reportError` so the firehose stays filterable and the telemetry Lambda can
  // gate its Slack page on `severity === 'critical'`. `LogLevel` has no
  // 'critical', so it cannot ride on `level`.
  //
  // This was NOT allowlisted until 2026-07-10 — the key was stripped (with a
  // console warn) from every report ever sent, silently defeating the stated
  // intent. Fixed-enum, developer-authored, no user-typed content.
  'severity',
  // Silent-refresh diagnostic capture (added 2026-05-14 for the
  // cold-start-reconnect-escalation surface — see `googleAuth.performSilentRefresh`).
  // These ship as JSON-serialized arrays/primitives, no user-typed content:
  // attempt timings, error names/messages from the OAuth proxy, network classifications.
  'silent_refresh_attempts',
  'silent_refresh_had_refresh_token',
  'silent_refresh_consecutive_failures',
  'page_hidden_for_ms',
  'visibility_state',
  // Refresh-token age at the moment of permanent (invalid_grant) failure.
  // Added 2026-05-20 to detect revocation patterns (Google revoking after N
  // days of disuse, password change, etc.). Number-of-ms or null when the
  // token's `issuedAt` is unknown (legacy bare-string IDB / localStorage).
  'refresh_token_age_ms',
  // Password-rotation surfaces (changePassword / resetMemberPassword /
  // signin-heal) — tail of the affected member's UUID lets us correlate
  // a failure in telemetry to a specific entry in the corrupted envelope
  // without leaking the full id. Family scoping comes from `family_id`.
  'member_id_tail',
  // Web Storage availability (added 2026-06-20 for the iPhone onboarding
  // blocker). A flat `ls=<bool>,ss=<bool>` scalar from the diagnostics probe —
  // distinguishes "storage throws/blocked" from "storage wiped". No user content.
  'web_storage',
  // Init breadcrumb trail on init-failure surfaces (app.initFailed /
  // app.chunkRecoveryFailed / app.postInitNoData). Email-redacted and
  // tail-trimmed by `breadcrumbsForReport` before it reaches here, so it
  // honours the firehose's PII-free contract. Developer-authored step labels.
  'breadcrumbs',
  // Load-path performance timing (surface `load-perf`, see utils/perfTiming.ts).
  // All PII-free by construction: an op label, a duration, and size/count
  // proxies — no user-typed content. Added 2026-07-05 for the sync-freeze
  // investigation to capture real-world main-thread stall durations.
  'perf_op',
  'perf_duration_ms',
  'perf_doc_bytes',
  'perf_doc_ops',
  'perf_doc_changes',
  'perf_entity_count',
  // Local-durability cache-persist failure (surface `cache-persist`, see
  // services/sync/syncService.ts). PII-free: which cache operation failed
  // (base/increment/open) +
  // the IDB error class name, or a fixed sentinel where the failure has no `Error`
  // (`open` + `DeleteBlocked`: the cache DB could not be opened, so nothing will
  // persist this session). Added 2026-07-13 (#50). MIRROR in the Lambda allowlist
  // + its pinned test.
  'cache_persist_kind',
  'cache_persist_error',
  // Doc-worker death-recovery diagnostics (surface `doc-worker-recovery`, see
  // services/automerge/worker/docClient.ts). PII-free: the timed-out method name,
  // the recovery attempt count, and whether sibling calls were drained. Added
  // 2026-07-13 (A9 data-integrity review-fix) — these were previously sent as
  // `method`/`attempt`/`lostSiblings`, which are NOT allowlisted and so were
  // silently stripped from every recovery event. MIRROR in the Lambda allowlist
  // + its pinned test.
  'recovery_method',
  'recovery_attempt',
  'lost_siblings',
  // Native biometric passkey PRF diagnostics (surface `passkey-prf` + the
  // `passkey-register`/`passkey-assertion` warnings, see services/auth/passkeyService.ts).
  // PII-free by construction: booleans + a small enum + a bounded `Name: message`
  // error descriptor (no user-typed content; redactContext caps it at MAX_STRING_LEN).
  // Added 2026-07-14 (#52). `detail` supersedes the previously-passed-but-stripped
  // raw error string; platform ships in the existing `os` key. MIRROR every key here
  // in the Lambda allowlist + its pinned test.
  'prf_enabled',
  'has_prf_output',
  'credential_source',
  'unwrap_ok',
  // Also carries `origin=<entry point>;tried=<rung list>` on the `qr-decode` surface
  // (2026-09), where `kind` names the WINNING rung and is absent when none read the code.
  // Entry points and rungs are both closed enums; no photo, no payload, no dimensions.
  'detail',
  // Share target (surface `share-target-ingest`, #64). `file_count` is how many documents
  // another app handed over (a small integer) and `cold_start` is whether the share LAUNCHED
  // the app. Both are PII-free by construction — no filename, no MIME string, no content ever
  // rides this surface. Added 2026-08-26. MIRROR in the Lambda allowlist + test.
  'file_count',
  'cold_start',
  // Native hardware-Keystore biometric (surface `native-biometric`, see
  // services/auth/nativeBiometric.ts). `key_backing` is a bounded enum
  // (strongbox|tee|keychain|secureEnclave) reporting which OS key backing was used —
  // PII-free. Outcome rides the existing `action` key; the rest reuse os/error_code/
  // detail. Added 2026-07-14 (#52 Keystore pivot). MIRROR in the Lambda allowlist + test.
  'key_backing',
  // Silent data-connection config-heal (surfaces `sync-init-restore`,
  // `sync-init-config-heal`, `sync-config-reconnect`, `sync-config-total-failure`,
  // see stores/syncStore.ts + services/sync/syncService.ts). PII-free booleans:
  // whether a provider config was found at boot, whether a session existed, whether
  // the registry entry carried a fileId, and whether the token was valid at total
  // failure. Heal source/outcome ride the existing `action` key; transient cause
  // rides `error_code`; provider type rides `provider_type`. Added 2026-07-15
  // (native data-connection resilience). MIRROR every key here in the Lambda
  // allowlist + its pinned test.
  'had_config',
  'has_session',
  'registry_had_file_id',
  'token_valid',
  // OS local-notification diagnostics (#55, surface `local-notifications`). All
  // PII-free counters/enums/bools: how many reminders were scheduled, whether the
  // MAX_SCHEDULED cap clipped the list, the to-do default lead, the permission
  // outcome, which reschedule stage failed, and the delivered reminder's kind.
  // MIRROR every key here in the Lambda allowlist + its pinned test, AND in the
  // store data-collection declarations (docs/runbooks/native-store-submission.md,
  // PrivacyInfo.xcprivacy, Play Data Safety, web/src/pages/privacy.astro).
  'notif_count',
  'notif_truncated',
  'notif_lead_default',
  'notif_permission',
  'notif_error_stage',
  'notif_kind',
  // Added by the #55 remediation. `notif_exact_alarm` is the one that makes the
  // silent inexact-alarm downgrade visible — without it a late reminder is
  // undiagnosable, because the schedule itself looks perfectly healthy.
  'notif_exact_alarm',
  'notif_tz_changed',
  'notif_skipped',
  'notif_lateness_bucket',
  'notif_activity_lead',
  'notif_gated',
  'notif_backfilled',
  'notif_tap_outcome', // notification tap → navigated | deferred | ignored-no-target | no_segment (#143 flight push whose flight is gone)
  // Helpful Hints (#40) — reconcile outcome counters + type/op enums. All are
  // non-PII (counts + a closed hint-type enum); no names, member ids, or event
  // content. Family scoping comes from `family_id`.
  'hint_generated',
  'hint_expired',
  'hint_pruned_stale',
  'hint_total',
  'hint_skipped_records',
  'hint_master_on',
  'hint_flag_on',
  'hint_type',
  'hint_op',
  'hint_reason', // why a candidate was not generated (no-dob | out-of-window | ...)
  'hint_count', // count carried by the per-reason "trigger skipped" debug event
  // Account-details adoption/diagnostic counters (surface `account-details`).
  // All PII-FREE by construction: an account-type enum plus booleans + counts
  // summarizing WHICH detail categories were populated — NEVER the field values
  // (account numbers, card digits, wallet addresses, URLs, phones, notes are
  // sensitive financial data and must never enter the firehose). MIRROR every
  // key here in the Lambda allowlist + its pinned test, AND in the store
  // data-collection declarations (docs/runbooks/native-store-submission.md,
  // PrivacyInfo.xcprivacy, Play Data Safety, web/src/pages/privacy.astro).
  'account_type',
  'has_account_number',
  'has_online_banking',
  'has_card_details',
  'wallet_count',
  'detail_field_count',
  // Google token lifecycle (surface `google-token-lifecycle`, token-churn fix
  // #62, 2026-08-13). All PII-FREE closed enums — NEVER a token value: which
  // grant (drive|calendar), the op (mint|revoke), the outcome (ok|queued|failed),
  // a short reason enum, and what drove it (reconnect|recovery|signout|disconnect|
  // enqueue|queue-drain). Lets us measure token-pressure + revoke success-rate
  // fleet-wide. MIRROR every key here in the Lambda allowlist + its pinned test,
  // AND in the store data-collection declarations (docs/runbooks/
  // native-store-submission.md, PrivacyInfo.xcprivacy, Play Data Safety,
  // web/src/pages/privacy.astro).
  'token_grant',
  'token_op',
  'token_outcome',
  'token_reason',
  'token_trigger',
  // Recurring-series occurrence handling (surfaces `activity-override`,
  // `activity-scope-edit`, `activity-series-delete`, `activity-fee-sync`,
  // `recurring-item-scope`, `calendar-sync`; occurrence-edit data-loss fix,
  // 2026-08-15). All PII-FREE: two `YYYY-MM-DD` occurrence dates (never a
  // title, member name, or amount), closed enums, counts, and a joined list of
  // model FIELD NAMES that were stripped. Lets one CloudWatch filter prove the
  // fix holds — `recur_occurrence_ymd !== recur_resolved_ymd` with
  // `recur_rescheduled:false` is the exact signature of the bug class. MIRROR
  // every key here in the Lambda allowlist + its pinned test, AND in the store
  // data-collection declarations (docs/runbooks/native-store-submission.md,
  // PrivacyInfo.xcprivacy, Play Data Safety, web/src/pages/privacy.astro).
  'recur_occurrence_ymd',
  'recur_resolved_ymd',
  'recur_rescheduled',
  'recur_scope',
  'recur_stripped_fields',
  'recur_outcome',
  'recur_children_removed',
  'recur_children_expected',
  // Unified recurrence engine (#70, surface 'recurrence'). All PII-free fixed
  // enums/ints — no descriptions, titles, or dates ever ship: `recur_surface`
  // (transaction|activity|list), `recur_unit` (day|week|month|year),
  // `recur_interval` (small int), `recur_end` (never|onDate|afterCount — the
  // DISCRIMINANT only, never the end date), `recur_reason` (a fixed adapter-
  // fallback label). Same Diagnostics category already declared to the stores.
  'recur_surface',
  'recur_unit',
  'recur_interval',
  'recur_end',
  'recur_reason',
  // Bean identity (#? 2026-09-02, surfaces 'member-colour' / 'activity-celebration' /
  // 'activity-owner-resolve'). ONE new key: a GENERIC `count`. The file already carries
  // several feature-scoped counters (`hint_count`, `file_count`, `inferred_count`…), but
  // no bare `count`, so every event on these three surfaces would have been stripped
  // server-side without this line. `action`, `kind` and `error_code` above are REUSED per
  // the convention noted there. All values are small integers or fixed enums — never an
  // activity title, a member name, or a matched keyword.
  //
  // MIRRORED in infrastructure/lambda/telemetry/index.mjs (pinned by a Lambda test) and
  // declared in docs/runbooks/native-store-submission.md — a key in one and not the others
  // is dropped after leaving the device, silently.
  'count',
  // Plans and read-only (#95, surfaces 'entitlement' / 'read-only-gate' / 'billing-ui').
  // All closed enums or a boolean, never an id, a price or a token: `entitlement_state`
  // (beta|trial|active|read_only), `plan` (basic|full, or null), `dry_run` (true when the
  // client would NOT act on a read-only answer). Outcomes ride `action`, sources `kind`,
  // the stale flag and refusal classes `detail`. MIRRORED in the telemetry Lambda + its
  // pinned test. Declared in Phase 2: the data-collection table in
  // docs/runbooks/native-store-submission.md and web/src/pages/privacy.astro are updated;
  // PrivacyInfo.xcprivacy declares categories only (Other Diagnostic Data already covers
  // these) and needs nothing; the store Data-Safety / App-Privacy answers are re-checked
  // against the runbook table at the next store submission, as the runbook directs.
  'entitlement_state',
  'plan',
  'dry_run',
  // Pod-creation funnel (#128): the random UUID of the open create attempt, minted on the
  // Create tap (`createAttemptState.ts`) and stamped on every event by `enrichAndRedact` while
  // the attempt is open, so one query grouped by it returns each attempt's steps. Not linkable
  // to a person; ends at setup completion, Start over or another sign-in, expires after 24 h.
  // MIRRORED in the telemetry Lambda + its pinned test; declared as "Diagnostics: a random
  // identifier for one set-up attempt".
  'create_attempt_id',
  // Weather (#134, surface 'weather'). ONE new key: `weather_age_min`, the age in whole
  // minutes of the reading on screen (or of the previous one, on a successful fetch), capped
  // at 10080 (a week), or -1 when there is none. A bounded integer, never a place name, a
  // coordinate, the request URL or the provider key. Outcomes ride `action`, triggers `kind`,
  // stages `stage`, failures `error_code` + `http_status`, the backoff `detail`, all reused.
  // MIRRORED in infrastructure/lambda/telemetry/index.mjs (pinned by a Lambda test) and
  // declared in docs/runbooks/native-store-submission.md + web/src/pages/privacy.astro.
  'weather_age_min',
  // Live flight checks (#143, surface 'travel-verify'). THREE closed-vocabulary keys:
  // `flight_state`, a verification state (verified / changed / conflict / cancelled /
  // unavailable / not-live); `flight_match`, how the provider's leg was chosen
  // (deterministic / none); `flight_fields`, the comma-joined MODEL FIELD NAMES an airline
  // change rewrote (e.g. "departureTime,terminal"). Never a flight number, a date, a time, an
  // airport, a route or a booking reference. Everything else reuses `action`, `kind`, `count`,
  // `error_code`, `http_status`, `consecutive_failures`, `perf_duration_ms`, `save_status`,
  // `detail` and `notif_skipped`. MIRRORED in infrastructure/lambda/telemetry/index.mjs (pinned
  // by a Lambda test) and declared in ~/projects/beanies-ops/docs/runbooks/native-store-submission.md.
  'flight_state',
  'flight_match',
  'flight_fields',
  // Stale-file protection R4 (surface 'stale-file', event `heal_applied`): how many keys of one
  // displaced map the heal wrote back, and how many it left to the winner because both sides
  // changed them. Bounded integers, never a key name or a value; the map's name rides `kind`.
  // MIRRORED in infrastructure/lambda/telemetry/index.mjs (pinned by a Lambda test) and
  // declared in ~/projects/beanies-ops/docs/runbooks/native-store-submission.md.
  'keys_restored',
  'keys_conflicted',
  // Stale-file protection R3 (surface 'stale-file', `restore_completed` / `restore_failed` /
  // `restore_deferred`): how many downloaded revisions a restore could not use (gone, another
  // family or lineage, unreadable). A bounded integer, never a revision id. The revisions tried
  // ride `count`. MIRRORED in infrastructure/lambda/telemetry/index.mjs (pinned by a Lambda
  // test) and declared in ~/projects/beanies-ops/docs/runbooks/native-store-submission.md
  // (also `PrivacyInfo.xcprivacy` and `web/src/pages/privacy.astro`).
  'revisions_skipped',
]);

export const MAX_STRING_LEN = 200;

/**
 * Filter a raw context object to the allowlist. Drops disallowed keys (with
 * a console.warn so devs see the lint signal in dev tools). Truncates string
 * values to 200 chars. Enforces last-4-chars on `*_tail` fields.
 *
 * Exported for testing and for layered contexts that pre-filter before
 * passing through.
 */
export function redactContext(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let truncatedAny = false;
  for (const [key, value] of Object.entries(raw)) {
    if (!ALLOWED_CONTEXT_KEYS.has(key)) {
      console.warn('[diagnosticContext] dropped non-allowlisted context key:', key);
      continue;
    }
    /* eslint-disable security/detect-object-injection -- key is allowlisted above */
    if (key.endsWith('_tail') && typeof value === 'string') {
      out[key] = tail(value);
      continue;
    }
    if (typeof value === 'string' && value.length > MAX_STRING_LEN) {
      out[key] = value.slice(0, MAX_STRING_LEN) + '…';
      truncatedAny = true;
      continue;
    }
    out[key] = value;
    /* eslint-enable security/detect-object-injection */
  }
  if (truncatedAny) {
    console.warn('[diagnosticContext] truncated long string value(s) in context');
  }
  return out;
}

// ─── Message normalization (dedup hashing) ───────────────────────────────────

/**
 * Normalize a message before bucketing so "nearly identical" errors collapse
 * into a single dedup bucket. The original message still ships — normalization
 * is for hashing only.
 */
/* eslint-disable security/detect-unsafe-regex --
   The patterns below use fixed-length character classes and bounded
   quantifiers; no catastrophic backtracking is possible. Disabled at
   the function scope rather than rewriting to less-readable equivalents.
*/
export function normalizeMessage(message: string): string {
  return message
    .replace(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/gi, '<uuid>')
    .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z?/g, '<ts>')
    .replace(/\b\d{6,}\b/g, '<id>')
    .replace(/\b[a-f0-9]{8,}\b/gi, '<hex>');
}

/**
 * Email-shaped tokens. Mirrors the repo's own email shape (`src/utils/email.ts`), with extra
 * exclusions so a match stops at the punctuation an error message wraps an address in
 * (quotes, brackets, `|`, `,`, `;`, `:`) and never spans two addresses. Linear-time.
 */
const EMAIL_SHAPE = /[^\s|@<>()[\]"',;:]+@[^\s|@<>()[\]"',;:]+\.[^\s|@<>()[\]"',;:]+/g;

/**
 * Make a THIRD-PARTY error message (Google's, the browser's) safe for the firehose, which
 * carries no email, file id or token by contract. In order:
 *   1. every email-shaped token becomes `<email>`;
 *   2. any run of 20+ url-safe characters becomes `<token>` (Drive file ids, OAuth tokens,
 *      permission ids, uuids). Ordinary words are far shorter;
 *   3. `normalizeMessage`: timestamps, 6+ digit runs (phone numbers, numeric ids), hex.
 *
 * ⚠️ Pattern-based, so it cannot recognise a person's NAME. Use it only on messages whose
 * personal content is an address, an id or a number (Drive / OAuth / fetch errors), never on
 * text a person typed. The result still passes through `redactContext`'s length cap.
 *
 * Pure, synchronous, never throws.
 */
export function maskPii(text: string): string {
  return normalizeMessage(
    text.replace(EMAIL_SHAPE, '<email>').replace(/[A-Za-z0-9_-]{20,}/g, '<token>')
  );
}
/* eslint-enable security/detect-unsafe-regex */

/**
 * Build a firehose-safe `breadcrumbs` context value from an init breadcrumb
 * trail. Two guarantees, both load-bearing:
 *
 *   1. PII-free. The `auth:` breadcrumb embeds `user=<email>`, but the telemetry
 *      firehose carries no email by contract (neither allowlist has an email
 *      key). Every email-shaped token is replaced with `<email>`. The
 *      pattern is `EMAIL_SHAPE` above (shared with `maskPii`): its `|` exclusion stops
 *      a match from spanning the ` | ` crumb separator, and the `@` exclusion stops it
 *      spanning two addresses.
 *   2. Tail-preserving. `redactContext` truncates strings >MAX_STRING_LEN keeping
 *      the FIRST 200 chars — which would drop the failure point (always the last
 *      crumb). So we keep the TAIL here, sized to exactly MAX_STRING_LEN so the
 *      downstream `> MAX_STRING_LEN` guard stays false and won't re-truncate.
 *
 * Pure, synchronous, never throws. The on-device error modal still renders the
 * FULL (un-redacted) trail — this redaction applies only to the telemetry-bound
 * context value.
 */
export function breadcrumbsForReport(crumbs: string[]): string {
  if (!crumbs || crumbs.length === 0) return '';
  const redacted = crumbs.join(' | ').replace(EMAIL_SHAPE, '<email>');
  if (redacted.length > MAX_STRING_LEN) {
    return '…' + redacted.slice(-(MAX_STRING_LEN - 1));
  }
  return redacted;
}

// ─── Environment / build ─────────────────────────────────────────────────────

export function getBuildSha(): string {
  if (typeof import.meta === 'undefined') return 'dev';
  return (import.meta.env?.VITE_BUILD_SHA as string | undefined) ?? 'dev';
}

/** ISO build timestamp injected at build time, or null if unavailable. */
export function getBuildTime(): string | null {
  if (typeof import.meta === 'undefined') return null;
  return (import.meta.env?.VITE_BUILD_TIME as string | undefined) ?? null;
}

/**
 * A subtle, human-readable "which version am I on?" marker for the welcome gate
 * (2026-06-19). Format: `<short-sha> · <DD Mon YYYY>` (e.g. `41f5353 · 19 Jun 2026`).
 * The short SHA is the first 7 chars of `VITE_BUILD_SHA`, the SAME `build_sha`
 * every telemetry event carries (and the Lambda's #beanies-errors page shows),
 * so an alert can be matched directly against the running build. A local/dev build
 * (no injected SHA) returns `dev`. Increments on every deploy (new commit +
 * new build time).
 */
export function getBuildVersionLabel(): string {
  const sha = getBuildSha();
  const shortSha = sha === 'dev' ? 'dev' : sha.slice(0, 7);
  const iso = getBuildTime();
  if (iso) {
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) {
      const date = d.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      return `${shortSha} · ${date}`;
    }
  }
  return shortSha;
}

/** The human-facing product version, e.g. `v0.9`. Sidebar / menu label. */
export function getProductVersionLabel(): string {
  return `v${APP_VERSION}`;
}

/**
 * Product version + build marker, e.g. `v0.9 · 41f5353 · 19 Jun 2026`. Shown in the
 * Settings "about" footer so a running, signed-in build is fully identifiable (the
 * WelcomeGate is only visible pre-login).
 */
export function getFullVersionLabel(): string {
  return `${getProductVersionLabel()} · ${getBuildVersionLabel()}`;
}

// ─── Stack extraction ────────────────────────────────────────────────────────

export function extractStack(err: unknown): string | null {
  if (!err) return null;
  if (err instanceof Error && err.stack) {
    // Trim to first ~12 frames for readability
    return err.stack.split('\n').slice(0, 12).join('\n');
  }
  return null;
}

// ─── Identity + environment enrichment ───────────────────────────────────────

export interface EnrichInput {
  /** Surface where the event occurred — kebab-case, e.g. 'create-activity'. */
  surface?: string;
  /** Structured context — merged then filtered through `redactContext`. */
  context?: Record<string, unknown>;
}

/**
 * Read identity + environment context, merge the caller's context, and redact
 * through the allowlist. Each store/router read is independently try/caught so
 * a Pinia pre-init race (boot-time event) doesn't lose ALL context — the
 * result still ships with the bits that worked.
 *
 * `includeFamilyName` gates the family name: `reportError` passes `true` for
 * critical reports so the Lambda's Slack page can name the family; every other
 * event passes `false` and correlates by `family_id`.
 *
 * Never touches Pinia at module-import time — only when actually called.
 */
export function enrichAndRedact(
  input: EnrichInput,
  opts: { includeFamilyName?: boolean } = {}
): Record<string, unknown> {
  const raw: Record<string, unknown> = {
    build_sha: getBuildSha(),
    ...input.context,
  };

  // Family identity (read once; tolerant of pre-auth state). `family_id` is a
  // random UUID (generateUUID → crypto.randomUUID; familyContext.ts) — non-PII,
  // so it ships on every event as the correlation key. `family_name` is user-typed
  // (commonly a surname) → PII, so it ships ONLY with `includeFamilyName` (critical
  // reports, low volume, so the page can name the family), never on the rest of
  // the stream.
  try {
    const ctx = useFamilyContextStore();
    if (ctx.activeFamilyId) raw.family_id = ctx.activeFamilyId;
    if (opts.includeFamilyName && ctx.activeFamilyName) raw.family_name = ctx.activeFamilyName;
  } catch {
    /* pre-auth, no Pinia, or store error — context is just less rich */
  }

  // The open pod-creation attempt (#128). A random UUID, non-PII, so it ships on every event,
  // and it is what correlates the events BEFORE a pod exists, where `family_id` is absent. An
  // in-memory read (never localStorage per event). The caller's value wins: a boot event about
  // an expired attempt names that attempt's id explicitly after the cache has been cleared.
  if (raw.create_attempt_id === undefined) {
    const attemptId = currentCreateAttempt()?.id;
    if (attemptId) raw.create_attempt_id = attemptId;
  }

  // Sync state
  try {
    const sync = useSyncStore();
    // ⚠️ THE CALLER'S VALUE WINS. This is auto-enrichment, and overwriting a
    // field the event deliberately set turns a specific claim into ambient
    // state. It defeats the provider-mismatch diagnostic outright: that event
    // exists to report the DRIFT between the registry's provider and this
    // device's, and stamping the device's own value over it makes the two
    // always agree in the log. Same rule `openCycle.ts` already records.
    if (raw.provider_type === undefined) {
      raw.provider_type = sync.storageProviderType ?? null;
    }
    raw.save_failure_level = sync.saveFailureLevel ?? null;
    raw.drive_file_not_found = sync.driveFileNotFound ?? null;
  } catch {
    /* pre-init */
  }

  // Browser / network — best-effort
  if (typeof navigator !== 'undefined') {
    raw.online = navigator.onLine;
    const conn = (navigator as { connection?: { effectiveType?: string } }).connection;
    if (conn?.effectiveType) raw.connection_type = conn.effectiveType;
    raw.browser = navigator.userAgent.slice(0, MAX_STRING_LEN);
  }

  // Web Storage availability — the iPhone onboarding blocker (2026-06-20) is a
  // storage *access* failure the old diagnostics couldn't see. Flat scalar from
  // the single diagnostics probe; independently guarded so a probe fault never
  // drops the rest of the context.
  try {
    const dev = getDeviceInfo();
    raw.web_storage = `ls=${dev.localStorage},ss=${dev.sessionStorage}`;
  } catch (e) {
    console.warn('[diagnosticContext] web_storage enrich failed', e);
  }

  return redactContext(raw);
}
