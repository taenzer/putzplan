import { de } from "@/i18n/de";
import type { Avatar } from "./avatar";
import type { BlockView, ItemView, Person, RoundView } from "@/server/queries/household-view";

/** Avatar of anyone who is not (or no longer) among the people: a neutral "?". */
export const UNKNOWN_AVATAR: Avatar = { initial: "?", color: "#7d8b85", image: null };

export function makeAvatarOf(people: Person[]) {
  const avatars = new Map(people.map((p) => [p.userId, p.avatar]));
  return (userId: string | null): Avatar => (userId ? avatars.get(userId) : undefined) ?? UNKNOWN_AVATAR;
}

export function makeNameOf(people: Person[]) {
  const names = new Map(people.map((p) => [p.userId, p.name]));
  return (userId: string | null) => (userId ? (names.get(userId) ?? de.common.formerMember) : de.common.nobody);
}

/**
 * Splits a round into the viewer's blocks, single items they took over from
 * other blocks, and everyone else's blocks (SPEC §15).
 */
export function splitRound(round: RoundView, viewerId: string) {
  const mine: BlockView[] = [];
  const others: BlockView[] = [];
  const looseItems: { block: BlockView; items: ItemView[] }[] = [];
  for (const block of round.blocks) {
    if (block.holderId === viewerId) {
      mine.push(block);
      continue;
    }
    others.push(block);
    const items: ItemView[] = [];
    for (const item of block.items) {
      if (item.responsibleId === viewerId) items.push(item);
      else {
        const subs = item.subtasks.filter((s) => s.responsibleId === viewerId);
        if (subs.length > 0) items.push({ ...item, subtasks: subs });
      }
    }
    if (items.length > 0) looseItems.push({ block, items });
  }
  return { mine, others, looseItems };
}

export function collectRejectable(round: RoundView | null): Set<string> {
  const ids = new Set<string>();
  if (!round) return ids;
  const visit = (items: ItemView[]) => {
    for (const item of items) {
      if (item.rejectableHandoverId) ids.add(item.rejectableHandoverId);
      visit(item.subtasks);
    }
  };
  for (const block of round.blocks) {
    if (block.rejectableHandoverId) ids.add(block.rejectableHandoverId);
    visit(block.items);
  }
  return ids;
}
