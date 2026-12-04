import type { Metadata } from "next";
import { firstRoundStart } from "@/domain/schedule";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Tabs } from "@/components/tabs";
import { ButtonLink, Card, Notice, PageTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatDayLong } from "@/lib/format";
import { getDb } from "@/server/db";
import { appOrigin } from "@/server/origin";
import { loadPeople } from "@/server/queries/household-view";
import { loadConfigForEditor } from "@/server/services/config";
import { getHousehold, getOrCreateInvite } from "@/server/services/households";
import { latestRound, nextRoundStart, scheduleOf, settingsOf } from "@/server/services/rounds";
import { requireHouseholdMember } from "@/server/session";
import { startPlanAction } from "../actions";
import { BlockManager } from "./block-editor";
import { BlockOverview } from "./block-overview";
import { toEditorBlocks } from "./editor-model";
import { MembersPanel } from "./members-panel";
import { SettingsForm, SettingsSummary } from "./settings-form";

export const metadata: Metadata = { title: de.manage.title };

/**
 * Central household page: blocks & tasks, members & invitation and the
 * settings in one place. Every member can see everything (SPEC §3); only the
 * admin gets the editors, the invite link and the plan start. Old `/config`,
 * `/members` and `/settings` URLs redirect here (next.config.ts).
 */
export default async function ManagePage({ params }: { params: Promise<{ householdId: string }> }) {
  const { householdId } = await params;
  const { user, membership } = await requireHouseholdMember(householdId);
  const isAdmin = membership.role === "admin";
  const db = getDb();
  const [household, config, latest, people, invite] = await Promise.all([
    getHousehold(db, householdId),
    loadConfigForEditor(db, householdId),
    latestRound(db, householdId),
    loadPeople(db, householdId),
    isAdmin ? getOrCreateInvite(db, { userId: user.id, householdId }) : null,
  ]);
  const tz = household.timezone;
  const next = nextRoundStart(household, latest);
  const snapshotAt = latest?.createdAt ?? null;
  const inviteUrl = invite ? `${await appOrigin()}/invite/${invite.token}` : null;

  return (
    <div>
      <PageTitle
        sub={next && latest ? de.manage.pendingInfo(formatDayLong(next, tz)) : de.manage.pendingInfoNotStarted}
      >
        {de.manage.title}
      </PageTitle>

      {!isAdmin && (
        <div className="mb-4">
          <Notice>{de.manage.readOnly}</Notice>
        </div>
      )}

      {isAdmin && !household.planStartedAt && (
        <Card highlight className="mb-4">
          <ActionForm action={startPlanAction}>
            <input type="hidden" name="householdId" value={householdId} />
            <div>
              <h2 className="font-semibold">{de.manage.startPlanTitle}</h2>
              <p className="mt-1 text-sm text-muted">
                {de.manage.startPlanSteps}{" "}
                {de.manage.startPlanInfo(
                  formatDayLong(firstRoundStart(new Date(), scheduleOf(settingsOf(household))), tz),
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <SubmitButton>{de.manage.startPlan}</SubmitButton>
              <ButtonLink href={`/h/${householdId}/manage?tab=members`} variant="ghost" scroll={false}>
                {de.manage.inviteMembers}
              </ButtonLink>
            </div>
          </ActionForm>
        </Card>
      )}

      <Tabs
        label={de.manage.title}
        tabs={[
          {
            id: "blocks",
            label: de.manage.tabs.blocks,
            content: isAdmin ? (
              <BlockManager
                householdId={householdId}
                blocks={toEditorBlocks(config, snapshotAt)}
                marksPending={!!snapshotAt}
              />
            ) : (
              <BlockOverview config={config} snapshotAt={snapshotAt} />
            ),
          },
          {
            id: "members",
            label: de.manage.tabs.members,
            content: (
              <MembersPanel
                householdId={householdId}
                viewerId={user.id}
                isAdmin={isAdmin}
                members={people.filter((p) => p.role !== null)}
                invite={invite && inviteUrl ? { url: inviteUrl, expiresAt: invite.expiresAt } : null}
                timezone={tz}
              />
            ),
          },
          {
            id: "settings",
            label: de.manage.tabs.settings,
            content: (
              <div className="space-y-4">
                {household.planStartedAt && (
                  <p className="text-sm text-muted">
                    {de.manage.planStarted(formatDayLong(household.planStartedAt, tz))}
                  </p>
                )}
                {isAdmin ? <SettingsForm household={household} /> : <SettingsSummary household={household} />}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
