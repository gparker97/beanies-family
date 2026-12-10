import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve as resolve_ } from 'node:path';
import {
  choreLineFor,
  classifyAudience,
  classifyChoreAudience,
  classifyListAudience,
  classifyOwnerAudience,
  classifyPlateList,
  classifyPlateTodo,
  classifyTodoAudience,
  gateTodoAudience,
  isCardTodoHiddenFrom,
  isCardTodoHiddenOnWall,
  isChildOnly,
  ownerItemSurfaces,
  isDutyDone,
  type BriefingAudience,
} from '@/utils/audience';
import type { Chore, FamilyList, FamilyMember, TodoItem } from '@/types/models';
import { beanChoreDay, indexMarks, type BeanChoreDay } from '@/utils/chores';

function member(
  id: string,
  ageGroup: 'adult' | 'child',
  extra: Partial<FamilyMember> = {}
): FamilyMember {
  return {
    id,
    name: id,
    ageGroup,
    role: 'member',
    color: '#000',
    requiresPassword: false,
    createdAt: '',
    updatedAt: '',
    ...extra,
  } as FamilyMember;
}

const adult = member('a', 'adult');
const adult2 = member('a2', 'adult');
const kid = member('k', 'child');
const pet = member('p', 'adult', { isPet: true });
const all = [adult, adult2, kid, pet];
const resolve = (id: string) => all.find((m) => m.id === id);

describe('classifyAudience', () => {
  it('directly assigned → assignee', () => {
    expect(classifyAudience(['a'], adult, resolve).kind).toBe('assignee');
  });
  it('owned by another adult → hidden for a non-assignee', () => {
    expect(classifyAudience(['a2'], adult, resolve).kind).toBe('hidden');
  });
  it('child-assigned (no adult) → forChild for an adult viewer', () => {
    const res = classifyAudience(['k'], adult, resolve);
    expect(res.kind).toBe('forChild');
    expect(res.kind === 'forChild' && res.childNames).toEqual(['k']);
  });
  it('child-assigned → hidden for a different child', () => {
    const kid2 = member('k2', 'child');
    expect(
      classifyAudience(['k'], kid2, (id) => [...all, kid2].find((m) => m.id === id)).kind
    ).toBe('hidden');
  });
  it('unassigned / all-stale ids → unassigned for a non-pet', () => {
    expect(classifyAudience([], adult, resolve).kind).toBe('unassigned');
    expect(classifyAudience(['ghost'], adult, resolve).kind).toBe('unassigned');
  });
  it('pet viewer never gets an unassigned item', () => {
    expect(classifyAudience([], pet, resolve).kind).toBe('hidden');
  });
});

describe('isDutyDone', () => {
  it('true when a completion exists for the date', () => {
    expect(
      isDutyDone([{ date: '2026-05-27', completedBy: 'a', completedAt: '' }], '2026-05-27')
    ).toBe(true);
  });
  it('false when none / undefined', () => {
    expect(
      isDutyDone([{ date: '2026-05-26', completedBy: 'a', completedAt: '' }], '2026-05-27')
    ).toBe(false);
    expect(isDutyDone(undefined, '2026-05-27')).toBe(false);
  });
});

describe('classifyOwnerAudience (single-owner, for Beanie Lists)', () => {
  it('you own it → assignee', () => {
    expect(classifyOwnerAudience('a', adult, resolve).kind).toBe('assignee');
  });
  it('an adult owns it → hidden for another adult', () => {
    expect(classifyOwnerAudience('a2', adult, resolve).kind).toBe('hidden');
  });
  it('a child owns it → forChild for an adult viewer (framed by the child)', () => {
    const res = classifyOwnerAudience('k', adult, resolve);
    expect(res.kind).toBe('forChild');
    expect(res.kind === 'forChild' && res.childNames).toEqual(['k']);
  });
  it('a child owns it → hidden for a different child', () => {
    const kid2 = member('k2', 'child');
    expect(
      classifyOwnerAudience('k', kid2, (id) => [...all, kid2].find((m) => m.id === id)).kind
    ).toBe('hidden');
  });
  it('unowned → unassigned for a non-pet; hidden for a pet', () => {
    expect(classifyOwnerAudience(undefined, adult, resolve).kind).toBe('unassigned');
    expect(classifyOwnerAudience(null, pet, resolve).kind).toBe('hidden');
  });
});

