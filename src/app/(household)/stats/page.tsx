import type { Metadata } from "next";
import Link from "next/link";
import { AvatarCircle } from "@/components/avatar";
import { Confetti } from "@/components/home/bits";
import { cx, Notice, PageIntro, SectionTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { formatShortDay, lastDayOf } from "@/lib/format";
import { getDb } from "@/server/db";
import { loadStats, type StatsView } from "@/server/queries/stats";
import { getHousehold } from "@/server/services/households";
import { requireActiveHousehold } from "@/server/session";

export const metadata: Metadata = { title: de.stats.title };

/** "Letzte 4 Runden" looks at this many closed rounds. */
const LAST_ROUNDS = 4;

type Row = StatsView["members"][number];
type Column = keyof typeof de.stats.columns;
/** Table columns after the name, in order. */
const COLUMNS: Column[] = [
  "rank",
  "rate",
  "assigned",
  "done",
  "doneByOthers",
  "expired",
  "helped",
  "complainedAbout",
  "complaintsFiled",
  "handedOver",
  "received",
  "rejected",
  "comments",
  "rounds",
];

/**
 * Statistics (SPEC §13a): a podium of the best completion rates over the
 * closed rounds, a few highlights and a table with all numbers per member.
 */
export default async function StatsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { householdId, user } = await requireActiveHousehold("/stats");
  const range = (await searchParams).range === "last" ? "last" : "all";
  const db = getDb();
  const [household, stats] = await Promise.all([
    getHousehold(db, householdId),
    loadStats(db, householdId, range === "last" ? LAST_ROUNDS : null),
  ]);
  const tz = household.timezone;
  const ranked = stats.members.filter((m) => m.rank !== null).sort((a, b) => a.rank! - b.rank!);
  const unranked = stats.members.filter((m) => m.rank === null);

  return (
    <>
      <PageIntro title={de.stats.title} />
      <nav aria-label={de.stats.rangeLabel} className="flex rounded-xl bg-surface-muted p-1">
        {(["all", "last"] as const).map((r) => (
          <Link
            key={r}
            href={r === "all" ? "/stats" : "/stats?range=last"}
            aria-current={r === range ? "page" : undefined}
            className={cx(
              "flex min-h-10 flex-1 items-center justify-center rounded-lg text-sm font-semibold",
              r === range ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text",
            )}
          >
            {de.stats.ranges[r]}
          </Link>
        ))}
      </nav>

      {stats.roundCount === 0 || !stats.from || !stats.to ? (
        <div className="mt-4">
          <Notice>{de.stats.empty}</Notice>
        </div>
      ) : (
        <>
          <p className="mt-3 text-center text-sm text-muted">
            {de.stats.period(
              stats.roundCount,
              formatShortDay(stats.from, tz),
              formatShortDay(lastDayOf(stats.to, tz), tz),
            )}
          </p>

          {ranked.length > 0 && (
            <section aria-labelledby="ranking" className="mt-2">
              <h2 id="ranking" className="sr-only">
                {de.stats.ranking}
              </h2>
              {/* The key restarts the animation when the period changes. */}
              <Podium key={range} top={ranked.slice(0, 3)} />
              <p className="mt-3 text-center text-xs text-muted">{de.stats.rankingHint}</p>
            </section>
          )}

          <Highlights members={stats.members} />

          <SectionTitle>{de.stats.table}</SectionTitle>
          <StatsTable rows={[...ranked, ...unranked]} viewerId={user.id} />
          <p className="mt-1 text-xs text-muted sm:hidden">{de.stats.tableHint}</p>

          <details className="mt-4 rounded-xl bg-surface-muted px-4 py-3 text-sm">
            <summary className="cursor-pointer font-semibold">{de.stats.legend}</summary>
            <dl className="mt-2 space-y-1.5">
              {COLUMNS.map((c) => (
                <div key={c}>
                  <dt className="inline font-semibold">{de.stats.columns[c].short}: </dt>
                  <dd className="inline text-muted">{de.stats.columns[c].long}</dd>
                </div>
              ))}
            </dl>
          </details>
        </>
      )}
    </>
  );
}

/** Pedestal looks by place on the podium (not by rank: tied first places still stand side by side). */
const PEDESTALS = [
  {
    height: "h-28",
    tone: "bg-accent text-accent-contrast",
    avatar: 64,
    delay: 500,
  },
  {
    height: "h-20",
    tone: "bg-accent-muted text-accent-strong",
    avatar: 52,
    delay: 250,
  },
  {
    height: "h-14",
    tone: "bg-accent-soft text-accent-strong",
    avatar: 52,
    delay: 0,
  },
];

