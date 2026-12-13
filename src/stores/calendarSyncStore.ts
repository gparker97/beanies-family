// Calendar sync orchestrator (#32 Layer 5).
//
// MVO Orchestrator: coordinates the CRDT (connections + links) → CalendarClient
// (Google REST) → reconcile. Depends only on the CalendarClient + TokenProvider
// seam, never on Google specifics directly. Family-wide: ALL activities push to
// ALL connected calendars. Convergent + bounded + safe under the shared token.
//
// Reliability invariants (see #32 plan, Layer 5):
//  - navigator.locks single-writer per connection (best-effort; falls through
//    when unavailable). Reconcile is a pure function of (activities, remote state),
//    so re-running converges; idempotent insert(409→patch)/patch(404→insert)/delete.
//  - Bounded concurrency over (activity × connection) work-items.
//  - Cross-device freshness-claim: skip a periodic full scan a peer just did. The
//    claim is refreshed only by a reconcile that wrote something.
//  - A reconcile whose outcome matches what is stored writes nothing to the doc.
//  - Forward window + link GC: an out-of-window / inactive activity's event + link
//    are deleted, so links never grow unbounded.
//  - SHARED-TOKEN invalid_grant: NEVER delete the shared refreshToken. Park
//    `needs_reconnect` only after K device-local consecutive auth failures; any
//    successful mint self-heals to `ok` and resets the device-local counter.

import { defineStore } from 'pinia';
import { computed, watch } from 'vue';
import { docVersion, isDocLoaded } from '@/services/automerge/docService';
import { storesAuthoritative } from '@/services/automerge/loadMaintenance';
import { list as projectionList } from '@/services/automerge/projection';
import { toISODateString, localToday, addDaysYmd } from '@/utils/date';
import { getDeviceId } from '@/utils/deviceId';
import { reportError } from '@/utils/errorReporter';
import { isTokenExpiredError } from '@/utils/podAccess';
import { isFlagEnabled } from '@/config/flags';
import { useToday } from '@/composables/useToday';
import { useActivityStore } from '@/stores/activityStore';
import {
  usePollWhileVisible,
  type PollWhileVisibleHandle,
} from '@/composables/usePollWhileVisible';
import { getAllActivities } from '@/services/automerge/repositories/activityRepository';
import {
  getCalendarConnectionById,
  createCalendarConnection,
  updateCalendarConnection,
  removeCalendarConnection,
  getAllCalendarEventLinks,
  getCalendarEventLink,
  createCalendarEventLink,
  updateCalendarEventLink,
  removeCalendarEventLinkById,
  removeOrphanedCalendarEventLink,
  getCalendarEventLinksForConnection,
} from '@/services/automerge/repositories/calendarRepository';
import type {
  CalendarConnectResult,
  CalendarConnectSuccess,
  CalendarConnectFailure,
  CalendarConnectRedirecting,
} from '@/services/calendar/providers/types';
import {
  authFor,
  clientFor,
  completeAnyRedirect,
  destinationCalendarOf,
  isSupportedCalendarProvider,
  providerFor,
  setCalendarClientForTesting,
  supportedCalendarRecords,
} from '@/services/calendar/providers/registry';
import {
  CalendarApiError,
  type CalendarClient,
  type CalendarErrorKind,
  type CalendarSummary,
  type ImportEventsRead,
  type SourceEvent,
} from '@/services/calendar/CalendarClient';
import { runPooled } from '@/utils/calendar/runPooled';
import {
  activityToEventBody,
  masterOccurrenceBody,
  toOccurrenceBody,
  type ActivityMapContext,
  type PushHashContext,
} from '@/utils/calendar/activityEventBody';
import {
  planReconcile,
  RECONCILE_FUTURE_DAYS,
  RECONCILE_PAST_DAYS,
  type ReconcilePlan,
  type ReconcileUpsert,
  type ReconcileExceptionUpsert,
} from '@/utils/calendar/reconcilePlan';
import {
  beaniesMayDelete,
  remoteEventIdField,
  remoteEventIdOf,
} from '@/utils/calendar/linkOwnership';
import { beaniesEventIds } from '@/utils/calendar/beaniesEventIds';
import {
  buildStrayContext,
  classifyFooterEvent,
  planStraySweep,
  sweepDetail,
  type StrayContext,
} from '@/utils/calendar/strayEvents';
import { showToast } from '@/composables/useToast';
import { useTranslationStore } from '@/stores/translationStore';
import { fillTemplate } from '@/utils/fillTemplate';
import { makePushHashContext } from '@/utils/calendar/pushHashContext';
import { sameOffsetNow, knownDeviceTimeZone, type HomeTimeZoneSource } from '@/utils/timeZone';
// Records who connected an integration, so a dead grant prompts the person who can
// repair it. Not a new coupling in substance: `makePushHashContext` above already
// reaches `useFamilyStore()` (through `makeMemberNameResolver` → `useMemberInfo`)
// inside these same actions.
import { useFamilyStore } from '@/stores/familyStore';
import { logEvent } from '@/services/telemetry';
import { createChangeGate, type ChangeGate } from '@/services/telemetry/emitPolicy';
import { ReadOnlyError, skipWhileReadOnly } from '@/services/automerge/worker/writeGate';
import { refuseIfReadOnly } from '@/services/automerge/worker/readOnlyRefusal';
import type {
  CalendarConnection,
  CalendarEventLink,
  CalendarProvider,
  FamilyActivity,
} from '@/types/models';
import { shareableOrigin } from '@/utils/shareableOrigin';
import { pendingCredential } from '@/services/calendar/pendingCredential';
import type { CalendarRevokeTrigger, OwnEventIds } from '@/services/calendar/providers/types';
import { MAX_INFLIGHT } from '@/utils/calendar/limits';
import { isPositivelyDifferentAccount } from '@/utils/calendar/grantGuard';
import {
  calendarInUse,
  isSameDestination,
  type CalendarUses,
} from '@/utils/calendar/connectEligibility';
import { readCalendarUses } from '@/services/calendar/calendarUses';
import { abandonPendingConsent, holdConsent } from '@/services/calendar/pendingConsent';
import {
  calendarReturnPath,
  parseCalendarResumeIntent,
  type CalendarResumeIntent,
} from '@/utils/calendar/resumeIntent';

const FLAG = 'googleCalendarSync';

/**
 * Result of starting a FRESH sync connect (view-only calendars plan 2026-11-17, A2).
 * A consent no longer writes a record: on success the credential waits in the
 * in-memory `pendingCredential` slot (`pending`) until the member picks a calendar
 * in the add step and confirms it.
 */
export type BeginConnectResult =
  { status: 'pending' } | CalendarConnectRedirecting | CalendarConnectFailure;

/** Result of confirming the chosen calendar for the pending credential. */
export type ConfirmConnectResult =
  | { status: 'connected' }
  | { status: 'failed'; reason: 'no-pending' | 'already-connected' | 'write-failed' };

/** What a redirect resume produced: a fresh connect's pending credential, or a reconnect's result. */
export type ResumeConnectResult = BeginConnectResult | CalendarConnectResult;

/** Where `finalizeConnected` writes: an existing connection (reconnect), or a new one on a chosen calendar. */
type FinalizeTarget =
  { connectionId: string } | { destinationCalendarId: string; destinationCalendarName?: string };

/**
 * The one-row list shown when the account's calendars cannot be listed. Its empty
 * summary makes the view render the localized "Primary calendar" label (i18n stays
 * in the view, not the store).
 */
function primaryOnly(id: string): CalendarSummary[] {
  return [{ id, summary: '', primary: true }];
}

/**
 * Outcome of a single-connection reconcile, surfaced so a user-initiated
 * "Sync now" can toast the real result instead of an unconditional success.
 * - `ok`        — reconciled cleanly (or a healthy no-op).
 * - `error`     — a non-auth API error; connection parked `error`.
 * - `needs_reconnect` — an auth failure; the token needs re-consent.
 * - `skipped`   — nothing to do (not found / mid-disconnect / within freshness window).
 */
export type SyncOutcome = 'ok' | 'error' | 'needs_reconnect' | 'skipped';

/** Periodic full-scan cadence (5 min). On each tick we verify unchanged events
 *  exist (re-create manual remote-deletes). Edits trigger a faster, no-verify pass. */
const RECONCILE_POLL_MS = 300_000;
const EDIT_DEBOUNCE_MS = 3_000;
/**
 * Skip a periodic full scan if a peer device claimed this connection this recently.
 *
 * The claim (`lastReconciledAt` / `lastReconciledBy`) is refreshed ONLY by a reconcile
 * that wrote something: a push, a status transition, a `lastError` change. A no-op
 * reconcile writes nothing (2026-11-12: the idle stamp was ~288 family-doc changes a
 * day from one always-on device). So this skip now only stops a peer re-scanning
 * within 120 s of a real change, and idle polls are no longer coordinated between
 * devices: two visible devices may both run a read-only verify in the same poll.
 * That costs Google API reads only, never a doc write.
 */
const FRESHNESS_WINDOW_MS = 120_000;
/** Device-local consecutive `invalid_grant` failures before parking the shared status. */
const INVALID_GRANT_THRESHOLD = 2;

/** Device-local consecutive non-auth reconcile failures before a single Slack
 *  page. A lone transient (e.g. a 403 right after connect) is background noise;
 *  only a connection that STAYS broken is user-impacting (activities silently
 *  not reaching Google Calendar). Mirrors INVALID_GRANT_THRESHOLD. */
const RECONCILE_ERROR_THRESHOLD = 3;

/** Telemetry log-level per CalendarErrorKind (NOT a page-gate). Paging for
 *  non-auth reconcile errors is gated by RECONCILE_ERROR_THRESHOLD below — a
 *  single error never pages regardless of this table. Exhaustive over CalendarErrorKind. */
export const CALENDAR_SYNC_ERRORS = {
  auth: 'warning',
  forbidden: 'error',
  not_found: 'warning',
  conflict: 'warning',
  rate_limited: 'warning',
  transient: 'warning',
  invalid: 'error',
  unknown: 'error',
} as const satisfies Record<CalendarErrorKind, 'warning' | 'error'>;

// ── Module-level engine state (per page/device, not in the CRDT) ──────────────

/** Device-local K-counter for invalid_grant (kept out of the CRDT — Pass 4). */
const invalidGrantCounters = new Map<string, number>();

/** Device-local K-counter for consecutive non-auth reconcile errors. Drives the
 *  sustained-only Slack page; reset on clean success + wiped in stop(). */
const reconcileErrorCounters = new Map<string, number>();

/**
 * Per-connection change gates for the `reconcile-outcome` event: an unchanged outcome
 * emits on change plus a heartbeat, not on every 5-minute poll. Device-local like the
 * counters above. Cleared in `stop()` (a gate that survived a family switch would
 * suppress the next session's first event) and per connection when a disconnect
 * completes. NOT cleared on reconnect or create: the connection lives on there and
 * the gate must keep its history.
 */
const reconcileOutcomeGates = new Map<string, ChangeGate>();

/**
 * Payloads Google refused with a deterministic 400, `${connectionId}:${activityId}`
 * → the push hash it refused.
 *
 * Device-local for the same reason as the two counters above: this is sync-engine
 * failure bookkeeping, not family data. A reload forgets it and costs at most ONE
 * wasted call, against a 5-minute poll that would otherwise re-send the same doomed
 * body ~288 times a day, on every device, forever.
 *
 * ⚠️ Keyed on the HASH, never on the activity id alone. An edit changes the hash,
 * so the push is retried the moment the user fixes the data — no expiry, no timer,
 * no clear path to forget. Keying on the id would turn a self-healing situation
 * permanent, which is strictly worse than the bug.
 *
 * Two writers share it without colliding: master upserts key on `computePushHash`,
 * exception upserts on `computeExceptionHash`, and the id spaces are disjoint by
 * construction (`isPushable` excludes anything with a `parentActivityId`). Do not
 * add a second map.
 *
 * Deliberately NOT cleared on disconnect/reconnect beside `invalidGrantCounters`: a
 * 400 on the request BODY is grant-independent, so forgetting it there would only
 * re-burn the call.
 */
const rejectedPushHashes = new Map<string, string>();

function rejectionKey(connectionId: string, activityId: string): string {
  return `${connectionId}:${activityId}`;
}

/**
 * Exceptions whose "no Google instance matches" deferral was already LOGGED this
 * session: `rejectionKey(connectionId, childId)` → the exception hash it deferred on.
 * Logged again only when the hash changes (an edit, a zone change).
 *
 * It suppresses a LOG, never a push: the retry still runs every poll, so the "Do not
 * add a second map" rule on `rejectedPushHashes` does not apply. Without it one stuck
 * exception logged ~288 warns per device per day (the Oct 1 spike was ~3,500/day).
 * Cleared in `stop()`.
 */
const deferredExceptionLogged = new Map<string, string>();

/** `${source}|${differs}` pairs whose `home-time-zone` `resolve` was logged this
 *  session. Once per distinct pair, so a 5-minute poll cannot spam it, yet a device
 *  that crosses zones (or a family that sets its zone) logs the new state. Cleared in
 *  `stop()`. */
const resolveLogged = new Set<string>();
/** Whether `invalid-stored` was logged this session (once is the whole signal). */
let invalidStoredLogged = false;

/** A background stray sweep runs at most once per connection per this long (plan 2026-12-13). */
const STRAY_SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000;

/**
 * When this session last ATTEMPTED a stray sweep, per connection id. Stamped before the
 * list call, so a list that keeps failing is retried tomorrow (or on "Sync now"), not on
 * every 5-minute poll. Memory only: a new session sweeps once. Cleared in `stop()`.
 */
const straySweepAttemptAt = new Map<string, number>();

/**
 * Stray event ids whose repair or delete was refused, and when. Without it, every "Sync now"
 * redid the forced push, the link write and the occurrence hash clears, only to fail the same
 * way. An entry holds for one sweep interval and then the stray is tried again, so a cause
 * that was since fixed (an edited activity, a restored permission) is never stuck for good on
 * a device that stays open. Memory only, cleared in `stop()`.
 */
