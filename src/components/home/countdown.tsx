"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { de } from "@/i18n/de";
import { ClockIcon } from "../icons";
import { cx } from "../ui";

const DAY = 24 * 60 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Time left in the round: whole days while at least one day is left, then a
 * ticking hh:mm:ss. Its colour shows the urgency; once everything is done it
 * turns neutral.
 */
export function Countdown({ endsAt, renderedAt, allDone }: { endsAt: number; renderedAt: number; allDone: boolean }) {
  const router = useRouter();
  // Start from the server's clock so the first render matches the server's HTML.
  const [now, setNow] = useState(renderedAt);
  const left = Math.max(0, endsAt - now);
  const underDay = left < DAY;

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, underDay ? 1000 : 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [underDay]);

  const over = left === 0;
  useEffect(() => {
    // The round is over: load the next one.
    if (over) router.refresh();
  }, [over, router]);

  const seconds = Math.floor(left / 1000);
  const text = underDay
    ? `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`
    : de.home.daysLeft(Math.floor(left / DAY));
  const tone = allDone
    ? "bg-surface-muted text-muted"
    : left >= 3 * DAY
      ? "bg-accent-soft text-accent-strong"
      : left >= DAY
        ? "bg-warn-soft text-warn-strong"
        : "urgent bg-danger-soft text-danger";

  return (
    <span
      className={cx(
        "tabular inline-flex items-center gap-1 rounded-full px-[9px] py-[3px] text-[13px] font-bold transition-colors duration-400",
        tone,
      )}
    >
      <ClockIcon width={15} height={15} strokeWidth={2.2} />
      <span className="sr-only">{de.home.timeLeftLabel(text)}</span>
      <span aria-hidden>{text}</span>
    </span>
  );
}
