import type { loadConfigForEditor } from "@/server/services/config";

/** Plain, serialisable configuration for the client-side block editor. */

export type EditorTask = {
  id: string;
  name: string;
  /** Empty if the task has no description. */
  description: string;
  intervalRounds: number;
  /** Changed after the latest round snapshot, i.e. takes effect next round. */
  pending: boolean;
  /** Always empty for subtasks (exactly one level). */
  subtasks: EditorTask[];
};

export type EditorBlock = {
  id: string;
  name: string;
  pending: boolean;
  tasks: EditorTask[];
};

type Config = Awaited<ReturnType<typeof loadConfigForEditor>>;

export function toEditorBlocks(config: Config, snapshotAt: Date | null): EditorBlock[] {
  const pending = (updatedAt: Date) => !!snapshotAt && updatedAt > snapshotAt;
  const task = (t: Config[number]["tasks"][number]["subtasks"][number]): EditorTask => ({
    id: t.id,
    name: t.name,
    description: t.description ?? "",
    intervalRounds: t.intervalRounds,
    pending: pending(t.updatedAt),
    subtasks: [],
  });
  return config.map((block) => ({
    id: block.id,
    name: block.name,
    pending: pending(block.updatedAt),
    tasks: block.tasks.map((t) => ({ ...task(t), subtasks: t.subtasks.map(task) })),
  }));
}
