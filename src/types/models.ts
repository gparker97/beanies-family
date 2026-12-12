// Type aliases for clarity
export type UUID = string;
export type ISODateString = string;
/**
 * Full ISO-8601 datetime string (e.g. `2026-04-21T14:32:11.000Z`).
 * Distinct from ISODateString for self-documentation where hour/minute
 * precision is load-bearing — medication log entries, for example.
 */
export type ISODateTimeString = string;
export type CurrencyCode = string; // ISO 4217 codes (e.g., 'USD', 'EUR', 'GBP')
export type LanguageCode = 'en' | 'zh'; // Supported UI languages
export type CountryCode = string; // ISO 3166-1 alpha-2, uppercase (e.g., 'SG', 'US', 'GB')

// Unified recurrence rule (#70) — canonical model shared across transactions,
// activities and lists. Re-exported here so `@/types/models` stays the single
// import site for entity types. Type-only, so the models<->recurrence import is
// erased at build (no runtime cycle).
import type { RecurrenceRule, Cadence } from './recurrence';
import type { Attribution } from '@beanies/brand/attribution';
import type { HeardViaId } from '@beanies/brand/heardVia';
export type {
  RecurrenceUnit,
  MonthlyAnchor,
  RecurrenceEnd,
  Cadence,
  RecurrenceRule,
} from './recurrence';

// Family - Top-level tenant entity (one per family)
export interface Family {
  id: UUID;
  name: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

// UserFamilyMapping - Maps users to families
export interface UserFamilyMapping {
  id: UUID;
  email: string;
  familyId: UUID;
  memberId: UUID; // FK to FamilyMember in per-family DB
  lastActiveAt: ISODateString;
}

// GlobalSettings - Device-level settings (stored in registry DB, not per-family)
/**
 * What the beanie wall shows when it goes to sleep: the night clock, a union of one. The
 * family-memories slideshow (#140) is a layer on that night screen, not a second screen;
 * it is set in `WallMemoriesSettings.slideshow`.
 */
export type WallSleepScreen = 'night';

/** When and how the beanie wall puts itself to sleep. Times are local "HH:mm". */
export interface WallSleepSettings {
  enabled: boolean;
  screen: WallSleepScreen;
  /** Night starts. May be later than `endTime`: 21:00 to 07:00 runs past midnight. */
  startTime: string;
  endTime: string;
  /** Minutes with nobody touching the wall before it sleeps. */
  idleMinutes: number;
}

/** How big the weather card is on this wall (#134). `off` also hides the night screen's weather. */
export type WallWeatherStyle = 'large' | 'small' | 'off';

/** The kinds of scrapbook memory. Re-exported from `useScrapbookFeed`, its first home. */
export type ScrapType = 'favorite' | 'saying' | 'note' | 'milestone';

/** How the night screen shows family memories (#140). `off` leaves the plain night clock. */
export type WallSlideshowMode = 'off' | 'around' | 'full';

/** How bright the memories are on the night screen; the clock and weather never change. */
export type WallMemoryBrightness = 'dim' | 'medium' | 'bright';

/** How often the sleep slideshow changes: every 60 s, 30 s or 15 s. */
export type WallSlideshowSpeed = 'slow' | 'medium' | 'fast';

/** Family memories on this wall (#140): the scrapbook viewer and the sleep slideshow. */
export interface WallMemoriesSettings {
  /** A tap on a bean's face opens the read-only family scrapbook. */
  viewer: boolean;
  /**
   * Which memory types the viewer AND the slideshow show. `milestone` also governs the
   * slideshow's avatar and dish photos: read that rule through `photosEnabled`.
   */
  show: Record<ScrapType, boolean>;
  slideshow: WallSlideshowMode;
  brightness: WallMemoryBrightness;
  speed: WallSlideshowSpeed;
}

/** Beanie-wall-only preferences for this device (the wall is a device, not the family). */
/**
 * The memories record as stored: only the fields this device has set. A field left absent
 * follows the default, so a later default change reaches the device.
 */
export type StoredWallMemories = Partial<Omit<WallMemoriesSettings, 'show'>> & {
  show?: Partial<Record<ScrapType, boolean>>;
};

export interface WallDeviceSettings {
  /** Only the fields set on this device. Read through `settingsStore.wallSleep`. */
  sleep?: Partial<WallSleepSettings>;
  /** Absent = `'large'`. Read through `settingsStore.wallWeatherStyle`. */
  weather?: WallWeatherStyle;
  /** Absent fields = their default. Read through `settingsStore.wallMemories`. */
  memories?: StoredWallMemories;
}

export interface GlobalSettings {
  id: 'global_settings';
  theme: 'light' | 'dark' | 'system';
  language: LanguageCode;
  textSize?: 'normal' | 'large';
  lastActiveFamilyId: UUID | null;
  exchangeRates: ExchangeRate[];
  exchangeRateAutoUpdate: boolean;
  exchangeRateLastFetch: ISODateString | null;
  beanieMode?: boolean;
  soundEnabled?: boolean;
  beanieLabEnabled?: boolean; // per-device opt-in to experimental features (The Beanie Lab); off by default, never family-synced
  // ── OS reminder preferences (#55) — device-scoped; local notifications live
  //    per-device, so these are never family-synced. See reminderSchedule.ts. ──
  remindersEnabled?: boolean; // master on/off for OS local notifications; on by default
  widgetLockScreenTitles?: boolean; // #130: show event titles on the lock-screen widgets (default on); off → times and first names only. Device-scoped, never family-synced
  todoReminderLead?: number; // minutes before a timed to-do's due time (default DEFAULT_TODO_LEAD)
  activityReminderLead?: number; // DEFAULT lead for NEW activities + duty reminders (default DEFAULT_ACTIVITY_LEAD); each activity can still override it
  travelReminderLeads?: Partial<Record<SupportedTravelType, number>>; // per-travel-type override; missing type → DEFAULT_TRAVEL_LEADS
  helpfulHintNotifyByType?: Partial<Record<HelpfulHintType, boolean>>; // #40: per-device per-hint-type notification mute; absent key ⟹ enabled. Never family-synced.
  liveFlightChecksEnabled?: boolean; // #143: this device checks flights live (a magic beans feature; the plan gate is applied on read, never written here). Absent ⟹ on. Never family-synced
  liveFlightChangeAlerts?: boolean; // #143: this device is told when an airline changes or cancels a flight. Absent ⟹ on. Never family-synced
  familyArrivalAlerts?: boolean; // #143: the family's flight arrivals on this device (the briefing row, the bell entry and the OS reminder before a traveller lands on the flight home). Absent ⟹ on. Never family-synced
  familyArrivalLead?: number; // #143: minutes before a family flight home lands that its reminder and bell entry fire (default DEFAULT_ARRIVAL_LEAD). Never family-synced
  isTrustedDevice?: boolean;
  trustedDevicePromptShown?: boolean;
  cachedFamilyKeys?: Record<string, string>;
  passkeyPromptShown?: boolean;
  /**
   * Phase 4 PIN nag dismissals, keyed `${familyId}:${memberId}` → ISO timestamp.
   * Per MEMBER (not device-level like the trust flag): on a shared family device,
   * one member dismissing must not suppress the nag for the others.
   */
  pinPromptDismissed?: Record<string, string>;
  /** Phase 4 recovery-kit nag dismissal (device-level). */
  kitPromptDismissedAt?: string;
  country?: CountryCode; // device mirror of Settings.country (dual-persisted, like language) — drives public-holiday display
  /** Beanie wall preferences; per device, never family-synced. Absent ⟹ defaults (see wallSleep.ts). */
  wall?: WallDeviceSettings;
}

// PasskeyRegistration - Stored in registry DB (survives sign-out)
export interface PasskeyRegistration {
  credentialId: string; // base64url credential ID (keyPath)
  memberId: UUID; // FK to FamilyMember
  familyId: UUID; // FK to Family
  publicKey: string; // base64 public key
  transports?: string[]; // AuthenticatorTransport hints
  prfSupported: boolean; // PRF available during registration?
  /**
   * Which biometric mechanism backs this record. Absent = 'webauthn-prf' (all
   * existing web records — back-compat). 'native-keystore' = the installed app's
   * hardware Keystore/Keychain path (device-local blob, no WebAuthn/PRF/envelope);
   * such records set publicKey='' and prfSupported=false. See ADR-029 (2026-07-14).
   */
  mechanism?: 'webauthn-prf' | 'native-keystore';
  label: string; // e.g. "MacBook Touch ID" — describes the DEVICE, not the member
  /**
   * The member's display name AT ENROL TIME, kept so the cold-start chooser can tell two
   * beans apart on a shared device — before the pod is decrypted there is no roster to
   * look a name up in, and `label` is a device descriptor that is identical for everyone
   * who enrolled on this phone.
   *
   * Local registry only: never synced, never logged, never sent to telemetry. It is a
   * display hint and is deliberately NOT reconciled — rename a bean and the chooser shows
   * the old name until they re-enrol, which costs one confusing tap at most and saves a
   * background reconciliation job for a two-keys-on-one-device edge case.
   *
   * One clarification since #82: a record ADOPTED back from the keychain after a
   * reinstall has no name at all (nothing on the device knows it), and that ABSENT name
   * is backfilled once the roster is known. Filling in a missing name is not the same as
   * reconciling a stale one — a PRESENT name is still never overwritten.
   */
  memberName?: string;
  /**
   * WHERE this member's biometric blob lives in the OS keystore.
   *
   * `'per-member'` — the `${familyId}:${memberId}` address, used by everything enrolled
   * since #76. **Absent means the legacy address** (the bare `familyId`), which is how
   * every pre-#76 enrolment was stored, one per family.
   *
   * Recorded rather than inferred because inferring it is genuinely unsafe: counting the
   * family's records to guess who owns the legacy blob breaks the moment a second member
   * enrols, and probing addresses cannot distinguish "not mine" from "keystore hiccup".
   * A device-local, non-indexed field costs nothing and makes the question exact.
   */
  keystoreScheme?: 'per-member';
  createdAt: ISODateString;
  lastUsedAt?: ISODateString;
}

/**
 * RosterCacheMember - one person on the pre-decrypt login picker.
 *
 * The minimal projection of a FamilyMember that the person picker needs BEFORE the pod
 * is decrypted: who they are, how to draw their bean, and whether picking them leads to
 * a credential step. Deliberately excludes email, role, photos and every other doc field.
 */
export interface RosterCacheMember {
  id: UUID;
  name: string;
  color: string;
  gender?: Gender;
  ageGroup?: AgeGroup;
  /** Had a password/PIN hash at cache time — drives the green-dot/+ status glyph. */
  hasCredential: boolean;
  /**
   * Phase 4: had a doc-side passwordHash at cache time. Lets the prove engine
   * suppress the password method for PIN-only members on a COLD device without
   * any envelope I/O ("prove first, fetch second"). Absent on pre-Phase-4
   * entries — `null`/undefined means unknown → password stays offered.
   */
  hasPassword?: boolean;
}

/**
 * RosterCacheEntry - device-local roster for the pre-decrypt person picker.
 *
 * Registry DB (survives sign-out on trusted devices), one entry per family, refreshed on
 * every successful open. Same privacy class as `PasskeyRegistration.memberName`: device
 * local only — never synced, never logged, never sent to telemetry, and NEVER consulted
 * for authorization. It is display data; the credential records are the source of truth
 * for what this device can actually do. Cleared on untrusted sign-out, on
 * sign-out-and-clear, and on `deleteLocalFamily`.
 *
 * Part of the 2026-08-28 login rethink (docs/plans/2026-08-28-login-auth-rethink-pin-
 * recovery-kit.md): lets identity selection happen before any secret entry, unifying the
 * pod-unlock and member-picker login surfaces.
 */
export interface RosterCacheEntry {
  familyId: UUID; // keyPath
  familyName: string;
  /** Humans only, in roster order (adults oldest→youngest, then children). */
  members: RosterCacheMember[];
  cachedAt: ISODateString;
}

/**
 * DeviceUnlockRecord - a member's PIN-wrapped family key on THIS device (Phase 2 of the
 * 2026-08-28 login rethink). Registry DB, survives sign-out on trusted devices. The wrap
 * is AES-KW under HKDF(deviceSecret, info=PIN) — never derivable from the file alone, so
 * the Drive file stays brute-force-resistant exactly as before. FK MATERIAL: cleared on
 * untrusted sign-out, sign-out-and-clear, and deleteLocalFamily.
 */
export interface DeviceUnlockRecord {
  /** `${familyId}:${memberId}` (keyPath). */
  id: string;
  familyId: UUID;
  memberId: UUID;
  /** Enrol-time display hint — same privacy class as PasskeyRegistration.memberName. */
  memberName: string;
  /** Base64 AES-KW wrap of the family key. */
  wrappedFK: string;
  /** Base64 32-byte per-record HKDF salt. */
  hkdfSalt: string;
  /** Envelope keyId at wrap time — key rotation invalidates this record fail-closed (#117). */
  keyId: string;
  /** Doc-side member.pinVersion at wrap time — a mismatch after open prompts a re-wrap. */
  pinVersion: number;
  /**
   * Persisted (awaited) BEFORE the failure UI renders, so closing the tab between
   * attempts cannot reset the counter. Single writer: deviceUnlock.ts only.
   */
  failCount: number;
  /** 'hkdf' = non-extractable device CryptoKey; 'hkdf+pbkdf2' = extractable-bytes fallback. */
  kdf: 'hkdf' | 'hkdf+pbkdf2';
  createdAt: ISODateString;
}

/**
 * DeviceSecretRecord - the per-device 256-bit secret mixed into every PIN wrap. Stored
 * as a NON-EXTRACTABLE HKDF base CryptoKey via structured clone where supported;
 * `rawSecret` is the extractable fallback (flagged in telemetry, PIN additionally
 * stretched with PBKDF2). One per device, shared across families.
 */
export interface DeviceSecretRecord {
  id: 'device_secret';
  key?: CryptoKey;
  rawSecret?: string;
  kdf: 'hkdf' | 'hkdf+pbkdf2';
  createdAt: ISODateString;
}

/**
 * TrustedAutoOpenRecord — Phase 4 replacement for the plaintext `cachedFamilyKeys`.
 * The family key AES-KW-wrapped under HKDF(deviceSecret, salt,
 * info='beanies.family-trusted-auto-open-v1'). NO user secret in the derivation —
 * this is deliberately a TRUST wrap (silent open on a trusted device); the win over
 * plaintext is purely at-rest (a DB dump alone no longer yields the FK when the
 * device secret is a non-extractable CryptoKey). Registry store `trustedAutoOpen`.
 */
export interface TrustedAutoOpenRecord {
  familyId: UUID; // keyPath
  /** base64 AES-KW-wrapped family key. */
  wrapped: string;
  /** base64 HKDF salt. */
  salt: string;
  /** 'hkdf' (non-extractable secret) | 'hkdf+pbkdf2' (extractable-bytes fallback). */
  kdf: 'hkdf' | 'hkdf+pbkdf2';
  createdAt: ISODateString;
}

// PasskeySecret - PRF-wrapped family key stored in .beanpod envelope
export interface PasskeySecret {
  credentialId: string; // Which passkey credential created this
  memberId: UUID; // Which member this belongs to
  wrappedFamilyKey: string; // AES-KW wrapped family key
  hkdfSalt: string; // HKDF salt (base64)
  createdAt: ISODateString;
}

// Family member gender and age group for avatar selection
export type Gender = 'male' | 'female' | 'other';
export type AgeGroup = 'adult' | 'child';

// Date of birth (month and day required, year optional)
export interface DateOfBirth {
  month: number; // 1-12
  day: number; // 1-31
  year?: number;
}

// FamilyMember - Each family member has their own profile
export interface FamilyMember {
  id: UUID;
  name: string;
  /**
   * Alternate names this member is known by — chiefly the legal/full name(s) as written on
   * travel documents (e.g. "Jonathan Smith" for a member named "Johnny"). Used to match
   * AI-extracted itinerary passenger names to the right member, and learned automatically when
   * the user confirms a mapping in the travel-extract review. Stored normalized (see
   * `normalizePersonName`). Local-only — never transmitted. Absent = none.
   */
  aliases?: string[];
  /**
   * User-editable contact email. May be any address the user wants
   * displayed for this member; not required to match any specific
   * external account. Distinct from `googleAccountEmail`, which is
   * the OAuth-bound identity used for Google Drive sync.
   */
  email: string;
  /**
   * The Google account email this member is bound to for Drive sync.
   *
   * Set automatically the first time the member's own OAuth completes
   * successfully. Read-only via normal forms — to change, use the
   * explicit "switch Google account" flow in Settings, which forces a
   * fresh consent screen and updates this field only after the new
   * consent succeeds.
   *
   * NEVER overwritten silently. May be undefined for members created
   * before this field was introduced; backfilled lazily on each
   * member's own next successful token acquisition. Until then,
   * account assertion is skipped (fail-open) for that member.
   *
   * Distinct from `email` — see ADR / 2026-04-26 plan for the
   * two-email design rationale.
   */
  googleAccountEmail?: string;
  avatar?: string;
  /**
   * Optional user-uploaded avatar photo — takes precedence over `avatar`
   * (beanie variant) when set. Beanie variant remains the always-available
   * fallback path (missing / loading / unresolved). Added 2026-04 with The Pod.
   */
  avatarPhotoId?: UUID;
  gender: Gender;
  ageGroup: AgeGroup;
  dateOfBirth?: DateOfBirth;
  role: 'owner' | 'admin' | 'member';
  canViewFinances?: boolean;
  canEditActivities?: boolean;
  canManagePod?: boolean;
  /**
   * A CHILD may see Who Owns What. Absent reads as OFF for a child: that is the
   * retroactive default for every family that predates the field, so never
   * backfill it. Never stored for grown-ups or pets (derived for them by
   * `canMemberSeeWhoOwnsWhat` in `useMemberInfo`).
   */
  canViewWhoOwnsWhat?: boolean;
  color: string; // UI differentiation
  passwordHash?: string;
  /**
   * PBKDF2 hash of the member's 6-digit PIN, 'salt:hash' format (passwordService) —
   * the family-wide identity secret of the 2026-08-28 login rethink. Lives INSIDE the
   * encrypted doc, so a file-only attacker never sees anything guessable. Optional and
   * additive: passwordHash keeps working until Phase 4 retires it per family.
   */
  pinHash?: string;
  /**
   * Incremented on every PIN change. Device-unlock wraps record the version they were
   * created against; a mismatch after open prompts a re-wrap with the current PIN
   * (the stale device's OLD PIN keeps unlocking until then — the same bounded trust
   * window healStaleWrappedKey accepts for passwords).
   */
  pinVersion?: number; // PBKDF2 hash in "salt:hash" format
  requiresPassword: boolean; // true when member needs to set a password
  lastLoginAt?: ISODateString;
  /**
   * Which pod lineage generation this member's device had seen when it last
   * signed in. Written by `familyStore.updateMember` whenever a patch carries
   * `lastLoginAt`, so it costs ZERO additional changes in steady state — a
   * per-device heartbeat collection would write ~365 changes per device per
   * year into the very history the compaction threshold measures.
   *
   * ⚠️ POSITIVE EVIDENCE, and that shape is the whole point. "Refuse while any
   * device is on an old build" can never match, because an old build writes no
   * value at all. The soak gate instead REQUIRES a value from every recently
   * active member, so an absent one refuses. Self-healing: it appears the moment
   * that person opens a guard-honouring build.
   *
   * Known limit, accepted: this is per-MEMBER, not per-device, so someone with
   * an upgraded phone and a stale tablet reads as soaked. It is the second belt.
   */
  lineageEpoch?: number;
  /**
   * The app version that last wrote this row. DIAGNOSTICS ONLY — never
   * load-bearing in the soak gate, because it is absent on exactly the devices
   * the gate is about.
   */
  appVersion?: string;
  /**
   * When this member's device last failed to open the pod for want of memory.
   *
   * ⚠️ IT LIVES IN THE DOCUMENT, not in telemetry, and that is not a
   * preference: a CloudWatch query is not something a family's Settings page
   * can ask, and the device that hit the error is the one device that cannot
   * fix it. Written here, the family member who CAN act sees their pod read as
   * due — a real failure outranking the size heuristic.
   */
  podTooLargeSeenAt?: ISODateString;
  /**
   * True when this member is a pet. Pets count in the family roster and
   * can have favorites, allergies, and medications, but never receive an
   * invite, own permissions, or need a password. Added 2026-04.
   */
  isPet?: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

// Account - Bank accounts, credit cards, investments
export type AccountType =
  | 'checking'
  | 'savings'
  | 'credit_card'
  | 'investment'
  | 'crypto'
  | 'retirement_401k'
  | 'retirement_ira'
  | 'retirement_roth_ira'
  | 'retirement_bene_ira'
  | 'retirement_kids_ira'
  | 'retirement'
  | 'education_529'
  | 'education_savings'
  | 'cash'
  | 'loan'
  | 'other';

// Card network for credit_card account details (proper nouns — rendered via
// CARD_NETWORK_LABELS, never translated).
export type CardNetwork =
  'visa' | 'mastercard' | 'amex' | 'discover' | 'unionpay' | 'jcb' | 'other';

// Blockchain network for a crypto wallet (proper nouns — rendered via
// CRYPTO_CHAIN_LABELS, never translated).
export type CryptoChain = 'ethereum' | 'bitcoin' | 'solana' | 'polygon' | 'other';

// A single labelled PUBLIC crypto wallet on a crypto account. Reference info
// only — NEVER a seed phrase or private key (those wait for the secrets module).
export interface CryptoWallet {
  id: UUID; // stable key for v-for + Automerge identity
  label: string;
  address: string;
  chain?: CryptoChain;
}

// Form-state shape for the account-details tier. Decouples the input layer
// (strings, always-present keys) from the persisted layer (optional, coerced).
// Bridged to/from `Account` by extractAccountDetails / buildAccountDetailsPatch
// in `utils/accountDetails.ts`. `savingsInterestRate` persists to its OWN
// `Account.savingsInterestRate` field (never the loan `interestRate`).
export interface AccountDetails {
  accountNumber: string;
  onlineBankingUrl: string;
  onlineBankingUserId: string;
  notes: string;
  routingNumber: string;
  iban: string;
  swiftBic: string;
  savingsInterestRate?: number;
  cardNetwork: CardNetwork | '';
  cardLast4: string;
  cardExpiry: string;
  creditLimit?: number;
  statementDay?: number;
  paymentDueDay?: number;
  wallets: CryptoWallet[];
}

export interface Account {
  id: UUID;
  memberId: UUID; // Primary owner — drives net-worth attribution, grouping, and member filtering.
  // Additional (joint) owners — DESCRIPTIVE ONLY. Not wired into net-worth,
  // grouping, or member filtering (the primary owner remains authoritative, so a
  // joint balance is never double-counted). Empty/absent = solely owned.
  coOwnerIds?: UUID[];
  // Who this account is for (e.g. a child's college fund, a spouse's ISA).
  // Descriptive only; shown on savings/investment/education/retirement types.
  forMemberIds?: UUID[];
  name: string;
  icon?: string; // Emoji icon (e.g. "🏦")
  type: AccountType;
  currency: CurrencyCode;
  balance: number;
  institution?: string;
  institutionCountry?: string;
  isActive: boolean;
  includeInNetWorth: boolean;

