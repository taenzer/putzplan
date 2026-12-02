import { Card } from "@/components/ui";
import { de } from "@/i18n/de";

export default function CheckEmailPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <Card className="text-center">
        <div className="mb-2 text-4xl">✉️</div>
        <h1 className="text-xl font-bold">{de.auth.checkEmailTitle}</h1>
        <p className="mt-2 text-sm text-muted">{de.auth.checkEmailText}</p>
      </Card>
    </main>
  );
}
