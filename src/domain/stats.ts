/**
 * Statistics over closed rounds (SPEC §13a): per member what they were
 * responsible for, what they did, and a ranking by their own completion rate.
 * Counts are leaves (what gets checked off), as in the recap.
 */

export interface StatsLeafInput {
  /** Responsible person at the end of the round; null = orphaned. */
  responsibleId: string | null;
  /** Who checked it off; null = expired. */
  completedBy: string | null;
}

export interface StatsInput {
  /** Current members, in display order. */
  memberIds: readonly string[];
  /** Per closed round: who took part (not paused) and its leaves. */
  rounds: readonly {
    activeMemberIds: readonly string[];
    leaves: readonly StatsLeafInput[];
  }[];
  /** Complaints: who filed them and whose check-off they were about. */
  complaints: readonly { actorId: string | null; completedBy: string | null }[];
  handovers: readonly {
    fromUserId: string;
    toUserId: string;
    rejected: boolean;
  }[];
  commentAuthorIds: readonly string[];
}

export interface MemberStats {
  userId: string;
  /** Rounds taken part in (not paused). */
  rounds: number;
  /** Leaves they were responsible for at the end of a round. */
  assigned: number;
  /** Of those, checked off by themselves. */
  done: number;
  /** Of those, checked off by someone else. */
  doneByOthers: number;
  /** Of those, left undone. */
  expired: number;
  /** Leaves of others (or orphaned ones) they checked off. */
  helped: number;
  /** Their check-offs that got a complaint. */
  complainedAbout: number;
  /** Complaints they filed. */
  complaintsFiled: number;
  handedOver: number;
  received: number;
  rejected: number;
  comments: number;
  /** done / assigned in percent (rounded), null without anything assigned. */
  rate: number | null;
  /** 1-based place in the ranking (ties share a place); null = not ranked. */
  rank: number | null;
}

export function computeStats(input: StatsInput): MemberStats[] {
  const members = new Map<string, MemberStats>(
    input.memberIds.map((userId) => [
      userId,
      {
        userId,
        rounds: 0,
        assigned: 0,
        done: 0,
        doneByOthers: 0,
        expired: 0,
        helped: 0,
        complainedAbout: 0,
        complaintsFiled: 0,
        handedOver: 0,
        received: 0,
        rejected: 0,
        comments: 0,
        rate: null,
        rank: null,
      },
    ]),
  );
  const of = (userId: string | null) => (userId ? members.get(userId) : undefined);

  for (const round of input.rounds) {
    for (const userId of round.activeMemberIds) {
      const m = of(userId);
      if (m) m.rounds++;
    }
    for (const leaf of round.leaves) {
      const responsible = of(leaf.responsibleId);
      if (responsible) {
        responsible.assigned++;
        if (!leaf.completedBy) responsible.expired++;
        else if (leaf.completedBy === leaf.responsibleId) responsible.done++;
        else responsible.doneByOthers++;
      }
      if (leaf.completedBy && leaf.completedBy !== leaf.responsibleId) {
        const helper = of(leaf.completedBy);
        if (helper) helper.helped++;
      }
    }
  }
  for (const c of input.complaints) {
    const filer = of(c.actorId);
    if (filer) filer.complaintsFiled++;
    const about = of(c.completedBy);
    if (about) about.complainedAbout++;
  }
  for (const h of input.handovers) {
    const from = of(h.fromUserId);
    if (from) from.handedOver++;
    const to = of(h.toUserId);
    if (to) {
      to.received++;
      if (h.rejected) to.rejected++;
    }
  }
  for (const authorId of input.commentAuthorIds) {
    const m = of(authorId);
    if (m) m.comments++;
  }

  const stats = [...members.values()];
  for (const m of stats) m.rate = m.assigned > 0 ? Math.round((m.done / m.assigned) * 100) : null;

  // Ranking: by own completion rate, then by how much they did (own and for others).
  const ranked = stats.filter((m) => m.assigned > 0).sort(compareForRank);
  ranked.forEach((m, i) => {
    const previous = ranked[i - 1];
    m.rank = previous && compareForRank(previous, m) === 0 ? previous.rank : i + 1;
  });
  return stats;
}

function compareForRank(a: MemberStats, b: MemberStats): number {
  return b.done / b.assigned - a.done / a.assigned || b.done + b.helped - (a.done + a.helped);
}
