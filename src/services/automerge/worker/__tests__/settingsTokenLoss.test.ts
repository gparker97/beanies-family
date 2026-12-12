/**
 * S1 (plan 2026-12-11-plan-limits-read-only-hardening): how a paying family's
 * `settings.planToken` vanished, and what a current build can and cannot do about it.
 *
 * The device that wiped it ran build 0.9.6R1 (2026-07-21), whose engine was Automerge 3.2.6:
 * exactly the `@automerge/automerge-legacy` alias used here as `AmOld`. That build's
 * `settingsRepository.saveSettings` spread its main-thread projection into a WHOLE settings
 * object, and its `setSettings` op assigned it (`draft.settings = args.settings`). A whole-map
 * assignment creates a NEW map at `settings`, so every field another device wrote into the old
 * map, and that the writer could not see, is orphaned once the histories merge. The change is
 * authored on the old device; a current build only merges it, and since stale-file protection
 * R4.16 its merge HEALS it (`healDisplaced.ts`): the orphaned field is written back per key.
 *
 * Engine rule (as in `crossVersionCompat.test.ts`): never pass an `AmOld` handle to a `docOps`
 * helper. Only BYTES cross the version boundary.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as AmNew from '@automerge/automerge';
import * as AmOld from '@automerge/automerge-legacy';
import type { FamilyDocument } from '@/types/automerge';
import {
  applyMutation,
  getHeads,
  mergeDocs,
  saveDoc,
  SET_SETTINGS_KEPT_KEYS,
  __resetNamedOpsForTesting,
} from '../docOps';
import { isImmutableString, setScalarMint, str } from '../scalarStrings';
import type { MutationOp } from '../protocol';
import { apply, converge, fork, seeded } from './twoDevices';

type Doc = AmNew.Doc<FamilyDocument>;
type AnyRec = Record<string, unknown>;

/** Invented values only. */
const TOKEN = 'tok-s1-test-0001';
const REFRESHED_AT = '2026-12-07T16:49:00.000Z';
const mint = (s: string) => new AmNew.ImmutableString(s);

const raw = (doc: { settings?: unknown }): AnyRec => (doc.settings ?? {}) as AnyRec;
const setSettings = (settings: unknown): MutationOp => ({
  op: 'named',
  name: 'setSettings',
  args: { settings },
});
const patchSettings = (patch: AnyRec): MutationOp => ({
  op: 'named',
  name: 'patchSettings',
  args: { patch },
});

/** A family whose settings map already exists, as every real family's does. */
function family(): Doc {
  return seeded([
    setSettings({
      id: 'app_settings',
      baseCurrency: 'USD',
      theme: 'light',
      exchangeRates: [],
      exchangeRateLastFetch: null,
      updatedAt: '2026-07-01T00:00:00.000Z',
    }),
  ]);
}

/**
 * What build 0.9.6R1 did on a stale-rates boot (`App.vue` `updateRatesIfStale` →
 * `settingsRepo.updateExchangeRates` → `saveSettings` → `setSettings`), on its own engine: a
 * JSON copy of the settings it could see (its projection), plus the fresh rates, assigned whole.
 */
function oldBuildRateRefresh(bytes: Uint8Array): Uint8Array {
  const old = AmOld.load<FamilyDocument>(bytes);
  const seen = JSON.parse(JSON.stringify(old.settings)) as AnyRec;
  const next = AmOld.change(old, (d) => {
    (d as unknown as AnyRec).settings = {
      ...seen,
      exchangeRates: [{ from: 'USD', to: 'SGD', rate: 1.3 }],
      exchangeRateLastFetch: REFRESHED_AT,
    };
  });
  return AmOld.save(next);
}

beforeEach(() => {
  __resetNamedOpsForTesting();
  setScalarMint(null);
});

afterEach(() => {
  setScalarMint(null);
});

describe('S1: an old build whole-object settings write (cause)', () => {
  it('written from a view without the token, it orphans the token, and a current merge heals it', () => {
    const origin = family();
    const staleCache = saveDoc(origin); // the old device last synced here
    // Later, a current build stores the claimed token, per key, into the existing map.
    const current = apply(AmNew.clone(origin), patchSettings({ planToken: TOKEN }));
    expect(str(raw(current).planToken)).toBe(TOKEN);
    const headsWithToken = getHeads(current);
    const currentBytes = saveDoc(current);

    const oldBytes = oldBuildRateRefresh(staleCache);

    // The old device merging the current file loses it: the old engine has no heal.
    const onOld = AmOld.merge(
      AmOld.load<FamilyDocument>(oldBytes),
      AmOld.load<FamilyDocument>(currentBytes)
    );
    expect((onOld.settings as unknown as AnyRec).planToken).toBeUndefined();

    // A current device merges what the old device wrote: the old write wins the map, and the
    // heal writes the token back into it (R4.16), keeping the old write's own fields.
    const result = mergeDocs(current, AmNew.load<FamilyDocument>(oldBytes));
    const merged = result.doc;
    expect(str(raw(merged).planToken)).toBe(TOKEN);
    expect(str(raw(merged).exchangeRateLastFetch)).toBe(REFRESHED_AT);
    expect(result.heal).toMatchObject({
      wrote: true,
      applied: [{ map: 'settings', keysRestored: 1, keysConflicted: 0 }],
    });
    expect(result.dirty).toBe(true); // the heal is republished

    // Once republished, the old device gets it back too: the heal is a per-key write into the
    // map the old build created, which that build already holds.
    const healedOnOld = AmOld.merge(
      AmOld.load<FamilyDocument>(oldBytes),
      AmOld.load<FamilyDocument>(saveDoc(merged))
    );
    expect(String((healedOnOld.settings as unknown as AnyRec).planToken)).toBe(TOKEN);

    // The history before the old write still holds it too (`planTokenHistory`, the fallback).
    expect(str(raw(AmNew.view(merged, headsWithToken)).planToken)).toBe(TOKEN);
  });

  it.each([
    ['as text (scalar writer off)', false],
    ['as a scalar (scalar writer on)', true],
  ])('written from a view that has the token %s, it keeps it', (_label, writerOn) => {
    if (writerOn) setScalarMint(mint);
    const current = apply(family(), patchSettings({ planToken: TOKEN }));
    expect(isImmutableString(raw(current).planToken)).toBe(writerOn);
    setScalarMint(null);

    // The old engine reads a scalar through the same JSON copy (`ImmutableString.toJSON`), so
    // its whole-object write carries the token as a plain string.
    const oldBytes = oldBuildRateRefresh(saveDoc(current));
    const merged = mergeDocs(current, AmNew.load<FamilyDocument>(oldBytes)).doc;
    expect(str(raw(merged).planToken)).toBe(TOKEN);
  });
});

