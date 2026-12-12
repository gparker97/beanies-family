/**
 * The no-replace law (stale-file protection R4.20): no current writer replaces an existing map
 * or list. A whole-object write creates a NEW object whose `pred` names the old one, and every
 * per-key write another device made into the old one is orphaned once the histories merge (the
 * S1 incident; `healDisplaced.ts` repairs it for the maps the old builds displace). This test
 * keeps current builds from adding new ones.
 *
 * HOW. The audit seed (`auditSeed.ts`, every collection) is written by the production
 * `seedDocument`, through the REAL inline doc backend. Then every writer runs against it:
 *  - every worker op kind (`set` on a fresh id, `patch` with and without a base, `increment`,
 *    `carry`, `delete`, `batch`, `named`);
 *  - every registered named op (the list is read from the registry, so a new op fails here
 *    until it is run);
 *  - every repository builder: the factory `update` changing EVERY field of EVERY seeded entity
 *    (the op the factory and every `patchOp` caller sends), and each repository function that
 *    builds its own ops.
 * Each writer's changes are decoded, and every op that is not a `del` and whose `pred` names an
 * existing map or list fails the test, unless its path is on `VALUE_OBJECTS` with a reason.
 *
 * Store-level builders (`overlapAckStore`, `familyStore`, `notificationsStore`, `photoStore`)
 * send the same op kinds; their op SHAPE is pinned by their own tests (the overlap ack test
 * fails on anything but a patch), and the reconciler they reach is the one run here over every
 * seeded field. `set` is a create: every production `set` names a fresh or derived id
 * (`createWithId`, `createManyWithIds`, imports, records), so it runs here on fresh ids, and a
 * derived id that may already exist is run over the existing one.
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import * as Automerge from '@automerge/automerge';
import { COLLECTION_NAMES, type CollectionName } from '@/types/automerge';
import { installInlineBackend } from './inlineHarness';
import { seedData } from './auditSeed';
import * as ap from '../applyAndProject';
import { mutate } from '../docClient';
import { __namedOpNamesForTesting, loadDoc } from '../docOps';
import { carryKeyFor, counterKey } from '../counterFields';
import { RECORD_REVOCATIONS_OP, type MutationOp } from '../protocol';
import { epochRevocationKey } from '@/services/sync/envelopeMerge';
import { seedDocument } from '@/services/automerge/seedDocument';
import { createAutomergeRepository, patchOp } from '@/services/automerge/automergeRepository';
import { list as projectionList } from '@/services/automerge/projection';
import { applyDeckOps } from '@/services/automerge/repositories/responsibilityRepository';
import { replaceWeek } from '@/services/automerge/repositories/mealPlanRepository';
import { archiveCycleAndReset } from '@/services/automerge/repositories/listCycleRepository';
import { createLists } from '@/services/automerge/repositories/listRepository';
import { removeMemberAndRecord } from '@/services/automerge/repositories/removedMemberRepository';
import * as settingsRepo from '@/services/automerge/repositories/settingsRepository';
import {
  incrementBalance,
  deleteAccountCascade,
} from '@/services/automerge/repositories/accountRepository';
import { deleteAssetCascade } from '@/services/automerge/repositories/assetRepository';
import {
  createTransactionCascade,
  updateTransactionCascade,
  deleteTransactionCascade,
} from '@/services/automerge/repositories/transactionRepository';
import { applyContribution } from '@/services/automerge/repositories/goalRepository';
import { backfillActivityReminders } from '@/services/automerge/repositories/activityRepository';
import { setChoreMarks, updateChores } from '@/services/automerge/repositories/choreRepository';
import {
  createCalendarEventLink,
  createFileImportedActivities,
  createImportedActivities,
  removeFileImport,
} from '@/services/automerge/repositories/calendarRepository';

vi.mock('@/utils/errorReporter', () => ({ reportError: vi.fn() }));

type AnyRec = Record<string, unknown>;
type Heads = Automerge.Heads;
type DecodedOp = ReturnType<typeof Automerge.decodeChange>['ops'][number];

/**
 * Value objects: written whole BY DESIGN (not a `MERGE_FIELDS` map, so the reconciler replaces
 * them as one value). Each is an atomic value whose fields mean nothing apart: two devices'
 * edits to it are alternatives, not additions, so last-writer-wins on the whole is the intended
 * merge. Keys are the paths this test prints (entity ids dropped, list items as `[]`).
 */
