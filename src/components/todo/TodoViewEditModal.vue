<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue';
import { useTranslation } from '@/composables/useTranslation';
import { confirm as showConfirm } from '@/composables/useConfirm';
import { useSounds } from '@/composables/useSounds';
import { useInlineEdit } from '@/composables/useInlineEdit';
import { useTodoStore } from '@/stores/todoStore';
import { useFamilyStore } from '@/stores/familyStore';
import { useActivityStore } from '@/stores/activityStore';
import BeanieFormModal from '@/components/ui/BeanieFormModal.vue';
import InlineEditField from '@/components/ui/InlineEditField.vue';
import FrequencyChips from '@/components/ui/FrequencyChips.vue';
import FamilyChipPicker from '@/components/ui/FamilyChipPicker.vue';
import MemberChip from '@/components/ui/MemberChip.vue';
import FormFieldGroup from '@/components/ui/FormFieldGroup.vue';
import CreatedMeta from '@/components/common/CreatedMeta.vue';
import BeanieDatePicker from '@/components/ui/BeanieDatePicker.vue';
import BeanieTimePicker from '@/components/ui/BeanieTimePicker.vue';
import LinkList from '@/components/ui/LinkList.vue';
import LinkedActivityChip from '@/components/todo/LinkedActivityChip.vue';
import LinkedCardChip from '@/components/todo/LinkedCardChip.vue';
import TodoCompleteCheckbox from '@/components/todo/TodoCompleteCheckbox.vue';
import TodoRepeatField from '@/components/todo/TodoRepeatField.vue';
import ShowRuleField from '@/components/ui/ShowRuleField.vue';
import NotifyParentsToggle from '@/components/ui/NotifyParentsToggle.vue';
import { useTodoCardLink } from '@/composables/useTodoCardLink';
import { useMemberInfo } from '@/composables/useMemberInfo';
import { canSetNotifyParents, isChildOnly } from '@/utils/audience';
import { isCardTodo, isRepeating, todoCapabilities } from '@/utils/todoRecurrence';
import { fillTemplate } from '@/utils/fillTemplate';
import { todoLink } from '@/utils/activityLinks';
import { extractUrls } from '@/utils/url';
import { formatDateWithDay } from '@/utils/date';
import { normalizeAssignees, toAssigneePayload } from '@/utils/assignees';
import { isTodoOverdue, isTodoDueToday } from '@/utils/todo';
import {
  defaultShowRule,
  showFieldApplies,
  todoShowRule,
  type TodoShowRule,
} from '@/utils/todoPlate';
import { useToday } from '@/composables/useToday';
import { isFreshHint as isFreshHintTodo } from '@/utils/helpfulHints';
import type { RecurrenceRule, TodoItem } from '@/types/models';

type EditableField = 'title' | 'dueDate' | 'dueTime' | 'assignee' | 'description' | 'repeat';

const props = defineProps<{
  todo: TodoItem | null;
  /** Opened over another drawer (e.g. an activity's, #114): sits on the overlay layer. */
  stacked?: boolean;
  /** Opened from inside the linked activity itself: hide the row pointing back at it. */
  hideActivityLink?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  deleted: [id: string];
}>();

const { t } = useTranslation();
const { playWhoosh, playPop } = useSounds();
const todoStore = useTodoStore();
const { getMemberById } = useMemberInfo();
const familyStore = useFamilyStore();

// Live-lookup from store so display stays reactive after inline edits
const todo = computed(() =>
  props.todo ? (todoStore.todos.find((t) => t.id === props.todo!.id) ?? props.todo) : null
);

// Per-field draft values
const draftTitle = ref('');
const draftDueDate = ref('');
const draftDueTime = ref('');
const draftAssigneeIds = ref<string[]>([]);
const draftDescription = ref('');
const draftRule = ref<RecurrenceRule | null>(null);

// Template refs for auto-focus
const titleInputRef = ref<HTMLInputElement | null>(null);
const descriptionRef = ref<HTMLTextAreaElement | null>(null);

