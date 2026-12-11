import type { LanguageCode } from '@/types/models';
import { formatUiDateTime, formatUiInstantDate, formatUiTime } from '@/utils/uiLocale';

/**
 * The LOCAL time and date a magic-beans allowance resets (#95).
 *
 * The server's usage day and month are UTC (the usage table's sort key), so `resetsAt` is the next
 * UTC midnight or UTC month start. Families think in their own clock, so every surface shows that
 * instant in local time ("more at 8am" in Singapore), which is the decision recorded in the plan.
 * One helper so the quota prompt and the plan card can never render it differently. Both parts
 * follow the app language (Chinese shows Chinese dates and times). `dateTime` is the combined
 * form, from the same formatter as the trial end, so the plan card's two lines read alike.
 *
 * Null for an unparseable instant, so a caller falls back to copy without a time rather than
 * rendering "NaN".
 */
export function allowanceResetParts(
  resetsAt: string,
  lang: LanguageCode | undefined
): { time: string; date: string; dateTime: string } | null {
  const date = formatUiInstantDate(resetsAt, lang);
  const dateTime = formatUiDateTime(resetsAt, lang);
  if (date === null || dateTime === null) return null;
  return { time: formatUiTime(new Date(resetsAt).getTime(), lang), date, dateTime };
}
