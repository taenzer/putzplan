import { Badge, Card } from "@/components/ui";
import { de } from "@/i18n/de";
import type { loadConfigForEditor } from "@/server/services/config";

type OverviewBlock = Awaited<ReturnType<typeof loadConfigForEditor>>[number];
type OverviewTask = OverviewBlock["tasks"][number]["subtasks"][number];

function TaskLine({ task, pending, container }: { task: OverviewTask; pending: boolean; container?: boolean }) {
  return (
    <>
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1">{task.name}</span>
        {pending && <Badge tone="warn">{de.config.pending}</Badge>}
        {!container && (
          <span className="shrink-0 text-xs text-muted">{de.config.intervalOption(task.intervalRounds)}</span>
        )}
      </div>
      {task.description && (
        <p className="whitespace-pre-line break-words text-xs leading-snug text-muted">{task.description}</p>
      )}
    </>
  );
}

/** Read-only view of the configuration for members who are not admin. */
export function BlockOverview({ config, snapshotAt }: { config: OverviewBlock[]; snapshotAt: Date | null }) {
  const pending = (updatedAt: Date) => !!snapshotAt && updatedAt > snapshotAt;

  if (config.length === 0) return <p className="text-sm text-muted">{de.config.emptyReadOnly}</p>;

  return (
    <div className="space-y-4">
      {config.map((block) => (
        <Card key={block.id}>
          <div className="flex items-center gap-2">
            <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{block.name}</h2>
            {pending(block.updatedAt) && <Badge tone="warn">{de.config.pending}</Badge>}
          </div>
          {block.tasks.length === 0 ? (
            <p className="mt-1 text-sm text-muted">{de.config.noTasks}</p>
          ) : (
            <ul className="mt-1 divide-y divide-border text-sm">
              {block.tasks.map((task) => (
                <li key={task.id} className="py-2">
                  <TaskLine task={task} pending={pending(task.updatedAt)} container={task.subtasks.length > 0} />
                  {task.subtasks.length > 0 && (
                    <ul className="ml-3 mt-1.5 space-y-1.5 border-l-2 border-border pl-3">
                      {task.subtasks.map((sub) => (
                        <li key={sub.id}>
                          <TaskLine task={sub} pending={pending(sub.updatedAt)} />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
    </div>
  );
}
