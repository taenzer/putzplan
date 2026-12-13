import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { ActionForm, CountedTextarea, SubmitButton } from "@/components/forms";
import { ButtonLink, Card, Field, Notice, PageIntro } from "@/components/ui";
import { de } from "@/i18n/de";
import { makeNameOf } from "@/lib/view-helpers";
import { getDb } from "@/server/db";
import { handovers, roundBlocks, roundItems, rounds } from "@/server/db/schema";
import { loadPeople } from "@/server/queries/household-view";
import { requireHouseholdMember } from "@/server/session";
import { rejectHandoverAction } from "../../actions";

export const metadata: Metadata = { title: de.handover.rejectTitle };

export default async function RejectPage({ params }: { params: Promise<{ householdId: string; handoverId: string }> }) {
  const { householdId, handoverId } = await params;
  const { user } = await requireHouseholdMember(householdId);
  const db = getDb();
  const [row] = await db
    .select({ handover: handovers, round: rounds, block: roundBlocks })
    .from(handovers)
    .innerJoin(rounds, eq(rounds.id, handovers.roundId))
    .innerJoin(roundBlocks, eq(roundBlocks.id, handovers.roundBlockId))
    .where(eq(handovers.id, handoverId));
  const back = `/h/${householdId}`;

  if (
    !row ||
    row.round.householdId !== householdId ||
    row.handover.toUserId !== user.id ||
    row.handover.rejectedAt ||
    row.round.status !== "active"
  ) {
    return (
      <div className="space-y-4">
        <Notice>{de.errors.not_found}</Notice>
        <ButtonLink href={back} variant="secondary">
          {de.common.back}
        </ButtonLink>
      </div>
    );
  }
  const nameOf = makeNameOf(await loadPeople(db, householdId));
  const [rootItem] = row.handover.rootItemId
    ? await db.select().from(roundItems).where(eq(roundItems.id, row.handover.rootItemId))
    : [];
  const what = rootItem ? de.handover.whatLeaf(rootItem.name) : de.handover.whatBlock(row.block.name);

  return (
    <div>
      <PageIntro title={de.handover.rejectTitle}>{what}</PageIntro>
      <Card className="space-y-3">
        <Notice>{de.handover.rejectInfo(nameOf(row.handover.fromUserId), row.handover.reason)}</Notice>
        <ActionForm action={rejectHandoverAction}>
          <input type="hidden" name="householdId" value={householdId} />
          <input type="hidden" name="handoverId" value={handoverId} />
          <Field label={de.handover.rejectReasonLabel}>
            <CountedTextarea name="reason" rows={2} />
          </Field>
          <div className="flex gap-2">
            <SubmitButton variant="danger">{de.handover.rejectSubmit}</SubmitButton>
            <ButtonLink href={back} variant="secondary">
              {de.common.cancel}
            </ButtonLink>
          </div>
        </ActionForm>
      </Card>
    </div>
  );
}