const PLACE =
  'a picked place (`PLACE_FIELDS`): placeId, name and coordinates name one place together, so ' +
  'they never split (`placeText.test.ts` pins that none is merged per key)';
const VALUE_OBJECTS: Record<string, string> = {
  settings:
    'seed-only: `setSettings` is the whole write `seedDocument` makes into a new document; every ' +
    'production settings write is `patchSettings` (per key). Decided 2026-12-11 (R4.20).',
  'settings.choreBlockStarts':
    'the three block start hours are one choice, written whole through one setter ' +
    '(`choreStore.setBlockStarts`) so an edit is never half of two devices (#146)',
  'settings.weatherPlace': PLACE,
  'activities.locationPlace': PLACE,
  'emergencyContacts.addressPlace': PLACE,
  'vacations.travelSegments.[].locationPlace': PLACE,
  'vacations.accommodations.[].addressPlace': PLACE,
  'vacations.transportation.[].agencyAddressPlace': PLACE,
  'vacations.ideas.[].locationPlace': PLACE,
  'vacations.travelSegments.[].liveWas':
    'machine-written: the airline answer last acted on, replaced whole by the flight check (#143)',
  'vacations.ideas.[].linkPreview':
    "machine-written: one fetched preview of the idea's link, replaced whole on a refetch",
  'todos.repeat': "a to-do's repeat rule: a rule half from each device is a rule nobody set",
  'lists.cadence': "a list's reset cadence (#70): one rule, as above",
  'responsibilityCards.reminders.*':
    "one part's reminder (what to say and its cadence), set together in the card form; the " +
    'map of parts above it is merged per part key (`MERGE_FIELDS`)',
  'responsibilityCards.custom':
    "a custom card's name, emoji and category, chosen together in one form: the card's identity",
  'transactions.adjustment':
    "a balance adjustment's record (before, after, why), computed once when it is made",
  'transactions.importPeriod': "a statement import's period, both ends one range",
  calendarEventLinks:
    'an entity, found by this test (2026-12-11): a calendar file re-import writes a leftover ' +
    'imported-event link again under its derived id (`createFileImportedActivities`). The ' +
    "record is re-derived on purpose (the old link's fields must not survive), and the only " +
    'per-key writer into the old one is calendar sync, which re-derives it on its next pass. ' +
    'Every other link write patches (`recordLink`) or creates a fresh id.',
};

const ROOT = '_root';
/** `MERGE_FIELDS` maps keyed by data (ids, part keys, hint keys), not by field names. */
const KEYED_MAPS: ReadonlySet<string> = new Set(['reminders', 'dismissedHintKeys', 'leftBoardOn']);
const COLLECTIONS: ReadonlySet<string> = new Set(COLLECTION_NAMES);
const SKIP_FIELDS = new Set(['id', 'createdAt', 'updatedAt']);

/** Every leaf changed: strings suffixed, numbers bumped, booleans flipped, `null` left. */
function changed(value: unknown): unknown {
  if (typeof value === 'string') return `${value}-x`;
  if (typeof value === 'number') return value + 1;
  if (typeof value === 'boolean') return !value;
  if (Array.isArray(value)) return value.map(changed);
  if (value && typeof value === 'object') {
    const out: AnyRec = {};
    for (const [k, v] of Object.entries(value)) out[k] = SKIP_FIELDS.has(k) ? v : changed(v);
    return out;
  }
  return value;
}

function changedFields(entity: AnyRec): AnyRec {
  const out: AnyRec = {};
  for (const [k, v] of Object.entries(entity)) {
    if (SKIP_FIELDS.has(k) || v === null) continue;
    out[k] = changed(v);
  }
  return out;
}

