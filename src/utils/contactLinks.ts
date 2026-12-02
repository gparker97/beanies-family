/**
 * Contact links: turn a phone number or email address into a `tel:` / `mailto:` href,
 * and find them inside free text. Pure helpers; the OS decides which app opens.
 *
 * Deliberately NOT routed through `safeExternalHref` / `openExternal` (http/https only).
 * Conservative on purpose: a false negative leaves plain text, a false positive turns a
 * date, price or id into a dial link.
 */

export interface ContactSegment {
  kind: 'text' | 'phone' | 'email';
  text: string;
  href?: string;
}

// 3, so a short emergency number in a dedicated phone field (911, 999, 995) still dials.
const MIN_PHONE_DIGITS_HREF = 3;
const MIN_PHONE_DIGITS_FREE_TEXT = 7;
const MAX_PHONE_DIGITS = 15; // E.164
/** Trailing extension: "x123", "ext. 123", "extension 123". */
const EXTENSION_RE = /[\s,;]*(?:ext(?:ension)?\.?|x)\s*\d+\s*$/i;
const PHONE_CHARS_RE = /^\+?[\d\s().-]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@.]+$/;
/** Linear candidate scan; each hit is validated by `mailtoHref` after trimming. */
const EMAIL_IN_TEXT_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g;
/** A run of phone-ish characters; trimmed and validated afterwards. */
const PHONE_IN_TEXT_RE = /[+(\d][\d\s().+-]*/g;
const BAD_BEFORE_RE = /[\w$.,:/@+-]/;
const BAD_AFTER_RE = /[\w@]/;
const TRAILING_JUNK_RE = /[\s.(+-]+$/;
const DOUBLE_SEPARATOR_RE = /\s{2,}|[ .-]{2,}/;
const DATE_LIKE_RE = /^(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[-./]\d{1,2}[-./]\d{2,4})$/;
const DECIMAL_RE = /^\d+\.\d+$/;

function digitCount(s: string): number {
  return s.replace(/\D/g, '').length;
}

export function telHref(raw: string): string | null {
  const body = raw.trim().replace(EXTENSION_RE, '');
  if (!body || !PHONE_CHARS_RE.test(body)) return null;
  // A "+" is only meaningful as the first character.
  if (body.lastIndexOf('+') > 0) return null;
  const digits = body.replace(/\D/g, '');
  if (digits.length < MIN_PHONE_DIGITS_HREF || digits.length > MAX_PHONE_DIGITS) return null;
  return `tel:${body.startsWith('+') ? '+' : ''}${digits}`;
}

export function mailtoHref(raw: string): string | null {
  const addr = raw.trim();
  if (!EMAIL_RE.test(addr)) return null;
  const parts = addr.split('@');
  if (parts.length !== 2) return null;
  return `mailto:${encodeURIComponent(parts[0]!)}@${encodeURIComponent(parts[1]!)}`;
}

function isFreeTextPhone(candidate: string): boolean {
  const n = digitCount(candidate);
  if (n < MIN_PHONE_DIGITS_FREE_TEXT || n > MAX_PHONE_DIGITS) return false;
  return !DATE_LIKE_RE.test(candidate) && !DECIMAL_RE.test(candidate);
}

function splitPhones(text: string, out: ContactSegment[]): void {
  let last = 0;
  for (const m of text.matchAll(PHONE_IN_TEXT_RE)) {
    const hit = m[0].replace(TRAILING_JUNK_RE, '');
    const before = text[m.index - 1];
    const after = text[m.index + hit.length];
    if (before !== undefined && BAD_BEFORE_RE.test(before)) continue;
    if (after !== undefined && BAD_AFTER_RE.test(after)) continue;
    if (DOUBLE_SEPARATOR_RE.test(hit) || !isFreeTextPhone(hit)) continue;
    const href = telHref(hit);
    if (!href) continue;
    if (m.index > last) out.push({ kind: 'text', text: text.slice(last, m.index) });
    out.push({ kind: 'phone', text: hit, href });
    last = m.index + hit.length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
}

/** Split free text into ordered text / phone / email segments. Joining `text` restores the input. */
export function parseContactText(text: string): ContactSegment[] {
  if (!text) return [];
  const out: ContactSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(EMAIL_IN_TEXT_RE)) {
    const hit = m[0].replace(/[.-]+$/, '');
    const href = mailtoHref(hit);
    if (!href) continue;
    if (m.index > last) splitPhones(text.slice(last, m.index), out);
    out.push({ kind: 'email', text: hit, href });
    last = m.index + hit.length;
  }
  if (last < text.length) splitPhones(text.slice(last), out);
  return out;
}

/**
 * The href for a dedicated phone field: the whole value when it is a number, else the first
 * number inside it ("9123 4567 (mobile)"). Null when it holds none.
 */
export function phoneFieldHref(raw: string): string | null {
  return telHref(raw) ?? parseContactText(raw).find((seg) => seg.kind === 'phone')?.href ?? null;
}

/** The same for a dedicated email field ("Dr Lee <lee@clinic.sg>"). */
export function emailFieldHref(raw: string): string | null {
  return mailtoHref(raw) ?? parseContactText(raw).find((seg) => seg.kind === 'email')?.href ?? null;
}
