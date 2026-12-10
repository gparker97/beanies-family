/**
 * The wall's write contract.
 *
 * `useWallJobs` had no test coverage at all while it carried three hand-copied
 * try/catch/report/log blocks, so nothing would have noticed when they drifted
 * from each other (and they had: the toggle logged `action: 'job_toggled'` on
 * success but `'job_toggle'` on failure, and the two adds carried `kind: 'ok'`
 * on success and no `kind` at all on failure).
 *
 * These tests pin the contract itself rather than any one operation: every
 * write reports the same shape on success and on failure, a refusal and a throw
 * take the same path, and neither can ever be silent.
 */
import { setActivePinia, createPinia } from 'pinia';
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@/services/telemetry/logEvent', () => ({ logEvent: vi.fn() }));
vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));
vi.mock('@/utils/actionFailure', () => ({
  reportJobToggleFailed: vi.fn(),
  reportListAddFailed: vi.fn(),
  reportTodoAddFailed: vi.fn(),
  reportJobEditFailed: vi.fn(),
}));
vi.mock('@/composables/useToast', () => ({ showToast: vi.fn() }));
vi.mock('@/stores/translationStore', () => ({
  useTranslationStore: () => ({ t: (key: string) => key }),
}));
vi.mock('@/composables/useToday', () => ({ useToday: () => ({ today: { value: '2026-09-10' } }) }));
// The chore clock: Friday 13 November 2026, 7:42 in the morning (the Morning block).
vi.mock('@/composables/useChoreClock', () => ({
  useChoreClock: () => ({ choreClock: { value: { ymd: '2026-11-13', hhmm: '07:42' } } }),
}));

import { useWallJobs } from '../useWallJobs';
import { useListStore } from '@/stores/listStore';
import { useTodoStore } from '@/stores/todoStore';
import { useFamilyStore } from '@/stores/familyStore';
import { logEvent } from '@/services/telemetry/logEvent';
import { reportError } from '@/utils/errorReporter';
import {
  reportJobEditFailed,
  reportJobToggleFailed,
  reportListAddFailed,
  reportTodoAddFailed,
} from '@/utils/actionFailure';
import { useChoreStore } from '@/stores/choreStore';
import { useStarStore } from '@/stores/starStore';
import { showToast } from '@/composables/useToast';
import type { WallJob } from '@/types/wall';
import type { Chore, FamilyList, TodoItem } from '@/types/models';

const SURFACE = 'beanie-wall';

