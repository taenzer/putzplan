import { sql } from "drizzle-orm";
import { getDb, type Db } from "@/server/db";
import { users } from "@/server/db/schema";

/** Integration tests run only when TEST_DATABASE_URL points at a disposable database. */
export const hasTestDb = !!process.env.TEST_DATABASE_URL;

export function testDb(): Db {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  return getDb();
}

export async function resetDb(db: Db): Promise<void> {
  await db.execute(sql`
    truncate table
      hint_dismissal, notification, comment, event, handover_item, handover,
      round_item, round_block, round_member, round, pause, task, block,
      invite, membership, household, session, account, "verificationToken", user_avatar, "user"
    restart identity cascade
  `);
}

export async function createUser(db: Db, name: string): Promise<string> {
  const [user] = await db
    .insert(users)
    .values({ name, email: `${name.toLowerCase()}@example.test` })
    .returning();
  return user.id;
}
