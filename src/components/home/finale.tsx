"use client";

import { useEffect, useRef } from "react";
import { de } from "@/i18n/de";

const COLORS = ["#ffffff", "#fde68a", "#f9a8d4", "#a5f3fc", "#fbbf24", "#c4b5fd"];
const RAIN = Array.from({ length: 46 }, (_, i) => ({
  x: (i * 23 + 4) % 100,
  color: COLORS[i % 6],
  w: 6 + (i % 3) * 2,
  h: 10 + (i % 4) * 2,
  delay: (i * 137) % 2400,
  duration: 2300 + ((i * 71) % 1700),
  kind: i % 2 ? "fall-a" : "fall-b",
}));

/** Full-screen reward once all of the viewer's tasks of the round are done. */
export function Finale({ roundNumber, onClose }: { roundNumber: number; onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="finale-title"
      className="finale fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-accent p-8 text-center text-accent-contrast"
    >
      <div className="rain pointer-events-none absolute inset-0" aria-hidden>
        {RAIN.map((p, i) => (
          <i
            key={i}
            className={p.kind}
            style={{
              left: `${p.x}%`,
              width: p.w,
              height: p.h,
              background: p.color,
              animationDelay: `${p.delay}ms`,
              animationDuration: `${p.duration}ms`,
            }}
          />
        ))}
      </div>
      <svg className="finale-badge relative" viewBox="0 0 120 120" width="132" height="132" aria-hidden>
        <circle cx="60" cy="60" r="52" fill="currentColor" opacity="0.12" />
        <circle
          className="draw-circle"
          cx="60"
          cy="60"
          r="52"
          fill="none"
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
          transform="rotate(-90 60 60)"
        />
        <path
          className="draw-check"
          d="M38 62 54 78 84 46"
          fill="none"
          stroke="currentColor"
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <h2 id="finale-title" className="rise-1 relative mb-2 mt-6 text-[32px] font-extrabold leading-tight">
        {de.home.finaleTitle}
      </h2>
      <p className="rise-2 relative max-w-[280px] text-base leading-normal opacity-90">{de.home.finaleText(roundNumber)}</p>
      <button
        ref={button}
        type="button"
        onClick={onClose}
        className="rise-3 relative mt-8 h-12 rounded-[14px] bg-accent-contrast px-8 text-base font-extrabold text-accent"
      >
        {de.home.finaleClose}
      </button>
    </div>
  );
}
