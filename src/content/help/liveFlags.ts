import { COMMITTED_FLAGS } from '@/config/featureFlags.committed';

// Address suggestions and call links (#150). The help copy is written ahead of the feature
// and is selected by this constant, which is derived from the COMMITTED flag so it cannot be
// forgotten on flag day and a dev override never publishes help. While false, the new
// article stays out of the index, search, sitemap and llms-full, and the four existing
// articles keep their old wording.
export const ADDRESS_SUGGESTIONS_HELP_LIVE = COMMITTED_FLAGS.placeSuggestions === true;

// Apple Calendar import on iPhone and iPad (#160). Same pattern as above: derived from the
// COMMITTED flag so it flips with the feature. While false, the `import-from-apple-calendar`
// article stays out of the index, search, sitemap and llms-full, and the Apple Calendar
// section of `import-a-calendar-file` carries no pointer to it.
export const APPLE_CALENDAR_IMPORT_HELP_LIVE = COMMITTED_FLAGS.appleCalendarImport === true;
