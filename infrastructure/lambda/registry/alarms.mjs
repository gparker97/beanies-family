/**
 * Log prefixes that have a CloudWatch metric filter + alarm in the ops repo's
 * `modules/registry/main.tf`, and the two pure checks that decide when the PUT arm writes them.
 *
 * Declared in one place and IMPORTED by the handler, so the ops repo's
 * `infrastructure/__tests__/alarm-prefixes.test.mjs` can read the Terraform and assert every
 * prefix is a filter pattern there verbatim (the billing `alarms.mjs` pattern). A drifted prefix
 * then fails that test instead of silently disarming an alarm. A separate file, not index.mjs, so
 * that test imports no AWS SDK. Change a value here and the Terraform pattern together.
 *
 * Why these exist: devices still running web builds from July/August 2026 blind-overwrote a
 * family's Drive file with months-old data (the file shrank from ~683 KB to ~559 KB, later to
 * ~419 KB) and nothing alerted. Runbook: `docs/runbooks/stale-writer.md` in the ops repo.
 */

/** A PUT reported a family file much smaller than the stored size (`fileShrink`). */
export const FAMILY_FILE_SHRANK_PREFIX = '[registry] family_file_shrank';
/** A PUT came from a build older than 0.91.1 (`isStaleWriterBody`). */
export const STALE_WRITER_PREFIX = '[registry] stale_writer_seen';

export const ALARMING_PREFIXES = Object.freeze({
  familyFileShrank: FAMILY_FILE_SHRANK_PREFIX,
  staleWriter: STALE_WRITER_PREFIX,
});

/** A shrink alarms only when it is more than this percentage of the stored size... */
export const SHRINK_MIN_PCT = 15;
/** ...AND more than this many KB, so a tiny file's ordinary churn never pages. */
export const SHRINK_MIN_KB = 20;

const isSizeKb = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/**
 * `{ dropKb, dropPct }` when `newKb` is more than `SHRINK_MIN_PCT`% AND more than `SHRINK_MIN_KB`
 * below `oldKb`; null otherwise, including when either size is missing or not a size. Both
 * conditions, so neither a large file's small wobble nor a small file's large ratio pages.
 *
 * Note what it cannot know: the PUT body carries no compaction flag, so a manual compact (a
 * legitimate shrink) passes this check too. Compaction is rare and manual, so the alarm says so
 * rather than staying silent for it.
 */
export function fileShrink(oldKb, newKb) {
  if (!isSizeKb(oldKb) || !isSizeKb(newKb)) return null;
  const dropKb = oldKb - newKb;
  if (dropKb <= SHRINK_MIN_KB || dropKb * 100 <= oldKb * SHRINK_MIN_PCT) return null;
  return { dropKb, dropPct: Math.round((dropKb / oldKb) * 100) };
}

/**
 * True for a PUT body from a build older than 0.91.1. No build sends its app version (here or to
 * the telemetry firehose), so this reads the wire format instead: every build from 0.91.1
 * (2026-10-03, #121) sends a `heardVia` key on EVERY registry PUT (`opts.heardVia ?? null` in
 * `syncStore.buildRegistryPayload`, the one builder all PUTs use), so a body without the key is an
 * older build. 0.91.1 is the nearest such boundary to the 0.91.2 floor: no always-sent key was
 * added between them. Key PRESENCE, never truthiness: `heardVia: null` is a current build.
 */
export function isStaleWriterBody(body) {
  return (
    body !== null &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    !Object.prototype.hasOwnProperty.call(body, 'heardVia')
  );
}

/** `key=value` pairs, space-separated, after the prefix (the billing alarm-line shape). */
export function alarmLine(prefix, fields) {
  return [prefix, ...Object.entries(fields).map(([k, v]) => `${k}=${v}`)].join(' ');
}
