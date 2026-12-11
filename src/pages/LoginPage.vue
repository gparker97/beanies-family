<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch, watchEffect } from 'vue';
import { PayloadLoadError, payloadErrorMessageKey } from '@/types/sync';
import { reportPayloadFailure } from '@/utils/payloadFailureSurface';
import type { WatchStopHandle } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import LoginBackground from '@/components/login/LoginBackground.vue';
import LoginSecurityFooter from '@/components/login/LoginSecurityFooter.vue';
import WelcomeGate from '@/components/login/WelcomeGate.vue';
// REVIEW-DEMO: access-code entry for store-review demo mode.
import ReviewDemoCodeModal from '@/components/login/ReviewDemoCodeModal.vue';
import FamilyPickerView from '@/components/login/FamilyPickerView.vue';
import LoadPodView from '@/components/login/LoadPodView.vue';
import PersonSelectView from '@/components/login/PersonSelectView.vue';
import ProveView from '@/components/login/ProveView.vue';
import OpenRecoveryPanel from '@/components/login/OpenRecoveryPanel.vue';
import CreatePodView from '@/components/login/CreatePodView.vue';
import ResumePodSetup from '@/components/login/ResumePodSetup.vue';
import JoinPodView from '@/components/login/JoinPodView.vue';
import InviteGateOverlay from '@/components/login/InviteGateOverlay.vue';
import { useTranslation } from '@/composables/useTranslation';
import { showToast } from '@/composables/useToast';
import { isNavigationCancelled } from '@/utils/appChrome';
import { features } from '@/config/features';
import { useSyncStore } from '@/stores/syncStore';
import { useLoginFlow, type RecoveryOpener } from '@/composables/useLoginFlow';
import { useFamilyContextStore } from '@/stores/familyContextStore';
import { useFamilyStore } from '@/stores/familyStore';
import { useAuthStore } from '@/stores/authStore';
import { getProviderConfig } from '@/services/sync/fileHandleStore';
import type { PersistedProviderConfig } from '@/services/sync/fileHandleStore';
import { tryReconnectSilently } from '@/services/google/driveTokenRecovery';
import {
  RESUME_LOAD_DRIVE,
  RESUME_SETUP,
  isPodlessRecoveryQuery,
  RESUME_SETUP_PATH,
} from '@/components/login/resumePaths';
import { reportError } from '@/utils/errorReporter';
import { endCreateAttempt } from '@/services/telemetry/onboardingAttempt';
import type { SignInVia } from '@/utils/podSetupPending';
import { hasPendingKeptRecipe, KEPT_RECIPE_DESTINATION } from '@/utils/recipeKeepStash';
import { afterSignInPath } from '@/services/billing/planLink';
import { setPreAuthIdle } from '@/utils/appUpdateSignals';
import LoginSlowNotice from '@/components/login/LoginSlowNotice.vue';

const router = useRouter();
const route = useRoute();
const { t } = useTranslation();
const syncStore = useSyncStore();
const familyContextStore = useFamilyContextStore();
const familyStore = useFamilyStore();
const authStore = useAuthStore();

type LoginView =
  | 'welcome'
  | 'loading'
  | 'load-pod'
  | 'flow'
  | 'create'
  | 'resume-setup'
  | 'join'
  | 'family-picker';

const props = withDefaults(defineProps<{ initialView?: LoginView }>(), {
  initialView: 'welcome',
});

const activeView = ref<LoginView>(props.initialView);

// ⚠️ RE-DERIVE ON ROUTE CHANGE. `/welcome`, `/login` and `/join` all resolve to THIS
// component and `<router-view />` carries no `:key`, so Vue reuses the instance and
// `setup()` never runs again. Seeding `activeView` once therefore made every CLIENT-SIDE
// arrival at /join a no-op — which silently killed both entry points added in the
// magic-link change: the WelcomeGate paste box (`router.push('/join', …)`) and the native
// inbound-link bridge (`router.replace`). The address bar changed and nothing else did.
// It was invisible because every pre-existing /join arrival is a full page load.
watch(
  () => props.initialView,
  (view) => {
    activeView.value = view;
  }
);

// ⚠️ AND THE ROUTE ITSELF, because the watch above is not enough for `/join` → `/join`.
// `/join` is the only route that resolves to `initialView: 'join'`, so arriving at /join
// FROM /join — a different link, same path — leaves the watched value at 'join' both
// before and after and the callback never runs.
//
// That is not a hypothetical path, it is the paste fallback's. Someone whose deep link
// failed lands on /join, steps back to the welcome gate (which only moves `activeView`, a
// local ref — the URL is still /join), pastes the link they were sent, and `WelcomeGate`
// pushes `/join?fam=…&t=…`. Query differs, path does not, `initialView` does not, so the
// address bar updates and the screen does not. The one recovery route offered after a
// failed link silently did nothing.
//
// Narrow on purpose: it only forces the view the route already resolves to, so it cannot
// fight the resume dispatcher or any other view decision.
watch(
  () => route.fullPath,
  (next, previous) => {
    if (next !== previous && props.initialView === 'join') activeView.value = 'join';
  }
);

// REVIEW-DEMO: the demo code modal is an overlay over whatever view is active,
// so it gets its own visibility flag rather than a LoginView member.
const showReviewDemoModal = ref(false);
const needsPermissionGrant = ref(false);
const autoLoadPod = ref(false);
/**
 * Set by the resume dispatcher when returning from a Drive-LOAD OAuth redirect
 * (`?resume=load-drive`). Handed to `LoadPodView` to re-open the Google Drive
 * file picker with the now-cached token. See ADR-029.
 */
const autoOpenDrivePicker = ref(false);
const isInitializing = ref(true);
const forceNewGoogleAccount = ref(false);
/** The prove screen's "use a recovery kit" escape — opens LoadPodView in kit entry. */
const kitEntryRequested = ref(false);
/** Code carried by the kit QR deep link (fragment — never sent to a server). */
const kitPrefillCode = ref('');
const loadError = ref<string | undefined>();
const loadErrorProviderHint = ref<'local' | 'google_drive' | undefined>();
/**
 * When set, hand `LoadPodView` a known Drive pod to reconnect-and-load directly
 * (token expired on a Drive family — see `handleFamilySelected`'s `'auth'` branch).
 * Always cleared via `resetLoadPodState()` so it can't leak across navigations.
 */
