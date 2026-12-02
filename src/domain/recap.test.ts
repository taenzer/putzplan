import { describe, expect, it } from "vitest";
import { completionRate, computeRecap } from "./recap";

describe("computeRecap", () => {
  const recap = computeRecap(
    [
      { userId: "A", paused: false },
      { userId: "B", paused: false },
      { userId: "C", paused: true },
    ],
    [
      { id: "1", path: ["Bad", "Waschbecken"], responsibleId: "A", completedBy: "A" },
      { id: "2", path: ["Bad", "Spiegel"], responsibleId: "A", completedBy: "B" },
      { id: "3", path: ["Küche", "Herd"], responsibleId: "B", completedBy: null },
      { id: "4", path: ["Flur", "Saugen"], responsibleId: null, completedBy: "B" },
      { id: "5", path: ["Flur", "Wischen"], responsibleId: null, completedBy: null },
    ],
  );

  it("counts per member", () => {
    expect(recap.members).toEqual([
      { userId: "A", paused: false, responsibleTotal: 2, responsibleDone: 2, doneForOthers: 0 },
      { userId: "B", paused: false, responsibleTotal: 1, responsibleDone: 0, doneForOthers: 2 },
      { userId: "C", paused: true, responsibleTotal: 0, responsibleDone: 0, doneForOthers: 0 },
    ]);
  });

  it("lists expired leaves with names", () => {
    expect(recap.notDone).toEqual([
      { leafId: "3", path: ["Küche", "Herd"], responsibleId: "B" },
      { leafId: "5", path: ["Flur", "Wischen"], responsibleId: null },
    ]);
  });

  it("lists takeovers, including orphaned items", () => {
    expect(recap.takeovers).toEqual([
      { leafId: "2", path: ["Bad", "Spiegel"], doneBy: "B", for: "A" },
      { leafId: "4", path: ["Flur", "Saugen"], doneBy: "B", for: null },
    ]);
  });

  it("computes completion rates", () => {
    expect(completionRate(recap.members[0])).toBe(100);
    expect(completionRate(recap.members[1])).toBe(0);
    expect(completionRate(recap.members[2])).toBeNull();
  });
});
