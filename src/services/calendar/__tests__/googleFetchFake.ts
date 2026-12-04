// Shared test helper (NOT a spec: no `.test`/`.spec` suffix, so vitest ignores it).
//
// The one fake for the Google Calendar client's two seams: the `TokenProvider` it is
// built over, and the global `fetch` it calls. The Google client tests and the golden
// wire test (`src/stores/__tests__/calendarGoogleWire.golden.test.ts`) build on it, so
// every Google test fakes the wire the same way.
//
// `recordingFetch` records each request as `{ method, url, body }`, the URL in full
// (query included) and the body as the RAW string the client sent. Compare the string,
// never parsed JSON: a change of key order is a change on the wire.

import { vi } from 'vitest';
import type { TokenProvider } from '../providers/google/googleCalendarClient';

/** A token provider that mints a fresh token on each call and records invalidations. */
export function makeTokenProvider() {
  let mints = 0;
  const invalidated: string[] = [];
  const provider: TokenProvider = {
    async getAccessToken() {
      mints++;
      return `token-${mints}`;
    },
    invalidate(connectionId: string) {
      invalidated.push(connectionId);
    },
  };
  return { provider, getMints: () => mints, invalidated };
}

/** A token provider whose mint always throws `err`, counting mint attempts. */
export function makeThrowingTokenProvider(err: unknown) {
  let mints = 0;
  const provider: TokenProvider = {
    async getAccessToken() {
      mints++;
      throw err;
    },
    invalidate() {},
  };
  return { provider, getMints: () => mints };
}

/** A `Response` stand-in with a JSON body (the only parts of a response the client reads). */
export function jsonResponse(status: number, body: unknown = {}): Response {
  return { status, ok: status >= 200 && status < 300, json: async () => body } as Response;
}

/**
 * Google's error body (the shape `extractGoogleError` reads): the first `errors[]` entry
 * carries the `reason` that separates a throttle from a refusal.
 */
export function googleErrorBody(code: number, reason: string, message: string) {
  return {
    error: {
      code,
      message,
      errors: [{ domain: 'global', reason, message }],
    },
  };
}

/** A non-2xx Google response carrying {@link googleErrorBody}. */
export function googleErrorResponse(code: number, reason: string, message: string): Response {
  return jsonResponse(code, googleErrorBody(code, reason, message));
}

/** One request as the client sent it. `body` is absent when the request had none. */
export interface RecordedRequest {
  method: string;
  /** The full URL, query string included. */
  url: string;
  /** The raw body string, never re-serialized. */
  body?: string;
}

export type FetchResponder = (request: RecordedRequest) => Response | Promise<Response>;

/**
 * A `fetch` that records every request and answers through `respond`. Call `install()`
 * to put it on the global; undo with `vi.unstubAllGlobals()` (`restoreAllMocks` does not).
 */
export function recordingFetch(respond: FetchResponder) {
  const requests: RecordedRequest[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const request: RecordedRequest = { method: init.method ?? 'GET', url };
    if (typeof init.body === 'string') request.body = init.body;
    else if (init.body !== undefined && init.body !== null) request.body = String(init.body);
    requests.push(request);
    return respond(request);
  });
  return {
    fetch: fetchMock,
    requests,
    install(): void {
      vi.stubGlobal('fetch', fetchMock);
    },
  };
}
