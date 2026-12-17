import Link from "next/link";
import type { ReactNode } from "react";
import { BottomNav } from "@/components/bottom-nav";
import { HouseholdSwitcher } from "@/components/household-switcher";
import { AvatarCircle } from "@/components/avatar";
import { HelpIcon } from "@/components/icons";
import { PageSubtitle } from "@/components/page-subtitle";
import { de } from "@/i18n/de";
import { getDb } from "@/server/db";
import { loadProfile } from "@/server/queries/household-view";
import { getHousehold, listHouseholdsForUser } from "@/server/services/households";
import { requireActiveHousehold } from "@/server/session";

/**
 * Frame of the household pages: top bar with the active household's name,
 * the page title under it, the switcher and the help and account links;
 * bottom navigation. The household is not part of the URL (see
 * `requireActiveHousehold`).
 */
export default async function HouseholdLayout({ children }: { children: ReactNode }) {
  const { householdId, user } = await requireActiveHousehold();
  const db = getDb();
  const [household, households, profile] = await Promise.all([
    getHousehold(db, householdId),
    listHouseholdsForUser(db, user.id),
    loadProfile(db, user.id),
  ]);

  return (
    <div className="min-h-dvh pb-24">
      <header
        className="sticky top-0 z-20 border-b border-border bg-bg/90 backdrop-blur"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="mx-auto flex max-w-xl items-center gap-2 px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-0.5">
            {/* Name and page title together are 36px tall, like the account button, so the bar keeps its height. */}
            <Link href="/" className="flex min-h-9 min-w-0 flex-col justify-center">
              <span className="block truncate text-lg font-bold leading-[22px]">{household.name}</span>
              <PageSubtitle />
            </Link>
            {/* Only worth showing with more than one household; creating another one is on the account page. */}
            {households.length > 1 && (
              <HouseholdSwitcher
                currentId={householdId}
                households={households.map((h) => ({ id: h.id, name: h.name, isAdmin: h.role === "admin" }))}
              />
            )}
          </div>
          <Link href="/help" className="rounded-full p-2 hover:bg-surface-muted" aria-label={de.nav.help}>
            <HelpIcon />
          </Link>
          <Link
            href="/account"
            className="-ml-1 rounded-full p-1.5 hover:bg-surface-muted"
            aria-label={de.nav.account}
          >
            <AvatarCircle avatar={profile.avatar} size={28} />
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-4">{children}</main>
      <BottomNav />
    </div>
  );
}
