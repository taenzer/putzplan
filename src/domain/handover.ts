/**
 * Handover rules (SPEC §10) on the item tree of one block in one round.
 */

export interface RoundItemNode {
  id: string;
  /** Container item id for subtasks, null for top-level tasks. */
  parentId: string | null;
  isLeaf: boolean;
  responsibleId: string | null;
  completed: boolean;
}

export interface RoundBlockNode {
  id: string;
  holderId: string | null;
  items: readonly RoundItemNode[];
}

export type HandoverRoot = { kind: "block" } | { kind: "item"; itemId: string };

export type HandoverPlan =
  | { ok: true; itemIds: string[]; movesBlock: boolean }
  | { ok: false; error: "not_responsible" | "nothing_open" | "not_found" };

/**
 * Determines what moves when `from` hands over `root`: the root plus all of its
 * open descendants that `from` is responsible for. Completed items stay.
 */
export function planHandover(block: RoundBlockNode, root: HandoverRoot, from: string): HandoverPlan {
  const ownOpen = (item: RoundItemNode) => item.responsibleId === from && !item.completed;

  if (root.kind === "block") {
    if (block.holderId !== from) return { ok: false, error: "not_responsible" };
    const itemIds = block.items.filter(ownOpen).map((i) => i.id);
    if (itemIds.length === 0) return { ok: false, error: "nothing_open" };
    return { ok: true, itemIds, movesBlock: true };
  }

  const item = block.items.find((i) => i.id === root.itemId);
  if (!item) return { ok: false, error: "not_found" };
  if (item.responsibleId !== from) return { ok: false, error: "not_responsible" };
  if (item.completed) return { ok: false, error: "nothing_open" };

  const itemIds = [item.id];
  if (!item.isLeaf) {
    for (const child of block.items) {
      if (child.parentId === item.id && ownOpen(child)) itemIds.push(child.id);
    }
  }
  return { ok: true, itemIds, movesBlock: false };
}

/**
 * Items that go back to the sender when a handover is rejected: those of the
 * handover that are still open and still with the recipient (SPEC §19.3).
 */
export function planRejection(
  items: readonly RoundItemNode[],
  handoverItemIds: readonly string[],
  recipient: string,
): string[] {
  const ids = new Set(handoverItemIds);
  return items
    .filter((i) => ids.has(i.id) && i.responsibleId === recipient && !i.completed)
    .map((i) => i.id);
}

/** A container is complete when all of its (due) subtasks are completed. */
export function isContainerComplete(subtasks: readonly { completed: boolean }[]): boolean {
  return subtasks.length > 0 && subtasks.every((s) => s.completed);
}
