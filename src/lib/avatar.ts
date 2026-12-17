/**
 * Profile pictures and colours (SPEC §4). Everyone has an avatar: their
 * uploaded picture, or their initial on a colour from a fixed palette (chosen,
 * or derived from the user id until they choose one). Plain data, usable on
 * the server and in client components.
 */

/**
 * The palette: mid-dark tones that carry white initials (contrast ≥ 4.5:1)
 * and stand out on light and dark backgrounds. No yellow, which marks
 * complaints.
 */
export const AVATAR_COLORS = {
  teal: "#0f766e",
  blue: "#1d4ed8",
  indigo: "#4338ca",
  violet: "#7c3aed",
  pink: "#be185d",
  red: "#b91c1c",
  orange: "#c2410c",
  green: "#15803d",
  brown: "#92400e",
  slate: "#475569",
} as const;

export type AvatarColor = keyof typeof AVATAR_COLORS;
export const AVATAR_COLOR_KEYS = Object.keys(AVATAR_COLORS) as AvatarColor[];

/** Deleted accounts and placeholders: no colour of a person. */
const NEUTRAL = "#7d8b85";

export interface Avatar {
  initial: string;
  /** Background behind the initial (CSS colour). */
  color: string;
  /** URL of the uploaded picture, null without one. */
  image: string | null;
}

export function isAvatarColor(value: unknown): value is AvatarColor {
  return typeof value === "string" && Object.hasOwn(AVATAR_COLORS, value);
}

/** The colour someone gets until they choose one: stable, spread over the palette. */
export function defaultAvatarColor(userId: string): AvatarColor {
  let hash = 0;
  for (const char of userId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLOR_KEYS[hash % AVATAR_COLOR_KEYS.length];
}

export function avatarImageUrl(userId: string, version: number): string {
  return `/api/avatar/${encodeURIComponent(userId)}?v=${version}`;
}

export function makeAvatar(user: {
  id: string;
  name: string;
  avatarColor: string | null;
  avatarVersion: number | null;
  deletedAt?: Date | null;
}): Avatar {
  const initial = Array.from(user.name.trim())[0]?.toUpperCase() ?? "?";
  if (user.deletedAt) return { initial, color: NEUTRAL, image: null };
  const key = isAvatarColor(user.avatarColor) ? user.avatarColor : defaultAvatarColor(user.id);
  return {
    initial,
    color: AVATAR_COLORS[key],
    image: user.avatarVersion === null ? null : avatarImageUrl(user.id, user.avatarVersion),
  };
}

/** Upload limit; the account page scales pictures down to a few kilobytes first. */
export const AVATAR_MAX_BYTES = 200 * 1024;
/** Edge of the square picture the account page uploads, in pixels. */
export const AVATAR_EDGE = 256;

/** The content type of a JPEG, PNG or WebP picture by its first bytes; null for anything else. */
export function sniffImageType(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  const at = (offset: number, ...values: number[]) => values.every((v, i) => bytes[offset + i] === v);
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}
