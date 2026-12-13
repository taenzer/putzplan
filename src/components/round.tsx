import Link from "next/link";
import { dismissHintAction } from "@/app/h/[householdId]/actions";
import { de } from "@/i18n/de";
import { formatDateTime } from "@/lib/format";
import type { ItemView } from "@/server/queries/household-view";
import { CheckToggle } from "./check-toggle";
import { buttonClass, cx } from "./ui";

/** Shared rendering context for round views. */
export interface RoundContext {
  householdId: string;
  viewerId: string;
  timezone: string;
  active: boolean;
  nameOf: (userId: string | null) => string;
}

function itemState(item: ItemView, viewerId: string): "open" | "mine" | "other" {
  if (!item.completedAt) return "open";
  return item.completedBy === viewerId ? "mine" : "other";
}

function ItemMeta({ item, ctx, holderId }: { item: ItemView; ctx: RoundContext; holderId: string | null }) {
  const parts: string[] = [];
  if (item.completedAt && item.isLeaf) {
    parts.push(de.item.doneBy(ctx.nameOf(item.completedBy), formatDateTime(item.completedAt, ctx.timezone)));
  } else if (item.completedAt) {
    parts.push(de.item.doneAt(formatDateTime(item.completedAt, ctx.timezone)));
  }
  if (item.responsibleId !== holderId) {
    parts.push(item.responsibleId ? de.item.responsible(ctx.nameOf(item.responsibleId)) : de.common.orphaned);
  }
  if (item.intervalRounds && item.intervalRounds > 1) parts.push(de.item.every(item.intervalRounds));
  if (parts.length === 0) return null;
  return <p className="text-xs text-muted">{parts.join(" · ")}</p>;
}

export function ItemRow({
  item,
  ctx,
  holderId,
  showActions,
  roundBlockId,
}: {
  item: ItemView;
  ctx: RoundContext;
  holderId: string | null;
  showActions?: boolean;
  roundBlockId: string;
}) {
  const base = `/h/${ctx.householdId}`;
  const mine = item.responsibleId === ctx.viewerId;
  const canHandOver = ctx.active && mine && !item.completedAt;
  const canComplain = ctx.active && item.isLeaf && !!item.completedAt && item.completedBy !== ctx.viewerId;
  const returnTo = `${base}/b/${roundBlockId}`;

  return (
    <li className="py-2">
      <div className="flex items-start gap-3">
        {item.isLeaf ? (
          <CheckToggle
            householdId={ctx.householdId}
            itemId={item.id}
            state={itemState(item, ctx.viewerId)}
            disabled={!ctx.active}
            label={item.name}
          />
        ) : (
          <span
            className={cx(
              "mt-1 h-5 w-5 shrink-0 rounded-md border-2",
              item.completedAt ? "border-done bg-done" : "border-border",
            )}
            aria-hidden
          />
        )}
        <div className="min-w-0 flex-1">
          <p className={cx("font-medium leading-7", item.completedAt && "text-muted line-through decoration-1")}>
            {item.name}
          </p>
          {item.description && (
            <p
              className={cx(
                "whitespace-pre-line break-words text-sm leading-snug text-muted",
                // Compact lists (home screen) keep it short; the block page shows all of it.
                !showActions && "line-clamp-2",
              )}
            >
              {item.description}
            </p>
          )}
          <ItemMeta item={item} ctx={ctx} holderId={holderId} />
          {showActions && (canHandOver || canComplain || item.rejectableHandoverId) && (
            <div className="mt-1 flex flex-wrap gap-2">
              {canHandOver && (
                <Link
                  className={buttonClass("ghost", true)}
                  href={`${base}/handover?block=${roundBlockId}&item=${item.id}&returnTo=${encodeURIComponent(returnTo)}`}
                >
                  {de.item.handOver}
                </Link>
              )}
              {canComplain && (
                <Link
                  className={buttonClass("ghost", true)}
                  href={`${base}/complain/${item.id}?returnTo=${encodeURIComponent(returnTo)}`}
                >
                  {de.item.complain}
                </Link>
              )}
              {item.rejectableHandoverId && ctx.active && (
                <Link className={buttonClass("ghost", true)} href={`${base}/reject/${item.rejectableHandoverId}`}>
                  {de.item.reject}
                </Link>
              )}
            </div>
          )}
          {item.hint && ctx.active && (
            <div className="mt-2 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
              <p>
                {de.item.hint(item.hint.streak, ctx.nameOf(item.hint.suggestedUserId), item.hint.roundsAgo)}
              </p>
              <div className="mt-1 flex gap-2">
                <Link
                  className={buttonClass("secondary", true)}
                  href={`${base}/handover?block=${roundBlockId}&item=${item.id}&to=${item.hint.suggestedUserId}&reason=${encodeURIComponent(
                    de.item.hintReason(item.hint.streak, ctx.nameOf(item.hint.suggestedUserId), item.hint.roundsAgo),
                  )}`}
                >
                  {de.item.hintAction}
                </Link>
                <form action={dismissHintAction}>
                  <input type="hidden" name="householdId" value={ctx.householdId} />
                  <input type="hidden" name="itemId" value={item.id} />
                  <button type="submit" className={buttonClass("ghost", true)}>
                    {de.item.hintDismiss}
                  </button>
                </form>
              </div>
            </div>
          )}
          {item.subtasks.length > 0 && (
            <ul className="mt-1 border-l-2 border-border pl-3">
              {item.subtasks.map((sub) => (
                <ItemRow
                  key={sub.id}
                  item={sub}
                  ctx={ctx}
                  holderId={item.responsibleId}
                  showActions={showActions}
                  roundBlockId={roundBlockId}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </li>
  );
}
