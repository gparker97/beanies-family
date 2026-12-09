/**
 * Chip tones for the import review lists (calendar import, statement import), and the
 * calendar import's notice slab. Each entry pairs a light ground + ink with its dark partner.
 *
 * ⚠️ The text colour is NOT the accent colour. Heritage Orange on its own 50-tint
 * measures 3.06:1, which fails AA for a 12px semibold chip; primary-700 on the
 * same tint is 5.14:1. Dark mode uses the `-lift` accents, which are built for
 * that ladder. Do not "simplify" these to `text-primary-500`.
 *
 * The travel row's chip is deliberately NOT here: it uses a different hue on a
 * different ground, and sharing would restyle that surface for no reason.
 */
export const REVIEW_CHIP_TONES = {
  /** Heritage Orange tint: "sync with Google", repeat pattern, "look familiar". */
  accent: 'bg-primary-50 text-primary-700 dark:bg-accent-lift/15 dark:text-accent-lift',
  /** Sky Silk tint: "copy into beanies", original-currency amount. */
  silk: 'bg-sky-silk-50 text-[var(--silk-ink)] dark:bg-silk-lift/15',
  /** De-emphasised: already imported, imported once. */
  muted: 'bg-secondary-50 text-secondary-400 dark:bg-surface-hover dark:text-ink-faint',
} as const;

export type ReviewChipTone = keyof typeof REVIEW_CHIP_TONES;

/**
 * The calendar import's notice slab (the file and device-calendar imports): a message with a
 * leading glyph. Heritage Orange tint and border, never red (CIG); the ink is Deep Slate in
 * light and `ink` in dark, and the border lifts on dark. The tint custom property carries its
 * own dark value.
 */
export const IMPORT_NOTICE_CLASS =
  'border-primary-700 dark:border-accent-lift text-secondary-500 dark:text-ink flex items-start gap-2.5 rounded-2xl border bg-[var(--tint-orange-8)] p-3 text-sm leading-snug';
