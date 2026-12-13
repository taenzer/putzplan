import { DateTime } from "luxon";

/** Date/time formatting in the household time zone, German locale. */

export function formatDay(date: Date, timezone: string): string {
  return DateTime.fromJSDate(date, { zone: timezone }).setLocale("de").toFormat("ccc, d. LLL");
}

/** Short date like "14.12." */
export function formatShortDay(date: Date, timezone: string): string {
  return DateTime.fromJSDate(date, { zone: timezone }).toFormat("d.M.");
}

export function formatDayLong(date: Date, timezone: string): string {
  return DateTime.fromJSDate(date, { zone: timezone }).setLocale("de").toFormat("cccc, d. LLLL yyyy");
}

export function formatDateTime(date: Date, timezone: string): string {
  return DateTime.fromJSDate(date, { zone: timezone }).setLocale("de").toFormat("ccc d.M., HH:mm");
}

/** A date as a calendar tile: day of month and short month name ("21", "Dez"). */
export function formatDayTile(date: Date, timezone: string): { day: string; month: string } {
  const dt = DateTime.fromJSDate(date, { zone: timezone }).setLocale("de");
  return { day: dt.toFormat("d"), month: dt.toFormat("LLL").replace(/\.$/, "") };
}

/** Month name, with the year if asked for ("Januar", "Januar 2027"). */
export function formatMonth(date: Date, timezone: string, withYear = false): string {
  return DateTime.fromJSDate(date, { zone: timezone }).setLocale("de").toFormat(withYear ? "LLLL yyyy" : "LLLL");
}

/** The last day of a round (rounds end at 00:00 of the following day). */
export function lastDayOf(endsAt: Date, timezone: string): Date {
  return DateTime.fromJSDate(endsAt, { zone: timezone }).minus({ days: 1 }).toJSDate();
}

/** ISO date (YYYY-MM-DD) in the household time zone. */
export function isoDay(date: Date, timezone: string): string {
  return DateTime.fromJSDate(date, { zone: timezone }).toISODate()!;
}

/** Start of a local ISO date (YYYY-MM-DD) in the household time zone. */
export function fromIsoDay(day: string, timezone: string): Date {
  return DateTime.fromISO(day, { zone: timezone }).startOf("day").toJSDate();
}
