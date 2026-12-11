import { describe, expect, it } from 'vitest';
import {
  ALARMING_PREFIXES,
  SHRINK_MIN_KB,
  SHRINK_MIN_PCT,
  alarmLine,
  fileShrink,
  isStaleWriterBody,
} from './alarms.mjs';

describe('ALARMING_PREFIXES', () => {
  it('is frozen, and every prefix is a [registry] line', () => {
    expect(Object.isFrozen(ALARMING_PREFIXES)).toBe(true);
    for (const prefix of Object.values(ALARMING_PREFIXES)) {
      expect(prefix).toMatch(/^\[registry\] [a-z_]+$/);
    }
  });

  it('no prefix is the start of another (one metric filter could count both)', () => {
    const all = Object.values(ALARMING_PREFIXES);
    for (const a of all) {
      for (const b of all) if (a !== b) expect(b.startsWith(a)).toBe(false);
    }
  });
});

describe('fileShrink', () => {
  it('fires for the incident sizes (683 to 559, then 559 to 419)', () => {
    expect(fileShrink(683, 559)).toEqual({ dropKb: 124, dropPct: 18 });
    expect(fileShrink(559, 419)).toEqual({ dropKb: 140, dropPct: 25 });
  });

  it('needs BOTH more than 15% and more than 20 KB', () => {
    expect(SHRINK_MIN_PCT).toBe(15);
    expect(SHRINK_MIN_KB).toBe(20);
    expect(fileShrink(100, 79)).toEqual({ dropKb: 21, dropPct: 21 });
    expect(fileShrink(100, 81)).toBeNull(); // 19%, but only 19 KB
    expect(fileShrink(1000, 860)).toBeNull(); // 140 KB, but only 14%
    expect(fileShrink(30, 5)).toEqual({ dropKb: 25, dropPct: 83 });
  });

  it('is strict at both boundaries (exactly 15% or exactly 20 KB does not fire)', () => {
    expect(fileShrink(200, 170)).toBeNull(); // exactly 15%, 30 KB
    expect(fileShrink(100, 80)).toBeNull(); // 20%, exactly 20 KB
  });

  it('is null for growth, no change, or a missing or unusable size', () => {
    expect(fileShrink(419, 683)).toBeNull();
    expect(fileShrink(683, 683)).toBeNull();
    for (const bad of [undefined, null, 'big', NaN, Infinity, -1]) {
      expect(fileShrink(bad, 10)).toBeNull();
      expect(fileShrink(683, bad)).toBeNull();
    }
  });
});

describe('isStaleWriterBody', () => {
  it('is true for a body with no heardVia key (a build older than 0.91.1)', () => {
    expect(isStaleWriterBody({})).toBe(true);
    expect(isStaleWriterBody({ provider: 'google_drive', beanpodSizeKb: 559 })).toBe(true);
  });

  it('is false whenever the key is present, null included (every build from 0.91.1)', () => {
    expect(isStaleWriterBody({ heardVia: null })).toBe(false);
    expect(isStaleWriterBody({ heardVia: 'friend' })).toBe(false);
    expect(isStaleWriterBody({ heardVia: undefined })).toBe(false);
  });

  it('is false for anything that is not a JSON object', () => {
    for (const body of [null, undefined, [], 'x', 3, true]) {
      expect(isStaleWriterBody(body)).toBe(false);
    }
  });
});

describe('alarmLine', () => {
  it('puts the prefix first and key=value pairs after it', () => {
    expect(alarmLine('[registry] x', { a: 1, b: 'two', c: false })).toBe(
      '[registry] x a=1 b=two c=false'
    );
  });
});
