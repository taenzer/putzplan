import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/forms";
import { BackLink, Card, Field, inputClass, Notice, PageTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { getDb } from "@/server/db";
import { listHouseholdsForUser } from "@/server/services/households";
import { requireUser } from "@/server/session";
import { createHouseholdAction } from "../actions";

export const metadata: Metadata = { title: de.start.title };

export default async function StartPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const user = await requireUser("/start");
  const households = await listHouseholdsForUser(getDb(), user.id);
  const { from } = await searchParams;
  // Users who already have a household come here to create another one.
  const back = households.find((h) => h.id === from) ?? households[0];
  return (
    <main className="mx-auto max-w-md px-4 py-10">
      {back && <BackLink href={`/h/${back.id}`}>{de.common.back}</BackLink>}
      <PageTitle sub={de.start.intro}>{de.start.title}</PageTitle>
      <Card>
        <ActionForm action={createHouseholdAction}>
          <Field label={de.start.yourName}>
            <input
              name="displayName"
              required
              // Not only spaces: caught in the browser, so the form keeps its input.
              pattern=".*\S.*"
              title={de.start.yourNameRequired}
              maxLength={40}
              autoComplete="name"
              defaultValue={user.name ?? ""}
              placeholder={de.start.yourNamePlaceholder}
              className={inputClass}
            />
          </Field>
          <Field label={de.start.nameLabel}>
            <input
              name="name"
              required
              pattern=".*\S.*"
              title={de.start.nameRequired}
              maxLength={60}
              placeholder={de.start.namePlaceholder}
              className={inputClass}
            />
          </Field>
          <SubmitButton className="w-full">{de.start.create}</SubmitButton>
        </ActionForm>
      </Card>
      <div className="mt-4">
        <Notice>{de.start.inviteHint}</Notice>
      </div>
    </main>
  );
}
