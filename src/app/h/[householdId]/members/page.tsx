import type { Metadata } from "next";
import { ActionForm, CopyButton, SubmitButton } from "@/components/forms";
import { Badge, Card, Notice, PageTitle, SectionTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatDayLong } from "@/lib/format";
import { getDb } from "@/server/db";
import { appOrigin } from "@/server/origin";
import { loadPeople } from "@/server/queries/household-view";
import { getHousehold, getOrCreateInvite } from "@/server/services/households";
import { requireHouseholdMember } from "@/server/session";
import { leaveHouseholdAction, regenerateInviteAction, removeMemberAction, transferAdminAction } from "../actions";

export const metadata: Metadata = { title: de.members.title };

export default async function MembersPage({ params }: { params: Promise<{ householdId: string }> }) {
  const { householdId } = await params;
  const { user, membership } = await requireHouseholdMember(householdId);
  const db = getDb();
  const isAdmin = membership.role === "admin";
  const [household, people] = await Promise.all([getHousehold(db, householdId), loadPeople(db, householdId)]);
  const members = people.filter((p) => p.role !== null);
  const invite = isAdmin ? await getOrCreateInvite(db, { userId: user.id, householdId }) : null;
  const inviteUrl = invite ? `${await appOrigin()}/invite/${invite.token}` : null;

  return (
    <div>
      <PageTitle>{de.members.title}</PageTitle>

      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {members.map((p) => {
          const self = p.userId === user.id;
          return (
            <li key={p.userId} className="px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium">
                  {p.name} {self && <span className="font-normal text-muted">{de.members.you}</span>}
                </span>
                {p.role === "admin" && <Badge tone="accent">{de.members.admin}</Badge>}
              </div>
              {isAdmin && !self && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <ActionForm action={transferAdminAction} className="space-y-1">
                    <input type="hidden" name="householdId" value={householdId} />
                    <input type="hidden" name="memberUserId" value={p.userId} />
                    <SubmitButton variant="secondary" small confirm={`${de.members.makeAdmin}: ${p.name}?`}>
                      {de.members.makeAdmin}
                    </SubmitButton>
                  </ActionForm>
                  <ActionForm action={removeMemberAction} className="space-y-1">
                    <input type="hidden" name="householdId" value={householdId} />
                    <input type="hidden" name="memberUserId" value={p.userId} />
                    <SubmitButton variant="danger" small confirm={de.members.removeConfirm}>
                      {de.members.remove}
                    </SubmitButton>
                  </ActionForm>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {invite && inviteUrl && (
        <>
          <SectionTitle>{de.members.invite}</SectionTitle>
          <Card className="space-y-3">
            <p className="text-sm text-muted">{de.members.inviteIntro}</p>
            <p className="break-all rounded-lg bg-surface-muted px-3 py-2 font-mono text-xs">{inviteUrl}</p>
            <p className="text-xs text-muted">
              {de.members.inviteValidUntil(formatDayLong(invite.expiresAt, household.timezone))}
            </p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={inviteUrl} label={de.members.copy} done={de.members.copied} />
              <form action={regenerateInviteAction}>
                <input type="hidden" name="householdId" value={householdId} />
                <SubmitButton variant="ghost" small confirm={de.members.regenerateInfo}>
                  {de.members.regenerate}
                </SubmitButton>
              </form>
            </div>
          </Card>
        </>
      )}

      <SectionTitle>{de.members.leave}</SectionTitle>
      {isAdmin ? (
        <Notice>{de.members.adminCannotLeave}</Notice>
      ) : (
        <ActionForm action={leaveHouseholdAction}>
          <input type="hidden" name="householdId" value={householdId} />
          <SubmitButton variant="danger" confirm={de.members.leaveConfirm}>
            {de.members.leave}
          </SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