const seedRows = (collection: string): AnyRec[] =>
  ((seedData()[collection] as AnyRec[] | undefined) ?? []).map((r) => ({ ...r }));
const liveRows = (collection: CollectionName): AnyRec[] =>
  projectionList(collection) as unknown as AnyRec[];
/** A seeded row as the seed wrote it (the live one has been changed by earlier writers). */
function seedById(collection: string, id: string): AnyRec {
  const row = seedRows(collection).find((r) => r.id === id);
  if (!row) throw new Error(`noReplaceLaw: the seed has no ${collection}/${id}`);
  return row;
}
const TX_EDIT = { description: 'law edit', amount: 12.5, category: 'groceries' };

function liveRow(collection: CollectionName, pick: (r: AnyRec) => boolean = () => true): AnyRec {
  const row = liveRows(collection).find(pick);
  if (!row) throw new Error(`noReplaceLaw: the seed has no ${collection} row to write`);
  return row;
}

interface Hit {
  writer: string;
  path: string;
  displaced: 'map' | 'list';
}

const writers: { name: string; heads: Heads }[] = [];
async function run(name: string, write: () => Promise<unknown>): Promise<void> {
  writers.push({ name, heads: ap.getHeads().heads });
  await write();
}

function objType(backend: ReturnType<typeof Automerge.getBackend>, id: string) {
  try {
    return backend.objInfo(id).type;
  } catch {
    return undefined; // a scalar op id: the op replaced a value, not an object
  }
}

function segment(s: string | number): string {
  if (typeof s === 'number') return '[]';
  return /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(s) ? s : '*';
}

/** `collection.field.sub` (entity id dropped, list items `[]`, id-like map keys `*`). */
function pathOf(
  backend: ReturnType<typeof Automerge.getBackend>,
  op: DecodedOp,
  at?: Heads
): string {
  // At the writer's own end: a later writer may have deleted or replaced the parent since.
  const parent = op.obj === ROOT ? [] : backend.objInfo(op.obj, at).path;
  if (!parent) return `<orphan>.${op.key ?? '[]'}`;
  const parts = parent
    .filter((_, i) => !(i === 1 && COLLECTIONS.has(String(parent[0]))))
    .map(segment);
  if (parent.length === 1 && COLLECTIONS.has(String(parent[0]))) return parts.join('.'); // an entity
  // A keyed map's keys are ids or part keys, not field names: one label for all of them.
  const keyed = KEYED_MAPS.has(String(parent[parent.length - 1]));
  return [...parts, op.key === undefined ? '[]' : keyed ? '*' : segment(op.key)].join('.');
}

/** Decode each writer's own changes and collect every replacing op. */
function replacingOps(): Hit[] {
  const doc = loadDoc(ap.exportSnapshot().binary);
  const backend = Automerge.getBackend(doc);
  const hashesSince = (heads: Heads) =>
    new Set(Automerge.getChangesSince(doc, heads).map((c) => Automerge.decodeChange(c).hash));
  const hits: Hit[] = [];
  writers.forEach((w, i) => {
    const end = i + 1 < writers.length ? writers[i + 1]!.heads : Automerge.getHeads(doc);
    const later = i + 1 < writers.length ? hashesSince(end) : new Set<string>();
    for (const bytes of Automerge.getChangesSince(doc, w.heads)) {
      const change = Automerge.decodeChange(bytes);
      if (later.has(change.hash!)) continue;
      for (const op of change.ops) {
        if (op.action === 'del' || !op.pred.length) continue;
        for (const pred of op.pred) {
          const type = objType(backend, pred);
          if (type !== 'map' && type !== 'list') continue;
          hits.push({ writer: w.name, path: pathOf(backend, op, end), displaced: type });
        }
      }
    }
  });
  return hits;
}

let hits: Hit[] = [];
const ran = new Set<string>();

