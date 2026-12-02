/**
 * The lineage warning must be dismissed by a PERSON, not by a timer — and it
 * must offer a recovery that actually resolves the block.
 *
 * ⚠️ WHY. It reached the user as a transient toast over a 3px bar with no text
 * node, and during the first real two-session test greg missed it entirely and
 * reported the block as "the data just didn't sync". A message that says
 * unsaved work is at risk cannot be missable by looking at another window.
 *
 * ⚠️ AND WHY THIS FILE IS MOUNTED, NOT GREPPED. The version it replaces asserted
 * SOURCE TEXT — `expect(src).toContain("backgroundSyncErrorKind === 'lineage'")`
 * — which passes for a component that renders nothing, and fails for a correct
 * refactor that spells the same condition differently. Every assertion below is
 * on rendered output or on a call that actually happened.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';

const { reportErrorMock, confirmMock, toastMock, holder } = vi.hoisted(() => ({
  reportErrorMock: vi.fn(),
  confirmMock: vi.fn(async () => true),
  toastMock: vi.fn(),
  // ⚠️ A HOLDER, filled by the mock factory with a REACTIVE object. A plain
  // object works for "mount with this state", but every assertion about a state
  // CHANGE on an already-mounted banner — the dismissal re-arm especially —
  // silently passes or fails for the wrong reason, because mutating a plain
  // object triggers no Vue effect.
  holder: {
    store: null as unknown as {
      podUnopenable: boolean;
      backgroundSyncErrorKind: string | null;
      podBlockMessageKey: string | null;
      useRemoteFileOverLocalDocument: ReturnType<typeof vi.fn>;
    },
  },
}));

vi.mock('@/composables/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('@/utils/errorReporter', () => ({ reportError: reportErrorMock }));
vi.mock('@/composables/useConfirm', () => ({ confirm: confirmMock }));
vi.mock('@/composables/useToast', () => ({ showToast: toastMock }));
vi.mock('@/stores/syncStore', async () => {
  const { reactive } = await import('vue');
  holder.store = reactive({
    podUnopenable: false,
    backgroundSyncErrorKind: null as string | null,
    podBlockMessageKey: null as string | null,
    useRemoteFileOverLocalDocument: vi.fn(async () => true),
  });
  return { useSyncStore: () => holder.store };
});

import LineageBanner from '@/components/common/LineageBanner.vue';

/** The store shape while an `adopt-remote` block is latched. */
function blockAdoptRemote(): void {
  holder.store.podUnopenable = true;
  holder.store.backgroundSyncErrorKind = 'lineage';
  holder.store.podBlockMessageKey = 'podLineage.unsyncedInline';
}

const labels = (w: ReturnType<typeof mount>) => w.findAll('button').map((b) => b.text());

/**
 * Find a button by what it SAYS, not by where it sits.
 *
 * ⚠️ EVERY CLICK IN THIS FILE USED A POSITIONAL INDEX, so reordering the actions
 * — putting the way forward first, where it belongs — broke eight tests that
 * have nothing to do with ordering. A test that fails when the buttons are
 * merely rearranged is testing the layout by accident. `t` is stubbed to return
 * the key, so the "label" here is the key and stays stable across wording edits.
 */
function btn(w: ReturnType<typeof mount>, key: string) {
  const found = w.findAll('button').find((b) => b.text() === key);
  if (!found) throw new Error(`no button labelled ${key}; saw: ${labels(w).join(', ')}`);
  return found;
}
const ADOPT = 'podLineage.useFileCta';
const DISMISS = 'action.dismiss';

