// Pure formatter: a beanies activity → the Google event description body.
//
// Google events have only date/time/title/description, so beanies' richer fields
// (who's going, pickup/drop-off, instructor, fees, notes) are packed into a clean,
// human-readable description block (#32 Requirement 3), followed by a "Synced from
// beanies.family" marker + a deep link back into the app (Requirement 4).
//
// SECURITY GUARD (#32 Pass 4): the description carries ONLY user-authored activity
// fields + the marker + the deep link. NOTHING system-generated (tokens, internal
// ids beyond the deep link, flags) is ever emitted. `notes`/`instructorContact`
// are user-authored free-text and acceptable — the user owns the target calendar.

import type { FamilyActivity } from '@/types/models';
import { normalizeAssignees } from '@/utils/assignees';
import { ENTITY_DEEP_LINKS, entityDeepLink } from '@/utils/entityDeepLink';

export interface EventDescriptionContext {
  /** Resolve a member id → display name (returns undefined for unknown ids). */
  memberName: (memberId: string) => string | undefined;
  /** App origin for the deep link, e.g. `https://app.beanies.family` (caller supplies `location.origin`). */
  appOrigin: string;
}

const MARKER = 'Synced from beanies.family';

/** Build an absolute in-app URL for "open this activity in beanies". */
function activityAppUrl(activityId: string, appOrigin: string): string {
  const { path, query } = entityDeepLink('activity', activityId);
  const qs = new URLSearchParams(query).toString();
  const origin = appOrigin.replace(/\/$/, '');
  return qs ? `${origin}${path}?${qs}` : `${origin}${path}`;
}

/** Resolve a list of member ids to a comma-joined name string (skips unknowns). */
function names(ids: string[], resolve: (id: string) => string | undefined): string {
  return ids
    .map(resolve)
    .filter((n): n is string => !!n && n.trim().length > 0)
    .join(', ');
}

/**
 * Format the description body. Pure. Lines are only added for fields that are
 * present, so a sparse activity yields a short description (just the marker + link).
 */
export function buildEventDescription(
  activity: FamilyActivity,
  ctx: EventDescriptionContext
): string {
  const { memberName, appOrigin } = ctx;
  const lines: string[] = [];

  const attending = names(normalizeAssignees(activity), memberName);
  if (attending) lines.push(`Who's going: ${attending}`);

  if (activity.dropoffMemberId) {
    const n = memberName(activity.dropoffMemberId);
    if (n) lines.push(`Drop-off: ${n}`);
  }
  if (activity.pickupMemberId) {
    const n = memberName(activity.pickupMemberId);
    if (n) lines.push(`Pick-up: ${n}`);
  }

  if (activity.instructorName) {
    const contact = activity.instructorContact ? ` (${activity.instructorContact})` : '';
    lines.push(`Instructor: ${activity.instructorName}${contact}`);
  }

  if (typeof activity.feeAmount === 'number' && activity.feeAmount > 0) {
    const currency = activity.feeCurrency ? ` ${activity.feeCurrency}` : '';
    const schedule =
      activity.feeSchedule && activity.feeSchedule !== 'none' ? ` (${activity.feeSchedule})` : '';
    lines.push(`Cost: ${activity.feeAmount}${currency}${schedule}`);
  }

  if (activity.link && activity.link.trim()) {
    lines.push(`Link: ${activity.link.trim()}`);
  }

  if (activity.notes && activity.notes.trim()) {
    if (lines.length > 0) lines.push('');
    lines.push(activity.notes.trim());
  }

  // Marker + deep link, always last, separated by a blank line.
  if (lines.length > 0) lines.push('');
  lines.push(MARKER);
  lines.push(activityAppUrl(activity.id, appOrigin));

  return lines.join('\n');
}

export const SYNCED_MARKER = MARKER;

/**
 * The activity id in the footer {@link buildEventDescription} writes, or null. The inverse
 * of that footer, so an imported event beanies itself pushed can be recognised by its notes
 * (plan 2026-12-09 section 5): the LAST two non-empty lines must be the marker and then the
 * activity link. Any origin is accepted (dev, prod and self-hosted footers differ); the path
 * and parameter come from `ENTITY_DEEP_LINKS.activity`, the same table the builder reads.
 * Pure. A text that merely mentions the marker or a link elsewhere is not a match.
 */
export function activityIdFromSyncedDescription(description: string | undefined): string | null {
  if (!description) return null;
  const lines = description
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2 || lines[lines.length - 2] !== MARKER) return null;
  let url: URL;
  try {
    url = new URL(lines[lines.length - 1]!);
  } catch {
    // Not a URL is the answer to the question ("is this our footer?"), not a failure.
    return null;
  }
  const { path, param } = ENTITY_DEEP_LINKS.activity;
  if (url.pathname !== path) return null;
  return url.searchParams.get(param) || null;
}

/**
 * The footer's activity id when the footer parses AND `activityIds` holds it, else null.
 * One definition of "beanies pushed this, for an activity this family has" (plan 2026-12-13
 * section 1), shared by both imports and the stray sweep. A footer naming an activity
 * outside the set may come from another pod pushing to the same calendar, so it is no match.
 * Pure.
 */
export function syncedActivityIdIn(
  description: string | undefined | null,
  activityIds: ReadonlySet<string>
): string | null {
  const id = activityIdFromSyncedDescription(description ?? undefined);
  return id !== null && activityIds.has(id) ? id : null;
}
