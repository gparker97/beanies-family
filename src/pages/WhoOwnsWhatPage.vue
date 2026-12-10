<script setup lang="ts">
/**
 * Who Owns What (#109): the family responsibility deck. A Treehouse page with three views
 * in one segmented control, Overview (default), Deal and Deck, remembered per device and
 * deep-linkable with `?view=overview|deal|deck`. `?card=<id>` opens a card's view drawer.
 *
 * The page hosts every drawer once (view, edit / new, and in slice 3b the check-in drawer
 * and the fridge-sheet export host) and turns the views' intents into navigation between
 * them. All writes go through `responsibilityStore` (MVO); children see everything
 * read-only, and the store guard is the backstop.
 *
 * The Deal view is `DealPile` (card by card) at every width, the default. At md+ one toggle
 * at the top right of the Deal view switches to `DealBoard` and back; that choice is
 * remembered per device (`dealMode`) and only the toggle changes it. Every `openDeal`
 * request (the first deal, "Deal the remaining N", a card's Deal button) shows the pile at that
 * card without touching the saved choice; phones never see the board. The check-in is
 * `CheckInDrawer`, and the fridge sheet (`SheetExportActions`: Share / Export as PDF, Share
 * only on a phone) runs on `useSheetExportRunner` (surface `deck-export`) with one
 * `ExportSheet` per page off-screen.
 *
 * Phones (`isMobile`) drop the decorative tagline row, and its ＋ and ⋯ render in the
 * controls row instead (toggle, ＋, Share, ⋯): one row above the pile.
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useTranslation } from '@/composables/useTranslation';
import { usePermissions } from '@/composables/usePermissions';
import { usePersistedChoice } from '@/composables/usePersistedChoice';
import { useDeepLinkParam } from '@/composables/useDeepLinkParam';
import { confirmChoice } from '@/composables/useConfirm';
import { showToast } from '@/composables/useToast';
import { useBreakpoint } from '@/composables/useBreakpoint';
import { useToday } from '@/composables/useToday';
import { useSheetExportRunner } from '@/composables/useSheetExportRunner';
import { useExportMemberResolver } from '@/composables/useExportMemberResolver';
import { useListCategoryLabel } from '@/composables/useListCategoryLabel';
import { useResponsibilityCardLabel } from '@/composables/useResponsibilityCardLabel';
import { useMemberInfo } from '@/composables/useMemberInfo';
import { useTranslationStore } from '@/stores/translationStore';
import { CATEGORY_FALLBACK_TINT, getListCategory } from '@/constants/listCategories';
import {
  buildExportBlocks,
  paginateExport,
  type DeckExportModel,
  type DeckExportResolvers,
  type ExportPage,
} from '@/utils/responsibilityExportModel';
import type { ListCategory } from '@/types/models';
import { formatUiDate } from '@/utils/uiLocale';
import { useResponsibilityStore } from '@/stores/responsibilityStore';
import { STORAGE_KEYS } from '@/constants/storageKeys';
import { logEvent } from '@/services/telemetry/logEvent';
import { fillTemplate } from '@/utils/fillTemplate';
import { remainingScope, type CardSequence } from '@/utils/responsibilityDeck';
import type { UIStringKey } from '@/services/translation/uiStrings';
import PageWelcomeSubtitle from '@/components/ui/PageWelcomeSubtitle.vue';
import AddEntityButton from '@/components/ui/AddEntityButton.vue';
import OverflowMenu, { type OverflowMenuItem } from '@/components/ui/OverflowMenu.vue';
import TogglePillGroup from '@/components/ui/TogglePillGroup.vue';
import DeckOverview from '@/components/responsibilities/DeckOverview.vue';
import FirstDealEmptyState from '@/components/responsibilities/FirstDealEmptyState.vue';
import DeckGrid, { type DeckFilter } from '@/components/responsibilities/DeckGrid.vue';
import CardViewDrawer from '@/components/responsibilities/CardViewDrawer.vue';
import DealModeSwitch from '@/components/responsibilities/DealModeSwitch.vue';
import CardEditDrawer from '@/components/responsibilities/CardEditDrawer.vue';
import DealPile from '@/components/responsibilities/DealPile.vue';
import DealBoard from '@/components/responsibilities/DealBoard.vue';
import CheckInDrawer from '@/components/responsibilities/CheckInDrawer.vue';
import ExportSheet from '@/components/export/ExportSheet.vue';
import SheetExportActions from '@/components/export/SheetExportActions.vue';
import ExportPeopleLegend from '@/components/export/ExportPeopleLegend.vue';
import ResponsibilityExportBody from '@/components/export/ResponsibilityExportBody.vue';

const VIEWS = ['overview', 'deal', 'deck'] as const;
type DeckView = (typeof VIEWS)[number];
const VIEW_LABELS: Record<DeckView, UIStringKey> = {
  overview: 'whoOwnsWhat.view.overview',
  deal: 'whoOwnsWhat.view.deal',
  deck: 'whoOwnsWhat.view.deck',
};
const RHYTHMS = [2, 4, 8, 0] as const;
const RHYTHM_LABELS: Record<(typeof RHYTHMS)[number], UIStringKey> = {
  2: 'whoOwnsWhat.rhythm.every2',
  4: 'whoOwnsWhat.rhythm.every4',
  8: 'whoOwnsWhat.rhythm.every8',
  0: 'whoOwnsWhat.rhythm.off',
};
const SURFACE = 'responsibilities';

const { t } = useTranslation();
const store = useResponsibilityStore();
// Belt and braces under the route guard and the access watch: both can pass a session whose
// member record has not resolved (a cold boot on this URL), and nothing below checks who is
// looking. So the page paints nothing until the viewer is known to be allowed.
const { canViewWhoOwnsWhat } = usePermissions();
const route = useRoute();
const router = useRouter();

onMounted(() => {
  void store.load();
});

const canDeal = computed(() => store.canDeal);

// ── Views ────────────────────────────────────────────────────────────────────
const view = usePersistedChoice<DeckView>(STORAGE_KEYS.WHO_OWNS_WHAT_VIEW, VIEWS, 'overview');
const viewOptions = computed(() =>
  VIEWS.map((v) => ({ value: v, label: t(VIEW_LABELS[v]), variant: 'orange' as const }))
);
function setView(value: string): void {
  if (!(VIEWS as readonly string[]).includes(value)) return;
  // A tap on the switch opens the Deal view fresh (the saved mode), never a stale request.
  if (value === 'deal') {
    dealRequest.value = null;
    pileKey.value += 1;
  }
  view.value = value as DeckView;
}

// `?view=` wins over the remembered view once, then is consumed so a later tap on the
// switch isn't fighting a stale URL.
watch(
  () => route.query.view,
  (raw) => {
    if (raw === undefined) return;
    if (typeof raw === 'string' && (VIEWS as readonly string[]).includes(raw)) {
      view.value = raw as DeckView;
    } else {
      console.warn('[WhoOwnsWhatPage] ignoring unknown ?view=', raw);
      view.value = 'overview';
    }
    void router.replace({ query: { ...route.query, view: undefined } });
  },
  { immediate: true }
);

const deckFilter = ref<DeckFilter>(null);
const deckGrid = ref<InstanceType<typeof DeckGrid> | null>(null);

/** An Overview "By Category" row: the Deck view, filtered to that category, at its shelf. */
async function openCategory(category: ListCategory): Promise<void> {
  deckFilter.value = category;
  view.value = 'deck';
  logEvent({
    level: 'info',
    surface: SURFACE,
    message: 'overview_open_category',
    context: { detail: category },
  });
  await nextTick();
  const shown = (await deckGrid.value?.scrollToShelf(category)) ?? false;
  if (!shown) {
    logEvent({
      level: 'warn',
      surface: SURFACE,
      message: 'overview_open_category_no_shelf',
      context: { detail: category },
    });
  }
}

