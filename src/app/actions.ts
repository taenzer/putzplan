"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { signOut } from "@/auth";
import { de } from "@/i18n/de";
import { runAction, str, type ActionState } from "@/lib/action";
import { getDb } from "@/server/db";
import { AppError } from "@/server/errors";
import {
  createHousehold,
  deleteAccount,
  joinHousehold,
  listHouseholdsForUser,
  removeAvatarImage,
  setAvatarColor,
  setAvatarImage,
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

/** Profile colour (SPEC §4): one of the palette's keys. */
export async function setAvatarColorAction(color: string): Promise<ActionState> {
  const user = await requireUser();
  const result = await runAction(() => setAvatarColor(getDb(), { userId: user.id, color }));
  revalidatePath("/", "layout");
  return result;
}

/** Profile picture (SPEC §4): the account page sends it already scaled down, as `image`. */
export async function uploadAvatarAction(form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const file = form.get("image");
  const result = await runAction(async () => {
    if (!(file instanceof Blob)) throw new AppError("invalid_image");
    await setAvatarImage(getDb(), { userId: user.id, data: new Uint8Array(await file.arrayBuffer()) });
  });
  revalidatePath("/", "layout");
  return result;
}

export async function removeAvatarAction(): Promise<ActionState> {
  const user = await requireUser();
  const result = await runAction(() => removeAvatarImage(getDb(), { userId: user.id }));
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