describe('LineageBanner', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    confirmMock.mockResolvedValue(true);
    holder.store.useRemoteFileOverLocalDocument.mockReset();
    holder.store.useRemoteFileOverLocalDocument.mockResolvedValue(true);
    holder.store.podUnopenable = false;
    holder.store.backgroundSyncErrorKind = null;
    holder.store.podBlockMessageKey = null;
  });

  it('stays silent when nothing is blocked', () => {
    expect(mount(LineageBanner).find('[role="status"]').exists()).toBe(false);
  });

  it('stays silent for a NON-lineage block, which has its own banner', () => {
    holder.store.podUnopenable = true;
    holder.store.backgroundSyncErrorKind = 'decrypt';
    expect(mount(LineageBanner).find('[role="status"]').exists()).toBe(false);
  });

  it('shows the recoverable copy and ONE action on adopt-remote', () => {
    blockAdoptRemote();
    const w = mount(LineageBanner);
    const banner = w.find('[role="status"]'); // notice tone, never Alert Red
    expect(banner.exists()).toBe(true);
    expect(banner.text()).toContain('podLineage.bannerTitle');
    expect(banner.text()).toContain('podLineage.bannerMessage');
    // One way forward: no export, no Dismiss (edits made while dismissed are lost too).
    expect(labels(w)).toEqual([ADOPT]);
  });

  it('shows the same one-button banner when this device compacted and the file moved after', () => {
    // `ours-newer` with `remoteMovedAfterCompaction` maps to the same message key.
    holder.store.podUnopenable = true;
    holder.store.backgroundSyncErrorKind = 'lineage';
    holder.store.podBlockMessageKey = 'podLineage.unsyncedInline';
    const w = mount(LineageBanner);
    expect(w.find('[role="status"]').text()).toContain('podLineage.bannerMessage');
    expect(labels(w)).toEqual([ADOPT]);
  });

  it('shows the CONFLICT copy and offers NO discard on a conflict', () => {
    // Two devices compacted at the same moment. Nothing the user can safely
    // choose between, so offering "load the family file" would invite them to
    // throw away one of two equally valid compactions.
    holder.store.podUnopenable = true;
    holder.store.backgroundSyncErrorKind = 'lineage';
    holder.store.podBlockMessageKey = 'podLineage.conflictInline';
    const w = mount(LineageBanner);
    expect(w.find('[role="status"]').text()).toContain('podLineage.conflictTitle');
    expect(w.find('[role="status"]').text()).toContain('podLineage.conflictInline');
    expect(labels(w)).toEqual([DISMISS]);
  });

  it('adopts on one click, WITHOUT a confirmation dialog', async () => {
    blockAdoptRemote();
    const w = mount(LineageBanner);
    await btn(w, ADOPT).trigger('click');
    await vi.waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith('success', 'podLineage.useFileDone')
    );
    expect(confirmMock).not.toHaveBeenCalled();
    expect(holder.store.useRemoteFileOverLocalDocument).toHaveBeenCalledTimes(1);
  });

  it('says so when the adopt fails, because the banner is gone by then', async () => {
    // The latch is cleared before the re-open, so without this the banner just
    // vanishes and the user believes it worked.
    blockAdoptRemote();
    holder.store.useRemoteFileOverLocalDocument.mockResolvedValue(false);
    const w = mount(LineageBanner);
    await btn(w, ADOPT).trigger('click');
    await vi.waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith('error', 'podLineage.useFileFailed')
    );
    expect(reportErrorMock).not.toHaveBeenCalled();
  });

  it('says so AND reports when the adopt THROWS, not only when it returns false', async () => {
    // With no confirm in front of it, the report is the only guard on a one-tap action.
    blockAdoptRemote();
    const boom = new Error('boom');
    holder.store.useRemoteFileOverLocalDocument.mockRejectedValue(boom);
    const w = mount(LineageBanner);
    await btn(w, ADOPT).trigger('click');
    await vi.waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith('error', 'podLineage.useFileFailed')
    );
    expect(reportErrorMock).toHaveBeenCalledWith(
      expect.objectContaining({
        surface: 'pod-lineage',
        severity: 'error',
        error: boom,
        context: { action: 'user-file-recovery-threw' },
      })
    );
  });

  it('ignores a second click while the adopt is still running', async () => {
    // ⚠️ `busy` must be claimed before any await. With no confirm the window is
    // the adopt itself: a second click on the same element must not start another.
    blockAdoptRemote();
    let release: (v: boolean) => void = () => {};
    holder.store.useRemoteFileOverLocalDocument.mockReturnValue(
      new Promise<boolean>((r) => {
        release = r;
      })
    );
    const w = mount(LineageBanner);
    // The SAME element twice: after the first click its label becomes `useFileBusy`.
    const adopt = btn(w, ADOPT);
    await adopt.trigger('click');
    await adopt.trigger('click');
    release(true);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    await w.vm.$nextTick();
    expect(confirmMock).not.toHaveBeenCalled();
    expect(holder.store.useRemoteFileOverLocalDocument).toHaveBeenCalledTimes(1);
  });

  it('disables the action while an adopt runs, and says it is working', async () => {
    // Deleting `:disabled="busy"` or the busy label left the suite green.
    blockAdoptRemote();
    let release: (v: boolean) => void = () => {};
    holder.store.useRemoteFileOverLocalDocument.mockReturnValue(
      new Promise<boolean>((r) => {
        release = r;
      })
    );
    const w = mount(LineageBanner);
    await btn(w, ADOPT).trigger('click');
    await vi.waitFor(() => expect(holder.store.useRemoteFileOverLocalDocument).toHaveBeenCalled());
    await w.vm.$nextTick();

    expect(labels(w)).toEqual(['podLineage.useFileBusy']);
    const adopting = btn(w, 'podLineage.useFileBusy');
    expect(adopting.attributes('disabled')).toBeDefined();
    expect(adopting.attributes('aria-busy')).toBe('true');
    release(true);
  });

  describe('conflict variant dismissal', () => {
    function blockConflict(): void {
      holder.store.podUnopenable = true;
      holder.store.backgroundSyncErrorKind = 'lineage';
      holder.store.podBlockMessageKey = 'podLineage.conflictInline';
    }

    it('persists until the person dismisses it', async () => {
      blockConflict();
      const w = mount(LineageBanner);
      expect(w.find('[role="status"]').exists()).toBe(true);
      await btn(w, DISMISS).trigger('click');
      expect(w.find('[role="status"]').exists()).toBe(false);
    });

    it('is NOT dismissed by a timer', async () => {
      // ⚠️ The grep suite this replaced asserted `not.toContain('setTimeout')`;
      // fake timers assert the behaviour rather than the source.
      vi.useFakeTimers();
      try {
        // ⚠️ MOUNT UNBLOCKED, THEN BLOCK. `watch` is not `immediate`, so a banner
        // that mounts already-blocked never runs the watcher and a self-dismiss
        // timer scheduled inside it would never be armed in the test either.
        const w = mount(LineageBanner);
        expect(w.find('[role="status"]').exists()).toBe(false);
        blockConflict();
        await w.vm.$nextTick();
        expect(w.find('[role="status"]').exists()).toBe(true);
        await vi.advanceTimersByTimeAsync(120_000);
        await w.vm.$nextTick();
        expect(w.find('[role="status"]').exists()).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it('re-arms after a dismissal, so a NEW block speaks again', async () => {
      // The user dismissed the LAST block, not every future one.
      blockConflict();
      const w = mount(LineageBanner);
      await btn(w, DISMISS).trigger('click');
      expect(w.find('[role="status"]').exists()).toBe(false);

      // The latch clears (a successful read), then a new block arrives.
      holder.store.podUnopenable = false;
      holder.store.backgroundSyncErrorKind = null;
      await w.vm.$nextTick();
      blockConflict();
      await w.vm.$nextTick();
      expect(w.find('[role="status"]').exists()).toBe(true);
    });

    it('shows again, with its one button, when the block turns into a recoverable one', async () => {
      // Dismissing a conflict must not hide the adopt-remote block that replaces it.
      blockConflict();
      const w = mount(LineageBanner);
      await btn(w, DISMISS).trigger('click');
      expect(w.find('[role="status"]').exists()).toBe(false);

      holder.store.podBlockMessageKey = 'podLineage.unsyncedInline';
      await w.vm.$nextTick();
      expect(w.find('[role="status"]').exists()).toBe(true);
      expect(labels(w)).toEqual([ADOPT]);
    });
  });

  it('is mounted in the app shell beside the other banners', async () => {
    // The ONE grep left, and deliberately so: "is this component in the tree at
    // all?" is a wiring question with no runtime surface a unit test can reach.
    // Matched on the tag name only, so reformatting the template cannot fail it
    // — the previous form broke on `<LineageBanner/>` with no space.
    const fs = await import('node:fs');
    const path = await import('node:path');
    const app = fs.readFileSync(path.resolve(__dirname, '../../../..', 'src/App.vue'), 'utf8');
    expect(app).toMatch(/<LineageBanner\s*\/?>/);
  });
});
