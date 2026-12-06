// Decide what a file actually IS from its first bytes (#64).
//
// At the share boundary the declared MIME comes from another app — on Android it is whatever
// the sender's own ContentProvider reports — so trusting it means trusting an arbitrary
// third party about what we are about to send to the model. The inverse matters just as
// much: a provider that reports nothing gives `type: ''`, and a perfectly good JPEG would be
// rejected as unreadable on a technicality.
//
// Only the formats the readers actually accept are recognised. Anything else returns null,
// which the caller treats as "beanies cannot read that" — the honest answer.
//
// This file also holds the attachment signature families (`SIGNATURES`), which the attachment
// file policy (`attachmentFilePolicy.ts`) uses to check that a document's first bytes match the
// format its extension claims. One home for magic numbers; no second signature module.

/** Bytes needed to recognise every signature below. */
const SNIFF_BYTES = 16;

export type SniffedType =
  'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' | 'application/pdf';

/**
 * Read the leading bytes and return the real type, or null when it is not something the
 * readers accept.
 *
 * HEIC/HEIF are deliberately NOT sniffed: their `ftyp` box shares a container with formats
 * we do not accept, and the in-app pickers already hand HEIC through by declared type on
 * iOS. A HEIC arriving with a correct declared type is handled by the caller's fallback.
 */
export async function sniffFileType(file: File): Promise<SniffedType | null> {
  const head = await readHead(file, SNIFF_BYTES);
  if (head.length < 4) return null;

  const startsWith = (...bytes: number[]): boolean => startsWithBytes(head, bytes);

  if (startsWith(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (startsWith(0x25, 0x50, 0x44, 0x46)) return 'application/pdf'; // %PDF
  if (startsWith(0x47, 0x49, 0x46, 0x38)) return 'image/gif'; // GIF8
  // RIFF....WEBP
  if (startsWith(0x52, 0x49, 0x46, 0x46) && head[8] === 0x57 && head[9] === 0x45) {
    return 'image/webp';
  }
  return null;
}

/**
 * Return a File whose declared `type` matches its actual bytes.
 *
 * Sniffing only to accept-or-reject leaves the two halves disagreeing: acceptance used the
 * bytes while `isPdfFile` downstream still read `file.type`/the name, so a real PDF an
 * Android provider declared as `application/octet-stream` was accepted and then handed to
 * the image compressor. Re-stamping here means one answer is used everywhere.
 *
 * Returns the ORIGINAL file when the bytes are unrecognised (HEIC and friends), so the
 * declared type still governs those.
 */
export async function withSniffedType(file: File): Promise<File> {
  const sniffed = await sniffFileType(file).catch(() => null);
  if (!sniffed || sniffed === file.type) return file;
  const ext = sniffed === 'application/pdf' ? '.pdf' : `.${sniffed.split('/')[1]}`;
  const base = file.name.replace(/\.[^.]*$/, '') || 'shared';
  return new File([file], `${base}${ext}`, { type: sniffed });
}

/**
 * Read the first `n` bytes of a file (fewer when the file is shorter). The one place the
 * signature code does I/O; the matchers below are pure over the bytes it returns. Rejects
 * when the browser cannot read the file (a revoked picker grant, an evicted cloud file).
 */
export async function readHead(file: Blob, n: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, n).arrayBuffer());
}

function startsWithBytes(head: Uint8Array, bytes: readonly number[]): boolean {
  return head.length >= bytes.length && bytes.every((b, i) => head[i] === b);
}

/**
 * The container families an attachment document can be. `family` only joins the policy's
 * `DOCUMENT_TYPES` table to `SIGNATURES`; it never reaches telemetry or the UI.
 */
export type SignatureFamily = 'pdf' | 'zip' | 'ole' | 'rtf' | 'text';

/** Bytes `SIGNATURES` needs to decide every family (the text check scans this many). */
export const SIGNATURE_HEAD_BYTES = 4096;

/** How far into the file the PDF signature may start. */
const PDF_SCAN_BYTES = 1024;
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

/**
 * `%PDF-` within the first 1 KB (tolerates the few leading bytes some generators prepend).
 * Byte-compared, so there are no TextDecoder encoding-label pitfalls. Moved here from
 * `usePhotos.ts`, where it guarded the travel PDF path.
 */
export function looksLikePdf(head: Uint8Array): boolean {
  const end = Math.min(head.length, PDF_SCAN_BYTES);
  outer: for (let i = 0; i + PDF_SIGNATURE.length <= end; i++) {
    for (let j = 0; j < PDF_SIGNATURE.length; j++) {
      if (head[i + j] !== PDF_SIGNATURE[j]) continue outer;
    }
    return true;
  }
  return false;
}

/**
 * Plain text: no NUL byte in the first `SIGNATURE_HEAD_BYTES`. A UTF-16 byte-order mark
 * (`FF FE` / `FE FF`) is accepted as text outright, because UTF-16 text is full of NULs and a
 * Notepad "Unicode" `.txt` or an Excel Unicode `.csv` export is an ordinary document. Every
 * executable format (PE, ELF, Mach-O) carries NULs in its header, so it fails here.
 */
function looksLikeText(head: Uint8Array): boolean {
  if (startsWithBytes(head, [0xff, 0xfe]) || startsWithBytes(head, [0xfe, 0xff])) return true;
  const end = Math.min(head.length, SIGNATURE_HEAD_BYTES);
  for (let i = 0; i < end; i++) {
    if (head[i] === 0x00) return false;
  }
  return true;
}

/**
 * Does `head` (the first `SIGNATURE_HEAD_BYTES` of a file) belong to the family? An exhaustive
 * `Record`, so a new family cannot be added without its matcher.
 *
 * ⚠️ THIS PROVES THE CONTAINER, NOT THE CONTENT. Any zip passes `zip` and any OLE file passes
 * `ole`. That is safe only because attachments are delivered with their canonical type and
 * extension and never rendered or executed by the app.
 */
export const SIGNATURES: Record<SignatureFamily, (head: Uint8Array) => boolean> = {
  pdf: looksLikePdf,
  // PK\x03\x04: docx, xlsx, pptx, odt, ods, odp, pages, numbers, key.
  zip: (head) => startsWithBytes(head, [0x50, 0x4b, 0x03, 0x04]),
  // OLE2 compound file: doc, xls, ppt.
  ole: (head) => startsWithBytes(head, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
  // {\rtf
  rtf: (head) => startsWithBytes(head, [0x7b, 0x5c, 0x72, 0x74, 0x66]),
  text: looksLikeText,
};
