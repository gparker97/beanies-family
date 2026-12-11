/**
 * ONE RULE, THREE COPIES. Which Stripe statuses count as paying is restated in each Lambda that
 * needs it (every Lambda is its own zip, so none can import another's):
 *
 *   * billing     `subscription.mjs`   blocks a second checkout; the reconciler and the alarms
 *                                      treat such a row as a family with a plan
 *   * registry    `entitlement.mjs`    the entitlement answer (`active`)
 *   * ai-extract  `allowance.mjs`      the AI allowance tier
 *
 * If they drift, a family could read as paying in the app while billing sells it a second plan, or
 * ai-extract drops it to the trial allowance. This test pins all three together.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SUBSCRIBED_STATUSES as BILLING } from '../subscription.mjs';
import { SUBSCRIBED_STATUSES as REGISTRY } from '../../registry/entitlement.mjs';
import { SUBSCRIBED_STATUSES as AI_EXTRACT } from '../../ai-extract/allowance.mjs';

const sorted = (set) => [...set].sort();

describe('the subscribed-status set is the same in billing, registry and ai-extract', () => {
  it('billing equals registry', () => assert.deepEqual(sorted(BILLING), sorted(REGISTRY)));
  it('billing equals ai-extract', () => assert.deepEqual(sorted(BILLING), sorted(AI_EXTRACT)));
  it('is exactly active, trialing, past_due', () =>
    assert.deepEqual(sorted(BILLING), ['active', 'past_due', 'trialing']));
});
