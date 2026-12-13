"use client";

import { useState, type ReactNode } from "react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { CloseIcon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { buttonClass, cx, inputClass } from "@/components/ui";
import { de } from "@/i18n/de";
import { startPlanAction } from "../actions";

/**
 * "Start plan" (SPEC §6.1): a sheet to pick when the first round starts – the
 * next start weekday, or one whose round is already running when the household
 * takes over a plan it ran on paper so far – and, optionally, who gets which
 * block in the first round. From the second round on the app distributes.
 */

export type StartOption = {
  /** Local date, YYYY-MM-DD. */
  day: string;
  label: string;
  /** Already running (backdated start) or the next start weekday. */
  running: boolean;
  note: string;
};

export type StartBlock = { id: string; name: string; suggestedUserId: string | null };
export type StartMember = { userId: string; name: string };

export function StartPlan({
  householdId,
  options,
  blocks,
  members,
}: {
  householdId: string;
  /** The next start weekday first, then running rounds from newest to oldest. */
  options: StartOption[];
  blocks: StartBlock[];
  members: StartMember[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("primary")}>
        {de.manage.startPlan}
      </button>
      {open && (
        <Sheet label={de.manage.startSheetTitle} onClose={() => setOpen(false)}>
          <StartPlanForm
            householdId={householdId}
            options={options}
            blocks={blocks}
            members={members}
            onClose={() => setOpen(false)}
          />
        </Sheet>
      )}
    </>
  );
}

function StartPlanForm({
  householdId,
  options,
  blocks,
  members,
  onClose,
}: {
  householdId: string;
  options: StartOption[];
  blocks: StartBlock[];
  members: StartMember[];
  onClose: () => void;
}) {
  const [day, setDay] = useState(options[0]?.day ?? "");
  const [manual, setManual] = useState(false);
  const [assigned, setAssigned] = useState<Record<string, string>>(() =>
    Object.fromEntries(blocks.map((b) => [b.id, b.suggestedUserId ?? members[0]?.userId ?? ""])),
  );
  const nameOf = (userId: string | null) => members.find((m) => m.userId === userId)?.name ?? "–";

  return (
    <ActionForm action={startPlanAction}>
      <input type="hidden" name="householdId" value={householdId} />
      <input type="hidden" name="assignMode" value={manual ? "manual" : "auto"} />

      <div className="flex min-h-11 items-center">
        <h2 className="flex-1 text-2xl font-bold">{de.manage.startSheetTitle}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={de.common.close}
          className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-surface-muted"
        >
          <CloseIcon width={20} height={20} strokeWidth={2} />
        </button>
      </div>

      <fieldset>
        <Legend>{de.manage.startWhen}</Legend>
        <div className="divide-y divide-border rounded-xl border border-border">
          {options.map((option) => (
            <label key={option.day} className="flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2">
              <input
                type="radio"
                name="startsOn"
                value={option.day}
                checked={option.day === day}
                onChange={() => setDay(option.day)}
                className="h-5 w-5 shrink-0 accent-accent"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{option.label}</span>
                <span className="block text-xs text-muted">{option.note}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <Legend>{de.manage.startBlocks}</Legend>
        {blocks.length === 0 ? (
          <p className="text-sm text-muted">{de.manage.startNoBlocks}</p>
        ) : (
          <>
            <div className="mb-2 flex gap-1.5">
              <Chip pressed={!manual} onClick={() => setManual(false)}>
                {de.manage.startAuto}
              </Chip>
              <Chip pressed={manual} onClick={() => setManual(true)}>
                {de.manage.startManual}
              </Chip>
            </div>
            <ul className="divide-y divide-border rounded-xl border border-border">
              {blocks.map((block) => (
                <li
                  key={block.id}
                  className="grid min-h-13 grid-cols-[minmax(0,1fr)_minmax(0,11rem)] items-center gap-3 px-3 py-1.5"
                >
                  <span className="truncate font-medium">{block.name}</span>
                  {manual ? (
                    <select
                      name={`block:${block.id}`}
                      value={assigned[block.id]}
                      aria-label={de.manage.startBlockFor(block.name)}
                      onChange={(event) => setAssigned((current) => ({ ...current, [block.id]: event.target.value }))}
                      className={inputClass}
                    >
                      {members.map((m) => (
                        <option key={m.userId} value={m.userId}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="truncate text-right text-sm text-muted">{nameOf(block.suggestedUserId)}</span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </fieldset>

      <SubmitButton className="mt-3 h-12 w-full text-base">{de.manage.startPlan}</SubmitButton>
    </ActionForm>
  );
}

function Legend({ children }: { children: ReactNode }) {
  return <legend className="mb-2 mt-3 text-xs font-bold uppercase tracking-wide text-muted">{children}</legend>;
}

function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cx(
        "h-9 rounded-full border px-3.5 text-sm font-semibold",
        pressed ? "border-accent bg-accent text-accent-contrast" : "border-border bg-surface",
      )}
    >
      {children}
    </button>
  );
}
