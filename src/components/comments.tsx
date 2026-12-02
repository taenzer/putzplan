import { addCommentAction, deleteCommentAction, editCommentAction } from "@/app/h/[householdId]/actions";
import { de } from "@/i18n/de";
import { formatDateTime } from "@/lib/format";
import type { CommentView } from "@/server/queries/household-view";
import { ActionForm, CountedTextarea, SubmitButton } from "./forms";
import { buttonClass } from "./ui";

export function Comments({
  comments,
  householdId,
  roundBlockId,
  viewerId,
  active,
  timezone,
  nameOf,
}: {
  comments: CommentView[];
  householdId: string;
  roundBlockId: string;
  viewerId: string;
  active: boolean;
  timezone: string;
  nameOf: (id: string | null) => string;
}) {
  return (
    <div className="space-y-3">
      {comments.length === 0 && <p className="text-sm text-muted">{de.block.noComments}</p>}
      <ul className="space-y-2">
        {comments.map((c) => (
          <li key={c.id} className="rounded-xl bg-surface-muted px-3 py-2 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">{nameOf(c.authorId)}</span>
              <span className="text-xs text-muted">
                {formatDateTime(c.createdAt, timezone)}
                {c.editedAt && ` · ${de.block.edited}`}
              </span>
            </div>
            <p className="whitespace-pre-wrap break-words">{c.text}</p>
            {active && c.authorId === viewerId && (
              <details className="mt-1">
                <summary className="text-xs font-medium text-accent">{de.common.edit}</summary>
                <ActionForm action={editCommentAction} className="mt-2">
                  <input type="hidden" name="householdId" value={householdId} />
                  <input type="hidden" name="commentId" value={c.id} />
                  <CountedTextarea name="text" defaultValue={c.text} required />
                  <div className="flex gap-2">
                    <SubmitButton small>{de.common.save}</SubmitButton>
                    <button formAction={deleteCommentAction} className={buttonClass("danger", true)}>
                      {de.common.delete}
                    </button>
                  </div>
                </ActionForm>
              </details>
            )}
          </li>
        ))}
      </ul>
      {active ? (
        <ActionForm action={addCommentAction} resetOnSuccess>
          <input type="hidden" name="householdId" value={householdId} />
          <input type="hidden" name="roundBlockId" value={roundBlockId} />
          <CountedTextarea name="text" placeholder={de.block.commentPlaceholder} required />
          <SubmitButton small>{de.block.commentSend}</SubmitButton>
        </ActionForm>
      ) : (
        <p className="text-xs text-muted">{de.block.readOnly}</p>
      )}
    </div>
  );
}
