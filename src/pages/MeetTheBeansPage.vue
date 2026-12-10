<script setup lang="ts">
import { ref, computed, onMounted, nextTick, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import BeanieIcon from '@/components/ui/BeanieIcon.vue';
import AddEntityButton from '@/components/ui/AddEntityButton.vue';
import BeanCard from '@/components/family/BeanCard.vue';
import FamilyMemberModal from '@/components/family/FamilyMemberModal.vue';
import InviteWizardModal from '@/components/family/InviteWizardModal.vue';
import { useSyncHighlight } from '@/composables/useSyncHighlight';
import { showToast } from '@/composables/useToast';
import { useTranslation } from '@/composables/useTranslation';
import { removeMember } from '@/composables/useMemberRemoval';
import { isUnshareableEmail } from '@/utils/email';
import { toDateInputValue } from '@/utils/date';
import {
  listFilePermissions,
  resolveCanonicalFolderId,
  shareFileWithEmail,
} from '@/services/google/driveService';
import { getValidToken } from '@/services/google/googleAuth';
import { canInviteFamily } from '@/config/features';
import { usePermissions } from '@/composables/usePermissions';
import { useInviteFlow } from '@/composables/useInviteFlow';
import { useFamilyStore } from '@/stores/familyStore';
import { useFamilyContextStore } from '@/stores/familyContextStore';
import { useSyncStore } from '@/stores/syncStore';
import { useActivityStore } from '@/stores/activityStore';
import { useFavoritesStore } from '@/stores/favoritesStore';
import { useSayingsStore } from '@/stores/sayingsStore';
import { useAllergiesStore } from '@/stores/allergiesStore';
import { useMedicationsStore } from '@/stores/medicationsStore';
import { useRecipesStore } from '@/stores/recipesStore';
import { usePhotoStore } from '@/stores/photoStore';
import { getActivityCategoryColor } from '@/constants/activityCategories';
import { useDeepLinkParam } from '@/composables/useDeepLinkParam';
import type {
  ActivityCategory,
  CreateFamilyMemberInput,
  FamilyMember,
  UpdateFamilyMemberInput,
} from '@/types/models';

const route = useRoute();
const router = useRouter();
const familyStore = useFamilyStore();
const familyContextStore = useFamilyContextStore();
const syncStore = useSyncStore();
const activityStore = useActivityStore();
const favoritesStore = useFavoritesStore();
const sayingsStore = useSayingsStore();
const allergiesStore = useAllergiesStore();
const medicationsStore = useMedicationsStore();
const recipesStore = useRecipesStore();
const photoStore = usePhotoStore();
const { t } = useTranslation();
const { canManagePod } = usePermissions();
const { syncHighlightClass } = useSyncHighlight();
// Admin reset-password lives on the Bean Detail page now (BeanAccountPanel).
// Removed from this page along with the lock icon on the card cluster.
const inviteAvailable = computed(() => canInviteFamily());
const inviteUnavailableTooltip = computed(() => t('selfHost.inviteUnavailableTooltip'));

/** Event bar color based on activity category. */
function getEventBarColor(category: ActivityCategory): string {
  return getActivityCategoryColor(category);
}

// Per-member highlights now live inside BeanCard.vue — it reads
// favorites / sayings / allergies / medications / notes directly from
// the content stores so the card stays in sync without parent wiring.

// --- Pod overview stats + cross-family rails --------------------------

const headerStats = computed(() =>
  t('family.hub.stats.summary')
    .replace('{beans}', String(familyStore.members.length))
    .replace('{favorites}', String(favoritesStore.favorites.length))
    .replace('{sayings}', String(sayingsStore.sayings.length))
    .replace('{recipes}', String(recipesStore.recipes.length))
    .replace('{meds}', String(medicationsStore.active.length))
    .replace('{allergies}', String(allergiesStore.allergies.length))
);

// Recent-sayings rail: most-recent-first, capped at 8.
const recentSayings = computed(() =>
  [...sayingsStore.sayings].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8)
);

