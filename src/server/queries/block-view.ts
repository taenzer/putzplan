import { and, eq } from "drizzle-orm";
import type { Executor } from "../db";
import { roundBlocks, rounds } from "../db/schema";
import { loadHouseholdView } from "./household-view";
import type { MemberRole } from "../db/schema";

/**
 * A single block of the current round (or of an earlier round, read-only).
 * Reuses the household view so names, hints and handovers are consistent.
 */
export async function loadBlockView(
  db: Executor,
  householdId: string,
  roundBlockId: string,
  viewerId: string,
  role: MemberRole,
) {
  const [row] = await db
    .select({ block: roundBlocks, round: rounds })
    .from(roundBlocks)
    .innerJoin(rounds, eq(rounds.id, roundBlocks.roundId))
    .where(and(eq(roundBlocks.id, roundBlockId), eq(rounds.householdId, householdId)));
  if (!row) return null;
  const view = await loadHouseholdView(db, householdId, viewerId, role);
  const block = view.round?.id === row.round.id ? view.round.blocks.find((b) => b.id === roundBlockId) : undefined;
  return { view, block: block ?? null, round: row.round };
}

