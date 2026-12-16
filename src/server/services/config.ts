import { and, asc, eq, inArray, isNull, max } from "drizzle-orm";
import { TASK_DESCRIPTION_MAX } from "@/domain/config";
import type { Db, Executor } from "../db";
import { blocks, tasks } from "../db/schema";
import { AppError, optionalText, requireText } from "../errors";
import { requireAdmin } from "./access";

/**
 * Editing the configuration draft (SPEC §5). Changes take effect when the next
 * round is created, because rounds work on frozen snapshots.
 */

const MAX_INTERVAL = 52;

function requireInterval(value: unknown): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > MAX_INTERVAL) throw new AppError("invalid_input");
  return n;
}

async function blockOf(db: Executor, blockId: string) {
  const [block] = await db.select().from(blocks).where(eq(blocks.id, blockId));
  if (!block || block.archivedAt) throw new AppError("not_found");
  return block;
}

async function taskOf(db: Executor, taskId: string) {
  const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId));
  if (!task || task.archivedAt) throw new AppError("not_found");
  const block = await blockOf(db, task.blockId);
  return { task, block };
}

export async function createBlock(db: Db, input: { userId: string; householdId: string; name: string }) {
  const name = requireText(input.name, 60);
  await requireAdmin(db, input.householdId, input.userId);
  const [{ value }] = await db
    .select({ value: max(blocks.position) })
    .from(blocks)
    .where(eq(blocks.householdId, input.householdId));
  const [block] = await db
    .insert(blocks)
    .values({ householdId: input.householdId, name, position: (value ?? -1) + 1 })
    .returning();
  return block.id;
}

export async function renameBlock(db: Db, input: { userId: string; blockId: string; name: string }) {
  const name = requireText(input.name, 60);
  const block = await blockOf(db, input.blockId);
  await requireAdmin(db, block.householdId, input.userId);
  await db.update(blocks).set({ name, updatedAt: new Date() }).where(eq(blocks.id, block.id));
}

export async function archiveBlock(db: Db, input: { userId: string; blockId: string }) {
  const block = await blockOf(db, input.blockId);
  await requireAdmin(db, block.householdId, input.userId);
  const now = new Date();
  await db.update(blocks).set({ archivedAt: now, updatedAt: now }).where(eq(blocks.id, block.id));
}

/** Moves a block to `toIndex` among the household's blocks (drag & drop). */
export async function moveBlock(db: Db, input: { userId: string; blockId: string; toIndex: number }) {
  const block = await blockOf(db, input.blockId);
  await requireAdmin(db, block.householdId, input.userId);
  await db.transaction(async (tx) => {
    const siblings = await tx
      .select({ id: blocks.id, position: blocks.position })
      .from(blocks)
      .where(and(eq(blocks.householdId, block.householdId), isNull(blocks.archivedAt)))
      .orderBy(asc(blocks.position), asc(blocks.createdAt));
    const now = new Date();
    for (const { id, position } of reorderedPositions(siblings, block.id, input.toIndex)) {
      await tx.update(blocks).set({ position, updatedAt: now }).where(eq(blocks.id, id));
    }
  });
}

export async function createTask(
  db: Db,
  input: {
    userId: string;
    blockId: string;
    parentTaskId?: string | null;
    name: string;
    description?: string | null;
    intervalRounds?: number;
  },
) {
  const name = requireText(input.name, 80);
  const description = optionalText(input.description, TASK_DESCRIPTION_MAX);
  const intervalRounds = requireInterval(input.intervalRounds ?? 1);
  const block = await blockOf(db, input.blockId);
  await requireAdmin(db, block.householdId, input.userId);
  if (input.parentTaskId) {
    const { task: parent } = await taskOf(db, input.parentTaskId);
    // Exactly one level of subtasks.
    if (parent.blockId !== block.id || parent.parentTaskId !== null) throw new AppError("invalid_input");
  }
  const siblings = await db
    .select({ value: max(tasks.position) })
    .from(tasks)
    .where(
      and(
        eq(tasks.blockId, block.id),
        input.parentTaskId ? eq(tasks.parentTaskId, input.parentTaskId) : isNull(tasks.parentTaskId),
      ),
    );
  const [task] = await db
    .insert(tasks)
    .values({
      blockId: block.id,
      parentTaskId: input.parentTaskId ?? null,
      name,
      description,
      // Subtasks follow their task's interval (SPEC §5.1).
      intervalRounds: input.parentTaskId ? 1 : intervalRounds,
      position: (siblings[0].value ?? -1) + 1,
    })
    .returning();
  return task.id;
}

