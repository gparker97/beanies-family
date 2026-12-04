import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createGoogleCalendarClient } from '../googleCalendarClient';
import { CalendarApiError, type CalendarEventBody } from '@/services/calendar/CalendarClient';
import {
  googleErrorResponse,
  jsonResponse,
  makeThrowingTokenProvider,
  makeTokenProvider,
  recordingFetch,
} from '@/services/calendar/__tests__/googleFetchFake';
import { deterministicEventId } from '../deterministicEventId';

/** Minimal valid event body: the REST client doesn't inspect it. */
const BODY: CalendarEventBody = {
  summary: 'x',
  start: { date: '2026-06-10' },
  end: { date: '2026-06-11' },
  recurrence: [],
};

describe('googleCalendarClient authedFetch — 401 handling (F4)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('re-mints and retries once on a single 401, then succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(401))
      .mockResolvedValueOnce(jsonResponse(200, { id: 'evt' }));
    vi.stubGlobal('fetch', fetchMock);

    const { provider, getMints, invalidated } = makeTokenProvider();
    const client = createGoogleCalendarClient(provider);

    await expect(client.updateEvent('conn-1', 'primary', 'evt', BODY)).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getMints()).toBe(2); // re-minted after the cached token was invalidated
    expect(invalidated).toContain('conn-1');
  });

  it('throws a classified auth error when the 401 persists after the one-shot retry', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(401));
    vi.stubGlobal('fetch', fetchMock);

    const { provider } = makeTokenProvider();
    const client = createGoogleCalendarClient(provider);

    await expect(client.updateEvent('conn-1', 'primary', 'evt', BODY)).rejects.toMatchObject({
      kind: 'auth',
    });

    // Original attempt + one re-mint retry = 2 calls; no further retries for auth.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('classifies a CalendarApiError instance with the auth kind', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(401));
    vi.stubGlobal('fetch', fetchMock);

    const { provider } = makeTokenProvider();
    const client = createGoogleCalendarClient(provider);

    await client
      .updateEvent('conn-1', 'primary', 'evt', BODY)
      .then(() => {
        throw new Error('expected rejection');
      })
      .catch((e) => {
        expect(e).toBeInstanceOf(CalendarApiError);
        expect((e as CalendarApiError).kind).toBe('auth');
      });
  });
});

describe('googleCalendarClient authedFetch — mint-failure kind preservation (2026-07-08)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("surfaces a dead refresh token as 'auth' (not 'transient') and does NOT retry", async () => {
    // The token mint throws the classified auth error the real provider raises for
    // a revoked grant. Pre-fix this was clobbered to 'transient' and retried 3×,
    // hiding the reconnect signal from settleConnectionStatus.
    const authErr = new CalendarApiError(
      'auth',
      'token refresh failed: Token refresh failed: Token has been expired or revoked.'
    );
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { provider, getMints } = makeThrowingTokenProvider(authErr);
    const client = createGoogleCalendarClient(provider);

    await expect(client.updateEvent('conn-1', 'primary', 'evt', BODY)).rejects.toMatchObject({
      kind: 'auth',
    });

    // Exactly one mint attempt — a dead refresh token is not retried into life.
    expect(getMints()).toBe(1);
    // The request never reached the network (the mint failed first).
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries a 'transient' mint failure across the backoff budget, then throws 'transient'", async () => {
    vi.useFakeTimers();
    const transientErr = new CalendarApiError('transient', 'refresh proxy 503');
    const { provider, getMints } = makeThrowingTokenProvider(transientErr);
    const client = createGoogleCalendarClient(provider);

    const p = client.updateEvent('conn-1', 'primary', 'evt', BODY);
    const assertion = expect(p).rejects.toMatchObject({ kind: 'transient' });
    await vi.runAllTimersAsync();
    await assertion;

    // Initial attempt + 2 backoff retries (RETRY_BACKOFF_MS has length 2) = 3 mints.
    expect(getMints()).toBe(3);
  });

  it("wraps a raw network throw from fetch as 'transient' and retries (unchanged)", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockRejectedValue(new Error('network down'));
    vi.stubGlobal('fetch', fetchMock);

    const { provider } = makeTokenProvider(); // mint succeeds; fetch is what fails
    const client = createGoogleCalendarClient(provider);

    const p = client.updateEvent('conn-1', 'primary', 'evt', BODY);
    const assertion = expect(p).rejects.toMatchObject({ kind: 'transient' });
    await vi.runAllTimersAsync();
    await assertion;

    // Initial attempt + 2 backoff retries = 3 fetches for a raw network transient.
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe('googleCalendarClient authedFetch — HTTP 400 classification + reason capture (2026-08-29)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("classifies a 400 as 'invalid', never retries, and surfaces Google's reason", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(400, {
        error: {
          message: 'Invalid value for: recurrence',
          errors: [{ reason: 'invalidParameter' }],
        },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const { provider } = makeTokenProvider();
    const client = createGoogleCalendarClient(provider);

    await expect(client.cancelOccurrence('conn-1', 'primary', 'inst_1')).rejects.toMatchObject({
      kind: 'invalid',
      status: 400,
      message: expect.stringContaining('invalidParameter: Invalid value for: recurrence'),
    });

    // Deterministic rejection — retrying the same body is pointless.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a 400 whose body is unreadable still classifies 'invalid' with the bare status", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 400,
      ok: false,
      json: async () => {
        throw new Error('not json');
      },
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);

    const { provider } = makeTokenProvider();
    const client = createGoogleCalendarClient(provider);

    await expect(client.cancelOccurrence('conn-1', 'primary', 'inst_1')).rejects.toMatchObject({
      kind: 'invalid',
      message: 'Google Calendar HTTP 400',
    });
  });
});

