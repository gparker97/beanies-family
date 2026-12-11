/**
 * Entity-agnostic photo attachment composable.
 *
 * Wraps photoStore + checks max-count and the attachment file policy
 * (`utils/attachmentFilePolicy.ts`: photos, PDFs and common documents) for any
 * entity that has a `photoIds?: UUID[]` field. Views pass the entity's collection
 * name, id, and current photoIds; the composable returns a reactive list
 * of attached photos (merged with in-flight queued uploads) plus
 * `add` / `remove` actions.
 *
 * Usage:
 *   const { photos, pending, add, remove, canAdd, atCap } = usePhotos({
 *     collection: 'activities',
 *     entityId: computed(() => props.activity.id),
 *     photoIds: computed(() => props.activity.photoIds ?? []),
 *   });
 */
import { computed, ref, type ComputedRef, type Ref, unref } from 'vue';
import { usePhotoStore, QueueWriteFailedError } from '@/stores/photoStore';
import { useToast } from '@/composables/useToast';
import { useTranslation } from '@/composables/useTranslation';
import type { PhotoAttachment, UUID } from '@/types/models';
import type { QueuedPhotoUpload } from '@/services/sync/photoUploadQueue';
import { trackFeature } from '@/services/analytics/plausible';
import { logEvent } from '@/services/telemetry/logEvent';
import { reportError } from '@/utils/errorReporter';
import { attachmentKind, type AttachmentKind } from '@/utils/attachmentKind';
import { ReadOnlyError } from '@/services/automerge/worker/writeGate';
import {
  AttachmentRejectedError,
  classifyAttachmentFile,
  rejectionMessage,
  type RejectReason,
} from '@/utils/attachmentFilePolicy';

export const MAX_PHOTOS_PER_SET = 4;

export interface UsePhotosOptions {
  /** The Automerge collection name the entity lives in, e.g. 'activities'. */
  collection: string;
  /** The entity's UUID. May be reactive. */
  entityId: Ref<UUID> | ComputedRef<UUID> | UUID;
  /** The entity's current `photoIds` array. May be reactive. */
  photoIds: Ref<UUID[]> | ComputedRef<UUID[]> | UUID[];
  /** Who is attaching (for `PhotoAttachment.createdBy`). */
  currentMemberId?: Ref<UUID | undefined> | ComputedRef<UUID | undefined> | UUID | undefined;
  /**
   * Called when the entity's photoIds should change (new IDs appended on add,
   * specific ID removed on remove). Integration plans pass the entity store's
   * update function here, e.g. `(ids) => activityStore.update(entity.id, { photoIds: ids })`.
   */
  updatePhotoIds: (ids: UUID[]) => void | Promise<unknown>;
  /**
   * Per-entity cap override. Defaults to MAX_PHOTOS_PER_SET (4).
   * Medication bottles and cook-log dish snaps pass `max: 1`.
   * Avatar uploads bypass this composable entirely via a dedicated
   * `photoStore.addAvatarPhoto` path (different compression profile).
   */
  max?: number;
}

export interface UsePhotosReturn {
  /** Photos attached to this entity (tombstones filtered out). */
  photos: ComputedRef<PhotoAttachment[]>;
  /** Queued uploads for this entity that haven't finished yet. */
  pending: ComputedRef<QueuedPhotoUpload[]>;
  /** Whether more photos can be added right now (count under cap + cloud on). */
  canAdd: ComputedRef<boolean>;
  /** True when the set is full (helps the UI disable the add control). */
  atCap: ComputedRef<boolean>;
  /**
   * Number of in-flight online uploads from this composable instance.
   * UI surfaces render a spinner tile per in-flight upload so the user
   * sees feedback during the compress + Drive round-trip (2–5s).
   */
  uploading: Ref<number>;
  /** Attach one or more files (files come from useFilePicker / useFileDrop). */
  add: (files: File[]) => Promise<UUID[]>;
  /**
   * Drop the photo from this entity, then tombstone it ONLY if no other host still
   * references it (`photoStore.markDeleted` checks). Resolves once both have been attempted.
   */
  remove: (photoId: UUID) => Promise<void>;
}

