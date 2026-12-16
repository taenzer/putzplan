import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, max } from "drizzle-orm";
import type { ConfigBlock } from "@/domain/config";
import {
  attendanceOf,
  pausesOn,
  planRound,
  projectRounds,
  type PauseRange,
  type PlanHistory,
  type PlanningState,
  type RoundPlan,
} from "@/domain/plan";
import { firstRoundStart, localDate, projectRoundStarts, roundEnd, type ScheduleSettings } from "@/domain/schedule";
import type { Db, Executor } from "../db";
import {
  blocks,
  events,
  households,
  memberships,
  pauses,
  roundBlocks,
  roundItems,
  roundMembers,
  rounds,
  tasks,
  type RoundSettingsSnapshot,
} from "../db/schema";
import { notify } from "./notifications";

export type Household = typeof households.$inferSelect;
export type Round = typeof rounds.$inferSelect;

export function settingsOf(household: Household): RoundSettingsSnapshot {
  return {
    timezone: household.timezone,
    roundLengthWeeks: household.roundLengthWeeks,
    startWeekday: household.startWeekday,
    fairnessThreshold: household.fairnessThreshold,
  };
}

export function scheduleOf(settings: RoundSettingsSnapshot): ScheduleSettings {
  return {
    timezone: settings.timezone,
    roundLengthWeeks: settings.roundLengthWeeks as ScheduleSettings["roundLengthWeeks"],
    startWeekday: settings.startWeekday as ScheduleSettings["startWeekday"],
  };
}

export async function latestRound(db: Executor, householdId: string): Promise<Round | undefined> {
  const [round] = await db
    .select()
    .from(rounds)
    .where(eq(rounds.householdId, householdId))
    .orderBy(desc(rounds.seq))
    .limit(1);
  return round;
}

/** The round that is running right now (status active), if any. */
export async function currentRound(db: Executor, householdId: string): Promise<Round | undefined> {
  const round = await latestRound(db, householdId);
  return round?.status === "active" ? round : undefined;
}

/** Start of the round that comes after the latest one (or the first round). */
export function nextRoundStart(household: Household, latest: Round | undefined): Date | null {
  if (latest) return latest.endsAt;
  return household.firstRoundStartsAt ?? null;
}

// ---------------------------------------------------------------------------
// Planning (shared by round creation and the plan page)
// ---------------------------------------------------------------------------

export async function loadConfig(db: Executor, householdId: string): Promise<ConfigBlock[]> {
  const blockRows = await db
    .select()
    .from(blocks)
    .where(and(eq(blocks.householdId, householdId), isNull(blocks.archivedAt)))
    .orderBy(asc(blocks.position), asc(blocks.createdAt));
  if (blockRows.length === 0) return [];
  const taskRows = await db
    .select()
    .from(tasks)
    .where(
      and(
        inArray(
          tasks.blockId,
          blockRows.map((b) => b.id),
        ),
        isNull(tasks.archivedAt),
      ),
    )
    .orderBy(asc(tasks.position), asc(tasks.createdAt));

  return blockRows.map((block) => {
    const own = taskRows.filter((t) => t.blockId === block.id);
    return {
      id: block.id,
      name: block.name,
      tasks: own
        .filter((t) => t.parentTaskId === null)
        .map((t) => ({
          id: t.id,
          name: t.name,
          description: t.description,
          intervalRounds: t.intervalRounds,
          subtasks: own
            .filter((s) => s.parentTaskId === t.id)
            .map((s) => ({ id: s.id, name: s.name, description: s.description })),
        })),
    };
  });
}

/** Members taking part in the rotation of the round starting at `start`, in join order. */
async function loadRotationMembers(db: Executor, household: Household, start: Date): Promise<string[]> {
  // New members join the rotation with the next round. A first round that was
  // backdated (SPEC §6.1) still includes everyone who joined before the plan
  // was started.
  const first = !(await latestRound(db, household.id));
  const joinedBy =
    first && household.planStartedAt && household.planStartedAt > start ? household.planStartedAt : start;
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.householdId, household.id),
        isNull(memberships.leftAt),
        lte(memberships.joinedAt, joinedBy),
      ),
    )
    .orderBy(asc(memberships.joinedAt), asc(memberships.id));
  return rows.map((r) => r.userId);
}

