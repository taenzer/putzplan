import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ROUND_LENGTHS_WEEKS, firstRoundStart } from "@/domain/schedule";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputClass, PageTitle, SectionTitle } from "@/components/ui";
import { de, WEEKDAYS } from "@/i18n/de";
import { formatDayLong } from "@/lib/format";
import { getDb } from "@/server/db";
import { getHousehold } from "@/server/services/households";
import { scheduleOf, settingsOf } from "@/server/services/rounds";
import { requireHouseholdMember } from "@/server/session";
import { startPlanAction, updateSettingsAction } from "../actions";

export const metadata: Metadata = { title: de.settings.title };

const THRESHOLDS = [2, 3, 4, 5, 6, 8, 10];

export default async function SettingsPage({ params }: { params: Promise<{ householdId: string }> }) {
  const { householdId } = await params;
  const { membership } = await requireHouseholdMember(householdId);
  if (membership.role !== "admin") redirect(`/h/${householdId}`);
  const household = await getHousehold(getDb(), householdId);
  const tz = household.timezone;
  const zones = Intl.supportedValuesOf("timeZone");
  if (!zones.includes(tz)) zones.unshift(tz);
  const thresholds = THRESHOLDS.includes(household.fairnessThreshold)
    ? THRESHOLDS
    : [...THRESHOLDS, household.fairnessThreshold].sort((a, b) => a - b);

  return (
    <div>
      <PageTitle>{de.settings.title}</PageTitle>

      <SectionTitle>{de.settings.plan}</SectionTitle>
      <Card className="space-y-3">
        {household.planStartedAt ? (
          <p className="text-sm">{de.settings.planStarted(formatDayLong(household.planStartedAt, tz))}</p>
        ) : (
          <ActionForm action={startPlanAction}>
            <input type="hidden" name="householdId" value={householdId} />
            <p className="text-sm">
              {de.settings.startPlanInfo(
                formatDayLong(firstRoundStart(new Date(), scheduleOf(settingsOf(household))), tz),
              )}
            </p>
            <SubmitButton>{de.settings.startPlan}</SubmitButton>
          </ActionForm>
        )}
      </Card>

      <SectionTitle>{de.settings.general}</SectionTitle>
      <Card>
        <ActionForm action={updateSettingsAction}>
          <input type="hidden" name="householdId" value={householdId} />
          <Field label={de.settings.name}>
            <input name="name" defaultValue={household.name} required maxLength={60} className={inputClass} />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={de.settings.roundLength}>
              <select name="roundLengthWeeks" defaultValue={household.roundLengthWeeks} className={inputClass}>
                {ROUND_LENGTHS_WEEKS.map((n) => (
                  <option key={n} value={n}>
                    {de.settings.roundLengthOption(n)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={de.settings.startWeekday}>
              <select name="startWeekday" defaultValue={household.startWeekday} className={inputClass}>
                {WEEKDAYS.map((day, i) => (
                  <option key={day} value={i + 1}>
                    {day}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={de.settings.fairnessThreshold}>
            <select name="fairnessThreshold" defaultValue={household.fairnessThreshold} className={inputClass}>
              {thresholds.map((n) => (
                <option key={n} value={n}>
                  {de.settings.fairnessThresholdOption(n)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={de.settings.timezone}>
            <select name="timezone" defaultValue={tz} className={inputClass}>
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </Field>
          <p className="text-xs text-muted">{de.settings.pendingInfo}</p>
          <SubmitButton>{de.common.save}</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}
