/**
 * The ONE attachment file policy: which files may be attached to an entity (activities,
 * recipes, milestones, medications, cook logs, trips), how big they may be, and what they are
 * stored as.
 *
 * Every reader of the policy derives from the two tables below: the file picker's `accept`
 * list, `usePhotos`' batch filter, `photoStore.addPhoto` (the one gate every caller passes),
 * the tile's type label and the saved file's name. Adding a document type is exactly one row
 * in `DOCUMENT_TYPES`.
 *
 * A file is accepted on what it IS, not what it is called: the extension (or, failing that,
 * the declared type) must name a row AND the first bytes must match that row's container
 * family (`SIGNATURES` in `sniffFileType.ts`). The stored type is always the row's canonical
 * mime, never `file.type`.
 *
 * `AI_PICKER_ACCEPT` / `isAiPickerAcceptedFile` (`constants/aiDocumentPicker.ts`) are a
 * different policy (what the AI reader can read) and stay separate.
 *
 * Pure apart from the reads it needs: the file's first bytes, and the persisted update floor
 * for the document write gate.
 */
import type { PhotoAttachment } from '@/types/models';
import type { UIStringKey } from '@/services/translation/uiStrings';
import { DOCUMENTS_READ_SINCE } from '@/constants/appVersion';
import { floorVerdict } from '@/services/appUpdate/updateFloorStore';
import { fillTemplate } from '@/utils/fillTemplate';
import { isImage, PDF_MIME } from '@/utils/attachmentKind';
import {
  readHead,
  sniffFileType,
  SIGNATURE_HEAD_BYTES,
  SIGNATURES,
  type SignatureFamily,
} from '@/utils/sniffFileType';

// --- Tables ---------------------------------------------------------------

export interface ImageTypeRow {
  mime: string;
  /** Lower-case, no dot. The first is the canonical one. */
  exts: readonly string[];
}

/**
 * The image types an attachment may be. Images are re-encoded to JPEG by `photoCompression`
 * before storage, so the list costs nothing downstream; it is matched by declared mime OR by
 * extension (an iPhone HEIC often arrives with an empty type).
 *
 * ⚠️ MUST STAY IN STEP WITH `sniffImageType` IN THE CONTENT-FETCH LAMBDA (#86).
 *
 * `avif` and `gif` were added when the Lambda learned to fetch them. Widening one side alone
 * is worse than widening neither: the server happily returns a 3MB AVIF, the client names the
 * File `dish-<id>.avif`, this gate rejects it, and the family gets an invalid-type toast
 * seconds after saving a recipe they never attached a file to. Every dish photo from a
 * Cloudflare-Images or Next.js-optimizer blog would have been lost that way, which is the
 * exact population the format widening existed to rescue.
 */
export const IMAGE_TYPES: readonly ImageTypeRow[] = [
  { mime: 'image/jpeg', exts: ['jpg', 'jpeg'] },
  { mime: 'image/png', exts: ['png'] },
  { mime: 'image/webp', exts: ['webp'] },
  { mime: 'image/heic', exts: ['heic'] },
  { mime: 'image/heif', exts: ['heif'] },
  { mime: 'image/avif', exts: ['avif'] },
  { mime: 'image/gif', exts: ['gif'] },
];

export interface DocumentTypeRow {
  /** Lower-case, no dot. Unique across the table. */
  ext: string;
  /** The canonical type the file is stored and delivered as. Unique across the table. */
  mime: string;
  /** The container family its first bytes must match. */
  family: SignatureFamily;
  /** The short type shown on the file tile. A format name, not translated. */
  label: string;
}

/** The documents an attachment may be. One row per allowed extension; PDF is an ordinary row. */
export const DOCUMENT_TYPES: readonly DocumentTypeRow[] = [
  { ext: 'pdf', mime: PDF_MIME, family: 'pdf', label: 'PDF' },
  { ext: 'doc', mime: 'application/msword', family: 'ole', label: 'DOC' },
  {
    ext: 'docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    family: 'zip',
    label: 'DOCX',
  },
  { ext: 'xls', mime: 'application/vnd.ms-excel', family: 'ole', label: 'XLS' },
  {
    ext: 'xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    family: 'zip',
    label: 'XLSX',
  },
  { ext: 'ppt', mime: 'application/vnd.ms-powerpoint', family: 'ole', label: 'PPT' },
  {
    ext: 'pptx',
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    family: 'zip',
    label: 'PPTX',
  },
  { ext: 'odt', mime: 'application/vnd.oasis.opendocument.text', family: 'zip', label: 'ODT' },
  {
    ext: 'ods',
    mime: 'application/vnd.oasis.opendocument.spreadsheet',
    family: 'zip',
    label: 'ODS',
  },
  {
    ext: 'odp',
    mime: 'application/vnd.oasis.opendocument.presentation',
    family: 'zip',
    label: 'ODP',
  },
  { ext: 'pages', mime: 'application/vnd.apple.pages', family: 'zip', label: 'PAGES' },
  { ext: 'numbers', mime: 'application/vnd.apple.numbers', family: 'zip', label: 'NUMBERS' },
  { ext: 'key', mime: 'application/vnd.apple.keynote', family: 'zip', label: 'KEY' },
  { ext: 'rtf', mime: 'application/rtf', family: 'rtf', label: 'RTF' },
  { ext: 'txt', mime: 'text/plain', family: 'text', label: 'TXT' },
  { ext: 'csv', mime: 'text/csv', family: 'text', label: 'CSV' },
];