// ── Drawers ──────────────────────────────────────────────────────────────────
/** The card in the view drawer and the list it was opened from (null: a deep link). */
const viewing = ref<{ cardId: string; sequence: CardSequence | null } | null>(null);
const editOpen = ref(false);
const editCardId = ref<string | null>(null);

function openCard(cardId: string, sequence: CardSequence | null = null): void {
  viewing.value = { cardId, sequence };
}
function navigateCard(cardId: string): void {
  if (viewing.value) viewing.value = { ...viewing.value, cardId };
}
function editCard(cardId: string): void {
  viewing.value = null;
  editCardId.value = cardId;
  editOpen.value = true;
}
function newCard(): void {
  editCardId.value = null;
  editOpen.value = true;
}
function closeEdit(): void {
  editOpen.value = false;
  editCardId.value = null;
}

// `?card=<id>` (a briefing row, a shared link). A card that doesn't exist (deleted, or the
// deck was restored on another device) is still CONSUMED, after saying so, so the dead
// link can't keep re-firing.
useDeepLinkParam({
  param: 'card',
  // Wait for the viewer too: the page paints nothing until they are known to be allowed, and
  // a link consumed against a blank page would open its drawer before the page exists.
  ready: () => store.isLoaded && canViewWhoOwnsWhat.value,
  open: (id) => {
    if (!store.isLoaded) return false;
    // `viewerCards`: a link to a skipped card resolves to nothing for a child.
    if (store.viewerCardById(id)) {
      openCard(id);
      return true;
    }
    showToast('info', t('whoOwnsWhat.deepLink.missing'), t('whoOwnsWhat.deepLink.missingHelp'));
    logEvent({ level: 'warn', surface: SURFACE, message: 'deep_link_miss' });
    return true;
  },
});