describe('ownerItemSurfaces — one rule for all three list surfaces', () => {
  // The daily briefing, the notifications drawer and the OS scheduler each answer
  // "should this list reach this person?". A review caught them giving three
  // different answers, so the rule was extracted here. These assertions exist so
  // it stays extracted.
  const adult = { id: 'a', name: 'Adult', role: 'owner' } as FamilyMember;
  const kid = { id: 'k', name: 'Joey' } as FamilyMember;
  const resolve = (id: string) => (id === 'a' ? adult : id === 'k' ? kid : undefined);

  it('surfaces a list you own', () => {
    expect(ownerItemSurfaces(classifyOwnerAudience('a', adult, resolve))).toBe(true);
  });

  it("surfaces a child's list to an adult", () => {
    expect(ownerItemSurfaces(classifyOwnerAudience('k', adult, resolve))).toBe(true);
  });

  it('🔴 does NOT surface a list owned by nobody', () => {
    // The whole reason the predicate exists. `classifyOwnerAudience` maps an empty
    // or unresolvable ownerId to 'unassigned', NOT 'hidden' — so a `!== 'hidden'`
    // test puts a list owned by nobody on every device in the house, and
    // `deleteMember` does not cascade to lists, so that state is permanent.
    expect(ownerItemSurfaces(classifyOwnerAudience('', adult, resolve))).toBe(false);
    expect(ownerItemSurfaces(classifyOwnerAudience('ghost', adult, resolve))).toBe(false);
    expect(ownerItemSurfaces(classifyOwnerAudience(undefined, adult, resolve))).toBe(false);
  });

  it("does NOT surface another adult's list", () => {
    const other = { id: 'o', name: 'Other', role: 'owner' } as FamilyMember;
    const r = (id: string) => (id === 'o' ? other : id === 'a' ? adult : undefined);
    expect(ownerItemSurfaces(classifyOwnerAudience('o', adult, r))).toBe(false);
  });

  it('🔴 is the predicate ALL THREE list surfaces actually call', () => {
    // Source-level on purpose: the drift this prevents is three files each making
    // a defensible-looking local choice, which no single unit test can see.
    const read = (rel: string) => readFileSync(resolve_(process.cwd(), 'src', rel), 'utf-8');
    for (const f of [
      'composables/useCriticalItems.ts', // the daily briefing
      'utils/notifications.ts', // the notifications drawer
      'composables/useScheduledReminders.ts', // the OS scheduler
      'utils/widgetSnapshot.ts', // the home-screen widget
    ]) {
      // `classifyPlateList` applies `ownerItemSurfaces` itself (the briefing and the widget's
      // lists go through it, plan 2026-11-13), as `classifyPlateTodo` gates the to-dos.
      const src = read(f);
      expect(
        src.includes('ownerItemSurfaces(') || src.includes('classifyPlateList('),
        `${f} gates its lists on ownerItemSurfaces`
      ).toBe(true);
    }
  });

  it('🔴 every to-do and list consumer applies the routine gate through the one entry point', () => {
    // Same reasoning: a consumer that went back to the bare classifier would put a child's
    // on-track routine back on every parent's plate, and no unit test of this file would see it.
    const read = (rel: string) => readFileSync(resolve_(process.cwd(), 'src', rel), 'utf-8');
    const consumers = [
      'composables/useCriticalItems.ts',
      'utils/notifications.ts',
      'composables/useScheduledReminders.ts',
      'utils/widgetSnapshot.ts',
    ];
    for (const f of consumers) {
      const src = read(f);
      // `classifyPlateTodo` applies the gate through `classifyTodoAudience` (tested below).
      expect(
        src.includes('classifyTodoAudience(') ||
          src.includes('gateTodoAudience(') ||
          src.includes('classifyPlateTodo('),
        `${f} gates its to-dos`
      ).toBe(true);
    }
    for (const f of consumers) {
      // `classifyPlateList` classifies through `classifyListAudience` (tested in this file).
      const src = read(f);
      expect(
        src.includes('classifyListAudience(') || src.includes('classifyPlateList('),
        `${f} classifies lists through classifyListAudience`
      ).toBe(true);
    }
  });
});

// ── The routine rule (greg, 2026-11-06) ──────────────────────────────────────

const DAILY = { unit: 'day', interval: 1, end: { kind: 'never' } } as const;
const repeat = { rule: DAILY, anchor: '2026-11-01' } as TodoItem['repeat'];

