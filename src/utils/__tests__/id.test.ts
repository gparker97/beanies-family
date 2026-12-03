import { describe, expect, it } from 'vitest';
import { sha256HexOfParts } from '../encoding';
import { generateUUID } from '../id';
import { uuidFromParts } from '../uuidFromParts';

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('uuidFromParts', () => {
  it('is shaped 8-4-4-4-12 in lowercase hex', async () => {
    expect(await uuidFromParts(['ical-uid', 'fam-1', 'abc@example.org'])).toMatch(UUID_SHAPE);
  });

  it('is stable: the same parts always give the same id', async () => {
    const parts = ['ical-uid', 'fam-1', 'abc@example.org', '2026-12-03'];
    const a = await uuidFromParts(parts);
    const b = await uuidFromParts([...parts]);
    expect(a).toBe(b);
  });

  it('pins the formula: the first 128 bits of SHA-256 over NUL-joined parts', async () => {
    const parts = ['ical-uid', 'fam-1', 'abc@example.org'];
    const hex = (await sha256HexOfParts(parts, '\0')).slice(0, 32);
    expect((await uuidFromParts(parts)).replace(/-/g, '')).toBe(hex);
  });

  it('the NUL separator keeps part boundaries: shifted text never collides', async () => {
    expect(await uuidFromParts(['a', 'bc'])).not.toBe(await uuidFromParts(['ab', 'c']));
    expect(await uuidFromParts(['uid', '2026-01-01'])).not.toBe(
      await uuidFromParts(['uid2026-01-01'])
    );
  });

  it('every part matters (the family salt changes the id)', async () => {
    const one = await uuidFromParts(['ical-uid', 'fam-1', 'abc']);
    const two = await uuidFromParts(['ical-uid', 'fam-2', 'abc']);
    expect(one).not.toBe(two);
  });

  it('leaves generateUUID random', () => {
    expect(generateUUID()).not.toBe(generateUUID());
  });
});
