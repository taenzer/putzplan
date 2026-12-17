import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, lte } from "drizzle-orm";
import { computeFairnessHint, containerDoer, type TaskOccurrence } from "@/domain/fairness";
import { pausesOn } from "@/domain/plan";
import { computeRecap, type Recap } from "@/domain/recap";
import { defaultAvatarColor, isAvatarColor, makeAvatar, type Avatar } from "@/lib/avatar";
import { localDate } from "@/domain/schedule";
import type { Executor } from "../db";
import {
  comments,
  events,
  handovers,
  hintDismissals,
  memberships,
  roundBlocks,
  roundItems,
  roundMembers,
  rounds,
  users,
  type MemberRole,
} from "../db/schema";
import { AppError } from "../errors";
import { listNotifications } from "../services/notifications";
import { getHousehold } from "../services/households";
import {
  latestRound,
  loadPauses,
  MAX_UPCOMING_ROUNDS,
  nextRoundStart,
  projectUpcomingRounds,
  type Household,
  type Round,
  type UpcomingRound,
} from "../services/rounds";

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

export interface Person {
  userId: string;
  name: string;
  avatar: Avatar;
  /** Current role; null for former members. */
  role: MemberRole | null;
  joinedAt: Date;
}

export function displayName(user: { name: string | null; email: string | null; deletedAt: Date | null }): string {
  if (user.deletedAt) return "Ehemaliges Mitglied";
  if (user.name?.trim()) return user.name.trim();
  if (user.email) return user.email.split("@")[0];
  return "Unbekannt";
}

/** Everyone who ever belonged to the household; current members first, in join order. */
/** The user's own name and avatar (top bar, account page). */
export async function loadProfile(db: Executor, userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new AppError("not_found");
  const name = displayName(user);
  return {
    name,
    avatar: makeAvatar({ ...user, name }),
    avatarColor: isAvatarColor(user.avatarColor) ? user.avatarColor : defaultAvatarColor(user.id),
    hasImage: user.avatarVersion !== null,
  };
}

export async function loadPeople(db: Executor, householdId: string): Promise<Person[]> {
  const rows = await db
    .select({ membership: memberships, user: users })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.householdId, householdId))
    .orderBy(asc(memberships.joinedAt), asc(memberships.id));
  const people = new Map<string, Person>();
  for (const { membership, user } of rows) {
    const current = membership.leftAt === null;
    const existing = people.get(user.id);
    if (existing && existing.role !== null) continue;
    const name = displayName(user);
    people.set(user.id, {
      userId: user.id,
      name,
      avatar: makeAvatar({ ...user, name }),
      role: current ? membership.role : null,
      joinedAt: membership.joinedAt,
    });
  }
  return [...people.values()].sort((a, b) => Number(a.role === null) - Number(b.role === null));
}

// ---------------------------------------------------------------------------
// Current round
// ---------------------------------------------------------------------------

export interface FairnessHintView {
  streak: number;
  suggestedUserId: string;
  /** Rounds since the suggested person last did it; null = never. */
  roundsAgo: number | null;
}

export interface ItemView {
  id: string;
  name: string;
  description: string | null;
  isLeaf: boolean;
  intervalRounds: number | null;
  responsibleId: string | null;
  completedAt: Date | null;
  completedBy: string | null;
  /** Open again because of a complaint in this round (and not re-checked or undone since). */
  complained: boolean;
  subtasks: ItemView[];
  hint: FairnessHintView | null;
  /** Open handover to the viewer that can still be rejected. */
  rejectableHandoverId: string | null;
}

export interface CommentView {
  id: string;
  authorId: string;
  text: string;
  createdAt: Date;
  editedAt: Date | null;
}

export interface BlockView {
  id: string;
  name: string;
  assignedUserId: string | null;
  holderId: string | null;
  items: ItemView[];
  done: number;
  total: number;
  comments: CommentView[];
  rejectableHandoverId: string | null;
}

export interface RoundView {
  id: string;
  seq: number;
  activeSeq: number | null;
  status: Round["status"];
  startsAt: Date;
  endsAt: Date;
  pausedUserIds: string[];
  blocks: BlockView[];
  /** Handovers to the viewer in this round that they can still reject. */
  incomingHandovers: { id: string; fromUserId: string; reason: string; roundBlockId: string; rootItemId: string | null }[];
}

