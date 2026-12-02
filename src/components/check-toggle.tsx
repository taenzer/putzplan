"use client";

import { useOptimistic, useState, useTransition } from "react";
import { toggleItemAction } from "@/app/h/[householdId]/actions";
import { de } from "@/i18n/de";
import { CheckIcon } from "./icons";
import { cx } from "./ui";

/**
 * Round checkbox for a leaf. Open → check off; checked by the viewer → undo.
 * Items checked by someone else are shown as done but cannot be toggled here
 * (complaints live on the block page).
 */
export function CheckToggle({
  householdId,
  itemId,
  state,
  disabled,
  label,
}: {
  householdId: string;
  itemId: string;
  state: "open" | "mine" | "other";
  disabled?: boolean;
  label: string;
}) {
  const [optimistic, setOptimistic] = useOptimistic(state);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const checked = optimistic !== "open";
  const locked = disabled || optimistic === "other";

  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={checked ? `${label}: ${de.item.undo}` : `${label}: ${de.item.check}`}
        disabled={locked || pending}
        onClick={() => {
          setError(null);
          const form = new FormData();
          form.set("householdId", householdId);
          form.set("itemId", itemId);
          form.set("mode", optimistic === "mine" ? "undo" : "check");
          startTransition(async () => {
            setOptimistic(optimistic === "mine" ? "open" : "mine");
            const result = await toggleItemAction(form);
            if (result?.error) setError(result.error);
          });
        }}
        className={cx(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition",
          checked ? "border-done bg-done text-white" : "border-border bg-surface hover:border-accent",
          locked && !checked && "opacity-50",
          optimistic === "other" && "border-muted bg-muted",
        )}
      >
        {checked && <CheckIcon width={16} height={16} strokeWidth={3} />}
      </button>
      {error && (
        <span role="alert" className="mt-1 text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
