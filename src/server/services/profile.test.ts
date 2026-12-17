import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { AVATAR_COLORS, AVATAR_MAX_BYTES } from "@/lib/avatar";
import { createUser, hasTestDb, resetDb, testDb } from "@/test/db";
import { userAvatars, users } from "../db/schema";
import { loadPeople, loadProfile } from "../queries/household-view";
import {
  createHousehold,
  deleteAccount,
  getOrCreateInvite,
  joinHousehold,
  loadAvatarImage,
  removeAvatarImage,
  setAvatarColor,
  setAvatarImage,
} from "./households";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe.skipIf(!hasTestDb)("profile picture and colour (integration)", () => {
  const db = testDb();
  let A: string, B: string, stranger: string, household: string;

  beforeEach(async () => {
    await resetDb(db);
    A = await createUser(db, "Anna");
    B = await createUser(db, "Ben");
    stranger = await createUser(db, "Sam");
    household = await createHousehold(db, { userId: A, name: "WG" });
    const invite = await getOrCreateInvite(db, { userId: A, householdId: household });
    await joinHousehold(db, { userId: B, token: invite.token });
  });

  it("stores a chosen colour and shows it to the household", async () => {
    await setAvatarColor(db, { userId: A, color: "violet" });
    const anna = (await loadPeople(db, household)).find((p) => p.userId === A)!;
    expect(anna.avatar).toEqual({ initial: "A", color: AVATAR_COLORS.violet, image: null });
    expect((await loadProfile(db, A)).avatarColor).toBe("violet");
    await expect(setAvatarColor(db, { userId: A, color: "#123456" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("stores pictures with a new URL each time and removes them again", async () => {
    await setAvatarImage(db, { userId: A, data: PNG });
    expect((await loadProfile(db, A)).avatar.image).toBe(`/api/avatar/${A}?v=1`);
    await setAvatarImage(db, { userId: A, data: PNG });
    expect((await loadProfile(db, A)).avatar.image).toBe(`/api/avatar/${A}?v=2`);

    const row = await loadAvatarImage(db, { viewerId: B, userId: A });
    expect(row?.contentType).toBe("image/png");
    expect(new Uint8Array(row!.data)).toEqual(PNG);

    await removeAvatarImage(db, { userId: A });
    expect((await loadProfile(db, A)).hasImage).toBe(false);
    expect(await loadAvatarImage(db, { viewerId: A, userId: A })).toBeNull();
  });

  it("refuses anything but small JPEG, PNG or WebP pictures", async () => {
    const svg = new TextEncoder().encode("<svg onload=alert(1)>");
    await expect(setAvatarImage(db, { userId: A, data: svg })).rejects.toMatchObject({ code: "invalid_image" });
    const big = new Uint8Array(AVATAR_MAX_BYTES + 1);
    big.set(PNG);
    await expect(setAvatarImage(db, { userId: A, data: big })).rejects.toMatchObject({ code: "invalid_image" });
  });

  it("shows a picture only to people who share a household with its owner", async () => {
    await setAvatarImage(db, { userId: A, data: PNG });
    expect(await loadAvatarImage(db, { viewerId: A, userId: A })).not.toBeNull();
    expect(await loadAvatarImage(db, { viewerId: B, userId: A })).not.toBeNull();
    expect(await loadAvatarImage(db, { viewerId: stranger, userId: A })).toBeNull();
  });

  it("deletes picture and colour with the account", async () => {
    await setAvatarColor(db, { userId: B, color: "red" });
    await setAvatarImage(db, { userId: B, data: PNG });
    await deleteAccount(db, { userId: B });
    expect(await db.select().from(userAvatars).where(eq(userAvatars.userId, B))).toEqual([]);
    const [row] = await db.select().from(users).where(eq(users.id, B));
    expect([row.avatarColor, row.avatarVersion]).toEqual([null, null]);
  });
});
