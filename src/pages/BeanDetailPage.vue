<script setup lang="ts">
/**
 * BeanDetailPage — single-member hub under /pod/:memberId/:tab.
 *
 * Shell only: BeanHero on top, BeanTabs strip, then the active tab's
 * content. Tab components import their own stores (page-composition
 * rule from the plan — no god-page importing five stores). The route
 * param `:tab` is the source of truth for which tab is active;
 * changing tabs pushes a new URL so back/forward + deep links work.
 *
 * `/pod/:memberId` (no tab) redirects to `:memberId/overview` at the
 * router level. Missing member id → friendly not-found + back link.
 */
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import BeanHero from '@/components/pod/BeanHero.vue';
import BeanTabs, { type BeanTabId } from '@/components/pod/BeanTabs.vue';
import BeanOverviewTab from '@/components/pod/BeanOverviewTab.vue';
import BeanFavoritesTab from '@/components/pod/BeanFavoritesTab.vue';
import BeanSayingsTab from '@/components/pod/BeanSayingsTab.vue';
import BeanNotesTab from '@/components/pod/BeanNotesTab.vue';
import BeanAllergiesTab from '@/components/pod/BeanAllergiesTab.vue';
import BeanMedicationsTab from '@/components/pod/BeanMedicationsTab.vue';
import BeanMilestonesTab from '@/components/pod/BeanMilestonesTab.vue';
import BeanAccountPanel from '@/components/pod/BeanAccountPanel.vue';
import BeanPermissionsPanel from '@/components/pod/BeanPermissionsPanel.vue';
import FamilyMemberModal from '@/components/family/FamilyMemberModal.vue';
import InviteWizardModal from '@/components/family/InviteWizardModal.vue';
import BeanieIcon from '@/components/ui/BeanieIcon.vue';
import { useFamilyStore } from '@/stores/familyStore';
import { useFavoritesStore } from '@/stores/favoritesStore';
import { useSayingsStore } from '@/stores/sayingsStore';
import { useMemberNotesStore } from '@/stores/memberNotesStore';
import { useAllergiesStore } from '@/stores/allergiesStore';
import { useMedicationsStore } from '@/stores/medicationsStore';
import { useMilestonesStore } from '@/stores/milestonesStore';
import { usePermissions } from '@/composables/usePermissions';
import { useInviteFlow } from '@/composables/useInviteFlow';
import { useSyncStore } from '@/stores/syncStore';
import { useFamilyContextStore } from '@/stores/familyContextStore';
import { useTranslation } from '@/composables/useTranslation';
import { useAppBack } from '@/composables/useAppBack';
import { removeMember } from '@/composables/useMemberRemoval';
import type { CreateFamilyMemberInput, UpdateFamilyMemberInput } from '@/types/models';

const route = useRoute();
const router = useRouter();
const { goBack } = useAppBack();
const { t } = useTranslation();

const familyStore = useFamilyStore();
const favoritesStore = useFavoritesStore();
const sayingsStore = useSayingsStore();
const memberNotesStore = useMemberNotesStore();
const allergiesStore = useAllergiesStore();
const medicationsStore = useMedicationsStore();
const milestonesStore = useMilestonesStore();
const { canManagePod } = usePermissions();
const syncStore = useSyncStore();
const familyContextStore = useFamilyContextStore();

const memberId = computed(() => (route.params.memberId as string) ?? '');
const activeTab = computed<BeanTabId>(() => (route.params.tab as BeanTabId) ?? 'overview');

const member = computed(() => familyStore.members.find((m) => m.id === memberId.value));

const showEditModal = ref(false);

// Invite-from-detail-page (the twin of Meet the Beans' per-bean share icon):
// same shared wizard + invite flow, always prefilled with THIS bean.
const inviteFlow = useInviteFlow();
const showInviteModal = ref(false);

const wizardPrefill = computed(() =>
  member.value ? { email: member.value.email || '', memberName: member.value.name } : undefined
);

function openInviteModal(): void {
  inviteFlow.reset();
  showInviteModal.value = true;
}

async function handleSave(
  data: CreateFamilyMemberInput | { id: string; data: UpdateFamilyMemberInput }
): Promise<void> {
  // BeanDetailPage only ever opens the edit flow — create never fires from
  // here, but the modal's save signature is a union. Narrow to the update
  // shape and ignore the (unreachable) create branch.
  if ('id' in data) {
    // Close only on a real save. A failed one (null) was already toasted and reported by the
    // store; keeping the form open keeps the person's edits so they can try again.
    const saved = await familyStore.updateMember(data.id, data.data);
    // A bean removed on another device also returns null, and no retry can save it: close.
    if (saved || !familyStore.members.some((m) => m.id === data.id)) showEditModal.value = false;
  }
}

