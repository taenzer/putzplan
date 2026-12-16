import { describe, expect, it } from "vitest";
import type { ConfigBlock } from "./config";
import { attendanceOf, pausesOn, projectRounds, type PlanHistory, type RoundAttendance } from "./plan";

const task = (id: string, intervalRounds = 1) => ({ id, name: id, description: null, intervalRounds, subtasks: [] });
const sub = (id: string) => ({ id, name: id, description: null });

const config: ConfigBlock[] = [
  { id: "kitchen", name: "Küche", tasks: [task("dishes")] },
  { id: "bath", name: "Bad", tasks: [task("sink")] },
  { id: "windows", name: "Fenster", tasks: [task("glass", 3)] },
  {
    id: "hall",
    name: "Flur",
    tasks: [{ ...task("floor", 2), subtasks: [sub("sweep"), sub("mop")] }],
  },
];

const fresh = (overrides: Partial<PlanHistory> = {}): PlanHistory => ({
  activeSeq: 1,
  config,
  lastCompleted: new Map(),
  lastAssigned: new Map(),
  lastExtra: new Map(),
  fixedAssignments: new Map(),
  ...overrides,
});

const everyone = (ids: string[]): RoundAttendance => attendanceOf(ids, { household: false, userIds: new Set() });
const AB = ["A", "B"];

describe("projectRounds", () => {
  it("rotates every block through the members", () => {
    const plans = projectRounds(fresh({ config: config.slice(0, 2) }), [everyone(AB), everyone(AB), everyone(AB)]);
    const kitchen = plans.map((p) => p.distribution!.assignments.get("kitchen"));
    expect(kitchen[0]).not.toBe(kitchen[1]);
    expect(kitchen[2]).toBe(kitchen[0]);
    expect(plans.map((p) => p.activeSeq)).toEqual([1, 2, 3]);
  });

  it("keeps intervals, assuming every round is completed", () => {
    const plans = projectRounds(fresh(), Array.from({ length: 4 }, () => everyone(AB)));
    expect(plans.map((p) => p.due.some((b) => b.id === "windows"))).toEqual([true, false, false, true]);
    expect(plans.map((p) => p.due.some((b) => b.id === "hall"))).toEqual([true, false, true, false]);
    const hall = plans[2].due.find((b) => b.id === "hall")!.tasks[0].subtasks.map((s) => s.id);
    expect(hall).toEqual(["sweep", "mop"]);
  });

  it("starts from what is still open: undone leaves stay due", () => {
    const plans = projectRounds(fresh({ activeSeq: 3, lastCompleted: new Map([["glass", 2]]) }), [everyone(AB)]);
    expect(plans[0].due.map((b) => b.id)).not.toContain("windows");
    expect(plans[0].due.map((b) => b.id)).toContain("kitchen");
  });

  it("freezes paused rounds: they do not count for the rotation", () => {
    const paused = attendanceOf(AB, { household: true, userIds: new Set() });
    const plans = projectRounds(fresh({ config: config.slice(0, 2) }), [everyone(AB), paused, everyone(AB)]);
    expect(plans.map((p) => [p.paused, p.activeSeq])).toEqual([
      [false, 1],
      [true, null],
      [false, 2],
    ]);
    expect(plans[1].due).toEqual([]);
    const withoutPause = projectRounds(fresh({ config: config.slice(0, 2) }), [everyone(AB), everyone(AB)]);
    expect(plans[2].distribution!.assignments).toEqual(withoutPause[1].distribution!.assignments);
  });

  it("leaves paused members out and treats everyone paused as a household pause", () => {
    const bPaused = attendanceOf(AB, { household: false, userIds: new Set(["B"]) });
    const allPaused = attendanceOf(AB, { household: false, userIds: new Set(AB) });
    const [first, second] = projectRounds(fresh(), [bPaused, allPaused]);
    expect(new Set(first.distribution!.assignments.values())).toEqual(new Set(["A"]));
    expect(second.paused).toBe(true);
  });

  it("applies hand-made assignments to the first round only", () => {
    const fixed = new Map([
      ["kitchen", "B"],
      ["bath", "B"],
    ]);
    const plans = projectRounds(fresh({ config: config.slice(0, 2), fixedAssignments: fixed }), [everyone(AB), everyone(AB)]);
    expect([...plans[0].distribution!.assignments.values()]).toEqual(["B", "B"]);
    // From the second round on the app distributes again: one block each.
    expect([...plans[1].distribution!.assignments.values()].sort()).toEqual(["A", "B"]);
  });
});

describe("pausesOn", () => {
  const ranges = [
    { userId: "A", fromDate: "2026-12-14", toDate: "2026-12-28" },
    { userId: null, fromDate: "2027-01-04", toDate: "2027-01-04" },
  ];

  it("finds the pauses covering a round start", () => {
    expect(pausesOn(ranges, "2026-12-07")).toEqual({ household: false, userIds: new Set() });
    expect(pausesOn(ranges, "2026-12-21")).toEqual({ household: false, userIds: new Set(["A"]) });
    expect(pausesOn(ranges, "2026-12-28")).toEqual({ household: false, userIds: new Set(["A"]) });
    expect(pausesOn(ranges, "2027-01-04")).toEqual({ household: true, userIds: new Set() });
  });
});
