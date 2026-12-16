"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/sheet";
import { buttonClass } from "@/components/ui";
import { de } from "@/i18n/de";
import type { ActionState } from "@/lib/action";
import { applyConfigNowAction } from "../actions";

/**
 * Admin only, while a round runs and blocks or tasks changed since its
 * snapshot: applies them to the running round right away (SPEC §5.3).
 */
export function ApplyNow({ householdId }: { householdId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<ActionState>(undefined);

  return (
    <div className="mb-4 rounded-xl bg-accent-soft px-4 py-3">
      <p className="text-sm text-accent-strong">{de.manage.applyNowHint}</p>
      <button
        type="button"
        disabled={pending}
        onClick={() => setConfirming(true)}
        className={buttonClass("primary", true, "mt-2.5")}
      >
        {de.manage.applyNow}
      </button>
      {state?.error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          title={de.manage.applyNowTitle}
          body={de.manage.applyNowBody}
          confirmLabel={de.manage.applyNow}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            startTransition(async () => setState(await applyConfigNowAction(householdId)));
          }}
        />
      )}
    </div>
  );
}
