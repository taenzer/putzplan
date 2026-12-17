import "server-only";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { computeStats, type MemberStats } from "@/domain/stats";
import type { Avatar } from "@/lib/avatar";
import type { Executor } from "../db";
import { comments, events, handovers, roundBlocks, roundItems, roundMembers, rounds } from "../db/schema";
import { loadPeople } from "./household-view";

export interface StatsView {
  /** Closed rounds counted. */
  roundCount: number;
  /** First and last day of the period, null without rounds. */
  from: Date | null;
  to: Date | null;
  members: (MemberStats & { name: string; avatar: Avatar })[];
}

/**
 * Statistics of the household's current members over its closed rounds
 * (SPEC §13a), the latest `lastRounds` of them or all. Rounds that did not
 * take place (household paused) do not count; the running round neither.
 */
export async function loadStats(db: Executor, householdId: string, lastRounds: number | null): Promise<StatsView> {
  const people = (await loadPeople(db, householdId)).filter((p) => p.role !== null);
  const query = db
    .select()
    .from(rounds)
    .where(and(eq(rounds.householdId, householdId), eq(rounds.status, "closed")))
    .orderBy(desc(rounds.seq));
  const roundRows = lastRounds ? await query.limit(lastRounds) : await query;
  const roundIds = roundRows.map((r) => r.id);

  const [memberRows, leafRows, complaintRows, handoverRows, commentRows] = roundIds.length
    ? await Promise.all([
        db.select().from(roundMembers).where(inArray(roundMembers.roundId, roundIds)),
        db
          .select({
            roundId: roundItems.roundId,
            responsibleId: roundItems.responsibleId,
            completedBy: roundItems.completedBy,
            completedAt: roundItems.completedAt,
          })
          .from(roundItems)
          .where(and(inArray(roundItems.roundId, roundIds), eq(roundItems.isLeaf, true))),
        db
          .select({ actorId: events.actorId, payload: events.payload })
          .from(events)
          .where(and(inArray(events.roundId, roundIds), eq(events.type, "complained"))),
        db
          .select({
            fromUserId: handovers.fromUserId,
            toUserId: handovers.toUserId,
            rejectedAt: handovers.rejectedAt,
          })
          .from(handovers)
          .where(inArray(handovers.roundId, roundIds)),
        db
          .select({ authorId: comments.authorId })
          .from(comments)
          .innerJoin(roundBlocks, eq(roundBlocks.id, comments.roundBlockId))
          .where(and(inArray(roundBlocks.roundId, roundIds), isNull(comments.deletedAt))),
      ])
    : [[], [], [], [], []];

  const stats = computeStats({
    memberIds: people.map((p) => p.userId),
    rounds: roundRows.map((round) => ({
      activeMemberIds: memberRows.filter((m) => m.roundId === round.id && !m.paused).map((m) => m.userId),
      leaves: leafRows
        .filter((l) => l.roundId === round.id)
        .map((l) => ({
          responsibleId: l.responsibleId,
          completedBy: l.completedAt ? l.completedBy : null,
        })),
    })),
    complaints: complaintRows.map((c) => ({
      actorId: c.actorId,
      completedBy: typeof c.payload.completedBy === "string" ? c.payload.completedBy : null,
    })),
    handovers: handoverRows.map((h) => ({
      fromUserId: h.fromUserId,
      toUserId: h.toUserId,
      rejected: h.rejectedAt !== null,
    })),
    commentAuthorIds: commentRows.map((c) => c.authorId),
  });

  const byId = new Map(people.map((p) => [p.userId, p]));
  return {
    roundCount: roundRows.length,
    from: roundRows.at(-1)?.startsAt ?? null,
    to: roundRows[0]?.endsAt ?? null,
    members: stats.map((s) => ({
      ...s,
      name: byId.get(s.userId)!.name,
      avatar: byId.get(s.userId)!.avatar,
    })),
  };
}
