import { AvatarCircle } from "@/components/avatar";
import { ActionForm, CopyButton, SubmitButton } from "@/components/forms";
import { Badge, Card, Notice, SectionTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatDayLong } from "@/lib/format";
import type { Person } from "@/server/queries/household-view";
import { leaveHouseholdAction, regenerateInviteAction, removeMemberAction, transferAdminAction } from "../actions";

/**
 * Members & invitation (SPEC §3, §4). Everyone sees the list and can leave;
 * only the admin gets the invite link and the member actions.
 */
export function MembersPanel({
  householdId,
  viewerId,
  isAdmin,
  members,
  invite,
  timezone,
}: {
  householdId: string;
  viewerId: string;
  isAdmin: boolean;
  members: Person[];
  /** Admin only. */
  invite: { url: string; expiresAt: Date } | null;
  timezone: string;
}) {
  return (
    <div>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {members.map((p) => {
          const self = p.userId === viewerId;
          return (
            <li key={p.userId} className="px-4 py-3">
              <div className="flex items-center gap-2.5">
                <AvatarCircle avatar={p.avatar} size={30} />
                <span className="min-w-0 flex-1 truncate font-medium">
                  {p.name} {self && <span className="font-normal text-muted">{de.members.you}</span>}
                </span>
                {p.role === "admin" && <Badge tone="accent">{de.members.admin}</Badge>}
              </div>
              {isAdmin && !self && (
                <div className="mt-2 flex flex-wrap gap-2 pl-10">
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

      {invite && (
        <>
          <SectionTitle>{de.members.invite}</SectionTitle>
          <Card className="space-y-3">
            <p className="text-sm text-muted">{de.members.inviteIntro}</p>
            <p className="break-all rounded-lg bg-surface-muted px-3 py-2 font-mono text-xs">{invite.url}</p>
            <p className="text-xs text-muted">{de.members.inviteValidUntil(formatDayLong(invite.expiresAt, timezone))}</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={invite.url} label={de.members.copy} done={de.members.copied} />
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