const reconnectDriveFile = ref<{ fileId: string; fileName: string; familyName?: string }>();
const isSingleFamilyAutoSelect = ref(false);
// The create path's one optional overlay over the always-mounted CreatePodView. The
// Create tap opens step 1 directly (the "Plant my bean pod" interstitial was removed in
// #128, docs/plans/2026-10-08-pod-creation-drop-off.md).
//  - inviteGateLocked: starts features.inviteGate; latched false on unlock.
//
// Invite gate intentionally retained but switched off in prod — see
// docs/plans/2026-07-21-remove-invite-gate-create-welcome-modal.md. NOT dead code: set the
// INVITE_GATE repo variable to "true" to re-gate (the token hashes secret stays populated
// but inert meanwhile; see features.ts for the two-condition interlock). To fully remove:
// delete this + the create block's InviteGateOverlay + InviteGateOverlay/InviteDiscordButton/
// inviteToken.ts + the inviteGate.* strings.
const inviteGateLocked = ref(features.inviteGate);

// Tell the web updater (`webUpdate.ts`) when this page sits IDLE on its landing view,
// the one login screen it may reload into a newer build unprompted. Every other view
// (family picker, load-pod password, decrypt spinner, create wizard) lives on this
// same route with no navigation between them, so the route proves nothing; the
// initial resume dispatch (`isInitializing`) and the demo-code modal are not idle either.
watch(
  () => !isInitializing.value && activeView.value === 'welcome' && !showReviewDemoModal.value,
  (idle) => setPreAuthIdle(idle),
  { immediate: true }
);
onBeforeUnmount(() => setPreAuthIdle(false));

// ── The login-flow machine (2026-08-28 rethink) ─────────────────────────────
// LoginPage is a thin renderer over it for the returning-user path: 'flow' view
// renders whatever state the machine is in; every routing decision lives in
// loginFlow.ts + useLoginFlow, not here.
const flow = useLoginFlow({
  onSignedIn: (destination, via) => handleSignedIn(destination, via),
  onExit: () => {
    // BACK out of the person picker / recovery — same destinations the old
    // pick-bean/biometric back handlers used.
    if (activeView.value === 'flow') {
      activeView.value = isSingleFamilyAutoSelect.value ? 'welcome' : 'family-picker';
    }
  },
});
const flowState = flow.state;
const flowError = flow.proveError;
const flowBusy = flow.isBusy;

/**
 * Enter the machine for a family; falls back to the legacy bootstrap surface when this
 * device has no person list at all (fresh device — load the file, decrypt, identity
 * inferred from the password).
 */
async function enterFlow(
  familyId: string,
  familyName: string,
  /**
   * Link arrivals only. `preselectMemberId` skips the person picker for a magic link;
   * `openedByLink` is what lets the machine emit the link's success at `done` — the one
   * point where "the person is actually in" is true.
   */
  opts?: { preselectMemberId?: string; openedByLink?: 'device' | 'magic' }
): Promise<boolean> {
  const ok = await flow.startForFamily(familyId, familyName, opts);
  if (ok) activeView.value = 'flow';
  return ok;
}

// Reactive resume-setup detection. Runs synchronously on setup and re-fires
// whenever auth state or `?resume=setup` changes, so we catch BOTH cases:
//
//   1. Initial page load already at `/welcome?resume=setup` (post-OAuth-
//      return — OAuthCallbackPage's `state.returnPath` lands us there).
//   2. Initial page load at `/welcome` (no query) while in the zombie state
//      (authenticated session, no pod file). App.vue's onMounted detects
//      this and `router.replace`s to `/welcome?resume=setup` AFTER our
//      onMounted has already decided activeView — without this reactive
//      watch the user would be stuck on whatever onMounted picked (the
//      WelcomeGate / family-picker / etc.) instead of ResumePodSetup.
//
/**
 * ONE-SHOT WITHOUT STOPPING THE EFFECT. Both halves matter:
 *  - It must not re-assert on every navigation: `useRoute().query` is a computed over the router's
 *    `currentRoute` shallowRef, so EVERY successful navigation re-runs this effect, and four
 *    handlers move `activeView` off 'resume-setup' without touching the URL
 *    (`handleUseRecoveryKit`, `handleRequestCreate`, `handleNavigate`, `handleFileLoaded`). A
 *    standing rule would snap someone mid-recovery back to the create wizard.
 *  - It must not stop the effect either: the `load-drive` branch above is the ONLY handler for
 *    `?resume=load-drive`, and that return is reachable from here in the same mount (use a
 *    recovery kit → LoadPodView → the Drive card → a native redirect). `stopResumeWatch()` used
 *    to sit here and killed exactly that.
 */
let setupBranchHandled = false;