/** Pauses that touch the rounds starting between `fromDay` and `toDay` (inclusive, YYYY-MM-DD). */
export async function loadPauses(db: Executor, householdId: string, fromDay: string, toDay: string): Promise<PauseRange[]> {
  return db
    .select({ userId: pauses.userId, fromDate: pauses.fromDate, toDate: pauses.toDate })
    .from(pauses)
    .where(and(eq(pauses.householdId, householdId), lte(pauses.fromDate, toDay), gte(pauses.toDate, fromDay)));
}

/**
 * The rotation's memory: all non-paused rounds so far count as history. For
 * the plan page this includes the current round as if it closed with its
 * current state. With `activeSeq`, only the rounds before that one count, to
 * re-plan a round that is already running.
 */
export async function loadPlanHistory(db: Executor, household: Household, activeSeq?: number): Promise<PlanHistory> {
  const [{ value: maxActiveSeq }] = await db
    .select({ value: max(rounds.activeSeq) })
    .from(rounds)
    .where(eq(rounds.householdId, household.id));
  const upTo = activeSeq ?? (maxActiveSeq ?? 0) + 1;

  const completedRows = await db
    .select({ taskId: roundItems.taskId, seq: max(rounds.activeSeq) })
    .from(roundItems)
    .innerJoin(rounds, eq(rounds.id, roundItems.roundId))
    .where(
      and(
        eq(rounds.householdId, household.id),
        lt(rounds.activeSeq, upTo),
        // Top-level items only: a task with subtasks counts as completed once
        // all of them are done (SPEC §7).
        isNull(roundItems.parentItemId),
        isNotNull(roundItems.completedAt),
      ),
    )
    .groupBy(roundItems.taskId);

  const assignedRows = await db
    .select({ blockId: roundBlocks.blockId, userId: roundBlocks.assignedUserId, seq: max(rounds.activeSeq) })
    .from(roundBlocks)
    .innerJoin(rounds, eq(rounds.id, roundBlocks.roundId))
    .where(
      and(
        eq(rounds.householdId, household.id),
        lt(rounds.activeSeq, upTo),
        isNotNull(roundBlocks.assignedUserId),
      ),
    )
    .groupBy(roundBlocks.blockId, roundBlocks.assignedUserId);

  const extraRows = await db
    .select({ userId: roundMembers.userId, seq: max(rounds.activeSeq) })
    .from(roundMembers)
    .innerJoin(rounds, eq(rounds.id, roundMembers.roundId))
    .where(and(eq(rounds.householdId, household.id), lt(rounds.activeSeq, upTo), eq(roundMembers.gotExtra, true)))
    .groupBy(roundMembers.userId);

  const lastAssigned = new Map<string, Map<string, number>>();
  for (const row of assignedRows) {
    if (!row.userId || row.seq === null) continue;
    if (!lastAssigned.has(row.blockId)) lastAssigned.set(row.blockId, new Map());
    lastAssigned.get(row.blockId)!.set(row.userId, row.seq);
  }

  return {
    activeSeq: upTo,
    config: await loadConfig(db, household.id),
    lastCompleted: new Map(
      completedRows.filter((r) => r.seq !== null).map((r) => [r.taskId, r.seq as number]),
    ),
    lastAssigned,
    lastExtra: new Map(extraRows.filter((r) => r.seq !== null).map((r) => [r.userId, r.seq as number])),
    fixedAssignments: new Map(upTo === 1 ? Object.entries(household.firstRoundAssignments ?? {}) : []),
  };
}

