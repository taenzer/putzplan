import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { BackIcon } from "./icons";

/** Small, dependency-free UI kit (server-safe). */

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export const buttonStyles = {
  base: "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none",
  primary: "bg-accent text-accent-contrast hover:bg-accent-strong",
  secondary: "bg-surface-muted text-text hover:bg-border",
  ghost: "text-accent hover:bg-accent-soft",
  danger: "bg-danger-soft text-danger hover:opacity-80",
  small: "px-3 py-1.5 text-xs rounded-lg",
};

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export function buttonClass(variant: ButtonVariant = "primary", small = false, extra?: string) {
  return cx(buttonStyles.base, buttonStyles[variant], small && buttonStyles.small, extra);
}

export function ButtonLink({
  variant = "primary",
  small,
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant; small?: boolean }) {
  return <Link className={buttonClass(variant, small, className)} {...props} />;
}

/** "Back" link at the top of a page outside the household area. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="-ml-1 mb-3 inline-flex h-10 items-center gap-0.5 rounded-lg pl-0.5 pr-2.5 font-semibold text-accent hover:bg-surface-muted"
    >
      <BackIcon width={20} height={20} strokeWidth={2.2} />
      {children}
    </Link>
  );
}

export function Card({
  children,
  className,
  highlight,
}: {
  children: ReactNode;
  className?: string;
  highlight?: boolean;
}) {
  return (
    <section
      className={cx(
        "rounded-2xl border bg-surface p-4 shadow-sm",
        highlight ? "border-accent" : "border-border",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <header className="mb-4">
      <h1 className="text-2xl font-bold tracking-tight">{children}</h1>
      {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
    </header>
  );
}

/**
 * Heading of a household page. Its title is shown in the top bar under the
 * household name, so here it is for screen readers only; `children` is an
 * optional intro line.
 */
export function PageIntro({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className={children ? "mb-4" : undefined}>
      <h1 className="sr-only">{title}</h1>
      {children && <p className="text-sm text-muted">{children}</p>}
    </header>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-baseline justify-between gap-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{children}</h2>
      {aside}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "warn" | "danger" | "done";
}) {
  const tones = {
    neutral: "bg-surface-muted text-muted",
    accent: "bg-accent-soft text-accent-strong",
    warn: "bg-warn-soft text-warn",
    danger: "bg-danger-soft text-danger",
    done: "bg-accent-soft text-done",
  };
  return (
    <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", tones[tone])}>
      {children}
    </span>
  );
}

export function Notice({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "warn" | "accent" }) {
  const tones = {
    neutral: "bg-surface-muted text-text",
    warn: "bg-warn-soft text-warn",
    accent: "bg-accent-soft text-accent-strong",
  };
  return <p className={cx("rounded-xl px-4 py-3 text-sm", tones[tone])}>{children}</p>;
}

export function ProgressBar({ done, total }: { done: number; total: number }) {
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted" aria-hidden>
      <div className={cx("h-full rounded-full", pct === 100 ? "bg-done" : "bg-accent")} style={{ width: `${pct}%` }} />
    </div>
  );
}

export const inputClass =
  "w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-soft";

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}
