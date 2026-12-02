import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, inputClass, Notice, PageTitle } from "@/components/ui";
import { de } from "@/i18n/de";
import { requireUser } from "@/server/session";
import { createHouseholdAction } from "../actions";

export const metadata: Metadata = { title: de.start.title };

export default async function StartPage() {
  await requireUser("/start");
  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <PageTitle sub={de.start.intro}>{de.start.title}</PageTitle>
      <Card>
        <ActionForm action={createHouseholdAction}>
          <Field label={de.start.nameLabel}>
            <input name="name" required maxLength={60} placeholder={de.start.namePlaceholder} className={inputClass} />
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
