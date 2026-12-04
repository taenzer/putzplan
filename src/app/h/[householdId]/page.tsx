import Link from "next/link";
import { InboxList } from "@/components/inbox";
import { RecapCard } from "@/components/recap";
import { BlockCard, ItemRow, type RoundContext } from "@/components/round";
import { ButtonLink, Card, Notice, SectionTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatDay, formatDayLong, lastDayOf } from "@/lib/format";
import { collectRejectable, makeNameOf, splitRound } from "@/lib/view-helpers";
import { getDb } from "@/server/db";
import { loadHouseholdView } from "@/server/queries/household-view";
import { requireHouseholdMember } from "@/server/session";

export default async function HouseholdHome({ params }: { params: Promise<{ householdId: string }> }) {
  const { householdId } = await params;
  const { user, membership } = await requireHouseholdMember(householdId);
  const view = await loadHouseholdView(getDb(), householdId, user.id, membership.role);
  const { household, round } = view;
  const tz = household.timezone;
  const nameOf = makeNameOf(view.people);
  const isAdmin = membership.role === "admin";
  const unread = view.notifications.filter((n) => !n.readAt).slice(0, 5);

  const ctx: RoundContext = {
    householdId,
    viewerId: user.id,
    timezone: tz,
    active: round?.status === "active",
    nameOf,
  };

  return (
    <div className="space-y-4">
      {unread.length > 0 && (
        <Card>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="font-semibold">{de.inbox.title}</h2>
            <Link href={`/h/${householdId}/inbox`} className="text-sm font-medium text-accent">
              {de.home.openBlock}
            </Link>
          </div>
          <InboxList
            items={unread}
            timezone={tz}
            nameOf={nameOf}
            householdId={householdId}
            rejectable={collectRejectable(round)}
          />
        </Card>
      )}

      {view.recap && <RecapCard recap={view.recap} timezone={tz} nameOf={nameOf} />}

      {!household.planStartedAt ? (
        <Card className="space-y-3">
          <p className="font-semibold">{de.home.planNotStarted}</p>
          {isAdmin && (
            <>
              <p className="text-sm text-muted">{de.home.planNotStartedAdmin}</p>
              <ButtonLink href={`/h/${householdId}/manage`}>{de.home.goToSetup}</ButtonLink>
            </>
          )}
        </Card>
      ) : !round ? (
        <Notice tone="accent">
          {de.home.planStartsOn(formatDayLong(view.nextRoundStartsAt ?? new Date(), tz))}
        </Notice>
      ) : round.status === "paused" ? (
        <Notice tone="warn">{de.home.householdPaused(formatDayLong(round.endsAt, tz))}</Notice>
      ) : (
        renderRound()
      )}
    </div>
  );

  function renderRound() {
    const { mine, others, looseItems } = splitRound(round!, user.id);
    const paused = round!.pausedUserIds.includes(user.id);
    return (
      <>
        <div className="flex items-baseline justify-between">
          <h1 className="text-xl font-bold">{de.home.roundNumber(round!.activeSeq ?? round!.seq)}</h1>
          <span className="text-sm text-muted">
            {de.home.roundUntil(formatDay(lastDayOf(round!.endsAt, tz), tz))}
          </span>
        </div>
        {paused && <Notice>{de.home.youArePaused}</Notice>}

        <SectionTitle>{de.home.myTasks}</SectionTitle>
        {mine.length === 0 && looseItems.length === 0 && !paused && <Notice>{de.home.nothingForMe}</Notice>}
        <div className="space-y-3">
          {mine.map((block) => (
            <BlockCard key={block.id} block={block} ctx={ctx} />
          ))}
          {looseItems.map(({ block, items }) => (
            <Card key={block.id}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-semibold">{block.name}</h3>
                <Link href={`/h/${householdId}/b/${block.id}`} className="text-sm font-medium text-accent">
                  {de.home.openBlock}
                </Link>
              </div>
              <p className="text-xs text-muted">
                {block.holderId ? de.home.taskFrom(nameOf(block.holderId)) : de.common.orphaned}
              </p>
              <ul className="mt-2 divide-y divide-border">
                {items.map((item) => (
                  <ItemRow key={item.id} item={item} ctx={ctx} holderId={block.holderId} roundBlockId={block.id} />
                ))}
              </ul>
            </Card>
          ))}
        </div>

        {others.length > 0 && (
          <>
            <SectionTitle>{de.home.others}</SectionTitle>
            <div className="space-y-3">
              {others.map((block) => (
                <BlockCard key={block.id} block={block} ctx={ctx} collapsible highlightMine />
              ))}
            </div>
          </>
        )}
      </>
    );
  }
}
