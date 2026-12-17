import { describe, expect, it } from "vitest";
import { AVATAR_COLOR_KEYS, AVATAR_COLORS, defaultAvatarColor, isAvatarColor, makeAvatar, sniffImageType } from "./avatar";

/** Relative luminance and contrast ratio after WCAG 2. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrastWithWhite = (hex: string) => 1.05 / (luminance(hex) + 0.05);

describe("avatar", () => {
  it("keeps white initials readable on every colour", () => {
    for (const hex of Object.values(AVATAR_COLORS)) expect(contrastWithWhite(hex)).toBeGreaterThanOrEqual(4.5);
  });

  it("derives a stable palette colour from the id until one is chosen", () => {
    const color = defaultAvatarColor("user-1");
    expect(AVATAR_COLOR_KEYS).toContain(color);
    expect(defaultAvatarColor("user-1")).toBe(color);
    const spread = new Set(Array.from({ length: 50 }, (_, i) => defaultAvatarColor(`id-${i}`)));
    expect(spread.size).toBeGreaterThan(5);
  });

  it("builds the initial, colour and picture URL", () => {
    expect(makeAvatar({ id: "u", name: "  émile", avatarColor: "pink", avatarVersion: null })).toEqual({
      initial: "É",
      color: AVATAR_COLORS.pink,
      image: null,
    });
    expect(makeAvatar({ id: "u", name: "Kim", avatarColor: "nope", avatarVersion: 3 })).toEqual({
      initial: "K",
      color: AVATAR_COLORS[defaultAvatarColor("u")],
      image: "/api/avatar/u?v=3",
    });
    const gone = makeAvatar({ id: "u", name: "Ehemaliges Mitglied", avatarColor: "red", avatarVersion: 2, deletedAt: new Date() });
    expect(gone.image).toBeNull();
    expect(gone.color).not.toBe(AVATAR_COLORS.red);
  });

  it("accepts only palette keys", () => {
    expect(isAvatarColor("teal")).toBe(true);
    expect(isAvatarColor("toString")).toBe(false);
    expect(isAvatarColor("#ff0000")).toBe(false);
  });

  it("recognises JPEG, PNG and WebP by their first bytes", () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(sniffImageType(webp)).toBe("image/webp");
    expect(sniffImageType(new TextEncoder().encode("<svg xmlns="))).toBeNull();
  });
});
