import type { Metadata } from "next";
import { ActionForm, CountedTextarea, SubmitButton } from "@/components/forms";
import { ButtonLink, Card, Field, Notice, PageIntro } from "@/components/ui";
import { de } from "@/i18n/de";
import { findItem } from "@/lib/find-item";
import { makeNameOf } from "@/lib/view-helpers";
import { getDb } from "@/server/db";
import { loadHouseholdView } from "@/server/queries/household-view";
import { requireHouseholdMember } from "@/server/session";
import { complainAction } from "../../actions";

export const metadata: Metadata = { title: de.complaint.title };

export default async function ComplainPage({
  params,
  searchParams,
}: {
  params: Promise<{ householdId: string; itemId: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const { householdId, itemId } = await params;
  const { returnTo } = await searchParams;
  const { user, membership } = await requireHouseholdMember(householdId);
  const view = await loadHouseholdView(getDb(), householdId, user.id, membership.role);
  const nameOf = makeNameOf(view.people);
  const back = returnTo?.startsWith("/") ? returnTo : `/h/${householdId}`;
  const found = findItem(view.round, itemId);

  if (!found || !found.item.completedAt || found.item.completedBy === user.id || view.round?.status !== "active") {
    return (
      <div className="space-y-4">
        <Notice>{de.errors.not_completed}</Notice>
        <ButtonLink href={back} variant="secondary">
          {de.common.back}
        </ButtonLink>
      </div>
    );
  }

  return (
    <div>
      <PageIntro title={de.complaint.title}>
        {de.complaint.intro(found.item.name, nameOf(found.item.completedBy))}
      </PageIntro>
      <Card>
        <ActionForm action={complainAction}>
          <input type="hidden" name="householdId" value={householdId} />
          <input type="hidden" name="itemId" value={itemId} />
          <input type="hidden" name="returnTo" value={back} />
          <Field label={de.complaint.reasonLabel}>
            <CountedTextarea name="reason" required placeholder={de.complaint.reasonPlaceholder} rows={3} />
          </Field>
          <div className="flex gap-2">
            <SubmitButton variant="danger">{de.complaint.submit}</SubmitButton>
            <ButtonLink href={back} variant="secondary">
              {de.common.cancel}
            </ButtonLink>
          </div>
        </ActionForm>
      </Card>
    </div>
  );
}
