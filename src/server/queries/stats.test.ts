import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { DateTime } from "luxon";
import { createUser, hasTestDb, resetDb, testDb } from "@/test/db";
import { roundBlocks, roundItems } from "../db/schema";
import { addComment } from "../services/comments";
import { createBlock, createTask } from "../services/config";
import { handOver, rejectHandover } from "../services/handovers";
import { createHousehold, getOrCreateInvite, joinHousehold, startPlan } from "../services/households";
import { checkItem, complainItem } from "../services/items";
import { advanceRounds, currentRound } from "../services/rounds";
import { loadStats } from "./stats";

const berlin = (iso: string) => DateTime.fromISO(iso, { zone: "Europe/Berlin" }).toJSDate();
const T0 = berlin("2026-12-02T12:00"); // Wednesday
const R1 = berlin("2026-12-07T10:00"); // round 1: Mon 7.12.–14.12.
const R2 = berlin("2026-12-14T10:00");

describe.skipIf(!hasTestDb)("statistics (integration)", () => {
  const db = testDb();

  it("counts closed rounds only and ranks by own completion rate", async () => {
    await resetDb(db);
    const A = await createUser(db, "Anna");
    const B = await createUser(db, "Ben");
    const household = await createHousehold(db, {
      userId: A,
      name: "WG",
      now: T0,
    });
    const invite = await getOrCreateInvite(db, {
      userId: A,
      householdId: household,
      now: T0,
    });
    await joinHousehold(db, { userId: B, token: invite.token, now: T0 });
    for (const name of ["Küche", "Bad"]) {
      const block = await createBlock(db, {
        userId: A,
        householdId: household,
        name,
      });
      await createTask(db, { userId: A, blockId: block, name: `${name} 1` });
      await createTask(db, { userId: A, blockId: block, name: `${name} 2` });
    }
    await startPlan(db, { userId: A, householdId: household, now: T0 });
    await advanceRounds(db, household, R1);
    const round = (await currentRound(db, household))!;

    const leaves = await db
      .select()
      .from(roundItems)
      .where(and(eq(roundItems.roundId, round.id), eq(roundItems.isLeaf, true)));
    const [a1, a2] = leaves.filter((l) => l.responsibleId === A);
    const [b1, b2] = leaves.filter((l) => l.responsibleId === B);
    const [blockOfB] = await db.select().from(roundBlocks).where(eq(roundBlocks.id, b1.roundBlockId));

    // Anna does both of hers and one of Ben's; Ben does none himself.
    await checkItem(db, { userId: A, itemId: a1.id, now: R1 });
    await checkItem(db, { userId: A, itemId: a2.id, now: R1 });
    await checkItem(db, { userId: A, itemId: b1.id, now: R1 });
    await complainItem(db, {
      userId: B,
      itemId: a1.id,
      reason: "Streifen",
      now: R1,
    });
    await checkItem(db, { userId: A, itemId: a1.id, now: R1 });
    const handover = await handOver(db, {
      userId: B,
      roundBlockId: blockOfB.id,
      itemId: b2.id,
      toUserId: A,
      reason: "Krank",
      now: R1,
    });
    await rejectHandover(db, { userId: A, handoverId: handover, now: R1 });
    await addComment(db, {
      userId: B,
      roundBlockId: blockOfB.id,
      text: "Danke!",
      now: R1,
    });

    // Nothing is closed yet.
    expect((await loadStats(db, household, null)).roundCount).toBe(0);

    await advanceRounds(db, household, R2);
    const stats = await loadStats(db, household, null);
    expect(stats.roundCount).toBe(1);
    // Members come in join order (both joined at the same moment here), not by rank.
    const anna = stats.members.find((m) => m.userId === A)!;
    const ben = stats.members.find((m) => m.userId === B)!;
    expect(anna).toMatchObject({
      userId: A,
      name: "Anna",
      rank: 1,
      assigned: 2,
      done: 2,
      helped: 1,
      complainedAbout: 1,
      rejected: 1,
      received: 1,
    });
    expect(anna.rate).toBe(100);
    expect(ben).toMatchObject({
      userId: B,
      rank: 2,
      assigned: 2,
      done: 0,
      doneByOthers: 1,
      expired: 1,
      complaintsFiled: 1,
      handedOver: 1,
      comments: 1,
      rounds: 1,
    });
  });
});
