import { describe, it, expect, vi, beforeEach } from 'vitest';

const gate = vi.hoisted(() => ({ verdict: 'open' as 'open' | 'closed' | 'unknown' }));
vi.mock('@/services/appUpdate/updateFloorStore', () => ({
  floorVerdict: vi.fn(() => gate.verdict),
}));

import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_MAX_MB,
  AttachmentRejectedError,
  attachmentFileName,
  classifyAttachmentFile,
  deliveryMime,
  DOCUMENT_TYPES,
  documentLabel,
  IMAGE_TYPES,
  isDocumentWriteGateOpen,
  REJECTION_STRING,
  rejectionMessage,
  type DocumentTypeRow,
} from '../attachmentFilePolicy';
import { floorVerdict } from '@/services/appUpdate/updateFloorStore';
import { DOCUMENTS_READ_SINCE } from '@/constants/appVersion';
import { AI_PICKER_MAX_BYTES } from '@/constants/aiDocumentPicker';
import { attachmentKind } from '../attachmentKind';
import type { SignatureFamily } from '../sniffFileType';

const enc = (s: string): number[] => Array.from(new TextEncoder().encode(s));

/** First bytes that satisfy each family. */
const GOOD_HEAD: Record<SignatureFamily, number[]> = {
  pdf: enc('%PDF-1.7\n'),
  zip: [0x50, 0x4b, 0x03, 0x04, 0x14, 0x00],
  ole: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00],
  rtf: enc('{\\rtf1\\ansi hello}'),
  text: enc('date,amount\n2026-12-06,4.50\n'),
};

/** A PE executable header (MZ, then NULs). */
const PE_HEAD = [0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00];
/** An ELF executable header. */
const ELF_HEAD = [0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00, 0x00, 0x00];

function file(bytes: number[] | Uint8Array, name: string, type = ''): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

/** A file of `size` bytes whose head is `head` (the rest zero-filled: avoid for text). */
function sized(head: number[], size: number, name: string, type = ''): File {
  const bytes = new Uint8Array(size);
  bytes.set(head);
  return new File([bytes], name, { type });
}

beforeEach(() => {
  gate.verdict = 'open';
  vi.mocked(floorVerdict).mockClear();
});

