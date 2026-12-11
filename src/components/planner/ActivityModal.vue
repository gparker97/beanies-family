<script setup lang="ts">
import { URL_PLACEHOLDER } from '@/constants/inputPlaceholders';
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue';
import MagicBeansQuickCard from '@/components/ai/MagicBeansQuickCard.vue';
import MagicMiscategorisedBanner from '@/components/ai/MagicMiscategorisedBanner.vue';
import BeanieFormModal from '@/components/ui/BeanieFormModal.vue';
import TogglePillGroup from '@/components/ui/TogglePillGroup.vue';
import FrequencyChips from '@/components/ui/FrequencyChips.vue';
import RecurrencePicker from '@/components/ui/RecurrencePicker.vue';
import BeanieTimeRange from '@/components/ui/BeanieTimeRange.vue';
import FamilyChipPicker from '@/components/ui/FamilyChipPicker.vue';
import AssigneePickerButton from '@/components/ui/AssigneePickerButton.vue';
import CurrencyAmountInput from '@/components/ui/CurrencyAmountInput.vue';
import FormFieldGroup from '@/components/ui/FormFieldGroup.vue';
import ActivityCategoryPicker from '@/components/ui/ActivityCategoryPicker.vue';
import CategoryGuessHint from '@/components/ui/CategoryGuessHint.vue';
import BaseInput from '@/components/ui/BaseInput.vue';
import LocationField from '@/components/ui/LocationField.vue';
import BeanieDatePicker from '@/components/ui/BeanieDatePicker.vue';
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue';
import RecurringPaymentPrompt from '@/components/ui/RecurringPaymentPrompt.vue';
import InfoHintBadge from '@/components/ui/InfoHintBadge.vue';
import InferredHint from '@/components/ui/InferredHint.vue';
import PhotoAttachments from '@/components/media/PhotoAttachments.vue';
import TripShortcutCard from '@/components/planner/TripShortcutCard.vue';
import { formatCurrencyWithCode } from '@/composables/useCurrencyDisplay';
import { calculateMonthlyFee } from '@/utils/finance';
import { resolveActivityRule, activityShadowFromRule } from '@/services/recurrence/adapters';
import { monthlyFactor, occurrenceCount } from '@/services/recurrence/recurrenceEngine';
import { diffPayload } from '@/utils/diffPayload';
import { locationLinksEnabled, placeCapturedLink } from '@/utils/location/locationLinks';
import { logEvent } from '@/services/telemetry/logEvent';
import { useLocationPair } from '@/composables/useLocationPair';
import { useFamilyStore } from '@/stores/familyStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useActivityStore } from '@/stores/activityStore';
import { usePhotoStore } from '@/stores/photoStore';
import { useTranslation } from '@/composables/useTranslation';
import { useMagicReader } from '@/composables/useMagicReader';
import { useFormModal } from '@/composables/useFormModal';
import { useEagerEntityCreate } from '@/composables/useEagerEntityCreate';
import { useFormValidation } from '@/composables/useFormValidation';
import { usePhotoEntityBinding } from '@/composables/usePhotoEntityBinding';
import { useAttentionPulse } from '@/composables/useAttentionPulse';
import { useOccasionForm, type OccasionAutoField } from '@/composables/useOccasionForm';
import { useCategoryGuess } from '@/composables/useCategoryGuess';
import { useActivityCategoryLabel } from '@/composables/useActivityCategoryLabel';
import { getActivityCategoryColor, getActivityFallbackEmoji } from '@/constants/activityCategories';
import { suggestActivityCategory } from '@/utils/categorySuggest';
import { isOccasionCategory } from '@/utils/occasions';
import {
  addHourToTime,
  endFollowsStart,
  formatNookDate,
  extractDatePart,
  addDaysYmd,
  daysBetweenYmd,
} from '@/utils/date';
import {
  isRepeatingActivity,
  minRepeatGapDays,
  shiftSpan,
  endDateOffsetDays,
} from '@/utils/calendar/activityDays';
import { fillTemplate } from '@/utils/fillTemplate';
import { normalizeAssignees, toAssigneePayload } from '@/utils/assignees';
import { safeExternalHref } from '@/utils/url';
// SECURITY: authorises the href. ensureHttpUrl preserves `javascript://…` (see url.ts).
const linkHref = computed(() => safeExternalHref(link.value));
import type {
  FamilyActivity,
  ActivityCategory,
  FeeSchedule,
  ReminderMinutes,
  CreateFamilyActivityInput,
  UpdateFamilyActivityInput,
} from '@/types/models';
import type { RecurrenceRule } from '@/types/recurrence';
import type { FieldConfidence } from '@/services/ai/types';
import type { ResultEnvelope } from '@/types/magicPayload';
import {
  ACTIVITY_LEAD_OPTIONS,
  ACTIVITY_LEAD_CHIP_KEYS,
  toActivityLeadOption,
} from '@/utils/reminderSchedule';

const props = defineProps<{
  open: boolean;
  activity?: FamilyActivity | null;
  defaultDate?: string;
  defaultStartTime?: string;
  defaultAssigneeIds?: string[];
  /**
   * Full field prefill for a NEW activity (e.g. extracted from a photo/invitation — #133).
   * Applied inside `onNew` after the base defaults; purely additive and non-breaking.
   */
  prefill?: Partial<CreateFamilyActivityInput>;
  /** Per-field confidence accompanying `prefill`; low-confidence fields are flagged for review. */
  prefillConfidence?: FieldConfidence;
  /**
   * The envelope the extraction arrived in, when this form was opened from magic beans.
   *
   * Present ONLY on that path — every other open path clears it — so its presence is what
   * decides whether "not right?" is offered. `MagicMiscategorisedBanner` then decides for
   * itself whether a correction is actually available.
   */
  prefillEnv?: ResultEnvelope;
  /**
   * The source document image (#133) to attach to the activity once the eager-create gate is
   * satisfiable. Attached via the existing PhotoAttachments / photo-upload path; the user can
   * remove it before saving like any other photo.
   */
  sourcePhoto?: File;
  readOnly?: boolean;
  occurrenceDate?: string;
}>();

const emit = defineEmits<{
  close: [];
  save: [data: CreateFamilyActivityInput | { id: string; data: UpdateFamilyActivityInput }];
  delete: [];
  'start-vacation-wizard': [defaults: { assigneeIds: string[]; date: string }];
  /** "Perform magic" — page closes this modal, runs the photo reader, reopens pre-filled. */
}>();

const { t } = useTranslation();
// Gates the "Perform magic" half of the Quick-start row (photo reader, #133).
const { canReadAny } = useMagicReader();

/** "Plan a trip" — hand off to the vacation wizard and close this modal. */
function startTripWizard(): void {
  emit('start-vacation-wizard', { assigneeIds: [...assigneeIds.value], date: date.value });
  emit('close');
}
const familyStore = useFamilyStore();
const settingsStore = useSettingsStore();
const activityStore = useActivityStore();
const photoStore = usePhotoStore();

// Form state
const icon = ref('');
const title = ref('');
const description = ref('');
const date = ref('');
const endDate = ref('');
const isAllDay = ref(false);
const startTime = ref('');
const endTime = ref('');
/**
 * Recurrence is carried by exactly TWO pieces of state (#70):
 *
 *  - `mode` — the one bit a `RecurrenceRule` cannot express: does this recur at
 *    all? Driven by the one-time/recurring cards at the top of the modal.
 *  - `rule` — the canonical cadence, owned entirely by `RecurrencePicker`.
 *
 * The legacy `recurrence`/`daysOfWeek`/`recurrenceEndDate` enum trio is NOT
 * kept alongside them: two independently-mutable representations of the same
 * cadence is the desync class docs/lessons.md warns about. The legacy shadow is
 * derived once, at the payload boundary, in `buildPayload`.
 */
/**
 * ONE-OFF is the default. Recurring is an explicit choice the user makes.
 *
 * It defaulted to `recurring`, which meant every activity created without touching the
 * control became a repeating series — the more consequential of the two, and the harder
 * to undo once occurrences exist. Defaults should fall on the side that is cheap to
 * change, and "make this repeat" is one tap away.
 */
const mode = ref<'one-off' | 'recurring'>('one-off');
const rule = ref<RecurrenceRule | null>(null);
/**
 * How many days each repeat of a repeating ALL-DAY activity lasts (1 = a single
 * day). Stored as `endDate` relative to `date`, the same shape the Google import
 * writes; see docs/plans/2026-09-27-multi-day-repeating-activities.md.
 */
const lastsDays = ref(1);
/**
 * The span as the form OPENED it (mode, all-day, rule and Lasts). Legacy or
 * imported data may already exceed the cap, and an unrelated edit (a new title)
 * must still save; but changing ANY of these (making a 10-day trip weekly, a
 * weekly repeat daily) is checked against the current cap.
 */
