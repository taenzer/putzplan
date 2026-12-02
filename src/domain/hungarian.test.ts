import { describe, expect, it } from "vitest";
import { solveAssignment } from "./hungarian";

function permutations(n: number): number[][] {
  if (n === 0) return [[]];
  const result: number[][] = [];
  for (const rest of permutations(n - 1)) {
    for (let i = 0; i <= rest.length; i++) result.push([...rest.slice(0, i), n - 1, ...rest.slice(i)]);
  }
  return result;
}

function total(cost: number[][], assignment: number[]): number {
  return assignment.reduce((sum, col, row) => sum + cost[row][col], 0);
}

// Small deterministic PRNG so failures are reproducible.
function prng(seed: number) {
  return () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
}

describe("solveAssignment", () => {
  it("handles the empty matrix", () => {
    expect(solveAssignment([])).toEqual([]);
  });

  it("finds a known optimum", () => {
    const cost = [
      [4, 1, 3],
      [2, 0, 5],
      [3, 2, 2],
    ];
    const assignment = solveAssignment(cost);
    expect(total(cost, assignment)).toBe(5);
    expect(new Set(assignment).size).toBe(3);
  });

  it("matches brute force on random matrices", () => {
    const random = prng(42);
    for (let n = 1; n <= 6; n++) {
      for (let trial = 0; trial < 20; trial++) {
        const cost = Array.from({ length: n }, () =>
          Array.from({ length: n }, () => Math.floor(random() * 50) - 10),
        );
        const best = Math.min(...permutations(n).map((p) => total(cost, p)));
        const assignment = solveAssignment(cost);
        expect(new Set(assignment).size).toBe(n);
        expect(total(cost, assignment)).toBe(best);
      }
    }
  });

  it("rejects non-square matrices", () => {
    expect(() => solveAssignment([[1, 2]])).toThrow();
  });
});
