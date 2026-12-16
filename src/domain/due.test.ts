import { describe, expect, it } from "vitest";
import type { ConfigBlock } from "./config";
import { computeDueBlocks, isLeafDue } from "./due";

describe("isLeafDue", () => {
  it("is due when never completed", () => {
    expect(isLeafDue(3, undefined, 1)).toBe(true);
  });

  it("counts rounds since the last completion", () => {
    expect(isLeafDue(1, 4, 5)).toBe(true);
    expect(isLeafDue(3, 4, 5)).toBe(false);
    expect(isLeafDue(3, 4, 6)).toBe(false);
    expect(isLeafDue(3, 4, 7)).toBe(true);
  });

  it("stays due while it is not completed", () => {
    // completed in round 1, due in round 4, expired → still due in 5, 6, …
    expect(isLeafDue(3, 1, 5)).toBe(true);
    expect(isLeafDue(3, 1, 9)).toBe(true);
  });

  it("treats intervals below 1 as 1", () => {
    expect(isLeafDue(0, 4, 5)).toBe(true);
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

  it("drops subtasks, containers and blocks that are not due", () => {
    const last = new Map([
      ["sink", 1],
      ["tiles", 1],
      ["win", 1],
    ]);
    const due = computeDueBlocks(blocks, last, 2);
    expect(due.map((b) => b.id)).toEqual(["bath"]);
    expect(due[0].tasks.map((t) => t.id)).toEqual(["sink", "shower"]);
    // The drain was never done, so it stays due; the tiles wait for the task's interval.
    expect(due[0].tasks[1].subtasks.map((s) => s.id)).toEqual(["drain"]);
    expect(computeDueBlocks(blocks, last, 3)[0].tasks[1].subtasks.map((s) => s.id)).toEqual(["tiles", "drain"]);

    const round4 = computeDueBlocks(blocks, last, 4);
    expect(round4.map((b) => b.id)).toEqual(["bath", "windows"]);
  });

  it("drops a container when none of its subtasks is due", () => {
    const last = new Map([
      ["tiles", 2],
      ["drain", 1],
    ]);
    const due = computeDueBlocks(blocks, last, 2);
    expect(due[0].tasks.map((t) => t.id)).toEqual(["sink"]);
  });

  it("lets subtasks follow their task's interval, each from its own last completion", () => {
    const last = new Map([
      ["tiles", 2],
      ["drain", 1],
    ]);
    expect(computeDueBlocks(blocks, last, 3)[0].tasks[1].subtasks.map((s) => s.id)).toEqual(["drain"]);
    expect(computeDueBlocks(blocks, last, 4)[0].tasks[1].subtasks.map((s) => s.id)).toEqual(["tiles", "drain"]);
  });
});
