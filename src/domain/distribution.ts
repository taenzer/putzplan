import { solveAssignment } from "./hungarian";

/**
 * Round-robin distribution of due blocks (SPEC §8).
 *
 * 1. Every active member gets ⌊B/M⌋ or ⌈B/M⌉ blocks. The `B mod M` extra
 *    slots go to whoever has gone longest without an extra.
 * 2. Every block has its own queue: the member who has gone longest without
 *    the block (by original assignment) has priority; never → first.
 * 3. Blocks are matched to slots with a min-cost assignment where the cost is
 *    the member's rank in the block's queue (plus a small tie-breaker that
 *    prefers longer waits).
 *
 * Ties are broken by join order, rotated by one position per round, so the
 * result is deterministic.
 */

export interface DistributionInput {
  /** Active sequence number of the round being distributed (1-based). */
  activeSeq: number;
  /** Active (non-paused) members in join order. */
  members: readonly string[];
  /** Due blocks in admin order. */
  blocks: readonly string[];
  /** blockId → (memberId → active seq of the last round the member was assigned the block). */
  lastAssigned: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** memberId → active seq of the last round the member received an extra block. */
  lastExtra: ReadonlyMap<string, number>;
}

export interface DistributionResult {
  /** blockId → memberId */
  assignments: Map<string, string>;
  /** Members that received one of the extra slots this round. */
  extraMembers: Set<string>;
  /** memberId → number of blocks */
  quota: Map<string, number>;
}

/** Large enough that a rank step always outweighs the wait tie-breaker. */
const RANK_WEIGHT = 100_000;
const MAX_WAIT = RANK_WEIGHT - 1;

export function distributeBlocks(input: DistributionInput): DistributionResult {
  const { activeSeq, members, blocks } = input;
  const result: DistributionResult = {
    assignments: new Map(),
    extraMembers: new Set(),
    quota: new Map(),
  };
  if (members.length === 0) return result;

  const tieOrder = rotate(members, activeSeq);
  const tieIndex = new Map(tieOrder.map((m, i) => [m, i]));
  const base = Math.floor(blocks.length / members.length);
  const extras = blocks.length % members.length;

  // 1. Quota with rotating extra slots.
  const extraRanking = [...tieOrder].sort(
    (a, b) =>
      (input.lastExtra.get(a) ?? -Infinity) - (input.lastExtra.get(b) ?? -Infinity) ||
      tieIndex.get(a)! - tieIndex.get(b)!,
  );
  for (const m of extraRanking.slice(0, extras)) result.extraMembers.add(m);
  for (const m of tieOrder) result.quota.set(m, base + (result.extraMembers.has(m) ? 1 : 0));
  if (blocks.length === 0) return result;

  // 2. Expand quota into slots and build the cost matrix.
  const slots: string[] = [];
  for (const m of tieOrder) {
    for (let i = 0; i < result.quota.get(m)!; i++) slots.push(m);
  }

  const cost = blocks.map((blockId) => {
    const history = input.lastAssigned.get(blockId);
    const wait = (m: string) => {
      const last = history?.get(m);
      return last === undefined ? MAX_WAIT : Math.min(activeSeq - last, MAX_WAIT - 1);
    };
    const queue = [...tieOrder].sort(
      (a, b) => wait(b) - wait(a) || tieIndex.get(a)! - tieIndex.get(b)!,
    );
    const rank = new Map(queue.map((m, i) => [m, i]));
    return slots.map((m) => rank.get(m)! * RANK_WEIGHT - wait(m));
  });

  // 3. Min-cost matching.
  const matching = solveAssignment(cost);
  blocks.forEach((blockId, row) => {
    result.assignments.set(blockId, slots[matching[row]]);
  });
  return result;
}

function rotate<T>(items: readonly T[], by: number): T[] {
  if (items.length === 0) return [];
  const shift = ((by % items.length) + items.length) % items.length;
  return [...items.slice(shift), ...items.slice(0, shift)];
}
