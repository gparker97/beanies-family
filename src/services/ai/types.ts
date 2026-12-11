// Domain types for the private-AI document-extraction capability (ADR-030, #133).
//
// DESIGN INVARIANT — interface purity (longevity): the provider contract below
// (`ExtractionProvider`) is expressed PURELY in domain terms — a document in,
// structured event fields out. No provider-shaped fields (OpenAI `choices`,
// message roles, model ids), no transport concerns, and no API keys appear here;
// those live entirely inside each provider module (`providers/*`). Adding a new
// provider (managed-TEE, BYOK, on-device) must NOT require widening these types.
// `attestation` is metadata of the *managed* result only → an OPTIONAL field that
// on-device/BYOK providers simply omit. Never make it required.

/** Preference-ordered tiers. See ADR-030. Canonical definition lives in `@/types/models`
 *  (so `Settings.aiTier` can reference it without a layering inversion); re-exported here
 *  for the AI service/provider modules. */
export type { AiTier } from '@/types/models';
import type { ShareKind } from '@/types/magicPayload';
import type { DedupeGroup } from '@/utils/dedupePayload';

/**
 * Concrete inference backends. `tinfoil` is the managed-tier engine (server-held
 * key, reached via our proxy); `openai`/`claude`/`gemini` are BYOK targets;
 * `on-device` is the future in-browser tier.
 */
export type AiProviderId = 'tinfoil' | 'openai' | 'claude' | 'gemini' | 'on-device';

/**
 * Managed-tier attestation rides on ANY task's result, so it is declared ONCE here rather
 * than on each result type. That is what lets the generic `run` below fold attestation in
 * with no cast and no per-task branch: `managedProvider` assigns onto a `T extends
 * AttestedResult`. Declaring it per-result instead forces an `as` cast at that call site.
 */
export interface AttestedResult {
  /** Managed tier only (see {@link AttestationInfo}); omitted by BYOK/on-device. */
  attestation?: AttestationInfo;
  /**
   * A one-use grant to re-read THIS document as a different kind, free of charge, when beanies
   * got the kind wrong.
   *
   * Managed tier only, and the SECOND documented exception to this file's "no transport
   * concerns" rule (attestation is the first). It is here for the same reason attestation is:
   * it rides on any task's result, so declaring it once lets the generic `run` fold it in with
   * no cast and no per-task branch. BYOK and on-device omit it — their reads cost us nothing,
   * so they need no exemption to be free.
   */
  correction?: { token: string };
}

/**
 * The kinds a correction (or an up-front pick) may assert: exactly `ShareKind`. A type-only
 * import, so this module stays free of runtime imports; it used to be a hand-kept copy of the
 * same union. The Lambda's `SHARE_KINDS` is pinned to the tiles by a client sync test.
 */
export type ShareKindHint = ShareKind;

/** Why a kind was stated: after a wrong answer, or before the first read. See `correction`. */
export type HintReason = 'correction' | 'stated';

/**
 * What the model is given. Discriminated so a text-only task can never be handed images
 * by mistake, and so adding a third input kind is a compile error at every switch rather
 * than a silent fallthrough.
 *
 * `images`: `data:image/jpeg;base64,…` per client-compressed page of ONE document, in page
 * order. Always ≥1 (a photo is the single-element case; a PDF contributes up to
 * `MAX_EXTRACT_PAGES`). The model reads them as one document → one merged result.
 *
 * `text`: already-extracted plain text (a reduced web page, a video transcript). It is
 * UNTRUSTED — see the fencing rules in the prompt builders.
 */
export type ExtractionSource =
  { kind: 'images'; imageDataUrls: string[] } | { kind: 'text'; text: string };

/**
 * Family context a task may read alongside its document. ONLY the `statement` task reads it
 * (#107), and only this one field: the family's own merchant names with the category each was
 * last filed under, so a suggested category is one the family already uses. Never amounts,
 * dates, accounts or members. This is the dated exception to ADR-030's data-minimisation
 * principle, recorded in the ADR itself; every other task ignores it and is sent the document
 * alone.
 */
