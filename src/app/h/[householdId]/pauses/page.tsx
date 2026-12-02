import type { Metadata } from "next";
import { roundEnd } from "@/domain/schedule";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputClass, Notice, PageTitle, SectionTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatDay, fromIsoDay, isoDay, lastDayOf } from "@/lib/format";
import { makeNameOf } from "@/lib/view-helpers";
import { getDb } from "@/server/db";
import { loadPeople, upcomingRoundStarts } from "@/server/queries/household-view";
import { getHousehold } from "@/server/services/households";
import { listUpcomingPauses } from "@/server/services/pauses";
import { scheduleOf, settingsOf } from "@/server/services/rounds";
import { requireHouseholdMember } from "@/server/session";
import { addPauseAction, removePauseAction } from "../actions";

export const metadata: Metadata = { title: de.pauses.title };

export default async function PausesPage({ params }: { params: Promise<{ householdId: string }> }) {
  const { householdId } = await params;
  const { user, membership } = await requireHouseholdMember(householdId);
  const db = getDb();
  const [household, people, starts, pauses] = await Promise.all([
    getHousehold(db, householdId),
    loadPeople(db, householdId),
    upcomingRoundStarts(db, householdId),
    listUpcomingPauses(db, householdId),
  ]);
  const tz = household.timezone;
  const schedule = scheduleOf(settingsOf(household));
  const nameOf = makeNameOf(people);
  const isAdmin = membership.role === "admin";
  const lastDay = (start: Date) => formatDay(lastDayOf(roundEnd(start, schedule), tz), tz);
  const rounds = starts.map((start) => ({
    value: isoDay(start, tz),
    label: de.pauses.roundOption(formatDay(start, tz), lastDay(start)),
  }));
  const members = people.filter((p) => p.role !== null);

  return (
    <div>
      <PageTitle sub={de.pauses.intro}>{de.pauses.title}</PageTitle>

      {rounds.length === 0 ? (
        <Notice>{de.pauses.notStarted}</Notice>
      ) : (
        <Card>
          <ActionForm action={addPauseAction} resetOnSuccess>
            <input type="hidden" name="householdId" value={householdId} />
            {isAdmin ? (
              <Field label={de.pauses.who}>
                <select name="target" defaultValue={user.id} className={inputClass}>
                  <option value={user.id}>{de.pauses.self}</option>
                  {members
                    .filter((p) => p.userId !== user.id)
                    .map((p) => (
                      <option key={p.userId} value={p.userId}>
                        {p.name}
                      </option>
                    ))}
                  <option value="household">{de.pauses.whole}</option>
                </select>
              </Field>
            ) : (
              <input type="hidden" name="target" value={user.id} />
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={de.pauses.fromRound}>
                <select name="fromDate" className={inputClass}>
                  {rounds.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={de.pauses.toRound}>
                <select name="toDate" className={inputClass}>
                  {rounds.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <SubmitButton>{de.pauses.add}</SubmitButton>
          </ActionForm>
        </Card>
      )}

      <SectionTitle>{de.pauses.upcoming}</SectionTitle>
      {pauses.length === 0 ? (
        <p className="text-sm text-muted">{de.pauses.none}</p>
      ) : (
        <ul className="space-y-2">
          {pauses.map((pause) => {
            const from = formatDay(fromIsoDay(pause.fromDate, tz), tz);
            const to = lastDay(fromIsoDay(pause.toDate, tz));
            const canRemove = isAdmin || pause.userId === user.id;
            return (
              <li
                key={pause.id}
                className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{pause.userId ? nameOf(pause.userId) : de.pauses.whole}</p>
                  <p className="text-muted">{de.pauses.range(from, to)}</p>
                </div>
                {canRemove && (
                  <form action={removePauseAction}>
                    <input type="hidden" name="householdId" value={householdId} />
                    <input type="hidden" name="pauseId" value={pause.id} />
                    <SubmitButton variant="ghost" small>
                      {de.pauses.remove}
                    </SubmitButton>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
