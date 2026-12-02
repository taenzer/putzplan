"use server";

import { signIn, signOut } from "@/auth";

function safeRedirect(target: FormDataEntryValue | null): string {
  const value = typeof target === "string" ? target : "/";
  // Only allow relative paths within the app.
  return value.startsWith("/") && !value.startsWith("//") ? value : "/";
}

export async function signInWithProvider(formData: FormData) {
  const provider = String(formData.get("provider"));
  const redirectTo = safeRedirect(formData.get("callbackUrl"));
  if (provider === "nodemailer") {
    await signIn("nodemailer", { email: String(formData.get("email") ?? ""), redirectTo });
  } else {
    await signIn(provider, { redirectTo });
  }
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}