// TDZ guard (caught 2026-05-18 from Boeder Familienplan onboarding on
// Android — see #beanies-errors `vue-render` alert): `watchEffect` runs its
// callback synchronously on first invocation. When all conditions are
// already true at mount (e.g. router guard just redirected from /nook to
// /welcome?resume=setup with auth already initialized), the first run hits
// `stopResumeWatch()` before `const stopResumeWatch = watchEffect(...)` has
// finished assigning — ReferenceError: Cannot access 'stopResumeWatch'
// before initialization. Using `let` + no-op default lets the first run
// safely call the no-op, then assignment completes and any reactive re-run
// calls the real stop handle.
let stopResumeWatch: WatchStopHandle = () => {};
stopResumeWatch = watchEffect(() => {
  if (!authStore.isInitialized) return;

  // Returning from a Drive-LOAD OAuth redirect (`?resume=load-drive`). This can
  // fire DURING a fresh sign-in: with zero local families the user is NOT yet
  // authenticated (loading the pod is what produces the family/auth — see
  // authStore.ts), so it MUST be handled before the `isAuthenticated` gate that
  // `resume=setup` relies on. The picker lists Drive-wide (family-agnostic), so
  // it needs no restored family. See ADR-029.
  if (route.query.resume === RESUME_LOAD_DRIVE) {
    activeView.value = 'load-pod';
    autoOpenDrivePicker.value = true;
    isInitializing.value = false;
    stopResumeWatch();
    return;
  }

  if (!authStore.isAuthenticated) return;

  if (route.query.resume !== RESUME_SETUP) return;
  // One-shot via the flag, NOT via `stopResumeWatch()` — see `setupBranchHandled` above.
  if (setupBranchHandled) return;
  setupBranchHandled = true;
  isInitializing.value = false;
  // ⚠️ NEVER TAKE THE VIEW FROM AN OPEN CREATE WIZARD. Someone mid-create is authenticated with
  // no pod yet, so `needsPodSetup` is true for the WHOLE wizard — and App.vue's boot podless
  // check sits behind several awaits and two dynamic imports, so on a slow boot it can land
  // here seconds after the person has started typing. It replaces to `?resume=setup` meaning
  // "continue their flow", which is right when they are idle on the welcome gate and actively
  // harmful once the wizard is open: the view swaps, `CreatePodView` unmounts, and any dialog
  // it had on screen vanishes with it.
  //
  // greg hit exactly that on 2026-09-23 (create flow, desktop): he cancelled Google's consent
  // popup, read the "sign-in was cancelled" dialog, and was moved to "finish setting up your
  // pod" some seconds later having taken no action. His framing is the rule worth keeping:
  // the app was waiting on HIS decision, so nothing was entitled to move on without it.
  //
  // Leaving the URL at `?resume=setup` is correct and harmless — they ARE podless. The wizard
  // reaches the same screen a moment later through `handleFinishStorage`, by their own hand.
  if (activeView.value === 'create') return;
  activeView.value = 'resume-setup';
  // ⚠️ NO `stopResumeWatch()` HERE. This branch runs FIRST on every route-driven arrival at
  // ResumePodSetup (router guard `router/index.ts:454`/`:536`, podless rescue below, App.vue's
  // zombie redirect), and `?resume=load-drive` is reachable in the SAME mount (use a recovery
  // kit → LoadPodView → the Drive card → a native redirect). Stopping here killed that return.
  //
  // Safe to re-run: this branch sets a view and clears a spinner; it arms no latch. Re-runs are
  // triggered only by `isInitialized`, `isAuthenticated` and `route.query.resume`. The states
  // where this view is legitimately NOT 'resume-setup' at `?resume=setup` (use-recovery →
  // load-pod → flow) never flip `isAuthenticated` false→true, and `handleStartOver` clears the
  // query before anything can sign back in.
  //
  // (The `load-drive` branch above still stops, deliberately — its re-run WOULD re-arm a latch.)
});

/**
 * Hardened `router.replace` for the podless self-rescue below. App.vue's
 * `safeRouterReplace` is component-local (closes over its init/overlay state),
 * so we use a small local equivalent rather than couple to it. Mirrors App.vue's
 * numeric-`type` NavigationFailure convention: vue-router resolves (does not
 * reject) with a `NavigationFailure` when a guard cancels the nav. On a
 * cancel/throw we surface a warning (never a silent failure) and the `finally`
 * always clears the spinner so the user is never stranded — the reactive
 * `watchEffect` above still flips `activeView` once the URL settles.
 */
async function replaceOrSurface(target: string, callerTag: string): Promise<void> {
  try {
    const result = await router.replace(target);
    if (isNavigationCancelled(result)) {
      console.warn(
        `[LoginPage] router.replace('${target}') from ${callerTag} was cancelled by a guard (type=${result.type})`
      );
      reportError({
        surface: 'login.podlessRescue.replaceCancelled',
        message: `router.replace('${target}') was cancelled by a guard (caller=${callerTag}, type=${result.type})`,
        severity: 'warning',
        // ⚠️ `path`, NEVER `fullPath`. `fullPath` is path + query + HASH, and THIS route
        // carries a secret in its hash: `recoveryKit.kitDeepLink` builds
        // `/welcome#beanies-kit=<code>`, which is the code that unwraps the family key, and
        // `/welcome` IS this page. The strip at `readKitFromHash` runs LATER than the
        // podless self-rescue that reaches this report, so the fragment is still present.
        context: { route_path: route.path },
      });
    }
  } catch (e) {
    // A THROW (vs a NavigationFailure) means the URL never changed, so the
    // reactive resume watchEffect can't rescue the view — the user would be
    // stuck on a chrome-less page. Escalate to a hard recovery: drop them on
    // the welcome gate (actionable) rather than a dead screen.
    console.error(`[LoginPage] router.replace('${target}') from ${callerTag} threw:`, e);
    reportError({
      surface: 'login.podlessRescue.replaceThrew',
      message: `router.replace('${target}') threw during podless self-rescue (caller=${callerTag})`,
      error: e,
      severity: 'warning',
      // `path`, never `fullPath` — the recovery-kit code rides this route's hash. See above.
      context: { route_path: route.path },
    });
    activeView.value = 'welcome';
  } finally {
    // Never leave the user on a dead spinner — clear it regardless of outcome.
    isInitializing.value = false;
  }
}

