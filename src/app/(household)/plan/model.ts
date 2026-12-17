import { de } from "@/i18n/de";
import type { Avatar } from "@/lib/avatar";
import { formatDay, formatDayTile, formatMonth, isoDay, lastDayOf } from "@/lib/format";
import type { Person, PlanBlockView, PlanPhase, PlanRoundView } from "@/server/queries/household-view";

/**
 * What the plan page (SPEC §15) hands to its client part, shared by the page
 * and the actions that load more rounds while scrolling.
 */

/** Upcoming rounds on first load. */
export const PLAN_FIRST_UPCOMING = 12;
/** Rounds per lazy load, in either direction. */
export const PLAN_PAGE = 8;

export type PlanRound = {
  key: string;
  /** Start as ISO timestamp: the cursor for loading older rounds. */
  startsAt: string;
  phase: PlanPhase;
  title: string;
  period: string;
  /** First and last day as calendar tiles: day of month over the short month. */
  tiles: [{ day: string; month: string }, { day: string; month: string }];
  /** Month the round starts in; a separator marks where it changes. */
  month: { key: string; label: string };
  /** Start date (YYYY-MM-DD) of an upcoming round, which pauses refer to; null otherwise. */
  pauseDay: string | null;
  paused: boolean;
  householdPause: boolean;
  pausedUserIds: string[];
  memberIds: string[];
  blocks: PlanBlockView[];
};

/** A page of rounds, and whether there are more in that direction. */
export type PlanRoundsChunk = { rounds: PlanRound[]; more: boolean };

export type PlanModel = {
  householdId: string;
  viewerId: string;
  isAdmin: boolean;
  /** Current members, the viewer first (named "Du"). */
  people: { id: string; name: string; avatar: Avatar }[];
  /** Names of former members, for blocks they held in past rounds. */
  formerNames: Record<string, string>;
  running: PlanRound | null;
  upcoming: PlanRoundsChunk;
  /** Past rounds exist; they load only when pulled for at the top. */
  hasPast: boolean;
};

/** A round in the shape the client shows; months outside the current year carry the year. */
export function toPlanRound(round: PlanRoundView, timezone: string, now = new Date()): PlanRound {
  const last = lastDayOf(round.endsAt, timezone);
  const start = isoDay(round.startsAt, timezone);
  return {
    key: round.key,
    startsAt: round.startsAt.toISOString(),
    phase: round.phase,
    title: round.number === null ? de.plan.pausedRound : de.plan.round(round.number),
    period: de.plan.period(formatDay(round.startsAt, timezone), formatDay(last, timezone)),
    tiles: [formatDayTile(round.startsAt, timezone), formatDayTile(last, timezone)],
    month: {
      key: start.slice(0, 7),
      label: formatMonth(round.startsAt, timezone, start.slice(0, 4) !== isoDay(now, timezone).slice(0, 4)),
    },
    pauseDay: round.day,
    paused: round.paused,
    householdPause: round.householdPause,
    pausedUserIds: round.pausedUserIds,
    memberIds: round.memberIds,
    blocks: round.blocks,
  };
}

/** Columns of the plan: current members, the viewer first. */
export function planPeople(people: Person[], viewerId: string): Pick<PlanModel, "people" | "formerNames"> {
  const members = people
    .filter((p) => p.role !== null)
    .sort((a, b) => Number(b.userId === viewerId) - Number(a.userId === viewerId));
  return {
    people: members.map((p) => ({
      id: p.userId,
      name: p.userId === viewerId ? de.plan.you : p.name,
      avatar: p.avatar,
    })),
    formerNames: Object.fromEntries(people.filter((p) => p.role === null).map((p) => [p.userId, p.name])),
  };
}
