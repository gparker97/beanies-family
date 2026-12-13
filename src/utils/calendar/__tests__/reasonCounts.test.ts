import { describe, expect, it } from 'vitest';
import { reasonCounts } from '../reasonCounts';

describe('reasonCounts', () => {
  it('counts each reason, sorted by reason, comma-joined', () => {
    expect(
      reasonCounts(['zone-date-shift', 'reanchor-ordinal', 'beanies-stray', 'reanchor-ordinal'])
    ).toBe('beanies-stray=1,reanchor-ordinal=2,zone-date-shift=1');
  });

  it('is empty for no reasons', () => {
    expect(reasonCounts([])).toBe('');
  });

  it('reads any iterable, not only arrays', () => {
    function* reasons() {
      yield 'not-organizer';
      yield 'cancelled';
    }
    expect(reasonCounts(reasons())).toBe('cancelled=1,not-organizer=1');
  });
});