describe('S1: the #124 scalar conversion (hypothesis b, ruled out)', () => {
  it('re-saving an unchanged token under the scalar writer writes nothing', () => {
    const doc = apply(family(), patchSettings({ planToken: TOKEN }));
    setScalarMint(mint);
    const after = apply(doc, patchSettings({ planToken: TOKEN }));
    expect(getHeads(after)).toEqual(getHeads(doc));
    expect(isImmutableString(raw(after).planToken)).toBe(false);
  });

  it('two devices converting the stored token to a scalar concurrently keep the token', () => {
    const origin = apply(family(), patchSettings({ planToken: TOKEN }));
    const { a, b } = fork(origin);
    const toScalar = (d: Doc): Doc =>
      AmNew.change(d, (draft) => {
        (draft.settings as unknown as AnyRec).planToken = mint(TOKEN);
      });
    const both = converge(toScalar(a), toScalar(b));
    for (const doc of [both.a, both.b]) expect(str(raw(doc).planToken)).toBe(TOKEN);

    // One device converts while the other writes a different settings field: both survive.
    const again = fork(origin);
    setScalarMint(mint);
    const mixed = converge(
      toScalar(again.a),
      apply(again.b, patchSettings({ exchangeRateLastFetch: REFRESHED_AT }))
    );
    for (const doc of [mixed.a, mixed.b]) {
      expect(str(raw(doc).planToken)).toBe(TOKEN);
      expect(str(raw(doc).exchangeRateLastFetch)).toBe(REFRESHED_AT);
    }
  });
});

describe('S1 fix: a current build whole-object setSettings keeps machine-written keys', () => {
  const KIT_AT = '2026-09-01T00:00:00.000Z';

  function withMachineKeys(): Doc {
    return apply(
      family(),
      patchSettings({
        planToken: TOKEN,
        recoveryKitConfirmedAt: KIT_AT,
        dismissedHintKeys: { 'hint-1': '2026-12-20' },
        theme: 'dark',
      })
    );
  }

  it('keeps a kept key the incoming object omits, and still replaces everything else', () => {
    const { doc, delta } = applyMutation(
      withMachineKeys(),
      setSettings({ id: 'app_settings', baseCurrency: 'GBP' })
    );
    expect(raw(doc)).toMatchObject({
      baseCurrency: 'GBP',
      planToken: TOKEN,
      recoveryKitConfirmedAt: KIT_AT,
      dismissedHintKeys: { 'hint-1': '2026-12-20' },
    });
    // A preference is the caller's to set: replace semantics hold for it.
    expect(raw(doc).theme).toBeUndefined();
    expect(raw(doc).exchangeRates).toBeUndefined();
    // The echo main receives carries the kept token, so the projection does not lose it either.
    expect(delta).toMatchObject({ kind: 'settings', settings: { planToken: TOKEN } });
  });

  it('lets the incoming object set a kept key', () => {
    const doc = apply(
      withMachineKeys(),
      setSettings({ id: 'app_settings', baseCurrency: 'GBP', planToken: 'tok-s1-test-0002' })
    );
    expect(str(raw(doc).planToken)).toBe('tok-s1-test-0002');
  });

  it('keeps the stored form under the scalar writer', () => {
    setScalarMint(mint);
    const doc = apply(withMachineKeys(), setSettings({ id: 'app_settings' }));
    expect(isImmutableString(raw(doc).planToken)).toBe(true);
    expect(str(raw(doc).planToken)).toBe(TOKEN);
  });

  it('writes a null singleton as given (an explicit clear, not an omission)', () => {
    const doc = apply(withMachineKeys(), setSettings(null));
    expect(doc.settings).toBeNull();
  });

  it('a token a peer writes CONCURRENTLY into the old map is healed back by the merge', () => {
    // The guard covers what the writer's own view holds. A whole-map assignment cannot keep a
    // field written into the old map on another device it has not merged yet; the merge's heal
    // (R4.16) writes it back, and both devices converge on it with no second heal.
    const { a, b } = fork(family());
    const { a: merged, b: other } = converge(
      apply(a, patchSettings({ planToken: TOKEN })),
      apply(b, setSettings({ id: 'app_settings', baseCurrency: 'GBP' }))
    );
    expect(str(raw(merged).planToken)).toBe(TOKEN);
    expect(str(raw(other).planToken)).toBe(TOKEN);
    expect(str(raw(merged).baseCurrency)).toBe('GBP');
  });

  it('lists only machine-written keys, each once', () => {
    expect(new Set(SET_SETTINGS_KEPT_KEYS).size).toBe(SET_SETTINGS_KEPT_KEYS.length);
    expect(SET_SETTINGS_KEPT_KEYS).toContain('planToken');
  });
});
