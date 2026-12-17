import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { IANAZone } from "luxon";
import { firstRoundStartOptions, localDate, ROUND_LENGTHS_WEEKS } from "@/domain/schedule";
import { AVATAR_MAX_BYTES, isAvatarColor, sniffImageType } from "@/lib/avatar";
import type { Db, Executor } from "../db";
import {
  accounts,
  blocks,
  events,
  households,
  invites,
  memberships,
  roundBlocks,
  roundItems,
  sessions,
  userAvatars,
  users,
} from "../db/schema";
import { AppError, requireText } from "../errors";
import { requireAdmin, requireMember } from "./access";
import { currentRound, scheduleOf, settingsOf } from "./rounds";

const INVITE_VALIDITY_MS = 7 * 24 * 60 * 60 * 1000;

/** Maximum length of a display name. */
const DISPLAY_NAME_MAX = 40;

/**
 * Creates a household with the user as its admin. `displayName` (required by
 * the start page, SPEC §4) is stored as the user's display name in the same
 * step, so the admin never shows up without a name.
 */
export async function createHousehold(
  db: Db,
  input: { userId: string; name: string; displayName?: string; now?: Date },
): Promise<string> {
  const name = requireText(input.name, 60);
  const displayName = input.displayName === undefined ? undefined : requireText(input.displayName, DISPLAY_NAME_MAX);
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    if (displayName) await tx.update(users).set({ name: displayName }).where(eq(users.id, input.userId));
    const [household] = await tx.insert(households).values({ name, createdAt: now }).returning();
    await tx.insert(memberships).values({ householdId: household.id, userId: input.userId, role: "admin", joinedAt: now });
    return household.id;
  });
}

/** Households the user is an active member of, in join order. */
export async function listHouseholdsForUser(db: Executor, userId: string) {
  return db
    .select({ id: households.id, name: households.name, role: memberships.role })
    .from(memberships)
    .innerJoin(households, eq(households.id, memberships.householdId))
    .where(and(eq(memberships.userId, userId), isNull(memberships.leftAt)))
    .orderBy(asc(memberships.joinedAt));
}

export async function getHousehold(db: Executor, householdId: string) {
  const [household] = await db.select().from(households).where(eq(households.id, householdId));
  if (!household) throw new AppError("not_found");
  return household;
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------

function newToken(): string {
  return randomBytes(18).toString("base64url");
}

/** Returns the valid invite of a household, creating one if needed (admin only). */
export async function getOrCreateInvite(db: Db, input: { userId: string; householdId: string; now?: Date }) {
  const now = input.now ?? new Date();
  await requireAdmin(db, input.householdId, input.userId);
  const [existing] = await db.select().from(invites).where(eq(invites.householdId, input.householdId));
  if (existing && existing.expiresAt > now) return existing;
  return regenerateInvite(db, input);
}

/** Creates a fresh invite link; the previous one becomes invalid. */
export async function regenerateInvite(db: Db, input: { userId: string; householdId: string; now?: Date }) {
  const now = input.now ?? new Date();
  await requireAdmin(db, input.householdId, input.userId);
  const values = {
    householdId: input.householdId,
    token: newToken(),
    expiresAt: new Date(now.getTime() + INVITE_VALIDITY_MS),
    createdBy: input.userId,
    createdAt: now,
  };
  const [invite] = await db
    .insert(invites)
    .values(values)
    .onConflictDoUpdate({ target: invites.householdId, set: values })
    .returning();
  return invite;
}

export async function findInvite(db: Executor, token: string, now = new Date()) {
  const [row] = await db
    .select({ householdId: invites.householdId, expiresAt: invites.expiresAt, householdName: households.name })
    .from(invites)
    .innerJoin(households, eq(households.id, invites.householdId))
    .where(eq(invites.token, token));
  if (!row || row.expiresAt <= now) return null;
  return row;
}

/** Join a household via invite link. New members enter the rotation next round. */
export async function joinHousehold(db: Db, input: { userId: string; token: string; now?: Date }): Promise<string> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const invite = await findInvite(tx, input.token, now);
    if (!invite) throw new AppError("invite_invalid");
    const [existing] = await tx
      .select()
      .from(memberships)
      .where(
        and(
          eq(memberships.householdId, invite.householdId),
          eq(memberships.userId, input.userId),
          isNull(memberships.leftAt),
        ),
      );
    if (!existing) {
      await tx
        .insert(memberships)
        .values({ householdId: invite.householdId, userId: input.userId, role: "member", joinedAt: now });
    }
    return invite.householdId;
  });
}