describe('gateTodoAudience — the routine matrix', () => {
  const forChild: BriefingAudience = { kind: 'forChild', childNames: ['k'] };

  it.each([
    // routine, missed, notifyParents → hidden?
    [false, false, false, false],
    [false, true, false, false],
    [false, false, true, false],
    [true, false, false, true],
    [true, true, false, false],
    [true, false, true, false],
    [true, true, true, false],
  ])(
    'forChild × routine=%s × missed=%s × notifyParents=%s → hidden=%s',
    (routine, missed, notifyParents, hidden) => {
      const todo = { repeat: routine ? repeat : undefined, notifyParents };
      const res = gateTodoAudience(forChild, todo, missed);
      if (hidden) expect(res).toEqual({ kind: 'hidden' });
      else expect(res).toBe(forChild); // the SAME object, so callers keep reading it
    }
  );

  it.each<BriefingAudience>([{ kind: 'assignee' }, { kind: 'unassigned' }, { kind: 'hidden' }])(
    'leaves a non-forChild audience ($kind) untouched',
    (audience) => {
      expect(gateTodoAudience(audience, { repeat }, false)).toBe(audience);
    }
  );

  it('reads the flag strictly: only the literal true opts in', () => {
    const malformed = { repeat, notifyParents: 'yes' as unknown as boolean };
    expect(gateTodoAudience({ kind: 'forChild', childNames: ['k'] }, malformed, false).kind).toBe(
      'hidden'
    );
  });

  it('a malformed repeat is not a routine', () => {
    const broken = {
      repeat: { rule: { unit: 'day' }, anchor: 'x' } as unknown as TodoItem['repeat'],
    };
    expect(gateTodoAudience({ kind: 'forChild', childNames: ['k'] }, broken, false).kind).toBe(
      'forChild'
    );
  });
});

describe('classifyTodoAudience', () => {
  const kid2 = member('k2', 'child');
  const r = (id: string) => [...all, kid2].find((m) => m.id === id);
  const routine = (extra: Partial<TodoItem> = {}) => ({ assigneeIds: ['k'], repeat, ...extra });

  it("a child's repeating to-do is hidden for an adult while on track", () => {
    expect(classifyTodoAudience(routine(), adult, r, false).kind).toBe('hidden');
  });
  it('…and visible (forChild) once missed', () => {
    const res = classifyTodoAudience(routine(), adult, r, true);
    expect(res).toEqual({ kind: 'forChild', childNames: ['k'] });
  });
  it('…and visible with notifyParents', () => {
    expect(classifyTodoAudience(routine({ notifyParents: true }), adult, r, false).kind).toBe(
      'forChild'
    );
  });
  it("the child's own view is unchanged", () => {
    expect(classifyTodoAudience(routine(), kid, r, false).kind).toBe('assignee');
  });
  it('a sibling stays hidden', () => {
    expect(classifyTodoAudience(routine({ notifyParents: true }), kid2, r, true).kind).toBe(
      'hidden'
    );
  });
  it("a child's one-off to-do is unchanged (forChild)", () => {
    expect(classifyTodoAudience({ assigneeIds: ['k'] }, adult, r, false).kind).toBe('forChild');
  });
  it('reads the legacy single assigneeId', () => {
    expect(classifyTodoAudience({ assigneeId: 'k', repeat }, adult, r, false).kind).toBe('hidden');
    expect(classifyTodoAudience({ assigneeId: 'k', repeat }, kid, r, false).kind).toBe('assignee');
  });
  it('an unassigned repeating to-do is unchanged', () => {
    expect(classifyTodoAudience({ repeat }, adult, r, false).kind).toBe('unassigned');
  });
});

