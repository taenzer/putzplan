import { describe, expect, it } from "vitest";
import { computeFairnessHint, containerDoer } from "./fairness";

describe("computeFairnessHint", () => {
  it("does not trigger below the threshold", () => {
    expect(
      computeFairnessHint({
        responsible: "A",
        threshold: 2,
        history: [
          { activeSeq: 4, doer: "A" },
          { activeSeq: 1, doer: "B" },
        ],
        candidates: ["B", "C"],
      }),
    ).toBeNull();
  });

  it("triggers after X times in a row and suggests who never did it", () => {
    const hint = computeFairnessHint({
      responsible: "A",
      threshold: 2,
      history: [
        { activeSeq: 7, doer: "A" },
        { activeSeq: 4, doer: "A" },
        { activeSeq: 1, doer: "B" },
      ],
      candidates: ["B", "C"],
    });
    expect(hint).toEqual({ streak: 2, suggested: "C", suggestedLastDoneSeq: null });
  });

  it("suggests the candidate who has gone longest without", () => {
    const hint = computeFairnessHint({
      responsible: "A",
      threshold: 2,
      history: [
        { activeSeq: 9, doer: "A" },
        { activeSeq: 8, doer: "A" },
        { activeSeq: 7, doer: "A" },
        { activeSeq: 5, doer: "C" },
        { activeSeq: 2, doer: "B" },
      ],
      candidates: ["B", "C"],
    });
    expect(hint).toEqual({ streak: 3, suggested: "B", suggestedLastDoneSeq: 2 });
  });

  it("an expired occurrence breaks the streak", () => {
    expect(
      computeFairnessHint({
        responsible: "A",
        threshold: 2,
        history: [
          { activeSeq: 3, doer: "A" },
          { activeSeq: 2, doer: null },
          { activeSeq: 1, doer: "A" },
        ],
        candidates: ["B"],
      }),
    ).toBeNull();
  });

  it("returns null without candidates", () => {
    expect(
      computeFairnessHint({
        responsible: "A",
        threshold: 1,
        history: [{ activeSeq: 1, doer: "A" }],
        candidates: ["A"],
      }),
    ).toBeNull();
  });

  it("breaks ties by candidate order", () => {
    const hint = computeFairnessHint({
      responsible: "A",
      threshold: 1,
      history: [{ activeSeq: 1, doer: "A" }],
      candidates: ["C", "B"],
    });
    expect(hint?.suggested).toBe("C");
  });
});

describe("containerDoer", () => {
  it("returns whoever checked off most subtasks", () => {
    expect(containerDoer(["B", "A", "B"], "A")).toBe("B");
  });

  it("prefers the responsible person on a tie", () => {
    expect(containerDoer(["B", "A"], "A")).toBe("A");
  });

  it("falls back to completion order if the responsible person is not tied", () => {
    expect(containerDoer(["C", "B"], "A")).toBe("C");
  });

  it("returns null when nothing was checked off", () => {
    expect(containerDoer([], "A")).toBeNull();
  });
});