/** Collects everything needed to plan the round starting at `start`. */
export async function loadPlanningState(
  db: Executor,
  household: Household,
  start: Date,
): Promise<PlanningState> {
  const memberIds = await loadRotationMembers(db, household, start);
  const day = localDate(start, household.timezone);
  const paused = pausesOn(await loadPauses(db, household.id, day, day), day);
  return { ...(await loadPlanHistory(db, household)), ...attendanceOf(memberIds, paused) };
}

/** Most upcoming rounds the plan page shows (and pauses can be set for). */
export const MAX_UPCOMING_ROUNDS = 52;

export interface UpcomingRound {
  startsAt: Date;
  endsAt: Date;
  /** Local start date (YYYY-MM-DD); pauses refer to it. */
  day: string;
  /** A pause of the whole household covers this round. */
  householdPause: boolean;
  /** Members with a pause of their own in this round. */
  pausedUserIds: string[];
  plan: RoundPlan;
}

/**
 * The next `count` rounds as they are expected to be: due blocks and who gets
 * them, assuming every round is completed in full (SPEC §5.3, §15). The first
 * one is the round that starts next; the running round is not included.
 */
export async function projectUpcomingRounds(
  db: Executor,
  household: Household,
  count: number,
): Promise<UpcomingRound[]> {
  const start = nextRoundStart(household, await latestRound(db, household.id));
  if (!start || count < 1) return [];
  const schedule = scheduleOf(settingsOf(household));
  const starts = projectRoundStarts(start, schedule, Math.min(count, MAX_UPCOMING_ROUNDS));
  const days = starts.map((s) => localDate(s, household.timezone));
  const memberIds = await loadRotationMembers(db, household, start);
  const pauseRows = await loadPauses(db, household.id, days[0], days[days.length - 1]);
  const paused = days.map((day) => pausesOn(pauseRows, day));
  const plans = projectRounds(
    await loadPlanHistory(db, household),
    paused.map((p) => attendanceOf(memberIds, p)),
  );
  return starts.map((startsAt, i) => ({
    startsAt,
    endsAt: roundEnd(startsAt, schedule),
    day: days[i],
    householdPause: paused[i].household,
    pausedUserIds: memberIds.filter((id) => paused[i].userIds.has(id)),
    plan: plans[i],
  }));
}

/**
 * What the app would assign in the first round if the plan started now: due
 * blocks with their suggested member, and the members taking part. Shown when
 * the admin starts the plan and may assign the blocks by hand (SPEC §6.1).
 */
export async function suggestFirstRound(db: Executor, household: Household, now = new Date()) {
  const plan = planRound(await loadPlanningState(db, household, firstRoundStart(now, scheduleOf(settingsOf(household)))));
  return {
    members: plan.members.filter((m) => !m.paused).map((m) => m.userId),
    blocks: plan.due.map((block) => ({
      id: block.id,
      name: block.name,
      userId: plan.distribution?.assignments.get(block.id) ?? null,
    })),
  };
}

// ---------------------------------------------------------------------------
// Round lifecycle
// ---------------------------------------------------------------------------