describe('classifyPlateTodo — plate + audience, the briefing and widget rule', () => {
  const weekly: TodoItem['repeat'] = {
    rule: { unit: 'week', interval: 1, weekdays: [2], end: { kind: 'never' } },
    anchor: '2026-11-03',
  };
  const TODAY = { ymd: '2026-11-10', hhmm: '12:00' }; // a Tuesday
  const t = (extra: Partial<TodoItem>): TodoItem =>
    ({
      id: 't',
      title: 't',
      completed: false,
      createdBy: 'a',
      createdAt: '',
      updatedAt: '',
      ...extra,
    }) as TodoItem;

  it('null when the to-do is not showing yet, whoever looks', () => {
    const waiting = t({ dueDate: '2026-11-20', showFrom: '2026-11-15' });
    expect(classifyPlateTodo(waiting, adult, resolve, TODAY)).toBeNull();
    expect(classifyPlateTodo(waiting, kid, resolve, TODAY)).toBeNull();
  });

  it('the plate and the audience together; null when hidden', () => {
    expect(classifyPlateTodo(t({ dueDate: '2026-11-20' }), adult, resolve, TODAY)).toEqual({
      plate: 'upcoming',
      audience: { kind: 'unassigned' },
    });
    // Another adult's to-do is hidden from this adult.
    expect(
      classifyPlateTodo(t({ assigneeIds: ['a2'], dueDate: '2026-11-10' }), adult, resolve, TODAY)
    ).toBeNull();
  });

  it("a child's routine reaches a parent only once overdue (missed) or posted", () => {
    const due = t({ assigneeIds: ['k'], repeat: weekly, dueDate: '2026-11-10', dueTime: '09:00' });
    // 12:00 is past 09:00: overdue, so missed, so forChild.
    expect(classifyPlateTodo(due, adult, resolve, TODAY)?.audience.kind).toBe('forChild');
    // At 08:00 it is due today, on track: hidden from the parent.
    expect(classifyPlateTodo(due, adult, resolve, { ...TODAY, hhmm: '08:00' })).toBeNull();
    // A lead window (upcoming) is not missed either.
    const lead = t({ assigneeIds: ['k'], repeat: weekly, dueDate: '2026-11-16', showLeadDays: 6 });
    expect(classifyPlateTodo(lead, kid, resolve, TODAY)?.plate).toBe('upcoming');
    expect(classifyPlateTodo(lead, adult, resolve, TODAY)).toBeNull();
    expect(
      classifyPlateTodo({ ...lead, notifyParents: true }, adult, resolve, TODAY)?.audience.kind
    ).toBe('forChild');
  });

  it('a projected day never reads an overdue routine as missed (widget days 2-7)', () => {
    const chore = t({ assigneeIds: ['k'], repeat: weekly, dueDate: '2026-11-10' });
    const tomorrow = { ymd: '2026-11-11', hhmm: '00:00' };
    expect(classifyPlateTodo(chore, adult, resolve, tomorrow, true)).toBeNull();
    // Unprojected (the real day after), the same chore is missed.
    expect(classifyPlateTodo(chore, adult, resolve, tomorrow)?.plate).toBe('overdue');
    // A child's one-off is not a routine: projected or not, the parent sees it.
    const oneOff = t({ assigneeIds: ['k'], dueDate: '2026-11-10' });
    expect(classifyPlateTodo(oneOff, adult, resolve, tomorrow, true)?.plate).toBe('overdue');
  });
});

describe('classifyListAudience', () => {
  const list = (
    extra: Partial<FamilyList> = {}
  ): Pick<FamilyList, 'ownerId' | 'lifecycle' | 'notifyParents'> => ({
    ownerId: 'k',
    lifecycle: 'recurring',
    ...extra,
  });

  it("a child's recurring list is hidden for an adult", () => {
    expect(classifyListAudience(list(), adult, resolve, false).kind).toBe('hidden');
  });
  it('…visible with notifyParents, or when missed', () => {
    expect(classifyListAudience(list({ notifyParents: true }), adult, resolve, false).kind).toBe(
      'forChild'
    );
    expect(classifyListAudience(list(), adult, resolve, true).kind).toBe('forChild');
  });
  it("a child's one-off list is unchanged", () => {
    expect(classifyListAudience(list({ lifecycle: 'oneoff' }), adult, resolve, false).kind).toBe(
      'forChild'
    );
  });
  it("the child's own recurring list is still theirs", () => {
    expect(classifyListAudience(list(), kid, resolve, false).kind).toBe('assignee');
  });
  it('an unowned list stays unassigned (and so does not surface)', () => {
    const res = classifyListAudience(list({ ownerId: '' }), adult, resolve, false);
    expect(res.kind).toBe('unassigned');
    expect(ownerItemSurfaces(res)).toBe(false);
  });

  it('reads every assignee: the second assignee sees it as their own', () => {
    const shared = list({ ownerId: 'a', assigneeIds: ['a', 'a2'], lifecycle: 'oneoff' });
    expect(classifyListAudience(shared, adult, resolve, false).kind).toBe('assignee');
    expect(classifyListAudience(shared, adult2, resolve, false).kind).toBe('assignee');
  });
  it('a drifted pair keeps everyone listed when the owner is among them', () => {
    const merged = list({ ownerId: 'a', assigneeIds: ['a2', 'a'], lifecycle: 'oneoff' });
    expect(classifyListAudience(merged, adult, resolve, false).kind).toBe('assignee');
    expect(classifyListAudience(merged, adult2, resolve, false).kind).toBe('assignee');
  });
  it('a drifted pair whose owner is not listed reads as its ownerId only', () => {
    const moved = list({ ownerId: 'a', assigneeIds: ['a2'], lifecycle: 'oneoff' });
    expect(classifyListAudience(moved, adult, resolve, false).kind).toBe('assignee');
    expect(classifyListAudience(moved, adult2, resolve, false).kind).toBe('hidden');
  });
});

