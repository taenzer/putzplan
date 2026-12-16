import { and, eq, inArray, isNull, max } from "drizzle-orm";
import { planApply, type NewItem } from "@/domain/apply";
import { assignAddedBlocks } from "@/domain/distribution";
import { computeDueBlocks } from "@/domain/due";
import type { Db, Executor } from "../db";
import {
  blocks,
  events,
  households,
  memberships,
  roundBlocks,
  roundItems,
  roundMembers,
  rounds,
  tasks,
} from "../db/schema";
import { AppError } from "../errors";
import { requireAdmin } from "./access";
import { syncContainer } from "./items";
import { notify } from "./notifications";
import { currentRound, loadPlanHistory, type Round } from "./rounds";

/**
 * Applying blocks and tasks to the running round right away instead of from
 * the next round (SPEC §5.3). Household settings are not affected: they still
 * take effect from the next round.
 */

/** Since when changes to blocks and tasks count as pending for `round`. */
export function configSnapshotAt(round: Round): Date {
  return round.configAppliedAt ?? round.createdAt;
}

/** Whether blocks or tasks changed after `since` (including deletions). */
export async function hasPendingConfig(db: Executor, householdId: string, since: Date): Promise<boolean> {
  const [blockRow] = await db
    .select({ value: max(blocks.updatedAt) })
    .from(blocks)
    .where(eq(blocks.householdId, householdId));
  const [taskRow] = await db
    .select({ value: max(tasks.updatedAt) })
    .from(tasks)
    .innerJoin(blocks, eq(blocks.id, tasks.blockId))
    .where(eq(blocks.householdId, householdId));
  return [blockRow?.value, taskRow?.value].some((value) => !!value && value > since);
}