async function handleDelete(id: string): Promise<void> {
  showEditModal.value = false;
  // Owner-check, confirm, PIN step-up and the delete itself all live in one place now
  // (#80). Navigate ONLY on a real removal — this used to bounce even when the delete
  // silently returned false.
  if (await removeMember(id)) {
    // Member is gone — bounce back to the Pod grid rather than sitting on
    // a detail page with a "missing bean" empty state.
    await router.push('/pod');
  }
}

const counts = computed(() => ({
  favorites: favoritesStore.byMember(memberId.value).value.length,
  sayings: sayingsStore.byMember(memberId.value).value.length,
  notes: memberNotesStore.byMember(memberId.value).value.length,
  allergies: allergiesStore.byMember(memberId.value).value.length,
  medications: medicationsStore.byMember(memberId.value).value.length,
  milestones: milestonesStore.byMember(memberId.value).value.length,
}));

function selectTab(tab: BeanTabId): void {
  if (tab === activeTab.value) return;
  router.push(`/pod/${memberId.value}/${tab}`);
}
</script>

<template>
  <!-- pb-20 clears the floating quick-add button: the page now ends in rows of switches,
       and the button sat on top of the last one at every width. -->
  <div class="space-y-6 pb-20">
    <template v-if="member">
      <BeanHero
        :member="member"
        :can-manage="canManagePod"
        @edit="showEditModal = true"
        @invite="openInviteModal"
      />
      <BeanTabs :active="activeTab" :counts="counts" @select="selectTab" />

      <BeanOverviewTab v-if="activeTab === 'overview'" :member="member" />
      <BeanFavoritesTab v-else-if="activeTab === 'favorites'" :member-id="member.id" />
      <BeanSayingsTab v-else-if="activeTab === 'sayings'" :member-id="member.id" />
      <BeanAllergiesTab v-else-if="activeTab === 'allergies'" :member-id="member.id" />
      <BeanMedicationsTab v-else-if="activeTab === 'medications'" :member-id="member.id" />
      <BeanNotesTab v-else-if="activeTab === 'notes'" :member-id="member.id" />
      <BeanMilestonesTab v-else-if="activeTab === 'milestones'" :member-id="member.id" />

      <!-- What this bean can see and do: pod managers only, never a pet or the owner.
           Like the account panel below, it renders on every tab and self-hides. -->
      <BeanPermissionsPanel :member="member" />

      <!-- Admin-only account-management surface. Renders below tab content
           on every tab so the recovery path is consistently reachable;
           self-hides when the viewing user can't manage this member. -->
      <BeanAccountPanel :member="member" />

      <FamilyMemberModal
        :open="showEditModal"
        :member="member"
        @close="showEditModal = false"
        @save="handleSave"
        @delete="handleDelete"
      />

      <!-- Prefilled for this bean, so the wizard's add-bean escape (a picker-step
           affordance) is unreachable here — close is the only exit it needs. -->
      <InviteWizardModal
        :open="showInviteModal"
        :provider="syncStore.storageProviderType"
        :inviter-name="familyStore.currentMember?.name ?? t('family.title')"
        :family-name="familyContextStore.activeFamilyName || t('family.title')"
        :prefill="wizardPrefill"
        :invite-flow="inviteFlow"
        @close="showInviteModal = false"
        @add-bean="showInviteModal = false"
      />
    </template>
    <div
      v-else
      class="dark:bg-surface-raised/60 flex flex-col items-center justify-center gap-3 rounded-[var(--sq)] bg-white/60 py-16 text-center"
    >
      <span class="text-5xl" aria-hidden="true">🫘</span>
      <h1 class="font-outfit text-secondary-500 dark:text-ink text-xl font-bold">
        {{ t('bean.notFound.title') }}
      </h1>
      <p class="text-secondary-500/60 dark:text-ink-soft text-sm">{{ t('bean.notFound.body') }}</p>
      <button
        type="button"
        class="font-outfit text-primary-500 dark:text-accent-lift inline-flex items-center gap-1 text-sm font-semibold hover:underline"
        @click="goBack('/pod')"
      >
        <BeanieIcon name="chevron-left" size="xs" />
        {{ t('bean.backToPod') }}
      </button>
    </div>
  </div>
</template>
