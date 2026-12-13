import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "./db";
import { findMembership, type Membership } from "./services/access";
import { listHouseholdsForUser } from "./services/households";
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
    const user = await requireUser("/");
    const db = getDb();
    const membership = await findMembership(db, householdId, user.id);
    if (!membership) redirect("/");
    await advanceRounds(db, householdId);
    return { user, membership };
  },
);

// ---------------------------------------------------------------------------
// Active household: household pages carry no id in their URL (SPEC §15); the
// household they show is kept in a cookie and set by the switcher.
// ---------------------------------------------------------------------------

export const ACTIVE_HOUSEHOLD_COOKIE = "household";

/** Options of the active-household cookie: a year, the whole app, not readable by scripts. */
export const ACTIVE_HOUSEHOLD_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
} as const;

/** Makes `householdId` the household shown from now on (server actions and route handlers only). */
export async function setActiveHousehold(householdId: string): Promise<void> {
  (await cookies()).set(ACTIVE_HOUSEHOLD_COOKIE, householdId, ACTIVE_HOUSEHOLD_COOKIE_OPTIONS);
}

/** The active household of a user and their membership in it, once per request. */
const activeHouseholdOf = cache(async (userId: string) => {
  const wanted = (await cookies()).get(ACTIVE_HOUSEHOLD_COOKIE)?.value;
  const households = await listHouseholdsForUser(getDb(), userId);
  const household = households.find((h) => h.id === wanted) ?? households[0];
  if (!household) redirect("/start");
  return { householdId: household.id, ...(await requireHouseholdMember(household.id)) };
});

/**
 * Entry point of household pages: the active household – the one in the
 * cookie if the user still belongs to it, otherwise their first one – with
 * the membership checks and round advancement of `requireHouseholdMember`.
 * Without any household the user goes to onboarding. `returnTo` is where to
 * come back after signing in.
 */
export async function requireActiveHousehold(
  returnTo = "/",
): Promise<{ householdId: string; user: CurrentUser; membership: Membership }> {
  const user = await requireUser(returnTo);
  return activeHouseholdOf(user.id);
}
