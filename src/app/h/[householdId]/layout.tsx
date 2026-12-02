import Link from "next/link";
import type { ReactNode } from "react";
import { and, count, eq, isNull } from "drizzle-orm";
import { BottomNav } from "@/components/bottom-nav";
import { BellIcon, GearIcon, UserIcon } from "@/components/icons";
import { de } from "@/i18n/de";
import { getDb } from "@/server/db";
import { notifications } from "@/server/db/schema";
import { getHousehold } from "@/server/services/households";
import { requireHouseholdMember } from "@/server/session";

export default async function HouseholdLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ householdId: string }>;
}) {
  const { householdId } = await params;
  const { user, membership } = await requireHouseholdMember(householdId);
  const db = getDb();
  const household = await getHousehold(db, householdId);
  const [{ unread }] = await db
    .select({ unread: count() })
    .from(notifications)
    .where(
      and(
        eq(notifications.householdId, householdId),
        eq(notifications.userId, user.id),
        isNull(notifications.readAt),
      ),
    );
  const isAdmin = membership.role === "admin";
  const base = `/h/${householdId}`;

  return (
    <div className="min-h-dvh pb-24">
      <header
        className="sticky top-0 z-20 border-b border-border bg-bg/90 backdrop-blur"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="mx-auto flex max-w-xl items-center gap-2 px-4 py-3">
          <Link href={base} className="min-w-0 flex-1 truncate text-lg font-bold">
            {household.name}
          </Link>
          <Link href={`${base}/inbox`} className="relative rounded-full p-2 hover:bg-surface-muted" aria-label={de.nav.inbox}>
            <BellIcon />
            {unread > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </Link>
          {isAdmin && (
            <Link href={`${base}/settings`} className="rounded-full p-2 hover:bg-surface-muted" aria-label={de.nav.settings}>
              <GearIcon />
            </Link>
          )}
          <Link href="/account" className="rounded-full p-2 hover:bg-surface-muted" aria-label={de.nav.account}>
            <UserIcon />
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-4">{children}</main>
      <BottomNav householdId={householdId} isAdmin={isAdmin} />
    </div>
  );
}