const spanShape = computed(() =>
  JSON.stringify([mode.value, isAllDay.value, rule.value, lastsDays.value])
);
const seededSpanShape = ref('');
/** A repeat may last until the next one starts, never into it. */
const maxLastsDays = computed(() => (rule.value ? minRepeatGapDays(rule.value) : 7));
const isRecurring = computed(() => mode.value === 'recurring');
const category = ref<ActivityCategory>('' as ActivityCategory);
const assigneeIds = ref<string[]>([]);
const dropoffMemberId = ref<string>('');
const pickupMemberId = ref<string>('');
/** #150: the location string and its picked place, bound as one pair. */
const locationPair = useLocationPair('location');
const { text: location, value: locationValue } = locationPair;
/** "Location or Link" once suggestions are live, today's "Location" otherwise. */
const locationLabel = computed(() =>
  t(locationLinksEnabled() ? 'planner.field.locationOrLink' : 'planner.field.location')
);
const feeSchedule = ref<FeeSchedule>('none');
const feeAmount = ref<number | undefined>(undefined);
const feeCurrency = ref('');
const feeCustomPeriod = ref<number | undefined>(undefined);
const feeCustomPeriodUnit = ref<'weeks' | 'months'>('weeks');
const createRecurringPayment = ref(false);
const feePayFromAccountId = ref('');
const instructorName = ref('');
const instructorContact = ref('');
// Defaults to the device's configured activity lead (Settings → Reminders),
// NOT 0. `0` is the chip's "None" and now genuinely suppresses the OS reminder,
// so defaulting to it would mean every newly created activity silently never
// reminds.
// No cast: settingsStore.activityReminderLead is already narrowed to a valid
// ReminderMinutes at the getter (the single read site every consumer uses).
const reminderMinutes = ref<ReminderMinutes>(settingsStore.activityReminderLead);
const notes = ref('');
const link = ref('');
const isActive = ref(true);
const color = ref('');
const showMoreDetails = ref(false);
/**
 * The optional year of an occasion (#137): born in, married in, year of passing, since.
 * An emptied field is `undefined` (see the input's binding), and only a valid year in
 * occasion mode ever reaches the payload (`useOccasionForm.payloadYear`).
 */
const occasionYear = ref<number | undefined>(undefined);
/** The member creating or editing this activity: `createdBy`, and the default rememberer. */
const authorId = computed(() => (familyStore.currentMember ?? familyStore.owner)?.id);

// --- Document-extraction prefill (#133) ---
// Below this per-field confidence we visually flag the field for the user to double-check.
const LOW_CONFIDENCE_THRESHOLD = 0.5;
// True only when the current NEW form was opened with an extraction prefill — gates the
// low-confidence hints so a normal manual "add" never shows them.
const wasPrefilled = ref(false);
// The #133 source document staged for attach (set in onNew; attached once the gate clears).
const pendingSourcePhoto = ref<File | null>(null);
// Local object-URL preview of the staged source photo, shown in the photos section the moment
// the AI draft opens — BEFORE the activity is eager-created (the real Drive upload still happens
// via maybeAttachSourcePhoto once the gate clears). Lifecycle is explicit so the object URL is
// always revoked (no leak): replaced on re-stage, dropped once the real photo binds (entityId
// set) or the modal closes, and on unmount.
const sourcePhotoPreviewUrl = ref<string | null>(null);
function setSourcePhotoPreview(file: File | null): void {
  if (sourcePhotoPreviewUrl.value) URL.revokeObjectURL(sourcePhotoPreviewUrl.value);
  sourcePhotoPreviewUrl.value = file ? URL.createObjectURL(file) : null;
}

/** Apply an optional extraction prefill over the just-set onNew defaults (additive). */
/**
 * Guards BOTH time watchers below while a block of fields is being seeded at once — the
 * convenience "end = start + 1h" sync AND the `end < start` clamp. 'pre' watchers are QUEUED,
 * so without it the queue flushes after the block and clobbers values that were deliberately
 * set. Both the edit path and the AI-prefill path need it, for the same reason.
 *
 * ⚠️ The CLAMP matters as much as the sync, and guarding only the sync looked like a fix.
 * `onNew` seeds 09:00/10:00, which queues the clamp; the prefill then sets a later start, the
 * suppressed sync stands down, and the unsuppressed clamp fires with the STALE 10:00 and
 * forces the end back to the start — a zero-length activity. It also destroys a legitimate
 * overnight extraction (19:00 → 00:30 became 19:00 → 19:00), which the document plainly said
 * and nothing told the user had been changed.
 */
let suppressTimeWatchers = false;

function applyPrefill(): void {
  wasPrefilled.value = false;
  const p = props.prefill;
  if (!p) return;
  wasPrefilled.value = true;
  // Photo-extracted events default to one-time, overriding onNew's 'weekly' (an invitation
  // is almost always a single occurrence). Forward-compatible: honours an explicit recurrence
  // if a prefill ever carries one (e.g. a detected repeating event).
  // A photo-extracted event is almost always a single occurrence; honour an
  // explicit recurrence if a prefill ever carries one.
  mode.value = (p.recurrence ?? 'none') === 'none' ? 'one-off' : 'recurring';
  if (p.recurrence && p.recurrence !== 'none') {
    rule.value =
      resolveActivityRule({
        recurrence: p.recurrence,
        date: p.date ?? date.value,
        daysOfWeek: p.daysOfWeek,
        recurrenceEndDate: p.recurrenceEndDate,
      })?.rule ?? null;
  }
  if (p.title !== undefined) title.value = p.title;
  if (p.date) date.value = p.date;
  // A captured call link goes with the place, where it reads as Join Call (#153); any other
  // link stays the plain link below. Decided once, on the values this form receives.
  const placed = placeCapturedLink(p.location, p.link);
  if (placed.outcome === 'call-to-location' || placed.outcome === 'call-kept-in-link') {
    logEvent({
      level: 'info',
      surface: 'ai-activity-capture',
      message: 'captured link placed',
      context: { action: placed.outcome },
    });
  }
  if (placed.location !== undefined) {
    locationPair.seed({ location: placed.location });
  }
  if (p.description !== undefined) description.value = p.description;
  // AI-extracted prep notes route to the VISIBLE `notes` field, which lives inside the
  // collapsed "Add more details" section — reveal it so the prefilled notes aren't hidden
  // (onNew sets showMoreDetails=false before this runs).
  if (p.notes !== undefined) {
    notes.value = p.notes;
    showMoreDetails.value = true;
  }
  // The event's web address (#113) sits in the same collapsed section, so it is revealed too.
  if (placed.link) {
    link.value = placed.link;
    showMoreDetails.value = true;
  }
  if (p.isAllDay !== undefined) isAllDay.value = p.isAllDay;

  // ⚠️ SUPPRESS THE END-TIME SYNC ACROSS BOTH ASSIGNMENTS.
  //
  // 'pre' watchers are queued, not synchronous. Without this, assigning `startTime` queues the
  // convenience watcher below; `endTime` is then set from the extraction; and the queue flushes
  // AFTERWARDS and overwrites it with start + 1h. The result was that an extracted end time was
  // discarded every single time — a document that clearly said "2pm to 4:30pm" produced a 3pm
  // end, silently, and the user had to notice.
  //
  // The edit path already guarded this (see the `props.open` watcher); the prefill path did not.
  suppressTimeWatchers = true;
  if (p.startTime) startTime.value = p.startTime;
  // An extraction that found a start but no end gets the same convenience default a manual
  // entry does — applied HERE rather than left to the suppressed watcher, which by definition
  // is not going to run. Left out, the field keeps `onNew`'s 10:00 against a 14:00 start.
  if (p.endTime) endTime.value = p.endTime;
  else if (p.startTime) endTime.value = addHourToTime(p.startTime);
  // ⚠️ The clamp is SUPPRESSED above but applied here, deliberately, on the extraction's own
  // pair rather than on whatever stale value the queue happened to hold.
  //
  // Suppressing it outright looked like the better fix — a flyer reading "7pm to 12:30am" then
  // keeps its real end. But nothing else in the app handles an end before a start: the sibling
  // edit modal re-clamps it on the first touch, `useScheduledReminders` resolves 00:30 on the
  // START day and silently drops every reminder for the activity, and the week/day grid draws
  // a negative-height sliver. Preserving it would have shipped data three other subsystems
  // mishandle. Overnight support is a real gap and a follow-up; until then this stays
  // CONSISTENT with every other way an activity is created.
  if (endTime.value && startTime.value && endTime.value < startTime.value) {
    endTime.value = startTime.value;
  }
  void nextTick(() => {
    suppressTimeWatchers = false;
  });
  // Inferred category (when matched) — the category watch derives the icon + colour.
  if (p.category) category.value = p.category;
}

const titleLowConfidence = computed(
  () =>
    wasPrefilled.value &&
    !!props.prefillConfidence &&
    props.prefillConfidence.title < LOW_CONFIDENCE_THRESHOLD &&
    !!title.value.trim()
);

// Auto-labelled frequency chips shown inside the Schedule section when
// `recurrence !== 'none'`. The 'none' / one-off option is handled by the
// mode-toggle CARDS at the top of the modal (not by the chip row), so the
// chips here only enumerate the 4 recurring kinds.
//
// Labels are derived live from the activity's current `date` — so changing
// the start date updates "Monthly on the 14th" → "Monthly on the 15th"
// without an extra round-trip.
//
// Multi-day weekly (e.g. Mon + Wed + Fri) is weekly-only by design: biweekly
// anchors to a single weekday and monthly variants anchor to a single date.
// When the user has picked >1 day, the non-weekly chips are disabled with a
// hint explaining why — keeps them discoverable rather than silently hiding,
// and prevents silently losing extra day-of-week selections on a chip swap.
// (#70) The chip option list and its "multi-day is weekly-only" disabled-hint
// are gone: `RecurrencePicker`'s model makes that state unrepresentable
// (multiple weekdays exist only for interval 1), so there is nothing to warn
// about and no chip to disable.

/**
 * The top-of-modal cards split "one-time" vs "recurring" — the first-order
 * decision. Toggling only flips `mode`; `rule` is left untouched, so a
 * recurring → one-time → recurring round-trip restores the user's WHOLE
 * schedule (interval, weekdays, end), not just the coarse frequency kind the
 * old `lastRecurringKind` remembered.
 */
