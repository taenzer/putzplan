import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Anything that can run queries: the database or an open transaction. */
export type Executor = Db | Tx;

const globalForDb = globalThis as unknown as { __putzplanDb?: Db };

/** Lazily created, process-wide database client (reused across dev reloads). */
export function getDb(): Db {
  if (!globalForDb.__putzplanDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    const client = postgres(url, { max: 10 });
    globalForDb.__putzplanDb = drizzle(client, { schema });
  }
  return globalForDb.__putzplanDb;
}

export { schema };
