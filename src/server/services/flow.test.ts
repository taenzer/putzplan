import { beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { DateTime } from "luxon";
import { createUser, hasTestDb, resetDb, testDb } from "@/test/db";
import { events, notifications, pauses, roundBlocks, roundItems, roundMembers, rounds, users } from "../db/schema";
import {
  loadHouseholdView,
  loadPastPlanRounds,
  loadPlan,
  loadRecap,
  loadUpcomingPlanRounds,
} from "../queries/household-view";
import { applyConfigNow, hasPendingConfig } from "./apply-config";
import { archiveTask, createBlock, createTask, updateTask } from "./config";
import { addComment, deleteComment, editComment } from "./comments";
import { handOver, rejectHandover } from "./handovers";
import {
  createHousehold,
  getOrCreateInvite,
  joinHousehold,
  leaveHousehold,
  regenerateInvite,
  startPlan,
} from "./households";
import { checkItem, complainItem, uncheckItem } from "./items";
import { markRead } from "./notifications";
import { setRoundPause } from "./pauses";
import { advanceRounds, currentRound, latestRound } from "./rounds";

const TZ = "Europe/Berlin";
const berlin = (iso: string) => DateTime.fromISO(iso, { zone: TZ }).toJSDate();

const T0 = berlin("2026-12-02T12:00"); // Wednesday
const R1 = berlin("2026-12-07T10:00"); // inside round 1 (Mon 7.12.–14.12.)
const R2 = berlin("2026-12-14T10:00");
const R3 = berlin("2026-12-21T10:00");
const R4 = berlin("2026-12-28T10:00");

describe.skipIf(!hasTestDb)("household flow (integration)", () => {
  const db = testDb();
  let A: string, B: string, C: string, household: string;

  async function setup() {
    A = await createUser(db, "Anna");
    B = await createUser(db, "Ben");
    C = await createUser(db, "Cleo");
    household = await createHousehold(db, { userId: A, name: "WG", now: T0 });
    const invite = await getOrCreateInvite(db, { userId: A, householdId: household, now: T0 });
    await joinHousehold(db, { userId: B, token: invite.token, now: T0 });
    await joinHousehold(db, { userId: C, token: invite.token, now: T0 });

    const kitchen = await createBlock(db, { userId: A, householdId: household, name: "Küche" });
    await createTask(db, { userId: A, blockId: kitchen, name: "Spülen" });
    await createTask(db, { userId: A, blockId: kitchen, name: "Herd" });
    const bath = await createBlock(db, { userId: A, householdId: household, name: "Bad" });
    const shower = await createTask(db, { userId: A, blockId: bath, name: "Dusche", intervalRounds: 2 });
    await createTask(db, { userId: A, blockId: bath, parentTaskId: shower, name: "Fliesen" });
    await createTask(db, { userId: A, blockId: bath, parentTaskId: shower, name: "Abfluss" });
    await createTask(db, { userId: A, blockId: bath, name: "Waschbecken" });
    const hall = await createBlock(db, { userId: A, householdId: household, name: "Flur" });
    await createTask(db, { userId: A, blockId: hall, name: "Saugen" });
    const windows = await createBlock(db, { userId: A, householdId: household, name: "Fenster" });
    await createTask(db, { userId: A, blockId: windows, name: "Fenster putzen", intervalRounds: 3 });

    await startPlan(db, { userId: A, householdId: household, now: T0 });
  }

  async function itemsOf(roundId: string) {
    return db.select().from(roundItems).where(eq(roundItems.roundId, roundId));
  }
  async function item(roundId: string, name: string) {
    const [row] = await db
      .select()
      .from(roundItems)
      .where(and(eq(roundItems.roundId, roundId), eq(roundItems.name, name)));
    return row;
  }
  async function block(roundId: string, name: string) {
    const [row] = await db
      .select()
      .from(roundBlocks)
      .where(and(eq(roundBlocks.roundId, roundId), eq(roundBlocks.name, name)));
    return row;
  }
  async function advanceTo(now: Date) {
    await advanceRounds(db, household, now);
    return (await currentRound(db, household))!;
  }
  /** Checks off every open leaf of a round as its responsible person, except the given names. */
  async function completeAll(roundId: string, now: Date, except: string[] = []) {
    for (const leaf of await itemsOf(roundId)) {
      if (!leaf.isLeaf || leaf.completedAt || except.includes(leaf.name)) continue;
      await checkItem(db, { userId: leaf.responsibleId ?? A, itemId: leaf.id, now });
    }
  }
  const expectError = (promise: Promise<unknown>, code: string) =>
    expect(promise).rejects.toMatchObject({ code });

  beforeEach(async () => {
    await resetDb(db);
    await setup();
  });

  it("starts the first round on the next start weekday and distributes all blocks", async () => {
    await advanceRounds(db, household, T0);
    expect(await latestRound(db, household)).toBeUndefined();

    const round = await advanceTo(R1);
    expect(round.seq).toBe(1);
    expect(round.activeSeq).toBe(1);
    expect(round.startsAt).toEqual(berlin("2026-12-07T00:00"));
    expect(round.endsAt).toEqual(berlin("2026-12-14T00:00"));

    const assigned = await db.select().from(roundBlocks).where(eq(roundBlocks.roundId, round.id));
    expect(assigned.map((b) => b.name).sort()).toEqual(["Bad", "Fenster", "Flur", "Küche"]);
    const perMember = new Map<string, number>();
    for (const b of assigned) perMember.set(b.assignedUserId!, (perMember.get(b.assignedUserId!) ?? 0) + 1);
    expect([...perMember.values()].sort()).toEqual([1, 1, 2]);

    // Containers and subtasks inherit the assignee.
    const bath = await block(round.id, "Bad");
    expect((await item(round.id, "Abfluss")).responsibleId).toBe(bath.assignedUserId);
    expect((await item(round.id, "Dusche")).isLeaf).toBe(false);

    // Idempotent.
    await advanceRounds(db, household, R1);
    expect((await db.select().from(rounds).where(eq(rounds.householdId, household))).length).toBe(1);
  });

  it("supports checking off, helping out, undo and complaints", async () => {
    const round = await advanceTo(R1);
    const holder = (await block(round.id, "Bad")).holderId!;
    const helper = [A, B, C].find((u) => u !== holder)!;
    const tiles = await item(round.id, "Fliesen");
    const drain = await item(round.id, "Abfluss");

    await checkItem(db, { userId: holder, itemId: tiles.id, now: R1 });
    await checkItem(db, { userId: helper, itemId: drain.id, now: R1 });
    expect((await item(round.id, "Dusche")).completedAt).toEqual(R1);
    await expectError(checkItem(db, { userId: helper, itemId: drain.id, now: R1 }), "already_completed");
    await expectError(checkItem(db, { userId: A, itemId: (await item(round.id, "Dusche")).id, now: R1 }), "not_leaf");

    // Only own check-offs can be undone; the container reopens.
    await expectError(uncheckItem(db, { userId: holder, itemId: drain.id, now: R1 }), "not_own_check");
    await uncheckItem(db, { userId: helper, itemId: drain.id, now: R1 });
    expect((await item(round.id, "Dusche")).completedAt).toBeNull();

    // Complaints reopen someone else's check-off and notify.
    await checkItem(db, { userId: helper, itemId: drain.id, now: R1 });
    await expectError(complainItem(db, { userId: helper, itemId: drain.id, reason: "x", now: R1 }), "own_check");
    await expectError(complainItem(db, { userId: holder, itemId: drain.id, reason: "  ", now: R1 }), "invalid_input");
    await complainItem(db, { userId: holder, itemId: drain.id, reason: "Haare im Abfluss", now: R1 });
    const reopened = await item(round.id, "Abfluss");
    expect(reopened.completedAt).toBeNull();
    expect(reopened.responsibleId).toBe(holder);
    const notes = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, helper), eq(notifications.type, "complaint")));
    expect(notes).toHaveLength(1);

    const log = await db.select().from(events).where(eq(events.roundId, round.id));
    expect(log.map((e) => e.type)).toEqual(
      expect.arrayContaining(["checked", "container_completed", "unchecked", "container_reopened", "complained"]),
    );
  });

  it("shows complaints and notification targets on the home view", async () => {
    const round = await advanceTo(R1);
    const bath = await block(round.id, "Bad");
    const holder = bath.holderId!;
    const helper = [A, B, C].find((u) => u !== holder)!;
    const sink = await item(round.id, "Waschbecken");
    const sinkIn = (view: Awaited<ReturnType<typeof loadHouseholdView>>) =>
      view.round!.blocks.find((b) => b.id === bath.id)!.items.find((i) => i.id === sink.id)!;

    await checkItem(db, { userId: helper, itemId: sink.id, now: R1 });
    await complainItem(db, { userId: holder, itemId: sink.id, reason: "Noch Zahnpasta", now: R1 });
    await handOver(db, { userId: holder, roundBlockId: bath.id, toUserId: helper, reason: "Bin weg", now: R1 });

    const view = await loadHouseholdView(db, household, helper, "member", R1);
    expect(sinkIn(view).complained).toBe(true);
    const complaint = view.notifications.find((n) => n.type === "complaint")!;
    expect(complaint.roundBlockId).toBe(bath.id);
    expect(view.notifications.find((n) => n.type === "handover_received")!.roundBlockId).toBe(bath.id);
    // The recipient can reject the handover right on the home screen; the sender cannot.
    expect(view.round!.incomingHandovers).toEqual([
      expect.objectContaining({ fromUserId: holder, reason: "Bin weg", roundBlockId: bath.id, rootItemId: null }),
    ]);
    expect((await loadHouseholdView(db, household, holder, "member", R1)).round!.incomingHandovers).toEqual([]);

    // Checking it off again clears the mark; removing a notification marks only that one as read.
    await checkItem(db, { userId: helper, itemId: sink.id, now: R1 });
    await markRead(db, household, helper, [complaint.id], R1);
    const after = await loadHouseholdView(db, household, helper, "member", R1);
    expect(sinkIn(after).complained).toBe(false);
    expect(after.notifications.find((n) => n.id === complaint.id)!.readAt).toEqual(R1);
    expect(after.unreadCount).toBe(view.unreadCount - 1);
  });

  it("hands over with inheritance and supports rejection", async () => {
    const round = await advanceTo(R1);
    const bath = await block(round.id, "Bad");
    const from = bath.holderId!;
    const to = [A, B, C].find((u) => u !== from)!;
    const shower = await item(round.id, "Dusche");
    const tiles = await item(round.id, "Fliesen");
    await checkItem(db, { userId: from, itemId: tiles.id, now: R1 });

    await expectError(
      handOver(db, { userId: from, roundBlockId: bath.id, itemId: shower.id, toUserId: to, reason: "", now: R1 }),
      "invalid_input",
    );
    await expectError(
      handOver(db, { userId: from, roundBlockId: bath.id, itemId: shower.id, toUserId: from, reason: "x", now: R1 }),
      "invalid_target",
    );
    await expectError(
      handOver(db, { userId: to, roundBlockId: bath.id, itemId: shower.id, toUserId: from, reason: "x", now: R1 }),
      "not_responsible",
    );

    const handoverId = await handOver(db, {
      userId: from,
      roundBlockId: bath.id,
      itemId: shower.id,
      toUserId: to,
      reason: "Bin am Wochenende weg",
      now: R1,
    });
    expect((await item(round.id, "Dusche")).responsibleId).toBe(to);
    expect((await item(round.id, "Abfluss")).responsibleId).toBe(to);
    expect((await item(round.id, "Fliesen")).responsibleId).toBe(from); // completed items stay
    expect((await item(round.id, "Waschbecken")).responsibleId).toBe(from);
    expect((await block(round.id, "Bad")).holderId).toBe(from);

    await expectError(rejectHandover(db, { userId: from, handoverId, now: R1 }), "not_recipient");
    await rejectHandover(db, { userId: to, handoverId, now: R1 });
    expect((await item(round.id, "Dusche")).responsibleId).toBe(from);
    expect((await item(round.id, "Abfluss")).responsibleId).toBe(from);
    await expectError(rejectHandover(db, { userId: to, handoverId, now: R1 }), "already_rejected");

    // Whole block, then a single subtask passed on by the new holder.
    await handOver(db, { userId: from, roundBlockId: bath.id, toUserId: to, reason: "Krank", now: R1 });
    expect((await block(round.id, "Bad")).holderId).toBe(to);
    const third = [A, B, C].find((u) => u !== from && u !== to)!;
    const drain = await item(round.id, "Abfluss");
    await handOver(db, { userId: to, roundBlockId: bath.id, itemId: drain.id, toUserId: third, reason: "Tausch", now: R1 });
    expect((await item(round.id, "Abfluss")).responsibleId).toBe(third);
    expect((await item(round.id, "Dusche")).responsibleId).toBe(to);
  });

  it("closes rounds, expires open items, rotates and keeps intervals", async () => {
    const r1 = await advanceTo(R1);
    await completeAll(r1.id, R1, ["Herd"]);
    const kitchenHolder1 = (await block(r1.id, "Küche")).assignedUserId;

    const r2 = await advanceTo(R2);
    expect(r2.seq).toBe(2);
    const closed = (await db.select().from(rounds).where(eq(rounds.id, r1.id)))[0];
    expect(closed.status).toBe("closed");
    const expired = await db
      .select()
      .from(events)
      .where(and(eq(events.roundId, r1.id), eq(events.type, "expired")));
    expect(expired).toHaveLength(1);

    const r2Blocks = (await db.select().from(roundBlocks).where(eq(roundBlocks.roundId, r2.id))).map((b) => b.name);
    expect(r2Blocks.sort()).toEqual(["Bad", "Flur", "Küche"]); // windows not due
    const r2Items = (await itemsOf(r2.id)).map((i) => i.name);
    expect(r2Items).toContain("Herd"); // stays due until done
    expect(r2Items).not.toContain("Abfluss"); // follows "Dusche" (every 2 rounds)
    expect(r2Items).not.toContain("Dusche");
    expect((await block(r2.id, "Küche")).assignedUserId).not.toBe(kitchenHolder1);

    // Recap of round 1.
    const recap = await loadRecap(db, closed);
    expect(recap.notDone.map((n) => n.path)).toEqual([["Küche", "Herd"]]);
    expect(recap.notDone[0].responsibleId).toBe(kitchenHolder1);

    // Windows (every 3 rounds) is due again in round 4.
    await completeAll(r2.id, R2);
    const r3 = await advanceTo(R3);
    expect((await itemsOf(r3.id)).map((i) => i.name)).not.toContain("Fenster putzen");
    await completeAll(r3.id, R3);
    const r4 = await advanceTo(R4);
    expect((await itemsOf(r4.id)).map((i) => i.name)).toContain("Fenster putzen");
  });

  it("repeats a task with all of its subtasks if one of them stayed open", async () => {
    const r1 = await advanceTo(R1);
    await completeAll(r1.id, R1, ["Abfluss"]);
    const r2 = await advanceTo(R2);
    const r2Items = (await itemsOf(r2.id)).map((i) => i.name);
    expect(r2Items).toEqual(expect.arrayContaining(["Dusche", "Fliesen", "Abfluss"]));

    await completeAll(r2.id, R2);
    const r3 = await advanceTo(R3);
    expect((await itemsOf(r3.id)).map((i) => i.name)).not.toContain("Dusche"); // every 2 rounds
    await completeAll(r3.id, R3);
    const r4 = await advanceTo(R4);
    expect((await itemsOf(r4.id)).map((i) => i.name)).toEqual(expect.arrayContaining(["Dusche", "Fliesen", "Abfluss"]));
  });

  it("applies changed blocks and tasks to the running round right away", async () => {
    const r1 = await advanceTo(R1);
    const kitchen = await block(r1.id, "Küche");
    const dishes = await item(r1.id, "Spülen");
    const stove = await item(r1.id, "Herd");
    const sink = await item(r1.id, "Waschbecken");
    await checkItem(db, { userId: dishes.responsibleId!, itemId: dishes.id, now: R1 });

    await createTask(db, { userId: A, blockId: kitchen.blockId, name: "Kühlschrank" });
    await archiveTask(db, { userId: A, taskId: dishes.taskId });
    await archiveTask(db, { userId: A, taskId: stove.taskId });
    await updateTask(db, { userId: A, taskId: sink.taskId, name: "Waschtisch", intervalRounds: 1 });
    const balcony = await createBlock(db, { userId: A, householdId: household, name: "Balkon" });
    await createTask(db, { userId: A, blockId: balcony, name: "Fegen" });
    expect(await hasPendingConfig(db, household, r1.createdAt)).toBe(true);

    await expectError(applyConfigNow(db, { userId: B, householdId: household, now: R1 }), "not_admin");
    await applyConfigNow(db, { userId: A, householdId: household, now: R1 });

    const names = (await itemsOf(r1.id)).map((i) => i.name);
    expect(names).toContain("Spülen"); // checked off: stays
    expect(names).not.toContain("Herd"); // open and deleted: gone
    expect(names).toContain("Waschtisch");
    expect((await item(r1.id, "Kühlschrank")).responsibleId).toBe(kitchen.holderId);

    // The new block goes to someone with the fewest blocks; the others keep theirs.
    const roundBlockRows = await db.select().from(roundBlocks).where(eq(roundBlocks.roundId, r1.id));
    const count = (userId: string) => roundBlockRows.filter((b) => b.holderId === userId).length;
    const balconyHolder = (await block(r1.id, "Balkon")).holderId!;
    expect([A, B, C].every((u) => count(balconyHolder) - 1 <= count(u))).toBe(true);
    expect((await block(r1.id, "Küche")).holderId).toBe(kitchen.holderId);
    expect((await item(r1.id, "Fegen")).responsibleId).toBe(balconyHolder);

    const [applied] = await db.select().from(rounds).where(eq(rounds.id, r1.id));
    expect(applied.configAppliedAt).toEqual(R1);
    const told = await db.select().from(notifications).where(eq(notifications.type, "round_updated"));
    expect(told.map((n) => n.userId).sort()).toEqual([B, C].sort());

    // Applying again changes nothing.
    const before = (await itemsOf(r1.id)).map((i) => [i.id, i.name, i.position]).sort();
    await applyConfigNow(db, { userId: A, householdId: household, now: R1 });
    expect((await itemsOf(r1.id)).map((i) => [i.id, i.name, i.position]).sort()).toEqual(before);
  });

  it("only applies changes while a round is running", async () => {
    await expectError(applyConfigNow(db, { userId: A, householdId: household, now: T0 }), "round_not_active");
  });

  it("catches up several rounds at once", async () => {
    await advanceRounds(db, household, R4);
    const all = await db.select().from(rounds).where(eq(rounds.householdId, household));
    expect(all.map((r) => r.status).sort()).toEqual(["active", "closed", "closed", "closed"]);
  });

  it("respects member and household pauses", async () => {
    await advanceTo(R1);
    const pause = (targetUserId: string | null, day: string, actorId = targetUserId ?? A, paused = true) =>
      setRoundPause(db, { actorId, householdId: household, targetUserId, day, paused });
    await expectError(pause(C, "2026-12-07"), "pause_in_past");
    await expectError(pause(B, "2026-12-14", C), "not_admin");
    await expectError(pause(null, "2026-12-14", C), "not_admin");
    await expectError(pause(C, "2026-12-15"), "invalid_input");
    await pause(C, "2026-12-14");
    await pause(C, "2026-12-14"); // idempotent
    await pause(null, "2026-12-21", A);
    expect(await db.select().from(pauses).where(eq(pauses.householdId, household))).toHaveLength(2);

    // The plan shows the pauses: C sits out round 2, round 3 does not take place.
    const plan = (await loadPlan(db, household, 3, R1))!;
    expect(plan.map((r) => [r.phase, r.number, r.paused])).toEqual([
      ["running", 1, false],
      ["upcoming", 2, false],
      ["upcoming", null, true],
      ["upcoming", 3, false],
    ]);
    expect(plan[1].pausedUserIds).toEqual([C]);
    expect(plan[1].blocks.map((b) => b.userId)).not.toContain(C);
    expect(plan[2].householdPause).toBe(true);

    const r2 = await advanceTo(R2);
    const members = await db.select().from(roundMembers).where(eq(roundMembers.roundId, r2.id));
    expect(members.find((m) => m.userId === C)?.paused).toBe(true);
    const holders = (await db.select().from(roundBlocks).where(eq(roundBlocks.roundId, r2.id))).map((b) => b.assignedUserId);
    expect(holders).not.toContain(C);

    // Paused people cannot receive handovers.
    const someBlock = (await db.select().from(roundBlocks).where(eq(roundBlocks.roundId, r2.id)))[0];
    await expectError(
      handOver(db, { userId: someBlock.holderId!, roundBlockId: someBlock.id, toUserId: C, reason: "x", now: R2 }),
      "invalid_target",
    );
    // The running round cannot be un-paused anymore.
    await expectError(pause(C, "2026-12-14", C, false), "pause_in_past");

    await advanceRounds(db, household, R3);
    const r3 = (await latestRound(db, household))!;
    expect(r3.status).toBe("paused");
    expect(r3.activeSeq).toBeNull();
    expect(await currentRound(db, household)).toBeUndefined();

    const r4 = await advanceTo(R4);
    expect(r4.activeSeq).toBe(3);
  });

  it("un-pauses single rounds of a longer pause", async () => {
    await advanceTo(R1);
    await db
      .insert(pauses)
      .values({ householdId: household, userId: B, fromDate: "2026-12-14", toDate: "2026-12-28", createdBy: B });
    await advanceTo(R2);
    await setRoundPause(db, { actorId: B, householdId: household, targetUserId: B, day: "2026-12-21", paused: false });
    const ranges = await db.select().from(pauses).where(eq(pauses.householdId, household));
    expect(ranges.map((p) => [p.fromDate, p.toDate]).sort()).toEqual([
      ["2026-12-14", "2026-12-20"],
      ["2026-12-22", "2026-12-28"],
    ]);

    const pausedIn = async (round: { id: string }) =>
      (await db.select().from(roundMembers).where(eq(roundMembers.roundId, round.id))).find((m) => m.userId === B)
        ?.paused;
    expect(await pausedIn(await advanceTo(R3))).toBe(false);
    expect(await pausedIn(await advanceTo(R4))).toBe(true);

    // The admin can un-pause others, too.
    await setRoundPause(db, { actorId: A, householdId: household, targetUserId: B, day: "2027-01-04", paused: true });
    await setRoundPause(db, { actorId: A, householdId: household, targetUserId: B, day: "2027-01-04", paused: false });
    expect(
      (await db.select().from(pauses).where(eq(pauses.householdId, household))).map((p) => p.toDate).sort(),
    ).toEqual(["2026-12-20", "2026-12-28"]);
  });

  it("projects upcoming rounds the way they are then created", async () => {
    const r1 = await advanceTo(R1);
    await completeAll(r1.id, R1);
    const plan = (await loadPlan(db, household, 3, R1))!;
    expect(plan[0]).toMatchObject({ phase: "running", number: 1 });
    expect(plan[0].blocks.every((b) => b.done === b.total)).toBe(true);

    const expectedBlocks = (i: number) =>
      plan[i].blocks.map((b) => ({ name: b.name, userId: b.userId, tasks: b.tasks.map((t) => t.name) }));
    const actualBlocks = async (roundId: string) => {
      const items = await itemsOf(roundId);
      return (await db.select().from(roundBlocks).where(eq(roundBlocks.roundId, roundId)))
        .sort((a, b) => a.position - b.position)
        .map((b) => ({
          name: b.name,
          userId: b.assignedUserId,
          tasks: items
            .filter((i) => i.roundBlockId === b.id && i.parentItemId === null)
            .sort((x, y) => x.position - y.position)
            .map((i) => i.name),
        }));
    };

    const r2 = await advanceTo(R2);
    expect(await actualBlocks(r2.id)).toEqual(expectedBlocks(1));
    await completeAll(r2.id, R2);
    const r3 = await advanceTo(R3);
    expect(await actualBlocks(r3.id)).toEqual(expectedBlocks(2));
    await completeAll(r3.id, R3);
    const r4 = await advanceTo(R4);
    expect(await actualBlocks(r4.id)).toEqual(expectedBlocks(3));
  });

  it("loads past rounds page by page, with what got done", async () => {
    const r1 = await advanceTo(R1);
    await completeAll(r1.id, R1, ["Spülen"]);
    await setRoundPause(db, { actorId: A, householdId: household, targetUserId: null, day: "2026-12-14", paused: true });
    await advanceRounds(db, household, R2);
    const r3 = await advanceTo(R3);

    // Newest first, the running round excluded.
    const first = await loadPastPlanRounds(db, household, r3.startsAt, 1, R3);
    expect(first.rounds.map((r) => [r.phase, r.number, r.paused, r.householdPause])).toEqual([
      ["past", null, true, true],
    ]);
    expect(first.more).toBe(true);
    const second = await loadPastPlanRounds(db, household, first.rounds[0].startsAt, 1, R3);
    expect(second.rounds.map((r) => r.key)).toEqual([r1.id]);
    expect(second.more).toBe(false);

    // Everything but "Spülen" got done in round 1.
    const blocks = second.rounds[0].blocks;
    const total = blocks.reduce((sum, b) => sum + b.total, 0);
    expect(blocks.reduce((sum, b) => sum + b.done, 0)).toBe(total - 1);
    const spuelen = blocks.flatMap((b) => b.tasks).find((t) => t.name === "Spülen")!;
    expect(spuelen.done).toBe(false);
  });

  it("loads upcoming rounds in slices of the same projection", async () => {
    await advanceTo(R1);
    const all = await loadUpcomingPlanRounds(db, household, 0, 4);
    const tail = await loadUpcomingPlanRounds(db, household, 2, 2);
    expect(tail.rounds.map((r) => r.key)).toEqual(all.rounds.slice(2).map((r) => r.key));
    expect(tail.rounds.map((r) => r.blocks.map((b) => b.userId))).toEqual(
      all.rounds.slice(2).map((r) => r.blocks.map((b) => b.userId)),
    );
    expect(tail.more).toBe(true);
    expect((await loadUpcomingPlanRounds(db, household, 50, 8)).rounds).toHaveLength(2);
    expect((await loadUpcomingPlanRounds(db, household, 50, 8)).more).toBe(false);
  });

  it("orphans open items when someone leaves", async () => {
    const round = await advanceTo(R1);
    const own = (await itemsOf(round.id)).filter((i) => i.responsibleId === B);
    expect(own.length).toBeGreaterThan(0);
    await leaveHousehold(db, { userId: B, householdId: household, now: R1 });
    for (const i of own) expect((await item(round.id, i.name)).responsibleId).toBeNull();
    await expectError(leaveHousehold(db, { userId: A, householdId: household, now: R1 }), "admin_cannot_leave");

    // Orphaned items can still be checked off by anyone.
    const leaf = own.find((i) => i.isLeaf)!;
    await checkItem(db, { userId: C, itemId: leaf.id, now: R1 });
  });

  it("applies configuration changes from the next round and shows them in the plan", async () => {
    const r1 = await advanceTo(R1);
    const balcony = await createBlock(db, { userId: A, householdId: household, name: "Balkon" });
    await createTask(db, { userId: A, blockId: balcony, name: "Fegen" });
    const spuelen = await item(r1.id, "Spülen");
    await updateTask(db, {
      userId: A,
      taskId: spuelen.taskId,
      name: "Abwasch",
      description: "Mit Spüli, Pfannen einweichen",
      intervalRounds: 1,
    });

    expect((await db.select().from(roundBlocks).where(eq(roundBlocks.roundId, r1.id))).map((b) => b.name)).not.toContain(
      "Balkon",
    );
    expect((await item(r1.id, "Spülen")).name).toBe("Spülen");
    expect((await item(r1.id, "Spülen")).description).toBeNull();

    const plan = (await loadPlan(db, household, 1, R1))!;
    expect(plan.map((r) => r.phase)).toEqual(["running", "upcoming"]);
    expect(plan[0].blocks.map((b) => b.name)).not.toContain("Balkon");
    expect(plan[1].startsAt).toEqual(r1.endsAt);
    expect(plan[1].blocks.map((b) => b.name)).toContain("Balkon");

    const r2 = await advanceTo(R2);
    expect((await db.select().from(roundBlocks).where(eq(roundBlocks.roundId, r2.id))).map((b) => b.name)).toContain(
      "Balkon",
    );
    expect((await item(r2.id, "Abwasch")).description).toBe("Mit Spüli, Pfannen einweichen");
  });

  it("handles comments", async () => {
    const round = await advanceTo(R1);
    const kitchen = await block(round.id, "Küche");
    const id = await addComment(db, { userId: B, roundBlockId: kitchen.id, text: "Schwamm ist alle", now: R1 });
    await expectError(editComment(db, { userId: A, commentId: id, text: "x", now: R1 }), "not_author");
    await expectError(addComment(db, { userId: B, roundBlockId: kitchen.id, text: "x".repeat(281), now: R1 }), "invalid_input");
    await editComment(db, { userId: B, commentId: id, text: "Schwamm gekauft", now: R1 });
    await deleteComment(db, { userId: B, commentId: id, now: R1 });
    await advanceTo(R2);
    const second = await addComment(db, {
      userId: B,
      roundBlockId: (await block((await currentRound(db, household))!.id, "Küche")).id,
      text: "neu",
      now: R2,
    });
    // Comments of a closed round are read-only.
    await expectError(addComment(db, { userId: B, roundBlockId: kitchen.id, text: "zu spät", now: R2 }), "round_not_active");
    expect(second).toBeTruthy();
  });

  it("requires the admin's name when creating a household", async () => {
    const D = await createUser(db, "Dora");
    await db.update(users).set({ name: null }).where(eq(users.id, D));
    await expectError(createHousehold(db, { userId: D, name: "Zweite WG", displayName: "  ", now: T0 }), "invalid_input");
    await expectError(
      createHousehold(db, { userId: D, name: "Zweite WG", displayName: "x".repeat(41), now: T0 }),
      "invalid_input",
    );
    expect((await db.select().from(users).where(eq(users.id, D)))[0].name).toBeNull();

    await createHousehold(db, { userId: D, name: "Zweite WG", displayName: " Dora D. ", now: T0 });
    expect((await db.select().from(users).where(eq(users.id, D)))[0].name).toBe("Dora D.");
  });

  it("invalidates old invite links", async () => {
    const old = await getOrCreateInvite(db, { userId: A, householdId: household, now: T0 });
    const fresh = await regenerateInvite(db, { userId: A, householdId: household, now: T0 });
    const D = await createUser(db, "Dana");
    await expectError(joinHousehold(db, { userId: D, token: old.token, now: T0 }), "invite_invalid");
    const inEightDays = new Date(T0.getTime() + 8 * 24 * 3600 * 1000);
    await expectError(joinHousehold(db, { userId: D, token: fresh.token, now: inEightDays }), "invite_invalid");
    await joinHousehold(db, { userId: D, token: fresh.token, now: T0 });
    await expectError(getOrCreateInvite(db, { userId: D, householdId: household, now: T0 }), "not_admin");
  });

  it("builds the home view with fairness hints, and the recap of the last round", async () => {
    // Two-person household with a single weekly task.
    await resetDb(db);
    const P = await createUser(db, "Pia");
    const Q = await createUser(db, "Quinn");
    household = await createHousehold(db, { userId: P, name: "Duo", now: T0 });
    const invite = await getOrCreateInvite(db, { userId: P, householdId: household, now: T0 });
    await joinHousehold(db, { userId: Q, token: invite.token, now: new Date(T0.getTime() + 60_000) });
    const trash = await createBlock(db, { userId: P, householdId: household, name: "Müll" });
    await createTask(db, { userId: P, blockId: trash, name: "Rausbringen" });
    await startPlan(db, { userId: P, householdId: household, now: T0 });

    // Round 1: F does it. Round 2: the other person hands it to F, who does it again.
    const r1 = await advanceTo(R1);
    const F = (await block(r1.id, "Müll")).assignedUserId!;
    const S = F === P ? Q : P;
    await checkItem(db, { userId: F, itemId: (await item(r1.id, "Rausbringen")).id, now: R1 });
    const r2 = await advanceTo(R2);
    expect((await block(r2.id, "Müll")).assignedUserId).toBe(S);
    const b2 = await block(r2.id, "Müll");
    await handOver(db, { userId: S, roundBlockId: b2.id, toUserId: F, reason: "Hab Prüfungen", now: R2 });
    await checkItem(db, { userId: F, itemId: (await item(r2.id, "Rausbringen")).id, now: R2 });

    // Round 3: F is assigned again and gets the hint to hand it to S.
    const r3 = await advanceTo(R3);
    expect((await block(r3.id, "Müll")).assignedUserId).toBe(F);
    const view = await loadHouseholdView(db, household, F, F === P ? "admin" : "member", R3);
    const task = view.round!.blocks[0].items[0];
    expect(task.hint).toEqual({ streak: 2, suggestedUserId: S, roundsAgo: null });

    // Recap of round 2 (not on the home screen for now) shows the handover.
    const [closed2] = await db.select().from(rounds).where(eq(rounds.id, r2.id));
    const recap = await loadRecap(db, closed2);
    expect(recap.handovers).toMatchObject([{ from: S, to: F, reason: "Hab Prüfungen", rejected: false }]);
    expect(recap.members.find((m) => m.userId === F)).toMatchObject({ responsibleTotal: 1, responsibleDone: 1 });
    expect(view.people.map((p) => p.name)).toEqual(["Pia", "Quinn"]);
  });

  it("takes over a running plan with a backdated start and blocks assigned by hand", async () => {
    await resetDb(db);
    const P = await createUser(db, "Pia");
    const Q = await createUser(db, "Quinn");
    const S = await createUser(db, "Sam");
    household = await createHousehold(db, { userId: P, name: "WG", now: T0 });
    const invite = await getOrCreateInvite(db, { userId: P, householdId: household, now: T0 });
    await joinHousehold(db, { userId: Q, token: invite.token, now: T0 });
    // Joins after the backdated start, but before the plan is started.
    await joinHousehold(db, { userId: S, token: invite.token, now: berlin("2026-12-08T20:00") });
    const ids: Record<string, string> = {};
    for (const [name, task] of [
      ["Küche", "Spülen"],
      ["Bad", "Waschbecken"],
      ["Flur", "Saugen"],
    ]) {
      ids[name] = await createBlock(db, { userId: P, householdId: household, name });
      await createTask(db, { userId: P, blockId: ids[name], name: task });
    }

    const thursday = berlin("2026-12-10T18:00");
    const manual = { [ids.Küche]: S, [ids.Bad]: S, [ids.Flur]: Q };
    // Only start weekdays whose round is still running (or the next one) can be chosen.
    await expectError(startPlan(db, { userId: P, householdId: household, startsOn: "2026-11-30", now: thursday }), "invalid_input");
    await expectError(startPlan(db, { userId: P, householdId: household, startsOn: "2026-12-08", now: thursday }), "invalid_input");
    await expectError(
      startPlan(db, { userId: P, householdId: household, startsOn: "2026-12-07", assignments: { [ids.Bad]: "nobody" }, now: thursday }),
      "invalid_input",
    );
    await expectError(
      startPlan(db, { userId: Q, householdId: household, startsOn: "2026-12-07", now: thursday }),
      "not_admin",
    );

    await startPlan(db, { userId: P, householdId: household, startsOn: "2026-12-07", assignments: manual, now: thursday });
    await expectError(startPlan(db, { userId: P, householdId: household, now: thursday }), "plan_already_started");

    // The first round runs right away, with the blocks as assigned by hand.
    const r1 = await advanceTo(thursday);
    expect(r1).toMatchObject({ seq: 1, activeSeq: 1, status: "active" });
    expect(r1.startsAt).toEqual(berlin("2026-12-07T00:00"));
    expect(r1.endsAt).toEqual(berlin("2026-12-14T00:00"));
    for (const name of ["Küche", "Bad", "Flur"]) {
      expect((await block(r1.id, name)).assignedUserId).toBe(manual[ids[name]]);
      expect((await block(r1.id, name)).holderId).toBe(manual[ids[name]]);
    }
    const members = await db.select().from(roundMembers).where(eq(roundMembers.roundId, r1.id));
    expect(new Map(members.map((m) => [m.userId, [m.quota, m.gotExtra]]))).toEqual(
      new Map([
        [P, [0, false]],
        [Q, [1, false]],
        [S, [2, true]],
      ]),
    );
    await checkItem(db, { userId: S, itemId: (await item(r1.id, "Spülen")).id, now: thursday });

    // From the second round on everything is automatic again: nobody keeps their block.
    const r2 = await advanceTo(R2);
    expect((await block(r2.id, "Flur")).assignedUserId).toBe(S);
    expect([(await block(r2.id, "Küche")).assignedUserId, (await block(r2.id, "Bad")).assignedUserId].sort()).toEqual(
      [P, Q].sort(),
    );
  });
});
