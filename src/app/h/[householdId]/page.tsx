import { HomeRound } from "@/components/home/home-round";
import { Notifications } from "@/components/home/notifications";
import { RecapCard } from "@/components/recap";
import { ButtonLink, Card, Notice } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatDayLong } from "@/lib/format";
import { buildHomeRound, buildNotifications } from "@/lib/home-model";
import { makeNameOf } from "@/lib/view-helpers";
import { getDb } from "@/server/db";
import { loadHouseholdView } from "@/server/queries/household-view";
import { requireHouseholdMember } from "@/server/session";

export default async function HouseholdHome({ params }: { params: Promise<{ householdId: string }> }) {
  const { householdId } = await params;
  const { user, membership } = await requireHouseholdMember(householdId);
  const now = new Date();
  const view = await loadHouseholdView(getDb(), householdId, user.id, membership.role, now);
  const { household, round } = view;
  const tz = household.timezone;
  const notifications = buildNotifications(view);
  const recap = view.recap && <RecapCard recap={view.recap} timezone={tz} nameOf={makeNameOf(view.people)} />;

  if (round?.status === "active") {
    return <HomeRound model={buildHomeRound(view, now)!} notifications={notifications} recap={recap} />;
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <Notifications householdId={householdId} items={notifications} />
      {recap}
      {!household.planStartedAt ? (
        <Card className="space-y-3">
          <p className="font-semibold">{de.home.planNotStarted}</p>
          {membership.role === "admin" && (
            <>
              <p className="text-sm text-muted">{de.home.planNotStartedAdmin}</p>
              <ButtonLink href={`/h/${householdId}/manage`}>{de.home.goToSetup}</ButtonLink>
            </>
          )}
        </Card>
      ) : !round ? (
        <Notice tone="accent">{de.home.planStartsOn(formatDayLong(view.nextRoundStartsAt ?? now, tz))}</Notice>
      ) : (
        <Notice tone="warn">{de.home.householdPaused(formatDayLong(round.endsAt, tz))}</Notice>
      )}
    </div>
  );
}