onMounted(async () => {
  // Surface an OAuth-redirect storage failure (iOS Private Browsing lost the
  // PKCE state during the round-trip — OAuthCallbackPage routes here with
  // ?authError=storage rather than silently dropping the code).
  if (route.query.authError === 'storage') {
    showToast('error', t('oauth.storageErrorTitle'), t('oauth.storageErrorBody'), { silent: true });
  }

  // Wait for App.vue's `authStore.initializeAuth()` to finish before
  // reading auth state. Vue fires children's onMounted BEFORE the parent
  // (App.vue), so our hooks race the parent's async init — without this
  // wait, every check below sees the pre-init values. The specific case
  // this broke (caught 2026-05-13 from greg's iPhone 14 Safari on the
  // Drive-OAuth-return load): the session had been persisted to localStorage
  // by signUp but `authStore.isAuthenticated` was still its default `false`
  // when we evaluated `?resume=setup && isAuthenticated`, so the resume-
  // setup branch was silently skipped and the user got dropped on the
  // WelcomeGate while `app.onboardingZombieState` correctly fired in Slack.
  if (!authStore.isInitialized) {
    await new Promise<void>((resolve) => {
      const stop = watch(
        () => authStore.isInitialized,
        (v) => {
          if (v) {
            stop();
            resolve();
          }
        },
        { immediate: true }
      );
    });
  }

  // #77: this device's member was removed from the family while they were signed in. The
  // eviction was deferred to here — no pod load is in flight on the sign-in surface — and it
  // runs BEFORE the boot logic below reads the (possibly now forgotten) active family.
  if (await authStore.consumePendingRemovedEviction()) {
    showToast('info', t('auth.memberRemoved'));
  }

  /**
   * ⚠️ A LINK ARRIVAL OWNS THIS SCREEN. BAIL OUT BEFORE ANY OF THE BOOT LOGIC BELOW.
   *
   * `/join` is DELIBERATELY excluded from `ALREADY_AUTH_REDIRECT_FROM` (`router/index.ts:414`)
   * and the comment there says why in as many words: "an authenticated user may legitimately
   * be accepting an invite to a different pod". The router was built to let this through —
   * and then this function hijacked it anyway, because nothing below reads
   * `props.initialView` and everything below reads the ACTIVE family.
   *
   * What greg hit: signed in to pod A, scanned a joining link for pod B, and landed on pod
   * A's member list. Two branches do it, and neither consults `route.query.fam`:
   *   - `:422` — the "members already loaded" else branch calls `enterFlow(activeFamilyId)`
   *   - `:412` — the single-family fast login calls `handleFamilySelected(singleFamily)`
   * Either flips `activeView` off `'join'` before `isInitializing` clears, so `JoinPodView`
   * never mounts, `useJoinFlow.init()` never runs, and the family id sitting in the URL the
   * whole time is never read. `useLoginFlow` then calls `switchFamily(A)`, so the app does
   * not merely fail to open B — it actively re-commits to A.
   *
   * Gated on `props.initialView`, NOT on the presence of `fam`: a bare `/join` visit should
   * still reach `JoinPodView`'s "how to join" card, which is what it already does.
   */
  if (props.initialView === 'join') {
    isInitializing.value = false;
    return;
  }

  // Resume-setup recovery screen: an authenticated session exists but no
  // `.beanpod` file was ever written (a half-finished onboarding, or an iOS
  // Drive OAuth redirect mid-flight). The router guard / App.vue route us
  // here with `?resume=setup`. ResumePodSetup owns its own family-context
  // setup, so skip the rest of the welcome-gate / family-picker logic. The
  // watchEffect above also catches this reactively; this synchronous check
  // wins the common case (URL already on `?resume=setup` at first paint)
  // without a brief flicker of the welcome gate while the watch fires.
  if (route.query.resume === RESUME_SETUP && authStore.isAuthenticated) {
    activeView.value = 'resume-setup';
    isInitializing.value = false;
    return;
  }

  // Zombie state (authenticated, no pod). Bail out of the family-init /
  // single-family-auto-select logic — pressing on would call
  // `handleFamilySelected(singleFamily)` on a pod that doesn't exist.
  if (authStore.needsPodSetup) {
    // Already on a deliberate recovery surface (resume-setup, or the Drive-load
    // picker re-open, ADR-029)? The reactive watchEffect above flips activeView
    // and clears isInitializing — just bail.
    if (isPodlessRecoveryQuery(route.query.resume)) return;
    // Otherwise we were (re)mounted podless without recovery context — e.g. the
    // create-pod remount race, or a direct deep-link to /create after signup.
    // App.vue's boot redirect does NOT re-run on a remount, so SELF-RESCUE to
    // resume-setup rather than leaving the spinner up forever. `replaceOrSurface`
    // clears isInitializing in all outcomes (no silent failure, no dead spinner).
    await replaceOrSurface(RESUME_SETUP_PATH, 'LoginPage.onMounted.podlessRescue');
    return;
  }

  if (familyStore.members.length === 0) {
    // Guarded: every await below can throw (IndexedDB blocked in a private window, a
    // Drive call rejecting), and `isInitializing` is only cleared on the success paths —
    // so an unhandled throw left a bare, textless spinner up forever with no way out.
    try {
      await familyContextStore.initialize();
      await syncStore.initialize();
    } catch (e) {
      reportError({
        surface: 'login-page',
        message: 'login initialisation failed — falling back to the welcome gate',
        error: e,
        severity: 'warning',
        context: { action: 'init_failed' },
      });
      activeView.value = 'welcome';
      isInitializing.value = false;
      return;
    }

    // Kit QR deep link: a phone camera pointed at the printed recovery kit lands here
    // with the code in the URL FRAGMENT (never sent to a server). Strip it immediately
    // (history hygiene) and open the bootstrap surface straight in kit entry, code
    // pre-filled.
    const { consumeHashMarker, KIT_LINK_HASH } = await import('@/services/auth/deepLinks');
    const kitCode = consumeHashMarker(KIT_LINK_HASH);
    if (kitCode) {
      // `consumeHashMarker` already decoded the value and stripped the fragment, so there
      // is no second decode and no `history.replaceState` to remember here.
      kitPrefillCode.value = kitCode;
      enterGenericLoadFallback(undefined, { autoLoad: true, withError: false });
      kitEntryRequested.value = true; // after the reset inside enterGenericLoadFallback
      isInitializing.value = false;
      return;
    }

    // Pre-loaded pending file (e.g. user arrived via /open from Drive's
    // "Open with beanies.family" gesture): skip the welcome gate + family
    // picker and jump straight to LoadPodView's auto-decrypt UI. The
    // pending envelope is already in the store from OpenFromDrivePage's
    // call to `loadFromGoogleDrive`, so LoadPodView's autoLoadFile() will
    // see `hasPendingEncryptedFile === true` and show the password modal
    // immediately — no file picker, no second OAuth.
    if (syncStore.hasPendingEncryptedFile) {
      // 2026-08-28 rethink (review F9): a device with a person list must get the machine
      // (and its biometric offer) even on the /open "Open with beanies.family" gesture —
      // the envelope names the family, and ensureStaged already handles the pending file.
      const envelope = syncStore.pendingEncryptedFile?.envelope;
      if (envelope?.familyId && (await enterFlow(envelope.familyId, envelope.familyName ?? ''))) {
        isInitializing.value = false;
        return;
      }
      autoLoadPod.value = true;
      activeView.value = 'load-pod';
      isInitializing.value = false;
      return;
    }

    // Single-family fast login: skip WelcomeGate + FamilyPicker
    const allFamilies = familyContextStore.allFamilies;
    const singleFamily = allFamilies.length === 1 ? allFamilies[0] : undefined;
    if (singleFamily) {
      const providerConfig = await getProviderConfig(singleFamily.id);
      isSingleFamilyAutoSelect.value = true;
      // Keep the spinner up until handleFamilySelected has chosen a view. Clearing it
      // first painted the full WelcomeGate for the whole duration of the Drive fetch,
      // then swapped it out — a flash of the exact screen this fast path exists to skip.
      await handleFamilySelected({
        id: singleFamily.id,
        name: singleFamily.name ?? 'My Family',
        providerConfig,
      });
      isInitializing.value = false;
      return;
    }
  } else {
    // Members already loaded (e.g. navigated back) — the machine renders the picker.
    await enterFlow(
      familyContextStore.activeFamilyId ?? '',
      familyContextStore.activeFamilyName ?? ''
    );
  }

  isInitializing.value = false;
});

