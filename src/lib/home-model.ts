import { notificationText } from "@/components/inbox";
import { de } from "@/i18n/de";
import type { BlockView, HouseholdView, ItemView } from "@/server/queries/household-view";
import { formatDateTime, formatShortDay, lastDayOf } from "./format";
import type { Avatar } from "./avatar";
import { makeAvatarOf, makeNameOf, splitRound } from "./view-helpers";

/**
 * Plain, serialisable data for the home screen's client components. Built on
 * the server so dates are formatted in the household time zone and no
 * formatting library ends up in the browser.
 */

export interface HomeItem {
  id: string;
  name: string;
  description: string | null;
  isLeaf: boolean;
  /** Leaves: who checked it off (user id), null while open. */
  completedBy: string | null;
  /** Leaves checked off by someone: name, time and avatar for "erledigt von …". */
  doneBy: { name: string; time: string; avatar: Avatar } | null;
  /** Open again because of a complaint. */
  complained: boolean;
  /** Extra line, e.g. who it lies with if not with the block's holder. */
  note: string | null;
  /** Open and (partly) the viewer's, so they can hand it over (SPEC §10). */
  canHandOver: boolean;
  subtasks: HomeItem[];
  /** Fairness hint (SPEC §11): text plus the pre-filled handover. */
  hint: { text: string; toUserId: string; reason: string } | null;
}

/** A handover to the viewer that they can still reject. */
export interface HomeIncoming {
  handoverId: string;
  text: string;
  reason: string;
  what: string;
}

export interface HomeComment {
  id: string;
  authorId: string;
  author: string;
  authorAvatar: Avatar;
  time: string;
  edited: boolean;
  text: string;
}

export interface HomeBlock {
  /** Unique per card: a block can show up as mine, as taken-over items and among the others. */
  key: string;
  roundBlockId: string;
  name: string;
  /** Taken-over items: "aus dem Block von …". */
  from: string | null;
  /** Others: who holds the block. */
  holder: string;
  items: HomeItem[];
  comments: HomeComment[];
  /** The viewer holds the block and still has open tasks in it. */
  canHandOver: boolean;
  incoming: HomeIncoming[];
}

export interface HomeNotification {
  id: string;
  type: HouseholdView["notifications"][number]["type"];
  text: string;
  reason: string | null;
  time: string;
  roundBlockId: string | null;
}

/**
 * Another member's progress for the thin bars under the own progress bar
 * (SPEC §15): their top-level tasks, counted like the viewer's own, each as
 * the ids of its leaves (a task is done when all of them are).
 */
export interface HomePeer {
  userId: string;
  name: string;
  avatar: Avatar;
  tasks: string[][];
}

export interface HomeRoundModel {
  householdId: string;
  viewerId: string;
  roundNumber: number;
  title: string;
  endsAt: number;
  renderedAt: number;
  paused: boolean;
  /** Who the viewer can hand over to: active, not paused, not themselves. */
  targets: { userId: string; name: string }[];
  mine: HomeBlock[];
  others: HomeBlock[];
  peers: HomePeer[];
}

export function buildNotifications(view: HouseholdView): HomeNotification[] {
  const nameOf = makeNameOf(view.people);
  const tz = view.household.timezone;
  return view.notifications
    .filter((n) => !n.readAt)
    .map((n) => ({
      id: n.id,
      type: n.type,
      text: notificationText(n, nameOf),
      reason: typeof n.payload.reason === "string" && n.payload.reason ? n.payload.reason : null,
      time: formatDateTime(n.createdAt, tz),
      roundBlockId: n.roundBlockId,
    }));
}

