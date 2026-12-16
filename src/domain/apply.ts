import type { DueBlock } from "./due";

/**
 * Applying the configuration to the running round right away (SPEC §5.3):
 * merges the blocks and tasks due under the current draft into the round's
 * snapshot instead of waiting for the next round.
 *
 * - Blocks and items that stay keep their assignment, responsibility and
 *   progress; names, descriptions, intervals and order follow the draft.
 * - New tasks and subtasks join their block with its current holder (new
 *   subtasks with their task's responsible person).
 * - Items that are no longer due (deleted, or no longer due under a changed
 *   interval) leave the round if open; checked-off ones stay so the recap
 *   keeps them. A block left without items leaves the round.
 * - Blocks new to the round are returned for the caller to assign.
 */

export interface SnapshotBlock {
  id: string;
  blockId: string;
  holderId: string | null;
}

export interface SnapshotItem {
  id: string;
  roundBlockId: string;
  taskId: string;
  parentItemId: string | null;
  isLeaf: boolean;
  completed: boolean;
  responsibleId: string | null;
}

/** A new item; `parent` is the id of an existing item or the `key` of a new one. */
export interface NewItem {
  key: string;
  taskId: string;
  parent: string | null;
  name: string;
  description: string | null;
  position: number;
  isLeaf: boolean;
  intervalRounds: number | null;
  responsibleId: string | null;
}

export interface ItemUpdate {
  id: string;
  name: string;
  description: string | null;
  position: number;
  isLeaf: boolean;
  intervalRounds: number | null;
  /** The item changed between leaf and container: its check-off no longer applies. */
  reopen: boolean;
}

export interface ApplyPlan {
  blocksToUpdate: { id: string; name: string; position: number }[];
  blocksToDelete: string[];
  /** Due blocks that are not in the round yet; they still need an assignee. */
  blocksToAdd: { blockId: string; name: string; position: number; items: NewItem[] }[];
  /** New items in blocks that are already in the round, by round block id. */
  itemsToAdd: { roundBlockId: string; items: NewItem[] }[];
  itemsToUpdate: ItemUpdate[];
  itemsToDelete: string[];
  /** Containers whose completion has to be recomputed. */
  containersToSync: string[];
  /** Round blocks that stay although no longer due, placed after the due ones. */
  keptBlocks: { id: string; position: number }[];
  /** Checked-off items that stay although no longer due, placed after the due ones. */
  keptItems: { id: string; position: number }[];
}

function newItems(block: DueBlock, tasks: DueBlock["tasks"], responsibleId: string | null, offset = 0): NewItem[] {
  return tasks.flatMap((task, i) => {
    const key = `new:${block.id}:${task.id}`;
    return [
      {
        key,
        taskId: task.id,
        parent: null,
        name: task.name,
        description: task.description,
        position: offset + i,
        isLeaf: task.subtasks.length === 0,
        intervalRounds: task.intervalRounds,
        responsibleId,
      },
      ...task.subtasks.map((sub, j) => ({
        key: `${key}:${sub.id}`,
        taskId: sub.id,
        parent: key,
        name: sub.name,
        description: sub.description,
        position: j,
        isLeaf: true,
        intervalRounds: null,
        responsibleId,
      })),
    ];
  });
}

export function planApply(
  due: readonly DueBlock[],
  blocks: readonly SnapshotBlock[],
  items: readonly SnapshotItem[],
): ApplyPlan {
  const plan: ApplyPlan = {
    blocksToUpdate: [],
    blocksToDelete: [],
    blocksToAdd: [],
    itemsToAdd: [],
    itemsToUpdate: [],
    itemsToDelete: [],
    containersToSync: [],
    keptBlocks: [],
    keptItems: [],
  };
  const byBlock = new Map(blocks.map((b) => [b.blockId, b]));
  const childrenOf = (itemId: string) => items.filter((i) => i.parentItemId === itemId);

  due.forEach((block, blockIndex) => {
    const existing = byBlock.get(block.id);
    if (!existing) {
      const items = newItems(block, block.tasks, null);
      plan.blocksToAdd.push({ blockId: block.id, name: block.name, position: blockIndex, items });
      return;
    }
    plan.blocksToUpdate.push({ id: existing.id, name: block.name, position: blockIndex });
    const added: NewItem[] = [];
    const topItems = items.filter((i) => i.roundBlockId === existing.id && i.parentItemId === null);

    block.tasks.forEach((task, taskIndex) => {
      const item = topItems.find((i) => i.taskId === task.id);
      if (!item) {
        added.push(...newItems(block, [task], existing.holderId, taskIndex));
        return;
      }
      const leaf = task.subtasks.length === 0;
      const reopen = item.isLeaf !== leaf;
      plan.itemsToUpdate.push({
        id: item.id,
        name: task.name,
        description: task.description,
        position: taskIndex,
        isLeaf: leaf,
        intervalRounds: task.intervalRounds,
        reopen,
      });
      const subs = childrenOf(item.id);
      if (leaf) {
        // A container that lost its subtasks becomes an open leaf.
        plan.itemsToDelete.push(...subs.map((s) => s.id));
        return;
      }
      task.subtasks.forEach((sub, subIndex) => {
        const subItem = subs.find((s) => s.taskId === sub.id);
        if (subItem) {
          plan.itemsToUpdate.push({
            id: subItem.id,
            name: sub.name,
            description: sub.description,
            position: subIndex,
            isLeaf: true,
            intervalRounds: null,
            reopen: false,
          });
        } else {
          added.push({
            key: `new:${block.id}:${task.id}:${sub.id}`,
            taskId: sub.id,
            parent: item.id,
            name: sub.name,
            description: sub.description,
            position: subIndex,
            isLeaf: true,
            intervalRounds: null,
            responsibleId: item.responsibleId,
          });
        }
      });
      const gone = subs.filter((s) => !task.subtasks.some((sub) => sub.id === s.taskId));
      let next = task.subtasks.length;
      for (const s of gone) {
        if (s.completed) plan.keptItems.push({ id: s.id, position: next++ });
        else plan.itemsToDelete.push(s.id);
      }
      plan.containersToSync.push(item.id);
    });

    if (added.length > 0) plan.itemsToAdd.push({ roundBlockId: existing.id, items: added });
    dropUndue(
      topItems.filter((i) => !block.tasks.some((t) => t.id === i.taskId)),
      block.tasks.length,
    );
  });

  // Blocks that are in the round but no longer due.
  let nextBlock = due.length;
  for (const existing of blocks) {
    if (due.some((b) => b.id === existing.blockId)) continue;
    const kept = dropUndue(items.filter((i) => i.roundBlockId === existing.id && i.parentItemId === null), 0);
    if (kept === 0) plan.blocksToDelete.push(existing.id);
    else plan.keptBlocks.push({ id: existing.id, position: nextBlock++ });
  }
  return plan;

  /** Drops open parts of items that are no longer due; returns how many top-level items stay. */
  function dropUndue(undue: SnapshotItem[], offset: number): number {
    let next = offset;
    for (const item of undue) {
      const subs = childrenOf(item.id);
      const keptSubs = subs.filter((s) => s.completed);
      plan.itemsToDelete.push(...subs.filter((s) => !s.completed).map((s) => s.id));
      const keep = item.isLeaf ? item.completed : keptSubs.length > 0;
      if (!keep) {
        plan.itemsToDelete.push(item.id);
        continue;
      }
      plan.keptItems.push({ id: item.id, position: next++ });
      if (!item.isLeaf && keptSubs.length < subs.length) plan.containersToSync.push(item.id);
    }
    return next - offset;
  }
}
