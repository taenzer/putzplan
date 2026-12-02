import type { BlockView, ItemView, RoundView } from "@/server/queries/household-view";

/** Finds an item (task or subtask) and its block in a round view. */
export function findItem(round: RoundView | null, itemId: string): { block: BlockView; item: ItemView } | null {
  if (!round) return null;
  for (const block of round.blocks) {
    for (const item of block.items) {
      if (item.id === itemId) return { block, item };
      const sub = item.subtasks.find((s) => s.id === itemId);
      if (sub) return { block, item: sub };
    }
  }
  return null;
}