function leafStats(items: ItemView[]): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const item of items) {
    if (item.isLeaf) {
      total++;
      if (item.completedAt) done++;
    } else {
      const sub = leafStats(item.subtasks);
      done += sub.done;
      total += sub.total;
    }
  }
  return { done, total };
}

async function loadRoundView(db: Executor, round: Round, viewerId: string, people: Person[]): Promise<RoundView> {
  const [blockRows, itemRows, memberRows, commentRows, openHandovers, dismissed, checkLog] = await Promise.all([
    db.select().from(roundBlocks).where(eq(roundBlocks.roundId, round.id)).orderBy(asc(roundBlocks.position)),
    db.select().from(roundItems).where(eq(roundItems.roundId, round.id)).orderBy(asc(roundItems.position)),
    db.select().from(roundMembers).where(eq(roundMembers.roundId, round.id)),
    db
      .select({ comment: comments })
      .from(comments)
      .innerJoin(roundBlocks, eq(roundBlocks.id, comments.roundBlockId))
      .where(and(eq(roundBlocks.roundId, round.id), isNull(comments.deletedAt)))
      .orderBy(asc(comments.createdAt)),
    db
      .select()
      .from(handovers)
      .where(and(eq(handovers.roundId, round.id), eq(handovers.toUserId, viewerId), isNull(handovers.rejectedAt))),
    db
      .select({ roundItemId: hintDismissals.roundItemId })
      .from(hintDismissals)
      .innerJoin(roundItems, eq(roundItems.id, hintDismissals.roundItemId))
      .where(and(eq(roundItems.roundId, round.id), eq(hintDismissals.userId, viewerId))),
    db
      .select({ roundItemId: events.roundItemId, type: events.type })
      .from(events)
      .where(and(eq(events.roundId, round.id), inArray(events.type, ["checked", "unchecked", "complained"])))
      .orderBy(asc(events.createdAt), asc(events.id)),
  ]);

  // The latest check-related event per leaf: "complained" means it is open because of a complaint.
  const lastCheckEvent = new Map<string, string>();
  for (const e of checkLog) if (e.roundItemId) lastCheckEvent.set(e.roundItemId, e.type);

  const pausedUserIds = memberRows.filter((m) => m.paused).map((m) => m.userId);
  const hints =
    round.status === "active" && round.activeSeq !== null
      ? await computeHints(db, round, viewerId, itemRows, people, pausedUserIds, new Set(dismissed.map((d) => d.roundItemId)))
      : new Map<string, FairnessHintView>();

  const rejectableByItem = new Map<string, string>();
  const rejectableByBlock = new Map<string, string>();
  for (const h of openHandovers) {
    if (h.rootItemId) rejectableByItem.set(h.rootItemId, h.id);
    else rejectableByBlock.set(h.roundBlockId, h.id);
  }

  const toView = (row: (typeof itemRows)[number]): ItemView => ({
    id: row.id,
    name: row.name,
    description: row.description,
    isLeaf: row.isLeaf,
    intervalRounds: row.intervalRounds,
    responsibleId: row.responsibleId,
    completedAt: row.completedAt,
    completedBy: row.completedBy,
    complained: !row.completedAt && lastCheckEvent.get(row.id) === "complained",
    subtasks: itemRows.filter((s) => s.parentItemId === row.id).map(toView),
    hint: hints.get(row.id) ?? null,
    rejectableHandoverId: rejectableByItem.get(row.id) ?? null,
  });

  const blocksView = blockRows.map((block) => {
    const items = itemRows.filter((i) => i.roundBlockId === block.id && i.parentItemId === null).map(toView);
    return {
      id: block.id,
      name: block.name,
      assignedUserId: block.assignedUserId,
      holderId: block.holderId,
      items,
      ...leafStats(items),
      comments: commentRows
        .filter((c) => c.comment.roundBlockId === block.id)
        .map(({ comment }) => ({
          id: comment.id,
          authorId: comment.authorId,
          text: comment.text,
          createdAt: comment.createdAt,
          editedAt: comment.editedAt,
        })),
      rejectableHandoverId: rejectableByBlock.get(block.id) ?? null,
    };
  });

  return {
    id: round.id,
    seq: round.seq,
    activeSeq: round.activeSeq,
    status: round.status,
    startsAt: round.startsAt,
    endsAt: round.endsAt,
    pausedUserIds,
    blocks: blocksView,
    incomingHandovers: openHandovers.map((h) => ({
      id: h.id,
      fromUserId: h.fromUserId,
      reason: h.reason,
      roundBlockId: h.roundBlockId,
      rootItemId: h.rootItemId,
    })),
  };
}

