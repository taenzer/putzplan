import { and, eq, gte, isNull, lte } from "drizzle-orm";
import { DateTime } from "luxon";
import { localDate, projectRoundStarts } from "@/domain/schedule";
import type { Db } from "../db";
import { households, pauses } from "../db/schema";
import { AppError } from "../errors";
import { requireAdmin, requireMember } from "./access";
import { getHousehold } from "./households";
import { latestRound, MAX_UPCOMING_ROUNDS, nextRoundStart, scheduleOf, settingsOf } from "./rounds";

/**
 * Pauses (SPEC §6.3): whole future rounds for one member or the whole
 * household, set round by round on the plan page. Stored as date ranges of
 * round start dates (SPEC §19.8); a range may cover several rounds.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function requireDate(value: string): string {
  if (!ISO_DATE.test(value) || !DateTime.fromISO(value).isValid) throw new AppError("invalid_input");
  return value;
}

function shiftDay(day: string, days: number): string {
  return DateTime.fromISO(day).plus({ days }).toISODate()!;
}

/** Members pause themselves; the admin pauses anyone and the whole household (SPEC §3). */
async function requirePauseRights(db: Db, householdId: string, actorId: string, targetUserId: string | null) {
  if (targetUserId === actorId) {
    await requireMember(db, householdId, actorId);
    return;
  }
  await requireAdmin(db, householdId, actorId);
  if (targetUserId) {
    await requireMember(db, householdId, targetUserId).catch(() => {
      throw new AppError("invalid_target");
    });
  }
}

/** Start dates (YYYY-MM-DD) of the rounds that can still be paused: the upcoming ones, not the running one. */
async function pausableDays(db: Db, householdId: string): Promise<string[]> {
  const household = await getHousehold(db, householdId);
  const next = nextRoundStart(household, await latestRound(db, householdId));
  if (!next) return [];
  return projectRoundStarts(next, scheduleOf(settingsOf(household)), MAX_UPCOMING_ROUNDS).map((start) =>
    localDate(start, household.timezone),
  );
}

/**
 * Pauses or un-pauses one upcoming round (the one starting on `day`) for a
 * member or, with `targetUserId` null, for the whole household. Un-pausing a
 * round inside a longer pause splits it around that round.
 */
export async function setRoundPause(
  db: Db,
  input: {
    actorId: string;
    householdId: string;
    /** null = whole household */
    targetUserId: string | null;
    day: string;
    paused: boolean;
  },
): Promise<void> {
  const day = requireDate(input.day);
  await requirePauseRights(db, input.householdId, input.actorId, input.targetUserId);
  const days = await pausableDays(db, input.householdId);
  if (days.length > 0 && day < days[0]) throw new AppError("pause_in_past");
  if (!days.includes(day)) throw new AppError("invalid_input");

  await db.transaction(async (tx) => {
    // Serialise changes per household, so quick double taps cannot duplicate pauses.
    await tx.select({ id: households.id }).from(households).where(eq(households.id, input.householdId)).for("update");
    const covering = await tx
      .select()
      .from(pauses)
      .where(
        and(
          eq(pauses.householdId, input.householdId),
          input.targetUserId === null ? isNull(pauses.userId) : eq(pauses.userId, input.targetUserId),
          lte(pauses.fromDate, day),
          gte(pauses.toDate, day),
        ),
      );

    if (input.paused) {
      if (covering.length > 0) return;
      await tx.insert(pauses).values({
        householdId: input.householdId,
        userId: input.targetUserId,
        fromDate: day,
        toDate: day,
        createdBy: input.actorId,
      });
      return;
    }

    const dayBefore = shiftDay(day, -1);
    const dayAfter = shiftDay(day, 1);
    for (const pause of covering) {
      const keepBefore = pause.fromDate <= dayBefore;
      const keepAfter = dayAfter <= pause.toDate;
      if (keepBefore) {
        await tx.update(pauses).set({ toDate: dayBefore }).where(eq(pauses.id, pause.id));
        if (keepAfter) {
          await tx.insert(pauses).values({
            householdId: pause.householdId,
            userId: pause.userId,
            fromDate: dayAfter,
            toDate: pause.toDate,
            createdBy: pause.createdBy,
          });
        }
      } else if (keepAfter) {
        await tx.update(pauses).set({ fromDate: dayAfter }).where(eq(pauses.id, pause.id));
      } else {
        await tx.delete(pauses).where(eq(pauses.id, pause.id));
      }
    }
  });
}
