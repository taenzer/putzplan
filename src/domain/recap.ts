/**
 * Recap of a closed round (SPEC §13).
 */

export interface RecapMemberInput {
  userId: string;
  paused: boolean;
}

export interface RecapLeafInput {
  id: string;
  /** Display path, e.g. ["Bad", "Dusche", "Abfluss"]. */
  path: string[];
  /** Responsible person at the end of the round; null = orphaned. */
  responsibleId: string | null;
  /** Who checked it off; null = expired. */
  completedBy: string | null;
}

export interface RecapMemberStats {
  userId: string;
  paused: boolean;
  responsibleTotal: number;
  responsibleDone: number;
  doneForOthers: number;
}

export interface RecapTakeover {
  leafId: string;
  path: string[];
  doneBy: string;
  /** null = the item was orphaned */
  for: string | null;
}

export interface RecapNotDone {
  leafId: string;
  path: string[];
  responsibleId: string | null;
}

export interface Recap {
  members: RecapMemberStats[];
  notDone: RecapNotDone[];
  takeovers: RecapTakeover[];
}

export function computeRecap(members: readonly RecapMemberInput[], leaves: readonly RecapLeafInput[]): Recap {
  const stats = new Map<string, RecapMemberStats>();
  for (const m of members) {
    stats.set(m.userId, {
      userId: m.userId,
      paused: m.paused,
      responsibleTotal: 0,
      responsibleDone: 0,
      doneForOthers: 0,
    });
  }
  const notDone: RecapNotDone[] = [];
  const takeovers: RecapTakeover[] = [];

  for (const leaf of leaves) {
    const responsible = leaf.responsibleId ? stats.get(leaf.responsibleId) : undefined;
    if (responsible) {
      responsible.responsibleTotal++;
      if (leaf.completedBy) responsible.responsibleDone++;
    }
    if (!leaf.completedBy) {
      notDone.push({ leafId: leaf.id, path: leaf.path, responsibleId: leaf.responsibleId });
      continue;
    }
    if (leaf.completedBy !== leaf.responsibleId) {
      takeovers.push({ leafId: leaf.id, path: leaf.path, doneBy: leaf.completedBy, for: leaf.responsibleId });
      const helper = stats.get(leaf.completedBy);
      if (helper) helper.doneForOthers++;
    }
  }

  return { members: [...stats.values()], notDone, takeovers };
}

/** Completion rate in percent, or null if the member was responsible for nothing. */
export function completionRate(stats: RecapMemberStats): number | null {
  if (stats.responsibleTotal === 0) return null;
  return Math.round((stats.responsibleDone / stats.responsibleTotal) * 100);
}
