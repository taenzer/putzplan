import { completionRate } from "@/domain/recap";
import { de } from "@/i18n/de";
import { formatDay, lastDayOf } from "@/lib/format";
import type { RecapView } from "@/server/queries/household-view";
import { Badge } from "./ui";

/** Recap of the previous round (SPEC §13). Collapsible, open by default. */
export function RecapCard({
  recap,
  timezone,
  nameOf,
}: {
  recap: RecapView;
  timezone: string;
  nameOf: (userId: string | null) => string;
}) {
  const period = `${formatDay(recap.startsAt, timezone)} – ${formatDay(lastDayOf(recap.endsAt, timezone), timezone)}`;
  return (
    <details open className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <summary className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{de.recap.title}</h2>
        <span className="text-xs text-muted">{period}</span>
      </summary>

      {recap.paused ? (
        <p className="mt-3 text-sm text-muted">{de.recap.paused}</p>
      ) : (
        <div className="mt-3 space-y-4 text-sm">
          <ul className="space-y-1.5">
            {recap.members.map((m) => {
              const rate = completionRate(m);
              return (
                <li key={m.userId} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">{nameOf(m.userId)}</span>
                  {m.doneForOthers > 0 && <Badge tone="accent">{de.recap.doneForOthers(m.doneForOthers)}</Badge>}
                  {m.paused ? (
                    <Badge>{de.recap.pausedMember}</Badge>
                  ) : (
                    <Badge tone={rate === null ? "neutral" : rate === 100 ? "done" : rate >= 50 ? "warn" : "danger"}>
                      {rate === null ? de.recap.nothingResponsible : `${rate} %`}
                    </Badge>
                  )}
                </li>
              );
            })}
          </ul>

          <div>
            <h3 className="mb-1 font-medium">{de.recap.notDone}</h3>
            {recap.notDone.length === 0 ? (
              <p className="text-done">{de.recap.allDone}</p>
            ) : (
              <ul className="space-y-0.5">
                {recap.notDone.map((n) => (
                  <li key={n.leafId}>
                    <span className="text-muted">{n.path.slice(0, -1).join(" › ")} › </span>
                    {n.path.at(-1)} – <strong>{n.responsibleId ? nameOf(n.responsibleId) : de.common.orphaned}</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {recap.takeovers.length > 0 && (
            <div>
              <h3 className="mb-1 font-medium">{de.recap.takeovers}</h3>
              <ul className="space-y-0.5">
                {recap.takeovers.map((t) => (
                  <li key={t.leafId}>
                    {t.path.at(-1)} – {de.recap.takeover(nameOf(t.doneBy), t.for ? nameOf(t.for) : de.common.nobody)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {recap.handovers.length > 0 && (
            <div>
              <h3 className="mb-1 font-medium">{de.recap.handovers}</h3>
              <ul className="space-y-1">
                {recap.handovers.map((h) => (
                  <li key={h.id}>
                    <span className="font-medium">{h.itemName ?? h.blockName}</span>: {de.recap.handover(nameOf(h.from), nameOf(h.to))}
                    {h.rejected && <> · <Badge tone="warn">{de.recap.rejected}</Badge></>}
                    <br />
                    <span className="text-muted">„{h.reason}“</span>
                    {h.rejectReason && <span className="text-muted"> – „{h.rejectReason}“</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {recap.complaints.length > 0 && (
            <div>
              <h3 className="mb-1 font-medium">{de.recap.complaints}</h3>
              <ul className="space-y-1">
                {recap.complaints.map((c, i) => (
                  <li key={i}>
                    {c.path.at(-1)} – {de.recap.complaint(nameOf(c.by))}
                    <br />
                    <span className="text-muted">„{c.reason}“</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </details>
  );
}