/**
 * Derive a provider hint from a PersistedProviderConfig for LoadPodView.
 */
function toProviderHint(
  config: PersistedProviderConfig | null
): 'local' | 'google_drive' | undefined {
  if (!config) return undefined;
  return config.type === 'google_drive' ? 'google_drive' : 'local';
}

function providerErrorMessage(hint: 'local' | 'google_drive' | undefined): string {
  if (hint === 'local') return t('fastLogin.loadErrorLocal');
  if (hint === 'google_drive') return t('fastLogin.loadErrorDrive');
  return t('familyPicker.loadError');
}

/**
 * Clear the whole LoadPodView intent group so no stale mode leaks across a
 * navigation. Does NOT touch `forceNewGoogleAccount` — that's an orthogonal
 * "force the account chooser" flag the caller manages.
 */
function resetLoadPodFlags() {
  kitEntryRequested.value = false;
  autoLoadPod.value = false;
  needsPermissionGrant.value = false;
  loadError.value = undefined;
  loadErrorProviderHint.value = undefined;
  reconnectDriveFile.value = undefined;
  // ⚠️ KEPT DELIBERATELY, AND IT IS A JUDGEMENT CALL BETWEEN TWO HAZARDS — both reviewers flagged
  // it, so the reasoning lives here rather than in a plan nobody reads at the call site.
  //
  // Clearing risks: this helper runs on four handlers that move AWAY from load-pod, and the
  // `load-drive` branch both arms the latch and stops the dispatcher, so it can never be
  // re-armed — a clear landing between arming and LoadPodView's `{immediate:true}` consumption
  // would be an unrecoverable dead end. That window was traced and not reproduced.
  //
  // NOT clearing risks the proven one: nothing else resets it, so a later "load a different file"
  // remounts LoadPodView, whose `{immediate:true}` watcher re-reads a still-true flag and
  // re-enters a Google consent redirect nobody asked for.
  //
  // The second is reachable by ordinary navigation; the first needed a flush-order race that does
  // not occur. Clear.
  autoOpenDrivePicker.value = false;
}

/**
 * Show LoadPodView's generic provider+file picker with an error for `hint`.
 *
 * `opts` covers the two variants that were previously open-coded as near-identical
 * four-ref assignment blocks: `needsPermission` for a denied file-handle grant (which
 * shows the permission UI and has no error text), and `autoLoad` for the encrypted-file
 * decrypt modal. Routing all of them through here makes an inconsistent flag combination
 * structurally impossible — `resetLoadPodFlags` clears every flag first, so a caller can
 * only ever turn ON what it names.
 */
function enterGenericLoadFallback(
  hint: 'local' | 'google_drive' | undefined,
  opts: {
    needsPermission?: boolean;
    autoLoad?: boolean;
    withError?: boolean;
    /** An explicit message, when the generic provider copy would be a lie. */
    message?: string;
  } = {}
) {
  const { needsPermission = false, autoLoad = false, withError = true, message } = opts;
  resetLoadPodFlags();
  if (message) loadError.value = message;
  else if (withError) loadError.value = providerErrorMessage(hint);
  loadErrorProviderHint.value = hint;
  needsPermissionGrant.value = needsPermission;
  autoLoadPod.value = autoLoad;
  activeView.value = 'load-pod';
}

/**
 * Handle family selection from FamilyPickerView (and the single-family fast path).
 *
 * The 2026-08-28 rethink: this routes to the MACHINE first (`enterFlow` — person picker
 * from the roster/credential records, prove, open), and only falls back to the legacy
 * bootstrap load surface when this device has no person list at all (a genuinely fresh
 * device). All the "biometric or password?" routing that used to live here is gone —
 * `resolveProveMethods` is the single decision engine now.
 */