/**
 * The best three as a podium, second | first | third. The pedestals rise
 * from third to first, then everyone pops up on theirs; the winner gets
 * confetti. Without motion everything simply stands there.
 */
function Podium({ top }: { top: Row[] }) {
  return (
    <ol className="flex items-end justify-center gap-2 pt-4">
      {top.map((m, i) => {
        const p = PEDESTALS[i];
        return (
          // In reading order first, second, third; shown as second | first | third.
          <li
            key={m.userId}
            className={cx("flex w-28 min-w-0 flex-col items-center", ["order-2", "order-1", "order-3"][i])}
          >
            <span className="sr-only">{de.stats.podiumLabel(m.rank!, m.name, m.rate!)}</span>
            <div
              aria-hidden
              className={cx("podium-pop relative flex max-w-full flex-col items-center", i === 0 && "podium-confetti")}
              style={{ animationDelay: `${p.delay + 650}ms` }}
            >
              {i === 0 && <Confetti big />}
              <AvatarCircle avatar={m.avatar} size={p.avatar} className="ring-4 ring-bg" />
              <span className="mt-1.5 max-w-full truncate text-sm font-bold">{m.name}</span>
              <span className="tabular text-xs font-semibold text-muted">{de.stats.rate(m.rate!)}</span>
            </div>
            <div
              aria-hidden
              className={cx(
                "podium-rise mt-2 flex w-full items-start justify-center rounded-t-xl pt-2 text-2xl font-extrabold",
                p.height,
                p.tone,
              )}
              style={{ animationDelay: `${p.delay}ms` }}
            >
              {m.rank}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Small awards for what the ranking does not show: who helped most, who did most overall. */
function Highlights({ members }: { members: Row[] }) {
  const best = (score: (m: Row) => number) => {
    const top = Math.max(0, ...members.map(score));
    const winners = members.filter((m) => score(m) === top);
    return top > 0 && winners.length === 1 ? { member: winners[0], value: top } : null;
  };
  const items = [
    {
      title: de.stats.mostHelp,
      text: de.stats.mostHelpText,
      award: best((m) => m.helped),
    },
    {
      title: de.stats.mostDone,
      text: de.stats.mostDoneText,
      award: best((m) => m.done + m.helped),
    },
  ].filter((h) => h.award);
  if (items.length === 0) return null;
  return (
    <section aria-label={de.stats.highlights} className="mt-5 grid gap-2 sm:grid-cols-2">
      {items.map(({ title, text, award }) => (
        <div key={title} className="flex items-center gap-3 rounded-2xl border border-border bg-surface px-3.5 py-3">
          <AvatarCircle avatar={award!.member.avatar} size={36} />
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</p>
            <p className="text-sm">
              <b>{award!.member.name}</b> · {text(award!.value)}
            </p>
          </div>
        </div>
      ))}
    </section>
  );
}

function StatsTable({ rows, viewerId }: { rows: Row[]; viewerId: string }) {
  const cell = (m: Row, c: Column) =>
    c === "rank"
      ? m.rank === null
        ? de.stats.notRanked
        : de.stats.place(m.rank)
      : c === "rate"
        ? m.rate === null
          ? de.stats.notRanked
          : de.stats.rate(m.rate)
        : m[c];
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
      <table className="tabular w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted">
            <th scope="col" className="sticky left-0 z-10 bg-surface px-3 py-2.5 font-semibold">
              {de.stats.person}
            </th>
            {COLUMNS.map((c) => (
              <th
                key={c}
                scope="col"
                title={de.stats.columns[c].long}
                className="whitespace-nowrap px-3 py-2.5 text-right font-semibold"
              >
                {de.stats.columns[c].short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const self = m.userId === viewerId;
            return (
              <tr key={m.userId} className={cx("border-b border-border last:border-b-0", self && "bg-accent-faint")}>
                <th
                  scope="row"
                  className={cx(
                    "sticky left-0 z-10 px-3 py-2 text-left font-semibold",
                    self ? "bg-accent-faint" : "bg-surface",
                  )}
                >
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <AvatarCircle avatar={m.avatar} size={24} />
                    {m.name}
                    {self && <span className="font-normal text-muted">({de.stats.you})</span>}
                  </span>
                </th>
                {COLUMNS.map((c) => (
                  <td
                    key={c}
                    className={cx(
                      "whitespace-nowrap px-3 py-2 text-right",
                      (c === "rank" || c === "rate") && "font-bold",
                    )}
                  >
                    {cell(m, c)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