/** Fairness hints for the viewer's open top-level tasks (SPEC §11). */
async function computeHints(
  db: Executor,
  round: Round,
  viewerId: string,
  itemRows: (typeof roundItems.$inferSelect)[],
  people: Person[],
  pausedUserIds: string[],
  dismissed: Set<string>,
): Promise<Map<string, FairnessHintView>> {
  const mine = itemRows.filter(
    (i) => i.parentItemId === null && i.responsibleId === viewerId && !i.completedAt && !dismissed.has(i.id),
  );
  const result = new Map<string, FairnessHintView>();
  if (mine.length === 0) return result;

  const taskIds = mine.map((i) => i.taskId);
  const history = await db
    .select({ item: roundItems, activeSeq: rounds.activeSeq })
    .from(roundItems)
    .innerJoin(rounds, eq(rounds.id, roundItems.roundId))
    .where(
      and(
        eq(rounds.householdId, round.householdId),
        eq(rounds.status, "closed"),
        isNotNull(rounds.activeSeq),
        inArray(roundItems.taskId, taskIds),
      ),
    )
    .orderBy(desc(rounds.activeSeq));
  const containerIds = history.filter((h) => !h.item.isLeaf).map((h) => h.item.id);
  const subtaskRows = containerIds.length
    ? await db
        .select()
        .from(roundItems)
        .where(and(inArray(roundItems.parentItemId, containerIds), isNotNull(roundItems.completedAt)))
        .orderBy(asc(roundItems.completedAt))
    : [];

  const paused = new Set(pausedUserIds);
  const candidates = people
    .filter((p) => p.role !== null && p.userId !== viewerId && !paused.has(p.userId))
    .map((p) => p.userId);

  for (const item of mine) {
    const occurrences: TaskOccurrence[] = history
      .filter((h) => h.item.taskId === item.taskId)
      .map(({ item: past, activeSeq }) => ({
        activeSeq: activeSeq!,
        doer: !past.completedAt
          ? null
          : past.isLeaf
            ? past.completedBy
            : containerDoer(
                subtaskRows.filter((s) => s.parentItemId === past.id).map((s) => s.completedBy!),
                past.responsibleId,
              ),
      }));
    const hint = computeFairnessHint({
      responsible: viewerId,
      threshold: round.settings.fairnessThreshold,
      history: occurrences,
      candidates,
    });
    if (hint) {
      result.set(item.id, {
        streak: hint.streak,
        suggestedUserId: hint.suggested,
        roundsAgo: hint.suggestedLastDoneSeq === null ? null : round.activeSeq! - hint.suggestedLastDoneSeq,
      });
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Recap
// ---------------------------------------------------------------------------

export interface RecapView extends Recap {
  roundId: string;
  startsAt: Date;
  endsAt: Date;
  paused: boolean;
  handovers: {
    id: string;
    from: string;
    to: string;
    reason: string;
    blockName: string;
    itemName: string | null;
    rejected: boolean;
    rejectReason: string | null;
  }[];
  complaints: { by: string; completedBy: string | null; path: string[]; reason: string }[];
}

export async function loadRecap(db: Executor, round: Round): Promise<RecapView> {
  const [members, blockRows, itemRows, handoverRows, complaintRows] = await Promise.all([
    db.select().from(roundMembers).where(eq(roundMembers.roundId, round.id)),
    db.select().from(roundBlocks).where(eq(roundBlocks.roundId, round.id)).orderBy(asc(roundBlocks.position)),
    db.select().from(roundItems).where(eq(roundItems.roundId, round.id)).orderBy(asc(roundItems.position)),
    db.select().from(handovers).where(eq(handovers.roundId, round.id)).orderBy(asc(handovers.createdAt)),
    db
      .select()
      .from(events)
      .where(and(eq(events.roundId, round.id), eq(events.type, "complained")))
      .orderBy(asc(events.createdAt)),
  ]);
  const blockName = new Map(blockRows.map((b) => [b.id, b.name]));
  const itemById = new Map(itemRows.map((i) => [i.id, i]));
  const pathOf = (item: (typeof itemRows)[number]): string[] => {
    const parent = item.parentItemId ? itemById.get(item.parentItemId) : undefined;
    return [blockName.get(item.roundBlockId) ?? "", ...(parent ? [parent.name] : []), item.name];
  };
  const blockOrder = new Map(blockRows.map((b) => [b.id, b.position]));
  const leaves = itemRows
    .filter((i) => i.isLeaf)
    .sort((a, b) => (blockOrder.get(a.roundBlockId) ?? 0) - (blockOrder.get(b.roundBlockId) ?? 0));

  const recap = computeRecap(
    members.map((m) => ({ userId: m.userId, paused: m.paused })),
    leaves.map((leaf) => ({
      id: leaf.id,
      path: pathOf(leaf),
      responsibleId: leaf.responsibleId,
      completedBy: leaf.completedAt ? leaf.completedBy : null,
    })),
  );

  return {
    ...recap,
    roundId: round.id,
    startsAt: round.startsAt,
    endsAt: round.endsAt,
    paused: round.status === "paused",
    handovers: handoverRows.map((h) => ({
      id: h.id,
      from: h.fromUserId,
      to: h.toUserId,
      reason: h.reason,
      blockName: blockName.get(h.roundBlockId) ?? "",
      itemName: h.rootItemId ? (itemById.get(h.rootItemId)?.name ?? null) : null,
      rejected: h.rejectedAt !== null,
      rejectReason: h.rejectReason,
    })),
    complaints: complaintRows.map((e) => {
      const item = e.roundItemId ? itemById.get(e.roundItemId) : undefined;
      return {
        by: e.actorId ?? "",
        completedBy: (e.payload.completedBy as string | undefined) ?? null,
        path: item ? pathOf(item) : [],
        reason: String(e.payload.reason ?? ""),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Home view
// ---------------------------------------------------------------------------

export type NotificationView = Awaited<ReturnType<typeof listNotifications>>[number] & {
  /** The block of the running round the notification is about, if any. */
  roundBlockId: string | null;
};

/** Resolves which block of the running round each notification refers to. */
async function withTargets(
  db: Executor,
  rows: Awaited<ReturnType<typeof listNotifications>>,
  round: RoundView | null,
): Promise<NotificationView[]> {
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  const handoverIds = [...new Set(rows.map((n) => text(n.payload.handoverId)).filter((id): id is string => !!id))];
  const handoverBlocks = new Map<string, string>();
  if (round && handoverIds.length > 0) {
    const found = await db
      .select({ id: handovers.id, roundBlockId: handovers.roundBlockId })
      .from(handovers)
      .where(and(inArray(handovers.id, handoverIds), eq(handovers.roundId, round.id)));
    for (const h of found) handoverBlocks.set(h.id, h.roundBlockId);
  }
  const itemBlocks = new Map<string, string>();
  for (const block of round?.blocks ?? []) {
    for (const item of block.items) {
      itemBlocks.set(item.id, block.id);
      for (const sub of item.subtasks) itemBlocks.set(sub.id, block.id);
    }
  }
  return rows.map((n) => {
    const handoverId = text(n.payload.handoverId);
    const itemId = text(n.payload.itemId);
    const roundBlockId =
      (handoverId && handoverBlocks.get(handoverId)) || (itemId && itemBlocks.get(itemId)) || null;
    return { ...n, roundBlockId };
  });
}

export interface HouseholdView {
  household: Household;
  viewerId: string;
  viewerRole: MemberRole;
  people: Person[];
  /** The running round (active, or a paused one that is currently in progress). */
  round: RoundView | null;
  notifications: NotificationView[];
  unreadCount: number;
  nextRoundStartsAt: Date | null;
}

export async function loadHouseholdView(
  db: Executor,
  householdId: string,
  viewerId: string,
  viewerRole: MemberRole,
  now = new Date(),
): Promise<HouseholdView> {
  const household = await getHousehold(db, householdId);
  const people = await loadPeople(db, householdId);
  const latest = await latestRound(db, householdId);
  const running = latest && latest.startsAt <= now && now < latest.endsAt ? latest : undefined;

  const round = running ? await loadRoundView(db, running, viewerId, people) : null;
  const notificationRows = await withTargets(db, await listNotifications(db, householdId, viewerId), round);
  return {
    household,
    viewerId,
    viewerRole,
    people,
    round,
    notifications: notificationRows,
    unreadCount: notificationRows.filter((n) => !n.readAt).length,
    nextRoundStartsAt: nextRoundStart(household, latest),
  };
}

// ---------------------------------------------------------------------------
// Plan: past rounds, the running round and the upcoming ones (SPEC §5.3, §6.3, §15)
// ---------------------------------------------------------------------------

export interface PlanTaskView {
  name: string;
  description: string | null;
  /** Always false in upcoming rounds; a task with subtasks is done once all of them are. */
  done: boolean;
  subtasks: { name: string; description: string | null; done: boolean }[];
}

export interface PlanBlockView {
  id: string;
  name: string;
  /** Holder in a stored round (last holder for past ones), expected assignee in upcoming ones; null = orphaned. */
  userId: string | null;
  tasks: PlanTaskView[];
  done: number;
  total: number;
}

/** Where a round stands: over, running right now, or expected. */
export type PlanPhase = "past" | "running" | "upcoming";

export interface PlanRoundView {
  /** Round id, or the start date of an upcoming round. */
  key: string;
  /** Active sequence number ("Runde n"); null if the round is paused. */
  number: number | null;
  startsAt: Date;
  endsAt: Date;
  phase: PlanPhase;
  /** Start date (YYYY-MM-DD) of an upcoming round, which pauses refer to; null otherwise. */
  day: string | null;
  /** The round does not take place (household paused, or everyone is). */
  paused: boolean;
  /** A pause of the whole household covers the round. */
  householdPause: boolean;
  /** Members paused in this round (their own pauses). */
  pausedUserIds: string[];
  /** Members taking part in the rotation of this round. */
  memberIds: string[];
  blocks: PlanBlockView[];
}

/** A page of rounds, and whether there are more in that direction. */
export interface PlanRoundsPage {
  rounds: PlanRoundView[];
  more: boolean;
}

/** Leaves of a task: the task itself, or its subtasks. */
function countLeaves(tasks: PlanTaskView[]): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const task of tasks) {
    const leaves = task.subtasks.length > 0 ? task.subtasks : [task];
    total += leaves.length;
    done += leaves.filter((l) => l.done).length;
  }
  return { done, total };
}

/** Stored rounds (running or past) as they stand, with their blocks, tasks and pauses. */
async function storedPlanRounds(db: Executor, roundRows: Round[], phase: PlanPhase): Promise<PlanRoundView[]> {
  if (roundRows.length === 0) return [];
  const ids = roundRows.map((r) => r.id);
  const [blockRows, itemRows, memberRows] = await Promise.all([
    db.select().from(roundBlocks).where(inArray(roundBlocks.roundId, ids)).orderBy(asc(roundBlocks.position)),
    db.select().from(roundItems).where(inArray(roundItems.roundId, ids)).orderBy(asc(roundItems.position)),
    db.select().from(roundMembers).where(inArray(roundMembers.roundId, ids)),
  ]);
  // Household pauses explain paused rounds ("ganzer Haushalt" vs. everyone paused).
  const dayOf = (round: Round) => localDate(round.startsAt, round.settings.timezone);
  const pausedDays = roundRows.filter((r) => r.status === "paused").map(dayOf).sort();
  const pauseRows =
    pausedDays.length > 0
      ? await loadPauses(db, roundRows[0].householdId, pausedDays[0], pausedDays[pausedDays.length - 1])
      : [];

  return roundRows.map((round) => {
    const paused = round.status === "paused";
    const items = itemRows.filter((i) => i.roundId === round.id);
    const members = memberRows.filter((m) => m.roundId === round.id);
    return {
      key: round.id,
      number: round.activeSeq,
      startsAt: round.startsAt,
      endsAt: round.endsAt,
      phase,
      day: null,
      paused,
      householdPause: paused && pausesOn(pauseRows, dayOf(round)).household,
      pausedUserIds: paused ? [] : members.filter((m) => m.paused).map((m) => m.userId),
      memberIds: members.map((m) => m.userId),
      blocks: blockRows
        .filter((block) => block.roundId === round.id)
        .map((block) => {
          const tasks = items
            .filter((i) => i.roundBlockId === block.id && i.parentItemId === null)
            .map((task) => {
              const subtasks = items
                .filter((s) => s.parentItemId === task.id)
                .map((s) => ({ name: s.name, description: s.description, done: s.completedAt !== null }));
              return {
                name: task.name,
                description: task.description,
                done: subtasks.length > 0 ? subtasks.every((s) => s.done) : task.completedAt !== null,
                subtasks,
              };
            });
          return { id: block.id, name: block.name, userId: block.holderId, tasks, ...countLeaves(tasks) };
        }),
    };
  });
}

function upcomingPlanRound(round: UpcomingRound): PlanRoundView {
  const { plan } = round;
  return {
    key: round.day,
    number: plan.activeSeq,
    startsAt: round.startsAt,
    endsAt: round.endsAt,
    phase: "upcoming",
    day: round.day,
    paused: plan.paused,
    householdPause: round.householdPause,
    pausedUserIds: round.pausedUserIds,
    memberIds: plan.members.map((m) => m.userId),
    blocks: plan.due.map((block) => {
      const tasks = block.tasks.map((task) => ({
        name: task.name,
        description: task.description,
        done: false,
        subtasks: task.subtasks.map((s) => ({ name: s.name, description: s.description, done: false })),
      }));
      return {
        id: block.id,
        name: block.name,
        userId: plan.distribution?.assignments.get(block.id) ?? null,
        tasks,
        ...countLeaves(tasks),
      };
    }),
  };
}

/**
 * The plan: the running round as it stands and the next `count` rounds as
 * expected. Null while the plan has not been started.
 */
export async function loadPlan(
  db: Executor,
  householdId: string,
  count: number,
  now = new Date(),
): Promise<PlanRoundView[] | null> {
  const household = await getHousehold(db, householdId);
  if (!household.planStartedAt) return null;
  const latest = await latestRound(db, householdId);
  const running = latest && latest.startsAt <= now && now < latest.endsAt ? [latest] : [];
  const [current, upcoming] = await Promise.all([
    storedPlanRounds(db, running, "running"),
    projectUpcomingRounds(db, household, count),
  ]);
  return [...current, ...upcoming.map(upcomingPlanRound)];
}

/**
 * Upcoming rounds `from` to `from + count` (0 = the next one), for loading
 * the plan further into the future. The projection always starts from now,
 * so pausing a round changes all rounds after it.
 */
export async function loadUpcomingPlanRounds(
  db: Executor,
  householdId: string,
  from: number,
  count: number,
): Promise<PlanRoundsPage> {
  const household = await getHousehold(db, householdId);
  const until = Math.min(MAX_UPCOMING_ROUNDS, from + count);
  if (!household.planStartedAt || from >= until) return { rounds: [], more: false };
  const upcoming = await projectUpcomingRounds(db, household, until);
  return { rounds: upcoming.slice(from).map(upcomingPlanRound), more: until < MAX_UPCOMING_ROUNDS };
}

/** Whether any round has ended by `now`, i.e. the plan has a past to show. */
export async function hasPastPlanRounds(db: Executor, householdId: string, now = new Date()): Promise<boolean> {
  const rows = await db
    .select({ id: rounds.id })
    .from(rounds)
    .where(and(eq(rounds.householdId, householdId), lte(rounds.endsAt, now)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Up to `count` rounds that ended by `now` and started before `before`,
 * newest first, for loading the plan into the past.
 */
export async function loadPastPlanRounds(
  db: Executor,
  householdId: string,
  before: Date,
  count: number,
  now = new Date(),
): Promise<PlanRoundsPage> {
  const rows = await db
    .select()
    .from(rounds)
    .where(and(eq(rounds.householdId, householdId), lt(rounds.startsAt, before), lte(rounds.endsAt, now)))
    .orderBy(desc(rounds.startsAt))
    .limit(count + 1);
  return { rounds: await storedPlanRounds(db, rows.slice(0, count), "past"), more: rows.length > count };
}
