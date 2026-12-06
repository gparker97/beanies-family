import { describe, it, expect } from 'vitest';
import {
  looksLikePdf,
  readHead,
  SIGNATURES,
  sniffFileType,
  withSniffedType,
  type SignatureFamily,
} from '../sniffFileType';

const enc = (s: string): Uint8Array<ArrayBuffer> => new Uint8Array(new TextEncoder().encode(s));
const bytes = (...b: number[]): Uint8Array<ArrayBuffer> => new Uint8Array(b);

describe('sniffFileType (share boundary)', () => {
  it.each([
    ['image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0)],
    ['image/png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)],
    ['application/pdf', enc('%PDF-1.4')],
    ['image/gif', enc('GIF89a')],
    ['image/webp', enc('RIFF\x00\x00\x00\x00WEBPVP8 ')],
  ])('recognises %s', async (type, head) => {
    expect(await sniffFileType(new File([head], 'x'))).toBe(type);
  });

  it('returns null for anything else, and for a file under 4 bytes', async () => {
    expect(await sniffFileType(new File([enc('hello world')], 'x'))).toBeNull();
    expect(await sniffFileType(new File([bytes(0xff, 0xd8)], 'x'))).toBeNull();
  });

  it('withSniffedType re-stamps a mislabelled PDF and leaves unknown bytes alone', async () => {
    const pdf = await withSniffedType(
      new File([enc('%PDF-1.7')], 'document', { type: 'application/octet-stream' })
    );
    expect(pdf.type).toBe('application/pdf');
    expect(pdf.name).toBe('document.pdf');

    const original = new File([enc('heic-ish')], 'a.heic', { type: 'image/heic' });
    expect(await withSniffedType(original)).toBe(original);
  });
});

describe('readHead', () => {
  it('reads at most n bytes', async () => {
    const head = await readHead(new File([enc('abcdef')], 'x'), 3);
    expect(Array.from(head)).toEqual([0x61, 0x62, 0x63]);
    expect((await readHead(new File([enc('ab')], 'x'), 10)).length).toBe(2);
  });
});

describe('SIGNATURES', () => {
  const good: Record<SignatureFamily, Uint8Array<ArrayBuffer>> = {
    pdf: enc('%PDF-1.7'),
    zip: bytes(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00),
    ole: bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1),
    rtf: enc('{\\rtf1\\ansi}'),
    text: enc('plain words, no NULs\n'),
  };
  const families = Object.keys(good) as SignatureFamily[];

  it.each(families)('%s matches its own signature', (family) => {
    expect(SIGNATURES[family](good[family])).toBe(true);
  });

  it.each(['pdf', 'zip', 'ole', 'rtf'] as const)(
    '%s refuses every other binary family and a PE header',
    (family) => {
      for (const other of families) {
        if (other === family || other === 'text') continue;
        expect(SIGNATURES[family](good[other])).toBe(false);
      }
      expect(SIGNATURES[family](bytes(0x4d, 0x5a, 0x90, 0x00))).toBe(false);
    }
  );

  it('zip and ole refuse a truncated header', () => {
    expect(SIGNATURES.zip(bytes(0x50, 0x4b))).toBe(false);
    expect(SIGNATURES.ole(bytes(0xd0, 0xcf, 0x11, 0xe0))).toBe(false);
  });

  it('text refuses a NUL byte and accepts a UTF-16 byte-order mark', () => {
    expect(SIGNATURES.text(bytes(0x41, 0x00, 0x42))).toBe(false);
    expect(SIGNATURES.text(bytes(0xff, 0xfe, 0x41, 0x00))).toBe(true);
    expect(SIGNATURES.text(bytes(0xfe, 0xff, 0x00, 0x41))).toBe(true);
    expect(SIGNATURES.text(bytes(0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00))).toBe(false);
  });

  it('text checks the first 4 KB only', () => {
    const head = new Uint8Array(5000).fill(0x41);
    head[4500] = 0x00;
    expect(SIGNATURES.text(head)).toBe(true);
    head[100] = 0x00;
    expect(SIGNATURES.text(head)).toBe(false);
  });

  it('looksLikePdf finds %PDF- within the first 1 KB, not beyond', () => {
    const near = new Uint8Array(1100);
    near.set(enc('%PDF-'), 10);
    expect(looksLikePdf(near)).toBe(true);
    const far = new Uint8Array(1100);
    far.set(enc('%PDF-'), 1050);
    expect(looksLikePdf(far)).toBe(false);
  });
});