// ── Deal ─────────────────────────────────────────────────────────────────────
/** What the deal view should open on: the whole unsorted pile, or the waiting cards. */
export interface DealRequest {
  scope: 'unsorted' | 'waiting';
  /** Start the pile at this card. */
  cardId?: string;
}
const dealRequest = ref<DealRequest | null>(null);
/** Bumped on every request so the pile takes a fresh snapshot of its queue. */
const pileKey = ref(0);
function openDeal(request: DealRequest): void {
  dealRequest.value = request;
  pileKey.value += 1;
  view.value = 'deal';
}

const { isMobile } = useBreakpoint();
const DEAL_MODES = ['pile', 'board'] as const;
/** md+ only: card by card (the default) or the board. Changed only by the toggle. */
const dealMode = usePersistedChoice<(typeof DEAL_MODES)[number]>(
  STORAGE_KEYS.WHO_OWNS_WHAT_DEAL_MODE,
  DEAL_MODES,
  'pile'
);
/** A deal request (a card, "Deal the last N") always opens the pile at it. */
const showBoard = computed(
  () => !isMobile.value && dealMode.value === 'board' && dealRequest.value === null
);
/** The board fills the page: exactly when `DealBoard` renders (the page's flex column sizes it). */
const fillsHeight = computed(() => view.value === 'deal' && canDeal.value && showBoard.value);
const pileScope = computed<DealRequest['scope']>(
  () => dealRequest.value?.scope ?? remainingScope(store.stats)
);
/** "Deal the Remaining N" (Overview and the check-in's done screen): returns the scope opened. */
function dealRemaining(): DealRequest['scope'] {
  const scope = remainingScope(store.stats);
  openDeal({ scope });
  return scope;
}
/** From the check-in's done screen: close it, open the pile, log which pile. */
function dealRemainingFromCheckIn(): void {
  checkInOpen.value = false;
  logEvent({
    level: 'info',
    surface: SURFACE,
    message: 'checkin_deal_remaining',
    context: { detail: dealRemaining() },
  });
}
function setDealMode(mode: string): void {
  if (mode !== 'pile' && mode !== 'board') return;
  if (mode === (showBoard.value ? 'board' : 'pile')) return;
  dealMode.value = mode;
  dealRequest.value = null;
  pileKey.value += 1;
  logEvent({
    level: 'info',
    surface: SURFACE,
    message: 'deal_mode_set',
    context: { detail: mode },
  });
}

/** Children see the cards still to deal, read-only. */
const toDeal = computed(() =>
  store.viewerCards.filter((c) => c.status === 'unsorted' || c.status === 'waiting')
);

// ── Check-in ─────────────────────────────────────────────────────────────────
const checkInOpen = ref(false);
function openCheckIn(): void {
  checkInOpen.value = true;
}