export function buildHomeRound(view: HouseholdView, now: Date): HomeRoundModel | null {
  const round = view.round;
  if (!round) return null;
  const viewerId = view.viewerId;
  const tz = view.household.timezone;
  const nameOf = makeNameOf(view.people);
  const avatarOf = makeAvatarOf(view.people);
  const { mine, others, looseItems } = splitRound(round, viewerId);
  const paused = new Set(round.pausedUserIds);

  const item = (it: ItemView, holderId: string | null, roundBlockId: string, showNote: boolean): HomeItem => ({
    id: it.id,
    name: it.name,
    description: it.description,
    isLeaf: it.isLeaf,
    completedBy: it.isLeaf && it.completedAt ? it.completedBy : null,
    doneBy:
      it.isLeaf && it.completedAt
        ? { name: nameOf(it.completedBy), time: formatDateTime(it.completedAt, tz), avatar: avatarOf(it.completedBy) }
        : null,
    complained: it.complained,
    note:
      showNote && it.responsibleId !== holderId
        ? it.responsibleId
          ? de.item.responsible(nameOf(it.responsibleId))
          : de.common.orphaned
        : null,
    canHandOver:
      !it.completedAt &&
      (it.responsibleId === viewerId || it.subtasks.some((s) => !s.completedAt && s.responsibleId === viewerId)),
    subtasks: it.subtasks.map((s) => item(s, it.responsibleId, roundBlockId, showNote)),
    hint: it.hint
      ? {
          text: de.item.hint(it.hint.streak, nameOf(it.hint.suggestedUserId), it.hint.roundsAgo),
          toUserId: it.hint.suggestedUserId,
          reason: de.item.hintReason(it.hint.streak, nameOf(it.hint.suggestedUserId), it.hint.roundsAgo),
        }
      : null,
  });

  const block = (
    key: string,
    b: (typeof round.blocks)[number],
    items: ItemView[],
    options: { from?: string | null; showNote?: boolean } = {},
  ): HomeBlock => {
    const findName = (id: string) =>
      b.items.flatMap((i) => [i, ...i.subtasks]).find((i) => i.id === id)?.name ?? null;
    const incoming = key.startsWith("other:")
      ? []
      : round.incomingHandovers
          .filter((h) => h.roundBlockId === b.id)
          .map((h) => {
            const rootName = h.rootItemId ? findName(h.rootItemId) : null;
            const what = rootName ? de.inbox.whatItem(rootName) : de.inbox.whatBlock(b.name);
            return {
              handoverId: h.id,
              text: de.inbox.handoverReceived(nameOf(h.fromUserId), what),
              reason: h.reason,
              what: rootName ? de.handover.whatLeaf(rootName) : de.handover.whatBlock(b.name),
            };
          });
    const blockHandover = round.incomingHandovers.find((h) => h.roundBlockId === b.id && !h.rootItemId);
    return {
      key,
      roundBlockId: b.id,
      name: b.name,
      from:
        options.from ??
        (key.startsWith("mine:") && blockHandover ? de.home.handedOverBy(nameOf(blockHandover.fromUserId)) : null),
      holder: b.holderId ? nameOf(b.holderId) : de.common.orphaned,
      items: items.map((i) => item(i, b.holderId, b.id, options.showNote ?? false)),
      comments: b.comments.map((c) => ({
        id: c.id,
        authorId: c.authorId,
        author: nameOf(c.authorId),
        authorAvatar: avatarOf(c.authorId),
        time: formatDateTime(c.createdAt, tz),
        edited: c.editedAt !== null,
        text: c.text,
      })),
      canHandOver:
        key.startsWith("mine:") &&
        b.items.some(
          (i) => !i.completedAt && (i.responsibleId === viewerId || i.subtasks.some((s) => s.responsibleId === viewerId)),
        ),
      incoming,
    };
  };

  return {
    householdId: view.household.id,
    viewerId,
    roundNumber: round.activeSeq ?? round.seq,
    title: de.home.roundTitle(
      round.activeSeq ?? round.seq,
      formatShortDay(round.startsAt, tz),
      formatShortDay(lastDayOf(round.endsAt, tz), tz),
    ),
    endsAt: round.endsAt.getTime(),
    renderedAt: now.getTime(),
    paused: paused.has(viewerId),
    targets: view.people
      .filter((p) => p.role !== null && p.userId !== viewerId && !paused.has(p.userId))
      .map((p) => ({ userId: p.userId, name: p.name })),
    mine: [
      ...mine.map((b) => block(`mine:${b.id}`, b, b.items, { showNote: true })),
      ...looseItems.map(({ block: b, items }) =>
        block(`loose:${b.id}`, b, items, {
          from: b.holderId ? de.home.taskFrom(nameOf(b.holderId)) : de.common.orphaned,
        }),
      ),
    ],
    others: others.map((b) => block(`other:${b.id}`, b, b.items)),
    peers: view.people
      .filter((p) => p.role !== null && p.userId !== viewerId)
      .map((p) => ({ userId: p.userId, name: p.name, avatar: p.avatar, tasks: tasksOf(round.blocks, p.userId) }))
      .filter((p) => p.tasks.length > 0),
  };
}

/**
 * A member's top-level tasks as their leaf ids, split like the viewer's own
 * (`splitRound`): every task of the blocks they hold, plus tasks and subtasks
 * they took over from other blocks.
 */
function tasksOf(blocks: BlockView[], userId: string): string[][] {
  const leaves = (items: ItemView[]): string[] => items.flatMap((i) => (i.isLeaf ? [i.id] : leaves(i.subtasks)));
  const tasks: string[][] = [];
  for (const block of blocks) {
    for (const item of block.items) {
      if (block.holderId === userId || item.responsibleId === userId) tasks.push(leaves([item]));
      else {
        const subs = item.subtasks.filter((s) => s.responsibleId === userId);
        if (subs.length > 0) tasks.push(leaves(subs));
      }
    }
  }
  return tasks.filter((t) => t.length > 0);
}
