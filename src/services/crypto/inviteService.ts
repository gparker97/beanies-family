/**
 * Invite Service — token-based family key sharing for new members.
 *
 * Flow:
 * 1. Owner generates an invite token (32 random bytes → base64url).
 * 2. Token is used to derive an AES-KW key (PBKDF2 with raw token bytes, `highEntropy`).
 * 3. The family key is wrapped with that key and stored in the .beanpod file
 *    keyed by SHA-256(token) so the raw token is never persisted.
 * 4. New member opens the invite link, enters the token, unwraps the FK,
 *    then re-wraps it with their own password.
 * 5. Invite packages expire after 24 hours.
 */

import { bufferToBase64url, base64urlToBuffer } from '@/utils/encoding';
import { shareableOrigin } from '@/utils/shareableOrigin';
import { SALT_LENGTH, wrapFamilyKey, unwrapFamilyKey } from '@/services/crypto/familyKeyService';
import {
  KDF_PROFILES,
  derivePbkdf2Key,
  recordedIterations,
  type KdfParams,
} from '@/services/crypto/kdfParams';
import type { InviteKeyPackage } from '@/types/syncFileV4';

const INVITE_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours
/**
 * Device-link expiry (Phase 4): a link minted to sign an EXISTING member in on a new
 * device is redeemed within minutes (both devices are in hand) — a short window
 * shrinks the leak surface of a full-FK transport link.
 */
export const LINK_EXPIRY_MS = 15 * 60 * 1000; // 15 minutes
/**
 * Magic-link expiry: a member's SAVED sign-in link. Longer than a device link because
 * it is kept rather than redeemed on the spot, and far shorter than permanent because
 * it is a full-FK transport the user is told to store.
 *
 * ⚠️ This is a CLIENT-SIDE POLICY CHECK (`isInviteExpired`), not a cryptographic bound —
 * the AES-KW wrap has no time binding. It bounds exposure for honest clients; the thing
 * that actually kills a link is overwriting its `memberLinkKeys` entry.
 */
export const MAGIC_LINK_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// ── Token generation ────────────────────────────────────────────────

/** Generate a cryptographically random invite token (base64url, 43 chars). */
export function generateInviteToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return bufferToBase64url(bytes);
}

// ── Key derivation ──────────────────────────────────────────────────

/**
 * Derive an AES-KW wrapping key from an invite token.
 * Uses raw token bytes (full 256-bit entropy) as PBKDF2 input; profile `highEntropy`.
 */
export function deriveInviteKey(
  token: string,
  salt: Uint8Array,
  params: KdfParams
): Promise<CryptoKey> {
  return derivePbkdf2Key(base64urlToBuffer(token), salt, params);
}

// ── Invite package creation / redemption ────────────────────────────

/**
 * The invite / device-link / magic-link wrap as stored in the envelope. An alias, not a
 * restatement, so `iterations` (and any future field) lands on ONE shape.
 */
export type InvitePackage = InviteKeyPackage;

/**
 * Wrap the family key for an invite link.
 * Returns the package to store in the .beanpod file. Records its `iterations` so the
 * count can change later without a format migration (ADR-041).
 */
export async function createInvitePackage(
  familyKey: CryptoKey,
  token: string,
  /** Override the default 24h expiry — device links pass `LINK_EXPIRY_MS`. */
  expiryMs: number = INVITE_EXPIRY_MS
): Promise<InvitePackage> {
  const iterations = KDF_PROFILES.highEntropy;
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const wrappingKey = await deriveInviteKey(token, salt, { profile: 'highEntropy', iterations });
  const wrapped = await wrapFamilyKey(familyKey, wrappingKey);
  const expiresAt = new Date(Date.now() + expiryMs).toISOString();

  return {
    salt: bufferToBase64url(salt),
    wrapped,
    expiresAt,
    iterations,
  };
}

/**
 * Redeem an invite token to recover the family key, deriving with the count the package
 * RECORDS (absent = legacy). Takes the package, not positionals, so a future field never
 * needs a new parameter. Returns an extractable CryptoKey.
 */
export async function redeemInviteToken(
  pkg: Pick<InviteKeyPackage, 'wrapped' | 'salt' | 'iterations'>,
  token: string
): Promise<CryptoKey> {
  const saltBytes = new Uint8Array(base64urlToBuffer(pkg.salt));
  const unwrappingKey = await deriveInviteKey(token, saltBytes, {
    profile: 'highEntropy',
    iterations: recordedIterations(pkg),
  });
  return unwrapFamilyKey(pkg.wrapped, unwrappingKey);
}

// ── Token hashing (storage key) ─────────────────────────────────────

/** Hash an invite token with SHA-256. Returns base64url (storage key). */
export async function hashInviteToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return bufferToBase64url(hash);
}

// ── Link building ───────────────────────────────────────────────────

/**
 * Canonical shape of a beanies.family invite/join URL. Single source of
 * truth — both `buildInviteLink` (inviter side) and `parseInviteLink`
 * (joiner side) consume this. Adding a new optional field is the only
 * way to extend the URL contract.
 */
