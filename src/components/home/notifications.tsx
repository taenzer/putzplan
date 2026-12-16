"use client";

import { useRef, useState, type PointerEvent } from "react";
import { dismissNotificationsAction } from "@/app/(household)/actions";
import { de } from "@/i18n/de";
import type { HomeNotification } from "@/lib/home-model";
import { AlertIcon, RefreshIcon, SwitchIcon, TrashIcon, UndoIcon } from "../icons";
import { cx } from "../ui";

const LOOK: Record<HomeNotification["type"], { tone: string; icon: string; Icon: typeof AlertIcon }> = {
  handover_received: { tone: "bg-accent-soft", icon: "text-accent", Icon: SwitchIcon },
  handover_rejected: { tone: "bg-warn-soft", icon: "text-warn", Icon: UndoIcon },
  complaint: { tone: "bg-warn-soft", icon: "text-warn", Icon: AlertIcon },
  round_started: { tone: "bg-accent-soft", icon: "text-accent", Icon: RefreshIcon },
  round_updated: { tone: "bg-accent-soft", icon: "text-accent", Icon: RefreshIcon },
};

/** Swipe distance that removes a notification. */
const THRESHOLD = 90;

/**
 * Unread notifications on the home screen (SPEC §14). Swipe a row sideways to
 * remove it, tap it to open the block it is about; both mark it as read.
 */
export function Notifications({
  householdId,
  items,
  onOpen,
}: {
  householdId: string;
  items: HomeNotification[];
  /** Opens the block of the running round a notification is about. */
  onOpen?: (roundBlockId: string) => void;
}) {
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [leaving, setLeaving] = useState<Record<string, 1 | -1>>({});
  const [swipe, setSwipe] = useState<{ id: string; dx: number } | null>(null);
  const drag = useRef<{ id: string; x0: number; dx: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  const shown = items.filter((n) => !gone.has(n.id));
  const remaining = shown.filter((n) => !leaving[n.id]);
  if (shown.length === 0) return null;

  function remove(ids: string[], dir: 1 | -1) {
    if (ids.length === 0) return;
    setLeaving((l) => ({ ...l, ...Object.fromEntries(ids.map((id) => [id, dir])) }));
    setSwipe(null);
    window.setTimeout(() => setGone((g) => new Set([...g, ...ids])), 380);
    void dismissNotificationsAction(householdId, ids);
  }

  return (
    <section aria-labelledby="notifications-title" className="flex flex-col gap-2">
      <div className="-my-1.5 flex items-center gap-2">
        <h2 id="notifications-title" className="text-[15px] font-bold">
          {de.notifications.title}
        </h2>
        <span
          aria-hidden
          className="tabular inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 text-xs font-bold text-danger-contrast"
        >
          {remaining.length}
        </span>
        <span className="sr-only">{de.notifications.count(remaining.length)}</span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => remove(remaining.map((n) => n.id), -1)}
          className="h-11 px-1 text-[13px] font-bold text-accent hover:text-accent-strong"
        >
          {de.notifications.clearAll}
        </button>
      </div>

      {shown.map((n) => {
        const look = LOOK[n.type];
        const dir = leaving[n.id];
        const dragging = swipe?.id === n.id;
        const dx = dragging ? swipe.dx : 0;
        const handlers = {
          onPointerDown(event: PointerEvent<HTMLButtonElement>) {
            if (event.button !== 0) return;
            drag.current = { id: n.id, x0: event.clientX, dx: 0, moved: false };
            event.currentTarget.setPointerCapture(event.pointerId);
          },
          onPointerMove(event: PointerEvent<HTMLButtonElement>) {
            const d = drag.current;
            if (!d || d.id !== n.id) return;
            d.dx = event.clientX - d.x0;
            if (Math.abs(d.dx) > 6) d.moved = true;
            if (d.moved) setSwipe({ id: n.id, dx: d.dx });
          },
          onPointerUp() {
            const d = drag.current;
            drag.current = null;
            if (!d || d.id !== n.id) return;
            suppressClick.current = d.moved;
            if (Math.abs(d.dx) > THRESHOLD) remove([n.id], d.dx > 0 ? 1 : -1);
            else setSwipe(null);
          },
          onPointerCancel() {
            drag.current = null;
            setSwipe(null);
          },
        };
        return (
          <div
            key={n.id}
            className="relative overflow-hidden rounded-[14px]"
            style={{
              maxHeight: dir ? 0 : 240,
              opacity: dir ? 0 : 1,
              transition: "max-height .25s ease .12s, opacity .2s ease .1s",
            }}
          >
            <div
              aria-hidden
              className={cx(
                "absolute inset-0 flex items-center gap-1.5 bg-danger px-[18px] text-[13px] font-bold text-danger-contrast",
                dx > 0 ? "justify-start" : "justify-end",
              )}
              style={{ opacity: dir ? 1 : Math.min(1, Math.abs(dx) / 60) }}
            >
              <TrashIcon width={18} height={18} strokeWidth={2.2} />
              {de.notifications.remove}
            </div>
            <button
              type="button"
              {...handlers}
              onClick={() => {
                if (suppressClick.current) {
                  suppressClick.current = false;
                  return;
                }
                if (n.roundBlockId && onOpen) onOpen(n.roundBlockId);
                remove([n.id], -1);
              }}
              title={de.notifications.swipeHint}
              className={cx(
                "relative flex w-full touch-pan-y select-none items-center gap-3 rounded-[14px] px-3 py-2.5 text-left",
                look.tone,
              )}
              style={{
                transform: `translateX(${dir ? dir * 480 : dx}px)`,
                transition: dragging ? "none" : "transform .28s cubic-bezier(.2,.8,.2,1)",
              }}
            >
              <span className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface", look.icon)}>
                <look.Icon width={17} height={17} strokeWidth={2.2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm leading-snug">{n.text}</span>
                {n.reason && <span className="mt-0.5 line-clamp-2 block text-[13px] text-muted">„{n.reason}“</span>}
                <span className="mt-px block text-xs text-muted">{n.time}</span>
              </span>
            </button>
          </div>
        );
      })}
    </section>
  );
}
