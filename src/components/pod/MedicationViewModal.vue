<script setup lang="ts">
/**
 * Read-mostly drawer view for a medication. Follows the site's
 * convention (right-side drawer via BeanieFormModal `variant="drawer"`,
 * same pattern as TodoViewEditModal, MedicationFormModal, etc.).
 *
 * Footer matches the site convention: `[✏️ Edit] [Close]`, mirroring
 * `ActivityViewEditModal`. The drawer's native save slot is "Close",
 * Edit lives in `#footer-start`. The primary action — "Give a dose" —
 * is elevated to a hero CTA inside the modal body (after the title
 * block, before the recent-doses list) so it owns the visual moment
 * and remains thumb-reachable on long, scrolling logs.
 *
 * Edit is delegated to the existing `MedicationFormModal` via `@edit`
 * so we never re-implement form logic.
 *
 * Reactive auto-close: if `medication` becomes `null` while the drawer
 * is open (e.g. the record was deleted on another device and merged
 * via CRDT), we close + surface an info toast.
 */
import { computed, nextTick, ref, watch } from 'vue';
import BeanieFormModal from '@/components/ui/BeanieFormModal.vue';
import ModalSecondaryButton from '@/components/ui/ModalSecondaryButton.vue';
import BeanieAvatar from '@/components/ui/BeanieAvatar.vue';
import PhotoViewer from '@/components/media/PhotoViewer.vue';
import DocumentTileButton from '@/components/media/DocumentTileButton.vue';
import MedicationLogRow from '@/components/pod/MedicationLogRow.vue';
import MedicationDayHeader from '@/components/pod/MedicationDayHeader.vue';
import ShowMoreToggle from '@/components/ui/ShowMoreToggle.vue';
import { useAvatarPhotoUrl } from '@/composables/useAvatarPhotoUrl';
import { useAttentionPulse } from '@/composables/useAttentionPulse';
import { useExpandableList } from '@/composables/useExpandableList';
import { useGiveDose } from '@/composables/useGiveDose';
import { useMedicationsStore } from '@/stores/medicationsStore';
import { useFamilyStore } from '@/stores/familyStore';
import { usePhotoStore } from '@/stores/photoStore';
import { useTranslation } from '@/composables/useTranslation';
import { showToast } from '@/composables/useToast';
import { confirm } from '@/composables/useConfirm';
import { getMemberRoleLabel } from '@/composables/useMemberInfo';
import { formatLogEntryTime, relativeDayLabel, toDateInputValue } from '@/utils/date';
import { groupByDate } from '@/utils/groupByDate';
import { fillTemplate } from '@/utils/fillTemplate';
import { getDailyDoseStatus } from '@/utils/doseLimit';
import { viewerIndexOf } from '@/utils/attachmentKind';
import type { AvatarVariant } from '@/constants/avatars';
import type { Medication } from '@/types/models';

const props = defineProps<{
  open: boolean;
  medication: Medication | null;
}>();

const emit = defineEmits<{
  close: [];
  edit: [medication: Medication];
}>();

const { t } = useTranslation();
const medicationsStore = useMedicationsStore();
const familyStore = useFamilyStore();
const { giveDose } = useGiveDose();
const { pulse } = useAttentionPulse();

// Member resolution (the bean this medication is FOR)
const member = computed(() =>
  props.medication
    ? familyStore.members.find((m) => m.id === props.medication!.memberId)
    : undefined
);
const memberVariant = computed<AvatarVariant>(
  () => (member.value?.avatar as AvatarVariant | undefined) ?? 'adult-other'
);
const memberColor = computed(() => member.value?.color ?? '#AED6F1');
const memberName = computed(() => member.value?.name ?? t('medicationLog.someone'));
const roleLabel = computed(() => (member.value ? getMemberRoleLabel(member.value, t) : ''));
const { url: memberAvatarUrl } = useAvatarPhotoUrl(() => member.value?.avatarPhotoId);

// Medication photo
// Medication photo: the first attachment that is a picture (a prescription PDF can come first).
const photoStore = usePhotoStore();
const medicationPhotoId = computed(
  () => photoStore.coverPhotoId(props.medication?.photoIds) ?? undefined
);
const { url: medicationPhotoUrl } = useAvatarPhotoUrl(medicationPhotoId);
/**
 * No picture that can be drawn, but a document attached: the hero shows it as a tile, so it
 * stays reachable. Keyed on the URL, not the cover id, because a cover whose record has not
 * arrived yet draws nothing either.
 */
