"use client";

import { useState, useTransition } from "react";
import { de } from "@/i18n/de";
import { Sheet } from "../sheet";
import { cx, inputClass, Notice } from "../ui";
import { SheetHeader } from "./bits";

/** Hand over a block, task or subtask with a mandatory reason (SPEC §10). */
export function HandoverSheet({
  what,
  targets,
  defaultTo,
  defaultReason = "",
  onSubmit,
  onClose,
}: {
  what: string;
  targets: { userId: string; name: string }[];
  defaultTo?: string;
  defaultReason?: string;
  /** Hands it over; resolves to an error message or null. */
  onSubmit: (toUserId: string, reason: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [to, setTo] = useState(defaultTo && targets.some((t) => t.userId === defaultTo) ? defaultTo : (targets[0]?.userId ?? ""));
  const [reason, setReason] = useState(defaultReason);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ready = !!to && !!reason.trim();

  return (
    <Sheet label={de.handover.title} onClose={onClose}>
      <SheetHeader title={de.handover.title} sub={what} onClose={onClose} />
      {targets.length === 0 ? (
        <div className="pb-2">
          <Notice>{de.handover.noTargets}</Notice>
        </div>
      ) : (
        <form
          className="space-y-4 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready || pending) return;
            startTransition(async () => {
              const failed = await onSubmit(to, reason.trim());
              if (failed) setError(failed);
              else onClose();
            });
          }}
        >
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">{de.handover.toLabel}</legend>
            <div className="flex flex-wrap gap-2">
              {targets.map((t) => (
                <label
                  key={t.userId}
                  className={cx(
                    "inline-flex h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft",
                    to === t.userId
                      ? "border-accent bg-accent text-accent-contrast"
                      : "border-border bg-surface text-text hover:border-accent",
                  )}
                >
                  <input
                    type="radio"
                    name="toUserId"
                    value={t.userId}
                    checked={to === t.userId}
                    onChange={() => setTo(t.userId)}
                    className="sr-only"
                  />
                  {t.name}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">{de.handover.reasonLabel}</span>
            <textarea
              required
              rows={3}
              maxLength={280}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={de.handover.reasonPlaceholder}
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
            disabled={!ready || pending}
            className="h-12 w-full rounded-[14px] bg-accent text-base font-bold text-accent-contrast transition-opacity disabled:opacity-45"
          >
            {de.handover.submit}
          </button>
        </form>
      )}
    </Sheet>
  );
}

/** Reject a handover to oneself, reason optional (SPEC §10). */
export function RejectSheet({
  what,
  info,
  onSubmit,
  onClose,
}: {
  what: string;
  /** Who handed it over and why. */
  info: string;
  onSubmit: (reason: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <Sheet label={de.handover.rejectTitle} onClose={onClose}>
      <SheetHeader title={de.handover.rejectTitle} sub={what} onClose={onClose} />
      <form
        className="space-y-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          startTransition(async () => {
            const failed = await onSubmit(reason.trim());
            if (failed) setError(failed);
            else onClose();
          });
        }}
      >
        <Notice>{info}</Notice>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">{de.handover.rejectReasonLabel}</span>
          <textarea
            rows={2}
            maxLength={280}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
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
          disabled={pending}
          className="h-12 w-full rounded-[14px] bg-danger-soft text-base font-bold text-danger transition-opacity disabled:opacity-45"
        >
          {de.handover.rejectSubmit}
        </button>
      </form>
    </Sheet>
  );
}