export function usePhotos(options: UsePhotosOptions): UsePhotosReturn {
  const store = usePhotoStore();
  const { showToast } = useToast();
  const { t } = useTranslation();

  const photos = computed<PhotoAttachment[]>(() => {
    const ids = unref(options.photoIds) ?? [];
    const byId = store.photos;
    return ids.map((id) => byId[id]).filter((p): p is PhotoAttachment => !!p && !p.deletedAt);
  });

  const pending = computed<QueuedPhotoUpload[]>(() => {
    return store.pendingUploadsFor(options.collection, unref(options.entityId));
  });

  const max = computed(() => options.max ?? MAX_PHOTOS_PER_SET);
  const uploading = ref(0);

  // Use the raw photoIds length (not resolved photo count) so the cap
  // logic counts "slots the user has filled" consistently — even for IDs
  // whose Automerge record hasn't synced yet.
  const totalCount = computed(() => (unref(options.photoIds) ?? []).length + pending.value.length);
  const atCap = computed(() => totalCount.value >= max.value);
  const canAdd = computed(() => store.photosEnabled && !atCap.value);

  /**
   * One `rejected` event per refusal reason in the batch (with its count), and one toast per
   * distinct message (`type` and `gated` share one). A file that could not be read is also
   * reported as a warning with its error.
   */
  function reportRefusals(refused: Map<RejectReason, { count: number; error?: unknown }>): void {
    const shown = new Set<string>();
    for (const [reason, { count, error }] of refused) {
      logEvent({
        level: 'info',
        surface: 'photo-upload',
        message: 'attachment refused by the file policy',
        context: { action: 'rejected', detail: reason, count },
        ...(error !== undefined ? { error } : {}),
      });
      if (reason === 'unreadable') {
        reportError({
          surface: 'photo-upload',
          message: 'a picked attachment could not be read',
          severity: 'warning',
          error,
          context: { action: 'unreadable', count },
        });
      }
      const message = rejectionMessage(reason, t);
      if (!shown.has(message)) {
        shown.add(message);
        showToast('warning', message);
      }
    }
  }

  async function add(files: File[]): Promise<UUID[]> {
    if (!store.photosEnabled) {
      showToast('warning', t('photos.cloudRequired'));
      return [];
    }
    const remainingSlots = max.value - totalCount.value;
    if (remainingSlots <= 0) {
      // Match the inline hint's copy — singular for max=1, interpolated
      // "up to N" otherwise. Same strings as PhotoAttachments.
      const msg =
        max.value === 1
          ? t('photos.maxReached.one')
          : t('photos.maxReached.n').replace('{n}', String(max.value));
      showToast('info', msg);
      return [];
    }

    // One policy call per file, used here only to fill the free slots and to group the
    // refusals into one toast per reason. `photoStore.addPhoto` classifies again (it is the
    // gate every caller passes); the second 4 KB read is negligible.
    const accepted: Array<{ file: File; kind: AttachmentKind }> = [];
    const refused = new Map<RejectReason, { count: number; error?: unknown }>();
    for (const file of files) {
      const verdict = await classifyAttachmentFile(file);
      if (verdict.ok) {
        accepted.push({ file, kind: attachmentKind({ mime: verdict.mime }) });
      } else {
        const tally = refused.get(verdict.reason) ?? { count: 0 };
        tally.count += 1;
        tally.error ??= verdict.error;
        refused.set(verdict.reason, tally);
      }
      if (accepted.length >= remainingSlots) break;
    }
    reportRefusals(refused);

    const createdBy = unref(options.currentMemberId);
    const entityId = unref(options.entityId);
    const completedIds: UUID[] = [];
    const queuedIds: UUID[] = [];
    // Bump the in-flight counter once per accepted file BEFORE any
    // awaits so the UI spinner tiles render immediately. Decrement
    // happens per file in the loop below regardless of success.
    uploading.value += accepted.length;
    // Read-only: the first refusal has already toasted and logged; the rest of the batch is not
    // attempted (one message, never one per file). `continue` inside the `try` still runs the
    // `finally`, so the spinner count unwinds.
    let refusedReadOnly = false;
    for (const { file, kind } of accepted) {
      try {
        if (refusedReadOnly) continue;
        const result = await store.addPhoto(file, options.collection, entityId, createdBy);
        if (result.status === 'completed') {
          completedIds.push(result.photoId);
        } else {
          queuedIds.push(result.photoId);
        }
      } catch (e) {
        if (e instanceof ReadOnlyError) {
          // The gate spoke (one info toast, one `read-only-gate blocked` event). Nothing more.
          refusedReadOnly = true;
          continue;
        }
        if (e instanceof AttachmentRejectedError) {
          // The store refused it after our own check passed (the write gate closed between
          // the two reads). It already logged `rejected`; only tell the person.
          showToast('warning', rejectionMessage(e.reason, t));
          continue;
        }
        // Promoted to console.error (was warn): a user-impacting upload
        // failure deserves error-level logging alongside the toast.
        console.error('[usePhotos] addPhoto failed:', e);
        const errorOptions = {
          surface: 'photo-upload',
          context: { action: 'upload-failed', kind },
          error: e,
        };
        if (e instanceof QueueWriteFailedError) {
          // Drive failed AND the queue couldn't save the upload for later —
          // the file is genuinely lost. Distinct copy from the generic failure
          // so users know "we couldn't even keep it for retry" vs a transient
          // upload error that may succeed on retry.
          showToast('error', t('photos.queueFailed'), undefined, errorOptions);
        } else {
          showToast('error', t('photos.uploadFailed'), undefined, errorOptions);
        }
      } finally {
        uploading.value = Math.max(0, uploading.value - 1);
      }
    }

    // Completed uploads are appended to entity.photoIds inside photoStore
    // via `attachPhotoToEntity`, which keeps the Automerge doc itself
    // correct. But the form modals that host this composable keep their
    // own local `photoIds` ref (so the Save handler knows what to
    // persist), and that ref needs to see the new id too — otherwise
    // the just-uploaded photo doesn't render in the drawer until the
    // user closes and reopens it. Emit the refreshed ids back to the
    // caller whenever at least one completed upload succeeded. Queued
    // uploads skip this (no Automerge record yet — queue entry renders
    // via `pending` instead).
    // #71: adoption is counted HERE — at the user-initiated caller, ONCE per
    // batch, and only for uploads that genuinely landed.
    //   - Once per batch, because every other feature emits one event per
    //     created entity; per-file would over-weight `photo` by batch size in a
    //     panel that ranks features against each other.
    //   - Only on `completed`, because a queued upload may never flush (the
    //     queue has a soft cap and can throw `QueueWriteFailedError`).
    //   - Via `trackFeature`, so the feature name is checked against the
    //     `FeatureName` union — a raw `track()` takes an unchecked string, and a
    //     later 'photos'/'Photo' typo would silently split the breakdown in two.
    trackFeature(completedIds.length > 0 ? completedIds : null, 'photo');

    if (completedIds.length > 0) {
      const currentIds = unref(options.photoIds) ?? [];
      // De-dupe in case a caller round-trips this back to the doc.
      const merged = [...currentIds];
      for (const id of completedIds) {
        if (!merged.includes(id)) merged.push(id);
      }
      options.updatePhotoIds(merged);
    }

    // Queued uploads (covers BOTH offline-original AND online-fallback paths
    // — same outcome from the user's POV). The `pending` reactive list
    // renders these as placeholder tiles; the queue flushes them when
    // conditions permit. One info toast covers both cases.
    if (queuedIds.length > 0) {
      showToast('info', t('photos.queuedOffline'));
      if (totalCount.value + queuedIds.length >= store.QUEUE_SOFT_CAP) {
        showToast('warning', t('photos.queueAtCap'));
      }
    }

    return [...completedIds, ...queuedIds];
  }

  async function remove(photoId: UUID): Promise<void> {
    // Detach FIRST (the tile disappears immediately), and only then ask the store to
    // tombstone: it writes `deletedAt` solely when no host references the id any more, so a
    // photo shared with another entity survives this removal. A failed host update (the
    // binding rolls it back) leaves the reference in the doc and the tombstone is refused.
    const currentIds = unref(options.photoIds) ?? [];
    await options.updatePhotoIds(currentIds.filter((id) => id !== photoId));
    await store.markDeleted(photoId);
  }

  return { photos, pending, canAdd, atCap, uploading, add, remove };
}
