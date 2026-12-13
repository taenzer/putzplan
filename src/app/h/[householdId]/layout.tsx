import Link from "next/link";
import type { ReactNode } from "react";
import { BottomNav } from "@/components/bottom-nav";
import { HouseholdSwitcher } from "@/components/household-switcher";
import { UserIcon } from "@/components/icons";
import { PageSubtitle } from "@/components/page-subtitle";
import { de } from "@/i18n/de";
import { getDb } from "@/server/db";
import { getHousehold, listHouseholdsForUser } from "@/server/services/households";
import { requireHouseholdMember } from "@/server/session";

export default async function HouseholdLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  const { user } = await requireHouseholdMember(householdId);
  const db = getDb();
  const [household, households] = await Promise.all([
    getHousehold(db, householdId),
    listHouseholdsForUser(db, user.id),
  ]);
  const base = `/h/${householdId}`;

  return (
    <div className="min-h-dvh pb-24">
      <header
        className="sticky top-0 z-20 border-b border-border bg-bg/90 backdrop-blur"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="mx-auto flex max-w-xl items-center gap-2 px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-0.5">
            {/* Name and page title together are as tall as the switcher button, so the bar keeps its height. */}
            <Link href={base} className="min-w-0">
              <span className="block truncate text-lg font-bold leading-[22px]">{household.name}</span>
              <PageSubtitle />
            </Link>
            <HouseholdSwitcher
              currentId={householdId}
              households={households.map((h) => ({ id: h.id, name: h.name, isAdmin: h.role === "admin" }))}
            />
          </div>
          <Link
            href={`/account?from=${householdId}`}
            className="rounded-full p-2 hover:bg-surface-muted"
            aria-label={de.nav.account}
          >
            <UserIcon />
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-4">{children}</main>
      <BottomNav householdId={householdId} />
    </div>
  );
}