export interface ExtractionContext {
  merchants: { name: string; category: string }[];
  /**
   * The app's transaction category ids, per direction, so the model picks a real id. App
   * taxonomy, not family data. Carried here rather than hardcoded into the three prompt copies
   * (the way the activity taxonomy is) so the Lambda and spike copies never need a sync test
   * against `constants/categories.ts`.
   */
  categories: { expense: string[]; income: string[] };
}

/**
 * A single document to extract from. Data-minimization: this is one document, never the
 * family dataset, with two named exceptions (ADR-030): {@link ExtractionContext} for the
 * `statement` task (2026-09-25 update), and the `dedupe` task, whose text source IS family data:
 * the ingredient lines of a shopping list being built, and nothing else (2026-09-30 update).
 *
 * NOTE: there is deliberately no `task` field. The task is `run`'s first argument, and
 * carrying it in both places creates two sources of truth that can disagree.
 */
export interface ExtractionRequest {
  source: ExtractionSource;
  /**
   * "This is actually a `to` — read it again." Sent only when the user corrected a
   * miscategorised result, carrying the grant the proxy issued with that result.
   *
   * The proxy validates `to` against a closed set before it reaches the model: the value is
   * interpolated into the classification INSTRUCTION, outside the fence that bounds the
   * untrusted document, so an unchecked one would be an injection channel.
   */
  correction?: {
    /**
     * The grant the proxy issued with the result being corrected. MANAGED TIER ONLY, and
     * optional because BYOK and on-device reads never reach the proxy and have nothing to
     * exempt — `to` alone is what makes their re-read a targeted one.
     */
    token?: string;
    to: ShareKindHint;
    /**
     * WHY the kind was stated, which is the only thing the prompt phrases differently:
     *   - `correction` (the default when absent): the person has SEEN a wrong answer and
     *     said what the thing actually is — a re-read, grant-backed on the managed tier.
     *   - `stated`: the person told us BEFORE the first read, from the magic-beans sheet's
     *     optional pick (#108). A normal billable read that never carries a token.
     * Never sent on the wire: the managed body carries only `token`, and `sourceHash` never
     * reads `correction`, so a later correction still fingerprints the same bytes.
     */
    reason?: HintReason;
  };
  /** Current date `YYYY-MM-DD`, so the model can resolve relative/partial dates. */
  todayIso: string;
  /** Optional cancel signal so the UI can abort a slow extraction. */
  signal?: AbortSignal;
  /**
   * Which family this extraction is for, so the managed proxy can rate-limit per family
   * (#83). A caller-supplied request attribute exactly like `todayIso` — NOT something the
   * AI layer fetches; that layer is deliberately store-free.
   *
   * OPTIONAL in both directions, on purpose: an old cached bundle sends none and the Lambda
   * falls back to its IP limit rather than 400ing, and providers that are not our proxy
   * (BYOK, on-device) simply ignore it. `family.id` is a random UUID with no personal data
   * in it — the same value `diagnosticContext.ts` already ships raw to our telemetry.
   *
   * ⚠️ Populated by the TEXT callers only — `useSharedDocumentIngest` and `useRecipeCapture`.
   * The image wedges (`useDocumentToActivity`, `useDocumentToTravel`) deliberately do NOT set
   * it: the proxy's per-family limit is gated on `hasText`, so it would be a dead value there,
   * and reading it would give two composables a Pinia dependency they otherwise do not have.
   * ⚠️ WHEN THE LIMITS WIDEN TO IMAGES (a named follow-up in ADR-035) those two call sites
   * must start passing it, or image extractions will silently count against the IP limit only.
   */
  familyId?: string;
  /**
   * The family's plan token (#95), when the doc holds one. Proves the caller is the paying
   * family, which is what unlocks the `full` magic-beans allowance on the managed proxy. A bearer
   * secret, not identity; ignored by BYOK and on-device. Absent ⇒ trial or basic allowance.
   */
  planToken?: string;
  /** The `statement` task's merchant memory (#107). Ignored by every other task. */
  context?: ExtractionContext;
  /**
   * One bean per document (#95 WP3). `id` is a SHA-256 hex fingerprint of the document's bytes
   * (`documentId`). Sent CLEARTEXT, in the managed proxy's outer envelope (never inside the
   * sealed ciphertext): the proxy keys a short-lived pass on it, so a charged read of a document
   * covers every later page read of that same document. Set on every statement page read and on
   * an unhinted share read of a PDF or images; never on a correction re-read. Ignored by BYOK and
   * on-device, which charge nothing.
   */
  doc?: { id: string };
}

