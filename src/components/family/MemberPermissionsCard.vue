<script lang="ts">
import { isAdultMember, type PermissionKey } from '@/composables/useMemberInfo';
import type { FamilyMember } from '@/types/models';

export type PermissionValues = Record<PermissionKey, boolean>;

/**
 * The switch values a member's stored flags show as. Both hosts (the edit-member form and the
 * bean page) read through this, so the two can never disagree about the same person.
 *
 * - The owner's flags read ON: they cannot be taken away, and the rows render disabled-on.
 * - Who Owns What is read only for a child. A grown-up's stored value (a leftover from an
 *   earlier spell as a child) reads OFF, so turning them back into a child starts hidden and a
 *   stale `true` can never return unseen.
 */
export function permissionValuesOf(member: FamilyMember): PermissionValues {
  const owner = member.role === 'owner';
  const child = !member.isPet && !isAdultMember(member);
  return {
    canViewWhoOwnsWhat: child && member.canViewWhoOwnsWhat === true,
    canViewFinances: owner || (member.canViewFinances ?? true),
    canEditActivities: owner || (member.canEditActivities ?? true),
    canManagePod: owner || (member.canManagePod ?? false),
  };
}
</script>

<script setup lang="ts">
/**
 * "What {name} can see and do": the member permissions card (approved mockup, 2026-12-10).
 *
 * One component, two hosts: `variant="form"` inside FamilyMemberModal (always open, replacing
 * the old collapsed "Permissions" link) and `variant="panel"` on the bean's own page, where
 * BeanPermissionsPanel saves each tap straight away. The card holds no state of its own; it
 * emits the whole next value and the host decides what to write.
 *
 * Two rules live HERE so neither host can get them wrong:
 * - Manage implies everything. Turning "Manage family members" on turns on every row the card
 *   SHOWS, and while it is on the other rows render disabled-on, because that is what the
 *   person can effectively do whatever the stored flags say.
 * - "See who owns what" is a child-only row. Grown-ups always have it and pets never do, so it
 *   is never rendered (or turned on by the manage rule) for them, and is never stored for them.
 */
import { computed, useId } from 'vue';
import ToggleRow from '@/components/ui/ToggleRow.vue';
import { useTranslation } from '@/composables/useTranslation';
import { PERMISSION_KEYS } from '@/composables/useMemberInfo';
import { fillTemplate } from '@/utils/fillTemplate';
import type { UIStringKey } from '@/services/translation/uiStrings';

const props = withDefaults(
  defineProps<{
    name: string;
    /** A child bean: only then is the "see who owns what" row shown. */
    isChild: boolean;
    /** The owner's permissions cannot be changed: every row renders disabled-on. */
    isOwnerMember?: boolean;
    modelValue: PermissionValues;
    variant: 'form' | 'panel';
    /** A save is in flight (panel host): every row is disabled until it lands. */
    busy?: boolean;
  }>(),
  { isOwnerMember: false, busy: false }
);

const emit = defineEmits<{ 'update:modelValue': [value: PermissionValues] }>();

const { t } = useTranslation();
const titleId = useId();

interface RowConfig {
  emoji: string;
  titleKey: UIStringKey;
  descKey: UIStringKey;
  childOnly?: boolean;
}

// Keyed by PermissionKey so a fifth permission cannot be added without a row; the display
// order is PERMISSION_KEYS'.
const ROW_CONFIG: Record<PermissionKey, RowConfig> = {
  canViewWhoOwnsWhat: {
    emoji: '🙋',
    titleKey: 'memberPermissions.whoOwnsWhat.title',
    descKey: 'memberPermissions.whoOwnsWhat.desc',
    childOnly: true,
  },
  canViewFinances: {
    emoji: '🐷',
    titleKey: 'memberPermissions.finances.title',
    descKey: 'memberPermissions.finances.desc',
  },
  canEditActivities: {
    emoji: '📅',
    titleKey: 'memberPermissions.activities.title',
    descKey: 'memberPermissions.activities.desc',
  },
  canManagePod: {
    emoji: '👨‍👩‍👧',
    titleKey: 'memberPermissions.managePod.title',
    descKey: 'memberPermissions.managePod.desc',
  },
};