describe('classifyPlateList — plate, audience and count, the briefing and widget rule', () => {
  const TODAY = { ymd: '2026-11-10', hhmm: '12:00' }; // a Tuesday
  const items = [
    { id: 'i1', title: 'socks', completed: true },
    { id: 'i2', title: 'toothbrush', completed: false },
  ];
  const l = (extra: Partial<FamilyList>): FamilyList => ({
    id: 'l',
    title: 'Packing',
    emoji: '🧳',
    category: 'out',
    ownerId: 'a',
    items,
    lifecycle: 'oneoff',
    completed: false,
    createdBy: 'a',
    createdAt: '2026-11-02T00:00:00.000Z',
    updatedAt: '2026-11-02T00:00:00.000Z',
    ...extra,
  });
  // A weekly (Monday) routine that reset on Monday 9 Nov.
  const routine = (extra: Partial<FamilyList> = {}) =>
    l({ lifecycle: 'recurring', frequency: 'weekly', lastResetDate: '2026-11-09', ...extra });

  it('an adult assignee: plate, audience, the open count and the due day', () => {
    expect(classifyPlateList(l({ dueDate: '2026-11-10' }), adult, resolve, TODAY)).toEqual({
      plate: 'today',
      audience: { kind: 'assignee' },
      remaining: 1,
      due: '2026-11-10',
    });
    // Undated: shows right away, with no due day.
    expect(classifyPlateList(l({}), adult, resolve, TODAY)).toEqual({
      plate: 'undated',
      audience: { kind: 'assignee' },
      remaining: 1,
    });
  });

  it('the second assignee sees it too; another adult does not', () => {
    const shared = l({ ownerId: 'a', assigneeIds: ['a', 'a2'], dueDate: '2026-11-10' });
    expect(classifyPlateList(shared, adult2, resolve, TODAY)?.audience).toEqual({
      kind: 'assignee',
    });
    const mine = l({ dueDate: '2026-11-10' });
    expect(classifyPlateList(mine, adult2, resolve, TODAY)).toBeNull();
  });

  it('null while waiting to show, once filed, or with nothing left', () => {
    expect(classifyPlateList(l({ dueDate: '2026-11-20' }), adult, resolve, TODAY)).toBeNull();
    expect(
      classifyPlateList(l({ dueDate: '2026-11-20', showFrom: '2026-11-15' }), adult, resolve, TODAY)
    ).toBeNull();
    expect(
      classifyPlateList(l({ dueDate: '2026-11-10', completed: true }), adult, resolve, TODAY)
    ).toBeNull();
    const done = items.map((i) => ({ ...i, completed: true }));
    expect(classifyPlateList(l({ items: done }), adult, resolve, TODAY)).toBeNull();
  });

  it('shown early by choice: upcoming, with the due day for the "Due {date}" line', () => {
    const early = l({ dueDate: '2026-11-20', showFrom: '2026-11-08' });
    expect(classifyPlateList(early, adult, resolve, TODAY)).toMatchObject({
      plate: 'upcoming',
      due: '2026-11-20',
    });
  });

  it("a child's routine reaches a parent only with Keep Parents Posted", () => {
    const kids = routine({ ownerId: 'k', showOn: 'now' });
    // Every Day, between resets: the child sees the round in progress.
    expect(classifyPlateList(kids, kid, resolve, TODAY)).toEqual({
      plate: 'upcoming',
      audience: { kind: 'assignee' },
      remaining: 1,
      due: '2026-11-16',
    });
    expect(classifyPlateList(kids, adult, resolve, TODAY)).toBeNull();
    expect(
      classifyPlateList({ ...kids, notifyParents: true }, adult, resolve, TODAY)?.audience
    ).toEqual({ kind: 'forChild', childNames: ['k'] });
  });

  it("a child's one-off reaches a parent as forChild; a sibling never sees it", () => {
    const kidsOneOff = l({ ownerId: 'k', dueDate: '2026-11-09' });
    expect(classifyPlateList(kidsOneOff, adult, resolve, TODAY)).toMatchObject({
      plate: 'overdue',
      audience: { kind: 'forChild' },
    });
    const kid2 = member('k2', 'child');
    const pool = (id: string) => [...all, kid2].find((m) => m.id === id);
    expect(classifyPlateList(kidsOneOff, kid2, pool, TODAY)).toBeNull();
  });

  it('an owner that no longer resolves is hidden from everyone (never unassigned)', () => {
    const orphan = l({ ownerId: 'ghost', assigneeIds: ['ghost'], dueDate: '2026-11-10' });
    for (const viewer of [adult, adult2, kid]) {
      expect(classifyPlateList(orphan, viewer, resolve, TODAY)).toBeNull();
    }
  });

  it('a repeating list on its reset day counts open items; on a later reset day, all items', () => {
    const r = routine();
    expect(classifyPlateList(r, adult, resolve, { ymd: '2026-11-09', hhmm: '08:00' })).toEqual({
      plate: 'today',
      audience: { kind: 'assignee' },
      remaining: 1,
      due: '2026-11-09',
    });
    expect(classifyPlateList(r, adult, resolve, TODAY)).toBeNull(); // waiting for 16 Nov
    expect(
      classifyPlateList(r, adult, resolve, { ymd: '2026-11-16', hhmm: '00:00' })
    ).toMatchObject({ plate: 'today', remaining: 2, due: '2026-11-16' });
  });
});

