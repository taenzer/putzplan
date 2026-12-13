"use client";

import { usePathname } from "next/navigation";
import { de } from "@/i18n/de";

/** Page titles by the path segment after the household (`/h/<id>/<segment>`). */
const TITLES: Record<string, string> = {
  "": de.nav.home,
  plan: de.nav.plan,
  manage: de.nav.manage,
  inbox: de.nav.inbox,
  handover: de.handover.title,
  reject: de.handover.rejectTitle,
  complain: de.complaint.title,
};

/** The current page's title, under the household name in the top bar (SPEC §15). */
export function PageSubtitle() {
  const title = TITLES[usePathname().split("/")[3] ?? ""];
  return title ? <span className="block truncate text-xs font-medium leading-[14px] text-muted">{title}</span> : null;
}
