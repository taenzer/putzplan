import { ROUND_LENGTHS_WEEKS } from "@/domain/schedule";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputClass } from "@/components/ui";
import { de, WEEKDAYS } from "@/i18n/de";
import type { getHousehold } from "@/server/services/households";
import { updateSettingsAction } from "../actions";

const THRESHOLDS = [2, 3, 4, 5, 6, 8, 10];

type Household = Awaited<ReturnType<typeof getHousehold>>;

/** Read-only household settings for members who are not admin. */
export function SettingsSummary({ household }: { household: Household }) {
  const rows: [string, string][] = [
    [de.settings.name, household.name],
    [de.settings.roundLength, de.settings.roundLengthOption(household.roundLengthWeeks)],
    [de.settings.startWeekday, WEEKDAYS[household.startWeekday - 1] ?? ""],
    [de.settings.fairnessThreshold, de.settings.fairnessThresholdOption(household.fairnessThreshold)],
    [de.settings.timezone, household.timezone],
  ];
  return (
    <Card>
      <dl className="divide-y divide-border text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-4 py-2 first:pt-0 last:pb-0">
            <dt className="flex-1 text-muted">{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** Household settings (SPEC §5.2). */
export function SettingsForm({ household }: { household: Household }) {
  const tz = household.timezone;
  const zones = Intl.supportedValuesOf("timeZone");
  if (!zones.includes(tz)) zones.unshift(tz);
  const thresholds = THRESHOLDS.includes(household.fairnessThreshold)
    ? THRESHOLDS
    : [...THRESHOLDS, household.fairnessThreshold].sort((a, b) => a - b);

  return (
    <Card>
      <ActionForm action={updateSettingsAction}>
        <input type="hidden" name="householdId" value={household.id} />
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
        <SubmitButton>{de.common.save}</SubmitButton>
      </ActionForm>
    </Card>
  );
}
