/**
 * Plan surfaces format dates with the app language (`formatUi*`), never the English-only
 * `formatDate` / `formatTime12`, so Chinese shows Chinese dates. A lint-style guard: grep the
 * sources of every surface that states a plan date or time.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FILES = [
  'src/composables/usePlanSummary.ts',
  'src/composables/useAllowanceLine.ts',
  'src/utils/allowanceReset.ts',
  'src/components/settings/PlanCard.vue',
  'src/pages/PlanPage.vue',
];

describe('plan surfaces', () => {
  it.each(FILES)('%s never calls formatDate or formatTime12', (file) => {
    const src = readFileSync(resolve(process.cwd(), file), 'utf8');
    expect(src).not.toMatch(/\bformatDate\s*\(/);
    expect(src).not.toMatch(/\bformatTime12\s*\(/);
  });
});
