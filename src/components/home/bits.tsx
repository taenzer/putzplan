import type { ReactNode } from "react";
import { de } from "@/i18n/de";
import type { Avatar } from "@/lib/avatar";
import { AvatarCircle } from "../avatar";
import { CloseIcon, CommentIcon } from "../icons";
import { cx } from "../ui";

/** Small building blocks of the home screen. Pure markup, used by its client components. */

const CONFETTI = ["#0f766e", "#2dd4bf", "#f59e0b", "#f43f5e", "#6366f1", "#facc15"];
const SMALL_BURST = Array.from({ length: 12 }, (_, i) => ({
  angle: i * 30 + (i % 2 ? 9 : -9),
  color: CONFETTI[i % 6],
  delay: (i % 3) * 25,
}));
const BIG_BURST = Array.from({ length: 22 }, (_, i) => ({
  angle: Math.round(i * 16.4 + (i % 2 ? 6 : -6)),
  color: CONFETTI[(i + 2) % 6],
  delay: (i % 4) * 30,
}));

/** Confetti bursting out of the centre of the parent (which must be positioned). */
export function Confetti({ big }: { big?: boolean }) {
  return (
    <>
      {(big ? BIG_BURST : SMALL_BURST).map((p, i) => (
        <span key={i} aria-hidden className={cx("confetti", big && "far")} style={{ transform: `rotate(${p.angle}deg)` }}>
          <i style={{ background: p.color, animationDelay: `${p.delay}ms` }} />
        </span>
      ))}
    </>
  );
}

/** Progress ring: done part in the accent, complained part in yellow right after it. */
export function Ring({ done, flagged, total, small }: { done: number; flagged: number; total: number; small?: boolean }) {
  const box = small ? 30 : 48;
  const r = small ? 12 : 20;
  const width = small ? 3.5 : 5;
  const c = 2 * Math.PI * r;
  const mid = box / 2;
  const frac = total ? done / total : 0;
  const flagFrac = total ? flagged / total : 0;
  return (
    <svg viewBox={`0 0 ${box} ${box}`} width={box} height={box} aria-hidden>
      <circle cx={mid} cy={mid} r={r} fill="none" className="stroke-border" strokeWidth={width} />
      {flagged > 0 && (
        <circle
          cx={mid}
          cy={mid}
          r={r}
          fill="none"
          className="stroke-flag"
          strokeWidth={width}
          strokeDasharray={`${(c * flagFrac).toFixed(2)} ${c.toFixed(2)}`}
          transform={`rotate(${(-90 + 360 * frac).toFixed(1)} ${mid} ${mid})`}
        />
      )}
      <circle
        cx={mid}
        cy={mid}
        r={r}
        fill="none"
        className="ring-fg stroke-accent"
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={c.toFixed(2)}
        strokeDashoffset={(c * (1 - frac)).toFixed(2)}
        transform={`rotate(-90 ${mid} ${mid})`}
        opacity={done > 0 ? 1 : 0}
      />
    </svg>
  );
}

/** Small pie for a task with subtasks; filled with a check when complete. `small` fits the others' rows. */
export function Pie({ done, total, small }: { done: number; total: number; small?: boolean }) {
  const box = small ? 18 : 26;
  const mid = box / 2;
  const r = small ? 7.5 : 11;
  const width = small ? 2.5 : 3;
  const c = 2 * Math.PI * r;
  const complete = total > 0 && done === total;
  return (
    <span className="relative shrink-0" style={{ width: box, height: box }}>
      <svg viewBox={`0 0 ${box} ${box}`} width={box} height={box} aria-hidden>
        <circle cx={mid} cy={mid} r={r} className={cx("stroke-border", complete ? "fill-accent" : "fill-surface")} strokeWidth={width} />
        <circle
          cx={mid}
          cy={mid}
          r={r}
          fill="none"
          className="ring-fg stroke-accent"
          strokeWidth={width}
          strokeLinecap="round"
          strokeDasharray={c.toFixed(2)}
          strokeDashoffset={(c * (1 - (total ? done / total : 0))).toFixed(2)}
          transform={`rotate(-90 ${mid} ${mid})`}
          opacity={done > 0 ? 1 : 0}
        />
      </svg>
      {complete && (
        <span className="absolute inset-0 flex items-center justify-center text-accent-contrast">
          <CheckMark size={small ? 11 : 15} />
        </span>
      )}
    </span>
  );
}

function CheckMark({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5 10 17 19 7.5" />
    </svg>
  );
}

export type CheckState = "open" | "mine" | "other";

