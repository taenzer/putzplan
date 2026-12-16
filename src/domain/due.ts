import { type ConfigBlock, type ConfigTask, isContainer } from "./config";

/**
 * A leaf is due if it has never been completed, or if at least `interval`
 * active (non-paused) rounds have passed since the round it was last completed
 * in (SPEC §7). Undone leaves therefore stay due until they are completed.
 */
export function isLeafDue(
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
 * `currentActiveSeq`. Subtasks follow their task's interval, but each one
 * counts from its own last completion (SPEC §7). Containers are due if at
 * least one subtask is due, blocks if at least one task is due. Blocks
 * without due tasks are dropped.
 *
 * @param lastCompleted task id → active seq of the round it was last completed in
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
  if (!isContainer(task)) {
    return isLeafDue(task.intervalRounds, lastCompleted.get(task.id), currentActiveSeq)
      ? { id: task.id, name: task.name, description: task.description, intervalRounds: task.intervalRounds, subtasks: [] }
      : null;
  }
  const subtasks = task.subtasks
    .filter((s) => isLeafDue(task.intervalRounds, lastCompleted.get(s.id), currentActiveSeq))
    .map((s) => ({ id: s.id, name: s.name, description: s.description }));
  return subtasks.length > 0
    ? { id: task.id, name: task.name, description: task.description, intervalRounds: task.intervalRounds, subtasks }
    : null;
}
