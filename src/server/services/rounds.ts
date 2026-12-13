import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, max } from "drizzle-orm";
import type { ConfigBlock } from "@/domain/config";
import { computeDueBlocks, type DueBlock } from "@/domain/due";
import { distributeWithFixed, type DistributionResult } from "@/domain/distribution";
import { firstRoundStart, localDate, roundEnd, type ScheduleSettings } from "@/domain/schedule";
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
// Planning (shared by round creation and the preview)
// ---------------------------------------------------------------------------

export interface PlanningState {
  activeSeq: number;
  /** Members at round start in join order, with pause flag. */
  members: { userId: string; paused: boolean }[];
  householdPaused: boolean;
  config: ConfigBlock[];
  lastCompleted: Map<string, number>;
  lastAssigned: Map<string, Map<string, number>>;
  lastExtra: Map<string, number>;
  /** Blocks assigned by hand (block id → user id); only for the first active round. */
  fixedAssignments: Map<string, string>;
}

export interface RoundPlan {
  paused: boolean;
  activeSeq: number | null;
  members: { userId: string; paused: boolean }[];
  due: DueBlock[];
  distribution: DistributionResult | null;
}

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
            .map((s) => ({ id: s.id, name: s.name, description: s.description, intervalRounds: s.intervalRounds })),
        })),
    };
  });
}

/**
 * Collects everything needed to plan the round starting at `start`. All
 * non-paused rounds so far count as history – for the preview this includes
 * the current round as if it closed with its current state.
 */
export async function loadPlanningState(
  db: Executor,
  household: Household,
  start: Date,
): Promise<PlanningState> {
  // New members join the rotation with the next round. A first round that was
  // backdated (SPEC §6.1) still includes everyone who joined before the plan
  // was started.
  const first = !(await latestRound(db, household.id));
  const joinedBy =
    first && household.planStartedAt && household.planStartedAt > start ? household.planStartedAt : start;
  const memberRows = await db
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

  const day = localDate(start, household.timezone);
  const pauseRows = await db
    .select({ userId: pauses.userId })
    .from(pauses)
    .where(and(eq(pauses.householdId, household.id), lte(pauses.fromDate, day), gte(pauses.toDate, day)));
  const householdPaused = pauseRows.some((p) => p.userId === null);
  const pausedUsers = new Set(pauseRows.map((p) => p.userId));
  const members = memberRows.map((m) => ({ userId: m.userId, paused: householdPaused || pausedUsers.has(m.userId) }));

  const [{ value: maxActiveSeq }] = await db
    .select({ value: max(rounds.activeSeq) })
    .from(rounds)
    .where(eq(rounds.householdId, household.id));

  const completedRows = await db
    .select({ taskId: roundItems.taskId, seq: max(rounds.activeSeq) })
    .from(roundItems)
    .innerJoin(rounds, eq(rounds.id, roundItems.roundId))
    .where(
      and(
        eq(rounds.householdId, household.id),
        isNotNull(rounds.activeSeq),
        eq(roundItems.isLeaf, true),
        isNotNull(roundItems.completedAt),
      ),
    )
    .groupBy(roundItems.taskId);

  const assignedRows = await db
    .select({ blockId: roundBlocks.blockId, userId: roundBlocks.assignedUserId, seq: max(rounds.activeSeq) })
    .from(roundBlocks)
    .innerJoin(rounds, eq(rounds.id, roundBlocks.roundId))
    .where(and(eq(rounds.householdId, household.id), isNotNull(roundBlocks.assignedUserId)))
    .groupBy(roundBlocks.blockId, roundBlocks.assignedUserId);

  const extraRows = await db
    .select({ userId: roundMembers.userId, seq: max(rounds.activeSeq) })
    .from(roundMembers)
    .innerJoin(rounds, eq(rounds.id, roundMembers.roundId))
    .where(and(eq(rounds.householdId, household.id), eq(roundMembers.gotExtra, true)))
    .groupBy(roundMembers.userId);

  const lastAssigned = new Map<string, Map<string, number>>();
  for (const row of assignedRows) {
    if (!row.userId || row.seq === null) continue;
    if (!lastAssigned.has(row.blockId)) lastAssigned.set(row.blockId, new Map());
    lastAssigned.get(row.blockId)!.set(row.userId, row.seq);
  }

  const activeSeq = (maxActiveSeq ?? 0) + 1;
  return {
    activeSeq,
    members,
    householdPaused,
    config: await loadConfig(db, household.id),
    lastCompleted: new Map(
      completedRows.filter((r) => r.seq !== null).map((r) => [r.taskId, r.seq as number]),
    ),
    lastAssigned,
    lastExtra: new Map(extraRows.filter((r) => r.seq !== null).map((r) => [r.userId, r.seq as number])),
    fixedAssignments: new Map(activeSeq === 1 ? Object.entries(household.firstRoundAssignments ?? {}) : []),
  };
}

export function planRound(state: PlanningState): RoundPlan {
  const active = state.members.filter((m) => !m.paused).map((m) => m.userId);
  if (state.householdPaused || active.length === 0) {
    return {
      paused: true,
      activeSeq: null,
      members: state.members.map((m) => ({ ...m, paused: true })),
      due: [],
      distribution: null,
    };
  }
  const due = computeDueBlocks(state.config, state.lastCompleted, state.activeSeq);
  const distribution = distributeWithFixed(
    {
      activeSeq: state.activeSeq,
      members: active,
      blocks: due.map((b) => b.id),
      lastAssigned: state.lastAssigned,
      lastExtra: state.lastExtra,
    },
    state.fixedAssignments,
  );
  return { paused: false, activeSeq: state.activeSeq, members: state.members, due, distribution };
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
          intervalRounds: subtask.intervalRounds,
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
