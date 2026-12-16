import { describe, expect, it } from "vitest";
import type { ConfigBlock } from "./config";
import { computeDueBlocks, isTaskDue } from "./due";

describe("isTaskDue", () => {
  it("is due when never completed", () => {
    expect(isTaskDue(3, undefined, 1)).toBe(true);
  });

  it("counts rounds since the last completion", () => {
    expect(isTaskDue(1, 4, 5)).toBe(true);
    expect(isTaskDue(3, 4, 5)).toBe(false);
    expect(isTaskDue(3, 4, 6)).toBe(false);
    expect(isTaskDue(3, 4, 7)).toBe(true);
  });

  it("stays due while it is not completed", () => {
    // completed in round 1, due in round 4, expired → still due in 5, 6, …
    expect(isTaskDue(3, 1, 5)).toBe(true);
    expect(isTaskDue(3, 1, 9)).toBe(true);
  });

  it("treats intervals below 1 as 1", () => {
    expect(isTaskDue(0, 4, 5)).toBe(true);
  });
});

describe("computeDueBlocks", () => {
  const blocks: ConfigBlock[] = [
    {
      id: "bath",
      name: "Bad",
      tasks: [
        { id: "sink", name: "Waschbecken", description: null, intervalRounds: 1, subtasks: [] },
        {
          id: "shower",
          name: "Dusche",
          description: "Mit Kalkreiniger",
          intervalRounds: 2,
          subtasks: [
            { id: "tiles", name: "Fliesen", description: null },
            { id: "drain", name: "Abfluss", description: "Haare entfernen" },
          ],
        },
      ],
    },
    {
      id: "windows",
      name: "Fenster",
      tasks: [{ id: "win", name: "Fenster putzen", description: null, intervalRounds: 3, subtasks: [] }],
    },
    { id: "empty", name: "Leer", tasks: [] },
  ];

  it("returns everything that was never completed", () => {
    const due = computeDueBlocks(blocks, new Map(), 1);
    expect(due.map((b) => b.id)).toEqual(["bath", "windows"]);
    expect(due[0].tasks[1]).toMatchObject({ id: "shower", intervalRounds: 2 });
    expect(due[0].tasks[1].subtasks.map((s) => s.id)).toEqual(["tiles", "drain"]);
  });

  it("carries descriptions of tasks and subtasks along", () => {
    const due = computeDueBlocks(blocks, new Map(), 1);
    expect(due[0].tasks.map((t) => t.description)).toEqual([null, "Mit Kalkreiniger"]);
    expect(due[0].tasks[1].subtasks.map((s) => s.description)).toEqual([null, "Haare entfernen"]);
  });

  it("drops tasks and blocks that are not due", () => {
    const last = new Map([
      ["sink", 1],
      ["shower", 1],
      ["win", 1],
    ]);
    const due = computeDueBlocks(blocks, last, 2);
    expect(due.map((b) => b.id)).toEqual(["bath"]);
    expect(due[0].tasks.map((t) => t.id)).toEqual(["sink"]);

    const round3 = computeDueBlocks(blocks, last, 3);
    expect(round3[0].tasks.map((t) => t.id)).toEqual(["sink", "shower"]);
    expect(round3.map((b) => b.id)).toEqual(["bath"]);
    expect(computeDueBlocks(blocks, last, 4).map((b) => b.id)).toEqual(["bath", "windows"]);
  });

  it("treats a task and its subtasks as one: all subtasks come back until the task was completed", () => {
    // Subtask completions alone do not count; only the task's completion
    // (all subtasks done in the same round) starts its interval.
    const partly = computeDueBlocks(blocks, new Map([["tiles", 1]]), 2);
    expect(partly[0].tasks[1].subtasks.map((s) => s.id)).toEqual(["tiles", "drain"]);

    const done = new Map([["shower", 1]]);
    expect(computeDueBlocks(blocks, done, 2)[0].tasks.map((t) => t.id)).toEqual(["sink"]);
    expect(computeDueBlocks(blocks, done, 3)[0].tasks[1].subtasks.map((s) => s.id)).toEqual(["tiles", "drain"]);
  });
});
