import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "./db";
import { findMembership, type Membership } from "./services/access";
import { advanceRounds } from "./services/rounds";

export interface CurrentUser {
  id: string;
  name: string | null;
  email: string | null;
}

/** The signed-in user, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) return null;
  return { id: user.id, name: user.name ?? null, email: user.email ?? null };
});

/** The signed-in user; redirects to the login page otherwise. */
export async function requireUser(returnTo?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(returnTo ? `/login?callbackUrl=${encodeURIComponent(returnTo)}` : "/login");
  return user;
}

/**
 * Data access entry point for household pages and actions: ensures the user
 * is a member and brings the rounds up to date first (lazy round advancement).
 */
export const requireHouseholdMember = cache(
  async (householdId: string): Promise<{ user: CurrentUser; membership: Membership }> => {
    const user = await requireUser(`/h/${householdId}`);
    const db = getDb();
    const membership = await findMembership(db, householdId, user.id);
    if (!membership) redirect("/");
    await advanceRounds(db, householdId);
    return { user, membership };
  },
);
