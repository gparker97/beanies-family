/**
 * The feedback popup's half of the coordination with the store review ask: it never
 * auto-opens within 7 days of this device's review ask, and it says so only when it would
 * otherwise have opened.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const logEvent = vi.hoisted(() => vi.fn());
vi.mock('@/services/telemetry/logEvent', () => ({ logEvent }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));

import { useFeedbackModal } from '../useFeedbackModal';
import { __resetSessionInterruptionForTests, wasInterrupted } from '../useSessionInterruption';
import { saveStoreReviewState } from '@/utils/storeReviewState';

const DAY = 24 * 60 * 60 * 1000;

function settings(overrides: { feedbackOptOut?: boolean } = {}) {
  return {
    feedbackOptOut: overrides.feedbackOptOut ?? false,
    settings: { createdAt: new Date(Date.now() - 60 * DAY).toISOString() },
    recordFeedbackPrompted: vi.fn(),
  };
}

describe('maybeAutoPromptFeedback and the store review gap', () => {
  const modal = useFeedbackModal();

  beforeEach(() => {
    localStorage.clear();
    logEvent.mockClear();
    __resetSessionInterruptionForTests();
    modal.close();
  });

  it('opens when due and no review ask is recent', () => {
    const s = settings();
    modal.maybeAutoPromptFeedback(s);
    expect(modal.isOpen.value).toBe(true);
    expect(s.recordFeedbackPrompted).toHaveBeenCalled();
  });

  it('stays closed within 7 days of a review ask, logs the skip, and keeps the slot free', () => {
    saveStoreReviewState({ lastAskedAt: new Date(Date.now() - 3 * DAY).toISOString() });
    const s = settings();
    modal.maybeAutoPromptFeedback(s);
    expect(modal.isOpen.value).toBe(false);
    expect(s.recordFeedbackPrompted).not.toHaveBeenCalled();
    expect(wasInterrupted()).toBe(false);
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'feedback-auto-prompt',
        context: { action: 'skip', detail: 'store-review-gap' },
      })
    );
  });

  it('opens again once the gap has passed', () => {
    saveStoreReviewState({ lastAskedAt: new Date(Date.now() - 8 * DAY).toISOString() });
    modal.maybeAutoPromptFeedback(settings());
    expect(modal.isOpen.value).toBe(true);
  });

  it('does not log the gap when the popup was not due anyway', () => {
    saveStoreReviewState({ lastAskedAt: new Date().toISOString() });
    modal.maybeAutoPromptFeedback(settings({ feedbackOptOut: true }));
    expect(logEvent).not.toHaveBeenCalled();
  });
});
