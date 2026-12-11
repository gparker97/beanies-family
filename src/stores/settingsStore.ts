import { defineStore } from 'pinia';
import { ref, computed, watch, toRaw } from 'vue';
import { showToast } from '@/composables/useToast';
import { wrapAsync } from '@/composables/useStoreActions';
import { useTranslation } from '@/composables/useTranslation';
import { STORAGE_KEYS } from '@/constants/storageKeys';
import * as settingsRepo from '@/services/automerge/repositories/settingsRepository';
import { isDocLoaded, isAuthoritativeDocLoaded } from '@/services/automerge/docService';
import { getSettings as getProjectedSettings } from '@/services/automerge/projection';
import {
  decideHomeTimeZoneBackfill,
  deviceTimeZone,
  isValidTimeZone,
  knownDeviceTimeZone,
  resolveHomeTimeZone,
  singleZoneFor,
  zonesForCountry,
  type ResolvedHomeTimeZone,
} from '@/utils/timeZone';
import { reportError } from '@/utils/errorReporter';
import { getActiveFamilyId } from '@/services/indexeddb/database';
import { useFamilyContextStore } from '@/stores/familyContextStore';
import { logEvent } from '@/services/telemetry/logEvent';
import { isWallClockTime, toISODateString } from '@/utils/date';
import * as globalSettingsRepo from '@/services/indexeddb/repositories/globalSettingsRepository';
import type {
  Settings,
  GlobalSettings,
  CurrencyCode,
  AIProvider,
  AiTier,
  ExchangeRate,
  LanguageCode,
  CountryCode,
  SupportedTravelType,
  ReminderMinutes,
  HelpfulHintType,
  WallSleepSettings,
  WallDeviceSettings,
  WallWeatherStyle,
  WallMemoriesSettings,
  StoredWallMemories,
  ScrapType,
  WeatherPlace,
  TemperatureUnit,
  ChoreBlockStarts,
  ChoreRewards,
} from '@/types/models';
import type { UIStringKey } from '@/services/translation/uiStrings';
import {
  DEFAULT_ACTIVITY_LEAD,
  DEFAULT_ARRIVAL_LEAD,
  DEFAULT_TODO_LEAD,
  DEFAULT_TRAVEL_LEADS,
  toActivityLeadOption,
} from '@/utils/reminderSchedule';
import { HINT_LEAD_DAYS } from '@/utils/helpfulHints';
import { resolveWallSleep } from '@/utils/wallSleep';
import { resolveWallMemories } from '@/utils/wallMemories';
import { defaultUnitFor } from '@/utils/weather/weatherReading';

/** How many recent start times the time picker's Recent row keeps. */
const RECENT_START_TIMES_MAX = 4;

