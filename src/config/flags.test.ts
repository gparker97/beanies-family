import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  isFlagEnabled,
  setFlagOverride,
  clearFlagOverride,
  listFlags,
  type DevFlag,
} from './flags';
import { FLAG_IDS, PREVIEWABLE_FLAGS, parseFlagPreview } from './flagRegistry';
import { COMMITTED_FLAGS } from './featureFlags.committed';

// Pin committed state so these tests are deterministic no matter what the dev
// Feature Flags tool has written to featureFlags.committed.ts (the real
// prod-value behaviour is covered in flags.committed.test.ts).
vi.mock('./featureFlags.committed', () => ({
  COMMITTED_FLAGS: { aiPhotoExtract: false, aiTravelExtract: false },
}));

// flags.ts reads import.meta.env.DEV at CALL time (not module load), so a plain
// static import + vi.stubEnv('DEV', …) takes effect on the next call — no
// vi.resetModules()/dynamic-import dance needed (unlike features.test.ts).

const FLAG: DevFlag = 'aiPhotoExtract';
const KEY = `beanies:flag:${FLAG}`;

// `vi.restoreAllMocks()` does not undo a spy on happy-dom's `localStorage`, so a throwing
// `getItem`/`setItem` would leak into every later test. Each storage spy is restored by hand.
const storageSpies: { mockRestore(): void }[] = [];
function spyOnStorage(method: 'getItem' | 'setItem'): void {
  storageSpies.push(
    vi.spyOn(localStorage, method).mockImplementation(() => {
      throw new Error('storage disabled');
    })
  );
}

describe('config/flags', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    for (const spy of storageSpies.splice(0)) spy.mockRestore();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('defaults ON in dev (no override)', () => {
    vi.stubEnv('DEV', true);
    expect(isFlagEnabled(FLAG)).toBe(true);
  });

  it('defaults OFF in prod (no override)', () => {
    vi.stubEnv('DEV', false);
    expect(isFlagEnabled(FLAG)).toBe(false);
  });

  it('localStorage override "true" forces ON even in prod', () => {
    vi.stubEnv('DEV', false);
    localStorage.setItem(KEY, 'true');
    expect(isFlagEnabled(FLAG)).toBe(true);
  });

  it('localStorage override "false" forces OFF even in dev', () => {
    vi.stubEnv('DEV', true);
    localStorage.setItem(KEY, 'false');
    expect(isFlagEnabled(FLAG)).toBe(false);
  });

  it('unrecognised override value falls back to the env default', () => {
    vi.stubEnv('DEV', true);
    localStorage.setItem(KEY, 'maybe');
    expect(isFlagEnabled(FLAG)).toBe(true);
  });

  it('setFlagOverride / clearFlagOverride round-trip', () => {
    vi.stubEnv('DEV', false);
    setFlagOverride(FLAG, true);
    expect(localStorage.getItem(KEY)).toBe('true');
    expect(isFlagEnabled(FLAG)).toBe(true);

    clearFlagOverride(FLAG);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(isFlagEnabled(FLAG)).toBe(false); // back to env default
  });

  it('falls back to the env default and warns when localStorage.getItem throws', () => {
    vi.stubEnv('DEV', true);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    spyOnStorage('getItem');

    expect(isFlagEnabled(FLAG)).toBe(true); // env default, no throw out of isFlagEnabled
    expect(warn).toHaveBeenCalled();
  });

  it('setFlagOverride warns (no throw) when localStorage.setItem throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    spyOnStorage('setItem');
    expect(() => setFlagOverride(FLAG, true)).not.toThrow();
    expect(warn).toHaveBeenCalled();
  });

  it('listFlags returns one entry per registry flag with its committed state', () => {
    const flags = listFlags();
    expect(flags.map((f) => f.id)).toEqual([...FLAG_IDS]);
    for (const f of flags) {
      expect(f).toMatchObject({
        id: expect.any(String),
        label: expect.any(String),
        description: expect.any(String),
        committed: expect.any(Boolean),
      });
      // committed reflects the committed file's actual value (not pinned to a
      // specific true/false, so toggling a flag never breaks this test)
      expect(f.committed).toBe(COMMITTED_FLAGS[f.id] === true);
    }
  });

  it('a flag outside PREVIEWABLE_FLAGS is never switched on by VITE_FLAG_PREVIEW', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_FLAG_PREVIEW', FLAG);
    expect(isFlagEnabled(FLAG)).toBe(false);
    expect(parseFlagPreview(`${FLAG},typo`)).toEqual({ flags: [], rejected: [FLAG, 'typo'] });
    expect(parseFlagPreview(undefined)).toEqual({ flags: [], rejected: [] });
  });

  // These need a flag that has opted in. PREVIEWABLE_FLAGS is empty whenever no feature is
  // in preview (an id leaves it when its flag goes on), and they run again the next time
  // one is added.
  describe.skipIf(PREVIEWABLE_FLAGS.length === 0)('build-time preview (VITE_FLAG_PREVIEW)', () => {
    const PREVIEWABLE = PREVIEWABLE_FLAGS[0] as DevFlag;
    const PREVIEW_KEY = `beanies:flag:${PREVIEWABLE}`;

    it('turns a previewable flag ON in production', () => {
      vi.stubEnv('DEV', false);
      expect(isFlagEnabled(PREVIEWABLE)).toBe(false); // committed off (mocked map lacks it)
      vi.stubEnv('VITE_FLAG_PREVIEW', PREVIEWABLE);
      expect(isFlagEnabled(PREVIEWABLE)).toBe(true);
    });

    it('never turns on a flag that has not opted in', () => {
      vi.stubEnv('DEV', false);
      vi.stubEnv('VITE_FLAG_PREVIEW', `${FLAG},${PREVIEWABLE}`);
      expect(isFlagEnabled(FLAG)).toBe(false);
      expect(isFlagEnabled(PREVIEWABLE)).toBe(true);
    });

    it('unset or empty means no preview', () => {
      vi.stubEnv('DEV', false);
      vi.stubEnv('VITE_FLAG_PREVIEW', '');
      expect(isFlagEnabled(PREVIEWABLE)).toBe(false);
      vi.stubEnv('VITE_FLAG_PREVIEW', ' , ');
      expect(isFlagEnabled(PREVIEWABLE)).toBe(false);
    });

    it('reads the env at call time and tolerates spaces around ids', () => {
      vi.stubEnv('DEV', false);
      vi.stubEnv('VITE_FLAG_PREVIEW', ` ${PREVIEWABLE} ,`);
      expect(isFlagEnabled(PREVIEWABLE)).toBe(true);
      vi.stubEnv('VITE_FLAG_PREVIEW', '');
      expect(isFlagEnabled(PREVIEWABLE)).toBe(false);
    });

    it('a per-browser override still wins over the preview', () => {
      vi.stubEnv('DEV', false);
      vi.stubEnv('VITE_FLAG_PREVIEW', PREVIEWABLE);
      localStorage.setItem(PREVIEW_KEY, 'false');
      expect(isFlagEnabled(PREVIEWABLE)).toBe(false);
    });

    it('parseFlagPreview splits the value into previewable and rejected ids', () => {
      expect(parseFlagPreview(undefined)).toEqual({ flags: [], rejected: [] });
      expect(parseFlagPreview(`${PREVIEWABLE}, podCompaction ,typo`)).toEqual({
        flags: [PREVIEWABLE],
        rejected: ['podCompaction', 'typo'],
      });
    });
  });
});