/**
 * Task → result type. This map is the SINGLE place the task union grows: adding an entry
 * here gives you the task id, the provider's return type, and the registry key at once.
 * `event` is the #133 invitation→activity wedge; `travel` is the #30 document→segment wedge.
 */
/**
 * What a SHARED document turned out to be (#64).
 *
 * A discriminated union, so a travel result can never be handed to the event delivery step.
 * `none` is a first-class outcome — a shared document that is none of the three is a real,
 * common case, and saying so is better than forcing a wrong item on the user.
 */
export type ShareExtractionResult = AttestedResult &
  // `todo` is a COMPANION (#113), present only when the read found things to do for this
  // event AND `SHARE_COMPANIONS` allows it beside `event`. Never an empty list.
  (
    | { kind: 'event'; event: ExtractionResult; todo?: TodoExtractionResult }
    | { kind: 'travel'; travel: TravelExtractionResult }
    | { kind: 'recipe'; recipe: RecipeExtractionResult }
    // A bank statement (#107). Deliberately LINELESS: the share read only recognises one, and
    // the lines are read afterwards by the per-page `statement` task under the statement
    // consent (which discloses the merchant list this classify call never had).
    | { kind: 'transactions'; transactions: StatementIdentity }
    // Only things to do (#113). Never empty: zero usable items parses as `none`.
    | { kind: 'todo'; todo: TodoExtractionResult }
    | { kind: 'none' }
  );

/**
 * When a to-do has to happen relative to the event it came with (#113). Only meaningful
 * beside an event; the client turns it into a due date (the event day, or the day before).
 */
export type TodoTiming = 'on_event_day' | 'before_event';

/**
 * One thing to do, as the model read it (#113). Mirrors `TODO_JSON_SHAPE`. Every field is
 * validated by `parseTodoExtractionResult`; an item with no title never reaches here.
 */
export interface TodoItemExtraction {
  /** A short instruction, never empty. */
  title: string;
  details: string | null;
  /** `YYYY-MM-DD`, only when the source states or clearly implies a date. */
  dueDate: string | null;
  /** `HH:mm`, only when the source states a time for doing it. Kept on a draft only with a date. */
  dueTime: string | null;
  timing: TodoTiming | null;
  /**
   * The person the source names as the one who must do it, AS WRITTEN. Matched to a family
   * member on the client; family names are never sent to the model.
   */
  assigneeName: string | null;
  /** A Who Owns What card id from the prompt's closed list, or null. */
  ownerCard: string | null;
  /** Safe `https:` URLs only (`safeHttpsUrl`), deduped. */
  links: string[];
}

/** The to-dos one read found: a `todo` result, or the companion of an `event` (#113). */
export interface TodoExtractionResult {
  /** At most 10. */
  items: TodoItemExtraction[];
}

export interface ExtractionResultByTask {
  event: ExtractionResult;
  travel: TravelExtractionResult;
  recipe: RecipeExtractionResult;
  /** One call that classifies AND extracts, for the mobile share target (#64). */
  share: ShareExtractionResult;
  /** One page (or text chunk) of a bank or card statement (#107). */
  statement: StatementExtractionResult;
  /** Which lines of a shopping list being built are the same item (#116). Free to the family. */
  dedupe: DedupeExtractionResult;
}

/** The extraction tasks the funnel supports (one prompt/schema/parser per task). */
export type ExtractionTask = keyof ExtractionResultByTask;

/** Per-field 0..1 confidence so the UI can flag low-confidence values for review. */
export interface FieldConfidence {
  title: number;
  date: number;
  startTime: number;
  endTime: number;
  location: number;
}

/**
 * Managed-tier-only attestation metadata, passed through from the confidential
 * enclave. Omitted by BYOK/on-device providers. Kept intentionally small for now;
 * Gate 3 (verification-SDK + EHBP) fills in the verified measurement.
 */