describe('classifyAttachmentFile: documents', () => {
  it.each(DOCUMENT_TYPES.map((row) => [row.ext, row] as const))(
    '.%s with matching bytes is accepted with its canonical mime',
    async (_ext, row: DocumentTypeRow) => {
      const result = await classifyAttachmentFile(
        file(GOOD_HEAD[row.family], `letter.${row.ext}`, 'application/x-whatever')
      );
      expect(result).toEqual({ ok: true, mime: row.mime, ext: row.ext });
    }
  );

  it('accepts an upper-case extension', async () => {
    const result = await classifyAttachmentFile(file(GOOD_HEAD.zip, 'FORM.DOCX'));
    expect(result).toMatchObject({ ok: true, ext: 'docx' });
  });

  it.each([
    ['pdf', 'form.pdf', GOOD_HEAD.zip],
    ['zip', 'form.docx', GOOD_HEAD.pdf],
    ['ole', 'form.doc', GOOD_HEAD.zip],
    ['rtf', 'form.rtf', GOOD_HEAD.text],
    ['text', 'notes.txt', [0x41, 0x00, 0x42]],
  ])('refuses %s-family names whose bytes are another format', async (_family, name, head) => {
    expect(await classifyAttachmentFile(file(head, name))).toEqual({ ok: false, reason: 'type' });
  });

  it.each([
    ['PE renamed .pdf', PE_HEAD, 'invoice.pdf', 'application/pdf'],
    ['PE renamed .docx', PE_HEAD, 'invoice.docx', ''],
    ['ELF renamed .pdf', ELF_HEAD, 'invoice.pdf', 'application/pdf'],
    ['ELF renamed .docx', ELF_HEAD, 'invoice.docx', ''],
    ['PE renamed .txt', PE_HEAD, 'invoice.txt', 'text/plain'],
  ])('refuses an executable under an allowed name (%s)', async (_label, head, name, type) => {
    expect(await classifyAttachmentFile(file(head, name, type))).toEqual({
      ok: false,
      reason: 'type',
    });
  });

  it.each([
    ['setup.exe', 'application/x-msdownload', PE_HEAD],
    ['photos.zip', 'application/zip', GOOD_HEAD.zip],
    ['page.html', 'text/html', enc('<html><script>alert(1)</script></html>')],
    ['logo.svg', 'image/svg+xml', enc('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['song.mp3', 'audio/mpeg', [0x49, 0x44, 0x33, 0x04]],
    ['clip.mp4', 'video/mp4', [0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]],
    ['install.sh', 'application/x-sh', enc('#!/bin/sh\n')],
    ['mystery.xyz', '', enc('hello')],
  ])('refuses %s', async (name, type, head) => {
    expect(await classifyAttachmentFile(file(head, name, type))).toEqual({
      ok: false,
      reason: 'type',
    });
  });

  it('never matches a text row by declared type alone (an .html declared text/plain)', async () => {
    const result = await classifyAttachmentFile(file(GOOD_HEAD.text, 'page.html', 'text/plain'));
    expect(result).toEqual({ ok: false, reason: 'type' });
  });

  it('accepts a PDF by declared type with no extension', async () => {
    const result = await classifyAttachmentFile(file(GOOD_HEAD.pdf, 'boarding', 'application/pdf'));
    expect(result).toEqual({ ok: true, mime: 'application/pdf', ext: 'pdf' });
  });

  it('accepts a PDF named "document" typed application/octet-stream (Android picker)', async () => {
    const result = await classifyAttachmentFile(
      file(GOOD_HEAD.pdf, 'document', 'application/octet-stream')
    );
    expect(result).toEqual({ ok: true, mime: 'application/pdf', ext: 'pdf' });
  });

  it('accepts an extensionless PDF with an empty declared type', async () => {
    expect(await classifyAttachmentFile(file(GOOD_HEAD.pdf, 'scan', ''))).toMatchObject({
      ok: true,
      mime: 'application/pdf',
    });
  });

  it('refuses an untyped extensionless file whose bytes are not a document', async () => {
    expect(
      await classifyAttachmentFile(file(PE_HEAD, 'payload', 'application/octet-stream'))
    ).toEqual({ ok: false, reason: 'type' });
  });

  it.each([
    ['image/jpeg', [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]],
    ['image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ])(
    'accepts an untyped extensionless file whose bytes are %s, as that image',
    async (mime, head) => {
      const result = await classifyAttachmentFile(
        file(head, 'IMG_0042', 'application/octet-stream')
      );
      expect(result).toEqual({
        ok: true,
        mime,
        ext: IMAGE_TYPES.find((r) => r.mime === mime)!.exts[0],
      });
      expect(result.ok && attachmentKind({ mime: result.mime })).toBe('image');
    }
  );

  it('accepts a UTF-16 text file with a byte-order mark', async () => {
    // "a,b" in UTF-16LE: full of NULs, which the plain-text check would otherwise refuse.
    const utf16 = [0xff, 0xfe, 0x61, 0x00, 0x2c, 0x00, 0x62, 0x00];
    expect(await classifyAttachmentFile(file(utf16, 'export.csv', 'text/csv'))).toEqual({
      ok: true,
      mime: 'text/csv',
      ext: 'csv',
    });
    const utf16be = [0xfe, 0xff, 0x00, 0x61];
    expect(await classifyAttachmentFile(file(utf16be, 'notes.txt'))).toMatchObject({ ok: true });
  });

  it('finds a PDF signature a few bytes in (some generators prepend bytes)', async () => {
    const head = [0x0a, 0x0d, 0x20, ...GOOD_HEAD.pdf];
    expect(await classifyAttachmentFile(file(head, 'late.pdf'))).toMatchObject({ ok: true });
  });
});

describe('classifyAttachmentFile: images', () => {
  it.each(IMAGE_TYPES.map((row) => [row.mime] as const))(
    'accepts %s by declared mime',
    async (mime) => {
      expect(await classifyAttachmentFile(file([1, 2, 3], 'photo', mime))).toMatchObject({
        ok: true,
        mime,
      });
    }
  );

  it('accepts HEIC by extension with no declared type, and classifies it as an image', async () => {
    const result = await classifyAttachmentFile(file([1, 2, 3], 'vacation.HEIC', ''));
    expect(result).toEqual({ ok: true, mime: 'image/heic', ext: 'heic' });
    expect(result.ok && attachmentKind({ mime: result.mime })).toBe('image');
  });

  it('puts no byte cap on images', async () => {
    const big = sized([0xff, 0xd8, 0xff], ATTACHMENT_MAX_BYTES + 1, 'huge.jpg', 'image/jpeg');
    expect(await classifyAttachmentFile(big)).toMatchObject({ ok: true, mime: 'image/jpeg' });
  });

  it('attaches images while the document gate is closed', async () => {
    gate.verdict = 'closed';
    expect(await classifyAttachmentFile(file([1], 'a.png', 'image/png'))).toMatchObject({
      ok: true,
    });
  });
});

describe('classifyAttachmentFile: order and limits', () => {
  it('checks empty first, for every kind', async () => {
    gate.verdict = 'closed';
    for (const f of [
      file([], 'a.jpg', 'image/jpeg'),
      file([], 'a.pdf', 'application/pdf'),
      file([], 'a.docx'),
      file([], 'a.exe'),
    ]) {
      expect(await classifyAttachmentFile(f)).toEqual({ ok: false, reason: 'empty' });
    }
  });

  it('refuses an oversize document with size, before reading its bytes', async () => {
    const big = sized(GOOD_HEAD.pdf, ATTACHMENT_MAX_BYTES + 1, 'big.pdf', 'application/pdf');
    expect(await classifyAttachmentFile(big)).toEqual({ ok: false, reason: 'size' });
  });

  it('accepts a document exactly at the cap', async () => {
    const atCap = sized(GOOD_HEAD.pdf, ATTACHMENT_MAX_BYTES, 'cap.pdf', 'application/pdf');
    expect(await classifyAttachmentFile(atCap)).toMatchObject({ ok: true });
  });

  it('reports a failed read as unreadable, carrying the error', async () => {
    const f = file(GOOD_HEAD.pdf, 'gone.pdf', 'application/pdf');
    const boom = new Error('NotReadableError');
    vi.spyOn(f, 'slice').mockImplementation(() => {
      throw boom;
    });
    expect(await classifyAttachmentFile(f)).toEqual({
      ok: false,
      reason: 'unreadable',
      error: boom,
    });
  });

  it('reports a failed read during the untyped sniff as unreadable', async () => {
    const f = file(GOOD_HEAD.pdf, 'document', 'application/octet-stream');
    vi.spyOn(f, 'slice').mockImplementation(() => {
      throw new Error('NotReadableError');
    });
    expect(await classifyAttachmentFile(f)).toMatchObject({ ok: false, reason: 'unreadable' });
  });

  it('the cap covers everything the AI travel import attaches', () => {
    expect(ATTACHMENT_MAX_BYTES).toBeGreaterThanOrEqual(AI_PICKER_MAX_BYTES);
    expect(ATTACHMENT_MAX_MB).toBe(25);
  });
});

describe('the document write gate', () => {
  it('reads the floor against DOCUMENTS_READ_SINCE', () => {
    isDocumentWriteGateOpen();
    expect(floorVerdict).toHaveBeenCalledWith(DOCUMENTS_READ_SINCE);
  });

  it.each(['closed', 'unknown'] as const)(
    'when %s: a PDF attaches and a DOCX is refused as gated (fail closed)',
    async (verdict) => {
      gate.verdict = verdict;
      expect(isDocumentWriteGateOpen()).toBe(false);
      expect(await classifyAttachmentFile(file(GOOD_HEAD.pdf, 'a.pdf'))).toMatchObject({
        ok: true,
      });
      expect(await classifyAttachmentFile(file(GOOD_HEAD.zip, 'a.docx'))).toEqual({
        ok: false,
        reason: 'gated',
      });
      expect(await classifyAttachmentFile(file(GOOD_HEAD.text, 'a.txt'))).toEqual({
        ok: false,
        reason: 'gated',
      });
    }
  );

  it('reports size and bad bytes before gated, so gated counts only files it held back', async () => {
    gate.verdict = 'closed';
    const big = sized(GOOD_HEAD.zip, ATTACHMENT_MAX_BYTES + 1, 'big.docx');
    expect(await classifyAttachmentFile(big)).toEqual({ ok: false, reason: 'size' });
    expect(await classifyAttachmentFile(file(PE_HEAD, 'fake.docx'))).toEqual({
      ok: false,
      reason: 'type',
    });
  });

  it('when open: a DOCX attaches', async () => {
    gate.verdict = 'open';
    expect(await classifyAttachmentFile(file(GOOD_HEAD.zip, 'a.docx'))).toMatchObject({
      ok: true,
    });
  });

  it('an unknown type stays type (not gated) while the gate is closed', async () => {
    gate.verdict = 'closed';
    expect(await classifyAttachmentFile(file(PE_HEAD, 'a.exe'))).toEqual({
      ok: false,
      reason: 'type',
    });
  });
});

describe('ATTACHMENT_ACCEPT', () => {
  it('contains every document extension and mime, plus images and HEIC', () => {
    for (const row of DOCUMENT_TYPES) {
      expect(ATTACHMENT_ACCEPT).toContain(`.${row.ext}`);
      expect(ATTACHMENT_ACCEPT).toContain(row.mime);
    }
    expect(ATTACHMENT_ACCEPT).toEqual(expect.arrayContaining(['image/*', '.heic', '.heif']));
  });

  it('keeps document extensions and mimes unique', () => {
    expect(new Set(DOCUMENT_TYPES.map((r) => r.ext)).size).toBe(DOCUMENT_TYPES.length);
    expect(new Set(DOCUMENT_TYPES.map((r) => r.mime)).size).toBe(DOCUMENT_TYPES.length);
  });
});

describe('refusal messages', () => {
  it('maps every reason, with gated sharing the type message', () => {
    expect(REJECTION_STRING.gated).toBe(REJECTION_STRING.type);
    expect(REJECTION_STRING.type).toBe('photos.invalidType');
    expect(REJECTION_STRING.size).toBe('photos.fileTooLarge');
    expect(REJECTION_STRING.empty).toBe('photos.fileEmpty');
    expect(REJECTION_STRING.unreadable).toBe('photos.uploadFailed');
  });

  it('fills the {mb} token from the cap', () => {
    const t = (key: string): string => (key === 'photos.fileTooLarge' ? 'Up to {mb} MB.' : key);
    expect(rejectionMessage('size', t)).toBe('Up to 25 MB.');
    expect(rejectionMessage('gated', t)).toBe('photos.invalidType');
  });

  it('AttachmentRejectedError carries its reason', () => {
    const err = new AttachmentRejectedError('size');
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('AttachmentRejectedError');
    expect(err.reason).toBe('size');
  });
});

describe('documentLabel', () => {
  it('labels by stored mime', () => {
    expect(documentLabel({ mime: 'application/pdf' })).toBe('PDF');
    expect(
      documentLabel({
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        fileName: 'budget.bin',
      })
    ).toBe('XLSX');
  });

  it('falls back to the name extension, then null for the generic label', () => {
    expect(documentLabel({ mime: 'application/x-new', fileName: 'plan.epub' })).toBe('EPUB');
    expect(documentLabel({ mime: 'application/x-new', fileName: 'plan' })).toBeNull();
    expect(documentLabel({ mime: 'application/x-new' })).toBeNull();
  });
});

describe('deliveryMime', () => {
  it('delivers a known stored type as itself', () => {
    expect(deliveryMime({ mime: 'application/pdf' })).toBe('application/pdf');
    expect(deliveryMime({ mime: 'text/csv' })).toBe('text/csv');
    expect(deliveryMime({ mime: 'image/png' })).toBe('image/png');
  });

  it('delivers a record with no mime as a JPEG (a historical image)', () => {
    expect(deliveryMime({ mime: '' })).toBe('image/jpeg');
  });

  it('never hands on a type neither table knows', () => {
    expect(deliveryMime({ mime: 'application/x-new' })).toBe('application/octet-stream');
    expect(deliveryMime({ mime: 'image/bmp' })).toBe('application/octet-stream');
    expect(deliveryMime({ mime: 'text/html' })).toBe('application/octet-stream');
  });
});

describe('attachmentFileName', () => {
  it('keeps a name that already ends in the canonical extension', () => {
    expect(
      attachmentFileName({ id: 'p1', mime: 'application/pdf', fileName: 'Itinerary.PDF' })
    ).toBe('Itinerary.PDF');
  });

  it('appends the canonical extension when missing or different', () => {
    expect(attachmentFileName({ id: 'p1', mime: 'application/pdf', fileName: 'document' })).toBe(
      'document.pdf'
    );
    expect(attachmentFileName({ id: 'p1', mime: 'text/plain', fileName: 'page.html' })).toBe(
      'page.html.txt'
    );
  });

  it('falls back to a generated name by kind', () => {
    expect(attachmentFileName({ id: 'p1', mime: 'image/jpeg' })).toBe('beanies-photo-p1.jpg');
    expect(attachmentFileName({ id: 'p1', mime: '' })).toBe('beanies-photo-p1.jpg');
    expect(attachmentFileName({ id: 'p2', mime: 'application/msword' })).toBe('beanies-doc-p2.doc');
  });

  it('accepts .jpeg for a JPEG and keeps an unknown type as stored', () => {
    expect(attachmentFileName({ id: 'p1', mime: 'image/jpeg', fileName: 'a.jpeg' })).toBe('a.jpeg');
    expect(attachmentFileName({ id: 'p1', mime: 'application/x-new', fileName: 'a.new' })).toBe(
      'a.new'
    );
  });
});