// Recipe rail: up to 4 recipes alphabetical, plus an "Add recipe" card
// rendered directly in the template when canManagePod.
const railRecipes = computed(() =>
  [...recipesStore.recipes].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 4)
);

// Public Drive URL (ADR-021) — sync, no fetch, no cache.
function thumbForRecipe(recipeId: string): string | null {
  const recipe = recipesStore.recipes.find((r) => r.id === recipeId);
  const pid = photoStore.coverPhotoId(recipe?.photoIds);
  if (!pid) return null;
  return photoStore.getPublicUrl(pid, 'thumb');
}

// Sidebar: allergies across all members, severity-sorted. Cap at 6 so
// the card stays scannable; overflow flows to /pod/safety via the
// "View all N →" link that renders below when totals exceed the cap.
const SIDEBAR_LIMIT = 6;
const SEVERITY_ORDER = { severe: 0, moderate: 1, mild: 2 } as const;
const sortedAllergies = computed(() =>
  [...allergiesStore.allergies].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
  )
);
const sidebarAllergies = computed(() => sortedAllergies.value.slice(0, SIDEBAR_LIMIT));
const totalAllergies = computed(() => allergiesStore.allergies.length);

// Sidebar: today's active medications across the family.
const sidebarMedications = computed(() => medicationsStore.active.slice(0, SIDEBAR_LIMIT));
const totalActiveMedications = computed(() => medicationsStore.active.length);

function memberFor(id: string): FamilyMember | undefined {
  return familyStore.members.find((m) => m.id === id);
}

function stickyColorFor(index: number): string {
  return ['#fff7c8', '#d4f1f4', '#ffe4d6', '#e8f5e8'][index % 4] ?? '#fff7c8';
}

function goToBean(memberId: string, tab?: string): void {
  router.push(tab ? `/pod/${memberId}/${tab}` : `/pod/${memberId}`);
}

