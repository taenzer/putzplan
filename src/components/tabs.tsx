"use client";

import { useId, type KeyboardEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { cx } from "./ui";

export type TabItem = { id: string; label: ReactNode; content: ReactNode };

/**
 * Segmented tabs. All panels are rendered on the server, so switching is
 * instant. The active tab lives in the `?<param>=` query parameter, so links,
 * reloads and redirects can point at a specific tab; the first tab is the
 * default and keeps the URL clean.
 */
export function Tabs({ tabs, label, param = "tab" }: { tabs: TabItem[]; label: string; param?: string }) {
  const searchParams = useSearchParams();
  const prefix = useId();
  const requested = searchParams.get(param);
  const active = tabs.find((t) => t.id === requested)?.id ?? tabs[0].id;

  function select(id: string) {
    const url = new URL(window.location.href);
    if (id === tabs[0].id) url.searchParams.delete(param);
    else url.searchParams.set(param, id);
    window.history.replaceState(null, "", url);
  }

  // Arrow keys move between tabs (WAI-ARIA tabs pattern).
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = tabs[(index + delta + tabs.length) % tabs.length];
    select(next.id);
    document.getElementById(`${prefix}-tab-${next.id}`)?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        className="mb-4 flex gap-1 rounded-xl bg-surface-muted p-1"
      >
        {tabs.map((tab, i) => {
          const selected = tab.id === active;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`${prefix}-tab-${tab.id}`}
              aria-controls={`${prefix}-panel-${tab.id}`}
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(tab.id)}
              onKeyDown={(event) => onKeyDown(event, i)}
              className={cx(
                "flex-auto whitespace-nowrap rounded-lg px-2 py-2 text-sm font-semibold transition",
                selected ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${prefix}-panel-${tab.id}`}
          aria-labelledby={`${prefix}-tab-${tab.id}`}
          hidden={tab.id !== active}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