/**
 * Per-file cap for anything that is not an image (images are compressed and have no byte cap).
 *
 * 25 MB because the AI travel import already attaches the PDFs it read at up to
 * `AI_PICKER_MAX_BYTES` through the same store path; a unit test pins
 * `ATTACHMENT_MAX_BYTES >= AI_PICKER_MAX_BYTES`. It must not exceed `photoStore`'s 32 MB blob
 * cache without revisiting that cache.
 */
export const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;

/** `ATTACHMENT_MAX_BYTES` in whole MB, for the `{mb}` token of `photos.fileTooLarge`. */
export const ATTACHMENT_MAX_MB = Math.floor(ATTACHMENT_MAX_BYTES / (1024 * 1024));

/**
 * The file picker's accept list (`.join(',')` it for an `<input accept>`). Every document
 * extension AND its mime, because a bare mime list hides PDFs in some pickers
 * (`aiDocumentPicker.ts`). The camera picker keeps its own `image/*`.
 */
export const ATTACHMENT_ACCEPT: readonly string[] = [
  'image/*',
  '.heic',
  '.heif',
  ...DOCUMENT_TYPES.flatMap((row) => [`.${row.ext}`, row.mime]),
];

// --- Refusals -------------------------------------------------------------

/**
 * Why a file was refused. `'gated'` is a non-PDF document refused only because the document
 * write gate is closed; it shows the same message as `'type'`, and exists so telemetry can
 * measure the wait.
 */
export type RejectReason = 'empty' | 'type' | 'size' | 'unreadable' | 'gated';

/** The one mapping from a refusal reason to its message. No caller switches on the reason. */
export const REJECTION_STRING: Record<RejectReason, UIStringKey> = {
  empty: 'photos.fileEmpty',
  type: 'photos.invalidType',
  gated: 'photos.invalidType',
  size: 'photos.fileTooLarge',
  unreadable: 'photos.uploadFailed',
};

/** The user-facing message for a refusal, with its tokens filled. */
export function rejectionMessage(reason: RejectReason, t: (key: UIStringKey) => string): string {
  return fillTemplate(t(REJECTION_STRING[reason]), { mb: ATTACHMENT_MAX_MB });
}

/**
 * Thrown by `photoStore.addPhoto` when the file is refused by this policy. The store logs the
 * `rejected` event before throwing; a caller that catches it shows `rejectionMessage(reason)`
 * and does not log the refusal again.
 */
export class AttachmentRejectedError extends Error {
  readonly reason: RejectReason;
  readonly cause?: unknown;
  constructor(reason: RejectReason, cause?: unknown) {
    super(`attachment refused: ${reason}`);
    this.name = 'AttachmentRejectedError';
    this.reason = reason;
    this.cause = cause;
  }
}

// --- Classification -------------------------------------------------------

export type Classified =
  { ok: true; mime: string; ext: string } | { ok: false; reason: RejectReason; error?: unknown };

/**
 * The document write gate. A build before `DOCUMENTS_READ_SINCE` offers "Replace photo" on a
 * document it cannot show, which can destroy it, so non-PDF documents are written only once
 * the update floor is at or above that version.
 *
 * ⚠️ FAIL CLOSED: no persisted floor, or one that cannot be compared, is closed. Recomputed
 * from the persisted floor on every call (`floorVerdict`), never cached.
 */
export function isDocumentWriteGateOpen(): boolean {
  return floorVerdict(DOCUMENTS_READ_SINCE) === 'open';
}

/** The lower-case extension after the last dot, or `''` when the name has none. */
function extensionOf(name: string | undefined): string {
  if (!name) return '';
  const dot = name.lastIndexOf('.');
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : '';
}

function imageRowFor(file: File, ext: string): ImageTypeRow | undefined {
  return (
    IMAGE_TYPES.find((row) => row.mime === file.type) ??
    (ext ? IMAGE_TYPES.find((row) => row.exts.includes(ext)) : undefined)
  );
}

const UNTYPED = new Set(['', 'application/octet-stream']);