describe('useWallJobs write contract', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  describe('addListItem', () => {
    it('logs one info event carrying the op as `action` and the job source as `kind`', async () => {
      const listStore = useListStore();
      vi.spyOn(listStore, 'addItem').mockResolvedValue({ id: 'l1' } as never);

      await expect(useWallJobs().addListItem('l1', 'Bread')).resolves.toBe(true);

      expect(logEvent).toHaveBeenCalledTimes(1);
      expect(logEvent).toHaveBeenCalledWith({
        level: 'info',
        surface: SURFACE,
        message: 'wall_list_item_added',
        context: { action: 'list_add', kind: 'list' },
      });
      expect(reportError).not.toHaveBeenCalled();
    });

    it('trims before writing', async () => {
      const listStore = useListStore();
      const addItem = vi.spyOn(listStore, 'addItem').mockResolvedValue({ id: 'l1' } as never);

      await useWallJobs().addListItem('l1', '  Bread  ');

      expect(addItem).toHaveBeenCalledWith('l1', 'Bread');
    });

    it('refuses a blank title without touching the store or the firehose', async () => {
      const listStore = useListStore();
      const addItem = vi.spyOn(listStore, 'addItem');

      await expect(useWallJobs().addListItem('l1', '   ')).resolves.toBe(false);

      expect(addItem).not.toHaveBeenCalled();
      expect(logEvent).not.toHaveBeenCalled();
      expect(reportError).not.toHaveBeenCalled();
    });

    it('never fails silently: a refused write pages AND tells the family', async () => {
      const listStore = useListStore();
      vi.spyOn(listStore, 'addItem').mockResolvedValue(null);

      await expect(useWallJobs().addListItem('l1', 'Bread')).resolves.toBe(false);

      expect(reportListAddFailed).toHaveBeenCalledWith('l1');
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({
          surface: SURFACE,
          message: 'wall_list_add_failed',
          severity: 'critical',
          context: { action: 'list_add', kind: 'list' },
        })
      );
      expect(logEvent).not.toHaveBeenCalled();
    });

    it('takes the same path for a throw as for a refusal, and carries the cause', async () => {
      const listStore = useListStore();
      vi.spyOn(listStore, 'addItem').mockRejectedValue(new Error('drive offline'));

      await expect(useWallJobs().addListItem('l1', 'Bread')).resolves.toBe(false);

      expect(reportListAddFailed).toHaveBeenCalledWith('l1');
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'wall_list_add_failed',
          severity: 'critical',
          error: expect.objectContaining({ message: 'drive offline' }),
          context: { action: 'list_add', kind: 'list' },
        })
      );
    });

    it('omits `error` entirely when the store merely refused', async () => {
      const listStore = useListStore();
      vi.spyOn(listStore, 'addItem').mockResolvedValue(null);

      await useWallJobs().addListItem('l1', 'Bread');

      expect(vi.mocked(reportError).mock.calls[0][0]).not.toHaveProperty('error');
    });
  });

  describe('addTodo', () => {
    it('reports as `kind: todo`, not as a list', async () => {
      const todoStore = useTodoStore();
      vi.spyOn(todoStore, 'createTodo').mockResolvedValue({ id: 't1' } as never);

      await expect(useWallJobs().addTodo('Passports')).resolves.toBe(true);

      expect(logEvent).toHaveBeenCalledWith({
        level: 'info',
        surface: SURFACE,
        message: 'wall_todo_added',
        context: { action: 'todo_add', kind: 'todo' },
      });
    });

    it('pages on refusal with the todo kind', async () => {
      const todoStore = useTodoStore();
      vi.spyOn(todoStore, 'createTodo').mockResolvedValue(null);

      await expect(useWallJobs().addTodo('Passports')).resolves.toBe(false);

      expect(reportTodoAddFailed).toHaveBeenCalled();
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'wall_todo_add_failed',
          severity: 'critical',
          context: { action: 'todo_add', kind: 'todo' },
        })
      );
    });
  });

  const listJob: WallJob = {
    key: 'list:l1:i1',
    title: 'goggles',
    done: false,
    ownerId: 'm1',
    source: 'list',
    listId: 'l1',
    itemId: 'i1',
  };
  const todoJob: WallJob = {
    key: 'todo:t1:m1',
    title: 'passports',
    done: false,
    ownerId: 'm1',
    source: 'todo',
    todoId: 't1',
  };

  describe('renameJob', () => {
    it('routes a list job to updateItemText, trimmed', async () => {
      const listStore = useListStore();
      const rename = vi.spyOn(listStore, 'updateItemText').mockResolvedValue({ id: 'l1' } as never);

      await expect(useWallJobs().renameJob(listJob, '  swim cap  ')).resolves.toBe(true);

      expect(rename).toHaveBeenCalledWith('l1', 'i1', 'swim cap');
      expect(logEvent).toHaveBeenCalledWith({
        level: 'info',
        surface: SURFACE,
        message: 'wall_job_renamed',
        context: { action: 'job_rename', kind: 'list' },
      });
    });

    it('routes a to-do job to updateTodo, not to the list store', async () => {
      const todoStore = useTodoStore();
      const listStore = useListStore();
      const update = vi.spyOn(todoStore, 'updateTodo').mockResolvedValue({ id: 't1' } as never);
      const listRename = vi.spyOn(listStore, 'updateItemText');

      await expect(useWallJobs().renameJob(todoJob, 'passports and visas')).resolves.toBe(true);

      expect(update).toHaveBeenCalledWith('t1', { title: 'passports and visas' });
      expect(listRename).not.toHaveBeenCalled();
    });

    it('does not write when the title is unchanged', async () => {
      const listStore = useListStore();
      const rename = vi.spyOn(listStore, 'updateItemText');

      await expect(useWallJobs().renameJob(listJob, 'goggles')).resolves.toBe(false);

      expect(rename).not.toHaveBeenCalled();
      expect(logEvent).not.toHaveBeenCalled();
    });

    it('does not DELETE when the field is cleared: an emptied edit is not a removal', async () => {
      const listStore = useListStore();
      const rename = vi.spyOn(listStore, 'updateItemText');
      const remove = vi.spyOn(listStore, 'removeItem');

      await expect(useWallJobs().renameJob(listJob, '   ')).resolves.toBe(false);

      expect(rename).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    });

    it('pages and tells the family when the store refuses', async () => {
      const listStore = useListStore();
      vi.spyOn(listStore, 'updateItemText').mockResolvedValue(null);

      await expect(useWallJobs().renameJob(listJob, 'swim cap')).resolves.toBe(false);

      expect(reportJobEditFailed).toHaveBeenCalledWith('rename', 'list', 'i1');
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'wall_job_rename_failed',
          severity: 'critical',
          context: { action: 'job_rename', kind: 'list' },
        })
      );
    });
  });

  describe('removeJob', () => {
    function seedList(over: Partial<FamilyList> = {}) {
      const listStore = useListStore();
      listStore.lists = [
        {
          id: 'l1',
          title: 'Swim bag',
          items: [{ id: 'i1', title: 'goggles', completed: false }],
          completed: false,
          ...over,
        } as FamilyList,
      ];
      return listStore;
    }

    it('removes a list item and offers Undo for 6 seconds', async () => {
      const listStore = seedList();
      vi.spyOn(listStore, 'removeItem').mockResolvedValue({ id: 'l1' } as never);

      await expect(useWallJobs().removeJob(listJob)).resolves.toBe(true);

      expect(showToast).toHaveBeenCalledWith(
        'info',
        expect.stringContaining('wall.job.removed'),
        undefined,
        expect.objectContaining({ durationMs: 6000, actionLabel: 'wall.job.undo' })
      );
    });

    it('restores ONE item at its original position, never a whole-array snapshot', async () => {
      const listStore = seedList({
        items: [
          { id: 'i0', title: 'towel', completed: false },
          { id: 'i1', title: 'goggles', completed: false },
          { id: 'i2', title: 'cap', completed: false },
        ],
      } as Partial<FamilyList>);
      vi.spyOn(listStore, 'removeItem').mockResolvedValue({ id: 'l1' } as never);
      const restoreItem = vi
        .spyOn(listStore, 'restoreItem')
        .mockResolvedValue({ id: 'l1' } as never);

      await useWallJobs().removeJob(listJob);
      await vi.mocked(showToast).mock.calls[0][3]!.actionFn!();

      expect(restoreItem).toHaveBeenCalledWith(
        'l1',
        expect.objectContaining({ id: 'i1', title: 'goggles' }),
        1
      );
    });

    it('never writes the items array wholesale: that is what destroyed concurrent adds', async () => {
      const listStore = seedList();
      vi.spyOn(listStore, 'removeItem').mockResolvedValue({ id: 'l1' } as never);
      vi.spyOn(listStore, 'restoreItem').mockResolvedValue({ id: 'l1' } as never);
      const updateList = vi.spyOn(listStore, 'updateList');

      await useWallJobs().removeJob(listJob);
      await vi.mocked(showToast).mock.calls[0][3]!.actionFn!();

      expect(updateList).not.toHaveBeenCalled();
    });

    it('restores a to-do under its ORIGINAL id, not as a new record', async () => {
      const todoStore = useTodoStore();
      const original = { id: 't1', title: 'passports', completed: false } as TodoItem;
      todoStore.todos = [original];
      vi.spyOn(todoStore, 'deleteTodo').mockResolvedValue(true);
      const restore = vi.spyOn(todoStore, 'restoreTodo').mockResolvedValue(original);

      await useWallJobs().removeJob(todoJob);
      await vi.mocked(showToast).mock.calls[0][3]!.actionFn!();

      expect(restore).toHaveBeenCalledWith(original);
    });

    it('offers no Undo when the delete itself was refused', async () => {
      const listStore = seedList();
      vi.spyOn(listStore, 'removeItem').mockResolvedValue(null);

      await expect(useWallJobs().removeJob(listJob)).resolves.toBe(false);

      expect(showToast).not.toHaveBeenCalled();
      expect(reportJobEditFailed).toHaveBeenCalledWith('remove', 'list', 'i1');
    });

    it('offers no Undo it could not honour when the record was already gone', async () => {
      const listStore = useListStore();
      listStore.lists = [];
      vi.spyOn(listStore, 'removeItem').mockResolvedValue({ id: 'l1' } as never);

      await expect(useWallJobs().removeJob(listJob)).resolves.toBe(true);

      expect(showToast).not.toHaveBeenCalled();
    });

    it('reports a failed undo rather than leaving the family to guess', async () => {
      const listStore = seedList();
      vi.spyOn(listStore, 'removeItem').mockResolvedValue({ id: 'l1' } as never);
      vi.spyOn(listStore, 'restoreItem').mockResolvedValue(null);

      await useWallJobs().removeJob(listJob);
      await vi.mocked(showToast).mock.calls[0][3]!.actionFn!();

      expect(reportJobEditFailed).toHaveBeenCalledWith('undo', 'list', 'i1');
      expect(reportError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'wall_job_remove_undo_failed',
          severity: 'critical',
          context: { action: 'job_remove_undo', kind: 'list' },
        })
      );
    });
  });

  describe('the contract holds even when reporting itself fails', () => {
    it('does not throw out of a write when the user-facing reporter throws', async () => {
      const listStore = useListStore();
      vi.spyOn(listStore, 'addItem').mockResolvedValue(null);
      vi.mocked(reportListAddFailed).mockImplementationOnce(() => {
        throw new Error('toast queue is gone');
      });

      await expect(useWallJobs().addListItem('l1', 'Bread')).resolves.toBe(false);
    });

    it("reports the REAL refusal, not the reporter's own error", async () => {
      const listStore = useListStore();
      vi.spyOn(listStore, 'addItem').mockResolvedValue(null);
      vi.mocked(reportListAddFailed).mockImplementationOnce(() => {
        throw new Error('toast queue is gone');
      });

      await useWallJobs().addListItem('l1', 'Bread');

      expect(reportError).toHaveBeenCalledTimes(1);
      expect(vi.mocked(reportError).mock.calls[0][0]).not.toHaveProperty('error');
    });

    it('does not throw out of a write when telemetry throws', async () => {
      const listStore = useListStore();
      vi.spyOn(listStore, 'addItem').mockResolvedValue(null);
      vi.mocked(reportError).mockImplementationOnce(() => {
        throw new Error('telemetry queue is gone');
      });

      await expect(useWallJobs().addListItem('l1', 'Bread')).resolves.toBe(false);
    });
  });
});

