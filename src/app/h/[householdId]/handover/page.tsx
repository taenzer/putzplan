import type { Metadata } from "next";
import { ActionForm, CountedTextarea, SubmitButton } from "@/components/forms";
import { ButtonLink, Card, Field, inputClass, Notice, PageIntro } from "@/components/ui";
import { de } from "@/i18n/de";
import { findItem } from "@/lib/find-item";
import { makeNameOf } from "@/lib/view-helpers";
import { getDb } from "@/server/db";
import { loadHouseholdView } from "@/server/queries/household-view";
import { requireHouseholdMember } from "@/server/session";
import { handOverAction } from "../actions";

export const metadata: Metadata = { title: de.handover.title };

export default async function HandoverPage({
  params,
  searchParams,
}: {
  params: Promise<{ householdId: string }>;
  searchParams: Promise<{ block?: string; item?: string; to?: string; reason?: string; returnTo?: string }>;
}) {
  const { householdId } = await params;
  const query = await searchParams;
  const { user, membership } = await requireHouseholdMember(householdId);
  const view = await loadHouseholdView(getDb(), householdId, user.id, membership.role);
  const nameOf = makeNameOf(view.people);
  const back = query.returnTo?.startsWith("/") ? query.returnTo : `/h/${householdId}`;

  const block = view.round?.blocks.find((b) => b.id === query.block);
  const found = query.item ? findItem(view.round, query.item) : null;
  if (!view.round || view.round.status !== "active" || !block || (query.item && !found)) {
    return (
      <div className="space-y-4">
        <Notice>{de.errors.not_found}</Notice>
        <ButtonLink href={back} variant="secondary">
          {de.common.back}
        </ButtonLink>
      </div>
    );
  }

  const what = found
    ? found.item.isLeaf
      ? de.handover.whatLeaf(found.item.name)
      : de.handover.whatItem(found.item.name)
    : de.handover.whatBlock(block.name);
  const paused = new Set(view.round.pausedUserIds);
  const targets = view.people.filter((p) => p.role !== null && p.userId !== user.id && !paused.has(p.userId));

  return (
    <div>
      <PageIntro title={de.handover.title}>{what}</PageIntro>
      <Card>
        {targets.length === 0 ? (
          <Notice>{de.handover.noTargets}</Notice>
        ) : (
          <ActionForm action={handOverAction}>
            <input type="hidden" name="householdId" value={householdId} />
            <input type="hidden" name="roundBlockId" value={block.id} />
            <input type="hidden" name="itemId" value={found?.item.id ?? ""} />
            <input type="hidden" name="returnTo" value={back} />
            <Field label={de.handover.toLabel}>
              <select name="toUserId" defaultValue={query.to ?? targets[0].userId} className={inputClass}>
                {targets.map((p) => (
                  <option key={p.userId} value={p.userId}>
                    {nameOf(p.userId)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={de.handover.reasonLabel}>
              <CountedTextarea
                name="reason"
                required
                defaultValue={query.reason ?? ""}
                placeholder={de.handover.reasonPlaceholder}
                rows={3}
              />
            </Field>
            <div className="flex gap-2">
              <SubmitButton>{de.handover.submit}</SubmitButton>
              <ButtonLink href={back} variant="secondary">
                {de.common.cancel}
              </ButtonLink>
            </div>
          </ActionForm>
        )}
      </Card>
    </div>
  );
}