function setRecurrenceMode(next: 'recurring' | 'one-off'): void {
  mode.value = next === 'one-off' ? 'one-off' : 'recurring';
}

// Check if any "more details" field has data (for auto-expand in edit mode)
function hasDetailData(activity: FamilyActivity): boolean {
  return !!(
    activity.notes ||
    activity.link ||
    activity.instructorName ||
    activity.instructorContact ||
    (activity.feeAmount && activity.feeAmount > 0) ||
    // NOTE: `reminderMinutes` is deliberately absent — the reminder field was
    // promoted out of this collapsible, so it can no longer be a reason to
    // auto-expand it (and with a non-zero default it would expand on nearly
    // every activity).
    !activity.isActive
  );
}

// Reset form when modal opens
const { isEditing, isSubmitting } = useFormModal(
  () => props.activity,
  () => props.open,
  {
    onEdit: (activity) => {
      icon.value = activity.icon ?? '';
      title.value = activity.title;
      description.value = activity.description ?? '';
      // Seed from the OCCURRENCE being edited, not the series start. The banner
      // above the form already shows `occurrenceDate`; seeding `activity.date`
      // here made the form display two different dates, and — because
      // `buildPayload` emits `date` unconditionally — silently moved the
      // occurrence to the series start on a "just this item" save. See
      // docs/plans/2026-08-15-recurring-occurrence-edit-data-loss.md.
      //
      // RECURRING ONLY. `occurrenceDate` is also supplied for a NON-recurring
      // multi-day all-day activity (every day of its range is a clickable
      // occurrence), where `date` is the range START. Seeding the clicked day
      // there would show the wrong start date and let a one-day nudge truncate
      // the trip — there is no scope modal on a one-off to catch it.
      date.value =
        activity.recurrence !== 'none' ? (props.occurrenceDate ?? activity.date) : activity.date;
      // A series' `endDate` is relative to the SERIES start; the form's date is the
      // opened occurrence. Re-based, so switching an occurrence to one-off keeps
      // that repeat's days instead of an end date weeks before its start.
      endDate.value =
        (isRepeatingActivity(activity) ? shiftSpan(activity, date.value) : activity.endDate) ?? '';
      isAllDay.value = activity.isAllDay ?? false;
      startTime.value = activity.startTime ?? '';
      endTime.value = activity.endTime ?? '';
      mode.value = activity.recurrence === 'none' ? 'one-off' : 'recurring';
      // The SERIES start, which for a recurring activity differs from `date`
      // (seeded from the opened occurrence).
      seriesAnchorReady.value = false;
      seriesAnchor.value = extractDatePart(activity.date);
      // Resolve through the shared adapter: `rule` when the series has one,
      // else derived from the legacy fields. An untouched form therefore emits
      // no `rule` at all (the diff below sees no change), so a legacy series
      // stays on the legacy expansion path until deliberately edited.
      rule.value = resolveActivityRule(activity)?.rule ?? null;
      // Any end after the start, timed or all-day: a timed Fri 18:00 - Sun 18:00
      // repeat ticked all-day then shows (and keeps) its real 3 days.
      lastsDays.value = endDateOffsetDays(activity) + 1;
      category.value = activity.category;
      assigneeIds.value = normalizeAssignees(activity);
      dropoffMemberId.value = activity.dropoffMemberId ?? '';
      pickupMemberId.value = activity.pickupMemberId ?? '';
      locationPair.seed(activity);
      feeSchedule.value = activity.feeSchedule === 'none' ? 'per_session' : activity.feeSchedule;
      feeAmount.value = activity.feeAmount ?? 0;
      feeCurrency.value = activity.feeCurrency ?? settingsStore.displayCurrency;
      createRecurringPayment.value = !!activity.linkedRecurringItemId;
      feePayFromAccountId.value = activity.payFromAccountId ?? '';
      feeCustomPeriod.value = activity.feeCustomPeriod;
      feeCustomPeriodUnit.value = activity.feeCustomPeriodUnit ?? 'weeks';
      instructorName.value = activity.instructorName ?? '';
      instructorContact.value = activity.instructorContact ?? '';
      reminderMinutes.value = activity.reminderMinutes;
      notes.value = activity.notes ?? '';
      link.value = activity.link ?? '';
      isActive.value = activity.isActive;
      color.value = activity.color ?? getActivityCategoryColor(activity.category);
      showMoreDetails.value = hasDetailData(activity);
      // The stored year, so the edit baseline carries it and an untouched edit emits nothing.
      occasionYear.value = activity.occasionYear;
      // A create session's occasion defaults, notes and date caption never leak into an edit.
      occasion.reset();
      // Nor its category guess (#152): the drawer is reused for new and edit.
      categoryGuess.reset();
      wasPrefilled.value = false; // editing an existing activity is never a prefill
      // Usually null, but the AI "update existing" flow opens an existing activity in edit mode
      // WITH a source document to attach — stage it symmetrically with onNew so it binds to this
      // activity. Manual edits never set props.sourcePhoto (the page clears it), so this is null.
      pendingSourcePhoto.value = props.sourcePhoto ?? null;
      setSourcePhotoPreview(props.sourcePhoto ?? null);
    },
    onNew: () => {
      icon.value = '';
      title.value = '';
      description.value = '';
      date.value = props.defaultDate ?? todayStr();
      endDate.value = '';
      isAllDay.value = false;
      startTime.value = props.defaultStartTime ?? '09:00';
      endTime.value = addHourToTime(startTime.value);
      // Matches the initial value above: a fresh form is a one-off until asked otherwise.
      mode.value = 'one-off';
      rule.value = null;
      lastsDays.value = 1;
      seriesAnchorReady.value = false;
      seriesAnchor.value = date.value;
      category.value = '' as ActivityCategory;
      assigneeIds.value = props.defaultAssigneeIds ?? [];
      dropoffMemberId.value = '';
      pickupMemberId.value = '';
      locationPair.reset();
      feeSchedule.value = 'per_session';
      feeAmount.value = 0;
      feeCurrency.value = settingsStore.displayCurrency;
      createRecurringPayment.value = false;
      feePayFromAccountId.value = '';
      feeCustomPeriod.value = undefined;
      feeCustomPeriodUnit.value = 'weeks';
      instructorName.value = '';
      instructorContact.value = '';
      reminderMinutes.value = settingsStore.activityReminderLead;
      notes.value = '';
      link.value = '';
      isActive.value = true;
      color.value = '';
      showMoreDetails.value = false;
      occasionYear.value = undefined;
      // Apply an extraction prefill, if any, over the defaults just set above.
      applyPrefill();
      // After the prefill, so the date the form opened on (a calendar click, an extracted
      // date) is never mistaken for a birth year.
      occasion.reset(date.value);
      categoryGuess.reset();
      // Stage the source document; maybeAttachSourcePhoto() attaches it once the gate clears.
      // Show it as a local preview immediately so the user sees it on the fresh AI draft.
      pendingSourcePhoto.value = props.sourcePhoto ?? null;
      setSourcePhotoPreview(props.sourcePhoto ?? null);
    },
  }
);

// When category changes, auto-set icon and color
watch(category, (newCategory) => {
  if (!newCategory) {
    // A guess that cleared (#152: "Softball" retyped to "Meeting") must not leave the softball
    // icon and colour behind. Only script writes them in this form, so in a new activity they
    // simply follow. An edit keeps a saved activity's stored icon when it has no category.
    if (!isEditing.value) {
      icon.value = '';
      color.value = '';
    }
    return;
  }
  icon.value = getActivityFallbackEmoji(newCategory);
  color.value = getActivityCategoryColor(newCategory);
});

// NOTE (#70): the weekday re-anchor watcher that lived here is GONE.
// `RecurrencePicker` now owns re-anchoring — it re-derives an untouched weekday
// set (and the monthly day) when its `start-date` changes, using the same
// "untouched" heuristic. Keeping a second copy here is exactly how two
// re-anchor rules drift apart. `suppressDaysOfWeekSync` went with it: it was a
// modal-local flag and could never have suppressed a watcher inside the picker
// anyway — the fix is that the picker is anchored on the SERIES start date
// (`seriesAnchor`), not the occurrence-seeded `date`, so populating an edit
// cannot re-anchor anything.

/**
 * Baseline snapshot of the form payload, taken once per open in edit mode.
 *
 * `handleSave` diffs against this so the emitted update contains ONLY what the
 * user actually changed. Diffing against `props.activity` instead would couple
 * correctness to `buildPayload`'s derivations (`payFromAccountId: ''`,
 * `feeSchedule: 'none'`, the legacy `assigneeId` mirror) staying in lockstep
 * with the stored shape forever — and, since `date` is now seeded from
 * `occurrenceDate`, would emit `date` on every recurring occurrence edit.
 *
 * `null` when there is nothing to diff against (a create, including the
 * eager-create path where the entity exists but `onEdit` never ran). The rule
 * is one line: no baseline → no diff → emit the full payload.
 *
 * ALSO null for the AI "update existing activity" flow. There, the page passes
 * an in-memory object merged from the extraction that was NEVER PERSISTED, so
 * the extracted fields are already in the baseline — the user reviews, changes
 * nothing, saves, the diff comes back empty and every extracted field is
 * silently discarded. `props.sourcePhoto` is the flow's marker (set by
 * `applyUpdateExisting`), and a full payload is what that flow wants anyway.
 */