beforeAll(async () => {
  await installInlineBackend();
  // ap.configure ran in the harness: the plugin named ops are registered.
  const named = (name: string, args: AnyRec) => {
    ran.add(name);
    return mutate({ op: 'named', name, args } as MutationOp);
  };

  await run('seedDocument', () => seedDocument(seedData()));

  // ─── Every worker op kind ───────────────────────────────────────────────
  await run('op:set (fresh ids, every collection)', async () => {
    const ops: MutationOp[] = [];
    for (const collection of COLLECTION_NAMES) {
      const row = seedRows(collection)[0];
      if (!row) continue;
      const id = `fresh-${collection}`;
      ops.push({ op: 'set', collection, id, entity: { ...row, id } });
    }
    await mutate({ op: 'batch', ops });
  });
  await run('op:patch without base (every field of one row per collection)', async () => {
    for (const collection of COLLECTION_NAMES) {
      const row = liveRows(collection)[0];
      if (!row) continue;
      await mutate({
        op: 'patch',
        collection,
        id: String(row.id),
        patch: changedFields(row),
      });
    }
  });
  const account = liveRow('accounts', (r) => typeof r.balance === 'number');
  await run('op:increment', () =>
    mutate({
      op: 'increment',
      collection: 'accounts',
      id: String(account.id),
      field: 'balance',
      delta: 5,
    })
  );
  await run('op:carry', () =>
    mutate({
      op: 'carry',
      collection: 'accounts',
      id: String(account.id),
      name: carryKeyFor(counterKey('accounts', String(account.id), 'balance', 2, 'w1'), 1),
      minor: 100,
      exact: true,
    })
  );
  await run('op:delete', () =>
    mutate({ op: 'delete', collection: 'todos', id: String(liveRow('todos').id) })
  );

  // ─── Every repository builder: the factory update over every field ─────
  for (const collection of COLLECTION_NAMES) {
    const repo = createAutomergeRepository(collection);
    await run(`repo:${collection}.update (every field of every row)`, async () => {
      for (const row of liveRows(collection)) {
        await repo.update(String(row.id), changedFields(row) as never);
      }
    });
  }

  // ─── Every registered named op ─────────────────────────────────────────
  const goal = liveRow('goals');
  await run('named:applyGoalContribution', () =>
    named('applyGoalContribution', {
      id: goal.id,
      delta: 10,
      contribution: { id: 'contrib-law', amount: 10, at: '2026-10-02', updatedBy: 'm-law' },
    })
  );
  // The seed's loan carries no balance; give it one (a factory update, itself checked).
  const loanAsset = liveRow('assets', (r) => r.id === 'asset-supp');
  await run('repo:assets.update (a loan balance to pay)', () =>
    createAutomergeRepository('assets').update(String(loanAsset.id), {
      loan: {
        ...(loanAsset.loan as AnyRec),
        hasLoan: true,
        loanAmount: 2000,
        outstandingBalance: 1000,
        interestRate: 5,
      },
    } as never)
  );
  await run('named:applyLoanPayment', () =>
    named('applyLoanPayment', { loanId: loanAsset.id, paymentAmount: 50, isRecurring: false })
  );
  await run('named:reverseLoanPayment', () =>
    named('reverseLoanPayment', { loanId: loanAsset.id, principalToRestore: 40 })
  );
  await run('named:patchSettings (every field)', () =>
    named('patchSettings', { patch: changedFields(seedData().settings as AnyRec) })
  );
  await run('named:setSettings', () =>
    named('setSettings', { settings: { id: 'app_settings', baseCurrency: 'USD' } })
  );
  await run('named:commitTransactionCascade', async () => {
    const tx = liveRow('transactions');
    await named('commitTransactionCascade', {
      mode: 'create',
      transaction: { ...seedById('transactions', String(tx.id)), id: 'tx-law-new' },
    });
    // Every field of the row already ran through the reconciler (the factory update above);
    // here the cascade's own write path, with a money field so it moves balances too.
    await named('commitTransactionCascade', {
      mode: 'update',
      id: tx.id,
      patch: TX_EDIT,
      updatedAt: '2026-10-03T00:00:00.000Z',
    });
    await named('commitTransactionCascade', { mode: 'delete', id: 'tx-law-new' });
  });
  await run('named:attachPhotoToEntity (each kind of photo host)', async () => {
    for (const entityCollection of [
      'recipes',
      'activities',
      'familyMembers',
      'vacations',
    ] as const) {
      await named('attachPhotoToEntity', {
        entityCollection,
        entityId: String(liveRow(entityCollection).id),
        photoId: `photo-law-${entityCollection}`,
      });
    }
  });
  await run(`named:${RECORD_REVOCATIONS_OP}`, () =>
    named(RECORD_REVOCATIONS_OP, {
      tombstones: {
        [epochRevocationKey('member', 'm-law', Date.parse('2026-10-01T00:00:00.000Z'))]: {
          revokedAt: '2026-10-01T00:00:00.000Z',
        },
      },
    })
  );

  // ─── Repository functions that build their own ops ─────────────────────
  const card = liveRow('responsibilityCards');
  await run('repo:responsibility applyDeckOps (setState over a card, setMove, setCheckIn)', () =>
    applyDeckOps([
      { op: 'setState', state: { ...(changed(card) as AnyRec), id: card.id } as never },
      {
        op: 'setMove',
        move: { id: 'move-law', cardId: String(card.id), partKey: 'main', at: '2026-10-02' },
      },
      {
        op: 'setCheckIn',
        checkIn: {
          id: 'checkin-law',
          completedAt: '2026-10-02',
          stillWorks: 1,
          talkAbout: 0,
          redealt: 0,
          dealtNow: 0,
        } as never,
      },
    ])
  );
  const ack = liveRow('overlapAcknowledgments');
  await run('store:overlapAck acknowledge (patchOp upsert over an existing key)', () =>
    mutate(
      patchOp('overlapAcknowledgments', String(ack.id), changedFields(ack), {
        onMissing: 'create',
      })
    )
  );
  await run('repo:mealPlan replaceWeek', () =>
    replaceWeek(['2026-10-05'], [
      { ...(seedRows('mealPlans')[0] as AnyRec), id: 'meal-law', date: '2026-10-05' },
    ] as never)
  );
  const list = liveRow('lists');
  await run('repo:listCycle archiveCycleAndReset', () =>
    archiveCycleAndReset(
      {
        ...(seedRows('listCycles')[0] as AnyRec),
        id: 'cycle-law',
        listId: list.id,
      } as never,
      String(list.id),
      changedFields(list) as never,
      '2026-10-02T00:00:00.000Z'
    )
  );
  await run('repo:list createLists', () =>
    createLists([{ ...(changedFields(list) as AnyRec) }] as never)
  );
  await run('repo:removedMember removeMemberAndRecord', () =>
    removeMemberAndRecord(String(liveRow('familyMembers').id), null)
  );
  await run('repo:settings saveSettings + patchChoreRewards + addDismissedHintKey', async () => {
    await settingsRepo.saveSettings(changedFields(seedData().settings as AnyRec) as never);
    await settingsRepo.patchChoreRewards((c) => changed(c ?? {}) as never);
    await settingsRepo.addDismissedHintKey('hint-law', '2026-10-09');
  });
  await run('repo:account incrementBalance + deleteAccountCascade', async () => {
    await incrementBalance(String(account.id), 3);
    await deleteAccountCascade(String(liveRow('accounts', (r) => r.id !== account.id).id), {
      recurringItemIds: liveRows('recurringItems').map((r) => String(r.id)),
      loanAccountIds: liveRows('accounts').map((r) => String(r.id)),
      assets: liveRows('assets').filter((r) => r.loan) as never,
    });
  });
  await run('repo:asset deleteAssetCascade', () =>
    deleteAssetCascade(String(liveRow('assets', (r) => r.id !== loanAsset.id).id), {})
  );
  await run('repo:transaction cascades', async () => {
    const tx = liveRow('transactions');
    const { id: _id, ...input } = seedById('transactions', String(tx.id));
    const created = await createTransactionCascade(input as never);
    await updateTransactionCascade(String(tx.id), TX_EDIT as never);
    if (created.transaction) await deleteTransactionCascade(created.transaction.id);
  });
  await run('repo:goal applyContribution', () => applyContribution(String(goal.id), 5));
  await run('repo:activity backfillActivityReminders', () =>
    backfillActivityReminders([String(liveRow('activities').id)], 15)
  );
  await run('repo:chore updateChores + setChoreMarks', async () => {
    const chore = liveRow('chores');
    await updateChores([{ id: String(chore.id), patch: changedFields(chore) as never }]);
    const mark = liveRow('choreMarks');
    await setChoreMarks([{ id: String(mark.id), input: changedFields(mark) as never }], {
      ifAbsent: true,
    });
  });
  await run(
    'repo:calendar createCalendarEventLink (derived id) + createImportedActivities',
    async () => {
      const link = liveRow('calendarEventLinks');
      await createCalendarEventLink({
        ...(changedFields(link) as AnyRec),
        connectionId: link.connectionId,
        activityId: link.activityId,
      } as never);
      await createImportedActivities([
        {
          activity: changedFields(liveRow('activities')) as never,
          link: { ...(changedFields(link) as AnyRec), connectionId: 'conn-law' } as never,
        },
      ] as never);
    }
  );
  // A calendar file import, removed (its imported-event links are left for reconcile), then
  // re-imported under the same derived ids: the leftover link is written again.
  const importEntry = {
    id: 'act-law-import',
    activity: { ...seedById('activities', String(liveRow('activities').id)), id: undefined },
    links: [{ connectionId: 'conn-law-file', externalEventId: 'ev-1', origin: 'external' }],
  };
  await run(
    'repo:calendar createFileImportedActivities (a re-import over a leftover link)',
    async () => {
      const stampedAt = '2026-10-04T00:00:00.000Z';
      await createFileImportedActivities([importEntry] as never, { stampedAt });
      await removeFileImport('import-law', ['act-law-import']);
      await createFileImportedActivities([importEntry] as never, { stampedAt });
    }
  );

  hits = replacingOps();
}, 120_000);