/**
 * Which lists reach the wall, and in whose lanes (plan 2026-11-13: lists work like to-dos). The
 * rule itself is table-tested in `wallJobs.test.ts`; this pins that the composable feeds it
 * the reactive day and the humans, and that a tick credits the lane it was made in.
 */
describe('useWallJobs lists', () => {
  const TODAY = '2026-09-10'; // a Thursday (useToday is mocked to it above)
  const list = (over: Partial<FamilyList> = {}): FamilyList =>
    ({
      id: 'l1',
      title: 'packing',
      emoji: '🧳',
      category: 'out',
      ownerId: 'leo',
      lifecycle: 'oneoff',
      items: [{ id: 'i1', title: 'swimsuit', completed: false }],
      completed: false,
      createdBy: 'greg',
      createdAt: '2026-09-01',
      updatedAt: '2026-09-01',
      ...over,
    }) as FamilyList;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    useFamilyStore().members = [
      { id: 'leo', name: 'Leo', ageGroup: 'child' },
      { id: 'milo', name: 'Milo', ageGroup: 'child' },
    ] as never;
  });

  const laneIds = (memberId: string) =>
    useWallJobs()
      .listsFor(memberId)
      .map((g) => g.list.id);

  it('puts a list for two beans in both lanes', () => {
    useListStore().lists = [list({ assigneeIds: ['leo', 'milo'], dueDate: TODAY })];
    expect(laneIds('leo')).toEqual(['l1']);
    expect(laneIds('milo')).toEqual(['l1']);
  });

  it('keeps a waiting list off the wall (due later, no show rule)', () => {
    useListStore().lists = [list({ dueDate: '2026-09-14' })];
    expect(laneIds('leo')).toEqual([]);
  });

  it('shows a list early when its rule says so', () => {
    useListStore().lists = [list({ dueDate: '2026-09-14', showFrom: TODAY })];
    expect(laneIds('leo')).toEqual(['l1']);
  });

  it("credits the lane's bean when a shared list's item is ticked there", async () => {
    useListStore().lists = [list({ assigneeIds: ['leo', 'milo'], dueDate: TODAY })];
    const toggleItem = vi.spyOn(useListStore(), 'toggleItem').mockResolvedValue({} as never);
    const wall = useWallJobs();
    const [miloJob] = wall.listsFor('milo')[0]!.jobs;
    await wall.toggle(miloJob!);
    expect(toggleItem).toHaveBeenCalledWith('l1', 'i1', 'milo');
  });

  // One item, two lanes: a tap in the second lane while the first write is in flight must not
  // tick it again (which would overwrite `completedBy` and could celebrate twice).
  it('guards a shared list item across lanes while a tick is in flight', async () => {
    useListStore().lists = [list({ assigneeIds: ['leo', 'milo'], dueDate: TODAY })];
    let release: (v: unknown) => void = () => {};
    const toggleItem = vi
      .spyOn(useListStore(), 'toggleItem')
      .mockImplementation(() => new Promise((r) => (release = r)) as never);
    const wall = useWallJobs();
    const [leoJob] = wall.listsFor('leo')[0]!.jobs;
    const [miloJob] = wall.listsFor('milo')[0]!.jobs;
    expect(leoJob!.key).not.toBe(miloJob!.key); // two rows still render with their own keys
    const first = wall.toggle(leoJob!);
    expect(wall.isPending(miloJob!)).toBe(true);
    await wall.toggle(miloJob!);
    release({});
    await first;
    expect(toggleItem).toHaveBeenCalledTimes(1);
    expect(wall.isPending(miloJob!)).toBe(false);
  });

  // A to-do for two beans is two rows but ONE record, so the same race applies.
  it('guards a shared to-do across lanes while a tick is in flight', async () => {
    let release: (v: unknown) => void = () => {};
    const toggleComplete = vi
      .spyOn(useTodoStore(), 'toggleComplete')
      .mockImplementation(() => new Promise((r) => (release = r)) as never);
    const row = (ownerId: string): WallJob => ({
      key: `todo:t1:${ownerId}`,
      title: 'passports',
      done: false,
      ownerId,
      source: 'todo',
      todoId: 't1',
    });
    const wall = useWallJobs();
    const first = wall.toggle(row('leo'));
    expect(wall.isPending(row('milo'))).toBe(true);
    await wall.toggle(row('milo'));
    release({});
    await first;
    expect(toggleComplete).toHaveBeenCalledTimes(1);
    expect(wall.isPending(row('milo'))).toBe(false);
  });
});