const rows = computed(() =>
  PERMISSION_KEYS.filter((key) => props.isChild || !ROW_CONFIG[key].childOnly).map((key) => ({
    key,
    ...ROW_CONFIG[key],
  }))
);

const title = computed(() => {
  const name = props.name.trim();
  return name
    ? fillTemplate(t('memberPermissions.title'), { name })
    : t('memberPermissions.titleUnnamed');
});

const impliedByManage = (key: PermissionKey) =>
  key !== 'canManagePod' && props.modelValue.canManagePod;

/** What a switch shows: what the person can effectively do, not only the stored flag. */
function shown(key: PermissionKey): boolean {
  return props.isOwnerMember || impliedByManage(key) || props.modelValue[key];
}

function locked(key: PermissionKey): boolean {
  return props.busy || props.isOwnerMember || impliedByManage(key);
}

function onToggle(key: PermissionKey, value: boolean): void {
  const next: PermissionValues = { ...props.modelValue, [key]: value };
  if (key === 'canManagePod' && value) {
    // Who Owns What is deliberately not written here. A manager already has it through
    // `canManagePod` (the row shows on, locked), so storing it would outlive a mistaken tap:
    // manage on then off would leave a child with the deck a grown-up never chose to show.
    for (const row of rows.value) {
      if (row.key !== 'canViewWhoOwnsWhat') next[row.key] = true;
    }
  }
  emit('update:modelValue', next);
}
</script>

<template>
  <section
    :aria-labelledby="titleId"
    :aria-busy="busy || undefined"
    :class="
      variant === 'panel'
        ? 'dark:bg-surface-raised rounded-[var(--sq)] bg-white p-6 shadow-[var(--card-shadow)]'
        : 'dark:bg-surface-overlay rounded-[20px] bg-[var(--tint-slate-5)] p-4'
    "
    data-testid="member-permissions-card"
  >
    <div class="mb-3 flex items-start gap-3">
      <!-- A class, not an inline style, so the dark utility can win over the light tint. -->
      <div
        class="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-[14px] bg-[var(--tint-orange-8)] text-xl"
        :class="variant === 'panel' ? 'dark:bg-surface-overlay' : 'dark:bg-surface-hover'"
        aria-hidden="true"
      >
        🔑
      </div>
      <div class="min-w-0">
        <component
          :is="variant === 'panel' ? 'h2' : 'h3'"
          :id="titleId"
          class="font-outfit text-secondary-500 dark:text-ink font-bold"
          :class="variant === 'panel' ? 'text-lg' : 'text-base'"
        >
          {{ title }}
        </component>
        <p class="font-inter dark:text-ink-soft mt-0.5 text-sm text-[var(--color-text-muted)]">
          {{
            variant === 'panel'
              ? t('memberPermissions.subtitle.panel')
              : t('memberPermissions.subtitle.form')
          }}
        </p>
      </div>
    </div>

    <ul>
      <li
        v-for="row in rows"
        :key="row.key"
        class="dark:border-line border-t border-[var(--tint-slate-10)] py-3"
      >
        <div class="flex items-center gap-3">
          <span class="w-7 flex-none text-center text-xl" aria-hidden="true">{{ row.emoji }}</span>
          <ToggleRow
            class="min-w-0 flex-1"
            :model-value="shown(row.key)"
            :title="t(row.titleKey)"
            :hint="t(row.descKey)"
            :disabled="locked(row.key)"
            :testid="`member-permission-${row.key}`"
            @update:model-value="onToggle(row.key, $event)"
          />
        </div>
        <!-- Under the row rather than in ToggleRow's slot: inside the text column it would
             re-centre the switch and move it out from under the finger that just tapped it. -->
        <p
          v-if="row.key === 'canViewWhoOwnsWhat' && shown(row.key)"
          class="text-secondary-500 dark:bg-surface-hover dark:text-ink mt-3 ml-10 rounded-xl bg-[var(--tint-orange-8)] px-3 py-2.5 text-xs"
          data-testid="member-permissions-heads-up"
        >
          <span class="text-primary-500 dark:text-accent-lift font-semibold">{{
            t('memberPermissions.headsUp.lead')
          }}</span>
          {{ t('memberPermissions.headsUp.body') }}
        </p>
      </li>
    </ul>
  </section>
</template>
