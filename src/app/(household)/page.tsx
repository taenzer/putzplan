import { HomeRound } from "@/components/home/home-round";
import { Notifications } from "@/components/home/notifications";
import { ButtonLink, Card, Notice } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatDayLong } from "@/lib/format";
import { buildHomeRound, buildNotifications } from "@/lib/home-model";
import { getDb } from "@/server/db";
import { loadHouseholdView } from "@/server/queries/household-view";
import { requireActiveHousehold } from "@/server/session";

/** Start page of the active household (SPEC §15). */
export default async function HouseholdHome() {
  const { householdId, user, membership } = await requireActiveHousehold();
  const now = new Date();
  const view = await loadHouseholdView(getDb(), householdId, user.id, membership.role, now);
  const { household, round } = view;
  const tz = household.timezone;
  const notifications = buildNotifications(view);

  if (round?.status === "active") {
    return <HomeRound model={buildHomeRound(view, now)!} notifications={notifications} />;
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <Notifications householdId={householdId} items={notifications} />
      {!household.planStartedAt ? (
        <Card className="space-y-3">
          <p className="font-semibold">{de.home.planNotStarted}</p>
          {membership.role === "admin" && (
            <>
              <p className="text-sm text-muted">{de.home.planNotStartedAdmin}</p>
              <ButtonLink href="/manage">{de.home.goToSetup}</ButtonLink>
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