const refusedStrayAt = new Map<string, number>();

/** Deterministic refusals only. `auth`, `rate_limited`, `transient`, `unknown` (which also
 *  covers a connection record that vanished mid-call) and a non-API throw (a refused doc
 *  write, say) stay retryable on the next sweep. */
const REFUSED_STRAY_KINDS: ReadonlySet<CalendarErrorKind> = new Set<CalendarErrorKind>([
  'forbidden',
  'invalid',
  'not_found',
  'conflict',
]);

function isRefusedStrayError(e: unknown): boolean {
  return e instanceof CalendarApiError && REFUSED_STRAY_KINDS.has(e.kind);
}

/** Whether a stray was refused within the last sweep interval (and so is left alone). */
function strayRecentlyRefused(eventId: string): boolean {
  const at = refusedStrayAt.get(eventId);
  return at !== undefined && Date.now() - at < STRAY_SWEEP_INTERVAL_MS;
}

/**
 * The memoised value: what Google refused, in enough detail that fixing ANY of it
 * retries the push.
 *
 * ⚠️ `computePushHash` alone is not enough, and assuming it was is a real trap.
 * It hashes the ACTIVITY's own fields plus only the PERSISTED home zone, and only for
 * beanies-created links (`hashFoldsHomeZone`) — but the stamped `timeZone` (which may
 * be country-derived or the device's own) and `appOrigin` are serialized into every
 * body (`buildMapContext`). So a rejection CAUSED by the context (a zone Google
 * rejects, a malformed origin) could have an unchanging hash, and the skip would hold
 * forever even after the cause was fixed. Folding the context in means the memo is
 * keyed on what was actually sent.
 *
 * Still not covered: an exception rejected because of its MASTER's recurrence.
 * `computeExceptionHash` carries no master state, so fixing the master does not
 * retry the child until the child itself changes or the app reloads. Accepted —
 * the residual cost is one wasted call per device per session, and threading
 * master state through the hash would couple two records that are otherwise
 * independent.
 */
function rejectionFingerprint(hash: string, ctx: ActivityMapContext): string {
  return `${hash}|${ctx.timeZone}|${ctx.appOrigin}`;
}

// The client seam lives in the provider registry. Re-export it so this store's existing
// tests keep importing it from here.
export { setCalendarClientForTesting };

function nowIso(): string {
  return toISODateString(new Date());
}

function todayYmd(): string {
  return localToday(); // LOCAL date — the push window must reflect the user's day, not UTC (F8)
}

/**
 * A readable message for anything that was thrown.
 *
 * ⚠️ `String(e)` on a plain object yields the literal "[object Object]", which is
 * what CloudWatch received on the one occasion it mattered — so the non-`Error`
 * case needs more than a cast. JSON is attempted first (a thrown response body is
 * usually an object worth reading) and falls back to `String` for anything cyclic
 * or exotic.
 */
function describeThrown(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'object' && e !== null) {
    try {
      return JSON.stringify(e);
    } catch {
      return Object.prototype.toString.call(e);
    }
  }
  return String(e);
}

/** A ±1-day UTC window around an occurrence date, for `listOccurrences` discovery.
 *  Padded so an exact local-midnight→UTC conversion is never needed: the engine picks
 *  the exact occurrence by its `occurrenceYmd` (its original slot date in the home zone). */
function paddedDayWindow(occurrenceYmd: string): [string, string] {
  return [
    `${addDaysYmd(occurrenceYmd, -1)}T00:00:00Z`,
    `${addDaysYmd(occurrenceYmd, 2)}T00:00:00Z`,
  ];
}

/**
 * The map + hash context for one reconcile: app origin, the family's resolved HOME
 * zone (stamped on every timed event, whichever device pushes), the shared member
 * resolver and the hash's zone. One object, so the body and the hash can never be
 * built from two different resolutions.
 *
 * Logs `home-time-zone` `resolve` once per session per (source, device-differs) pair:
 * the success-path signal for how many devices push on fallback, or from abroad.
 */
function buildMapContext(): ActivityMapContext & PushHashContext {
  const { source, invalidStored, ...hashCtx } = makePushHashContext();
  logHomeZoneResolution(source, hashCtx.timeZone, invalidStored);
  return {
    ...hashCtx,
    // ⚠️ `shareableOrigin()`, never `window.location.origin`. This is written into the
    // DESCRIPTION BODY of every event beanies syncs to Google, so it is read on other
    // devices, by other people the calendar is shared with, and it PERSISTS in Google's
    // copy rather than being transient like a message. Synced from the iOS shell,
    // `location.origin` is `capacitor://app.beanies.family` and every one of those links is
    // dead. The fallback is unchanged.
    appOrigin: shareableOrigin(),
  };
}

/** The `resolve` / `invalid-stored` telemetry for {@link buildMapContext}. No raw
 *  IANA id leaves the device: only the source and whether the offsets differ. */
function logHomeZoneResolution(
  source: HomeTimeZoneSource,
  zone: string,
  invalidStored: boolean
): void {
  // `unknown` when either side cannot be compared: a stored zone this engine cannot
  // format (`sameOffsetNow` would answer true), or an engine that reports no device zone
  // (`deviceTimeZone()` would compare against a synthetic 'UTC'). Neither may be counted
  // as same or different, or the foreign-zone push rate is wrong.
  const device = knownDeviceTimeZone();
  const detail =
    invalidStored || !device
      ? 'unknown'
      : sameOffsetNow(zone, device)
        ? 'device-same'
        : 'device-differs';
  const key = `${source}|${detail}`;
  if (!resolveLogged.has(key)) {
    resolveLogged.add(key);
    logEvent({
      level: 'info',
      surface: 'home-time-zone',
      message: 'home_time_zone_resolved',
      context: { action: 'resolve', kind: source, detail },
    });
  }
  if (invalidStored && !invalidStoredLogged) {
    invalidStoredLogged = true;
    // Still pushed and hashed as stored (Google is the judge, and a fallback here
    // would ping-pong the hash against devices that know the zone). A value Google
    // also rejects surfaces through the 400 quarantine below; re-pick in Settings.
    logEvent({
      level: 'warn',
      surface: 'home-time-zone',
      message: 'home_time_zone_invalid_stored',
      context: { action: 'invalid-stored', kind: source },
    });
  }
}

/** Run a per-connection critical section under a best-effort single-writer lock. */
async function withConnectionLock(connectionId: string, fn: () => Promise<void>): Promise<void> {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (!locks?.request) return fn();
  await locks.request(`calendar-reconcile-${connectionId}`, { ifAvailable: true }, async (lock) => {
    if (!lock) return; // another context on this device holds it → skip
    await fn();
  });
}

/**
 * The ONLY place beanies deletes a Google event. Private on purpose: it is reached from
 * exactly two guarded helpers, `deleteRemoteEventForLink` (an event a link says beanies
 * created) and `deleteStrayEvent` (an out-of-date copy the stray sweep proved is one).
 * Each re-checks its own guard right before calling here, so neither guard can be
 * forgotten at a future call site. `calendarSyncStore.deleteSites.test.ts` pins this.
 */
async function deleteRemoteEventById(
  client: CalendarClient,
  connectionId: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  await client.deleteEvent(connectionId, calendarId, eventId);
}

/**
 * Delete the event behind a link, unless beanies did not create it.
 *
 * Refuses for a link beanies did not create (#94 import). There were three delete
 * sites before this existed, and two of them (disconnect, and the since-removed
 * destination switch) would have deleted a school's event from a parent's real
 * calendar the first time anyone imported.
 *
 * Returns whether the remote delete actually happened. The CALLER decides what to do
 * with the link (`reconcileConnection` and `finishDisconnect` both drop it), so a
 * future caller that must keep an imported link can. Do not "simplify" this by
 * having the helper remove the link itself.
 */
async function deleteRemoteEventForLink(
  client: CalendarClient,
  connectionId: string,
  calendarId: string,
  link: CalendarEventLink
): Promise<boolean> {
  if (!beaniesMayDelete(link)) return false;
  await deleteRemoteEventById(client, connectionId, calendarId, remoteEventIdOf(link));
  return true;
}

/**
 * Delete an out-of-date copy of a beanies event (the stray sweep, plan 2026-12-13).
 *
 * Re-classifies the event here, at the delete, rather than trusting the caller's
 * grouping: a type alone would be a convention, and every proof (footer names this
 * family's activity, not linked under any connection, same title, a repeating split,
 * organized by this account) must hold for the one event about to go. `ctx` must be
 * rebuilt from the doc right before this call (the sweep's `freshProof`), never the
 * list-time snapshot, or a link written since could not stop the delete. Returns whether
 * the remote delete happened.
 */
async function deleteStrayEvent(
  client: CalendarClient,
  connectionId: string,
  calendarId: string,
  ev: SourceEvent,
  ctx: StrayContext
): Promise<boolean> {
  if (classifyFooterEvent(ev, ctx).verdict !== 'stray') return false;
  await deleteRemoteEventById(client, connectionId, calendarId, ev.id);
  return true;
}

// ── Store ─────────────────────────────────────────────────────────────────────

