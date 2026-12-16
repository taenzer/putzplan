"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { de } from "@/i18n/de";
import { int, runAction, str, type ActionState } from "@/lib/action";
import { getDb } from "@/server/db";
import { addComment, deleteComment, editComment } from "@/server/services/comments";
import {
  archiveBlock,
  archiveTask,
  createBlock,
  createTask,
  moveBlock,
  moveTask,
  renameBlock,
  updateTask,
} from "@/server/services/config";
import { applyConfigNow } from "@/server/services/apply-config";
import { handOver, rejectHandover } from "@/server/services/handovers";
import {
  getHousehold,
  leaveHousehold,
  regenerateInvite,
  removeMember,
  startPlan,
  transferAdmin,
  updateSettings,
} from "@/server/services/households";
import { checkItem, complainItem, dismissHint, uncheckItem } from "@/server/services/items";
import { markAllRead, markRead } from "@/server/services/notifications";
import { loadPastPlanRounds, loadUpcomingPlanRounds } from "@/server/queries/household-view";
import { setRoundPause } from "@/server/services/pauses";
import { MAX_UPCOMING_ROUNDS } from "@/server/services/rounds";
import { PLAN_PAGE, toPlanRound, type PlanRoundsChunk } from "./plan/model";
import { requireHouseholdMember } from "@/server/session";

/**
 * Server actions of the household area. Every action re-checks membership
 * and advances rounds before touching data (see `requireHouseholdMember`).
 */

type Context = { householdId: string; userId: string; db: ReturnType<typeof getDb> };

async function contextFor(householdId: unknown): Promise<Context> {
  const id = text(householdId);
  const { user } = await requireHouseholdMember(id);
  return { householdId: id, userId: user.id, db: getDb() };
}

/** Household pages have no id in their URL, so everything below the root is refreshed. */
function refresh() {
  revalidatePath("/", "layout");
}

async function mutateFor(householdId: unknown, fn: (ctx: Context) => Promise<unknown>, message?: string) {
  const ctx = await contextFor(householdId);
  const result = await runAction(() => fn(ctx), message);
  refresh();
  return result;
}

async function mutate(form: FormData, fn: (ctx: Context) => Promise<unknown>, message?: string) {
  return mutateFor(str(form, "householdId"), fn, message);
}

/** Arguments of actions called directly from client code are untrusted. */
function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** For plain `<form action>` usage where no state is shown. */
async function fireAndForget(form: FormData, fn: (ctx: Context) => Promise<unknown>) {
  await mutate(form, fn);
}

// --- Items ------------------------------------------------------------------

export async function toggleItemAction(form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId }) =>
    str(form, "mode") === "undo"
      ? uncheckItem(db, { userId, itemId: str(form, "itemId") })
      : checkItem(db, { userId, itemId: str(form, "itemId") }),
  );
}

export async function complainAction(_: ActionState, form: FormData): Promise<ActionState> {
  const result = await mutate(form, ({ db, userId }) =>
    complainItem(db, { userId, itemId: str(form, "itemId"), reason: str(form, "reason") }),
  );
  if (result?.error) return result;
  redirect(str(form, "returnTo") || "/");
}

/** Complaint from the home screen: no redirect, the caller shows the result in place. */
export async function complainItemAction(form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId }) =>
    complainItem(db, { userId, itemId: str(form, "itemId"), reason: str(form, "reason") }),
  );
}

export async function dismissHintAction(form: FormData) {
  await fireAndForget(form, ({ db, userId }) => dismissHint(db, { userId, itemId: str(form, "itemId") }));
}

// --- Handovers --------------------------------------------------------------

export async function handOverAction(_: ActionState, form: FormData): Promise<ActionState> {
  const result = await mutate(form, ({ db, userId }) =>
    handOver(db, {
      userId,
      roundBlockId: str(form, "roundBlockId"),
      itemId: str(form, "itemId") || null,
      toUserId: str(form, "toUserId"),
      reason: str(form, "reason"),
    }),
  );
  if (result?.error) return result;
  redirect(str(form, "returnTo") || "/");
}

/** Handover from the home screen's sheet: no redirect, the caller shows the result in place. */
export async function handOverInlineAction(form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId }) =>
    handOver(db, {
      userId,
      roundBlockId: str(form, "roundBlockId"),
      itemId: str(form, "itemId") || null,
      toUserId: str(form, "toUserId"),
      reason: str(form, "reason"),
    }),
  );
}

