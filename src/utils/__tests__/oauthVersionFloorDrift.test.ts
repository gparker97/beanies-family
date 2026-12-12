/**
 * Client vs OAuth proxy drift for the app version floor (stale-file protection, plan 2026-12-11 R1).
 *
 * The proxy Lambda is its own zip and shares no module with `src/`, so it carries an inlined
 * copy of `compareAppVersions` and its own spelling of the refusal code. This test is the one
 * place that sees both sides (client vitest importing the Lambda's `.mjs`, the convention
 * `telemetryAllowlistDrift.test.ts` set), so a grammar change on either side, or a renamed
 * code, fails CI instead of silently refusing current builds or letting old ones through.
 */
import { describe, it, expect } from 'vitest';
import { compareAppVersions, isComparableVersion } from '../compareAppVersions';
import { classifyDriveFailure } from '../podAccess';
import {
  APP_UPDATE_REQUIRED_CODE,
  isAppUpdateRequired,
  isPermanentRefreshFailure,
  isRefreshRejection,
} from '@/services/google/refreshFailure';
// Plain JS with no .d.ts: imported for their runtime values only.
// @ts-expect-error: no type declarations for the Lambda source.
import * as oauthLambda from '../../../infrastructure/lambda/oauth/index.mjs';
// @ts-expect-error: no type declarations for the Lambda source.
import * as telemetryLambda from '../../../infrastructure/lambda/telemetry/index.mjs';

const lambdaCompare = oauthLambda.compareAppVersions as (a: unknown, b: unknown) => number | null;
const lambdaIsComparable = oauthLambda.isComparableVersion as (s: unknown) => boolean;

const VERSIONS = [
  '0',
  '0.9',
  '0.9.1',
  '0.9.1R1',
  '0.9.6R1',
  '0.9.9R6',
  '0.15R2',
  '0.16',
  '0.16.0',
  '1.8.2',
  '1.8R9',
  '1.9',
  '1.9.0',
  '1.9R1',
  '1.10',
  '2.0',
  '999999.999999.999999R999999',
  ' 1.9 ',
  // Not versions: both sides must answer null / false for every one.
  '',
  '01.9',
  '1.09',
  '1.9.0.1',
  '1.9-beta',
  '1.9r1',
  'v1.9',
  '1000000',
  'latest',
  '1..9',
];

describe('the OAuth proxy comparator matches src/utils/compareAppVersions.ts', () => {
  it('the Lambda exports its copy', () => {
    expect(typeof lambdaCompare).toBe('function');
    expect(typeof lambdaIsComparable).toBe('function');
  });

  it.each(VERSIONS)('isComparableVersion(%j) agrees', (v) => {
    expect(lambdaIsComparable(v)).toBe(isComparableVersion(v));
  });

  it('compareAppVersions agrees on every ordered pair', () => {
    for (const a of VERSIONS) {
      for (const b of VERSIONS) {
        expect(lambdaCompare(a, b), `${JSON.stringify(a)} vs ${JSON.stringify(b)}`).toBe(
          compareAppVersions(a, b)
        );
      }
    }
  });

  it('answers null for a non-string instead of throwing (a client may send anything)', () => {
    expect(lambdaCompare(1.9, '1.9')).toBeNull();
    expect(lambdaCompare(undefined, '1.9')).toBeNull();
    expect(lambdaIsComparable(1.9)).toBe(false);
  });
});

describe('the refusal code and wording, end to end', () => {
  const description = oauthLambda.APP_UPDATE_REQUIRED_DESCRIPTION as string;
  // Exactly what `oauthProxy.refreshAccessToken` throws for the proxy's 426.
  const refreshMessage = `Token refresh failed: HTTP 426 — ${oauthLambda.APP_UPDATE_REQUIRED_ERROR}: ${description}`;

  it('is one code on the proxy, the telemetry Lambda and the client', () => {
    expect(oauthLambda.APP_UPDATE_REQUIRED_ERROR).toBe(APP_UPDATE_REQUIRED_CODE);
    expect(telemetryLambda.APP_UPDATE_REQUIRED_CODE).toBe(APP_UPDATE_REQUIRED_CODE);
  });

  it('the phrase the telemetry Lambda matches old builds on is in the refusal text', () => {
    // Builds before 2026-09-23 keep only the description, so the "do not page" predicate keys on
    // this phrase for them.
    expect(telemetryLambda.APP_UPDATE_REFUSAL_PHRASE).toBe(oauthLambda.APP_UPDATE_REQUIRED_PHRASE);
    expect(description).toContain(oauthLambda.APP_UPDATE_REQUIRED_PHRASE);
  });

  it('a fix-era client reads the real refusal as "update", never as a dead or refused grant', () => {
    expect(isAppUpdateRequired(refreshMessage)).toBe(true);
    expect(isRefreshRejection(refreshMessage)).toBe(false);
    expect(isPermanentRefreshFailure(refreshMessage)).toBe(false);
    expect(classifyDriveFailure(new Error(refreshMessage))).toBe('APP_TOO_OLD');
  });

  it("the description alone trips none of this build's classifiers (what an old build keeps)", () => {
    expect(isPermanentRefreshFailure(description)).toBe(false);
    expect(isRefreshRejection(description)).toBe(false);
    expect(/silent refresh failed/i.test(description)).toBe(false);
  });

  it('the Lambda degraded pod-access codes include APP_TOO_OLD', () => {
    expect((telemetryLambda.POD_ACCESS_DEGRADED_CODES as Set<string>).has('APP_TOO_OLD')).toBe(
      true
    );
  });
});
