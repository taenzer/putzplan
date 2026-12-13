import type { ConfigBlock } from "./config";
import { distributeWithFixed, type DistributionResult } from "./distribution";
import { computeDueBlocks, type DueBlock } from "./due";

/**
 * Planning of rounds (SPEC §7, §8): which blocks are due and who gets them.
 * Used to create a round when it starts and to project the upcoming rounds
 * on the plan page.
 */

/** What the rotation remembers from earlier rounds. */
export interface PlanHistory {
  /** Active sequence number of the round to plan. */
  activeSeq: number;
  config: ConfigBlock[];
  /** Task id → active seq of the round it was last completed in. */
  lastCompleted: ReadonlyMap<string, number>;
  /** Block id → (member id → active seq of the last round the member was assigned the block). */
  lastAssigned: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** Member id → active seq of the last round the member received an extra block. */
  lastExtra: ReadonlyMap<string, number>;
  /** Blocks assigned by hand (block id → user id); only for the first active round. */
  fixedAssignments: ReadonlyMap<string, string>;
}

/** Who takes part in a round. */
export interface RoundAttendance {
  /** Members at round start in join order, with pause flag. */
  members: { userId: string; paused: boolean }[];
  householdPaused: boolean;
}

export interface PlanningState extends PlanHistory, RoundAttendance {}

export interface RoundPlan {
  paused: boolean;
  activeSeq: number | null;
  members: { userId: string; paused: boolean }[];
  due: DueBlock[];
  distribution: DistributionResult | null;
}

/** A stored pause: start dates (YYYY-MM-DD) of the first and last paused round. */
export interface PauseRange {
  /** null = whole household */
  userId: string | null;
  fromDate: string;
  toDate: string;
}

/** Pauses in effect for the round starting on `day` (SPEC §19.8). */
export function pausesOn(pauses: readonly PauseRange[], day: string): { household: boolean; userIds: Set<string> } {
  const active = pauses.filter((p) => p.fromDate <= day && day <= p.toDate);
  return {
    household: active.some((p) => p.userId === null),
    userIds: new Set(active.flatMap((p) => (p.userId ? [p.userId] : []))),
  };
}

export function attendanceOf(
  memberIds: readonly string[],
  paused: { household: boolean; userIds: ReadonlySet<string> },
): RoundAttendance {
  return {
    members: memberIds.map((userId) => ({ userId, paused: paused.household || paused.userIds.has(userId) })),
    householdPaused: paused.household,
  };
}

/**
 * Plans one round. A household pause – or everyone being paused – freezes the
 * round: nothing is distributed and it does not count (SPEC §6.3).
 */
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
 * Plans several rounds in a row, the first being the one `history` leads up
 * to. Every planned round is assumed to be completed in full, so this is what
 * the rotation is expected to look like – not a promise: whatever stays open
 * remains due, and pauses or configuration changes shift the result.
 */
export function projectRounds(history: PlanHistory, rounds: readonly RoundAttendance[]): RoundPlan[] {
  let state = history;
  return rounds.map((attendance) => {
    const plan = planRound({ ...state, ...attendance });
    if (!plan.paused) state = afterRound(state, plan);
    return plan;
  });
}

/** The history after `plan` was carried out completely. */
function afterRound(state: PlanHistory, plan: RoundPlan): PlanHistory {
  const seq = state.activeSeq;
  const lastCompleted = new Map(state.lastCompleted);
  for (const block of plan.due) {
    for (const task of block.tasks) {
      if (task.subtasks.length === 0) lastCompleted.set(task.id, seq);
      for (const subtask of task.subtasks) lastCompleted.set(subtask.id, seq);
    }
  }
  const lastAssigned = new Map<string, ReadonlyMap<string, number>>(state.lastAssigned);
  for (const [blockId, userId] of plan.distribution?.assignments ?? []) {
    lastAssigned.set(blockId, new Map(lastAssigned.get(blockId)).set(userId, seq));
  }
  const lastExtra = new Map(state.lastExtra);
  for (const userId of plan.distribution?.extraMembers ?? []) lastExtra.set(userId, seq);
  // Hand-made assignments only apply to the first round (SPEC §6.1).
  return { ...state, activeSeq: seq + 1, lastCompleted, lastAssigned, lastExtra, fixedAssignments: new Map() };
}
