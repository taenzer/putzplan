import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { listHouseholdsForUser } from "@/server/services/households";
import { requireUser } from "@/server/session";

/** Entry point: go to the first household, or to onboarding. */
export default async function Home() {
  const user = await requireUser();
  const households = await listHouseholdsForUser(getDb(), user.id);
  redirect(households.length > 0 ? `/h/${households[0].id}` : "/start");
}
