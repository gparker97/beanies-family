/* global process */
import { describe, it, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';

// Store original fetch
const originalFetch = globalThis.fetch;

// Helper to build API Gateway v2 event
function makeEvent({
  method = 'POST',
  path = '/oauth/google/token',
  body = {},
  origin = 'https://beanies.family',
} = {}) {
  return {
    rawPath: path,
    requestContext: { http: { method } },
    headers: { origin },
    body: JSON.stringify(body),
  };
}

function parseResponse(result) {
  return {
    ...result,
    parsedBody: typeof result.body === 'string' ? JSON.parse(result.body) : result.body,
  };
}

describe('OAuth Lambda handler', () => {
  let handler;

  beforeEach(async () => {
    // Set env vars before importing
    process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
    process.env.CORS_ORIGIN = 'https://beanies.family,http://localhost:5173';

    // Fresh import each test (dynamic import with cache bust)
    const mod = await import(`../index.mjs?t=${Date.now()}-${Math.random()}`);
    handler = mod.handler;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.CORS_ORIGIN;
  });

  describe('method validation', () => {
    it('returns 405 for GET requests', async () => {
      const event = makeEvent({ method: 'GET' });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 405);
      assert.equal(res.parsedBody.error, 'Method not allowed');
    });

    it('returns 204 for OPTIONS preflight', async () => {
      const event = makeEvent({ method: 'OPTIONS' });
      const res = await handler(event);
      assert.equal(res.statusCode, 204);
    });
  });

  describe('provider validation', () => {
    it('returns 400 for unsupported provider', async () => {
      const event = makeEvent({ path: '/oauth/dropbox/token' });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.match(res.parsedBody.error, /Unsupported provider/);
    });

    it('returns 400 for unsupported action', async () => {
      const event = makeEvent({ path: '/oauth/google/revoke' });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.match(res.parsedBody.error, /Unsupported action/);
    });

    it('returns 400 for invalid path', async () => {
      const event = makeEvent({ path: '/invalid' });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
    });
  });

  describe('POST /oauth/google/token', () => {
    it('returns 400 when code is missing', async () => {
      const event = makeEvent({
        body: {
          code_verifier: 'v',
          redirect_uri: 'https://beanies.family/oauth/callback',
          client_id: 'cid',
        },
      });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.match(res.parsedBody.error, /code/);
    });

    it('exchanges WITHOUT code_verifier (confidential client) — and still sends client_secret', async () => {
      // The iOS web redirect omits the PKCE verifier (it can't survive
      // bounce-tracking storage clearing); the confidential proxy secures the
      // code via client_secret. See ADR-026 amendment (2026-06-20).
      globalThis.fetch = mock.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'ya29.access', token_type: 'Bearer', expires_in: 3600 }),
      }));
      const event = makeEvent({
        body: {
          code: 'c',
          redirect_uri: 'https://beanies.family/oauth/callback',
          client_id: 'cid',
        },
      });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 200);
      const fetchBody = globalThis.fetch.mock.calls[0].arguments[1].body;
      assert.ok(
        fetchBody.includes('client_secret=test-secret'),
        'client_secret must always be attached'
      );
      assert.ok(!fetchBody.includes('code_verifier='), 'no verifier forwarded when none was sent');
    });

    it('returns 400 when redirect_uri is missing', async () => {
      const event = makeEvent({
        body: { code: 'c', code_verifier: 'v', client_id: 'cid' },
      });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.match(res.parsedBody.error, /redirect_uri/);
    });

    it('returns 400 when client_id is missing', async () => {
      const event = makeEvent({
        body: {
          code: 'c',
          code_verifier: 'v',
          redirect_uri: 'https://beanies.family/oauth/callback',
        },
      });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.match(res.parsedBody.error, /client_id/);
    });

    it('returns 400 for disallowed redirect_uri', async () => {
      const event = makeEvent({
        body: {
          code: 'c',
          code_verifier: 'v',
          redirect_uri: 'https://evil.com/callback',
          client_id: 'cid',
        },
      });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.match(res.parsedBody.error, /redirect_uri/);
    });

    it('exchanges code for tokens via Google', async () => {
      const mockTokenResponse = {
        access_token: 'ya29.access',
        refresh_token: '1//refresh',
        expires_in: 3600,
        token_type: 'Bearer',
        scope: 'drive.file userinfo.email',
      };

      globalThis.fetch = mock.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => mockTokenResponse,
      }));

      const event = makeEvent({
        body: {
          code: 'auth-code-123',
          code_verifier: 'verifier-abc',
          redirect_uri: 'https://beanies.family/oauth/callback',
          client_id: 'my-client-id',
        },
      });

      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 200);
      assert.equal(res.parsedBody.access_token, 'ya29.access');
      assert.equal(res.parsedBody.refresh_token, '1//refresh');

      // Verify fetch was called with correct params
      const fetchCall = globalThis.fetch.mock.calls[0];
      assert.equal(fetchCall.arguments[0], 'https://oauth2.googleapis.com/token');
      const fetchBody = fetchCall.arguments[1].body;
      assert.ok(fetchBody.includes('client_secret=test-secret'));
      assert.ok(fetchBody.includes('code=auth-code-123'));
      assert.ok(fetchBody.includes('code_verifier=verifier-abc'));
      assert.ok(fetchBody.includes('grant_type=authorization_code'));
    });

    it('forwards Google error responses', async () => {
      globalThis.fetch = mock.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({ error: 'invalid_grant', error_description: 'Code expired' }),
      }));

      const event = makeEvent({
        body: {
          code: 'expired-code',
          code_verifier: 'v',
          redirect_uri: 'https://beanies.family/oauth/callback',
          client_id: 'cid',
        },
      });

      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.equal(res.parsedBody.error, 'invalid_grant');
    });
  });

  describe('POST /oauth/google/refresh', () => {
    it('returns 400 when refresh_token is missing', async () => {
      const event = makeEvent({
        path: '/oauth/google/refresh',
        body: { client_id: 'cid' },
      });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.match(res.parsedBody.error, /refresh_token/);
    });

    it('returns 400 when client_id is missing', async () => {
      const event = makeEvent({
        path: '/oauth/google/refresh',
        body: { refresh_token: 'rt' },
      });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.match(res.parsedBody.error, /client_id/);
    });

    it('refreshes access token via Google', async () => {
      const mockRefreshResponse = {
        access_token: 'ya29.new-access',
        expires_in: 3600,
        token_type: 'Bearer',
      };

      globalThis.fetch = mock.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => mockRefreshResponse,
      }));

      const event = makeEvent({
        path: '/oauth/google/refresh',
        body: {
          refresh_token: '1//my-refresh-token',
          client_id: 'my-client-id',
        },
      });

      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 200);
      assert.equal(res.parsedBody.access_token, 'ya29.new-access');

      // Verify fetch was called correctly
      const fetchCall = globalThis.fetch.mock.calls[0];
      const fetchBody = fetchCall.arguments[1].body;
      assert.ok(fetchBody.includes('grant_type=refresh_token'));
      assert.ok(fetchBody.includes('client_secret=test-secret'));
      assert.ok(fetchBody.includes('refresh_token=1%2F%2Fmy-refresh-token'));
    });

    it('forwards Google error on invalid refresh token', async () => {
      globalThis.fetch = mock.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({ error: 'invalid_grant', error_description: 'Token revoked' }),
      }));

      const event = makeEvent({
        path: '/oauth/google/refresh',
        body: { refresh_token: 'revoked-token', client_id: 'cid' },
      });

      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.equal(res.parsedBody.error, 'invalid_grant');
    });
  });

  describe('CORS', () => {
    it('sets correct CORS headers for allowed origin', async () => {
      const event = makeEvent({ method: 'OPTIONS', origin: 'https://beanies.family' });
      const res = await handler(event);
      assert.equal(res.headers['Access-Control-Allow-Origin'], 'https://beanies.family');
      assert.ok(res.headers['Access-Control-Allow-Methods'].includes('POST'));
    });

    it('sets correct CORS headers for localhost', async () => {
      const event = makeEvent({ method: 'OPTIONS', origin: 'http://localhost:5173' });
      const res = await handler(event);
      assert.equal(res.headers['Access-Control-Allow-Origin'], 'http://localhost:5173');
    });

    it('omits CORS headers for disallowed origin', async () => {
      const event = makeEvent({ method: 'OPTIONS', origin: 'https://evil.com' });
      const res = await handler(event);
      assert.equal(res.headers['Access-Control-Allow-Origin'], undefined);
    });

    it('sets Vary: Origin when CORS headers are emitted', async () => {
      const event = makeEvent({ method: 'OPTIONS', origin: 'https://beanies.family' });
      const res = await handler(event);
      assert.equal(res.headers['Vary'], 'Origin');
    });

    it('omits Vary: Origin when no CORS headers are emitted', async () => {
      const event = makeEvent({ method: 'OPTIONS', origin: 'https://evil.com' });
      const res = await handler(event);
      assert.equal(res.headers['Vary'], undefined);
    });
  });

  describe('Cache-Control', () => {
    it('sets Cache-Control: no-store on success responses', async () => {
      globalThis.fetch = mock.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'a', refresh_token: 'r' }),
      }));
      const event = makeEvent({
        body: {
          code: 'c',
          code_verifier: 'v',
          redirect_uri: 'https://beanies.family/oauth/callback',
          client_id: 'cid',
        },
      });
      const res = await handler(event);
      assert.equal(res.headers['Cache-Control'], 'no-store');
    });

    it('sets Cache-Control: no-store on 4xx responses', async () => {
      const event = makeEvent({ method: 'GET' });
      const res = await handler(event);
      assert.equal(res.headers['Cache-Control'], 'no-store');
    });

    it('sets Cache-Control: no-store on OPTIONS preflight', async () => {
      const event = makeEvent({ method: 'OPTIONS', origin: 'https://beanies.family' });
      const res = await handler(event);
      assert.equal(res.headers['Cache-Control'], 'no-store');
    });
  });

  describe('origin enforcement on POST', () => {
    it('returns 403 forbidden_origin when Origin header is not allowlisted', async () => {
      const event = makeEvent({
        origin: 'https://evil.com',
        body: {
          code: 'c',
          code_verifier: 'v',
          redirect_uri: 'https://beanies.family/oauth/callback',
          client_id: 'cid',
        },
      });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 403);
      assert.equal(res.parsedBody.error, 'forbidden_origin');
    });

    it('allows POSTs with no Origin header (server-to-server / curl)', async () => {
      globalThis.fetch = mock.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'a' }),
      }));
      const event = {
        rawPath: '/oauth/google/token',
        requestContext: { http: { method: 'POST' } },
        headers: {},
        body: JSON.stringify({
          code: 'c',
          code_verifier: 'v',
          redirect_uri: 'https://beanies.family/oauth/callback',
          client_id: 'cid',
        }),
      };
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 200);
    });
  });

  describe('redirect URI auto-derivation from CORS_ORIGIN', () => {
    it('accepts redirect_uri derived from each allowed origin', async () => {
      // CORS_ORIGIN in beforeEach is 'https://beanies.family,http://localhost:5173'
      // so both <origin>/oauth/callback paths must be accepted.
      globalThis.fetch = mock.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'a' }),
      }));

      for (const origin of ['https://beanies.family', 'http://localhost:5173']) {
        const event = makeEvent({
          origin,
          body: {
            code: 'c',
            code_verifier: 'v',
            redirect_uri: `${origin}/oauth/callback`,
            client_id: 'cid',
          },
        });
        const res = parseResponse(await handler(event));
        assert.equal(res.statusCode, 200, `expected 200 for ${origin}`);
      }
    });

    it('rejects redirect_uri whose origin is not in CORS_ORIGIN', async () => {
      const event = makeEvent({
        origin: 'https://beanies.family',
        body: {
          code: 'c',
          code_verifier: 'v',
          redirect_uri: 'https://other.example.com/oauth/callback',
          client_id: 'cid',
        },
      });
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.match(res.parsedBody.error, /redirect_uri/);
    });
  });

  // Native (Capacitor) Google sign-in (ADR-029): the WebView origin is
  // `https://localhost` and the redirect is a fixed App Link, not
  // `<origin>/oauth/callback`. Both must be allowlisted server-side.
  describe('native (Capacitor) — ADR-029', () => {
    const NATIVE_ORIGIN = 'https://localhost';
    const NATIVE_REDIRECT = 'https://beanies.family/oauth/native';
    let nativeHandler;

    beforeEach(async () => {
      process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
      process.env.CORS_ORIGIN = 'https://beanies.family,https://localhost';
      process.env.NATIVE_REDIRECT_URIS = NATIVE_REDIRECT;
      const mod = await import(`../index.mjs?t=${Date.now()}-${Math.random()}-native`);
      nativeHandler = mod.handler;
    });

    afterEach(() => {
      delete process.env.NATIVE_REDIRECT_URIS;
    });

    it('emits CORS headers for the native WebView origin (https://localhost)', async () => {
      const res = await nativeHandler(makeEvent({ method: 'OPTIONS', origin: NATIVE_ORIGIN }));
      assert.equal(res.statusCode, 204);
      assert.equal(res.headers['Access-Control-Allow-Origin'], NATIVE_ORIGIN);
    });

    it('does NOT 403 a token POST from the native origin', async () => {
      globalThis.fetch = mock.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'a', expires_in: 3600, token_type: 'Bearer' }),
      }));
      const res = parseResponse(
        await nativeHandler(
          makeEvent({
            origin: NATIVE_ORIGIN,
            body: {
              code: 'c',
              code_verifier: 'v',
              redirect_uri: NATIVE_REDIRECT,
              client_id: 'cid',
            },
          })
        )
      );
      assert.notEqual(res.statusCode, 403);
      assert.equal(res.statusCode, 200);
    });

    it('accepts the native App Link redirect_uri', async () => {
      globalThis.fetch = mock.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }),
      }));
      const res = parseResponse(
        await nativeHandler(
          makeEvent({
            origin: NATIVE_ORIGIN,
            body: {
              code: 'c',
              code_verifier: 'v',
              redirect_uri: NATIVE_REDIRECT,
              client_id: 'cid',
            },
          })
        )
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.parsedBody.access_token, 'a');
    });

    it('still rejects the native redirect_uri when NATIVE_REDIRECT_URIS is unset (web-only self-host unchanged)', async () => {
      process.env.CORS_ORIGIN = 'https://beanies.family,https://localhost';
      delete process.env.NATIVE_REDIRECT_URIS;
      const mod = await import(`../index.mjs?t=${Date.now()}-${Math.random()}-noNative`);
      const res = parseResponse(
        await mod.handler(
          makeEvent({
            origin: NATIVE_ORIGIN,
            body: {
              code: 'c',
              code_verifier: 'v',
              redirect_uri: NATIVE_REDIRECT,
              client_id: 'cid',
            },
          })
        )
      );
      assert.equal(res.statusCode, 400);
      assert.match(res.parsedBody.error, /redirect_uri/);
    });
  });

  // Stale-file protection, plan 2026-12-11 R1: the app version floor. Settings are read at
  // module load, so each case imports a fresh copy with its own env.
  describe('app version floor (R1)', () => {
    const TOKEN_BODY = {
      code: 'c',
      code_verifier: 'v',
      redirect_uri: 'https://beanies.family/oauth/callback',
      client_id: 'cid',
    };
    const REFRESH_BODY = { refresh_token: 'rt', client_id: 'cid' };
    let logSpy;
    let errorSpy;

    async function load(env) {
      process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
      process.env.CORS_ORIGIN = 'https://beanies.family';
      Object.assign(process.env, env);
      return import(`../index.mjs?t=${Date.now()}-${Math.random()}-floor`);
    }

    function okGoogle() {
      globalThis.fetch = mock.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'a', expires_in: 3600, token_type: 'Bearer' }),
      }));
    }

    const lines = (spy) => spy.mock.calls.map((c) => String(c.arguments[0]));
    const versionLines = (spy) => lines(spy).filter((l) => l.startsWith('[oauth] app_version'));
    const fieldsOf = (line) => JSON.parse(line.slice(line.indexOf('{')));

    beforeEach(() => {
      logSpy = mock.method(console, 'log', () => {});
      errorSpy = mock.method(console, 'error', () => {});
      okGoogle();
    });

    afterEach(() => {
      logSpy.mock.restore();
      errorSpy.mock.restore();
      delete process.env.OAUTH_MIN_APP_VERSION;
      delete process.env.OAUTH_MIN_APP_VERSION_ENFORCE;
    });

    describe('floor unset (self-host default): nothing changes', () => {
      it('issues tokens on both actions with no version, and logs nothing about versions', async () => {
        const mod = await load({});
        const t = await mod.handler(makeEvent({ body: TOKEN_BODY }));
        const r = await mod.handler(
          makeEvent({ path: '/oauth/google/refresh', body: REFRESH_BODY })
        );
        assert.equal(t.statusCode, 200);
        assert.equal(r.statusCode, 200);
        assert.equal(globalThis.fetch.mock.calls.length, 2);
        assert.deepEqual(versionLines(logSpy), []);
        assert.deepEqual(versionLines(errorSpy), []);
      });

      it('ignores enforce when no floor is set', async () => {
        const mod = await load({ OAUTH_MIN_APP_VERSION_ENFORCE: 'true' });
        const res = await mod.handler(makeEvent({ body: TOKEN_BODY }));
        assert.equal(res.statusCode, 200);
        assert.deepEqual(versionLines(logSpy), []);
      });

      it('never forwards app_version to Google', async () => {
        const mod = await load({});
        await mod.handler(makeEvent({ body: { ...TOKEN_BODY, app_version: '1.9.0' } }));
        const sent = globalThis.fetch.mock.calls[0].arguments[1].body;
        assert.ok(!sent.includes('app_version'), sent);
      });
    });

    describe('report-only (floor set, enforce not exactly "true")', () => {
      for (const enforce of [undefined, 'false', 'TRUE', '1', 'yes']) {
        it(`enforce=${enforce}: a below-floor request still gets its token and is logged`, async () => {
          const env = { OAUTH_MIN_APP_VERSION: '1.9' };
          if (enforce !== undefined) env.OAUTH_MIN_APP_VERSION_ENFORCE = enforce;
          const mod = await load(env);
          const res = await mod.handler(
            makeEvent({ body: { ...TOKEN_BODY, app_version: '1.8.2' } })
          );
          assert.equal(res.statusCode, 200);
          assert.equal(globalThis.fetch.mock.calls.length, 1);
          const logged = versionLines(logSpy);
          assert.equal(logged.length, 1);
          assert.ok(logged[0].startsWith(`${mod.APP_VERSION_WOULD_REFUSE_PREFIX} `));
          assert.deepEqual(fieldsOf(logged[0]), {
            action: 'token',
            reason: 'below',
            version: '1.8.2',
            floor: '1.9',
            origin: 'https://beanies.family',
          });
        });
      }

      it('logs a missing version as reason "missing" on the refresh action', async () => {
        const mod = await load({ OAUTH_MIN_APP_VERSION: '1.9' });
        const res = await mod.handler(
          makeEvent({ path: '/oauth/google/refresh', body: REFRESH_BODY })
        );
        assert.equal(res.statusCode, 200);
        const [line] = versionLines(logSpy);
        assert.equal(fieldsOf(line).reason, 'missing');
        assert.equal(fieldsOf(line).action, 'refresh');
        assert.equal(fieldsOf(line).version, null);
      });
    });

    describe('enforce exactly "true"', () => {
      const ENFORCED = { OAUTH_MIN_APP_VERSION: '1.9', OAUTH_MIN_APP_VERSION_ENFORCE: 'true' };

      const refused = [
        ['missing', undefined],
        ['missing (empty string)', ''],
        ['below', '1.8.2'],
        ['below (revision of an older base)', '1.8R9'],
        ['unreadable (suffix)', '1.9-beta'],
        ['unreadable (leading zero)', '01.9'],
        ['unreadable (number, not a string)', 1.9],
        ['unreadable (junk)', 'x'.repeat(500)],
      ];
      for (const [label, version] of refused) {
        for (const [action, path, body] of [
          ['token', '/oauth/google/token', TOKEN_BODY],
          ['refresh', '/oauth/google/refresh', REFRESH_BODY],
        ]) {
          it(`${action}: refuses ${label} with 426 before calling Google`, async () => {
            const mod = await load(ENFORCED);
            const sent = version === undefined ? body : { ...body, app_version: version };
            const res = parseResponse(await mod.handler(makeEvent({ path, body: sent })));
            assert.equal(res.statusCode, 426);
            assert.equal(globalThis.fetch.mock.calls.length, 0, 'Google must not be called');
            assert.deepEqual(res.parsedBody, {
              error: 'app_update_required',
              error_description: mod.APP_UPDATE_REQUIRED_DESCRIPTION,
            });
            // CORS headers ride the refusal, so the browser can read its body.
            assert.equal(res.headers['Access-Control-Allow-Origin'], 'https://beanies.family');
            assert.equal(res.headers['Cache-Control'], 'no-store');
            const logged = versionLines(logSpy);
            assert.equal(logged.length, 1);
            assert.ok(logged[0].startsWith(`${mod.ALARMING_PREFIXES.appVersionRefused} `));
            const fields = fieldsOf(logged[0]);
            assert.equal(fields.action, action);
            // The raw value is logged, truncated, never trusted.
            if (typeof version === 'string' && version.length > 32) {
              assert.equal(fields.version.length, 32);
            }
          });
        }
      }

      for (const version of ['1.9', '1.9.0', '1.9R1', '1.10', '2.0', ' 1.9 ']) {
        it(`issues tokens to ${JSON.stringify(version)} (at or above the floor) and logs nothing`, async () => {
          const mod = await load(ENFORCED);
          const res = await mod.handler(
            makeEvent({ body: { ...TOKEN_BODY, app_version: version } })
          );
          assert.equal(res.statusCode, 200);
          assert.equal(globalThis.fetch.mock.calls.length, 1);
          assert.deepEqual(versionLines(logSpy), []);
        });
      }
    });

    describe('a floor that is not a version fails OPEN', () => {
      for (const floor of ['1.x', 'latest', '01.9', '1.9.0.1']) {
        it(`floor=${JSON.stringify(floor)}: tokens are issued, and the error logs once per cold start`, async () => {
          const mod = await load({
            OAUTH_MIN_APP_VERSION: floor,
            OAUTH_MIN_APP_VERSION_ENFORCE: 'true',
          });
          const a = await mod.handler(makeEvent({ body: TOKEN_BODY }));
          const b = await mod.handler(
            makeEvent({ path: '/oauth/google/refresh', body: REFRESH_BODY })
          );
          assert.equal(a.statusCode, 200);
          assert.equal(b.statusCode, 200);
          const errs = versionLines(errorSpy);
          assert.equal(errs.length, 1, 'once per cold start, not per request');
          assert.ok(errs[0].startsWith(`${mod.ALARMING_PREFIXES.appVersionFloorInvalid} `));
          assert.deepEqual(versionLines(logSpy), []);
        });
      }
    });

    describe('the refusal wording', () => {
      // Spike S2 (2026-12-11): every substring 0.9.6R1, 0.9.9R6 or 1.8.2 matches a failure
      // message on, each of which would make an installed build delete its refresh token,
      // reroute the failure, or swallow it as a cancellation. A literal copy, so dropping an entry
      // from the Lambda's list is a reviewed diff here too.
      const S2_BANNED = [
        'invalid_grant',
        'expired or revoked',
        'silent refresh failed',
        'token refresh failed',
        'timed out',
        'timeout',
        'AbortError',
        'Failed to fetch',
        'Load failed',
        'NetworkError',
        'fetch',
        'network',
        'HTTP 4',
        'HTTP 5',
        'OAuth refresh failed',
        'cancel',
        'dismiss',
        'popup',
        'user_cancel',
        'access_denied',
        'unsupported_grant_type',
        'unauthorized_client',
        'invalid_request',
        'invalid_client',
        'invalid_scope',
        'admin_policy_enforced',
        'org_internal',
        'JSON',
        'not a google account',
        'no google account',
        'invitee',
        'invalid email',
        'not found',
        'offline',
        'connect',
        'dynamically imported module',
        'ResizeObserver loop',
        'indexed',
        'database',
      ];

      it('the exported banned list is exactly the S2 list', async () => {
        const mod = await load({});
        assert.deepEqual([...mod.REFUSAL_BANNED_SUBSTRINGS], S2_BANNED);
        assert.equal(S2_BANNED.length, 39);
        assert.ok(Object.isFrozen(mod.REFUSAL_BANNED_SUBSTRINGS));
      });

      it('contains none of them, both sides lowercased', async () => {
        const mod = await load({});
        const description = mod.APP_UPDATE_REQUIRED_DESCRIPTION.toLowerCase();
        for (const banned of S2_BANNED) {
          assert.ok(
            !description.includes(banned.toLowerCase()),
            `the refusal must not contain "${banned}"`
          );
        }
      });

      it('has no digits (the HTTP status and 5xx matchers)', async () => {
        const mod = await load({});
        assert.doesNotMatch(mod.APP_UPDATE_REQUIRED_DESCRIPTION, /\d/);
      });

      it('is the S2 wording, plain language under 200 characters', async () => {
        const mod = await load({});
        assert.equal(
          mod.APP_UPDATE_REQUIRED_DESCRIPTION,
          "This version of beanies.family is too old to save your family's data safely. Please reload the page or update the app to keep saving."
        );
        assert.ok(mod.APP_UPDATE_REQUIRED_DESCRIPTION.length < 200);
        assert.equal(mod.APP_UPDATE_REQUIRED_ERROR, 'app_update_required');
      });

      it('keeps the phrase old builds match on inside what their truncation leaves', async () => {
        // Old builds keep `Token refresh failed: <description>` cut at 120 characters, so only
        // the first 98 characters of the description survive.
        const mod = await load({});
        assert.equal(mod.APP_UPDATE_REQUIRED_PHRASE, 'too old to save');
        const at = mod.APP_UPDATE_REQUIRED_DESCRIPTION.indexOf(mod.APP_UPDATE_REQUIRED_PHRASE);
        assert.ok(at >= 0);
        assert.ok(at + mod.APP_UPDATE_REQUIRED_PHRASE.length <= 98);
      });
    });
  });

  describe('error handling', () => {
    it('returns 400 for invalid JSON body', async () => {
      const event = {
        rawPath: '/oauth/google/token',
        requestContext: { http: { method: 'POST' } },
        headers: { origin: 'https://beanies.family' },
        body: 'not-json',
      };
      const res = parseResponse(await handler(event));
      assert.equal(res.statusCode, 400);
      assert.match(res.parsedBody.error, /Invalid JSON/);
    });
  });
});
