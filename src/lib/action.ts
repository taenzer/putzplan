import { de } from "@/i18n/de";
import { isAppError } from "@/server/errors";

/** Result of a server action used with `useActionState`. */
export type ActionState = { ok?: boolean; error?: string; message?: string } | undefined;

/** Runs a mutation and maps expected business errors to German messages. */
export async function runAction(fn: () => Promise<unknown>, message?: string): Promise<ActionState> {
  try {
    await fn();
    return { ok: true, message };
  } catch (error) {
    if (isAppError(error)) return { error: de.errors[error.code] };
    console.error(error);
    return { error: de.errors.unknown };
  }
}

export function str(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

export function int(form: FormData, key: string): number {
  return Number.parseInt(str(form, key), 10);
}
