import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/forms";
import { appVersion } from "@/config/app";
import { BackLink, Badge, ButtonLink, Card, Field, inputClass, PageTitle, SectionTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { getDb } from "@/server/db";
import { listHouseholdsForUser } from "@/server/services/households";
import { requireUser } from "@/server/session";
import { deleteAccountAction, updateDisplayNameAction } from "../actions";
import { signOutAction } from "../login/actions";

export const metadata: Metadata = { title: de.account.title };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const user = await requireUser("/account");
  const households = await listHouseholdsForUser(getDb(), user.id);
  const { from } = await searchParams;
  // Back to the household the page was opened from, if the user still belongs to it.
  const back = households.find((h) => h.id === from) ?? households[0];

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      {back && <BackLink href={`/h/${back.id}`}>{de.common.back}</BackLink>}
      <PageTitle sub={user.email ?? undefined}>{de.account.title}</PageTitle>

      <Card>
        <ActionForm action={updateDisplayNameAction}>
          <Field label={de.account.displayName}>
            <input name="name" defaultValue={user.name ?? ""} required maxLength={40} className={inputClass} />
          </Field>
          <SubmitButton>{de.common.save}</SubmitButton>
        </ActionForm>
      </Card>

      <SectionTitle>{de.account.households}</SectionTitle>
      <Card className="divide-y divide-border p-0">
        {households.map((h) => (
          <Link key={h.id} href={`/h/${h.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-surface-muted">
            <span className="font-medium">{h.name}</span>
            {h.role === "admin" && <Badge tone="accent">{de.members.admin}</Badge>}
          </Link>
        ))}
        <div className="px-4 py-3">
          <ButtonLink href={back ? `/start?from=${back.id}` : "/start"} variant="ghost" small>
            + {de.account.newHousehold}
          </ButtonLink>
        </div>
      </Card>

      <div className="mt-8 space-y-3">
        <form action={signOutAction}>
          <SubmitButton variant="secondary" className="w-full">
            {de.auth.signOut}
          </SubmitButton>
        </form>
        <ActionForm action={deleteAccountAction}>
          <SubmitButton variant="danger" className="w-full" confirm={de.account.deleteConfirm}>
            {de.account.deleteAccount}
          </SubmitButton>
          <p className="text-center text-xs text-muted">{de.account.deleteInfo}</p>
        </ActionForm>
      </div>

      <p className="mt-8 text-center text-xs text-muted">{de.account.version(appVersion())}</p>
    </main>
  );
}