/** Rejection from the home screen's sheet: no redirect. */
export async function rejectHandoverInlineAction(form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId }) =>
    rejectHandover(db, { userId, handoverId: str(form, "handoverId"), reason: str(form, "reason") }),
  );
}

export async function rejectHandoverAction(_: ActionState, form: FormData): Promise<ActionState> {
  const result = await mutate(form, ({ db, userId }) =>
    rejectHandover(db, { userId, handoverId: str(form, "handoverId"), reason: str(form, "reason") }),
  );
  if (result?.error) return result;
  redirect("/");
}

// --- Comments ---------------------------------------------------------------

export async function addCommentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId }) =>
    addComment(db, { userId, roundBlockId: str(form, "roundBlockId"), text: str(form, "text") }),
  );
}

export async function editCommentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId }) => editComment(db, { userId, commentId: str(form, "commentId"), text: str(form, "text") }));
}

export async function deleteCommentAction(form: FormData) {
  await fireAndForget(form, ({ db, userId }) => deleteComment(db, { userId, commentId: str(form, "commentId") }));
}

// --- Inbox ------------------------------------------------------------------

export async function markInboxReadAction(form: FormData) {
  await fireAndForget(form, ({ db, userId, householdId }) => markAllRead(db, householdId, userId));
}

/** Removes notifications from the home screen (they stay in the history as read). */
export async function dismissNotificationsAction(householdId: string, ids: string[]): Promise<ActionState> {
  const list = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string").slice(0, 100) : [];
  return mutateFor(householdId, ({ db, userId, householdId }) => markRead(db, householdId, userId, list));
}

// --- Pauses -----------------------------------------------------------------

/**
 * Pauses or un-pauses one upcoming round, called from the plan page.
 * `target` is a member's user id or "household".
 */
export async function setRoundPauseAction(
  householdId: string,
  input: { target: string; day: string; paused: boolean },
): Promise<ActionState> {
  const f = fields(input);
  const target = text(f.target);
  return mutateFor(householdId, ({ db, userId, householdId }) =>
    setRoundPause(db, {
      actorId: userId,
      householdId,
      targetUserId: target === "household" ? null : target,
      day: text(f.day),
      paused: f.paused === true,
    }),
  );
}

/**
 * Loads `PLAN_PAGE` rounds that started before `before` (ISO timestamp; none
 * = now), newest first, while the plan is scrolled into the past.
 */
export async function loadPastPlanRoundsAction(householdId: string, before: string | null): Promise<PlanRoundsChunk> {
  const { db, householdId: id } = await contextFor(householdId);
  const now = new Date();
  const parsed = new Date(text(before));
  const cursor = Number.isNaN(parsed.getTime()) ? now : parsed;
  const [household, page] = await Promise.all([
    getHousehold(db, id),
    loadPastPlanRounds(db, id, cursor, PLAN_PAGE, now),
  ]);
  return { rounds: page.rounds.map((r) => toPlanRound(r, household.timezone, now)), more: page.more };
}

/**
 * Loads upcoming rounds `from` to `from + count` (0 = the next one) while the
 * plan is scrolled into the future, or to refresh them after a pause.
 */
export async function loadUpcomingPlanRoundsAction(
  householdId: string,
  from: number,
  count: number = PLAN_PAGE,
): Promise<PlanRoundsChunk> {
  const { db, householdId: id } = await contextFor(householdId);
  const clamp = (value: unknown, min: number) =>
    Math.min(MAX_UPCOMING_ROUNDS, Math.max(min, Number.isInteger(value) ? (value as number) : min));
  const [household, page] = await Promise.all([
    getHousehold(db, id),
    loadUpcomingPlanRounds(db, id, clamp(from, 0), clamp(count, 1)),
  ]);
  return { rounds: page.rounds.map((r) => toPlanRound(r, household.timezone)), more: page.more };
}

// --- Members ----------------------------------------------------------------

export async function regenerateInviteAction(form: FormData) {
  await fireAndForget(form, ({ db, userId, householdId }) => regenerateInvite(db, { userId, householdId }));
}

export async function transferAdminAction(_: ActionState, form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId, householdId }) =>
    transferAdmin(db, { userId, householdId, toUserId: str(form, "memberUserId") }),
  );
}

export async function removeMemberAction(_: ActionState, form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId, householdId }) =>
    removeMember(db, { userId, householdId, memberUserId: str(form, "memberUserId") }),
  );
}

