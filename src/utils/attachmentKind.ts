/**
 * Single source of truth for discriminating attachment kinds.
 *
 * The `PhotoAttachment` record (src/types/models.ts) holds any allowed attachment file:
 * images, PDFs and the other documents the attachment file policy admits
 * (`utils/attachmentFilePolicy.ts`). Every image-vs-other branch in the app (photoStore's
 * compress-vs-passthrough, the media components, the viewer's Replace-button visibility, the
 * cover-picture consumers, the delivery kind) MUST go through this file rather than
 * re-deriving from a raw `mime` string per site. A new kind is added here and nowhere else.
 *
 * `'pdf'` means "has an inline preview" (pdf.js), not a storage distinction: a PDF and a Word
 * file are stored the same way.
 */
import type { PhotoAttachment, UUID } from '@/types/models';
import type { FileKind } from '@/utils/deliverFile';

/** Alias so new (travel-facing) code can read honestly without renaming the storage type. */
export type Attachment = PhotoAttachment;

export type AttachmentKind = 'image' | 'pdf' | 'document';

export const PDF_MIME = 'application/pdf';

/**
 * Classify an attachment by its MIME type:
 *   - `application/pdf` is `'pdf'`;
 *   - a missing or empty mime, or any `image/*`, is `'image'` (the historical default: every
 *     record written before PDFs is an image);
 *   - anything else is `'document'`. An unknown mime is NEVER an image, so a type a future
 *     build admits is shown as a file tile here, not loaded as a picture.
 */
export function attachmentKind(a: Pick<PhotoAttachment, 'mime'>): AttachmentKind {
  const mime = a.mime;
  if (mime === PDF_MIME) return 'pdf';
  if (!mime || mime.startsWith('image/')) return 'image';
  return 'document';
}

export function isPdf(a: Pick<PhotoAttachment, 'mime'>): boolean {
  return attachmentKind(a) === 'pdf';
}

export function isImage(a: Pick<PhotoAttachment, 'mime'>): boolean {
  return attachmentKind(a) === 'image';
}

/** The `deliverFile` kind for saving this attachment: the only mapping to `FileKind`. */
export function deliveryKind(
  a: Pick<PhotoAttachment, 'mime'>
): Extract<FileKind, 'photo' | 'document'> {
  return isImage(a) ? 'photo' : 'document';
}

/**
 * The first id in `ids` that can be shown as a picture: its record is an image, or it has no
 * record yet (an upload still syncing in counts as an image, as it always has). Pure over a
 * plain map so it is testable without Pinia; `photoStore.coverPhotoId` wraps it.
 */
export function firstImageId(
  ids: readonly UUID[] | null | undefined,
  photos: Readonly<Record<UUID, Pick<PhotoAttachment, 'mime' | 'deletedAt'> | undefined>>
): UUID | null {
  for (const id of ids ?? []) {
    const record = photos[id];
    // A removed (tombstoned) picture is never the cover: it cannot be drawn.
    if (!record || (isImage(record) && !record.deletedAt)) return id;
  }
  return null;
}

/**
 * The first id whose live record is NOT a picture (a PDF or other document), or null. Used
 * to keep a document reachable as a tile wherever no cover picture can be drawn.
 */
export function firstDocumentId(
  ids: readonly UUID[] | null | undefined,
  photos: Readonly<Record<UUID, Pick<PhotoAttachment, 'mime' | 'deletedAt'> | undefined>>
): UUID | null {
  for (const id of ids ?? []) {
    const record = photos[id];
    if (record && !record.deletedAt && !isImage(record)) return id;
  }
  return null;
}

/**
 * Where a viewer over `ids` opens to show `id` (the cover picture, or the tapped attachment):
 * its index, or 0 when `id` is null or not in the list. The one id-to-index rule, so every
 * lightbox opens on the picture its thumbnail showed rather than on the first attachment.
 */
export function viewerIndexOf(ids: readonly UUID[], id: UUID | null | undefined): number {
  return id ? Math.max(0, ids.indexOf(id)) : 0;
}
