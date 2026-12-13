"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { signOut } from "@/auth";
import { de } from "@/i18n/de";
import { runAction, str, type ActionState } from "@/lib/action";
import { getDb } from "@/server/db";
import {
  createHousehold,
  deleteAccount,
  joinHousehold,
  listHouseholdsForUser,
  updateDisplayName,
} from "@/server/services/households";
import { requireUser, setActiveHousehold } from "@/server/session";

/** Actions that are not bound to a household. */

export async function createHouseholdAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  let id = "";
  const result = await runAction(async () => {
    id = await createHousehold(getDb(), {
      userId: user.id,
      name: str(form, "name"),
      displayName: str(form, "displayName"),
    });
  });
  if (result?.error) return result;
  await setActiveHousehold(id);
  redirect("/manage");
}

export async function joinHouseholdAction(_: ActionState, form: FormData): Promise<ActionState> {
  const token = str(form, "token");
  const user = await requireUser(`/invite/${token}`);
  let id = "";
  const result = await runAction(async () => {
    id = await joinHousehold(getDb(), { userId: user.id, token });
  });
  if (result?.error) return result;
  await setActiveHousehold(id);
  redirect("/");
}

/** Switches the household the app shows (header switcher, account page). */
export async function switchHouseholdAction(form: FormData): Promise<void> {
  const user = await requireUser();
  const id = str(form, "householdId");
  const households = await listHouseholdsForUser(getDb(), user.id);
  if (households.some((h) => h.id === id)) await setActiveHousehold(id);
  redirect("/");
}

export async function updateDisplayNameAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const result = await runAction(() => updateDisplayName(getDb(), { userId: user.id, name: str(form, "name") }), de.settings.saved);
  revalidatePath("/", "layout");
  return result;
}

export async function deleteAccountAction(_: ActionState): Promise<ActionState> {
  const user = await requireUser();
  const result = await runAction(() => deleteAccount(getDb(), { userId: user.id }));
  if (result?.error) return result;
  await signOut({ redirectTo: "/login" });
  return result;
}
