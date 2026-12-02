import { and, eq, inArray } from "drizzle-orm";
import { planHandover, planRejection, type RoundBlockNode } from "@/domain/handover";
import type { Db, Executor } from "../db";
import { events, handoverItems, handovers, roundBlocks, roundItems, roundMembers, rounds } from "../db/schema";
import { AppError, optionalText, requireText } from "../errors";
import { findMembership, requireMember } from "./access";
import { assertRoundActive } from "./items";
import { notify } from "./notifications";

async function lockBlock(db: Executor, roundBlockId: string) {
  const [block] = await db.select().from(roundBlocks).where(eq(roundBlocks.id, roundBlockId)).for("update");
  if (!block) throw new AppError("not_found");
  const [round] = await db.select().from(rounds).where(eq(rounds.id, block.roundId));
  const items = await db
    .select()
    .from(roundItems)
    .where(eq(roundItems.roundBlockId, roundBlockId))
    .for("update");
  return { block, round, items };
}

function toNode(block: typeof roundBlocks.$inferSelect, items: (typeof roundItems.$inferSelect)[]): RoundBlockNode {
  return {
    id: block.id,
    holderId: block.holderId,
    items: items.map((i) => ({
      id: i.id,
      parentId: i.parentItemId,
      isLeaf: i.isLeaf,
      responsibleId: i.responsibleId,
      completed: i.completedAt !== null,
    })),
  };
}

/**
 * Hand over a block, task or subtask (SPEC §10). Takes effect immediately; the
 * recipient can reject it.
 */
export async function handOver(
  db: Db,
  input: {
    userId: string;
    roundBlockId: string;
    /** omitted = the whole block */
    itemId?: string | null;
    toUserId: string;
    reason: string;
    now?: Date;
  },
): Promise<string> {
  const now = input.now ?? new Date();
  const reason = requireText(input.reason);
  return db.transaction(async (tx) => {
    const { block, round, items } = await lockBlock(tx, input.roundBlockId);
    await requireMember(tx, round.householdId, input.userId);
    assertRoundActive(round, now);

    if (input.toUserId === input.userId) throw new AppError("invalid_target");
    const target = await findMembership(tx, round.householdId, input.toUserId);
    if (!target) throw new AppError("invalid_target");
    const [targetInRound] = await tx
      .select()
      .from(roundMembers)
      .where(and(eq(roundMembers.roundId, round.id), eq(roundMembers.userId, input.toUserId)));
    if (targetInRound?.paused) throw new AppError("invalid_target");

    const plan = planHandover(
      toNode(block, items),
      input.itemId ? { kind: "item", itemId: input.itemId } : { kind: "block" },
      input.userId,
    );
    if (!plan.ok) throw new AppError(plan.error);

    await tx.update(roundItems).set({ responsibleId: input.toUserId }).where(inArray(roundItems.id, plan.itemIds));
    if (plan.movesBlock) {
      await tx.update(roundBlocks).set({ holderId: input.toUserId }).where(eq(roundBlocks.id, block.id));
    }
    const [handover] = await tx
      .insert(handovers)
      .values({
        roundId: round.id,
        roundBlockId: block.id,
        rootItemId: input.itemId ?? null,
        fromUserId: input.userId,
        toUserId: input.toUserId,
        reason,
        createdAt: now,
      })
      .returning();
    await tx.insert(handoverItems).values(plan.itemIds.map((roundItemId) => ({ handoverId: handover.id, roundItemId })));
    await tx.insert(events).values({
      householdId: round.householdId,
      roundId: round.id,
      actorId: input.userId,
      type: "handed_over",
      roundBlockId: block.id,
      roundItemId: input.itemId ?? null,
      payload: { handoverId: handover.id, to: input.toUserId, reason, itemIds: plan.itemIds },
    });
    const rootName = input.itemId ? items.find((i) => i.id === input.itemId)?.name : null;
    await notify(tx, round.householdId, [input.toUserId], "handover_received", {
      handoverId: handover.id,
      from: input.userId,
      blockName: block.name,
      itemName: rootName,
      reason,
    });
    return handover.id;
  });
}

/** Reject a received handover; open items go back to the sender (SPEC §10). */
export async function rejectHandover(
  db: Db,
  input: { userId: string; handoverId: string; reason?: string | null; now?: Date },
): Promise<void> {
  const now = input.now ?? new Date();
  const reason = optionalText(input.reason);
  await db.transaction(async (tx) => {
    const [handover] = await tx.select().from(handovers).where(eq(handovers.id, input.handoverId)).for("update");
    if (!handover) throw new AppError("not_found");
    const { block, round, items } = await lockBlock(tx, handover.roundBlockId);
    await requireMember(tx, round.householdId, input.userId);
    assertRoundActive(round, now);
    if (handover.toUserId !== input.userId) throw new AppError("not_recipient");
    if (handover.rejectedAt) throw new AppError("already_rejected");

    // If the sender has left in the meantime, the items become orphaned.
    const senderStillMember = await findMembership(tx, round.householdId, handover.fromUserId);
    const backTo = senderStillMember ? handover.fromUserId : null;

    const handoverItemIds = (
      await tx.select().from(handoverItems).where(eq(handoverItems.handoverId, handover.id))
    ).map((h) => h.roundItemId);
    const nodes = toNode(block, items).items;
    const revert = planRejection(nodes, handoverItemIds, input.userId);
    if (revert.length > 0) {
      await tx.update(roundItems).set({ responsibleId: backTo }).where(inArray(roundItems.id, revert));
    }
    if (handover.rootItemId === null && block.holderId === input.userId) {
      await tx.update(roundBlocks).set({ holderId: backTo }).where(eq(roundBlocks.id, block.id));
    }
    await tx
      .update(handovers)
      .set({ rejectedAt: now, rejectReason: reason })
      .where(eq(handovers.id, handover.id));
    await tx.insert(events).values({
      householdId: round.householdId,
      roundId: round.id,
      actorId: input.userId,
      type: "handover_rejected",
      roundBlockId: block.id,
      roundItemId: handover.rootItemId,
      payload: { handoverId: handover.id, reason, itemIds: revert },
    });
    const rootName = handover.rootItemId ? items.find((i) => i.id === handover.rootItemId)?.name : null;
    await notify(tx, round.householdId, [backTo], "handover_rejected", {
      handoverId: handover.id,
      by: input.userId,
      blockName: block.name,
      itemName: rootName,
      reason,
    });
  });
}
