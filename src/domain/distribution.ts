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

/**
 * Distribution with some blocks assigned by hand (the first round, when a
 * household takes over a plan that already runs, SPEC §6.1). Fixed
 * assignments win as long as the block is due and the member active; the
 * remaining blocks are distributed as usual. Quota and extra slots follow the
 * actual counts, so the rotation of extras continues from there.
 */
export function distributeWithFixed(
  input: DistributionInput,
  fixed: ReadonlyMap<string, string>,
): DistributionResult {
  const fixedHere = new Map(
    [...fixed].filter(([blockId, memberId]) => input.blocks.includes(blockId) && input.members.includes(memberId)),
  );
  if (fixedHere.size === 0) return distributeBlocks(input);
  const rest = distributeBlocks({ ...input, blocks: input.blocks.filter((b) => !fixedHere.has(b)) });

  const assignments = new Map(input.blocks.map((b) => [b, fixedHere.get(b) ?? rest.assignments.get(b)!]));
  const quota = new Map(input.members.map((m) => [m, 0]));
  for (const m of assignments.values()) quota.set(m, quota.get(m)! + 1);
  const base = Math.floor(input.blocks.length / input.members.length);
  const extraMembers = new Set(input.members.filter((m) => quota.get(m)! > base));
  return { assignments, extraMembers, quota };
}

/**
 * Assigns blocks that join a running round (configuration applied right away,
 * SPEC §5.3) without touching existing assignments: each block goes to the
 * member with the fewest blocks in the round so far, then to whoever has gone
 * longest without the block, then by the rotated join order.
 *
 * @param current memberId → number of blocks the member already has this round
 */
export function assignAddedBlocks(
  input: Omit<DistributionInput, "lastExtra">,
  current: ReadonlyMap<string, number>,
): Map<string, string> {
  const assignments = new Map<string, string>();
  if (input.members.length === 0) return assignments;
  const tieOrder = rotate(input.members, input.activeSeq);
  const count = new Map(tieOrder.map((m) => [m, current.get(m) ?? 0]));
  for (const blockId of input.blocks) {
    const history = input.lastAssigned.get(blockId);
    const last = (m: string) => history?.get(m) ?? -Infinity;
    const [member] = [...tieOrder].sort((a, b) => count.get(a)! - count.get(b)! || last(a) - last(b));
    assignments.set(blockId, member);
    count.set(member, count.get(member)! + 1);
  }
  return assignments;
}

function rotate<T>(items: readonly T[], by: number): T[] {
  if (items.length === 0) return [];
  const shift = ((by % items.length) + items.length) % items.length;
  return [...items.slice(shift), ...items.slice(0, shift)];
}
