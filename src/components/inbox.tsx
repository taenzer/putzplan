import Link from "next/link";
import { de } from "@/i18n/de";
import { formatDateTime } from "@/lib/format";
import type { HouseholdView } from "@/server/queries/household-view";
import { cx } from "./ui";

type Notification = HouseholdView["notifications"][number];

export function notificationText(n: Notification, nameOf: (id: string | null) => string): string {
  const p = n.payload as Record<string, string | null | undefined>;
  const what = p.itemName ? de.inbox.whatItem(p.itemName) : de.inbox.whatBlock(p.blockName ?? "");
  switch (n.type) {
    case "round_started":
      return de.inbox.roundStarted;
    case "round_updated":
      return de.inbox.roundUpdated;
    case "handover_received":
      return de.inbox.handoverReceived(nameOf(p.from ?? null), what);
    case "handover_rejected":
      return de.inbox.handoverRejected(nameOf(p.by ?? null), what);
    case "complaint":
      return de.inbox.complaint(nameOf(p.by ?? null), what);
  }
}

export function InboxList({
  items,
  timezone,
  nameOf,
  rejectable,
}: {
  items: Notification[];
  timezone: string;
  nameOf: (id: string | null) => string;
  /** Handover ids that can still be rejected by the viewer. */
  rejectable: Set<string>;
}) {
  if (items.length === 0) return <p className="text-sm text-muted">{de.inbox.empty}</p>;
  return (
    <ul className="space-y-2">
      {items.map((n) => {
        const p = n.payload as Record<string, string | undefined>;
        return (
          <li
            key={n.id}
            className={cx(
              "rounded-xl border px-3 py-2 text-sm",
              n.readAt ? "border-border bg-surface" : "border-accent bg-accent-soft/40",
            )}
          >
            <p>{notificationText(n, nameOf)}</p>
            {p.reason && <p className="text-muted">„{p.reason}“</p>}
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-xs text-muted">{formatDateTime(n.createdAt, timezone)}</span>
              {n.type === "handover_received" && p.handoverId && rejectable.has(p.handoverId) && (
                <Link href={`/reject/${p.handoverId}`} className="text-xs font-semibold text-accent">
                  {de.item.reject}
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
