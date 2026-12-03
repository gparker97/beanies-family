<script setup lang="ts">
/**
 * The "Imported" group in Settings -> Calendars: one row per calendar file import, and the
 * remove flow (plan 2026-12-03, section 7).
 *
 * Talks to `useCalendarFileImports` only (the orchestrator for the list and for removal).
 * Removing an import asks first, with BOTH exact counts in the confirm (what goes, and what
 * stays because someone changed it or something links to it); the counts are planned on
 * the data as it is when the confirm opens, and `remove` plans again on the data as it is
 * when the person agrees. Every result gets a toast; a failure was already reported.
 *
 * The group renders nothing when there are no imports.
 */
import { ref } from 'vue';
import ImportedFileCard from '@/components/settings/ImportedFileCard.vue';
import { useCalendarFileImports } from '@/composables/useCalendarFileImports';
import { confirm } from '@/composables/useConfirm';
import { playWhoosh } from '@/composables/useSounds';
import { showToast } from '@/composables/useToast';
import { useTranslation } from '@/composables/useTranslation';
import { fillTemplate } from '@/utils/fillTemplate';

defineProps<{
  canManage: boolean;
  /** The drawer's section-label classes, so every group heading reads the same. */
  headingClass: string;
}>();

const { t } = useTranslation();
const { imports, planRemoval, remove } = useCalendarFileImports();

/** Rows the person opened (local, never persisted). */
const openRows = ref<ReadonlySet<string>>(new Set());
function setOpen(id: string, value: boolean): void {
  const next = new Set(openRows.value);
  if (value) next.add(id);
  else next.delete(id);
  openRows.value = next;
}

/** The import being removed, so its button spins and a second tap is ignored. */
const busyId = ref<string | null>(null);

function plural(n: number): 'one' | 'other' {
  return n === 1 ? 'one' : 'other';
}

async function onRemove(id: string): Promise<void> {
  if (busyId.value) return;
  const counts = planRemoval(id);
  if (!counts) {
    showToast('info', t('calendarFile.remove.missing'));
    return;
  }
  const kept = counts.keptEdited + counts.keptInUse;
  const detail = [
    fillTemplate(t(`calendarFile.remove.detail.remove.${plural(counts.remove)}`), {
      count: counts.remove,
    }),
    ...(kept > 0
      ? [fillTemplate(t(`calendarFile.remove.detail.kept.${plural(kept)}`), { count: kept })]
      : []),
  ].join(' ');
  const ok = await confirm({
    title: 'calendarFile.remove.title',
    message: 'calendarFile.remove.message',
    detail,
    variant: 'danger',
    confirmLabel: 'calendarFile.remove.confirm',
    cancelLabel: 'calendarFile.remove.keep',
  });
  if (!ok) return;

  busyId.value = id;
  try {
    const result = await remove(id);
    if (result.kind === 'ok') {
      playWhoosh();
      showToast(
        'success',
        fillTemplate(t(`calendarFile.remove.done.${plural(result.removed)}`), {
          count: result.removed,
        }),
        result.kept > 0
          ? fillTemplate(t(`calendarFile.remove.doneKept.${plural(result.kept)}`), {
              count: result.kept,
            })
          : undefined
      );
    } else if (result.kind === 'missing') {
      showToast('info', t('calendarFile.remove.missing'));
    } else if (result.kind === 'forbidden') {
      showToast('info', t('calendars.readOnly.noNames'));
    } else {
      // `remove` already reported the failure; nothing changed.
      showToast('error', t('calendarFile.remove.failed'), undefined, { silent: true });
    }
  } finally {
    busyId.value = null;
  }
}
</script>

<template>
  <section v-if="imports.length > 0" class="space-y-3" data-testid="calendars-group-imported">
    <h3 :class="headingClass">{{ t('calendars.group.imported') }}</h3>
    <ImportedFileCard
      v-for="record in imports"
      :key="record.id"
      :record="record"
      :can-manage="canManage"
      :busy="busyId === record.id"
      :open="openRows.has(record.id)"
      @update:open="setOpen(record.id, $event)"
      @remove="onRemove(record.id)"
    />
  </section>
</template>
