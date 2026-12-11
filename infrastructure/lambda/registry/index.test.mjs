/* global process */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';
import {
  LEDGER_TTL_MS,
  MAX_LOC_LENGTH,
  MAX_ORIGIN_LOG_LENGTH,
  reduceOrigin,
  reduceUserAgent,
} from './events.mjs';
import { formatLeaverMessage } from './slack.mjs';

// --- Mock the DynamoDB client (keep util-dynamodb's marshall/unmarshall real) ---
const sendMock = vi.fn();

vi.mock('@aws-sdk/client-dynamodb', () => {
  class Command {
    constructor(input) {
      this.input = input;
    }
  }
  return {
    DynamoDBClient: class DynamoDBClient {
      send(command) {
        return sendMock(command);
      }
    },
    GetItemCommand: class GetItemCommand extends Command {},
    PutItemCommand: class PutItemCommand extends Command {},
    DeleteItemCommand: class DeleteItemCommand extends Command {},
    // The create-time inference Query (#125). Its handler cases live in index.signup.test.mjs.
    QueryCommand: class QueryCommand extends Command {},
  };
});

const API_KEY = 'test-key';
const FAMILY_ID = '11111111-2222-4333-8444-555555555555';
const BILLING_TABLE = 'billing-prod';
const BILLING_DEV_TABLE = 'billing-sandbox';

let handler;

/**
 * Every live-row GET logs the `entitlement_computed` soak line (with no billing env it still
 * computes `beta` and logs). Silence it for the whole file; the entitlement block asserts on it
 * through this spy, which is fresh per test.
 */