async function handleFamilySelected(payload: {
  id: string;
  name: string;
  providerConfig: PersistedProviderConfig | null;
}) {
  // Clear any stale LoadPodView intent (incl. reconnectDriveFile) before routing.
  resetLoadPodFlags();

  // Spinner up FIRST: startForFamily can do real work before it resolves (silent token
  // refresh + Drive fetch on the trusted-device auto-open path — 5-10s cold). Leaving
  // the family picker on screen for that window looked like a freeze.
  activeView.value = 'loading';

  // The machine path: any person list at all → person-select → prove → open.
  // (startForFamily also performs the family-context switch.)
  if (await enterFlow(payload.id, payload.name)) return;

  // Bootstrap: no roster, no credential records — a fresh device. Load the file;
  // identity is inferred from the password (tryUnwrapFamilyKey), as it always was.
  if (syncStore.isConfigured && !syncStore.needsPermission) {
    activeView.value = 'loading';
    try {
      const loadResult = await syncStore.loadFromFile();
      if (loadResult.success) {
        // Loaded (unencrypted or auto-decrypted) — the roster is live now.
        await handleFileLoaded();
      } else if (loadResult.needsPassword) {
        // Encrypted — try the trusted-device cached key first.
        if (await flow.tryCachedKeyDecrypt(payload.id)) {
          await handleFileLoaded();
        } else {
          // Can't auto-decrypt — LoadPodView's decrypt modal.
          enterGenericLoadFallback(toProviderHint(payload.providerConfig), {
            autoLoad: true,
            withError: false,
          });
        }
      } else {
        // Auto-load failed. If the token is gone on a Drive family, offer a
        // focused reconnect that loads the known file directly (no provider
        // cards, no file picker); otherwise the generic provider+file picker.
        const cfg = payload.providerConfig;
        if (loadResult.reason === 'auth' && cfg?.type === 'google_drive' && cfg.driveFileId) {
          // Silent reconnect BEFORE prompting (2026-06-19, cluster 2): the cold-start
          // silent refresh can fail/time out on the first try and surface a needless
          // reconnect prompt even though data wasn't cleared. Retry silently.
          const recovered = await tryReconnectSilently(syncStore.providerAccountEmail ?? undefined);
          if (recovered) {
            autoLoadPod.value = true;
            needsPermissionGrant.value = false;
            loadErrorProviderHint.value = toProviderHint(cfg);
            activeView.value = 'load-pod';
          } else {
            console.warn(
              '[LoginPage] welcome-back: silent reconnect failed — showing focused reconnect'
            );
            reconnectDriveFile.value = {
              fileId: cfg.driveFileId,
              fileName: cfg.driveFileName ?? `${payload.name}.beanpod`,
              familyName: payload.name,
            };
            activeView.value = 'load-pod';
          }
        } else {
          enterGenericLoadFallback(toProviderHint(cfg));
        }
      }
    } catch (e) {
      // A payload failure must not be swallowed into a generic fallback: the
      // load-pod screen would then ask for a credential that cannot help. Let
      // `LoadPodView` classify it on the way in.
      if (e instanceof PayloadLoadError) {
        reportPayloadFailure(e, {
          source: 'boot',
          fileId: syncStore.driveFileId ?? null,
          familyId: payload.id,
        });
        enterGenericLoadFallback(toProviderHint(payload.providerConfig), {
          message: t(payloadErrorMessageKey(e)),
        });
        return;
      }
      // Unexpected throw (file moved/deleted/corrupt, etc.) — generic fallback.
      enterGenericLoadFallback(toProviderHint(payload.providerConfig));
    }
  } else if (syncStore.isConfigured && syncStore.needsPermission) {
    // File configured but needs permission — go to load-pod with permission grant UI
    enterGenericLoadFallback(toProviderHint(payload.providerConfig), {
      needsPermission: true,
      withError: false,
    });
  } else {
    // No file configured — go to load-pod for manual selection
    enterGenericLoadFallback(undefined, { withError: false });
  }
}

/**
 * Handle "Load a different file" from FamilyPickerView.
 * Forces Google account chooser when loading via Drive.
 */
function handleLoadDifferentFile() {
  resetLoadPodFlags();
  forceNewGoogleAccount.value = true;
  activeView.value = 'load-pod';
}

function handleNavigate(view: 'load-pod' | 'create' | 'join' | 'review-demo') {
  // REVIEW-DEMO: a modal, NOT a view — it must return before the tail
  // `activeView.value = view` below, which only accepts real views. Keeping this
  // first also lets TypeScript narrow `view` back to the three real views for
  // that assignment, so no cast is needed. Note 'review-demo' is deliberately
  // NOT added to the `LoginView` union.
  if (view === 'review-demo') {
    showReviewDemoModal.value = true;
    return;
  }

  resetLoadPodFlags();
  forceNewGoogleAccount.value = false;

  if (view === 'load-pod') {
    // "Sign In" from welcome → go to family picker if families exist
    const hasFamilies = familyContextStore.allFamilies.length > 0;
    if (hasFamilies) {
      activeView.value = 'family-picker';
      return;
    }
    // No families — fall through to load-pod with account chooser
    forceNewGoogleAccount.value = true;
  }

  activeView.value = view;
}

/**
 * Triggered from LoadPodView's NoPodEmptyState panel when a Drive lookup
 * returned zero pods. The user picked "Create a new pod" instead — route
 * them into the create flow without going back through WelcomeGate.
 */
function handleRequestCreate() {
  activeView.value = 'create';
}

/**
 * Desktop create hand-off: CreatePodView connected storage (popup / local file)
 * and is done. Flip to the shared finish surface (ResumePodSetup) where the
 * password is entered once and members are added. A direct `activeView` flip —
 * NOT a `router.replace` — so the freshly-installed `syncStore` provider/token
 * stay live in the store and the finish surface writes straight into them
 * without re-connecting. (iOS reaches the same surface via the Drive redirect
 * return + the `?resume=setup` watchEffect, not this handler.)
 */
function handleFinishStorage() {
  activeView.value = 'resume-setup';
}

/**
 * The prove screen's recovery escape: leave the machine and open the bootstrap surface
 * straight in recovery-kit entry (stages the file, shows the kit-code form; password
 * stays one tap away).
 */
