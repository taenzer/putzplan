import { describe, expect, it } from "vitest";
import { computeStats, type StatsInput } from "./stats";

const base: StatsInput = {
  memberIds: ["a", "b", "c"],
  rounds: [],
  complaints: [],
  handovers: [],
  commentAuthorIds: [],
};
const leaf = (responsibleId: string | null, completedBy: string | null) => ({
  responsibleId,
  completedBy,
});
const byId = (stats: ReturnType<typeof computeStats>) => Object.fromEntries(stats.map((s) => [s.userId, s]));

describe("computeStats", () => {
  it("counts own, others' and expired leaves and the help given", () => {
    const s = byId(
      computeStats({
        ...base,
        rounds: [
          {
            activeMemberIds: ["a", "b"],
            leaves: [leaf("a", "a"), leaf("a", "b"), leaf("a", null), leaf("b", "b"), leaf(null, "a")],
          },
          {
            activeMemberIds: ["a", "b", "c"],
            leaves: [leaf("a", "a"), leaf("c", "a")],
          },
        ],
      }),
    );
    expect(s.a).toMatchObject({
      rounds: 2,
      assigned: 4,
      done: 2,
      doneByOthers: 1,
      expired: 1,
      helped: 2,
      rate: 50,
    });
    expect(s.b).toMatchObject({
      rounds: 2,
      assigned: 1,
      done: 1,
      helped: 1,
      rate: 100,
    });
    expect(s.c).toMatchObject({
      rounds: 1,
      assigned: 1,
      done: 0,
      doneByOthers: 1,
      rate: 0,
    });
  });

  it("counts complaints, handovers and comments", () => {
    const s = byId(
      computeStats({
        ...base,
        complaints: [
          { actorId: "b", completedBy: "a" },
          { actorId: "c", completedBy: "a" },
        ],
        handovers: [
          { fromUserId: "a", toUserId: "b", rejected: true },
          { fromUserId: "c", toUserId: "b", rejected: false },
        ],
        commentAuthorIds: ["a", "a", "c", "gone"],
      }),
    );
    expect(s.a).toMatchObject({
      complainedAbout: 2,
      complaintsFiled: 0,
      handedOver: 1,
      comments: 2,
    });
    expect(s.b).toMatchObject({ complaintsFiled: 1, received: 2, rejected: 1 });
    expect(s.c).toMatchObject({
      complaintsFiled: 1,
      handedOver: 1,
      comments: 1,
    });
  });

  it("ranks by own completion rate, then by how much was done; ties share a place", () => {
    const s = byId(
      computeStats({
        memberIds: ["a", "b", "c", "d", "e"],
        rounds: [
          {
            activeMemberIds: ["a", "b", "c", "d", "e"],
            leaves: [
              leaf("a", "a"),
              leaf("a", null),
              leaf("b", "b"),
              leaf("b", "b"),
              leaf("c", "c"),
              leaf("c", "c"),
              leaf("d", "d"),
              leaf("d", null),
            ],
          },
        ],
        complaints: [],
        handovers: [],
        commentAuthorIds: [],
      }),
    );
    // b and c: 100 % with 2 done each → shared first place; a and d: 50 % → shared third.
    expect([s.a.rank, s.b.rank, s.c.rank, s.d.rank, s.e.rank]).toEqual([3, 1, 1, 3, null]);
  });

  it("puts the one who also helped others ahead at the same rate", () => {
    const s = byId(
      computeStats({
        ...base,
        rounds: [
          {
            activeMemberIds: ["a", "b"],
            leaves: [leaf("a", "a"), leaf("b", "b"), leaf(null, "b")],
          },
        ],
      }),
    );
    expect([s.a.rank, s.b.rank]).toEqual([2, 1]);
  });
});