const { editingField, startEdit, saveField, cancelEdit, saveAndClose } =
  useInlineEdit<EditableField>({
    populateDraft(field) {
      if (!todo.value) return;
      switch (field) {
        case 'title':
          draftTitle.value = todo.value.title;
          break;
        case 'dueDate':
          draftDueDate.value = todo.value.dueDate?.split('T')[0] ?? '';
          break;
        case 'dueTime':
          draftDueTime.value = todo.value.dueTime ?? '';
          break;
        case 'assignee':
          draftAssigneeIds.value = [...normalizeAssignees(todo.value)];
          break;
        case 'description':
          draftDescription.value = todo.value.description ?? '';
          break;
        case 'repeat':
          // null on a to-do that does not repeat yet: the picker then emits its default.
          draftRule.value = todo.value.repeat?.rule ?? null;
          break;
      }
      nextTick(() => {
        if (field === 'title') titleInputRef.value?.focus();
        if (field === 'description') descriptionRef.value?.focus();
      });
    },
    async saveDraft(field) {
      if (!todo.value) return;
      // A repeat is saved through the store, which starts the series on the date the picker
      // showed and no-ops an unchanged rule (#123).
      if (field === 'repeat') {
        if (draftRule.value) await todoStore.setRepeat(todo.value.id, draftRule.value);
        return;
      }
      const update: Record<string, string | boolean | null> = {};
      let changed = false;

      switch (field) {
        case 'title': {
          const trimmed = draftTitle.value.trim();
          if (!trimmed) return;
          if (trimmed !== todo.value.title) {
            update.title = trimmed;
            changed = true;
          }
          break;
        }
        case 'dueDate': {
          const newDate = draftDueDate.value || null;
          const currentDate = todo.value.dueDate?.split('T')[0] ?? null;
          if (newDate !== currentDate) {
            update.dueDate = newDate;
            changed = true;
            if (!newDate) update.dueTime = null;
          }
          break;
        }
        case 'dueTime': {
          const newTime = draftDueTime.value || null;
          const currentTime = todo.value.dueTime ?? null;
          if (newTime !== currentTime) {
            update.dueTime = newTime;
            changed = true;
          }
          break;
        }
        case 'assignee': {
          const current = normalizeAssignees(todo.value);
          const draft = draftAssigneeIds.value;
          if (JSON.stringify(draft) !== JSON.stringify(current)) {
            const payload = toAssigneePayload(draft);
            update.assigneeIds = payload.assigneeIds as any;
            update.assigneeId = (payload.assigneeId ?? null) as any;
            changed = true;
          }
          break;
        }
        case 'description': {
          const trimmed = draftDescription.value.trim() || null;
          const currentDesc = todo.value.description ?? null;
          if (trimmed !== currentDesc) {
            update.description = trimmed;
            changed = true;
          }
          break;
        }
      }

      if (changed) {
        // A refused write (read-only, or a store failure that has already toasted) re-opens the
        // field with what was typed, rather than silently dropping it (#95 R5.31), unless the
        // person has already moved on to another field.
        const saved = await todoStore.updateTodo(todo.value.id, update);
        if (!saved && editingField.value === null) editingField.value = field;
      }
    },
  });

// Reset editing state when todo changes
watch(
  () => props.todo,
  () => {
    editingField.value = null;
  }
);

// #123: what this to-do allows (card-made, repeating) comes from the ONE capability table.
const caps = computed(() => (todo.value ? todoCapabilities(todo.value) : null));
const repeating = computed(() => !!todo.value && isRepeating(todo.value));
// Offered on an open, dated-or-datable to-do; always shown once it repeats or is being set.
const repeatFieldShown = computed(() => {
  const item = todo.value;
  if (!item) return false;
  if (repeating.value || editingField.value === 'repeat') return true;
  return !!caps.value?.editRepeat && !item.completed && !item.someday;
});

