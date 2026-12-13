import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import {
  firstRoundStart,
  firstRoundStartOptions,
  localDate,
  projectRoundStarts,
  roundEnd,
  type ScheduleSettings,
} from "./schedule";

const TZ = "Europe/Berlin";
const weekly: ScheduleSettings = { timezone: TZ, roundLengthWeeks: 1, startWeekday: 1 };

function berlin(iso: string): Date {
  return DateTime.fromISO(iso, { zone: TZ }).toJSDate();
}
function asBerlin(date: Date): string {
  return DateTime.fromJSDate(date, { zone: TZ }).toFormat("yyyy-MM-dd HH:mm ccc");
}

describe("firstRoundStart", () => {
  it("returns the next start weekday at midnight", () => {
    // Wednesday afternoon → next Monday
    expect(asBerlin(firstRoundStart(berlin("2026-12-02T15:00"), weekly))).toBe("2026-12-07 00:00 Mon");
  });

  it("skips to next week when started on the start weekday", () => {
    expect(asBerlin(firstRoundStart(berlin("2026-12-07T10:00"), weekly))).toBe("2026-12-14 00:00 Mon");
    expect(asBerlin(firstRoundStart(berlin("2026-12-07T00:00"), weekly))).toBe("2026-12-14 00:00 Mon");
  });

  it("returns tomorrow when the start weekday is tomorrow", () => {
    const thursday: ScheduleSettings = { ...weekly, startWeekday: 4 };
    expect(asBerlin(firstRoundStart(berlin("2026-12-02T23:59"), thursday))).toBe("2026-12-03 00:00 Thu");
  });
});

describe("firstRoundStartOptions", () => {
  it("offers the running round's start weekday and the next one", () => {
    // Thursday → last Monday (round still running) and next Monday (default)
    expect(firstRoundStartOptions(berlin("2026-12-10T15:00"), weekly).map(asBerlin)).toEqual([
      "2026-12-07 00:00 Mon",
      "2026-12-14 00:00 Mon",
    ]);
  });

  it("offers today when today is the start weekday", () => {
    expect(firstRoundStartOptions(berlin("2026-12-07T10:00"), weekly).map(asBerlin)).toEqual([
      "2026-12-07 00:00 Mon",
      "2026-12-14 00:00 Mon",
    ]);
  });

  it("offers every start weekday whose longer round is still running", () => {
    expect(firstRoundStartOptions(berlin("2026-12-10T15:00"), { ...weekly, roundLengthWeeks: 2 }).map(asBerlin)).toEqual([
      "2026-11-30 00:00 Mon",
      "2026-12-07 00:00 Mon",
      "2026-12-14 00:00 Mon",
    ]);
  });
});

describe("roundEnd", () => {
  it("adds the round length", () => {
    expect(asBerlin(roundEnd(berlin("2026-12-07T00:00"), weekly))).toBe("2026-12-14 00:00 Mon");
    expect(asBerlin(roundEnd(berlin("2026-12-07T00:00"), { ...weekly, roundLengthWeeks: 2 }))).toBe(
      "2026-12-21 00:00 Mon",
    );
    expect(asBerlin(roundEnd(berlin("2026-12-07T00:00"), { ...weekly, roundLengthWeeks: 4 }))).toBe(
      "2027-01-04 00:00 Mon",
    );
  });

  it("keeps local midnight across daylight saving changes", () => {
    // DST starts on 2027-03-28 in Berlin; the round is only 167 hours long.
    const start = berlin("2027-03-22T00:00");
    const end = roundEnd(start, weekly);
    expect(asBerlin(end)).toBe("2027-03-29 00:00 Mon");
    expect((end.getTime() - start.getTime()) / 3_600_000).toBe(167);
  });

  it("creates a transition round when the start weekday changed", () => {
    const start = berlin("2026-12-07T00:00"); // Monday
    // Thursday is 3 days after the regular end (Monday) → longer round
    expect(asBerlin(roundEnd(start, { ...weekly, startWeekday: 4 }))).toBe("2026-12-17 00:00 Thu");
    // Saturday is 2 days before the regular end → shorter round
    expect(asBerlin(roundEnd(start, { ...weekly, startWeekday: 6 }))).toBe("2026-12-12 00:00 Sat");
  });
});

describe("projectRoundStarts", () => {
  it("chains round ends", () => {
    const starts = projectRoundStarts(berlin("2026-12-07T00:00"), weekly, 3).map(asBerlin);
    expect(starts).toEqual(["2026-12-07 00:00 Mon", "2026-12-14 00:00 Mon", "2026-12-21 00:00 Mon"]);
  });
});

describe("localDate", () => {
  it("uses the household time zone", () => {
    // 23:30 UTC on Dec 6 is already Dec 7 in Berlin
    expect(localDate(new Date("2026-12-06T23:30:00Z"), TZ)).toBe("2026-12-07");
  });
});
