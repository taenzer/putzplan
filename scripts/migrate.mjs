// Applies pending database migrations from ./drizzle.
// Plain ESM so it runs with `node` in the production image.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { fileURLToPath } from "node:url";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const client = postgres(url, { max: 1, onnotice: () => {} });
const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));
try {
  await migrate(drizzle(client), { migrationsFolder });
  console.log("Migrations applied.");
} finally {
  await client.end();
}