const editBaseline = ref<CreateFamilyActivityInput | null>(null);
watch(
  () => props.open,
  (open) => {
    if (open && props.activity) {
      // Suppress the startTime watcher during edit population. Vue's default
      // 'pre' watchers are queued, not synchronous: onEdit's field assignments
      // queue those callbacks, and this watcher — registered later on the same
      // `props.open` source — sets the flag before the queue flushes.
      // (#70: the daysOfWeek flag is gone with the watcher it guarded.)
      suppressTimeWatchers = true;
      nextTick(() => {
        suppressTimeWatchers = false;
        // Only NOW may the series-anchor watcher act on `date` changes: both
        // refs are seeded, so any further change is a real user edit rather
        // than the previous open's value flushing through.
        seriesAnchorReady.value = true;
        // Taken AFTER the flags release so watcher-settled values are part of
        // the baseline rather than surfacing as phantom user changes.
        // Skipped for the AI update-existing flow — see the ref's docblock.
        editBaseline.value = props.sourcePhoto ? null : withRepairableEndDate(buildPayload());
        // The AI update flow opens on EXTRACTED values, never saved: nothing to
        // grandfather, so the Lasts cap always applies there.
        seededSpanShape.value = props.sourcePhoto ? '' : spanShape.value;
      });
    } else if (open) {
      // New-activity path: `onNew` has seeded `date` + `seriesAnchor`.
      nextTick(() => {
        seriesAnchorReady.value = true;
        seededSpanShape.value = spanShape.value;
      });
      editBaseline.value = null;
    } else {
      seriesAnchorReady.value = false;
      editBaseline.value = null;
    }
  }
);
// The end follows the start only while it is untouched (empty, start + 1h, or now before the
// start); an end set by hand stays put. See `endFollowsStart`.
watch(startTime, (newStart, oldStart) => {
  if (suppressTimeWatchers || !newStart) return;
  if (endFollowsStart(oldStart ?? '', newStart, endTime.value)) {
    endTime.value = addHourToTime(newStart);
  }
});
// Clamp endTime to not be before startTime — a USER edit only. See the flag's header for why
// it must stand down while a block of fields is seeded.
watch(endTime, (newEnd) => {
  if (suppressTimeWatchers || !newEnd || !startTime.value) return;
  if (newEnd < startTime.value) {
    endTime.value = startTime.value;
  }
});

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The date the recurrence rule is anchored to.
 *
 * CRITICAL (#70): this is the SERIES start, not `date`. For a recurring
 * activity `date` is deliberately seeded from `props.occurrenceDate` (see the
 * 2026-08-15 occurrence-edit work), so binding the picker to it would anchor
 * the rule on whichever occurrence the user opened — e.g. opening the February
 * occurrence of a clamped "31st" series would re-derive `monthlyDay = 28` and
 * permanently reschedule the whole series on save.
 */
const seriesAnchor = ref('');

/**
 * Keep the series anchor in step with the user's date edits.
 *
 * `props.activity.date` alone is a CONSTANT while the modal is open, so binding
 * the picker to it makes the picker's own re-anchor watcher unreachable in edit
 * mode. Instead the anchor moves by the same DELTA the user applied to `date`,
 * which is exactly what `useActivityScopeEdit.shiftAnchor` does to the stored
 * template on save. The two therefore agree.
 *
 * GUARDED BY `seriesAnchorReady`: this modal is never `v-if`'d away
 * (FamilyPlannerPage/FamilyNookPage bind `:open`), so `date` survives between
 * opens and this watcher would otherwise fire on the NEXT open with `oldDate`
 * still holding the PREVIOUS session's date — shifting the new activity's
 * anchor by a delta the user never applied. The flag is cleared on open and set
 * only once `onNew`/`onEdit` has seeded both refs.
 */
const seriesAnchorReady = ref(false);
watch(date, (newDate, oldDate) => {
  if (!seriesAnchorReady.value) return;
  if (!newDate || !oldDate || !seriesAnchor.value) return;
  const deltaDays = daysBetweenYmd(oldDate, newDate);
  if (!Number.isFinite(deltaDays) || deltaDays === 0) return;
  seriesAnchor.value = addDaysYmd(seriesAnchor.value, deltaDays);
});

// --- Occasions (#137) ---
// The field groups an occasion default can fill, for their one-shot pulse.
type FieldGroupRef = { $el?: HTMLElement } | null;
const scheduleGroupRef = ref<FieldGroupRef>(null);
const allDayGroupRef = ref<FieldGroupRef>(null);
const peopleGroupRef = ref<FieldGroupRef>(null);
const reminderGroupRef = ref<FieldGroupRef>(null);
const locationGroupRef = ref<FieldGroupRef>(null);
const categoryGroupRef = ref<FieldGroupRef>(null);
const OCCASION_FIELD_REFS: Record<OccasionAutoField, typeof scheduleGroupRef> = {
  schedule: scheduleGroupRef,
  allDay: allDayGroupRef,
  people: peopleGroupRef,
  reminder: reminderGroupRef,
};

const occasion = useOccasionForm({
  category,
  title,
  date,
  mode,
  rule,
  isAllDay,
  reminderMinutes,
  assigneeIds,
  occasionYear,
  seriesAnchorReady,
  isCreate: () => !props.activity,
  authorId: () => authorId.value,
  fieldEl: (field) => OCCASION_FIELD_REFS[field].value?.$el,
});
const {
  occasionMode,
  onCategoryPicked,
  onTitleCommit,
  autoSetHint,
  yearIssue,
  yearLabel,
  yearErrorMessage,
  yearErrorNow,
  yearPreview,
  bigOneNote,
  dateMovedCaption,
} = occasion;

// --- Category guess (#152) ---
// The category the title names, picked as it is typed in a new activity. An occasion is shown
// but not written until the title is committed (`onTitleCommit`), so occasion mode never starts
// mid-word. Declared after `useFormModal`: the guess watcher reads `isEditing` as it is created.
const { categoryLabel: activityCategoryLabel } = useActivityCategoryLabel();
const categoryGuess = useCategoryGuess({
  kind: 'activity',
  text: title,
  // The guess writes plain ids it took from the activity table, so the narrowing is safe.
  category: computed({
    get: () => category.value,
    set: (id: string) => (category.value = id as ActivityCategory),
  }),
  suggest: suggestActivityCategory,
  enabled: () => !isEditing.value,
  defer: isOccasionCategory,
  pickerEl: () => categoryGroupRef.value?.$el,
  describe: (id) => ({ icon: getActivityFallbackEmoji(id), label: activityCategoryLabel(id) }),
  // A pick goes through the occasion-aware writer, so picking an occasion applies its defaults.
  write: (id) => void onCategoryPicked(id),
});

/**
 * Leaving the title commits the occasion it names, unless Change already declined that guess:
 * a declined occasion must not come back as the very next press blurs the title.
 */
function onTitleChange(): void {
  if (categoryGuess.declined.value) return;
  void onTitleCommit();
}

/** Logistics already on the form (an edit, an AI prefill): never hidden behind the toggle. */
const hasLogisticsData = computed(
  () => !!(location.value.trim() || dropoffMemberId.value || pickupMemberId.value || hasCost.value)
);
/** Location, drop-off/pick-up and cost wait behind "Add more details" for an empty occasion. */
const showLogistics = computed(
  () => !occasionMode.value || showMoreDetails.value || hasLogisticsData.value
);

const { reveal } = useAttentionPulse();
async function toggleMoreDetails(): Promise<void> {
  showMoreDetails.value = !showMoreDetails.value;
  // In occasion mode opening the section also brings the logistics back, in their usual place
  // above it, so take the eye there.
  if (!showMoreDetails.value || !occasionMode.value || hasLogisticsData.value) return;
  await nextTick();
  reveal(locationGroupRef.value?.$el);
}

/**
 * "All sessions" pricing needs a finite session count, which exists only when
 * the series actually ends — by date OR after a set number of times (#70; the
 * latter is newly expressible via the picker).
 */
const allScheduleEnabled = computed(
  () => isRecurring.value && !!rule.value && rule.value.end.kind !== 'never'
);

const feeScheduleChipOptions = computed(() => {
  const allChip = {
    value: 'all',
    label: t('planner.fee.all'),
    ...(allScheduleEnabled.value
      ? {}
      : { disabled: true, disabledHint: t('planner.fee.allDisabledHint') }),
  };
  // Order: Per Session, All Sessions, then periodic options
  const periodic: FeeSchedule[] = ['weekly', 'monthly', 'yearly', 'custom'];
  return [
    { value: 'per_session', label: t('planner.fee.per_session') },
    allChip,
    ...periodic.map((f) => ({ value: f, label: t(`planner.fee.${f}` as const) })),
  ];
});

// Reset feeSchedule away from 'all' if end date is cleared
watch(
  () => allScheduleEnabled.value,
  (enabled) => {
    if (!enabled && feeSchedule.value === 'all') {
      feeSchedule.value = 'per_session';
    }
  }
);

// Generated from the shared option list, so the chips and the Settings default
// select can never offer different values (they used to: LEAD_OPTIONS carried
// 120/180, which the chips could not render and 180 isn't even a ReminderMinutes).
const reminderChipOptions = computed(() =>
  ACTIVITY_LEAD_OPTIONS.map((m) => ({ value: String(m), label: t(ACTIVITY_LEAD_CHIP_KEYS[m]) }))
);

const hasCost = computed(() => (feeAmount.value ?? 0) > 0);

const isAllSchedule = computed(() => feeSchedule.value === 'all');

const calculatedMonthly = computed(() => {
  if (!hasCost.value || feeSchedule.value === 'none' || isAllSchedule.value) return 0;
  if (!isRecurring.value || !rule.value) return 0; // one-time — no monthly equivalent
  return calculateMonthlyFee({
    feeSchedule: feeSchedule.value,
    feeAmount: feeAmount.value ?? 0,
    // The REAL occurrence rate, straight off the canonical rule — not "sessions
    // per week", which was only ever correct for weekly activities (#70).
    monthlyOccurrences: monthlyFactor(rule.value),
    feeCustomPeriod: feeCustomPeriod.value,
    feeCustomPeriodUnit: feeCustomPeriodUnit.value,
  });
});

/**
 * Session count for the "all sessions" fee breakdown.
 *
 * (#70) Was a hand-rolled walk that only handled `weekly` — daily, biweekly and
 * yearly all fell into a MONTHS count, so a daily class was priced per month.
 * Now the engine counts, which also means a count-bounded (`afterCount`) series
 * works, which the old `recurrenceEndDate`-based version could not express.
 * `occurrenceCount` returns null for an unbounded or uncountable series; 0 here
 * makes `perSessionCost` return 0 rather than dividing by a wrong number.
 */
const totalSessions = computed(() => {
  if (!isAllSchedule.value || !rule.value) return 0;
  return occurrenceCount(rule.value, seriesAnchor.value) ?? 0;
});

const perSessionCost = computed(() => {
  if (!isAllSchedule.value || !hasCost.value || totalSessions.value <= 0) return 0;
  return Math.round((Math.abs(feeAmount.value ?? 0) / totalSessions.value) * 100) / 100;
});

// Required fields. The fee rules apply only while their controls are on screen (a recurring
// activity with a cost), so a one-off activity is never blocked by a hidden fee field.
const v = useFormValidation(
  'activity',
  () => ({
    title: () => title.value.trim().length > 0,
    date: () => !!date.value,
    // Optional for an occasion: nobody remembering means all adults get the heads-up.
    ...(occasionMode.value ? {} : { assignees: () => assigneeIds.value.length > 0 }),
    ...(occasionMode.value
      ? { occasionYear: () => !occasionYear.value || yearIssue.value === 'ok' }
      : {}),
    ...(isRecurring.value && isAllDay.value
      ? {
          lasts: () =>
            spanShape.value === seededSpanShape.value ||
            (Number.isInteger(lastsDays.value) &&
              lastsDays.value >= 1 &&
              lastsDays.value <= maxLastsDays.value),
        }
      : {}),
    // A cost counts as logistics data, so these fields are always rendered when they apply.
    ...(isRecurring.value && hasCost.value
      ? {
          feeSchedule: () => feeSchedule.value !== 'none',
          customPeriod: () => feeSchedule.value !== 'custom' || (feeCustomPeriod.value ?? 0) > 0,
        }
      : {}),
  }),
  { open: () => props.open }
);

/** The eager-create / photo gate's fields (the fee rules are deliberately not part of it). */
const EAGER_CREATE_FIELDS = ['title', 'date', 'assignees'] as const;

const modalTitle = computed(() =>
  isEditing.value ? t('planner.editActivity') : t('planner.newActivity')
);

const saveLabel = computed(() =>
  isEditing.value ? t('modal.saveActivity') : t('modal.addActivity')
);

/**
 * A repeat whose stored `endDate` is on or before its `date` reads as one day, so
 * the form's payload carries no `endDate`, and neither would a baseline built the
 * same way: the bad value would survive every save. Seeding the baseline with it
 * makes any save write the cleared value.
 */
function withRepairableEndDate(baseline: CreateFamilyActivityInput): CreateFamilyActivityInput {
  const a = props.activity;
  if (a && isRepeatingActivity(a) && a.endDate && a.endDate <= a.date) {
    return { ...baseline, endDate: a.endDate };
  }
  return baseline;
}

/**
 * A one-off spans days through its visible end date (only forward: an end before
 * the start would expand to nothing). A repeating all-day activity spans days
 * through "Lasts", written as `endDate` relative to the form's date. On an edit
 * the value reaches the store only when it DIFFERS from the baseline (built by
 * this same function), so an untouched span is never rewritten.
 */
function payloadEndDate(): string | undefined {
  if (!isAllDay.value) {
    // No end-date field on a timed form, but a timed record can carry one (a
    // Fri 18:00 - Sun 18:00 import, read by Google). Keep it, relative to the
    // form's date, when the record was already timed; clear it when the user
    // just switched an all-day record to timed.
    const a = props.activity;
    return a && a.isAllDay !== true ? shiftSpan(a, date.value) : undefined;
  }
  if (isRecurring.value) {
    return lastsDays.value > 1 ? addDaysYmd(date.value, lastsDays.value - 1) : undefined;
  }
  return endDate.value && endDate.value > date.value ? endDate.value : undefined;
}

/**
 * Build the activity payload from current form state. Used by both
 * the eager-create path (photos require an entity id before save) and
 * the final emit('save') handler. Includes `photoIds` from the binding
 * composable so eager-uploaded photos persist on first save.
 */
function buildPayload(): CreateFamilyActivityInput {
  const assigneePayload = toAssigneePayload(assigneeIds.value);

  return {
    title: title.value.trim(),
    icon: icon.value || undefined,
    description: description.value.trim() || undefined,
    date: date.value,
    endDate: payloadEndDate(),
    isAllDay: isAllDay.value || undefined,
    startTime: isAllDay.value ? undefined : startTime.value || undefined,
    endTime: isAllDay.value ? undefined : endTime.value || undefined,
    // #70: the canonical rule is authoritative; the legacy enum trio is derived
    // HERE and nowhere else, so the two can never drift. A one-time activity
    // carries no rule at all.
    rule: isRecurring.value && rule.value ? rule.value : undefined,
    ...(isRecurring.value && rule.value
      ? activityShadowFromRule(rule.value)
      : { recurrence: 'none' as const, daysOfWeek: undefined, recurrenceEndDate: undefined }),
    category: category.value,
    // ALWAYS present, never a conditional spread: `diffPayload` deletes a field only when its
    // key is present as `undefined`, so leaving it out would keep an old year after it was
    // cleared or the category left Occasions. Valid years only (the eager photo path too).
    occasionYear: occasion.payloadYear.value,
    ...assigneePayload,
    dropoffMemberId: dropoffMemberId.value || undefined,
    pickupMemberId: pickupMemberId.value || undefined,
    ...locationPair.patch(location.value.trim() || undefined),
    feeSchedule: hasCost.value ? feeSchedule.value : ('none' as FeeSchedule),
    feeAmount: hasCost.value ? feeAmount.value : undefined,
    feeCurrency: hasCost.value ? feeCurrency.value : undefined,
    ...(hasCost.value && feeSchedule.value === 'custom' && feeCustomPeriod.value
      ? { feeCustomPeriod: feeCustomPeriod.value, feeCustomPeriodUnit: feeCustomPeriodUnit.value }
      : {}),
    ...(hasCost.value && createRecurringPayment.value && feePayFromAccountId.value
      ? { payFromAccountId: feePayFromAccountId.value }
      : { payFromAccountId: '' }),
    instructorName: instructorName.value.trim() || undefined,
    instructorContact: instructorContact.value.trim() || undefined,
    reminderMinutes: reminderMinutes.value,
    notes: notes.value.trim() || undefined,
    link: link.value.trim() || undefined,
    ...(binding.photoIds.value.length ? { photoIds: [...binding.photoIds.value] } : {}),
    isActive: isActive.value,
    color: color.value || undefined,
    createdBy: authorId.value ?? '',
  };
}

/**
 * Eager-create + photo-binding wiring.
 *
 * Eager-create gates on the same required-field rules as the final Save
 * (title + date + at least one assignee, `EAGER_CREATE_FIELDS`). The "Add photos" placeholder
 * stays disabled until those minimums are met so the user can't end up
 * with an orphan, ill-formed activity record.
 *
 * The composable's `commit()` is intentionally NOT used here — the
 * parent `FamilyPlannerPage` owns the create-vs-update branching for
 * the final Save (recurring-occurrence scoped save, "Activity Created"
 * confirmation, fee-cascade to recurring transactions). We only use
 * `ensureId()` to mint the entity on first photo tap; the final Save
 * path is unchanged below — it just emits, with `eager.entityId`
 * choosing the update vs create emit shape.
 */
const photoAttachmentsRef = ref<{
  openPicker: () => void;
  addFiles: (files: File[]) => Promise<unknown>;
} | null>(null);

/**
 * Reactive gate predicate. Reads the same rules as Save (`v.missing`) — keeps the photo
 * placeholder's disabled state and the inline hint visibility in lockstep with the
 * form-level Save button.
 */
const firstMissingFieldKey = computed<string | null>(
  () => EAGER_CREATE_FIELDS.find((f) => v.missing.value.has(f)) ?? null
);

const addPhotosHint = computed(() =>
  firstMissingFieldKey.value !== null ? t('activities.photoGate.fillFirst') : null
);

const eager = useEagerEntityCreate<FamilyActivity, CreateFamilyActivityInput>({
  resolveExistingId: () => props.activity?.id ?? null,
  firstMissingField: () => firstMissingFieldKey.value,
  buildPayload,
  create: (payload) => activityStore.createActivity(payload),
  update: (id, payload) => activityStore.updateActivity(id, payload),
});

const binding = usePhotoEntityBinding({
  entityId: eager.entityId,
  // Read photoIds from the live Automerge doc rather than the prop snapshot.
  // The parent (FamilyPlannerPage) captures `editingActivity.value = target`
  // at click-time — a plain object reference that doesn't reactively update
  // when the doc changes. Reading via `photoStore.photoIdsFor` subscribes
  // to docVersion so background uploads (e.g. one that completes after the
  // user closes the drawer) get picked up on reopen via the deep watch
  // inside the binding. See `photoIdsFor`'s JSDoc for the full chain.
  initialPhotoIds: () => photoStore.photoIdsFor('activities', eager.entityId.value),
  watchSource: () => props.activity?.id,
  update: (id, patch) => activityStore.updateActivity(id, patch),
  surface: 'ActivityModal',
});

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen && !props.activity) eager.reset();
    if (!isOpen) setSourcePhotoPreview(null); // revoke the staged-photo object URL on close
  }
);

