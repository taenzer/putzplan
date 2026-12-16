import type { Metadata } from "next";
import { DateTime } from "luxon";
import { firstRoundStartOptions } from "@/domain/schedule";
import { Tabs } from "@/components/tabs";
import { ButtonLink, Card, Notice, PageIntro } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatDayLong, isoDay } from "@/lib/format";
import { getDb } from "@/server/db";
import { configSnapshotAt, hasPendingConfig } from "@/server/services/apply-config";
import { appOrigin } from "@/server/origin";
import { loadPeople } from "@/server/queries/household-view";
import { loadConfigForEditor } from "@/server/services/config";
import { getHousehold, getOrCreateInvite } from "@/server/services/households";
import { latestRound, nextRoundStart, scheduleOf, settingsOf, suggestFirstRound } from "@/server/services/rounds";
import { requireActiveHousehold } from "@/server/session";
import { ApplyNow } from "./apply-now";
import { BlockManager } from "./block-editor";
import { BlockOverview } from "./block-overview";
import { toEditorBlocks } from "./editor-model";
import { MembersPanel } from "./members-panel";
import { SettingsForm, SettingsSummary } from "./settings-form";
import { StartPlan, type StartOption } from "./start-plan";

export const metadata: Metadata = { title: de.manage.title };

/**
 * Central household page: blocks & tasks, members & invitation and the
 * settings in one place. Every member can see everything (SPEC §3); only the
 * admin gets the editors, the invite link and the plan start. Old `/config`,
 * `/members` and `/settings` URLs redirect here (next.config.ts).
 */
export default async function ManagePage() {
  const { householdId, user, membership } = await requireActiveHousehold("/manage");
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
  const snapshotAt = latest ? configSnapshotAt(latest) : null;
  // Only a running round can take changes right away (SPEC §5.3).
  const canApplyNow =
    isAdmin && latest?.status === "active" && !!snapshotAt && (await hasPendingConfig(db, householdId, snapshotAt));
  const inviteUrl = invite ? `${await appOrigin()}/invite/${invite.token}` : null;
  const start = isAdmin && !household.planStartedAt ? await startPlanProps(household, people) : null;

  return (
    <div>
      <PageIntro title={de.manage.title}>
        {next && latest ? de.manage.pendingInfo(formatDayLong(next, tz)) : de.manage.pendingInfoNotStarted}
      </PageIntro>

      {canApplyNow && <ApplyNow householdId={householdId} />}

      {!isAdmin && (
        <div className="mb-4">
          <Notice>{de.manage.readOnly}</Notice>
        </div>
      )}

      {start && (
        <Card highlight className="mb-4 space-y-3">
          <div>
            <h2 className="font-semibold">{de.manage.startPlanTitle}</h2>
            <p className="mt-1 text-sm text-muted">{de.manage.startPlanSteps}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StartPlan householdId={householdId} {...start} />
            <ButtonLink href="/manage?tab=members" variant="ghost" scroll={false}>
              {de.manage.inviteMembers}
            </ButtonLink>
          </div>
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

/** Start options, blocks and the app's suggestion for the "start plan" sheet. */
async function startPlanProps(
  household: Awaited<ReturnType<typeof getHousehold>>,
  people: Awaited<ReturnType<typeof loadPeople>>,
) {
  const tz = household.timezone;
  const now = new Date();
  const today = DateTime.fromJSDate(now, { zone: tz }).startOf("day");
  const [next, ...running] = firstRoundStartOptions(now, scheduleOf(settingsOf(household))).reverse();
  const option = (date: Date, isRunning: boolean): StartOption => ({
    day: isoDay(date, tz),
    label: formatDayLong(date, tz),
    running: isRunning,
    note: isRunning
      ? de.manage.startRunningSince(Math.round(today.diff(DateTime.fromJSDate(date, { zone: tz }), "days").days))
      : de.manage.startNext,
  });
  const suggestion = await suggestFirstRound(getDb(), household, now);
  const nameOf = new Map(people.map((p) => [p.userId, p.name]));
  return {
    options: [option(next, false), ...running.map((date) => option(date, true))],
    blocks: suggestion.blocks.map((b) => ({ id: b.id, name: b.name, suggestedUserId: b.userId })),
    members: suggestion.members.map((userId) => ({ userId, name: nameOf.get(userId) ?? "" })),
  };
}
