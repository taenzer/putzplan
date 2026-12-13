import { DateTime } from "luxon";

/** ISO weekday: 1 = Monday … 7 = Sunday (same as Luxon). */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const ROUND_LENGTHS_WEEKS = [1, 2, 4] as const;
export type RoundLengthWeeks = (typeof ROUND_LENGTHS_WEEKS)[number];

export interface ScheduleSettings {
  timezone: string;
  roundLengthWeeks: RoundLengthWeeks;
  startWeekday: Weekday;
}

function local(date: Date, timezone: string): DateTime {
  const dt = DateTime.fromJSDate(date, { zone: timezone });
  if (!dt.isValid) throw new Error(`Invalid time zone: ${timezone}`);
  return dt;
}

/**
 * Start of the very first round: the next start weekday at 00:00 (household
 * time zone) strictly after `now` (SPEC §6.1).
 */
export function firstRoundStart(now: Date, settings: ScheduleSettings): Date {
  const today = local(now, settings.timezone).startOf("day");
  const daysAhead = (settings.startWeekday - today.weekday + 7) % 7;
  let candidate = today.plus({ days: daysAhead });
  if (candidate.toMillis() <= now.getTime()) candidate = candidate.plus({ weeks: 1 });
  return candidate.toJSDate();
}

/**
 * Possible starts of the very first round, in chronological order: the start
 * weekdays whose round is already running at `now` (to take over a plan the
 * household already runs on paper), followed by the next start weekday, which
 * is the default (SPEC §6.1). With 1-week rounds that is last and next week.
 */
export function firstRoundStartOptions(now: Date, settings: ScheduleSettings): Date[] {
  const next = local(firstRoundStart(now, settings), settings.timezone);
  const options: Date[] = [];
  for (let weeks = settings.roundLengthWeeks; weeks >= 1; weeks--) {
    options.push(next.minus({ weeks }).toJSDate());
  }
  options.push(next.toJSDate());
  return options;
}

/**
 * End of a round that starts at `start` with the given settings.
 *
 * Normally this is `start + length` (calendar-aware, so DST shifts are fine).
 * If the start weekday was changed, the regular end no longer falls on the
 * configured weekday; the round then ends on the configured weekday closest to
 * its regular end (transition round, SPEC §19.7).
 */
export function roundEnd(start: Date, settings: ScheduleSettings): Date {
  const regular = local(start, settings.timezone)
    .plus({ weeks: settings.roundLengthWeeks })
    .startOf("day");
  const back = (regular.weekday - settings.startWeekday + 7) % 7;
  const forward = (settings.startWeekday - regular.weekday + 7) % 7;
  const end = back < forward ? regular.minus({ days: back }) : regular.plus({ days: forward });
  return end.toJSDate();
}

/** Calendar date (YYYY-MM-DD) of an instant in the household time zone. */
export function localDate(date: Date, timezone: string): string {
  return local(date, timezone).toISODate()!;
}

/**
 * Projects the start dates of upcoming rounds, beginning with the round that
 * starts at `nextStart`. Used for the pause picker and the preview.
 */
export function projectRoundStarts(
  nextStart: Date,
  settings: ScheduleSettings,
  count: number,
): Date[] {
  const starts: Date[] = [];
  let current = nextStart;
  for (let i = 0; i < count; i++) {
    starts.push(current);
    current = roundEnd(current, settings);
  }
  return starts;
}
