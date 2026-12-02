import { and, eq, isNull } from "drizzle-orm";
import type { Executor } from "../db";
import { memberships } from "../db/schema";
import { AppError } from "../errors";

export type Membership = typeof memberships.$inferSelect;

export async function findMembership(
  db: Executor,
  householdId: string,
  userId: string,
): Promise<Membership | undefined> {
  const [membership] = await db
    .select()
    .from(memberships)
    .where(
      and(
        eq(memberships.householdId, householdId),
        eq(memberships.userId, userId),
        isNull(memberships.leftAt),
      ),
    );
  return membership;
}

export async function requireMember(db: Executor, householdId: string, userId: string): Promise<Membership> {
  const membership = await findMembership(db, householdId, userId);
  if (!membership) throw new AppError("not_member");
  return membership;
}

export async function requireAdmin(db: Executor, householdId: string, userId: string): Promise<Membership> {
  const membership = await requireMember(db, householdId, userId);
  if (membership.role !== "admin") throw new AppError("not_admin");
  return membership;
}