// Once the activity is eager-created the real PhotoAttachments tile takes over, so drop the
// local preview (and revoke its object URL). onBeforeUnmount is the final safety net.
watch(
  () => eager.entityId.value,
  (id) => {
    if (id) setSourcePhotoPreview(null);
  }
);
onBeforeUnmount(() => setSourcePhotoPreview(null));

async function handleAddFirstPhoto(): Promise<void> {
  const id = await eager.ensureId();
  if (!id) return;
  await nextTick();
  photoAttachmentsRef.value?.openPicker();
}

// --- Source-photo attach (#133) ---
// The photo picked for AI extraction is attached to the activity once the eager-create gate
// is satisfiable (title + date + assignee). We attach via the SAME PhotoAttachments instance
// the user would use manually (its `addFiles`), so all compression/upload/queue/error/toast
// handling is inherited. Driven by an explicit trigger — NOT coupled to the validation
// predicate's field list — with a synchronous clear-before-await one-shot guard.
// (`pendingSourcePhoto` is declared near the top — useFormModal's onNew sets it.)
async function maybeAttachSourcePhoto(): Promise<void> {
  const photo = pendingSourcePhoto.value;
  if (!photo || firstMissingFieldKey.value !== null) return;
  pendingSourcePhoto.value = null; // clear FIRST → never double-attaches on re-trigger
  const id = await eager.ensureId();
  if (!id) {
    pendingSourcePhoto.value = photo; // gate raced shut mid-create; retry when it reopens
    return;
  }
  await nextTick(); // PhotoAttachments mounts (v-if entityId) now that the id exists
  await photoAttachmentsRef.value?.addFiles([photo]);
}

