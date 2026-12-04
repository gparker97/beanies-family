import { describe, it, expect, vi, beforeEach } from 'vitest';

const logEvent = vi.hoisted(() => vi.fn());
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent }));

import { setReviewMomentHandler, signalReviewMoment } from '../reviewMoments';

describe('reviewMoments seam', () => {
  beforeEach(() => {
    setReviewMomentHandler(null);
    logEvent.mockClear();
  });

  it('is a no-op with no handler', () => {
    expect(() => signalReviewMoment('recipe')).not.toThrow();
  });

  it('passes the signal to the handler', () => {
    const fn = vi.fn();
    setReviewMomentHandler(fn);
    signalReviewMoment('todo-done');
    expect(fn).toHaveBeenCalledWith('todo-done');
  });

  it('contains a throwing handler and logs it', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    setReviewMomentHandler(() => {
      throw new Error('boom');
    });
    expect(() => signalReviewMoment('activity')).not.toThrow();
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'warn',
        surface: 'store-review',
        context: { action: 'handler-threw', kind: 'activity' },
      })
    );
  });

  it('clears with null', () => {
    const fn = vi.fn();
    setReviewMomentHandler(fn);
    setReviewMomentHandler(null);
    signalReviewMoment('activity');
    expect(fn).not.toHaveBeenCalled();
  });
});
