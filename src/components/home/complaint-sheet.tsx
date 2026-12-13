"use client";

import { useState, useTransition } from "react";
import { de } from "@/i18n/de";
import { Sheet } from "../sheet";
import { cx, inputClass } from "../ui";
import { SheetHeader } from "./bits";

/** Complaint about someone else's check-off, with a mandatory reason (SPEC §9). */
export function ComplaintSheet({
  itemName,
  doneBy,
  onSubmit,
  onClose,
}: {
  itemName: string;
  doneBy: string;
  /** Files the complaint; resolves to an error message or null. */
  onSubmit: (reason: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const empty = !reason.trim();

  return (
    <Sheet label={de.complaint.title} onClose={onClose}>
      <SheetHeader title={de.complaint.title} onClose={onClose} />
      <form
        className="space-y-3.5 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (empty || pending) return;
          startTransition(async () => {
            const failed = await onSubmit(reason.trim());
            if (failed) setError(failed);
            else onClose();
          });
        }}
      >
        <p className="text-[15px] leading-normal text-muted">{de.complaint.intro(itemName, doneBy)}</p>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">{de.complaint.reasonLabel}</span>
          <textarea
            data-autofocus
            required
            rows={3}
            maxLength={280}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={de.complaint.reasonPlaceholder}
            className={cx(inputClass, "resize-none")}
          />
        </label>
        {error && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={empty || pending}
          className="h-12 w-full rounded-[14px] bg-warn text-base font-bold text-surface transition-opacity disabled:opacity-45"
        >
          {de.complaint.submit}
        </button>
      </form>
    </Sheet>
  );
}