export async function leaveHouseholdAction(_: ActionState, form: FormData): Promise<ActionState> {
  const result = await mutate(form, ({ db, userId, householdId }) => leaveHousehold(db, { userId, householdId }));
  if (result?.error) return result;
  redirect("/");
}

// --- Configuration (admin) --------------------------------------------------
// Called directly by the client-side block editor with plain arguments. The
// services validate every value and check the admin role on the entity's own
// household.

export async function createBlockAction(householdId: string, name: string): Promise<ActionState> {
  return mutateFor(householdId, ({ db, userId, householdId }) => createBlock(db, { userId, householdId, name: text(name) }));
}

export async function renameBlockAction(householdId: string, blockId: string, name: string): Promise<ActionState> {
  return mutateFor(householdId, ({ db, userId }) => renameBlock(db, { userId, blockId: text(blockId), name: text(name) }));
}

export async function archiveBlockAction(householdId: string, blockId: string): Promise<ActionState> {
  return mutateFor(householdId, ({ db, userId }) => archiveBlock(db, { userId, blockId: text(blockId) }));
}

export async function moveBlockAction(householdId: string, blockId: string, toIndex: number): Promise<ActionState> {
  return mutateFor(householdId, ({ db, userId }) =>
    moveBlock(db, { userId, blockId: text(blockId), toIndex: Number(toIndex) }),
  );
}

export async function createTaskAction(
  householdId: string,
  input: { blockId: string; parentTaskId: string | null; name: string; description: string; intervalRounds: number },
): Promise<ActionState> {
  const f = fields(input);
  return mutateFor(householdId, ({ db, userId }) =>
    createTask(db, {
      userId,
      blockId: text(f.blockId),
      parentTaskId: text(f.parentTaskId) || null,
      name: text(f.name),
      description: text(f.description),
      intervalRounds: Number(f.intervalRounds ?? 1),
    }),
  );
}

export async function updateTaskAction(
  householdId: string,
  taskId: string,
  input: { name: string; description: string; intervalRounds: number },
): Promise<ActionState> {
  const f = fields(input);
  return mutateFor(householdId, ({ db, userId }) =>
    updateTask(db, {
      userId,
      taskId: text(taskId),
      name: text(f.name),
      description: text(f.description),
      intervalRounds: Number(f.intervalRounds),
    }),
  );
}

export async function archiveTaskAction(householdId: string, taskId: string): Promise<ActionState> {
  return mutateFor(householdId, ({ db, userId }) => archiveTask(db, { userId, taskId: text(taskId) }));
}

export async function moveTaskAction(householdId: string, taskId: string, toIndex: number): Promise<ActionState> {
  return mutateFor(householdId, ({ db, userId }) => moveTask(db, { userId, taskId: text(taskId), toIndex: Number(toIndex) }));
}

// --- Settings (admin) -------------------------------------------------------

export async function updateSettingsAction(_: ActionState, form: FormData): Promise<ActionState> {
  return mutate(
    form,
    ({ db, userId, householdId }) =>
      updateSettings(db, {
        userId,
        householdId,
        settings: {
          name: str(form, "name"),
          timezone: str(form, "timezone"),
          roundLengthWeeks: int(form, "roundLengthWeeks"),
          startWeekday: int(form, "startWeekday"),
          fairnessThreshold: int(form, "fairnessThreshold"),
        },
      }),
    de.settings.saved,
  );
}

/** Form fields: `startsOn` (YYYY-MM-DD) and, for manual assignment, `block:<blockId>` = user id. */
/** Applies blocks and tasks to the running round right away (SPEC §5.3). */
export async function applyConfigNowAction(householdId: unknown): Promise<ActionState> {
  return mutateFor(householdId, ({ db, userId, householdId }) => applyConfigNow(db, { userId, householdId }));
}

export async function startPlanAction(_: ActionState, form: FormData): Promise<ActionState> {
  const assignments: Record<string, string> = {};
  if (str(form, "assignMode") === "manual") {
    for (const [key, value] of form.entries()) {
      if (key.startsWith("block:") && typeof value === "string" && value) assignments[key.slice(6)] = value;
    }
  }
  return mutate(form, ({ db, userId, householdId }) =>
    startPlan(db, { userId, householdId, startsOn: str(form, "startsOn") || null, assignments }),
  );
}