// Upcoming activities within the next 7 days (for quick info panel)
const upcomingThisWeek = computed(() => {
  const today = toDateInputValue(new Date());
  const weekFromNow = toDateInputValue(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
  return activityStore.upcomingActivities.filter((e) => e.date >= today && e.date <= weekFromNow);
});

const showAddModal = ref(false);
const showEditModal = ref(false);
const editingMember = ref<FamilyMember | null>(null);
const isEditingFamilyName = ref(false);
const editFamilyName = ref('');
const showInviteModal = ref(false);

// Single owner of invite-link state — see useInviteFlow for cache reuse,
// Drive sharing, link generation, QR rendering, and error handling.
const inviteFlow = useInviteFlow();

// Bean whose share button was tapped — drives the wizard's `prefill` prop.
// Null when the wizard was opened from the generic "Invite Beanie" button.
const pendingShareMember = ref<FamilyMember | null>(null);

const wizardPrefill = computed(() =>
  pendingShareMember.value
    ? {
        email: pendingShareMember.value.email || '',
        memberName: pendingShareMember.value.name,
      }
    : undefined
);

function openInviteModal() {
  pendingShareMember.value = null;
  inviteFlow.reset();
  showInviteModal.value = true;
}

function openShareModal(member: FamilyMember) {
  pendingShareMember.value = member;
  inviteFlow.reset();
  showInviteModal.value = true;
}

function handleWizardClose() {
  showInviteModal.value = false;
  pendingShareMember.value = null;
}

/**
 * One-time migration for existing families: ensure the app folder is
 * shared with every existing family-member email. Idempotent — we call
 * listFilePermissions first and only share with emails that aren't
 * already writers.
 *
 * Session-scoped guard lives in `sessionStorage` (not a script-setup
 * variable) so repeat page mounts during the same browser session
 * don't re-run the migration. The key includes the driveFileId so a
 * different family loaded in the same session still gets its turn.
 */
const MIGRATION_STORAGE_PREFIX = 'beanies:folderShareMigration:';
async function runFolderShareMigration(): Promise<void> {
  const driveFileId = syncStore.driveFileId;
  if (!driveFileId) return;
  const storageKey = `${MIGRATION_STORAGE_PREFIX}${driveFileId}`;
  if (sessionStorage.getItem(storageKey)) return;
  sessionStorage.setItem(storageKey, '1');

  try {
    const token = await getValidToken();
    const folderId = await resolveCanonicalFolderId(token, driveFileId);
    if (!folderId) return;
    const existingPerms = await listFilePermissions(token, folderId);
    const alreadyShared = new Set(
      existingPerms.map((p) => p.emailAddress?.toLowerCase()).filter((e): e is string => !!e)
    );
    const memberEmails = familyStore.members
      .filter((m) => !m.isPet)
      .map((m) => m.email?.trim().toLowerCase())
      .filter((e): e is string => !!e)
      .filter((e) => !isUnshareableEmail(e));
    for (const email of memberEmails) {
      if (!alreadyShared.has(email)) {
        await shareFileWithEmail(token, folderId, email, 'writer').catch((e) => {
          console.warn('[meetTheBeans] Migration folder share failed for', email, e);
        });
      }
    }
  } catch (e) {
    console.warn('[meetTheBeans] Folder share migration failed', e);
  }
}

function openAddModal() {
  editingMember.value = null;
  showAddModal.value = true;
}

function openEditModal(member: FamilyMember) {
  editingMember.value = member;
  showEditModal.value = true;
}

function closeEditModal() {
  showEditModal.value = false;
  editingMember.value = null;
}

// Open the add-member modal from ?add=true (no data dependency, so handled inline).
function handleAddMemberQueryParam() {
  if (route.query.add === 'true') {
    openAddModal();
    const next = { ...route.query };
    delete next.add;
    router.replace({ query: next });
  }
}
onMounted(handleAddMemberQueryParam);
watch(
  () => route.query.add,
  (val) => {
    if (val) handleAddMemberQueryParam();
  }
);

// Open a member's edit modal from a deep link (?edit=<id> — from Family Nook or
// global search). Robust to cold-start: only clears the param once the member is
// found, and retries when the family store hydrates.
// Open a member's INVITE wizard from a deep link (?invite=<id>). This is how the magic-link
// mint surfaces route a member who has not joined yet: a magic link would hand them a wrap
// sitting in an envelope their Google account has no permission to read, whereas the invite
// flow is the only path that performs the Drive permission share.
//
// ⚠️ A ROUTE, NOT A NESTED MODAL. `SignInCodeSheet` is itself a `BaseModal` with no focus trap
// and a documented re-entrancy hazard, so mounting `InviteWizardModal` from inside it would
// have made a three-deep dialog stack. Navigating here reuses the wizard that already exists,
// on the page that already hosts it, and makes invites deep-linkable as a side effect.
//
// Same cold-start guarantee as `?edit=` below: the param survives until the member is actually
// found, so arriving before the roster hydrates retries rather than silently dropping it.
useDeepLinkParam({
  param: 'invite',
  open: (id) => {
    const member = familyStore.members.find((m) => m.id === id);
    if (!member) return false;
    // ⚠️ THE SAME THREE GUARDS THE BUTTON CARRIES. `BeanCard`'s invite control is
    // `v-if="member.requiresPassword && !member.isPet && canManage"` with
    // `:disabled="!inviteAvailable"`. A URL is a control too: without these, any signed-in
    // member could hand-craft, bookmark or share `/pod?invite=<any-member-id>` and run a wizard
    // that performs two Drive permission writes and an `inviteKeys` write — for a member they
    // may not invite, and (with `requiresPassword` unchecked) for an ALREADY-JOINED member whose
    // classic invite can never be claimed, since that flow serves unclaimed members only.
    //
    // Returning FALSE rather than clearing the param is deliberate: `useDeepLinkParam` only
    // clears on a successful open, so a link that arrives before the roster hydrates is retried
    // rather than silently dropped. An unauthorised link simply never opens anything.
    if (!member.requiresPassword || member.isPet) return false;
    if (!canManagePod.value || !inviteAvailable.value) return false;
    openShareModal(member);
    return true;
  },
  ready: () => familyStore.members.length,
});

useDeepLinkParam({
  param: 'edit',
  open: (id) => {
    const member = familyStore.members.find((m) => m.id === id);
    if (!member) return false;
    openEditModal(member);
    return true;
  },
  ready: () => familyStore.members.length,
});

// Run the one-time folder-share migration once the .beanpod file ID is
// available (i.e. sync has settled). Defers until after the initial load
// so we don't compete with the sign-in path's API calls.
watch(
  () => syncStore.driveFileId,
  (id, prev) => {
    if (id && !prev) {
      void runFolderShareMigration();
    }
  },
  { immediate: true }
);

async function handleMemberSave(
  data: CreateFamilyMemberInput | { id: string; data: UpdateFamilyMemberInput }
) {
  if ('id' in data) {
    // Close only on a real save: a failed one (null) was already toasted and reported by the
    // store, and keeping the form open keeps the person's edits.
    const saved = await familyStore.updateMember(data.id, data.data);
    // A bean removed on another device also returns null, and no retry can save it: close.
    if (saved || !familyStore.members.some((m) => m.id === data.id)) closeEditModal();
    return;
  }
  const memberName = data.name;
  const isPet = data.isPet === true;
  let created;
  try {
    created = await familyStore.createMember(data);
  } catch (e) {
    console.error('[meetTheBeans] handleMemberSave failed', { error: e });
    showToast('error', t('family.addMemberFailed'));
    return;
  }
  showAddModal.value = false;
  await nextTick();

  if (!created) {
    // familyStore already logged with [familyStore] prefix; surface a
    // user-actionable toast and bail (don't open the invite wizard
    // pointing at a member that doesn't exist).
    showToast('error', t('family.addMemberFailed'));
    return;
  }

  showToast('success', t('family.memberAdded'), memberName);
  if (isPet) return;

  // Pre-select the freshly-created bean in the wizard. The wizard sees
  // `prefill` and starts at Step 1 (confirm-email) directly, skipping
  // the picker — the user just told us who they want to invite.
  pendingShareMember.value = created;
  inviteFlow.reset();
  showInviteModal.value = true;
}

/**
 * Wizard's "+ add a new beanie" tile was tapped — close the wizard so
 * FamilyMemberModal can take focus, then open the add-modal. The wizard
 * will reopen automatically once the new member is saved (see
 * handleMemberSave). If the user cancels the add-modal, the wizard
 * stays closed; they can reopen via "Invite Beanie" again.
 *
 * The nextTick lets the wizard's exit transition start before the
 * add-modal mounts — otherwise both dialogs are momentarily visible
 * (looks like a stack rather than a swap).
 */
async function handleAddBeanFromWizard() {
  showInviteModal.value = false;
  pendingShareMember.value = null;
  await nextTick();
  openAddModal();
}

async function handleMemberDelete(id: string) {
  closeEditModal();
  // Owner-check, confirm, PIN step-up and the delete all live in useMemberRemoval now
  // (#80) — this page and BeanDetailPage used to carry identical copies.
  await removeMember(id);
}

function startEditFamilyName() {
  editFamilyName.value = familyContextStore.activeFamilyName ?? '';
  isEditingFamilyName.value = true;
}

async function saveFamilyName() {
  if (!editFamilyName.value.trim()) return;
  await familyContextStore.updateFamilyName(editFamilyName.value.trim());
  isEditingFamilyName.value = false;
}

function cancelEditFamilyName() {
  isEditingFamilyName.value = false;
}
</script>

<template>
  <div class="space-y-6">
    <!-- Pod overview header: kicker + family name + stats line +
         Invite Bean / Add Bean inline -->
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0 flex-1">
        <div
          class="font-outfit text-secondary-500/60 dark:text-ink-soft text-[0.6875rem] font-semibold tracking-[0.08em] uppercase"
        >
          {{ t('family.hub.kicker') }}
        </div>
        <div class="mt-1 flex flex-wrap items-center gap-2">
          <h1
            class="font-outfit text-secondary-500 dark:text-ink text-2xl leading-tight font-extrabold break-words sm:text-3xl"
          >
            {{ familyContextStore.activeFamilyName || t('family.title') }}
          </h1>
          <div v-if="isEditingFamilyName" class="flex w-full items-center gap-2 sm:w-auto">
            <input
              v-model="editFamilyName"
              type="text"
              class="font-outfit text-primary-500 dark:text-accent-lift focus:border-primary-500 focus:ring-primary-500 dark:border-line-strong dark:bg-surface-raised w-full min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-1 text-lg font-bold focus:ring-1 focus:outline-none sm:w-48 sm:flex-initial"
              @keyup.enter="saveFamilyName"
              @keyup.escape="cancelEditFamilyName"
            />
            <button
              class="dark:text-success-lift rounded p-1 text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20"
              @click="saveFamilyName"
            >
              <BeanieIcon name="check" size="md" />
            </button>
            <button
              class="dark:hover:bg-surface-hover rounded p-1 text-gray-400 hover:bg-gray-100"
              @click="cancelEditFamilyName"
            >
              <BeanieIcon name="close" size="md" />
            </button>
          </div>
          <button
            v-if="!isEditingFamilyName && familyContextStore.activeFamilyName && canManagePod"
            class="text-secondary-500/40 hover:text-primary-500 dark:text-ink-faint rounded p-0.5 transition-colors"
            :title="t('family.editFamilyName')"
            @click="startEditFamilyName"
          >
            <BeanieIcon name="edit" size="sm" />
          </button>
        </div>
        <p class="font-inter text-secondary-500/60 dark:text-ink-soft mt-1 text-sm">
          {{ headerStats }}
        </p>
      </div>
      <div
        v-if="canManagePod"
        class="flex w-full flex-shrink-0 flex-wrap items-center gap-2 sm:w-auto"
      >
        <button
          v-if="familyContextStore.activeFamilyId"
          type="button"
          :disabled="!inviteAvailable"
          :title="inviteAvailable ? undefined : inviteUnavailableTooltip"
          :class="[
            'invite-beanie-cta font-outfit relative inline-flex flex-1 items-center justify-center gap-2.5 overflow-hidden rounded-full bg-gradient-to-br from-[var(--color-primary)] via-[#E67E22] to-[#F4B942] py-2 pr-5 pl-2 text-sm font-bold text-white shadow-[0_6px_16px_rgba(241,93,34,0.32)] transition-all sm:flex-initial',
            inviteAvailable
              ? 'hover:-translate-y-0.5 hover:shadow-[0_10px_22px_rgba(241,93,34,0.45)]'
              : 'cursor-not-allowed opacity-50',
          ]"
          @click="openInviteModal"
        >
          <span
            class="invite-beanie-mascot relative z-10 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-white p-1 shadow-[0_2px_6px_rgba(15,23,42,0.1)]"
          >
            <img
              src="/brand/beanies_logo_transparent_logo_only_192x192.png"
              alt=""
              aria-hidden="true"
              class="h-full w-full object-contain"
            />
          </span>
          <span class="relative z-10">{{ t('family.hub.inviteBean') }}</span>
        </button>
        <AddEntityButton
          :label="t('family.hub.addBean')"
          class="flex-1 sm:flex-initial"
          @click="openAddModal"
        />
      </div>
    </header>

    <!-- Pod overview layout: main (beans grid + rails) + right sidebar -->
    <div class="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <!-- Main column -->
      <div class="space-y-6">
        <!-- Member cards grid — ordered adults -> children -> pets via sortedMembers. -->
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <BeanCard
            v-for="member in familyStore.sortedMembers"
            :key="member.id"
            :member="member"
            :can-manage="canManagePod"
            :class="syncHighlightClass(member.id)"
            @edit="openEditModal(member)"
            @delete="removeMember(member.id)"
            @share-invite="openShareModal(member)"
          />
        </div>

        <!-- Recent family sayings rail -->
        <section>
          <div class="mb-3 flex items-baseline justify-between gap-2">
            <h2 class="font-outfit text-secondary-500 dark:text-ink text-base font-bold">
              {{ t('family.hub.recentSayings') }}
            </h2>
            <router-link
              v-if="recentSayings.length > 0"
              to="/pod/scrapbook"
              class="font-inter text-primary-500 dark:text-accent-lift text-xs font-semibold hover:underline"
            >
              {{ t('family.hub.recentSayings.viewAll') }}
            </router-link>
          </div>
          <div
            v-if="recentSayings.length > 0"
            class="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2"
          >
            <button
              v-for="(saying, i) in recentSayings"
              :key="saying.id"
              type="button"
              class="group font-caveat flex w-48 flex-shrink-0 snap-start flex-col justify-between rounded-[18px] px-4 py-4 text-left shadow-[var(--card-shadow)] transition-all hover:-translate-y-0.5 hover:shadow-[var(--card-hover-shadow)] sm:w-56"
              :style="{
                backgroundColor: stickyColorFor(i),
                transform: `rotate(${i % 2 === 0 ? '-1.5deg' : '1.2deg'})`,
              }"
              @click="goToBean(saying.memberId, 'sayings')"
            >
              <blockquote class="text-secondary-500 line-clamp-4 text-lg leading-snug font-medium">
                "{{ saying.words }}"
              </blockquote>
              <footer
                class="font-inter text-secondary-500/60 dark:text-ink-soft mt-3 text-[0.6875rem] font-semibold"
              >
                — {{ memberFor(saying.memberId)?.name ?? t('family.title') }}
              </footer>
            </button>
          </div>
          <p v-else class="font-inter text-secondary-500/40 dark:text-ink-faint text-sm italic">
            {{ t('family.hub.recentSayings.empty') }}
          </p>
        </section>

        <!-- Cookbook strip — kraft-paper backdrop -->
        <section
          class="kraft-band kraft-band-cookbook rounded-[var(--sq)] p-5 shadow-[var(--card-shadow)]"
        >
          <div class="mb-4 flex items-baseline justify-between gap-2">
            <div>
              <h2 class="font-outfit dark:text-ink text-base font-bold text-[#5a4a2a]">
                {{ t('family.hub.cookbook.title') }}
              </h2>
              <p class="font-caveat dark:text-ink-soft mt-0.5 text-sm text-[#8a6a3a]">
                {{ t('family.hub.cookbook.sub') }}
              </p>
            </div>
            <router-link
              to="/pod/cookbook"
              class="font-inter dark:text-ink text-xs font-semibold text-[#5a4a2a] hover:underline"
            >
              {{ t('family.hub.cookbook.open') }}
            </router-link>
          </div>
          <div class="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-1">
            <router-link
              v-for="recipe in railRecipes"
              :key="recipe.id"
              :to="`/pod/cookbook/${recipe.id}`"
              class="group dark:bg-surface-raised flex w-36 flex-shrink-0 snap-start flex-col overflow-hidden rounded-[14px] bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
            >
              <div
                class="dark:from-surface-overlay dark:to-surface-hover relative aspect-square w-full overflow-hidden bg-gradient-to-br from-[#fff5e8] to-[#ffe4d6]"
              >
                <img
                  v-if="thumbForRecipe(recipe.id)"
                  :src="thumbForRecipe(recipe.id)!"
                  :alt="recipe.name"
                  class="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div
                  v-else
                  class="font-caveat dark:text-ink-soft flex h-full w-full items-center justify-center text-center text-xs text-[#8a6a3a]"
                >
                  {{ t('family.hub.cookbook.noPhoto') }}
                </div>
              </div>
              <div class="px-2.5 py-2">
                <h3
                  class="font-outfit dark:text-ink truncate text-[0.8125rem] font-bold text-[#2c3e50]"
                >
                  {{ recipe.name }}
                </h3>
              </div>
            </router-link>
            <button
              v-if="canManagePod"
              type="button"
              class="font-inter dark:border-line-strong dark:text-ink-soft flex w-36 flex-shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-[14px] border-2 border-dashed border-[rgb(90_74_42_/_30%)] p-3 text-center text-xs font-semibold text-[#5a4a2a] transition-colors hover:bg-white/40"
              @click="router.push('/pod/cookbook?add=1')"
            >
              <span class="text-2xl leading-none" aria-hidden="true">+</span>
              <span>{{ t('family.hub.cookbook.add') }}</span>
            </button>
          </div>
        </section>
      </div>

      <!-- Right sidebar -->
      <aside class="space-y-5">
        <!-- Heads up — allergies -->
        <section
          class="rounded-[var(--sq)] p-4 shadow-[var(--card-shadow)]"
          style="background: linear-gradient(135deg, rgb(241 93 34 / 8%), rgb(230 126 34 / 4%))"
        >
          <div
            class="nook-section-label dark:text-accent-lift mb-3 flex items-center gap-1.5 text-[#F15D22]"
          >
            <span aria-hidden="true">⚠️</span>
            <span>{{ t('family.hub.sidebar.allergies') }}</span>
          </div>
          <ul v-if="sidebarAllergies.length > 0" class="space-y-2">
            <li v-for="a in sidebarAllergies" :key="a.id" class="flex items-start gap-2">
              <span
                class="font-outfit mt-0.5 flex-shrink-0 rounded-full px-1.5 py-0.5 text-[0.5625rem] font-bold tracking-wider uppercase"
                :class="
                  a.severity === 'severe'
                    ? 'bg-[#F15D22] text-white'
                    : a.severity === 'moderate'
                      ? 'dark:text-terracotta-lift bg-[#E67E22]/20 text-[#B5591A]'
                      : 'dark:text-silk-lift bg-[#AED6F1]/30 text-[#1E5A85]'
                "
              >
                {{ a.severity }}
              </span>
              <div class="min-w-0 flex-1">
                <div
                  class="font-outfit text-secondary-500 dark:text-ink truncate text-xs font-bold"
                >
                  {{ a.name }}
                </div>
                <div class="text-secondary-500/50 dark:text-ink-faint truncate text-[0.6875rem]">
                  {{ memberFor(a.memberId)?.name ?? '—' }}
                </div>
              </div>
            </li>
          </ul>
          <p v-else class="font-inter text-secondary-500/50 dark:text-ink-faint text-xs italic">
            {{ t('family.hub.sidebar.noAllergies') }}
          </p>
          <router-link
            v-if="totalAllergies > sidebarAllergies.length"
            to="/pod/safety"
            class="font-outfit dark:text-accent-lift mt-3 inline-flex text-xs font-semibold text-[#F15D22] hover:underline"
          >
            {{
              t('family.hub.sidebar.viewAllAllergies').replace('{count}', String(totalAllergies))
            }}
          </router-link>
        </section>

        <!-- Today's care -->
        <section
          class="rounded-[var(--sq)] p-4 shadow-[var(--card-shadow)]"
          style="background: linear-gradient(135deg, rgb(174 214 241 / 30%), rgb(174 214 241 / 8%))"
        >
          <div
            class="nook-section-label dark:text-silk-lift mb-3 flex items-center gap-1.5 text-[#1E5A85]"
          >
            <span aria-hidden="true">💊</span>
            <span>{{ t('family.hub.sidebar.todaysCare') }}</span>
          </div>
          <ul v-if="sidebarMedications.length > 0" class="space-y-2">
            <li v-for="m in sidebarMedications" :key="m.id" class="flex items-start gap-2">
              <div class="min-w-0 flex-1">
                <div
                  class="font-outfit text-secondary-500 dark:text-ink truncate text-xs font-bold"
                >
                  {{ m.name }}
                </div>
                <div class="text-secondary-500/60 dark:text-ink-soft truncate text-[0.6875rem]">
                  {{ m.dose }} · {{ m.frequency }}
                </div>
                <div class="text-secondary-500/40 dark:text-ink-faint truncate text-[0.625rem]">
                  {{ memberFor(m.memberId)?.name ?? '—' }}
                </div>
              </div>
            </li>
          </ul>
          <router-link
            v-if="
              sidebarMedications.length > 0 && totalActiveMedications > sidebarMedications.length
            "
            to="/pod/safety"
            class="font-outfit dark:text-silk-lift mt-3 inline-flex text-xs font-semibold text-[#1E5A85] hover:underline"
          >
            {{
              t('family.hub.sidebar.viewAllMeds').replace('{count}', String(totalActiveMedications))
            }}
          </router-link>
          <p
            v-if="sidebarMedications.length === 0"
            class="font-inter text-secondary-500/50 dark:text-ink-faint text-xs italic"
          >
            {{ t('family.hub.sidebar.noMeds') }}
          </p>
        </section>

        <!-- Events this week (compact) -->
        <section v-if="upcomingThisWeek.length > 0">
          <div class="nook-section-label text-secondary-500 dark:text-ink-soft mb-3">
            {{ t('family.hub.eventsThisWeek') }}
          </div>
          <ul class="dark:divide-surface-overlay divide-y divide-[var(--tint-slate-5)]">
            <li
              v-for="event in upcomingThisWeek.slice(0, 4)"
              :key="event.activity.id + event.date"
              class="flex gap-2.5 py-2.5"
            >
              <div
                class="w-1 flex-shrink-0 rounded-full"
                :style="{ backgroundColor: getEventBarColor(event.activity.category) }"
              />
              <div class="min-w-0 flex-1">
                <div class="text-secondary-500/40 dark:text-ink-faint text-[0.625rem]">
                  {{ event.date
                  }}{{ event.activity.startTime ? ', ' + event.activity.startTime : '' }}
                </div>
                <div
                  class="font-outfit text-secondary-500 dark:text-ink truncate text-xs font-semibold"
                >
                  {{ event.activity.title }}
                </div>
              </div>
            </li>
          </ul>
        </section>
      </aside>
    </div>

    <!-- Add Member Modal -->
    <FamilyMemberModal
      v-if="canManagePod"
      :open="showAddModal"
      @close="showAddModal = false"
      @save="handleMemberSave"
      @delete="handleMemberDelete"
    />

    <!-- Edit Member Modal -->
    <FamilyMemberModal
      :open="showEditModal"
      :member="editingMember"
      :read-only="!canManagePod"
      @close="closeEditModal"
      @save="handleMemberSave"
      @delete="handleMemberDelete"
    />

    <!-- Invite Family Member Wizard — both the generic "Invite Beanie" CTA
         and the per-bean share button funnel through here. The wizard
         renders Step 1 (confirm email) → Step 2 (send invite link). -->
    <InviteWizardModal
      :open="showInviteModal"
      :provider="syncStore.storageProviderType"
      :inviter-name="familyStore.currentMember?.name ?? t('family.title')"
      :family-name="familyContextStore.activeFamilyName || t('family.title')"
      :prefill="wizardPrefill"
      :invite-flow="inviteFlow"
      @close="handleWizardClose"
      @add-bean="handleAddBeanFromWizard"
    />
  </div>