describe('googleCalendarClient authedFetch — 403 is ambiguous (2026-09-13)', () => {
  // The defect this block exists for: Google Calendar answers THROTTLING with 403,
  // not 429. Classifying every 403 as 'forbidden' made a self-healing rate limit
  // terminal — no backoff retry, connection parked as `lastError: 'forbidden'`,
  // and a critical Slack page on the third consecutive poll.
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Run `fn` while auto-advancing timers, so the backoff delays resolve. */
  async function withTimers<T>(fn: () => Promise<T>): Promise<T> {
    const p = fn();
    await vi.runAllTimersAsync();
    return p;
  }

  const rateLimitBody = (reason: string) => ({
    error: { message: 'Rate Limit Exceeded', errors: [{ reason }] },
  });

  it.each(['rateLimitExceeded', 'userRateLimitExceeded'])(
    '🔴 classifies a 403 %s as rate_limited, and RETRIES it',
    async (reason) => {
      const { provider } = makeTokenProvider();
      const fetchMock = vi.fn(async () => jsonResponse(403, rateLimitBody(reason)));
      vi.stubGlobal('fetch', fetchMock);
      const client = createGoogleCalendarClient(provider);

      const err = await withTimers(() =>
        client.cancelOccurrence('c1', 'primary', 'inst_1').catch((e: unknown) => e)
      );
      expect(err).toBeInstanceOf(CalendarApiError);
      expect((err as CalendarApiError).kind).toBe('rate_limited');
      // 🔴 The backoff budget was spent — 'forbidden' is terminal and would be 1.
      expect(fetchMock).toHaveBeenCalledTimes(3);
    }
  );

  it.each(['quotaExceeded', 'dailyLimitExceeded'])(
    '🔴 classifies a 403 %s as rate_limited but does NOT retry it',
    async (reason) => {
      // Project-level quota: still a throttle (so it never parks the connection and
      // never pages) but the allowance cannot return inside a 2-second backoff, so
      // retrying spends two more guaranteed-futile requests against an already
      // exhausted SHARED quota — on every device, every poll.
      const { provider } = makeTokenProvider();
      const fetchMock = vi.fn(async () => jsonResponse(403, rateLimitBody(reason)));
      vi.stubGlobal('fetch', fetchMock);
      const client = createGoogleCalendarClient(provider);

      const err = await withTimers(() =>
        client.cancelOccurrence('c1', 'primary', 'inst_1').catch((e: unknown) => e)
      );
      expect((err as CalendarApiError).kind).toBe('rate_limited');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  );

  it('🔴 a 5xx is STILL retried, whatever reason its body carries', async () => {
    // Regression. Narrowing `isRetryable` by reason for every kind — not just
    // throttles — killed the backoff for all 5xx, because Google's 5xx bodies say
    // `reason: 'backendError'`, which is not a throttle reason. A routine backend
    // blip then failed the whole reconcile on the first attempt.
    const { provider } = makeTokenProvider();
    const fetchMock = vi.fn(async () =>
      jsonResponse(503, {
        error: { message: 'Backend Error', errors: [{ reason: 'backendError' }] },
      })
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = createGoogleCalendarClient(provider);

    const err = await withTimers(() =>
      client.cancelOccurrence('c1', 'primary', 'inst_1').catch((e: unknown) => e)
    );
    expect((err as CalendarApiError).kind).toBe('transient');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('a 5xx with an unreadable body is retried too', async () => {
    // Anti-vacuity: behaviour must not depend on whether the load balancer
    // answers with HTML or the API answers with JSON.
    const { provider } = makeTokenProvider();
    const fetchMock = vi.fn(
      async () =>
        ({
          status: 503,
          ok: false,
          json: async () => {
            throw new Error('not json');
          },
        }) as unknown as Response
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = createGoogleCalendarClient(provider);
    await withTimers(() =>
      client.cancelOccurrence('c1', 'primary', 'inst_1').catch((e: unknown) => e)
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('🔴 still classifies a PERMISSION 403 as forbidden, and does NOT retry', async () => {
    // The other half of the split. A dropped granular scope must stay terminal —
    // retrying it three times a poll helps nobody and hides the real problem.
    const { provider } = makeTokenProvider();
    const fetchMock = vi.fn(async () =>
      jsonResponse(403, {
        error: {
          message: 'Insufficient Permission',
          errors: [{ reason: 'insufficientPermissions' }],
        },
      })
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = createGoogleCalendarClient(provider);

    const err = await withTimers(() =>
      client.cancelOccurrence('c1', 'primary', 'inst_1').catch((e: unknown) => e)
    );
    expect((err as CalendarApiError).kind).toBe('forbidden');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to forbidden when the 403 body carries no readable reason', async () => {
    // Conservative default: an unparseable body keeps the pre-fix answer rather
    // than guessing "throttle" and retrying a genuine permission failure.
    const { provider } = makeTokenProvider();
    const fetchMock = vi.fn(
      async () =>
        ({
          status: 403,
          ok: false,
          json: async () => {
            throw new Error('not json');
          },
        }) as unknown as Response
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = createGoogleCalendarClient(provider);

    const err = await withTimers(() =>
      client.cancelOccurrence('c1', 'primary', 'inst_1').catch((e: unknown) => e)
    );
    expect((err as CalendarApiError).kind).toBe('forbidden');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps Google’s reason in the message either way', async () => {
    const { provider } = makeTokenProvider();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(403, rateLimitBody('rateLimitExceeded')))
    );
    const client = createGoogleCalendarClient(provider);
    const err = await withTimers(() =>
      client.cancelOccurrence('c1', 'primary', 'inst_1').catch((e: unknown) => e)
    );
    expect((err as Error).message).toContain('rateLimitExceeded: Rate Limit Exceeded');
  });
});

describe('googleCalendarClient listOccurrences: renders in the requested zone (2026-10-06)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends the `timeZone` query param, so instances come back in the family home zone', async () => {
    // Without it Google renders in the CALENDAR's zone, and an instance whose wall
    // clock differs from that zone has a date slice that never matches its occurrence.
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { items: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const client = createGoogleCalendarClient(makeTokenProvider().provider);

    await client.listOccurrences(
      'conn-1',
      'primary',
      'master',
      '2026-09-04T00:00:00Z',
      '2026-09-07T00:00:00Z',
      'Asia/Singapore'
    );

    const url = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(url.searchParams.get('timeZone')).toBe('Asia/Singapore');
  });
});

/**
 * Review round 3, T6: a 200 whose BODY never finishes arriving used to hang its
 * caller forever (only the fetch and the error body had a timeout), and with it the
 * view store's in-flight marker, so that calendar never read again while it looked
 * healthy. The body now shares the request's deadline and a stall is `transient`.
 */
describe('googleCalendarClient — a stalled response body (T6)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stalledOk(): Response {
    return { status: 200, ok: true, json: () => new Promise(() => {}) } as unknown as Response;
  }

  it("a 200 whose body never resolves rejects as 'transient' within the request deadline", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue(stalledOk());
    vi.stubGlobal('fetch', fetchMock);
    const client = createGoogleCalendarClient(makeTokenProvider().provider);

    const p = client.listCalendars('conn-1');
    const assertion = expect(p).rejects.toMatchObject({ kind: 'transient' });
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
    // The body read is the caller's, after authedFetch returned: never a retried attempt.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('the same for every paged read (the view read included)', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(stalledOk()));
    const client = createGoogleCalendarClient(makeTokenProvider().provider);

    const p = client.listEventTimes(
      'conn-1',
      'primary',
      '2026-06-10T00:00:00Z',
      '2026-06-11T00:00:00Z'
    );
    const assertion = expect(p).rejects.toBeInstanceOf(CalendarApiError);
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
  });

  it('a body that arrives in time is returned as before', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(200, { items: [{ id: 'a@b.com', summary: 'A', primary: true }] })
        )
    );
    const client = createGoogleCalendarClient(makeTokenProvider().provider);
    expect(await client.listCalendars('conn-1')).toEqual([
      { id: 'a@b.com', summary: 'A', primary: true, accessRole: undefined },
    ]);
  });
});

/**
 * The neutral push operations (#157) on the Google wire. The golden wire tests pin the
 * same bytes through the real stores; these pin each operation on its own.
 */
describe('googleCalendarClient neutral push operations (#157)', () => {
  const ACTIVITY_ID = '0e6f3b4a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
  const EVENT_ID = deterministicEventId(ACTIVITY_ID);
  const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('createEvent POSTs the derived id first, then the resource, and returns the id', async () => {
    const wire = recordingFetch(() => jsonResponse(200, {}));
    wire.install();
    const client = createGoogleCalendarClient(makeTokenProvider().provider);

    await expect(client.createEvent('c1', 'primary', ACTIVITY_ID, BODY)).resolves.toBe(EVENT_ID);
    expect(wire.requests).toEqual([
      {
        method: 'POST',
        url: EVENTS_URL,
        body:
          `{"id":"${EVENT_ID}","summary":"x","start":{"date":"2026-06-10"},` +
          '"end":{"date":"2026-06-11"},"recurrence":[],' +
          '"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}',
      },
    ]);
  });

  it('createEvent on a 409 PATCHes the same resource, resurrecting the reserved id', async () => {
    const wire = recordingFetch((r) =>
      r.method === 'POST'
        ? googleErrorResponse(409, 'duplicate', 'The requested identifier already exists.')
        : jsonResponse(200, {})
    );
    wire.install();
    const client = createGoogleCalendarClient(makeTokenProvider().provider);

    await expect(client.createEvent('c1', 'primary', ACTIVITY_ID, BODY)).resolves.toBe(EVENT_ID);
    expect(wire.requests.map((r) => [r.method, r.url])).toEqual([
      ['POST', EVENTS_URL],
      ['PATCH', `${EVENTS_URL}/${EVENT_ID}`],
    ]);
    expect(wire.requests[1]!.body).toBe(
      '{"summary":"x","start":{"date":"2026-06-10"},"end":{"date":"2026-06-11"},' +
        '"recurrence":[],"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}'
    );
  });

  it('createEvent rethrows any other failure without a PATCH', async () => {
    const wire = recordingFetch(() => googleErrorResponse(400, 'invalid', 'Invalid value'));
    wire.install();
    const client = createGoogleCalendarClient(makeTokenProvider().provider);

    await expect(client.createEvent('c1', 'primary', ACTIVITY_ID, BODY)).rejects.toMatchObject({
      kind: 'invalid',
    });
    expect(wire.requests.map((r) => r.method)).toEqual(['POST']);
  });

  it('createEvent refuses a blank activity id before any request', async () => {
    const wire = recordingFetch(() => jsonResponse(200, {}));
    wire.install();
    const client = createGoogleCalendarClient(makeTokenProvider().provider);

    await expect(client.createEvent('c1', 'primary', '  ', BODY)).rejects.toThrow(
      'deterministicEventId'
    );
    expect(wire.requests).toEqual([]);
  });

  it('updateEvent PATCHes the event and throws not_found when it is gone', async () => {
    const wire = recordingFetch(() => googleErrorResponse(404, 'notFound', 'Not Found'));
    wire.install();
    const client = createGoogleCalendarClient(makeTokenProvider().provider);

    await expect(client.updateEvent('c1', 'primary', 'evt', BODY)).rejects.toMatchObject({
      kind: 'not_found',
    });
    expect(wire.requests.map((r) => [r.method, r.url])).toEqual([['PATCH', `${EVENTS_URL}/evt`]]);
  });

  it('cancel, update and restore of one occurrence PATCH the instance id', async () => {
    const wire = recordingFetch(() => jsonResponse(200, {}));
    wire.install();
    const client = createGoogleCalendarClient(makeTokenProvider().provider);
    const { recurrence: _none, ...occurrence } = BODY;

    await client.cancelOccurrence('c1', 'primary', 'inst_1');
    await client.updateOccurrence('c1', 'primary', 'inst_1', occurrence);
    await client.restoreOccurrence('c1', 'primary', 'inst_1', occurrence);

    const instanceBody =
      '{"summary":"x","start":{"date":"2026-06-10"},"end":{"date":"2026-06-11"},' +
      '"reminders":{"useDefault":false,"overrides":[]},"status":"confirmed"}';
    expect(wire.requests).toEqual([
      { method: 'PATCH', url: `${EVENTS_URL}/inst_1`, body: '{"status":"cancelled"}' },
      { method: 'PATCH', url: `${EVENTS_URL}/inst_1`, body: instanceBody },
      { method: 'PATCH', url: `${EVENTS_URL}/inst_1`, body: instanceBody },
    ]);
  });
});
