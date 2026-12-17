/**
 * Expected business errors. The `code` is mapped to a German message in the UI
 * (see `src/i18n/de.ts`).
 */
export type ErrorCode =
  | "not_member"
  | "not_admin"
  | "not_found"
  | "invalid_input"
  | "invalid_image"
  | "round_not_active"
  | "not_responsible"
  | "nothing_open"
  | "not_leaf"
  | "already_completed"
  | "not_completed"
  | "not_own_check"
  | "own_check"
  | "invalid_target"
  | "already_rejected"
  | "not_recipient"
  | "invite_invalid"
  | "admin_cannot_leave"
  | "cannot_remove_self"
  | "plan_already_started"
  | "pause_in_past"
  | "not_author";

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "AppError";
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

/** Trims text and enforces 1..max characters. */
export function requireText(value: unknown, max = 280): string {
  if (typeof value !== "string") throw new AppError("invalid_input");
  const text = value.trim();
  if (text.length === 0 || text.length > max) throw new AppError("invalid_input");
  return text;
}

/** Like requireText, but empty input yields null. */
export function optionalText(value: unknown, max = 280): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new AppError("invalid_input");
  const text = value.trim();
  if (text.length === 0) return null;
  if (text.length > max) throw new AppError("invalid_input");
  return text;
}