describe('the no-replace law (R4.20)', () => {
  it('every registered named op was run', () => {
    expect([...ran].sort()).toEqual(__namedOpNamesForTesting());
  });

  it('no writer replaces an existing map or list outside the value objects', () => {
    const offenders = hits.filter((h) => !(h.path in VALUE_OBJECTS));
    expect(offenders.map((h) => `${h.writer}: ${h.path} (${h.displaced})`)).toEqual([]);
  });

  it('every value object on the allowlist is still written whole by some writer', () => {
    const seen = new Set(hits.map((h) => h.path));
    expect(Object.keys(VALUE_OBJECTS).filter((p) => !seen.has(p))).toEqual([]);
  });

  it('negative control: the old whole writes (settings, a card `set`, a list) are caught', () => {
    const doc = Automerge.change(Automerge.init<AnyRec>(), (d) => {
      d.settings = { theme: 'light' };
      d.responsibilityCards = { c1: { id: 'c1', status: 'kept' } };
      d.todos = { t1: { id: 't1', tags: ['a'] } };
    });
    const before = Automerge.getHeads(doc);
    const next = Automerge.change(doc, (d) => {
      d.settings = { theme: 'dark' }; // the July builds' `setSettings`
      (d.responsibilityCards as AnyRec).c1 = { id: 'c1', status: 'skipped' }; // the old `setState`
      ((d.todos as AnyRec).t1 as AnyRec).tags = ['a', 'b']; // a list assigned whole
    });
    const backend = Automerge.getBackend(next);
    const ops = Automerge.getChangesSince(next, before).flatMap(
      (c) => Automerge.decodeChange(c).ops
    );
    const replacing = ops.filter(
      (op) =>
        op.action !== 'del' &&
        op.pred.some((p) => ['map', 'list'].includes(objType(backend, p) ?? ''))
    );
    expect(replacing.map((op) => pathOf(backend, op))).toEqual([
      'settings',
      'responsibilityCards',
      'todos.tags',
    ]);
  });
});
