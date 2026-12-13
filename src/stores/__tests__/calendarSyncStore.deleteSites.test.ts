/**
 * There must be exactly ONE raw call that deletes a Google event, reached only through
 * two guarded helpers.
 *
 * Before the one-time import (#94) there were three delete sites: the reconcile
 * `deletes` task, `finishDisconnect`, and the destination switch (removed 2026-11-17
 * with the calendar dropdown). All three were correct then, because every link pointed
 * at an event beanies had created. The import breaks that assumption, and two of those
 * three would have deleted a family's real pre-existing Google events: disconnecting
 * the calendar, or simply changing which calendar beanies syncs to.
 *
 * The one raw `client.deleteEvent` call now lives in the private `deleteRemoteEventById`,
 * and only two helpers call it, each re-checking its own guard right before the call:
 *  - `deleteRemoteEventForLink` refuses for a link beanies did not create
 *    (`beaniesMayDelete`);
 *  - `deleteStrayEvent` (the stray sweep, plan 2026-12-13) refuses unless the event
 *    re-classifies as a stray (`classifyFooterEvent`).
 *
 * A new call site added later would silently reopen the hole, and no type or lint rule
 * would catch it, because `client.deleteEvent` is a perfectly ordinary method. This test
 * is the thing that catches it.
 *
 * If this fails: do not delete the assertion. Route the new call site through one of
 * the two guarded helpers instead.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SOURCE = readFileSync(resolve(__dirname, '../calendarSyncStore.ts'), 'utf8');

/** Strip comments so a `client.deleteEvent(` mentioned in prose is not counted. */
function code(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((l) => !l.trim().startsWith('//'))
    .join('\n');
}

const CODE = code(SOURCE);

/** The body of one top-level function: from its declaration to its closing brace. */
function topLevelFunction(name: string): string {
  const start = CODE.indexOf(`async function ${name}(`);
  expect(start, `${name} must exist`).toBeGreaterThan(-1);
  const end = CODE.indexOf('\n}\n', start);
  expect(end).toBeGreaterThan(start);
  return CODE.slice(start, end);
}

describe('beanies deletes Google events from exactly one place', () => {
  it('calls client.deleteEvent exactly once in the whole store', () => {
    const hits = CODE.match(/client\.deleteEvent\(/g) ?? [];
    expect(
      hits,
      'A new remote-delete call site would delete events beanies did not create. ' +
        'Route it through deleteRemoteEventForLink or deleteStrayEvent instead of adding a second call.'
    ).toHaveLength(1);
  });

  it('the one raw call is inside deleteRemoteEventById', () => {
    expect(topLevelFunction('deleteRemoteEventById')).toContain('client.deleteEvent(');
  });

  it('deleteRemoteEventById is reached from exactly the two guarded helpers', () => {
    // One declaration plus two calls: deleteRemoteEventForLink and deleteStrayEvent.
    expect(CODE.match(/deleteRemoteEventById\(/g) ?? []).toHaveLength(3);
    expect(topLevelFunction('deleteRemoteEventForLink')).toContain('deleteRemoteEventById(');
    expect(topLevelFunction('deleteStrayEvent')).toContain('deleteRemoteEventById(');
  });

  it.each([
    ['deleteRemoteEventForLink', 'beaniesMayDelete('],
    ['deleteStrayEvent', 'classifyFooterEvent('],
  ])('%s checks its guard before the delete', (helper, guard) => {
    const body = topLevelFunction(helper);
    const guardAt = body.indexOf(guard);
    const callAt = body.indexOf('deleteRemoteEventById(');
    expect(guardAt).toBeGreaterThan(-1);
    expect(callAt).toBeGreaterThan(guardAt);
  });

  it('the historical call sites all go through the link helper', () => {
    const routed = CODE.match(/deleteRemoteEventForLink\(/g) ?? [];
    // One declaration plus two call sites: reconcile deletes and finishDisconnect.
    expect(routed.length).toBeGreaterThanOrEqual(3);
  });
});
