import type { ConfigBlock, ConfigTask } from "./config";

/**
 * A task is due if it has never been completed, or if at least `interval`
 * active (non-paused) rounds have passed since the round it was last completed
 * in (SPEC §7). Undone tasks therefore stay due until they are completed.
 * A task with subtasks counts as completed only when all of them are done.
 */
export function isTaskDue(
  intervalRounds: number,
  lastCompletedActiveSeq: number | undefined,
  currentActiveSeq: number,
): boolean {
  if (lastCompletedActiveSeq === undefined) return true;
  return currentActiveSeq - lastCompletedActiveSeq >= Math.max(1, intervalRounds);
}

export interface DueSubtask {
  id: string;
  name: string;
  description: string | null;
}

export interface DueTask {
  id: string;
  name: string;
  description: string | null;
  /** Interval of the task; its subtasks follow it. */
  intervalRounds: number;
  /** Due subtasks; empty for leaves. */
  subtasks: DueSubtask[];
}

export interface DueBlock {
  id: string;
  name: string;
  tasks: DueTask[];
}

/**
 * Reduces the configuration to the parts that are due in the round with
 * `currentActiveSeq`. A task and its subtasks are one unit: a due task comes
 * with all of its subtasks (SPEC §7). Blocks are due if at least one task is
 * due; blocks without due tasks are dropped.
 *
 * @param lastCompleted task id → active seq of the round it was last completed
 *   in; for a task with subtasks, the round in which all of them were done
 */
export function computeDueBlocks(
  blocks: ConfigBlock[],
  lastCompleted: ReadonlyMap<string, number>,
  currentActiveSeq: number,
): DueBlock[] {
  const result: DueBlock[] = [];
  for (const block of blocks) {
    const tasks: DueTask[] = [];
    for (const task of block.tasks) {
      const due = dueTask(task, lastCompleted, currentActiveSeq);
      if (due) tasks.push(due);
    }
    if (tasks.length > 0) result.push({ id: block.id, name: block.name, tasks });
  }
  return result;
}

function dueTask(
  task: ConfigTask,
  lastCompleted: ReadonlyMap<string, number>,
  currentActiveSeq: number,
): DueTask | null {
  if (!isTaskDue(task.intervalRounds, lastCompleted.get(task.id), currentActiveSeq)) return null;
  return {
    id: task.id,
    name: task.name,
    description: task.description,
    intervalRounds: task.intervalRounds,
    subtasks: task.subtasks.map((s) => ({ id: s.id, name: s.name, description: s.description })),
  };
}
