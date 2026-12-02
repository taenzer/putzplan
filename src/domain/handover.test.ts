import { describe, expect, it } from "vitest";
import { isContainerComplete, planHandover, planRejection, type RoundBlockNode } from "./handover";

const block: RoundBlockNode = {
  id: "bath",
  holderId: "A",
  items: [
    { id: "sink", parentId: null, isLeaf: true, responsibleId: "A", completed: true },
    { id: "shower", parentId: null, isLeaf: false, responsibleId: "A", completed: false },
    { id: "tiles", parentId: "shower", isLeaf: true, responsibleId: "A", completed: false },
    { id: "drain", parentId: "shower", isLeaf: true, responsibleId: "C", completed: false },
    { id: "curtain", parentId: "shower", isLeaf: true, responsibleId: "A", completed: true },
    { id: "mirror", parentId: null, isLeaf: true, responsibleId: "A", completed: false },
  ],
};

describe("planHandover", () => {
  it("moves all own open items of a block", () => {
    expect(planHandover(block, { kind: "block" }, "A")).toEqual({
      ok: true,
      itemIds: ["shower", "tiles", "mirror"],
      movesBlock: true,
    });
  });

  it("moves a container with its own open subtasks", () => {
    expect(planHandover(block, { kind: "item", itemId: "shower" }, "A")).toEqual({
      ok: true,
      itemIds: ["shower", "tiles"],
      movesBlock: false,
    });
  });

  it("moves a single subtask", () => {
    expect(planHandover(block, { kind: "item", itemId: "drain" }, "C")).toEqual({
      ok: true,
      itemIds: ["drain"],
      movesBlock: false,
    });
  });

  it("only the responsible person can hand over", () => {
    expect(planHandover(block, { kind: "block" }, "C")).toEqual({ ok: false, error: "not_responsible" });
    expect(planHandover(block, { kind: "item", itemId: "drain" }, "A")).toEqual({
      ok: false,
      error: "not_responsible",
    });
  });

  it("rejects completed items and unknown ids", () => {
    expect(planHandover(block, { kind: "item", itemId: "sink" }, "A")).toEqual({ ok: false, error: "nothing_open" });
    expect(planHandover(block, { kind: "item", itemId: "nope" }, "A")).toEqual({ ok: false, error: "not_found" });
  });

  it("rejects a block without open items", () => {
    const done: RoundBlockNode = {
      id: "x",
      holderId: "A",
      items: [{ id: "i", parentId: null, isLeaf: true, responsibleId: "A", completed: true }],
    };
    expect(planHandover(done, { kind: "block" }, "A")).toEqual({ ok: false, error: "nothing_open" });
  });
});

describe("planRejection", () => {
  it("returns only items still open and still with the recipient", () => {
    const items = [
      { id: "a", parentId: null, isLeaf: true, responsibleId: "B", completed: false },
      { id: "b", parentId: null, isLeaf: true, responsibleId: "B", completed: true },
      { id: "c", parentId: null, isLeaf: true, responsibleId: "D", completed: false },
      { id: "d", parentId: null, isLeaf: true, responsibleId: "B", completed: false },
    ];
    expect(planRejection(items, ["a", "b", "c"], "B")).toEqual(["a"]);
  });
});

describe("isContainerComplete", () => {
  it("requires all subtasks", () => {
    expect(isContainerComplete([{ completed: true }, { completed: false }])).toBe(false);
    expect(isContainerComplete([{ completed: true }, { completed: true }])).toBe(true);
    expect(isContainerComplete([])).toBe(false);
  });
});