export interface AttestationInfo {
  /** Named enclave, e.g. `qwen3-vl-30b.inf10.tinfoil.sh`. */
  enclave?: string;
  /** True once the client SDK has verified the enclave measurement (Gate 3). */
  verified?: boolean;
}

/** The structured event fields extracted from a document. Mirrors EXTRACTION_JSON_SHAPE. */
export interface ExtractionResult extends AttestedResult {
  /** False when the image is not an event/invitation — handled gracefully, never invented. */
  isEvent: boolean;
  title: string;
  /** ISO `YYYY-MM-DD`, or `''` if absent. */
  date: string;
  /** 24h `HH:mm`, or `''`. */
  startTime: string;
  /** 24h `HH:mm`, or `''`. */
  endTime: string;
  isAllDay: boolean;
  location: string;
  description: string;
  /**
   * Optional free-text category label the model suggests (e.g. "birthday", "soccer game").
   * The client maps it to an ActivityCategory (see utils/extractionToActivity). OPTIONAL:
   * an older deployed managed proxy omits it, and BYOK/on-device may too — callers must
   * tolerate its absence and fall back to keyword inference.
   */
  categoryHint?: string;
  /**
   * Optional category id the model picks directly from the app taxonomy (the closed list
   * embedded in the prompt). OPTIONAL for the same backward-compat reasons as categoryHint.
   * NOT trusted blindly — the mapper validates it against ACTIVITY_CATEGORIES and falls back
   * to keyword inference (categoryHint, then title/description) when it is absent or unknown.
   */
  category?: string;
  confidence: FieldConfidence;
  /**
   * The single most useful web address for the event (#113), screened with `safeHttpsUrl`.
   * OPTIONAL and absent when the model gave none or gave an unsafe one; an older proxy and the
   * standalone event task may omit it, so it is never in `REQUIRED_KEYS`.
   */
  link?: string | null;
}

/**
 * One booking the travel model extracted from a document, defensively typed (#30).
 * `fields` carries every recognized string field by name; the pure mapper
 * (`utils/travelExtractionToSegments`) decides which apply to the chosen kind/type and
 * folds the rest into the segment's notes — so nothing the model returned is lost.
 */
export interface TravelSegmentDraft {
  kind: 'travel' | 'accommodation' | 'transportation';
  /** Kind-specific sub-type string (coerced to a valid enum by the mapper). */
  type: string;
  title: string;
  status: 'booked' | 'pending';
  bookingReference: string;
  notes: string;
  arrivesNextDay: boolean;
  breakfastIncluded: boolean;
  /** Recognized string fields keyed by model field name (e.g. `departureAirport`). */
  fields: Record<string, string>;
  /** Names of the people on this segment, exactly as written in the document (or []). */
  travellers: string[];
  /** Overall 0..1 confidence for the segment (the model's `confidence.overall`). */
  confidence: number;
}

/** The structured travel result extracted from a document. Mirrors TRAVEL_JSON_SHAPE. */
export interface TravelExtractionResult extends AttestedResult {
  /** False when the document is not a travel booking — handled gracefully, never invented. */
  isTravel: boolean;
  /** Suggested destination-based trip name, or `''`. */
  tripName: string;
  /** One of the 6 VacationTripType values, or `''` if unclear. */
  tripTypeHint: string;
  segments: TravelSegmentDraft[];
}

/** One ingredient or step, carrying whether the model INFERRED it rather than read it. */
export interface RecipeLine {
  text: string;
  /**
   * True when the model filled this in from culinary knowledge rather than reading it.
   * Surfaced in the review step so the user knows what to check — this is the mitigation
   * for the accepted gap that a video's on-screen-only quantities are never heard.
   */
  inferred: boolean;
}

/** Per-field 0..1 confidence for a recipe extraction. */
export interface RecipeFieldConfidence {
  name: number;
  ingredients: number;
  steps: number;
}

