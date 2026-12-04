// The Google `CalendarCredentialAuth` (#157): the consent methods the stores reach through
// `authFor('google')`, so they never import `calendarAuth`, `googleAuth` or `googleRevoke`
// themselves. One `beginConsent` serves the four consent starts (sync connect and
// reconnect, view connect and reconnect) and one `completeRedirect` the two redirect
// resumes.

import { getGoogleAccountEmail, shouldUseRedirectAuth } from '@/services/google/googleAuth';
import { logTokenLifecycle } from '@/services/google/googleRevoke';
import {
  completeCalendarRedirectAuth,
  connectGoogleCalendar,
  startCalendarRedirectAuth,
} from './calendarAuth';
import type { CalendarCredentialAuth } from '../types';

export const googleCalendarAuth: CalendarCredentialAuth = {
  usesRedirect: () => shouldUseRedirectAuth(),

  suggestedLoginHint: () => getGoogleAccountEmail() ?? undefined,

  /**
   * On a redirect surface (PWA, iOS, native) hand off and resolve `redirecting` (on web
   * the page navigates away first, so it never resolves); otherwise run the popup.
   *
   * ⚠️ No `await` before `connectGoogleCalendar`: the popup must open inside the tap's
   * user activation. This function's first statement decides the surface and the popup
   * branch calls straight through.
   */
  async beginConsent({ kind, mode, loginHint, returnPath }) {
    if (shouldUseRedirectAuth()) {
      await startCalendarRedirectAuth(returnPath, loginHint, mode, kind);
      return { status: 'redirecting' };
    }
    return connectGoogleCalendar({ loginHint, kind });
  },

  completeRedirect: (kind) => completeCalendarRedirectAuth(kind),

  logMint: (trigger) =>
    logTokenLifecycle({ grant: 'calendar', op: 'mint', outcome: 'ok', trigger }),
};
