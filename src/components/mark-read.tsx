"use client";

import { useEffect, useRef } from "react";
import { markInboxReadAction } from "@/app/h/[householdId]/actions";

/** Marks the inbox as read once it has actually been viewed (not on prefetch). */
export function MarkReadOnView({ householdId, hasUnread }: { householdId: string; hasUnread: boolean }) {
  const done = useRef(false);
  useEffect(() => {
    if (!hasUnread || done.current) return;
    done.current = true;
    const form = new FormData();
    form.set("householdId", householdId);
    void markInboxReadAction(form);
  }, [householdId, hasUnread]);
  return null;
}
