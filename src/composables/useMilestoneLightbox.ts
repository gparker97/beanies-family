/**
 * Lightbox state controller for milestone photo viewing.
 *
 * **Module-level singleton** — same pattern as `useQuickAdd`. The state
 * (`isOpen`, `photoIds`) lives at module scope so any deeply-nested
 * component can call `openFor(m)` without prop-drilling, and the page
 * mounts a single `<PhotoViewer>` bound to that shared state.
 *
 * Used by every surface that renders milestones with photo thumbnails
 * (FamilyTimelinePage, BeanMilestonesTab, FamilyScrapbookPage spreads).
 * `openFor(m)` is a no-op when the milestone has no photos so callers
 * don't need to gate it themselves.
 *
 * The viewer opens on the milestone's cover picture (`initialIndex`), the one its thumbnail
 * shows, not on its first attachment, which may be a document.
 */
import { ref } from 'vue';
import { usePhotoStore } from '@/stores/photoStore';
import { viewerIndexOf } from '@/utils/attachmentKind';
import type { Milestone, UUID } from '@/types/models';

const isOpen = ref(false);
const photoIds = ref<UUID[]>([]);
const initialIndex = ref(0);

function openFor(m: Milestone): void {
  const ids = m.photoIds ?? [];
  if (ids.length === 0) return;
  photoIds.value = [...ids];
  // Open on the cover only when it can be drawn; a cover whose record has not arrived
  // would open the viewer on a blank slide, so fall back to the first attachment.
  const store = usePhotoStore();
  const cover = store.coverPhotoId(ids);
  initialIndex.value = cover && store.getPublicUrl(cover, 'full') ? viewerIndexOf(ids, cover) : 0;
  isOpen.value = true;
}

function close(): void {
  isOpen.value = false;
}

export function useMilestoneLightbox() {
  return { isOpen, photoIds, initialIndex, openFor, close };
}
