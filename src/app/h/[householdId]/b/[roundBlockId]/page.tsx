import { notFound } from "next/navigation";
import { Comments } from "@/components/comments";
import { ItemRow, type RoundContext } from "@/components/round";
import { ButtonLink, Card, Notice, ProgressBar, SectionTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatDay, lastDayOf } from "@/lib/format";
import { makeNameOf } from "@/lib/view-helpers";
import { getDb } from "@/server/db";
import { loadBlockView } from "@/server/queries/block-view";
import { requireHouseholdMember } from "@/server/session";

export default async function BlockPage({
  params,
}: {
  params: Promise<{ householdId: string; roundBlockId: string }>;
}) {
  const { householdId, roundBlockId } = await params;
  const { user, membership } = await requireHouseholdMember(householdId);
  const data = await loadBlockView(getDb(), householdId, roundBlockId, user.id, membership.role);
  if (!data) notFound();
  const { view, block } = data;
  const tz = view.household.timezone;
  const nameOf = makeNameOf(view.people);

  if (!block) {
    return (
      <div className="space-y-4">
        <Notice>{de.errors.round_not_active}</Notice>
        <ButtonLink href={`/h/${householdId}`} variant="secondary">
          {de.common.back}
        </ButtonLink>
      </div>
    );
  }

  const ctx: RoundContext = { householdId, viewerId: user.id, timezone: tz, active: true, nameOf };
  const canHandOverBlock =
    block.holderId === user.id &&
    block.items.some((i) => !i.completedAt && (i.responsibleId === user.id || i.subtasks.some((s) => s.responsibleId === user.id)));

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold">{block.name}</h1>
        <p className="text-sm text-muted">
          {block.assignedUserId && de.block.assigned(nameOf(block.assignedUserId))}
          {block.holderId !== block.assignedUserId &&
            ` · ${block.holderId ? de.block.holder(nameOf(block.holderId)) : de.common.orphaned}`}
          {view.round && ` · ${de.home.roundUntil(formatDay(lastDayOf(view.round.endsAt, tz), tz))}`}
        </p>
      </header>

      <Card>
        <ul className="divide-y divide-border">
          {block.items.map((item) => (
            <ItemRow key={item.id} item={item} ctx={ctx} holderId={block.holderId} roundBlockId={block.id} showActions />
          ))}
        </ul>
        <div className="mt-3">
          <ProgressBar done={block.done} total={block.total} />
        </div>
      </Card>

      <div className="flex flex-wrap gap-2">
        {canHandOverBlock && (
          <ButtonLink
            variant="secondary"
            href={`/h/${householdId}/handover?block=${block.id}&returnTo=${encodeURIComponent(`/h/${householdId}/b/${block.id}`)}`}
          >
            {de.block.handOverBlock}
          </ButtonLink>
        )}
        {block.rejectableHandoverId && (
          <ButtonLink variant="secondary" href={`/h/${householdId}/reject/${block.rejectableHandoverId}`}>
            {de.item.reject}
          </ButtonLink>
        )}
      </div>

      <SectionTitle>{de.block.comments}</SectionTitle>
      <Card>
        <Comments
          comments={block.comments}
          householdId={householdId}
          roundBlockId={block.id}
          viewerId={user.id}
          active={view.round?.status === "active"}
          timezone={tz}
          nameOf={nameOf}
        />
      </Card>
    </div>
  );
}
