import { describe, it, expect } from 'vitest';
import {
  decideStoreReviewAsk,
  parseStoreReviewState,
  recordOpenDay,
  recordTodoDone,
  withinPromptGap,
  PROMPT_GAP_MS,
  REVIEW_MOMENT_FEATURES,
  STORE_REVIEW_INTERVAL_MS,
  STORE_REVIEW_MIN_ACCOUNT_AGE_MS,
  STREAK_DAYS,
  TODOS_PER_DAY,
} from '../storeReviewCadence';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_700_000_000_000;
const iso = (ms: number) => new Date(ms).toISOString();
const OLD_ACCOUNT = iso(NOW - 30 * DAY);

describe('withinPromptGap', () => {
  it('is false for a missing or unparseable stamp', () => {
    expect(withinPromptGap(undefined, NOW)).toBe(false);
    expect(withinPromptGap('not a date', NOW)).toBe(false);
  });

  it('is true inside the gap and false at its edge', () => {
    expect(withinPromptGap(iso(NOW - PROMPT_GAP_MS + 1000), NOW)).toBe(true);
    expect(withinPromptGap(iso(NOW - PROMPT_GAP_MS), NOW)).toBe(false);
  });

  it('reads the feedback popup date-only stamp', () => {
    // `feedbackLastPromptedAt` is stored as YYYY-MM-DD.
    const today = new Date(NOW).toISOString().slice(0, 10);
    expect(withinPromptGap(today, NOW)).toBe(true);
  });

  it('treats a slightly-future stamp (clock skew) as within the gap', () => {
    expect(withinPromptGap(iso(NOW + DAY), NOW)).toBe(true);
  });

  it("keeps a date-only stamp seen from far east of UTC (today's stamp is hours ahead)", () => {
    // UTC+14 at 00:30 on Dec 5: the stamp '2026-12-05' is UTC midnight, 13.5 h after now.
    const now = Date.parse('2026-12-04T10:30:00Z');
    expect(withinPromptGap('2026-12-05', now)).toBe(true);
  });

  it('ignores a stamp written while the clock was far ahead', () => {
    expect(withinPromptGap(iso(NOW + DAY + 1000), NOW)).toBe(false);
    expect(withinPromptGap(iso(NOW + 4 * 365 * DAY), NOW)).toBe(false);
  });
});

describe('decideStoreReviewAsk', () => {
  const base = { device: {}, accountCreatedAt: OLD_ACCOUNT, nowMs: NOW };

  it('is ok for an old account never asked and no recent feedback popup', () => {
    expect(decideStoreReviewAsk(base)).toBe('ok');
  });

  it('fails closed on a missing or invalid account creation date', () => {
    expect(decideStoreReviewAsk({ ...base, accountCreatedAt: undefined })).toBe('account-age');
    expect(decideStoreReviewAsk({ ...base, accountCreatedAt: 'garbage' })).toBe('account-age');
  });

  it('refuses a young account', () => {
    const young = iso(NOW - STORE_REVIEW_MIN_ACCOUNT_AGE_MS + 1000);
    expect(decideStoreReviewAsk({ ...base, accountCreatedAt: young })).toBe('account-age');
    const exactly = iso(NOW - STORE_REVIEW_MIN_ACCOUNT_AGE_MS);
    expect(decideStoreReviewAsk({ ...base, accountCreatedAt: exactly })).toBe('ok');
  });

  it('refuses inside the 60-day cooldown and allows after it', () => {
    const recent = { lastAskedAt: iso(NOW - STORE_REVIEW_INTERVAL_MS + 1000) };
    expect(decideStoreReviewAsk({ ...base, device: recent })).toBe('cooldown');
    const old = { lastAskedAt: iso(NOW - STORE_REVIEW_INTERVAL_MS) };
    expect(decideStoreReviewAsk({ ...base, device: old })).toBe('ok');
  });

  it('does not let a far-future stamp hold the cooldown for years', () => {
    const skew = { lastAskedAt: iso(NOW + DAY) };
    expect(decideStoreReviewAsk({ ...base, device: skew })).toBe('cooldown');
    const farFuture = { lastAskedAt: iso(NOW + 4 * 365 * DAY) };
    expect(decideStoreReviewAsk({ ...base, device: farFuture })).toBe('ok');
  });

  it('refuses within 7 days of the feedback popup', () => {
    const fb = iso(NOW - 2 * DAY);
    expect(decideStoreReviewAsk({ ...base, feedbackLastPromptedAt: fb })).toBe('feedback-gap');
    const fbOld = iso(NOW - 8 * DAY);
    expect(decideStoreReviewAsk({ ...base, feedbackLastPromptedAt: fbOld })).toBe('ok');
  });
});