/**
 * Decide whether `file` may be attached and what it is stored as. Checked in this order:
 *   1. size 0 is `empty` (every kind);
 *   2. an image by `IMAGE_TYPES` (declared mime or extension) is ok with that row's mime;
 *   3. a `DOCUMENT_TYPES` row by extension, else by a declared mime equal to a row's
 *      canonical mime; failing both, a file declared untyped (`''` or
 *      `application/octet-stream`, as Android's picker does) is sniffed with `sniffFileType`
 *      and takes the row for what its bytes are: an image row (ok, as in 2) or a document
 *      row. Still no row is `type`;
 *   4. over `ATTACHMENT_MAX_BYTES` is `size`;
 *   5. first bytes that do not match the row's family are `type`; a failed read is
 *      `unreadable`;
 *   6. a non-PDF row while the write gate is closed is `gated`. Last, so `gated` counts only
 *      files that would otherwise have been accepted (the wait telemetry measures).
 */
export async function classifyAttachmentFile(file: File): Promise<Classified> {
  // 1.
  if (file.size === 0) return { ok: false, reason: 'empty' };

  // 2.
  const ext = extensionOf(file.name);
  const image = imageRowFor(file, ext);
  if (image) {
    return { ok: true, mime: image.mime, ext: image.exts.includes(ext) ? ext : image.exts[0]! };
  }

  // 3.
  let row =
    (ext ? DOCUMENT_TYPES.find((r) => r.ext === ext) : undefined) ??
    // A text row is never matched by declared type alone: its byte check proves nothing, so
    // `page.html` declared `text/plain` would otherwise be stored as a text file.
    DOCUMENT_TYPES.find((r) => r.mime === file.type && r.family !== 'text');
  if (!row && UNTYPED.has(file.type)) {
    let sniffed: Awaited<ReturnType<typeof sniffFileType>>;
    try {
      sniffed = await sniffFileType(file);
    } catch (error) {
      return { ok: false, reason: 'unreadable', error };
    }
    const sniffedImage = sniffed ? IMAGE_TYPES.find((r) => r.mime === sniffed) : undefined;
    if (sniffedImage) return { ok: true, mime: sniffedImage.mime, ext: sniffedImage.exts[0]! };
    row = sniffed ? DOCUMENT_TYPES.find((r) => r.mime === sniffed) : undefined;
  }
  if (!row) return { ok: false, reason: 'type' };

  // 4.
  if (file.size > ATTACHMENT_MAX_BYTES) return { ok: false, reason: 'size' };

  // 5.
  let head: Uint8Array;
  try {
    head = await readHead(file, SIGNATURE_HEAD_BYTES);
  } catch (error) {
    return { ok: false, reason: 'unreadable', error };
  }
  if (!SIGNATURES[row.family](head)) return { ok: false, reason: 'type' };

  // 6.
  if (row.family !== 'pdf' && !isDocumentWriteGateOpen()) return { ok: false, reason: 'gated' };
  return { ok: true, mime: row.mime, ext: row.ext };
}

// --- Display + delivery ---------------------------------------------------

/**
 * The short type for a document tile ("PDF", "DOCX"): from the stored `mime`, else the file
 * name's extension upper-cased, else `null`, which the caller renders as its translated
 * generic label.
 */
export function documentLabel(a: Pick<PhotoAttachment, 'mime' | 'fileName'>): string | null {
  const row = DOCUMENT_TYPES.find((r) => r.mime === a.mime);
  if (row) return row.label;
  const ext = extensionOf(a.fileName);
  return /^[a-z0-9]{1,5}$/.test(ext) ? ext.toUpperCase() : null;
}

/**
 * The extensions a stored mime may carry, canonical first; empty for a type neither table
 * knows. A missing mime is a historical image, and every stored image is a JPEG.
 */
function extensionsFor(mime: string | undefined): readonly string[] {
  if (!mime) return IMAGE_TYPES[0]!.exts;
  const doc = DOCUMENT_TYPES.find((r) => r.mime === mime);
  if (doc) return [doc.ext];
  return IMAGE_TYPES.find((r) => r.mime === mime)?.exts ?? [];
}

/**
 * The type a saved attachment is delivered as: its stored mime when one of the two tables
 * knows it, `image/jpeg` for a record with no mime (a historical image, and every stored
 * image is a JPEG), and `application/octet-stream` for anything else. A type neither table
 * knows is never handed on verbatim, because Android types a share by it.
 */
export function deliveryMime(a: Pick<PhotoAttachment, 'mime'>): string {
  if (!a.mime) return IMAGE_TYPES[0]!.mime;
  return extensionsFor(a.mime).length > 0 ? a.mime : 'application/octet-stream';
}

/**
 * The name a saved attachment gets: the original file name (or a `beanies-photo-<id>` /
 * `beanies-doc-<id>` fallback), forced to end in the canonical extension for its stored mime
 * (".pdf" is appended to a PDF accepted by declared type with no extension). A mime neither
 * table knows keeps the name as stored.
 */
export function attachmentFileName(a: Pick<PhotoAttachment, 'id' | 'mime' | 'fileName'>): string {
  const exts = extensionsFor(a.mime);
  const base = a.fileName?.trim() || `beanies-${isImage(a) ? 'photo' : 'doc'}-${a.id}`;
  if (exts.length === 0 || exts.includes(extensionOf(base))) return base;
  return `${base}.${exts[0]}`;
}