async function createRound(db: Executor, household: Household, start: Date): Promise<Round> {
  const settings = settingsOf(household);
  const endsAt = roundEnd(start, scheduleOf(settings));
  const latest = await latestRound(db, household.id);
  const seq = (latest?.seq ?? 0) + 1;
  const plan = planRound(await loadPlanningState(db, household, start));

  const [round] = await db
    .insert(rounds)
    .values({
      householdId: household.id,
      seq,
      activeSeq: plan.activeSeq,
      startsAt: start,
      endsAt,
      status: plan.paused ? "paused" : "active",
      settings,
    })
    .returning();

  if (plan.members.length > 0) {
    await db.insert(roundMembers).values(
      plan.members.map((m) => ({
        roundId: round.id,
        userId: m.userId,
        paused: m.paused,
        quota: plan.distribution?.quota.get(m.userId) ?? 0,
        gotExtra: plan.distribution?.extraMembers.has(m.userId) ?? false,
      })),
    );
  }
  if (plan.paused || !plan.distribution) return round;

  const blockValues: (typeof roundBlocks.$inferInsert)[] = [];
  const itemValues: (typeof roundItems.$inferInsert)[] = [];
  plan.due.forEach((block, blockIndex) => {
    const assignee = plan.distribution!.assignments.get(block.id) ?? null;
    const roundBlockId = crypto.randomUUID();
    blockValues.push({
      id: roundBlockId,
      roundId: round.id,
      blockId: block.id,
      name: block.name,
      position: blockIndex,
      assignedUserId: assignee,
      holderId: assignee,
    });
    block.tasks.forEach((task, taskIndex) => {
      const itemId = crypto.randomUUID();
      itemValues.push({
        id: itemId,
        roundId: round.id,
        roundBlockId,
        taskId: task.id,
        parentItemId: null,
        name: task.name,
        description: task.description,
        position: taskIndex,
        isLeaf: task.subtasks.length === 0,
        intervalRounds: task.intervalRounds,
        responsibleId: assignee,
      });
      task.subtasks.forEach((subtask, subIndex) => {
        itemValues.push({
          roundId: round.id,
          roundBlockId,
          taskId: subtask.id,
          parentItemId: itemId,
          name: subtask.name,
          description: subtask.description,
          position: subIndex,
          isLeaf: true,
          // Subtasks follow their task's interval, shown on the task.
          intervalRounds: null,
          responsibleId: assignee,
        });
      });
    });
  });
  if (blockValues.length > 0) await db.insert(roundBlocks).values(blockValues);
  if (itemValues.length > 0) await db.insert(roundItems).values(itemValues);

  await db.insert(events).values({ householdId: household.id, roundId: round.id, type: "round_started" });
  await notify(
    db,
    household.id,
    plan.members.filter((m) => !m.paused).map((m) => m.userId),
    "round_started",
    { roundId: round.id },
  );
  return round;
}

async function closeRound(db: Executor, round: Round, now: Date): Promise<void> {
  await db.update(rounds).set({ status: "closed", closedAt: now }).where(eq(rounds.id, round.id));
  const open = await db
    .select({ id: roundItems.id, roundBlockId: roundItems.roundBlockId, responsibleId: roundItems.responsibleId })
    .from(roundItems)
    .where(and(eq(roundItems.roundId, round.id), eq(roundItems.isLeaf, true), isNull(roundItems.completedAt)));
  const values: (typeof events.$inferInsert)[] = open.map((item) => ({
    householdId: round.householdId,
    roundId: round.id,
    type: "expired",
    roundItemId: item.id,
    roundBlockId: item.roundBlockId,
    payload: { responsibleId: item.responsibleId },
  }));
  values.push({ householdId: round.householdId, roundId: round.id, type: "round_closed" });
  await db.insert(events).values(values);
}

function needsAdvance(household: Household, latest: Round | undefined, now: Date): boolean {
  if (!household.planStartedAt) return false;
  if (!latest) return !!household.firstRoundStartsAt && household.firstRoundStartsAt <= now;
  return latest.endsAt <= now;
}

/**
 * Brings the household's rounds up to date (SPEC §16): closes rounds that have
 * ended and creates the following ones – also several, if nobody used the app
 * for a while. Idempotent; runs under a row lock on the household.
 */
export async function advanceRounds(db: Db, householdId: string, now = new Date()): Promise<void> {
  const [household] = await db.select().from(households).where(eq(households.id, householdId));
  if (!household || !needsAdvance(household, await latestRound(db, householdId), now)) return;

  await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(households).where(eq(households.id, householdId)).for("update");
    // Safety valve against runaway loops (≈ 10 years of weekly rounds).
    for (let i = 0; i < 520; i++) {
      const latest = await latestRound(tx, householdId);
      if (!needsAdvance(locked, latest, now)) return;
      if (latest?.status === "active") await closeRound(tx, latest, now);
      const start = nextRoundStart(locked, latest)!;
      await createRound(tx, locked, start);
    }
  });
}
