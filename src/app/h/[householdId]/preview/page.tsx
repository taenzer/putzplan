import type { Metadata } from "next";
import { Badge, Card, Notice, PageTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatDay, lastDayOf } from "@/lib/format";
import { makeNameOf } from "@/lib/view-helpers";
import { getDb } from "@/server/db";
import { loadPeople, loadPreview } from "@/server/queries/household-view";
import { getHousehold } from "@/server/services/households";
import { requireHouseholdMember } from "@/server/session";

export const metadata: Metadata = { title: de.preview.title };

/** Expected next round (SPEC §12): not binding, recomputed on every request. */
export default async function PreviewPage({ params }: { params: Promise<{ householdId: string }> }) {
  const { householdId } = await params;
  const { user } = await requireHouseholdMember(householdId);
  const db = getDb();
  const [household, preview, people] = await Promise.all([
    getHousehold(db, householdId),
    loadPreview(db, householdId),
    loadPeople(db, householdId),
  ]);
  const tz = household.timezone;
  const nameOf = makeNameOf(people);

  if (!preview) {
    return (
      <div>
        <PageTitle>{de.preview.title}</PageTitle>
        <Notice>{de.preview.notStarted}</Notice>
      </div>
    );
  }

  const period = de.preview.period(formatDay(preview.startsAt, tz), formatDay(lastDayOf(preview.endsAt, tz), tz));
  // The viewer's blocks first, then by assignee name.
  const blocks = [...preview.blocks].sort((a, b) => {
    const rank = (id: string | null) => (id === user.id ? 0 : 1);
    return rank(a.userId) - rank(b.userId) || nameOf(a.userId).localeCompare(nameOf(b.userId), "de");
  });

  return (
    <div className="space-y-4">
      <PageTitle sub={period}>{de.preview.title}</PageTitle>
      {preview.paused ? (
        <Notice>{de.preview.paused}</Notice>
      ) : (
        <>
          <Notice tone="accent">{de.preview.expected}</Notice>
          {preview.pausedUserIds.length > 0 && (
            <p className="text-sm text-muted">
              {de.preview.pausedMembers}: {preview.pausedUserIds.map(nameOf).join(", ")}
            </p>
          )}
          {blocks.length === 0 && <Notice>{de.preview.noBlocks}</Notice>}
          {blocks.map((block) => (
            <Card key={block.blockId} highlight={block.userId === user.id}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">{block.name}</h2>
                <Badge tone={block.userId === user.id ? "accent" : "neutral"}>
                  {block.userId ? nameOf(block.userId) : de.common.orphaned}
                </Badge>
              </div>
              <ul className="mt-2 space-y-1 text-sm">
                {block.tasks.map((task, i) => (
                  <li key={i}>
                    {task.name}
                    {task.subtasks.length > 0 && <span className="text-muted"> ({task.subtasks.join(", ")})</span>}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}
