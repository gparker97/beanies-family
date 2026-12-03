/**
 * The calendar file imports a family has made, and removing one (plan 2026-12-03, section 5).
 *
 * Not part of `calendarFileImportStore`: removal has no phase and is called from the
 * Settings drawer's Imported group, long after the import flow has closed. This composable
 * is the orchestrator the drawer talks to; the drawer never reads the projection or a
 * repository itself.
 *
 * - `imports`: one row per import, newest first, with the number of events it brought in
 *   that still exist (derived from the activities' `importId`; nothing is stored) and the
 *   importer's name.
 * - `planRemoval(id)`: the exact counts for the confirm (`planImportRemoval`).
 * - `remove(id)`: plans again on fresh data, then deletes the removable activities AND the
 *   record in ONE change, so no row is ever left whose Remove does nothing. Kept events
 *   stay as ordinary activities with an inert `importId`.
 */
import { computed } from 'vue';

import { docVersion, isDocLoaded } from '@/services/automerge/docService';
import { list as projectionList } from '@/services/automerge/projection';
import { removeFileImport } from '@/services/automerge/repositories/calendarRepository';
import { logEvent } from '@/services/telemetry';
import { usePermissions } from '@/composables/usePermissions';
import { useActivityStore } from '@/stores/activityStore';
import { useFamilyStore } from '@/stores/familyStore';
import type { CalendarFileImport } from '@/types/models';
import {
  importMasters,
  planImportRemoval,
  type ImportRemovalPlan,
} from '@/utils/calendar/planImportRemoval';
import { reportError } from '@/utils/errorReporter';

const SURFACE = 'calendar-import';

export interface CalendarFileImportSummary extends CalendarFileImport {
  /** Events (series count once) from this import that still exist. */
  eventCount: number;
  /** The importing member's name, or null when they are no longer in the family. */
  importerName: string | null;
}

export interface RemovalCounts {
  /** Events that will be removed. */
  remove: number;
  /** Events kept because they changed since the import. */
  keptEdited: number;
  /** Events kept, unchanged, because a list, to-do, transaction or payment links to them. */
  keptInUse: number;
  plan: ImportRemovalPlan;
}

export type RemoveImportResult =
  | { kind: 'ok'; removed: number; kept: number }
  | { kind: 'missing' }
  | { kind: 'forbidden' }
  | { kind: 'failed' };

/** Read the projection fresh (removal must never act on a stale store array). */
function fresh() {
  return {
    activities: projectionList('activities'),
    refs: {
      lists: projectionList('lists'),
      todos: projectionList('todos'),
      transactions: projectionList('transactions'),
      recurringItems: projectionList('recurringItems'),
    },
  };
}

export function useCalendarFileImports() {
  const familyStore = useFamilyStore();
  const { canManagePod } = usePermissions();

  const imports = computed<CalendarFileImportSummary[]>(() => {
    void docVersion.value;
    if (!isDocLoaded()) return [];
    const records = projectionList('calendarFileImports');
    if (records.length === 0) return [];
    const activities = projectionList('activities');
    return records
      .map((r) => ({
        ...r,
        eventCount: importMasters(r.id, activities).length,
        importerName: familyStore.members.find((m) => m.id === r.importedBy)?.name ?? null,
      }))
      .sort((a, b) => b.importedAt.localeCompare(a.importedAt));
  });

  function recordFor(id: string): CalendarFileImport | undefined {
    return projectionList('calendarFileImports').find((r) => r.id === id);
  }

  /** The confirm's counts for removing import `id`, or null when it no longer exists. */
  function planRemoval(id: string): RemovalCounts | null {
    const record = recordFor(id);
    if (!record) return null;
    const { activities, refs } = fresh();
    const plan = planImportRemoval(record.id, record.importedAt, activities, refs);
    return {
      remove: plan.removedMasterIds.length,
      keptEdited: plan.keptEdited.length,
      keptInUse: plan.keptInUse.length,
      plan,
    };
  }

  /**
   * Remove import `id`: its unchanged, unreferenced events and the record, in one change.
   * Re-plans first, so what is deleted is decided on the data as it is now, not as it was
   * when the confirm opened. Never rejects; a failure is reported and nothing changes.
   */
  async function remove(id: string): Promise<RemoveImportResult> {
    if (!canManagePod.value) return { kind: 'forbidden' };
    const counts = planRemoval(id);
    if (!counts) return { kind: 'missing' };
    const kept = counts.keptEdited + counts.keptInUse;
    try {
      await removeFileImport(id, counts.plan.removeIds);
      logEvent({
        level: 'info',
        surface: SURFACE,
        message: 'file_import_removed',
        context: {
          action: 'file_import_removed',
          kind: 'file',
          count: counts.remove,
          detail: `kept:${kept}`,
        },
      });
      return { kind: 'ok', removed: counts.remove, kept };
    } catch (error) {
      reportError({
        surface: SURFACE,
        severity: 'error',
        message:
          'calendar file import: removing an import failed; nothing was removed (one atomic change), the record is kept',
        error,
        context: { action: 'file_import_remove_failed', kind: 'file', count: counts.remove },
      });
      return { kind: 'failed' };
    } finally {
      // The store array mirrors the projection once, success or not.
      await useActivityStore().loadActivities();
    }
  }

  return { imports, planRemoval, remove };
}
