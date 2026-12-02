import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { DotsIcon } from "@/components/icons";
import { Badge, ButtonLink, Card, Field, inputClass, Notice, PageTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatDayLong } from "@/lib/format";
import { getDb } from "@/server/db";
import { loadConfigForEditor } from "@/server/services/config";
import { getHousehold } from "@/server/services/households";
import { latestRound, nextRoundStart } from "@/server/services/rounds";
import { requireHouseholdMember } from "@/server/session";
import {
  archiveBlockAction,
  archiveTaskAction,
  createBlockAction,
  createTaskAction,
  moveBlockAction,
  moveTaskAction,
  renameBlockAction,
  updateTaskAction,
} from "../actions";

export const metadata: Metadata = { title: de.config.title };

const INTERVALS = [1, 2, 3, 4, 5, 6, 8, 12];

type EditorBlock = Awaited<ReturnType<typeof loadConfigForEditor>>[number];
type EditorTask = EditorBlock["tasks"][number]["subtasks"][number];

function IntervalSelect({ value }: { value: number }) {
  const options = INTERVALS.includes(value) ? INTERVALS : [...INTERVALS, value].sort((a, b) => a - b);
  return (
    <select name="intervalRounds" defaultValue={value} className={inputClass} aria-label={de.config.interval}>
      {options.map((n) => (
        <option key={n} value={n}>
          {de.config.intervalOption(n)}
        </option>
      ))}
    </select>
  );
}

function MoveForms({
  householdId,
  action,
  idName,
  id,
  first,
  last,
}: {
  householdId: string;
  action: (form: FormData) => Promise<void>;
  idName: string;
  id: string;
  first: boolean;
  last: boolean;
}) {
  return (
    <>
      {!first && (
        <form action={action}>
          <input type="hidden" name="householdId" value={householdId} />
          <input type="hidden" name={idName} value={id} />
          <input type="hidden" name="direction" value="up" />
          <SubmitButton variant="secondary" small>
            ↑ {de.common.moveUp}
          </SubmitButton>
        </form>
      )}
      {!last && (
        <form action={action}>
          <input type="hidden" name="householdId" value={householdId} />
          <input type="hidden" name={idName} value={id} />
          <input type="hidden" name="direction" value="down" />
          <SubmitButton variant="secondary" small>
            ↓ {de.common.moveDown}
          </SubmitButton>
        </form>
      )}
    </>
  );
}

function TaskEditor({
  task,
  householdId,
  pending,
  first,
  last,
  subtasks,
}: {
  task: EditorTask;
  householdId: string;
  pending: (updatedAt: Date) => boolean;
  first: boolean;
  last: boolean;
  /** Present for top-level tasks only. */
  subtasks?: EditorTask[];
}) {
  const container = !!subtasks && subtasks.length > 0;
  return (
    <li className="py-3">
      <div className="flex items-end gap-2">
        <ActionForm action={updateTaskAction} className="min-w-0 flex-1 space-y-2">
          <input type="hidden" name="householdId" value={householdId} />
          <input type="hidden" name="taskId" value={task.id} />
          <div className="flex items-center gap-2">
            <input
              name="name"
              defaultValue={task.name}
              required
              maxLength={80}
              className={inputClass}
              aria-label={de.config.taskName}
            />
            {pending(task.updatedAt) && <Badge tone="warn">{de.config.pending}</Badge>}
          </div>
          <div className="flex items-center gap-2">
            {container ? (
              <>
                <input type="hidden" name="intervalRounds" value={task.intervalRounds} />
                <p className="flex-1 text-xs text-muted">{de.config.containerInfo}</p>
              </>
            ) : (
              <div className="flex-1">
                <IntervalSelect value={task.intervalRounds} />
              </div>
            )}
            <SubmitButton variant="secondary" small>
              {de.common.save}
            </SubmitButton>
          </div>
        </ActionForm>
        <details className="relative mb-1">
          <summary className="rounded-lg p-1.5 text-muted hover:bg-surface-muted" aria-label={de.config.more}>
            <DotsIcon width={18} height={18} />
          </summary>
          <div className="absolute right-0 z-10 mt-1 flex w-44 flex-col gap-1 rounded-xl border border-border bg-surface p-2 shadow-lg">
            <MoveForms
              householdId={householdId}
              action={moveTaskAction}
              idName="taskId"
              id={task.id}
              first={first}
              last={last}
            />
            <form action={archiveTaskAction}>
              <input type="hidden" name="householdId" value={householdId} />
              <input type="hidden" name="taskId" value={task.id} />
              <SubmitButton variant="danger" small className="w-full">
                {de.config.archiveTask}
              </SubmitButton>
            </form>
          </div>
        </details>
      </div>

      {subtasks && (
        <div className="ml-3 mt-2 border-l-2 border-border pl-3">
          {subtasks.length > 0 && (
            <ul className="divide-y divide-border">
              {subtasks.map((sub, i) => (
                <TaskEditor
                  key={sub.id}
                  task={sub}
                  householdId={householdId}
                  pending={pending}
                  first={i === 0}
                  last={i === subtasks.length - 1}
                />
              ))}
            </ul>
          )}
          <details className="py-1">
            <summary className="text-sm font-medium text-accent">+ {de.config.newSubtask}</summary>
            <NewTaskForm householdId={householdId} blockId={task.blockId} parentTaskId={task.id} />
          </details>
        </div>
      )}
    </li>
  );
}

