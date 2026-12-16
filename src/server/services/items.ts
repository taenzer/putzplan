import { and, asc, eq } from "drizzle-orm";
import { isContainerComplete } from "@/domain/handover";
import type { Db, Executor } from "../db";
import { events, hintDismissals, roundBlocks, roundItems, rounds } from "../db/schema";
import { AppError, requireText } from "../errors";
import { requireMember } from "./access";
import { notify } from "./notifications";

export type RoundItem = typeof roundItems.$inferSelect;

/** Locks an item and returns it together with its round. */
export async function lockItem(db: Executor, itemId: string) {
  const [item] = await db.select().from(roundItems).where(eq(roundItems.id, itemId)).for("update");
  if (!item) throw new AppError("not_found");
  const [round] = await db.select().from(rounds).where(eq(rounds.id, item.roundId));
  return { item, round };
}

export function assertRoundActive(round: typeof rounds.$inferSelect, now: Date): void {
  if (round.status !== "active" || now >= round.endsAt) throw new AppError("round_not_active");
}

/** Recomputes a container's completion after one of its subtasks changed. */
export async function syncContainer(db: Executor, containerId: string, actorId: string, now: Date): Promise<void> {
  const [container] = await db.select().from(roundItems).where(eq(roundItems.id, containerId)).for("update");
  if (!container) return;
  const subtasks = await db
    .select({ completedAt: roundItems.completedAt })
    .from(roundItems)
    .where(eq(roundItems.parentItemId, containerId))
    .orderBy(asc(roundItems.position));
  const complete = isContainerComplete(subtasks.map((s) => ({ completed: s.completedAt !== null })));
  const base = { householdId: "", roundId: container.roundId, actorId, roundItemId: container.id, roundBlockId: container.roundBlockId };
  if (complete && !container.completedAt) {
    await db.update(roundItems).set({ completedAt: now }).where(eq(roundItems.id, containerId));
    await insertEvent(db, { ...base, type: "container_completed" });
  } else if (!complete && container.completedAt) {
    await db.update(roundItems).set({ completedAt: null }).where(eq(roundItems.id, containerId));
    await insertEvent(db, { ...base, type: "container_reopened" });
  }
}

/** Inserts an event, resolving the household from the round. */
async function insertEvent(db: Executor, event: typeof events.$inferInsert): Promise<void> {
  let householdId = event.householdId;
  if (!householdId && event.roundId) {
    const [round] = await db.select({ householdId: rounds.householdId }).from(rounds).where(eq(rounds.id, event.roundId));
    householdId = round.householdId;
  }
  await db.insert(events).values({ ...event, householdId });
}

/** Check off a leaf – own, someone else's (helping out) or orphaned (SPEC §9). */
export async function checkItem(db: Db, input: { userId: string; itemId: string; now?: Date }): Promise<void> {
  const now = input.now ?? new Date();
  await db.transaction(async (tx) => {
    const { item, round } = await lockItem(tx, input.itemId);
    await requireMember(tx, round.householdId, input.userId);
    assertRoundActive(round, now);
    if (!item.isLeaf) throw new AppError("not_leaf");
    if (item.completedAt) throw new AppError("already_completed");

    await tx
      .update(roundItems)
      .set({ completedAt: now, completedBy: input.userId })
      .where(eq(roundItems.id, item.id));
    await insertEvent(tx, {
      householdId: round.householdId,
      roundId: round.id,
      actorId: input.userId,
      type: "checked",
      roundItemId: item.id,
      roundBlockId: item.roundBlockId,
      payload: { responsibleId: item.responsibleId },
    });
    if (item.parentItemId) await syncContainer(tx, item.parentItemId, input.userId, now);
  });
}

/** Undo one's own check-off in the current round. */
export async function uncheckItem(db: Db, input: { userId: string; itemId: string; now?: Date }): Promise<void> {
  const now = input.now ?? new Date();
  await db.transaction(async (tx) => {
    const { item, round } = await lockItem(tx, input.itemId);
    await requireMember(tx, round.householdId, input.userId);
    assertRoundActive(round, now);
    if (!item.isLeaf) throw new AppError("not_leaf");
    if (!item.completedAt) throw new AppError("not_completed");
    if (item.completedBy !== input.userId) throw new AppError("not_own_check");

    await tx.update(roundItems).set({ completedAt: null, completedBy: null }).where(eq(roundItems.id, item.id));
    await insertEvent(tx, {
      householdId: round.householdId,
      roundId: round.id,
      actorId: input.userId,
      type: "unchecked",
      roundItemId: item.id,
      roundBlockId: item.roundBlockId,
    });
    if (item.parentItemId) await syncContainer(tx, item.parentItemId, input.userId, now);
  });
}

/**
 * Complain about a leaf someone else checked off: it is open again and lies
 * with the responsible person (SPEC §9).
 */
export async function complainItem(
  db: Db,
  input: { userId: string; itemId: string; reason: string; now?: Date },
): Promise<void> {
  const now = input.now ?? new Date();
  const reason = requireText(input.reason);
  await db.transaction(async (tx) => {
    const { item, round } = await lockItem(tx, input.itemId);
    await requireMember(tx, round.householdId, input.userId);
    assertRoundActive(round, now);
    if (!item.isLeaf) throw new AppError("not_leaf");
    if (!item.completedAt || !item.completedBy) throw new AppError("not_completed");
    if (item.completedBy === input.userId) throw new AppError("own_check");

    const completedBy = item.completedBy;
    await tx.update(roundItems).set({ completedAt: null, completedBy: null }).where(eq(roundItems.id, item.id));
    await insertEvent(tx, {
      householdId: round.householdId,
      roundId: round.id,
      actorId: input.userId,
      type: "complained",
      roundItemId: item.id,
      roundBlockId: item.roundBlockId,
      payload: { reason, completedBy, responsibleId: item.responsibleId },
    });
    if (item.parentItemId) await syncContainer(tx, item.parentItemId, input.userId, now);

    const [block] = await tx
      .select({ name: roundBlocks.name })
      .from(roundBlocks)
      .where(and(eq(roundBlocks.id, item.roundBlockId)));
    await notify(
      tx,
      round.householdId,
      [item.responsibleId, completedBy].filter((u) => u !== input.userId),
      "complaint",
      { itemId: item.id, itemName: item.name, blockName: block?.name, by: input.userId, reason },
    );
  });
}

/** Hide the fairness hint on an item for the rest of the round. */
export async function dismissHint(db: Db, input: { userId: string; itemId: string }): Promise<void> {
  const [item] = await db.select().from(roundItems).where(eq(roundItems.id, input.itemId));
  if (!item) throw new AppError("not_found");
  const [round] = await db.select().from(rounds).where(eq(rounds.id, item.roundId));
  await requireMember(db, round.householdId, input.userId);
  await db.insert(hintDismissals).values({ roundItemId: item.id, userId: input.userId }).onConflictDoNothing();
}
