import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { enabledProviders } from "@/auth";
import { SubmitButton } from "@/components/forms";
import { Card, inputClass, Notice } from "@/components/ui";
import { APP_NAME } from "@/config/app";
import { de } from "@/i18n/de";
import { getCurrentUser } from "@/server/session";
import { signInWithProvider } from "./actions";

export const metadata: Metadata = { title: de.auth.title };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const { callbackUrl = "/", error } = await searchParams;
  if (await getCurrentUser()) redirect(callbackUrl.startsWith("/") ? callbackUrl : "/");
  const providers = enabledProviders();
  const oauth = providers.filter((p) => p.id !== "nodemailer");
  const email = providers.some((p) => p.id === "nodemailer");

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-2xl text-accent-contrast">
          ✓
        </div>
        <h1 className="text-2xl font-bold">{APP_NAME}</h1>
        <p className="mt-1 text-sm text-muted">{de.auth.intro}</p>
      </div>
      <Card className="space-y-4">
        {error && <Notice tone="warn">{de.auth.error}</Notice>}
        {providers.length === 0 && <Notice tone="warn">{de.auth.noProviders}</Notice>}
        {oauth.map((p) => (
          <form key={p.id} action={signInWithProvider}>
            <input type="hidden" name="provider" value={p.id} />
            <input type="hidden" name="callbackUrl" value={callbackUrl} />
            <SubmitButton variant="secondary" className="w-full">
              {de.auth.with(p.name)}
            </SubmitButton>
          </form>
        ))}
        {email && oauth.length > 0 && <p className="text-center text-xs text-muted">{de.auth.or}</p>}
        {email && (
          <form action={signInWithProvider} className="space-y-3">
            <input type="hidden" name="provider" value="nodemailer" />
            <input type="hidden" name="callbackUrl" value={callbackUrl} />
            <label className="block">
              <span className="mb-1 block text-sm font-medium">{de.auth.emailLabel}</span>
              <input type="email" name="email" required autoComplete="email" className={inputClass} />
            </label>
            <SubmitButton className="w-full">{de.auth.emailButton}</SubmitButton>
          </form>
        )}
      </Card>
    </main>
  );
}