export async function applyConfigNow(db: Db, input: { userId: string; householdId: string; now?: Date }): Promise<void> {
  const now = input.now ?? new Date();
  await requireAdmin(db, input.householdId, input.userId);

  await db.transaction(async (tx) => {
    const [household] = await tx.select().from(households).where(eq(households.id, input.householdId)).for("update");
    const round = await currentRound(tx, household.id);
    if (!round || round.activeSeq === null || now >= round.endsAt) throw new AppError("round_not_active");

    const history = await loadPlanHistory(tx, household, round.activeSeq);
    const due = computeDueBlocks(history.config, history.lastCompleted, round.activeSeq);
    const blockRows = await tx.select().from(roundBlocks).where(eq(roundBlocks.roundId, round.id));
    const itemRows = await tx.select().from(roundItems).where(eq(roundItems.roundId, round.id));
    const plan = planApply(
      due,
      blockRows.map((b) => ({ id: b.id, blockId: b.blockId, holderId: b.holderId })),
      itemRows.map((i) => ({
        id: i.id,
        roundBlockId: i.roundBlockId,
        taskId: i.taskId,
        parentItemId: i.parentItemId,
        isLeaf: i.isLeaf,
        completed: i.completedAt !== null,
        responsibleId: i.responsibleId,
      })),
    );

    // Who takes part: members not paused in this round who are still in the household.
    const members = (
      await tx
        .select({ userId: roundMembers.userId })
        .from(roundMembers)
        .innerJoin(
          memberships,
          and(
            eq(memberships.userId, roundMembers.userId),
            eq(memberships.householdId, household.id),
            isNull(memberships.leftAt),
          ),
        )
        .where(and(eq(roundMembers.roundId, round.id), eq(roundMembers.paused, false)))
        .orderBy(memberships.joinedAt)
    ).map((m) => m.userId);
    const load = new Map<string, number>();
    for (const b of blockRows) {
      if (b.holderId && !plan.blocksToDelete.includes(b.id)) load.set(b.holderId, (load.get(b.holderId) ?? 0) + 1);
    }
    const assignees = assignAddedBlocks(
      {
        activeSeq: round.activeSeq,
        members,
        blocks: plan.blocksToAdd.map((b) => b.blockId),
        lastAssigned: history.lastAssigned,
      },
      load,
    );

    if (plan.itemsToDelete.length > 0) await tx.delete(roundItems).where(inArray(roundItems.id, plan.itemsToDelete));
    if (plan.blocksToDelete.length > 0) await tx.delete(roundBlocks).where(inArray(roundBlocks.id, plan.blocksToDelete));
    for (const b of plan.blocksToUpdate) {
      await tx.update(roundBlocks).set({ name: b.name, position: b.position }).where(eq(roundBlocks.id, b.id));
    }
    for (const b of plan.keptBlocks) {
      await tx.update(roundBlocks).set({ position: b.position }).where(eq(roundBlocks.id, b.id));
    }
    for (const i of plan.itemsToUpdate) {
      await tx
        .update(roundItems)
        .set({
          name: i.name,
          description: i.description,
          position: i.position,
          isLeaf: i.isLeaf,
          intervalRounds: i.intervalRounds,
          ...(i.reopen ? { completedAt: null, completedBy: null } : {}),
        })
        .where(eq(roundItems.id, i.id));
    }
    for (const i of plan.keptItems) {
      await tx.update(roundItems).set({ position: i.position }).where(eq(roundItems.id, i.id));
    }

    const ids = new Map<string, string>();
    const itemValues = (roundBlockId: string, items: NewItem[]) =>
      items.map((item) => {
        const id = crypto.randomUUID();
        ids.set(item.key, id);
        return {
          id,
          roundId: round.id,
          roundBlockId,
          taskId: item.taskId,
          parentItemId: item.parent === null ? null : (ids.get(item.parent) ?? item.parent),
          name: item.name,
          description: item.description,
          position: item.position,
          isLeaf: item.isLeaf,
          intervalRounds: item.intervalRounds,
          responsibleId: item.responsibleId,
        };
      });
    const newItems: (typeof roundItems.$inferInsert)[] = [];
    for (const added of plan.itemsToAdd) newItems.push(...itemValues(added.roundBlockId, added.items));
    for (const block of plan.blocksToAdd) {
      const assignee = assignees.get(block.blockId) ?? null;
      const [row] = await tx
        .insert(roundBlocks)
        .values({
          roundId: round.id,
          blockId: block.blockId,
          name: block.name,
          position: block.position,
          assignedUserId: assignee,
          holderId: assignee,
        })
        .returning({ id: roundBlocks.id });
      newItems.push(...itemValues(row.id, block.items.map((item) => ({ ...item, responsibleId: assignee }))));
    }
    if (newItems.length > 0) await tx.insert(roundItems).values(newItems);

    for (const containerId of new Set(plan.containersToSync)) await syncContainer(tx, containerId, input.userId, now);

    // Quota and extra slots follow the actual counts, like a hand-made distribution.
    const assigned = await tx
      .select({ userId: roundBlocks.assignedUserId })
      .from(roundBlocks)
      .where(eq(roundBlocks.roundId, round.id));
    const quota = new Map<string, number>();
    for (const { userId } of assigned) if (userId) quota.set(userId, (quota.get(userId) ?? 0) + 1);
    const base = members.length > 0 ? Math.floor(assigned.length / members.length) : 0;
    for (const userId of members) {
      const count = quota.get(userId) ?? 0;
      await tx
        .update(roundMembers)
        .set({ quota: count, gotExtra: count > base })
        .where(and(eq(roundMembers.roundId, round.id), eq(roundMembers.userId, userId)));
    }

    await tx.update(rounds).set({ configAppliedAt: now }).where(eq(rounds.id, round.id));
    await tx
      .insert(events)
      .values({ householdId: household.id, roundId: round.id, actorId: input.userId, type: "config_applied" });
    await notify(
      tx,
      household.id,
      members.filter((m) => m !== input.userId),
      "round_updated",
      { roundId: round.id },
    );
  });
}
