import { describe, it, expect } from 'vitest';
import {
  attachmentKind,
  deliveryKind,
  firstDocumentId,
  firstImageId,
  isImage,
  isPdf,
  PDF_MIME,
  viewerIndexOf,
} from '../attachmentKind';

describe('attachmentKind', () => {
  it('classifies application/pdf as pdf', () => {
    expect(attachmentKind({ mime: PDF_MIME })).toBe('pdf');
    expect(isPdf({ mime: 'application/pdf' })).toBe(true);
  });

  it('classifies images, and a missing mime, as image (the historical default)', () => {
    expect(attachmentKind({ mime: 'image/jpeg' })).toBe('image');
    expect(attachmentKind({ mime: 'image/png' })).toBe('image');
    expect(attachmentKind({ mime: 'image/heic' })).toBe('image');
    expect(attachmentKind({ mime: '' })).toBe('image');
    expect(attachmentKind({ mime: undefined as unknown as string })).toBe('image');
    expect(isPdf({ mime: 'image/webp' })).toBe(false);
  });

  it('classifies every other mime, including an unknown one, as document, never image', () => {
    expect(
      attachmentKind({
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      })
    ).toBe('document');
    expect(attachmentKind({ mime: 'text/plain' })).toBe('document');
    expect(attachmentKind({ mime: 'application/x-something-from-the-future' })).toBe('document');
    expect(isImage({ mime: 'text/csv' })).toBe(false);
  });
});

describe('isImage / deliveryKind', () => {
  it('maps images to photo and everything else to document', () => {
    expect(isImage({ mime: 'image/jpeg' })).toBe(true);
    expect(deliveryKind({ mime: 'image/jpeg' })).toBe('photo');
    expect(deliveryKind({ mime: '' })).toBe('photo');
    expect(deliveryKind({ mime: PDF_MIME })).toBe('document');
    expect(deliveryKind({ mime: 'application/msword' })).toBe('document');
  });
});

describe('firstImageId', () => {
  const photos = {
    doc: { mime: 'application/pdf' },
    word: { mime: 'application/msword' },
    img: { mime: 'image/jpeg' },
    old: { mime: '' },
  };

  it('skips documents and returns the first image', () => {
    expect(firstImageId(['doc', 'word', 'img'], photos)).toBe('img');
  });

  it('counts an old record with no mime as an image', () => {
    expect(firstImageId(['doc', 'old'], photos)).toBe('old');
  });

  it('counts an id with no record yet as an image', () => {
    expect(firstImageId(['doc', 'syncing'], photos)).toBe('syncing');
  });

  it('returns null when every attachment is a document, or there are none', () => {
    expect(firstImageId(['doc', 'word'], photos)).toBeNull();
    expect(firstImageId([], photos)).toBeNull();
    expect(firstImageId(undefined, photos)).toBeNull();
  });
});

describe('viewerIndexOf', () => {
  it('opens on the given id', () => {
    expect(viewerIndexOf(['doc', 'img', 'img2'], 'img')).toBe(1);
  });

  it('opens on the first when the id is null or not in the list', () => {
    expect(viewerIndexOf(['doc', 'img'], null)).toBe(0);
    expect(viewerIndexOf(['doc', 'img'], undefined)).toBe(0);
    expect(viewerIndexOf(['doc', 'img'], 'gone')).toBe(0);
  });
});

describe('cover and document ids with removed records', () => {
  const photos = {
    pdf: { mime: 'application/pdf' },
    gone: { mime: 'image/jpeg', deletedAt: '2026-12-01T00:00:00.000Z' },
    img: { mime: 'image/jpeg' },
    oldDoc: { mime: 'text/plain', deletedAt: '2026-12-01T00:00:00.000Z' },
  };

  it('firstImageId skips a removed picture', () => {
    expect(firstImageId(['pdf', 'gone', 'img'], photos)).toBe('img');
    expect(firstImageId(['pdf', 'gone'], photos)).toBeNull();
  });

  it('firstDocumentId returns the first live document, never a picture or an unknown id', () => {
    expect(firstDocumentId(['img', 'ghost', 'oldDoc', 'pdf'], photos)).toBe('pdf');
    expect(firstDocumentId(['img', 'ghost'], photos)).toBeNull();
    expect(firstDocumentId(undefined, photos)).toBeNull();
  });
});