/** The structured recipe extracted from a source. Mirrors RECIPE_JSON_SHAPE (#72). */
export interface RecipeExtractionResult extends AttestedResult {
  /** False when the source is not a recipe — handled gracefully, never invented. */
  isRecipe: boolean;
  name: string;
  subtitle: string;
  prepTime: string;
  cookTime: string;
  servings: string;
  ingredients: RecipeLine[];
  steps: RecipeLine[];
  notes: string;
  /**
   * Course and meal slots the model inferred (#87), as RAW strings — no enum knowledge here.
   *
   * NON-OPTIONAL, defaulted to `''` / `[]` by the parser, so no consumer ever has to
   * distinguish "absent" from "empty". Validation against the real enums happens in the MAPPER
   * (`validatedTaxonomy`), matching how `category`/`categoryHint` are handled: the parser stays
   * a pure shape-reader and a model that answers "Main Course" produces a rejected value, not a
   * malformed result.
   */
  course: string;
  mealSlots: string[];
  /**
   * Which of `prepTime`/`cookTime`/`servings` the model worked out rather than read (#93).
   *
   * RAW strings for the same reason as `mealSlots` — the mapper owns the enum. Non-optional,
   * `[]` when absent, which reads as "all three were read from the source": the honest
   * default for an older cached client or a model that ignored the field.
   */
  inferredTimes: string[];
  /*
   * NO `imageUrl` (#86). The model was asked for one and could never supply a real one:
   * `htmlToText` strips every tag before the model sees the page, so anything it returned was
   * necessarily invented — which is exactly why the field needed a same-domain screen. Dish
   * photos now come from the content-fetch Lambda's reading of the page's own markup. Removing
   * the field removes the class of risk rather than defending against it.
   */
  confidence: RecipeFieldConfidence;
}

/**
 * Which lines of a shopping list are the SAME purchasable item written differently (#116).
 * Mirrors `DEDUPE_JSON_SHAPE`.
 *
 * The model returns GROUPS OF IDS and a short name, never an amount: the client writes the
 * merged line from the source lines' own text, so no number is ever invented. The ids are the
 * opaque ones the client sent (`L1…LN`); the parser checks shape only, and the caller drops any
 * id it did not send.
 */
export interface DedupeExtractionResult extends AttestedResult {
  /** At most `MODEL_LIST_MAX`. Each has a non-empty name and at least 2 distinct ids. */
  groups: DedupeGroup[];
}

/** What kind of line a statement row is. Decides direction defaults and transfer offers. */
export type StatementLineKind =
  'purchase' | 'payment' | 'refund' | 'fee' | 'interest' | 'transfer' | 'other';

/**
 * One statement line as the model read it (#107). Direction is ASKED for, never inferred from
 * a sign: SCB prints unsigned purchases with a `CR` suffix on credits, Chase prints signed
 * amounts, BofA prints sections, so a sign means different things per bank.
 */
export interface StatementLineDraft {
  /** `YYYY-MM-DD`, the TRANSACTION date (not the posting date). */
  date: string;
  postedDate?: string;
  /** The raw line text as printed. */
  description: string;
  /** A friendly merchant name, when the model could produce one. */
  merchant?: string;
  /** Magnitude, in the account's currency. Always ≥ 0. */
  amount: number;
  /** `out` = money leaving the family; `in` = money arriving. */
  direction: 'out' | 'in';
  currency?: string;
  /** The original foreign amount when the statement shows one (display only in v1). */
  original?: { amount: number; currency: string };
  /** The bank's per-line reference, when printed. */
  reference?: string;
  kind: StatementLineKind;
  /** One of the family's category ids. Validated client-side; never trusted blindly. */
  categoryHint?: string;
}

/** Which account a statement is for, as far as the statement itself says. */
export interface StatementIdentity {
  account: {
    institution?: string;
    /** The last four digits only. The prompt forbids returning more. */
    last4?: string;
    currency?: string;
    kind?: 'bank' | 'card';
  };
  period: { from?: string; to?: string };
}

/** The result of reading one statement page or text chunk. Mirrors STATEMENT_JSON_SHAPE. */
export interface StatementExtractionResult extends AttestedResult, StatementIdentity {
  /** False when the unit is not a statement page with transactions. Never invented. */
  isStatement: boolean;
  balances: { opening?: number; closing?: number };
  lines: StatementLineDraft[];
  /** Overall 0..1 confidence for the unit. */
  confidence: number;
}

