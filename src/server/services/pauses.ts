import { and, asc, eq, gte } from "drizzle-orm";
import { DateTime } from "luxon";
import { localDate } from "@/domain/schedule";
import type { Db, Executor } from "../db";
import { pauses } from "../db/schema";
import { AppError } from "../errors";
import { requireAdmin, requireMember } from "./access";
import { getHousehold } from "./households";
import { latestRound, nextRoundStart } from "./rounds";

/**
 * Pauses (SPEC §6.3): whole future rounds for one member or the whole
 * household. Stored as the start dates of the first and last paused round.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function requireDate(value: string): string {
  if (!ISO_DATE.test(value) || !DateTime.fromISO(value).isValid) throw new AppError("invalid_input");
  return value;
}

/** First date a new pause may start on: the start of the next round. */
export async function earliestPauseDate(db: Executor, householdId: string, now = new Date()): Promise<string> {
  const household = await getHousehold(db, householdId);
  const next = nextRoundStart(household, await latestRound(db, householdId));
  return localDate(next ?? now, household.timezone);
}

export async function addPause(
  db: Db,
  input: {
    actorId: string;
    householdId: string;
    /** null = whole household */
    targetUserId: string | null;
    fromDate: string;
    toDate: string;
    now?: Date;
  },
): Promise<string> {
  const fromDate = requireDate(input.fromDate);
  const toDate = requireDate(input.toDate);
  if (fromDate > toDate) throw new AppError("invalid_input");

  if (input.targetUserId === input.actorId) {
    await requireMember(db, input.householdId, input.actorId);
  } else {
    await requireAdmin(db, input.householdId, input.actorId);
    if (input.targetUserId) {
      await requireMember(db, input.householdId, input.targetUserId).catch(() => {
        throw new AppError("invalid_target");
      });
    }
  }
  if (fromDate < (await earliestPauseDate(db, input.householdId, input.now))) throw new AppError("pause_in_past");

  const [pause] = await db
    .insert(pauses)
    .values({
      householdId: input.householdId,
      userId: input.targetUserId,
      fromDate,
      toDate,
      createdBy: input.actorId,
    })
    .returning();
  return pause.id;
}

/**
 * Removes the future part of a pause. Rounds that already started keep their
 * pause, so a pause that has begun is shortened instead of deleted.
 */
export async function removePause(db: Db, input: { actorId: string; pauseId: string; now?: Date }) {
  const [pause] = await db.select().from(pauses).where(eq(pauses.id, input.pauseId));
  if (!pause) throw new AppError("not_found");
  if (pause.userId === input.actorId) await requireMember(db, pause.householdId, input.actorId);
  else await requireAdmin(db, pause.householdId, input.actorId);

  const earliest = await earliestPauseDate(db, pause.householdId, input.now);
  if (pause.fromDate >= earliest) {
    await db.delete(pauses).where(eq(pauses.id, pause.id));
  } else if (pause.toDate >= earliest) {
    const dayBefore = DateTime.fromISO(earliest).minus({ days: 1 }).toISODate()!;
    await db.update(pauses).set({ toDate: dayBefore }).where(eq(pauses.id, pause.id));
  } else {
    throw new AppError("pause_in_past");
  }
}

/** Pauses that are not over yet. */
export async function listUpcomingPauses(db: Executor, householdId: string, now = new Date()) {
  const household = await getHousehold(db, householdId);
  return db
    .select()
    .from(pauses)
    .where(and(eq(pauses.householdId, householdId), gte(pauses.toDate, localDate(now, household.timezone))))
    .orderBy(asc(pauses.fromDate));
}
