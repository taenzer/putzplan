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
