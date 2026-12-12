/**
 * The login-flow driver (2026-08-28 login rethink, Phase 1): owns the machine state,
 * executes the effects each state requests, and reports outcomes back as events.
 *
 * Split of responsibilities:
 *   - `loginFlow.ts` (pure) decides WHERE the flow goes — unit-tested as a matrix.
 *   - this composable does the I/O each state asks for (resolve methods, run the
 *     biometric tail, fetch/decrypt, verify pod access) and NOTHING else.
 *   - `LoginPage.vue` renders `state.kind` → a view component and forwards view events
 *     to the handlers here.
 *
 * The password travels out-of-band in a non-reactive local (never machine state, never
 * a ref) and is cleared the moment the opening attempt consumes it.
 */

import { ref, type Ref } from 'vue';
import { PayloadLoadError, payloadErrorMessageKey, payloadErrorKind } from '@/types/sync';
import type { PayloadErrorKind } from '@/types/sync';
import { reportPayloadFailure, surfacePayloadFatal } from '@/utils/payloadFailureSurface';
import {
  transition,
  type LoginFlowEvent,
  type LoginFlowState,
  type PersonCard,
  type PersonSource,
} from '@/services/auth/loginFlow';
import {
  isChildMember,
  resolveProveMethods,
  type CapabilityState,
} from '@/services/auth/proveMethods';
import { useBiometricSignIn } from '@/composables/useBiometricSignIn';
import { useAuthStore } from '@/stores/authStore';
import { useFamilyStore } from '@/stores/familyStore';
import { useFamilyContextStore } from '@/stores/familyContextStore';
import { useSyncStore } from '@/stores/syncStore';
import { useTranslation } from '@/composables/useTranslation';
import { getRosterCache } from '@/services/indexeddb/repositories/rosterCacheRepository';
import { resolveDeviceKeys } from '@/services/auth/passkeyService';
import { getMemberAvatarUrl } from '@/composables/useMemberInfo';
import {
  emitEnvelopeCapabilitiesUnknown,
  emitLinkRedeemed,
  emitOpenFetchRecovery,
  emitProveOutcome as emitProveOutcomeEvent,
  emitRosterFallbackUsed,
} from '@/services/telemetry/loginFlowEvents';
import type { SignInVia } from '@/utils/podSetupPending';
import { useGoogleReconnect, reconnectSucceeded } from '@/composables/useGoogleReconnect';
import {
  unlockWithPin,
  enrollPinUnlock,
  removePinUnlock,
  MAX_PIN_ATTEMPTS,
} from '@/services/auth/deviceUnlock';
import { fillTemplate } from '@/utils/fillTemplate';
import { useSettingsStore } from '@/stores/settingsStore';
import { envelopeCapabilities } from '@/services/sync/fileSync';
import { stagePendingFile, type StageOutcome } from '@/services/auth/stagePendingFile';
import { raceTimeout } from '@/utils/timing';
import { reportError } from '@/utils/errorReporter';
import { logEvent } from '@/services/telemetry/logEvent';

/**
 * The family-level secrets that can open a pod without identifying a member.
 *
 * Both grant the family key. They are NOT interchangeable: only the kit may reset a
 * member's PIN. See `recoveryOpenedBy` and `onResetPin`.
 */
export type RecoveryOpener = 'kit' | 'passphrase';

export interface UseLoginFlow {
  state: Ref<LoginFlowState>;
  /** Error text for the prove screen (wrong password, mismatch, …). */
  proveError: Ref<string | null>;
  /** A prove/opening effect is in flight — views disable their affordances. */
  isBusy: Ref<boolean>;
  /**
   * WHICH family-level secret opened the pod this session, or `null` if a member
   * credential did.
   *
   * ⚠️ Was a boolean, and the two routes it conflated must not get the same screen.
   *
   * A KIT is break-glass: reaching for one means the PIN is gone, so the prove screen
   * leads with set-a-new-PIN, and the kit is the ONLY secret permitted to reset one.
   *
   * A FAMILY PASSPHRASE is the ordinary way onto a device that has never seen this family
   * — there is no device wrap yet, so the file must be decrypted before any PIN can be
   * checked — so it behaves like a normal arrival: the member's own methods, no reset
   * offered and none authorized (`onResetPin`). A PIN reset hands over a member's
   * IDENTITY, and the passphrase is the more loosely-held of the two secrets.
   *
   * While these were one boolean, `recovery.resetPinBody` also told someone who had typed
   * a passphrase that they were in with a recovery kit.
   *
   * Set by the kit and passphrase routes; cleared on sign-in and on leaving the flow.
   */
  recoveryOpenedBy: Ref<RecoveryOpener | null>;
  /**
   * Which credential the last attempt used, so the prove screen can restore the form the
   * user was on after the machine remounts it. `null` before any attempt.
   */
  lastAttempted: Ref<'password' | 'passphrase' | null>;
  /**
   * Enter the flow for a family. Returns false when this device has NO person list at
   * all (no open pod, no roster, no credential records) — the caller falls back to the
   * bootstrap load surface, exactly like a brand-new device.
   */
  pickerNotice: Ref<string | null>;
  startForFamily(
    familyId: string,
    familyName: string,
    /** Link arrivals only — see the implementation for why `preselectMemberId` is inert. */
    opts?: { preselectMemberId?: string; openedByLink?: 'device' | 'magic' }
  ): Promise<boolean>;
  /** Trusted-device cached-key decrypt of the STAGED pending file. Shared with the bootstrap branch. */
  tryCachedKeyDecrypt(familyId: string): Promise<boolean>;
  dispatch(event: LoginFlowEvent): void;
  // Prove-screen handlers (wired to ProveView's events)
  onPickPerson(person: PersonCard): void;
  onBiometric(): Promise<void>;
  onTapThrough(): Promise<void>;
  onPasswordSubmit(password: string): void;
  onPinSubmit(pin: string): Promise<void>;
  onResetPin(pin: string): Promise<void>;
  onFellBack(): void;
  // Recovery-panel handlers
  onRecoveryRetry(): void;
  onRecoveryReconnect(): Promise<void>;
  onRecoveryGrantPermission(): Promise<void>;
}