// Fire when a staged photo first becomes attachable. Only deps: the staged photo + the gate.
watch(
  () => pendingSourcePhoto.value !== null && firstMissingFieldKey.value === null,
  (attachable) => {
    if (attachable) void maybeAttachSourcePhoto();
  },
  { immediate: true }
);

/** Save doubles as Close in read-only mode; otherwise validate, then save. */
function onSaveClick() {
  if (props.readOnly) {
    emit('close');
    return;
  }
  return v.attemptSave(handleSave);
}

function handleSave() {
  const payload = buildPayload();
  const existingId = eager.entityId.value;
  // Gated on create mode inside (`enabled`), not on the emit branch below: an eagerly created
  // new activity emits as an update.
  categoryGuess.logOutcome();

  if (existingId) {
    // Edit-mode OR we eager-created the activity to attach a photo.
    // Either way, the entity already exists — emit as an update so the
    // parent's update path (scoped save for recurring, fee cascade)
    // runs normally. This skips the "Activity Created" confirmation
    // even on the eager-created path; the user already has visible
    // feedback (the photo tile they attached) so the modal is fine.
    //
    // Diff against the baseline so untouched fields never reach the update —
    // an untouched `date` must be ABSENT, otherwise a "just this item" save
    // reschedules the occurrence the user never moved. No baseline (the
    // eager-create path) → emit the full payload, exactly as before.
    //
    // Known, accepted imprecision: `photoIds` arrive asynchronously from the
    // binding composable, so a photo landing after the baseline shows up in the
    // diff at its correct current value — a harmless same-value write. Do not
    // add machinery to chase it.
    const data = editBaseline.value ? diffPayload(editBaseline.value, payload) : payload;
    // A ONE-OFF form shows its end date, so when the start moves the end on
    // screen is the intent even if unchanged: without it the store's span rule
    // would shift the end along (a Sat-Mon child moved to Fri would become
    // Fri-Sun). A repeat's "Lasts" is a length, so there the rule is right.
    if (!isRecurring.value && 'date' in data && !('endDate' in data)) {
      data.endDate = payload.endDate;
    }
    // `createdBy` is destructured off the DIFF, not the payload — otherwise it
    // rides along into an update whenever the current member changed mid-session.
    const { createdBy: _omit, ...updateData } = data;
    void _omit;
    // Nothing changed — close without a pointless write (and without the
    // recurring scope modal, which would ask the user to scope a no-op).
    if (editBaseline.value && Object.keys(updateData).length === 0) {
      emit('close');
      return;
    }
    emit('save', { id: existingId, data: updateData as UpdateFamilyActivityInput });
  } else {
    emit('save', payload);
  }
}
</script>

