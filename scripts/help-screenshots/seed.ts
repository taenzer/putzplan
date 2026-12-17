/**
 * Seeds a demo household for the screenshots of the help page
 * (see scripts/help-screenshots/README.md). Run against a DISPOSABLE database:
 * it empties it first.
 *
 *   DATABASE_URL=… npx vite-node --config vitest.config.ts scripts/help-screenshots/seed.ts
 *
 * Its members are Kim, Anna, Ben and Bea (who share an initial with Ben).
 * The household has five past rounds and a running one in which the viewer
 * ("Kim", admin) has a block with a received handover, a complaint, help from
 * someone else, a fairness hint and comments. It prints the viewer's session
 * token for the screenshot run.
 */
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { DateTime } from "luxon";
import { getDb, type Db } from "@/server/db";
import { notifications, roundBlocks, roundItems, sessions } from "@/server/db/schema";
import { addComment } from "@/server/services/comments";
import { createBlock, createTask } from "@/server/services/config";
import { handOver, rejectHandover } from "@/server/services/handovers";
import {
  createHousehold,
  getOrCreateInvite,
  setAvatarColor,
  joinHousehold,
  startPlan,
  updateSettings,
} from "@/server/services/households";
import { checkItem, complainItem } from "@/server/services/items";
import { setRoundPause } from "@/server/services/pauses";
import { advanceRounds, currentRound } from "@/server/services/rounds";
import { createUser, resetDb } from "@/test/db";

const TZ = "Europe/Berlin";
const PAST_ROUNDS = 5;

type Block = { name: string; tasks: { name: string; description?: string; interval?: number; subtasks?: string[] }[] };

const BLOCKS: Block[] = [
  {
    name: "Küche",
    tasks: [
      { name: "Müll rausbringen" },
      { name: "Herd & Arbeitsflächen", subtasks: ["Herd", "Arbeitsplatte"] },
      { name: "Spülen & Abtropfgitter leeren", description: "Das Gitter kommt einmal pro Woche in die Spülmaschine." },
      { name: "Kühlschrank auswischen", interval: 4 },
    ],
  },
  {
    name: "Bad",
    tasks: [
      { name: "Waschbecken & Spiegel" },
      { name: "Dusche", subtasks: ["Fliesen und Glaswand", "Abfluss reinigen"] },
      { name: "Toilette", description: "WC-Reiniger steht unter dem Waschbecken." },
    ],
  },
  {
    name: "Flur",
    tasks: [
      { name: "Saugen" },
      { name: "Boden wischen", description: "Bitte nur nebelfeucht, das Parkett mag kein Wasser." },
      { name: "Garderobe", subtasks: ["Schuhregal aufräumen", "Fußmatte ausschütteln"] },
    ],
  },
  {
    name: "Wohnzimmer",
    tasks: [
      { name: "Staubsaugen" },
      { name: "Staubwischen", subtasks: ["Regale", "Fensterbänke"] },
      { name: "Pflanzen gießen", description: "Der Kaktus nur alle zwei Wochen." },
    ],
  },
  { name: "Fenster", tasks: [{ name: "Fenster putzen", interval: 3 }] },
];