/**
 * Updates a task; `description` undefined keeps it, empty or null removes it.
 * Subtasks have no interval of their own: theirs stays 1.
 */
export async function updateTask(
  db: Db,
  input: { userId: string; taskId: string; name: string; description?: string | null; intervalRounds: number },
) {
  const name = requireText(input.name, 80);
  const description =
    input.description === undefined ? undefined : optionalText(input.description, TASK_DESCRIPTION_MAX);
  const intervalRounds = requireInterval(input.intervalRounds);
  const { task, block } = await taskOf(db, input.taskId);
  await requireAdmin(db, block.householdId, input.userId);
  await db
    .update(tasks)
    .set({ name, description, intervalRounds: task.parentTaskId ? 1 : intervalRounds, updatedAt: new Date() })
    .where(eq(tasks.id, task.id));
}

export async function archiveTask(db: Db, input: { userId: string; taskId: string }) {
  const { task, block } = await taskOf(db, input.taskId);
  await requireAdmin(db, block.householdId, input.userId);
  const now = new Date();
  await db.update(tasks).set({ archivedAt: now, updatedAt: now }).where(eq(tasks.id, task.id));
  // Subtasks go with their task.
  await db
    .update(tasks)
    .set({ archivedAt: now, updatedAt: now })
    .where(and(eq(tasks.parentTaskId, task.id), isNull(tasks.archivedAt)));
}

/** Moves a task (or subtask) to `toIndex` among its siblings (drag & drop). */
export async function moveTask(db: Db, input: { userId: string; taskId: string; toIndex: number }) {
  const { task, block } = await taskOf(db, input.taskId);
  await requireAdmin(db, block.householdId, input.userId);
  await db.transaction(async (tx) => {
    const siblings = await tx
      .select({ id: tasks.id, position: tasks.position })
      .from(tasks)
      .where(
        and(
          eq(tasks.blockId, block.id),
          task.parentTaskId ? eq(tasks.parentTaskId, task.parentTaskId) : isNull(tasks.parentTaskId),
          isNull(tasks.archivedAt),
        ),
      )
      .orderBy(asc(tasks.position), asc(tasks.createdAt));
    const now = new Date();
    for (const { id, position } of reorderedPositions(siblings, task.id, input.toIndex)) {
      await tx.update(tasks).set({ position, updatedAt: now }).where(eq(tasks.id, id));
    }
  });
}

/**
 * New positions after moving `id` to `toIndex` (clamped). Positions are
 * normalised to 0..n-1, so gaps or duplicates from earlier edits disappear;
 * only rows whose position actually changes are returned, so only those are
 * marked as pending for the next round.
 */
export function reorderedPositions(
  ordered: { id: string; position: number }[],
  id: string,
  toIndex: number,
): { id: string; position: number }[] {
  const from = ordered.findIndex((o) => o.id === id);
  if (from < 0 || !Number.isInteger(toIndex)) throw new AppError("invalid_input");
  const to = Math.max(0, Math.min(ordered.length - 1, toIndex));
  const reordered = [...ordered];
  const [moved] = reordered.splice(from, 1);
  reordered.splice(to, 0, moved);
  return reordered.flatMap((row, position) => (row.position === position ? [] : [{ id: row.id, position }]));
}

/** Full draft tree for the admin editor, including timestamps for "pending" badges. */
export async function loadConfigForEditor(db: Executor, householdId: string) {
  const blockRows = await db
    .select()
    .from(blocks)
    .where(and(eq(blocks.householdId, householdId), isNull(blocks.archivedAt)))
    .orderBy(asc(blocks.position), asc(blocks.createdAt));
  const relevant = blockRows.length
    ? await db
        .select()
        .from(tasks)
        .where(
          and(
            inArray(
              tasks.blockId,
              blockRows.map((b) => b.id),
            ),
            isNull(tasks.archivedAt),
          ),
        )
        .orderBy(asc(tasks.position), asc(tasks.createdAt))
    : [];
  return blockRows.map((block) => ({
    ...block,
    tasks: relevant
      .filter((t) => t.blockId === block.id && t.parentTaskId === null)
      .map((t) => ({ ...t, subtasks: relevant.filter((s) => s.parentTaskId === t.id) })),
  }));
}