// ── ⋯ menu ───────────────────────────────────────────────────────────────────
const hasKept = computed(() => store.viewerStats.deck > 0);

const menuItems = computed<OverflowMenuItem[]>(() => {
  const items: OverflowMenuItem[] = [];
  // Rhythm, the skipped pile and restore are for dealers: a child never sees a skipped card.
  if (canDeal.value) items.push({ id: 'rhythm', labelKey: 'whoOwnsWhat.menu.rhythm', icon: '🗓️' });
  if (canDeal.value)
    items.push({ id: 'skipped', labelKey: 'whoOwnsWhat.menu.skipped', icon: '⏭️' });
  if (canDeal.value)
    items.push({
      id: 'restore',
      labelKey: 'whoOwnsWhat.menu.restore',
      icon: '♻️',
      tone: 'danger',
    });
  return items;
});

function onMenu(id: string): void {
  if (id === 'rhythm') void chooseRhythm();
  else if (id === 'skipped') seeSkipped();
  else if (id === 'restore') void restoreDefaults();
}

// ── The fridge sheet ─────────────────────────────────────────────────────────
const { today } = useToday();
const translationStore = useTranslationStore();
const { categoryLabelOrOther } = useListCategoryLabel();
const { cardName, cardDone, cardEmoji } = useResponsibilityCardLabel();
const { getMemberName } = useMemberInfo();
const { resolveMember } = useExportMemberResolver();

/** Faces the sheet body uses beyond the shared shell's. */
const DECK_EXPORT_FONTS = [
  '700 13px Outfit',
  '700 11px Outfit',
  '600 10px Outfit',
  '400 10px Inter',
];

const exportModel = ref<DeckExportModel | null>(null);
const exportPages = ref<ExportPage[]>([]);
const exportStack = ref<HTMLElement | null>(null);

const exportResolvers: DeckExportResolvers = {
  category: (id) => {
    const def = id ? getListCategory(id) : undefined;
    return id && def
      ? { title: categoryLabelOrOther(id), emoji: def.emoji, color: def.color }
      : { title: categoryLabelOrOther(null), emoji: '📁', color: CATEGORY_FALLBACK_TINT };
  },
  name: cardName,
  done: cardDone,
  emoji: cardEmoji,
  // The sheet prints the child's name ("Mia") beside the pill, not "for Mia".
  partLabel: (card, part) =>
    card.splitMode === 'child'
      ? getMemberName(part.key, '')
      : card.splitMode === 'label'
        ? (part.label ?? '')
        : '',
  member: resolveMember,
};

