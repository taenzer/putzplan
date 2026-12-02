/**
 * Fairness hint (SPEC §11): if the responsible person did a task the last X
 * times it was due, in a row, suggest handing it over to the active member who
 * has gone longest without doing it.
 */

export interface TaskOccurrence {
  /** Active seq of the closed round the task was due in. */
  activeSeq: number;
  /** Who "did" the task in that round, or null if it expired. */
  doer: string | null;
}

export interface FairnessHintInput {
  responsible: string;
  threshold: number;
  /** Closed rounds the task was due in, most recent first. */
  history: readonly TaskOccurrence[];
  /** Possible recipients in join order (active, not paused, not the responsible person). */
  candidates: readonly string[];
}

export interface FairnessHint {
  /** How many due occurrences in a row the responsible person did the task. */
  streak: number;
  suggested: string;
  /** Active seq of the last time the suggested person did it, or null for never. */
  suggestedLastDoneSeq: number | null;
}

export function computeFairnessHint(input: FairnessHintInput): FairnessHint | null {
  const threshold = Math.max(1, input.threshold);
  let streak = 0;
  for (const occurrence of input.history) {
    if (occurrence.doer !== input.responsible) break;
    streak++;
  }
  if (streak < threshold) return null;

  const candidates = input.candidates.filter((c) => c !== input.responsible);
  if (candidates.length === 0) return null;

  const lastDone = new Map<string, number>();
  for (const occurrence of input.history) {
    if (occurrence.doer && !lastDone.has(occurrence.doer)) {
      lastDone.set(occurrence.doer, occurrence.activeSeq);
    }
  }
  let best = candidates[0];
  for (const c of candidates.slice(1)) {
    const a = lastDone.get(c) ?? -Infinity;
    const b = lastDone.get(best) ?? -Infinity;
    if (a < b) best = c;
  }
  return { streak, suggested: best, suggestedLastDoneSeq: lastDone.get(best) ?? null };
}

/**
 * Who "did" a completed container: the member who checked off most of its
 * subtasks. On a tie the responsible person wins if they are among the tied
 * members, otherwise the tied member listed first (completion order).
 *
 * @param completedBy who checked off each subtask, in completion order
 */
export function containerDoer(completedBy: readonly string[], responsible: string | null): string | null {
  if (completedBy.length === 0) return null;
  const counts = new Map<string, number>();
  for (const m of completedBy) counts.set(m, (counts.get(m) ?? 0) + 1);
  const max = Math.max(...counts.values());
  const tied = [...counts.entries()].filter(([, c]) => c === max).map(([m]) => m);
  if (tied.length === 1) return tied[0];
  if (responsible && tied.includes(responsible)) return responsible;
  return tied[0];
}