/** How one unit (a page or a text chunk) of a statement read went. */
export interface StatementUnitOutcome {
  /** 0-based unit index in send order. */
  unit: number;
  /** 1-based PDF page, when the unit is a page. */
  page?: number;
  status: 'read' | 'failed' | 'capped';
  errorCode?: ExtractionErrorCode;
}

/** A page the classifier set aside, already rendered, so "read it anyway" needs no re-open. */
export interface StatementDroppedPage {
  /** 1-based PDF page. */
  page: number;
  source: ExtractionSource;
}

/**
 * Everything a statement read produced (#107): the merged extraction plus the facts the review
 * must show about what was and was not read. This, not a bare extraction result, is what the
 * `transactions` payload carries, so the review can say "read 5 of 6 pages" and read a dropped
 * page without a second trip through the ingest spine.
 */
export interface StatementReadResult {
  result: StatementExtractionResult;
  units: StatementUnitOutcome[];
  droppedPages: StatementDroppedPage[];
  /** Pages (or text chunks) past the cap (`unitCap`, else `STATEMENT_MAX_UNITS`), never read. */
  unitsBeyondCap: number;
  /**
   * The cap this read was held to when it was below `STATEMENT_MAX_UNITS`: an open document pass's
   * pages on the trial (#95 WP3). Absent: `STATEMENT_MAX_UNITS`.
   */
  unitCap?: number;
  /** Total pages in the PDF (absent for images and text). */
  pageCount?: number;
  source: 'pdf' | 'image' | 'csv' | 'text';
}

/**
 * Stable error codes the UI maps to a friendly toast. The service classifies every
 * failure into exactly one of these — there are no silent or unclassified failures
 * (see docs/lessons.md). Reporting (toast + reportError) is the CALLER's job, not
 * the service's, so it isn't double-reported.
 */
export type ExtractionErrorCode =
  | 'offline' // no network (the composable guards before calling, but providers may also surface it)
  | 'compression' // the file could not be decoded/compressed (e.g. HEIC on Chromium)
  | 'not_available' // tier/provider unavailable (on-device stub, BYOK missing/unsupported)
  | 'provider_error' // upstream non-2xx or network failure (hard failure)
  | 'upstream_busy' // the inference provider is overloaded/down (5xx) — TRANSIENT, retryable
  | 'timeout' // the request was aborted / exceeded the deadline
  | 'malformed_output' // the model returned unparseable or wrong-shape JSON
  | 'fetch_blocked' // the SSRF guard refused the URL, or it was not fetchable at all (#72)
  | 'no_content' // fetched fine, but nothing readable came back: no JSON-LD, no usable
  // text, no captions (#72). Distinct from provider_error — the request SUCCEEDED.
  | 'video_blocked' // YouTube would not serve the video's details to a server (#72). The
  // video is fine in a browser; only our datacenter request is refused, so the copy must
  // point at the workaround rather than implying the video is broken.
  | 'source_unreachable' // the SITE refused us or the page is gone (404/410/403/429).
  // Deliberately separate from provider_error: nothing is wrong on our side, and telling the
  // user "something went wrong" would send them to us instead of to their link.
  | 'correction_disagreed' // the free re-read ran, and beanies still does not think the
  // document is the kind the user asserted. NOT a failure of the read: nothing is wrong with
  // the document, so "try a clearer photo" would be false and would invite a paid retry.
  | 'attestation_failed' // the AI enclave could not be VERIFIED, so nothing was sent (#49).
  // The document never left the device. Distinct from provider_error on purpose: nothing is
  // wrong with the document or the network, and the honest thing to tell a family is that we
  // refused to send rather than trust an enclave we could not check.
  | 'correction_refused' // the free re-read's grant was missing, spent, or for another
  // document. The proxy REFUSES rather than quietly running a charged, unhinted re-read that
  // would return the same wrong answer — so nothing was read and nothing was charged.
  | 'rate_limited' // OUR proxy refused: too many extractions from this family or IP in the
  // window (#83). An expected, intentional refusal — the system working as designed — so it
  // must NEVER reach an error surface. `useExtractionErrorToast` gives it an info toast, the
  // same treatment `fetch_blocked` and `upstream_busy` already get.
  | 'allowance_exceeded'; // the family's magic-beans allowance for the period is spent (#95),