function handleUseRecoveryKit() {
  // ⚠️ `autoLoad` ONLY when the pod is still closed.
  //
  // This escape is reached from the prove screen, which is routinely shown with the pod
  // ALREADY OPEN — a family passphrase or a cached key decrypted it and the member is now
  // at the PIN challenge. Auto-loading there re-read a file that was already open, so
  // `autoLoadFile` took its success branch, emitted `file-loaded`, and `handleFileLoaded`
  // put the person picker straight back on screen: a few seconds of spinner and a round
  // trip to nowhere, with the kit form never rendered. With the pod open there is nothing
  // to load — the envelope is live — so LoadPodView opens the kit panel directly.
  const podOpen = familyStore.members.length > 0;
  enterGenericLoadFallback(undefined, { autoLoad: !podOpen, withError: false });
  kitEntryRequested.value = true; // AFTER the reset (resetLoadPodFlags clears it)
  flow.dispatch({ type: 'EXIT' }); // activeView is already 'load-pod' -> onExit no-ops
}

/**
 * A bootstrap load finished (LoadPodView emitted `file-loaded`): the pod is open, the
 * roster is live — hand over to the machine, which renders the person picker from it.
 */
async function handleFileLoaded(openedBy?: RecoveryOpener | null) {
  // Same spinner rule: the flow hand-off can take a beat (roster build, live members).
  activeView.value = 'loading';
  const ok = await enterFlow(
    familyContextStore.activeFamilyId ?? '',
    familyContextStore.activeFamilyName ?? ''
  );
  if (!ok) {
    // A loaded pod with zero human members is a data problem, not a routing one —
    // surface the welcome gate rather than a blank flow screen.
    reportError({
      surface: 'login-flow',
      message: 'file loaded but no person list could be built',
      severity: 'warning',
      context: { action: 'post_load_no_people' },
    });
    activeView.value = 'welcome';
    return;
  }
  // Armed AFTER the flow entered, and passed through UNCHANGED. This used to translate a
  // one-value `'recovery'` sentinel into `'kit'`, which silently relabelled every
  // passphrase unlock on this route as a kit arrival. The emitter knows which secret it
  // used; nothing here can, so nothing here decides.
  flow.recoveryOpenedBy.value = openedBy ?? null;
}

/**
 * Phase 4 device link redeemed: the linked family's pod is open in memory — enter the
 * standard machine (person picker; the member proves with their doc-synced PIN or
 * taps through). Falls back to the welcome gate if the machine can't start.
 */
async function handleLinkReady(payload: {
  familyId: string;
  familyName: string;
  preselectMemberId?: string;
  linkKind: 'device' | 'magic';
}) {
  activeView.value = 'loading';
  if (
    await enterFlow(payload.familyId, payload.familyName, {
      preselectMemberId: payload.preselectMemberId,
      openedByLink: payload.linkKind,
    })
  )
    return;
  activeView.value = 'welcome';
}

/**
 * @param via How the login flow proved the person, when it knows (the other surfaces emit only
 *   a destination).
 */
function handleSignedIn(destination: string, via?: SignInVia) {
  // FIRST, before the attempt end and the login register below: a pod whose setup was left
  // unfinished in the wizard (a reload at the recovery kit) is completed now, in the background.
  // It gates the registry queue synchronously, so `ensureRegistered(true)` queues behind its
  // completion write, and
  // it reports whether it took over the open create attempt (to end it as `done`). A no-op on
  // the wizard's own entry, which completed already. Never throws, never delays the route.
  const lateCompletionOwnsAttempt = syncStore.finishPendingPodSetup({
    kind: 'signed-in',
    method: via,
  });
  // Any other sign-in that lands here closes an open create attempt (#128): a no-op on the
  // create path, which has already ended it in `completePodSetup`, but a create abandoned earlier
  // in this browser must not tag a loaded or joined pod's events for up to 24 h.
  if (!lateCompletionOwnsAttempt) endCreateAttempt('superseded');
  // Single canonical arm-and-register point for EVERY entry path — create,
  // load, join, reconnect. SetupProgressModal no longer calls these (it used to,
  // causing a duplicate registry write on every create); they live here so the
  // de-dup holds for all flows. `setupAutoSync` is idempotent; `ensureRegistered`
  // is a no-op when the pod is already registered (createNewFile registers it).
  syncStore.setupAutoSync();
  // Sole genuine login/resume registration site → stamp lastLoginAt (see
  // ensureRegistered). The country watcher's ensureRegistered() stays login-false.
  syncStore.ensureRegistered(true);
  // A recipe kept from a share link before signing up belongs in the cookbook, which is
  // where it will be waiting for review (#92). One line here rather than a global watcher
  // on auth/pod transitions: this function is the single canonical arrival point for EVERY
  // entry path, so it already covers every journey a watcher would have had to guess at.
  // A plan link opened while signed out (#95 WP2) is held for this tab: back to the Plan page.
  router.replace(hasPendingKeptRecipe() ? KEPT_RECIPE_DESTINATION : afterSignInPath(destination));
}

/** "Start over instead" from the resume-setup screen — abandon the half-finished onboarding. */
async function handleStartOver() {
  // First, while the session still names the family, so the event carries `family_id` (#128).
  endCreateAttempt('start-over');
  // Tombstone this family's step-1 registry row first, while the session still names it
  // (#125). The registry leaves a real pod untouched, and the action never throws, so a
  // failure never blocks start over.
  await syncStore.abandonSignupStart();
  // Cache outcome deliberately not read: an abandoned half-finished onboarding, and
  // `docClient.clearCache` has already logged a cache another tab kept (#100). The Start over
  // tier forgets the family locally, so later events stop carrying its `family_id`.
  await authStore.signOut({ startOver: true });
  activeView.value = 'welcome';
  await router.replace('/welcome');
}
</script>