// ---------------------------------------------------------------------------
// Leaving, removing, admin role
// ---------------------------------------------------------------------------

/** Open items of a leaving member become orphaned (SPEC §4). */
async function orphanOpenItems(db: Executor, householdId: string, userId: string, actorId: string, now: Date) {
  const round = await currentRound(db, householdId);
  if (!round) return;
  const orphaned = await db
    .update(roundItems)
    .set({ responsibleId: null })
    .where(and(eq(roundItems.roundId, round.id), eq(roundItems.responsibleId, userId), isNull(roundItems.completedAt)))
    .returning({ id: roundItems.id });
  await db
    .update(roundBlocks)
    .set({ holderId: null })
    .where(and(eq(roundBlocks.roundId, round.id), eq(roundBlocks.holderId, userId)));
  await db.insert(events).values({
    householdId,
    roundId: round.id,
    actorId,
    type: "orphaned",
    payload: { userId, itemIds: orphaned.map((o) => o.id) },
    createdAt: now,
  });
}

async function endMembership(db: Executor, membershipId: string, now: Date) {
  await db.update(memberships).set({ leftAt: now }).where(eq(memberships.id, membershipId));
}

export async function leaveHousehold(db: Db, input: { userId: string; householdId: string; now?: Date }) {
  const now = input.now ?? new Date();
  await db.transaction(async (tx) => {
    const membership = await requireMember(tx, input.householdId, input.userId);
    if (membership.role === "admin") throw new AppError("admin_cannot_leave");
    await endMembership(tx, membership.id, now);
    await orphanOpenItems(tx, input.householdId, input.userId, input.userId, now);
  });
}

export async function removeMember(
  db: Db,
  input: { userId: string; householdId: string; memberUserId: string; now?: Date },
) {
  const now = input.now ?? new Date();
  if (input.memberUserId === input.userId) throw new AppError("cannot_remove_self");
  await db.transaction(async (tx) => {
    await requireAdmin(tx, input.householdId, input.userId);
    const membership = await requireMember(tx, input.householdId, input.memberUserId);
    await endMembership(tx, membership.id, now);
    await orphanOpenItems(tx, input.householdId, input.memberUserId, input.userId, now);
  });
}

export async function transferAdmin(db: Db, input: { userId: string; householdId: string; toUserId: string }) {
  if (input.toUserId === input.userId) throw new AppError("invalid_target");
  await db.transaction(async (tx) => {
    const admin = await requireAdmin(tx, input.householdId, input.userId);
    const target = await requireMember(tx, input.householdId, input.toUserId).catch(() => {
      throw new AppError("invalid_target");
    });
    await tx.update(memberships).set({ role: "member" }).where(eq(memberships.id, admin.id));
    await tx.update(memberships).set({ role: "admin" }).where(eq(memberships.id, target.id));
  });
}

// ---------------------------------------------------------------------------
// Settings & plan start
// ---------------------------------------------------------------------------

export interface SettingsInput {
  name: string;
  timezone: string;
  roundLengthWeeks: number;
  startWeekday: number;
  fairnessThreshold: number;
}