describe('isChildOnly', () => {
  it('empty / stale ids → false', () => {
    expect(isChildOnly([], resolve)).toBe(false);
    expect(isChildOnly(['ghost'], resolve)).toBe(false);
  });
  it('pet-only → false', () => {
    expect(isChildOnly(['p'], resolve)).toBe(false);
  });
  it('an adult among the ids → false', () => {
    expect(isChildOnly(['a', 'k'], resolve)).toBe(false);
  });
  it('child-only (stale ids and pets alongside do not matter) → true', () => {
    expect(isChildOnly(['k'], resolve)).toBe(true);
    expect(isChildOnly(['k', 'ghost', 'p'], resolve)).toBe(true);
  });

  it('🔴 agrees with classifyAudience forChild for an adult viewer not among the ids', () => {
    // The two share helpers; this locks that they keep answering the same question.
    const viewer = member('v', 'adult');
    const kid2 = member('k2', 'child');
    const pool = [adult, kid, kid2, pet, viewer];
    const r = (id: string) => pool.find((m) => m.id === id);
    const atoms = ['a', 'k', 'k2', 'p', 'ghost'];
    const subsets: string[][] = [];
    for (let mask = 0; mask < 1 << atoms.length; mask++) {
      subsets.push(atoms.filter((_, i) => mask & (1 << i)));
    }
    for (const ids of subsets) {
      expect(isChildOnly(ids, r), ids.join(',')).toBe(
        classifyAudience(ids, viewer, r).kind === 'forChild'
      );
    }
  });
});

// ── The choreboard (#146) ────────────────────────────────────────────────────

function chore(id: string, assigneeIds: string[], extra: Partial<Chore> = {}): Chore {
  return {
    id,
    title: id,
    emoji: '🧹',
    assigneeIds,
    block: 'morning',
    sortOrder: 0,
    createdBy: 'a',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...extra,
  } as Chore;
}

describe('classifyChoreAudience (per bean)', () => {
  const kid2 = member('k2', 'child');
  const pool = [...all, kid2];
  const r = (id: string) => pool.find((m) => m.id === id);
  const kind = (c: Chore, bean: string, viewer: FamilyMember, missed = false) =>
    classifyChoreAudience(c, bean, viewer, r, missed).kind;

  it('a bean always sees their own chore', () => {
    expect(kind(chore('c', ['k']), 'k', kid)).toBe('assignee');
    expect(kind(chore('c', ['a']), 'a', adult)).toBe('assignee');
  });

  it('a grown-up sees a child’s chore only when it keeps parents posted', () => {
    expect(kind(chore('c', ['k']), 'k', adult)).toBe('hidden');
    expect(kind(chore('c', ['k'], { notifyParents: true }), 'k', adult)).toBe('forChild');
  });

  it('a grown-up sees a missed child chore', () => {
    expect(kind(chore('c', ['k']), 'k', adult, true)).toBe('forChild');
  });

  it('siblings and other grown-ups never', () => {
    expect(kind(chore('c', ['k'], { notifyParents: true }), 'k', kid2, true)).toBe('hidden');
    expect(kind(chore('c', ['a2'], { notifyParents: true }), 'a2', adult, true)).toBe('hidden');
  });

  it('a chore shared by a parent and a child is classified per bean, never over the set', () => {
    const shared = chore('c', ['a', 'k']);
    // Over the whole set ['a', 'k'] the child would see it as their own share AND the parent's;
    // per bean, the parent's share is the parent's alone and the child's is gated as a routine.
    expect(kind(shared, 'a', kid)).toBe('hidden');
    expect(kind(shared, 'k', adult)).toBe('hidden');
    expect(kind(shared, 'k', adult, true)).toBe('forChild');
    expect(kind({ ...shared, notifyParents: true }, 'k', adult)).toBe('forChild');
    expect(kind(shared, 'a', adult)).toBe('assignee');
  });
});

