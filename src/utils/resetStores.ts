import { useSyncStore } from '@/stores/syncStore';
import { useFamilyStore } from '@/stores/familyStore';
import { useAccountsStore } from '@/stores/accountsStore';
import { useTransactionsStore } from '@/stores/transactionsStore';
import { useAssetsStore } from '@/stores/assetsStore';
import { useGoalsStore } from '@/stores/goalsStore';
import { useRecurringStore } from '@/stores/recurringStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useMemberFilterStore } from '@/stores/memberFilterStore';
import { useTodoStore } from '@/stores/todoStore';
import { useListStore } from '@/stores/listStore';
import { useActivityStore } from '@/stores/activityStore';
import { useResponsibilityStore } from '@/stores/responsibilityStore';
import { useChoreStore } from '@/stores/choreStore';
import { useStarStore } from '@/stores/starStore';
import { useHolidayStore } from '@/stores/holidayStore';
import { useCalendarSyncStore } from '@/stores/calendarSyncStore';
import { useCalendarClashStore } from '@/stores/calendarClashStore';
import { useCalendarViewStore } from '@/stores/calendarViewStore';
import { pendingCredential } from '@/services/calendar/pendingCredential';
import { resetCalendarClients } from '@/services/calendar/providers/registry';
import { isFlagEnabled } from '@/config/flags';
import { clearDemoSession } from '@/utils/reviewDemo';
import { clearChoreAddDraft } from '@/composables/useChoreAddDraft';

/**
 * Reset every Pinia store that holds family-scoped state — call on sign-out and
 * on family switch so the next family / session starts clean. This list used to
 * be duplicated verbatim in AppHeader, MobileHamburgerMenu, and SettingsPage;
 * it now lives in one place, so adding a new store is a one-line change here.
 */
export function resetAllAppStores(): void {
  useSyncStore().resetState();
  useFamilyStore().resetState();
  useAccountsStore().resetState();
  useTransactionsStore().resetState();
  useAssetsStore().resetState();
  useGoalsStore().resetState();
  useRecurringStore().resetState();
  useSettingsStore().resetState();
  useMemberFilterStore().resetState();
  useTodoStore().resetState();
  useListStore().resetState();
  useActivityStore().resetState();
  useResponsibilityStore().resetState();
  useChoreStore().resetState();
  useStarStore().resetState();
  // The Add Chores sheet's list (memory only, never in the family file) holds this family's
  // chore names: it must not follow the session into another pod.
  clearChoreAddDraft();
  useHolidayStore().resetState();
  // Tear down the calendar sync engine (pollers + watchers + module state) so it
  // doesn't keep running after sign-out / family-switch (F7). Flag-gated so the
  // store isn't instantiated when the feature is off.
  if (isFlagEnabled('googleCalendarSync')) useCalendarSyncStore().stop();
  // Clear the read-only clash engine's ephemeral busy cache + decoration (#34).
  if (isFlagEnabled('calendarClashNudge')) useCalendarClashStore().stop();
  // View-only calendars (plan 2026-11-17): the in-memory event cache, poller and
  // session toasts. The events are another family's calendar content.
  if (isFlagEnabled('viewOnlyCalendars')) useCalendarViewStore().stop();
  // A consented-but-unconfirmed calendar credential (memory only) belongs to this
  // session's family: it must not survive into the next one.
  pendingCredential.clear();
  // Every calendar provider's client and token cache (and the unknown-provider guard's
  // once-per-session log memory) belong to this session too. Unconditional, so a
  // view-only device with push sync off drops its client as well.
  resetCalendarClients();
  // REVIEW-DEMO: drop the demo-session flag. Sign-out here does NOT reload the
  // page (AppHeader does router.replace), so a demo banner would otherwise
  // follow the user to /login and onto the next real pod in this JS session.
  clearDemoSession();
}