export async function updateSettings(
  db: Db,
  input: { userId: string; householdId: string; settings: SettingsInput; now?: Date },
) {
  const { settings } = input;
  const name = requireText(settings.name, 60);
  if (!IANAZone.isValidZone(settings.timezone)) throw new AppError("invalid_input");
  if (!(ROUND_LENGTHS_WEEKS as readonly number[]).includes(settings.roundLengthWeeks)) throw new AppError("invalid_input");
  if (!Number.isInteger(settings.startWeekday) || settings.startWeekday < 1 || settings.startWeekday > 7) {
    throw new AppError("invalid_input");
  }
  if (!Number.isInteger(settings.fairnessThreshold) || settings.fairnessThreshold < 1 || settings.fairnessThreshold > 20) {
    throw new AppError("invalid_input");
  }
  await requireAdmin(db, input.householdId, input.userId);
  await db
    .update(households)
    .set({
      name,
      timezone: settings.timezone,
      roundLengthWeeks: settings.roundLengthWeeks,
      startWeekday: settings.startWeekday,
      fairnessThreshold: settings.fairnessThreshold,
      settingsUpdatedAt: input.now ?? new Date(),
    })
    .where(eq(households.id, input.householdId));
}

/**
 * "Start plan" (SPEC §6.1). By default the first round begins on the next start
 * weekday. To take over a plan the household already runs on paper, the admin
 * can pick an earlier start weekday whose round is still running (`startsOn`,
 * a date in the household time zone, see `firstRoundStartOptions`) and assign
 * the blocks of the first round by hand. Everything after that is automatic.
 */
export async function startPlan(
  db: Db,
  input: {
    userId: string;
    householdId: string;
    startsOn?: string | null;
    /** block id → user id; blocks left out are distributed automatically. */
    assignments?: Record<string, string> | null;
    now?: Date;
  },
) {
  const now = input.now ?? new Date();
  await db.transaction(async (tx) => {
    await requireAdmin(tx, input.householdId, input.userId);
    const [household] = await tx.select().from(households).where(eq(households.id, input.householdId)).for("update");
    if (household.planStartedAt) throw new AppError("plan_already_started");
    const options = firstRoundStartOptions(now, scheduleOf(settingsOf(household)));
    const start = input.startsOn
      ? options.find((option) => localDate(option, household.timezone) === input.startsOn)
      : options.at(-1);
    if (!start) throw new AppError("invalid_input");
    const assignments = await checkedAssignments(tx, household.id, input.assignments);
    await tx
      .update(households)
      .set({ planStartedAt: now, firstRoundStartsAt: start, firstRoundAssignments: assignments })
      .where(eq(households.id, household.id));
  });
}

/** Manual assignments must name active blocks and active members of the household. */
async function checkedAssignments(
  db: Executor,
  householdId: string,
  assignments: Record<string, string> | null | undefined,
): Promise<Record<string, string> | null> {
  const entries = Object.entries(assignments ?? {});
  if (entries.length === 0) return null;
  if (entries.some(([blockId, userId]) => typeof blockId !== "string" || typeof userId !== "string")) {
    throw new AppError("invalid_input");
  }
  const blockIds = entries.map(([blockId]) => blockId);
  const userIds = [...new Set(entries.map(([, userId]) => userId))];
  const [blockRows, memberRows] = await Promise.all([
    db
      .select({ id: blocks.id })
      .from(blocks)
      .where(and(eq(blocks.householdId, householdId), isNull(blocks.archivedAt), inArray(blocks.id, blockIds))),
    db
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(eq(memberships.householdId, householdId), isNull(memberships.leftAt), inArray(memberships.userId, userIds)),
      ),
  ]);
  if (blockRows.length !== blockIds.length || memberRows.length !== userIds.length) throw new AppError("invalid_input");
  return Object.fromEntries(entries);
}

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------

export async function updateDisplayName(db: Db, input: { userId: string; name: string }) {
  const name = requireText(input.name, DISPLAY_NAME_MAX);
  await db.update(users).set({ name }).where(eq(users.id, input.userId));
}

