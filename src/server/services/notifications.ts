import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Executor } from "../db";
import { notifications, type NotificationType } from "../db/schema";

export async function notify(
  db: Executor,
  householdId: string,
  userIds: Iterable<string | null | undefined>,
  type: NotificationType,
  payload: Record<string, unknown>,
): Promise<void> {
  const unique = [...new Set([...userIds].filter((u): u is string => !!u))];
  if (unique.length === 0) return;
  await db.insert(notifications).values(unique.map((userId) => ({ userId, householdId, type, payload })));
}

export async function listNotifications(db: Executor, householdId: string, userId: string, limit = 30) {
  return db
    .select()
    .from(notifications)
    .where(and(eq(notifications.householdId, householdId), eq(notifications.userId, userId)))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function markAllRead(db: Executor, householdId: string, userId: string, now = new Date()) {
  await db
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.householdId, householdId),
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
      ),
    );
}

/** Marks single notifications as read, e.g. when they are swiped away on the home screen. */
export async function markRead(db: Executor, householdId: string, userId: string, ids: string[], now = new Date()) {
  if (ids.length === 0) return;
  await db
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.householdId, householdId),
        eq(notifications.userId, userId),
        inArray(notifications.id, ids),
        isNull(notifications.readAt),
      ),
    );
}