<template>
  <LoginBackground>
    <!-- Loading state during initialization -->
    <div v-if="isInitializing" class="py-12 text-center">
      <div
        class="border-t-primary-500 mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-gray-300"
      ></div>
      <LoginSlowNotice where="init" />
    </div>

    <template v-else>
      <FamilyPickerView
        v-if="activeView === 'family-picker'"
        @back="activeView = 'welcome'"
        @family-selected="handleFamilySelected"
        @load-different-file="handleLoadDifferentFile"
      />

      <!-- The login-flow machine renderer: state.kind → view (2026-08-28 rethink) -->
      <template v-else-if="activeView === 'flow'">
        <PersonSelectView
          v-if="flowState.kind === 'person-select'"
          :family-name="flowState.familyName"
          :people="flowState.people"
          :notice="flow.pickerNotice.value"
          @pick="flow.onPickPerson"
          @back="flow.dispatch({ type: 'BACK' })"
        />
        <ProveView
          v-else-if="flowState.kind === 'prove'"
          :family-name="flowState.familyName"
          :person="flowState.person"
          :methods="flowState.methods"
          :error="flowError"
          :is-busy="flowBusy"
          :pod-open="familyStore.members.length > 0"
          :recovery-opened-by="flow.recoveryOpenedBy.value"
          :last-attempted="flow.lastAttempted.value"
          @biometric="flow.onBiometric"
          @tap-through="flow.onTapThrough"
          @pin="flow.onPinSubmit"
          @password="flow.onPasswordSubmit"
          @fell-back="flow.onFellBack"
          @use-recovery="handleUseRecoveryKit"
          @reset-pin="flow.onResetPin"
          @back="flow.dispatch({ type: 'BACK' })"
        />
        <OpenRecoveryPanel
          v-else-if="flowState.kind === 'open-recovery'"
          :reason="flowState.reason"
          :family-name="flowState.resume.familyName"
          :proven="flowState.grant !== null"
          :error="flowError"
          :is-busy="flowBusy"
          @reconnect="flow.onRecoveryReconnect"
          @grant-permission="flow.onRecoveryGrantPermission"
          @retry="flow.onRecoveryRetry"
          @use-bootstrap="enterGenericLoadFallback(undefined, { withError: false })"
          @back="flow.dispatch({ type: 'BACK' })"
        />
        <!-- prove-loading / opening / done: brief transitions — branded spinner -->
        <div
          v-else
          class="dark:bg-surface-raised mx-auto max-w-[480px] rounded-3xl bg-white p-8 shadow-xl"
        >
          <div class="py-12 text-center">
            <div
              class="border-t-primary-500 mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-gray-300"
            ></div>
            <p class="dark:text-ink-soft text-sm text-gray-500">{{ t('auth.loadingFile') }}</p>
            <LoginSlowNotice where="flow" />
          </div>
        </div>
      </template>

      <WelcomeGate v-else-if="activeView === 'welcome'" @navigate="handleNavigate" />

      <!-- REVIEW-DEMO: overlay, not a view. -->
      <ReviewDemoCodeModal v-if="showReviewDemoModal" @close="showReviewDemoModal = false" />

      <!-- Branded loading spinner during auto-load -->
      <div
        v-else-if="activeView === 'loading'"
        class="dark:bg-surface-raised mx-auto max-w-[540px] rounded-3xl bg-white p-8 shadow-xl"
      >
        <div class="py-12 text-center">
          <img
            src="/brand/beanies_family_icon_transparent_384x384.png"
            alt=""
            class="mx-auto mb-4 h-16 w-16"
          />
          <div
            class="border-t-primary-500 mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-gray-300"
          ></div>
          <p class="dark:text-ink-soft text-sm text-gray-500">{{ t('auth.loadingFile') }}</p>
          <LoginSlowNotice where="loading" />
        </div>
      </div>

      <LoadPodView
        v-else-if="activeView === 'load-pod'"
        :needs-permission-grant="needsPermissionGrant"
        :auto-load="autoLoadPod"
        :auto-open-drive-picker="autoOpenDrivePicker"
        :force-new-google-account="forceNewGoogleAccount"
        :load-error="loadError"
        :provider-hint="loadErrorProviderHint"
        :reconnect-drive-file="reconnectDriveFile"
        :start-in-kit-entry="kitEntryRequested"
        :prefill-kit-code="kitPrefillCode"
        @back="activeView = isSingleFamilyAutoSelect ? 'welcome' : 'family-picker'"
        @file-loaded="handleFileLoaded"
        @signed-in="handleSignedIn"
        @request-create="handleRequestCreate"
      />

      <div v-else-if="activeView === 'create'" class="relative">
        <div :class="{ 'pointer-events-none blur-[0.1px]': inviteGateLocked }">
          <CreatePodView
            @back="activeView = 'welcome'"
            @signed-in="handleSignedIn"
            @navigate="handleNavigate"
            @finish-storage="handleFinishStorage"
          />
        </div>
        <!-- Optional invite gate: retained, flag-gated (off in prod). -->
        <InviteGateOverlay
          v-if="inviteGateLocked"
          @unlocked="inviteGateLocked = false"
          @cancel="activeView = 'welcome'"
        />
      </div>

      <ResumePodSetup
        v-else-if="activeView === 'resume-setup'"
        @signed-in="handleSignedIn"
        @start-over="handleStartOver"
        @use-recovery="handleUseRecoveryKit"
      />

      <!-- ⚠️ KEYED ON THE LINK'S IDENTITY, so a DIFFERENT link arriving while this is already
           mounted remounts it and re-runs `flow.init()`. Without a key, the native inbound
           bridge's warm path (tap a second magic link while sitting on the join screen)
           changed the address bar and nothing else.
           ⚠️ NOT `route.fullPath`: the join flow itself does a `router.replace` to strip
           `authError`, and keying on the whole path would remount mid-flow on its own
           housekeeping. These three params identify the LINK and are untouched by that. -->
      <JoinPodView
        v-else-if="activeView === 'join'"
        :key="`${route.query.fam ?? ''}|${route.query.t ?? ''}|${route.query.m ?? ''}`"
        @back="activeView = 'welcome'"
        @signed-in="handleSignedIn"
        @navigate="handleNavigate"
        @link-ready="handleLinkReady"
      />
    </template>

    <template #below-card>
      <LoginSecurityFooter />
    </template>
  </LoginBackground>
</template>