const medicationDocumentId = computed(() =>
  medicationPhotoUrl.value ? null : photoStore.firstDocumentId(props.medication?.photoIds)
);

// Log list
const logs = computed(() =>
  props.medication ? medicationsStore.logsForMedication(props.medication.id).value : []
);
const logCount = computed(() => logs.value.length);
const lastDose = computed(() =>
  props.medication ? medicationsStore.lastDoseAt(props.medication.id) : null
);
const dosesTodayCount = computed(() =>
  props.medication ? medicationsStore.dosesToday(props.medication.id) : 0
);

// Recent doses grouped by calendar day (newest first — `logs` is already
// desc-sorted). Each group carries its true daily count + over-limit status
// (via the shared `getDailyDoseStatus`) so the count stays accurate even when
// older groups are collapsed.
const dayGroups = computed(() => {
  const dosesPerDay = props.medication?.dosesPerDay;
  const groups = groupByDate(
    logs.value,
    (l) => toDateInputValue(new Date(l.administeredOn)),
    (d) => relativeDayLabel(d, t)
  );
  return groups.map((g) => ({
    ...g,
    count: g.items.length,
    status: getDailyDoseStatus(g.items.length, dosesPerDay),
  }));
});

// Window by whole day-groups (never split a day) via the standard primitive.
const {
  visible: visibleGroups,
  canShowMore,
  canShowLess,
  showMore,
  showLess,
} = useExpandableList(dayGroups, { initial: 3 });

// Collapse back to the first groups when switching medications.
watch(
  () => props.medication?.id,
  () => showLess()
);

// Auto-close if the medication is deleted while the drawer is open
watch(
  () => props.medication,
  (next, prev) => {
    if (props.open && prev && !next) {
      showToast('info', t('medicationLog.medDeleted'));
      emit('close');
    }
  }
);

const photoLightboxOpen = ref(false);
const photoLightboxIndex = ref(0);
/** Open the viewer on `photoId` (the cover picture, or the tapped document), not always the first. */
function openPhotoLightbox(photoId: string | undefined | null): void {
  const ids = props.medication?.photoIds ?? [];
  if (ids.length === 0) return;
  photoLightboxIndex.value = viewerIndexOf(ids, photoId);
  photoLightboxOpen.value = true;
}

// Log list ref for pulse targeting
const logListEl = ref<HTMLElement | null>(null);

async function handleGiveDose(): Promise<void> {
  if (!props.medication) return;
  const logId = await giveDose(props.medication);
  if (!logId) return;
  await nextTick();
  const row = logListEl.value?.querySelector(`[data-log-id="${logId}"]`);
  if (row instanceof HTMLElement) pulse(row);
}

async function handleDeleteLog(id: string): Promise<void> {
  const confirmed = await confirm({
    variant: 'danger',
    title: 'medicationLog.deleteConfirm.title',
    message: 'medicationLog.deleteConfirm.body',
  });
  if (!confirmed) return;
  await medicationsStore.deleteMedicationLog(id);
}

function handleEdit(): void {
  if (!props.medication) return;
  emit('edit', props.medication);
}

// Meta-line pieces
const scheduleMeta = computed(() => {
  const m = props.medication;
  if (!m) return '';
  if (m.ongoing) return '';
  const parts: string[] = [];
  if (m.startDate) parts.push(fillTemplate(t('medications.startedOn'), { date: m.startDate }));
  if (m.endDate) parts.push(fillTemplate(t('medications.endsOn'), { date: m.endDate }));
  return parts.join(' · ');
});
</script>

