import { describe, it, expect } from 'vitest';
import { deterministicEventId, isDeterministicEventId } from '../deterministicEventId';
import { googleCalendarProvider } from '..';

describe('deterministicEventId', () => {
  it('is stable and valid base32hex', () => {
    const id = deterministicEventId('a1b2c3d4-e5f6-4789-a0b1-c2d3e4f5a6b7');
    expect(id).toBe(deterministicEventId('a1b2c3d4-e5f6-4789-a0b1-c2d3e4f5a6b7'));
    expect(id).toMatch(/^[0-9a-v]+$/); // Google base32hex charset
    expect(id.length).toBeGreaterThanOrEqual(5);
    expect(id.length).toBeLessThanOrEqual(1024);
  });

  it('produces distinct ids for distinct activities, same id for same (cross-device dedup)', () => {
    expect(deterministicEventId('aaaa')).not.toBe(deterministicEventId('bbbb'));
    expect(deterministicEventId('AAAA-1111')).toBe(deterministicEventId('aaaa-1111'));
  });

  it('throws on empty input', () => {
    expect(() => deterministicEventId('')).toThrow();
  });
});

describe('isDeterministicEventId (the import own-event check, moved from planImport)', () => {
  it('recognises the id of a UUID activity', () => {
    expect(
      isDeterministicEventId(deterministicEventId('a1b2c3d4-e5f6-4789-a0b1-c2d3e4f5a6b7'))
    ).toBe(true);
  });

  it("keeps the import's exact pattern: a padded or non-UUID derived id is NOT recognised", () => {
    // Pinned on purpose: a re-derivation would change which events the import offers.
    expect(isDeterministicEventId(deterministicEventId('ab'))).toBe(false); // padded to 5
    expect(isDeterministicEventId(deterministicEventId('not-a-uuid'))).toBe(false);
  });

  it('rejects foreign ids', () => {
    expect(isDeterministicEventId('abc123_R20260915')).toBe(false);
    expect(isDeterministicEventId('B' + '0'.repeat(32))).toBe(false);
    expect(isDeterministicEventId('b' + 'w'.repeat(32))).toBe(false);
  });

  it('is the Google module’s own-event rule', () => {
    expect(googleCalendarProvider.ownEventIds?.derive).toBe(deterministicEventId);
    expect(googleCalendarProvider.ownEventIds?.isDerived).toBe(isDeterministicEventId);
  });
});