async function seed(db: Db, now: DateTime) {
  await resetDb(db);
  // The running round started two days ago, so the countdown always shows a few days left.
  const roundStart = now.minus({ days: 2 }).startOf("day");
  const firstStart = roundStart.minus({ weeks: PAST_ROUNDS });
  const t0 = firstStart.minus({ days: 2 }).plus({ hours: 12 }).toJSDate();

  const kim = await createUser(db, "Kim");
  const anna = await createUser(db, "Anna");
  const ben = await createUser(db, "Ben");
  const bea = await createUser(db, "Bea");
  const household = await createHousehold(db, { userId: kim, name: "WG Lindenstraße", now: t0 });
  await updateSettings(db, {
    userId: kim,
    householdId: household,
    settings: {
      name: "WG Lindenstraße",
      timezone: TZ,
      roundLengthWeeks: 1,
      startWeekday: roundStart.weekday,
      fairnessThreshold: 2,
    },
    now: t0,
  });
  const invite = await getOrCreateInvite(db, { userId: kim, householdId: household, now: t0 });
  for (const user of [anna, ben, bea]) await joinHousehold(db, { userId: user, token: invite.token, now: t0 });
  // Ben and Bea share an initial: their colours tell them apart.
  const colors = [[kim, "teal"], [anna, "pink"], [ben, "orange"], [bea, "indigo"]] as const;
  for (const [userId, color] of colors) await setAvatarColor(db, { userId, color });

  for (const b of BLOCKS) {
    const blockId = await createBlock(db, { userId: kim, householdId: household, name: b.name });
    for (const t of b.tasks) {
      const taskId = await createTask(db, {
        userId: kim,
        blockId,
        name: t.name,
        description: t.description,
        intervalRounds: t.interval,
      });
      for (const s of t.subtasks ?? []) {
        await createTask(db, { userId: kim, blockId, parentTaskId: taskId, name: s });
      }
    }
  }
  await startPlan(db, { userId: kim, householdId: household, now: t0 });

  const leavesOf = async (roundId: string) =>
    (await db.select().from(roundItems).where(eq(roundItems.roundId, roundId))).filter((i) => i.isLeaf);

  // Past rounds: mostly done by whoever is responsible; a few things expire, so
  // the plan shows some incomplete blocks. The first task of every block was
  // done by Kim each time (helping out), which gives Kim a fairness hint in
  // whichever block Kim holds now.
  const hintTasks = new Set(
    BLOCKS.flatMap((b) => b.tasks.filter((t) => !t.interval && !t.subtasks).slice(0, 1).map((t) => t.name)),
  );
  const skip: Record<number, string[]> = { 2: ["Boden wischen"], 3: ["Regale", "Pflanzen gießen", "Staubsaugen"], 4: ["Toilette"] };
  for (let r = 0; r < PAST_ROUNDS; r++) {
    const start = firstStart.plus({ weeks: r });
    await advanceRounds(db, household, start.plus({ hours: 9 }).toJSDate());
    const round = (await currentRound(db, household))!;
    const at = start.plus({ days: 3, hours: 18 }).toJSDate();
    // A bit of everyday life for the statistics page: handovers, comments, complaints.
    const early = start.plus({ days: 1, hours: 19 }).toJSDate();
    const bensLeaf = (await leavesOf(round.id)).find(
      (l) => l.responsibleId === ben && !l.parentItemId && !hintTasks.has(l.name),
    );
    if (bensLeaf && r % 2 === 1) {
      const handoverId = await handOver(db, {
        userId: ben,
        roundBlockId: bensLeaf.roundBlockId,
        itemId: bensLeaf.id,
        toUserId: r === 1 ? anna : bea,
        reason: "Schaffe ich diese Woche nicht.",
        now: early,
      });
      if (r === 3) await rejectHandover(db, { userId: bea, handoverId, reason: "Ich bin selbst knapp dran.", now: early });
    }
    const [commentBlock] = await db.select().from(roundBlocks).where(eq(roundBlocks.roundId, round.id));
    const writers = [anna, bea, kim, anna, ben];
    const text = "Putzmittel ist fast leer, bitte nachkaufen.";
    await addComment(db, { userId: writers[r], roundBlockId: commentBlock.id, text, now: early });
    if (r !== 1) await addComment(db, { userId: anna, roundBlockId: commentBlock.id, text: "Ist notiert!", now: early });
    for (const leaf of await leavesOf(round.id)) {
      if (skip[r]?.includes(leaf.name)) continue;
      const by = hintTasks.has(leaf.name) ? kim : (leaf.responsibleId ?? kim);
      await checkItem(db, { userId: by, itemId: leaf.id, now: at });
    }
    if (r === 2 || r === 4) {
      const bensDone = (await leavesOf(round.id)).find((l) => l.completedBy === ben);
      if (bensDone) {
        const reason = "Bitte noch mal gründlicher.";
        await complainItem(db, { userId: bea, itemId: bensDone.id, reason, now: start.plus({ days: 4 }).toJSDate() });
        await checkItem(db, { userId: ben, itemId: bensDone.id, now: start.plus({ days: 5 }).toJSDate() });
      }
    }
  }

  // The running round.
  await advanceRounds(db, household, roundStart.plus({ hours: 9 }).toJSDate());
  const round = (await currentRound(db, household))!;
  const blocks = await db.select().from(roundBlocks).where(eq(roundBlocks.roundId, round.id));
  const kimsBlock = blocks.find((b) => b.assignedUserId === kim)!;
  const at = (hoursAgo: number) => now.minus({ hours: hoursAgo }).toJSDate();
  const kimLeaves = (await leavesOf(round.id)).filter((l) => l.roundBlockId === kimsBlock.id);

  // Kim checked off one thing, which got a complaint; Ben helped out with another.
  const [first, second] = kimLeaves.filter((l) => !hintTasks.has(l.name));
  if (first) {
    await checkItem(db, { userId: kim, itemId: first.id, now: at(30) });
    await complainItem(db, { userId: anna, itemId: first.id, reason: "Da sind noch Streifen drauf.", now: at(20) });
  }
  if (second) await checkItem(db, { userId: ben, itemId: second.id, now: at(26) });
  const third = kimLeaves.filter((l) => !hintTasks.has(l.name) && l !== first && l !== second)[0];
  if (third) await checkItem(db, { userId: kim, itemId: third.id, now: at(4) });

  // Anna handed a task over to Kim.
  const annasOpen = (await leavesOf(round.id)).find((l) => l.responsibleId === anna && !l.parentItemId && !hintTasks.has(l.name));
  if (annasOpen) {
    const handedBlock = blocks.find((b) => b.id === annasOpen.roundBlockId)!;
    await handOver(db, {
      userId: anna,
      roundBlockId: handedBlock.id,
      itemId: annasOpen.id,
      toUserId: kim,
      reason: "Bin bis Sonntag auf Dienstreise, danke dir!",
      now: at(18),
    });
  }

  // The others: Anna and Bea are well on their way, Ben is behind.
  for (const user of [anna, ben, bea]) {
    const leaves = (await leavesOf(round.id)).filter((l) => l.responsibleId === user && !l.completedAt);
    const n = user === bea ? leaves.length : user === ben ? 1 : Math.max(0, leaves.length - 2);
    for (const leaf of leaves.slice(0, n)) await checkItem(db, { userId: user, itemId: leaf.id, now: at(35) });
  }

  // A short thread on Kim's block.
  await addComment(db, { userId: anna, roundBlockId: kimsBlock.id, text: "Der neue Reiniger steht im Regal neben der Tür.", now: at(22) });
  await addComment(db, { userId: kim, roundBlockId: kimsBlock.id, text: "Super, danke!", now: at(21) });

  // Notifications: the earlier rounds' "new round" ones are read; the rest get the times of their events.
  await db.update(notifications).set({ readAt: at(0) }).where(eq(notifications.type, "round_started"));
  await db.update(notifications).set({ createdAt: at(18) }).where(eq(notifications.type, "handover_received"));
  await db.update(notifications).set({ createdAt: at(20) }).where(eq(notifications.type, "complaint"));

  // Ben is away in the round after next.
  const pauseDay = roundStart.plus({ weeks: 2 }).toFormat("yyyy-MM-dd");
  await setRoundPause(db, { actorId: ben, householdId: household, targetUserId: ben, day: pauseDay, paused: true });

  return { kim };
}

async function main() {
  const db = getDb();
  const now = DateTime.now().setZone(TZ);
  const { kim } = await seed(db, now);

  const token = randomBytes(24).toString("hex");
  await db.insert(sessions).values({ sessionToken: token, userId: kim, expires: now.plus({ days: 1 }).toJSDate() });
  console.log(`SESSION_TOKEN=${token}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