// a 402 from our proxy. Expected and intentional like `rate_limited`: an info toast (the quota
// prompt) and never an error surface. Nothing was read and nothing was charged.

/** Which allowance a family's managed reads are counted against (#95; `allowance.mjs`). */
export type AllowanceTier = 'trial' | 'basic' | 'full';

/**
 * What the proxy says about a family's magic beans (#95): the 402 body, and the `allowance`
 * protocol's usage read. `resetsAt` is a UTC instant (the usage day and month are UTC); every
 * surface renders it in LOCAL time.
 */
export interface AllowanceUsage {
  used: number;
  limit: number;
  period: 'day' | 'month';
  resetsAt: string;
  /** Present on the usage read; on a 402 when the proxy sent it. */
  tier?: AllowanceTier;
  /**
   * The usage read only (#95 WP3): does the proxy refuse reads past the allowance right now?
   * Absent (an older proxy) means `false`: the pre-flight then never refuses (`useReadPreflight`).
   */
  enforced?: boolean;
}

/**
 * Result of the extraction funnel. Per-service `{ success, … }` shape — matching
 * `FetchResult`/`UpdateResult` (exchangeRateService) and the passkeyService result
 * interfaces. There is deliberately NO generic `Result<T>` in this codebase; do not
 * introduce one.
 */
export interface DocumentExtractionResult<T = ExtractionResult> {
  /**
   * The WIRE payload that was actually sent — the compressed data URLs, or the text.
   *
   * Retained so a correction can re-send exactly these bytes. The proxy fingerprints what it
   * received and refuses a grant against anything else, so re-preparing the original file
   * would fail the guard on a document the user never changed. It is also cheaper to hold than
   * the originals: bounded by the proxy's 5 MB body cap rather than the picker's 25 MB.
   */
  preparedSource?: ExtractionSource;
  success: boolean;
  data?: T;
  errorCode?: ExtractionErrorCode;
  /** Human-readable detail for logs/diagnostics (never shown raw to users). */
  error?: string;
  /**
   * The client-compressed document image (#133) — present on success so the caller can
   * attach the source photo to the created activity without re-compressing. For a
   * multi-page PDF this is PAGE 1's compressed image (the representative thumbnail).
   * Envelope-level metadata ONLY; never folded into `data` (the model output stays pure
   * text — interface purity invariant above). Always a JPEG, so its mime is on `Blob.type`.
   */
  compressedBlob?: Blob;
  /**
   * True when the source PDF had more pages than `MAX_EXTRACT_PAGES` and only the first
   * pages were read. Envelope metadata so the caller can surface a "read the first pages"
   * notice; the full original file is still attached to the item.
   */
  truncated?: boolean;
}

/**
 * A provider turns one document into structured event fields. PURE domain contract
 * (see the interface-purity invariant at the top of this file). Providers throw an
 * `ExtractionProviderError` on failure; the service catches and classifies.
 */
export interface ExtractionProvider {
  readonly id: AiProviderId;
  /**
   * Run ONE extraction task. Deliberately generic rather than one method per task: the
   * previous shape (`extract` + `extractTravel`) grew a near-identical member for every
   * new task across all three providers. Adding a task to {@link ExtractionResultByTask}
   * now requires NO provider change at all.
   */
  run<T extends ExtractionTask>(
    task: T,
    request: ExtractionRequest
  ): Promise<ExtractionResultByTask[T]>;
}

/** Typed provider failure carrying a stable {@link ExtractionErrorCode}. */
export class ExtractionProviderError extends Error {
  readonly code: ExtractionErrorCode;
  readonly cause?: unknown;
  /** The proxy's numbers on an `allowance_exceeded` refusal (#95). Absent on every other code. */
  readonly allowance?: AllowanceUsage;
  constructor(
    code: ExtractionErrorCode,
    message: string,
    cause?: unknown,
    details?: { allowance?: AllowanceUsage }
  ) {
    super(message);
    this.name = 'ExtractionProviderError';
    this.code = code;
    this.cause = cause;
    if (details?.allowance) this.allowance = details.allowance;
  }
}
