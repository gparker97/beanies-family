/**
 * `reanchor-ordinal=2,zone-date-shift=1`: each reason counted, sorted by reason, comma-joined.
 * The one formatter for per-reason telemetry `detail` strings (plan 2026-12-13 section 5), so
 * the calendar file import's refusals and the Google import's skips read the same way in
 * CloudWatch. Pure. Empty input gives `''`.
 */
export function reasonCounts(reasons: Iterable<string>): string {
  const counts = new Map<string, number>();
  for (const reason of reasons) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return [...counts]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([r, n]) => `${r}=${n}`)
    .join(',');
}
