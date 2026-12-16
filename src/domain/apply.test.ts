import { describe, expect, it } from "vitest";
import { planApply, type SnapshotItem } from "./apply";
import { assignAddedBlocks } from "./distribution";
import type { DueBlock } from "./due";

const leaf = (id: string, intervalRounds = 1) => ({ id, name: id, description: null, intervalRounds, subtasks: [] });
const container = (id: string, subs: string[]) => ({
  id,
  name: id,
  description: null,
  intervalRounds: 1,
  subtasks: subs.map((s) => ({ id: s, name: s, description: null })),
});

const roundBlocks = [
  { id: "rb-bath", blockId: "bath", holderId: "A" },
  { id: "rb-hall", blockId: "hall", holderId: "B" },
];
const item = (id: string, roundBlockId: string, extra: Partial<SnapshotItem> = {}): SnapshotItem => ({
  id,
  roundBlockId,
  taskId: id.replace("i-", ""),
  parentItemId: null,
  isLeaf: true,
  completed: false,
  responsibleId: roundBlockId === "rb-bath" ? "A" : "B",
  ...extra,
});
const roundItems: SnapshotItem[] = [
  item("i-sink", "rb-bath", { completed: true }),
  item("i-shower", "rb-bath", { isLeaf: false, responsibleId: "C" }),
  item("i-tiles", "rb-bath", { parentItemId: "i-shower", responsibleId: "C", completed: true }),
  item("i-drain", "rb-bath", { parentItemId: "i-shower", responsibleId: "C" }),
  item("i-sweep", "rb-hall"),
];

describe("planApply", () => {
  it("changes nothing structural when the configuration is the same", () => {
    const due: DueBlock[] = [
      { id: "bath", name: "Bad", tasks: [leaf("sink"), container("shower", ["tiles", "drain"])] },
      { id: "hall", name: "Flur", tasks: [leaf("sweep")] },
    ];
    const plan = planApply(due, roundBlocks, roundItems);
    expect(plan.blocksToAdd).toEqual([]);
    expect(plan.blocksToDelete).toEqual([]);
    expect(plan.itemsToAdd).toEqual([]);
    expect(plan.itemsToDelete).toEqual([]);
    expect(plan.itemsToUpdate.every((u) => !u.reopen)).toBe(true);
    expect(plan.blocksToUpdate.map((b) => [b.id, b.name, b.position])).toEqual([
      ["rb-bath", "Bad", 0],
      ["rb-hall", "Flur", 1],
    ]);
  });

  it("adds new tasks and subtasks with the current holder and the task's responsible person", () => {
    const due: DueBlock[] = [
      {
        id: "bath",
        name: "Bad",
        tasks: [leaf("mirror"), leaf("sink"), container("shower", ["tiles", "drain", "grout"]), container("tub", ["rim"])],
      },
      { id: "hall", name: "Flur", tasks: [leaf("sweep")] },
    ];
    const plan = planApply(due, roundBlocks, roundItems);
    const added = plan.itemsToAdd.find((a) => a.roundBlockId === "rb-bath")!.items;
    expect(added.map((i) => [i.taskId, i.parent, i.responsibleId, i.position])).toEqual([
      ["mirror", null, "A", 0],
      ["grout", "i-shower", "C", 2],
      ["tub", null, "A", 3],
      ["rim", "new:bath:tub", "A", 0],
    ]);
    expect(plan.containersToSync).toContain("i-shower");
  });

  it("drops open items that are gone and keeps checked-off ones", () => {
    const due: DueBlock[] = [{ id: "bath", name: "Bad", tasks: [container("shower", ["drain"])] }];
    const plan = planApply(due, roundBlocks, roundItems);
    // The sink was checked off and stays; the open hall block leaves the round.
    expect(plan.keptItems).toEqual([
      { id: "i-tiles", position: 1 },
      { id: "i-sink", position: 1 },
    ]);
    expect(plan.blocksToDelete).toEqual(["rb-hall"]);
    expect(plan.itemsToDelete).toEqual(["i-sweep"]);
  });

  it("keeps a container with its checked-off subtasks when the task is gone", () => {
    const due: DueBlock[] = [{ id: "bath", name: "Bad", tasks: [leaf("sink")] }];
    const plan = planApply(due, roundBlocks, roundItems);
    expect(plan.itemsToDelete).toContain("i-drain");
    expect(plan.itemsToDelete).not.toContain("i-shower");
    expect(plan.keptItems).toContainEqual({ id: "i-shower", position: 1 });
    expect(plan.containersToSync).toEqual(["i-shower"]);
  });

  it("reopens items that switch between leaf and container", () => {
    const due: DueBlock[] = [
      { id: "bath", name: "Bad", tasks: [container("sink", ["tap"]), leaf("shower")] },
      { id: "hall", name: "Flur", tasks: [leaf("sweep")] },
    ];
    const plan = planApply(due, roundBlocks, roundItems);
    expect(plan.itemsToUpdate.filter((u) => u.reopen).map((u) => [u.id, u.isLeaf])).toEqual([
      ["i-sink", false],
      ["i-shower", true],
    ]);
    expect(plan.itemsToDelete).toEqual(["i-tiles", "i-drain"]);
    expect(plan.itemsToAdd[0].items.map((i) => [i.taskId, i.parent])).toEqual([["tap", "i-sink"]]);
  });

  it("returns blocks new to the round for assignment", () => {
    const due: DueBlock[] = [
      { id: "kitchen", name: "Küche", tasks: [container("stove", ["knobs"])] },
      { id: "hall", name: "Flur", tasks: [leaf("sweep")] },
    ];
    const plan = planApply(due, roundBlocks, roundItems);
    expect(plan.blocksToAdd.map((b) => [b.blockId, b.position, b.items.map((i) => i.taskId)])).toEqual([
      ["kitchen", 0, ["stove", "knobs"]],
    ]);
    // Bath only keeps the checked-off sink and the shower with its done tiles.
    expect(plan.keptBlocks).toEqual([{ id: "rb-bath", position: 2 }]);
  });
});

describe("assignAddedBlocks", () => {
  it("gives new blocks to whoever has the fewest blocks, then the longest wait", () => {
    const assignments = assignAddedBlocks(
      {
        activeSeq: 3,
        members: ["A", "B", "C"],
        blocks: ["kitchen", "windows"],
        lastAssigned: new Map([["kitchen", new Map([["B", 2]])]]),
      },
      new Map([
        ["A", 2],
        ["B", 1],
        ["C", 1],
      ]),
    );
    expect(assignments).toEqual(
      new Map([
        ["kitchen", "C"],
        ["windows", "B"],
      ]),
    );
  });
});