  // Account details (optional reference info — see docs/plans/2026-08-05-account-details-more-section.md).
  // The non-secret tier: identifying/reference info only. Access credentials
  // (passwords, PIN, CVV, full PAN, seed phrases) are NOT stored here — they
  // wait for a future secrets module with per-member private encryption.
  // All flat (top-level) so the repo's delete-on-undefined update works.
  accountNumber?: string; // full account number (bank); hidden for cash + crypto + credit cards
  onlineBankingUrl?: string;
  onlineBankingUserId?: string;
  notes?: string;
  routingNumber?: string; // routing / sort code (checking/savings)
  iban?: string; // (checking/savings)
  swiftBic?: string; // (checking/savings)
  savingsInterestRate?: number; // savings APY — SEPARATE from the loan `interestRate` field so the two can never collide on a type change (savings/loan both once wrote `interestRate`, corrupting a loan's rate)
  cardNetwork?: CardNetwork; // (credit_card)
  cardLast4?: string; // last 4 digits ONLY — never the full PAN (credit_card)
  cardExpiry?: string; // "MM/YY" (credit_card)
  creditLimit?: number; // account currency (credit_card)
  statementDay?: number; // 1..31 (credit_card)
  paymentDueDay?: number; // 1..31 (credit_card)
  wallets?: CryptoWallet[]; // labelled public wallets (crypto)

