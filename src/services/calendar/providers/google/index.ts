// The Google Calendar provider module (#157). Registered in `../registry.ts`; every
// Google-specific piece of calendar sync is reached through this object.

import type { CalendarProviderModule } from '../types';
import { createGoogleCalendarClient, createGoogleTokenProvider } from './googleCalendarClient';
import { deterministicEventId, isDeterministicEventId } from './deterministicEventId';
import { revokeCalendarGrantGuarded } from './guardedRevoke';
import { hasCalendarListScope } from './grantScopes';
import { googleCalendarAuth } from './auth';

export const googleCalendarProvider: CalendarProviderModule = {
  id: 'google',
  // Google REST over the Google TokenProvider. The registry builds it once per session.
  client: () => createGoogleCalendarClient(createGoogleTokenProvider()),
  // Google's alias for the account's own calendar. Persisted as-is on connections, so a
  // connection made before a destination was chosen still says `'primary'`.
  defaultCalendarId: 'primary',
  releaseCredential: (input) => revokeCalendarGrantGuarded(input),
  canListCalendars: (grantedScopes) => hasCalendarListScope(grantedScopes),
  ownEventIds: { derive: deterministicEventId, isDerived: isDeterministicEventId },
  auth: googleCalendarAuth,
};
