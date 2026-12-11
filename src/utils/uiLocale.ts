/**
 * The UI language as a BCP-47 locale, for `Intl` date formatting that must follow the
 * app's language rather than the browser's (a shared picture or a list title should not be
 * half-translated). English is American: month before day ("Sep 28").
 */
import type { LanguageCode } from '@/types/models';

export const UI_LOCALE: Readonly<Record<LanguageCode, string>> = Object.freeze({
  en: 'en-US',
  zh: 'zh-CN',
});

/** The locale for a UI language, falling back to American English. */
export function uiLocale(lang: LanguageCode | undefined): string {
  return (lang && UI_LOCALE[lang]) || UI_LOCALE.en;
}

/** A local calendar date ("2026-09-28") formatted in the UI language. */
export function formatUiDate(
  dateISO: string,
  lang: LanguageCode | undefined,
  options: Intl.DateTimeFormatOptions
): string {
  return new Intl.DateTimeFormat(uiLocale(lang), options).format(new Date(`${dateISO}T00:00:00`));
}

/** A wall-clock time ("4:40 AM", "上午4:40") for an epoch-ms instant, in the UI language. */
export function formatUiTime(ms: number, lang: LanguageCode | undefined): string {
  return new Intl.DateTimeFormat(uiLocale(lang), { hour: 'numeric', minute: '2-digit' }).format(
    new Date(ms)
  );
}

/** An ISO instant as a medium date plus short local time ("Jan 16, 2027, 9:19 AM"), in the UI
 *  language and the device's zone. Null for an unparseable instant. */
export function formatUiDateTime(iso: string, lang: LanguageCode | undefined): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return new Intl.DateTimeFormat(uiLocale(lang), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(at);
}

/** The LOCAL calendar date of an ISO instant ("Jan 16, 2027", "2027年1月16日"), in the UI
 *  language. Null for an unparseable instant. */
export function formatUiInstantDate(iso: string, lang: LanguageCode | undefined): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const local = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  return formatUiDate(local, lang, { dateStyle: 'medium' });
}