const CIRCLE = {
  lg: { px: 26, box: "h-[26px] w-[26px] border-2", check: 16 },
  md: { px: 20, box: "h-5 w-5 border-2", check: 12 },
  sm: { px: 18, box: "h-[18px] w-[18px] border-[1.5px]", check: 11 },
};

/** Check circle of a leaf: open, checked by me, or checked by someone else (their avatar). */
export function CheckCircle({
  state,
  size,
  by,
  complained,
  burst,
}: {
  state: CheckState;
  size: keyof typeof CIRCLE;
  /** Who checked it off, for "other". */
  by?: Avatar;
  complained?: boolean;
  /** Changes on every check-off to replay the confetti. */
  burst?: number;
}) {
  const s = CIRCLE[size];
  if (state === "other" && by) {
    return (
      <span className={cx("relative flex shrink-0", !!burst && "check-pop")} key={burst}>
        <AvatarCircle avatar={by} size={s.px} />
        {burst ? <Confetti /> : null}
      </span>
    );
  }
  return (
    <span
      className={cx(
        "relative flex shrink-0 items-center justify-center rounded-full transition-colors",
        s.box,
        !!burst && "check-pop",
        state === "mine" && "border-accent bg-accent text-accent-contrast",
        state === "other" && "border-accent-muted bg-accent-soft text-accent-strong",
        state === "open" && (complained ? "border-flag bg-surface" : "border-muted/45 bg-surface"),
      )}
      key={burst}
    >
      {state === "mine" && <CheckMark size={s.check} />}
      {burst ? <Confetti /> : null}
    </span>
  );
}

export function ComplainedTag({ small }: { small?: boolean }) {
  return small ? (
    <span className="shrink-0 text-[11px] font-semibold text-warn-strong">{de.item.complained}</span>
  ) : (
    <span className="mt-[3px] shrink-0 rounded-lg bg-warn-soft px-[7px] py-[3px] text-xs font-semibold text-warn-strong">
      {de.item.complained}
    </span>
  );
}

/** ⓘ toggle for an item's description. */
export function InfoButton({
  open,
  onClick,
  small,
  className,
}: {
  open: boolean;
  onClick: () => void;
  /** Fits the compact subtask rows. */
  small?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-label={de.item.description}
      className={cx(
        "flex w-9 shrink-0 items-center justify-center",
        small ? "h-9" : "h-11",
        open ? "text-accent" : "text-muted/70 hover:text-muted",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="9" fill={open ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" />
        <path d="M12 11v5.5M12 7.6v.1" className={open ? "stroke-surface" : "stroke-current"} strokeWidth="2.3" />
      </svg>
    </button>
  );
}

export function Description({ children, indent }: { children: ReactNode; indent: "lg" | "md" }) {
  return (
    <div
      className={cx(
        "slide-in -mt-0.5 mb-2 mr-9 whitespace-pre-line break-words rounded-[10px] bg-surface-muted px-2.5 py-2 text-[13px] leading-relaxed text-muted",
        indent === "lg" ? "ml-[38px]" : "ml-[30px]",
      )}
    >
      {children}
    </div>
  );
}

/** Small comments badge, placed left of a card's expand chevron. */
export function CommentBadge({
  count,
  label,
  onClick,
  onMuted,
  className,
}: {
  count: number;
  label: string;
  onClick: () => void;
  /** On the grey "others" background the filled badge is white. */
  onMuted?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cx("absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center", className)}
    >
      <span
        className={cx(
          "tabular inline-flex h-[22px] items-center gap-[3px] rounded-[11px] border px-[7px] text-xs font-bold",
          count === 0
            ? "border-border text-muted/80"
            : onMuted
              ? "border-surface bg-surface text-text/75"
              : "border-surface-muted bg-surface-muted text-text/75",
        )}
      >
        <CommentIcon width={13} height={13} strokeWidth={2.3} />
        {count > 0 && count}
      </span>
    </button>
  );
}

export function ChevronDown({ open, size = 20 }: { open: boolean; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cx("shrink-0 text-muted transition-transform duration-250", open && "rotate-180")}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

/** Title row of the home screen's bottom sheets. */
export function SheetHeader({ title, sub, onClose }: { title: string; sub?: string; onClose: () => void }) {
  return (
    <div className="flex items-start gap-2 pb-2">
      <div className="min-w-0 flex-1 py-1">
        <h2 className="text-lg font-bold leading-tight">{title}</h2>
        {sub && <p className="mt-px text-sm text-muted">{sub}</p>}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={de.common.close}
        className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-muted"
      >
        <CloseIcon width={20} height={20} strokeWidth={2.2} />
      </button>
    </div>
  );
}