export const useSettingsStore = defineStore('settings', () => {
  // State
  const settings = ref<Settings>(settingsRepo.getDefaultSettings());
  const globalSettings = ref<GlobalSettings>(globalSettingsRepo.getDefaultGlobalSettings());
  const isLoading = ref(false);
  const error = ref<string | null>(null);

  // Getters
  const baseCurrency = computed(() => settings.value.baseCurrency);
  const displayCurrency = computed(
    () => settings.value.displayCurrency ?? settings.value.baseCurrency
  );
  // Theme, language, and text-size are global (device-level) settings
  const theme = computed(() => globalSettings.value.theme);
  const language = computed(() => globalSettings.value.language ?? 'en');
  const textSize = computed<'normal' | 'large'>(
    () => globalSettings.value.textSize ?? settings.value.textSize ?? 'normal'
  );
  const syncEnabled = computed(() => settings.value.syncEnabled);
  const aiProvider = computed(() => settings.value.aiProvider);
  // Coalesced on read: pre-existing family docs predate the aiTier field, so the stored
  // value can be undefined (getSettings() backfills only a wholly-absent settings object).
  // Defaulting here — the single read site every consumer goes through — avoids scattering
  // `?? 'managed'` and keeps the tier switch/assertNever safe for upgraded families.
  const aiTier = computed<AiTier>(() => settings.value.aiTier ?? 'managed');
  // Use the most recent rates between per-family (synced via .beanpod) and
  // device-local (IndexedDB). Per-family rates sync across devices, ensuring
  // all devices converge on the same values. Device-local rates may be newer
  // if this device just refreshed. Always pick whichever set was fetched last.
  const exchangeRates = computed(() => {
    const familyRates = settings.value.exchangeRates;
    const globalRates = globalSettings.value.exchangeRates;
    const hasFamilyRates = familyRates && familyRates.length > 0;
    const hasGlobalRates = globalRates && globalRates.length > 0;

    if (hasFamilyRates && hasGlobalRates) {
      const familyFetch = settings.value.exchangeRateLastFetch;
      const globalFetch = globalSettings.value.exchangeRateLastFetch;
      if (familyFetch && globalFetch) {
        return new Date(familyFetch) >= new Date(globalFetch) ? familyRates : globalRates;
      }
      // If only one has a timestamp, prefer that one
      if (familyFetch) return familyRates;
      if (globalFetch) return globalRates;
    }

    if (hasFamilyRates) return familyRates;
    return globalRates;
  });
  const exchangeRateAutoUpdate = computed(() => globalSettings.value.exchangeRateAutoUpdate);
  // Return the most recent fetch timestamp across both storage layers
  const exchangeRateLastFetch = computed(() => {
    const familyFetch = settings.value.exchangeRateLastFetch;
    const globalFetch = globalSettings.value.exchangeRateLastFetch;
    if (familyFetch && globalFetch) {
      return new Date(familyFetch) >= new Date(globalFetch) ? familyFetch : globalFetch;
    }
    return familyFetch || globalFetch;
  });
  const beanieMode = computed(() => {
    // E2E tests inject this flag to force standard English for stable text selectors
    if (typeof window !== 'undefined' && (window as any).__e2e_beanie_off) return false;
    // Dual-persisted like textSize: the device value wins so a per-device toggle
    // sticks, but a fresh device (no local value) falls back to the family-synced
    // doc value instead of resetting to the default.
    return globalSettings.value.beanieMode ?? settings.value.beanieMode ?? true;
  });
  const soundEnabled = computed(() => globalSettings.value.soundEnabled ?? true);
  // Per-device opt-in to The Beanie Lab (experimental features). Default OFF;
  // never family-synced (lives in GlobalSettings, like beanieMode/soundEnabled).
  const beanieLabEnabled = computed(() => globalSettings.value.beanieLabEnabled ?? false);
  // ── OS reminder prefs (#55) — device-scoped, never family-synced (GlobalSettings). ──
  const remindersEnabled = computed(() => globalSettings.value.remindersEnabled ?? true);
  /** #130: "Show event titles on the lock screen" for the home-screen widgets; on by default. */
  const widgetLockScreenTitles = computed(
    () => globalSettings.value.widgetLockScreenTitles ?? true
  );
  /** #143: the Live Flight Checks switch on this device; on by default. The magic beans gate
   *  is `flightStatusStore.isEnabled`'s, applied on read, so the switch keeps its position. */
  const liveFlightChecksEnabled = computed(
    () => globalSettings.value.liveFlightChecksEnabled ?? true
  );
  /** #143: "Tell Me When a Flight Changes" on this device; on by default. */
  const liveFlightChangeAlerts = computed(
    () => globalSettings.value.liveFlightChangeAlerts ?? true
  );
  /** #143: "Family Flight Arrivals" on this device (the briefing row, the bell entry and the
   *  reminder before a traveller lands on the flight home); on by default. */
  const familyArrivalAlerts = computed(() => globalSettings.value.familyArrivalAlerts ?? true);
  /** #143: minutes before a family flight home lands that its reminder fires. */
  const familyArrivalLead = computed(
    () => globalSettings.value.familyArrivalLead ?? DEFAULT_ARRIVAL_LEAD
  );
  /** When the beanie wall sleeps on this device; always complete (see `resolveWallSleep`). */
  const wallSleep = computed(() => resolveWallSleep(globalSettings.value.wall?.sleep));
  /** #140: family memories on this wall; always complete (see `resolveWallMemories`). */
  const wallMemories = computed(() => resolveWallMemories(globalSettings.value.wall?.memories));
  /** #134: this wall's weather card size (device-only). Absent = large. */
  const wallWeatherStyle = computed<WallWeatherStyle>(
    () => globalSettings.value.wall?.weather ?? 'large'
  );
  const todoReminderLead = computed(
    () => globalSettings.value.todoReminderLead ?? DEFAULT_TODO_LEAD
  );
  // The DEFAULT lead new activities start with (and the fallback a duty reminder
  // uses when an activity says "None"). Each activity can still override it in
  // its own editor — this only sets where they begin.
  // Narrowed HERE — the single read site every consumer goes through, exactly as
  // `aiTier` coalesces above. A pref written by an older build (LEAD_OPTIONS once
  // offered 180, which is not in ReminderMinutes) is snapped to a valid option,
  // so NO consumer needs a cast or a guard.
  const activityReminderLead = computed<ReminderMinutes>(() =>
    toActivityLeadOption(globalSettings.value.activityReminderLead ?? DEFAULT_ACTIVITY_LEAD)
  );
  // Fully-resolved per-type lead map (device overrides merged over the defaults),
  // so consumers (the scheduler + the settings selects) read one complete map.
  const travelReminderLeads = computed<Record<SupportedTravelType, number>>(() => ({
    ...DEFAULT_TRAVEL_LEADS,
    ...(globalSettings.value.travelReminderLeads ?? {}),
  }));
  const preferredCurrencies = computed(() => settings.value.preferredCurrencies ?? []);
  const effectiveDisplayCurrencies = computed(() => {
    const prefs = preferredCurrencies.value;
    const base = baseCurrency.value;
    const set = new Set([...prefs, base]);
    return Array.from(set);
  });
  const customInstitutions = computed(() => settings.value.customInstitutions ?? []);
  const onboardingCompleted = computed(() => settings.value.onboardingCompleted ?? true);
  /** ISO timestamp of the one-shot #55 activity-reminder back-fill, or undefined. */
  const activityReminderBackfilledAt = computed(() => settings.value.activityReminderBackfilledAt);
  const weekStartDay = computed(() => settings.value.weekStartDay ?? 1); // default Monday
  // Country of residence — drives public-holiday display. Dual-tracked: the
  // per-family value (synced via .beanpod) wins; the device mirror is the
  // fallback for a brand-new device that hasn't synced the family doc yet
  // (same precedence philosophy as exchangeRates).
  const country = computed<CountryCode | null>(
    () => settings.value.country ?? globalSettings.value.country ?? null
  );
  // Public holidays are dormant until a country is picked; once it is, they
  // default to visible (the family can opt out via setShowPublicHolidays).
  const showPublicHolidays = computed<boolean>(() =>
    country.value ? (settings.value.showPublicHolidays ?? true) : false
  );
  // The FAMILY-scoped country (CRDT projection), never the device mirror `country` above.
  // Zone decisions (picker options, backfill, resolution) read this one.
  const familyCountry = computed<CountryCode | null>(() => getProjectedSettings()?.country ?? null);
  // #134 weather: three FLAT family fields (ADR-039 fine-grained patches), so two devices
  // changing the unit and the town at once do not clobber each other. Show Weather defaults
  // on; nothing is fetched until a home town is set.
  const weatherEnabled = computed<boolean>(() => settings.value.weatherEnabled ?? true);
  const weatherPlace = computed<WeatherPlace | null>(() => settings.value.weatherPlace ?? null);
  // #150: the family's "Address Suggestions" switch, a flat family field like Show Weather.
  // Absent = on. Off stops every place lookup; picked places already saved keep working.
  const addressSuggestionsEnabled = computed<boolean>(
    () => settings.value.addressSuggestionsEnabled ?? true
  );
  // Absent = the family country's default (US = F, every other or unset country = C).
  const temperatureUnit = computed<TemperatureUnit>(
    () => settings.value.temperatureUnit ?? defaultUnitFor(familyCountry.value)
  );
  // #133: when true, the photo→activity AI consent modal is skipped (auto-consented).
  // Family-scoped (synced); default false so the first use always prompts.
  const skipDocumentConsentPrompt = computed<boolean>(
    () => settings.value.skipDocumentConsentPrompt ?? false
  );
  // #107: when the family first confirmed the bank-statement consent, or null.
  const aiStatementConsentAcknowledgedAt = computed<string | null>(
    () => settings.value.aiStatementConsentAcknowledgedAt ?? null
  );
  // #116: when the family ticked "don't ask again" on the shopping-list ingredients consent, or null.
  const aiIngredientsConsentAcknowledgedAt = computed<string | null>(
    () => settings.value.aiIngredientsConsentAcknowledgedAt ?? null
  );
  // #34: warn when an activity clashes with a connected calendar's free/busy.
  // Family-scoped (synced); default ON (the freebusy scope is granted upfront).
  const calendarClashNudgeEnabled = computed<boolean>(
    () => settings.value.calendarClashNudgeEnabled ?? true
  );
  // #40: master on/off for auto-generated Helpful Hint to-dos. Family-scoped
  // (synced); default ON. Governs whether hints are GENERATED for the family.
  const helpfulHintsEnabled = computed<boolean>(() => settings.value.helpfulHintsEnabled ?? true);
  // #40: per-device per-hint-type NOTIFICATION mute (absent key ⟹ enabled).
  // Device-scoped (never synced), mirroring the #55 per-device reminder prefs —
  // suppresses only this device owner's notification, never the shared to-do.
  const helpfulHintNotifyByType = computed<Partial<Record<HelpfulHintType, boolean>>>(
    () => globalSettings.value.helpfulHintNotifyByType ?? {}
  );
  // #40: fully-resolved per-type lead-days (family overrides merged over the
  // defaults) — how many days before an event each hint fires. Family-scoped
  // (synced): the lead governs when the shared to-do appears for everyone.
  const helpfulHintLeadDays = computed<Record<HelpfulHintType, number>>(() => ({
    ...HINT_LEAD_DAYS,
    ...(settings.value.helpfulHintLeadDays ?? {}),
  }));
  // #40: hintKey → event date. A dismissed hint is never regenerated (family-wide).
  const dismissedHintKeys = computed<Record<string, string>>(
    () => settings.value.dismissedHintKeys ?? {}
  );
  // #45: when true, the periodic in-app feedback/NPS prompt never auto-opens.
  // Family-scoped (synced); default OFF (prompts enabled).
  const feedbackOptOut = computed<boolean>(() => settings.value.feedbackOptOut ?? false);
  // The time picker's Recent row: the family's last start times, sanitized on READ because two
  // devices' writes can merge into a longer list (or a peer on an older build can write a
  // malformed one), and the row must never render a bad chip. Wall-clock only, deduped,
  // newest first, at most RECENT_START_TIMES_MAX.
  const recentStartTimes = computed<string[]>(() => {
    const raw: unknown = settings.value.recentStartTimes;
    if (!Array.isArray(raw)) return [];
    const out: string[] = [];
    for (const time of raw) {
      if (typeof time !== 'string' || !isWallClockTime(time) || out.includes(time)) continue;
      out.push(time);
      if (out.length === RECENT_START_TIMES_MAX) break;
    }
    return out;
  });
  // #109 Who Owns What: family check-in rhythm in weeks (0 = off). Family-scoped
  // (synced); default every 4 weeks.
  const responsibilityCheckInWeeks = computed<0 | 2 | 4 | 8>(
    () => settings.value.responsibilityCheckInWeeks ?? 4
  );
  const isTrustedDevice = computed(() => globalSettings.value.isTrustedDevice ?? false);
  const trustedDevicePromptShown = computed(
    () => globalSettings.value.trustedDevicePromptShown ?? false
  );
  const passkeyPromptShown = computed(() => globalSettings.value.passkeyPromptShown ?? false);

  // Apply theme to document. Mirrors to localStorage so the synchronous
  // bootstrap script in index.html can apply it before CSS loads (no FOUC).
  watch(
    theme,
    (newTheme) => {
      const html = document.documentElement;
      let isDark = false;
      if (newTheme === 'dark') {
        isDark = true;
      } else if (newTheme === 'system') {
        isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      }

      // Flicker guard — only mutate the class if the bootstrap script's
      // initial decision differs from the store's resolved value.
      const hasDark = html.classList.contains('dark');
      if (isDark && !hasDark) html.classList.add('dark');
      else if (!isDark && hasDark) html.classList.remove('dark');

      // Keep browser chrome in sync
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', isDark ? '#151E27' : '#F8F9FA');
      }

      // Mirror to localStorage for the FOUC-prevention bootstrap.
      try {
        localStorage.setItem(STORAGE_KEYS.THEME, newTheme);
      } catch {
        // Storage disabled — bootstrap may not see this value on next reload;
        // watcher still applies live. See bootstrap script for the warning.
      }
    },
    { immediate: true }
  );

  // Apply text-size to document. Single attribute on <html> drives the
  // entire app's Large reading mode via the CSS rule in src/style.css and
  // the brand token --text-scale-large.
  watch(
    textSize,
    (newSize) => {
      const html = document.documentElement;
      const target = newSize === 'large' ? 'large' : null;
      const current = html.getAttribute('data-text-size');

      // Flicker guard: bootstrap script may have already applied the
      // attribute on cold load. If DOM matches resolved value, no-op.
      if (current === target) return;

      if (target) html.setAttribute('data-text-size', target);
      else html.removeAttribute('data-text-size');

      // Mirror to localStorage for the FOUC bootstrap.
      try {
        localStorage.setItem(STORAGE_KEYS.TEXT_SIZE, newSize);
      } catch {
        // Storage disabled — watcher continues applying live; bootstrap
        // on next reload will fall back to default until the store loads.
      }
    },
    { immediate: true }
  );

  // Actions

  /**
   * Load global settings from registry DB (works before family is active).
   */
  async function loadGlobalSettings() {
    try {
      globalSettings.value = await globalSettingsRepo.getGlobalSettings();
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to load global settings';
    }
  }

  /**
   * Load per-family settings from the active family DB.
   */
  async function loadSettings() {
    // Through `wrapAsync` like every other loader, so `reloadAllStores` sees a failure here
    // (`storeActionFailureCount`). No toast, as before: the settings read has never toasted.
    await wrapAsync(
      isLoading,
      error,
      async () => {
        settings.value = await settingsRepo.getSettings();
      },
      { action: 'settingsStore:loadSettings', errorToast: false }
    );
  }

  async function setBaseCurrency(currency: CurrencyCode): Promise<void> {
    isLoading.value = true;
    error.value = null;
    const previous = settings.value.baseCurrency;
    try {
      settings.value = await settingsRepo.setBaseCurrency(currency);
      // Keep display currency in sync with base currency
      settings.value = await settingsRepo.setDisplayCurrency(currency);
      // Ensure base currency is the first preferred currency
      const current = settings.value.preferredCurrencies ?? [];
      const withoutBase = current.filter((c) => c !== currency);
      settings.value = await settingsRepo.setPreferredCurrencies(
        [currency, ...withoutBase].slice(0, 4)
      );
      // Every stored rate is `from: <previous base>`. Leaving them is not merely
      // stale — it is the WRONG BASIS, and `getRate` fails silently: it returns
      // `undefined`, and both `convertToBaseCurrency` and `convertAmount` then
      // hand back the RAW amount, which the UI labels with the new base currency.
      // A €100 account renders as "$100". `getRate`'s USD/EUR/GBP path-finding
      // masks this whenever the OLD base happened to be one of those three, which
      // is why it survived: the default base is USD, so the bug only bites a
      // family whose first base currency was something else (reported by greg
      // during onboarding — accounts in several currencies all showed the base).
      //
      // Awaited, not fire-and-forget: callers switch currency and immediately
      // render converted amounts, so returning before the rates land would show
      // the wrong numbers for a frame. Failure is non-fatal by design (see below).
      if (previous !== currency) await refetchRatesForNewBase(previous, currency);
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to update base currency';
    } finally {
      isLoading.value = false;
    }
  }

  /**
   * Re-fetch exchange rates against a newly-chosen base currency.
   *
   * NON-FATAL: offline, or an API outage, must not block the currency change
   * itself — the user's choice is already persisted above. The rates simply stay
   * on the old basis until the next successful refresh (app init, a stale-tab
   * refresh, or Settings → update rates), which is the same degraded state that
   * shipped before this call existed. It is logged, never silent.
   */
  async function refetchRatesForNewBase(
    previous: CurrencyCode | undefined,
    next: CurrencyCode
  ): Promise<void> {
    try {
      const { forceUpdateRates } = await import('@/services/exchangeRate');
      const result = await forceUpdateRates();
      if (result.success) {
        // Rates are written through the repo, so the store's reactive copies must
        // be re-read or every consumer keeps computing off the old basis.
        await Promise.all([loadSettings(), loadGlobalSettings()]);
        logEvent({
          level: 'info',
          surface: 'exchange-rate-rebase',
          message: 'refetched exchange rates for a new base currency',
          // `count` is deliberately NOT sent: the success/failure split plus the pair
          // is what a rate alert needs, and a rate tally does not earn a field.
          // (This comment used to say `count` was not in ALLOWED_CONTEXT_KEYS. It was
          // added 2026-09-02, so that reason is stale — but the choice stands on its
          // own, and no store-privacy declaration update is implied either way.)
          context: { action: 'rebase-ok', detail: `${previous ?? 'unknown'}->${next}` },
        });
        return;
      }
      logEvent({
        level: 'warn',
        surface: 'exchange-rate-rebase',
        message: 'rate refetch failed after a base-currency change — rates remain on the old basis',
        context: {
          action: 'rebase-failed',
          detail: `${previous ?? 'unknown'}->${next}`,
          error_code: 'fetch-unsuccessful',
        },
      });
    } catch (e) {
      logEvent({
        level: 'warn',
        surface: 'exchange-rate-rebase',
        message: 'rate refetch threw after a base-currency change — rates remain on the old basis',
        error: e instanceof Error ? e : undefined,
        context: {
          action: 'rebase-threw',
          detail: `${previous ?? 'unknown'}->${next}`,
          error_code: 'fetch-threw',
        },
      });
    }
  }

  async function setDisplayCurrency(currency: CurrencyCode): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      settings.value = await settingsRepo.setDisplayCurrency(currency);
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to update display currency';
    } finally {
      isLoading.value = false;
    }
  }

  /**
   * Persist a Settings field that is dual-tracked in both GlobalSettings
   * (device, IndexedDB) and Settings (per-family, Automerge). Surfaces
   * failures via toast + console; never silent.
   *
   * Used by setTheme / setLanguage / setTextSize. Adding a fourth
   * dual-persisted preference is a one-line wrapper below.
   */
  async function persistDualSetting<K extends keyof Settings & keyof GlobalSettings>(
    key: K,
    value: Settings[K]
  ): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      globalSettings.value = await globalSettingsRepo.saveGlobalSettings({
        [key]: value,
      } as Partial<GlobalSettings>);
      if (isDocLoaded()) {
        settings.value = await settingsRepo.saveSettings({ [key]: value } as Partial<Settings>);
      } else {
        // Pre-pod: globalSettings is the only layer that exists yet. The
        // per-family Automerge write is deferred — settingsStore.language
        // (and theme/textSize/country) read globalSettings preferentially,
        // so the user's choice still drives the UI. The family-doc seed
        // on pod creation will pick this up later (tracked in STATUS.md).
        console.warn(
          `[settingsStore] '${String(key)}' persisted to device only — no family doc loaded yet (pre-pod state).`
        );
      }
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      error.value = detail;
      // User-facing — toast with retry action. Field name goes in the
      // message slot (no interpolation in t() — see uiStrings.ts).
      const { t } = useTranslation();
      const fieldLabel = t(`settings.${String(key)}` as Parameters<typeof t>[0]);
      showToast('error', t('settings.persistFailed'), fieldLabel, {
        actionLabel: t('common.retry'),
        actionFn: () => persistDualSetting(key, value),
        error: e,
        surface: 'settings-persist',
        context: { field: String(key) },
      });
      // Dev-facing — full attempted value + cause for production telemetry.
      console.error(
        `[settingsStore] persistDualSetting('${String(key)}', ${JSON.stringify(value)}) failed — ` +
          `check IndexedDB quota, family-doc lock state, or Automerge schema.`,
        e
      );
      throw e; // re-throw so callers (e.g. BaseSelect via @update:modelValue) can revert visual state.
    } finally {
      isLoading.value = false;
    }
  }

  const setTheme = (v: Settings['theme']) => persistDualSetting('theme', v);
  const setLanguage = (v: LanguageCode) => persistDualSetting('language', v);
  const setTextSize = (v: 'normal' | 'large') => persistDualSetting('textSize', v);
  // Country is dual-persisted (device + family) like language — a new device
  // can resolve it and pre-fetch holidays before the family doc syncs.
  // Passing `undefined` clears it on both layers (treated as "not set").
  // CHANGING to a single-zone country also moves an ALREADY-stored home zone to it (SG ->
  // GB follows); a multi-zone country leaves it, and re-picking the SAME country never
  // touches it (a deliberate Europe/Dublin under GB survives). While the zone is unset the
  // reactive backfill (`ensureHomeTimeZone`, re-run by App.vue's watch on the projected
  // settings singleton) is the one writer.
  async function setCountry(v: CountryCode | null): Promise<void> {
    const previousCountry = getProjectedSettings()?.country ?? null;
    await persistDualSetting('country', v ?? undefined);
    if (!isAuthoritativeDocLoaded() || (v ?? null) === previousCountry) return;
    const stored = getProjectedSettings()?.homeTimeZone;
    const zone = singleZoneFor(v);
    if (stored && zone && zone !== stored) {
      await setHomeTimeZone(zone, 'country-pick');
    } else if (stored && v && zonesForCountry(v).length === 0) {
      // This engine has no zone data for the new country, so the stored zone stays put
      // (the owner can re-pick it). Log the decision so a stale zone is explainable.
      logEvent({
        level: 'info',
        surface: 'home-time-zone',
        message: 'country changed; home time zone left unchanged (zones unknown on this engine)',
        context: { action: 'set', kind: 'country-pick', detail: 'skipped-zones-unknown' },
      });
    }
  }

  /**
   * The family's home time zone RIGHT NOW: stored `homeTimeZone` → the family
   * country's single zone → this device's zone (`resolveHomeTimeZone`). The ONE
   * resolution entry point; the calendar push/import (`makePushHashContext`), the
   * Settings picker and the planner caption all call it.
   *
   * ⚠️ A plain function, deliberately NOT a computed: the device zone is not
   * reactive (a device that crossed zones must be re-read on demand). Pages that
   * need reactivity wrap it in a computed that also reads `useToday().lastVisibleAt`.
   *
   * ⚠️ Reads `projection.getSettings()`, NOT `settings.value` and NOT the `country`
   * computed above. The Pinia mirror lags the CRDT until `reloadAll`, and the
   * `country` computed falls back to the DEVICE mirror: either would let two devices
   * of one family resolve different zones from the same doc. The projection is the
   * snapshot the calendar links come from, so the zone and the links always agree.
   */
  function resolveHomeTimeZoneNow(): ResolvedHomeTimeZone {
    const s = getProjectedSettings();
    return resolveHomeTimeZone({
      stored: s?.homeTimeZone,
      country: s?.country,
      deviceZone: deviceTimeZone(),
    });
  }

  // Persist the family's home time zone from a USER action (Settings picker, or a
  // single-zone country pick). Validates before writing: a typo must never reach the
  // CRDT, where it would be pushed to Google and hashed on every device. Same
  // report-on-failure contract as the other drawer settings (toast + rethrow).
  async function setHomeTimeZone(zone: string, kind: 'user' | 'country-pick' = 'user') {
    await persistAiSetting('settings.homeTimeZone', 'homeTimeZone', async () => {
      if (!isValidTimeZone(zone)) throw new Error(`[settingsStore] invalid IANA zone '${zone}'`);
      return settingsRepo.saveSettings({ homeTimeZone: zone });
    });
    logEvent({
      level: 'info',
      surface: 'home-time-zone',
      message: 'home time zone set',
      context: { action: 'set', kind },
    });
  }

  // Skip outcomes of the backfill log once per session per detail: the trigger watches
  // six sources, so an unchanged skip must not repeat. `persisted` and failures always log.
  const loggedBackfillSkips = new Set<string>();
  let backfillInFlight: Promise<void> | null = null;

  /**
   * Seed the family's unset `homeTimeZone` (rules: `decideHomeTimeZoneBackfill`).
   * Background write, the `recordFeedbackPrompted` pattern: guard, try/catch, report,
   * NEVER throws. Guarded on the AUTHORITATIVE doc (a snapshot fast-paint flips
   * `isDocLoaded` while writes still throw) and a loaded roster (`isOwner` falls back to
   * the session role before the roster exists). Reads the stored zone and the FAMILY
   * country from the projection, never the device-mirrored `country` computed.
   */
  function ensureHomeTimeZone(input: {
    isOwner: boolean;
    canManagePod: boolean;
    rosterLoaded: boolean;
  }): Promise<void> {
    if (backfillInFlight) return backfillInFlight;
    if (!isAuthoritativeDocLoaded() || !input.rosterLoaded) return Promise.resolve();
    const projected = getProjectedSettings();
    // ⚠️ A null projection is NOT "no zone stored". It is either a family that has never
    // written a setting or the boot window before settings hydrate, and in the second case
    // the write's base is `{}`, so it would overwrite a zone a peer already persisted. Wait
    // for the singleton: App.vue's trigger watches it, so the first settings write re-runs this.
    if (!projected || projected.homeTimeZone) return Promise.resolve();

    // ⚠️ Clear the slot in a `.finally` chained AFTER the assignment. A `finally` inside
    // the IIFE runs synchronously when no branch awaits (every skip path), i.e. BEFORE the
    // assignment, which then pinned an already-resolved promise and blocked every later
    // run for the session.
    const run = (async () => {
      try {
        const decision = decideHomeTimeZoneBackfill({
          country: projected.country,
          deviceZone: knownDeviceTimeZone(),
          isOwner: input.isOwner,
          canManagePod: input.canManagePod,
        });
        if (decision.persist === null) {
          if (loggedBackfillSkips.has(decision.detail)) return;
          loggedBackfillSkips.add(decision.detail);
          logEvent({
            level: 'info',
            surface: 'home-time-zone',
            message: 'home time zone backfill skipped',
            context: { action: 'backfill', detail: decision.detail },
          });
          return;
        }
        settings.value = await settingsRepo.saveSettings({ homeTimeZone: decision.persist });
        logEvent({
          level: 'info',
          surface: 'home-time-zone',
          message: 'home time zone backfilled',
          context: { action: 'backfill', kind: decision.kind, detail: 'persisted' },
        });
      } catch (e) {
        reportError({
          surface: 'home-time-zone',
          severity: 'warning',
          message: 'failed to backfill the family home time zone',
          error: e,
          context: { action: 'backfill' },
        });
      }
    })();
    const inFlight: Promise<void> = run.finally(() => {
      if (backfillInFlight === inFlight) backfillInFlight = null;
    });
    backfillInFlight = inFlight;
    return inFlight;
  }

  async function setSyncEnabled(enabled: boolean): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      settings.value = await settingsRepo.setSyncEnabled(enabled);
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to update sync setting';
    } finally {
      isLoading.value = false;
    }
  }

  async function setAutoSyncEnabled(enabled: boolean): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      settings.value = await settingsRepo.setAutoSyncEnabled(enabled);
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to update auto-sync setting';
    } finally {
      isLoading.value = false;
    }
  }

  // #34: persist the clash-nudge toggle through the report-on-failure contract
  // (toast + console + re-throw) so a failed settings write is never swallowed and
  // the toggle control can revert its optimistic state.
  const setCalendarClashNudgeEnabled = (enabled: boolean) =>
    persistAiSetting('calendarSync.clashNudge.label', 'calendarClashNudgeEnabled', () =>
      settingsRepo.setCalendarClashNudgeEnabled(enabled)
    );

  // #45: opt out of (or back into) the periodic feedback prompt. Same family-only
  // report-on-failure contract so the Settings toggle reverts if the write fails.
  const setFeedbackOptOut = (optOut: boolean) =>
    persistAiSetting('feedback.settings.toggleLabel', 'feedbackOptOut', () =>
      settingsRepo.setFeedbackOptOut(optOut)
    );

  // A start time picked in BeanieTimeRange joins the family's Recent row. Background write, the
  // `recordFeedbackPrompted` idiom: silent guards, try/catch, a warning, NEVER throws (the time
  // is already in the form, so a failed write costs only the shortcut). Guarded on the
  // AUTHORITATIVE doc because writes in the snapshot fast-paint window throw, and a pick made
  // right after launch would otherwise be warning noise. `preserveTimestamp`: this is
  // bookkeeping, like the sync writes, not a settings edit.
  // Writes are chained so each one reads the list the previous one saved: two quick start
  // picks otherwise both build from the pre-save list and the later save drops the earlier time.
  let recentWrite: Promise<void> = Promise.resolve();
  function rememberStartTime(time: string): Promise<void> {
    recentWrite = recentWrite.then(() => writeRecentStartTime(time));
    return recentWrite;
  }

  // Everything sits inside the try: one throw anywhere would otherwise leave `recentWrite`
  // rejected for good and silently stop every later write this session.
  async function writeRecentStartTime(time: string): Promise<void> {
    try {
      if (!isWallClockTime(time) || !isAuthoritativeDocLoaded()) return;
      const current = recentStartTimes.value;
      const next = [time, ...current.filter((t) => t !== time)].slice(0, RECENT_START_TIMES_MAX);
      if (next.length === current.length && next.every((t, i) => t === current[i])) return;
      settings.value = await settingsRepo.saveSettings(
        { recentStartTimes: next },
        { preserveTimestamp: true }
      );
    } catch (error) {
      reportError({
        surface: 'time-picker',
        severity: 'warning',
        message: 'failed to save recent start time',
        error,
      });
    }
  }

  // #45: stamp the feedback cadence clock (date-only) when the prompt auto-opens or on
  // submit. Background (non-user-initiated) family-only write: guard on isDocLoaded, and
  // on failure report a warning (telemetry + console) WITHOUT throwing into the caller —
  // a failed cadence stamp must never break the notifications daemon or the modal flow.
  async function recordFeedbackPrompted(): Promise<void> {
    if (!isDocLoaded()) return;
    try {
      settings.value = await settingsRepo.setFeedbackPromptedAt(toISODateString(new Date()));
    } catch (e) {
      reportError({
        surface: 'feedback-record',
        severity: 'warning',
        message: 'failed to stamp feedback cadence clock',
        error: e,
      });
    }
  }

  const setAIProvider = (provider: AIProvider) =>
    persistAiSetting('settings.ai.byok.provider', 'aiProvider', () =>
      settingsRepo.setAIProvider(provider)
    );

  // All AI settings persist family-only (no device layer) and share ONE error contract:
  // reset error, attempt, and on failure surface a toast (with field name + dev console
  // diagnostic) and RE-THROW so the calling control can revert its visual state. Centralizing
  // here means no component reads the shared `error` ref out-of-band to decide whether to toast.
  async function persistAiSetting(
    label: UIStringKey,
    field: string,
    op: () => Promise<Settings>
  ): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      settings.value = await op();
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to update AI setting';
      const { t } = useTranslation();
      showToast('error', t('settings.persistFailed'), t(label), {
        error: e,
        surface: 'settings-persist',
        context: { field },
      });
      console.error(`[settingsStore] persistAiSetting('${field}') failed.`, e);
      throw e instanceof Error ? e : new Error(String(e));
    } finally {
      isLoading.value = false;
    }
  }

  const setAITier = (tier: AiTier) =>
    persistAiSetting('settings.ai.title', 'aiTier', () => settingsRepo.setAITier(tier));

  const setAIApiKey = (provider: 'claude' | 'openai' | 'gemini', key: string) =>
    persistAiSetting('settings.ai.byok.apiKey', 'aiApiKeys', () =>
      settingsRepo.setAIApiKey(provider, key)
    );

  /**
   * Persist a single device-level (GlobalSettings) field through the same
   * report-on-failure contract as persistDualSetting / persistAiSetting: reset
   * error, attempt the write, and on failure surface a toast (field name + dev
   * console diagnostic) and RE-THROW so the calling control can revert its
   * optimistic state. Deliberately NOT the silent setSoundEnabled/setBeanieMode
   * pattern (those only set error.value and swallow). Adding a new device-only
   * preference is a one-line wrapper below.
   */
  async function persistGlobalSetting<K extends keyof GlobalSettings>(
    label: UIStringKey,
    key: K,
    value: GlobalSettings[K]
  ): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      globalSettings.value = await globalSettingsRepo.saveGlobalSettings({
        [key]: value,
      } as Partial<GlobalSettings>);
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
      const { t } = useTranslation();
      showToast('error', t('settings.persistFailed'), t(label), {
        error: e,
        surface: 'settings-persist',
        context: { field: String(key) },
      });
      console.error(`[settingsStore] persistGlobalSetting('${String(key)}') failed.`, e);
      throw e instanceof Error ? e : new Error(String(e));
    } finally {
      isLoading.value = false;
    }
  }

  const setBeanieLabEnabled = (enabled: boolean) =>
    persistGlobalSetting('settings.beanieLab.title', 'beanieLabEnabled', enabled);

  // ── OS reminder prefs (#55) actions — device-scoped via persistGlobalSetting. ──
  /**
   * The one writer of the wall's device object: the spread of `wall` lives only here.
   * `globalSettings` only updates once a save resolves, so two quick taps on a shared wall
   * (Notes off, then Sayings off) would each spread the same stale object and the second
   * would revert the first. Writes therefore queue on one chain, and each builds its patch
   * from the state current when its turn comes. A failed write still toasts and rejects
   * to its own caller, and the chain moves on to the next.
   */
  let wallWrites: Promise<void> = Promise.resolve();
  function patchWall(build: () => Partial<WallDeviceSettings>): Promise<void> {
    const write = wallWrites.then(() =>
      // `toRaw`: spreading the reactive `wall` copies its OTHER groups as reactive proxies,
      // and IndexedDB cannot clone a proxy (DataCloneError), so a memories write after a
      // sleep write, or the reverse, failed to save. The raw object's children are raw.
      persistGlobalSetting('wall.setup.title', 'wall', {
        ...toRaw(globalSettings.value.wall ?? {}),
        ...build(),
      })
    );
    wallWrites = write.catch(() => undefined);
    return write;
  }
  /**
   * Change some of the beanie wall's sleep settings; the rest keep their current values. The
   * patch goes over the STORED record, not the resolved one, so untouched fields stay absent
   * and keep following their default (`resolveWallSleep` fills them on read).
   */
  const setWallSleep = (patch: Partial<WallSleepSettings>) =>
    patchWall(() => ({ sleep: { ...toRaw(globalSettings.value.wall?.sleep), ...patch } }));
  /** #134: this wall's weather card size; its sleep settings are untouched. */
  const setWallWeather = (style: WallWeatherStyle) => patchWall(() => ({ weather: style }));
  /**
   * #140: the stored memories record exactly as saved (only the fields this device has ever
   * set). Writes patch THIS, never the resolved getter, so a field the device never touched
   * stays absent and keeps following the default (`resolveWallMemories` fills it on read).
   */
  const rawWallMemories = (): StoredWallMemories =>
    toRaw(globalSettings.value.wall?.memories) ?? {};
  /** #140: change the memories viewer, slideshow mode or brightness; the types are untouched. */
  const setWallMemories = (patch: Partial<Omit<WallMemoriesSettings, 'show'>>) =>
    patchWall(() => ({ memories: { ...rawWallMemories(), ...patch } }));
  /** #140: switch one memory type on or off for the viewer and the slideshow. */
  const setWallMemoryType = (type: ScrapType, on: boolean) =>
    patchWall(() => {
      const raw = rawWallMemories();
      return { memories: { ...raw, show: { ...toRaw(raw.show), [type]: on } } };
    });
  const setRemindersEnabled = (enabled: boolean) =>
    persistGlobalSetting('reminders.title', 'remindersEnabled', enabled);
  const setWidgetLockScreenTitles = (enabled: boolean) =>
    persistGlobalSetting('reminders.title', 'widgetLockScreenTitles', enabled);
  const setLiveFlightChecksEnabled = (enabled: boolean) =>
    persistGlobalSetting('reminders.title', 'liveFlightChecksEnabled', enabled);
  const setLiveFlightChangeAlerts = (enabled: boolean) =>
    persistGlobalSetting('reminders.title', 'liveFlightChangeAlerts', enabled);
  const setFamilyArrivalAlerts = (enabled: boolean) =>
    persistGlobalSetting('reminders.title', 'familyArrivalAlerts', enabled);
  const setFamilyArrivalLead = (minutes: number) =>
    persistGlobalSetting('reminders.title', 'familyArrivalLead', minutes);
  const setTodoReminderLead = (minutes: number) =>
    persistGlobalSetting('reminders.title', 'todoReminderLead', minutes);
  const setActivityReminderLead = (minutes: number) =>
    persistGlobalSetting('reminders.title', 'activityReminderLead', minutes);

  /**
   * Marker for the one-shot #55 back-fill. Deliberately a plain throwing setter
   * with NO try/catch: the ONE caller (activityStore.backfillReminderMinutes)
   * owns classification, and a migration-specific `surface` string has no
   * business living in settingsStore — it would be stranded here when the
   * migration is deleted. The rejection propagates so the caller leaves the
   * marker unset and the next boot retries.
   */
  async function setActivityReminderBackfilledAt(iso: string): Promise<void> {
    settings.value = await settingsRepo.saveSettings({ activityReminderBackfilledAt: iso });
  }
  const setTravelReminderLead = (type: SupportedTravelType, minutes: number) =>
    persistGlobalSetting('reminders.title', 'travelReminderLeads', {
      ...(globalSettings.value.travelReminderLeads ?? {}),
      [type]: minutes,
    });

  // ── Helpful Hints (#40) actions ──
  // Master switch: family-synced (report-on-failure chain, like the #34 clash nudge).
  const setHelpfulHintsEnabled = (enabled: boolean) =>
    persistAiSetting('settings.helpfulHints.label', 'helpfulHintsEnabled', () =>
      settingsRepo.setHelpfulHintsEnabled(enabled)
    );
  // Per-type notification mute: device-scoped map-merge (like setTravelReminderLead).
  const setHelpfulHintNotifyType = (type: HelpfulHintType, enabled: boolean) =>
    persistGlobalSetting('reminders.title', 'helpfulHintNotifyByType', {
      ...(globalSettings.value.helpfulHintNotifyByType ?? {}),
      [type]: enabled,
    });
  // Per-type lead-days: family-synced map-merge (report-on-failure chain).
  const setHelpfulHintLead = (type: HelpfulHintType, days: number) =>
    persistAiSetting('settings.helpfulHints.label', 'helpfulHintLeadDays', () =>
      settingsRepo.setHelpfulHintLeadDays({
        ...(settings.value.helpfulHintLeadDays ?? {}),
        [type]: days,
      })
    );

  // Dismissed hint keys: family-synced map, merged per key in the worker (MERGE_FIELDS),
  // so two devices dismissing different hints at once both land. A person's dismissal is
  // a user action: report-on-failure chain (toast + rethrow).
  const recordDismissedHint = (hintKey: string, eventDate: string) =>
    persistAiSetting('settings.helpfulHints.label', 'dismissedHintKeys', () =>
      settingsRepo.addDismissedHintKey(hintKey, eventDate)
    );
  /** Undo of a person's dismissal: the hint may be generated again. */
  const forgetDismissedHint = (hintKey: string) =>
    persistAiSetting('settings.helpfulHints.label', 'dismissedHintKeys', () =>
      settingsRepo.removeDismissedHintKeys([hintKey])
    );
  /**
   * Background housekeeping (the reconcile engine's prune of past events): never toasts,
   * never touches `isLoading`. A failure is logged and retried on the next reconcile.
   */
  async function pruneDismissedHints(hintKeys: readonly string[]): Promise<boolean> {
    try {
      settings.value = await settingsRepo.removeDismissedHintKeys(hintKeys);
      return true;
    } catch (error) {
      reportError({
        surface: 'helpful-hints',
        severity: 'warning',
        message: 'dismissed hint prune failed; retried on the next reconcile',
        error,
        context: { count: hintKeys.length },
      });
      return false;
    }
  }

  // #109: the check-in rhythm. Report-on-failure chain (toasts, then RE-THROWS), so the
  // caller (`responsibilityStore.setRhythm`) never toasts a second time.
  const setResponsibilityCheckInWeeks = (weeks: 0 | 2 | 4 | 8) =>
    persistAiSetting('whoOwnsWhat.rhythm.label', 'responsibilityCheckInWeeks', () =>
      settingsRepo.saveSettings({ responsibilityCheckInWeeks: weeks })
    );

  async function setExchangeRateAutoUpdate(enabled: boolean): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      // Save to global settings (exchange rates are device-level)
      globalSettings.value = await globalSettingsRepo.saveGlobalSettings({
        exchangeRateAutoUpdate: enabled,
      });
      // Also save to per-family settings for backward compatibility
      settings.value = await settingsRepo.setExchangeRateAutoUpdate(enabled);
    } catch (e) {
      error.value =
        e instanceof Error ? e.message : 'Failed to update exchange rate auto-update setting';
    } finally {
      isLoading.value = false;
    }
  }

  async function setBeanieMode(enabled: boolean): Promise<void> {
    // Dual-persist (device + family doc) so the choice follows the family across
    // devices, unlike soundEnabled which stays device-local by design.
    //
    // persistDualSetting fully handles a failure (toast + console + telemetry) and
    // then re-throws so a BaseSelect can revert its optimistic value. The Beanie
    // Mode toggle instead binds to the `beanieMode` COMPUTED, which already reverts
    // on its own when the write didn't land, and its `@update:model-value` handler
    // is not awaited — so swallow the re-throw here (the failure is not silent; it
    // was surfaced upstream) to keep this setter non-throwing and avoid an
    // unhandled rejection.
    try {
      await persistDualSetting('beanieMode', enabled);
    } catch {
      // Already reported inside persistDualSetting; the computed reverts the toggle.
    }
  }

  async function setSoundEnabled(enabled: boolean): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      globalSettings.value = await globalSettingsRepo.saveGlobalSettings({ soundEnabled: enabled });
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to update sound setting';
    } finally {
      isLoading.value = false;
    }
  }

  async function setPreferredCurrencies(currencies: CurrencyCode[]): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      const limited = currencies.slice(0, 4);
      settings.value = await settingsRepo.setPreferredCurrencies(limited);
      // If current display currency is no longer in the effective list, fall back to base
      const effective = new Set([...limited, settings.value.baseCurrency]);
      if (!effective.has(settings.value.displayCurrency)) {
        settings.value = await settingsRepo.setDisplayCurrency(settings.value.baseCurrency);
      }
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to update preferred currencies';
    } finally {
      isLoading.value = false;
    }
  }

  /**
   * Store `familyId`'s plan token (#95), BOUND TO THAT FAMILY: the only writer of
   * `settings.planToken`, called only by `planTokenRecovery` (a claim after a paid checkout, a
   * kept token, this device's verified copy, or a verified plan link). This store writes whichever
   * family's file is open and the network calls before a write can outlast a family switch, so it
   * refuses (`'family_not_active'`, nothing written) unless `familyId` is the active family on
   * both the family context and the data layer (`activateFamily` moves the data layer first). The
   * caller keeps the token for that family. Nothing a person types ever reaches it. A named
   * settings write, so the read-only gate lets it through (a just-paid read-only family must be
   * able to land it). THROWS on a failed write: the caller keeps the token and retries, because
   * the billing Lambda hands it out once.
   */
  async function setPlanTokenFor(
    familyId: string,
    planToken: string
  ): Promise<'written' | 'family_not_active'> {
    const isActive = () =>
      useFamilyContextStore().activeFamilyId === familyId && getActiveFamilyId() === familyId;
    if (!isActive()) return 'family_not_active';
    const saved = await settingsRepo.saveSettings({ planToken });
    // A switch during the write: the next family's settings load replaces these anyway, but they
    // must never be shown as the new family's in the meantime.
    if (isActive()) settings.value = saved;
    return 'written';
  }

  async function setOnboardingCompleted(completed: boolean): Promise<void> {
    try {
      settings.value = await settingsRepo.saveSettings({ onboardingCompleted: completed });
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to update onboarding status';
    }
  }

  /**
   * Phase 4: the family confirmed a recovery kit is stored (see models.ts), and HOW
   * (2026-09-23). `via` is REQUIRED so every caller decides whether the kit was
   * really saved or only ticked; the sign-out kit guard keys on it. A `saved` stamp is
   * never downgraded to `acknowledged` (kits accumulate — see models.ts).
   */
  async function markRecoveryKitConfirmed(via: 'saved' | 'acknowledged'): Promise<void> {
    try {
      settings.value = await settingsRepo.saveSettings({
        recoveryKitConfirmedAt: new Date().toISOString(),
        recoveryKitConfirmedVia:
          via === 'saved' ? 'saved' : (settings.value.recoveryKitConfirmedVia ?? 'acknowledged'),
      });
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to record kit confirmation';
      // Never console/ref-only (review R2-F10): a swallowed stamp failure makes the
      // kit nag re-fire for every manager, and one who obeys it mints an ADDITIONAL kit
      // (kits accumulate; the stored one keeps working). The nag re-firing is the
      // designed safety net; the firehose trail is what was missing.
      reportError({
        surface: 'login-flow',
        message: 'recoveryKitConfirmedAt stamp failed — kit nag will re-fire',
        error: e,
        severity: 'warning',
        context: { action: 'kit_confirm_stamp_failed', kind: via },
      });
    }
  }

  /**
   * #146 the choreboard's block start hours, written WHOLE (never per key, so an edit cannot be
   * half of two devices' edits). THROWS on failure: its one caller, `choreStore.setBlockStarts`,
   * validates first and runs this under `wrapAsync`, which toasts and reports exactly once.
   */
  async function setChoreBlockStarts(starts: ChoreBlockStarts): Promise<void> {
    settings.value = await settingsRepo.saveSettings({
      choreBlockStarts: {
        morning: starts.morning,
        afternoon: starts.afternoon,
        evening: starts.evening,
      },
    });
  }

  /**
   * #148 stars and rewards: write the family's `choreRewards`. `build` gets the PROJECTION's
   * stored object (the merge base `saveSettings` diffs against), never this store's copy, which
   * can lag it: a stale copy would write another grown-up's keys back or delete them. Patched PER
   * KEY in the worker (`MERGE_FIELDS`). The `addDismissedHintKey` shape. THROWS on failure: its
   * one caller, `starStore.setRewards`, validates first and runs this under `write`, which toasts
   * and reports exactly once.
   */
  async function setChoreRewards(
    build: (current: ChoreRewards | undefined) => ChoreRewards
  ): Promise<void> {
    settings.value = await settingsRepo.patchChoreRewards(build);
  }

  // Family-shared (the calendar's and the chore week's first day; #148 reads it for the stars
  // week). The `setWeatherEnabled` shape: a failed save toasts and reports once, then RE-THROWS
  // so a caller can revert. It used to set `error.value` and swallow the failure.
  const setWeekStartDay = (day: 0 | 1) =>
    persistAiSetting('settings.weekStart', 'weekStartDay', () =>
      settingsRepo.saveSettings({ weekStartDay: day })
    );

  // Family-only preference (no device mirror): whether to show public holidays
  // on the planner. Only meaningful once a country is set.
  // Report-on-failure contract (toast + rethrow) so the toggle reverts on a failed write.
  const setShowPublicHolidays = (show: boolean) =>
    persistAiSetting('settings.showPublicHolidays', 'showPublicHolidays', () =>
      settingsRepo.setShowPublicHolidays(show)
    );

  // #134 weather: family-only, flat fields, the `setHomeTimeZone` shape (toast + rethrow, so
  // the control reverts on a failed write). `weatherStore` watches the derived place key and
  // fetches on its own; nothing here calls the provider.
  const setWeatherEnabled = (enabled: boolean) =>
    persistAiSetting('settings.weather.show', 'weatherEnabled', () =>
      settingsRepo.saveSettings({ weatherEnabled: enabled })
    );
  // The place usually comes out of a component's reactive suggestion list, and the repository's
  // `structuredClone` throws `DataCloneError` on a Vue proxy, so it is unwrapped to a plain copy
  // here (every field is a primitive, so a shallow spread suffices).
  const setWeatherPlace = (place: WeatherPlace | null) =>
    persistAiSetting('settings.weather.homeTown', 'weatherPlace', () =>
      settingsRepo.saveSettings({ weatherPlace: place ? { ...toRaw(place) } : null })
    );
  const setTemperatureUnit = (unit: TemperatureUnit) =>
    persistAiSetting('settings.weather.unit', 'temperatureUnit', () =>
      settingsRepo.saveSettings({ temperatureUnit: unit })
    );
  // #150: the `setWeatherEnabled` shape (toast + rethrow, so the switch reverts on a failed
  // write). `placeSearchStore.available` reads the getter; nothing here calls the provider.
  const setAddressSuggestionsEnabled = (enabled: boolean) =>
    persistAiSetting('settings.addressSuggestions.title', 'addressSuggestionsEnabled', () =>
      settingsRepo.saveSettings({ addressSuggestionsEnabled: enabled })
    );

  // #133: family-scoped consent skip for the photo→activity AI flow. Throws on failure
  // so the caller (the consent flow) can log it without leaving the wedge stranded.
  const setSkipDocumentConsentPrompt = (skip: boolean) =>
    persistAiSetting('settings.ai.askBeforePhotos', 'skipDocumentConsentPrompt', () =>
      settingsRepo.setSkipDocumentConsentPrompt(skip)
    );

  // #107: stamp the one-time statement-consent acknowledgement. Throws on failure (same
  // contract as the skip above); the consent flow catches it and still proceeds.
  const acknowledgeStatementConsent = () =>
    persistAiSetting('ai.consent.statement.title', 'aiStatementConsentAcknowledgedAt', () =>
      settingsRepo.setAiStatementConsentAcknowledgedAt(toISODateString(new Date()))
    );

  // #116: stamp the ingredients consent's own "don't ask again". Same contract.
  const acknowledgeIngredientsConsent = () =>
    persistAiSetting('ai.consent.ingredients.label', 'aiIngredientsConsentAcknowledgedAt', () =>
      settingsRepo.setAiIngredientsConsentAcknowledgedAt(toISODateString(new Date()))
    );

  async function addCustomInstitution(name: string): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      settings.value = await settingsRepo.addCustomInstitution(name);
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to add custom institution';
    } finally {
      isLoading.value = false;
    }
  }

  async function removeCustomInstitution(name: string): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      settings.value = await settingsRepo.removeCustomInstitution(name);
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to remove custom institution';
    } finally {
      isLoading.value = false;
    }
  }

  async function updateExchangeRates(rates: ExchangeRate[]): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      // Save to global settings (exchange rates are device-level)
      globalSettings.value = await globalSettingsRepo.updateGlobalExchangeRates(rates);
      // Also save to per-family settings for backward compatibility
      settings.value = await settingsRepo.updateExchangeRates(rates);
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to update exchange rates';
    } finally {
      isLoading.value = false;
    }
  }

  async function addExchangeRate(rate: ExchangeRate): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      settings.value = await settingsRepo.addExchangeRate(rate);
      // Sync to global settings
      globalSettings.value = await globalSettingsRepo.updateGlobalExchangeRates([rate]);
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to add exchange rate';
    } finally {
      isLoading.value = false;
    }
  }

  async function removeExchangeRate(from: CurrencyCode, to: CurrencyCode): Promise<void> {
    isLoading.value = true;
    error.value = null;
    try {
      settings.value = await settingsRepo.removeExchangeRate(from, to);
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Failed to remove exchange rate';
    } finally {
      isLoading.value = false;
    }
  }

  async function setTrustedDevice(trusted: boolean): Promise<void> {
    globalSettings.value = await globalSettingsRepo.saveGlobalSettings({
      isTrustedDevice: trusted,
      trustedDevicePromptShown: true,
    });
  }

  async function setTrustedDevicePromptShown(): Promise<void> {
    globalSettings.value = await globalSettingsRepo.saveGlobalSettings({
      trustedDevicePromptShown: true,
    });
  }

  /**
   * Re-arm the trust prompt (Phase 5 of the 2026-08-28 rethink): the one-shot flag made
   * a single early dismissal permanent, which is how most devices ended up untrusted
   * forever (and, pre-rethink, revoking Google on every sign-out). Called on untrusted
   * sign-out so the NEXT sign-in gets the offer again.
   */
  async function resetTrustedDevicePrompt(): Promise<void> {
    globalSettings.value = await globalSettingsRepo.saveGlobalSettings({
      trustedDevicePromptShown: false,
    });
  }

  // ── Phase 4 nag dismissals (device-local; PIN nag per member) ─────────────
  function isPinPromptDismissed(familyId: string, memberId: string): boolean {
    return !!globalSettings.value.pinPromptDismissed?.[`${familyId}:${memberId}`];
  }

  async function dismissPinPrompt(familyId: string, memberId: string): Promise<void> {
    globalSettings.value = await globalSettingsRepo.saveGlobalSettings({
      pinPromptDismissed: {
        ...globalSettings.value.pinPromptDismissed,
        [`${familyId}:${memberId}`]: new Date().toISOString(),
      },
    });
  }

  const kitPromptDismissed = computed(() => !!globalSettings.value.kitPromptDismissedAt);

  async function dismissKitPrompt(): Promise<void> {
    globalSettings.value = await globalSettingsRepo.saveGlobalSettings({
      kitPromptDismissedAt: new Date().toISOString(),
    });
  }

  async function setPasskeyPromptShown(): Promise<void> {
    globalSettings.value = await globalSettingsRepo.saveGlobalSettings({
      passkeyPromptShown: true,
    });
  }

  /**
   * Cache the exported family key for a specific family.
   * By default only stores when isTrustedDevice is true.
   * Pass `force: true` to bypass the trust check (e.g. during join flow
   * when the user just created a password on this device).
   */
  /**
   * Cache the family key for silent trusted-device open — Phase 4: stored as a
   * WRAPPED record (`trustedAutoOpen` service) instead of the retired plaintext
   * `cachedFamilyKeys`. Same trust gate + `force` semantics as before (`force` =
   * the user JUST proved a family secret on this device).
   */
  async function cacheFamilyKey(
    exportedKey: string,
    familyId: string,
    options?: { force?: boolean }
  ): Promise<void> {
    if (!options?.force && !isTrustedDevice.value) return;
    const { saveTrustedAutoOpenKey } = await import('@/services/auth/trustedAutoOpen');
    await saveTrustedAutoOpenKey(familyId, exportedKey);
    // One-time migration hygiene: a legacy plaintext entry for this family is now
    // superseded — delete it (fire-and-forget; the wrapped record is authoritative).
    if (globalSettings.value.cachedFamilyKeys?.[familyId]) {
      await clearLegacyPlaintextKey(familyId);
    }
  }

  /**
   * Retrieve this device's auto-open family key (base64 exported raw), or null.
   * ASYNC since Phase 4 (the wrapped record must be unwrapped). Lazy migration:
   * a legacy plaintext entry is wrapped into the new store and deleted on first
   * read, so existing trusted devices keep their silent open across the upgrade.
   */
  async function getCachedFamilyKey(familyId: string): Promise<string | null> {
    const { loadTrustedAutoOpenKey, saveTrustedAutoOpenKey } =
      await import('@/services/auth/trustedAutoOpen');
    const stored = await loadTrustedAutoOpenKey(familyId);
    if (stored) return stored;
    // Legacy plaintext migration path.
    const legacy = globalSettings.value.cachedFamilyKeys?.[familyId];
    if (!legacy) return null;
    try {
      await saveTrustedAutoOpenKey(familyId, legacy);
      await clearLegacyPlaintextKey(familyId);
      logEvent({
        level: 'info',
        surface: 'login-flow',
        message: 'auto_open_wrap_migrated',
        context: { action: 'migrated' },
      });
    } catch (e) {
      reportError({
        surface: 'login-flow',
        message: 'plaintext key migration to wrapped store failed — legacy value still used',
        error: e,
        severity: 'warning',
        context: { action: 'auto_open_migrate_failed' },
      });
    }
    return legacy;
  }

  async function clearLegacyPlaintextKey(familyId: string): Promise<void> {
    const existing = { ...(globalSettings.value.cachedFamilyKeys ?? {}) };
    delete existing[familyId];
    globalSettings.value = await globalSettingsRepo.saveGlobalSettings({
      cachedFamilyKeys: existing,
    });
  }

  /**
   * Clear the auto-open key (wrapped store + any legacy plaintext remnant).
   * With familyId: clear one entry. Without: clear all.
   */
  async function clearCachedFamilyKey(familyId?: string): Promise<void> {
    const { removeTrustedAutoOpenKey, clearAllTrustedAutoOpenKeys } =
      await import('@/services/auth/trustedAutoOpen');
    if (familyId) {
      await removeTrustedAutoOpenKey(familyId);
      await clearLegacyPlaintextKey(familyId);
    } else {
      await clearAllTrustedAutoOpenKeys();
      globalSettings.value = await globalSettingsRepo.saveGlobalSettings({
        cachedFamilyKeys: {},
      });
    }
  }

  function resetState() {
    settings.value = settingsRepo.getDefaultSettings();
    isLoading.value = false;
    error.value = null;
    loggedBackfillSkips.clear();
    backfillInFlight = null;
  }

  async function convertAmount(
    amount: number,
    from: CurrencyCode,
    to: CurrencyCode
  ): Promise<number | undefined> {
    return settingsRepo.convertAmount(amount, from, to);
  }

  return {
    // State
    settings,
    globalSettings,
    isLoading,
    error,
    // Getters
    baseCurrency,
    displayCurrency,
    theme,
    language,
    textSize,
    syncEnabled,
    aiProvider,
    aiTier,
    exchangeRates,
    exchangeRateAutoUpdate,
    exchangeRateLastFetch,
    beanieMode,
    soundEnabled,
    beanieLabEnabled,
    remindersEnabled,
    widgetLockScreenTitles,
    liveFlightChecksEnabled,
    liveFlightChangeAlerts,
    familyArrivalAlerts,
    familyArrivalLead,
    wallSleep,
    wallWeatherStyle,
    wallMemories,
    todoReminderLead,
    activityReminderLead,
    activityReminderBackfilledAt,
    travelReminderLeads,
    preferredCurrencies,
    effectiveDisplayCurrencies,
    customInstitutions,
    onboardingCompleted,
    weekStartDay,
    setChoreBlockStarts,
    setChoreRewards,
    country,
    showPublicHolidays,
    skipDocumentConsentPrompt,
    aiStatementConsentAcknowledgedAt,
    acknowledgeStatementConsent,
    aiIngredientsConsentAcknowledgedAt,
    acknowledgeIngredientsConsent,
    calendarClashNudgeEnabled,
    helpfulHintsEnabled,
    helpfulHintNotifyByType,
    helpfulHintLeadDays,
    dismissedHintKeys,
    feedbackOptOut,
    recentStartTimes,
    responsibilityCheckInWeeks,
    isTrustedDevice,
    trustedDevicePromptShown,
    passkeyPromptShown,
    // Actions
    setFeedbackOptOut,
    recordFeedbackPrompted,
    rememberStartTime,
    loadGlobalSettings,
    loadSettings,
    setBaseCurrency,
    setDisplayCurrency,
    setTheme,
    setLanguage,
    setTextSize,
    setSyncEnabled,
    setAutoSyncEnabled,
    setCalendarClashNudgeEnabled,
    setHelpfulHintsEnabled,
    setResponsibilityCheckInWeeks,
    setHelpfulHintNotifyType,
    setHelpfulHintLead,
    recordDismissedHint,
    forgetDismissedHint,
    pruneDismissedHints,
    setAIProvider,
    setAITier,
    setAIApiKey,
    setBeanieMode,
    setSoundEnabled,
    setBeanieLabEnabled,
    setRemindersEnabled,
    setWidgetLockScreenTitles,
    setLiveFlightChecksEnabled,
    setLiveFlightChangeAlerts,
    setFamilyArrivalAlerts,
    setFamilyArrivalLead,
    setWallSleep,
    setWallWeather,
    setWallMemories,
    setWallMemoryType,
    setTodoReminderLead,
    setActivityReminderLead,
    setActivityReminderBackfilledAt,
    setTravelReminderLead,
    setPreferredCurrencies,
    setOnboardingCompleted,
    setPlanTokenFor,
    markRecoveryKitConfirmed,
    setWeekStartDay,
    setCountry,
    familyCountry,
    weatherEnabled,
    weatherPlace,
    temperatureUnit,
    setWeatherEnabled,
    setWeatherPlace,
    setTemperatureUnit,
    addressSuggestionsEnabled,
    setAddressSuggestionsEnabled,
    resolveHomeTimeZoneNow,
    setHomeTimeZone,
    ensureHomeTimeZone,
    setShowPublicHolidays,
    setSkipDocumentConsentPrompt,
    addCustomInstitution,
    removeCustomInstitution,
    setExchangeRateAutoUpdate,
    updateExchangeRates,
    addExchangeRate,
    removeExchangeRate,
    setTrustedDevice,
    setTrustedDevicePromptShown,
    resetTrustedDevicePrompt,
    setPasskeyPromptShown,
    isPinPromptDismissed,
    dismissPinPrompt,
    kitPromptDismissed,
    dismissKitPrompt,
    cacheFamilyKey,
    getCachedFamilyKey,
    clearCachedFamilyKey,
    convertAmount,
    resetState,
  };
});
