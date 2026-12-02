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
import { handOver, rejectHandover } from "@/server/services/handovers";
import {
  leaveHousehold,
  regenerateInvite,
  removeMember,
  startPlan,
  transferAdmin,
  updateSettings,
} from "@/server/services/households";
import { checkItem, complainItem, dismissHint, uncheckItem } from "@/server/services/items";
import { markAllRead } from "@/server/services/notifications";
import { addPause, removePause } from "@/server/services/pauses";
import { requireHouseholdMember } from "@/server/session";

/**
 * Server actions of the household area. Every action re-checks membership
 * and advances rounds before touching data (see `requireHouseholdMember`).
 */

async function context(form: FormData) {
  const householdId = str(form, "householdId");
  const { user } = await requireHouseholdMember(householdId);
  return { householdId, userId: user.id, db: getDb() };
}

function refresh(householdId: string) {
  revalidatePath(`/h/${householdId}`, "layout");
}

async function mutate(form: FormData, fn: (ctx: Awaited<ReturnType<typeof context>>) => Promise<unknown>, message?: string) {
  const ctx = await context(form);
  const result = await runAction(() => fn(ctx), message);
  refresh(ctx.householdId);
  return result;
}

/** For plain `<form action>` usage where no state is shown. */
async function fireAndForget(form: FormData, fn: (ctx: Awaited<ReturnType<typeof context>>) => Promise<unknown>) {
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
  redirect(str(form, "returnTo") || `/h/${str(form, "householdId")}`);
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
  redirect(str(form, "returnTo") || `/h/${str(form, "householdId")}`);
}

export async function rejectHandoverAction(_: ActionState, form: FormData): Promise<ActionState> {
  const result = await mutate(form, ({ db, userId }) =>
    rejectHandover(db, { userId, handoverId: str(form, "handoverId"), reason: str(form, "reason") }),
  );
  if (result?.error) return result;
  redirect(`/h/${str(form, "householdId")}`);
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

// --- Pauses -----------------------------------------------------------------

export async function addPauseAction(_: ActionState, form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId, householdId }) => {
    const target = str(form, "target");
    return addPause(db, {
      actorId: userId,
      householdId,
      targetUserId: target === "household" ? null : target || userId,
      fromDate: str(form, "fromDate"),
      toDate: str(form, "toDate") || str(form, "fromDate"),
    });
  });
}

export async function removePauseAction(form: FormData) {
  await fireAndForget(form, ({ db, userId }) => removePause(db, { actorId: userId, pauseId: str(form, "pauseId") }));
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

export async function createBlockAction(_: ActionState, form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId, householdId }) => createBlock(db, { userId, householdId, name: str(form, "name") }));
}

export async function renameBlockAction(_: ActionState, form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId }) => renameBlock(db, { userId, blockId: str(form, "blockId"), name: str(form, "name") }));
}

export async function archiveBlockAction(form: FormData) {
  await fireAndForget(form, ({ db, userId }) => archiveBlock(db, { userId, blockId: str(form, "blockId") }));
}

export async function moveBlockAction(form: FormData) {
  await fireAndForget(form, ({ db, userId }) =>
    moveBlock(db, { userId, blockId: str(form, "blockId"), direction: str(form, "direction") === "up" ? "up" : "down" }),
  );
}

export async function createTaskAction(_: ActionState, form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId }) =>
    createTask(db, {
      userId,
      blockId: str(form, "blockId"),
      parentTaskId: str(form, "parentTaskId") || null,
      name: str(form, "name"),
      intervalRounds: int(form, "intervalRounds") || 1,
    }),
  );
}

export async function updateTaskAction(_: ActionState, form: FormData): Promise<ActionState> {
  return mutate(
    form,
    ({ db, userId }) =>
      updateTask(db, {
        userId,
        taskId: str(form, "taskId"),
        name: str(form, "name"),
        intervalRounds: int(form, "intervalRounds") || 1,
      }),
    de.settings.saved,
  );
}

export async function archiveTaskAction(form: FormData) {
  await fireAndForget(form, ({ db, userId }) => archiveTask(db, { userId, taskId: str(form, "taskId") }));
}

export async function moveTaskAction(form: FormData) {
  await fireAndForget(form, ({ db, userId }) =>
    moveTask(db, { userId, taskId: str(form, "taskId"), direction: str(form, "direction") === "up" ? "up" : "down" }),
  );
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

export async function startPlanAction(_: ActionState, form: FormData): Promise<ActionState> {
  return mutate(form, ({ db, userId, householdId }) => startPlan(db, { userId, householdId }));
}
