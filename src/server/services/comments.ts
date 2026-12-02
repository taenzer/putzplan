import { eq } from "drizzle-orm";
import type { Db, Executor } from "../db";
import { comments, roundBlocks, rounds } from "../db/schema";
import { AppError, requireText } from "../errors";
import { requireMember } from "./access";
import { assertRoundActive } from "./items";

/** Comments per block and round (SPEC §12). */

async function roundOfBlock(db: Executor, roundBlockId: string) {
  const [row] = await db
    .select({ round: rounds })
    .from(roundBlocks)
    .innerJoin(rounds, eq(rounds.id, roundBlocks.roundId))
    .where(eq(roundBlocks.id, roundBlockId));
  if (!row) throw new AppError("not_found");
  return row.round;
}

async function ownComment(db: Executor, commentId: string, userId: string) {
  const [comment] = await db.select().from(comments).where(eq(comments.id, commentId));
  if (!comment || comment.deletedAt) throw new AppError("not_found");
  if (comment.authorId !== userId) throw new AppError("not_author");
  return comment;
}

export async function addComment(
  db: Db,
  input: { userId: string; roundBlockId: string; text: string; now?: Date },
): Promise<string> {
  const now = input.now ?? new Date();
  const text = requireText(input.text);
  const round = await roundOfBlock(db, input.roundBlockId);
  await requireMember(db, round.householdId, input.userId);
  assertRoundActive(round, now);
  const [comment] = await db
    .insert(comments)
    .values({ roundBlockId: input.roundBlockId, authorId: input.userId, text, createdAt: now })
    .returning();
  return comment.id;
}

export async function editComment(db: Db, input: { userId: string; commentId: string; text: string; now?: Date }) {
  const now = input.now ?? new Date();
  const text = requireText(input.text);
  const comment = await ownComment(db, input.commentId, input.userId);
  assertRoundActive(await roundOfBlock(db, comment.roundBlockId), now);
  await db.update(comments).set({ text, editedAt: now }).where(eq(comments.id, comment.id));
}

export async function deleteComment(db: Db, input: { userId: string; commentId: string; now?: Date }) {
  const now = input.now ?? new Date();
  const comment = await ownComment(db, input.commentId, input.userId);
  assertRoundActive(await roundOfBlock(db, comment.roundBlockId), now);
  await db.update(comments).set({ deletedAt: now }).where(eq(comments.id, comment.id));
}
