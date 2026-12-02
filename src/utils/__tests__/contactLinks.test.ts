import { describe, it, expect } from 'vitest';
import {
  telHref,
  mailtoHref,
  parseContactText,
  phoneFieldHref,
  emailFieldHref,
} from '../contactLinks';

describe('telHref', () => {
  it.each([
    ['+65 9123 4567', 'tel:+6591234567'],
    ['(555) 123-4567', 'tel:5551234567'],
    ['555.123.4567', 'tel:5551234567'],
    ['  +1 (555) 123-4567 x123 ', 'tel:+15551234567'],
    ['+44 20 7946 0958 ext. 12', 'tel:+442079460958'],
    ['12345', 'tel:12345'],
  ])('%s -> %s', (raw, href) => expect(telHref(raw)).toBe(href));

  it.each(['', '12', 'call me', '555-1234 maybe', '12+34567', '1234567890123456', 'x123'])(
    'rejects %j',
    (raw) => expect(telHref(raw)).toBeNull()
  );
});

describe('mailtoHref', () => {
  it('builds a mailto and encodes parts separately', () => {
    expect(mailtoHref(' smith@music.com ')).toBe('mailto:smith@music.com');
    expect(mailtoHref('a+b@x.sg')).toBe('mailto:a%2Bb@x.sg');
  });
  it.each(['', 'a@b', 'a b@c.com', 'a@@c.com', '@c.com', 'a@c.', 'plain'])('rejects %j', (raw) =>
    expect(mailtoHref(raw)).toBeNull()
  );
});

describe('parseContactText', () => {
  const join = (s: { text: string }[]) => s.map((x) => x.text).join('');
  const kinds = (t: string) => parseContactText(t).map((s) => s.kind);

  it.each(['Mon 3-4pm', 'Room 204', '2026-12-02', '$1,200.00', '12:30', 'Coach Lee', '3.14159265'])(
    'leaves %j as plain text',
    (t) => {
      expect(kinds(t)).toEqual(['text']);
      expect(join(parseContactText(t))).toBe(t);
    }
  );

  it('returns no segments for empty text', () => expect(parseContactText('')).toEqual([]));

  it('links an email', () => {
    expect(parseContactText('smith@music.com')).toEqual([
      { kind: 'email', text: 'smith@music.com', href: 'mailto:smith@music.com' },
    ]);
  });

  it('links phones', () => {
    expect(parseContactText('+65 9123 4567')).toEqual([
      { kind: 'phone', text: '+65 9123 4567', href: 'tel:+6591234567' },
    ]);
    expect(parseContactText('(555) 123-4567')[0]).toMatchObject({
      kind: 'phone',
      href: 'tel:5551234567',
    });
  });

  it('splits mixed text, preserving it exactly', () => {
    const t = 'Coach Lee 9123 4567 or lee@club.sg.';
    const segs = parseContactText(t);
    expect(segs.map((s) => s.kind)).toEqual(['text', 'phone', 'text', 'email', 'text']);
    expect(segs[1]).toMatchObject({ text: '9123 4567', href: 'tel:91234567' });
    expect(segs[3]).toMatchObject({ text: 'lee@club.sg', href: 'mailto:lee@club.sg' });
    expect(join(segs)).toBe(t);
  });

  it('does not take digits out of an email or an id', () => {
    expect(kinds('12345678@x.com')).toEqual(['email']);
    expect(kinds('ref-12345678')).toEqual(['text']);
  });
});

describe('a dedicated phone or email field', () => {
  it.each([
    ['995', 'tel:995'],
    ['911', 'tel:911'],
    ['+65 9123 4567', 'tel:+6591234567'],
    ['9123 4567 (mobile)', 'tel:91234567'],
  ])('phoneFieldHref(%j) is %j', (raw, href) => expect(phoneFieldHref(raw)).toBe(href));

  it('has no phone href for words alone', () =>
    expect(phoneFieldHref('ask at the desk')).toBeNull());

  it.each([
    ['lee@clinic.sg', 'mailto:lee@clinic.sg'],
    ['Dr Lee <lee@clinic.sg>', 'mailto:lee@clinic.sg'],
  ])('emailFieldHref(%j) is %j', (raw, href) => expect(emailFieldHref(raw)).toBe(href));

  it('has no email href for words alone', () => expect(emailFieldHref('none')).toBeNull());
});
