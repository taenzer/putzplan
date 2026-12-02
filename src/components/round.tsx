import Link from "next/link";
import { dismissHintAction } from "@/app/h/[householdId]/actions";
import { de } from "@/i18n/de";
import { formatDateTime } from "@/lib/format";
import type { BlockView, ItemView } from "@/server/queries/household-view";
import { CheckToggle } from "./check-toggle";
import { ChevronIcon } from "./icons";
import { Badge, buttonClass, cx, ProgressBar } from "./ui";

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

export function BlockCard({
  block,
  ctx,
  collapsible,
  highlightMine,
}: {
  block: BlockView;
  ctx: RoundContext;
  collapsible?: boolean;
  highlightMine?: boolean;
}) {
  const href = `/h/${ctx.householdId}/b/${block.id}`;
  const header = (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="truncate text-base font-semibold">{block.name}</h3>
          {block.rejectableHandoverId && <Badge tone="warn">{de.item.handOver}</Badge>}
        </div>
        <p className="text-xs text-muted">
          {block.holderId === ctx.viewerId
            ? de.home.progress(block.done, block.total)
            : `${block.holderId ? de.home.blockHeldBy(ctx.nameOf(block.holderId)) : de.common.orphaned} · ${de.home.progress(block.done, block.total)}`}
          {block.comments.length > 0 && ` · 💬 ${block.comments.length}`}
        </p>
      </div>
      <Link href={href} className="flex items-center text-sm font-medium text-accent" aria-label={de.home.openBlock}>
        {de.home.openBlock}
        <ChevronIcon width={16} height={16} />
      </Link>
    </div>
  );
  const list = (
    <ul className="mt-2 divide-y divide-border">
      {block.items.map((item) => (
        <ItemRow key={item.id} item={item} ctx={ctx} holderId={block.holderId} roundBlockId={block.id} />
      ))}
    </ul>
  );
  const mineInside =
    highlightMine &&
    block.items.some(
      (i) => i.responsibleId === ctx.viewerId || i.subtasks.some((s) => s.responsibleId === ctx.viewerId),
    );

  return (
    <section
      className={cx(
        "rounded-2xl border bg-surface p-4 shadow-sm",
        mineInside ? "border-accent" : "border-border",
      )}
    >
      {collapsible ? (
        <details>
          <summary>{header}</summary>
          {list}
        </details>
      ) : (
        <>
          {header}
          {list}
        </>
      )}
      <div className="mt-3">
        <ProgressBar done={block.done} total={block.total} />
      </div>
    </section>
  );
}