function NewTaskForm({
  householdId,
  blockId,
  parentTaskId,
}: {
  householdId: string;
  blockId: string;
  parentTaskId?: string;
}) {
  return (
    <ActionForm action={createTaskAction} resetOnSuccess className="mt-2 space-y-2">
      <input type="hidden" name="householdId" value={householdId} />
      <input type="hidden" name="blockId" value={blockId} />
      <input type="hidden" name="parentTaskId" value={parentTaskId ?? ""} />
      <input
        name="name"
        required
        maxLength={80}
        placeholder={de.config.taskPlaceholder}
        className={inputClass}
        aria-label={de.config.taskName}
      />
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <IntervalSelect value={1} />
        </div>
        <SubmitButton small>{de.common.add}</SubmitButton>
      </div>
    </ActionForm>
  );
}

function BlockEditor({
  block,
  householdId,
  pending,
  first,
  last,
}: {
  block: EditorBlock;
  householdId: string;
  pending: (updatedAt: Date) => boolean;
  first: boolean;
  last: boolean;
}) {
  return (
    <Card>
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{block.name}</h2>
        {pending(block.updatedAt) && <Badge tone="warn">{de.config.pending}</Badge>}
        <details className="relative">
          <summary className="rounded-lg p-1.5 text-muted hover:bg-surface-muted" aria-label={de.config.more}>
            <DotsIcon width={18} height={18} />
          </summary>
          <div className="absolute right-0 z-10 mt-1 flex w-64 flex-col gap-2 rounded-xl border border-border bg-surface p-3 shadow-lg">
            <ActionForm action={renameBlockAction} className="space-y-2">
              <input type="hidden" name="householdId" value={householdId} />
              <input type="hidden" name="blockId" value={block.id} />
              <input
                name="name"
                defaultValue={block.name}
                required
                maxLength={60}
                className={inputClass}
                aria-label={de.config.blockName}
              />
              <SubmitButton variant="secondary" small className="w-full">
                {de.config.rename}
              </SubmitButton>
            </ActionForm>
            <MoveForms
              householdId={householdId}
              action={moveBlockAction}
              idName="blockId"
              id={block.id}
              first={first}
              last={last}
            />
            <form action={archiveBlockAction}>
              <input type="hidden" name="householdId" value={householdId} />
              <input type="hidden" name="blockId" value={block.id} />
              <SubmitButton variant="danger" small className="w-full" confirm={de.config.archiveBlockConfirm}>
                {de.config.archiveBlock}
              </SubmitButton>
            </form>
          </div>
        </details>
      </div>

      {block.tasks.length > 0 && (
        <ul className="mt-1 divide-y divide-border">
          {block.tasks.map((task, i) => (
            <TaskEditor
              key={task.id}
              task={task}
              subtasks={task.subtasks}
              householdId={householdId}
              pending={pending}
              first={i === 0}
              last={i === block.tasks.length - 1}
            />
          ))}
        </ul>
      )}
      <details className="mt-2 border-t border-border pt-2" open={block.tasks.length === 0}>
        <summary className="text-sm font-medium text-accent">+ {de.config.newTask}</summary>
        <NewTaskForm householdId={householdId} blockId={block.id} />
      </details>
    </Card>
  );
}

/** Configuration editor (SPEC §5). Edits a draft that takes effect next round. */
export default async function ConfigPage({ params }: { params: Promise<{ householdId: string }> }) {
  const { householdId } = await params;
  const { membership } = await requireHouseholdMember(householdId);
  if (membership.role !== "admin") redirect(`/h/${householdId}`);
  const db = getDb();
  const [household, config, latest] = await Promise.all([
    getHousehold(db, householdId),
    loadConfigForEditor(db, householdId),
    latestRound(db, householdId),
  ]);
  const next = nextRoundStart(household, latest);
  // Changed after the latest round snapshot → takes effect with the next round.
  const pending = (updatedAt: Date) => !!latest && updatedAt > latest.createdAt;

  return (
    <div className="space-y-4">
      <PageTitle
        sub={
          next && latest
            ? de.config.pendingInfo(formatDayLong(next, household.timezone))
            : de.config.pendingInfoNotStarted
        }
      >
        {de.config.title}
      </PageTitle>

      {!household.planStartedAt && (
        <Notice tone="accent">
          {de.config.startPlanHint}{" "}
          <ButtonLink href={`/h/${householdId}/settings`} variant="ghost" small>
            {de.config.toSettings}
          </ButtonLink>
        </Notice>
      )}

      {config.length === 0 && <p className="text-sm text-muted">{de.config.empty}</p>}
      {config.map((block, i) => (
        <BlockEditor
          key={block.id}
          block={block}
          householdId={householdId}
          pending={pending}
          first={i === 0}
          last={i === config.length - 1}
        />
      ))}

      <Card>
        <ActionForm action={createBlockAction} resetOnSuccess>
          <input type="hidden" name="householdId" value={householdId} />
          <Field label={de.config.newBlock}>
            <input
              name="name"
              required
              maxLength={60}
              placeholder={de.config.blockPlaceholder}
              className={inputClass}
            />
          </Field>
          <SubmitButton>{de.common.add}</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
