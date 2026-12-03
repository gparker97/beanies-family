import type { UUID } from '@/types/models';
import { sha256HexOfParts } from '@/utils/encoding';

/**
 * A DETERMINISTIC UUID-shaped id from `parts`: the first 128 bits of SHA-256 over the parts
 * joined with NUL (the `statement/fingerprint.ts` separator, so `['a', 'bc']` and
 * `['ab', 'c']` can never collide), laid out 8-4-4-4-12 in lowercase hex.
 *
 * The same parts give the same id on every device, which is what makes a re-import find
 * every record already present and two devices importing the same file converge. It is NOT
 * an RFC 4122 v4 id (no version or variant bits are forced); nothing in the app reads them.
 *
 * Lives outside `id.ts` on purpose: `encoding` reaches the telemetry spool, which imports
 * `id.ts`, so defining this there closes an import cycle that breaks module initialization.
 *
 * Rejects when `crypto.subtle` is unavailable; the caller classifies that.
 */
export async function uuidFromParts(parts: string[]): Promise<UUID> {
  const hex = await sha256HexOfParts(parts, '\0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}
