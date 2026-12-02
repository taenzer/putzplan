import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/forms";
import { ButtonLink, Card, Notice } from "@/components/ui";
import { de } from "@/i18n/de";
import { getDb } from "@/server/db";
import { findInvite } from "@/server/services/households";
import { getCurrentUser } from "@/server/session";
import { joinHouseholdAction } from "../../actions";

export const metadata: Metadata = { title: "Einladung" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await findInvite(getDb(), token);
  const user = await getCurrentUser();

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <Card className="space-y-4">
        {!invite ? (
          <Notice tone="warn">{de.invite.invalid}</Notice>
        ) : (
          <>
            <div>
              <h1 className="text-xl font-bold">{de.invite.title(invite.householdName)}</h1>
              <p className="mt-1 text-sm text-muted">{de.invite.intro}</p>
            </div>
            {user ? (
              <ActionForm action={joinHouseholdAction}>
                <input type="hidden" name="token" value={token} />
                <SubmitButton className="w-full">{de.invite.join}</SubmitButton>
                <p className="text-xs text-muted">{de.invite.joinNote}</p>
              </ActionForm>
            ) : (
              <>
                <p className="text-sm">{de.invite.loginFirst}</p>
                <ButtonLink href={`/login?callbackUrl=${encodeURIComponent(`/invite/${token}`)}`} className="w-full">
                  {de.auth.title}
                </ButtonLink>
              </>
            )}
          </>
        )}
      </Card>
    </main>
  );
}