describe('choreLineFor', () => {
  const STARTS = { morning: '06:00', afternoon: '12:00', evening: '17:00' };
  const YMD = '2026-11-13';
  const living = new Set(['a', 'a2', 'k']);
  function day(chores: Chore[], doneIds: string[], hhmm: string, bean = 'k'): BeanChoreDay {
    const marks = doneIds.map((ref) => ({
      id: `done:${bean}:${YMD}:${ref}`,
      kind: 'done' as const,
      memberId: bean,
      date: YMD,
      ref,
      by: bean,
      createdAt: `${YMD}T07:00:00.000Z`,
      updatedAt: `${YMD}T07:00:00.000Z`,
    }));
    return beanChoreDay(chores, indexMarks(marks), bean, { ymd: YMD, hhmm }, STARTS, living);
  }
  const line = (d: BeanChoreDay, viewer: FamilyMember, bean = 'k') =>
    choreLineFor(d, bean, viewer, resolve);

  const m1 = chore('m1', ['k']);
  const m2 = chore('m2', ['k'], { sortOrder: 1 });
  const p1 = chore('p1', ['k'], { block: 'afternoon' });
  const any1 = chore('any1', ['k'], { block: 'anytime' });
  const posted = (c: Chore) => ({ ...c, notifyParents: true });

  it.each([
    // [case, chores, done, hhmm, viewer, expected (null or the line's fields)]
    ['own, the current block', [m1, m2, p1], [], '07:30', kid, { block: 'morning', left: 2 }],
    [
      'own, counts only the block',
      [m1, m2, p1],
      ['m1'],
      '07:30',
      kid,
      { block: 'morning', left: 1, done: 1, total: 2 },
    ],
    ['own, a later block is not yet a line', [p1], [], '07:30', kid, null],
    ['own, nothing today', [], [], '07:30', kid, null],
    [
      'own, block done reads Done',
      [m1, m2],
      ['m1', 'm2'],
      '07:30',
      kid,
      { block: 'morning', left: 0, done: 2 },
    ],
    [
      'own, Anytime when the block has nothing left',
      [m1, any1],
      ['m1'],
      '07:30',
      kid,
      { block: 'anytime', left: 1 },
    ],
    ['own, missed first', [m1, p1], [], '13:00', kid, { block: 'morning', left: 1, missed: true }],
    [
      'own, finished morning then the afternoon',
      [m1, p1],
      ['m1'],
      '13:00',
      kid,
      { block: 'afternoon', left: 1, missed: false },
    ],
    [
      'own, all done in a quiet block reads Done',
      [m1],
      ['m1'],
      '13:00',
      kid,
      { block: 'morning', left: 0 },
    ],
    ['parent, an on-track child chore is hidden', [m1, m2], [], '07:30', adult, null],
    [
      'parent, kept posted',
      [posted(m1), m2],
      ['m1'],
      '07:30',
      adult,
      { block: 'morning', left: 0, done: 1, total: 1 },
    ],
    [
      'parent, missed counts only the missed chores',
      [m1, m2],
      ['m1'],
      '13:00',
      adult,
      { block: 'morning', left: 1, total: 1, missed: true },
    ],
    ['parent, a done child never reads Done unposted', [m1], ['m1'], '13:00', adult, null],
  ] as const)('%s', (_name, chores, done, hhmm, viewer, expected) => {
    const got = line(day([...chores], [...done], hhmm), viewer);
    if (expected === null) expect(got).toBeNull();
    else expect(got).toMatchObject({ beanId: 'k', own: viewer.id === 'k', ...expected });
  });

  it('a sibling never gets a line, posted or missed', () => {
    const kid2 = member('k2', 'child');
    const r = (id: string) => [...all, kid2].find((m) => m.id === id);
    const d = day([posted(m1)], [], '13:00');
    expect(choreLineFor(d, 'k', kid2, r)).toBeNull();
  });

  it('a shared chore: the parent’s own line counts the parent’s share only', () => {
    const shared = chore('s', ['a', 'k']);
    const d = day([shared], [], '07:30', 'a');
    expect(line(d, adult, 'a')).toMatchObject({ beanId: 'a', own: true, left: 1 });
    // The child's share of the same chore is gated as the child's routine.
    expect(line(day([shared], [], '07:30'), adult)).toBeNull();
  });
});

