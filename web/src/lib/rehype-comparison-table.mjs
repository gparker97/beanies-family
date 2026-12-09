// Rehype plugin: dress a markdown comparison table whose rows are apps.
//
// The post stays a plain table, in Notion and in the markdown file:
//
//   | App  | Best for | Free option | Paid price | The catch |
//   | ---- | -------- | ----------- | ---------- | --------- |
//   | Cozi | ...      | Yes, ...    | $39/yr     | ...       |
//
// At build time, a table whose first column names apps we hold a logo for
// gets `class="cmp"` and the hooks the scorecard styles in
// blog/[...slug].astro need:
//
//   - each first cell becomes a row header with the app's logo(s) beside
//     its name ("Google or Apple Calendar" gets both)
//   - every body cell carries `data-label` (its column heading), which is
//     what labels the cell when the row becomes a card on a phone
//   - a "Free ..." column gets `data-free="yes|trial|some|no"`, drawn as a dot
//   - a "... price" column gets its amounts wrapped in <strong class="amt">
//   - our own row gets `class="is-ours"`
//
// Why a plugin rather than logos in the markdown: Notion is the golden
// source for a post and a Notion table cell cannot hold an image. Keeping
// the decoration here means the regenerated file always equals the Notion
// table, word for word. No words are added, removed or changed.
//
// Blog posts only (the guide page has its own table styles and no `.cmp`
// rules). A table with no known app in its first column is left alone, so
// feature-by-feature tables (the Maple post) keep the standard treatment.
//
// To add an app: put a 96px square `app-mark-<slug>.webp` in
// packages/brand/assets/blog/ and add its names below.

import { visit } from 'unist-util-visit';

/** Lowercased name as written in a table cell → logo slug. */
export const APP_MARKS = {
  cozi: 'cozi',
  timetree: 'timetree',
  familywall: 'familywall',
  google: 'google-calendar',
  'google calendar': 'google-calendar',
  apple: 'apple-calendar',
  'apple calendar': 'apple-calendar',
  skylight: 'skylight',
  'skylight calendar': 'skylight',
  hearth: 'hearth',
  'hearth display': 'hearth',
  nori: 'nori',
  jam: 'jam',
  greenlight: 'greenlight',
  busykid: 'busykid',
  'beanies.family': 'beanies',
};
const OURS = 'beanies';

const el = (tagName, properties, children) => ({ type: 'element', tagName, properties, children });
const text = (value) => ({ type: 'text', value });

function textOf(node) {
  if (node.type === 'text') return node.value;
  return (node.children ?? []).map(textOf).join('');
}

const cellsOf = (row) => row.children.filter((c) => c.type === 'element');
const rowsOf = (section) => (section?.children ?? []).filter((c) => c.tagName === 'tr');

/** "Google or Apple Calendar" → ['google-calendar', 'apple-calendar']; [] when any part is unknown. */
export function marksFor(label) {
  const parts = label
    .split(/\s+or\s+|\s*[,/&]\s*/i)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  const slugs = parts.map((p) => APP_MARKS[p]);
  return slugs.length > 0 && slugs.every(Boolean) ? slugs : [];
}

/** How free the free option is, from the words in the cell. */
export function freeKind(label) {
  const t = label.trim();
  if (/^yes\b/i.test(t)) return 'yes';
  if (/\btrial\b|\bdays?\b/i.test(t)) return 'trial';
  if (/^no\b/i.test(t)) return 'no';
  return 'some';
}

const AMOUNT = /(\$[\d.,]*\d(?:\/(?:yr|mo))?|\bfree\b)/i;

/** Wrap each price (and the word "free") in a text node; nested formatting is walked. */
function emphasiseAmounts(node) {
  node.children = node.children.flatMap((child) => {
    if (child.type === 'element') {
      emphasiseAmounts(child);
      return [child];
    }
    if (child.type !== 'text') return [child];
    return child.value
      .split(AMOUNT)
      .map((piece, i) =>
        i % 2 === 1 ? el('strong', { className: ['amt'] }, [text(piece)]) : text(piece)
      )
      .filter((piece) => piece.type !== 'text' || piece.value !== '');
  });
}

export default function rehypeComparisonTable() {
  return (tree, file) => {
    const path = String(file?.path ?? '').replaceAll('\\', '/');
    if (path && !path.includes('/content/blog/')) return;

    visit(tree, 'element', (table) => {
      if (table.tagName !== 'table') return;
      const head = rowsOf(table.children.find((c) => c.tagName === 'thead'))[0];
      const body = rowsOf(table.children.find((c) => c.tagName === 'tbody'));
      if (!head || body.length === 0) return;

      const rowMarks = body.map((row) => marksFor(textOf(cellsOf(row)[0] ?? text(''))));
      if (!rowMarks.some((m) => m.length > 0)) return;

      const labels = cellsOf(head).map((th) => textOf(th).trim());
      for (const th of cellsOf(head)) th.properties = { ...th.properties, scope: 'col' };

      table.properties = {
        ...table.properties,
        className: [...(table.properties?.className ?? []), 'cmp'],
      };

      body.forEach((row, r) => {
        const cells = cellsOf(row);
        const marks = rowMarks[r];
        if (marks.includes(OURS)) {
          row.properties = { ...row.properties, className: ['is-ours'] };
        }

        cells.forEach((cell, c) => {
          const label = labels[c] ?? '';
          cell.properties = { ...cell.properties, dataLabel: label };

          if (c === 0) {
            cell.tagName = 'th';
            cell.properties.scope = 'row';
            const imgs = marks.map((slug) =>
              el(
                'img',
                {
                  className: ['app-mark'],
                  src: `/blog/app-mark-${slug}.webp`,
                  alt: '',
                  width: 44,
                  height: 44,
                  loading: 'lazy',
                  decoding: 'async',
                },
                []
              )
            );
            const marksClass = marks.length > 1 ? ['marks', 'pair'] : ['marks'];
            cell.children = [
              el('span', { className: ['app'] }, [
                ...(imgs.length > 0 ? [el('span', { className: marksClass }, imgs)] : []),
                el('span', { className: ['app-name'] }, cell.children),
              ]),
            ];
          } else if (/^free\b/i.test(label)) {
            cell.properties.dataFree = freeKind(textOf(cell));
            cell.children = [el('span', { className: ['free'] }, cell.children)];
          } else if (/\bprice\b/i.test(label)) {
            emphasiseAmounts(cell);
          }
        });
      });
    });
  };
}
