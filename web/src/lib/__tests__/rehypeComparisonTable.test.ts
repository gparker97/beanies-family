/**
 * The comparison scorecard's build step. It may decorate a table of apps, and it must never
 * change a word of it: the post is regenerated from Notion, and the table has to stay equal
 * to the one there.
 */
import { describe, it, expect } from 'vitest';
import rehypeComparisonTable, { freeKind, marksFor } from '../rehype-comparison-table.mjs';

type Node = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
};

const text = (value: string): Node => ({ type: 'text', value });
const el = (tagName: string, children: Node[] = [], properties = {}): Node => ({
  type: 'element',
  tagName,
  properties,
  children,
});
const row = (cell: string, cells: string[]) =>
  el(
    'tr',
    cells.map((c) => el(cell, [text(c)]))
  );

const HEAD = ['App', 'Best for', 'Free option', 'Paid price', 'The catch'];
const ROWS = [
  ['Cozi', 'The familiar default', 'Yes, with ads', 'Gold $39/yr, Max $79/yr', 'Ads'],
  ['Google or Apple Calendar', 'Only a calendar', 'Yes', 'Free', 'No chores'],
  ['Jam', 'Carpools', 'No, 30-day trial', '$119.99/yr', 'Pricey'],
  ['Hearth Display', 'A wall display', 'No', 'Hardware plus $9/mo membership', 'Hardware'],
  [
    'beanies.family',
    'Privacy',
    '90 days of everything, no card',
    '$30/yr for basic, or free if you host it yourself',
    'Newer',
  ],
];

function table(head = HEAD, rows = ROWS): Node {
  return el('table', [
    el('thead', [row('th', head)]),
    el(
      'tbody',
      rows.map((r) => row('td', r))
    ),
  ]);
}

function textOf(node: Node): string {
  return node.type === 'text' ? (node.value ?? '') : (node.children ?? []).map(textOf).join('');
}
function find(node: Node, test: (n: Node) => boolean, out: Node[] = []): Node[] {
  if (test(node)) out.push(node);
  for (const c of node.children ?? []) find(c, test, out);
  return out;
}
const hasClass = (n: Node, c: string) => ((n.properties?.className as string[]) ?? []).includes(c);

function run(
  tree: Node,
  path = '/repo/content/blog/2027-01-01-best-family-organizer-apps-2027.md'
) {
  rehypeComparisonTable()(tree, { path });
  return tree;
}

describe('marksFor', () => {
  it('finds one app, and both apps of a pair', () => {
    expect(marksFor('Cozi')).toEqual(['cozi']);
    expect(marksFor('Google or Apple Calendar')).toEqual(['google-calendar', 'apple-calendar']);
    expect(marksFor('Greenlight or BusyKid')).toEqual(['greenlight', 'busykid']);
  });
  it('gives nothing when any name is unknown, so a row never gets half its logos', () => {
    expect(marksFor('shared family calendar')).toEqual([]);
    expect(marksFor('Cozi or SomethingNew')).toEqual([]);
  });
});

describe('freeKind', () => {
  it('reads the cell the way a reader would', () => {
    expect(freeKind('Yes, with ads')).toBe('yes');
    expect(freeKind('No')).toBe('no');
    expect(freeKind('No, 30-day trial')).toBe('trial');
    expect(freeKind('90 days of everything, no card')).toBe('trial');
    expect(freeKind('Basic features after buying the device')).toBe('some');
  });
});

describe('rehypeComparisonTable', () => {
  it('never changes a word of the table', () => {
    const before = textOf(table());
    expect(textOf(run(table()))).toBe(before);
  });

  it('marks the table and gives each app its logo beside its name', () => {
    const t = run(table());
    expect(hasClass(t, 'cmp')).toBe(true);
    const srcs = find(t, (n) => n.tagName === 'img').map((n) => n.properties?.src);
    expect(srcs).toEqual([
      '/blog/app-mark-cozi.webp',
      '/blog/app-mark-google-calendar.webp',
      '/blog/app-mark-apple-calendar.webp',
      '/blog/app-mark-jam.webp',
      '/blog/app-mark-hearth.webp',
      '/blog/app-mark-beanies.webp',
    ]);
    // Decorative: the name is right beside it, so the logo must not be announced twice.
    expect(find(t, (n) => n.tagName === 'img').every((n) => n.properties?.alt === '')).toBe(true);
    expect(find(t, (n) => hasClass(n, 'pair'))).toHaveLength(1);
  });

  it('makes the app a row header and labels every cell with its column', () => {
    const t = run(table());
    const body = find(t, (n) => n.tagName === 'tbody')[0]!;
    const first = body.children![0]!.children!;
    expect(first[0]).toMatchObject({
      tagName: 'th',
      properties: { scope: 'row', dataLabel: 'App' },
    });
    expect(first.map((c) => c.properties?.dataLabel)).toEqual(HEAD);
  });

  it('classifies the free column and sets the prices apart', () => {
    const t = run(table());
    expect(
      find(t, (n) => n.properties?.dataFree !== undefined).map((n) => n.properties?.dataFree)
    ).toEqual(['yes', 'yes', 'trial', 'no', 'trial']);
    expect(find(t, (n) => hasClass(n, 'amt')).map(textOf)).toEqual([
      '$39/yr',
      '$79/yr',
      'Free',
      '$119.99/yr',
      '$9/mo',
      '$30/yr',
      'free',
    ]);
  });

  it('marks our own row and no other', () => {
    const ours = find(run(table()), (n) => hasClass(n, 'is-ours'));
    expect(ours).toHaveLength(1);
    expect(textOf(ours[0]!)).toContain('beanies.family');
  });

  it('leaves a table with no known app alone', () => {
    const features = table(
      ['', 'Maple', 'beanies.family'],
      [
        ['shared family calendar', 'yes', 'yes'],
        ['travel plans', 'nope', 'yes'],
      ]
    );
    const before = JSON.stringify(features);
    expect(JSON.stringify(run(features))).toBe(before);
  });

  it('leaves guides alone: the guide page has no scorecard styles', () => {
    const t = table();
    const before = JSON.stringify(t);
    expect(JSON.stringify(run(t, '/repo/content/guides/family-organization.md'))).toBe(before);
  });
});