// "Show from": editable when the capability table allows it and there is a due date. Otherwise
// the rule is read-only text, and only when it is not the kind's default (so nothing for most).
const showRule = computed(() => (todo.value ? todoShowRule(todo.value) : null));
const showFieldEditable = computed(() => !!caps.value?.editShowRule && !!todo.value?.dueDate);
const showFieldReadonly = computed(() => {
  const item = todo.value;
  if (!item?.dueDate || showFieldEditable.value || item.someday || item.completed) return false;
  return showRule.value?.kind !== defaultShowRule(repeating.value).kind;
});
const { today: todayYmd } = useToday();
/** The row exists only when the field has something to render (`showFieldApplies`). */
const showFieldShown = computed(
  () =>
    !!todo.value?.dueDate &&
    showFieldApplies(repeating.value, todo.value.dueDate, todayYmd.value) &&
    (showFieldEditable.value || showFieldReadonly.value)
);
function handleShowChange(rule: TodoShowRule) {
  if (todo.value) void todoStore.setShowRule(todo.value.id, rule);
}

const { resolveCardLink } = useTodoCardLink();
const cardLink = computed(() => (todo.value ? resolveCardLink(todo.value) : null));
const madeByLabel = computed(() =>
  cardLink.value
    ? fillTemplate(t('todo.linkedCard.madeBy'), { card: cardLink.value.name })
    : undefined
);
const deleteOnCardCaption = computed(() =>
  cardLink.value && !caps.value?.delete
    ? fillTemplate(t('todo.repeat.deleteOnCard'), { card: cardLink.value.name })
    : ''
);

// Computed display values
const viewAssigneeIds = computed(() => (todo.value ? normalizeAssignees(todo.value) : []));

/** Child-only assignees: "Keep Parents Posted" (and its read-only hint on a card to-do) applies. */
const childOnly = computed(() => isChildOnly(viewAssigneeIds.value, getMemberById));

const viewCompletedBy = computed(() => {
  if (!todo.value?.completedBy) return null;
  return familyStore.members.find((m) => m.id === todo.value!.completedBy);
});

const viewIsOverdue = computed(() => (todo.value ? isTodoOverdue(todo.value) : false));
const viewIsDueToday = computed(() => (todo.value ? isTodoDueToday(todo.value) : false));

const viewFormattedDate = computed(() => {
  if (!todo.value?.dueDate) return null;
  const dateStr = todo.value.dueDate.split('T')[0] ?? todo.value.dueDate;
  return formatDateWithDay(dateStr);
});

// The field hides with the chip: `activityId` is a soft reference that may point at a
// deleted activity or a cancelled session. Same resolver as the chip, so the label and
// its body can never disagree (#114).
const activityStore = useActivityStore();
const linkedActivityShown = computed(() => {
  const link = todo.value ? todoLink(todo.value) : null;
  return !props.hideActivityLink && !!link && !!activityStore.resolveActivityLink(link);
});

// Detected links from title + description (rendered, with safe hrefs, by LinkList)
const detectedLinks = computed(() => {
  if (!todo.value) return [];
  return extractUrls([todo.value.title, todo.value.description ?? ''].join(' '));
});

// Keyboard handlers
function handleTitleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveField('title');
  } else if (e.key === 'Escape') {
    cancelEdit();
  }
}

function handleDescriptionKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    saveField('description');
  } else if (e.key === 'Escape') {
    cancelEdit();
  }
}

// Auto-save handlers for picker components
function handleDateChange(value: string) {
  draftDueDate.value = value;
  saveField('dueDate');
}

// The calendar closed without a pick (Escape, a tap outside): back to the read view.
function endDateEdit() {
  if (editingField.value === 'dueDate') cancelEdit();
}

function handleTimeChange(value: string) {
  draftDueTime.value = value;
  saveField('dueTime');
}

function handleAssigneeChange(value: string | string[]) {
  draftAssigneeIds.value = Array.isArray(value) ? value : value ? [value] : [];
}