/**
 * The choreboard on the wall (#146): the chore lanes, the chore writer, and the edit paths that
 * must refuse a chore rather than fall through to the list store with undefined ids.
 */
describe('useWallJobs chores (#146)', () => {
  const chore = (id: string, over: Partial<Chore> = {}): Chore => ({
    id,
    title: id,
    emoji: '🧹',
    assigneeIds: ['pip'],
    block: 'morning',
    sortOrder: 0,
    createdBy: 'mama',
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
    ...over,
  });

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    useFamilyStore().members = [
      { id: 'mama', name: 'Mama', ageGroup: 'adult' },
      { id: 'pip', name: 'Pip', ageGroup: 'child' },
      { id: 'juno', name: 'Juno', ageGroup: 'child' },
    ] as never;
    useChoreStore().chores = [
      chore('bed'),
      chore('teeth', { sortOrder: 1 }),
      chore('dog', { assigneeIds: ['pip', 'juno'], sortOrder: 2 }),
    ];
  });

  const jobOf = (wall: ReturnType<typeof useWallJobs>, memberId: string, choreId: string) =>
    wall
      .choreLaneFor(memberId)!
      .blocks.flatMap((b) => b.jobs)
      .find((j) => j.choreId === choreId)!;

  it('builds no lanes while the gate is off (the default), whatever the store holds', () => {
    const wall = useWallJobs();
    expect(wall.choresOn).toBe(false);
    expect(wall.choreLaneFor('pip')).toBeNull();
  });

  it('builds a lane per bean from the store when the page passes the gate on', () => {
    const wall = useWallJobs({ chores: true });
    expect(wall.choresOn).toBe(true);
    expect(wall.choreLaneFor('pip')!.blocks[0]!.jobs.map((j) => j.choreId)).toEqual([
      'bed',
      'teeth',
      'dog',
    ]);
    expect(wall.choreLaneFor('juno')!.blocks[0]!.jobs.map((j) => j.choreId)).toEqual(['dog']);
    expect(wall.choreLaneFor('mama')!.total).toBe(0);
  });

  it("ticks a chore through the store for the lane's bean, credited to them, and logs it", async () => {
    const toggle = vi
      .spyOn(useChoreStore(), 'toggleChore')
      .mockResolvedValue({ action: 'tick', completed: null, celebrated: false });
    const wall = useWallJobs({ chores: true });
    await wall.toggle(jobOf(wall, 'juno', 'dog'));
    expect(toggle).toHaveBeenCalledWith('dog', 'juno', { surface: 'wall', by: 'juno' });
    expect(logEvent).toHaveBeenCalledWith({
      level: 'info',
      surface: SURFACE,
      message: 'wall_job_toggled',
      context: { action: 'job_toggle', kind: 'chore' },
    });
    expect(reportError).not.toHaveBeenCalled();
  });

  it('lets two DIFFERENT chores be in flight together', async () => {
    const releases: ((v: unknown) => void)[] = [];
    const toggle = vi
      .spyOn(useChoreStore(), 'toggleChore')
      .mockImplementation(() => new Promise((r) => releases.push(r)) as never);
    const wall = useWallJobs({ chores: true });
    const bed = jobOf(wall, 'pip', 'bed');
    const teeth = jobOf(wall, 'pip', 'teeth');
    const first = wall.toggle(bed);
    const second = wall.toggle(teeth);
    expect(wall.isPending(bed)).toBe(true);
    expect(wall.isPending(teeth)).toBe(true);
    expect(toggle).toHaveBeenCalledTimes(2);
    releases.forEach((r) => r({ action: 'tick', completed: null, celebrated: false }));
    await Promise.all([first, second]);
    expect(wall.isPending(bed)).toBe(false);
    expect(wall.isPending(teeth)).toBe(false);
  });

  it("keeps one shared chore's lanes independent: each bean's tick is its own write", async () => {
    const releases: ((v: unknown) => void)[] = [];
    const toggle = vi
      .spyOn(useChoreStore(), 'toggleChore')
      .mockImplementation(() => new Promise((r) => releases.push(r)) as never);
    const wall = useWallJobs({ chores: true });
    const pipDog = jobOf(wall, 'pip', 'dog');
    const junoDog = jobOf(wall, 'juno', 'dog');
    const first = wall.toggle(pipDog);
    expect(wall.isPending(junoDog)).toBe(false);
    const second = wall.toggle(junoDog);
    expect(toggle).toHaveBeenNthCalledWith(1, 'dog', 'pip', { surface: 'wall', by: 'pip' });
    expect(toggle).toHaveBeenNthCalledWith(2, 'dog', 'juno', { surface: 'wall', by: 'juno' });
    // ...while a double-tap in the SAME lane is still guarded.
    await wall.toggle(pipDog);
    expect(toggle).toHaveBeenCalledTimes(2);
    releases.forEach((r) => r({ action: 'tick', completed: null, celebrated: false }));
    await Promise.all([first, second]);
  });

  it('reports a failed chore tick once, naming the chore', async () => {
    vi.spyOn(useChoreStore(), 'toggleChore').mockResolvedValue(null);
    const wall = useWallJobs({ chores: true });
    await wall.toggle(jobOf(wall, 'pip', 'bed'));
    expect(reportJobToggleFailed).toHaveBeenCalledWith('chore', 'bed');
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'wall_job_toggle_failed',
        severity: 'critical',
        context: { action: 'job_toggle', kind: 'chore' },
      })
    );
  });

  it('a REFUSED chore tick is the store’s to report: no failure toast, no page, no success log', async () => {
    // The store has already toasted and logged `edit-refused` (e.g. the chore was deleted on
    // another device while its row was on the wall). Before the fix the wall read the refusal
    // as a failed write: a second toast and a critical `wall_job_toggle_failed`.
    vi.spyOn(useChoreStore(), 'toggleChore').mockResolvedValue({
      action: 'refused',
      detail: 'not-found',
    });
    const wall = useWallJobs({ chores: true });
    const job = jobOf(wall, 'pip', 'bed');
    await wall.toggle(job);
    expect(reportJobToggleFailed).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
    expect(logEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({ message: 'wall_job_toggled' })
    );
    expect(wall.isPending(job)).toBe(false);
  });

  it('refuses to rename a chore, touching no store, and says so', async () => {
    const listRename = vi.spyOn(useListStore(), 'updateItemText');
    const todoRename = vi.spyOn(useTodoStore(), 'updateTodo');
    const wall = useWallJobs({ chores: true });
    await expect(wall.renameJob(jobOf(wall, 'pip', 'bed'), 'make the bed')).resolves.toBe(false);
    expect(listRename).not.toHaveBeenCalled();
    expect(todoRename).not.toHaveBeenCalled();
    expect(reportJobEditFailed).toHaveBeenCalledWith('rename', 'chore', 'bed');
    expect(logEvent).toHaveBeenCalledWith({
      level: 'warn',
      surface: SURFACE,
      message: 'wall_chore_edit_refused',
      context: { action: 'job_rename', kind: 'chore' },
    });
    expect(reportError).not.toHaveBeenCalled();
  });

  it('refuses to remove a chore, touching no store and offering no undo', async () => {
    const listRemove = vi.spyOn(useListStore(), 'removeItem');
    const todoDelete = vi.spyOn(useTodoStore(), 'deleteTodo');
    const wall = useWallJobs({ chores: true });
    await expect(wall.removeJob(jobOf(wall, 'pip', 'bed'))).resolves.toBe(false);
    expect(listRemove).not.toHaveBeenCalled();
    expect(todoDelete).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
    expect(reportJobEditFailed).toHaveBeenCalledWith('remove', 'chore', 'bed');
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 'warn',
        message: 'wall_chore_edit_refused',
        context: { action: 'job_remove', kind: 'chore' },
      })
    );
  });

  it('adds a chore for a bean in the block happening now, created by the grown-up', async () => {
    const create = vi
      .spyOn(useChoreStore(), 'createChore')
      .mockResolvedValue(chore('new') as never);
    await expect(
      useWallJobs({ chores: true }).addChore('pip', '  feed fish ', 'mama')
    ).resolves.toBe(true);
    // The picture the name suggests, as the app's editors pick it.
    expect(create).toHaveBeenCalledWith(
      { title: 'feed fish', emoji: '🐟', assigneeIds: ['pip'], block: 'morning' },
      'mama'
    );
    // A name that suggests nothing keeps the broom.
    await useWallJobs({ chores: true }).addChore('pip', 'zzz qqq', 'mama');
    expect(create).toHaveBeenLastCalledWith(
      { title: 'zzz qqq', emoji: '🧹', assigneeIds: ['pip'], block: 'morning' },
      'mama'
    );
    expect(logEvent).toHaveBeenCalledWith({
      level: 'info',
      surface: SURFACE,
      message: 'wall_chore_added',
      context: { action: 'chore_add', kind: 'chore', slot: 'morning' },
    });
  });

  it('leaves a refused add to the store, which has already said why (no second report)', async () => {
    vi.spyOn(useChoreStore(), 'createChore').mockResolvedValue(null);
    await expect(useWallJobs({ chores: true }).addChore('pip', 'feed fish', '')).resolves.toBe(
      false
    );
    expect(reportError).not.toHaveBeenCalled();
    expect(logEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({ message: 'wall_chore_added' })
    );
  });

  it('reports a throw escaping the store, critically, and resolves false', async () => {
    vi.spyOn(useChoreStore(), 'createChore').mockRejectedValue(new Error('boom'));
    await expect(useWallJobs({ chores: true }).addChore('pip', 'feed fish', 'mama')).resolves.toBe(
      false
    );
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'wall_chore_add_failed', severity: 'critical' })
    );
  });

  it('never calls createChore for a blank title', async () => {
    const create = vi.spyOn(useChoreStore(), 'createChore');
    await expect(useWallJobs({ chores: true }).addChore('pip', '   ', 'mama')).resolves.toBe(false);
    expect(create).not.toHaveBeenCalled();
  });

  // ─── Stars (#148) ────────────────────────────────────────────────────────────
  it('the chore writer is the chore store alone: a tick claims no reward banner (the lane does)', async () => {
    const landed = { action: 'tick' as const, completed: null, celebrated: false };
    const toggle = vi.spyOn(useChoreStore(), 'toggleChore').mockResolvedValue(landed);
    const host = vi.spyOn(useStarStore(), 'hostRewardBanner');
    const wall = useWallJobs({ chores: true });
    const job = jobOf(wall, 'juno', 'dog');
    await wall.toggle(job);
    expect(wall.isPending(job)).toBe(false);
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(toggle).toHaveBeenCalledWith(
      'dog',
      'juno',
      expect.objectContaining({ surface: 'wall' })
    );
    expect(host).not.toHaveBeenCalled();
  });

  it('stars off: no lane or row carries stars (the board is exactly as before)', () => {
    const wall = useWallJobs({ chores: true });
    const lane = wall.choreLaneFor('pip')!;
    expect(lane).not.toHaveProperty('stars');
    expect(lane.blocks.flatMap((b) => b.jobs).some((j) => 'stars' in j)).toBe(false);
  });

  it('stars on: the lane carries the arc, and a row its value only above 1', () => {
    useChoreStore().chores = [chore('bed', { stars: 3 }), chore('teeth', { sortOrder: 1 })];
    const arc = { percent: 40, count: 4, kind: 'week' as const };
    vi.spyOn(useStarStore(), 'wallStarsFor').mockImplementation((id: string) =>
      id === 'pip' ? { lane: arc, valueOf: (c) => c.stars ?? 1 } : null
    );
    const wall = useWallJobs({ chores: true });
    expect(wall.choreLaneFor('pip')!.stars).toEqual(arc);
    expect(jobOf(wall, 'pip', 'bed').stars).toBe(3);
    expect(jobOf(wall, 'pip', 'teeth')).not.toHaveProperty('stars');
    // A grown-up's lane (null bundle) is unchanged.
    expect(wall.choreLaneFor('mama')).not.toHaveProperty('stars');
  });

  it('stars on with nothing to draw: values on rows, no arc on the lane', () => {
    useChoreStore().chores = [chore('bed', { stars: 2 })];
    vi.spyOn(useStarStore(), 'wallStarsFor').mockReturnValue({
      lane: null,
      valueOf: (c) => c.stars ?? 1,
    });
    const wall = useWallJobs({ chores: true });
    expect(wall.choreLaneFor('pip')).not.toHaveProperty('stars');
    expect(jobOf(wall, 'pip', 'bed').stars).toBe(2);
  });
});

describe('useWallJobs: card-made to-dos (the wall is a child audience)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    useFamilyStore().members = [
      { id: 'dad', name: 'Dad', role: 'owner', ageGroup: 'adult' },
      { id: 'leo', name: 'Leo', role: 'member', ageGroup: 'child' },
    ] as never;
  });

  const todo = (id: string, over: Partial<TodoItem>): TodoItem =>
    ({ id, title: id, completed: false, dueDate: '2026-09-10', ...over }) as TodoItem;

  it("shows a card to-do only when children alone hold it; a grown-up's leaves the wall", () => {
    useTodoStore().todos = [
      todo('dads-card', { title: 'Tooth Fairy Duty', cardId: 'tooth', assigneeIds: ['dad'] }),
      todo('shared-card', { cardId: 'dishes', assigneeIds: ['dad', 'leo'] }),
      todo('nobodys-card', { cardId: 'gifts' }),
      todo('leos-card', { title: 'Trash Night', cardId: 'trash', assigneeIds: ['leo'] }),
      todo('dads-plain', { assigneeIds: ['dad'] }),
    ];
    const ids = useWallJobs()
      .allTodos.value.map((j) => j.todoId)
      .sort();
    expect(ids).toEqual(['dads-plain', 'leos-card']);
  });
});