export function useLoginFlow(opts: {
  /** `via`: how the person proved, when known (a setup finished late names it, 2026-11-16). */
  onSignedIn: (destination: string, via?: SignInVia) => void;
  onExit: () => void;
}): UseLoginFlow {
  const authStore = useAuthStore();
  const familyStore = useFamilyStore();
  const familyContextStore = useFamilyContextStore();
  /** Set by `ensureStaged` so its callers can emit an accurate funnel code. */
  /**
   * The payload-failure kind for the login funnel, from the SAME discriminator
   * the copy reads (`payloadErrorKind`). A hand-rolled
   * `deviceCannotOpen ? 'too-large' : 'corrupted'` here was a fourth ladder: it
   * filed every "needs update" and every stale-credential failure as
   * `corrupted`, so the funnel disagreed with the sentence on screen.
   */
  let stagedPayloadFailure: PayloadErrorKind | null = null;
  const syncStore = useSyncStore();
  const { t } = useTranslation();
  const settingsStore = useSettingsStore();
  const { signIn: biometricSignIn } = useBiometricSignIn();
  const { reconnect: googleReconnect, reconnectError } = useGoogleReconnect();

  const state = ref<LoginFlowState>({ kind: 'idle' });
  const proveError = ref<string | null>(null);
  const isBusy = ref(false);
  const recoveryOpenedBy = ref<RecoveryOpener | null>(null);

  /**
   * Out-of-band password for the current opening attempt. Never reactive. RETAINED
   * across transport failures (a reconnect retry must be able to re-run the password
   * open without re-asking) — cleared only on success, on a wrong password, and on
   * leaving the flow.
   */
  let pendingPassword: string | null = null;
  /** The prove screen's fallbackDepth captured with the password (telemetry fidelity). */
  let pendingProveDepth = 0;
  /**
   * WHICH credential the pending secret is. A `ref`, not a closure local, because
   * `ProveView` remounts on every failed attempt (`LoginPage` renders it under a
   * `v-else-if`) and must restore the form the user was actually using — the mount rule
   * hardcoded `'password'`, so a mistyped passphrase bounced the user to a password
   * field with the passphrase error above it.
   */
  const lastAttempted = ref<'password' | 'passphrase' | null>(null);

  /**
   * The method of this arrival's last SUCCESSFUL prove, as `prove_outcome` names it. Set by the
   * one emitter every prove goes through (below), cleared with `recoveryOpenedBy`. Closure-local
   * for `openedByLink`'s reason: a stale value would credit a later, unrelated sign-in.
   */
  let provenBy: string | null = null;
  function emitProveOutcome(payload: Parameters<typeof emitProveOutcomeEvent>[0]): void {
    if (payload.ok) provenBy = payload.method;
    emitProveOutcomeEvent(payload);
  }

  /** How this arrival signed in, for `onSignedIn`. A recovery opener outranks the re-prove after it. */
  function signedInVia(): SignInVia | undefined {
    if (recoveryOpenedBy.value === 'kit') return 'recovery-kit';
    if (recoveryOpenedBy.value === 'passphrase') return 'recovery-passphrase';
    switch (provenBy) {
      case 'recovery-reset':
        return 'recovery-kit';
      case 'pin':
      case 'biometric':
      case 'tap-through':
      case 'password':
      case 'passphrase':
        return provenBy;
      default:
        return undefined;
    }
  }

  function dispatch(event: LoginFlowEvent): void {
    const next = transition(state.value, event);
    const changed = next !== state.value;
    state.value = next;
    if (changed) void runStateEffect();
  }

  const podOpen = () => familyStore.members.length > 0;

  /**
   * How long the prove screen will wait for the envelope before deciding without it.
   *
   * A BACKSTOP against a hung promise, not the real bound — the underlying fetch has its
   * own timeout, so this sits above it deliberately. `loginFlow.ts:16-22` states the
   * machine's inversion (prove first, THEN open), and a prove screen that blocks
   * indefinitely on a Drive round-trip inverts it; but timing out is not evidence of
   * failure, so it withdraws the envelope-dependent offers and nothing else.
   */
  const STAGE_FOR_PROVE_TIMEOUT_MS = 20_000;

  /**
   * Dedupe of the in-flight stage fetch, TAGGED with the family it belongs to.
   *
   * A closure local like `pendingPassword` and `stagedPayloadFailure`, never
   * module-level: `useLoginFlow()` is a factory and `ProveView` mounts under a
   * `v-else-if`, so module lifetime would outlive the flow and leak across instances.
   *
   * The tag is a GUARD, not an optimisation. `loadFromFile()` mutates
   * `pendingEncryptedFile` globally and `startForFamily` is re-entrant from the family
   * picker, so an A-fetch resolving after a switch to B must never be awaited as B's.
   */
  let stageInFlight: { familyId: string; promise: Promise<StageOutcome> } | null = null;

  /**
   * What the family's envelope can be opened with, RIGHT NOW.
   *
   * ⚠️ DERIVED, NEVER CACHED. The store holds exactly one envelope — live when the pod
   * is open, staged when it is not — so there is nothing to invalidate and nothing that
   * can go stale behind a re-read. Caching this is what the predecessor did, and it
   * needed a memo, two invalidation rules and a telemetry event to detect its own
   * staleness; all three disappear here.
   *
   * ⚠️ FAMILY-CHECKED, and the check is a guard rather than an optimisation.
   * `loadFromFile()` mutates `pendingEncryptedFile` GLOBALLY, so an A-fetch that resolves
   * after a switch to B re-populates it AFTER `resetState()` has run. `stageInFlight`'s
   * tag guards which promise is AWAITED; only this guards which envelope is READ. Same
   * class `rosterCache.ts:83` guards ("a cross-household privacy leak on a shared
   * device").
   */
  function currentCapabilities(familyId: string): CapabilityState {
    const env = syncStore.envelope ?? syncStore.pendingEncryptedFile?.envelope;
    return env && env.familyId === familyId
      ? { known: true, capabilities: envelopeCapabilities(env) }
      : { known: false, reason: 'not-staged' };
  }

  /**
   * Start staging for `familyId` without awaiting, so the fetch overlaps with the user
   * reading the person picker. Idempotent per family.
   */
  function beginStage(familyId: string): void {
    const entry = {
      familyId,
      promise: stagePendingFile(podOpen()).catch(
        () => ({ ok: false, reason: 'error' }) as StageOutcome
      ),
    };
    stageInFlight = entry;
    void entry.promise.then((o) => {
      // A FAILED stage is never memoized: `prove-loading` is re-entered on a wrong
      // credential and on RECOVERY_RETRY after the user has just reconnected Drive, and
      // caching one transient failure would strip a legacy family's password offer for
      // the whole session — un-fixable by the reconnect panel that exists for it.
      //
      // Identity, not truthiness: a slow A-stage settling after B replaced the slot must
      // not clear B's entry, or the tag stops meaning anything.
      if (!o.ok && stageInFlight === entry) stageInFlight = null;
    });
  }

  // ── People-list resolution (roster → credential records → bootstrap) ──────────

  async function buildPeople(
    familyId: string
  ): Promise<{ people: PersonCard[]; source: PersonSource } | null> {
    // 1. Pod already open: the live roster, photos included.
    if (podOpen()) {
      const people: PersonCard[] = familyStore.sortedHumans.map((m) => ({
        id: m.id,
        name: m.name,
        color: m.color,
        gender: m.gender,
        ageGroup: m.ageGroup,
        hasCredential: !!m.passwordHash || !!m.pinHash,
        hasPassword: !!m.passwordHash,
        photoUrl: getMemberAvatarUrl(m) ?? undefined,
      }));
      return people.length > 0 ? { people, source: 'open-pod' } : null;
    }

    // 2. Device-local roster cache (the normal pre-decrypt path).
    try {
      const entry = await getRosterCache(familyId);
      if (entry && entry.members.length > 0) {
        return { people: entry.members, source: 'roster' };
      }
    } catch (e) {
      reportError({
        surface: 'login-flow',
        message: 'roster cache read failed — falling back to credential records',
        error: e,
        severity: 'warning',
        context: { action: 'roster_read_failed' },
      });
    }

    // 3. Credential records (roster evicted): whoever has a key here can still be shown.
    try {
      const keys = await resolveDeviceKeys(familyId);
      if (keys.length > 0) {
        emitRosterFallbackUsed();
        const people: PersonCard[] = keys.map((k) => ({
          id: k.memberId,
          name: k.memberName || k.label,
          color: '#2C3E50',
          hasCredential: true,
        }));
        return { people, source: 'credential-records' };
      }
    } catch {
      // resolveDeviceKeys degrades internally and reports; nothing further to add here.
    }

    // 4. Nothing — bootstrap (load the file, decrypt, identity inferred from password).
    return null;
  }

  /**
   * Trusted-device fast open: stage the file and decrypt with the cached family key,
   * silently. Restores main's pre-picker auto-decrypt — without it, a passwordless
   * (deferred-password) kid on a trusted device would face a password-only prove
   * screen after a plain sign-out. No-ops (false) when there is no cached key.
   */
  async function tryCachedKeyDecrypt(familyId: string): Promise<boolean> {
    const cachedKeyB64 = await settingsStore.getCachedFamilyKey(familyId);
    if (!cachedKeyB64) return false;
    try {
      const { importFamilyKey } = await import('@/services/crypto/familyKeyService');
      const { base64ToBuffer } = await import('@/utils/encoding');
      const fk = await importFamilyKey(new Uint8Array(base64ToBuffer(cachedKeyB64)));
      // A key this device holds: member removal governs it, not a tombstone (the prove that
      // follows runs the #77 roster gate).
      const result = await syncStore.decryptPendingFileWithKey(fk, { kind: 'device' });
      return result.success;
    } catch {
      return false;
    }
    // NOTE: a payload failure returns `false` here on purpose — this is the
    // SILENT trusted-device probe, and its callers fall through to a visible
    // path that classifies it properly. Surfacing it twice would double-report.
  }

  /** Silently stage + cached-key-decrypt when a trusted device holds the key. */
  async function tryTrustedAutoOpen(familyId: string): Promise<void> {
    if (podOpen() || !(await settingsStore.getCachedFamilyKey(familyId))) return;
    if (!syncStore.isConfigured || syncStore.needsPermission) return;
    try {
      if (!syncStore.hasPendingEncryptedFile) {
        const result = await syncStore.loadFromFile();
        if (!result.success && !result.needsPassword) return; // stay silent — prove handles it
      }
      if (syncStore.hasPendingEncryptedFile && (await tryCachedKeyDecrypt(familyId))) {
        await familyStore.loadMembers();
      }
    } catch (e) {
      // A fast path, not a gate — the flow works without it. But never silent (repo
      // no-silent-failures rule): a persistent failure here quietly demotes every
      // trusted-device login on this device to manual credentials.
      // A payload failure here is not "the fast path missed": the pod cannot be
      // opened at all, so it also gets the pod-load report.
      //
      // The existing event stays for EVERY failure, not just the non-payload
      // ones. `reportPayloadFailure` is deliberately silent for the
      // device-cannot-open class, so replacing this outright made the fleet-wide
      // rate of "trusted devices silently demoted to manual credentials" read
      // zero for exactly the class this work is about.
      if (e instanceof PayloadLoadError) {
        reportPayloadFailure(e, { source: 'trusted-auto-open', familyId });
      }
      logEvent({
        level: 'warn',
        surface: 'login-flow',
        message: 'trusted_auto_open_failed',
        context: {
          action: 'auto_open_failed',
          error_code:
            e instanceof PayloadLoadError ? e.step : e instanceof Error ? e.name : 'unknown',
        },
      });
    }
  }

  /**
   * Which kind of link opened THIS arrival, if any. Closure-local and never
   * module-level, for the reason `stageInFlight` documents above: a module-level value
   * outlives the arrival and a stale one would credit a later, unrelated manual login to
   * a link the user is not using.
   *
   * Cleared on `done` and on `idle` beside `recoveryOpenedBy`, and re-set (or nulled) on
   * every `startForFamily`. ⚠️ It differs from `recoveryOpenedBy` in being reset per
   * START — a link opener is per-arrival, a recovery opener survives the picker — which
   * is why the assignment below sits AFTER `dispatch({ type: 'START' })`.
   */
  let openedByLink: 'device' | 'magic' | null = null;

  /**
   * A message for the PERSON PICKER, distinct from `proveError` (which only reaches
   * `ProveView`/`OpenRecoveryPanel`, and which `onPickPerson` nulls on the first tap).
   * Used when a magic link names a member who is no longer in the roster: they fall
   * through to the picker, and this is what tells them why.
   */
  const pickerNotice = ref<string | null>(null);

  async function startForFamily(
    familyId: string,
    familyName: string,
    /**
     * `preselectMemberId` is a UI HINT WITH ZERO AUTHORIZATION WEIGHT. It is validated
     * against the built roster, it selects the same person a tap would, it is never
     * persisted, and it grants nothing — the full prove ladder still runs afterwards.
     * Threaded explicitly through the callers rather than parked in a store precisely
     * BECAUSE it is inert: shared state here would be a stale value pre-selecting a
     * member on some later, unrelated login.
     */
    opts2?: { preselectMemberId?: string; openedByLink?: 'device' | 'magic' }
  ): Promise<boolean> {
    try {
      // Same family-activation sequence the old handleFamilySelected ran — PLUS clearing
      // the previous family's resident members: without it, family A's roster would be
      // served as family B's picker and a tap-through could mint a cross-family session
      // (the A∪B corruption class sign-out explicitly guards against).
      //
      // Review F1: a pending encrypted file staged FOR THIS FAMILY (the /open "Open with
      // beanies.family" gesture) must survive the switch — syncStore.resetState() nulls
      // it, silently discarding the file the user explicitly opened. Skip the sync reset
      // in that case; the family-context switch and member clear still run.
      if (familyContextStore.activeFamilyId !== familyId) {
        const pendingIsThisFamily = syncStore.pendingEncryptedFile?.envelope?.familyId === familyId;
        await familyContextStore.switchFamily(familyId);
        familyStore.resetState();
        // Drop any in-flight stage for the family we are leaving, for the same reason
        // the resident members are cleared: family A's fetch must not decide family B's
        // offers. `currentCapabilities` family-checks the RESULT as well, because
        // clearing a variable cannot cancel a promise or unwind its store write.
        stageInFlight = null;
        if (!pendingIsThisFamily) {
          syncStore.resetState();
          await syncStore.initialize();
        }
      }
      // Trusted-device fast path: open silently with the cached key so passwordless
      // members get tap-through and the picker carries live data.
      await tryTrustedAutoOpen(familyId);
      const built = await buildPeople(familyId);
      if (!built) return false;
      proveError.value = null;
      pickerNotice.value = null;
      pendingPassword = null;
      dispatch({
        type: 'START',
        familyId,
        familyName,
        people: built.people,
        source: built.source,
      });
      // ⚠️ AFTER the dispatch, never before: `START` resets per-arrival state, so an
      // assignment above it would be wiped by the very dispatch it is meant to describe.
      openedByLink = opts2?.openedByLink ?? null;

      // A magic link already knows who it belongs to, so skip the picker — but through
      // the SAME `onPickPerson` a tap calls, so the prove ladder, the capability
      // resolution and every guard behave identically. If the member is not in the
      // roster (deleted on another device), fall through to the picker rather than
      // dead-ending, and say why.
      const preselect = opts2?.preselectMemberId
        ? built.people.find((person) => person.id === opts2.preselectMemberId)
        : undefined;
      if (opts2?.preselectMemberId && !preselect) {
        emitLinkRedeemed({ kind: openedByLink ?? 'magic', ok: false, errorCode: 'member-missing' });
        // ⚠️ NOT `proveError` — `PersonSelectView` never receives it (only `ProveView` and
        // `OpenRecoveryPanel` do) and `onPickPerson` nulls it on the first tap, so the
        // message was unreachable on every path. The person whose member was deleted on
        // another device landed on an unexplained picker, which is the silent dead-end
        // the plan's 1d.5 forbids. `pickerNotice` is rendered by the picker itself.
        pickerNotice.value = t('magicLink.memberMissing');
        // ⚠️ And CLEAR the link attribution. Left set, picking someone else and proving
        // emits `{ok:true}` for the same arrival that already emitted `{ok:false}` — the
        // denominator this change exists to create could exceed 100% in exactly the
        // failure mode most likely to recur.
        openedByLink = null;
      }

      // Start staging the envelope NOW, unawaited, so the fetch overlaps with the user
      // reading the picker. `prove-loading` awaits it before resolving the offer list, so
      // no race is possible — this only decides whether the wait is felt.
      if (!podOpen()) beginStage(familyId);
      if (preselect) void onPickPerson(preselect);
      return true;
    } catch (e) {
      // Review F12: an IndexedDB/initialize throw here used to escape into the caller's
      // view logic and strand the user on a textless spinner. Degrade to the bootstrap
      // path instead — it has its own error surfaces.
      reportError({
        surface: 'login-flow',
        message: 'startForFamily failed — degrading to the bootstrap surface',
        error: e,
        severity: 'warning',
        context: { action: 'start_failed' },
      });
      return false;
    }
  }

  // ── State-entry effects ───────────────────────────────────────────────────────

  /**
   * When the pod is OPEN, the live doc — not the roster snapshot — is the truth about a
   * person's credential state. A stale `hasCredential:false` card would otherwise render
   * a wrong prove pane over a member whose credentials changed underneath it, and the
   * reverse staleness would suppress tap-through. Returns null when the member no longer
   * exists in the open doc (removed on another device) — the picker must be rebuilt.
   */
  function liveProjectPerson(person: PersonCard): PersonCard | null {
    if (!podOpen()) return person;
    const live = familyStore.members.find((m) => m.id === person.id);
    if (!live || live.isPet) return null;
    return {
      id: live.id,
      name: live.name,
      color: live.color,
      gender: live.gender,
      ageGroup: live.ageGroup,
      hasCredential: !!live.passwordHash || !!live.pinHash,
      hasPassword: !!live.passwordHash,
      photoUrl: getMemberAvatarUrl(live) ?? undefined,
    };
  }

  async function runStateEffect(): Promise<void> {
    const s = state.value;
    if (s.kind === 'prove-loading') {
      const livePerson = liveProjectPerson(s.person);
      if (!livePerson) {
        // Member vanished from the open doc — rebuild the picker rather than proving
        // a ghost. (START re-enters person-select with fresh people.)
        const rebuilt = await buildPeople(s.familyId);
        if (rebuilt) {
          dispatch({
            type: 'START',
            familyId: s.familyId,
            familyName: s.familyName,
            people: rebuilt.people,
            source: rebuilt.source,
          });
        } else {
          dispatch({ type: 'EXIT' });
        }
        return;
      }
      const liveMember = podOpen()
        ? familyStore.members.find((m) => m.id === livePerson.id)
        : undefined;

      // Await the stage started at START, so the offer decision has the envelope rather
      // than a default. Bounded: `loginFlow.ts:16-22` states the machine's inversion —
      // prove first, THEN open — and a prove screen that blocks indefinitely on a Drive
      // round-trip inverts it. Only awaited when the tag matches this family.
      // `undefined` = the stage is STILL IN FLIGHT (we stopped waiting), which is not
      // the same fact as a failure and must not be reported as one. `raceTimeout`
      // resolves to undefined on timeout rather than throwing.
      let stage: StageOutcome | undefined = { ok: true };
      if (!podOpen()) {
        if (stageInFlight?.familyId !== s.familyId) beginStage(s.familyId);
        stage = await raceTimeout(stageInFlight!.promise, STAGE_FOR_PROVE_TIMEOUT_MS);
      }
      // One derivation for both temperatures: warm, `syncStore.envelope` is live; cold,
      // the stage just populated `pendingEncryptedFile`. A failed stage is reported as
      // `stage-failed` rather than `not-staged` so CloudWatch can tell "we tried and
      // failed" from "we never tried" — they look identical from the offer list alone.
      const derived = currentCapabilities(s.familyId);
      const envelope: CapabilityState =
        derived.known || stage?.ok !== false ? derived : { known: false, reason: 'stage-failed' };
      if (!envelope.known) emitEnvelopeCapabilitiesUnknown(envelope.reason);

      const methods = await resolveProveMethods({
        familyId: s.familyId,
        memberId: livePerson.id,
        podOpen: podOpen(),
        hasCredential: livePerson.hasCredential ?? null,
        // #79: only a child may tap through. A cold card without `ageGroup` yields
        // false → adult → fails closed, and the store guard uses the same predicate.
        isChild: isChildMember(livePerson),
        hasPin: liveMember !== undefined ? !!liveMember.pinHash : null,
        hasPassword:
          liveMember !== undefined ? !!liveMember.passwordHash : (livePerson.hasPassword ?? null),
        envelope,
        rosterSource: s.source,
      });
      // The machine drops stale events itself, but avoid dispatching for a superseded
      // person at all (two quick picks) — check we're still loading the same person.
      const cur = state.value;
      if (cur.kind === 'prove-loading' && cur.person.id === s.person.id) {
        // The event carries the LIVE re-projection so the prove screen renders truth.
        dispatch({ type: 'METHODS_RESOLVED', methods, person: livePerson });
        // A failed stage means the same thing here as it does when a credential is
        // submitted, so it must not route somewhere different. `ensureStaged()` already
        // dispatches OPEN_FAILED for every ok:false reason; failing EARLIER is not a
        // different fact. This is what preserves "no behaviour change for legacy
        // families": one with a dead Drive token reaches the reconnect panel a step
        // sooner, rather than a recovery terminal with its password silently withdrawn.
        // ONLY a definite failure routes to the reconnect panel. A slow-but-healthy
        // download (a large .beanpod on mobile data) resolves after we stopped waiting,
        // and reporting that as an open failure would push the user to an error screen
        // for something that is still working. The fetch keeps going; the offer list is
        // simply resolved without it, and every device-local method is unaffected.
        if (stage && !stage.ok) dispatch({ type: 'OPEN_FAILED', reason: stage.reason });
      }
      return;
    }
    if (s.kind === 'opening') {
      await runOpening(s.grant.memberId, s.grant.fkAvailable);
      return;
    }
    if (s.kind === 'done') {
      // ⚠️ THE LINK SUCCESS IS EMITTED HERE, and nowhere else.
      //
      // Not at `link-ready` — `useJoinFlow` explains why that is too early: it hands off
      // to the login machine, which still has to prove a PIN, so a success counted there
      // "would look healthy during exactly the failure it exists to surface". And not at
      // `PROVE_SUCCEEDED`, which is a milder version of the same mistake: the credential
      // proved but the pod can still fail to open, and it is dispatched from FIVE sites,
      // so it would be five copies of one emit. `done` is the honest terminal — the
      // person is in — and it is one branch.
      //
      // This is also what finally gives the DEVICE link a denominator, which it has
      // never had: mints were countable, successes were not.
      if (openedByLink) emitLinkRedeemed({ kind: openedByLink, ok: true });
      openedByLink = null;
      // Read before the clears below, which it depends on.
      const via = signedInVia();
      recoveryOpenedBy.value = null;
      provenBy = null;
      opts.onSignedIn(s.destination, via);
      return;
    }
    if (s.kind === 'open-recovery') {
      emitOpenFetchRecovery({ reason: s.reason });
      return;
    }
    if (s.kind === 'idle') {
      pendingPassword = null;
      lastAttempted.value = null;
      recoveryOpenedBy.value = null;
      provenBy = null;
      // Abandoned arrival: clear it, or the next manual login inherits the attribution.
      openedByLink = null;
      opts.onExit();
    }
  }

  // ── Prove handlers ────────────────────────────────────────────────────────────

  function currentProve(): Extract<LoginFlowState, { kind: 'prove' }> | null {
    return state.value.kind === 'prove' ? state.value : null;
  }

  /**
   * Ensure the envelope is at least STAGED (pending) or the pod open, so a decrypt or a
   * web PRF assert has something to work on. Dispatches OPEN_FAILED and returns false
   * on a transport problem — the caller just stops.
   */
  async function ensureStaged(): Promise<boolean> {
    // Reset on ENTRY. Only one of the three callers reads and clears it, so a
    // value left by an earlier biometric attempt mislabelled a later, unrelated
    // funnel outcome — a network outage reported as 'corrupted'.
    stagedPayloadFailure = null;

    const outcome = await stagePendingFile(podOpen());
    if (outcome.ok) return true;

    // A payload failure is not a staging problem. Filed as `stage_failed`/`warning`
    // it is invisible to every `pod-load-*` filter, and the user gets a generic open
    // failure with none of the honest copy — on the step that runs BEFORE the prove
    // screen.
    if (outcome.payload) {
      stagedPayloadFailure = payloadErrorKind(outcome.payload);
      // INLINE, not the fatal overlay. All three callers run with a screen the
      // user is looking at — `onBiometric` and `onPinSubmit` after they have
      // acted, `runOpening` mid-open — so a `fixed inset-0 z-[300]` panel
      // would land on top of it. And `OPEN_FAILED` must still dispatch or
      // `runOpening` returns with the machine stuck in 'opening', which
      // renders LoginPage's bare spinner with nothing left to dispatch.
      //
      // The retry loop that motivated the overlay is closed at the source
      // instead: `syncService` latches the unreadable remote, so a
      // `RECOVERY_RETRY` short-circuits rather than re-downloading.
      proveError.value = t(payloadErrorMessageKey(outcome.payload));
      reportPayloadFailure(outcome.payload, {
        source: 'boot',
        fileId: syncStore.driveFileId ?? null,
        familyId: familyContextStore.activeFamilyId,
      });
      dispatch({ type: 'OPEN_FAILED', reason: 'error' });
      return false;
    }

    // 'error' is the only reason that is genuinely unexpected; the other three are
    // ordinary transport states the machine renders a panel for.
    // Only a genuine THROW is reported, and it is reported with its own message and
    // stack. Reporting a classified `reason: 'error'` too would have made this surface
    // noisier and less informative at the same time.
    if (outcome.cause !== undefined) {
      reportError({
        surface: 'login-flow',
        message: 'staging the pod file for prove failed',
        error: outcome.cause,
        severity: 'warning',
        context: { action: 'stage_failed' },
      });
    }
    dispatch({ type: 'OPEN_FAILED', reason: outcome.reason });
    return false;
  }

  function onPickPerson(person: PersonCard): void {
    proveError.value = null;
    clearLastAttempted();
    dispatch({ type: 'PICK_PERSON', person });
  }

  /**
   * True when the prove screen the effect started from is still the one on screen.
   * ProveView disables its escape hatches while busy, so a mismatch here is a defect
   * (or a rogue re-entry) — refuse to dispatch a sign-in for a person the user is no
   * longer looking at, and say so loudly.
   */
  function stillProving(personId: string): boolean {
    const cur = state.value;
    const ok = cur.kind === 'prove' && cur.person.id === personId;
    if (!ok) {
      reportError({
        surface: 'login-flow',
        message: 'prove effect completed for a superseded person — result discarded',
        severity: 'warning',
        context: { action: 'stale_prove_result' },
      });
    }
    return ok;
  }

  async function onBiometric(): Promise<void> {
    clearLastAttempted();
    const s = currentProve();
    if (!s || isBusy.value) return;
    proveError.value = null;
    isBusy.value = true;
    try {
      // The pending file must be staged so the native unlock's key has bytes to open.
      if (!(await ensureStaged())) return;
      const result = await biometricSignIn(s.familyId, s.person.id);
      emitProveOutcome({
        method: 'biometric',
        ok: result.ok,
        errorCode: result.ok ? undefined : result.message === null ? 'cancelled' : 'error',
        fallbackDepth: s.fallbackDepth,
      });
      if (result.ok) {
        if (!stillProving(s.person.id)) return;
        // The tail decrypted (if pending) and completed the session — opening verifies.
        dispatch({
          type: 'PROVE_SUCCEEDED',
          grant: { memberId: s.person.id, fkAvailable: true },
        });
        return;
      }
      // null message = user cancelled — deliberate silence, stay on the prove screen.
      proveError.value = result.message;
    } finally {
      isBusy.value = false;
    }
  }

  async function onTapThrough(): Promise<void> {
    const s = currentProve();
    if (!s || isBusy.value) return;
    proveError.value = null;
    isBusy.value = true;
    try {
      const result = await authStore.signInPasswordless(s.person.id);
      emitProveOutcome({
        method: 'tap-through',
        ok: result.success,
        errorCode: result.success ? undefined : 'rejected',
        fallbackDepth: s.fallbackDepth,
      });
      if (result.success) {
        if (!stillProving(s.person.id)) return;
        dispatch({
          type: 'PROVE_SUCCEEDED',
          grant: { memberId: s.person.id, fkAvailable: false },
        });
        return;
      }
      proveError.value = result.error ?? t('auth.signInFailed');
    } finally {
      isBusy.value = false;
    }
  }

  /**
   * PIN prove. Two shapes, one screen:
   *  - device wrap present: the PIN unlocks the CLOSED pod (unwrap FK → stage → decrypt)
   *    or, on an open pod, signs the member in after a doc-hash verify (catching the
   *    changed-on-another-device case, which re-prompts rather than burning attempts —
   *    the wrap's old-PIN window is bounded exactly like healStaleWrappedKey's).
   *  - doc-side PIN only (open pod): verify against the doc hash, sign in, and silently
   *    enrol this device's wrap so the NEXT login can use the PIN cold.
   */
  async function onPinSubmit(pin: string): Promise<void> {
    clearLastAttempted();
    const s = currentProve();
    if (!s || isBusy.value) return;
    const pinMethod = s.methods.find((m) => m.kind === 'pin');
    if (!pinMethod) return;
    proveError.value = null;
    isBusy.value = true;
    try {
      const emitOutcome = (ok: boolean, errorCode?: string) =>
        emitProveOutcome({ method: 'pin', ok, errorCode, fallbackDepth: s.fallbackDepth });

      // ── Doc-side verify path (pod open) — covers both shapes when the pod is open. ──
      // (No removal gate here: nothing has PROVEN the PIN yet, and a removed member is not
      // on the live roster this path picks from — `signInWithPin` simply fails. Their
      // device credentials are retired by the removed-members watcher.)
      if (podOpen()) {
        const result = await authStore.signInWithPin(s.person.id, pin);
        if (!result.success) {
          // Device-wrap holders whose entered PIN fails the doc hash may be typing the
          // OLD pin of a changed-elsewhere PIN — surface that case's copy explicitly.
          const live = familyStore.members.find((m) => m.id === s.person.id);
          const record =
            pinMethod.hasDeviceWrap && live
              ? await import('@/services/auth/deviceUnlock').then((m) =>
                  m.getPinUnlockRecord(s.familyId, s.person.id)
                )
              : undefined;
          if (
            record &&
            live &&
            (await import('@/services/auth/deviceUnlock').then((m) =>
              m.pinWrapIsStale(record, live)
            ))
          ) {
            proveError.value = t('pin.changedElsewhere');
          } else {
            proveError.value = result.error ?? t('pin.incorrect');
          }
          emitOutcome(false, 'wrong-pin');
          return;
        }
        // Success: heal the device side — (re-)wrap under the verified current PIN so
        // cold unlocks work and any stale-version wrap is replaced.
        const live = familyStore.members.find((m) => m.id === s.person.id);
        if (live && syncStore.familyKey) {
          await enrollPinUnlock({
            familyId: s.familyId,
            member: {
              id: live.id,
              name: live.name,
              pinVersion: live.pinVersion ?? 1,
              pinHash: live.pinHash,
            },
            pin,
            familyKey: syncStore.familyKey,
            keyId: syncStore.envelope?.keyId ?? '',
          });
        }
        emitOutcome(true);
        if (!stillProving(s.person.id)) return;
        dispatch({ type: 'PROVE_SUCCEEDED', grant: { memberId: s.person.id, fkAvailable: true } });
        return;
      }

      // ── Cold path: the device wrap IS the unlock. ──
      if (!pinMethod.hasDeviceWrap) return; // unreachable (probe never offers doc-only cold)

      // Stage FIRST (review F10): the #117 fail-closed keyId check needs the envelope's
      // CURRENT keyId, which only exists once the file is staged — sampling it before
      // staging left the rotation guard dead on the primary cold path.
      if (!(await ensureStaged())) {
        // `stagedPayloadFailure` is set by `ensureStaged`'s payload branch. A
        // bare 'transport' collided with genuine network failures, so a
        // fleet-wide rise in devices that cannot open their pod would read as a
        // transport regression — in the funnel this work exists to be visible
        // in. (The sibling branch 50 lines down already emits distinct codes
        // for the same failure on the same screen.)
        const staged = stagedPayloadFailure;
        stagedPayloadFailure = null;
        emitOutcome(false, staged ?? 'transport');
        return; // OPEN_FAILED dispatched; grant-less recovery retries back into prove
      }
      const unlock = await unlockWithPin({
        familyId: s.familyId,
        memberId: s.person.id,
        pin,
        expectedKeyId: syncStore.pendingEncryptedFile?.envelope?.keyId,
      });
      if (!unlock.ok) {
        if (unlock.reason === 'destroyed') {
          proveError.value = t('pin.lockedOut');
          emitOutcome(false, 'destroyed');
          // The PIN method is gone from this device — re-resolve so the screen is honest.
          dispatch({ type: 'BACK' });
          dispatch({ type: 'PICK_PERSON', person: s.person });
          return;
        }
        if (unlock.reason === 'wrong-pin') {
          proveError.value = fillTemplate(t('pin.attemptsLeft'), {
            count: String(unlock.attemptsLeft ?? MAX_PIN_ATTEMPTS - 1),
          });
          emitOutcome(false, 'wrong-pin');
          return;
        }
        if (unlock.reason === 'no-record') {
          // keyId-invalidated (rotation) or vanished between render and tap — the PIN
          // method no longer exists here; re-resolve so the screen is honest.
          proveError.value = t('pin.lockedOut');
          emitOutcome(false, 'no-record');
          dispatch({ type: 'BACK' });
          dispatch({ type: 'PICK_PERSON', person: s.person });
          return;
        }
        proveError.value = t('auth.signInFailed');
        emitOutcome(false, unlock.reason);
        return;
      }

      if (syncStore.hasPendingEncryptedFile) {
        // The PIN's wrap is held by this device, not the envelope: member removal governs it
        // (`gateProvenMember` below), and an unclaim has already invalidated it.
        const dec = await syncStore.decryptPendingFileWithKey(unlock.familyKey, { kind: 'device' });
        if (dec.payloadError) {
          // NOT a credential failure: the PIN unwrapped the key correctly and
          // the pod would not open. `auth.signInFailed` reads as a wrong PIN,
          // so the user retypes a correct PIN forever.
          proveError.value = t(dec.payloadError.inlineMessageKey);
          // Distinct outcome code — `decrypt-failed` is byte-identical to the
          // genuine credential failure below, so the two would be
          // indistinguishable in the funnel.
          emitOutcome(
            false,
            dec.payloadError instanceof PayloadLoadError
              ? payloadErrorKind(dec.payloadError)
              : 'corrupt'
          );
          // Report through the SHARED emitter. A hand-rolled copy here was
          // already divergent (no `file_id_tail`) and shared the (surface,
          // message) dedup bucket with the real one, so on the default sign-in
          // route the only report reaching CloudWatch could be the poorer of
          // the two. `reportPayloadFailure` also knows to stay quiet for
          // too-large, which `docClient.surface()` already emitted.
          // Payload-only reporter; a lineage or merge block is reported once
          // by its own latch and must not be filed as a corrupt pod.
          if (dec.payloadError instanceof PayloadLoadError)
            reportPayloadFailure(dec.payloadError, {
              source: 'pin-unlock',
              fileId: syncStore.driveFileId ?? null,
              familyId: familyContextStore.activeFamilyId,
            });
          return;
        }
        if (!dec.success) {
          // Review F4: do NOT destroy the wrap here. decryptPendingFileWithKey folds
          // every transient throw in its adoption pipeline (worker RPC, cache writes,
          // registry ops) into success:false — deleting the wrap on that evidence
          // silently removed a VALID credential. Rotation is already handled fail-closed
          // by the keyId check above; anything here is retryable.
          proveError.value = t('auth.signInFailed');
          emitOutcome(false, 'decrypt-failed');
          reportError({
            surface: 'login-flow',
            message: 'PIN unlock decrypt failed after a successful unwrap (wrap retained)',
            severity: 'warning',
            context: { action: 'pin_decrypt_failed' },
          });
          return;
        }
        await familyStore.loadMembers();
      }
      // #77: the pod records this member as REMOVED. The device wrap just proved the PIN;
      // no session, nobody left selected (the no-session load above may have picked the
      // owner), and this device's credentials for them go.
      if ((await authStore.gateProvenMember(s.familyId, s.person.id, 'pin')) === 'removed') {
        proveError.value = t('auth.memberRemoved');
        emitOutcome(false, 'member-removed');
        dispatch({ type: 'BACK' });
        return;
      }
      // Doc open now — verify the doc hash, distinguishing the two stale states
      // (review F9): no doc-side pinHash at all means the WRAP is stale (the hash never
      // reached the file) — remove it and say so; a present-but-different hash is the
      // changed-on-another-device window.
      const live = familyStore.members.find((m) => m.id === s.person.id);
      if (live && !live.pinHash) {
        await removePinUnlock(s.familyId, s.person.id);
        proveError.value = t('pin.notSet');
        emitOutcome(false, 'stale-wrap');
        dispatch({ type: 'BACK' });
        dispatch({ type: 'PICK_PERSON', person: s.person });
        return;
      }
      const result = await authStore.signInWithPin(s.person.id, pin);
      if (!result.success) {
        // Old-PIN window: the wrap opened but the doc says the PIN changed. Honest
        // re-prompt; the wrap stays (bounded trust window) until the new PIN re-wraps.
        proveError.value = t('pin.changedElsewhere');
        emitOutcome(false, 'stale-pin');
        return;
      }
      emitOutcome(true);
      if (!stillProving(s.person.id)) return;
      dispatch({ type: 'PROVE_SUCCEEDED', grant: { memberId: s.person.id, fkAvailable: true } });
    } finally {
      isBusy.value = false;
    }
  }

  /**
   * Recovery PIN reset: THE RECOVERY KIT ONLY.
   *
   * ⚠️ This is an authorization gate, not a convenience check, and it deliberately tests
   * `=== 'kit'` rather than truthiness. Resetting a member's PIN does not merely open the
   * family's data — whoever holds the passphrase can already decrypt all of it — it hands
   * over that member's IDENTITY. So a secret that can reset any PIN is a full
   * member-impersonation credential, and the two family-level secrets are not equally
   * protected: the kit is a printed artefact kept offline, while a passphrase is
   * memorised, typed on devices and plausibly spoken aloud in the house. Allowing the
   * passphrase here let anyone who overheard it reset a parent's PIN and become them.
   *
   * Nobody is stranded: `RecoveryKitLink` is unconditionally on the prove screen
   * (`ProveView.vue:457`, the never-blank guarantee), so a member who arrived by
   * passphrase and has genuinely forgotten their PIN reaches the kit from there.
   */
  async function onResetPin(pin: string): Promise<void> {
    const s = currentProve();
    if (!s || isBusy.value || recoveryOpenedBy.value !== 'kit') return;
    proveError.value = null;
    isBusy.value = true;
    try {
      const result = await authStore.resetMemberPinViaRecovery(s.person.id, pin);
      emitProveOutcome({
        method: 'recovery-reset',
        ok: result.success,
        errorCode: result.success ? undefined : 'rejected',
        fallbackDepth: s.fallbackDepth,
      });
      if (result.success) {
        if (!stillProving(s.person.id)) return;
        dispatch({ type: 'PROVE_SUCCEEDED', grant: { memberId: s.person.id, fkAvailable: false } });
        return;
      }
      proveError.value = result.error ?? t('auth.signInFailed');
    } finally {
      isBusy.value = false;
    }
  }

  function onPasswordSubmit(password: string, kind: 'password' | 'passphrase' = 'password'): void {
    const s = currentProve();
    if (!s || isBusy.value) return;
    proveError.value = null;
    pendingPassword = password;
    lastAttempted.value = kind;
    pendingProveDepth = s.fallbackDepth;
    dispatch({ type: 'PASSWORD_SUBMITTED', memberId: s.person.id });
  }

  /**
   * Forget which secret was last typed. Called by every NON-password prove entry point:
   * `onPinSubmit`'s destroyed / no-record / stale-wrap arms re-enter `prove-loading` with
   * `proveError` still set, and a stale `'passphrase'` would bring the passphrase field
   * back with a PIN error above it.
   */
  function clearLastAttempted(): void {
    lastAttempted.value = null;
  }

  function onFellBack(): void {
    dispatch({ type: 'PROVE_FELL_BACK' });
  }

  // ── Opening effect ────────────────────────────────────────────────────────────

  /**
   * Same contract as LoadPodView's `ensureDurableHome`: verify the loaded family has a
   * durable writable save target; report, never block (the store action pages loudly on
   * a hard no-target case and `PodAccessBanner` renders it app-level).
   */
  async function verifyDurableHome(): Promise<void> {
    try {
      await syncStore.verifyPodAccess();
    } catch (e) {
      reportError({
        surface: 'pod-access',
        severity: 'error',
        message: 'pod access verification threw at the login-flow open boundary',
        error: e,
        context: { action: 'VERIFY_UNAVAILABLE' },
      });
    }
  }

  async function runOpening(memberId: string, fkAvailable: boolean): Promise<void> {
    isBusy.value = true;
    try {
      // Password path: fetch → decrypt → verify identity against the doc. The password
      // is RETAINED across transport failures (a reconnect retry re-runs this branch);
      // it is cleared on success and on a wrong password.
      if (!fkAvailable && pendingPassword !== null) {
        const password = pendingPassword;
        if (!podOpen()) {
          if (!(await ensureStaged())) return; // dispatched OPEN_FAILED already (password kept)
          // A typed secret can only work if the envelope carries a wrap it could match:
          // a member password wrap, or the recovery passphrase. With neither, route to
          // recovery with honest copy instead of spending the attempt on a crypto throw.
          //
          // ⚠️ Keyed on the CAPABILITIES, not on `envelopeNeedsRecovery`, which is FALSE
          // for an envelope carrying no wraps at all — the one file this most needs to
          // catch. Third of the three call sites `fileSync.ts` names.
          {
            const pendingEnv = syncStore.pendingEncryptedFile?.envelope;
            const c = pendingEnv ? envelopeCapabilities(pendingEnv) : null;
            if (c && !c.password && !c.passphrase) {
              pendingPassword = null;
              proveError.value = t('loginFlow.recoveryOnlyBody');
              emitProveOutcome({
                method: lastAttempted.value ?? 'password',
                ok: false,
                errorCode: 'needs-recovery',
                fallbackDepth: pendingProveDepth,
              });
              dispatch({ type: 'OPEN_FAILED', reason: 'wrong-password' });
              return;
            }
          }
          if (syncStore.hasPendingEncryptedFile) {
            const dec = await syncStore.decryptPendingFile(password);
            if (dec.success && dec.viaRecoveryPassphrase) {
              // Review F3: the typed secret was the FAMILY RECOVERY PASSPHRASE, not this
              // member's password — the pod is open, but possession of the passphrase
              // identifies NO ONE. Never sign the picked member in on it; return to the
              // prove screen (methods re-resolved against the now-open doc: tap-through
              // for credential-less members, PIN/password for the rest) with copy that
              // says the phrase was accepted rather than "wrong password".
              pendingPassword = null;
              await familyStore.loadMembers();
              recoveryOpenedBy.value = 'passphrase';
              proveError.value = t('recovery.passphraseAcceptedProve');
              emitProveOutcome({
                method: lastAttempted.value ?? 'password',
                ok: false,
                errorCode: 'recovery-passphrase',
                fallbackDepth: pendingProveDepth,
              });
              dispatch({ type: 'OPEN_FAILED', reason: 'wrong-password' });
              // ADR-041: arm the legacy-phrase nudge and lazily re-wrap a legacy-cost
              // passphrase wrap. Best-effort, never throws, and DETACHED after the
              // prove screen is dispatched: with the gate open the re-wrap is a 600k
              // derivation plus a bounded save (same as LoadPodView). A member-password
              // sign-in that follows runs its own best-effort upgrade; both commits
              // build on the authoritative envelope, so the later one carries the
              // earlier wrap and the worst case is one extra bounded save.
              void authStore.afterPassphraseUnlock(password);
              return;
            }
            if (!dec.success) {
              if (dec.payloadError) {
                // NOT a credential failure: the payload could not be loaded however
                // right the password is. Re-asking loops forever — route to transport
                // recovery, which carries the load-a-file escape.
                //
                // Two very different causes, and telling a user their file is damaged
                // when it is merely too big for THIS device is the lie this change
                // exists to remove.
                // Payload-specific: only that family can be "too large for THIS
                // device". Any other blocker is not, and must not claim to be.
                //
                // ONE discriminator for the funnel, the same one the copy reads.
                // Three hand-rolled ladders on this surface disagreed about what
                // to call a needs-update failure; `errorCode` is an untyped
                // string, so nothing caught the drift.
                const payloadKind =
                  dec.payloadError instanceof PayloadLoadError
                    ? payloadErrorKind(dec.payloadError)
                    : 'corrupt';
                // The INLINE key, not the overlay's: `proveError` renders in a
                // compact slot with no diagnostic blob and no Clear-data button,
                // so the overlay copy would point at UI that is not on screen.
                proveError.value = t(dec.payloadError.inlineMessageKey);
                // The password branch emitted nothing at all, and
                // `docClient.surface()` reports only the too-large half — so a
                // corrupt pod on this route reached CloudWatch with zero events.
                // Payload-only reporter; a lineage/merge block is already
                // reported once by its own latch and must not be filed as a
                // corrupt pod.
                if (dec.payloadError instanceof PayloadLoadError)
                  reportPayloadFailure(dec.payloadError, {
                    source: 'password-unlock',
                    fileId: syncStore.driveFileId ?? null,
                    familyId: familyContextStore.activeFamilyId,
                  });
                emitProveOutcome({
                  method: lastAttempted.value ?? 'password',
                  ok: false,
                  errorCode: payloadKind,
                  fallbackDepth: pendingProveDepth,
                });
                dispatch({ type: 'OPEN_FAILED', reason: 'error' });
                return;
              }
              pendingPassword = null;
              // The typed key, never `dec.error` — that is a developer-facing string and
              // rendering it put raw crypto internals on the login gate in English.
              proveError.value = t(dec.errorKey ?? 'password.decryptionError');
              emitProveOutcome({
                method: lastAttempted.value ?? 'password',
                ok: false,
                errorCode: 'wrong-password',
                fallbackDepth: pendingProveDepth,
              });
              dispatch({ type: 'OPEN_FAILED', reason: 'wrong-password' });
              return;
            }
            await familyStore.loadMembers();
          }
        }
        const result = await authStore.signIn(memberId, password);
        emitProveOutcome({
          method: lastAttempted.value ?? 'password',
          ok: result.success,
          errorCode: result.success ? undefined : 'wrong-password',
          fallbackDepth: pendingProveDepth,
        });
        if (!result.success) {
          pendingPassword = null;
          proveError.value = result.error ?? t('auth.signInFailed');
          dispatch({ type: 'OPEN_FAILED', reason: 'wrong-password' });
          return;
        }
        pendingPassword = null;
        await verifyDurableHome();
        dispatch({ type: 'OPEN_SUCCEEDED' });
        return;
      }

      // Biometric / tap-through path: the prove tail already opened the pod (or it was
      // open all along). If it somehow is not, that is a defect — recover honestly.
      if (!podOpen()) {
        reportError({
          surface: 'login-flow',
          message: 'opening reached with a proven grant but no open pod',
          severity: 'warning',
          context: { action: 'open_without_pod' },
        });
        dispatch({ type: 'OPEN_FAILED', reason: 'error' });
        return;
      }
      await verifyDurableHome();
      dispatch({ type: 'OPEN_SUCCEEDED' });
    } finally {
      isBusy.value = false;
    }
  }

  function onRecoveryRetry(): void {
    proveError.value = null;
    dispatch({ type: 'RECOVERY_RETRY' });
  }

  /** Drive token gone: run the shared Google reconnect, then retry the open. */
  async function onRecoveryReconnect(): Promise<void> {
    if (state.value.kind !== 'open-recovery' || isBusy.value) return;
    isBusy.value = true;
    try {
      const outcome = await googleReconnect(syncStore.providerAccountEmail ?? undefined);
      // ⚠️ BOTH TESTS BELOW USED TO BE WRONG, and they failed in opposite
      // directions.
      //
      // `shouldUseRedirectAuth()` was a SECOND copy of the redirect question,
      // sampled independently of the answer: on a redirect surface the silent
      // path can recover without navigating anywhere, and this then returned
      // early and left the user on the recovery screen holding a live token.
      //
      // `if (!ok)` was dead code once the return widened to a string union —
      // every arm is truthy — so a FAILED reconnect fell through, CLEARED the
      // error area and immediately re-ran the open against a token
      // `invalidateAccessToken()` had just nulled. A silent retry loop at the
      // login gate, with no message.
      //
      // WEB ONLY: the page is on its way to Google and nothing has been acquired; the reload
      // re-enters this flow with a fresh token. ⚠️ THIS COMMENT USED TO CLAIM THAT UNCONDITIONALLY
      // and it was false on native, where nothing unloads and no boot path re-runs. It is moot
      // now: `reconnect` AWAITS the trip on native and resolves `reconnected`/`failed`, so this
      // arm is web-only and the branches below run in place, in one tap.
      if (outcome === 'redirecting') return;
      if (!reconnectSucceeded(outcome)) {
        proveError.value = reconnectError.value || t('googleDrive.reconnectFailed');
        return;
      }
      proveError.value = null;
      dispatch({ type: 'RECOVERY_RETRY' });
    } finally {
      isBusy.value = false;
    }
  }

  /** Local file-handle permission revoked: re-request, then retry. */
  async function onRecoveryGrantPermission(): Promise<void> {
    if (state.value.kind !== 'open-recovery' || isBusy.value) return;
    isBusy.value = true;
    try {
      const result = await syncStore.requestPermission();
      if (result.payloadError) {
        // Permission was GRANTED — saying "check you picked the right .beanpod
        // file" would be a lie, and `RECOVERY_RETRY` would re-run the identical
        // failing cycle. Nothing is open here, so the honest overlay is right
        // and its Reload can actually reclaim the wasm heap.
        surfacePayloadFatal(result.payloadError, {
          fileId: syncStore.driveFileId ?? null,
          familyId: familyContextStore.activeFamilyId,
          source: 'reload',
        });
        return;
      }
      if (!result.granted) {
        proveError.value = t('auth.fileLoadFailed');
        return;
      }
      proveError.value = null;
      dispatch({ type: 'RECOVERY_RETRY' });
    } catch (e) {
      reportError({
        surface: 'login-flow',
        message: 'permission re-grant threw during open recovery',
        error: e,
        severity: 'warning',
        context: { action: 'grant_failed' },
      });
      proveError.value = t('auth.fileLoadFailed');
    } finally {
      isBusy.value = false;
    }
  }

  return {
    state,
    proveError,
    isBusy,
    recoveryOpenedBy,
    pickerNotice,
    startForFamily,
    tryCachedKeyDecrypt,
    dispatch,
    lastAttempted,
    onPickPerson,
    onBiometric,
    onTapThrough,
    onPasswordSubmit,
    onPinSubmit,
    onResetPin,
    onFellBack,
    onRecoveryRetry,
    onRecoveryReconnect,
    onRecoveryGrantPermission,
  };
}
