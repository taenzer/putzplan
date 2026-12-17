import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/forms";
import { appVersion } from "@/config/app";
import { BackLink, Badge, ButtonLink, Card, Field, inputClass, PageTitle, SectionTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { getDb } from "@/server/db";
import { loadProfile } from "@/server/queries/household-view";
import { listHouseholdsForUser } from "@/server/services/households";
import { requireUser } from "@/server/session";
import { deleteAccountAction, switchHouseholdAction, updateDisplayNameAction } from "../actions";
import { signOutAction } from "../login/actions";
import { AvatarPicker } from "./avatar-picker";

export const metadata: Metadata = { title: de.account.title };

export default async function AccountPage() {
  const user = await requireUser("/account");
  const db = getDb();
  const [households, profile] = await Promise.all([listHouseholdsForUser(db, user.id), loadProfile(db, user.id)]);

  return (
    <main className="mx-auto max-w-md px-4 py-8">
      {households.length > 0 && <BackLink href="/">{de.common.back}</BackLink>}
      <PageTitle sub={user.email ?? undefined}>{de.account.title}</PageTitle>

      <Card>
        <ActionForm action={updateDisplayNameAction}>
          <Field label={de.account.displayName}>
            <input name="name" defaultValue={user.name ?? ""} required maxLength={40} className={inputClass} />
          </Field>
          <SubmitButton>{de.common.save}</SubmitButton>
        </ActionForm>
      </Card>

      <SectionTitle>{de.account.avatarTitle}</SectionTitle>
      <Card>
        <p className="mb-4 text-sm text-muted">{de.account.avatarIntro}</p>
        <AvatarPicker avatar={profile.avatar} color={profile.avatarColor} hasImage={profile.hasImage} />
      </Card>

      <SectionTitle>{de.account.households}</SectionTitle>
      <Card className="divide-y divide-border p-0">
        {households.map((h) => (
          <form key={h.id} action={switchHouseholdAction}>
            <input type="hidden" name="householdId" value={h.id} />
            <button
              type="submit"
              className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-surface-muted"
            >
              <span className="font-medium">{h.name}</span>
              {h.role === "admin" && <Badge tone="accent">{de.members.admin}</Badge>}
            </button>
          </form>
        ))}
        <div className="px-4 py-3">
          <ButtonLink href="/start" variant="ghost" small>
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