<template>
  <BeanieFormModal
    :open="open && !!medication"
    variant="drawer"
    size="narrow"
    :title="medication?.name ?? ''"
    icon="💊"
    works-when-read-only
    :save-label="t('action.close')"
    @close="emit('close')"
    @save="emit('close')"
  >
    <template v-if="medication">
      <!-- Photo hero — extends edge-to-edge by escaping BeanieFormModal's
           px-6 py-5 body padding. Tap opens PhotoViewer lightbox when a
           photo exists. -->
      <div class="-mx-6 -mt-5">
        <button
          v-if="medicationPhotoUrl"
          type="button"
          class="dark:bg-surface-ground relative block h-40 w-full overflow-hidden bg-slate-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#AED6F1]"
          :aria-label="t('photos.viewer.open')"
          @click="openPhotoLightbox(medicationPhotoId)"
        >
          <img
            :src="medicationPhotoUrl"
            :alt="medication.name"
            class="h-full w-full object-cover"
          />
        </button>
        <!-- Only documents attached: the first as a tile, opening the viewer on it. -->
        <div
          v-else-if="medicationDocumentId"
          class="dark:bg-surface-ground flex h-36 w-full items-center justify-center bg-slate-100"
        >
          <DocumentTileButton :photo-id="medicationDocumentId" @open="openPhotoLightbox" />
        </div>
        <div
          v-else
          class="relative flex h-32 w-full items-center justify-center overflow-hidden"
          style="
            background: linear-gradient(
              135deg,
              rgb(174 214 241 / 35%) 0%,
              rgb(248 249 250 / 100%) 55%,
              rgb(230 126 34 / 14%) 100%
            );
          "
          aria-hidden="true"
        >
          <span
            class="absolute inset-0"
            style="
              background-image: repeating-linear-gradient(
                -45deg,
                transparent 0,
                transparent 10px,
                rgb(44 62 80 / 4%) 10px,
                rgb(44 62 80 / 4%) 11px
              );
            "
          />
          <span class="font-outfit text-5xl">💊</span>
        </div>
      </div>

      <!-- Identity ribbon: pure "For whom" caption — no controls. Edit
           moved to the footer per site convention; primary action is
           the hero "Give a dose" button below the title block. -->
      <div
        class="dark:bg-surface-raised/60 -mx-6 flex items-center gap-3 bg-[var(--tint-slate-5)] px-6 py-3"
      >
        <BeanieAvatar
          :variant="memberVariant"
          :color="memberColor"
          :photo-url="memberAvatarUrl"
          size="sm"
          :aria-label="memberName"
        />
        <div class="min-w-0 flex-1">
          <p
            class="font-outfit text-[0.625rem] font-semibold tracking-[0.14em] text-[var(--color-text-muted)] uppercase"
          >
            {{ t('medications.forLabel') }}
          </p>
          <p class="font-outfit dark:text-ink truncate text-sm font-semibold text-[#2C3E50]">
            {{ memberName
            }}<span v-if="roleLabel" class="dark:text-ink-soft text-[#2C3E50]/50">
              · {{ roleLabel }}</span
            >
          </p>
        </div>
      </div>

      <!-- Title block -->
      <div class="space-y-1.5">
        <h2 class="font-outfit dark:text-ink text-2xl leading-tight font-bold text-[#2C3E50]">
          {{ medication.name }}
        </h2>
        <p class="font-outfit dark:text-ink-soft text-sm text-[#2C3E50]/70">
          <span class="dark:text-accent-lift font-semibold text-[#F15D22]">{{
            medication.dose
          }}</span>
          <span class="dark:text-ink-soft mx-1.5 text-[#2C3E50]/30" aria-hidden="true">·</span>
          <span>{{ medication.frequency }}</span>
        </p>
        <p
          v-if="scheduleMeta"
          class="font-outfit dark:text-ink-soft text-xs font-semibold tracking-[0.08em] text-[#2C3E50]/50 uppercase"
        >
          {{ scheduleMeta }}
        </p>
        <p
          v-if="medication.notes"
          class="font-inter dark:text-ink-soft mt-2 text-sm text-[#2C3E50]/75 italic"
        >
          "{{ medication.notes }}"
        </p>
        <!-- Last-dose caption — contextual summary directly above the
             hero CTA so the user sees how recent the last dose was
             before tapping "Give a dose". -->
        <p class="font-inter dark:text-ink-soft pt-1 text-xs text-[#2C3E50]/55">
          <template v-if="lastDose">
            {{ t('medicationLog.lastDosePrefix') }} {{ formatLogEntryTime(lastDose) }}
            <span v-if="dosesTodayCount >= 1">
              · {{ dosesTodayCount }} {{ t('medicationLog.dosesTodaySuffix') }}
            </span>
          </template>
          <template v-else>
            {{ t('medicationLog.lastDoseNever') }}
          </template>
        </p>
      </div>

      <!-- Hero CTA — primary action of this surface, elevated from the
           footer to a generous in-body button so it owns the visual
           moment between context (title + last-dose) and history (log
           list). One-shot sheen on open as a soft attention nudge,
           gated on prefers-reduced-motion. -->
      <button
        type="button"
        class="give-dose-hero group font-outfit relative w-full overflow-hidden rounded-2xl px-5 py-4 text-base font-bold text-white shadow-md transition-all hover:shadow-lg focus-visible:ring-2 focus-visible:ring-[#F15D22] focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.98]"
        @click="handleGiveDose"
      >
        <span class="relative z-10 flex items-center justify-center gap-2.5">
          <span class="text-xl leading-none" aria-hidden="true">💊</span>
          <span>{{ t('medicationLog.giveDose') }}</span>
          <span
            class="ml-0.5 transition-transform duration-200 group-hover:translate-x-0.5 group-active:translate-x-1"
            aria-hidden="true"
            >→</span
          >
        </span>
      </button>

      <!-- Recent doses -->
      <div>
        <h3
          class="font-outfit dark:text-ink-soft mb-2 text-xs font-semibold tracking-[0.14em] text-[#2C3E50]/55 uppercase"
        >
          {{ t('medicationLog.recentHeader') }}
        </h3>
        <div
          v-if="logCount === 0"
          class="dark:bg-surface-raised/60 rounded-2xl bg-[var(--tint-slate-5)] px-3 py-4 text-center"
        >
          <p class="font-inter dark:text-ink-soft text-sm text-[#2C3E50]/60 italic">
            {{ t('medicationLog.empty') }}
          </p>
        </div>
        <div v-else ref="logListEl" class="space-y-4">
          <div v-for="group in visibleGroups" :key="group.date" class="space-y-2">
            <MedicationDayHeader :label="group.label" :count="group.count" :status="group.status" />
            <div class="space-y-2">
              <MedicationLogRow
                v-for="entry in group.items"
                :key="entry.id"
                :entry="entry"
                @delete="handleDeleteLog"
              />
            </div>
          </div>
          <ShowMoreToggle
            :can-show-more="canShowMore"
            :can-show-less="canShowLess"
            :more-label="t('medicationLog.viewAll')"
            :less-label="t('medicationLog.showLess')"
            tone="on-light"
            @show-more="showMore"
            @show-less="showLess"
          />
        </div>
      </div>
    </template>

    <!-- Footer-start: Edit button. Matches the site convention used by
         ActivityViewEditModal and TodoViewEditModal — the modal's
         native save slot is "Close", footer-start holds the secondary
         action (here, Edit). -->
    <template #footer-start>
      <ModalSecondaryButton @click="handleEdit"> ✏️ {{ t('action.edit') }} </ModalSecondaryButton>
    </template>
  </BeanieFormModal>

  <!-- Photo lightbox — separate z-layer; modal (z-50) sits above drawer (z-40) -->
  <PhotoViewer
    v-if="medication?.photoIds?.length"
    :open="photoLightboxOpen"
    :photo-ids="medication.photoIds"
    :initial-index="photoLightboxIndex"
    read-only
    @close="photoLightboxOpen = false"
  />
</template>

<style scoped>
/* Hero "Give a dose" CTA — Heritage Orange → Terracotta gradient with a
 * one-time sheen sweep on open as a soft attention nudge. Scoped to
 * this modal; the gradient + sheen are specific to the dose-log primary
 * action and shouldn't bleed into other CTAs. */
.give-dose-hero {
  background: linear-gradient(135deg, #f15d22 0%, #e67e22 100%);
}

.give-dose-hero::before {
  animation: give-dose-sheen 1.4s ease-out 0.3s 1 forwards;
  background: linear-gradient(115deg, transparent 30%, rgb(255 255 255 / 22%) 50%, transparent 70%);
  content: '';
  inset: 0;
  position: absolute;
  transform: translateX(-100%);
}

@keyframes give-dose-sheen {
  to {
    transform: translateX(100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .give-dose-hero::before {
    animation: none;
  }
}
</style>