/**
 * Deletes the account: history stays, but the user is anonymised (SPEC §4).
 * An admin has to transfer the role first unless they are the only member.
 */
export async function deleteAccount(db: Db, input: { userId: string; now?: Date }) {
  const now = input.now ?? new Date();
  await db.transaction(async (tx) => {
    const active = await tx
      .select()
      .from(memberships)
      .where(and(eq(memberships.userId, input.userId), isNull(memberships.leftAt)));
    for (const membership of active) {
      if (membership.role === "admin") {
        const others = await tx
          .select({ id: memberships.id })
          .from(memberships)
          .where(and(eq(memberships.householdId, membership.householdId), isNull(memberships.leftAt)));
        if (others.length > 1) throw new AppError("admin_cannot_leave");
      }
      await endMembership(tx, membership.id, now);
      await orphanOpenItems(tx, membership.householdId, input.userId, input.userId, now);
    }
    await tx.delete(sessions).where(eq(sessions.userId, input.userId));
    await tx.delete(accounts).where(eq(accounts.userId, input.userId));
    await tx.delete(userAvatars).where(eq(userAvatars.userId, input.userId));
    await tx
      .update(users)
      .set({
        name: null,
        email: null,
        image: null,
        emailVerified: null,
        avatarColor: null,
        avatarVersion: null,
        deletedAt: now,
      })
      .where(eq(users.id, input.userId));
  });
}

// ---------------------------------------------------------------------------
// Profile picture and colour (SPEC §4)
// ---------------------------------------------------------------------------

export async function setAvatarColor(db: Db, input: { userId: string; color: string }) {
  if (!isAvatarColor(input.color)) throw new AppError("invalid_input");
  await db.update(users).set({ avatarColor: input.color }).where(eq(users.id, input.userId));
}

/** Stores an uploaded picture (JPEG, PNG or WebP, at most AVATAR_MAX_BYTES). */
export async function setAvatarImage(db: Db, input: { userId: string; data: Uint8Array; now?: Date }) {
  const contentType = sniffImageType(input.data);
  if (!contentType || input.data.byteLength > AVATAR_MAX_BYTES) throw new AppError("invalid_image");
  const now = input.now ?? new Date();
  const data = Buffer.from(input.data);
  await db.transaction(async (tx) => {
    await tx
      .insert(userAvatars)
      .values({ userId: input.userId, contentType, data, updatedAt: now })
      .onConflictDoUpdate({ target: userAvatars.userId, set: { contentType, data, updatedAt: now } });
    // A new version gives the picture a new URL, so caches show the new one.
    await tx
      .update(users)
      .set({ avatarVersion: sql`coalesce(${users.avatarVersion}, 0) + 1` })
      .where(eq(users.id, input.userId));
  });
}

export async function removeAvatarImage(db: Db, input: { userId: string }) {
  await db.transaction(async (tx) => {
    await tx.delete(userAvatars).where(eq(userAvatars.userId, input.userId));
    await tx.update(users).set({ avatarVersion: null }).where(eq(users.id, input.userId));
  });
}

/**
 * Someone's picture for the viewer: their own, or that of a person they share
 * a household with (current or former member of one the viewer belongs to).
 */
export async function loadAvatarImage(db: Executor, input: { viewerId: string; userId: string }) {
  if (input.viewerId !== input.userId) {
    const viewerHouseholds = db
      .select({ id: memberships.householdId })
      .from(memberships)
      .where(and(eq(memberships.userId, input.viewerId), isNull(memberships.leftAt)));
    const [shared] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.userId, input.userId), inArray(memberships.householdId, viewerHouseholds)))
      .limit(1);
    if (!shared) return null;
  }
  const [row] = await db.select().from(userAvatars).where(eq(userAvatars.userId, input.userId));
  return row ?? null;
}
