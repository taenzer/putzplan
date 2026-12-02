import type { Metadata } from "next";
import { InboxList } from "@/components/inbox";
import { MarkReadOnView } from "@/components/mark-read";
import { PageTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { collectRejectable, makeNameOf } from "@/lib/view-helpers";
import { getDb } from "@/server/db";
import { loadHouseholdView } from "@/server/queries/household-view";
import { requireHouseholdMember } from "@/server/session";

export const metadata: Metadata = { title: de.inbox.title };

export default async function InboxPage({ params }: { params: Promise<{ householdId: string }> }) {
  const { householdId } = await params;
  const { user, membership } = await requireHouseholdMember(householdId);
  const view = await loadHouseholdView(getDb(), householdId, user.id, membership.role);
  return (
    <div>
      <PageTitle>{de.inbox.title}</PageTitle>
      <InboxList
        items={view.notifications}
        timezone={view.household.timezone}
        nameOf={makeNameOf(view.people)}
        householdId={householdId}
        rejectable={collectRejectable(view.round)}
      />
      <MarkReadOnView householdId={householdId} hasUnread={view.unreadCount > 0} />
    </div>
  );
}