describe('parseStoreReviewState', () => {
  it('is empty for anything that is not a plain object', () => {
    expect(parseStoreReviewState(null)).toEqual({});
    expect(parseStoreReviewState('x')).toEqual({});
    expect(parseStoreReviewState([1, 2])).toEqual({});
  });

  it('keeps well-typed fields and drops the rest one by one', () => {
    expect(
      parseStoreReviewState({
        lastAskedAt: iso(NOW),
        streakDay: '2026-12-01',
        streakLen: 'three',
        todoDay: 20261201,
        todoCount: 1,
        extra: true,
      })
    ).toEqual({ lastAskedAt: iso(NOW), streakDay: '2026-12-01', todoCount: 1 });
  });

  it('drops an unparseable stamp, a malformed day and a negative or fractional count', () => {
    expect(
      parseStoreReviewState({
        lastAskedAt: 'nope',
        streakDay: '1 Dec',
        streakLen: -1,
        todoCount: 1.5,
      })
    ).toEqual({});
  });
});

describe('recordOpenDay', () => {
  it('starts a streak at 1', () => {
    const r = recordOpenDay({}, '2026-12-01');
    expect(r).toEqual({
      state: { streakDay: '2026-12-01', streakLen: 1 },
      changed: true,
      reached: false,
    });
  });

  it('is a no-op on the same day', () => {
    const s = { streakDay: '2026-12-01', streakLen: 4 };
    const r = recordOpenDay(s, '2026-12-01');
    expect(r.changed).toBe(false);
    expect(r.reached).toBe(false);
    expect(r.state).toBe(s);
  });

  it('extends on the next day and reaches at STREAK_DAYS, then on every later day', () => {
    let s = {};
    const days = [
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ];
    const reached: boolean[] = [];
    for (const d of days) {
      const r = recordOpenDay(s, d);
      s = r.state;
      reached.push(r.reached);
    }
    expect(STREAK_DAYS).toBe(5);
    expect(reached).toEqual([false, false, false, false, true, true]);
  });

  it('restarts after a gap or a clock that moved back', () => {
    expect(
      recordOpenDay({ streakDay: '2026-12-01', streakLen: 4 }, '2026-12-03').state.streakLen
    ).toBe(1);
    expect(
      recordOpenDay({ streakDay: '2026-12-01', streakLen: 4 }, '2026-11-30').state.streakLen
    ).toBe(1);
  });

  it('keeps unrelated fields', () => {
    const r = recordOpenDay({ lastAskedAt: iso(NOW), todoCount: 1 }, '2026-12-01');
    expect(r.state.lastAskedAt).toBe(iso(NOW));
    expect(r.state.todoCount).toBe(1);
  });
});

describe('recordTodoDone', () => {
  it('reaches exactly once, on the TODOS_PER_DAY-th completion of the day', () => {
    expect(TODOS_PER_DAY).toBe(2);
    let s = {};
    const reached: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const r = recordTodoDone(s, '2026-12-01');
      s = r.state;
      reached.push(r.reached);
    }
    expect(reached).toEqual([false, true, false, false]);
  });

  it('restarts on a new day', () => {
    const r = recordTodoDone({ todoDay: '2026-12-01', todoCount: 5 }, '2026-12-02');
    expect(r.state).toEqual({ todoDay: '2026-12-02', todoCount: 1 });
    expect(r.reached).toBe(false);
  });
});

describe('REVIEW_MOMENT_FEATURES', () => {
  it('counts the plan triggers and none of the excluded features', () => {
    for (const f of [
      'activity',
      'vacation',
      'transaction',
      'chore',
      'favorite',
      'member_note',
    ] as const) {
      expect(REVIEW_MOMENT_FEATURES.has(f)).toBe(true);
    }
    for (const f of ['goal', 'asset', 'todo', 'medication', 'emergency_contact'] as const) {
      expect(REVIEW_MOMENT_FEATURES.has(f)).toBe(false);
    }
  });
});