// "Track as" — to-do vs. someday/maybe. Going someday clears the due date/time
// (handled in `todoStore.setSomeday`); the live `todo` re-renders. Errors
// surface via `updateTodo`'s toast path; this never rejects.
const kindOptions = computed(() => [
  { value: 'todo', label: t('todo.kind.todo'), icon: '📋' },
  { value: 'someday', label: t('todo.someday'), icon: '💭' },
]);
function handleKindChange(value: string) {
  if (todo.value) void todoStore.setSomeday(todo.value.id, value === 'someday');
}

// Skip This Time (the title row's pill) / Turn off repeat (#123). The store refuses, toasts and logs anything the
// capability table does not allow; these never reject.
async function handleSkip() {
  if (!todo.value) return;
  await todoStore.skipOccurrence(todo.value.id, familyStore.currentMember?.id ?? '');
}

async function handleTurnOffRepeat() {
  if (!todo.value) return;
  cancelEdit();
  await todoStore.setRepeat(todo.value.id, null);
}

// The title checkbox: completes a to-do, or rolls a repeating one to its next date (the store
// celebrates either, with undo); on a done to-do it reopens it.
async function handleToggleComplete() {
  if (!todo.value) return;
  const wasOpen = !todo.value.completed;
  // No sound and no close on a refused toggle (#95 R5.31): the store or the read-only gate has
  // already said why.
  if (!(await todoStore.toggleComplete(todo.value.id, familyStore.currentMember?.id ?? ''))) return;
  playPop();
  // If completing (not reopening), close modal after a short delay
  // to let the celebration animation start
  if (wasOpen) {
    setTimeout(() => emit('close'), 300);
  }
}

// #40: an open, un-kept Helpful Hint gets Keep + Dismiss here too, as on the to-do page.
const isFreshHint = computed(() => !!todo.value && isFreshHintTodo(todo.value));

async function handleKeepHint() {
  if (!todo.value) return;
  await todoStore.acknowledgeHint(todo.value.id);
}

/** One tap, no confirm (a hint is a suggestion, not the family's own data). */
async function handleDismissHint() {
  if (!todo.value) return;
  const id = todo.value.id;
  emit('close');
  if (await todoStore.discardTodo(id)) {
    playWhoosh();
    emit('deleted', id);
  }
}

// Close/Done/Delete handlers
function handleClose() {
  saveAndClose();
  emit('close');
}

function handleDone() {
  saveAndClose();
  emit('close');
}

async function handleDelete() {
  if (!todo.value) return;
  const id = todo.value.id;
  emit('close');
  if (
    await showConfirm({
      title: 'confirm.deleteTodoTitle',
      message: 'todo.deleteConfirm',
      variant: 'danger',
    })
  ) {
    // `discardTodo`: a hint deleted here (kept or not) must not be regenerated.
    if (await todoStore.discardTodo(id)) {
      playWhoosh();
      emit('deleted', id);
    }
  }
}
</script>

