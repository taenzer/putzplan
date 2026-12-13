/**
 * Configuration tree as edited by the admin (the "draft", SPEC §5).
 * Archived entries are expected to be filtered out before reaching the domain.
 */

/** Maximum length of the optional task description. */
export const TASK_DESCRIPTION_MAX = 255;

export interface ConfigSubtask {
  id: string;
  name: string;
  description: string | null;
  intervalRounds: number;
}

export interface ConfigTask {
  id: string;
  name: string;
  description: string | null;
  /** Interval of the task itself; only relevant if it has no subtasks (leaf). */
  intervalRounds: number;
  subtasks: ConfigSubtask[];
}

export interface ConfigBlock {
  id: string;
  name: string;
  tasks: ConfigTask[];
}

export function isContainer(task: ConfigTask): boolean {
  return task.subtasks.length > 0;
}
