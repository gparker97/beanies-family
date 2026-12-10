<script setup lang="ts">
/**
 * Bean Detail → "What {name} can see and do" (approved mockup B, 2026-12-10).
 *
 * The same MemberPermissionsCard the edit-member form uses, placed where a parent lands when
 * they tap a bean, so permissions can be found without knowing to open the edit form. Each
 * tap saves straight away.
 *
 * STATELESS on purpose: the switches are computed from the store's member, never copied. A tap
 * sends ONE `updateMember` with only the keys that changed. A failed save needs no revert,
 * because the store never changed, and no toast or report here either: `updateMember` runs
 * through `wrapAsync`, which already toasts and reports with the stack, and returns null.
 * Reading `familyStore.error` after the await would be racy (it is shared and reset by every
 * family action), so the null result is the only signal used.
 *
 * Shown only to someone who can manage the pod, and never for a pet (no permissions) or the
 * owner (theirs cannot change).
 */
import { computed, ref } from 'vue';
import MemberPermissionsCard, {
  permissionValuesOf,
  type PermissionValues,
} from '@/components/family/MemberPermissionsCard.vue';
import { useFamilyStore } from '@/stores/familyStore';
import { usePermissions } from '@/composables/usePermissions';
import { useTranslation } from '@/composables/useTranslation';
import { isAdultMember, PERMISSION_KEYS } from '@/composables/useMemberInfo';
import { showToast } from '@/composables/useToast';
import type { FamilyMember, UpdateFamilyMemberInput } from '@/types/models';

const props = defineProps<{
  /** The live store member (BeanDetailPage passes it from `familyStore.members`). */
  member: FamilyMember;
}>();

const { t } = useTranslation();
const familyStore = useFamilyStore();
const { canManagePod } = usePermissions();

const visible = computed(
  () => canManagePod.value && !props.member.isPet && props.member.role !== 'owner'
);

// Pets and the owner never reach here, so "not a grown-up" is a child.
const isChild = computed(() => !isAdultMember(props.member));

const values = computed(() => permissionValuesOf(props.member));

const busy = ref(false);

async function onChange(next: PermissionValues): Promise<void> {
  const patch: UpdateFamilyMemberInput = {};
  for (const key of PERMISSION_KEYS) {
    if (next[key] !== values.value[key]) patch[key] = next[key];
  }
  if (Object.keys(patch).length === 0) return;

  busy.value = true;
  // No catch: `updateMember` never throws (see the header). The `finally` only guarantees
  // the switches unlock if that contract is ever broken.
  try {
    const saved = await familyStore.updateMember(props.member.id, patch);
    if (saved) showToast('success', t('memberPermissions.saved'));
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <MemberPermissionsCard
    v-if="visible"
    variant="panel"
    :name="member.name"
    :is-child="isChild"
    :model-value="values"
    :busy="busy"
    @update:model-value="onChange"
  />
</template>
