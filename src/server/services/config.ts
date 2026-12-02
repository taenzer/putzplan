import { and, asc, eq, inArray, isNull, max } from "drizzle-orm";
import type { Db, Executor } from "../db";
import { blocks, tasks } from "../db/schema";
import { AppError, requireText } from "../errors";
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

/** Swaps a block with its neighbour in the given direction. */
export async function moveBlock(db: Db, input: { userId: string; blockId: string; direction: "up" | "down" }) {
  const block = await blockOf(db, input.blockId);
  await requireAdmin(db, block.householdId, input.userId);
  const siblings = await db
    .select()
    .from(blocks)
    .where(and(eq(blocks.householdId, block.householdId), isNull(blocks.archivedAt)))
    .orderBy(asc(blocks.position), asc(blocks.createdAt));
  await swapPositions(db, siblings, block.id, input.direction, async (id, position) => {
    await db.update(blocks).set({ position, updatedAt: new Date() }).where(eq(blocks.id, id));
  });
}

export async function createTask(
  db: Db,
  input: { userId: string; blockId: string; parentTaskId?: string | null; name: string; intervalRounds?: number },
) {
  const name = requireText(input.name, 80);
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
      intervalRounds,
      position: (siblings[0].value ?? -1) + 1,
    })
    .returning();
  return task.id;
}

export async function updateTask(
  db: Db,
  input: { userId: string; taskId: string; name: string; intervalRounds: number },
) {
  const name = requireText(input.name, 80);
  const intervalRounds = requireInterval(input.intervalRounds);
  const { task, block } = await taskOf(db, input.taskId);
  await requireAdmin(db, block.householdId, input.userId);
  await db.update(tasks).set({ name, intervalRounds, updatedAt: new Date() }).where(eq(tasks.id, task.id));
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

export async function moveTask(db: Db, input: { userId: string; taskId: string; direction: "up" | "down" }) {
  const { task, block } = await taskOf(db, input.taskId);
  await requireAdmin(db, block.householdId, input.userId);
  const siblings = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.blockId, block.id),
        task.parentTaskId ? eq(tasks.parentTaskId, task.parentTaskId) : isNull(tasks.parentTaskId),
        isNull(tasks.archivedAt),
      ),
    )
    .orderBy(asc(tasks.position), asc(tasks.createdAt));
  await swapPositions(db, siblings, task.id, input.direction, async (id, position) => {
    await db.update(tasks).set({ position, updatedAt: new Date() }).where(eq(tasks.id, id));
  });
}

async function swapPositions(
  _db: Executor,
  ordered: { id: string }[],
  id: string,
  direction: "up" | "down",
  setPosition: (id: string, position: number) => Promise<void>,
) {
  const index = ordered.findIndex((o) => o.id === id);
  const other = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || other < 0 || other >= ordered.length) return;
  const reordered = [...ordered];
  [reordered[index], reordered[other]] = [reordered[other], reordered[index]];
  // Normalise positions so gaps or duplicates from earlier edits disappear.
  for (let i = 0; i < reordered.length; i++) await setPosition(reordered[i].id, i);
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
