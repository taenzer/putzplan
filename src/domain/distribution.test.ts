import { describe, expect, it } from "vitest";
import { distributeBlocks, distributeWithFixed, type DistributionResult } from "./distribution";

/** Simulates consecutive rounds, feeding each result back as history. */
function simulate(
  rounds: number,
  membersFor: (seq: number) => string[],
  blocksFor: (seq: number) => string[],
): DistributionResult[] {
  const lastAssigned = new Map<string, Map<string, number>>();
  const lastExtra = new Map<string, number>();
  const results: DistributionResult[] = [];
  for (let seq = 1; seq <= rounds; seq++) {
    const result = distributeBlocks({
      activeSeq: seq,
      members: membersFor(seq),
      blocks: blocksFor(seq),
      lastAssigned,
      lastExtra,
    });
    for (const [block, member] of result.assignments) {
      if (!lastAssigned.has(block)) lastAssigned.set(block, new Map());
      lastAssigned.get(block)!.set(member, seq);
    }
    for (const m of result.extraMembers) lastExtra.set(m, seq);
    results.push(result);
  }
  return results;
}

function countPerMember(results: DistributionResult[], block: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const r of results) {
    const m = r.assignments.get(block);
    if (m) counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  return counts;
}

const ABC = ["A", "B", "C"];

describe("distributeBlocks", () => {
  it("returns nothing without active members", () => {
    const r = distributeBlocks({ activeSeq: 1, members: [], blocks: ["x"], lastAssigned: new Map(), lastExtra: new Map() });
    expect(r.assignments.size).toBe(0);
  });

  it("gives everyone a zero quota without blocks", () => {
    const r = distributeBlocks({ activeSeq: 1, members: ABC, blocks: [], lastAssigned: new Map(), lastExtra: new Map() });
    expect(r.assignments.size).toBe(0);
    expect([...r.quota.values()]).toEqual([0, 0, 0]);
  });

  it("assigns every block and balances counts to ±1", () => {
    const blocks = ["b1", "b2", "b3", "b4", "b5", "b6", "b7"];
    const [r] = simulate(1, () => ABC, () => blocks);
    expect(r.assignments.size).toBe(7);
    const perMember = new Map<string, number>();
    for (const m of r.assignments.values()) perMember.set(m, (perMember.get(m) ?? 0) + 1);
    expect([...perMember.values()].sort()).toEqual([2, 2, 3]);
    expect(r.extraMembers.size).toBe(1);
    for (const [m, q] of r.quota) expect(perMember.get(m)).toBe(q);
  });

  it("rotates like a Latin square when blocks = members", () => {
    const blocks = ["kitchen", "bath", "hall"];
    const results = simulate(6, () => ABC, () => blocks);
    // Within every window of 3 rounds each member has each block exactly once.
    for (const window of [results.slice(0, 3), results.slice(3, 6)]) {
      for (const block of blocks) {
        expect([...countPerMember(window, block).values()]).toEqual([1, 1, 1]);
      }
    }
    // No one keeps a block two rounds in a row.
    for (let i = 1; i < results.length; i++) {
      for (const block of blocks) {
        expect(results[i].assignments.get(block)).not.toBe(results[i - 1].assignments.get(block));
      }
    }
  });

  it("rotates extra blocks and keeps long-term counts fair", () => {
    const blocks = ["b1", "b2", "b3", "b4"];
    const results = simulate(12, () => ABC, () => blocks);
    const extras = new Map<string, number>();
    for (const r of results) for (const m of r.extraMembers) extras.set(m, (extras.get(m) ?? 0) + 1);
    expect([...extras.values()]).toEqual([4, 4, 4]);
    for (const block of blocks) {
      const counts = [...countPerMember(results, block).values()];
      expect(counts).toHaveLength(3);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  });

  it("moves a rare block through all members (every 3rd round, 3 members)", () => {
    const results = simulate(
      9,
      () => ABC,
      (seq) => (seq % 3 === 1 ? ["kitchen", "bath", "hall", "windows"] : ["kitchen", "bath", "hall"]),
    );
    const windowHolders = [0, 3, 6].map((i) => results[i].assignments.get("windows"));
    expect(new Set(windowHolders).size).toBe(3);
  });

  it("prefers a returning member for the block they have gone longest without", () => {
    const blocks = ["kitchen", "bath", "hall"];
    // C is paused in rounds 2–4.
    const results = simulate(5, (seq) => (seq >= 2 && seq <= 4 ? ["A", "B"] : ABC), () => blocks);
    const holderOf = (r: DistributionResult, member: string) =>
      [...r.assignments].filter(([, m]) => m === member).map(([b]) => b);
    const [cHad] = holderOf(results[0], "C");
    const cGets = holderOf(results[4], "C");
    // C never had the other two blocks, so C gets one of them, not the old one.
    expect(cGets).toHaveLength(1);
    expect(cGets[0]).not.toBe(cHad);
    // Rounds 2–4 only involve A and B.
    for (const r of results.slice(1, 4)) expect(holderOf(r, "C")).toEqual([]);
  });

  it("is deterministic", () => {
    const a = simulate(5, () => ABC, () => ["x", "y", "z", "w"]);
    const b = simulate(5, () => ABC, () => ["x", "y", "z", "w"]);
    expect(a.map((r) => [...r.assignments])).toEqual(b.map((r) => [...r.assignments]));
  });
});

describe("distributeWithFixed", () => {
  const input = (blocks: string[]) => ({
    activeSeq: 1,
    members: ABC,
    blocks,
    lastAssigned: new Map<string, Map<string, number>>(),
    lastExtra: new Map<string, number>(),
  });

  it("keeps the fixed assignments and distributes the rest", () => {
    const r = distributeWithFixed(input(["b1", "b2", "b3", "b4"]), new Map([["b1", "C"], ["b2", "C"]]));
    expect(r.assignments.get("b1")).toBe("C");
    expect(r.assignments.get("b2")).toBe("C");
    expect(r.assignments.size).toBe(4);
    // Quota and extras follow the actual counts: C has 2 of 4 blocks (base 1).
    expect(r.quota.get("C")).toBe([...r.assignments.values()].filter((m) => m === "C").length);
    expect([...r.quota.values()].reduce((a, b) => a + b)).toBe(4);
    expect(r.extraMembers.has("C")).toBe(true);
  });

  it("ignores blocks that are not due and members that are not active", () => {
    const fixed = new Map([
      ["gone", "A"],
      ["b1", "Z"],
    ]);
    expect(distributeWithFixed(input(["b1", "b2", "b3"]), fixed)).toEqual(distributeBlocks(input(["b1", "b2", "b3"])));
  });
});
