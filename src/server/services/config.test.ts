import { beforeEach, describe, expect, it } from "vitest";
import { createUser, hasTestDb, resetDb, testDb } from "@/test/db";
import {
  createBlock,
  createTask,
  loadConfigForEditor,
  moveBlock,
  moveTask,
  reorderedPositions,
  updateTask,
} from "./config";
import { createHousehold, getOrCreateInvite, joinHousehold } from "./households";

const rows = (...ids: string[]) => ids.map((id, position) => ({ id, position }));

describe("reorderedPositions", () => {
  it("moves an item down and only returns rows whose position changes", () => {
    expect(reorderedPositions(rows("a", "b", "c", "d"), "a", 2)).toEqual([
      { id: "b", position: 0 },
      { id: "c", position: 1 },
      { id: "a", position: 2 },
    ]);
  });

  it("moves an item up", () => {
    expect(reorderedPositions(rows("a", "b", "c", "d"), "d", 1)).toEqual([
      { id: "d", position: 1 },
      { id: "b", position: 2 },
      { id: "c", position: 3 },
    ]);
  });

  it("returns nothing when the position stays the same", () => {
    expect(reorderedPositions(rows("a", "b", "c"), "b", 1)).toEqual([]);
  });

  it("clamps the target index", () => {
    expect(reorderedPositions(rows("a", "b"), "a", 99)).toEqual([
      { id: "b", position: 0 },
      { id: "a", position: 1 },
    ]);
    expect(reorderedPositions(rows("a", "b"), "b", -5)).toEqual([
      { id: "b", position: 0 },
      { id: "a", position: 1 },
    ]);
  });

  it("normalises gaps and duplicates", () => {
    const ordered = [
      { id: "a", position: 0 },
      { id: "b", position: 0 },
      { id: "c", position: 7 },
    ];
    expect(reorderedPositions(ordered, "a", 0)).toEqual([
      { id: "b", position: 1 },
      { id: "c", position: 2 },
    ]);
  });

  it("rejects unknown ids and non-integer targets", () => {
    expect(() => reorderedPositions(rows("a"), "x", 0)).toThrow();
    expect(() => reorderedPositions(rows("a", "b"), "a", Number.NaN)).toThrow();
  });
});

describe.skipIf(!hasTestDb)("moving blocks and tasks (integration)", () => {
  const db = testDb();
  let admin: string, member: string, household: string;

  beforeEach(async () => {
    await resetDb(db);
    admin = await createUser(db, "Anna");
    member = await createUser(db, "Ben");
    household = await createHousehold(db, { userId: admin, name: "WG" });
    const invite = await getOrCreateInvite(db, { userId: admin, householdId: household });
    await joinHousehold(db, { userId: member, token: invite.token });
  });

  const names = async () =>
    (await loadConfigForEditor(db, household)).map((b) => [b.name, b.tasks.map((t) => [t.name, t.subtasks.map((s) => s.name)])]);

  it("moves blocks, tasks and subtasks to a target index", async () => {
    const bath = await createBlock(db, { userId: admin, householdId: household, name: "Bad" });
    await createBlock(db, { userId: admin, householdId: household, name: "Küche" });
    const hall = await createBlock(db, { userId: admin, householdId: household, name: "Flur" });
    const sink = await createTask(db, { userId: admin, blockId: bath, name: "Waschbecken" });
    const shower = await createTask(db, { userId: admin, blockId: bath, name: "Dusche" });
    await createTask(db, { userId: admin, blockId: bath, name: "Toilette" });
    await createTask(db, { userId: admin, blockId: bath, parentTaskId: shower, name: "Fliesen" });
    const drain = await createTask(db, { userId: admin, blockId: bath, parentTaskId: shower, name: "Abfluss" });

    await moveBlock(db, { userId: admin, blockId: hall, toIndex: 0 });
    await moveTask(db, { userId: admin, taskId: sink, toIndex: 2 });
    await moveTask(db, { userId: admin, taskId: drain, toIndex: 0 });

    expect(await names()).toEqual([
      ["Flur", []],
      [
        "Bad",
        [
          ["Dusche", ["Abfluss", "Fliesen"]],
          ["Toilette", []],
          ["Waschbecken", []],
        ],
      ],
      ["Küche", []],
    ]);
  });

  it("only lets the admin move things", async () => {
    const bath = await createBlock(db, { userId: admin, householdId: household, name: "Bad" });
    await createBlock(db, { userId: admin, householdId: household, name: "Küche" });
    const sink = await createTask(db, { userId: admin, blockId: bath, name: "Waschbecken" });
    await expect(moveBlock(db, { userId: member, blockId: bath, toIndex: 1 })).rejects.toMatchObject({ code: "not_admin" });
    await expect(moveTask(db, { userId: member, taskId: sink, toIndex: 0 })).rejects.toMatchObject({ code: "not_admin" });
  });

  it("stores an optional description of up to 255 characters", async () => {
    const bath = await createBlock(db, { userId: admin, householdId: household, name: "Bad" });
    const shower = await createTask(db, { userId: admin, blockId: bath, name: "Dusche", description: "  Mit Kalkreiniger " });
    const drain = await createTask(db, { userId: admin, blockId: bath, parentTaskId: shower, name: "Abfluss" });
    const descriptions = async () =>
      (await loadConfigForEditor(db, household))[0].tasks.flatMap((t) => [t.description, ...t.subtasks.map((s) => s.description)]);
    expect(await descriptions()).toEqual(["Mit Kalkreiniger", null]);

    await updateTask(db, { userId: admin, taskId: drain, name: "Abfluss", description: "x".repeat(255), intervalRounds: 1 });
    // Without a description the update keeps it; an empty one removes it.
    await updateTask(db, { userId: admin, taskId: shower, name: "Duschen", intervalRounds: 1 });
    expect(await descriptions()).toEqual(["Mit Kalkreiniger", "x".repeat(255)]);
    await updateTask(db, { userId: admin, taskId: shower, name: "Duschen", description: "   ", intervalRounds: 1 });
    expect(await descriptions()).toEqual([null, "x".repeat(255)]);

    await expect(
      createTask(db, { userId: admin, blockId: bath, name: "Spiegel", description: "x".repeat(256) }),
    ).rejects.toMatchObject({ code: "invalid_input" });
    await expect(
      updateTask(db, { userId: admin, taskId: drain, name: "Abfluss", description: "x".repeat(256), intervalRounds: 1 }),
    ).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("keeps intervals on tasks: subtasks follow their task", async () => {
    const bath = await createBlock(db, { userId: admin, householdId: household, name: "Bad" });
    const shower = await createTask(db, { userId: admin, blockId: bath, name: "Dusche", intervalRounds: 2 });
    const drain = await createTask(db, {
      userId: admin,
      blockId: bath,
      parentTaskId: shower,
      name: "Abfluss",
      intervalRounds: 4,
    });
    const intervals = async () =>
      (await loadConfigForEditor(db, household))[0].tasks.flatMap((t) => [
        t.intervalRounds,
        ...t.subtasks.map((s) => s.intervalRounds),
      ]);
    expect(await intervals()).toEqual([2, 1]);

    await updateTask(db, { userId: admin, taskId: drain, name: "Abfluss", intervalRounds: 3 });
    await updateTask(db, { userId: admin, taskId: shower, name: "Dusche", intervalRounds: 4 });
    expect(await intervals()).toEqual([4, 1]);
  });
});