</template>

<style scoped>
/* Invite Beanie button — gradient + mascot + periodic sheen sweep.
   Shimmer is the visual hook that says "this is the central gesture";
   the hugging-beanies mascot grounds the meaning. Animations gate on
   prefers-reduced-motion so users with vestibular sensitivities aren't
   strobed. */
.invite-beanie-cta::before {
  animation: invite-beanie-shimmer 5s ease-in-out infinite;
  animation-delay: 1.2s;
  background: linear-gradient(
    110deg,
    transparent 0%,
    transparent 30%,
    rgb(255 255 255 / 45%) 50%,
    transparent 70%,
    transparent 100%
  );
  content: '';
  inset-block: 0;
  left: -120%;
  pointer-events: none;
  position: absolute;
  width: 65%;
  z-index: 0;
}

.invite-beanie-cta:hover .invite-beanie-mascot {
  animation: invite-beanie-wobble 0.6s ease-in-out;
}

@keyframes invite-beanie-shimmer {
  0% {
    left: -120%;
  }

  45% {
    left: 200%;
  }

  100% {
    left: 200%;
  }
}

@keyframes invite-beanie-wobble {
  0%,
  100% {
    transform: rotate(0deg);
  }

  25% {
    transform: rotate(-7deg);
  }

  75% {
    transform: rotate(7deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .invite-beanie-cta::before {
    animation: none;
    opacity: 0;
  }

  .invite-beanie-cta:hover .invite-beanie-mascot {
    animation: none;
  }
}
</style>