<template>
  <BeanieFormModal
    variant="drawer"
    size="wide"
    :open="open"
    :title="modalTitle"
    :icon="icon || '📋'"
    icon-bg="var(--tint-orange-8)"
    :works-when-read-only="readOnly"
    :save-label="readOnly ? t('action.close') : saveLabel"
    :save-ready="readOnly || v.canSave.value"
    :is-submitting="isSubmitting"
    :show-delete="isEditing && !readOnly"
    @close="emit('close')"
    @save="onSaveClick"
    @delete="emit('delete')"
  >
    <div class="space-y-5" :class="readOnly ? 'pointer-events-none opacity-60' : ''">
      <!-- Occurrence date banner for recurring activity edits -->
      <div
        v-if="occurrenceDate"
        class="mb-4 rounded-[14px] bg-[var(--tint-silk-20)] px-4 py-3 dark:bg-sky-900/20"
      >
        <div class="flex items-center gap-2">
          <span class="text-base">📅</span>
          <span class="font-outfit dark:text-ink text-sm font-semibold text-[var(--color-text)]">
            {{ t('planner.editingOccurrence').replace('{date}', formatNookDate(occurrenceDate)) }}
          </span>
        </div>
      </div>

      <!-- Vacation toggle bar -->
      <!-- Quick start: alternative ways to begin a NEW activity. When the photo
           reader is available (flag + permission), "Perform magic" pairs with the
           trip shortcut in a two-up row under a kicker; otherwise the trip
           shortcut shows full-width exactly as before. -->
      <template v-if="!isEditing">
        <!-- Magic available → kicker + two-up row -->
        <div v-if="canReadAny">
          <div
            class="font-outfit mb-2 flex items-center gap-1.5 text-xs font-bold tracking-wide text-[var(--color-text-muted)] uppercase opacity-60"
          >
            <span aria-hidden="true">✨</span>{{ t('ai.magic.quickStart') }}
          </div>
          <div class="grid grid-cols-2 gap-3">
            <!-- Magic beans, in its own door (the shared quick-start card). The sheet opens at
                 `layer="top"`, above this modal rather than behind it. -->
            <MagicBeansQuickCard hint="event" :subtitle="t('ai.magic.performHint')" />
            <!-- Plan a trip (existing shortcut), compact for the two-up grid -->
            <TripShortcutCard compact @start="startTripWizard" />
          </div>
        </div>

        <!-- Magic off → the original full-width trip shortcut, unchanged -->
        <TripShortcutCard v-else @start="startTripWizard" />
      </template>

      <!-- 1. Schedule mode tab bar (recurring / one-time) — the first-order
           decision. Frequency chips (weekly / biweekly / monthly variants)
           live inside the Schedule field group below, only visible when
           recurring is selected. -->
      <div class="dark:bg-surface-overlay/50 rounded-2xl bg-[var(--tint-slate-5)] p-1.5">
        <div class="grid grid-cols-2 gap-1.5">
          <button
            v-for="opt in [
              {
                value: 'recurring',
                icon: '🔁',
                label: t('vacation.scheduleRecurring'),
                desc: t('vacation.scheduleRecurringDesc'),
              },
              {
                value: 'one-off',
                icon: '📌',
                label: t('vacation.scheduleOneTime'),
                desc: t('vacation.scheduleOneTimeDesc'),
              },
            ]"
            :key="opt.value"
            type="button"
            class="relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-2.5 transition-all duration-200"
            :class="
              (opt.value === 'recurring' ? isRecurring : !isRecurring)
                ? 'border-primary-500 dark:bg-surface-hover border-2 bg-white shadow-sm'
                : 'dark:hover:bg-surface-hover/40 border-2 border-transparent hover:bg-white/60'
            "
            @click="setRecurrenceMode(opt.value as 'recurring' | 'one-off')"
          >
            <span class="text-lg leading-none">{{ opt.icon }}</span>
            <span
              class="font-outfit text-xs font-bold"
              :class="
                (opt.value === 'recurring' ? isRecurring : !isRecurring)
                  ? 'dark:text-ink text-[var(--color-text)]'
                  : 'dark:text-ink-soft text-[var(--color-text)] opacity-35'
              "
            >
              {{ opt.label }}
            </span>
            <span
              class="text-[0.625rem]"
              :class="
                (opt.value === 'recurring' ? isRecurring : !isRecurring)
                  ? 'text-[var(--color-text-muted)]'
                  : 'dark:text-ink-faint opacity-25'
              "
            >
              {{ opt.desc }}
            </span>
            <span
              v-if="opt.value === 'recurring' ? isRecurring : !isRecurring"
              class="bg-primary-500 absolute bottom-1.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full"
            />
          </button>
        </div>
      </div>

      <!-- 2. Activity title -->
      <FormFieldGroup :label="t('modal.whatsTheActivity')" v-bind="v.bind('title')">
        <div
          class="focus-within:border-primary-500 dark:bg-surface-overlay rounded-[16px] border-2 border-transparent bg-[var(--tint-slate-5)] px-4 py-3 transition-all duration-200 focus-within:shadow-[0_0_0_3px_rgba(241,93,34,0.1)]"
        >
          <input
            v-model="title"
            type="text"
            class="font-outfit dark:text-ink w-full border-none bg-transparent text-xl font-bold text-[var(--color-text)] outline-none placeholder:text-[var(--color-text-muted)] placeholder:opacity-30"
            :placeholder="t('modal.whatsTheActivity')"
            @change="onTitleChange"
          />
        </div>
        <!-- Heritage Orange (never Alert Red) review hint for a low-confidence extracted value -->
        <p v-if="titleLowConfidence" class="font-outfit text-primary-500 mt-1.5 text-xs">
          {{ t('ai.lowConfidence.hint') }}
        </p>
        <CategoryGuessHint
          v-bind="categoryGuess.hint.value"
          @change="categoryGuess.revealPicker()"
        />
      </FormFieldGroup>

      <!-- 3. Schedule — the one shared recurrence control (#70). Same look and
           behaviour as money and lists: simple cadences one tap, "every N"
           behind Custom, context-sensitive sub-controls, and the ends selector
           (never / on a date / after N times). Anchored on the SERIES start
           date, never the opened occurrence. -->
      <template v-if="isRecurring">
        <FormFieldGroup ref="scheduleGroupRef" :label="t('modal.schedule')">
          <RecurrencePicker v-model="rule" :start-date="seriesAnchor" default-cadence="weekly" />
          <InferredHint :text="autoSetHint('schedule')" />
        </FormFieldGroup>
      </template>

      <!-- 4. All-day toggle -->
      <FormFieldGroup ref="allDayGroupRef" :label="t('planner.allDay')">
        <label class="inline-flex cursor-pointer items-center gap-2.5">
          <input
            v-model="isAllDay"
            type="checkbox"
            class="text-primary-500 focus:ring-primary-500/30 dark:border-line-strong dark:bg-surface-overlay h-5 w-5 rounded-lg border-gray-300 transition"
          />
          <span class="text-sm text-[var(--color-text-muted)]">
            {{ t('planner.allDayHint') }}
          </span>
        </label>
        <InferredHint :text="autoSetHint('allDay')" />
      </FormFieldGroup>

      <!-- 5. Date + Times -->
      <!-- Recurring: Start Date / End Date row, then Start Time / End Time row -->
      <template v-if="isRecurring">
        <!-- (#70) The recurrence end moved into RecurrencePicker's "ends"
             control, so this row is a single full-width start date rather than
             a half-empty two-column grid. -->
        <FormFieldGroup :label="t('planner.field.date')" v-bind="v.bind('date')">
          <BeanieDatePicker v-model="date" required />
          <!-- A past-year date picked for a yearly occasion moved into the year field (#137). -->
          <p
            v-if="dateMovedCaption"
            class="font-outfit dark:text-ink-faint mt-1.5 text-xs text-[var(--color-text-muted)]"
          >
            {{ dateMovedCaption }}
          </p>
        </FormFieldGroup>
        <!-- A repeating all-day activity can last several days (a weekly
             Fri-Sun weekend). Optional: it defaults to one day. -->
        <FormFieldGroup
          v-if="isAllDay"
          :label="t('planner.field.lasts')"
          v-bind="v.bind('lasts')"
          :required="false"
          :error-message="
            fillTemplate(t('planner.validation.lastsRange'), { max: String(maxLastsDays) })
          "
          optional
        >
          <div class="flex items-center gap-2">
            <BaseInput
              v-model.number="lastsDays"
              type="number"
              min="1"
              :max="maxLastsDays"
              class="w-20"
            />
            <span class="font-outfit text-xs font-semibold text-[var(--color-text)]">{{
              lastsDays === 1
                ? t('planner.field.lastsUnit.one')
                : t('planner.field.lastsUnit.other')
            }}</span>
          </div>
        </FormFieldGroup>
        <BeanieTimeRange
          v-if="!isAllDay"
          v-model:start="startTime"
          v-model:end="endTime"
          all-day-affordance
          clearable-end
          @all-day="isAllDay = true"
        />
      </template>
      <!-- One-off: Date (+ optional end date if all-day), or Date + times -->
      <template v-else>
        <div v-if="isAllDay" class="grid grid-cols-2 gap-4">
          <FormFieldGroup :label="t('planner.field.dateOnly')" v-bind="v.bind('date')">
            <BeanieDatePicker v-model="date" required />
          </FormFieldGroup>
          <FormFieldGroup :label="t('planner.field.endDate')" optional>
            <BeanieDatePicker v-model="endDate" :min="date" />
          </FormFieldGroup>
        </div>
        <div v-else class="space-y-3">
          <FormFieldGroup :label="t('planner.field.dateOnly')" v-bind="v.bind('date')">
            <BeanieDatePicker v-model="date" required />
          </FormFieldGroup>
          <BeanieTimeRange
            v-model:start="startTime"
            v-model:end="endTime"
            all-day-affordance
            clearable-end
            @all-day="isAllDay = true"
          />
        </div>
      </template>

      <!-- Occasions (#137): the optional year, with its live milestone preview. -->
      <FormFieldGroup
        v-if="occasionMode"
        :label="yearLabel"
        v-bind="v.bind('occasionYear')"
        :required="false"
        :error="v.bind('occasionYear').error || yearErrorNow"
        :error-message="yearErrorMessage"
        optional
      >
        <div class="flex flex-wrap items-center gap-2">
          <!-- Not v-model: BaseInput reports an emptied number field as 0, which would then
               render as "0". Zero is stored as no year, so clearing it stays clear. -->
          <!-- BaseInput is full-width; the wrapper sizes it to a four-digit year. -->
          <div class="w-28 shrink-0">
            <BaseInput
              :model-value="occasionYear || undefined"
              type="number"
              inputmode="numeric"
              min="1900"
              @update:model-value="occasionYear = Number($event) || undefined"
            />
          </div>
          <span
            v-if="yearPreview"
            class="font-outfit text-primary-500 dark:text-accent-lift text-sm font-semibold"
          >
            {{ yearPreview }}
          </span>
        </div>
        <p
          v-if="bigOneNote"
          class="font-outfit dark:bg-surface-overlay dark:text-ink-soft mt-2 rounded-xl bg-[var(--tint-silk-20)] px-3 py-1.5 text-xs text-[var(--color-text)]"
        >
          {{ bigOneNote }}
        </p>
        <p
          v-else-if="!occasionYear"
          class="font-outfit dark:text-ink-faint mt-1.5 text-xs text-[var(--color-text-muted)]"
        >
          {{ t('planner.occasion.yearHelp') }}
        </p>
      </FormFieldGroup>

      <!-- 6. Who? In occasion mode: who's remembering (optional; empty means all adults). -->
      <FormFieldGroup
        ref="peopleGroupRef"
        :label="occasionMode ? t('planner.occasion.whoRemembering') : t('modal.whosGoing')"
        v-bind="v.bind('assignees')"
      >
        <FamilyChipPicker v-model="assigneeIds" mode="multi" include-pets />
        <InferredHint :text="autoSetHint('people')" />
        <p
          v-if="occasionMode"
          class="font-outfit dark:text-ink-faint mt-1.5 text-xs text-[var(--color-text-muted)]"
        >
          {{
            assigneeIds.length
              ? t('planner.occasion.whoRememberingHelp')
              : t('planner.occasion.whoRememberingEmpty')
          }}
        </p>
      </FormFieldGroup>

      <!-- 7. Category picker. Picking an occasion applies its defaults (a user-intent path,
           never the category watch, which also fires when an edit populates the form). -->
      <FormFieldGroup ref="categoryGroupRef" :label="t('modal.selectCategory')">
        <ActivityCategoryPicker :model-value="category" @update:model-value="categoryGuess.pick" />
      </FormFieldGroup>

      <!-- 8-9. Logistics. An empty occasion keeps them behind "Add more details" (#137); a
           record or prefill that already carries any of them always shows them. -->
      <template v-if="showLogistics">
        <!-- 8. Location -->
        <FormFieldGroup ref="locationGroupRef" :label="locationLabel" optional>
          <LocationField
            v-model:value="locationValue"
            mode="location-or-link"
            field-kind="activity"
            :placeholder="locationLabel"
          />
        </FormFieldGroup>

        <!-- 8. Drop Off Duty / Pick Up Duty -->
        <div class="grid grid-cols-2 gap-4">
          <FormFieldGroup :label="t('planner.field.dropoff')" optional>
            <AssigneePickerButton v-model="dropoffMemberId" mode="single" size="sm" align="left" />
          </FormFieldGroup>
          <FormFieldGroup :label="t('planner.field.pickup')" optional>
            <AssigneePickerButton v-model="pickupMemberId" mode="single" size="sm" align="right" />
          </FormFieldGroup>
        </div>

        <!-- 9. Cost + Fee Schedule -->
        <FormFieldGroup
          :label="
            !isRecurring
              ? t('planner.fee.totalCost')
              : isAllSchedule
                ? t('planner.fee.totalCost')
                : t('modal.costPerSession')
          "
        >
          <CurrencyAmountInput
            v-model:amount="feeAmount"
            v-model:currency="feeCurrency"
            font-size="1.1rem"
          />
        </FormFieldGroup>
        <!-- Fee schedule chips (recurring only — one-off activities just have a flat cost) -->
        <template v-if="isRecurring">
          <FormFieldGroup :label="t('planner.field.feeSchedule')" v-bind="v.bind('feeSchedule')">
            <template #label-extra>
              <InfoHintBadge
                :text="t('planner.fee.scheduleHintIntro')"
                :items="[
                  t('planner.fee.scheduleHintPerSession'),
                  t('planner.fee.scheduleHintAll'),
                  t('planner.fee.scheduleHintWeekly'),
                  t('planner.fee.scheduleHintMonthly'),
                  t('planner.fee.scheduleHintYearly'),
                  t('planner.fee.scheduleHintCustom'),
                ]"
              />
            </template>
            <FrequencyChips v-model="feeSchedule" :options="feeScheduleChipOptions" />
          </FormFieldGroup>

          <!-- Custom period inputs -->
          <FormFieldGroup
            v-if="feeSchedule === 'custom'"
            :label="t('planner.fee.customPeriodLabel')"
            v-bind="v.bind('customPeriod')"
          >
            <div class="flex items-center gap-2">
              <span class="font-outfit text-xs font-semibold text-[var(--color-text)]">{{
                t('planner.fee.customPeriod')
              }}</span>
              <BaseInput v-model.number="feeCustomPeriod" type="number" min="1" class="w-20" />
              <TogglePillGroup
                v-model="feeCustomPeriodUnit"
                :options="[
                  { value: 'weeks', label: t('planner.fee.weeks') },
                  { value: 'months', label: t('planner.fee.months') },
                ]"
              />
            </div>
          </FormFieldGroup>

          <!-- Per-session breakdown for 'all' schedule -->
          <div v-if="isAllSchedule && hasCost && totalSessions > 0" class="flex items-center gap-2">
            <span
              class="font-outfit text-xs font-semibold tracking-[0.1em] text-[var(--color-text)] uppercase opacity-35"
            >
              {{ t('planner.fee.perSessionBreakdown') }}
            </span>
            <span class="font-outfit text-sm font-bold text-[var(--color-text)]">
              {{ formatCurrencyWithCode(perSessionCost, (feeCurrency || 'USD') as any) }}
              <span class="font-normal opacity-50">
                {{ t('planner.fee.sessionsCount').replace('{count}', String(totalSessions)) }}
              </span>
            </span>
          </div>

          <!-- Calculated monthly display (non-all schedules) -->
          <div
            v-if="
              !isAllSchedule &&
              hasCost &&
              feeSchedule !== 'none' &&
              feeSchedule !== 'monthly' &&
              calculatedMonthly > 0
            "
            class="flex items-center gap-2"
          >
            <span
              class="font-outfit text-xs font-semibold tracking-[0.1em] text-[var(--color-text)] uppercase opacity-35"
            >
              {{ t('planner.fee.calculatedMonthly') }}
            </span>
            <span class="font-outfit text-sm font-bold text-[var(--color-text)]">
              {{ formatCurrencyWithCode(calculatedMonthly, (feeCurrency || 'USD') as any)
              }}{{ t('planner.unit.perMonthAbbrev') }}
            </span>
            <InfoHintBadge :text="t('planner.fee.monthlyCalcHint')" />
          </div>
        </template>

        <!-- Linked payment prompt -->
        <RecurringPaymentPrompt
          v-if="hasCost && (isRecurring ? feeSchedule !== 'none' : true)"
          v-model="createRecurringPayment"
          :pay-from-account-id="feePayFromAccountId"
          :payment-amount="
            !isRecurring ? (feeAmount ?? 0) : isAllSchedule ? (feeAmount ?? 0) : calculatedMonthly
          "
          :currency="feeCurrency || 'USD'"
          :start-date="date"
          :frequency="!isRecurring || isAllSchedule ? 'one-time' : 'monthly'"
          @update:pay-from-account-id="feePayFromAccountId = $event"
        />
      </template>

      <!-- Photos — birthday invites, items-to-bring screenshots, location maps,
           anything visual the user wants pinned to this activity. Eager-creates
           the activity on first photo tap once the gate (title + date + at least
           one assignee) is met; otherwise the placeholder button stays disabled
           and the inline hint names the missing field. -->
      <FormFieldGroup :label="t('photos.label')" optional>
        <PhotoAttachments
          v-if="eager.entityId.value"
          ref="photoAttachmentsRef"
          collection="activities"
          :entity-id="eager.entityId.value"
          :photo-ids="binding.photoIds.value"
          :max="4"
          @update:photo-ids="binding.updatePhotoIds"
        />
        <!-- #133: the AI source photo, shown as a local preview before the activity is created.
             It uploads to Drive + becomes a real attachment once the activity is created. -->
        <div
          v-else-if="sourcePhotoPreviewUrl"
          class="flex items-center gap-3 rounded-2xl border border-[var(--tint-slate-10)] bg-[var(--tint-orange-4)] p-3"
        >
          <img
            :src="sourcePhotoPreviewUrl"
            :alt="t('ai.sourcePhotoPreviewAlt')"
            class="h-16 w-16 flex-shrink-0 rounded-xl object-cover"
          />
          <span class="font-outfit text-xs font-semibold text-[var(--color-text-muted)]">
            📸 {{ t('ai.sourcePhotoPreview') }}
          </span>
        </div>
        <button
          v-else
          type="button"
          :disabled="firstMissingFieldKey !== null || eager.isCreating.value"
          class="hover:border-primary-500 hover:text-primary-500 flex w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-[var(--tint-slate-10)] py-5 text-[var(--color-text-muted)] transition-colors hover:bg-[var(--tint-orange-4)] disabled:cursor-not-allowed disabled:opacity-40"
          @click="handleAddFirstPhoto"
        >
          <span class="text-2xl" aria-hidden="true">📷</span>
          <span class="font-outfit text-xs font-semibold">{{ t('activities.addPhotos') }}</span>
        </button>
        <p
          v-if="addPhotosHint"
          class="font-outfit dark:text-ink-soft mt-1 text-[0.6875rem] text-[var(--color-text-muted)] italic"
        >
          {{ addPhotosHint }}
        </p>
      </FormFieldGroup>

      <!-- 10. Reminder — a primary field, not an "advanced" one. Promoted out of
           the collapsible once reminders became real OS notifications: it is
           now the control that decides whether the user's phone actually buzzes
           before this activity, so burying it behind a disclosure would hide
           the feature from most people. Sits directly above "more details". -->
      <FormFieldGroup ref="reminderGroupRef" :label="t('planner.field.reminder')">
        <FrequencyChips
          :model-value="String(reminderMinutes)"
          :options="reminderChipOptions"
          @update:model-value="reminderMinutes = toActivityLeadOption(Number($event))"
        />
        <InferredHint :text="autoSetHint('reminder')" />
        <p
          v-if="occasionMode && isAllDay"
          class="font-outfit dark:text-ink-faint mt-1.5 text-xs text-[var(--color-text-muted)]"
        >
          {{ t('planner.occasion.reminderCaption') }}
        </p>
      </FormFieldGroup>

      <!-- 11. "Add more details" collapsible -->
      <div>
        <button
          type="button"
          class="font-outfit text-primary-500 text-sm font-semibold transition-colors hover:underline"
          @click="toggleMoreDetails"
        >
          {{ t('planner.field.moreDetails') }}
          <span
            class="ml-1 inline-block transition-transform"
            :class="{ 'rotate-180': showMoreDetails }"
            >&#9662;</span
          >
        </button>

        <div v-if="showMoreDetails" class="mt-3 space-y-4">
          <!-- Instructor -->
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormFieldGroup :label="t('planner.field.instructor')" optional>
              <BaseInput v-model="instructorName" :placeholder="t('planner.field.instructor')" />
            </FormFieldGroup>
            <FormFieldGroup :label="t('planner.field.instructorContact')" optional>
              <BaseInput
                v-model="instructorContact"
                :placeholder="t('planner.field.instructorContact')"
              />
            </FormFieldGroup>
          </div>

          <!-- Notes -->
          <FormFieldGroup :label="t('planner.field.notes')" optional>
            <textarea
              v-model="notes"
              rows="2"
              class="focus:border-primary-500 dark:bg-surface-overlay dark:text-ink w-full rounded-[14px] border-2 border-transparent bg-[var(--tint-slate-5)] px-4 py-2.5 text-base text-[var(--color-text)] transition-all focus:shadow-[0_0_0_3px_rgba(241,93,34,0.1)] focus:outline-none"
              :placeholder="t('planner.field.notes')"
            />
          </FormFieldGroup>

          <!-- Link -->
          <FormFieldGroup :label="t('planner.field.link')" optional>
            <div class="flex items-center gap-2">
              <BaseInput v-model="link" type="url" :placeholder="URL_PLACEHOLDER" class="flex-1" />
              <a
                v-if="linkHref"
                :href="linkHref"
                target="_blank"
                rel="noopener noreferrer"
                class="dark:bg-surface-overlay flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--tint-slate-5)] text-sm transition-colors hover:bg-[var(--tint-slate-10)]"
                :title="t('action.visitLink')"
                >🔗</a
              >
            </div>
          </FormFieldGroup>

          <!-- Active toggle -->
          <div
            class="dark:bg-surface-overlay flex items-center justify-between rounded-[14px] bg-[var(--tint-slate-5)] px-4 py-3"
          >
            <span class="font-outfit dark:text-ink text-sm font-semibold text-[var(--color-text)]">
              {{ t('planner.field.active') }}
            </span>
            <ToggleSwitch v-model="isActive" size="sm" />
          </div>
        </div>
      </div>
    </div>

    <!-- "not right?" — at the FOOT, which is where someone ends up after scanning the details
         and finding them wrong. OUTSIDE the read-only wrapper above, which disables pointer
         events on everything inside it: a correction is not an edit of this activity. -->
    <MagicMiscategorisedBanner
      v-if="prefillEnv"
      :env="prefillEnv"
      from="event"
      @close="emit('close')"
    />
  </BeanieFormModal>
</template>