export interface InviteLinkParams {
  /** Invite token (omit for a base join URL with no key-wrapping). */
  token?: string;
  /** Family ID — required. */
  familyId: string;
  /** Storage provider ('local' or 'google_drive'). */
  provider?: 'google_drive' | 'local';
  /** File name (will be base64-encoded into the `ref` param). */
  fileName?: string;
  /** Google Drive file ID. */
  fileId?: string;
  /**
   * Invitee's email — used as a Google `login_hint` on the joiner's
   * OAuth flow so multi-account users land in the correct inbox.
   * Plain-text in the URL (mild PII per yesterday's threat model:
   * the invite token is the bigger concern if the link leaks).
   */
  inviteeEmail?: string;
  /**
   * Phase 4 device-link marker (`lk=1` on the wire): the redeeming client serves the
   * FULL person picker (an existing member proves with their doc-synced PIN) instead
   * of the unclaimed-only claim flow. Pre-0.14 clients ignore the param — the mint
   * card's copy says the other device needs 0.14+.
   */
  linkMode?: boolean;
  /**
   * Magic-link marker (`ml=1` on the wire): the redeemer resolves the wrap from
   * `memberLinkKeys[memberId]` rather than `inviteKeys[hash]`, and lands on THAT
   * member's PIN instead of the person picker. Older clients ignore the param and fall
   * through to the classic invite path, which will not find a matching inviteKey and
   * fails with a named reason.
   */
  magicLink?: boolean;
  /** The member a magic link belongs to (`m=` on the wire). Required when `magicLink`. */
  memberId?: string;
}

/**
 * Build a full beanies.family join URL. Param naming matches the
 * existing wire format that `JoinPodView.onMounted` parses today
 * (`fam=`, `p=`, `ref=`, `fileId=`, `t=`, plus new `hint=`). Returns
 * a non-hash-routed URL (matches the production share-modal output).
 */
export function buildInviteLink(params: InviteLinkParams): string {
  // ⚠️ `shareableOrigin()`, never `location.origin`. Inside the iOS shell the
  // document origin is `capacitor://app.beanies.family`, a private scheme that
  // exists only inside that app, so an invite shared FROM the iPhone carried a
  // link that opened nothing on the recipient's phone. Invisible in every
  // environment a developer tests in.
  //
  // This was the last of three instances and was deliberately left behind when
  // the other two were fixed, because its fallback was `https://beanies.family`
  // (the marketing apex) while `/join` lives on the app subdomain, so the swap
  // was not a pure no-op. That objection no longer applies: `shareableOrigin()`
  // already falls back to `https://app.beanies.family`, which is the correct
  // host for this URL and a strict improvement on the apex.
  const origin = shareableOrigin();
  const search = new URLSearchParams();
  search.set('fam', params.familyId);
  if (params.provider) search.set('p', params.provider);
  if (params.fileName) search.set('ref', encodeBase64(params.fileName));
  if (params.fileId) search.set('fileId', params.fileId);
  if (params.token) search.set('t', params.token);
  if (params.inviteeEmail) search.set('hint', encodeBase64(params.inviteeEmail));
  if (params.linkMode) search.set('lk', '1');
  if (params.magicLink) search.set('ml', '1');
  if (params.memberId) search.set('m', params.memberId);
  return `${origin}/join?${search.toString()}`;
}

/**
 * Parse a beanies.family join URL into its components. Returns null if
 * the URL is malformed or missing a familyId. Accepts hash-routed URLs
 * (`/#/join?...`) and plain-path URLs (`/join?...`) for backward
 * compatibility, and accepts both `f=` and `fam=` for the family
 * parameter.
 */
export function parseInviteLink(url: string): InviteLinkParams | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  // Honor either plain `?…` query or hash-route `#/path?…` query.
  let qs = parsed.search;
  if (!qs && parsed.hash) {
    const hash = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
    const qIdx = hash.indexOf('?');
    qs = qIdx >= 0 ? hash.slice(qIdx) : '';
  }
  const sp = new URLSearchParams(qs);

  const familyId = sp.get('fam') || sp.get('f') || sp.get('code');
  if (!familyId) return null;

  const result: InviteLinkParams = { familyId };

  const token = sp.get('t');
  if (token) result.token = token;

  const provider = sp.get('p');
  if (provider === 'google_drive' || provider === 'local') result.provider = provider;

  const fileNameEncoded = sp.get('ref');
  if (fileNameEncoded) {
    const decoded = decodeBase64(fileNameEncoded);
    if (decoded) result.fileName = decoded;
  }

  const fileId = sp.get('fileId');
  if (fileId) result.fileId = fileId;

  const hintEncoded = sp.get('hint');
  if (hintEncoded) {
    const decoded = decodeBase64(hintEncoded);
    if (decoded) result.inviteeEmail = decoded;
  }

  if (sp.get('lk') === '1') result.linkMode = true;

  if (sp.get('ml') === '1') {
    result.magicLink = true;
    // ⚠️ Deliberately NOT defaulted or silently dropped. `ml=1` with no `m=` is an
    // unusable link (chat apps truncate long URLs), and the caller must be able to tell
    // that apart from a classic invite so it can say "this link is incomplete" rather
    // than falling through and failing later with something misleading.
    const memberId = sp.get('m');
    if (memberId) result.memberId = memberId;
  }

  return result;
}

/** Plain base64 — matches the existing `ref=btoa(fileName)` wire format. */
function encodeBase64(input: string): string {
  return btoa(unescape(encodeURIComponent(input)));
}

/** Plain base64 decode. Returns null on malformed input rather than throwing. */
function decodeBase64(input: string): string | null {
  try {
    return decodeURIComponent(escape(atob(input)));
  } catch {
    return null;
  }
}

// ── Expiry check ────────────────────────────────────────────────────

/**
 * Check whether an invite package has expired. ONE definition, shared with the envelope
 * merge's expiry drop (stale-file protection R5.22), so it lives in the pure, eagerly loaded
 * `envelopeMerge` module and is re-exported here for the redeem paths that already import it.
 */
export { isInviteExpired } from '@/services/sync/envelopeMerge';