const exportDate = computed(() =>
  formatUiDate(today.value, translationStore.currentLanguage, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
);
function pageLabel(index: number): string {
  const total = exportPages.value.length;
  return total > 1 ? fillTemplate(t('whoOwnsWhat.export.page'), { page: index + 1, total }) : '';
}

const {
  exportMounting,
  exportingFormat,
  run: runExport,
} = useSheetExportRunner({
  surface: 'deck-export',
  perfName: 'deck-export',
  build: () => {
    const model = buildExportBlocks(store.viewerCards, exportResolvers);
    exportModel.value = model;
    exportPages.value = paginateExport(model.blocks);
  },
  el: () => exportStack.value,
  pageEls: () =>
    Array.from(exportStack.value?.querySelectorAll<HTMLElement>('[data-export-page]') ?? []),
  filename: () => `beanies-who-owns-what-${today.value}`,
  kind: { image: 'responsibility-deck-png', pdf: 'responsibility-deck-pdf' },
  shareTitle: () => t('whoOwnsWhat.export.shareTitle'),
  failedKey: 'whoOwnsWhat.export.failed',
  failedHelpKey: 'whoOwnsWhat.export.failedHelp',
  fonts: DECK_EXPORT_FONTS,
});

function seeSkipped(): void {
  deckFilter.value = 'skipped';
  view.value = 'deck';
}

function browseDeck(): void {
  deckFilter.value = null;
  view.value = 'deck';
}

async function chooseRhythm(): Promise<void> {
  const choice = await confirmChoice({
    variant: 'info',
    title: 'whoOwnsWhat.rhythm.title',
    message: 'whoOwnsWhat.rhythm.message',
    confirmLabel: 'action.save',
    choices: RHYTHMS.map((w) => ({ id: String(w), label: t(RHYTHM_LABELS[w]) })),
    defaultChoice: String(store.rhythmWeeks),
  });
  if (choice === null) return;
  const weeks = RHYTHMS.find((w) => String(w) === choice);
  if (weeks === undefined || weeks === store.rhythmWeeks) return;
  if (await store.setRhythm(weeks)) showToast('success', t('whoOwnsWhat.rhythm.saved'));
}

/** Requirement 15: the keep / clear choice appears only when the family has made cards. */
async function restoreDefaults(): Promise<void> {
  const custom = store.customCount;
  const choice = await confirmChoice({
    variant: 'danger',
    title: 'whoOwnsWhat.restore.title',
    message: 'whoOwnsWhat.restore.message',
    confirmLabel: 'whoOwnsWhat.restore.confirm',
    choices: custom
      ? [
          {
            id: 'keep',
            label: fillTemplate(t('whoOwnsWhat.restore.keepCustom'), { count: custom }),
          },
          { id: 'clear', label: t('whoOwnsWhat.restore.clearCustom') },
        ]
      : undefined,
    defaultChoice: 'keep',
  });
  if (choice === null) return;
  if (await store.restoreDefaults({ keepCustom: choice !== 'clear' })) {
    deckFilter.value = null;
    view.value = 'overview';
  }
}
</script>

<template>
  <div
    v-if="canViewWhoOwnsWhat"
    class="space-y-6"
    :class="{ 'flex min-h-full flex-col': fillsHeight }"
  >
    <!-- Header (md+). Phones drop this decorative tagline row; its ＋ and ⋯ move into the
         controls row below, so the view switch and the actions share one row. -->
    <div v-if="!isMobile" class="flex items-start justify-between gap-3">
      <PageWelcomeSubtitle :text="t('whoOwnsWhat.welcomeSubtitle')" />
      <div class="flex shrink-0 items-center gap-2">
        <AddEntityButton
          v-if="canDeal"
          :label="t('whoOwnsWhat.addCard')"
          compact
          data-testid="who-owns-what-add"
          @click="newCard"
        />
        <!-- Every ⋯ item is a dealer's: a child gets no menu at all, never an empty one. -->
        <OverflowMenu v-if="menuItems.length" :items="menuItems" @select="onMenu" />
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-3">
      <TogglePillGroup
        :model-value="view"
        :options="viewOptions"
        data-testid="who-owns-what-views"
        @update:model-value="setView"
      />
      <div class="flex flex-wrap items-center gap-2">
        <!-- md+: the Deal view's layout (card by card, the default, or the board). A layout
             control, drawn apart from the tabs on the left. -->
        <template v-if="view === 'deal' && canDeal && !isMobile">
          <DealModeSwitch
            :model-value="showBoard ? 'board' : 'pile'"
            @update:model-value="setDealMode"
          />
          <span
            v-if="hasKept"
            class="dark:bg-line mx-1 h-7 w-px bg-[var(--color-border)]"
            aria-hidden="true"
          />
        </template>
        <!-- Phones: the header's ＋, in the order toggle, ＋, Share, ⋯ (v-if, never
             CSS-hidden, so only one copy is ever mounted). -->
        <AddEntityButton
          v-if="canDeal && isMobile"
          :label="t('whoOwnsWhat.addCard')"
          compact
          data-testid="who-owns-what-add"
          @click="newCard"
        />
        <!-- The fridge sheet's two conventional actions, as on the meal planner: on every
             view, since a family reaches for them wherever they are. Share = one PNG with
             every page stacked; Export = a PDF with one A4 page per sheet page (md+ only). -->
        <SheetExportActions
          v-if="hasKept"
          :exporting-format="exportingFormat"
          :share-label="t('whoOwnsWhat.menu.share')"
          testid="who-owns-what"
          @run="runExport"
        />
        <OverflowMenu v-if="isMobile && menuItems.length" :items="menuItems" @select="onMenu" />
      </div>
    </div>

    <!-- Overview -->
    <template v-if="view === 'overview'">
      <FirstDealEmptyState
        v-if="store.isLoaded && store.isFirstDeal"
        :total="store.viewerStats.total"
        :can-deal="canDeal"
        @start="openDeal({ scope: 'unsorted' })"
        @browse="browseDeck"
      />
      <DeckOverview
        v-else
        :can-deal="canDeal"
        @deal-waiting="openDeal({ scope: 'waiting' })"
        @deal-remaining="dealRemaining"
        @open-category="openCategory"
        @deal-card="openDeal({ scope: 'waiting', cardId: $event })"
        @see-skipped="seeSkipped"
        @open-card="openCard"
        @start-check-in="openCheckIn"
        @set-rhythm="chooseRhythm"
      />
    </template>

    <!-- Deal: card by card at every width, or the board at md+ by choice. Children see
         the cards still to deal, read-only. -->
    <section
      v-else-if="view === 'deal'"
      :class="{ 'flex min-h-[32rem] flex-1 basis-0 flex-col': fillsHeight }"
      data-testid="who-owns-what-deal"
    >
      <template v-if="canDeal">
        <DealBoard v-if="showBoard" @open="openCard" @edit="editCard" @new-card="newCard" />
        <DealPile
          v-else
          :key="pileKey"
          :scope="pileScope"
          :start-card-id="dealRequest?.cardId"
          @split="editCard"
          @overview="view = 'overview'"
          @deal-waiting="openDeal({ scope: 'waiting' })"
        />
      </template>
      <DeckGrid v-else :cards="toDeal" :filter="null" :show-pills="false" @open="openCard" />
    </section>

    <!-- Deck -->
    <DeckGrid
      v-else
      ref="deckGrid"
      v-model:filter="deckFilter"
      :cards="store.viewerCards"
      :can-edit="canDeal"
      @open="openCard"
    />

    <!-- Drawers: mounted unconditionally, never `v-if`-gated (useFormModal seeds on open). -->
    <CardViewDrawer
      :open="!!viewing"
      :card-id="viewing?.cardId ?? null"
      :sequence="viewing?.sequence ?? null"
      :can-edit="canDeal"
      @close="viewing = null"
      @navigate="navigateCard"
      @edit="editCard"
    />
    <CardEditDrawer :open="editOpen" :card-id="editCardId" @close="closeEdit" />
    <CheckInDrawer
      :open="checkInOpen"
      @close="checkInOpen = false"
      @deal-remaining="dealRemainingFromCheckIn"
    />

    <!-- Off-screen fridge sheet: rendered declaratively so it inherits Pinia / i18n; one
         ExportSheet per page (the PDF's pages), stacked (the Share PNG). Unmounted by
         useSheetExportRunner's `finally`, so a thrown error can never leak it. Light only. -->
    <div v-if="exportMounting" class="export-host" aria-hidden="true">
      <div ref="exportStack" class="export-stack">
        <ExportSheet
          v-for="(page, i) in exportPages"
          :key="i"
          data-export-page
          :heading="t('whoOwnsWhat.export.heading')"
          :accent="i === 0 ? t('whoOwnsWhat.export.accent') : ''"
          :date-label="t('whoOwnsWhat.export.dealtAsOf')"
          :date-range="exportDate"
          :page-label="pageLabel(i)"
          :compact="i > 0"
          :tagline="t('app.tagline')"
        >
          <ResponsibilityExportBody
            :page="page"
            :continued-label="t('whoOwnsWhat.export.continued')"
          />
          <template #legend>
            <ExportPeopleLegend
              v-if="exportModel"
              :label="t('whoOwnsWhat.export.holders')"
              :people="exportModel.people"
              :hint="exportModel.hasWriteIn ? t('whoOwnsWhat.export.writeIn') : ''"
            />
          </template>
        </ExportSheet>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Off-screen host for the fridge sheet: in the layout (so fonts and images load and it has
   real dimensions to rasterise) but far off-screen and out of the a11y tree. Mirrors
   MealPlannerPage. */
.export-host {
  left: -99999px;
  pointer-events: none;
  position: fixed;
  top: 0;
}

.export-stack {
  background: #f8f9fa;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
</style>