<template>
  <BeanieFormModal
    v-if="todo"
    variant="drawer"
    :open="true"
    :layer="stacked ? 'overlay' : 'base'"
    :title="t('todo.viewTask')"
    icon="✅"
    icon-bg="var(--tint-purple-12)"
    size="narrow"
    works-when-read-only
    :save-label="t('action.close')"
    save-gradient="purple"
    :show-delete="!!caps?.delete"
    @close="handleClose"
    @save="handleDone"
    @delete="handleDelete"
  >
    <div class="space-y-3">
      <!-- Task title, inline editable, with the list row's completion checkbox beside it and,
           on an open repeating to-do, Skip This Time beside the title (#123). The title keeps
           at least 12rem, so on a phone the pill drops to its own line, right-aligned. -->
      <div class="flex flex-wrap items-start gap-x-3 gap-y-1">
        <TodoCompleteCheckbox :todo="todo" class="mt-1" @toggle="handleToggleComplete" />
        <InlineEditField
          class="min-w-0 flex-1 basis-48"
          :editing="editingField === 'title'"
          :disabled="!caps?.editTitle"
          tint-color="purple"
          @start-edit="startEdit('title')"
        >
          <template #view>
            <span
              class="font-outfit dark:text-ink text-xl font-bold text-[var(--color-text)]"
              :class="[
                todo.completed ? 'line-through opacity-50' : '',
                'border-b border-dotted border-transparent group-hover/field:border-[var(--color-text-muted)]',
              ]"
            >
              {{ todo.title }}
            </span>
          </template>
          <template #edit>
            <div class="flex items-center gap-2">
              <input
                ref="titleInputRef"
                v-model="draftTitle"
                type="text"
                class="font-outfit dark:text-ink w-full rounded-md border-none bg-transparent px-1 text-xl font-bold text-[var(--color-text)] ring-2 ring-purple-500/30 outline-none"
                @keydown="handleTitleKeydown"
              />
              <button
                class="dark:text-purple-lift flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-purple-600 transition-colors hover:bg-purple-100 dark:hover:bg-purple-900/30"
                @click.stop="saveField('title')"
              >
                <svg
                  class="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.5"
                  viewBox="0 0 24 24"
                >
                  <path d="M5 13l4 4L19 7" />
                </svg>
              </button>
            </div>
          </template>
        </InlineEditField>
        <button
          v-if="caps?.skip"
          type="button"
          class="font-outfit dark:border-line dark:text-ink-soft dark:hover:bg-surface-hover dark:hover:text-ink mt-0.5 ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--tint-slate-10)] px-3 py-1 text-xs font-semibold whitespace-nowrap text-[var(--color-text-muted)] transition-colors hover:bg-[var(--tint-purple-8)] hover:text-[var(--color-text)]"
          :aria-label="t('todo.repeat.skipAria')"
          data-testid="todo-repeat-skip"
          @click="handleSkip"
        >
          <span aria-hidden="true">⏭</span> {{ t('todo.repeat.skip') }}
        </button>
      </div>

      <!-- #40: Keep or Dismiss a fresh Helpful Hint without leaving the drawer -->
      <div
        v-if="isFreshHint"
        class="flex items-center gap-2 rounded-2xl border border-[var(--tint-orange-15)] bg-[var(--tint-orange-8)] p-3"
        data-testid="todo-drawer-hint-actions"
      >
        <span class="dark:text-ink-soft flex-1 text-xs leading-snug text-[var(--color-text)]">
          {{ t('todo.hint.drawerPrompt') }}
        </span>
        <button
          type="button"
          class="font-outfit dark:bg-surface-overlay dark:text-ink dark:hover:bg-surface-hover inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] transition-colors hover:bg-[var(--tint-orange-15)]"
          data-testid="todo-drawer-hint-keep"
          @click="handleKeepHint"
        >
          <!-- eslint-disable-next-line vue/no-bare-strings-in-template -->
          <span aria-hidden="true">📌</span> {{ t('todo.hint.keep') }}
        </button>
        <button
          type="button"
          class="font-outfit dark:bg-surface-overlay dark:text-ink dark:hover:bg-surface-hover inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[var(--color-text)] transition-colors hover:bg-[var(--tint-orange-15)]"
          data-testid="todo-drawer-hint-dismiss"
          @click="handleDismissHint"
        >
          <!-- eslint-disable-next-line vue/no-bare-strings-in-template -->
          <span aria-hidden="true">✕</span> {{ t('todo.hint.dismiss') }}
        </button>
      </div>

      <!-- Track as: To-do vs. Someday · Maybe (hidden once completed) -->
      <FormFieldGroup v-if="!todo.completed && caps?.someday" :label="t('todo.kind')">
        <FrequencyChips
          :model-value="todo.someday ? 'someday' : 'todo'"
          :options="kindOptions"
          @update:model-value="handleKindChange"
        />
      </FormFieldGroup>

      <!-- Status badge -->
      <FormFieldGroup :label="t('todo.status')">
        <span
          v-if="todo.completed"
          class="font-outfit inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-green-700"
          style="background: var(--tint-success-10)"
        >
          ✓ {{ t('todo.status.completed') }}
        </span>
        <span
          v-else-if="todo.someday"
          class="font-outfit inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300"
          style="background: var(--tint-silk-20)"
        >
          <!-- eslint-disable-next-line vue/no-bare-strings-in-template -->
          <span aria-hidden="true">💭</span> {{ t('todo.someday') }}
        </span>
        <span
          v-else
          class="font-outfit dark:text-purple-lift inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-purple-700"
          style="background: var(--tint-purple-15)"
        >
          {{ t('todo.status.open') }}
        </span>
      </FormFieldGroup>

      <!-- Due date — inline editable (hidden for someday · maybe items) -->
      <FormFieldGroup v-if="!todo.someday" :label="t('todo.dueDate')">
        <InlineEditField
          :editing="editingField === 'dueDate'"
          :disabled="!caps?.editDueDate"
          tint-color="purple"
          @start-edit="startEdit('dueDate')"
        >
          <template #view>
            <span
              v-if="viewFormattedDate && viewIsOverdue"
              class="font-outfit inline-flex items-center gap-1.5 rounded-full bg-[var(--color-primary-500)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              {{ viewFormattedDate }}
              <template v-if="todo.dueTime"> &middot; {{ todo.dueTime }}</template>
              <span class="rounded-full bg-white/25 px-1.5 py-px text-xs font-bold uppercase">
                {{ t('todo.overdue') }}
              </span>
            </span>
            <span
              v-else-if="viewFormattedDate && viewIsDueToday"
              class="font-outfit dark:text-accent-lift inline-flex items-center gap-1.5 rounded-full bg-[var(--tint-orange-15)] px-3 py-1.5 text-xs font-semibold text-[var(--color-primary-500)]"
            >
              {{ t('date.today') }}
              <template v-if="todo.dueTime"> &middot; {{ todo.dueTime }}</template>
            </span>
            <span
              v-else-if="viewFormattedDate"
              class="font-outfit text-primary-500 text-sm font-semibold"
            >
              {{ viewFormattedDate }}
              <template v-if="todo.dueTime"> &middot; {{ todo.dueTime }}</template>
            </span>
            <span v-else class="text-sm text-[var(--color-text-muted)]">
              {{ t('todo.noDueDate') }}
            </span>
          </template>
          <template #edit>
            <!-- A pick is the whole edit: it saves at once, like the time beside it -->
            <BeanieDatePicker
              :model-value="draftDueDate"
              auto-open
              @update:model-value="handleDateChange"
              @close="endDateEdit"
            />
          </template>
        </InlineEditField>
        <!-- #123: only the repeat moves a repeating to-do's date -->
        <p
          v-if="repeating && !caps?.editDueDate"
          class="dark:text-ink-faint mt-1 px-1 text-xs text-[var(--color-text-muted)]"
          data-testid="todo-date-follows"
        >
          {{ t('todo.repeat.dateFollows') }}
        </p>
      </FormFieldGroup>

      <!-- Show from: when this to-do starts showing (the store refuses, toasts and logs) -->
      <div
        v-if="todo.dueDate && showRule && showFieldShown"
        class="px-1"
        data-testid="todo-show-edit"
      >
        <ShowRuleField
          kind="todo"
          :model-value="showRule"
          :repeating="repeating"
          :due-date="todo.dueDate"
          :cadence="todo.repeat?.rule"
          :readonly="!showFieldEditable"
          @update:model-value="handleShowChange"
        />
      </div>

      <!-- Due time — only shown when a date exists (never for someday · maybe), inline editable -->
      <FormFieldGroup v-if="!todo.someday && todo.dueDate" :label="t('modal.startTime')">
        <InlineEditField
          :editing="editingField === 'dueTime'"
          :disabled="!caps?.editDueTime"
          tint-color="purple"
          @start-edit="startEdit('dueTime')"
        >
          <template #view>
            <span
              v-if="todo.dueTime"
              class="font-outfit text-sm font-semibold text-[var(--color-text)]"
            >
              {{ todo.dueTime }}
            </span>
            <span v-else class="text-sm text-[var(--color-text-muted)]">
              {{ t('modal.selectTime') }}
            </span>
          </template>
          <template #edit>
            <BeanieTimePicker :model-value="draftDueTime" @update:model-value="handleTimeChange" />
          </template>
        </InlineEditField>
      </FormFieldGroup>

      <!-- #123: Repeats (the block's markup lives in TodoRepeatField; this keeps the wiring) -->
      <FormFieldGroup
        v-if="repeatFieldShown"
        :label="repeating ? t('todo.repeat.field') : t('todo.repeat.label')"
      >
        <InlineEditField
          :editing="editingField === 'repeat'"
          :disabled="!caps?.editRepeat || todo.completed"
          tint-color="purple"
          align-items="start"
          @start-edit="startEdit('repeat')"
        >
          <template #view>
            <TodoRepeatField
              :todo="todo"
              :editing="false"
              :draft-rule="null"
              @open-card="handleClose"
            />
          </template>
          <template #edit>
            <TodoRepeatField
              v-model:draft-rule="draftRule"
              :todo="todo"
              :editing="true"
              @turn-off="handleTurnOffRepeat"
            />
            <div class="mt-2 flex gap-1.5">
              <button
                class="rounded-lg bg-[var(--color-primary-500)] px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-[var(--color-primary-600)]"
                data-testid="todo-repeat-save"
                @click="saveField('repeat')"
              >
                ✓
              </button>
              <button
                class="dark:bg-surface-hover dark:text-ink-soft dark:hover:bg-surface-hover rounded-lg bg-gray-200 px-3 py-1 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-300"
                @click="cancelEdit"
              >
                ✕
              </button>
            </div>
          </template>
        </InlineEditField>
      </FormFieldGroup>

      <!-- Keep Parents Posted: instant-save, repeating child-only to-dos made here (a card to-do's
           flag is managed on its card, see the read-only hint under Assign To). -->
      <div
        v-if="
          caps?.editNotifyParents &&
          childOnly &&
          !todo.completed &&
          canSetNotifyParents(familyStore.currentMember)
        "
      >
        <NotifyParentsToggle
          :model-value="todo.notifyParents === true"
          testid="todo-notify-parents"
          @update:model-value="(on) => void todoStore.setNotifyParents(todo!.id, on)"
        />
      </div>

      <!-- Assignee — inline editable -->
      <FormFieldGroup :label="t('todo.assignTo')">
        <InlineEditField
          :editing="editingField === 'assignee'"
          :disabled="!caps?.editAssignee"
          tint-color="purple"
          @start-edit="startEdit('assignee')"
        >
          <template #view>
            <div v-if="viewAssigneeIds.length" class="flex flex-wrap gap-1">
              <MemberChip v-for="mid in viewAssigneeIds" :key="mid" :member-id="mid" size="md" />
            </div>
            <span v-else class="text-sm text-[var(--color-text-muted)]">
              {{ t('todo.unassigned') }}
            </span>
          </template>
          <template #edit>
            <FamilyChipPicker
              :model-value="draftAssigneeIds"
              mode="multi"
              compact
              @update:model-value="handleAssigneeChange"
            />
            <div class="mt-1.5 flex gap-1.5">
              <button
                class="rounded-lg bg-[var(--color-primary-500)] px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-[var(--color-primary-600)]"
                @click="saveField('assignee')"
              >
                ✓
              </button>
              <button
                class="dark:bg-surface-hover dark:text-ink-soft dark:hover:bg-surface-hover rounded-lg bg-gray-200 px-3 py-1 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-300"
                @click="cancelEdit"
              >
                ✕
              </button>
            </div>
          </template>
        </InlineEditField>
        <NotifyParentsToggle
          v-if="isCardTodo(todo) && childOnly"
          readonly
          class="mt-1 px-1"
          :model-value="todo.notifyParents === true"
          testid="todo-notify-parents-hint"
        />
      </FormFieldGroup>

      <!-- Description — inline editable -->
      <FormFieldGroup :label="t('todo.description')">
        <InlineEditField
          :editing="editingField === 'description'"
          tint-color="purple"
          align-items="start"
          @start-edit="startEdit('description')"
        >
          <template #view>
            <p
              v-if="todo.description"
              class="dark:text-ink-soft text-sm leading-relaxed whitespace-pre-line text-[var(--color-text)]"
            >
              {{ todo.description }}
            </p>
            <p v-else class="text-sm text-[var(--color-text-muted)] italic">
              {{ t('todo.noDescription') }}
            </p>
          </template>
          <template #edit>
            <div class="space-y-2">
              <textarea
                ref="descriptionRef"
                v-model="draftDescription"
                rows="3"
                class="dark:bg-surface-overlay dark:text-ink w-full rounded-[14px] border-2 border-transparent bg-[var(--tint-slate-5)] px-4 py-2.5 text-base text-[var(--color-text)] ring-2 ring-purple-500/30 transition-all focus:border-purple-500 focus:shadow-[0_0_0_3px_rgba(155,89,182,0.1)] focus:outline-none"
                :placeholder="t('todo.description')"
                @keydown="handleDescriptionKeydown"
              />
              <div class="flex items-center justify-between">
                <span class="text-xs text-[var(--color-text-muted)]">
                  Ctrl+Enter {{ t('modal.toSave') }}
                </span>
                <button
                  class="dark:text-purple-lift flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-purple-600 transition-colors hover:bg-purple-100 dark:hover:bg-purple-900/30"
                  @click.stop="saveField('description')"
                >
                  <svg
                    class="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.5"
                    viewBox="0 0 24 24"
                  >
                    <path d="M5 13l4 4L19 7" />
                  </svg>
                </button>
              </div>
            </div>
          </template>
        </InlineEditField>
      </FormFieldGroup>

      <!-- Linked activity (magic beans shared result). LinkedActivityChip renders nothing
           when the activity no longer resolves, so the field hides with it. -->
      <FormFieldGroup v-if="linkedActivityShown" :label="t('todo.linkedActivity')">
        <LinkedActivityChip
          :activity-id="todo.activityId!"
          :activity-date="todo.activityDate"
          variant="row"
          @open="handleClose"
        />
      </FormFieldGroup>

      <!-- Detected links -->
      <FormFieldGroup v-if="detectedLinks.length > 0" :label="t('todo.links')">
        <LinkList :urls="detectedLinks" />
      </FormFieldGroup>

      <!-- Done by — non-editable (only once completed) -->
      <FormFieldGroup v-if="todo.completed && viewCompletedBy" :label="t('todo.doneBy')">
        <span class="dark:text-ink-soft text-sm text-[var(--color-text)]">
          {{ viewCompletedBy.name }}
        </span>
      </FormFieldGroup>

      <!-- #123: the card this to-do was made by. Last, above the created line; it renders only
           when the card still resolves, so the field hides with it. -->
      <FormFieldGroup v-if="cardLink && todo.cardId" :label="t('todo.linkedCard')">
        <LinkedCardChip
          :card-id="todo.cardId"
          :part-key="todo.cardPartKey"
          variant="row"
          @open="handleClose"
        />
      </FormFieldGroup>

      <!-- Created by + when — shared subtle footer (standard convention) -->
      <CreatedMeta :created-by="todo.createdBy" :created-at="todo.createdAt" :label="madeByLabel" />

      <!-- A card-made to-do has no Delete: it stops on the card -->
      <p
        v-if="deleteOnCardCaption"
        class="dark:text-ink-faint text-xs text-[var(--color-text-muted)]"
        data-testid="todo-delete-on-card"
      >
        {{ deleteOnCardCaption }}
      </p>
    </div>
  </BeanieFormModal>
</template>