export const useCalendarSyncStore = defineStore('calendarSync', () => {
  const deviceId = getDeviceId();
  const { isVisible } = useToday();

  /**
   * Reactive projection of connections from the CRDT (re-reads on docVersion bump).
   * Only connections whose provider this build registers (the unknown-provider guard,
   * #157): a record written by a newer build is never pushed, listed or cleaned up
   * here. Every other reader of connections goes through this computed or
   * `supportedConnectionById`.
   */
  const connections = computed<CalendarConnection[]>(() => {
    void docVersion.value;
    if (!isDocLoaded()) return [];
    return supportedCalendarRecords(projectionList('calendarConnections'), 'connection');
  });

  /**
   * One connection by id, or `null` when it is gone OR its provider is one this build
   * does not register (the unknown-provider guard, #157). Every id-based entry point
   * reads its connection here, so a stray id can never reach `providerFor`. The skip
   * is logged through the same once-per-record guard as the `connections` computed.
   */
  async function supportedConnectionById(connectionId: string): Promise<CalendarConnection | null> {
    const connection = await getCalendarConnectionById(connectionId);
    if (!connection) return null;
    return supportedCalendarRecords([connection], 'connection')[0] ?? null;
  }

  // ── User-facing reconnect signal (single source of truth) ───────────────────
  // Keyed on `needs_reconnect` ONLY — never `error`. `settleConnectionStatus`
  // writes `error` unconditionally on the first non-auth reconcile failure (only
  // Slack *paging* is sustained-gated), so keying on it would flap a re-consent
  // CTA on a transient network/rate-limit blip — and re-auth can't fix a network
  // error anyway. `needs_reconnect` is the dead-grant state a re-consent DOES
  // fix. This is a pure computed off persisted CRDT status, so it fires once
  // (independent of poll count) and self-heals to null when the status returns
  // to `ok` — no transition-edge bookkeeping, no `settleConnectionStatus` change.
  const reconnectNeededConnection = computed<CalendarConnection | null>(
    () => connections.value.find((c) => c.status === 'needs_reconnect') ?? null
  );
  /** True while any connection needs re-consent. Drives the App-level toast. */
  const showCalendarReconnect = computed(() => reconnectNeededConnection.value !== null);

  let pollHandle: PollWhileVisibleHandle | null = null;
  let stopActivityWatch: (() => void) | null = null;
  let editDebounce: ReturnType<typeof setTimeout> | null = null;
  let stopAuthoritativeWatch: (() => void) | null = null;
  let started = false;

  // ── Per-connection reconcile ────────────────────────────────────────────────

  /**
   * Did a PEER claim this connection within `FRESHNESS_WINDOW_MS`?
   *
   * Only a reconcile that wrote something refreshes the claim (see the constant), so
   * this stops a peer re-scanning right after a real change and no longer coordinates
   * idle polls. The same holds for a connection stuck in a repeated identical error:
   * that error no longer rewrites the connection, so every visible device re-attempts
   * and reports on each poll. Accepted: Google reads and one event per device per
   * poll, never a doc write. Triage note: two always-on devices on one stuck
   * connection at an `error`-level kind produce ~24 events an hour, which trips the
   * 15-an-hour client-errors alarm on its own.
   */
  function shouldSkipForFreshness(connection: CalendarConnection): boolean {
    if (!connection.lastReconciledAt) return false;
    if (connection.lastReconciledBy === deviceId) return false; // our own claim — don't skip
    const age = Date.now() - new Date(connection.lastReconciledAt).getTime();
    return age >= 0 && age < FRESHNESS_WINDOW_MS;
  }

  /** Forget every occurrence link of one master (their handles belong to an event that
   *  was replaced under a new id). The next pass re-discovers and re-applies each. */
  async function dropOccurrenceLinksOf(connectionId: string, masterId: string): Promise<void> {
    const links = await getCalendarEventLinksForConnection(connectionId);
    const stale = links.filter((l) => l.exceptionOf === masterId);
    for (const link of stale) await removeCalendarEventLinkById(connectionId, link.activityId);
    if (stale.length > 0) {
      logEvent({
        level: 'info',
        surface: 'calendar-sync',
        message: 'Occurrence links dropped: the event was re-created under a new id',
        context: { action: 'occurrence-links-rediscover', count: stale.length },
      });
    }
  }

  /**
   * Mark every occurrence link of one master for re-application, KEEPING its handle.
   * Clearing the hash makes the same pass re-patch (or re-cancel) each occurrence by its
   * stored handle after the stray sweep restored the master's repeat rule. Not
   * `dropOccurrenceLinksOf`: dropping would lose a moved occurrence for good (rediscovery
   * searches only around its original date) and a pending restore of a deleted override.
   * A handle Google no longer knows takes the existing `not_found` recovery.
   */
  async function reapplyOccurrenceLinksOf(connectionId: string, masterId: string): Promise<void> {
    const links = await getCalendarEventLinksForConnection(connectionId);
    const marked = links.filter((l) => l.exceptionOf === masterId);
    for (const link of marked) await updateCalendarEventLink(link.id, { lastPushedHash: '' });
    if (marked.length > 0) {
      logEvent({
        level: 'info',
        surface: 'calendar-sync',
        message: 'Occurrence links marked for re-application: the series was repaired',
        context: {
          action: 'occurrence-links-reapply',
          count: marked.length,
          activity_id: masterId,
        },
      });
    }
  }

  /** Upsert (insert/patch) the link record for an activity↔event mapping. `extra`
   *  carries the exception fields (`exceptionOf`/`exceptionOriginalYmd`) for a
   *  per-occurrence exception link; omitted for a normal master link. */
  async function recordLink(
    connectionId: string,
    activityId: string,
    remoteEventId: string,
    hash: string,
    extra?: { exceptionOf?: string; exceptionOriginalYmd?: string }
  ): Promise<void> {
    const existing = await getCalendarEventLink(connectionId, activityId);
    const lastPushedAt = nowIso();
    if (existing) {
      await updateCalendarEventLink(existing.id, {
        ...remoteEventIdField(remoteEventId),
        lastPushedHash: hash,
        lastPushedAt,
        ...extra,
      });
    } else {
      await createCalendarEventLink({
        connectionId,
        activityId,
        ...remoteEventIdField(remoteEventId),
        lastPushedHash: hash,
        lastPushedAt,
        ...extra,
      });
    }
  }

  /** Apply one upsert. Returns true iff it actually wrote to Google (used to decide
   *  whether the connection record needs a status write — F1). `verifyExisting`
   *  does a remote-existence probe for unchanged events. Throws on failure. */
  async function applyUpsert(
    client: CalendarClient,
    connectionId: string,
    calendarId: string,
    u: ReconcileUpsert,
    ctx: ActivityMapContext,
    verifyExisting: boolean
  ): Promise<boolean> {
    const body = activityToEventBody(u.activity, ctx);

    /**
     * An ADOPTED event that has vanished from Google must NOT be re-created (#94).
     *
     * Re-creating it by its own id is impossible for a foreign Google id: events that
     * arrived by .ics import or migration routinely carry underscores or uppercase, and
     * inserting one returns a 400 that repeats on every reconcile, forever, with nothing
     * the user can do. (`createEvent` never takes an id; the provider picks one, Google
     * the deterministic `'b'`+base32hex id, which is always valid.)
     *
     * So a missing adopted event is treated as a CONVERGENCE, not an error: the
     * organizer deleted it in Google, so drop the link and return. The next pass
     * sees an unlinked activity and creates a normal beanies-owned event through
     * `createEvent`. A permanent unfixable error becomes a one-cycle self-heal.
     */
    const adoptedGone = async (): Promise<boolean> => {
      await removeCalendarEventLinkById(connectionId, u.activity.id);
      logEvent({
        level: 'info',
        surface: 'calendar-sync',
        message: 'adopted_event_gone',
        context: { action: 'adopted-event-gone' },
      });
      return true;
    };

    /**
     * Create the activity's event and record the link under the id the PROVIDER
     * returns. `createEvent` is idempotent per (calendar, activity): for Google it
     * derives the same deterministic id a beanies-owned link already holds, and a
     * reserved (deleted) or peer-created id is updated in place, which restores it.
     */
    const createAndRecord = async (): Promise<true> => {
      const eventId = await client.createEvent(connectionId, calendarId, u.activity.id, body);
      // A provider that assigns its own ids re-creates a removed event under a NEW id.
      // The master's occurrence links then hold handles of the old event, and their
      // unchanged hashes would stop a skip or a moved occurrence ever being re-applied.
      // Drop them, so the next pass discovers each occurrence once against the new
      // series. BEFORE the new id is recorded: if this pass dies in between, the next
      // one still sees the old id on the link (`createEvent` is idempotent and returns
      // the new one again) and drops them then. Never reached for Google: its derived
      // id is the same every time.
      if (u.eventId !== undefined && eventId !== u.eventId) {
        await dropOccurrenceLinksOf(connectionId, u.activity.id);
      }
      await recordLink(connectionId, u.activity.id, eventId, u.hash);
      return true;
    };

    // No link: beanies has never created this event (`eventId` is the link's id only).
    const eventId = u.eventId;
    if (eventId === undefined) return createAndRecord();

    if (u.existingHash !== u.hash) {
      try {
        await client.updateEvent(connectionId, calendarId, eventId, body);
      } catch (e) {
        if (e instanceof CalendarApiError && e.kind === 'not_found') {
          if (u.origin === 'adopted') return adoptedGone();
          return createAndRecord();
        }
        throw e;
      }
      await recordLink(connectionId, u.activity.id, eventId, u.hash);
      return true;
    }

    // Unchanged. On a verify pass, restore the event if it was deleted/cancelled
    // remotely (`eventExists` treats a cancelled event as missing).
    if (verifyExisting) {
      const exists = await client.eventExists(connectionId, calendarId, eventId);
      if (!exists) {
        if (u.origin === 'adopted') return adoptedGone();
        return createAndRecord();
      }
    }
    return false;
  }

  /** Apply one per-occurrence override as a recurring-occurrence EXCEPTION.
   *  Discovers the occurrence handle once (via `listOccurrences`) then reuses the stored
   *  handle; updates the occurrence (modify) or cancels it (delete-one). Returns true iff
   *  it wrote to the calendar. Exceptions do NOT re-assert on a verify pass (v1 — they self-
   *  heal on the next override change). Throws only on a real API error the caller
   *  should record; benign convergence cases (`not_found`, no instance) return false. */
  async function applyExceptionUpsert(
    client: CalendarClient,
    connectionId: string,
    calendarId: string,
    e: ReconcileExceptionUpsert,
    ctx: ActivityMapContext
  ): Promise<boolean> {
    // Unchanged → no-op (independent of verify pass).
    if (e.existingHash === e.hash) return false;

    // Invariant guard: an override child is always `recurrence:'none'` AND rule-less
    // (`OVERRIDE_INVALID_KEYS` strips both). A recurring "child" is malformed data —
    // never stamp an RRULE onto a single instance. `rule` is checked too because
    // `buildRecurrenceRule` honors it BEFORE `recurrence:'none'` (#70), so a leaked
    // rule would serialize a real RRULE despite the legacy field reading 'none'.
    if (e.child.recurrence !== 'none' || e.child.rule) {
      logEvent({
        surface: 'calendar-sync',
        level: 'warn',
        message:
          'Skipped an exception: override child has a recurrence rule (expected none) — ' +
          'refusing to write an RRULE onto a single instance',
        context: {
          action: 'exception-malformed-child',
          recur_occurrence_ymd: e.occurrenceYmd,
          recur_outcome: 'skipped-malformed',
        },
      });
      return false;
    }

    // Master not on the calendar yet → converge on the next reconcile (not an error).
    // `debug`, not `warn`: the master simply has not been pushed yet and the next
    // reconcile converges. Recording it at `warn` every poll would burn the
    // 50/surface/min client rate cap on an expected, self-resolving state and crowd
    // out real calendar-sync signal.
    const deferMasterMissing = (): false => {
      logEvent({
        surface: 'calendar-sync',
        level: 'debug',
        message: 'Exception deferred: master not yet on Google',
        context: {
          action: 'exception-deferred',
          recur_occurrence_ymd: e.occurrenceYmd,
          recur_outcome: 'master-missing',
        },
      });
      return false;
    };

    // Discover the occurrence handle ONCE; reuse the stored handle thereafter (a moved
    // occurrence would fall outside an original-date re-window, so we must not
    // re-discover).
    let instanceId = e.existingInstanceId;
    if (!instanceId) {
      // Resolved by `planReconcile`, which is the only place holding the master
      // links. Re-deriving it here would target a stale id for an adopted series.
      // Undefined when the master has no link and its provider does not derive ids:
      // the master has not been created yet, so there is nothing to discover against.
      const masterEventId = e.masterEventId;
      if (masterEventId === undefined) return deferMasterMissing();
      const [timeMin, timeMax] = paddedDayWindow(e.occurrenceYmd);
      let occurrences;
      try {
        occurrences = await client.listOccurrences(
          connectionId,
          calendarId,
          masterEventId,
          timeMin,
          timeMax,
          // Date occurrences in the HOME zone the master was pushed in; the calendar's
          // own zone would shift a late-evening occurrence's date slice a day.
          ctx.timeZone
        );
      } catch (err) {
        if (err instanceof CalendarApiError && err.kind === 'not_found') {
          return deferMasterMissing();
        }
        throw err;
      }
      const inst = occurrences.find((o) => o.occurrenceYmd === e.occurrenceYmd);
      if (!inst) {
        // NOTE: this defers on EVERY poll and never converges if the occurrence
        // ymd is not a real slot of the series. Logged at `warn` (not debug) so
        // a permanently-stuck exception is visible in CloudWatch, but ONCE per
        // exception hash per session (`deferredExceptionLogged`); the retry above
        // still runs every poll.
        const deferKey = rejectionKey(connectionId, e.child.id);
        if (deferredExceptionLogged.get(deferKey) !== e.hash) {
          deferredExceptionLogged.set(deferKey, e.hash);
          logEvent({
            surface: 'calendar-sync',
            level: 'warn',
            message: 'Exception deferred: no Google instance matches this occurrence date',
            context: {
              action: 'exception-deferred',
              recur_occurrence_ymd: e.occurrenceYmd,
              recur_outcome: 'no-instance',
            },
          });
        }
        return false;
      }
      instanceId = inst.id;
    }

    try {
      if (e.mode === 'cancel') {
        await client.cancelOccurrence(connectionId, calendarId, instanceId);
      } else {
        // `toOccurrenceBody` strips `recurrence`: a single occurrence never carries a
        // rule (Google 400s on the field's PRESENCE in an instance patch, even `[]`, and
        // a well-formed child maps to exactly that).
        await client.updateOccurrence(
          connectionId,
          calendarId,
          instanceId,
          toOccurrenceBody(activityToEventBody(e.child, ctx))
        );
      }
    } catch (err) {
      // A stored instance id dies whenever the master's RRULE changes (or the
      // user deletes the instance in Google). Without this recovery the patch
      // threw on every poll forever — the hash is never stored, so the same
      // task is re-planned each time, pinning the connection to `error` and
      // eventually paging Slack via the sustained-error counter.
      //
      // Recovery is "drop the dead link and defer", NOT "re-discover inline":
      // the discover-once invariant above exists because a moved instance falls
      // outside an original-date re-window, so an inline re-discovery could
      // match a DIFFERENT instance now occupying that window and patch the
      // wrong event. Clearing the link costs one poll cycle and lets the
      // existing, already-tested discovery block run from the top.
      if (err instanceof CalendarApiError && err.kind === 'not_found') {
        await removeCalendarEventLinkById(connectionId, e.child.id);
        logEvent({
          surface: 'calendar-sync',
          level: 'warn',
          message: 'Exception instance was gone — dropped the stale link and deferred',
          context: {
            action: 'exception-instance-not-found',
            recur_occurrence_ymd: e.occurrenceYmd,
            recur_outcome: 'recovered',
          },
        });
        return false;
      }
      // Google rejected the patch DETERMINISTICALLY (HTTP 400) — retrying the same
      // body every poll can never converge; it pins the connection to `error` and
      // pages Slack via the sustained counter (this exact loop ran in prod
      // 2026-08-28→29). Drop the link so the next cycle re-discovers and re-patches
      // fresh, and log the rejection with Google's reason (now in `err.message`).
      if (err instanceof CalendarApiError && err.kind === 'invalid') {
        await removeCalendarEventLinkById(connectionId, e.child.id);
        logEvent({
          surface: 'calendar-sync',
          level: 'error',
          message: `Exception patch rejected by Google — dropped the link and deferred: ${err.message}`,
          context: {
            action: 'exception-invalid',
            recur_occurrence_ymd: e.occurrenceYmd,
            recur_outcome: 'invalid-dropped',
          },
        });
        return false;
      }
      throw err;
    }
    await recordLink(connectionId, e.child.id, instanceId, e.hash, {
      exceptionOf: e.master.id,
      exceptionOriginalYmd: e.occurrenceYmd,
    });
    return true;
  }

  /** Restore or drop an exception link whose override child is gone. If the master is
   *  still pushable, patch the stored instance back to the master's generated value
   *  (un-cancels / moves back). If the master is null (being series-deleted or not
   *  synced), just drop the stale link — never patch an instance of a deleted master.
   *  Returns true iff it changed remote/link state. */
  async function applyExceptionRestore(
    client: CalendarClient,
    connectionId: string,
    calendarId: string,
    link: CalendarEventLink,
    master: FamilyActivity | null,
    ctx: ActivityMapContext
  ): Promise<boolean> {
    if (!master || !link.exceptionOriginalYmd) {
      // No master to restore to (series being deleted / unsynced) or a malformed link
      // with no occurrence date → drop the stale exception link.
      await removeCalendarEventLinkById(connectionId, link.activityId);
      return true;
    }
    const occurrenceYmd = link.exceptionOriginalYmd;
    try {
      await client.restoreOccurrence(
        connectionId,
        calendarId,
        remoteEventIdOf(link),
        masterOccurrenceBody(master, occurrenceYmd, ctx)
      );
    } catch (err) {
      // Instance already gone → already converged; drop the link and move on.
      if (err instanceof CalendarApiError && err.kind === 'not_found') {
        await removeCalendarEventLinkById(connectionId, link.activityId);
        return true;
      }
      // Deterministic rejection (HTTP 400): the restore body will never be accepted
      // as-is, and this task re-plans identically every poll (the 2026-08-28 loop —
      // `masterOccurrenceBody` used to carry `recurrence: []`, which Google rejects
      // on an instance patch). Give up restoring this instance: drop the link, keep
      // Google's stale instance state, and say why loudly with Google's own reason.
      if (err instanceof CalendarApiError && err.kind === 'invalid') {
        await removeCalendarEventLinkById(connectionId, link.activityId);
        logEvent({
          surface: 'calendar-sync',
          level: 'error',
          message: `Exception restore rejected by Google — dropped the link: ${err.message}`,
          context: {
            action: 'exception-restore-invalid',
            recur_occurrence_ymd: occurrenceYmd,
            recur_outcome: 'invalid-dropped',
          },
        });
        return true;
      }
      throw err;
    }
    await removeCalendarEventLinkById(connectionId, link.activityId);
    return true;
  }

  /**
   * Remove out-of-date copies of this family's events from one connection's calendar
   * (plan 2026-12-13 section 4). A "This and following events" edit in Google splits a
   * series into a new one that keeps the beanies footer but has no link, so beanies would
   * never update, skip or delete it. `strayEvents.ts` decides what counts as a stray.
   *
   * A stray is deleted only after its activity's own event was force re-pushed IN THIS
   * SWEEP and an own link is confirmed afterwards; otherwise it stays, and the calendar
   * keeps covering those dates. Its failures are logged here and never reach the pass's
   * `record()` or `settleConnectionStatus`, which would park the connection and page on
   * the third pass: the sweep is housekeeping, not the sync.
   */
  async function sweepStrayEvents(
    client: CalendarClient,
    connection: CalendarConnection,
    opts: {
      ctx: ActivityMapContext;
      readPlan: () => Promise<ReconcilePlan>;
      force: boolean;
      ownEventIds: OwnEventIds;
    }
  ): Promise<void> {
    const connectionId = connection.id;
    // No allowlisted key exists for a connection id: a short tail rides `detail`.
    const conn = `conn=${connectionId.slice(-6)}`;
    const lastAttempt = straySweepAttemptAt.get(connectionId);
    if (
      !opts.force &&
      lastAttempt !== undefined &&
      Date.now() - lastAttempt < STRAY_SWEEP_INTERVAL_MS
    ) {
      return;
    }

    // 1. A family with no activities has no strays: no list call.
    const activities = await getAllActivities();
    if (activities.length === 0) return;
    straySweepAttemptAt.set(connectionId, Date.now());

    // 2. The push window's masters, tombstone-free (`allEventTypes`). A truncated read is
    // still safe to act on: ownership comes from local data, never from what was not read.
    const calendarId = destinationCalendarOf(connection);
    const today = todayYmd();
    let read: ImportEventsRead;
    try {
      read = await client.listEventsForImport(
        connectionId,
        calendarId,
        `${addDaysYmd(today, -RECONCILE_PAST_DAYS)}T00:00:00Z`,
        `${addDaysYmd(today, RECONCILE_FUTURE_DAYS + 1)}T00:00:00Z`,
        { allEventTypes: true }
      );
    } catch (e) {
      reportError({
        surface: 'calendar-sync',
        message: '[calendarSync] stray sweep could not list the calendar',
        error: e,
        severity: 'warning',
        context: {
          action: 'stray-sweep',
          detail: `list ${conn}`,
          error_code: classifyReconcileThrow(e),
        },
      });
      return;
    }

    // 3. beanies' own events: every activity's derived id plus EVERY connection's links,
    // because a sibling connection to the same calendar may hold an adopted event's link.
    const invalid: Array<{ activityId: string; error: unknown }> = [];
    const ownIds = beaniesEventIds(
      activities.map((a) => a.id),
      await getAllCalendarEventLinks(),
      [opts.ownEventIds],
      (activityId, error) => invalid.push({ activityId, error })
    );
    if (invalid.length > 0) {
      reportError({
        surface: 'calendar-sync',
        message: '[calendarSync] stray sweep could not derive an event id for some activities',
        error: invalid[0]!.error,
        severity: 'warning',
        context: {
          action: 'stray-sweep',
          detail: `badid ${conn}`,
          count: invalid.length,
          activity_id: invalid[0]!.activityId,
        },
      });
    }
    // A list-time snapshot: it groups and tallies, and never proves a delete (`freshProof`).
    const strayCtx = buildStrayContext(activities, ownIds);
    const { straysByActivity, tally } = planStraySweep(read.events, strayCtx);

    // 4. Repair, then delete. All the counters are in stray EVENTS.
    let removed = 0;
    let norepair = 0;
    let skipped = 0;
    let memo = 0;
    let failed = 0;
    let firstError: unknown = null;
    let authAborted = false;
    let removedTitle = '';
    if (straysByActivity.size > 0) {
      const plan = await opts.readPlan();

      // `disconnect()` parks the connection `disconnecting`, then `finishDisconnect` forgets
      // adopted links WITHOUT this lock and without deleting their events. A sweep that kept
      // going would see the family's own adopted event as unlinked and delete it, so the
      // moment the connection is not `ok` the sweep writes and deletes nothing more.
      let stopped = false;
      const stillOk = async (): Promise<boolean> => {
        if (!stopped && (await supportedConnectionById(connectionId))?.status !== 'ok') {
          stopped = true;
        }
        return !stopped;
      };
      /**
       * The delete proof, rebuilt from the doc right before each delete: a link written since
       * the list (another flow adopting the event, a merge from another device) must stop it.
       * `null` means the connection is no longer `ok`.
       *
       * ⚠️ Read the links, THEN the status. `disconnect()` writes `disconnecting` before any
       * link is forgotten, so a status still `ok` read after the links proves those links
       * predate any teardown. Swapping the two reads loses that proof.
       */
      const freshProof = async (): Promise<StrayContext | null> => {
        if (stopped) return null;
        const freshActivities = await getAllActivities();
        const freshIds = beaniesEventIds(
          freshActivities.map((a) => a.id),
          await getAllCalendarEventLinks(),
          [opts.ownEventIds]
        );
        const proof = buildStrayContext(freshActivities, freshIds);
        return (await stillOk()) ? proof : null;
      };

      const repairThenDelete = async (activityId: string, listed: SourceEvent[]): Promise<void> => {
        const strays = listed.filter((ev) => !strayRecentlyRefused(ev.id));
        memo += listed.length - strays.length;
        if (strays.length === 0) return;
        let left = strays.length;
        if (stopped) {
          skipped += left;
          return;
        }
        // The stray whose delete is in flight, so a failure is pinned on it alone.
        let deleting: SourceEvent | null = null;
        try {
          const u = plan.upserts.find((x) => x.activity.id === activityId);
          // Not pushable (inactive, out of window, blocked, someone else's event): its own
          // event cannot be restored, so the strays keep covering those dates.
          if (!u) {
            norepair += left;
            return;
          }
          // A connection mid-disconnect must not be given a new derived event and link.
          if (!(await stillOk())) {
            skipped += left;
            return;
          }
          // Forced (hash cleared): restores the repeat rule the split truncated.
          await applyUpsert(
            client,
            connectionId,
            calendarId,
            { ...u, existingHash: undefined },
            opts.ctx,
            false
          );
          // "Did not throw" is not proof: an adopted own event that is gone drops its link,
          // creates nothing and resolves. The pass then creates the derived event, and a
          // later sweep removes the stray.
          if (!(await getCalendarEventLink(connectionId, activityId))) {
            norepair += left;
            return;
          }
          await reapplyOccurrenceLinksOf(connectionId, activityId);
          for (const ev of strays) {
            const proof = await freshProof();
            if (!proof) {
              skipped += left;
              return;
            }
            deleting = ev;
            if (await deleteStrayEvent(client, connectionId, calendarId, ev, proof)) {
              removed += 1;
              removedTitle = u.activity.title;
            }
            deleting = null;
            left -= 1;
          }
        } catch (e) {
          // `finishDisconnect`'s shape: count, keep the first, stop on a dead grant. What
          // is left stays and is retried on the next sweep, unless the refusal is one no
          // retry can fix: then the failed stray (or, for a failed repair, every stray of
          // this activity) is left alone for one sweep interval.
          failed += left;
          firstError ??= e;
          if (e instanceof CalendarApiError && e.kind === 'auth') authAborted = true;
          if (isRefusedStrayError(e)) {
            const now = Date.now();
            for (const ev of deleting ? [deleting] : strays) refusedStrayAt.set(ev.id, now);
          }
        }
      };
      const tasks = [...straysByActivity].map(
        ([activityId, strays]) =>
          () =>
            repairThenDelete(activityId, strays)
      );
      // Not aborted on `stopped`: a task dispatched after the stop returns at once, with no
      // I/O, so its strays are still counted as `skipped`.
      await runPooled(tasks, MAX_INFLIGHT, () => authAborted);
    }

    // 5. Report: the first failure, one aggregate (clean sweeps too, so the stray rate is
    // measurable) and one calm notice when something was removed. Titles and event ids
    // are never logged.
    if (failed > 0) {
      reportError({
        surface: 'calendar-sync',
        message: '[calendarSync] stray event could not be removed',
        error: firstError,
        severity: 'warning',
        context: {
          action: 'stray-sweep',
          detail: conn,
          count: failed,
          error_code: classifyReconcileThrow(firstError),
        },
      });
    }
    const kind = tally.stray === 0 ? 'clean' : removed === tally.stray ? 'removed' : 'partial';
    // `skipped`: left because the connection stopped being `ok` mid-sweep (a disconnect);
    // `memo`: left because an earlier sweep this session hit a refusal no retry can fix.
    const extras = {
      norepair,
      skipped,
      memo,
      badid: invalid.length,
      failed,
      trunc: read.truncated ? 1 : 0,
    };
    logEvent({
      level: 'info',
      surface: 'calendar-sync',
      message: 'stray_sweep',
      context: {
        action: 'stray-sweep',
        kind,
        count: removed,
        detail: `${conn} ${sweepDetail(tally, extras)}`,
      },
    });
    if (removed > 0) {
      const t = useTranslationStore().t;
      const message =
        removed === 1
          ? fillTemplate(t('calendarSync.strayRemoved.message.one'), { title: removedTitle })
          : fillTemplate(t('calendarSync.strayRemoved.message.other'), { count: removed });
      showToast('info', t('calendarSync.strayRemoved.title'), message, { durationMs: 8000 });
    }
  }

  /**
   * Reconcile one connection. `verifyExisting` toggles the remote-existence probe
   * for unchanged events. `force` bypasses the freshness skip (manual / connect).
   */
  async function reconcileConnection(
    connectionId: string,
    opts: { verifyExisting: boolean; force?: boolean }
  ): Promise<SyncOutcome> {
    // The unknown-provider guard: a record from a newer build returns `'skipped'`
    // before `clientFor` / `providerFor` below can be reached for it.
    const connection = await supportedConnectionById(connectionId);
    if (!connection) return 'skipped';

    // A connection mid-disconnect retries its teardown instead of syncing.
    if (connection.status === 'disconnecting') {
      await finishDisconnect(connectionId);
      return 'skipped';
    }
    if (!opts.force && shouldSkipForFreshness(connection)) return 'skipped';

    // Captured inside the lock and returned so a user-initiated sync can report it.
    let outcome: SyncOutcome = 'skipped';
    await withConnectionLock(connectionId, async () => {
      // The connection's own provider: its client, its calendar, its own-event-id rule.
      // Resolved ONCE here and passed down to every task in the run.
      const client = clientFor(connection);
      const calendarId = destinationCalendarOf(connection);
      // ONE context for the bodies AND the hashes (same resolver, same home zone).
      const ctx = buildMapContext();
      const ownEventIds = providerFor(connection.provider).ownEventIds;
      // The ONE definition of this pass's plan inputs. Re-reads the activities AND the
      // links on every call: the stray sweep writes links, so a plan read before it would
      // push a repaired master a second time and miss the occurrence hashes it cleared.
      const readPlan = async (): Promise<ReconcilePlan> =>
        planReconcile(
          await getAllActivities(),
          await getCalendarEventLinksForConnection(connectionId),
          todayYmd(),
          ctx,
          ownEventIds?.derive
        );

      // The stray sweep (plan 2026-12-13): verify passes only (poll, wake, open, Sync now),
      // never an edit pass, and only for a provider whose event ids beanies chooses. It runs
      // BEFORE this pass plans, so the pass re-pushes the occurrences a repair marked.
      if (opts.verifyExisting && connection.status === 'ok' && ownEventIds) {
        try {
          await sweepStrayEvents(client, connection, {
            ctx,
            readPlan,
            force: opts.force === true,
            ownEventIds,
          });
        } catch (e) {
          // A throw the sweep did not classify itself (a doc read, a refused write). Logged,
          // never `record()`ed: the pass still runs and the connection status is untouched.
          reportError({
            surface: 'calendar-sync',
            message: '[calendarSync] stray sweep failed; the reconcile pass still runs',
            error: e,
            severity: 'warning',
            context: {
              action: 'stray-sweep',
              detail: `threw conn=${connectionId.slice(-6)}`,
              error_code: classifyReconcileThrow(e),
            },
          });
        }
      }
      const plan = await readPlan();

      /**
       * How many activities the planner refused to push at all.
       *
       * Reported as ONE aggregate per reconcile, never one event per activity: the
       * firehose caps at 50 events per surface per minute, and a per-activity loop
       * would truncate itself silently on exactly the family it was meant to
       * explain.
       *
       * This is the counterpart to `pushBlockReason`'s own warning that a false
       * positive is "a SILENT REGRESSION — the event simply stops reaching Google
       * with no error anywhere". Without this line that sentence describes the
       * monitoring too.
       */
      const blockedCount = plan.blockedCount;
      if (blockedCount > 0) {
        logEvent({
          level: 'warn',
          surface: 'calendar-sync',
          message: `[calendarSync] ${blockedCount} activities cannot be pushed (malformed date or time)`,
          context: { action: 'push-blocked', count: blockedCount },
        });
      }

      const errors: CalendarApiError[] = [];
      // An `auth` error means the connection's refresh token is permanently
      // rejected: every remaining task in this run would fail identically. Stop
      // dispatching them. (The token provider also latches the failure, so the
      // already-dispatched ones fail locally without touching the network.)
      let authAborted = false;
      // `task` names the reconcile task in the propagated message ("HTTP 400" alone
      // gave CloudWatch nothing to triage on when the exception loop hit prod).
      /**
       * Is this a rejection of the BODY, which no amount of retrying can fix?
       *
       * `CalendarErrorKind`'s own definition says it: `'invalid' // 400 → Google
       * rejected the request body/params — deterministic, never retryable`. The
       * reconcile loop simply never honoured it, which is what left one family
       * re-sending the same doomed event every five minutes for days.
       *
       * Only `invalid`. A 403 can be permission propagation, a 429 and a 5xx are
       * transient by definition, and widening this would quarantine a network blip.
       */
      /**
       * How many work items would actually put a BODY on the wire this run, and how
       * many of those are known-refused. See `systemicRejection` below.
       *
       * ⚠️ Both counts deliberately exclude no-ops (an unchanged hash sends nothing)
       * and deliberately INCLUDE items skipped by the memo. Counting planned upserts
       * instead would make a family of 200 activities with 5 broken ones look
       * healthy; not counting memo-skips would make the whole guard die on the
       * SECOND poll, once every bad payload is memoised and nothing is re-attempted.
       */
      let pushCandidates = 0;
      let refusedPayloads = 0;
      /** The first refusal of the run, kept so a systemic failure can be reported honestly. */
      let firstRejection: CalendarApiError | null = null;

      const isTerminalPayloadRejection = (e: unknown): e is CalendarApiError =>
        e instanceof CalendarApiError && e.kind === 'invalid';

      /**
       * Remember a refused payload and report it ONCE.
       *
       * Mirrors `applyExceptionRestore`'s existing `invalid` branch: the case is
       * RESOLVED here, so the error is deliberately never `record()`ed. That keeps
       * `settleConnectionStatus` byte-identical — no new severity branch, no "are
       * all errors invalid?" predicate — and lets the connection settle back to
       * `ok`, because a connection with one unsendable event is not a broken
       * connection.
       *
       * `warning`, not `critical`: nothing is at risk and no action of ours failed.
       * One event is not syncing, and for a cause we can name the family is told in
       * Settings.
       */
      const notePayloadRejection = (key: string, hash: string, e: CalendarApiError) => {
        refusedPayloads += 1;
        firstRejection ??= e;
        // `hash` trips `security/detect-possible-timing-attacks`, which matches on
        // the NAME. There is no secret and no adversary here: this is a
        // device-local memo of the content digest of a calendar payload Google has
        // already refused, compared to decide whether we have already reported this
        // exact body. Nothing is confidential, it never leaves the device, and
        // anyone able to time this comparison is already executing in the page.
        // Renaming `hash` to dodge the heuristic would read worse for no gain.
        // eslint-disable-next-line security/detect-possible-timing-attacks -- see above
        if (rejectedPushHashes.get(key) === hash) return;
        rejectedPushHashes.set(key, hash);
        reportError({
          surface: 'calendar-sync',
          message: `[calendarSync] Google refused this event and will refuse it again: ${e.message}`,
          error: e,
          severity: 'warning',
          context: { action: 'push-rejected', error_code: 'google_rejected' },
        });
      };

      const record = (e: unknown, task: string) => {
        const err =
          e instanceof CalendarApiError ? e : new CalendarApiError('unknown', describeThrown(e));
        if (err.kind === 'auth') authAborted = true;
        // ⚠️ Build a NEW error rather than mutating `err.message`. The token
        // provider latches a single `CalendarApiError` and re-throws THAT SAME
        // INSTANCE to every task in the run, and every run for the rest of the
        // session — so mutating it accreted the prefix without bound
        // ("[upsert] [upsert] [delete] …"). Both readonly fields are carried over:
        // `kind` because `settleConnectionStatus` writes it to `lastError`, and
        // `status` because the Slack payload shows the HTTP code.
        const tagged = new CalendarApiError(err.kind, `[${task}] ${err.message}`, err.status);
        // Carry the ORIGINAL stack over. Rebuilding the error is what stops the
        // prefix accreting, but a fresh instance's stack points at this function —
        // and `errorReporter` puts that stack in the Slack block, so every reconcile
        // error would arrive rooted here instead of at the client call that threw.
        if (err.stack) tagged.stack = err.stack;
        errors.push(tagged);
      };
      // Whether any actual Google write happened — gates the connection status write
      // so a no-op reconcile doesn't churn the CRDT (and re-trigger itself). (F1)
      let changed = false;

      const tasks: Array<() => Promise<void>> = [
        ...plan.upserts.map((u) => async () => {
          const key = rejectionKey(connectionId, u.activity.id);
          const fingerprint = rejectionFingerprint(u.hash, ctx);
          // Would this item actually send a body? A new link inserts; a changed hash
          // patches; an unchanged hash sends nothing and must not count either way.
          // Mirrors `applyUpsert`'s own branching.
          if (u.existingHash === undefined || u.existingHash !== u.hash) pushCandidates += 1;
          // Google already refused this exact body. Re-sending it cannot succeed —
          // but it is still a refused payload for the systemic test above.
          if (rejectedPushHashes.get(key) === fingerprint) {
            refusedPayloads += 1;
            return;
          }
          try {
            if (await applyUpsert(client, connectionId, calendarId, u, ctx, opts.verifyExisting)) {
              changed = true;
            }
          } catch (e) {
            if (isTerminalPayloadRejection(e)) {
              notePayloadRejection(key, fingerprint, e);
              return;
            }
            record(e, 'upsert');
          }
        }),
        ...plan.deletes.map((link) => async () => {
          try {
            await deleteRemoteEventForLink(client, connectionId, calendarId, link);
            await removeCalendarEventLinkById(connectionId, link.activityId);
            changed = true;
          } catch (e) {
            record(e, 'delete');
          }
        }),
        // Imported events beanies did not create: forget the link, touch nothing in
        // Google. No client call, so nothing here can fail against the network. The
        // plan judged the activity gone; a calendar file re-import since then brings it
        // back under the same id and link id, so the removal re-checks and keeps it.
        ...plan.unlinks.map((link) => async () => {
          try {
            if (await removeOrphanedCalendarEventLink(connectionId, link.activityId)) {
              changed = true;
            }
          } catch (e) {
            record(e, 'delete');
          }
        }),
      ];

      await runPooled(tasks, MAX_INFLIGHT, () => authAborted);
      if (authAborted) {
        console.warn(
          `[calendarSync] aborted reconcile for ${connection.id} — refresh token rejected; ` +
            `${errors.length} of ${tasks.length} task(s) attempted before stopping.`
        );
      }

      // Phase B: per-occurrence recurring-instance exceptions (reschedule / edit-one /
      // delete-one) + restores — run AFTER Phase A so every master event exists first.
      // Shares the same record/errors/changed/authAborted accounting + single settle.
      const exceptionTasks: Array<() => Promise<void>> = [
        ...plan.exceptionUpserts.map((e) => async () => {
          const key = rejectionKey(connectionId, e.child.id);
          const fingerprint = rejectionFingerprint(e.hash, ctx);
          // `applyExceptionUpsert` returns early on an unchanged hash — no body sent.
          if (e.existingHash !== e.hash) pushCandidates += 1;
          if (rejectedPushHashes.get(key) === fingerprint) {
            refusedPayloads += 1;
            return;
          }
          try {
            if (await applyExceptionUpsert(client, connectionId, calendarId, e, ctx)) {
              changed = true;
            }
          } catch (err) {
            if (isTerminalPayloadRejection(err)) {
              notePayloadRejection(key, fingerprint, err);
              return;
            }
            record(err, `exception-${e.mode} ${e.occurrenceYmd}`);
          }
        }),
        ...plan.exceptionRestores.map((r) => async () => {
          try {
            if (
              await applyExceptionRestore(client, connectionId, calendarId, r.link, r.master, ctx)
            ) {
              changed = true;
            }
          } catch (err) {
            record(err, `exception-restore ${r.link.exceptionOriginalYmd ?? '?'}`);
          }
        }),
      ];
      if (exceptionTasks.length > 0) {
        await runPooled(exceptionTasks, MAX_INFLIGHT, () => authAborted);
      }

      /**
       * ⚠️ When EVERYTHING is refused, the problem is not the records.
       *
       * Quarantining is right for one malformed event: the rest of the calendar
       * keeps syncing and the connection is honestly healthy. But the same code
       * path, applied to a systemic cause — a device timezone Google rejects, a
       * malformed `appOrigin`, a serializer regression — would swallow every push
       * in the run, leave `errors` empty, and report `status: 'ok'` with a fresh
       * `lastSyncedAt` while the family's entire calendar silently stopped syncing.
       * That is strictly worse than the bug this change set out to fix, because
       * before it the same condition produced an honest `error` and a page.
       *
       * So: one refusal is a record problem, and every refusal is ours. Two is the
       * floor because a single bad event must never trip it.
       */
      if (pushCandidates >= 2 && refusedPayloads >= pushCandidates) {
        // ⚠️ `firstRejection` is null on every run AFTER the first: by then every bad
        // payload is memoised, so nothing is re-attempted and no fresh error object
        // exists. Synthesising one is what keeps the guard alive across polls — the
        // alternative silently reports the connection healthy from the second poll
        // onward while not a single event reaches Google.
        record(
          firstRejection ??
            new CalendarApiError(
              'invalid',
              'every pushable event on this connection is a payload Google has already refused',
              400
            ),
          `upsert (ALL ${pushCandidates} pushes refused — systemic, not a single bad record)`
        );
      }

      const settled = await settleConnectionStatus(connection, errors, changed);
      outcome = settled.outcome;

      // Success-path signal for the reconcile loop: the heartbeat makes the reconcile
      // rate and the no-op share measurable, and `wrote=1` repeating on the heartbeat
      // with `changed=0` would mean the idle stamp write is back. Gated per connection
      // so an unchanged outcome emits on change plus a heartbeat, not every poll.
      // `verify` tells a 5-minute poll (1) from an edit-debounced push (0).
      // It rides in the detail but NOT in the gate signature, or every edit pass would
      // flip the gate and the heartbeat would stop measuring the poll rate.
      const signature = `outcome=${settled.outcome};changed=${changed ? 1 : 0};wrote=${settled.wrote ? 1 : 0}`;
      const detail = `${signature};verify=${opts.verifyExisting ? 1 : 0}`;
      let gate = reconcileOutcomeGates.get(connection.id);
      if (!gate) {
        gate = createChangeGate();
        reconcileOutcomeGates.set(connection.id, gate);
      }
      if (gate(signature)) {
        logEvent({
          level: 'info',
          surface: 'calendar-sync',
          message: 'reconcile outcome',
          context: { action: 'reconcile-outcome', detail },
        });
      }

      // Dev-only diagnostic — surfaces what each connection actually did so a
      // per-account discrepancy is visible while developing. Keyed by connection id
      // (never the account email) and silent in production. (F10)
      if (import.meta.env.DEV) {
        const kinds = errors.length ? [...new Set(errors.map((e) => e.kind))].join(',') : 'none';
        console.debug(
          `[calendarSync] reconciled ${connection.id} (cal=${calendarId}): ` +
            `${plan.upserts.length} activities, ${plan.deletes.length} deletes, ` +
            `${plan.exceptionUpserts.length} exceptions, ${plan.exceptionRestores.length} restores, ` +
            `${errors.length} errors [${kinds}]`
        );
      }
    });
    return outcome;
  }

  /** Translate the batch's errors into the connection's status (shared-token-safe).
   *  Returns the outcome so a user-initiated sync can report success vs. failure, and
   *  whether it wrote the connection (for the `reconcile-outcome` event).
   *
   *  A reconcile whose outcome matches what is already stored writes NOTHING: every
   *  connection write is a family-doc change plus a Drive save, and an idle 5-minute
   *  poll that re-stamped `lastReconciledAt` was ~288 of each a day (2026-11-12). The
   *  "would this change anything" checks read the pre-lock `connection` snapshot only
   *  to decide whether to SKIP; a skipped write cannot resurrect a stale status, and a
   *  stale snapshot costs at worst one redundant write or one skipped stamp, both
   *  self-healing on the next poll. */
  async function settleConnectionStatus(
    connection: CalendarConnection,
    errors: CalendarApiError[],
    changed: boolean
  ): Promise<{ outcome: 'ok' | 'error' | 'needs_reconnect'; wrote: boolean }> {
    const hasAuth = errors.some((e) => e.kind === 'auth');
    let wrote = false;

    if (hasAuth) {
      // NEVER delete the shared refreshToken. Park needs_reconnect only after K
      // device-local consecutive auth failures.
      const n = (invalidGrantCounters.get(connection.id) ?? 0) + 1;
      invalidGrantCounters.set(connection.id, n);
      if (n >= INVALID_GRANT_THRESHOLD && connection.status !== 'needs_reconnect') {
        // A one-off transition write, so stamping the claim here adds no doc change.
        // It keeps the reconnect notification's time honest (it reads
        // `lastReconciledAt`) now that idle polls no longer refresh the stamp.
        await updateCalendarConnection(connection.id, {
          status: 'needs_reconnect',
          lastError: 'auth',
          lastReconciledAt: nowIso(),
          lastReconciledBy: deviceId,
        });
        wrote = true;
        reportError({
          surface: 'calendar-sync',
          // `connectionId` is not in `ALLOWED_CONTEXT_KEYS` (it was dropped with
          // a console warn on every park). It is device-local and useless in
          // Slack, so it rides in the message rather than widening the allowlist.
          message:
            `[calendarSync] connection parked needs_reconnect after ${n} auth failures ` +
            `(connection ${connection.id})`,
          severity: 'warning',
        });
      }
      // An auth failure interrupts any non-auth error streak, so the
      // "consecutive non-auth reconciles" count must restart — otherwise a stale
      // pre-auth count could cross the threshold on the first error after the
      // auth issue self-heals (a false "sustained"). Auth is handled by the
      // invalidGrant counter above.
      reconcileErrorCounters.delete(connection.id);
      return { outcome: 'needs_reconnect', wrote };
    }

    // Any successful access resets the device-local auth counter + self-heals.
    invalidGrantCounters.delete(connection.id);

    const otherErrors = errors.filter((e) => e.kind !== 'auth');
    if (otherErrors.length > 0) {
      /**
       * A batch counts as throttled only when EVERY error in it is a throttle.
       *
       * ⚠️ Deliberately `every`, not `otherErrors[0].kind`. That array is in
       * `record()` insertion order, NOT severity order, and under throttling the
       * throttle is systematically first — so keying the decision off the first
       * element would let one rate-limited task mask a co-occurring revoked scope
       * on the other thirty-nine, for as long as the throttle lasted.
       */
      const throttled = otherErrors.every((e) => e.kind === 'rate_limited');
      // The most ACTIONABLE error, which is the one worth naming in `lastError`
      // and in Settings — a real failure beats a throttle that shares the batch.
      const worst = otherErrors.find((e) => e.kind !== 'rate_limited') ?? otherErrors[0];
      // A repeated identical error writes nothing: the stored status and `lastError`
      // already say exactly this, so the patch would only re-stamp the claim (one doc
      // change and one Drive save per poll for as long as the connection stays
      // broken). A throttle never writes `status`, so for it only `lastError` must
      // match. The counter and the report below still run every time.
      // `!changed`: a reconcile that also pushed something still stamps the claim, so a
      // peer skips its scan right after a real change.
      const alreadyStored =
        !changed &&
        (throttled || connection.status === 'error') &&
        connection.lastError === worst.kind;
      if (!alreadyStored) {
        await updateCalendarConnection(connection.id, {
          // A throttle is not a broken connection, so it does NOT park the
          // connection: flipping the Settings row red would tell the family their
          // calendar is broken for a condition that heals itself and offers them
          // nothing to do. `lastError` still records what happened.
          //
          // ⚠️ The key is OMITTED rather than set to `connection.status`. That
          // snapshot is read BEFORE the connection lock and the reconcile then runs
          // for tens of seconds — long enough for the user to tap Reconnect and for
          // `reconnect()` to write `ok`. Writing the stale value back resurrected
          // `needs_reconnect` seconds after they had fixed it.
          ...(throttled ? {} : { status: 'error' as const }),
          lastError: worst.kind,
          lastReconciledAt: nowIso(),
          lastReconciledBy: deviceId,
        });
        wrote = true;
      }
      // Sustained-only paging: count consecutive non-auth reconcile failures and
      // page Slack exactly ONCE, when we cross the threshold (=== , not >=). A
      // lone transient stays log-only (telemetry still records every reconcile);
      // a connection that stays broken pages. Counter resets on clean success.
      //
      // ⚠️ A throttle does NOT advance the counter. The gate is a one-shot exact
      // match, and the counter only resets on a clean success — so counting
      // throttles would let a ten-minute quota blip silently spend this
      // connection's single critical alert, and a genuinely revoked scope arriving
      // afterwards could then never page at all. (Found in review; the first cut
      // of this carve-out suppressed the page but still advanced the counter.)
      let n = reconcileErrorCounters.get(connection.id) ?? 0;
      if (!throttled) {
        n += 1;
        reconcileErrorCounters.set(connection.id, n);
      }
      // An auth-class failure (a lapsed token, or a token refresh that failed and was filed as
      // transient) is the reconnect path's to fix, so even when sustained it reports at
      // `error` rather than paging (2026-10-15 paging policy).
      // The `/token refresh failed/` regex matches the GOOGLE client's token-refresh error
      // wording (its `TokenProvider`); a provider with other wording relies on
      // `isTokenExpiredError` alone.
      const authClass = isTokenExpiredError(worst) || /token refresh failed/i.test(worst.message);
      reportError({
        surface: 'calendar-sync',
        message: `[calendarSync] reconcile error (${worst.kind}) on connection ${connection.id}: ${worst.message}${
          n >= RECONCILE_ERROR_THRESHOLD ? ` (sustained ×${n})` : ''
        }`,
        error: worst,
        severity:
          n === RECONCILE_ERROR_THRESHOLD && !throttled
            ? authClass
              ? 'error'
              : 'critical'
            : CALENDAR_SYNC_ERRORS[worst.kind],
        // `consecutive_failures` is the allowlisted spelling — the camelCase one
        // was silently dropped by `redactContext` and never once reached Slack.
        // `connectionId` is not allowlisted at all and is device-local anyway, so
        // it rides in the message, exactly as the `needs_reconnect` park above does.
        context: { action: 'reconcile-error', consecutive_failures: n },
      });
      return { outcome: 'error', wrote };
    }

    // Clean success — the single point a connection is confirmed healthy, so the
    // single reset site for the reconcile-error counter (no lockstep with the auth
    // counter to drift).
    //
    // ⚠️ Reset BEFORE the no-op return below, never after it. The counter is
    // device-local but the status is shared: another device (or `reconnect()`) can
    // put the connection back to `ok` while this device still holds a count, and the
    // no-op return is now the main path. Skipping the reset there would let one later
    // transient error page as "sustained".
    reconcileErrorCounters.delete(connection.id);

    // Clean success that changed nothing on a connection already stored healthy:
    // write nothing, at any stamp age. This is what stops an idle poll from adding a
    // family-doc change and a Drive save every 5 minutes (and re-triggering itself, F1).
    // A first reconcile with nothing to push therefore leaves `lastSyncedAt` /
    // `lastReconciledAt` unset; the only reader falls back to `updatedAt`.
    if (!changed && connection.status === 'ok' && !connection.lastError) {
      return { outcome: 'ok', wrote };
    }

    // → ok + refresh the freshness-claim.
    await updateCalendarConnection(connection.id, {
      status: 'ok',
      lastError: undefined,
      lastSyncedAt: nowIso(),
      lastReconciledAt: nowIso(),
      lastReconciledBy: deviceId,
    });
    wrote = true;
    return { outcome: 'ok', wrote };
  }

  /**
   * Reconcile every connection, then sweep any connection stuck mid-disconnect.
   *
   * Each connection is ISOLATED (#95 R5.28): one connection's throw (a lock, a doc read, a write
   * the gate refused) is classified, logged once for this pass, and the next connection still
   * runs, as does the disconnect sweep. Only when EVERY connection in the pass failed is it
   * reported (one `reportError`), since that is the family's whole calendar not syncing.
   */
  async function reconcileAll(opts: { verifyExisting: boolean; force?: boolean }): Promise<void> {
    if (!isFlagEnabled(FLAG)) return;
    const list = connections.value.filter((c) => c.status !== 'disconnecting');
    let failed = 0;
    let firstError: unknown = null;
    for (const c of list) {
      try {
        await reconcileConnection(c.id, opts);
      } catch (e) {
        failed += 1;
        firstError ??= e;
        logEvent({
          level: 'warn',
          surface: 'calendar-sync',
          message: '[calendarSync] one connection failed to reconcile; the others still ran',
          // No allowlisted key exists for a connection id: a short tail rides `detail`, the
          // same device-local, non-identifying form the member removal events use.
          context: {
            action: 'reconcile-connection-failed',
            error_code: classifyReconcileThrow(e),
            detail: `conn=${c.id.slice(-6)}`,
          },
          error: e,
        });
      }
    }
    if (list.length > 0 && failed === list.length) {
      reportError({
        surface: 'calendar-sync',
        message: '[calendarSync] every calendar connection failed to reconcile in this pass',
        error: firstError,
        severity: 'error',
        context: {
          action: 'reconcile-all-failed',
          count: failed,
          error_code: classifyReconcileThrow(firstError),
        },
      });
    }
    // Always sweep any connection stuck mid-disconnect, whatever the pass above did. Each
    // teardown reports its own outcome; a throw here is isolated the same way.
    for (const c of connections.value.filter((c) => c.status === 'disconnecting')) {
      try {
        await finishDisconnect(c.id);
      } catch (e) {
        logEvent({
          level: 'warn',
          surface: 'calendar-sync',
          message: '[calendarSync] a disconnect teardown threw; it retries on the next pass',
          context: {
            action: 'disconnect-teardown-threw',
            error_code: classifyReconcileThrow(e),
            detail: `conn=${c.id.slice(-6)}`,
          },
          error: e,
        });
      }
    }
  }

  /** A closed vocabulary for a throw out of one connection's reconcile. */
  function classifyReconcileThrow(e: unknown): string {
    if (e instanceof CalendarApiError) return e.kind;
    if (e instanceof ReadOnlyError) return 'read_only';
    if (e instanceof Error) return e.name || 'Error';
    return 'unknown';
  }

  // ── Public actions ──────────────────────────────────────────────────────────

  /**
   * Build the same-origin returnPath a calendar redirect lands on. It reopens the
   * Calendar settings drawer AND carries the resume intent in a `calResume` query
   * (see `resumeIntent.ts`), so no secret and no id ever rides in the OAuth `state`.
   * The App-level resume reads it.
   */
  function buildCalendarReturnPath(intent: CalendarResumeIntent): string {
    return calendarReturnPath(intent);
  }

  /**
   * Commit a successful consent + kick a verify reconcile. The one write path for
   * a calendar credential: the add step's confirm (a new connection on the CHOSEN
   * calendar), reconnect (popup and redirect) and the unified fan-out all converge
   * here.
   *
   * `{ connectionId }` updates that connection in place, falling back to a create
   * on the provider's default calendar (Google: `'primary'`) if it vanished (remotely
   * healed or removed), exactly as before.
   * `{ destinationCalendarId }` creates a new connection on that calendar, so the
   * immediate reconcile below pushes to the calendar the member picked and never
   * to `'primary'` first.
   *
   * `provider` is the provider that issued `result` (#157): it is written on a new
   * connection, and its auth facet logs the mint.
   */
  async function finalizeConnected(
    provider: CalendarProvider,
    result: CalendarConnectSuccess,
    target: FinalizeTarget,
    // `countMint: false` for the unified reconnect fan-out (#62 commit 5): there
    // the calendar token is the SAME grant Drive just minted (counted once on the
    // Drive seam), so logging a calendar mint here would double-count one grant.
    opts?: { countMint?: boolean }
  ): Promise<CalendarConnectFailure | null> {
    const connectionId = 'connectionId' in target ? target.connectionId : undefined;
    // ONE name for the fresh-connect question, read by both the mint trigger and
    // `connectedBy` below.
    //
    // ⚠️ NOT "is a reconnect". `connectionId` may be present here and still end in
    // a fresh create: the reconnect branch falls through to `createCalendarConnection`
    // when the target connection has vanished (removed, or remotely healed). Writing
    // `connectedBy` on that path would hand ownership of the family's calendar to
    // whoever happened to tap Reconnect.
    const isFreshConnect = !connectionId;
    // A calendar consent just MINTED a new refresh token — count it so calendar
    // token-pressure is measurable alongside the calendar revokes (#62). Covers
    // reconnect, popup + redirect. A fresh connect counts its mint when the consent
    // lands in the pending slot (`acceptConsent`), so an abandoned one is counted
    // too, and its confirm passes `countMint: false`.
    if (opts?.countMint !== false) {
      authFor(provider).logMint(isFreshConnect ? 'connect' : 'reconnect');
    }
    if (connectionId) {
      // The unknown-provider guard on the RAW record: a target from a newer build, or
      // one of a provider other than the one that issued this consent, is neither
      // written with this consent's token nor replaced by a new connection. As with
      // the account mismatch below, the minted token is simply not stored.
      // `cancelled` with no message shows no toast, as `reconnect:gone` does.
      const existing = await getCalendarConnectionById(connectionId);
      if (
        existing &&
        (!isSupportedCalendarProvider(existing.provider) || existing.provider !== provider)
      ) {
        logEvent({
          level: 'warn',
          surface: 'calendar-sync',
          message: 'calendar reconnect refused: connection belongs to another provider',
          context: {
            action: 'finalize:provider-mismatch',
            detail: isSupportedCalendarProvider(existing.provider)
              ? 'different-provider'
              : 'unsupported',
          },
        });
        return { status: 'failed', code: 'cancelled', message: '' };
      }
      if (existing) {
        // ⚠️ A reconnect must not REPOINT the family's calendar at a different
        // Google account.
        //
        // `loginHint` is only a hint: Google's account chooser lets the user pick
        // any account they are signed in to. Without this guard the write below
        // would overwrite `accountEmail` AND `refreshToken` with whoever happened
        // to consent — and because the old grant is revoked before the consent
        // (revoke-before-mint), there would be no way back to the original.
        //
        // Same FAIL-SAFE shape as `calendarGrantIsSeparate`: refuse only on a
        // POSITIVE mismatch. An 'unknown' sentinel or a missing email on either
        // side is treated as "cannot confirm a mismatch" and allowed through,
        // because the alternative is bricking a repairable connection.
        //
        // The minted token is simply not stored. It belongs to the account that
        // just consented, so it is theirs and expires on its own; revoking it here
        // would need a whole-grant revoke that could kill their live Drive session.
        const mismatch = isPositivelyDifferentAccount(existing.accountEmail, result.email);
        if (mismatch) {
          logEvent({
            level: 'warn',
            surface: 'calendar-sync',
            message: 'calendar reconnect refused: different Google account',
            context: { action: 'reconnect:account-mismatch' },
          });
          await updateCalendarConnection(connectionId, {
            status: 'needs_reconnect',
            lastError: `Reconnect was completed as a different Google account. Sign in as ${existing.accountEmail} to reconnect, or disconnect this calendar and connect the new account.`,
          });
          return {
            status: 'failed',
            code: 'account_mismatch',
            message: existing.accountEmail,
          };
        }
        await updateCalendarConnection(connectionId, {
          accountEmail: result.email ?? existing.accountEmail ?? 'unknown',
          refreshToken: result.refreshToken,
          grantedScopes: result.grantedScopes,
          status: 'ok',
          lastError: undefined,
        });
        invalidGrantCounters.delete(connectionId);
        // Clear the token provider's cached access token AND its latched
        // permanent-failure state. Without this the provider keeps fast-failing
        // every request with the pre-reconnect `invalid_grant`, so a user who
        // re-consents sees calendar sync stay dead until they reload the page.
        clientFor(existing).invalidateConnection(connectionId);
        void reconcileConnection(connectionId, { verifyExisting: true, force: true });
        return null;
      }
      // connectionId gone (removed or remotely healed) — fall through to a create.
    }
    const connection = await createCalendarConnection({
      provider,
      accountEmail: result.email ?? 'unknown',
      // The chosen calendar; a vanished reconnect target keeps today's value, the
      // provider's default (Google: `'primary'`, persisted as-is).
      destinationCalendarId:
        'destinationCalendarId' in target
          ? target.destinationCalendarId
          : providerFor(provider).defaultCalendarId,
      // Its name as Google listed it in the add step, so the card can show it
      // without a list read (which needs a live token and the list scope).
      ...('destinationCalendarName' in target && target.destinationCalendarName
        ? { destinationCalendarName: target.destinationCalendarName }
        : {}),
      refreshToken: result.refreshToken,
      grantedScopes: result.grantedScopes,
      status: 'ok',
      // Only on a genuine first connect — see `isFreshConnect` above. Reaching
      // here WITH a `connectionId` means the original connection vanished, and
      // the person re-consenting is not necessarily its owner.
      connectedBy: isFreshConnect ? (useFamilyStore().currentMemberId ?? undefined) : undefined,
    });
    invalidGrantCounters.delete(connection.id);
    // Kick a full verify reconcile for the new connection (don't block the UI).
    void reconcileConnection(connection.id, { verifyExisting: true, force: true });
    return null;
  }

  /**
   * Fan-out for the unified Drive+Calendar reconnect (tracker #62, commit 5).
   * After ONE unified consent restores the shared Google grant, apply the newly
   * minted refresh token to EVERY `needs_reconnect` connection whose `accountEmail`
   * POSITIVELY matches the consent account. Connections on a different (or
   * `'unknown'`) account are never touched here — they heal via their own
   * per-feature reconnect group, so one account's token can never leak into
   * another's. Reuses `finalizeConnected` (the single write+verify path, with the
   * mint-count suppressed — the mint was already counted on the Drive seam).
   * Per-connection failures are collected + reported (never swallowed). Returns the
   * outcome so the coordinator can log rates + keep the prompt honest on partial
   * failure. Never throws.
   */
  async function applyUnifiedRefreshToken(input: {
    refreshToken: string;
    grantedScopes: string[];
    email: string;
  }): Promise<{ matched: number; restored: number; failed: number }> {
    if (!isFlagEnabled(FLAG) || !input.email) return { matched: 0, restored: 0, failed: 0 };
    // Case-insensitive account match — Google emails are case-insensitive, so a
    // connection whose stored accountEmail differs only in case is the SAME account
    // and must be restored (code-review finding).
    const wantedEmail = input.email.toLowerCase();
    // Google connections only: the unified consent is a Google-wide grant.
    const targets = connections.value.filter(
      (c) =>
        c.provider === 'google' &&
        c.status === 'needs_reconnect' &&
        c.accountEmail?.toLowerCase() === wantedEmail
    );
    let restored = 0;
    let failed = 0;
    for (const conn of targets) {
      try {
        await finalizeConnected(
          'google',
          {
            status: 'connected',
            email: input.email,
            refreshToken: input.refreshToken,
            grantedScopes: input.grantedScopes,
          },
          { connectionId: conn.id },
          { countMint: false }
        );
        restored++;
      } catch (error) {
        failed++;
        reportError({
          surface: 'unified-reconnect',
          severity: 'warning',
          message: 'unified reconnect: applying the shared token to a calendar connection failed',
          error: error instanceof Error ? error : new Error(String(error)),
        });
      }
    }
    return { matched: targets.length, restored, failed };
  }

  // ── Fresh connect: consent → pending credential → choose → confirm ────────────
  //
  // A consent never writes a record by itself (plan 2026-11-17, A2). It used to
  // create the connection on `'primary'` and reconcile at once, so choosing another
  // calendar afterwards meant pushing to the wrong one first. Now the credential
  // waits in the in-memory `pendingCredential` slot, the add step lists that
  // account's calendars, and only `confirmConnect` writes.

  /** The pending SYNC consent, for the add step. Never the token: only what the view shows. */
  const pendingConnect = computed<{ accountEmail: string | null } | null>(() => {
    const held = pendingCredential.peek();
    return held && held.kind === 'sync' ? { accountEmail: held.accountEmail } : null;
  });

  /**
   * Every calendar the family already uses (sync destinations and view-only
   * calendars, any account), the input of the add step's row rule and of the
   * confirm guard below. Read from the projection (`readCalendarUses`), never from
   * the view store.
   */
  const calendarUses = computed<CalendarUses>(() => {
    void docVersion.value;
    return readCalendarUses();
  });

  /** `consent-outcome` on every exit of a fresh connect, success included, so rates are measurable. */
  function logConsentOutcome(detail: string, stage?: 'popup' | 'redirect'): void {
    logEvent({
      level: 'info',
      surface: 'calendar-sync',
      message: 'calendar consent outcome',
      context: { action: 'consent-outcome', kind: 'sync', detail, ...(stage ? { stage } : {}) },
    });
  }

  /** Put a fresh consent into the pending slot (shared by popup and redirect), tagged
   *  with the provider that issued it. */
  function acceptConsent(
    provider: CalendarProvider,
    result: CalendarConnectResult,
    stage: 'popup' | 'redirect'
  ): BeginConnectResult {
    return holdConsent(provider, 'sync', result, stage, logConsentOutcome);
  }

  /**
   * Start a fresh sync connect. On a popup surface, runs the consent and returns
   * `pending` with the credential held in memory; on a redirect surface (PWA, iOS,
   * native) hands off and returns `redirecting`, and the resume fills the slot.
   *
   * ⚠️ No `await` before `beginConsent`: the consent popup must open inside the tap's
   * user activation. The `redirecting` log comes BEFORE it: on web the redirect never
   * resolves (the page navigates away), so a log after it would be lost.
   */
  async function beginConnect(provider: CalendarProvider): Promise<BeginConnectResult> {
    if (!isFlagEnabled(FLAG)) {
      return { status: 'failed', code: 'not_configured', message: 'Feature is not enabled.' };
    }
    // An earlier consent nobody confirmed: revoke it BEFORE minting another, as
    // reconnect does, because a whole-grant revoke afterwards would kill the new one.
    abandonConnect();
    const auth = authFor(provider);
    const stage = auth.usesRedirect() ? 'redirect' : 'popup';
    if (stage === 'redirect') logConsentOutcome('redirecting', 'redirect');
    const result = await auth.beginConsent({
      kind: 'sync',
      mode: 'create',
      loginHint: auth.suggestedLoginHint(),
      returnPath: buildCalendarReturnPath({ kind: 'connect' }),
    });
    return acceptConsent(provider, result, stage);
  }

  /**
   * The pending account's calendars for the add step, read with the pending
   * credential (the token provider's resolver knows its id). Falls back to a
   * primary-only row when the list scope was not granted or the read fails, the same
   * fallback `listCalendarsFor` uses, so the member can still connect their primary
   * calendar. Never throws.
   */
  async function listPendingCalendars(): Promise<CalendarSummary[]> {
    const held = pendingCredential.peek();
    if (!held || held.kind !== 'sync') return [];
    // No connection exists yet: the fallback row is the consenting provider's default.
    const provider = providerFor(held.provider);
    if (!provider.canListCalendars(held.grantedScopes)) {
      logEvent({
        level: 'info',
        surface: 'calendar-sync',
        message: 'pending calendar list: no calendar-list scope, offering primary only',
        context: { action: 'list-pending-calendars', detail: 'no-scope' },
      });
      return primaryOnly(provider.defaultCalendarId);
    }
    try {
      const calendars = await clientFor(held).listCalendars(held.id);
      logEvent({
        level: 'info',
        surface: 'calendar-sync',
        message: 'pending calendar list read',
        context: { action: 'list-pending-calendars', detail: 'ok', count: calendars.length },
      });
      return calendars.length > 0 ? calendars : primaryOnly(provider.defaultCalendarId);
    } catch (e) {
      reportError({
        surface: 'calendar-sync',
        message: "[calendarSync] listing the pending account's calendars failed",
        error: e,
        severity: 'warning',
        context: {
          action: 'list-pending-calendars',
          detail: 'fallback',
          error_code: e instanceof CalendarApiError ? e.kind : 'unknown',
        },
      });
      return primaryOnly(provider.defaultCalendarId);
    }
  }

  /**
   * Write the pending credential as a new connection on the chosen calendar, then
   * reconcile onto it. The slot is cleared only once the record exists, so a failed
   * write leaves the add step able to try again. A failed write is `critical`: the
   * member's action failed. `destinationCalendarName` is the name Google listed for
   * it (absent for the fallback primary row, which has none).
   */
  async function confirmConnect(
    destinationCalendarId: string,
    destinationCalendarName?: string
  ): Promise<ConfirmConnectResult> {
    const held = pendingCredential.peek();
    if (!held || held.kind !== 'sync') {
      logEvent({
        level: 'warn',
        surface: 'calendar-sync',
        message: 'calendar confirm without a pending consent',
        context: { action: 'confirm-connect', detail: 'no-pending' },
      });
      return { status: 'failed', reason: 'no-pending' };
    }
    // The add step disables these rows; this is the store's own guard (the same rule,
    // `calendarInUse`) against two connections pushing every activity into one
    // calendar, or one calendar being both synced and viewed. Read fresh from the
    // projection, not the computed, so a record that synced in a moment ago counts.
    const use = calendarInUse(destinationCalendarId, held.accountEmail, readCalendarUses());
    if (use !== null) {
      logEvent({
        level: 'warn',
        surface: 'calendar-sync',
        message: 'calendar confirm refused: calendar already connected',
        context: {
          action: 'confirm-connect',
          detail: use === 'sync' ? 'already-connected' : 'already-viewed',
        },
      });
      return { status: 'failed', reason: 'already-connected' };
    }
    try {
      await finalizeConnected(
        held.provider,
        {
          status: 'connected',
          email: held.accountEmail,
          refreshToken: held.refreshToken,
          grantedScopes: held.grantedScopes,
        },
        { destinationCalendarId, destinationCalendarName },
        { countMint: false }
      );
    } catch (e) {
      reportError({
        surface: 'calendar-sync',
        message: '[calendarSync] connecting the chosen calendar failed',
        error: e,
        severity: 'critical',
        context: { action: 'confirm-connect', error_code: 'write_failed' },
      });
      return { status: 'failed', reason: 'write-failed' };
    }
    if (pendingCredential.peek()?.id === held.id) pendingCredential.clear();
    // The pending id's cached access token is no longer reachable; drop it.
    clientFor(held).invalidateConnection(held.id);
    logConsentOutcome('connected');
    return { status: 'connected' };
  }

  /**
   * Drop an unconfirmed consent: clear the slot and revoke its token, unless
   * something else on the same Google account would die with it (the shared guard).
   * A no-op when nothing is pending, so every close path may call it.
   */
  function abandonConnect(): void {
    abandonPendingConsent('sync', logConsentOutcome);
  }

  /**
   * Release a connection's credential through its provider (#157). Google: revoke the
   * grant, but SKIP (and log the skip) when anything else on the same Google account
   * would die with it. Shared by reconnect and disconnect (#62). The guard itself
   * lives in the Google provider (`guardedRevoke.ts`), shared with the view-only
   * store, and covers Drive, every other calendar connection and every view account
   * (a Google account used for both syncing and viewing holds both tokens under one
   * grant).
   *
   * Before the shared guard this checked only Drive, so disconnecting one of two
   * same-account sync connections revoked the other's live grant too.
   *
   * The connection itself is `exceptId`; it never counts as sharing with itself.
   */
  function releaseConnectionCredential(
    connection: CalendarConnection,
    trigger: CalendarRevokeTrigger
  ): void {
    providerFor(connection.provider).releaseCredential({
      refreshToken: connection.refreshToken,
      accountEmail: connection.accountEmail,
      trigger,
      exceptId: connection.id,
    });
  }

  /** Re-run consent for an EXISTING connection (e.g. after needs_reconnect): updates
   *  its shared refresh token + scopes in place — never creates a duplicate. On a
   *  redirect surface hands off to the redirect transport (resume completes it). */
  async function reconnect(connectionId: string): Promise<CalendarConnectResult> {
    if (!isFlagEnabled(FLAG)) {
      return { status: 'failed', code: 'not_configured', message: 'Feature is not enabled.' };
    }
    // Through the unknown-provider guard. A connection that is gone (removed on
    // another device) or from a newer build gets no revoke and no consent: running
    // one would create a connection for whoever tapped. `cancelled` shows no toast.
    const existing = await supportedConnectionById(connectionId);
    if (!existing) {
      logEvent({
        level: 'warn',
        surface: 'calendar-sync',
        message: 'calendar reconnect: its connection is gone',
        context: { action: 'reconnect:gone' },
      });
      return { status: 'failed', code: 'cancelled', message: '' };
    }
    const loginHint = existing.accountEmail;
    // Revoke-before-mint (#62): the consent below MINTS a new calendar refresh
    // token; revoke the one it replaces first so the token pool stays flat. Runs
    // before the consent (a whole-grant revoke after would kill the fresh token).
    // Usually a no-op — a needs_reconnect token is already dead at Google — but it
    // catches the live-token case. Guarded so it never kills a co-located live
    // Drive grant (same reasoning as disconnect); the skip is logged.
    releaseConnectionCredential(existing, 'reconnect');
    const result = await authFor(existing.provider).beginConsent({
      kind: 'sync',
      mode: 'reconnect',
      loginHint,
      returnPath: buildCalendarReturnPath({ kind: 'reconnect', connectionId }),
    });
    if (result.status !== 'connected') return result;
    return (await finalizeConnected(existing.provider, result, { connectionId })) ?? result;
  }

  /**
   * Resume a calendar connect/reconnect after a redirect round-trip. Called by the
   * App-level resume when it sees a pending `calResume` intent. Redeems the
   * one-time code (memoized) and returns a typed result the caller acts on:
   *  - a fresh connect ends with the credential in the pending slot (`pending`) and
   *    writes nothing; the settings drawer opens the add step at the calendar list;
   *  - a reconnect commits in place, exactly as before.
   * Returns `null` when there was no pending calendar code (a Drive redirect, or the
   * user declined), and the caller shows nothing.
   */
  async function resumeRedirectConnect(rawIntent: string): Promise<ResumeConnectResult | null> {
    if (!isFlagEnabled(FLAG)) return null;
    const intent = parseCalendarResumeIntent(rawIntent);
    // A view-only consent is the view store's to finish; the App-level resume routes
    // it there. Redeeming it here would check the wrong grant's scope.
    if (intent.kind !== 'connect' && intent.kind !== 'reconnect') return null;
    // The intent names no provider: whichever provider had a code pending answers.
    const completed = await completeAnyRedirect('sync');
    if (!completed) return null;
    const { provider, result } = completed;
    if (intent.kind === 'connect') return acceptConsent(provider, result, 'redirect');
    if (result.status !== 'connected') return result;
    return (
      (await finalizeConnected(provider, result, { connectionId: intent.connectionId })) ?? result
    );
  }

  /** Remove the connection: delete its events first, then drop its token + record. */
  /** Returns whether teardown fully completed (all remote events removed + record
   *  dropped). `false` means it's parked `disconnecting` and will retry next open. */
  async function disconnect(connectionId: string): Promise<boolean> {
    // Through the unknown-provider guard BEFORE the write: a record from a newer build
    // is never parked `disconnecting`. `finishDisconnect` reports a gone record as
    // complete and an unsupported one as not, without touching either.
    if (!(await supportedConnectionById(connectionId))) {
      const complete = await finishDisconnect(connectionId);
      // `false` here is the guard's refusal (a gone record reports `true`): say so, the
      // once-per-session skip log may already be spent.
      if (!complete) {
        logEvent({
          level: 'warn',
          surface: 'calendar-sync',
          message: 'calendar disconnect refused: connection is not supported by this build',
          context: { action: 'disconnect:unsupported' },
        });
      }
      return complete;
    }
    await updateCalendarConnection(connectionId, { status: 'disconnecting' });
    return finishDisconnect(connectionId);
  }

  /** Partial-failure-safe teardown — drops the record only once all events are gone.
   *  Returns whether every event cleared (record removed); `false` = stays parked. */
  async function finishDisconnect(connectionId: string): Promise<boolean> {
    const connection = await supportedConnectionById(connectionId);
    if (!connection) {
      // Already gone: teardown is complete. A record from a newer build (the
      // unknown-provider guard) is left untouched (no event deletes, no revoke, no
      // removal) and reports not complete.
      return !(await getCalendarConnectionById(connectionId));
    }
    const client = clientFor(connection);
    const calendarId = destinationCalendarOf(connection);
    const links = await getCalendarEventLinksForConnection(connectionId);
    // THE NEW-OWNER RULE. A HEALTHY (`status: 'ok'`) connection to the same calendar
    // (connected again while this teardown was stuck, which the add step allows: see
    // `calendarInUse`) links the same deterministic event ids. Those events are its
    // now: this teardown forgets its own links to them and never deletes them, or it
    // would delete the live connection's events and the two would fight on every
    // reconcile.
    //
    // ONLY `ok`. A sibling that is `needs_reconnect` or `error` cannot push (or is
    // failing to), so it is no owner: leaving the events for it would leave every
    // event on Google while reporting a clean disconnect. They are deleted as
    // before, which is safe either way: a sibling that recovers re-creates its
    // missing events on its next verify reconcile (`verifyExisting`). A
    // `disconnecting` sibling is tearing down too, and owns nothing.
    const ownedElsewhere = new Set<string>();
    for (const other of connections.value) {
      if (other.id === connectionId || other.status !== 'ok') continue;
      if (!isSameDestination(other, connection)) continue;
      for (const link of await getCalendarEventLinksForConnection(other.id)) {
        ownedElsewhere.add(remoteEventIdOf(link));
      }
    }

    let failed = 0;
    let forgotten = 0;
    let firstError: unknown = null;
    const tasks = links.map((link) => async () => {
      try {
        // Cleans up what beanies made, never what the family already had: an
        // imported link deletes nothing remotely and is simply forgotten.
        if (ownedElsewhere.has(remoteEventIdOf(link))) forgotten++;
        else await deleteRemoteEventForLink(client, connectionId, calendarId, link);
        await removeCalendarEventLinkById(connectionId, link.activityId);
      } catch (e) {
        // Keep the link; the connection stays 'disconnecting' and is retried on the
        // next open. Counted here, reported once below for the whole attempt.
        failed++;
        firstError ??= e;
      }
    });
    await runPooled(tasks, MAX_INFLIGHT);

    const allCleared = failed === 0;
    // ONE summary event per teardown attempt (never one per event), on the success
    // path too, so the failure RATE is measurable. Counts and a classified kind only:
    // never a calendar id, event id or email.
    if (allCleared) {
      logEvent({
        level: 'info',
        surface: 'calendar-sync',
        message: 'calendar disconnect teardown complete',
        context: {
          action: 'disconnect-teardown',
          detail: 'complete',
          count: links.length,
          ...(forgotten > 0 ? { kind: 'left-to-live-sibling' } : {}),
        },
      });
    } else {
      reportError({
        surface: 'calendar-sync',
        message: '[calendarSync] disconnect teardown left events behind; it will retry',
        error: firstError,
        severity: 'warning',
        context: {
          action: 'disconnect-teardown',
          detail: 'partial',
          count: failed,
          error_code: firstError instanceof CalendarApiError ? firstError.kind : 'unknown',
        },
      });
    }

    if (allCleared) {
      invalidGrantCounters.delete(connectionId);
      reconcileOutcomeGates.delete(connectionId);
      // Revoke the calendar grant so a disconnect doesn't leak a live token (#62)
      // — UNLESS a live Drive grant on the same account would die with it. The
      // skip is observable, never silent.
      releaseConnectionCredential(connection, 'disconnect');
      await removeCalendarConnection(connectionId);
    }
    return allCleared;
  }

  /**
   * A connection's calendar list from Google, or `null` when it cannot be read (the
   * list scope was dropped under granular consent, or the read failed; a failure is
   * reported). Never throws for a Google failure.
   */
  async function readCalendarList(
    connection: CalendarConnection
  ): Promise<CalendarSummary[] | null> {
    if (!providerFor(connection.provider).canListCalendars(connection.grantedScopes)) return null;
    try {
      return await clientFor(connection).listCalendars(connection.id);
    } catch (e) {
      reportError({
        surface: 'calendar-sync',
        message: '[calendarSync] listCalendars failed',
        error: e,
        severity: 'warning',
        context: {
          action: 'list-calendars',
          error_code: e instanceof CalendarApiError ? e.kind : 'unknown',
        },
      });
      return null;
    }
  }

  /** A connection's calendars (the import chooser). Falls back to a primary-only option if the
   *  calendarlist scope was dropped under granular consent or the read failed (no silent empty
   *  list). */
  async function listCalendarsFor(connectionId: string): Promise<CalendarSummary[]> {
    const connection = await supportedConnectionById(connectionId);
    if (!connection) return [];
    const calendars = await readCalendarList(connection);
    // Fallback option mirrors the stored id, so the chooser can still name it. (F9)
    if (!calendars) return primaryOnly(destinationCalendarOf(connection));
    // CalendarList returns the primary calendar's REAL id (the account email),
    // never the literal alias 'primary' — so a connection still defaulting to
    // 'primary' wouldn't match any option. Normalize it to the concrete primary id
    // (same calendar → no event churn). The alias is the provider's default id
    // (only Google stores one).
    if (connection.destinationCalendarId === providerFor(connection.provider).defaultCalendarId) {
      const primary = calendars.find((c) => c.primary);
      if (primary)
        await updateCalendarConnection(connectionId, { destinationCalendarId: primary.id });
    }
    return calendars;
  }

  /**
   * The destination calendar's name for its settings card, or `null` when it cannot
   * be known right now.
   *
   * A connection made in the add step stores the name it was chosen under
   * (`destinationCalendarName`), and that is returned without any Google read. Only a
   * LEGACY connection (made before the field existed) needs the list read; once it
   * resolves, the name is written back so the next open needs no read, and a
   * `'primary'` alias is normalized to the real id in the same write.
   *
   * ⚠️ Called only from the settings drawer while a member has it open: a write from
   * a person's own action, never an unattended one (#124, `takeAutoWrite`). Nothing
   * is written when the read fails or finds no match.
   */
  async function resolveDestinationName(connectionId: string): Promise<string | null> {
    const connection = await supportedConnectionById(connectionId);
    if (!connection) return null;
    if (connection.destinationCalendarName) return connection.destinationCalendarName;
    const calendars = await readCalendarList(connection);
    if (!calendars) return null;
    const destination = destinationCalendarOf(connection);
    // The provider's default id is an alias (Google's `'primary'`), never a listed id.
    const isDefaultAlias = destination === providerFor(connection.provider).defaultCalendarId;
    const match = isDefaultAlias
      ? calendars.find((c) => c.primary)
      : calendars.find((c) => c.id.toLowerCase() === destination.toLowerCase());
    if (!match?.summary) return null;
    try {
      await updateCalendarConnection(connectionId, {
        destinationCalendarName: match.summary,
        ...(isDefaultAlias ? { destinationCalendarId: match.id } : {}),
      });
    } catch (e) {
      // The name is still shown; it is simply read again on the next open.
      reportError({
        surface: 'calendar-sync',
        message: "[calendarSync] saving a connection's calendar name failed",
        error: e,
        severity: 'warning',
        context: { action: 'destination-name', error_code: 'write_failed' },
      });
    }
    return match.summary;
  }

  /**
   * Manual "Sync now" — full verify reconcile, bypassing the freshness skip.
   *
   * Read-only (#95 R5.28): refused up front with the one read-only toast, before any provider
   * call, and answered `'read_only'` so the caller adds no second message.
   */
  async function syncNow(connectionId?: string): Promise<SyncOutcome | 'read_only' | void> {
    if (refuseIfReadOnly('calendar-sync')) return 'read_only';
    if (connectionId) {
      return reconcileConnection(connectionId, { verifyExisting: true, force: true });
    }
    await reconcileAll({ verifyExisting: true, force: true });
  }

  // ── Triggers (registered only when the flag is on) ──────────────────────────

  /** The AUTOMATIC reconcile entry (poll, wake, and the edit-debounced push): never while the
   *  stores hold a projection snapshot, whose connection rows it would write back, and never
   *  while the family is read-only (#95 R5.28): every connection write would be refused, so the
   *  pass would push to the provider and then toast every five minutes. It resumes on its own
   *  at the next poll once the family is writable. `syncNow` (a person's tap) refuses itself. */
  function autoReconcile(opts: { verifyExisting: boolean }): Promise<void> {
    if (!storesAuthoritative.value) return Promise.resolve();
    if (skipWhileReadOnly('calendar-sync')) return Promise.resolve();
    return reconcileAll(opts);
  }

  function start(): void {
    if (started || !isFlagEnabled(FLAG)) return;
    started = true;

    // Periodic full verify reconcile + a verify pass on every become-visible.
    pollHandle = usePollWhileVisible(
      () => autoReconcile({ verifyExisting: true }),
      RECONCILE_POLL_MS,
      { fireImmediatelyOnVisible: true, surface: 'calendar-sync' }
    );
    // The open's first verify pass, when the immediate one above met a snapshot.
    stopAuthoritativeWatch = watch(
      () => storesAuthoritative.value,
      (ok) => {
        if (ok) void autoReconcile({ verifyExisting: true });
      }
    );

    // Activity edits → a fast, no-verify push (debounced to coalesce bulk edits).
    // Watch the ACTIVITY store specifically (not the doc-wide `docVersion`): the
    // reconcile's own writes touch `calendarConnections`, not `activities`, so they
    // can't re-trigger this — killing the self-loop and the cross-device ping-pong —
    // and unrelated mutations (photos/transactions/…) no longer wake the engine. (F1)
    const activityStore = useActivityStore();
    stopActivityWatch = watch(
      () => activityStore.activities,
      () => {
        if (editDebounce) clearTimeout(editDebounce);
        editDebounce = setTimeout(() => {
          // Through `autoReconcile`, which skips while read-only (R5.28).
          if (isVisible.value) void autoReconcile({ verifyExisting: false });
        }, EDIT_DEBOUNCE_MS);
      }
    );
  }

  function stop(): void {
    started = false;
    pollHandle?.stop();
    pollHandle = null;
    stopActivityWatch?.();
    stopActivityWatch = null;
    stopAuthoritativeWatch?.();
    stopAuthoritativeWatch = null;
    if (editDebounce) clearTimeout(editDebounce);
    editDebounce = null;
    // Reset module-level engine state so a new session/family starts clean (F7). The
    // provider clients are dropped by `resetCalendarClients()` in `resetStores` (#157).
    invalidGrantCounters.clear();
    reconcileErrorCounters.clear();
    reconcileOutcomeGates.clear();
    rejectedPushHashes.clear();
    deferredExceptionLogged.clear();
    resolveLogged.clear();
    straySweepAttemptAt.clear();
    refusedStrayAt.clear();
    invalidStoredLogged = false;
  }

  return {
    connections,
    reconnectNeededConnection,
    showCalendarReconnect,
    pendingConnect,
    beginConnect,
    listPendingCalendars,
    confirmConnect,
    abandonConnect,
    reconnect,
    applyUnifiedRefreshToken,
    resumeRedirectConnect,
    disconnect,
    listCalendarsFor,
    resolveDestinationName,
    calendarUses,
    syncNow,
    start,
    stop,
  };
});
