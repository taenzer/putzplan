"use client";

import { useState, useTransition } from "react";
import { addCommentAction, deleteCommentAction, editCommentAction } from "@/app/h/[householdId]/actions";
import { de } from "@/i18n/de";
import type { HomeBlock } from "@/lib/home-model";
import { SendIcon } from "../icons";
import { Sheet } from "../sheet";
import { buttonClass, cx, inputClass } from "../ui";
import { SheetHeader } from "./bits";

const MAX = 280;

/** The comment thread of a block in this round (SPEC §12), as a bottom sheet. */
export function CommentsSheet({
  block,
  householdId,
  viewerId,
  onClose,
}: {
  block: HomeBlock;
  householdId: string;
  viewerId: string;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function form(fields: Record<string, string>) {
    const data = new FormData();
    data.set("householdId", householdId);
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return data;
  }

  function send() {
    const text = draft.trim();
    if (!text || pending) return;
    startTransition(async () => {
      const result = await addCommentAction(undefined, form({ roundBlockId: block.roundBlockId, text }));
      if (result?.error) setError(result.error);
      else {
        setError(null);
        setDraft("");
      }
    });
  }

  function save() {
    if (!editing || !editing.text.trim() || pending) return;
    const { id, text } = editing;
    startTransition(async () => {
      const result = await editCommentAction(undefined, form({ commentId: id, text: text.trim() }));
      if (result?.error) setError(result.error);
      else {
        setError(null);
        setEditing(null);
      }
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      await deleteCommentAction(form({ commentId: id }));
      setEditing(null);
    });
  }

  return (
    <Sheet label={de.block.commentsOf(block.name, 0)} onClose={onClose}>
      <SheetHeader title={de.block.comments} sub={block.name} onClose={onClose} />

      <div className="space-y-4 pb-3 pt-1">
        {block.comments.length === 0 && <p className="text-sm text-muted">{de.block.noCommentsYet}</p>}
        {block.comments.map((c) => {
          const mine = c.authorId === viewerId;
          const isEditing = editing?.id === c.id;
          return (
            <div key={c.id} className="flex gap-2.5">
              <span
                aria-hidden
                className={cx(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold",
                  mine ? "bg-accent-soft text-accent-strong" : "bg-surface-muted text-muted",
                )}
              >
                {c.author.slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex min-h-5 flex-wrap items-center gap-x-1.5 text-[13px]">
                  <span className="font-bold">{c.author}</span>
                  <span className="text-muted">
                    {c.time}
                    {c.edited && ` · ${de.block.edited}`}
                  </span>
                  {mine && !isEditing && (
                    <span className="ml-auto flex gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing({ id: c.id, text: c.text })}
                        className="-my-1.5 h-8 px-1.5 text-xs font-bold text-accent"
                      >
                        {de.common.edit}
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => remove(c.id)}
                        className="-my-1.5 h-8 px-1.5 text-xs font-bold text-danger disabled:opacity-50"
                      >
                        {de.common.delete}
                      </button>
                    </span>
                  )}
                </div>
                {isEditing ? (
                  <div className="mt-1.5 space-y-2">
                    <textarea
                      rows={2}
                      maxLength={MAX}
                      value={editing.text}
                      onChange={(e) => setEditing({ id: c.id, text: e.target.value })}
                      aria-label={de.common.edit}
                      className={cx(inputClass, "resize-none")}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={save}
                        disabled={pending || !editing.text.trim()}
                        className={buttonClass("primary", true)}
                      >
                        {de.common.save}
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className={buttonClass("secondary", true)}>
                        {de.common.cancel}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] leading-snug">{c.text}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="mb-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="sticky bottom-0 -mx-4 flex items-end gap-2 border-t border-border bg-surface px-4 py-2.5"
      >
        <label className="relative block min-w-0 flex-1">
          <span className="sr-only">{de.block.comments}</span>
          <textarea
            rows={2}
            maxLength={MAX}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
            }}
            placeholder={de.block.commentPlaceholder}
            className={cx(inputClass, "resize-none")}
          />
          {draft.length > MAX - 40 && (
            <span className="tabular absolute bottom-1.5 right-2.5 text-[11px] text-muted">
              {de.common.characters(draft.length, MAX)}
            </span>
          )}
        </label>
        <button
          type="submit"
          disabled={!draft.trim() || pending}
          aria-label={de.block.commentSend}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-contrast disabled:bg-border disabled:text-muted"
        >
          <SendIcon width={20} height={20} strokeWidth={2.2} />
        </button>
      </form>
    </Sheet>
  );
}