  linkedAssetId?: UUID; // Links a loan account to its source asset
  interestRate?: number; // Annual interest rate (LOAN accounts only — savings use `savingsInterestRate`)
  monthlyPayment?: number; // Monthly payment amount (loan accounts only)
  loanTermMonths?: number; // Loan term in months (loan accounts only)
  loanStartDate?: ISODateString; // Loan start date (loan accounts only)
  payFromAccountId?: UUID; // Account to pay from for linked recurring payment
  linkedRecurringItemId?: UUID; // Auto-created recurring payment item
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

// Transaction - Income and expenses
export type TransactionType = 'income' | 'expense' | 'transfer' | 'balance_adjustment';

/** Metadata attached to `balance_adjustment` transactions. Never set for other types. */
export interface BalanceAdjustmentMeta {
  delta: number; // signed; positive = credit, negative = debit
  updatedBy: UUID; // FamilyMember.id who initiated the adjustment
}

export interface Transaction {
  id: UUID;
  accountId: UUID;
  toAccountId?: UUID; // For transfers: the destination account
  // For transfers ONLY: the amount credited to the destination account, in the
  // destination account's currency. Equals `amount` when source and destination
  // share a currency; the converted value otherwise. The store is the sole
  // authority for this field and only recomputes it when a conversion input
  // (amount / source currency / destination) changes, so unrelated edits never
  // drift the destination. Undefined for all non-transfer types. Read as
  // `toAmount ?? amount`.
  toAmount?: number;
  activityId?: UUID; // Link transaction to an activity
  loanId?: UUID; // Link transaction to an asset loan (by asset ID) or loan account (by account ID)
  loanInterestPortion?: number; // Interest portion from amortization calculation
  loanPrincipalPortion?: number; // Principal portion from amortization calculation
  goalId?: UUID; // Link transaction to a goal for progress tracking
  goalAllocMode?: 'percentage' | 'fixed'; // How to compute allocation
  goalAllocValue?: number; // 20 for 20%, or 200 for $200 fixed
  goalAllocApplied?: number; // Actual amount credited to goal (after guardrail)
  /**
   * Worker-derived (#117 writer flip), like `goalAllocApplied` and the loan portions: set by
   * the transaction cascade when the row's balance movements landed as Counter increments,
   * absent when they were absolute writes (or written by a build without the stamp). Main never
   * sets or clears it; the recurring duplicate sweep reads it to decide, per duplicate group,
   * whether a merge-born duplicate's effects are reversed.
   */
  balanceEffect?: 'counter';
  type: TransactionType;
  amount: number;
  currency: CurrencyCode;
  category: string;
  date: ISODateString;
  description: string;
  recurringItemId?: UUID; // Links to source RecurringItem if auto-generated
  adjustment?: BalanceAdjustmentMeta; // only set when type === 'balance_adjustment'
  isReconciled: boolean;
  // ── Statement import provenance (#107). All optional and additive: a row typed by hand
  // carries none of them, and an older client that does not know them keeps them on edit
  // (the repository only deletes keys explicitly set to `undefined`).
  /** The bank's raw line text, shown as "on your statement as". Never overwrites `description`. */
  statementDescription?: string;
  /** Identifies the statement line this row came from or absorbed. A later import that computes
   *  the same fingerprint shows the line as already added. See `utils/statement/fingerprint.ts`. */
  importFingerprint?: string;
  /** Groups the rows written by one import run. */
  importId?: UUID;
  importSource?: StatementImportSource;
  /** The statement period, `YYYY-MM-DD` both ends. */
  importPeriod?: { from: string; to: string };
  /**
   * The recurring DUE date (`YYYY-MM-DD`) this row stands for, when it is dated differently (#107):
   * a statement line merged into a projected instance is written on the day the bank took the
   * money, not the day it was due. The recurring processor treats this due date as materialised,
   * so it never adds a second instance beside it. Exact per due date, so a weekly item's other
   * instances in the month are unaffected.
   */
  recurringDueDate?: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** Where an imported statement came from. Provenance only; the document itself is never kept. */
export type StatementImportSource = 'pdf' | 'image' | 'csv' | 'text';

// RecurringItem - Template for generating recurring transactions
export type RecurringFrequency = 'daily' | 'monthly' | 'yearly';

export interface RecurringItem {
  id: UUID;
  accountId: UUID; // Links to Account (and thus FamilyMember)
  type: 'income' | 'expense';
  amount: number;
  currency: CurrencyCode;
  category: string;
  description: string;
  frequency: RecurringFrequency;
  dayOfMonth: number; // 1-28 for monthly/yearly
  monthOfYear?: number; // 1-12, only for yearly frequency
  startDate: ISODateString;
  endDate?: ISODateString;
  goalId?: UUID; // Link to a goal for progress tracking
  goalAllocMode?: 'percentage' | 'fixed'; // How to compute allocation
  goalAllocValue?: number; // 20 for 20%, or 200 for $200 fixed
  loanId?: UUID; // Link to an asset loan or loan account for auto-amortization
  activityId?: UUID; // Link to a family activity for fee tracking
  lastProcessedDate?: ISODateString;
  isActive: boolean;
  /**
   * Canonical unified recurrence rule (#70). When present it is the SOLE
   * authority; when absent, the legacy `frequency`/`dayOfMonth`/`monthOfYear`
   * fields are read through `resolveTransactionRule` (adapters.ts). New/edited
   * items write this; existing items keep running the legacy path until re-saved.
   */
  rule?: RecurrenceRule;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

// Display transaction — extends Transaction with projection metadata for UI
export type DisplayTransaction = Transaction & { isProjected?: boolean };

// Asset - Property, vehicles, valuables
export type AssetType =
  | 'real_estate'
  | 'vehicle'
  | 'boat'
  | 'jewelry'
  | 'electronics'
  | 'equipment'
  | 'art'
  | 'collectible'
  | 'other';

// Loan details for assets with financing
export interface AssetLoan {
  hasLoan: boolean;
  loanAmount?: number; // Original principal
  outstandingBalance?: number; // Current amount owed
  interestRate?: number; // Annual percentage
  monthlyPayment?: number;
  loanTermMonths?: number;
  lender?: string;
  lenderCountry?: string;
  loanStartDate?: ISODateString;
  payFromAccountId?: UUID; // Account to pay from for linked recurring payment
  linkedRecurringItemId?: UUID; // Auto-created recurring payment item
}

export interface Asset {
  id: UUID;
  memberId: UUID;
  type: AssetType;
  name: string;
  purchaseValue: number;
  currentValue: number;
  purchaseDate?: ISODateString;
  currency: CurrencyCode;
  notes?: string;
  includeInNetWorth: boolean;
  loan?: AssetLoan;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

// Goal - Savings targets
export type GoalType =
  | 'savings'
  | 'debt_payoff'
  | 'investment'
  | 'purchase'
  | 'vacation'
  | 'vehicle'
  | 'home'
  | 'education'
  | 'emergency';
export type GoalPriority = 'low' | 'medium' | 'high' | 'critical';

export interface Goal {
  id: UUID;
  memberId?: UUID | null; // null = family-wide goal
  name: string;
  type: GoalType;
  targetAmount: number;
  currentAmount: number;
  currency: CurrencyCode;
  deadline?: ISODateString;
  priority: GoalPriority;
  isCompleted: boolean;
  notes?: string;
  manualContributions?: GoalManualContribution[];
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * Append-only audit entries for user-initiated contributions to a goal
 * (quick-contribute modal, or `currentAmount` edits through GoalModal).
 * Automated contributions flow through Transaction rows with `goalId` set
 * and are NOT written here.
 */
export interface GoalManualContribution {
  id: UUID;
  amount: number; // signed: positive = progress, negative = reversal
  at: ISODateString; // full ISO timestamp
  updatedBy: UUID; // FamilyMember.id
  note?: string; // optional user-provided context
}

// Budget - Monthly spending plan
export type BudgetMode = 'percentage' | 'fixed';

export interface BudgetCategory {
  categoryId: string; // references EXPENSE_CATEGORIES[].id
  amount: number; // planned monthly amount
}

export interface Budget {
  id: UUID;
  memberId?: UUID; // null = family-wide budget
  mode: BudgetMode;
  totalAmount: number; // for fixed: the cap; for percentage: calculated
  percentage?: number; // only for percentage mode (e.g., 68 = 68%)
  currency: CurrencyCode;
  categories: BudgetCategory[];
  isActive: boolean;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * A repeating to-do's schedule. Structurally a `ResolvedRule`
 * (services/recurrence/adapters): the anchor rides with the rule, and both are
 * always written together.
 */
export interface TodoRepeat {
  rule: RecurrenceRule;
  /** YYYY-MM-DD: the picker's start date when the rule was set. */
  anchor: ISODateString;
}

/**
 * One handled occurrence of a repeating to-do. Keyed by `date` (`KEY_FIELDS.repeatLog`), so a
 * concurrent append on two devices merges. Only `done` and `skipped` are stored: a "missed"
 * occurrence is derived on read (`recentOccurrences`), never written.
 */
export interface TodoRepeatLogEntry {
  /** YYYY-MM-DD: the occurrence's due date (the identity key). */
  date: ISODateString;
  outcome: 'done' | 'skipped';
  /** The member who completed or skipped it. */
  by?: UUID;
  /** When it was handled (full ISO timestamp). */
  at: ISODateString;
}

// Todo item - Family task management
export interface TodoItem {
  id: UUID;
  title: string;
  description?: string;
  /** @deprecated Use assigneeIds instead */
  assigneeId?: UUID;
  assigneeIds?: UUID[]; // FK to FamilyMember(s) — who should do it
  dueDate?: ISODateString; // ISO date (no time = untimed task)
  dueTime?: string; // HH:mm
  /** "Someday / maybe" — an open, deliberately unscheduled, no-commitment item. When true, dueDate/dueTime are cleared. */
  someday?: boolean;
  completed: boolean;
  completedBy?: UUID; // FK to FamilyMember
  completedAt?: ISODateString;
  createdBy: UUID; // FK to FamilyMember
  createdAt: ISODateString;
  updatedAt: ISODateString;
  // Helpful Hints (#40) — present only on auto-generated hint to-dos; absent on
  // manual to-dos (mirrors the Transaction.recurringItemId auto-generated marker).
  hintType?: HelpfulHintType; // marker + type; presence ⟹ this is a hint
  hintKey?: string; // stable dedup key, survives CRDT merge: `${hintType}:${scopeId}:${eventDateISO}`
  hintEventDate?: ISODateString; // the real event date (birthday/party/trip start) — expiry + display
  hintAcknowledged?: boolean; // "kept" → permanent, exempt from expiry + master-off cleanup
  /**
   * The activity this to-do was saved alongside (a magic beans shared result). A SOFT
   * reference: nothing unlinks it when the activity is deleted (here or on another device),
   * so every reader resolves it against `activityStore` and ignores a miss.
   */
  activityId?: UUID;
  /**
   * The session of a repeating activity this links to. Absent = the whole activity. Set only
   * when the link targets a repeating series' generated session. Always written together with
   * the id (see `utils/activityLinks.ts`).
   */
  activityDate?: ISODateString; // YYYY-MM-DD
  /** Present only on a repeating to-do: one rolling record whose `dueDate` follows the rule. */
  repeat?: TodoRepeat;
  /**
   * Repeating to-dos only: parents see this child's routine every time, not only when missed.
   * Absent = off. Inert (kept) when the repeat is turned off; written only by
   * `todoStore.setNotifyParents` (adults only). On a card to-do it mirrors
   * `CardReminder.notifyParents`.
   */
  notifyParents?: boolean;
  /**
   * A repeating to-do's handled occurrences: the newest `REPEAT_LOG_KEEP`
   * (`utils/todoRecurrence`), keyed by `date`. "Missed" is derived, never stored. Seeded as
   * `[]` whenever a series starts, so a concurrent first append merges.
   */
  repeatLog?: TodoRepeatLogEntry[];
  /**
   * #123 Phase B: a SOFT reference to the responsibility card whose reminder made this to-do.
   * Written once at creation and never changed (a different card means a different to-do).
   */
  cardId?: string;
  /** #123 Phase B: the card part this to-do belongs to (`'main'` for a single card). Immutable. */
  cardPartKey?: string;
  /**
   * "Show from" (one-off only): `YYYY-MM-DD`, the day the to-do starts showing on the daily
   * briefing, the Nook, the wall and the widget. Absent = no start date. Never hides it on or
   * after the due date, ignored on a repeating or undated to-do, and a malformed value reads
   * as "right away". Written only through `showRulePatch` (`utils/todoPlate`).
   */
  showFrom?: ISODateString;
  /**
   * `'due'` = only from the due date; `'now'` = right away. Absent = the default for its kind:
   * `'due'` for a repeating to-do, `'now'` for a one-off. Written only through `showRulePatch`.
   */
  showOn?: 'now' | 'due';
  /**
   * Repeating only: start showing this many days (a whole number, 1-30) before each due date.
   * Ignored on a one-off and when out of range. Written only through `showRulePatch`.
   */
  showLeadDays?: number;
}

/** Helpful Hints (#40) — the closed set of rule-based hint triggers. */
export type HelpfulHintType =
  | 'birthday-present' // member birthday −14d, adults excl. birthday person
  | 'birthday-party-gift' // 'birthday' activity −2d, attendees
  | 'celebration-gift' // other Party-group −2d, attendees
  | 'anniversary-plan' // 'anniversary' −14d
  | 'trip-packing' // trip −2d, travellers
  | 'trip-documents' // trip −7d, travellers
  | 'occasion-heads-up' // Occasions (not anniversary) −7d, rememberers
  | 'occasion-milestone'; // round birthday/anniversary with a year −30d, rememberers

export type CreateTodoInput = Omit<TodoItem, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateTodoInput = Partial<Omit<TodoItem, 'id' | 'createdAt' | 'updatedAt'>>;

/** User-selectable sort order for the Family To-Do list (page-level). */
export type TodoSort = 'newest' | 'oldest' | 'dueDate';

// Beanie Lists (#33) — categorized family checklists (named bundles of items,
// distinct from individual To-Dos). Gated behind the `familyLists` dev flag.
export type ListCategory =
  'home' | 'out' | 'kids' | 'health' | 'celebrations' | 'people' | 'trips' | 'projects' | 'me';
export type ListLifecycle = 'oneoff' | 'recurring';
export type ListFrequency = 'daily' | 'weekly' | 'monthly';

export interface FamilyListItem {
  id: UUID;
  title: string;
  completed: boolean;
  completedBy?: UUID; // FK to FamilyMember
  completedAt?: ISODateString;
}

/**
 * One item's state at the moment a recurring list's cycle ended (#cycle-history).
 *
 * Deliberately terse — every byte here is permanent (ADR-032: history is never
 * truncated) — but NOT cryptic. Single-letter keys (`t`/`d`) were rejected: they save a
 * few percent of this feature's annual growth in exchange for a `.beanpod` nobody can
 * read during a support incident, and a `t` field in a codebase where `t` is the i18n
 * function everywhere else. What IS omitted is what costs and buys nothing: no item id
 * (nothing references it) and no per-item timestamp (the cycle's own dates are the
 * timeline).
 */
export interface ListCycleMark {
  /** The title as it read that cycle — history must not change when a list is renamed. */
  title: string;
  done: boolean;
  /** Who ticked it, where recorded. Absent on an unticked item. */
  by?: UUID;
}

/**
 * The authenticated record that a member was REMOVED from the family (tracker #77).
 *
 * Lives in the encrypted doc — so the family key authenticates it and Automerge merges it
 * per member — rather than in the unauthenticated envelope. It is the ONE fact the app
 * uses to tell "this member was removed" apart from "this member is absent from a roster
 * that has not finished loading", which is why every DESTRUCTIVE step (evicting a device's
 * credentials, clearing a family from a device) keys on it and never on roster absence.
 *
 * Keyed by the removed member's id. Write-once, never deleted: a removed id never comes
 * back (re-adding the person creates a new member with a new id).
 */
export interface RemovedMember {
  /** The removed member's id. */
  id: UUID;
  removedAt: ISODateString;
  /** Who removed them; null when it could not be determined. */
  removedByMemberId: UUID | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * A finished cycle of a recurring list.
 *
 * Written ONCE at rollover with a single `set` and NEVER patched — retention deletes it
 * outright rather than rewriting it. Write-once is load-bearing: it is why two devices
 * archiving the same cycle converge on one record with one intact `items` array, and why
 * there is no delete-vs-update resurrection hazard. Do not add an update path.
 */
export interface ListCycle {
  /**
   * `${listId}:${endedOn}` — DETERMINISTIC. Re-running the rollover overwrites rather
   * than duplicating, and two devices waking at the same midnight converge on one record.
   * NEVER parse this id: `listId` and `endedOn` are their own fields precisely so no
   * consumer has to split a string.
   */
  id: string;
  listId: UUID;
  /** ymd — the previous `lastResetDate`. */
  startedOn: ISODateString;
  /** ymd — the rollover day. Drives banding, sort and expiry. */
  endedOn: ISODateString;
  // Denormalised for display: renaming a list must not retroactively rename its history,
  // and the archive must stay readable after the parent list is gone.
  title: string;
  emoji: string;
  category: ListCategory;
  /** The first assignee at archive time (what older builds read). */
  ownerId: UUID;
  /**
   * Everyone the list was for at archive time, `ownerId` first. Absent on cycles archived by
   * older builds; read only through `listAssignees` (`utils/assignees`).
   */
  assigneeIds?: UUID[];
  done: number;
  total: number;
  /** Required. A cycle always carries its marks; there is no summary tier. */
  items: ListCycleMark[];
  /**
   * Wall-clock write time, kept ALONGSIDE `endedOn` so a record with ONE corrupt or
   * truncated date is still provably un-expired by the other. A malformed-record guard,
   * not a wrong-clock guard: both fields come from the same device clock.
   */
  createdAt: ISODateString;
  /** Always equals `createdAt` — a cycle is never updated. Present only so the record
   *  matches every other collection's shape. Nothing reads it. */
  updatedAt: ISODateString;
}

// Who Owns What (#109) — the family responsibility deck. The built-in cards are static
// (`src/constants/responsibilityCards.ts`); only the family's decisions about them are
// stored. Read and write these ONLY through `responsibilityStore` / the pure builders in
// `src/utils/responsibilityOps.ts`; every write surface is `responsibilityRepository.ts`.

/** How a card's work is divided: one holder, one part per current child, or free-text parts. */
export type CardSplitMode = 'single' | 'child' | 'label';

/**
 * One holdable part of a card. `key` is `'main'` for a single card, the child's member id
 * for a child split, or a generated id for a label split (never the label text, so a
 * rename keeps the part's history).
 */
export interface CardPart {
  key: string;
  /** Label splits only: the family's own text, e.g. "upstairs". */
  label?: string;
  /** Absent = nobody holds this part yet (the card is waiting). */
  holderId?: UUID;
}

/**
 * A family's decision about one card. The id is the static card id for a built-in card
 * (DETERMINISTIC, so two devices keeping the same card converge on one record) or
 * `custom-<uuid>` for a card the family made. Every write carries the whole target state and
 * lands key by key (`responsibilityRepository`: a patch that deletes dropped keys and creates
 * a missing card from every key), so a record is never partial and never replaced whole.
 */
export interface ResponsibilityCardState {
  id: string;
  status: 'kept' | 'skipped';
  splitMode: CardSplitMode;
  /** `single` → `[{ key: 'main' }]`; `child` → keyed by child id; `label` → label parts. */
  parts: CardPart[];
  /** The family's own "done looks like" line; absent = the card's default. */
  doneOverride?: string;
  /** Custom cards only. Built-in cards keep their static name, emoji and category. */
  custom?: { name: string; emoji: string; category: ListCategory };
  /**
   * #123: the card's reminders, keyed by part key (`'main'` | child id | `label-<uuid>`).
   * Card-level on purpose, never on `CardPart`: every deal/skip/save (an old client's too)
   * rebuilds `parts` from key/label/holder only and would drop a field stored there. Read
   * only through `resolveDeck` (`ResolvedPart.reminder`), which ignores malformed and orphan
   * entries. Absent = no reminder on any part.
   */
  reminders?: Record<string, CardReminder>;
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * #123: a reminder on one card part. It becomes ONE rolling to-do assigned to the part's
 * holder (`utils/cardReminders.ts`). No end, like a list reset.
 */
export interface CardReminder {
  /** The to-do title and the Nook line. Always stored (filled with the card name when left
   *  blank) so no device ever translates it. */
  say: string;
  cadence: Cadence;
  /** HH:mm; absent = all-day. */
  time?: string;
  /** YYYY-MM-DD: the picker's start date when the cadence was set. Fixed, never moved by a roll. */
  anchor: ISODateString;
  /**
   * Parents see the holder's reminder every day, not only when missed. Propagated to the card
   * to-do by `CARD_MANAGED_FIELDS`.
   */
  notifyParents?: boolean;
}

/**
 * One change of holder on one card part. WRITE-ONCE advisory history: card state is the
 * truth, and a move whose `toId` no longer holds the part (lost to a concurrent write) is
 * ignored. Id = `moveId(cardId, partKey, at)` from `responsibilityOps.ts`, nowhere else.
 */
export interface ResponsibilityMove {
  id: string;
  cardId: string;
  partKey: string;
  partLabel?: string;
  /** Absent = the part had nobody (a first deal). */
  fromId?: UUID;
  /** Absent = the part was cleared back to nobody. */
  toId?: UUID;
  byId?: UUID;
  at: ISODateString;
}

/**
 * A record in the check-in log, WRITE-ONCE with its own id (`newCheckInId`). Two kinds:
 *  - `'checkin'` (or no `kind`, for records written before the field existed): a finished
 *    family check-in with its outcome counts.
 *  - `'start'`: the start of a check-in cycle, written in the same batch as the write that
 *    first puts something in an empty deck (`withCycleStart`). Counts are zero.
 * The next check-in is due rhythm weeks after the latest record of EITHER kind.
 */
export type ResponsibilityCheckInKind = 'start' | 'checkin';

export interface ResponsibilityCheckIn {
  id: string;
  /** Absent = `'checkin'`. */
  kind?: ResponsibilityCheckInKind;
  /** When the check-in was finished, or the cycle started. */
  completedAt: ISODateString;
  byId?: UUID;
  /** No Issues answers (named before the 2026-09-28 rename; kept for old records). */
  stillWorks: number;
  /** We've Talked answers; equals `talkedIds.length` when the list is present. */
  talkAbout: number;
  redealt: number;
  dealtNow: number;
  /**
   * Cards answered We've Talked (shown in each card's history). Optional: absent on records
   * from before 2026-09-28 and when empty. Read only through `checkInCardIds`.
   */
  talkedIds?: string[];
  /** Cards answered Save for Next Time: they open the next check-in. Read via `checkInCardIds`. */
  savedIds?: string[];
}

// The choreboard (#146). Chores are their own feature, separate from Beanie Lists. Read and
// write them ONLY through `choreStore` and the pure rules in `src/utils/chores.ts`; every write
// surface is `choreRepository.ts`. Plan: `~/projects/beanies-ops/docs/plans/2026-11-13-the-choreboard.md`.

/** The four fixed times of day a chore belongs to. Ordered by `CHORE_BLOCKS` in `utils/chores`. */
export type ChoreBlock = 'morning' | 'afternoon' | 'evening' | 'anytime';

/**
 * One chore: ONE task for one or more beans, in one block, repeating every day or on chosen
 * weekdays. A definition only; "done today" is never stored here, it is derived from
 * `ChoreMark`s, so nothing is written at midnight.
 */
export interface Chore {
  id: UUID;
  title: string;
  emoji: string;
  /** Card-art key (`public/brand/cards/`) when a starter chore has art. */
  illustration?: string;
  /** One or more people; never empty. Each assignee has their own tick. */
  assigneeIds: UUID[];
  block: ChoreBlock;
  /** Weekdays 0-6 (0 = Sunday). Absent or empty = every day. */
  days?: number[];
  /**
   * When `days` last changed (stamped by `choreStore.updateChore`). Days before it are not judged
   * by the new weekdays: the Chores Done board leaves an un-ticked chore out of them.
   */
  daysChangedAt?: ISODateString;
  /** Keep Parents Posted, same flag and rules as lists and to-dos. */
  notifyParents?: boolean;
  sortOrder: number;
  /** Which starter set seeded it (analytics, dedupe). */
  starterKey?: string;
  /**
   * Stars and rewards (#148): what one tick of this chore earns, 1 to 5. Absent = 1. Read ONLY
   * through `starsOf` in `utils/choreStars.ts`, which rounds and clamps anything stored.
   */
  stars?: number;
  createdBy: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * `'done'`: a bean ticked a chore that day. `'celebrated'`: a bean's block celebration played,
 * or (ref `'reward'`, dated the week's first day) their weekly reward's achieved banner (#148).
 */
export type ChoreMarkKind = 'done' | 'celebrated';

/**
 * One fact about one bean on one chore day. FLAT and WRITE-ONCE: a tick is a `set` of a
 * deterministic id (`choreMarkId`), so two devices that tick the same chore converge on one
 * record, and two devices that each make a bean's FIRST tick of the day offline keep both. An
 * untick is a `remove`. Never patched. Old marks are deleted by the retention sweep.
 * `createdAt` / `updatedAt` are stamped by the repository, so there is no separate `at`.
 */
export interface ChoreMark {
  /** `${kind}:${memberId}:${date}:${ref}`, from `choreMarkId` only. Never parse it. */
  id: string;
  kind: ChoreMarkKind;
  memberId: UUID;
  /** YYYY-MM-DD, the chore day (from the one chore clock). */
  date: ISODateString;
  /** `'done'`: the chore id. `'celebrated'`: the block, or `'reward'` (`REWARD_MARK_REF`, #148). */
  ref: string;
  /** Who is credited with the tick. */
  by: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** The family's start hours (HH:mm) for the three timed blocks. Anytime has no hours. */
export interface ChoreBlockStarts {
  morning: string;
  afternoon: string;
  evening: string;
}

// Stars and rewards for chores (#148). Read and write them ONLY through `starStore` and the pure
// rules in `src/utils/choreStars.ts`; every write surface is `starRepository.ts`. Plan:
// `~/projects/beanies-ops/docs/plans/2026-11-16-stars-and-rewards-for-chores.md`.

/**
 * The family's stars and rewards settings (`Settings.choreRewards`). Absent and `{ on: false }`
 * both mean off (greg, 2026-11-16: there is no "decided no" state). Only `on` is required. Never read directly: every reader goes
 * through `rewardsOf(settings)`, which fills the defaults and clamps `barPct`.
 */
export interface ChoreRewards {
  on: boolean;
  /**
   * Local YYYY-MM-DD the feature was last turned on (stamped on every turn-on from off), so the
   * weeks while it was off are never frozen or counted.
   */
  startedOn?: ISODateString;
  /** A weekly reward is set. Absent = false. */
  weeklyOn?: boolean;
  title?: string;
  emoji?: string;
  /** The share of a full week's stars the weekly reward needs: 50 to 100 in steps of 5. Absent = 100. */
  barPct?: number;
}

/**
 * An extra credit award (#148): one per entity, family-wide, every child counts toward it on
 * their own. Created whole, edited with a based patch. "Achieved" is never stored: it is derived
 * from the weeks (`awardProgress`).
 */
export interface ChoreAward {
  id: UUID;
  title: string;
  emoji: string;
  /** `week`: this week's stars only, every week. `saved`: counts across weeks until achieved. */
  kind: 'week' | 'saved';
  /** The price's unit: full weeks (one decimal) or stars (a whole number). */
  unit: 'weeks' | 'stars';
  price: number;
  /** Saved only: the count starts again the week after each achieved week. Absent = one time. */
  repeats?: boolean;
  /**
   * The kids it is for. Absent (or empty) = every kid who earns stars, including one who joins
   * later; a grown-up who picks every kid stores it absent. Written whole with the award. Read
   * only through `awardIsFor` (`utils/choreStars.ts`), which ignores an id that is no longer a
   * kid. The weekly reward is always for every kid.
   */
  memberIds?: UUID[];
  /**
   * One-time Saved Up only (#163): what happens after a child reaches it. Absent = it leaves the
   * board on its own once the week it was achieved in has ended (every reward made before this
   * field existed reads that way, with no migration); `'given'` = it stays as Achieved until a
   * grown-up marks it as given for that child. Read through `awardHasLeft` (`utils/choreStars.ts`).
   */
  afterAchieved?: 'given';
  /**
   * One-time Saved Up only (#163): child id → the chore day (`YYYY-MM-DD`) it left the board for
   * good for that child: the day a grown-up marked it as given, or the achieved day when a switch
   * to "stays until given" recorded a child it had already left. It means "left the board for
   * good", NOT "handed over": a child recorded by a switch was never given anything, so no later
   * feature should read it as a handover. The name is deliberately specific, because the merge
   * and string registries (`MERGE_FIELDS`, `SCALAR_FIELDS`) are keyed by bare field name for
   * every collection. Created empty with the award, merged per key, a key added only through
   * `starRepository`'s `patchLeftBoard` and removed only by the mark's Undo; never part of a plain
   * edit. Read only through `leftBoardMarks`. A field name in the document is permanent.
   */
  leftBoardOn?: Record<UUID, ISODateString>;
  /** YYYY-MM-DD, the first day of the week it counts from. */
  weekStart: ISODateString;
  createdBy: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** A grown-up's bonus (positive `stars`) or take-back (negative) for one child on one chore day. */
export interface ChoreStarGift {
  id: UUID;
  /** The child. */
  memberId: UUID;
  /** YYYY-MM-DD, the local chore day it was given. */
  date: ISODateString;
  /** Positive = bonus, negative = taken back. */
  stars: number;
  /** The grown-up. */
  by: UUID;
  /** Optional for a bonus, required for a take-back. */
  note?: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * One child's CLOSED week, frozen (#148): the only star record that outlives mark retention.
 * WRITTEN WHOLE (a `set`), never patched: `days` is positional, and a per-item patch from two
 * devices could merge to eight days. Do not add an update path. Built only by `planWeekClose`.
 */
export interface ChoreWeek {
  /** `${memberId}:${weekStart}`, from `choreWeekId` only. Never parse it. */
  id: string;
  memberId: UUID;
  /** YYYY-MM-DD, the week's first day. */
  weekStart: ISODateString;
  /** Chores done of due over the week's counted days. */
  done: number;
  due: number;
  /** Stars from chores. */
  stars: number;
  /** Net of the week's gifts (may be negative). */
  bonus: number;
  /** What a full week was worth for this child that week. */
  full: number;
  /** Stars the weekly reward needed that week; 0 = no weekly reward. */
  bar: number;
  /** Seven numbers: chore stars per day from `weekStart`. */
  days: number[];
  /** The day the weekly reward was reached, when it was. */
  hitOn?: ISODateString;
  /**
   * The child's RAW `done` marks on the week's counted days when written (every mark, whether
   * or not its chore still exists). With `bonus`, the re-settle detector.
   */
  marks: number;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * A named family checklist. The fields below are split by lifecycle —
 * read them ONLY through the predicates in `@/utils/listLifecycle.ts`, never
 * via inline `lifecycle === …` checks, so the rule lives in one place:
 *   - one-off:   `dueDate?`, plus filing audit `completed`/`completedBy`/`completedAt`
 *   - recurring: `frequency` (required), `lastResetDate`, `cycleCelebrated`;
 *                `completed` stays false (recurring lists are never filed)
 * `dueDate` and `frequency` are mutually exclusive (enforced in the modal +
 * the store input builders).
 */
export interface FamilyList {
  id: UUID;
  title: string;
  emoji: string;
  category: ListCategory;
  /**
   * The first assignee, kept equal to `assigneeIds[0]` so older builds (which read only this)
   * keep a valid owner. No per-item assignees.
   */
  ownerId: UUID;
  /**
   * Everyone the list is for, `ownerId` first. Absent on lists written by older builds (they
   * read as `[ownerId]`). Read only through `listAssignees` and written only through
   * `toListAssigneePayload` (`utils/assignees`), which keeps the pair in step.
   */
  assigneeIds?: UUID[];
  items: FamilyListItem[]; // flat (no sub-sections)
  lifecycle: ListLifecycle;
  dueDate?: ISODateString; // one-off only
  /**
   * @deprecated (#70) Legacy reset cadence — read only through
   * `resolveListRule`. Now a SHADOW of `cadence`, written for pre-#70 clients
   * and only when the cadence is exactly expressible in this three-value enum;
   * a recurring list can therefore legitimately have `cadence` and NO
   * `frequency` (an old client then never resets it, which is the safe
   * direction — see `listShadowFromCadence`).
   */
  frequency?: ListFrequency; // recurring only
  /**
   * Canonical reset cadence (#70). Authoritative when present. A bare
   * `Cadence`, not a `RecurrenceRule`: a reset genuinely has no end.
   */
  cadence?: Cadence;
  /**
   * Parents see this child's routine every time, not only when missed. Acts on recurring lists only
   * (kept, inert, on a one-off); written only by `listStore.setNotifyParents` (adults only).
   */
  notifyParents?: boolean;
  /**
   * "Show from" (one-off only): `YYYY-MM-DD`, the day the list starts showing on the daily
   * briefing, the Nook, the wall and the widget. Absent = no start date. Never hides it on or
   * after the due date, ignored on a repeating or undated list, and a malformed value reads
   * as the default. Written only through `showRulePatch` (`utils/todoPlate`).
   */
  showFrom?: ISODateString;
  /**
   * `'due'` = only from the due date; `'now'` = right away. Absent = the default, which for a
   * list is `'due'` both one-off and repeating (`ONE_OFF_DEFAULT`, `utils/todoPlate`). A
   * repeating list's due date is its next reset day. Written only through `showRulePatch`.
   */
  showOn?: 'now' | 'due';
  /**
   * Repeating only: start showing this many days (a whole number, 1-30) before each reset day.
   * Ignored on a one-off and when out of range. Written only through `showRulePatch`.
   */
  showLeadDays?: number;
  lastResetDate?: ISODateString; // recurring bookkeeping (last auto-reset day)
  cycleCelebrated?: boolean; // guard: celebrate once per cycle (recurring)
  linkedActivityId?: UUID; // optional attach to an activity
  /**
   * The session of a repeating activity this links to. Absent = the whole activity. Set only
   * when the link targets a repeating series' generated session. Always written together with
   * the id (see `utils/activityLinks.ts`).
   */
  activityDate?: ISODateString; // YYYY-MM-DD
  linkedVacationId?: UUID; // optional attach to a trip
  /**
   * The recipe this shopping list was built from (#88).
   *
   * One-directional in storage, on the MANY side deliberately: the alternative,
   * `Recipe.listIds: string[]`, is a concurrently-edited array that merges badly
   * under Automerge AND would owe a reverse cascade on list delete, which happens
   * far more often than recipe delete.
   *
   * Cleared by `recipeRepository.deleteRecipeCascade`'s atomic batch — NOT by
   * `listStore.clearLinksFor`, whose write is a separate change that would land
   * after the recipe had already gone. Nothing renders this field today: it records
   * provenance, and the list→recipe affordance is deliberately not in v1.
   */
  linkedRecipeId?: UUID;
  templateKey?: string; // which template seeded it (audit/analytics)
  completed: boolean; // one-off: filed when true; recurring: always false
  completedBy?: UUID;
  completedAt?: ISODateString;
  createdBy: UUID; // FK to FamilyMember
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type CreateFamilyListInput = Omit<FamilyList, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateFamilyListInput = Partial<Omit<FamilyList, 'id' | 'createdAt' | 'updatedAt'>>;

// Family Activity — The Treehouse planner's central entity
//
// IMPORTANT: This union must stay in sync with ACTIVITY_CATEGORIES in
// src/constants/activityCategories.ts and the activityCategoryToExpenseCategory
// mapping in src/constants/categories.ts. See activityCategories.test.ts for
// the structural invariant tests that lock all three sources together.
export type ActivityCategory =
  // School
  | 'after_school'
  | 'field_trip'
  | 'school_recital'
  | 'other_school'
  // Educational
  | 'tutoring'
  | 'math'
  | 'language'
  | 'science'
  | 'other_educational'
  // Sports
  | 'tennis'
  | 'badminton'
  | 'golf_activity'
  | 'baseball'
  | 'softball'
  | 'gym_activity'
  | 'yoga_activity'
  | 'soccer'
  | 'football'
  | 'rugby'
  | 'multi_sport'
  | 'gymnastics'
  | 'mma'
  | 'taekwondo'
  | 'other_sports_activity'
  // Competitions
  | 'spelling_bee'
  | 'math_competition'
  | 'cubing'
  | 'swimming_competition'
  | 'track_field'
  | 'gymnastics_competition'
  | 'other_competition'
  // Lessons
  | 'piano'
  | 'guitar'
  | 'trumpet'
  | 'drum'
  | 'music'
  | 'art'
  | 'dance'
  | 'swimming'
  | 'chess'
  | 'coding'
  | 'voice'
  | 'drama'
  | 'other_lesson'
  // Fun
  | 'movie'
  | 'show'
  | 'concert'
  | 'theme_park'
  | 'sporting_event'
  | 'museum'
  | 'festival'
  | 'beach'
  | 'pool'
  | 'playground'
  | 'zoo'
  | 'bowling'
  | 'arcade'
  | 'other_entertainment'
  // Food
  | 'brunch'
  | 'coffee'
  | 'dining_out'
  | 'drinks'
  | 'picnic'
  | 'other_food'
  // Party
  | 'birthday'
  | 'wedding'
  | 'bar_mitzvah'
  | 'graduation'
  | 'baby_shower'
  | 'other_celebration'
  // Occasions: yearly days to remember (rules live in src/utils/occasions.ts)
  | 'anniversary'
  | 'occasion_birthday'
  | 'remembrance'
  | 'other_occasion'
  // Appointments
  | 'doctor'
  | 'dentist'
  | 'eye_exam'
  | 'haircut'
  | 'therapy'
  | 'other_appointment'
  // Work
  | 'work_dinner'
  | 'work_drinks'
  | 'team_building'
  | 'conference'
  | 'work_party'
  | 'networking'
  | 'other_work'
  // Pets
  | 'vet'
  | 'pet_grooming'
  | 'other_pet'
  // Social
  | 'date_night'
  | 'playdate'
  | 'family_visit'
  | 'other_social'
  // Religious
  | 'worship'
  | 'religious_class'
  | 'other_religious'
  // Sports
  | 'basketball'
  // Other
  | 'other_activity';
/**
 * Recurrence rule for a `FamilyActivity`.
 *
 * The rule is fully determined by THIS enum value plus the activity's
 * `date`, `daysOfWeek` (weekly only), and `recurrenceEndDate`. There
 * are NO hidden anchor fields — anything else (day-of-month for `'monthly'`,
 * nth-weekday + day-of-week for `'monthly-by-day'`) is derived from
 * `date` at occurrence-generation time. If you need an anchor that
 * differs from what `date` implies, change the start date or the
 * recurrence kind; don't add a new field.
 *
 * For `'monthly-by-day'`: the nth-weekday anchor is `ceil(startDate.getDate() / 7)`,
 * coerced to `-1` ("last weekday of month") when that would be 5 — so an
 * activity starting on the 5th Wednesday of its month becomes "last Wednesday
 * of every month". Matches Google Calendar's behaviour; produces an
 * occurrence in every month (vs. silently skipping months with only 4
 * Wednesdays).
 *
 * For `'biweekly'`: single day-of-week anchored to `date`, step 14 days.
 * Multi-day biweekly ("every other Mon + Wed") is intentionally not supported
 * — `daysOfWeek` is ignored for this kind.
 */
export type ActivityRecurrence =
  'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'monthly-by-day' | 'yearly';
export type FeeSchedule =
  | 'none'
  | 'per_session'
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'yearly'
  | 'custom'
  | 'all'
  | 'termly'; // @deprecated — legacy, treated as monthly passthrough
export type ReminderMinutes = 0 | 5 | 10 | 15 | 30 | 60 | 120 | 1440;

export interface DutyCompletion {
  date: string; // occurrence date (ISO date string)
  completedBy: UUID; // member who completed
  completedAt: ISODateString; // timestamp of completion
}

/** A place picked for a location string (#150). Honoured only while the sibling string is
 *  its lead (`name`, or `title, name` when titled) or starts with lead + ', ' (see validPlace);
 *  otherwise inert. A VALUE object: always written whole, never per key. Older builds ignore it
 *  (and an older build reading a titled place sees an inert place, so it shows the plain text). */
export interface PlaceRef {
  placeId: string; // provider place ID (storable indefinitely)
  /** The address line from Geocoding (`formatted_address`). */
  name: string;
  /**
   * The place's name as shown in the picked suggestion (a business or landmark, "The Hungarian
   * Touch"), present only for a named-place pick. Storing it is the owner's decision of
   * 2026-11-18 (ADR-049 addendum).
   */
  title?: string;
}

export interface FamilyActivity {
  id: UUID;
  title: string;
  description?: string;
  icon?: string; // Emoji icon (e.g. "⚽")

  // Schedule
  date: ISODateString; // Start date / next occurrence
  endDate?: ISODateString; // End date for multi-day all-day activities
  isAllDay?: boolean; // All-day activity (no specific times)
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  recurrence: ActivityRecurrence;
  /**
   * Canonical unified recurrence rule (#70). When present it is authoritative
   * (occurrence expansion + RRULE read it first); when absent, the legacy
   * `recurrence`/`daysOfWeek` fields drive generation unchanged. New/edited
   * activities write this via the shared RecurrencePicker.
   */
  rule?: RecurrenceRule;
  daysOfWeek?: number[]; // Multi-day weekly recurrence (0=Sun..6=Sat)
  recurrenceEndDate?: ISODateString; // Optional end date for recurring activities
  parentActivityId?: UUID; // Links one-off override to its recurring parent
  originalOccurrenceDate?: ISODateString; // Original date this override replaces (for rescheduling)

  // Category
  category: ActivityCategory;
  color?: string; // Per-activity highlight color override (falls back to category color)
  /**
   * The year an occasion started (born in, married in, year of passing, since), used to
   * label an occurrence "turns 60" / "40th anniversary" / "10 years". Separate from the
   * series anchor `date`, which stays near today so a yearly series never expands decades
   * of past occurrences.
   *
   * Meaningful ONLY for an Occasions-group category (`isOccasionCategory` in
   * `src/utils/occasions.ts`). A stale value left on another category is inert: every
   * reader gates on the category, and the drawer removes it on save.
   */
  occasionYear?: number;

  // People
  /** @deprecated Use assigneeIds instead */
  assigneeId?: UUID;
  assigneeIds?: UUID[]; // The child/member(s) doing the activity
  dropoffMemberId?: UUID; // Who drops off
  pickupMemberId?: UUID; // Who picks up

  // Location
  location?: string;
  /** #150: the picked place for `location`, read only through `validPlace`. Older builds ignore it. */
  locationPlace?: PlaceRef;

  // Link — optional URL (booking page, class info, event page, etc.)
  link?: string;

  // Fees
  feeSchedule: FeeSchedule;
  feeAmount?: number;
  feeCurrency?: CurrencyCode;
  feeCustomPeriod?: number; // e.g. 6 for "every 6 weeks" (custom schedule only)
  feeCustomPeriodUnit?: 'weeks' | 'months'; // unit for custom period
  /** @deprecated Use payFromAccountId instead — the account's memberId identifies the payer */
  feePayerId?: UUID;
  payFromAccountId?: UUID; // Account to pay from for linked recurring payment
  linkedRecurringItemId?: UUID; // Auto-created recurring payment item

  // Instructor / Coach
  instructorName?: string;
  instructorContact?: string;

  // Reminders
  reminderMinutes: ReminderMinutes;

  // Duty completion tracking (per-occurrence for recurring activities)
  dropoffCompletions?: DutyCompletion[];
  pickupCompletions?: DutyCompletion[];

  // Notes
  notes?: string;

  // Photos — birthday invites, items-to-bring screenshots, location maps,
  // anything visual the user wants pinned to this calendar entry. Same
  // shape as Milestone / Medication / Recipe / CookLogEntry photoIds;
  // photoStore GC sweeps unreferenced photos via the 'activities'
  // collection registration in App.vue.
  photoIds?: UUID[];

  // Metadata
  isActive: boolean;
  createdBy: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;

  // Vacation link (set when this activity is auto-created as a vacation calendar entry)
  vacationId?: UUID;

  /**
   * The calendar file import (`CalendarFileImport.id`) that brought this activity in
   * (plan 2026-12-03). Written only by that import, on masters AND their override
   * children; never inherited by a split or a child made in the app
   * (`SPLIT_INVALID_KEYS`). Inert once the import record is gone. Older builds ignore it.
   */
  importId?: UUID;
}

export type CreateFamilyActivityInput = Omit<FamilyActivity, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateFamilyActivityInput = Partial<
  Omit<FamilyActivity, 'id' | 'createdAt' | 'updatedAt'>
>;

// ---------------------------------------------------------------------------
// Google Calendar Integration (#32) — one-way push of activities to external calendars
// ---------------------------------------------------------------------------

export type CalendarProvider = 'google';

export type CalendarConnectionStatus = 'ok' | 'needs_reconnect' | 'error' | 'disconnecting';

/**
 * A connected external calendar (family-wide). Stored in the CRDT so every
 * family device shares the connection AND its refresh token — so any device can
 * keep the calendar fresh, and the token survives a local-storage clear. The
 * refresh token is the connecter's own Google credential (family-trust boundary;
 * the `.beanpod` is already AES-256-GCM encrypted). See the #32 plan, Layer 2.
 */
export interface CalendarConnection {
  id: UUID;
  provider: CalendarProvider;
  accountEmail: string;
  /** Destination calendar id within the account. 'primary' by default. */
  destinationCalendarId: string;
  /**
   * The destination calendar's name as Google listed it when it was chosen in the add
   * step, so its settings card can name it without a live Google read (which fails on
   * a dead token or a grant without the list scope). Written whole by beanies, never
   * typed by a person.
   *
   * Absent on connections made before this field existed (and for the add step's
   * fallback primary row, which has no name); the settings drawer then resolves it
   * from the calendar list and writes it back. Older builds ignore it.
   */
  destinationCalendarName?: string;
  /** Long-lived OAuth refresh token (lives in the encrypted .beanpod). */
  refreshToken: string;
  /** Scopes actually granted (granular consent can drop some, e.g. freebusy / calendarlist). */
  grantedScopes: string[];
  status: CalendarConnectionStatus;
  /** ISO timestamp of the last reconcile that wrote/confirmed events. */
  lastSyncedAt?: ISODateString;
  /** Cross-device freshness-claim: when / by which device this was last reconciled. */
  lastReconciledAt?: ISODateString;
  lastReconciledBy?: string;
  /**
   * The family member who set this integration up, so a dead grant can prompt the
   * person who can actually repair it instead of every member at once.
   *
   * Absent on connections made before this field existed, and whenever the
   * connecting member is unknown; `resolveConnectionOwner` then falls back to
   * matching `googleAccountEmail`, then `email`, then pod managers.
   *
   * Written ONCE, on a FRESH connect — never on a reconnect, because the person
   * repairing a connection is not necessarily its owner.
   *
   * ⚠️ NOT a verified claim. Nothing in the reconnect path checks which Google
   * account actually consented, so this records who pressed connect, not who
   * controls the account.
   */
  connectedBy?: UUID;
  /** Last classified error (for the Settings status line). */
  lastError?: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type CreateCalendarConnectionInput = Omit<
  CalendarConnection,
  'id' | 'createdAt' | 'updatedAt'
>;
export type UpdateCalendarConnectionInput = Partial<
  Omit<CalendarConnection, 'id' | 'createdAt' | 'updatedAt'>
>;

/**
 * A Google account the family READS calendars from (view-only calendars, plan
 * 2026-11-17). Family-wide and stored in the CRDT like `CalendarConnection`, so
 * every family device (the wall tablet included) can fetch the viewed calendars
 * with the same refresh token.
 *
 * ⚠️ DELIBERATELY NOT A `calendarConnections` RECORD. Every build, older ones
 * included, treats each record in `calendarConnections` as a PUSH target and
 * writes family activities into it, so a view credential stored there would make
 * an older build push into someone's work account. It lives in its own collection,
 * `calendarViewAccounts`, which older builds do not know and never write to, and a
 * sync connection's token and scopes stay untouched.
 *
 * The grant is `calendar.events.readonly` (Google classifies it "sensitive"), which
 * can read every calendar on the account; beanies only fetches the calendars listed
 * in `viewedCalendars`. An account used for both syncing and viewing holds two
 * refresh tokens under ONE Google grant, so revoking either kills both: removals go
 * through `anotherGrantSharesAccount`.
 *
 * A CREDENTIAL ONLY: there is no status field. Whether a calendar can be read is
 * per device and held in memory, never written to the family file (#124: no
 * unattended doc writes). The one automatic write is the token resolver's rotation
 * write-back of `refreshToken`, as for sync connections.
 */
export interface CalendarViewAccount {
  id: UUID;
  provider: CalendarProvider;
  accountEmail: string;
  /** Long-lived OAuth refresh token (lives in the encrypted .beanpod). */
  refreshToken: string;
  /** Scopes actually granted (granular consent can drop some, e.g. calendarlist). */
  grantedScopes: string[];
  /** The family member who added the first calendar from this account. See `CalendarConnection.connectedBy`. */
  connectedBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type CreateCalendarViewAccountInput = Omit<
  CalendarViewAccount,
  'id' | 'createdAt' | 'updatedAt'
>;
export type UpdateCalendarViewAccountInput = Partial<
  Omit<CalendarViewAccount, 'id' | 'createdAt' | 'updatedAt'>
>;

/** The account's role on a calendar, as Google's `calendarList` reports it. */
export type ViewedCalendarAccessRole = 'reader' | 'freeBusyReader' | 'writer' | 'owner';

/** How much of a viewed calendar's events the family sees. */
export type ViewedCalendarDetailLevel = 'details' | 'busy';

/**
 * One external calendar shown, view only, on the family calendar (plan
 * 2026-11-17). Read through its `CalendarViewAccount`; nothing is ever written
 * to it. Separate from `calendarConnections` for the same reason as the account:
 * older builds treat every record there as a push target.
 *
 * Its events are never stored: they are fetched into memory per device. A
 * `freeBusyReader` calendar returns time-only events (no title, location,
 * transparency or event type) rather than an error, so it is always `'busy'`.
 */
export interface ViewedCalendar {
  id: UUID;
  /** The `CalendarViewAccount` whose token reads this calendar. */
  viewAccountId: UUID;
  /** Google's calendar id (for a shared calendar, usually its owner's email). */
  calendarId: string;
  /** The calendar's name from Google's calendar list, shown as its label. */
  name: string;
  accessRole: ViewedCalendarAccessRole;
  /** `'busy'` drops titles and locations before events reach any surface. */
  detailLevel: ViewedCalendarDetailLevel;
  color: string;
  /** Show this calendar's events in the daily briefing. */
  inBriefing: boolean;
  /** Show this calendar's events in the home-screen widgets (the on-device snapshot file). */
  inWidgets: boolean;
  /** The family member who added the calendar. */
  addedBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type CreateViewedCalendarInput = Omit<ViewedCalendar, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateViewedCalendarInput = Partial<
  Omit<ViewedCalendar, 'id' | 'createdAt' | 'updatedAt'>
>;

/**
 * Maps a beanies activity to the Google event beanies created for it within a
 * connection. Lives in the CRDT → shared across devices; with the deterministic
 * event id this yields cross-device dedup. `id` is the composite
 * `${connectionId}:${activityId}` so lookups are O(1) and creation is idempotent.
 */
export interface CalendarEventLink {
  id: UUID; // composite `${connectionId}:${activityId}`
  connectionId: UUID;
  activityId: UUID;
  /**
   * The PROVIDER's opaque remote id (#157). The name is historical and kept for
   * compatibility (decision D5): it holds any provider's id, not only Google's, and is
   * read and written ONLY through `remoteEventIdOf` / `remoteEventIdField`
   * (`utils/calendar/linkOwnership.ts`).
   *
   * OVERLOADED by link kind (disambiguated by `exceptionOf`):
   *  - master link (`exceptionOf` absent): the provider's **event** id of the activity's event.
   *  - exception link (`exceptionOf` present): the provider's **occurrence** handle of the
   *    master's recurring occurrence this override modifies/cancels (Google: an instance id).
   */
  googleEventId: string;
  /** Hash of the pushed-relevant activity fields; skip reconcile when unchanged. */
  lastPushedHash: string;
  lastPushedAt: ISODateString;
  /**
   * Present only on an EXCEPTION link: the master (recurring parent) activity id
   * whose Google instance this link excepts. Its presence marks the link as an
   * exception (a per-occurrence override) rather than a normal master link.
   */
  exceptionOf?: UUID;
  /**
   * Present only on an EXCEPTION link: the ORIGINAL occurrence date (`YYYY-MM-DD`)
   * the exception addresses. Survives the override child's deletion so the reconcile
   * can restore the master's Google instance without the child record.
   */
  exceptionOriginalYmd?: ISODateString;
  /**
   * WHO CREATED this Google event. Set only by the one-time import (#94); absent
   * (the only value before that feature) means beanies created the event and owns
   * its whole lifecycle, exactly as before.
   *  - 'adopted'   the user is the organizer and the event is on this connection's
   *                destination calendar, so pushes PATCH the original in place.
   *  - 'external'  the user is an invitee, the event lives on another calendar, or
   *                its repeat pattern is one beanies cannot express. beanies never
   *                writes it: no upsert, no instance exception.
   *
   * INVARIANT: a link with ANY `origin` value never produces a `deleteEvent` call.
   * Do not branch on this field directly — use `beaniesMayPush` / `beaniesMayDelete`
   * from `@/utils/calendar/linkOwnership`.
   */
  origin?: 'adopted' | 'external';
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type CreateCalendarEventLinkInput = Omit<
  CalendarEventLink,
  'id' | 'createdAt' | 'updatedAt'
>;

/** The exporting app of a calendar file, from its PRODID (a fixed enum, safe to log). */
export type CalendarFileSourceApp = 'google' | 'apple' | 'outlook' | 'timetree' | 'cozi' | 'other';

/**
 * One import from a calendar file (.ics), so the batch can be listed and removed later
 * (plan 2026-12-03). Small and write-once: the activities it brought in carry its id as
 * `FamilyActivity.importId` and are all stamped `createdAt = updatedAt = importedAt`, which
 * is how removal tells an untouched event from one the family has edited since. The event
 * count is derived from those activities; no counter is stored.
 *
 * Its own collection, written only when a family uses the file import (an older build
 * rebuilds its projection once when it first appears, ADR-048's accepted trade).
 */
export interface CalendarFileImport {
  id: UUID;
  /** The chosen file's name, as the device reported it. Shown on the Imported row. */
  fileName: string;
  sourceApp: CalendarFileSourceApp;
  /** The one timestamp every activity of this import was written with. */
  importedAt: ISODateString;
  /** The member who ran the import. */
  importedBy: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type CreateCalendarFileImportInput = Omit<
  CalendarFileImport,
  'id' | 'createdAt' | 'updatedAt'
>;
export type UpdateCalendarEventLinkInput = Partial<
  Omit<CalendarEventLink, 'id' | 'createdAt' | 'updatedAt'>
>;

export type DriveProvider = 'google';

/**
 * A Google Drive refresh token stored in the encrypted `.beanpod` as a RECOVERY
 * copy (see `driveTokenRecovery.ts`). Keyed in the doc by `driveConnectionId(email)`
 * = the normalized account email.
 *
 * UNLIKE `CalendarConnection`, this is **per-account, NOT family-wide**: each
 * member authenticates Drive as themselves, so a token for account A must never
 * be used by a device acting as account B. The local IndexedDB store
 * (`fileHandleStore`) remains the PRIMARY token home; this doc copy is purely
 * additive — it lets a lost local token self-heal across the same Google
 * account's devices and turns many forced-consent reconnects into silent ones.
 * The `.beanpod` is already AES-256-GCM encrypted (family-trust boundary), same
 * as the calendar token.
 */
export interface DriveConnection {
  id: UUID; // driveConnectionId(accountEmail) — the normalized account email
  provider: DriveProvider;
  accountEmail: string;
  /** Long-lived OAuth refresh token (lives in the encrypted .beanpod). */
  refreshToken: string;
  /** When the stored refresh token was issued (ms epoch); newer wins on reconcile. */
  issuedAt: number | null;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type CreateDriveConnectionInput = Omit<DriveConnection, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateDriveConnectionInput = Partial<
  Omit<DriveConnection, 'id' | 'createdAt' | 'updatedAt'>
>;

/**
 * Family-shared "we acknowledged this calendar overlap" record (#34). When a
 * family member taps "This is OK" on a clash, we remember it for the whole family
 * (lives in the CRDT → syncs across devices). Keyed in the doc by
 * `overlapAckKey(activityId, occurrenceDate, connectionId)` — exactly one entry
 * per (activity, occurrence, connection). The `fingerprint` (the activity
 * occurrence's own time window at ack time) is the value, not part of the key: if
 * the activity is later rescheduled the fingerprint mismatches → the overlap
 * re-raises, and a re-ack overwrites the same key (so the set stays bounded).
 * Never stores any external-event identity — only times ever cross the wire.
 */
export interface OverlapAck {
  activityId: string;
  /** `YYYY-MM-DD` of the acknowledged occurrence. */
  occurrenceDate: string;
  connectionId: string;
  /** Activity occurrence time window at ack time, `${startMs}-${endMs}`. */
  fingerprint: string;
  acknowledgedAt: ISODateString;
  /** memberId of whoever said "this is OK". */
  acknowledgedBy: string;
}

// ---------------------------------------------------------------------------
// Vacation Planning
// ---------------------------------------------------------------------------

export type VacationTripType =
  'fly_and_stay' | 'cruise' | 'road_trip' | 'combo' | 'camping' | 'adventure';

export type VacationSegmentStatus = 'booked' | 'pending';

export type VacationIdeaCategory =
  'beach' | 'activity' | 'food' | 'sightseeing' | 'shopping' | 'nightlife' | 'other';

export type VacationTravelType =
  | 'flight_outbound'
  | 'flight_return'
  | 'flight_other'
  | 'cruise'
  | 'train'
  | 'ferry'
  | 'car'
  | 'activity';

/** The three flight segment types. Narrow with `isFlightType` (`utils/travelCodes.ts`). */
export type FlightTravelType = Extract<
  VacationTravelType,
  'flight_outbound' | 'flight_return' | 'flight_other'
>;

/** Travel-segment types that have a meaningful departure/arrival time pair (and
 *  so a calendar occurrence + an OS reminder). Subset of VacationTravelType;
 *  defined here (not in utils/vacation) so model interfaces can key on it
 *  without a circular import. `utils/vacation` re-exports it. */
export type SupportedTravelType =
  'flight_outbound' | 'flight_return' | 'flight_other' | 'train' | 'ferry' | 'cruise';

export type VacationActivityCategory =
  'show_musical' | 'theme_park' | 'sporting_event' | 'concert' | 'excursion' | 'other';

export type VacationAccommodationType = 'hotel' | 'airbnb' | 'campground' | 'family_friends';

export type VacationTransportationType =
  'airport_shuttle' | 'rental_car' | 'taxi_rideshare' | 'bus';

export interface VacationTravelSegment {
  id: UUID;
  type: VacationTravelType;
  /** For an activity: the person's title. For every other type: a copy kept for older builds
   *  only. Never read it for display; call `segmentDisplayTitle`. */
  title: string;
  /** The title a person typed for a non-activity segment. Absent means automatic. */
  customTitle?: string;
  status: VacationSegmentStatus;
  sortDate?: ISODateString;
  bookingReference?: string;
  notes?: string;

  // Flight fields
  airline?: string;
  flightNumber?: string;
  departureAirport?: string;
  arrivalAirport?: string;
  departureDate?: ISODateString;
  departureTime?: string;
  arrivalDate?: ISODateString;
  arrivalTime?: string;
  arrivesNextDay?: boolean;

  // Departure terminal for flights ("Terminal 1"), cruise terminal for cruises ("Cruise Terminal A").
  terminal?: string;
  /** A flight's arrival terminal ("Terminal 2"). Flights only: cruises keep the one `terminal`.
   *  Older builds keep it on save (patches merge) and never show it. */
  arrivalTerminal?: string;

  // Return flight fields (used in combined flight entry, split on save)
  returnAirline?: string;
  returnFlightNumber?: string;
  returnDepartureAirport?: string;
  returnArrivalAirport?: string;
  returnDepartureDate?: ISODateString;
  returnDepartureTime?: string;
  returnArrivalDate?: ISODateString;
  returnArrivalTime?: string;
  returnBookingReference?: string;

  // Cruise fields
  cruiseLine?: string;
  shipName?: string;
  departurePort?: string;
  cabinNumber?: string;
  embarkationDate?: ISODateString;
  embarkationTime?: string;
  disembarkationDate?: ISODateString;

  // Train/Ferry fields
  operator?: string;
  route?: string;
  departureStation?: string;
  arrivalStation?: string;

  // Car fields
  carType?: 'family_car' | 'rental_car' | 'other';
  carLabel?: string;
  leavingTime?: string;

  // Common optional
  link?: string;

  // Activity fields
  activityCategory?: VacationActivityCategory;
  description?: string;
  location?: string;
  /** #150: the picked place for `location`, read only through `validPlace`. Older builds ignore it. */
  locationPlace?: PlaceRef;
  startTime?: string;
  duration?: string;

  // Attached booking documents — images/PDFs of the original itinerary
  // (references into doc.photos; see PhotoAttachment). Same shape as
  // FamilyActivity.photoIds.
  photoIds?: UUID[];

  // Family members on THIS segment. Undefined = the whole trip (FamilyVacation.assigneeIds).
  travellerIds?: UUID[];

  /** Live flight checks (#143). Written only by the device that applied an airline schedule change.
   *  `liveRevision` = canonical string of the provider's scheduled tuple last applied
   *  (schedule.ts revisionOf, e.g. "2026-12-13|18:30|3|2026-12-14|00:40"); a device writes only when
   *  the provider's tuple string differs, so N devices make one write. Values differing from the
   *  provider while the revision matches = a manual edit (Conflict). A persisted value is data
   *  format, never a hash (see src/utils/stableVariant.ts:7-22). */
  liveRevision?: string;
  /** The arrival terminal of the last airline answer this plan acted on, scoped to the flight:
   *  `<flight number>|<airline's departure day>|<normalised terminal>` ("SQ318|2026-12-13|2",
   *  `arrivalTerminalRecord` in `utils/flightStatus/schedule.ts`, the one builder). The arrival
   *  terminal's companion to `liveRevision`, which is frozen at its five parts and never carries
   *  it. Differing from the airline's answer's record = not acted on yet (a re-booked number or
   *  day included); equal while the segment differs = the family's own edit (Conflict).
   *  Machine-written and replaced whole. */
  liveArrivalTerminal?: string;
  liveWas?: {
    departureDate?: string;
    departureTime?: string;
    terminal?: string;
    arrivalDate?: string;
    arrivalTime?: string;
    arrivalTerminal?: string;
    /** ISO */
    at: string;
    /** The change notice's identity, frozen when the change is written (`noticeRevAfterWrite`
     *  in `utils/flightStatus/verify.ts`, the one builder), so a later quiet fill never moves
     *  it. Absent on a change written before this field existed (the id is then derived from
     *  the live record, `noticeRevision`). Machine-written; not a schedule field, so
     *  `tupleFromWas` and "Put it back" ignore it. */
    noticeRev?: string;
  };
  /** ISO; drives the change notice and the struck-out band until departure. */
  liveAppliedAt?: string;
  /** ISO; set when the airline cancelled and status flipped to pending. */
  liveCancelledAt?: string;
}

/** The five synced live-check fields of a segment, copied as one unit by `pickLiveState`
 *  (`utils/flightStatus/schedule.ts`, over `LIVE_STATE_FIELDS`) so the field list exists once. */
export type SegmentLiveState = Pick<
  VacationTravelSegment,
  'liveRevision' | 'liveArrivalTerminal' | 'liveWas' | 'liveAppliedAt' | 'liveCancelledAt'
>;

export interface VacationAccommodation {
  id: UUID;
  type: VacationAccommodationType;
  title: string;
  status: VacationSegmentStatus;
  name?: string;
  address?: string;
  /** #150: the picked place for `address`, read only through `validPlace`. Older builds ignore it. */
  addressPlace?: PlaceRef;
  checkInDate?: ISODateString;
  checkOutDate?: ISODateString;
  confirmationNumber?: string;
  roomType?: string;
  contactPhone?: string;
  breakfastIncluded?: boolean;
  link?: string;
  notes?: string;

  // Attached booking documents — see VacationTravelSegment.photoIds.
  photoIds?: UUID[];

  // Family members on THIS segment. Undefined = the whole trip (FamilyVacation.assigneeIds).
  travellerIds?: UUID[];
}

export interface VacationTransportation {
  id: UUID;
  type: VacationTransportationType;
  title: string;
  status: VacationSegmentStatus;
  bookingReference?: string;
  pickupDate?: ISODateString;
  pickupTime?: string;
  returnDate?: ISODateString;
  returnTime?: string;
  agencyName?: string;
  agencyAddress?: string;
  /** #150: the picked place for `agencyAddress`, read only through `validPlace`. Older builds ignore it. */
  agencyAddressPlace?: PlaceRef;
  // Train/Bus fields
  operator?: string;
  route?: string;
  departureStation?: string;
  arrivalStation?: string;
  departureDate?: ISODateString;
  departureTime?: string;
  link?: string;
  notes?: string;

  // Attached booking documents — see VacationTravelSegment.photoIds.
  photoIds?: UUID[];

  // Family members on THIS segment. Undefined = the whole trip (FamilyVacation.assigneeIds).
  travellerIds?: UUID[];
}

export interface VacationIdeaVote {
  memberId: UUID;
  votedAt: ISODateString;
}

export interface VacationIdea {
  id: UUID;
  title: string;
  description?: string;
  category?: VacationIdeaCategory;
  location?: string;
  /** #150: the picked place for `location`, read only through `validPlace`. Older builds ignore it. */
  locationPlace?: PlaceRef;
  suggestedDate?: ISODateString;
  estimatedCost?: number;
  estimatedCostCurrency?: CurrencyCode;
  costType?: 'free' | 'paid';
  duration?: '30min' | '1hr' | '2hrs' | 'half_day' | 'full_day';
  needsBooking?: boolean;
  isPlanned?: boolean;
  isSkipped?: boolean;
  link?: string;
  linkPreview?: {
    title?: string;
    description?: string;
    image?: string;
    siteName?: string;
  };
  notes?: string;
  votes: VacationIdeaVote[];
  createdBy: UUID;
  createdAt: ISODateString;
}

export type VacationTripPurpose = 'vacation' | 'business';

export interface FamilyVacation {
  id: UUID;
  activityId: UUID; // Linked FamilyActivity for calendar display
  name: string;
  tripType: VacationTripType;
  tripPurpose?: VacationTripPurpose;
  assigneeIds: UUID[];

  travelSegments: VacationTravelSegment[];
  accommodations: VacationAccommodation[];
  transportation: VacationTransportation[];
  ideas: VacationIdea[];

  // User-owned trip window (ADR-023). Set at wizard Step 1, editable
  // on the trip summary page. Extended — never auto-shrunk — when
  // segments are added/edited with dates outside the window. Only
  // manual edits shrink. See `vacationStore.updateVacation` for the
  // auto-extend pipeline and `utils/vacation.ts::extendTripDates` for
  // the pure helper.
  startDate?: ISODateString;
  endDate?: ISODateString;

  createdBy: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type CreateFamilyVacationInput = Omit<FamilyVacation, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateFamilyVacationInput = Partial<
  Omit<FamilyVacation, 'id' | 'createdAt' | 'updatedAt'>
>;

// Attachment substrate — metadata only; bytes live in the user's Google Drive app folder.
// The driveFileId is the canonical reference; thumbnailLink is looked up on demand
// via driveService.getFileMetadata and never persisted (signed URLs expire in hours).
//
// Despite the historical name, this record (like `photoIds` and `photoStore`) holds ANY
// allowed attachment file: images, PDFs and the common documents the attachment file policy
// admits (src/utils/attachmentFilePolicy.ts). Naming contract:
//   - branch on kind via `attachmentKind()` / `isImage()` (src/utils/attachmentKind.ts),
//     never by reading `mime` directly; a missing mime is an image (old records), and an
//     unknown mime is a `document`, never an image;
//   - `width`/`height` 0 with a `fileName` means a non-raster file;
//   - a document's Drive name `beanies-doc-<id>.<ext>` is a display name only; nothing parses it.
// The name stays "Photo" for storage-compat (the `doc.photos` Automerge key + every existing
// call site); see docs/plans/2026-06-04-travel-segment-attachments.md and
// docs/plans/2026-12-06-attach-any-reasonable-file.md.
export interface PhotoAttachment {
  id: UUID;
  driveFileId: string;
  mime: string;
  width: number; // 0 for non-raster attachments (PDFs, documents)
  height: number; // 0 for non-raster attachments (PDFs, documents)
  sizeBytes: number;
  fileName?: string; // original filename: set for PDFs and documents; optional for images
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
  deletedAt?: ISODateString; // tombstone for GC sweep
  /**
   * Drive file ids a `replacePhotoFile` retired (C11). The previous file is not deleted at
   * replace time (a peer may still render it); the GC sweep reclaims these once the record's
   * `updatedAt` is past the grace window.
   */
  retiredDriveFileIds?: string[];
}

// ──────────────────────────────────────────────────────────────────
// The Pod — family scrapbook, cookbook, care & safety, contacts.
// See docs/plans/2026-04-19-the-pod-scrapbook-cookbook.md.
// ──────────────────────────────────────────────────────────────────

export type FavoriteCategory = 'food' | 'place' | 'book' | 'song' | 'toy' | 'other';

/**
 * A favorite thing about a family member — foods, places, books, etc.
 * Food favorites may optionally link to a family cookbook recipe via
 * `recipeId`. For non-food entries (or ad-hoc food entries like
 * "McDonald's Happy Meal") the `name` field stands alone.
 */
export interface FavoriteItem {
  id: UUID;
  memberId: UUID;
  category: FavoriteCategory;
  name: string;
  description?: string;
  /** Only meaningful when category === 'food'. */
  recipeId?: UUID;
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * A memorable quote or saying.
 * `memberId` is who said it; `aboutMemberId` (optional) lets us capture
 * things said ABOUT a member ("Willa about Alice").
 */
export interface SayingItem {
  id: UUID;
  memberId: UUID;
  aboutMemberId?: UUID;
  words: string;
  /** When it was said (user-supplied date; may differ from createdAt). */
  saidOn?: ISODateString;
  place?: string;
  context?: string;
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * Free-form note about a family member — "shoe size", "calms down with…",
 * "allergies in backpack", etc.
 */
export interface MemberNote {
  id: UUID;
  memberId: UUID;
  title: string;
  body: string;
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type AllergyType = 'food' | 'medication' | 'environmental' | 'contact' | 'insect';
export type AllergySeverity = 'severe' | 'moderate' | 'mild';

/**
 * An allergy — safety-critical. Captured with enough structure to be
 * shareable with sitters / grandparents.
 */
export interface Allergy {
  id: UUID;
  memberId: UUID;
  name: string;
  allergyType: AllergyType;
  severity: AllergySeverity;
  avoidList?: string;
  reaction?: string;
  emergencyResponse?: string;
  diagnosedBy?: string;
  reviewedOn?: ISODateString;
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * A medication a family member is taking. v1: structured info only —
 * scheduled reminders land in a follow-up plan.
 */
export interface Medication {
  id: UUID;
  memberId: UUID;
  name: string;
  dose: string;
  /** Display-only string ("twice daily", "every 4 hours"). Auto-generated
   *  from `dosesPerDay` when 1-4; user-typed when `dosesPerDay` is null. */
  frequency: string;
  /**
   * Structured doses-per-day count for the daily reminder math in
   * `useCriticalItems`. `1`-`4` enables a reminder; `null` means
   * "as needed / other" — no reminder fires. Legacy records may have
   * this `undefined`; treat undefined the same as null at consumers.
   */
  dosesPerDay?: number | null;
  startDate?: ISODateString;
  endDate?: ISODateString;
  ongoing?: boolean;
  notes?: string;
  photoIds?: UUID[];
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * Administration log entry for a medication — "I gave a dose."
 *
 * Stores FULL timestamps (not just dates) because "last dose: 3h ago"
 * requires hour precision. A deleted medication cascade-removes all its
 * log entries (see `deleteMedication` in medicationsStore).
 *
 * Log entries are photo-less by design (v1) — no `registerPhotoCollection`
 * for this collection in App.vue. See plan 2026-04-21 §1.9.
 */
export interface MedicationLogEntry {
  id: UUID;
  medicationId: UUID;
  administeredOn: ISODateTimeString;
  administeredBy: UUID;
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type CreateMedicationLogEntryInput = Omit<
  MedicationLogEntry,
  'id' | 'createdAt' | 'updatedAt'
>;
export type UpdateMedicationLogEntryInput = Partial<CreateMedicationLogEntryInput>;

/**
 * A family milestone — a one-off life event captured for posterity. Lost a
 * tooth, first day of school, graduation, wedding, new home, etc.
 *
 * Per-member by default (`memberId` set). When `memberId` is null, the
 * milestone is family-wide ("we moved house", "first family vacation") —
 * no phantom "family bean" object; consumers key off the null check for
 * presentation.
 *
 * The category union is derived from `MILESTONE_CATEGORIES` in
 * `src/constants/milestoneCategories.ts` so adding a new category is one
 * edit. Unknown categories at read-time fall back to `'custom'` for
 * rendering with a one-time `reportError` per unknown category — see
 * the milestonesStore.
 */
export type MilestoneCategory =
  | 'birthday'
  | 'lost_tooth'
  | 'first_word'
  | 'first_step'
  | 'first_day_school'
  | 'graduation'
  | 'big_test'
  | 'recital'
  | 'big_win'
  | 'new_home'
  | 'new_job'
  | 'new_pet'
  | 'new_little_bean'
  | 'wedding'
  | 'anniversary'
  | 'big_trip'
  | 'license'
  | 'custom';

export interface Milestone {
  id: UUID;
  /** null = family-wide; non-null = single bean owner. */
  memberId: UUID | null;
  category: MilestoneCategory;
  /** User-visible title. Auto-fills from category default when empty; never overwrites a non-empty user-typed value. */
  title: string;
  /**
   * Date-only ISO string (YYYY-MM-DD). No time component — milestones are
   * day-anchored. Sorted lexically (ISO dates sort correctly as strings).
   * Don't store as a full datetime; timezone shifts could silently move a
   * milestone to the wrong day.
   */
  occurredOn: ISODateString;
  description?: string;
  photoIds?: UUID[];
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/**
 * A family recipe — "secret family recipe" in the Family Cookbook.
 * Family-wide; any member can link a `FavoriteItem` to it.
 */
/**
 * The dish's role in a meal (#87) — one per recipe. Deliberately short and closed: `other` is
 * the catch-all, and anything finer belongs in free-form `tags`, which is why there is no
 * `pasta` or `soup` here.
 */
export const RECIPE_COURSES = [
  'starter',
  'main',
  'side',
  'dessert',
  'drink',
  'baking',
  'sauce',
  'other',
] as const;

export type RecipeCourse = (typeof RECIPE_COURSES)[number];

export interface Recipe {
  id: UUID;
  name: string;
  subtitle?: string;
  prepTime?: string;
  /**
   * Cooking time, separate from `prepTime` (#72). Additive and optional, so every existing
   * recipe and call site is untouched. schema.org/Recipe distinguishes prepTime from
   * cookTime, and folding them would silently discard one when a recipe is captured.
   */
  cookTime?: string;
  /**
   * Where this recipe came from, when it was captured from the web (#72). Mirrors
   * `FamilyActivity.link`. Document-sourced recipes have none — their provenance is the
   * attached source photo. ALWAYS render via `safeExternalHref`/`safeHttpsUrl`; never bind
   * it to an href raw.
   */
  sourceUrl?: string;
  /**
   * How many people the recipe serves (#116): a digit string ("4") written by the app since
   * 0.26; older free text ("Serves 4-6", "12 muffins") is parsed by `servingsOf`. Read it
   * ONLY through `servingsOf` / `formatServes` (`@/utils/recipeServings`), never raw. Never
   * store a number: pre-0.26 clients call `.trim()` on it and would crash on every edit.
   */
  servings?: string;
  ingredients: string[];
  steps: string[];
  notes?: string;
  /**
   * Course, meal slots and tags (#87) — the cookbook's filter/sort/group axes.
   *
   * All three optional, so every recipe written before #87 stays valid and needs no migration.
   *
   * ⚠️ `[]` and `undefined` are BOTH "unset", and `[]` is the common case: the recipe form
   * always sends arrays (an empty one is meaningful — the user removed the last tag), so a
   * recipe with no tags stores `[]`, not `undefined`. Every consumer must test `?.length`,
   * NEVER truthiness — `if (recipe.tags)` is true for `[]` and would render an empty pill row
   * on every untagged recipe.
   *
   * `mealSlots` is stored in canonical `MEAL_SLOTS` order (see `sortSlots`), because
   * `diffPayload` compares arrays BY INDEX and an unsorted array would make a no-op save write.
   *
   * `tags` are lowercase, user-entered, and NOT translated — they are user data, not UI copy.
   */
  course?: RecipeCourse;
  mealSlots?: MealSlot[];
  tags?: string[];
  photoIds?: UUID[];
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

export type CookLogRating = 1 | 2 | 3 | 4 | 5;

/**
 * A log entry for a time a recipe was cooked. Family-wide; references
 * its recipe via `recipeId`. Deleting a recipe cascades its cook logs.
 */
export interface CookLogEntry {
  id: UUID;
  recipeId: UUID;
  cookedOn: ISODateString;
  cookedBy?: UUID;
  rating: CookLogRating;
  wentWell?: string;
  toImprove?: string;
  servings?: string;
  photoIds?: UUID[];
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** Meal-plan slots (#27). Breakfast/Lunch/Dinner are fixed; any number of `snack` per day. */
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

/**
 * What a planned meal IS. A `recipe` meal links a cookbook `Recipe` via
 * `recipeId`; the other kinds are lightweight non-recipe entries (no recipe,
 * no cook-log). There is deliberately NO free-form ad-hoc meal — `other`
 * covers "something else" with an optional `label`.
 */
export type MealKind = 'recipe' | 'eat_out' | 'leftovers' | 'skip' | 'other';

/**
 * One planned meal on the meal-planner board (#27). Family-wide, keyed by
 * `date` + `slot` + `position`. A `recipe` meal points at a cookbook `Recipe`
 * (`recipeId`) and can be marked cooked → a separate `cookLogs` entry (the
 * recipe's history is NOT nested here). `serveTime` is a display-only clock
 * time — deliberately named to avoid colliding with `Recipe.prepTime` (a prep
 * duration). Cook assignment (`cookMemberId`, single owner) surfaces in the
 * daily briefing like a list. `guestNames` are non-member eaters.
 */
export interface MealPlanEntry {
  id: UUID;
  date: ISODateString;
  slot: MealSlot;
  /** Order within a day+slot; `(max in day+slot) + 1` on insert, gaps are fine. */
  position: number;
  kind: MealKind;
  /** Present only when `kind === 'recipe'`; cleared to "recipe removed" if the recipe is deleted. */
  recipeId?: UUID;
  /** Display label for `other`, or the note beside a type meal ("Grandma's", "from Mon dinner"). */
  label?: string;
  /** Single cook (owner); absent = "anyone"/unassigned. Type meals like eat_out/skip need none. */
  cookMemberId?: UUID;
  /** Who's eating — family members; absent = everyone. */
  eaterMemberIds?: UUID[];
  /** Non-member guests eating (plain names, no member record). */
  guestNames?: string[];
  note?: string;
  /** Clock time the meal is served (e.g. "16:30"); display only — no OS reminder. */
  serveTime?: string;
  cooked: boolean;
  /** The `cookLogs` entry created when this recipe meal was marked cooked. */
  cookLogId?: UUID;
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

/** Create input — `position` is assigned by the store, so callers omit it. */
export type CreateMealPlanInput = Omit<
  MealPlanEntry,
  'id' | 'position' | 'createdAt' | 'updatedAt'
>;
export type UpdateMealPlanInput = Partial<Omit<MealPlanEntry, 'id' | 'createdAt' | 'updatedAt'>>;

export type EmergencyContactCategory =
  'doctor' | 'dentist' | 'nurse' | 'teacher' | 'school' | 'other';

/**
 * An emergency / key contact — pediatrician, school, poison control,
 * backup pickup, etc. Family-wide. When `category === 'other'`, the
 * optional `customCategory` label gives the contact a meaningful tag.
 */
export interface EmergencyContact {
  id: UUID;
  category: EmergencyContactCategory;
  customCategory?: string;
  name: string;
  role?: string;
  phone?: string;
  email?: string;
  address?: string;
  /** #150: the picked place for `address`, read only through `validPlace`. Older builds ignore it. */
  addressPlace?: PlaceRef;
  notes?: string;
  createdBy?: UUID;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

// Exchange rate for currency conversion
export interface ExchangeRate {
  from: CurrencyCode;
  to: CurrencyCode;
  rate: number;
  updatedAt: ISODateString;
}

// AI Provider configuration
export type AIProvider = 'claude' | 'openai' | 'gemini' | 'none';

export interface AIApiKeys {
  claude?: string;
  openai?: string;
  gemini?: string;
}

/**
 * Preference-ordered AI tiers (#133, ADR-030). Client settings hold the TIER
 * choice + BYOK keys only. The managed (Tinfoil) tier intentionally has NO
 * client-side key — it lives server-side in the ai-extract Lambda. That
 * separation IS the privacy boundary, not an unfinished feature; never store a
 * managed key in `AIApiKeys`.
 */
export type AiTier = 'managed' | 'byok' | 'on-device';

// Settings - App configuration
/** #134: a temperature unit. Celsius is always fetched; Fahrenheit is a display conversion. */
export type TemperatureUnit = 'F' | 'C';

/**
 * #134: the family's home town for the weather, as the geocoder returned it in the picking
 * user's language and shown as-is to everyone (never re-geocoded on read). Persisted in the
 * family doc, so it lives here rather than in `types/weather.ts`.
 */
export interface WeatherPlace {
  /** The provider's GeoNames id. */
  id: number;
  name: string;
  /** State, province or region. Optional in the provider's results (absent for some territories). */
  admin1?: string;
  /** The country's display name, or the provider's country code when it returned no name. */
  country: string;
  /** The provider's ISO country code; may fall outside our `CountryCode` list. */
  countryCode: string;
  /** Rounded to 2 decimals (about 1.1km): coarse location. */
  lat: number;
  lon: number;
}

export interface Settings {
  id: 'app_settings';
  baseCurrency: CurrencyCode;
  displayCurrency: CurrencyCode; // Currency for displaying all values (can differ from base)
  exchangeRates: ExchangeRate[];
  exchangeRateAutoUpdate: boolean;
  exchangeRateLastFetch: ISODateString | null;
  theme: 'light' | 'dark' | 'system';
  language: LanguageCode;
  textSize?: 'normal' | 'large';
  // Dual-persisted (device GlobalSettings + this family doc) like textSize, so the
  // beanie-mode cosmetic overlay follows the family across devices instead of
  // resetting to the default on a new device / cleared cache. Device value wins on
  // read; the doc value is the cross-device fallback. See settingsStore `beanieMode`.
  beanieMode?: boolean;
  syncEnabled: boolean;
  syncFilePath?: string; // Display name of sync file
  autoSyncEnabled: boolean;
  encryptionEnabled: boolean;
  /**
   * @deprecated (2026-09-08) Derived state that was never read, and whose write
   * immediately after `syncService.save()` re-dirtied the document and made the
   * compaction gate refuse with "some changes have not reached the cloud yet"
   * while the device was perfectly level. `save()` commits the remote baseline
   * as the exported heads; this write then advanced the heads past that
   * baseline, so the very next `isFullySynced()` read dirty. The debounced save
   * levelled it a couple of seconds later, which is why it eventually went
   * through after several tries.
   *
   * `never`, not deleted, so a re-added write is a compile error rather than a
   * comment nobody reads. The UI value lives on `syncStore.lastSync`.
   *
   * Existing documents still carry the stored value and nothing removes it:
   * `settingsRepository.saveSettings` rebuilds from `getSettings()`, which
   * spreads the stored object, so an unmodelled key rides through untouched and
   * `compactDoc`'s JSON round-trip is unaffected.
   *
   * ⚠️ One write the compiler could NOT catch assigned `undefined` (accepted by
   * `?: never` without `exactOptionalPropertyTypes`). It lived in the dead
   * `syncStore.disconnect()`, deleted in the same change.
   */
  lastSyncTimestamp?: never;
  aiProvider: AIProvider;
  aiApiKeys: AIApiKeys;
  // #133: which AI tier processes documents. Optional because pre-existing family
  // docs predate the field — read it via settingsStore.aiTier (coalesces to 'managed').
  aiTier?: AiTier;
  preferredCurrencies?: CurrencyCode[];
  customInstitutions?: string[];
  onboardingCompleted?: boolean;
  /** ISO timestamp of the one-shot #55 activity-reminder back-fill. Once-per
   *  FAMILY guard (synced), so a second device can't re-apply the migration over
   *  a later deliberate "None". See utils/activityReminderBackfill.ts —
   *  the field OUTLIVES the migration code; do not delete it with the code. */
  activityReminderBackfilledAt?: string;
  weekStartDay?: 0 | 1; // 0=Sunday, 1=Monday (default: 1)
  country?: CountryCode; // family's country of residence — drives public-holiday display on the planner
  showPublicHolidays?: boolean; // default true once `country` is set; lets the family hide holidays
  /** The family's HOME time zone (IANA id): what an activity's bare wall-clock
   *  `startTime`/`endTime` means. Family-scoped (synced), deliberately NOT
   *  dual-persisted: every consumer runs with the doc loaded. The Google push stamps
   *  it whichever device writes, and the push hash FOLDS it (beanies-created links
   *  only), so persisting or changing it re-pushes those events once. Read it through
   *  `settingsStore.resolveHomeTimeZoneNow()`, never raw. See
   *  `~/projects/beanies-ops/docs/plans/2026-10-06-calendar-home-time-zone.md`. */
  homeTimeZone?: string;
  /** #134: the family's "Show Weather" switch. Absent = true. Off means no lookups at all
   *  (forecast and geocoding) and weather leaves every surface; the stored town is kept. */
  weatherEnabled?: boolean;
  /** #134: the family's home town for the weather, typed and picked by a pod manager (never
   *  from device location). Coordinates are rounded to 2 decimals before storage. */
  weatherPlace?: WeatherPlace | null;
  /** #150: the family's "Address Suggestions" switch. Absent = true. Off means no place
   *  lookups from any location field; picked places already saved keep their map links. */
  addressSuggestionsEnabled?: boolean;
  /** #134: °F or °C. Absent = `defaultUnitFor(family country)` (US = F, everywhere else C). */
  temperatureUnit?: TemperatureUnit;
  skipDocumentConsentPrompt?: boolean; // #133: when true, the photo→activity AI consent modal is auto-confirmed (default: ask). Family-scoped.
  aiStatementConsentAcknowledgedAt?: ISODateString; // #107: when the family first confirmed the bank-statement consent (its merchant-list disclosure is new, so a family that skips the generic prompt still sees it once). Family-scoped.
  aiIngredientsConsentAcknowledgedAt?: ISODateString; // #116: when the family ticked "don't ask again" on the shopping-list ingredients consent. Its own skip: the family-wide document skip neither covers nor is set by it (a list is not a document). Family-scoped.
  calendarClashNudgeEnabled?: boolean; // #34: warn when an activity clashes with a connected calendar's free/busy (default: true). Family-scoped.
  helpfulHintsEnabled?: boolean; // #40: master on/off for auto-generated Helpful Hint to-dos (default: true). Family-scoped.
  helpfulHintLeadDays?: Partial<Record<HelpfulHintType, number>>; // #40: per-type days-before-event override; missing type → HINT_LEAD_DAYS default. Family-scoped.
  dismissedHintKeys?: Record<string, string>; // #40: hintKey → that hint's event date (YYYY-MM-DD). A hint someone dismissed (or deleted) is never regenerated. Merged per key (MERGE_FIELDS); the entry is pruned once its event has passed. Family-scoped.
  /**
   * The family's last few start times picked in `BeanieTimeRange` (`HH:mm` only, newest first,
   * at most four, no duplicates), shown as the start step's Recent row. Family-scoped (synced),
   * so the row follows every member; it holds clock times only, never what they were for.
   * Read it through `settingsStore.recentStartTimes`, which sanitizes a CRDT-merged list, and
   * write it only through `settingsStore.rememberStartTime`. Absent = none yet.
   */
  recentStartTimes?: string[];
  feedbackOptOut?: boolean; // #45: when true, the periodic in-app feedback/NPS prompt never auto-opens (default: false). Family-scoped.
  /** Phase 4 (login rethink): ISO timestamp of the family's "I stored my recovery
   *  kit" confirmation (wizard kit step or Settings). Inside the ciphertext, synced.
   *  For kit-BORN families this — not envelope `recoveryKeys` presence — is the
   *  "family has a stored kit" signal (their envelope carries a wrap from birth
   *  even when nobody saved the code); the kit nag keys on it. */
  recoveryKitConfirmedAt?: string;
  /** HOW the kit was confirmed (2026-09-23): `saved` = downloaded, shared or its code
   *  copied; `acknowledged` = only the "I've stored it" tick. The sign-out kit guard
   *  keys on it. NEVER goes from `saved` back to `acknowledged`: kits accumulate
   *  (`addRecoveryKey` only adds), so an earlier saved kit still opens the pod. When
   *  kit invalidation ships (tracker #99) this must reflect the NEWEST confirm and the
   *  never-downgrade rule must be revisited. Absent on families confirmed before it. */
  recoveryKitConfirmedVia?: 'saved' | 'acknowledged';
  feedbackLastPromptedAt?: ISODateString; // #45: date-only cadence clock — the last time the feedback prompt was shown or a submission was made. Absent until first use. Family-scoped.
  /** #109 Who Owns What: family check-in rhythm in weeks; 0 = off (default 4 via getDefaultSettings). Family-scoped. The last check-in is derived from the check-in records, never stored here. */
  responsibilityCheckInWeeks?: 0 | 2 | 4 | 8;
  /**
   * #146 the choreboard: the start hour of Morning, Afternoon and Evening. Written WHOLE through
   * one setter (`choreStore.setBlockStarts`), never per key, so an edit cannot be half of two
   * devices' edits. Absent = the defaults, which `blockStarts()` applies and never stores.
   */
  choreBlockStarts?: ChoreBlockStarts;
  /**
   * #148 stars and rewards. Read ONLY through `rewardsOf` (`utils/choreStars.ts`); written ONLY
   * by `settingsStore.setChoreRewards` (from `starStore.setRewards`). Patched PER KEY
   * (`MERGE_FIELDS`): its keys are independent, so two grown-ups changing different settings
   * both keep their change.
   */
  choreRewards?: ChoreRewards;
  /**
   * #95: the family's plan token, a bearer secret the billing Lambda hands out once on the
   * first paid claim (Phase 5). It gates the Customer Portal and the `full` AI allowance and
   * is NOT the family (encryption) key. Kept in the encrypted doc so every member's device
   * has it. Deliberately NO default in `getDefaultSettings`: absent means "never claimed, or
   * lost", and `entitlementStore` logs `plan_token_missing` when a paid family lacks it.
   */
  planToken?: string;
  createdAt: ISODateString;
  updatedAt: ISODateString;
}

// --- Public holidays (read-only reference data, bundled in public/holidays/<ISO2>.json) ---

// One holiday record as shipped in the per-country JSON file. `endDate` is
// reserved for multi-day holidays (v1 emits single-day records only); the
// runtime expansion handles it defensively if a future generator emits one.
export interface HolidayRecord {
  date: ISODateString; // YYYY-MM-DD (local date of the holiday)
  endDate?: ISODateString; // YYYY-MM-DD, inclusive — for multi-day holidays (reserved)
  name: string; // English name
  name_local?: string; // localized name in the country's primary language, when it differs
  type: 'public'; // v1 ships only public holidays; field kept so adding more types later is non-breaking
}

// Shape of public/holidays/<ISO2>.json.
export interface HolidayFile {
  meta: {
    country: CountryCode;
    name: string; // English country name
    generatedAt: ISODateString; // YYYY-MM-DD the data was last regenerated
    yearRange: [number, number]; // inclusive [firstYear, lastYear] the file covers
    source: string; // e.g. 'date-holidays@3.28.0'
    primaryLanguage: string; // ISO 639-1 lowercase
    types: ['public'];
  };
  holidays: HolidayRecord[];
}

// IndexedDB cache row for a country's holiday file (beanies-reference-data DB).
export interface HolidayCacheEntry {
  country: CountryCode; // keyPath
  generatedAt: ISODateString; // copied from the file's meta
  yearRange: [number, number];
  cachedAt: number; // Date.now() when written — drives the TTL
  holidays: HolidayRecord[];
}

// A holiday expanded to a single calendar date — what the planner views render.
export interface HolidayOccurrence {
  date: ISODateString; // YYYY-MM-DD
  name: string; // English name
  nameLocal?: string; // localized name, when present
  countryCode: CountryCode;
}

// Google Auth state
export interface GoogleAuthState {
  isAuthenticated: boolean;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: ISODateString;
  userEmail?: string;
}

// Category definitions for income and expenses
export interface Category {
  id: string;
  name: string;
  icon: string;
  type: 'income' | 'expense' | 'both';
  color: string;
  group?: string;
}

// Form types for creating/updating entities
export type CreateFamilyMemberInput = Omit<FamilyMember, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateFamilyMemberInput = Partial<Omit<FamilyMember, 'id' | 'createdAt' | 'updatedAt'>>;

/**
 * #95: the member fields that are auth and sign-in bookkeeping, not family data, and so the
 * ONLY fields `familyStore.updateMemberCredentials` accepts (the one member write that passes
 * the read-only gate). The type IS the allowlist, checked at compile time: a name, colour or
 * alias cannot be passed. Auth must keep working in a read-only family.
 *   - the sign-in stamp and its soak markers: `lastLoginAt`, `lineageEpoch`, `appVersion`;
 *   - credentials: `passwordHash`, `requiresPassword`, `pinHash`, `pinVersion`;
 *   - identity binding on the sign-in path: `googleAccountEmail`;
 *   - device bookkeeping: `podTooLargeSeenAt`.
 */
export type MemberSystemPatch = Partial<
  Pick<
    FamilyMember,
    | 'lastLoginAt'
    | 'lineageEpoch'
    | 'appVersion'
    | 'passwordHash'
    | 'requiresPassword'
    | 'pinHash'
    | 'pinVersion'
    | 'googleAccountEmail'
    | 'podTooLargeSeenAt'
  >
>;

export type CreateAccountInput = Omit<Account, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateAccountInput = Partial<Omit<Account, 'id' | 'createdAt' | 'updatedAt'>>;

export type CreateTransactionInput = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateTransactionInput = Partial<Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>>;

export type CreateAssetInput = Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateAssetInput = Partial<Omit<Asset, 'id' | 'createdAt' | 'updatedAt'>>;

export type CreateGoalInput = Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateGoalInput = Partial<Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>>;

export type CreateBudgetInput = Omit<Budget, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateBudgetInput = Partial<Omit<Budget, 'id' | 'createdAt' | 'updatedAt'>>;

export type CreateRecurringItemInput = Omit<RecurringItem, 'id' | 'createdAt' | 'updatedAt'>;
export type UpdateRecurringItemInput = Partial<
  Omit<RecurringItem, 'id' | 'createdAt' | 'updatedAt'>
>;

export interface SyncStatus {
  isConfigured: boolean;
  fileName: string | null;
  lastSync: ISODateString | null;
  isSyncing: boolean;
  error: string | null;
}

// Family registry — maps familyId to file location metadata
export interface RegistryEntry {
  familyId: UUID;
  /**
   * Absent on a #125 step-1 row (sign-up started, no pod yet): the registry stores no pointer
   * at all for it, and GET returns the row. Every reader must handle absence, never assume
   * `'local'`.
   */
  provider?: 'local' | 'google_drive';
  fileId?: string | null; // Google Drive file ID (future)
  displayPath?: string | null;
  familyName?: string | null;
  createdAt?: ISODateString; // write-once, set server-side on first PUT
  ownerEmail?: string | null; // ops/contact capture (added 2026-04-12) — NOT the pointer authority
  // Write-once pointer authority: the member id allowed to move this family's
  // canonical pod pointer. A stable UUID, unlike `ownerEmail`, which is a
  // user-editable profile field. See infrastructure/lambda/registry/index.mjs.
  ownerMemberId?: string | null;
  subscribeNewsletter?: boolean | null;
  country?: CountryCode | null; // mirror of family Settings.country — denormalized for ops introspection
  lastLoginAt?: ISODateString | null; // date-only (YYYY-MM-DD), server-stamped on login/resume PUTs — usage signal
  beanpodSizeKb?: number | null; // approx .beanpod size in KB, client-rounded — coarse data-volume signal
  // Members on the family roster — a bare count for analytics (total users),
  // taken from the decrypted in-memory roster at registry-write time. Never
  // names/ids. Refreshed on every write; null on rows whose family hasn't
  // written since the field shipped (2026-08-29) — report coverage, not zero.
  memberCount?: number | null;
  // Platform the family signed up ON — server-stamped write-once at row creation
  // (registry Lambda), so it never moves when the owner later opens a browser.
  // Uses the `getPlatform()` vocabulary shared with Plausible, NOT the coarse
  // `'app' | 'pwa' | 'web'` bucket in `src/utils/platformLabel.ts`. Absent on
  // every row created before 2026-08-24, which reads as UNKNOWN — exclude those
  // from platform breakdowns rather than assuming web.
  signupPlatform?: 'web' | 'ios' | 'android' | null;
  /**
   * #118: the campaign tag from the link that first brought this device to beanies.family
   * (`utm_*`, the ad ids, `oppref`), if there was one. Write-once at signup: the client sends
   * its stash on the signup PUT only, and the registry Lambda (`validAttribution`, the twin of
   * `@beanies/brand/attribution`) validates it, stamps it on row creation, carries it across
   * every later PUT and keeps it on the DELETE tombstone. Identifies the ad, not a person.
   * `null` for an untagged signup and absent on rows created before 2026-10-02.
   */
  attribution?: Attribution | null;
  /**
   * The survey answer id ("how did you hear about us?", e.g. `chatgpt_ad`, `friend`, `other`).
   * Write-once at signup, gated on `isSignupEvent` exactly like `attribution`; the registry
   * Lambda validates it against its allowlist twin, carries it across later PUTs and keeps it on
   * the DELETE tombstone. The free text of `other` is never sent. `null` when skipped.
   */
  heardVia?: HeardViaId | null;
  /**
   * #125: when the owner finished step 1 of the create wizard, server-stamped write-once by
   * the step-1 write (`signupStart`). A row with this and no `createdAt` is a sign-up that
   * never created its pod (`isNeverFinishedRow` in the registry Lambda's `entitlement.mjs`);
   * absent on rows created before 2026-10-07 and on any create whose step-1 write was lost.
   */
  signupStartedAt?: ISODateString | null;
  /**
   * #125: the ISO 3166-1 alpha-2 country the registry Lambda derived from the device time
   * zone on a signup write, server-stamped write-once. Separate from `country` (the wizard /
   * Settings choice); the zone itself is never stored. Null when the zone mapped to none.
   */
  deviceCountry?: string | null;
  /**
   * #128: the random UUID of the create attempt that made this pod (`createAttemptState.ts`),
   * the same `create_attempt_id` its firehose events carry, so a registry row joins to that
   * attempt's funnel. Sent while an attempt is open; the registry Lambda stamps it write-once on
   * the step-1 and signup writes. Null or absent on rows made before 2026-10-08 and on creates
   * with no open attempt.
   */
  createAttemptId?: string | null;
  /**
   * #95: what the family is entitled to, computed server-side on every GET by
   * `infrastructure/lambda/registry/entitlement.mjs` (never stored in the row). `null` when the
   * registry could not read the billing table; absent from a Lambda older than #95. The client
   * keeps its cached answer in both cases (`entitlementStore`).
   */
  entitlement?: Entitlement | null;
  /**
   * #117: the served data-layer policy, set by Terraform `counter_writes_enabled` through the
   * registry Lambda's env (never stored in the row). `counterWrites` turns Counter adjustments
   * on for every device; `scalarWrites` (#124, `scalar_writes_enabled`) lets the worker write
   * structural strings as scalars once the update floor allows it. Both are fleet-wide.
   * `scalarWritesFamily` (#124 per-family canary, `scalar_writes_family_ids`) answers for THIS
   * row's family only: the client keeps a session-only list of the families served `true`, and
   * the doc worker writes scalars only into a document of a listed family. Absent from a Lambda
   * older than the flag (`scalarWrites` and `scalarWritesFamily` are optional for that reason);
   * the client then keeps what it holds: a fleet flag's last persisted value, the family list
   * as this session left it (`registry/dataPolicy.ts`).
   */
  dataPolicy?: { counterWrites: boolean; scalarWrites?: boolean; scalarWritesFamily?: boolean };
  updatedAt: ISODateString;
}

/**
 * #95: the four entitlement states, in the vocabulary of `ENTITLEMENT_STATES` in
 * `infrastructure/lambda/registry/entitlement.mjs` (asserted equal by
 * `lambdaContractParity.test.ts`). `beta` is "no launch date yet": every surface treats it as a
 * trial with no end.
 */
export const ENTITLEMENT_STATES = ['beta', 'trial', 'active', 'read_only'] as const;
export type EntitlementState = (typeof ENTITLEMENT_STATES)[number];

/** Why the server chose the state: one reason per rule in `entitlement.mjs` (parity-tested). */
export const ENTITLEMENT_REASONS = [
  'no_launch',
  'in_trial',
  'subscribed',
  'trial_ended',
  'lapsed',
] as const;
export type EntitlementReason = (typeof ENTITLEMENT_REASONS)[number];

/** The paid plans. `null` on an Entitlement means "not subscribed". */
export type PlanId = 'basic' | 'full';

/** Grandfathering cohort, written by `scripts/billing-cohort.mjs`. */
export type PlanCohort = 'pre_v1' | 'first_ten';

/**
 * The registry's answer to "what may this family do?" (#95). Dates are ISO strings. The client
 * never computes the trial clock from these; it only applies the 14-day offline rule and the
 * "trial ended while offline" rule to a cached copy (`entitlementStore`).
 */
export interface Entitlement {
  state: EntitlementState;
  reason: EntitlementReason;
  plan: PlanId | null;
  cohort: PlanCohort | null;
  trialEndsAt: ISODateString | null;
  currentPeriodEnd: ISODateString | null;
  /**
   * Subscription detail, meaningful only when `active` (absent on records cached before it
   * existed, hence optional):
   *   cancelAt  the family cancelled; everything stays included until this instant, then the
   *             subscription ends and the next refresh reads `read_only` / `lapsed`.
   *   pastDue   a renewal payment failed and Stripe is retrying; still entitled meanwhile.
   */
  cancelAt?: ISODateString | null;
  pastDue?: boolean;
  interval?: 'month' | 'year' | null;
  currency?: string | null;
  /** BILLING_ENFORCE on the server. False = dry-run: display the state, never act on it. */
  enforced: boolean;
  serverTime: ISODateString;
  /**
   * #143 Phase 2 (ADR-046): the signed, identity-free token that lets this device register for
   * flight change pushes (`v1.<exp>.<sig>`, a 7-day expiry rounded to the hour, shared by every
   * entitled family minted in that hour). Present only while the family is eligible (the
   * server's `alertEligible`); absent on older records and for everyone else. Rides inside the
   * entitlement so the cache and `applyFromServer` carry it with no change of their own.
   */
  flightAlertToken?: string;
}

/**
 * Which HISTORY a family document descends from.
 *
 * ⚠️ THIS LIVES ON THE DOCUMENT, NEVER ON THE FILE ENVELOPE — see ADR-036.
 * `Automerge.from(Automerge.toJS(doc))` is the only way to drop history in
 * Automerge 3.x, and it mints brand-new object ids, so a compacted document
 * shares NO ancestry with the original and a merge between the two is a
 * map-level conflict rather than a reconciliation. Automerge breaks such a tie
 * by opId COUNTER before it falls back to the actor id, so for every collection
 * added by a later migration the OLD lineage wins DETERMINISTICALLY: measured
 * 60/60 in `recipes` against 29/60 in `accounts`, where the counters tie.
 *
 * It lived on the envelope until 2026-09-06, and that is exactly why the guard
 * did not work: the envelope is maintained on three tracks independent of the
 * document (`syncStore.envelope`, `syncService.currentEnvelope`, the worker's
 * envelope cache), so a device could hold the compacted file's stamp over a
 * pre-compaction document. The guard then compared two envelopes that agreed
 * and permitted the merge it exists to prevent. Observed in the field.
 */
export interface PodLineage {
  /** Minted per compaction. The identity — two lineages are the same iff equal. */
  id: string;
  /** Monotonic, and ONLY for direction. Never an identity on its own. */
  seq: number;
  /**
   * The `seq` of the most recent RESTORE generation at or before this one (#117 writer flip,
   * plan Requirement 6). A restore stamp sets it to its own new `seq`; `nextLineage` carries it
   * forward unchanged on every later compaction. A dirty peer whose own `seq` is below it
   * predates the restore, so its Counter growth is computed against its own baseline (only
   * what it has not synced) instead of the target's fold ledger, and adjustments the restore
   * rolled back are not re-applied. Absent on a pod that never restored, and dropped by a
   * 0.91.2 compaction (a recorded residual). `compareLineage` ignores it.
   */
  restoreSeq?: number;
}
