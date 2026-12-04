// The remote event ids beanies itself put on a calendar (view-only calendars plan
// 2026-11-17, A4). Pure.
//
// Two sources, because neither alone is complete:
//  - the DERIVED id of every activity, for every provider whose event ids beanies
//    chooses (`rules`, from `ownEventIdRules()`; Google: `deterministicEventId`). That is
//    what a push creates, so an event is recognised even before its link has synced;
//  - every link's remote event id (`remoteEventIdOf`), which is where an ADOPTED event
//    (the family's own event, patched in place by the one-time import), an EXTERNAL
//    imported event, or an event a provider named itself really lives. Its id is not
//    derived, so the first source never matches it.
//
// Used by the clash nudge (so an activity never clashes with its own pushed copy), by
// the view-only store (so a calendar shown view only never doubles an event beanies
// already shows as an activity) and by the calendar file import. An exception link's id
// is an occurrence handle of a series beanies pushed, which is beanies-origin too.
//
// Pure on purpose: the rules come in as a parameter, so this module never imports the
// registry (and through it a provider's client).

import type { CalendarEventLink } from '@/types/models';
import type { OwnEventIds } from '@/services/calendar/providers/types';
import { remoteEventIdOf } from './linkOwnership';

/**
 * Every remote event id that is beanies-origin for these activities and links.
 *
 * A rule's `derive` throws on a blank or corrupt activity id. That id is skipped (it
 * cannot match any event) and handed to `onInvalid` once, so the caller can report it;
 * this function stays free of any reporter.
 */
export function beaniesEventIds(
  activityIds: Iterable<string>,
  eventLinks: Iterable<Pick<CalendarEventLink, 'googleEventId'>>,
  rules: readonly OwnEventIds[],
  onInvalid?: (activityId: string, error: unknown) => void
): Set<string> {
  const ids = new Set<string>();
  for (const activityId of activityIds) {
    let failure: { error: unknown } | null = null;
    for (const rule of rules) {
      try {
        ids.add(rule.derive(activityId));
      } catch (e) {
        failure ??= { error: e };
      }
    }
    if (failure) onInvalid?.(activityId, failure.error);
  }
  for (const link of eventLinks) {
    const id = remoteEventIdOf(link);
    if (id) ids.add(id);
  }
  return ids;
}