describe('isCardTodoHiddenFrom: Who Owns What card to-dos for a viewer without the permission', () => {
  const todo = (extra: Partial<TodoItem>) =>
    ({ id: 't', title: 'Tooth Fairy Duty', ...extra }) as Pick<
      TodoItem,
      'cardId' | 'assigneeIds' | 'assigneeId'
    >;
  const card = { cardId: 'tooth-fairy' };

  it.each([
    [
      'a card to-do held by a grown-up, viewer without the permission',
      { ...card, assigneeIds: ['a'] },
      'k',
      false,
      true,
    ],
    ['a card to-do held by nobody, viewer without the permission', { ...card }, 'k', false, true],
    [
      "the child's OWN card to-do (real work), viewer without the permission",
      { ...card, assigneeIds: ['k'] },
      'k',
      false,
      false,
    ],
    [
      "the child's own card to-do, legacy single assignee",
      { ...card, assigneeId: 'k' },
      'k',
      false,
      false,
    ],
    [
      'a card to-do shared with the viewer',
      { ...card, assigneeIds: ['a', 'k'] },
      'k',
      false,
      false,
    ],
    [
      'any card to-do, viewer WITH the permission',
      { ...card, assigneeIds: ['a'] },
      'k',
      true,
      false,
    ],
    ['a plain to-do is never hidden by this rule', { assigneeIds: ['a'] }, 'k', false, false],
    ['no viewer at all fails closed', { ...card, assigneeIds: ['k'] }, undefined, false, true],
  ] as [string, Partial<TodoItem>, string | undefined, boolean, boolean][])(
    '%s',
    (_label, extra, viewerId, canSee, hidden) => {
      expect(isCardTodoHiddenFrom(todo(extra), viewerId, canSee)).toBe(hidden);
    }
  );
});

describe('isCardTodoHiddenOnWall: the wall is a child audience', () => {
  const card = { cardId: 'trash' };
  it.each([
    ['a card to-do held by a grown-up is hidden', { ...card, assigneeIds: ['a'] }, true],
    [
      'a card to-do shared by a grown-up and a child is hidden',
      { ...card, assigneeIds: ['a', 'k'] },
      true,
    ],
    ['a card to-do held by nobody is hidden', { ...card }, true],
    ['a card to-do held by a pet only is hidden', { ...card, assigneeIds: ['p'] }, true],
    ['a card to-do held by children alone shows', { ...card, assigneeIds: ['k'] }, false],
    ["a grown-up's plain to-do is not this rule's business", { assigneeIds: ['a'] }, false],
  ] as [string, Partial<TodoItem>, boolean][])('%s', (_label, todo, hidden) => {
    expect(isCardTodoHiddenOnWall(todo, resolve)).toBe(hidden);
  });
});

describe("pin: the briefing and widget rule already hides a grown-up's card reminder from a child", () => {
  // `classifyPlateTodo` is the one rule both surfaces share. It covers an adult-held card
  // to-do; `todoStore.viewerTodos` closes the unassigned / stale-holder case it leaves visible.
  const TODAY = { ymd: '2026-11-10', hhmm: '12:00' };
  const cardTodo = (extra: Partial<TodoItem>): TodoItem =>
    ({
      id: 't',
      title: 'Tooth Fairy Duty',
      completed: false,
      createdBy: 'a',
      createdAt: '',
      updatedAt: '',
      cardId: 'tooth-fairy',
      dueDate: '2026-11-10',
      ...extra,
    }) as TodoItem;

  it('an adult-held card to-do is hidden from a child', () => {
    expect(classifyPlateTodo(cardTodo({ assigneeIds: ['a'] }), kid, resolve, TODAY)).toBeNull();
  });

  it('an unassigned card to-do is NOT hidden by it (why the viewer feed exists)', () => {
    expect(classifyPlateTodo(cardTodo({}), kid, resolve, TODAY)?.audience.kind).toBe('unassigned');
    expect(isCardTodoHiddenFrom(cardTodo({}), kid.id, false)).toBe(true);
  });
});