let logSpy;
beforeEach(() => {
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => logSpy.mockRestore());

beforeAll(async () => {
  process.env.TABLE_NAME = 'registry-prod';
  process.env.DEV_TABLE_NAME = 'registry-dev';
  process.env.REGISTRY_API_KEY = API_KEY;
  // The app origin stays FIRST: `getHeaders` falls back to the first entry. The site and the dev
  // origin are allowlisted so the keyless `POST /events` route (#121) can be driven from both;
  // www mirrors the terraform `cors_origins` entry (the site also serves on www).
  process.env.CORS_ORIGIN =
    'https://app.beanies.family,https://beanies.family,https://www.beanies.family,http://localhost:5173';
  process.env.DEV_ORIGINS = 'http://localhost:5173';
  process.env.EVENTS_TABLE_NAME = 'events-prod';
  process.env.EVENTS_DEV_TABLE_NAME = 'events-dev';
  ({ handler } = await import('./index.mjs'));
});

/**
 * Drive a PUT through the handler. `existing` is the row already in the table
 * (null = first write); `headers` are merged over the default key + app origin.
 * Returns the unmarshalled Item the handler tried to Put.
 */
async function put(body, existing = null, headers = {}) {
  sendMock.mockReset();
  sendMock.mockImplementation((command) => {
    const kind = command.constructor.name;
    if (kind === 'GetItemCommand') {
      return Promise.resolve({ Item: existing ? marshall(existing) : undefined });
    }
    // PutItemCommand / DeleteItemCommand
    return Promise.resolve({});
  });

  const res = await handler({
    headers: { 'x-api-key': API_KEY, origin: 'https://app.beanies.family', ...headers },
    pathParameters: { familyId: FAMILY_ID },
    requestContext: { http: { method: 'PUT' } },
    body: JSON.stringify(body),
  });

  const putCall = sendMock.mock.calls.find((c) => c[0].constructor.name === 'PutItemCommand');
  const item = putCall ? unmarshall(putCall[0].input.Item) : null;
  return { res, item };
}

describe('registry PUT — lastLoginAt (server-stamped, login-gated)', () => {
  beforeEach(() => vi.useRealTimers());

  it('stamps today (date-only) when isLoginEvent is true', async () => {
    const { res, item } = await put({ provider: 'local', isLoginEvent: true });
    expect(res.statusCode).toBe(200);
    expect(item.lastLoginAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // date-only slice of the same clock read that stamps updatedAt
    expect(item.lastLoginAt).toBe(item.updatedAt.slice(0, 10));
  });

  it('preserves the existing lastLoginAt when isLoginEvent is false', async () => {
    const { item } = await put(
      { provider: 'local', isLoginEvent: false },
      { createdAt: '2026-01-01T00:00:00.000Z', lastLoginAt: '2026-06-01' }
    );
    expect(item.lastLoginAt).toBe('2026-06-01');
  });

  it('preserves the existing lastLoginAt when isLoginEvent is omitted (older client)', async () => {
    const { item } = await put({ provider: 'local' }, { lastLoginAt: '2026-05-05' });
    expect(item.lastLoginAt).toBe('2026-05-05');
  });

  it('yields null lastLoginAt for a non-login first write with no prior row', async () => {
    const { item } = await put({ provider: 'local' });
    expect(item.lastLoginAt).toBeNull();
  });

  it('never persists the transient isLoginEvent flag', async () => {
    const { item } = await put({ provider: 'local', isLoginEvent: true });
    expect(item).not.toHaveProperty('isLoginEvent');
  });
});

describe('registry PUT — signupPlatform (stamped at row creation, never moved)', () => {
  it('stamps the platform on a genuine signup write', async () => {
    const { res, item } = await put({
      provider: 'local',
      signupPlatform: 'ios',
      isSignupEvent: true,
    });
    expect(res.statusCode).toBe(200);
    expect(item.signupPlatform).toBe('ios');
  });

  it('does NOT stamp a first write that is not a signup', async () => {
    // The disconnect/reconnect hole: `syncStore.disconnect()` DELETES the row,
    // so an ordinary reconnect arrives with no prior row. Row existence is
    // therefore not a usable proxy for "this is a signup".
    const { item } = await put({ provider: 'local', signupPlatform: 'web' });
    expect(item.signupPlatform).toBeNull();
  });

  it('never relabels an iOS family that reconnects from a browser after a disconnect', async () => {
    // Full sequence: created on iOS, row deleted by disconnect, reconnected from
    // the web. Even if that reconnect claimed to be a signup, there is no stored
    // value to preserve — so the honest outcome is UNKNOWN, never `web`.
    const { item } = await put({ provider: 'google_drive', signupPlatform: 'web' });
    expect(item.signupPlatform).toBeNull();
  });

  it('does NOT move when a later write comes from a different platform', async () => {
    const { item } = await put(
      { provider: 'local', signupPlatform: 'web' },
      { createdAt: '2026-01-01T00:00:00.000Z', signupPlatform: 'ios' }
    );
    expect(item.signupPlatform).toBe('ios');
  });

  it('does NOT move even if a later write claims to be a signup', async () => {
    const { item } = await put(
      { provider: 'local', signupPlatform: 'web', isSignupEvent: true },
      { createdAt: '2026-01-01T00:00:00.000Z', signupPlatform: 'android' }
    );
    expect(item.signupPlatform).toBe('android');
  });

  it('never stamps a PRE-EXISTING row retroactively', async () => {
    // The regression this field's `existingRaw` keying exists to prevent: every
    // row created before this shipped has no signupPlatform, and the ordinary
    // `existing.x ?? body.x` write-once idiom would relabel each one with
    // whichever device wrote next. Absent must stay absent (= unknown).
    const { item } = await put(
      { provider: 'local', signupPlatform: 'web' },
      { createdAt: '2026-06-01T00:00:00.000Z', ownerEmail: 'a@b.com' }
    );
    expect(item.signupPlatform).toBeNull();
  });

  it('rejects a value outside the vocabulary (permanent field, so it is guarded)', async () => {
    const { res, item } = await put({
      provider: 'local',
      signupPlatform: 'windows-phone',
      isSignupEvent: true,
    });
    expect(res.statusCode).toBe(200);
    expect(item.signupPlatform).toBeNull();
  });

  it('rejects a non-string value', async () => {
    const { item } = await put({
      provider: 'local',
      signupPlatform: { evil: true },
      isSignupEvent: true,
    });
    expect(item.signupPlatform).toBeNull();
  });

  it('yields null when an older client omits it entirely', async () => {
    const { item } = await put({ provider: 'local', isSignupEvent: true });
    expect(item.signupPlatform).toBeNull();
  });

  it('never persists the transient isSignupEvent flag', async () => {
    const { item } = await put({ provider: 'local', signupPlatform: 'web', isSignupEvent: true });
    expect(item).not.toHaveProperty('isSignupEvent');
  });
});

/**
 * Shared fixture strings. These are the EXACT literals of `ATTRIBUTION_FIXTURES` in
 * `src/utils/__tests__/attribution.test.ts` (the TS twin's test). They cannot be imported (a
 * Lambda is its own zip and its tests stay inside it); keep both copies identical so a value-rule
 * change on one side of the twin fails the other.
 */
const ATTRIBUTION_FIXTURES = {
  tooLong: 'a'.repeat(101),
  maxLen: 'a'.repeat(100),
  script: '<script>alert(1)</script>',
  padded: '  sg-pilot-oct26  ',
  mrkdwn: 'x_y~z:1',
  backtick: 'a`b',
};

const TAG = {
  utm_source: 'chatgpt',
  utm_medium: 'cpc',
  utm_campaign: 'sg-pilot-oct26',
  utm_content: 'calm-ad1',
  utm_term: 'family-planner',
  campaign_id: 'c1',
  ad_group_id: 'g1',
  ad_id: 'a1',
  oppref: 'opp.123',
};

/** Every `attribution_dropped` line the last call logged, parsed. */
function attributionDrops() {
  return logSpy.mock.calls
    .map((c) => {
      try {
        return JSON.parse(c[0]);
      } catch {
        return null;
      }
    })
    .filter((l) => l?.msg === 'attribution_dropped');
}

describe('registry PUT — attribution (stamped at signup, never moved, validated per field)', () => {
  const FAMILY_HASH = createHash('sha256').update(FAMILY_ID).digest('hex');

  it('stamps the full tag on a genuine signup write', async () => {
    const { res, item } = await put({ provider: 'local', attribution: TAG, isSignupEvent: true });
    expect(res.statusCode).toBe(200);
    expect(item.attribution).toEqual(TAG);
    expect(attributionDrops()).toEqual([]);
  });

  it('stores a fresh object, never the request body', async () => {
    // Only the allowlisted keys are copied out: the stored map has no path back to the input.
    const tag = { utm_source: 'chatgpt', evil: 'x' };
    const { item } = await put({ provider: 'local', attribution: tag, isSignupEvent: true });
    expect(item.attribution).toEqual({ utm_source: 'chatgpt' });
  });

  it('does NOT stamp a first write that is not a signup', async () => {
    const { item } = await put({ provider: 'local', attribution: TAG });
    expect(item.attribution).toBeNull();
  });

  it('does NOT move when a later write sends a different tag', async () => {
    const { item } = await put(
      { provider: 'local', attribution: { utm_source: 'reddit' } },
      { createdAt: '2026-01-01T00:00:00.000Z', attribution: TAG }
    );
    expect(item.attribution).toEqual(TAG);
  });

  it('does NOT move even if a later write claims to be a signup', async () => {
    const { item } = await put(
      { provider: 'local', attribution: { utm_source: 'reddit' }, isSignupEvent: true },
      { createdAt: '2026-01-01T00:00:00.000Z', attribution: TAG }
    );
    expect(item.attribution).toEqual(TAG);
  });

  it('survives a later PUT that omits it (the whole-item PutItem re-emits it)', async () => {
    const { item } = await put(
      { provider: 'local', isLoginEvent: true },
      { createdAt: '2026-01-01T00:00:00.000Z', attribution: TAG }
    );
    expect(item.attribution).toEqual(TAG);
  });

  it('never stamps a PRE-EXISTING row retroactively', async () => {
    const { item } = await put(
      { provider: 'local', attribution: TAG },
      { createdAt: '2026-06-01T00:00:00.000Z', ownerEmail: 'a@b.com' }
    );
    expect(item.attribution).toBeNull();
  });

  it.each([
    ['an array', ['chatgpt']],
    ['a string', 'utm_source=chatgpt'],
    ['a number', 42],
    ['a boolean', true],
  ])('stores null for %s and logs one not-object drop', async (_label, value) => {
    const { res, item } = await put({ provider: 'local', attribution: value, isSignupEvent: true });
    expect(res.statusCode).toBe(200);
    expect(item.attribution).toBeNull();
    expect(attributionDrops()).toEqual([
      { msg: 'attribution_dropped', family_id_hash: FAMILY_HASH, reason: 'not-object' },
    ]);
  });

  it('stores null with NO log when an older client omits it', async () => {
    const { item } = await put({ provider: 'local', isSignupEvent: true });
    expect(item.attribution).toBeNull();
    expect(attributionDrops()).toEqual([]);
  });

  it('stores null with NO log when the client sends null', async () => {
    const { item } = await put({ provider: 'local', attribution: null, isSignupEvent: true });
    expect(item.attribution).toBeNull();
    expect(attributionDrops()).toEqual([]);
  });

  it('drops an unknown key silently and keeps its valid siblings', async () => {
    // A newer client with an added key must not be nulled (or log) on an older Lambda.
    const { item } = await put({
      provider: 'local',
      attribution: { utm_source: 'chatgpt', utm_future: 'x', ref: 'INVITE' },
      isSignupEvent: true,
    });
    expect(item.attribution).toEqual({ utm_source: 'chatgpt' });
    expect(attributionDrops()).toEqual([]);
  });

  it('validates each shared fixture per field, logging only the drops', async () => {
    const { tooLong, maxLen, script, padded, mrkdwn, backtick } = ATTRIBUTION_FIXTURES;
    const { item } = await put({
      provider: 'local',
      attribution: {
        utm_source: tooLong,
        utm_medium: script,
        utm_campaign: padded,
        utm_content: mrkdwn,
        ad_id: backtick,
        campaign_id: 12345,
        oppref: maxLen,
      },
      isSignupEvent: true,
    });
    expect(item.attribution).toEqual({
      utm_campaign: 'sg-pilot-oct26', // trimmed
      utm_content: mrkdwn, // _ ~ : are inside the set
      oppref: maxLen, // exactly 100 is allowed
    });
    const drops = attributionDrops();
    expect(drops).toEqual(
      expect.arrayContaining([
        {
          msg: 'attribution_dropped',
          family_id_hash: FAMILY_HASH,
          key: 'utm_source',
          reason: 'too-long',
        },
        {
          msg: 'attribution_dropped',
          family_id_hash: FAMILY_HASH,
          key: 'utm_medium',
          reason: 'bad-charset',
        },
        {
          msg: 'attribution_dropped',
          family_id_hash: FAMILY_HASH,
          key: 'ad_id',
          reason: 'bad-charset',
        },
        {
          msg: 'attribution_dropped',
          family_id_hash: FAMILY_HASH,
          key: 'campaign_id',
          reason: 'not-string',
        },
      ])
    );
    expect(drops).toHaveLength(4);
    // The rejected value never reaches the log (it is arbitrary client input).
    expect(JSON.stringify(drops)).not.toContain('script');
  });

  it('drops an empty-after-trim value as bad-charset', async () => {
    const { item } = await put({
      provider: 'local',
      attribution: { utm_source: 'chatgpt', utm_term: '   ' },
      isSignupEvent: true,
    });
    expect(item.attribution).toEqual({ utm_source: 'chatgpt' });
    expect(attributionDrops()).toEqual([
      {
        msg: 'attribution_dropped',
        family_id_hash: FAMILY_HASH,
        key: 'utm_term',
        reason: 'bad-charset',
      },
    ]);
  });

  it('stores null when every field is invalid', async () => {
    const { item } = await put({
      provider: 'local',
      attribution: { utm_source: ATTRIBUTION_FIXTURES.script, utm_medium: null },
      isSignupEvent: true,
    });
    expect(item.attribution).toBeNull();
    expect(attributionDrops().map((d) => d.reason)).toEqual(['bad-charset', 'not-string']);
  });

  it('stores null for an empty object, with no log', async () => {
    const { item } = await put({ provider: 'local', attribution: {}, isSignupEvent: true });
    expect(item.attribution).toBeNull();
    expect(attributionDrops()).toEqual([]);
  });

  it('never validates (or logs) on a write that cannot stamp', async () => {
    await put({ provider: 'local', attribution: 'junk', isLoginEvent: true });
    expect(attributionDrops()).toEqual([]);
  });

  it('never persists the transient isSignupEvent flag', async () => {
    const { item } = await put({ provider: 'local', attribution: TAG, isSignupEvent: true });
    expect(item).not.toHaveProperty('isSignupEvent');
  });
});

describe('registry PUT — beanpodSizeKb (client value, preserve-on-omit, guarded)', () => {
  it('stores a rounded non-negative number', async () => {
    const { item } = await put({ provider: 'local', beanpodSizeKb: 34.7 });
    expect(item.beanpodSizeKb).toBe(35);
  });

  it('preserves the existing value when omitted', async () => {
    const { item } = await put({ provider: 'local' }, { beanpodSizeKb: 128 });
    expect(item.beanpodSizeKb).toBe(128);
  });

  it('ignores a negative value (preserves existing) and still returns 200', async () => {
    const { res, item } = await put(
      { provider: 'local', beanpodSizeKb: -5 },
      { beanpodSizeKb: 64 }
    );
    expect(res.statusCode).toBe(200);
    expect(item.beanpodSizeKb).toBe(64);
  });

  it('ignores a non-numeric value (preserves existing)', async () => {
    const { item } = await put({ provider: 'local', beanpodSizeKb: 'huge' }, { beanpodSizeKb: 12 });
    expect(item.beanpodSizeKb).toBe(12);
  });

  it('yields null when omitted with no prior row', async () => {
    const { item } = await put({ provider: 'local' });
    expect(item.beanpodSizeKb).toBeNull();
  });
});

describe('registry PUT — memberCount (client roster size, preserve-on-omit, guarded)', () => {
  it('stores a rounded positive integer and refreshes on later writes', async () => {
    const first = await put({ provider: 'local', memberCount: 4 });
    expect(first.item.memberCount).toBe(4);
    const grown = await put({ provider: 'local', memberCount: 5 }, { memberCount: 4 });
    expect(grown.item.memberCount).toBe(5);
  });

  it('preserves the existing value when omitted (older client)', async () => {
    const { item } = await put({ provider: 'local' }, { memberCount: 3 });
    expect(item.memberCount).toBe(3);
  });

  it('ignores zero and negative values (a family always has at least one member)', async () => {
    const { res, item } = await put({ provider: 'local', memberCount: 0 }, { memberCount: 2 });
    expect(res.statusCode).toBe(200);
    expect(item.memberCount).toBe(2);
  });

  it('ignores a non-numeric value (preserves existing)', async () => {
    const { item } = await put({ provider: 'local', memberCount: 'many' }, { memberCount: 6 });
    expect(item.memberCount).toBe(6);
  });

  it('yields null when omitted with no prior row', async () => {
    const { item } = await put({ provider: 'local' });
    expect(item.memberCount).toBeNull();
  });
});

describe('registry PUT — backward compatibility', () => {
  it('preserves createdAt and does not disturb unrelated fields', async () => {
    const { item } = await put(
      { provider: 'google_drive', isLoginEvent: true, beanpodSizeKb: 40 },
      { createdAt: '2025-12-25T00:00:00.000Z', ownerEmail: 'a@b.com', country: 'SG' }
    );
    expect(item.createdAt).toBe('2025-12-25T00:00:00.000Z');
    expect(item.ownerEmail).toBe('a@b.com');
    expect(item.country).toBe('SG');
  });
});

describe('registry PUT — canonical-pointer guard', () => {
  const OWNER = { ownerEmail: 'owner@example.com', provider: 'google_drive', fileId: 'ORIGINAL' };

  it('accepts the pointer when the row has no ownerEmail (legacy row falls open)', async () => {
    const { res, item } = await put(
      { provider: 'google_drive', fileId: 'NEW', ownerEmail: 'anyone@example.com' },
      { provider: 'google_drive', fileId: 'ORIGINAL' }
    );
    expect(item.fileId).toBe('NEW');
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
  });

  it('accepts the pointer from the registered owner', async () => {
    const { res, item } = await put(
      { provider: 'google_drive', fileId: 'MOVED', ownerEmail: 'owner@example.com' },
      OWNER
    );
    expect(item.fileId).toBe('MOVED');
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
  });

  it('accepts the owner despite case/whitespace drift in the profile email', async () => {
    // ownerEmail comes from a user-editable member profile — drift must never
    // lock the real owner out of re-pointing their own pod.
    const { item } = await put(
      { provider: 'google_drive', fileId: 'MOVED', ownerEmail: '  Owner@Example.COM ' },
      OWNER
    );
    expect(item.fileId).toBe('MOVED');
  });

  it('REFUSES the pointer from a non-owner and preserves the original', async () => {
    // The incident: a member device re-homed onto a private copy and repointed
    // the family's canonical row at it.
    const { res, item } = await put(
      { provider: 'google_drive', fileId: 'MEMBER-PRIVATE-COPY', ownerEmail: 'member@example.com' },
      OWNER
    );
    expect(item.fileId).toBe('ORIGINAL');
    expect(item.provider).toBe('google_drive');
    expect(JSON.parse(res.body).pointerAccepted).toBe(false);
  });

  it('REFUSES the pointer when the writer sends no ownerEmail at all', async () => {
    const { item } = await put({ provider: 'local', fileId: null }, OWNER);
    expect(item.fileId).toBe('ORIGINAL');
    expect(item.provider).toBe('google_drive');
  });

  it('still records member activity and metadata on a refused pointer write', async () => {
    // The guard protects the pointer only — member logins must keep stamping
    // lastLoginAt, or families with an inactive owner read as dormant.
    const { item } = await put(
      {
        provider: 'local',
        ownerEmail: 'member@example.com',
        isLoginEvent: true,
        country: 'SG',
        beanpodSizeKb: 42,
      },
      OWNER
    );
    expect(item.lastLoginAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(item.country).toBe('SG');
    expect(item.beanpodSizeKb).toBe(42);
    expect(item.fileId).toBe('ORIGINAL'); // …but the pointer did not move
  });

  it('makes ownerEmail genuinely write-once', async () => {
    // Previously `body.ownerEmail ?? existing.ownerEmail` let the last writer
    // win, which is how a re-homed device could take over the row.
    const { item } = await put(
      { provider: 'google_drive', ownerEmail: 'member@example.com' },
      OWNER
    );
    expect(item.ownerEmail).toBe('owner@example.com');
  });

  it('preserves familyName when a write omits it', async () => {
    const { item } = await put(
      { provider: 'local', ownerEmail: 'owner@example.com' },
      {
        ...OWNER,
        familyName: 'The Brambleworth Beanies',
      }
    );
    expect(item.familyName).toBe('The Brambleworth Beanies');
  });
});

describe('registry PUT — pointer guard treats a no-op write as accepted', () => {
  const OWNER = {
    ownerEmail: 'owner@example.com',
    provider: 'google_drive',
    fileId: 'ORIGINAL',
    displayPath: 'Family.beanpod',
  };

  it('accepts a non-owner write that does not change the pointer', async () => {
    // The common case: a member re-picks the family's CORRECT file, or simply
    // logs in and echoes the pointer back. Reporting these as refused would page
    // the team on every normal member recovery and drown the real signal.
    const { res, item } = await put(
      {
        provider: 'google_drive',
        fileId: 'ORIGINAL',
        displayPath: 'Family.beanpod',
        ownerEmail: 'member@example.com',
        isLoginEvent: true,
      },
      OWNER
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
    expect(item.fileId).toBe('ORIGINAL');
  });

  it('still refuses a non-owner write that WOULD move the pointer', async () => {
    const { res, item } = await put(
      {
        provider: 'google_drive',
        fileId: 'MEMBER-PRIVATE-COPY',
        displayPath: 'Family-abc.beanpod',
        ownerEmail: 'member@example.com',
      },
      OWNER
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(false);
    expect(item.fileId).toBe('ORIGINAL');
  });
});

describe('registry PUT — pointer authority is ownerMemberId, not the editable email', () => {
  const M_OWNER = 'member-owner-uuid';
  const M_OTHER = 'member-other-uuid';
  const ROW = {
    ownerEmail: 'owner@example.com',
    ownerMemberId: M_OWNER,
    provider: 'google_drive',
    fileId: 'ORIGINAL',
  };

  it('lets the owner re-point AFTER they change their profile email', async () => {
    // The lockout this field exists to prevent: `ownerEmail` is a user-editable
    // profile field, so an owner who renames their email would otherwise be
    // refused by their own family's registry with no way back (write-once).
    const { res, item } = await put(
      {
        provider: 'google_drive',
        fileId: 'MOVED',
        ownerMemberId: M_OWNER,
        ownerEmail: 'brand-new-address@example.com',
      },
      ROW
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
    expect(item.fileId).toBe('MOVED');
    expect(item.ownerEmail).toBe('owner@example.com'); // still write-once
  });

  it('refuses another member even when they send the owner’s email', async () => {
    // memberId wins over email, so spoofing the address achieves nothing.
    const { res, item } = await put(
      {
        provider: 'google_drive',
        fileId: 'MEMBER-COPY',
        ownerMemberId: M_OTHER,
        ownerEmail: 'owner@example.com',
      },
      ROW
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(false);
    expect(item.fileId).toBe('ORIGINAL');
  });

  it('upgrades a legacy email-only row to memberId on the owner’s next write', async () => {
    const legacy = {
      ownerEmail: 'owner@example.com',
      provider: 'google_drive',
      fileId: 'ORIGINAL',
    };
    const { item } = await put(
      {
        provider: 'google_drive',
        fileId: 'MOVED',
        ownerEmail: 'owner@example.com',
        ownerMemberId: M_OWNER,
      },
      legacy
    );
    expect(item.ownerMemberId).toBe(M_OWNER);
    expect(item.fileId).toBe('MOVED');
  });

  it('does NOT let a non-owner claim ownerMemberId on a legacy email-only row', async () => {
    // Otherwise the upgrade path would be a land-grab: a member writing first
    // would stamp themselves as the permanent authority.
    const legacy = {
      ownerEmail: 'owner@example.com',
      provider: 'google_drive',
      fileId: 'ORIGINAL',
    };
    const { item } = await put(
      {
        provider: 'google_drive',
        fileId: 'MEMBER-COPY',
        ownerEmail: 'member@example.com',
        ownerMemberId: M_OTHER,
      },
      legacy
    );
    expect(item.ownerMemberId).toBeNull();
    expect(item.fileId).toBe('ORIGINAL');
  });

  it('falls open on a pre-2026-04-12 row with neither field, and stamps both', async () => {
    const { res, item } = await put(
      {
        provider: 'google_drive',
        fileId: 'FIRST',
        ownerEmail: 'whoever@example.com',
        ownerMemberId: M_OWNER,
      },
      { provider: 'local' }
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
    expect(item.ownerMemberId).toBe(M_OWNER);
    expect(item.ownerEmail).toBe('whoever@example.com');
  });
});

/**
 * Drive a DELETE through the handler. `existing` is the row already in the
 * table (null = no row). Returns the unmarshalled Item the handler tried to
 * Put — a DELETE is a tombstone write, not a DeleteItem, since 2026-09-09.
 */
async function del(existing = null, queryStringParameters = undefined) {
  sendMock.mockReset();
  sendMock.mockImplementation((command) => {
    const kind = command.constructor.name;
    if (kind === 'GetItemCommand') {
      return Promise.resolve({ Item: existing ? marshall(existing) : undefined });
    }
    return Promise.resolve({});
  });

  const res = await handler({
    headers: { 'x-api-key': API_KEY, origin: 'https://app.beanies.family' },
    pathParameters: { familyId: FAMILY_ID },
    requestContext: { http: { method: 'DELETE' } },
    ...(queryStringParameters ? { queryStringParameters } : {}),
  });

  const putCall = sendMock.mock.calls.find((c) => c[0].constructor.name === 'PutItemCommand');
  return { res, item: putCall ? unmarshall(putCall[0].input.Item) : null };
}

/**
 * Drive a GET through the handler. `existing` is the registry row; `billing` is the billing-table
 * row (#95), dispatched on `TableName` so the two reads can differ. Pass an Error as `billing` to
 * make the billing read throw.
 */
async function get(
  existing = null,
  { billing = null, origin = 'https://app.beanies.family', familyId = FAMILY_ID } = {}
) {
  sendMock.mockReset();
  sendMock.mockImplementation((command) => {
    if ([BILLING_TABLE, BILLING_DEV_TABLE].includes(command.input.TableName)) {
      if (billing instanceof Error) return Promise.reject(billing);
      return Promise.resolve({ Item: billing ? marshall(billing) : undefined });
    }
    return Promise.resolve({ Item: existing ? marshall(existing) : undefined });
  });
  const res = await handler({
    headers: { 'x-api-key': API_KEY, origin },
    pathParameters: { familyId },
    requestContext: { http: { method: 'GET' } },
  });
  return { res, body: JSON.parse(res.body) };
}

/** Every GetItemCommand the last call issued, with its input. */
function getCommands() {
  return sendMock.mock.calls
    .map((c) => c[0])
    .filter((c) => c.constructor.name === 'GetItemCommand');
}

const M_A = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const M_B = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';

describe('registry — strongly consistent reads', () => {
  it('reads the row consistently on GET', async () => {
    await get({ provider: 'local' });
    expect(getCommands()[0].input.ConsistentRead).toBe(true);
  });

  it('reads the row consistently on PUT, because a stale miss clobbers write-once fields', async () => {
    await put({ provider: 'local' }, { createdAt: '2025-01-01T00:00:00.000Z' });
    expect(getCommands()[0].input.ConsistentRead).toBe(true);
  });

  it('reads the row consistently on DELETE', async () => {
    await del({ provider: 'local', createdAt: '2025-01-01T00:00:00.000Z' });
    expect(getCommands()[0].input.ConsistentRead).toBe(true);
  });
});

describe('registry DELETE — tombstone, not a drop', () => {
  const LIVE = {
    createdAt: '2025-03-01T00:00:00.000Z',
    ownerMemberId: M_A,
    ownerEmail: 'owner@example.com',
    country: 'SG',
    signupPlatform: 'ios',
    attribution: { utm_source: 'chatgpt', utm_content: 'calm-ad1' },
    provider: 'google_drive',
    fileId: 'FILE-1',
    displayPath: '/beanies/pod.beanpod',
    familyName: 'The Brambleworths',
    subscribeNewsletter: true,
    lastLoginAt: '2026-09-01',
    memberCount: 5,
    beanpodSizeKb: 350,
  };

  it('keeps identity and provenance so a re-registration is a restore', async () => {
    const { res, item } = await del(LIVE, { writerMemberId: M_A });
    expect(res.statusCode).toBe(200);
    expect(item.createdAt).toBe('2025-03-01T00:00:00.000Z');
    expect(item.ownerMemberId).toBe(M_A);
    expect(item.ownerEmail).toBe('owner@example.com');
    expect(item.country).toBe('SG');
    expect(item.signupPlatform).toBe('ios');
    expect(item.attribution).toEqual({ utm_source: 'chatgpt', utm_content: 'calm-ad1' });
    expect(item.deletedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('drops the pointer, the activity signals and the family content', async () => {
    // A stale pointer is worse than none; activity signals would keep a deleted
    // family alive in the metrics; the name and the marketing consent are the
    // things the user actually asked to be rid of.
    const { item } = await del(LIVE, { writerMemberId: M_A });
    for (const gone of [
      'provider',
      'fileId',
      'displayPath',
      'familyName',
      'subscribeNewsletter',
      'lastLoginAt',
      'memberCount',
      'beanpodSizeKb',
    ]) {
      expect(item[gone]).toBeUndefined();
    }
  });

  it('writes nothing at all when there is no row to tombstone', async () => {
    const { res, item } = await del(null, { writerMemberId: M_A });
    expect(res.statusCode).toBe(200);
    expect(item).toBeNull();
  });

  it('never issues a DeleteItemCommand', async () => {
    await del(LIVE, { writerMemberId: M_A });
    expect(sendMock.mock.calls.some((c) => c[0].constructor.name === 'DeleteItemCommand')).toBe(
      false
    );
  });
});

describe('registry GET — a tombstoned row is gone', () => {
  it('returns 404 for a tombstoned row', async () => {
    const { res, body } = await get({
      createdAt: '2025-03-01T00:00:00.000Z',
      ownerMemberId: M_A,
      deletedAt: '2026-09-09T00:00:00.000Z',
    });
    expect(res.statusCode).toBe(404);
    expect(body.error).toBe('Family not found');
  });

  it('still returns a live row', async () => {
    const { res, body } = await get({ provider: 'google_drive', fileId: 'FILE-1' });
    expect(res.statusCode).toBe(200);
    expect(body.fileId).toBe('FILE-1');
  });
});

describe('registry PUT — restoring a tombstoned row', () => {
  const TOMB = {
    createdAt: '2025-03-01T00:00:00.000Z',
    ownerMemberId: M_A,
    ownerEmail: 'owner@example.com',
    signupPlatform: 'ios',
    attribution: { utm_source: 'chatgpt' },
    deletedAt: '2026-09-09T00:00:00.000Z',
  };

  it('restores the original identity rather than inventing a new one', async () => {
    // This is the whole point of the tombstone: before it, a delete followed by
    // any member's write recreated the row with that member stamped as owner.
    const { item } = await put(
      {
        provider: 'google_drive',
        fileId: 'FILE-2',
        ownerMemberId: M_A,
        writerMemberId: M_A,
        isSignupEvent: true,
        signupPlatform: 'web',
        attribution: { utm_source: 'reddit' },
      },
      TOMB
    );
    expect(item.createdAt).toBe('2025-03-01T00:00:00.000Z');
    expect(item.ownerMemberId).toBe(M_A);
    // Signed up on iOS then re-registered from a browser: still iOS.
    expect(item.signupPlatform).toBe('ios');
    // Created from a ChatGPT ad: a re-registration's own tag never replaces it.
    expect(item.attribution).toEqual({ utm_source: 'chatgpt' });
  });

  it('clears deletedAt, so the row is live again', async () => {
    const { item } = await put(
      { provider: 'google_drive', fileId: 'FILE-2', ownerMemberId: M_A, writerMemberId: M_A },
      TOMB
    );
    expect(item.deletedAt).toBeUndefined();
  });

  it('still refuses a non-owner on a tombstoned row, without writing', async () => {
    // Deleting a family does not relinquish ownership of its id.
    const { res, item } = await put(
      { provider: 'google_drive', fileId: 'MEMBER-COPY', ownerMemberId: M_A, writerMemberId: M_B },
      TOMB
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(false);
    expect(item).toBeNull();
  });
});

describe('registry PUT — the guard asks the WRITER, not the claimed owner', () => {
  const OWNED = { ownerMemberId: M_A, provider: 'google_drive', fileId: 'ORIGINAL' };

  it('accepts a pre-split client that sends only its own id as ownerMemberId', async () => {
    // Compatibility: every client deployed before the split sends its session id
    // in `ownerMemberId`. Without the presence fallback, this deploy refuses the
    // pointer for the entire fleet at once.
    const { res, item } = await put(
      { provider: 'google_drive', fileId: 'MOVED', ownerMemberId: M_A },
      OWNED
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
    expect(item.fileId).toBe('MOVED');
  });

  it('refuses a pre-split member device, exactly as before', async () => {
    const { res, item } = await put(
      { provider: 'google_drive', fileId: 'MEMBER-COPY', ownerMemberId: M_B },
      OWNED
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(false);
    expect(item.fileId).toBe('ORIGINAL');
  });

  it('accepts the owner when the roster owner and the writer are the same person', async () => {
    const { res, item } = await put(
      { provider: 'google_drive', fileId: 'MOVED', ownerMemberId: M_A, writerMemberId: M_A },
      OWNED
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
    expect(item.fileId).toBe('MOVED');
  });

  it('REFUSES a member device even though it sends the correct roster owner', async () => {
    // The guard survives sourcing `ownerMemberId` from the roster. Every device
    // holding the decrypted pod can compute the roster owner, so if that value
    // were the credential, the guard would be worth nothing.
    const { res, item } = await put(
      { provider: 'google_drive', fileId: 'MEMBER-COPY', ownerMemberId: M_A, writerMemberId: M_B },
      OWNED
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(false);
    expect(item.fileId).toBe('ORIGINAL');
  });

  it('REFUSES a current client with no signed-in member, despite a matching ownerMemberId', async () => {
    // The reason the fallback tests PRESENCE and not nullishness. With `??`, an
    // explicit null here would fall back to `ownerMemberId` — the roster owner —
    // and hand the guard's own answer to an unauthenticated writer.
    const { res, item } = await put(
      {
        provider: 'google_drive',
        fileId: 'ANON-COPY',
        ownerMemberId: M_A,
        writerMemberId: null,
      },
      OWNED
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(false);
    expect(item.fileId).toBe('ORIGINAL');
  });

  it('does not stamp the WRITER as owner on a row that has no owner yet', async () => {
    // `ownerMemberId` is the owner claim; `writerMemberId` is only ever the
    // permission question. A fall-open row must record the claimed owner.
    const { item } = await put(
      { provider: 'google_drive', fileId: 'FIRST', ownerMemberId: M_A, writerMemberId: M_B },
      { provider: 'local' }
    );
    expect(item.ownerMemberId).toBe(M_A);
  });
});

describe('registry DELETE — the ladder measures, it does not enforce', () => {
  const OWNED = { createdAt: '2025-03-01T00:00:00.000Z', ownerMemberId: M_A };
  let warn;

  // A fresh spy per test, restored after it: each assertion reads only its own test's warns
  // (the "is silent" case would otherwise see earlier tests' calls), and no spy outlives this
  // block to silence, or be restored by, anything else in the file.
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => warn.mockRestore());

  it('warns when the caller sends no writer id, and deletes anyway', async () => {
    const { res, item } = await del(OWNED);
    expect(warn).toHaveBeenCalledWith(
      '[registry] delete would be refused',
      FAMILY_ID,
      'no-writer-id',
      M_A.slice(-6)
    );
    expect(res.statusCode).toBe(200);
    expect(item.deletedAt).toBeTruthy();
  });

  it('warns on a writer who is not the owner, and deletes anyway', async () => {
    const { res, item } = await del(OWNED, { writerMemberId: M_B });
    expect(warn).toHaveBeenCalledWith(
      '[registry] delete would be refused',
      FAMILY_ID,
      M_B.slice(-6),
      M_A.slice(-6)
    );
    expect(res.statusCode).toBe(200);
    expect(item.deletedAt).toBeTruthy();
  });

  it('treats a malformed writer id as absent', async () => {
    await del(OWNED, { writerMemberId: 'not-a-uuid' });
    expect(warn).toHaveBeenCalledWith(
      '[registry] delete would be refused',
      FAMILY_ID,
      'no-writer-id',
      M_A.slice(-6)
    );
  });

  it('is silent when the owner deletes their own family', async () => {
    const { item } = await del(OWNED, { writerMemberId: M_A });
    expect(warn).not.toHaveBeenCalled();
    expect(item.deletedAt).toBeTruthy();
  });

  it('logs id TAILS only — never a full member id', async () => {
    await del(OWNED, { writerMemberId: M_B });
    const logged = warn.mock.calls[0].join(' ');
    expect(logged).not.toContain(M_A);
    expect(logged).not.toContain(M_B);
  });
});

describe('registry PUT — the LEGACY email tier asks the writer too', () => {
  // Rows registered 2026-04-12..2026-08-10 have `ownerEmail` and no
  // `ownerMemberId`, so the guard falls to the email arm — which never consults
  // `writerMemberId`.
  const LEGACY = {
    ownerEmail: 'owner@example.com',
    provider: 'google_drive',
    fileId: 'ORIGINAL',
  };

  it('REFUSES a member device that sends the roster owner as ownerEmail', async () => {
    // ⚠️ THE REGRESSION THIS PINS, and it was introduced by the roster change
    // itself. Once `ownerEmail` came from the pod roster, EVERY device sent
    // `owner@example.com` — so the legacy tier matched for everyone and any
    // member could re-point a legacy row at its own private copy, reported as
    // `pointerAccepted: true` so nothing paged.
    const { res, item } = await put(
      {
        provider: 'google_drive',
        fileId: 'MEMBER-PRIVATE-COPY',
        ownerEmail: 'owner@example.com',
        ownerMemberId: M_A,
        writerEmail: 'member@example.com',
        writerMemberId: M_B,
      },
      LEGACY
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(false);
    expect(item.fileId).toBe('ORIGINAL');
  });

  it('accepts the real owner on a legacy row, and upgrades it off the email', async () => {
    const { res, item } = await put(
      {
        provider: 'google_drive',
        fileId: 'MOVED',
        ownerEmail: 'owner@example.com',
        ownerMemberId: M_A,
        writerEmail: 'owner@example.com',
        writerMemberId: M_A,
      },
      LEGACY
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
    expect(item.fileId).toBe('MOVED');
    expect(item.ownerMemberId).toBe(M_A);
  });

  it('still judges a PRE-SPLIT client on ownerEmail, which is its own address', async () => {
    // Compatibility: no `writerEmail` in the body at all.
    const refused = await put(
      { provider: 'google_drive', fileId: 'MEMBER-COPY', ownerEmail: 'member@example.com' },
      LEGACY
    );
    expect(JSON.parse(refused.res.body).pointerAccepted).toBe(false);

    const accepted = await put(
      { provider: 'google_drive', fileId: 'MOVED', ownerEmail: 'owner@example.com' },
      LEGACY
    );
    expect(JSON.parse(accepted.res.body).pointerAccepted).toBe(true);
  });

  it('REFUSES a current client with no signed-in member on a legacy row', async () => {
    const { res } = await put(
      {
        provider: 'google_drive',
        fileId: 'ANON',
        ownerEmail: 'owner@example.com',
        ownerMemberId: M_A,
        writerEmail: null,
        writerMemberId: null,
      },
      LEGACY
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(false);
  });
});

describe('registry PUT — a tombstone is only lifted by a write that may re-point', () => {
  const TOMB = {
    createdAt: '2025-03-01T00:00:00.000Z',
    ownerMemberId: M_A,
    ownerEmail: 'owner@example.com',
    deletedAt: '2026-09-09T00:00:00.000Z',
  };

  it('a refused write leaves the family deleted, and writes nothing', async () => {
    // ⚠️ THE REGRESSION THE TOMBSTONE ITSELF INTRODUCED. `PutItem` replaces the
    // whole item, so omitting `deletedAt` made every write revive the row —
    // including a refused one, which writes the else-arms' `provider: 'local',
    // fileId: null`. The family came back as LIVE with a pointer at nothing:
    // GET answers 200, the metrics count it forever, resume-from-registry dies
    // on the null fileId, and only the owner could ever repair it. A hard delete
    // could not produce that state.
    const { res, item } = await put(
      {
        provider: 'google_drive',
        fileId: 'MEMBER-COPY',
        ownerMemberId: M_A,
        writerMemberId: M_B,
      },
      TOMB
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(false);
    expect(item).toBeNull();
  });

  it('the OWNER re-registering does lift it', async () => {
    const { item } = await put(
      {
        provider: 'google_drive',
        fileId: 'FILE-2',
        ownerMemberId: M_A,
        writerMemberId: M_A,
      },
      TOMB
    );
    expect(item.deletedAt).toBeUndefined();
    expect(item.fileId).toBe('FILE-2');
    expect(item.createdAt).toBe('2025-03-01T00:00:00.000Z');
  });

  it('a NULL-POINTER write from a non-owner does NOT lift it', async () => {
    // ⚠️ THIS TEST ASSERTED THE OPPOSITE AND PINNED A BUG AS CORRECT. The
    // tombstone carries no pointer by design, so `samePointer` is VACUOUSLY true
    // for any device sending nulls — a cold boot, an evicted provider config, an
    // `ensureRegistered` mid-boot. Gating the revival on `pointerAccepted`
    // therefore let a member device bring the deleted family back as LIVE,
    // pointing at nothing, and this test called that "it is not moving
    // anything".
    const { item } = await del(
      { createdAt: '2025-03-01T00:00:00.000Z', ownerMemberId: M_A },
      { writerMemberId: M_A }
    );
    expect(item.deletedAt).toBeTruthy();

    const revive = await put(
      { provider: 'local', fileId: null, displayPath: null, writerMemberId: M_B },
      item
    );
    expect(revive.item).toBeNull(); // nothing written at all
  });

  it('writes NOTHING for a non-owner, so the deleted name and consent stay gone', async () => {
    // Preserving only `deletedAt` was not enough: the same PutItem re-stamped
    // `familyName`, `subscribeNewsletter`, `country`, `memberCount`,
    // `beanpodSizeKb` and `lastLoginAt` — every field the DELETE arm dropped ON
    // PURPOSE. A member's ordinary login register would have resurrected the
    // deleted family's name and its newsletter opt-in, invisibly.
    const { res, item } = await put(
      {
        provider: 'google_drive',
        fileId: 'X',
        familyName: 'The Brambleworths',
        subscribeNewsletter: true,
        country: 'SG',
        memberCount: 5,
        isLoginEvent: true,
        ownerMemberId: M_A,
        writerMemberId: M_B,
      },
      TOMB
    );
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).pointerAccepted).toBe(false);
    expect(item).toBeNull();
  });

  it('never invents a deletedAt on an ordinary LIVE row, refused or not', async () => {
    // The preserve is conditional on there BEING a tombstone, so a refused write
    // to a live row must not stamp one.
    const refused = await put(
      { provider: 'google_drive', fileId: 'X', ownerMemberId: M_A, writerMemberId: M_B },
      { ownerMemberId: M_A, provider: 'google_drive', fileId: 'ORIGINAL' }
    );
    expect(JSON.parse(refused.res.body).pointerAccepted).toBe(false);
    expect(refused.item.deletedAt).toBeUndefined();

    const firstWrite = await put({ ownerMemberId: M_A, writerMemberId: M_A }, null);
    expect(firstWrite.item.deletedAt).toBeUndefined();
  });
});

describe('registry PUT — the write-once owner stamp needs OWNERSHIP', () => {
  it('a PRE-SPLIT member cannot stamp itself owner by echoing the pointer', async () => {
    // ⚠️ Pre-split clients are still in the field and they send their own id as
    // `ownerMemberId`. On a legacy (email-only) row `isOwner` is false for a
    // member — but every member device echoes the family's real pointer on every
    // login, so `samePointer` was true, `pointerAccepted` was true, and the
    // write-once stamp fired with the MEMBER's id. The field is permanent, so the
    // real owner then failed tier 1 forever with no in-app route back.
    const legacy = {
      ownerEmail: 'owner@example.com',
      provider: 'google_drive',
      fileId: 'ORIGINAL',
      displayPath: 'pod.beanpod',
    };
    const { item } = await put(
      {
        provider: 'google_drive',
        fileId: 'ORIGINAL',
        displayPath: 'pod.beanpod',
        ownerEmail: 'member@example.com',
        ownerMemberId: M_B,
      },
      legacy
    );
    expect(item.ownerMemberId).toBeNull();
  });

  it('the real owner still upgrades a legacy row off the mutable email', async () => {
    const legacy = { ownerEmail: 'owner@example.com', provider: 'google_drive', fileId: 'F' };
    const { item } = await put(
      {
        provider: 'google_drive',
        fileId: 'F',
        ownerEmail: 'owner@example.com',
        ownerMemberId: M_A,
        writerEmail: 'owner@example.com',
        writerMemberId: M_A,
      },
      legacy
    );
    expect(item.ownerMemberId).toBe(M_A);
  });
});

describe('registry PUT — a deleted family with NO recorded owner', () => {
  /**
   * ⚠️ VERIFIED EMPIRICALLY BY A REVIEWER before this test existed: driving the
   * real handler with `{deletedAt, ownerMemberId: null, ownerEmail: null}` and a
   * stranger's body returned `pointerAccepted: true`, lifted the tombstone, wrote
   * the stranger's fileId, and restored the deleted family's name and newsletter
   * consent.
   *
   * The cause is that `isOwner`'s third tier FALLS OPEN — `!existing.ownerEmail`
   * is true for everyone — which is correct for a live legacy row and
   * catastrophic for a deleted one. Both earlier tombstone fixtures pinned
   * `ownerMemberId`, so no test could reach it.
   *
   * And it is reachable: the client sends both owner fields null when the roster
   * is not loaded, which is the background-write-mid-boot path the guard's own
   * comment names as its trigger.
   */
  const ORPHAN_TOMB = {
    createdAt: '2025-03-01T00:00:00.000Z',
    ownerMemberId: null,
    ownerEmail: null,
    deletedAt: '2026-09-09T00:00:00.000Z',
  };

  it('lets the REAL OWNER restore an ownerless deleted family', async () => {
    // ⚠️ THE BRICK THIS PREVENTS, and the first cut of the guard caused it.
    // Requiring a KNOWN owner to write meant a family whose owner fields were
    // never stamped — a background register mid-boot sends both null — could not
    // be restored by anyone at all once deleted: the tombstone never lifted, GET
    // kept 404ing, and the client was told 200 success so restore never learned
    // its recovery anchor had been refused. Only a manual DynamoDB edit healed it.
    const { res, item } = await put(
      {
        provider: 'google_drive',
        fileId: 'RESTORED',
        ownerMemberId: M_A,
        writerMemberId: M_A,
      },
      ORPHAN_TOMB
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
    expect(item.deletedAt).toBeUndefined();
    expect(item.fileId).toBe('RESTORED');
    expect(item.createdAt).toBe('2025-03-01T00:00:00.000Z');
  });

  it('falls open for an ownerless row, exactly as a LIVE ownerless row does', async () => {
    // ⚠️ AN ACCEPTED TRADE, written down so it is not mistaken for an oversight.
    // A family with no recorded owner has no authority to check against, so the
    // pointer guard already lets its first writer through everywhere else.
    // Refusing everyone on a DELETED ownerless row is strictly worse: it bricks
    // the row for its real owner too. The refusal below is for rows that DO have
    // a recorded owner, which is every row a current client creates.
    const { res } = await put(
      { provider: 'google_drive', fileId: 'ANY', writerMemberId: M_B },
      ORPHAN_TOMB
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
  });

  it('still falls open for a LIVE legacy row with no owner recorded', async () => {
    // The fall-open tier is correct where it came from: a pre-2026-04-12 row that
    // has never had an owner must still be claimable by its first writer.
    const { res, item } = await put(
      { provider: 'google_drive', fileId: 'FIRST', ownerMemberId: M_A, writerMemberId: M_A },
      { provider: 'local' }
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
    expect(item.ownerMemberId).toBe(M_A);
  });
});

describe('registry PUT — an empty string never latches a write-once identity', () => {
  it('stores ownerEmail as null, not as an empty string', async () => {
    // ⚠️ THE POISONING THIS PREVENTS. `ownerEmail` is write-once and `''` is not
    // nullish, so an empty string latches forever — and the legacy pointer tier
    // reads `!existing.ownerEmail` as TRUE, falling open for EVERY writer on that
    // row from then on, with no route back. Guarded on the server as well as the
    // client because already-deployed clients can still send one.
    const { item } = await put({ provider: 'local', ownerEmail: '', ownerMemberId: '' }, {});
    expect(item.ownerEmail).toBeNull();
    expect(item.ownerMemberId).toBeNull();
  });

  it('REPAIRS a row already poisoned with an empty string', async () => {
    // ⚠️ PREVENTION WAS NOT ENOUGH. Deployed clients sent `''`, so such rows
    // exist — and `'' ?? x` is `''`, so the write-once merge preserved it even
    // when the real owner later sent a genuine address. The legacy tier reads
    // `!existing.ownerEmail` as TRUE for `''`, so the row fell open for every
    // writer, permanently, with no route back.
    const { item } = await put(
      { provider: 'local', ownerEmail: 'owner@example.com', ownerMemberId: M_A },
      { ownerEmail: '', ownerMemberId: '' }
    );
    expect(item.ownerEmail).toBe('owner@example.com');
    expect(item.ownerMemberId).toBe(M_A);
  });

  it('still preserves a real stored ownerEmail', async () => {
    const { item } = await put(
      { provider: 'local', ownerEmail: 'someone-else@example.com' },
      { ownerEmail: 'owner@example.com' }
    );
    expect(item.ownerEmail).toBe('owner@example.com');
  });
});

describe('registry GET: dataPolicy (#117 served Counter-write policy)', () => {
  const ROW = {
    provider: 'google_drive',
    fileId: 'FILE-1',
    createdAt: '2026-10-01T00:00:00.000Z',
    ownerEmail: 'owner@example.com',
  };

  // The policy is read once at module load, like the Lambda's other env reads, so each env value
  // needs a fresh import. The file-level handler is restored after every test.
  let fileHandler;
  beforeAll(() => {
    fileHandler = handler;
  });
  afterEach(() => {
    handler = fileHandler;
    delete process.env.COUNTER_WRITES_ENABLED;
    delete process.env.SCALAR_WRITES_ENABLED;
    delete process.env.SCALAR_WRITES_FAMILY_IDS;
  });

  async function loadWith(value, scalar, families) {
    if (value === undefined) delete process.env.COUNTER_WRITES_ENABLED;
    else process.env.COUNTER_WRITES_ENABLED = value;
    if (scalar === undefined) delete process.env.SCALAR_WRITES_ENABLED;
    else process.env.SCALAR_WRITES_ENABLED = scalar;
    if (families === undefined) delete process.env.SCALAR_WRITES_FAMILY_IDS;
    else process.env.SCALAR_WRITES_FAMILY_IDS = families;
    vi.resetModules();
    ({ handler } = await import('./index.mjs'));
  }

  it('serves counterWrites: true when COUNTER_WRITES_ENABLED is "true"', async () => {
    await loadWith('true');
    const { res, body } = await get(ROW);
    expect(res.statusCode).toBe(200);
    expect(body.dataPolicy).toEqual({
      counterWrites: true,
      scalarWrites: false,
      scalarWritesFamily: false,
    });
  });

  it('serves counterWrites: false when COUNTER_WRITES_ENABLED is "false"', async () => {
    await loadWith('false');
    const { res, body } = await get(ROW);
    expect(res.statusCode).toBe(200);
    expect(body.dataPolicy).toEqual({
      counterWrites: false,
      scalarWrites: false,
      scalarWritesFamily: false,
    });
  });

  it('serves counterWrites: false when COUNTER_WRITES_ENABLED is unset', async () => {
    await loadWith(undefined);
    expect((await get(ROW)).body.dataPolicy).toEqual({
      counterWrites: false,
      scalarWrites: false,
      scalarWritesFamily: false,
    });
  });

  it('serves scalarWrites: true when SCALAR_WRITES_ENABLED is "true", independent of counterWrites', async () => {
    await loadWith(undefined, 'true');
    expect((await get(ROW)).body.dataPolicy).toEqual({
      counterWrites: false,
      scalarWrites: true,
      scalarWritesFamily: false,
    });
  });

  it('serves scalarWrites: false when SCALAR_WRITES_ENABLED is "false" or mistyped', async () => {
    await loadWith('true', 'false');
    expect((await get(ROW)).body.dataPolicy).toEqual({
      counterWrites: true,
      scalarWrites: false,
      scalarWritesFamily: false,
    });
    await loadWith('true', 'TRUE');
    expect((await get(ROW)).body.dataPolicy.scalarWrites).toBe(false);
  });

  it('carries no dataPolicy on a 404 (no row to observe)', async () => {
    await loadWith('true');
    const { res, body } = await get(null);
    expect(res.statusCode).toBe(404);
    expect(body.dataPolicy).toBeUndefined();
  });

  describe('scalarWritesFamily (#124 per-family canary)', () => {
    const OTHER = '99999999-8888-4777-8666-555555555555';
    let errorSpy;
    beforeEach(() => {
      errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => errorSpy.mockRestore());

    it('serves true for a listed family and false for any other, leaving scalarWrites alone', async () => {
      await loadWith(undefined, undefined, `${OTHER},${FAMILY_ID}`);
      expect((await get(ROW)).body.dataPolicy).toEqual({
        counterWrites: false,
        scalarWrites: false,
        scalarWritesFamily: true,
      });
      await loadWith(undefined, undefined, OTHER);
      expect((await get(ROW)).body.dataPolicy).toEqual({
        counterWrites: false,
        scalarWrites: false,
        scalarWritesFamily: false,
      });
    });

    it('matches an upper-case family id in the request against the lowercase list', async () => {
      await loadWith(undefined, undefined, FAMILY_ID);
      const { res, body } = await get(ROW, { familyId: FAMILY_ID.toUpperCase() });
      expect(res.statusCode).toBe(200);
      expect(body.dataPolicy.scalarWritesFamily).toBe(true);
    });

    it('trims, lowercases and keeps valid entries; drops and logs a malformed one', async () => {
      await loadWith(undefined, undefined, ` not-a-uuid , ${FAMILY_ID.toUpperCase()} ,,`);
      expect((await get(ROW)).body.dataPolicy.scalarWritesFamily).toBe(true);
      const dropped = errorSpy.mock.calls.filter((c) =>
        String(c[0]).includes('SCALAR_WRITES_FAMILY_IDS')
      );
      expect(dropped).toHaveLength(1);
      expect(String(dropped[0][0])).toContain('not-a-uuid');
    });

    it('a malformed entry matches nothing, even a family whose id it resembles', async () => {
      await loadWith(undefined, undefined, `${FAMILY_ID}x`);
      expect((await get(ROW)).body.dataPolicy.scalarWritesFamily).toBe(false);
    });

    it('serves false for every family when the env is unset or empty', async () => {
      await loadWith(undefined, undefined, undefined);
      expect((await get(ROW)).body.dataPolicy.scalarWritesFamily).toBe(false);
      await loadWith(undefined, undefined, '');
      expect((await get(ROW)).body.dataPolicy.scalarWritesFamily).toBe(false);
      expect(
        errorSpy.mock.calls.some((c) => String(c[0]).includes('SCALAR_WRITES_FAMILY_IDS'))
      ).toBe(false);
    });

    it('the fleet flag is unaffected by the list, in both directions', async () => {
      await loadWith('true', 'true', OTHER);
      expect((await get(ROW)).body.dataPolicy).toEqual({
        counterWrites: true,
        scalarWrites: true,
        scalarWritesFamily: false,
      });
      await loadWith(undefined, 'false', FAMILY_ID);
      expect((await get(ROW)).body.dataPolicy).toEqual({
        counterWrites: false,
        scalarWrites: false,
        scalarWritesFamily: true,
      });
    });
  });
});

describe('registry GET: entitlement (#95)', () => {
  const ROW = {
    provider: 'google_drive',
    fileId: 'FILE-1',
    createdAt: '2026-10-01T00:00:00.000Z',
    ownerEmail: 'owner@example.com',
  };
  const LAUNCH = '2026-11-01T00:00:00.000Z';
  const DAY = 24 * 60 * 60 * 1000;

  let errorSpy;
  let warnSpy;

  beforeEach(() => {
    delete process.env.V1_LAUNCH_AT;
    delete process.env.BILLING_ENFORCE;
    // Scoped to this block so the GET tests above make no billing read. (They still compute
    // `beta` and log the soak line; the file-level `console.log` spy silences that.)
    process.env.BILLING_TABLE_NAME = BILLING_TABLE;
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
    warnSpy.mockRestore();
    vi.useRealTimers();
    delete process.env.V1_LAUNCH_AT;
    delete process.env.BILLING_ENFORCE;
    delete process.env.BILLING_TABLE_NAME;
  });

  /** The structured `entitlement_computed` lines logged by the last call, parsed. */
  function computedLines() {
    return logSpy.mock.calls
      .map((c) => c[0])
      .filter((l) => typeof l === 'string' && l.includes('entitlement_computed'))
      .map((l) => JSON.parse(l));
  }

  function billingReads() {
    return getCommands().filter((c) => c.input.TableName === BILLING_TABLE);
  }

  it('joins the billing row: an active subscription is `active` with its plan', async () => {
    process.env.V1_LAUNCH_AT = LAUNCH;
    const { res, body } = await get(ROW, {
      billing: {
        familyId: FAMILY_ID,
        status: 'active',
        plan: 'full',
        cohort: 'pre_v1',
        stripeSubscriptionId: 'sub_1',
        currentPeriodEnd: '2027-10-01T00:00:00.000Z',
      },
    });
    expect(res.statusCode).toBe(200);
    expect(body.fileId).toBe('FILE-1');
    expect(body.entitlement).toMatchObject({
      state: 'active',
      reason: 'subscribed',
      plan: 'full',
      cohort: 'pre_v1',
      currentPeriodEnd: '2027-10-01T00:00:00.000Z',
      enforced: false,
    });
  });

  it('a subscribed family is `active` even before launch', async () => {
    const { body } = await get(ROW, { billing: { status: 'active', plan: 'basic' } });
    expect(body.entitlement).toMatchObject({
      state: 'active',
      reason: 'subscribed',
      plan: 'basic',
      trialEndsAt: null,
    });
    expect(computedLines()[0]).toMatchObject({ state: 'active', launch_set: false });
  });

  it('a trialEndsAt override runs the trial clock before launch (the prod soak)', async () => {
    const { body } = await get(ROW, { billing: { trialEndsAt: '2020-01-01T00:00:00.000Z' } });
    expect(body.entitlement).toMatchObject({
      state: 'read_only',
      reason: 'trial_ended',
      trialEndsAt: '2020-01-01T00:00:00.000Z',
    });
  });

  it('reads the billing row by familyId, strongly consistent', async () => {
    await get(ROW);
    const [read] = billingReads();
    expect(unmarshall(read.input.Key)).toEqual({ familyId: FAMILY_ID });
    expect(read.input.ConsistentRead).toBe(true);
  });

  it('never returns the billing row raw (no customer id, no token hash)', async () => {
    process.env.V1_LAUNCH_AT = LAUNCH;
    const { res } = await get(ROW, {
      billing: {
        status: 'active',
        plan: 'basic',
        stripeCustomerId: 'cus_SECRET',
        stripeSubscriptionId: 'sub_SECRET',
        planTokenHash: 'deadbeef',
      },
    });
    expect(res.body).not.toContain('cus_SECRET');
    expect(res.body).not.toContain('sub_SECRET');
    expect(res.body).not.toContain('deadbeef');
  });

  it('no billing row and no launch: `beta`, plan null', async () => {
    const { res, body } = await get(ROW);
    expect(res.statusCode).toBe(200);
    expect(body.entitlement).toMatchObject({
      state: 'beta',
      reason: 'no_launch',
      plan: null,
      trialEndsAt: null,
    });
  });

  it('no billing row after launch: `trial` from launch + 90 days, plan null', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
    process.env.V1_LAUNCH_AT = LAUNCH;
    const { body } = await get(ROW);
    expect(body.entitlement).toMatchObject({ state: 'trial', reason: 'in_trial', plan: null });
    // createdAt precedes launch, so every beta family gets a fresh 90 days from launch.
    expect(body.entitlement.trialEndsAt).toBe(
      new Date(Date.parse(LAUNCH) + 90 * DAY).toISOString()
    );
  });

  it('a lapsed subscription past the trial is `read_only` / `lapsed`', async () => {
    process.env.V1_LAUNCH_AT = '2025-01-01T00:00:00.000Z';
    const { body } = await get(
      { ...ROW, createdAt: '2025-01-01T00:00:00.000Z' },
      { billing: { status: 'canceled', plan: 'basic', stripeSubscriptionId: 'sub_1' } }
    );
    expect(body.entitlement).toMatchObject({ state: 'read_only', reason: 'lapsed', plan: null });
  });

  it('a billing read failure still answers 200 with the row and `entitlement: null`', async () => {
    process.env.V1_LAUNCH_AT = LAUNCH;
    const { res, body } = await get(ROW, { billing: new Error('ProvisionedThroughputExceeded') });
    // The pointer lookup that recovery-from-registry depends on must survive a billing blip.
    expect(res.statusCode).toBe(200);
    expect(body.fileId).toBe('FILE-1');
    expect(body.entitlement).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[registry] entitlement_unavailable'),
      expect.any(Error)
    );
    expect(errorSpy.mock.calls[0][0]).toContain('dynamodb:GetItem');
    expect(computedLines()).toHaveLength(0);
    const unavailable = logSpy.mock.calls
      .map((c) => c[0])
      .filter((l) => typeof l === 'string' && l.includes('"entitlement_unavailable"'))
      .map((l) => JSON.parse(l));
    expect(unavailable).toEqual([
      { msg: 'entitlement_unavailable', family_id_hash: expect.any(String), table: 'prod' },
    ]);
  });

  it('reflects BILLING_ENFORCE in `enforced`, and only the exact string "true" enforces', async () => {
    process.env.BILLING_ENFORCE = 'true';
    expect((await get(ROW)).body.entitlement.enforced).toBe(true);
    process.env.BILLING_ENFORCE = 'false';
    expect((await get(ROW)).body.entitlement.enforced).toBe(false);
    process.env.BILLING_ENFORCE = '1';
    expect((await get(ROW)).body.entitlement.enforced).toBe(false);
    delete process.env.BILLING_ENFORCE;
    expect((await get(ROW)).body.entitlement.enforced).toBe(false);
  });

  it('a dev-origin request reads the sandbox billing table, so a sandbox purchase reads `active` on dev', async () => {
    process.env.BILLING_DEV_TABLE_NAME = BILLING_DEV_TABLE;
    process.env.V1_LAUNCH_AT = LAUNCH;
    try {
      const { body } = await get(ROW, {
        origin: 'http://localhost:5173',
        billing: { familyId: FAMILY_ID, status: 'active', plan: 'full' },
      });
      expect(getCommands().map((c) => c.input.TableName)).toEqual([
        'registry-dev',
        BILLING_DEV_TABLE,
      ]);
      expect(body.entitlement.state).toBe('active');
      expect(computedLines()[0].table).toBe('dev');
    } finally {
      delete process.env.BILLING_DEV_TABLE_NAME;
    }
  });

  it('a prod-origin request reads the prod billing table even when a dev table is configured', async () => {
    process.env.BILLING_DEV_TABLE_NAME = BILLING_DEV_TABLE;
    try {
      await get(ROW);
      expect(getCommands().map((c) => c.input.TableName)).toEqual(['registry-prod', BILLING_TABLE]);
      expect(computedLines()[0].table).toBe('prod');
    } finally {
      delete process.env.BILLING_DEV_TABLE_NAME;
    }
  });

  it('an unset BILLING_DEV_TABLE_NAME falls back to the prod billing table for a dev origin', async () => {
    await get(ROW, { origin: 'http://localhost:5173' });
    const tables = getCommands().map((c) => c.input.TableName);
    expect(tables).toEqual(['registry-dev', BILLING_TABLE]);
    // The label names the table actually read (prod, via the fallback), not the origin's side.
    expect(computedLines()[0].table).toBe('prod');
  });

  it('logs one structured `entitlement_computed` line per GET, hashed id only', async () => {
    process.env.V1_LAUNCH_AT = LAUNCH;
    process.env.BILLING_ENFORCE = 'true';
    await get(ROW);
    const lines = computedLines();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toEqual({
      msg: 'entitlement_computed',
      family_id_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      state: 'trial',
      reason: 'in_trial',
      enforced: true,
      canary: false,
      launch_set: true,
      table: 'prod',
    });
    const everything = JSON.stringify([logSpy.mock.calls, warnSpy.mock.calls]);
    expect(everything).not.toContain(FAMILY_ID);
  });

  describe('BILLING_ENFORCE_FAMILIES (the per-family enforcement canary)', () => {
    const OTHER_FAMILY = '99999999-2222-4333-8444-555555555555';
    // The list is parsed once at cold start, like SCALAR_WRITES_FAMILY_IDS, so each value needs a
    // fresh import. The file-level handler is restored after every test.
    let fileHandler;
    beforeAll(() => {
      fileHandler = handler;
    });
    afterEach(() => {
      handler = fileHandler;
      delete process.env.BILLING_ENFORCE_FAMILIES;
    });
    async function loadWith(list) {
      if (list === undefined) delete process.env.BILLING_ENFORCE_FAMILIES;
      else process.env.BILLING_ENFORCE_FAMILIES = list;
      vi.resetModules();
      ({ handler } = await import('./index.mjs'));
    }

    it('forces enforcement for a listed family and for no other, with the fleet flag off', async () => {
      await loadWith(FAMILY_ID);
      expect((await get(ROW)).body.entitlement.enforced).toBe(true);
      expect(computedLines().at(-1)).toMatchObject({ enforced: true, canary: true });
      const other = await get(ROW, { familyId: OTHER_FAMILY });
      expect(other.body.entitlement.enforced).toBe(false);
      expect(computedLines().at(-1)).toMatchObject({ enforced: false, canary: false });
    });

    it('matches an upper-case request id; trims and lowercases entries; drops and logs a malformed one', async () => {
      await loadWith(` not-a-uuid , ${FAMILY_ID.toUpperCase()} ,,`);
      const { body } = await get(ROW, { familyId: FAMILY_ID.toUpperCase() });
      expect(body.entitlement.enforced).toBe(true);
      const dropped = errorSpy.mock.calls.filter((c) =>
        String(c[0]).includes('BILLING_ENFORCE_FAMILIES')
      );
      expect(dropped).toHaveLength(1);
      expect(String(dropped[0][0])).toContain('not-a-uuid');
    });

    it('the fleet flag still enforces every family; the list can never switch one off', async () => {
      await loadWith(OTHER_FAMILY);
      process.env.BILLING_ENFORCE = 'true';
      expect((await get(ROW)).body.entitlement.enforced).toBe(true);
      expect(computedLines().at(-1)).toMatchObject({ enforced: true, canary: false });
    });

    it('changes no rule: state and reason are what they are without the list; only `enforced` differs', async () => {
      process.env.V1_LAUNCH_AT = LAUNCH;
      const ended = { billing: { trialEndsAt: '2020-01-01T00:00:00.000Z' } };
      await loadWith(undefined);
      const plain = (await get(ROW, ended)).body.entitlement;
      await loadWith(FAMILY_ID);
      const canary = (await get(ROW, ended)).body.entitlement;
      const withoutClock = ({ serverTime: _t, ...rest }) => rest;
      expect(withoutClock(canary)).toEqual({ ...withoutClock(plain), enforced: true });
      expect(plain.enforced).toBe(false);
      expect(canary).toMatchObject({ state: 'read_only', reason: 'trial_ended' });
    });

    it('an unset or empty list enforces nothing and logs nothing', async () => {
      await loadWith('');
      expect((await get(ROW)).body.entitlement.enforced).toBe(false);
      expect(
        errorSpy.mock.calls.some((c) => String(c[0]).includes('BILLING_ENFORCE_FAMILIES'))
      ).toBe(false);
    });
  });

  it('does not use or log the billing read for a tombstoned row', async () => {
    const { res, body } = await get(
      { ...ROW, deletedAt: '2026-09-09T00:00:00.000Z' },
      { billing: { status: 'active', plan: 'full' } }
    );
    expect(res.statusCode).toBe(404);
    expect(body).not.toHaveProperty('entitlement');
    expect(computedLines()).toHaveLength(0);
  });

  describe('flightAlertToken (#143 Phase 2)', () => {
    const SECRET = 'alert-secret-0123456789abcdef0123456789abcdef';
    afterEach(() => delete process.env.FLIGHT_ALERT_TOKEN_SECRET);
    const minted = () =>
      logSpy.mock.calls
        .map((c) => c[0])
        .filter((l) => typeof l === 'string' && l.includes('alert_token_minted'))
        .map((l) => JSON.parse(l));

    it('an eligible family gets an hour-rounded token INSIDE entitlement, naming no family', async () => {
      process.env.FLIGHT_ALERT_TOKEN_SECRET = SECRET;
      const { body } = await get(ROW);
      expect(body.entitlement.flightAlertToken).toMatch(/^v1\.\d+\.[A-Za-z0-9_-]{43}$/);
      expect(body.entitlement.flightAlertToken).not.toContain(FAMILY_ID);
      expect(body).not.toHaveProperty('flightAlertToken');
      const exp = Number(body.entitlement.flightAlertToken.split('.')[1]);
      expect(exp % 3600).toBe(0);
      expect(minted()).toEqual([
        {
          msg: 'alert_token_minted',
          family_id_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
          eligible: true,
          minted: true,
        },
      ]);
    });

    it('a family past its trial (enforced, read_only) gets no token', async () => {
      process.env.FLIGHT_ALERT_TOKEN_SECRET = SECRET;
      process.env.V1_LAUNCH_AT = '2020-01-01T00:00:00.000Z';
      process.env.BILLING_ENFORCE = 'true';
      const { body } = await get({ ...ROW, createdAt: '2020-01-01T00:00:00.000Z' });
      expect(body.entitlement.state).toBe('read_only');
      expect(body.entitlement).not.toHaveProperty('flightAlertToken');
      expect(minted()[0]).toMatchObject({ eligible: false, minted: false });
    });

    it('an unset secret: the field is absent', async () => {
      const { body } = await get(ROW);
      expect(body.entitlement).not.toHaveProperty('flightAlertToken');
      expect(minted()[0]).toMatchObject({ eligible: true, minted: false });
    });
  });

  it('discards a failed billing read on a 404 without logging it', async () => {
    const { res } = await get(null, { billing: new Error('boom') });
    expect(res.statusCode).toBe(404);
    expect(errorSpy).not.toHaveBeenCalled();
    expect(computedLines()).toHaveLength(0);
  });

  it('issues the billing read alongside the registry read, not after it', async () => {
    // Both GetItems are sent before either resolves: hold the registry read open and check.
    let releaseRegistry;
    sendMock.mockReset();
    sendMock.mockImplementation((command) => {
      if (command.input.TableName === BILLING_TABLE) return Promise.resolve({ Item: undefined });
      return new Promise((resolve) => {
        releaseRegistry = () => resolve({ Item: marshall(ROW) });
      });
    });
    const pending = handler({
      headers: { 'x-api-key': API_KEY, origin: 'https://app.beanies.family' },
      pathParameters: { familyId: FAMILY_ID },
      requestContext: { http: { method: 'GET' } },
    });
    await Promise.resolve();
    expect(billingReads()).toHaveLength(1);
    releaseRegistry();
    expect((await pending).statusCode).toBe(200);
  });

  it('a registry read failure is still a 500, whatever the billing read did', async () => {
    sendMock.mockReset();
    sendMock.mockImplementation((command) =>
      command.input.TableName === BILLING_TABLE
        ? Promise.resolve({ Item: undefined })
        : Promise.reject(new Error('registry down'))
    );
    const res = await handler({
      headers: { 'x-api-key': API_KEY, origin: 'https://app.beanies.family' },
      pathParameters: { familyId: FAMILY_ID },
      requestContext: { http: { method: 'GET' } },
    });
    expect(res.statusCode).toBe(500);
  });

  it('unset BILLING_TABLE_NAME before launch is a supported config: `beta`, no read, no error', async () => {
    delete process.env.BILLING_TABLE_NAME;
    const { body } = await get(ROW);
    expect(body.entitlement.state).toBe('beta');
    expect(billingReads()).toHaveLength(0);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('unset BILLING_TABLE_NAME after launch refuses to guess: `entitlement: null` + error', async () => {
    delete process.env.BILLING_TABLE_NAME;
    process.env.V1_LAUNCH_AT = LAUNCH;
    const { res, body } = await get(ROW);
    expect(res.statusCode).toBe(200);
    expect(body.entitlement).toBeNull();
    expect(errorSpy.mock.calls[0][0]).toContain('entitlement_unavailable');
  });

  it('an unparseable V1_LAUNCH_AT computes `beta` and says so', async () => {
    process.env.V1_LAUNCH_AT = 'next tuesday';
    const { body } = await get(ROW);
    expect(body.entitlement.state).toBe('beta');
    expect(computedLines()[0].launch_set).toBe(false);
    expect(errorSpy.mock.calls[0][0]).toContain('entitlement_launch_invalid');
  });

  it('a subscribed family with a garbage createdAt does not warn (createdAt was never used)', async () => {
    process.env.V1_LAUNCH_AT = '2025-01-01T00:00:00.000Z';
    const { body } = await get(
      { ...ROW, createdAt: 'garbage' },
      { billing: { status: 'active', plan: 'full' } }
    );
    expect(body.entitlement.state).toBe('active');
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('an overridden trial with a garbage createdAt does not warn', async () => {
    process.env.V1_LAUNCH_AT = '2025-01-01T00:00:00.000Z';
    const { body } = await get(
      { ...ROW, createdAt: 'garbage' },
      { billing: { trialEndsAt: '2999-01-01T00:00:00.000Z' } }
    );
    expect(body.entitlement.state).toBe('trial');
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('a row with no usable createdAt gets a full trial and a warning', async () => {
    process.env.V1_LAUNCH_AT = '2025-01-01T00:00:00.000Z';
    const { body } = await get({ ...ROW, createdAt: 'garbage' });
    expect(body.entitlement.state).toBe('trial');
    expect(warnSpy.mock.calls[0][0]).toContain('entitlement_created_at_invalid');
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain(FAMILY_ID);
  });

  it('a never-finished step-1 row (#125) gets a full trial and NO warning; a pod row still warns', async () => {
    process.env.V1_LAUNCH_AT = '2025-01-01T00:00:00.000Z';
    // A step-1 item: no createdAt and no pointer at all.
    const stepOne = {
      ownerEmail: ROW.ownerEmail,
      signupStartedAt: '2026-10-07T08:00:00.000Z',
    };
    const { body } = await get(stepOne);
    expect(body.entitlement.state).toBe('trial');
    expect(warnSpy).not.toHaveBeenCalled();

    // The same row without the step-1 stamp is a pod with no createdAt: a hand-edited row.
    const { createdAt: _drop, ...podNoCreatedAt } = ROW;
    await get(podNoCreatedAt);
    expect(warnSpy.mock.calls[0][0]).toContain('entitlement_created_at_invalid');
  });
});

// ─── Marketing-events ledger (#121) ─────────────────────────────────────────

const SITE_ORIGIN = 'https://beanies.family';
const DEV_SITE_ORIGIN = 'http://localhost:5173';

/** Real-world User-Agent strings. None of their versions may ever reach a stored item. */
const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.7339.122 Mobile/15E148 Safari/604.1',
  // Chrome's reduced UA: the OS version is frozen to `Android 10; K` whatever the device runs.
  androidChrome:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36',
  androidTablet:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36',
  desktopChromeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36',
  desktopChromeMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.7 Mobile/15E148 Safari/604.1',
  // iPadOS Safari's default "desktop website" UA: indistinguishable from a Mac, accepted.
  ipadDesktopMode:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
};

const SOURCE_IP = '203.0.113.7';

/**
 * Drive a `POST /events` through the handler. Keyless: no `x-api-key`, no familyId. `raw`
 * overrides the JSON-encoded body; `base64` sends it the way API Gateway v2 may.
 */
async function postEvent(
  body,
  { origin = SITE_ORIGIN, ua = UA.iphoneSafari, raw, base64 = false, ddbError } = {}
) {
  sendMock.mockReset();
  sendMock.mockImplementation(() => (ddbError ? Promise.reject(ddbError) : Promise.resolve({})));
  const text = raw ?? JSON.stringify(body);
  const res = await handler({
    routeKey: 'POST /events',
    headers: {
      ...(origin ? { origin } : {}),
      ...(ua ? { 'user-agent': ua } : {}),
      'content-type': 'text/plain;charset=UTF-8',
    },
    requestContext: { http: { method: 'POST', sourceIp: SOURCE_IP, userAgent: ua } },
    body: base64 ? Buffer.from(text, 'utf8').toString('base64') : text,
    isBase64Encoded: base64,
  });
  const putCall = sendMock.mock.calls.find((c) => c[0].constructor.name === 'PutItemCommand');
  return {
    res,
    item: putCall ? unmarshall(putCall[0].input.Item) : null,
    table: putCall ? putCall[0].input.TableName : null,
  };
}

/** Every structured line with this `msg` the last call logged, parsed. */
function linesFor(msg) {
  return logSpy.mock.calls
    .map((c) => {
      try {
        return JSON.parse(c[0]);
      } catch {
        return null;
      }
    })
    .filter((l) => l?.msg === msg);
}

const marketingLines = () => linesFor('marketing_event');

describe('registry POST /events — accepted events (#121)', () => {
  it('accepts the site on www and stores to the prod table (www is not a dev origin)', async () => {
    const { res, item, table } = await postEvent(
      { kind: 'landing', loc: '/' },
      { origin: 'https://www.beanies.family' }
    );
    expect(res.statusCode).toBe(204);
    expect(table).toBe('events-prod');
    expect(item.origin).toBe('https://www.beanies.family');
    expect(marketingLines()).toEqual([
      {
        msg: 'marketing_event',
        kind: 'landing',
        platform: null,
        tagged: false,
        outcome: 'stored',
        reason: null,
      },
    ]);
  });

  it('stores a tagged store_tap, keyless, and logs one stored line', async () => {
    const { res, item, table } = await postEvent({
      kind: 'store_tap',
      platform: 'ios',
      fields: TAG,
      loc: '/ios',
    });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBeUndefined();
    expect(table).toBe('events-prod');
    expect(item).toMatchObject({
      kind: 'store_tap',
      platform: 'ios',
      tagged: true,
      fields: TAG,
      loc: '/ios',
      origin: SITE_ORIGIN,
      device: { class: 'phone', os: 'ios' },
    });
    expect(item.eventId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
    expect(item.ts).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(item.tsEpoch).toBe(Math.floor(Date.parse(item.ts) / 1000));
    expect(marketingLines()).toEqual([
      {
        msg: 'marketing_event',
        kind: 'store_tap',
        platform: 'ios',
        tagged: true,
        outcome: 'stored',
        reason: null,
      },
    ]);
  });

  it('stores an untagged landing with tagged:false and no fields or platform', async () => {
    const { res, item } = await postEvent({ kind: 'landing', fields: null, loc: '/' });
    expect(res.statusCode).toBe(204);
    expect(item.kind).toBe('landing');
    expect(item.tagged).toBe(false);
    expect(item).not.toHaveProperty('fields');
    expect(item).not.toHaveProperty('platform');
    expect(marketingLines()).toEqual([
      {
        msg: 'marketing_event',
        kind: 'landing',
        platform: null,
        tagged: false,
        outcome: 'stored',
        reason: null,
      },
    ]);
  });

  it('ignores a platform sent on a landing rather than rejecting the event', async () => {
    const { res, item } = await postEvent({ kind: 'landing', platform: 'windows-phone', loc: '/' });
    expect(res.statusCode).toBe(204);
    expect(item).not.toHaveProperty('platform');
  });

  it('server-generates a fresh eventId per event, never the client’s', async () => {
    const a = await postEvent({ kind: 'landing', eventId: 'client-chosen', loc: '/' });
    const b = await postEvent({ kind: 'landing', eventId: 'client-chosen', loc: '/' });
    expect(a.item.eventId).not.toBe('client-chosen');
    expect(a.item.eventId).not.toBe(b.item.eventId);
  });

  it('writes a dev-origin event to the dev events table', async () => {
    const { res, item, table } = await postEvent(
      { kind: 'store_tap', platform: 'android', loc: '/android' },
      { origin: DEV_SITE_ORIGIN, ua: UA.androidChrome }
    );
    expect(res.statusCode).toBe(204);
    expect(table).toBe('events-dev');
    expect(item.origin).toBe(DEV_SITE_ORIGIN);
    expect(item.device).toEqual({ class: 'phone', os: 'android' });
  });

  it('decodes a base64 body before parsing it', async () => {
    const { res, item } = await postEvent(
      { kind: 'store_tap', platform: 'android', fields: { utm_source: 'chatgpt' }, loc: '/' },
      { base64: true }
    );
    expect(res.statusCode).toBe(204);
    expect(item.platform).toBe('android');
    expect(item.fields).toEqual({ utm_source: 'chatgpt' });
  });

  it('caps the size on the DECODED bytes, so a base64 body under 2 KB is accepted', async () => {
    // ~1.9 KB decoded is ~2.6 KB base64-encoded: measuring the encoded string would reject it.
    const body = { kind: 'landing', loc: '/', pad: 'x'.repeat(1900) };
    expect(JSON.stringify(body).length).toBeLessThanOrEqual(2048);
    const { res } = await postEvent(body, { base64: true });
    expect(res.statusCode).toBe(204);
  });

  it('stamps expires_at about 390 days out, in epoch seconds', async () => {
    const before = Date.now();
    const { item } = await postEvent({ kind: 'landing', loc: '/' });
    const after = Date.now();
    expect(LEDGER_TTL_MS).toBe(390 * 24 * 60 * 60 * 1000);
    expect(item.expires_at).toBeGreaterThanOrEqual(Math.floor((before + LEDGER_TTL_MS) / 1000));
    expect(item.expires_at).toBeLessThanOrEqual(Math.floor((after + LEDGER_TTL_MS) / 1000));
    expect(item.expires_at - item.tsEpoch).toBe(390 * 24 * 60 * 60);
  });

  it('stores a reduced device and never the User-Agent, a version or the IP', async () => {
    const { item } = await postEvent(
      { kind: 'store_tap', platform: 'ios', fields: TAG, loc: '/ios' },
      { ua: UA.iphoneChrome }
    );
    expect(item.device).toEqual({ class: 'phone', os: 'ios' });
    const stored = JSON.stringify(item);
    for (const leaked of ['Mozilla', 'CriOS', '18_6', '140.0', SOURCE_IP]) {
      expect(stored).not.toContain(leaked);
    }
    expect(Object.keys(item).sort()).toEqual(
      [
        'device',
        'eventId',
        'expires_at',
        'fields',
        'kind',
        'loc',
        'origin',
        'platform',
        'tagged',
        'ts',
        'tsEpoch',
      ].sort()
    );
  });

  it('omits device when the request carries no User-Agent', async () => {
    const { res, item } = await postEvent({ kind: 'landing', loc: '/' }, { ua: null });
    expect(res.statusCode).toBe(204);
    expect(item).not.toHaveProperty('device');
  });

  it('allows POST in the CORS response headers', async () => {
    const { res } = await postEvent({ kind: 'landing', loc: '/' });
    expect(res.headers['Access-Control-Allow-Methods']).toContain('POST');
    expect(res.headers['Access-Control-Allow-Origin']).toBe(SITE_ORIGIN);
  });
});

describe('registry POST /events — loc is bounded, never a rejection reason', () => {
  it('truncates a long path to MAX_LOC_LENGTH and still stores the tap', async () => {
    const long = '/blog/' + 'a'.repeat(400);
    const { res, item } = await postEvent({ kind: 'store_tap', platform: 'ios', loc: long });
    expect(res.statusCode).toBe(204);
    expect(MAX_LOC_LENGTH).toBe(120);
    expect(item.loc).toBe(long.slice(0, 120));
  });

  it.each([
    ['missing', undefined],
    ['null', null],
    ['a number', 42],
    ['an object', { path: '/ios' }],
    ['an absolute URL', 'https://evil.example/ios'],
    ['empty', ''],
  ])('stores `/` when loc is %s', async (_label, loc) => {
    const { res, item } = await postEvent({ kind: 'store_tap', platform: 'android', loc });
    expect(res.statusCode).toBe(204);
    expect(item.loc).toBe('/');
  });
});

describe('registry POST /events — fields are validated per field, never reject a tap', () => {
  it('drops one bad-charset field, logs it without a family hash, and stores the rest', async () => {
    const { res, item } = await postEvent({
      kind: 'store_tap',
      platform: 'ios',
      fields: { utm_source: 'chatgpt', utm_content: 'calm-ad1', utm_term: 'a b<c>' },
      loc: '/ios',
    });
    expect(res.statusCode).toBe(204);
    expect(item.tagged).toBe(true);
    expect(item.fields).toEqual({ utm_source: 'chatgpt', utm_content: 'calm-ad1' });
    expect(linesFor('attribution_dropped')).toEqual([
      { msg: 'attribution_dropped', key: 'utm_term', reason: 'bad-charset' },
    ]);
  });

  it('stores the event untagged when no field survives', async () => {
    const { res, item } = await postEvent({
      kind: 'store_tap',
      platform: 'ios',
      fields: { utm_source: ATTRIBUTION_FIXTURES.script, utm_medium: 7 },
      loc: '/ios',
    });
    expect(res.statusCode).toBe(204);
    expect(item.tagged).toBe(false);
    expect(item).not.toHaveProperty('fields');
    expect(marketingLines()[0]).toMatchObject({ outcome: 'stored', tagged: false });
  });

  it('drops unknown keys silently', async () => {
    const { item } = await postEvent({
      kind: 'landing',
      fields: { utm_source: 'chatgpt', gclid: 'abc' },
      loc: '/',
    });
    expect(item.fields).toEqual({ utm_source: 'chatgpt' });
    expect(linesFor('attribution_dropped')).toEqual([]);
  });
});

describe('registry POST /events — rejections', () => {
  /** Assert one rejected line with this reason and nothing written. */
  function expectRejected(res, status, reason) {
    expect(res.statusCode).toBe(status);
    expect(JSON.parse(res.body)).toEqual({ error: reason });
    expect(sendMock).not.toHaveBeenCalled();
    const lines = marketingLines();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ msg: 'marketing_event', outcome: 'rejected', reason });
    // Every rejection carries the reduced diagnostic origin and device.
    expect(lines[0]).toHaveProperty('origin');
    expect(lines[0]).toHaveProperty('device');
  }

  it('rejects a foreign origin with 403 before reading the body', async () => {
    const { res } = await postEvent(
      { kind: 'landing', loc: '/' },
      { origin: 'https://evil.example', raw: 'not json at all' }
    );
    expectRejected(res, 403, 'origin_not_allowed');
    expect(marketingLines()[0]).toMatchObject({
      origin: 'https://evil.example',
      device: { class: 'phone', os: 'ios' },
    });
  });

  it('logs only the scheme and host of a hostile origin, never its userinfo, path or query', async () => {
    const { res } = await postEvent(
      { kind: 'landing', loc: '/' },
      { origin: 'https://user:pw@Evil.Example/p?q=1#frag' }
    );
    expectRejected(res, 403, 'origin_not_allowed');
    const line = marketingLines()[0];
    expect(line.origin).toBe('https://evil.example');
    const logged = JSON.stringify(line);
    for (const leaked of ['user', 'pw', '/p', 'q=1', 'frag']) expect(logged).not.toContain(leaked);
  });

  it('rejects an absent origin with 403 (browsers always send one on POST)', async () => {
    const { res } = await postEvent({ kind: 'landing', loc: '/' }, { origin: null });
    expectRejected(res, 403, 'origin_not_allowed');
    expect(marketingLines()[0].origin).toBe('none');
  });

  it('rejects an unknown kind, without logging the raw value', async () => {
    const { res } = await postEvent({ kind: 'purchase<script>', loc: '/' });
    expectRejected(res, 400, 'bad_kind');
    expect(marketingLines()[0].kind).toBeNull();
    expect(JSON.stringify(logSpy.mock.calls)).not.toContain('purchase');
  });

  it.each([
    ['an array', '[]'],
    ['a string', '"landing"'],
    ['null', 'null'],
  ])('rejects a body that is %s as bad_kind', async (_label, raw) => {
    const { res } = await postEvent(null, { raw });
    expectRejected(res, 400, 'bad_kind');
  });

  it.each([
    ['missing', undefined],
    ['unknown', 'windows-phone'],
    ['web', 'web'],
  ])('rejects a store_tap whose platform is %s', async (_label, platform) => {
    const { res } = await postEvent({ kind: 'store_tap', platform, loc: '/ios' });
    expectRejected(res, 400, 'bad_platform');
    expect(marketingLines()[0]).toMatchObject({ kind: 'store_tap', platform: null });
  });

  it('rejects a body over 2 KB', async () => {
    const { res } = await postEvent({ kind: 'landing', loc: '/', pad: 'x'.repeat(2100) });
    expectRejected(res, 400, 'body_too_large');
  });

  it('rejects malformed JSON', async () => {
    const { res } = await postEvent(null, { raw: '{"kind":"landing",' });
    expectRejected(res, 400, 'bad_json');
  });

  it('rejects an empty body as bad_json', async () => {
    const { res } = await postEvent(null, { raw: '' });
    expectRejected(res, 400, 'bad_json');
  });

  it.each([
    ['an array', ['chatgpt']],
    ['a string', 'utm_source=chatgpt'],
    ['a number', 42],
  ])('rejects fields that are %s', async (_label, fields) => {
    const { res } = await postEvent({ kind: 'store_tap', platform: 'ios', fields, loc: '/ios' });
    expectRejected(res, 400, 'bad_fields');
  });

  it('answers 500 and logs ddb_error when the write fails', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { res } = await postEvent(
      { kind: 'store_tap', platform: 'ios', fields: TAG, loc: '/ios' },
      { ddbError: new Error('ProvisionedThroughputExceededException') }
    );
    expect(res.statusCode).toBe(500);
    expect(marketingLines()).toEqual([
      {
        msg: 'marketing_event',
        kind: 'store_tap',
        platform: 'ios',
        tagged: true,
        outcome: 'error',
        reason: 'ddb_error',
      },
    ]);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it('keeps the key gate on every other route', async () => {
    sendMock.mockReset();
    const res = await handler({
      routeKey: 'GET /family/{familyId}',
      headers: { origin: SITE_ORIGIN },
      pathParameters: { familyId: FAMILY_ID },
      requestContext: { http: { method: 'GET' } },
    });
    expect(res.statusCode).toBe(401);
    expect(sendMock).not.toHaveBeenCalled();
  });
});

describe('reduceOrigin', () => {
  it.each([
    ['https://beanies.family', 'https://beanies.family'],
    ['http://localhost:5173', 'http://localhost:5173'],
    ['HTTPS://WWW.Beanies.Family', 'https://www.beanies.family'],
    ['https://user:pw@evil.example/path?q=1#f', 'https://evil.example'],
    ['capacitor://app.beanies.family', 'capacitor://app.beanies.family'],
    [undefined, 'none'],
    ['', 'none'],
    ['   ', 'none'],
    ['null', 'null'],
    ['not a url', 'invalid'],
  ])('%s -> %s', (input, expected) => {
    expect(reduceOrigin(input)).toBe(expected);
  });

  it('caps an over-long origin at MAX_ORIGIN_LOG_LENGTH', () => {
    const out = reduceOrigin(`https://${'a.'.repeat(60)}example`);
    expect(out).toHaveLength(MAX_ORIGIN_LOG_LENGTH);
    expect(out.startsWith('https://a.a.')).toBe(true);
  });
});

describe('reduceUserAgent', () => {
  it.each([
    ['iPhone Safari', UA.iphoneSafari, { class: 'phone', os: 'ios' }],
    ['iPhone Chrome', UA.iphoneChrome, { class: 'phone', os: 'ios' }],
    ['Android Chrome (reduced UA)', UA.androidChrome, { class: 'phone', os: 'android' }],
    ['Android tablet', UA.androidTablet, { class: 'tablet', os: 'android' }],
    ['desktop Chrome on Windows', UA.desktopChromeWindows, { class: 'desktop', os: 'windows' }],
    ['desktop Chrome on macOS', UA.desktopChromeMac, { class: 'desktop', os: 'macos' }],
    ['iPad', UA.ipad, { class: 'tablet', os: 'ios' }],
    ['iPadOS Safari in desktop mode', UA.ipadDesktopMode, { class: 'desktop', os: 'macos' }],
    ['Linux Firefox', UA.linuxFirefox, { class: 'desktop', os: 'other' }],
  ])('%s', (_label, ua, expected) => {
    const out = reduceUserAgent(ua);
    expect(out).toEqual(expected);
    // Class and OS family only: never a version, never the raw string.
    expect(Object.keys(out).sort()).toEqual(['class', 'os']);
  });

  it.each([
    ['absent', undefined],
    ['null', null],
    ['empty', ''],
    ['whitespace', '   '],
    ['not a string', 42],
  ])('returns null when the header is %s', (_label, ua) => {
    expect(reduceUserAgent(ua)).toBeNull();
  });
});

describe('registry PUT — heardVia (survey id, stamped by an owner write, never moved)', () => {
  const FAMILY_HASH = createHash('sha256').update(FAMILY_ID).digest('hex');

  it('stamps an allowlisted id on a genuine signup write', async () => {
    const { res, item } = await put({
      provider: 'local',
      heardVia: 'chatgpt_ad',
      isSignupEvent: true,
    });
    expect(res.statusCode).toBe(200);
    expect(item.heardVia).toBe('chatgpt_ad');
    expect(linesFor('heard_via_dropped')).toEqual([]);
  });

  it('stamps on an owner write that is not a signup (#128: the survey runs after the pod)', async () => {
    const { item } = await put(
      { provider: 'local', ownerMemberId: M_A, writerMemberId: M_A, heardVia: 'reddit' },
      { createdAt: '2026-01-01T00:00:00.000Z', ownerMemberId: M_A }
    );
    expect(item.heardVia).toBe('reddit');
  });

  it('does NOT stamp a member device write, signup flag or not', async () => {
    for (const isSignupEvent of [false, true]) {
      const { item } = await put(
        {
          provider: 'local',
          ownerMemberId: M_A,
          writerMemberId: M_B,
          heardVia: 'reddit',
          isSignupEvent,
        },
        { createdAt: '2026-01-01T00:00:00.000Z', ownerMemberId: M_A }
      );
      expect(item.heardVia).toBeNull();
    }
    expect(linesFor('heard_via_dropped')).toEqual([]);
  });

  it('is preserved by a later login PUT that omits it', async () => {
    const { item } = await put(
      { provider: 'local', isLoginEvent: true, heardVia: null },
      { createdAt: '2026-01-01T00:00:00.000Z', heardVia: 'chatgpt_ad' }
    );
    expect(item.heardVia).toBe('chatgpt_ad');
  });

  it('does NOT move even if a later write claims to be a signup', async () => {
    const { item } = await put(
      { provider: 'local', heardVia: 'reddit', isSignupEvent: true },
      { createdAt: '2026-01-01T00:00:00.000Z', heardVia: 'chatgpt_ad' }
    );
    expect(item.heardVia).toBe('chatgpt_ad');
  });

  it.each([
    ['an unknown id', 'tiktok', 'unknown-id'],
    ['a label instead of an id', 'ChatGPT ad', 'unknown-id'],
    ['a number', 7, 'not-string'],
    ['an object', { id: 'chatgpt_ad', label: 'ChatGPT ad' }, 'not-string'],
  ])('drops %s with one hashed log line', async (_label, heardVia, reason) => {
    const { res, item } = await put({ provider: 'local', heardVia, isSignupEvent: true });
    expect(res.statusCode).toBe(200);
    expect(item.heardVia).toBeNull();
    expect(linesFor('heard_via_dropped')).toEqual([
      { msg: 'heard_via_dropped', family_id_hash: FAMILY_HASH, reason },
    ]);
  });

  it('stores null with NO log when the survey was skipped', async () => {
    const { item } = await put({ provider: 'local', heardVia: null, isSignupEvent: true });
    expect(item.heardVia).toBeNull();
    expect(linesFor('heard_via_dropped')).toEqual([]);
  });

  it('is carried through the DELETE tombstone', async () => {
    const { item } = await del(
      { createdAt: '2025-03-01T00:00:00.000Z', ownerMemberId: M_A, heardVia: 'chatgpt_ad' },
      { writerMemberId: M_A }
    );
    expect(item.deletedAt).toBeTruthy();
    expect(item.heardVia).toBe('chatgpt_ad');
  });
});

describe('registry — attributionInferred (scorer-owned, preserved, never client-set)', () => {
  const INFERRED = {
    fields: { utm_source: 'chatgpt', utm_content: 'calm-ad1' },
    confidence: 0.85,
    band: 'high',
    method: 'store-tap-v1',
    eventId: '99999999-8888-4777-8666-555555555555',
    gapMinutes: 5,
    candidates: 1,
    scoredAt: '2026-10-03T00:00:00.000Z',
  };

  it('is preserved across a client PUT that omits it', async () => {
    const { item } = await put(
      { provider: 'local', isLoginEvent: true },
      { createdAt: '2026-01-01T00:00:00.000Z', attributionInferred: INFERRED }
    );
    expect(item.attributionInferred).toEqual(INFERRED);
  });

  it('is never set from a client body', async () => {
    const { item } = await put({
      provider: 'local',
      isSignupEvent: true,
      attributionInferred: INFERRED,
    });
    expect(item.attributionInferred).toBeNull();
  });

  it('is never replaced or cleared by a client body', async () => {
    const forged = { ...INFERRED, fields: { utm_source: 'reddit' }, band: 'high' };
    const replaced = await put(
      { provider: 'local', attributionInferred: forged },
      { createdAt: '2026-01-01T00:00:00.000Z', attributionInferred: INFERRED }
    );
    expect(replaced.item.attributionInferred).toEqual(INFERRED);
    const cleared = await put(
      { provider: 'local', attributionInferred: null },
      { createdAt: '2026-01-01T00:00:00.000Z', attributionInferred: INFERRED }
    );
    expect(cleared.item.attributionInferred).toEqual(INFERRED);
  });

  it('is carried through the DELETE tombstone', async () => {
    const { item } = await del(
      {
        createdAt: '2025-03-01T00:00:00.000Z',
        ownerMemberId: M_A,
        attributionInferred: INFERRED,
      },
      { writerMemberId: M_A }
    );
    expect(item.attributionInferred).toEqual(INFERRED);
  });

  it('survives an owner restoring a tombstoned row, alongside heardVia', async () => {
    const { item } = await put(
      { provider: 'local', ownerMemberId: M_A, writerMemberId: M_A, isLoginEvent: true },
      {
        createdAt: '2025-03-01T00:00:00.000Z',
        ownerMemberId: M_A,
        heardVia: 'chatgpt_ad',
        attributionInferred: INFERRED,
        deletedAt: '2026-09-09T00:00:00.000Z',
      }
    );
    expect(item.deletedAt).toBeUndefined();
    expect(item.heardVia).toBe('chatgpt_ad');
    expect(item.attributionInferred).toEqual(INFERRED);
  });

  it('is absent from the GET response, which still carries the rest of the row', async () => {
    const { res, body } = await get({
      provider: 'google_drive',
      fileId: 'FILE-1',
      heardVia: 'chatgpt_ad',
      attribution: null,
      attributionInferred: INFERRED,
    });
    expect(res.statusCode).toBe(200);
    expect(body).not.toHaveProperty('attributionInferred');
    expect(body.fileId).toBe('FILE-1');
    expect(body.heardVia).toBe('chatgpt_ad');
    expect(body).toHaveProperty('entitlement');
  });
});

describe('registry PUT — owner sync (opt-in ownerSync, ownership-only)', () => {
  const NEW_OWNER = 'cccccccc-3333-4333-8333-cccccccccccc';
  const ROW = {
    familyId: FAMILY_ID,
    createdAt: '2026-01-01T00:00:00.000Z',
    provider: 'google_drive',
    fileId: 'CANON',
    displayPath: 'Family.beanpod',
    ownerMemberId: M_A,
    ownerEmail: 'owner@example.com',
    familyName: 'The Brambleworth Beanies',
  };
  /** The registered owner's current client, on the canonical pointer. */
  const syncBody = (over = {}) => ({
    provider: 'google_drive',
    fileId: 'CANON',
    displayPath: 'Family.beanpod',
    writerMemberId: M_A,
    writerEmail: 'owner@example.com',
    ownerMemberId: M_A,
    ownerEmail: 'owner@example.com',
    ownerSync: true,
    ...over,
  });

  /** Every `registry_owner_sync` line the last call logged, parsed. */
  function ownerSyncLines() {
    return logSpy.mock.calls
      .map((c) => {
        try {
          return JSON.parse(c[0]);
        } catch {
          return null;
        }
      })
      .filter((l) => l?.msg === 'registry_owner_sync');
  }

  it('an ambient owner PUT (current client, no flag) changes neither owner field', async () => {
    // The stale-cache case: a roster read before the authoritative load must never move ownership.
    const { res, item } = await put(
      syncBody({ ownerSync: undefined, ownerMemberId: NEW_OWNER, ownerEmail: 'new@example.com' }),
      ROW
    );
    expect(item.ownerMemberId).toBe(M_A);
    expect(item.ownerEmail).toBe('owner@example.com');
    expect(JSON.parse(res.body)).toEqual({ success: true, pointerAccepted: true });
    expect(ownerSyncLines()).toEqual([]);
  });

  it('hands ownership over: new id + its email, pointer unchanged, response carries owner', async () => {
    const { res, item } = await put(
      syncBody({ ownerMemberId: NEW_OWNER, ownerEmail: 'new@example.com' }),
      ROW
    );
    expect(item.ownerMemberId).toBe(NEW_OWNER);
    expect(item.ownerEmail).toBe('new@example.com');
    expect(item.fileId).toBe('CANON');
    expect(item.createdAt).toBe(ROW.createdAt);
    expect(item).not.toHaveProperty('ownerSync');
    expect(JSON.parse(res.body)).toEqual({
      success: true,
      pointerAccepted: true,
      owner: { memberId: NEW_OWNER, email: 'new@example.com' },
      outcome: 'handover',
    });
    expect(ownerSyncLines()).toEqual([
      {
        msg: 'registry_owner_sync',
        family_id_hash: createHash('sha256').update(FAMILY_ID).digest('hex'),
        outcome: 'handover',
        from_tail: M_A.slice(-6),
        to_tail: NEW_OWNER.slice(-6),
      },
    ]);
  });

  it('syncs an owner email edit: new email stored, id and pointer unchanged', async () => {
    const { res, item } = await put(syncBody({ ownerEmail: 'renamed@example.com' }), ROW);
    expect(item.ownerMemberId).toBe(M_A);
    expect(item.ownerEmail).toBe('renamed@example.com');
    expect(item.provider).toBe('google_drive');
    expect(item.fileId).toBe('CANON');
    expect(item.displayPath).toBe('Family.beanpod');
    expect(item).not.toHaveProperty('ownerSync');
    expect(JSON.parse(res.body).owner).toEqual({ memberId: M_A, email: 'renamed@example.com' });
    expect(ownerSyncLines().map((l) => l.outcome)).toEqual(['email-synced']);
  });

  it('refuses a different fileId (refused-off-canonical) and writes nothing', async () => {
    const { res, item } = await put(syncBody({ fileId: 'COPY', ownerMemberId: NEW_OWNER }), ROW);
    expect(item).toBeNull();
    expect(JSON.parse(res.body)).toEqual({
      success: true,
      pointerAccepted: false,
      owner: { memberId: M_A, email: 'owner@example.com' },
      outcome: 'refused-off-canonical',
    });
    expect(ownerSyncLines().map((l) => l.outcome)).toEqual(['refused-off-canonical']);
  });

  it('refuses a tombstoned row (refused-deleted), never revives it and never echoes its owner', async () => {
    const { res, item } = await put(syncBody({ ownerMemberId: NEW_OWNER, isLoginEvent: true }), {
      ...ROW,
      deletedAt: '2026-09-09T00:00:00.000Z',
    });
    expect(item).toBeNull();
    expect(JSON.parse(res.body)).toEqual({
      success: true,
      pointerAccepted: false,
      owner: { memberId: null, email: null },
      outcome: 'refused-deleted',
    });
    expect(ownerSyncLines().map((l) => l.outcome)).toEqual(['refused-deleted']);
  });

  it('refuses a missing row (refused-deleted) and never creates one', async () => {
    const { res, item } = await put(syncBody({ ownerMemberId: NEW_OWNER }), null);
    expect(item).toBeNull();
    expect(JSON.parse(res.body)).toEqual({
      success: true,
      pointerAccepted: false,
      owner: { memberId: null, email: null },
      outcome: 'refused-deleted',
    });
    expect(ownerSyncLines().map((l) => l.outcome)).toEqual(['refused-deleted']);
  });

  it('refuses a member device (refused-not-owner) and writes nothing', async () => {
    const { res, item } = await put(
      syncBody({ writerMemberId: M_B, ownerMemberId: M_B, ownerEmail: 'member@example.com' }),
      ROW
    );
    expect(item).toBeNull();
    expect(JSON.parse(res.body).owner).toEqual({ memberId: M_A, email: 'owner@example.com' });
    expect(ownerSyncLines().map((l) => l.outcome)).toEqual(['refused-not-owner']);
  });

  it('an unchanged ownerSync writes nothing, not even a metadata refresh', async () => {
    const { res, item } = await put(syncBody({ isLoginEvent: true, country: 'SG' }), ROW);
    expect(item).toBeNull();
    expect(JSON.parse(res.body)).toEqual({
      success: true,
      pointerAccepted: true,
      owner: { memberId: M_A, email: 'owner@example.com' },
      outcome: 'unchanged',
    });
    expect(ownerSyncLines().map((l) => l.outcome)).toEqual(['unchanged']);
  });

  it('stamps ownerHandoverAt on a handover and never stores ownerSync / ownerSyncReason', async () => {
    const { item } = await put(
      syncBody({
        ownerMemberId: NEW_OWNER,
        ownerEmail: 'new@example.com',
        ownerSyncReason: 'drift',
      }),
      ROW
    );
    expect(item.ownerMemberId).toBe(NEW_OWNER);
    expect(item.ownerHandoverAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(item.updatedAt).toBe(item.ownerHandoverAt);
    expect(item).not.toHaveProperty('ownerSync');
    expect(item).not.toHaveProperty('ownerSyncReason');
  });

  it('refuses a drift handover on a handed-over row (refused-handover-locked), writing nothing', async () => {
    const locked = { ...ROW, ownerHandoverAt: '2026-09-01T00:00:00.000Z' };
    const { res, item } = await put(
      syncBody({
        ownerMemberId: NEW_OWNER,
        ownerEmail: 'new@example.com',
        ownerSyncReason: 'drift',
      }),
      locked
    );
    expect(item).toBeNull();
    expect(JSON.parse(res.body)).toEqual({
      success: true,
      pointerAccepted: true,
      owner: { memberId: M_A, email: 'owner@example.com' },
      outcome: 'refused-handover-locked',
    });
    expect(ownerSyncLines().map((l) => l.outcome)).toEqual(['refused-handover-locked']);
  });

  it('lets a transfer through a locked row and re-stamps the lock', async () => {
    const locked = { ...ROW, ownerHandoverAt: '2026-09-01T00:00:00.000Z' };
    const { item } = await put(
      syncBody({
        ownerMemberId: NEW_OWNER,
        ownerEmail: 'new@example.com',
        ownerSyncReason: 'transfer',
      }),
      locked
    );
    expect(item.ownerMemberId).toBe(NEW_OWNER);
    expect(item.ownerHandoverAt).not.toBe(locked.ownerHandoverAt);
    expect(item).not.toHaveProperty('ownerSyncReason');
    expect(ownerSyncLines().map((l) => l.outcome)).toEqual(['handover']);
  });

  it('preserves ownerHandoverAt through an ambient PUT', async () => {
    const locked = { ...ROW, ownerHandoverAt: '2026-09-01T00:00:00.000Z' };
    const { item } = await put(
      syncBody({ ownerSync: undefined, isLoginEvent: true, country: 'SG' }),
      locked
    );
    expect(item.ownerHandoverAt).toBe('2026-09-01T00:00:00.000Z');
  });

  it('keeps ownerHandoverAt on the DELETE tombstone', async () => {
    const { item } = await del(
      { ...ROW, ownerHandoverAt: '2026-09-01T00:00:00.000Z' },
      { writerMemberId: M_A }
    );
    expect(item.deletedAt).toBeTruthy();
    expect(item.ownerHandoverAt).toBe('2026-09-01T00:00:00.000Z');
  });

  describe('every PUT is optimistic on the owner version (ownerHandoverAt)', () => {
    const HANDED = {
      ...ROW,
      ownerMemberId: NEW_OWNER,
      ownerEmail: 'new@example.com',
      ownerHandoverAt: '2026-10-06T08:00:00.000Z',
    };
    const conflict = () =>
      Object.assign(new Error('The conditional request failed'), {
        name: 'ConditionalCheckFailedException',
      });

    /**
     * Drive a PUT whose reads return `reads` in turn (the last repeats) and whose writes behave
     * as `writes` in turn ('ok' or 'conflict'; the last repeats). Returns every PutItem input.
     */
    async function racingPut(body, reads, writes) {
      sendMock.mockReset();
      let r = 0;
      let w = 0;
      sendMock.mockImplementation((command) => {
        if (command.constructor.name === 'GetItemCommand') {
          const row = reads[Math.min(r++, reads.length - 1)];
          return Promise.resolve({ Item: row ? marshall(row) : undefined });
        }
        const outcome = writes[Math.min(w++, writes.length - 1)];
        return outcome === 'conflict' ? Promise.reject(conflict()) : Promise.resolve({});
      });
      const res = await handler({
        headers: { 'x-api-key': API_KEY, origin: 'https://app.beanies.family' },
        pathParameters: { familyId: FAMILY_ID },
        requestContext: { http: { method: 'PUT' } },
        body: JSON.stringify(body),
      });
      const puts = sendMock.mock.calls
        .filter((c) => c[0].constructor.name === 'PutItemCommand')
        .map((c) => c[0].input);
      const gets = sendMock.mock.calls.filter((c) => c[0].constructor.name === 'GetItemCommand');
      return { res, puts, gets };
    }

    it('an ambient PUT that read before a handover re-reads and keeps the NEW owner', async () => {
      const ambient = syncBody({ ownerSync: undefined, isLoginEvent: true });
      const { res, puts, gets } = await racingPut(ambient, [ROW, HANDED], ['conflict', 'ok']);
      expect(res.statusCode).toBe(200);
      expect(gets).toHaveLength(2);
      expect(gets.every((g) => g[0].input.ConsistentRead === true)).toBe(true);
      expect(puts).toHaveLength(2);
      // The losing round was conditioned on the never-handed-over version it read...
      expect(puts[0].ConditionExpression).toBe(
        'attribute_not_exists(ownerHandoverAt) OR attribute_type(ownerHandoverAt, :nullType)'
      );
      expect(unmarshall(puts[0].ExpressionAttributeValues)).toEqual({ ':nullType': 'NULL' });
      // ...and the retry merged into the handed-over row, on ITS version.
      const written = unmarshall(puts[1].Item);
      expect(written.ownerMemberId).toBe(NEW_OWNER);
      expect(written.ownerEmail).toBe('new@example.com');
      expect(written.ownerHandoverAt).toBe(HANDED.ownerHandoverAt);
      expect(puts[1].ConditionExpression).toBe('ownerHandoverAt = :ownerVersion');
      expect(unmarshall(puts[1].ExpressionAttributeValues)).toEqual({
        ':ownerVersion': HANDED.ownerHandoverAt,
      });
    });

    it('three conflicts answer the ordinary failed-write 500, logged as an owner-version conflict', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { res, puts, gets } = await racingPut(
        syncBody({ ownerSync: undefined }),
        [ROW],
        ['conflict']
      );
      expect(res.statusCode).toBe(500);
      expect(JSON.parse(res.body)).toEqual({ error: 'Internal server error' });
      expect(puts).toHaveLength(3);
      expect(gets).toHaveLength(3);
      expect(errSpy).toHaveBeenCalledWith(
        '[registry] owner-version conflict: giving up',
        FAMILY_ID,
        '3 attempts'
      );
      expect(
        warnSpy.mock.calls.filter((c) =>
          String(c[0]).startsWith('[registry] owner-version conflict')
        )
      ).toHaveLength(2);
      errSpy.mockRestore();
      warnSpy.mockRestore();
    });

    it('an owner sync that raced logs ONE line, the last round, with the retry noted', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      // A drift handover read the unlocked row; a transfer landed first; the retry is locked.
      const drift = syncBody({
        ownerMemberId: NEW_OWNER,
        ownerEmail: 'new@example.com',
        ownerSyncReason: 'drift',
      });
      const third = 'dddddddd-4444-4444-8444-dddddddddddd';
      const lockedElsewhere = { ...HANDED, ownerMemberId: M_A, ownerEmail: 'owner@example.com' };
      const { res, puts } = await racingPut(
        drift,
        [ROW, { ...lockedElsewhere, ownerHandoverAt: third }],
        ['conflict']
      );
      expect(puts).toHaveLength(1);
      expect(JSON.parse(res.body)).toMatchObject({ outcome: 'refused-handover-locked' });
      const lines = ownerSyncLines();
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ outcome: 'refused-handover-locked', conflict_retries: 1 });
      expect(lines[0]).not.toHaveProperty('conflict_exhausted');
      warnSpy.mockRestore();
    });

    it('a conflict-free owner sync line carries no conflict fields', async () => {
      await put(syncBody({ ownerMemberId: NEW_OWNER, ownerEmail: 'new@example.com' }), ROW);
      const [line] = ownerSyncLines();
      expect(line).not.toHaveProperty('conflict_retries');
      expect(line).not.toHaveProperty('conflict_exhausted');
    });

    it('a first write is conditioned on the row still not existing', async () => {
      const { puts } = await racingPut({ provider: 'local' }, [null], ['ok']);
      expect(puts[0].ConditionExpression).toBe('attribute_not_exists(familyId)');
      expect(puts[0]).not.toHaveProperty('ExpressionAttributeValues');
    });

    it('a non-conflict DynamoDB failure is not retried', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      sendMock.mockReset();
      sendMock.mockImplementation((command) =>
        command.constructor.name === 'GetItemCommand'
          ? Promise.resolve({ Item: marshall(ROW) })
          : Promise.reject(
              Object.assign(new Error('throttled'), {
                name: 'ProvisionedThroughputExceededException',
              })
            )
      );
      const res = await handler({
        headers: { 'x-api-key': API_KEY, origin: 'https://app.beanies.family' },
        pathParameters: { familyId: FAMILY_ID },
        requestContext: { http: { method: 'PUT' } },
        body: JSON.stringify(syncBody({ ownerSync: undefined })),
      });
      expect(res.statusCode).toBe(500);
      expect(
        sendMock.mock.calls.filter((c) => c[0].constructor.name === 'PutItemCommand')
      ).toHaveLength(1);
      expect(errSpy).toHaveBeenCalledWith('Registry error:', expect.any(Error));
      errSpy.mockRestore();
    });
  });
});

describe('registry PUT — an omitted pointer keeps the stored one (2026-10-23)', () => {
  const DRIVE_ROW = {
    createdAt: '2026-10-02T00:00:00.000Z',
    ownerMemberId: M_A,
    ownerEmail: 'owner@example.com',
    provider: 'google_drive',
    fileId: 'DRIVE-FILE',
    displayPath: 'The Unshaken.beanpod',
  };

  it('an owner login PUT with no pointer fields keeps provider / fileId / displayPath', async () => {
    const { res, item } = await put(
      { writerMemberId: M_A, ownerMemberId: M_A, isLoginEvent: true, memberCount: 3 },
      DRIVE_ROW
    );
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
    expect(item.provider).toBe('google_drive');
    expect(item.fileId).toBe('DRIVE-FILE');
    expect(item.displayPath).toBe('The Unshaken.beanpod');
    // The rest of the write still lands.
    expect(item.lastLoginAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(item.memberCount).toBe(3);
    const line = logSpy.mock.calls.find(
      (c) => c[0] === '[registry] pointer omitted; existing pointer kept'
    );
    expect(line).toBeTruthy();
    expect(line[1]).toBe(createHash('sha256').update(FAMILY_ID).digest('hex'));
    expect(line[2]).toBe('prod');
    expect(line.join(' ')).not.toContain(FAMILY_ID);
  });

  it("an owner PUT with an explicit provider: 'local' still moves the pointer", async () => {
    const { res, item } = await put(
      { writerMemberId: M_A, provider: 'local', fileId: null, displayPath: null },
      DRIVE_ROW
    );
    expect(JSON.parse(res.body).pointerAccepted).toBe(true);
    expect(item.provider).toBe('local');
    expect(item.fileId).toBeNull();
    expect(
      logSpy.mock.calls.some((c) => c[0] === '[registry] pointer omitted; existing pointer kept')
    ).toBe(false);
  });

  it('a member PUT with a different pointer is still refused', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { res, item } = await put(
        { writerMemberId: M_B, provider: 'local', fileId: null },
        DRIVE_ROW
      );
      expect(JSON.parse(res.body).pointerAccepted).toBe(false);
      expect(item.provider).toBe('google_drive');
      expect(item.fileId).toBe('DRIVE-FILE');
      expect(warn.mock.calls.some((c) => c[0] === '[registry] pointer write refused')).toBe(true);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('registry DELETE — #beanies-leavers posts (2026-10-23)', () => {
  const HOOK = 'https://hooks.slack.com/services/T0/B9/leavers';
  const POD = {
    familyId: FAMILY_ID,
    createdAt: '2026-10-02T08:00:00.000Z',
    ownerMemberId: M_A,
    ownerEmail: 'owner@example.com',
    familyName: 'The Parkers',
    signupPlatform: 'ios',
    memberCount: 3,
    provider: 'google_drive',
    fileId: 'FILE-1',
    displayPath: 'The Parkers.beanpod',
  };
  const STEP1 = {
    familyId: FAMILY_ID,
    signupStartedAt: '2026-10-02T08:00:00.000Z',
    ownerMemberId: M_A,
    ownerEmail: 'owner@example.com',
  };
  let fetchMock;
  let warnSpy;

  beforeEach(() => {
    process.env.SLACK_LEAVERS_WEBHOOK_URL = HOOK;
    process.env.BILLING_TABLE_NAME = BILLING_TABLE;
    fetchMock = vi.fn(async () => ({ ok: true, status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    delete process.env.SLACK_LEAVERS_WEBHOOK_URL;
    delete process.env.BILLING_TABLE_NAME;
    vi.unstubAllGlobals();
    warnSpy.mockRestore();
  });

  /**
   * A DELETE with the billing read dispatched on TableName (the `get` helper's pattern). Pass an
   * Error as `billing` to make the billing read throw.
   */
  async function delWith(
    existing,
    { query, billing = null, origin = 'https://app.beanies.family' } = {}
  ) {
    sendMock.mockReset();
    sendMock.mockImplementation((command) => {
      if (command.constructor.name === 'GetItemCommand') {
        if ([BILLING_TABLE, BILLING_DEV_TABLE].includes(command.input.TableName)) {
          if (billing instanceof Error) return Promise.reject(billing);
          return Promise.resolve({ Item: billing ? marshall(billing) : undefined });
        }
        return Promise.resolve({ Item: existing ? marshall(existing) : undefined });
      }
      return Promise.resolve({});
    });
    const res = await handler({
      headers: { 'x-api-key': API_KEY, origin },
      pathParameters: { familyId: FAMILY_ID },
      requestContext: { http: { method: 'DELETE' } },
      ...(query ? { queryStringParameters: query } : {}),
    });
    const puts = sendMock.mock.calls.filter((c) => c[0].constructor.name === 'PutItemCommand');
    return { res, body: JSON.parse(res.body), puts };
  }

  const posted = () =>
    fetchMock.mock.calls.map(([url, init]) => ({ url, ...JSON.parse(init.body) }));
  const lines = (msg) =>
    logSpy.mock.calls
      .map((c) => c[0])
      .filter((l) => typeof l === 'string' && l.startsWith('{'))
      .map((l) => JSON.parse(l))
      .filter((l) => l.msg === msg);

  it('a pod-row DELETE tombstones, then posts family_deleted with the plan', async () => {
    const { res, puts } = await delWith(POD, {
      query: { writerMemberId: M_A },
      billing: { familyId: FAMILY_ID, plan: 'full', status: 'active' },
    });
    expect(res.statusCode).toBe(200);
    expect(puts).toHaveLength(1);
    expect(posted()).toHaveLength(1);
    const { url, text } = posted()[0];
    expect(url).toBe(HOOK);
    expect(text).toBe(
      ':wave: *Family deleted* · The Parkers · id …55555555 · ios · 3 members · since 2026-10-02 · google_drive · plan: magic beans (active)'
    );
    expect(text).not.toContain('owner@example.com');
    expect(text).not.toContain(FAMILY_ID);
    const line = lines('slack_posted')[0];
    expect(line).toMatchObject({ kind: 'family_deleted', channel: 'leavers', table: 'prod' });
    expect(line.family_id_hash).toBe(createHash('sha256').update(FAMILY_ID).digest('hex'));
  });

  it('a billing read failure never fails the delete: the line posts without a plan', async () => {
    const { res, puts } = await delWith(POD, {
      query: { writerMemberId: M_A },
      billing: new Error('ddb'),
    });
    expect(res.statusCode).toBe(200);
    expect(puts).toHaveLength(1);
    expect(posted()[0].text).not.toContain('plan:');
  });

  it('?keepFile=1 writes nothing, posts family_left_device and answers kept: file', async () => {
    const { res, body, puts } = await delWith(POD, {
      query: { keepFile: '1', writerMemberId: M_A },
    });
    expect(res.statusCode).toBe(200);
    expect(body).toEqual({ success: true, kept: 'file' });
    expect(puts).toHaveLength(0);
    expect(posted()).toHaveLength(1);
    expect(posted()[0].text).toMatch(
      /^:door: \*Family left a device \(file kept\)\* · The Parkers · id …55555555 · ios/
    );
    expect(lines('registry_left_device')[0]).toMatchObject({ outcome: 'notified', table: 'prod' });
    expect(lines('slack_posted')[0].kind).toBe('family_left_device');
    // Not a delete, so it is not measured as one.
    expect(warnSpy.mock.calls.some((c) => c[0] === '[registry] delete would be refused')).toBe(
      false
    );
  });

  it('?keepFile=1 from a non-owner, or with no writer id, posts nothing (owner-gated)', async () => {
    // The API key ships in the bundle: without this gate anyone could make the Lambda post a
    // family's name, size and plan for any id. A member leaving their own device is also not
    // the family leaving.
    const member = await delWith(POD, { query: { keepFile: '1', writerMemberId: M_B } });
    const anonymous = await delWith(POD, { query: { keepFile: '1' } });
    expect(member.body).toEqual({ success: true });
    expect(anonymous.body).toEqual({ success: true });
    expect(member.puts).toHaveLength(0);
    expect(anonymous.puts).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(lines('registry_left_device').map((l) => l.outcome)).toEqual(['not-owner', 'not-owner']);
  });

  it('?keepFile=1 on a step-1 row posts nothing (not a pod)', async () => {
    const { body, puts } = await delWith(STEP1, { query: { keepFile: '1' } });
    expect(body).toEqual({ success: true });
    expect(puts).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(lines('registry_left_device')[0].outcome).toBe('not-pod');
  });

  it('?keepFile=1 with no row or a tombstone posts nothing and says which', async () => {
    await delWith(null, { query: { keepFile: '1' } });
    await delWith({ ...POD, deletedAt: '2026-10-20T00:00:00.000Z' }, { query: { keepFile: '1' } });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(lines('registry_left_device').map((l) => l.outcome)).toEqual(['no-row', 'tombstoned']);
  });

  it('?neverFinishedOnly=1 (start over) tombstones a step-1 row and posts nothing', async () => {
    const { puts } = await delWith(STEP1, { query: { neverFinishedOnly: '1' } });
    expect(puts).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a dev-origin DELETE tombstones but posts nothing, and logs dev_table', async () => {
    const { puts } = await delWith(POD, {
      query: { writerMemberId: M_A },
      origin: 'http://localhost:5173',
    });
    expect(puts).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(lines('slack_post_skipped')[0]).toMatchObject({
      kind: 'family_deleted',
      reason: 'dev_table',
      channel: 'leavers',
      table: 'dev',
    });
  });

  it('a Slack failure never fails the DELETE', async () => {
    fetchMock.mockImplementation(async () => ({ ok: false, status: 500 }));
    const { res, puts } = await delWith(POD, { query: { writerMemberId: M_A } });
    expect(res.statusCode).toBe(200);
    expect(puts).toHaveLength(1);
    expect(lines('slack_post_failed')[0]).toMatchObject({
      kind: 'family_deleted',
      reason: 'http_error',
      http_status: 500,
    });
  });

  it('an unset webhook URL skips with no_url and no fetch', async () => {
    delete process.env.SLACK_LEAVERS_WEBHOOK_URL;
    await delWith(POD, { query: { writerMemberId: M_A } });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(lines('slack_post_skipped')[0].reason).toBe('no_url');
  });

  // ── The exit survey's reason (2026-10-23) ──────────────────────────────────

  /** Every console.log line as one string, to prove the free text never reaches CloudWatch. */
  const allLogText = () => logSpy.mock.calls.map((c) => String(c[0])).join('\n');

  it('a tombstone DELETE carries the reason and its text on the post, the id on the line', async () => {
    const { res, puts } = await delWith(POD, {
      query: { writerMemberId: M_A, reason: 'other', reasonText: 'the text' },
      billing: { familyId: FAMILY_ID, plan: 'full', status: 'active' },
    });
    expect(res.statusCode).toBe(200);
    expect(puts).toHaveLength(1);
    expect(posted()[0].text).toBe(
      ':wave: *Family deleted* · The Parkers · id …55555555 · ios · 3 members · since 2026-10-02 · google_drive · plan: magic beans (active) · reason: Something else "the text"'
    );
    expect(lines('slack_posted')[0]).toMatchObject({
      kind: 'family_deleted',
      exit_reason: 'other',
    });
    expect(lines('exit_reason_dropped')).toHaveLength(0);
    // The free text is Slack-only: never on a log line.
    expect(allLogText()).not.toContain('the text');
  });

  it('?keepFile=1 from the owner carries the reason on family_left_device', async () => {
    const { body } = await delWith(POD, {
      query: { keepFile: '1', writerMemberId: M_A, reason: 'too_slow' },
    });
    expect(body).toEqual({ success: true, kept: 'file' });
    expect(posted()[0].text).toBe(
      ':door: *Family left a device (file kept)* · The Parkers · id …55555555 · ios · 3 members · since 2026-10-02 · google_drive · reason: Too slow'
    );
    expect(lines('slack_posted')[0]).toMatchObject({
      kind: 'family_left_device',
      exit_reason: 'too_slow',
    });
  });

  it('a dev-origin DELETE logs the reason id on its dev_table skip line', async () => {
    await delWith(POD, {
      query: { writerMemberId: M_A, reason: 'just_trying' },
      origin: 'http://localhost:5173',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(lines('slack_post_skipped')[0]).toMatchObject({
      kind: 'family_deleted',
      reason: 'dev_table',
      table: 'dev',
      exit_reason: 'just_trying',
    });
  });

  it('no reason (every legacy client) logs nothing and puts exit_reason null on the line', async () => {
    await delWith(POD, { query: { writerMemberId: M_A } });
    expect(lines('exit_reason_dropped')).toHaveLength(0);
    expect(lines('slack_posted')[0].exit_reason).toBeNull();
    expect(posted()[0].text).not.toContain('reason:');
  });

  it('an unknown id is dropped with one exit_reason_dropped line; the delete still answers 200', async () => {
    const { res, puts } = await delWith(POD, {
      query: { writerMemberId: M_A, reason: 'bogus_reason', reasonText: 'secret words' },
    });
    expect(res.statusCode).toBe(200);
    expect(puts).toHaveLength(1);
    expect(lines('exit_reason_dropped')).toEqual([
      {
        msg: 'exit_reason_dropped',
        family_id_hash: createHash('sha256').update(FAMILY_ID).digest('hex'),
        reason: 'unknown-id',
      },
    ]);
    expect(posted()[0].text).not.toContain('reason:');
    expect(lines('slack_posted')[0].exit_reason).toBeNull();
    // Never the rejected value, never the text.
    expect(allLogText()).not.toContain('bogus_reason');
    expect(allLogText()).not.toContain('secret words');
  });

  it('a non-string reason is dropped as not-string', async () => {
    const { res } = await delWith(POD, {
      query: { writerMemberId: M_A, reason: ['too_slow'] },
    });
    expect(res.statusCode).toBe(200);
    expect(lines('exit_reason_dropped').map((l) => l.reason)).toEqual(['not-string']);
    expect(posted()[0].text).not.toContain('reason:');
  });

  it('text on an id that does not allow it keeps the id and drops only the text', async () => {
    await delWith(POD, {
      query: { writerMemberId: M_A, reason: 'too_slow', reasonText: 'tampered' },
    });
    expect(lines('exit_reason_dropped').map((l) => l.reason)).toEqual(['text-not-allowed']);
    expect(posted()[0].text).toMatch(/ · reason: Too slow$/);
    expect(posted()[0].text).not.toContain('tampered');
    expect(lines('slack_posted')[0].exit_reason).toBe('too_slow');
  });

  it('the text is stripped of control and bidi characters, and capped at 200 code points', async () => {
    await delWith(POD, {
      query: { writerMemberId: M_A, reason: 'other', reasonText: '\u0000 calen\u202Edar\u2066 \n' },
    });
    expect(posted()[0].text).toMatch(/ · reason: Something else "calendar"$/);

    // 199 + an astral emoji + 1 = 201 code points: the cap keeps the emoji whole.
    const long = 'a'.repeat(199) + '\u{1F600}' + 'b';
    await delWith(POD, {
      query: { writerMemberId: M_A, reason: 'missing_feature', reasonText: long },
    });
    expect(posted()).toHaveLength(2);
    expect(
      posted()[1].text.endsWith(` · reason: Missing a feature "${'a'.repeat(199)}\u{1F600}"`)
    ).toBe(true);
  });

  it('a no-row or tombstoned DELETE never logs a drop for its reason (it cannot post)', async () => {
    await delWith(null, { query: { writerMemberId: M_A, reason: 'bogus' } });
    await delWith(
      { ...POD, deletedAt: '2026-10-20T00:00:00.000Z' },
      { query: { keepFile: '1', writerMemberId: M_A, reason: 'bogus' } }
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(lines('exit_reason_dropped')).toHaveLength(0);
  });
});

describe('formatLeaverMessage — the exit reason segment (2026-10-23)', () => {
  const ROW = { familyId: FAMILY_ID, familyName: 'The Parkers' };

  it('appends the label alone for an option without text', () => {
    expect(
      formatLeaverMessage('family_deleted', ROW, null, { id: 'too_slow', label: 'Too slow' })
    ).toBe(':wave: *Family deleted* · The Parkers · id …55555555 · reason: Too slow');
  });

  it('appends the label and the quoted, escaped text for a text option', () => {
    expect(
      formatLeaverMessage(
        'family_left_device',
        ROW,
        { plan: 'basic', status: 'trialing' },
        { id: 'other', label: 'Something else', text: '<!channel> & co' }
      )
    ).toBe(
      ':door: *Family left a device (file kept)* · The Parkers · id …55555555 · plan: beanies basic (trialing) · reason: Something else "&lt;!channel&gt; &amp; co"'
    );
  });

  it('leaves the segment out with no reason (the default)', () => {
    expect(formatLeaverMessage('family_deleted', ROW, null)).toBe(
      ':wave: *Family deleted* · The Parkers · id …55555555'
    );
  });
});

describe('registry PUT: stale-writer alarms (docs/runbooks/stale-writer.md, ops repo)', () => {
  const HASH = createHash('sha256').update(FAMILY_ID).digest('hex');
  const IPHONE_UA =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  // A current body always carries `heardVia` (null when unanswered); an old build's never does.
  const current = (over = {}) => ({ provider: 'local', heardVia: null, ...over });
  const OK_BODY = { success: true, pointerAccepted: true };

  let warnSpy;
  let errorSpy;
  beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  const linesWith = (spy, prefix) =>
    spy.mock.calls.map((c) => c[0]).filter((l) => typeof l === 'string' && l.startsWith(prefix));
  const shrankLines = () => linesWith(warnSpy, '[registry] family_file_shrank');
  const staleLines = () => linesWith(logSpy, '[registry] stale_writer_seen');

  describe('family_file_shrank', () => {
    it('logs ONE line for a drop of more than 15% and 20 KB, and the PUT is unchanged', async () => {
      const { res, item } = await put(current({ beanpodSizeKb: 559 }), { beanpodSizeKb: 683 });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body)).toEqual(OK_BODY);
      expect(item.beanpodSizeKb).toBe(559);
      expect(shrankLines()).toEqual([
        `[registry] family_file_shrank family_id_hash=${HASH} old_kb=683 new_kb=559 drop_kb=124 drop_pct=18 stale_writer=false writer_tail=none device=unknown`,
      ]);
      // Hash only: the raw family id never reaches the line.
      expect(JSON.stringify(warnSpy.mock.calls)).not.toContain(FAMILY_ID);
    });

    it('names an old build, the writer tail and the device', async () => {
      await put(
        { provider: 'local', ownerMemberId: M_A, beanpodSizeKb: 419 },
        { beanpodSizeKb: 559 },
        { 'user-agent': IPHONE_UA }
      );
      const [line] = shrankLines();
      expect(line).toContain('drop_kb=140 drop_pct=25');
      expect(line).toContain('stale_writer=true');
      expect(line).toContain(`writer_tail=${M_A.slice(-6)}`);
      expect(line).toContain('device=phone/ios');
      expect(line).not.toContain(M_A);
    });

    it('stays quiet for a small shrink (under 20 KB, or under 15%)', async () => {
      await put(current({ beanpodSizeKb: 81 }), { beanpodSizeKb: 100 }); // 19 KB, 19%
      await put(current({ beanpodSizeKb: 520 }), { beanpodSizeKb: 600 }); // 80 KB, 13%
      expect(shrankLines()).toEqual([]);
    });

    it('stays quiet for growth', async () => {
      await put(current({ beanpodSizeKb: 683 }), { beanpodSizeKb: 419 });
      expect(shrankLines()).toEqual([]);
    });

    it('stays quiet with no stored size (a first write, or a row that never had one)', async () => {
      await put(current({ beanpodSizeKb: 10 }));
      await put(current({ beanpodSizeKb: 10 }), { createdAt: '2026-01-01T00:00:00.000Z' });
      expect(shrankLines()).toEqual([]);
    });

    it('stays quiet with no usable new size (omitted, negative, not a number)', async () => {
      const omitted = await put(current(), { beanpodSizeKb: 683 });
      await put(current({ beanpodSizeKb: -5 }), { beanpodSizeKb: 683 });
      await put(current({ beanpodSizeKb: 'tiny' }), { beanpodSizeKb: 683 });
      expect(omitted.item.beanpodSizeKb).toBe(683);
      expect(shrankLines()).toEqual([]);
    });

    it('stays quiet for a localhost origin (the dev table)', async () => {
      const { item } = await put(
        current({ beanpodSizeKb: 559 }),
        { beanpodSizeKb: 683 },
        { origin: 'http://localhost:5173' }
      );
      expect(item.beanpodSizeKb).toBe(559);
      expect(shrankLines()).toEqual([]);
    });

    it('a failing log line never changes the PUT', async () => {
      warnSpy.mockImplementation(() => {
        throw new Error('log sink down');
      });
      const { res, item } = await put(current({ beanpodSizeKb: 559 }), { beanpodSizeKb: 683 });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body)).toEqual(OK_BODY);
      expect(item.beanpodSizeKb).toBe(559);
      expect(errorSpy.mock.calls[0][0]).toBe(
        '[registry] file-shrink check failed; the PUT carries on'
      );
    });
  });

  describe('stale_writer_seen', () => {
    it('logs ONE line for a body with no heardVia key, and the PUT is unchanged', async () => {
      const { res, item } = await put(
        { provider: 'local', ownerMemberId: M_A, beanpodSizeKb: 559.4, isLoginEvent: true },
        { beanpodSizeKb: 683 },
        { 'user-agent': IPHONE_UA }
      );
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body)).toEqual(OK_BODY);
      expect(item.beanpodSizeKb).toBe(559);
      expect(staleLines()).toEqual([
        `[registry] stale_writer_seen family_id_hash=${HASH} writer_tail=${M_A.slice(-6)} device=phone/ios sent_kb=559 login=true`,
      ]);
      expect(JSON.stringify(logSpy.mock.calls)).not.toContain(FAMILY_ID);
    });

    it('stays quiet for a current body (heardVia present, even null)', async () => {
      await put(current({ beanpodSizeKb: 100 }));
      await put(current({ heardVia: 'friend' }));
      expect(staleLines()).toEqual([]);
    });

    it('prefers writerMemberId for the tail and says none without a size', async () => {
      await put({ provider: 'local', ownerMemberId: M_A, writerMemberId: M_B });
      expect(staleLines()[0]).toContain(
        `writer_tail=${M_B.slice(-6)} device=unknown sent_kb=none login=false`
      );
    });

    it('still counts a PUT the registry refuses (a member writing to a deleted family)', async () => {
      const { res, item } = await put(
        { provider: 'local', writerMemberId: M_B },
        { deletedAt: '2026-09-01T00:00:00.000Z', ownerMemberId: M_A }
      );
      expect(JSON.parse(res.body)).toEqual({ success: true, pointerAccepted: false });
      expect(item).toBeNull();
      expect(staleLines()).toHaveLength(1);
    });

    it('stays quiet for a localhost origin (the dev table)', async () => {
      await put({ provider: 'local' }, null, { origin: 'http://localhost:5173' });
      expect(staleLines()).toEqual([]);
    });

    it('a failing log line never changes the PUT', async () => {
      logSpy.mockImplementation((line) => {
        if (String(line).startsWith('[registry] stale_writer_seen'))
          throw new Error('log sink down');
      });
      const { res, item } = await put({ provider: 'local', beanpodSizeKb: 50 });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.body)).toEqual(OK_BODY);
      expect(item.beanpodSizeKb).toBe(50);
      expect(errorSpy.mock.calls[0][0]).toBe(
        '[registry] stale-writer check failed; the PUT carries on'
      );
    });
  });
});
