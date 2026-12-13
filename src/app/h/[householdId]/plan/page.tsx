import type { Metadata } from "next";
import { ButtonLink, Card, PageTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { getDb } from "@/server/db";
import { hasPastPlanRounds, loadPeople, loadPlan } from "@/server/queries/household-view";
import { getHousehold } from "@/server/services/households";
import { MAX_UPCOMING_ROUNDS } from "@/server/services/rounds";
import { requireHouseholdMember } from "@/server/session";
import { PLAN_FIRST_UPCOMING, planPeople, toPlanRound, type PlanModel } from "./model";
import { PlanView } from "./plan-view";

export const metadata: Metadata = { title: de.plan.title };

/**
 * The plan (SPEC §15): who does what in past rounds, the running one and –
 * expected – the upcoming ones, and the place to pause rounds (SPEC §6.3).
 * It opens with the running round on top; later rounds load while scrolling,
 * past ones once pulled for at the top. Old `/preview` and `/pauses` URLs redirect here (next.config.ts).
 */
export default async function PlanPage({ params }: { params: Promise<{ householdId: string }> }) {
  const { householdId } = await params;
  const { user, membership } = await requireHouseholdMember(householdId);
  const isAdmin = membership.role === "admin";
  const db = getDb();
  const now = new Date();
  const [household, people, rounds, hasPast] = await Promise.all([
    getHousehold(db, householdId),
    loadPeople(db, householdId),
    loadPlan(db, householdId, PLAN_FIRST_UPCOMING, now),
    hasPastPlanRounds(db, householdId, now),
  ]);

  if (!rounds) {
    return (
      <div>
        <PageTitle>{de.plan.title}</PageTitle>
        <Card className="space-y-3">
          <p className="font-semibold">{de.plan.notStarted}</p>
          {isAdmin && (
            <>
              <p className="text-sm text-muted">{de.plan.notStartedAdmin}</p>
              <ButtonLink href={`/h/${householdId}/manage`}>{de.plan.goToSetup}</ButtonLink>
            </>
          )}
        </Card>
      </div>
    );
  }

  const shown = rounds.map((round) => toPlanRound(round, household.timezone, now));
  const upcoming = shown.filter((r) => r.phase === "upcoming");
  const model: PlanModel = {
    householdId,
    viewerId: user.id,
    isAdmin,
    ...planPeople(people, user.id),
    running: shown.find((r) => r.phase === "running") ?? null,
    upcoming: {
      rounds: upcoming,
      more: upcoming.length >= PLAN_FIRST_UPCOMING && PLAN_FIRST_UPCOMING < MAX_UPCOMING_ROUNDS,
    },
    hasPast,
  };

  return (
    <div>
      {/* The grid's column heads take the place of a visible title, so they stay at the top. */}
      <h1 className="sr-only">{de.plan.title}</h1>
      <PlanView model={model} />
    </div>
  );
}
