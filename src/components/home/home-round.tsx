"use client";

import { startTransition, useCallback, useEffect, useOptimistic, useRef, useState, type ReactNode } from "react";
import {
  complainItemAction,
  dismissHintAction,
  handOverInlineAction,
  rejectHandoverInlineAction,
  toggleItemAction,
} from "@/app/(household)/actions";
import { de } from "@/i18n/de";
import type { HomeBlock, HomeIncoming, HomeItem, HomeNotification, HomeRoundModel } from "@/lib/home-model";
import { SwitchIcon } from "../icons";
import { buttonClass, cx, Notice } from "../ui";
import {
  CheckCircle,
  ChevronDown,
  CommentBadge,
  ComplainedTag,
  Confetti,
  Description,
  InfoButton,
  Pie,
  Ring,
  type CheckState,
} from "./bits";
import { CommentsSheet } from "./comments-sheet";
import { ComplaintSheet } from "./complaint-sheet";
import { Countdown } from "./countdown";
import { Finale } from "./finale";
import { HandoverSheet, RejectSheet } from "./handover-sheets";
import { useLongPress } from "./long-press";
import { Notifications } from "./notifications";
import { playAllDone, playCheck } from "./sounds";

/** Optimistic state of a leaf while its check-off, undo or complaint is on its way. */
type LeafState = { completedBy: string | null; complained: boolean };
type Overrides = Record<string, LeafState>;
type OpenSheet =
  | { kind: "comments"; key: string }
  | { kind: "complaint"; item: HomeItem }
  | { kind: "handover"; card: HomeBlock; item: HomeItem | null; to?: string; reason?: string }
  | { kind: "reject"; incoming: HomeIncoming };

/** All leaves of a list of items (tasks without subtasks, and subtasks). */
function leavesOf(items: HomeItem[]): HomeItem[] {
  return items.flatMap((i) => (i.isLeaf ? [i] : leavesOf(i.subtasks)));
}

const stateIn = (overrides: Overrides, leaf: HomeItem): LeafState =>
  overrides[leaf.id] ?? { completedBy: leaf.completedBy, complained: leaf.complained };

function stats(items: HomeItem[], overrides: Overrides) {
  const leaves = leavesOf(items);
  let done = 0;
  let flagged = 0;
  for (const leaf of leaves) {
    const s = stateIn(overrides, leaf);
    if (s.completedBy) done++;
    else if (s.complained) flagged++;
  }
  return { done, flagged, total: leaves.length };
}

/**
 * The home screen of a running round (SPEC §15): time left and own progress,
 * notifications, the viewer's tasks and everyone else's blocks for
 * helping out. Checking off is optimistic and rewarded with confetti.
 */
export function HomeRound({ model, notifications }: { model: HomeRoundModel; notifications: HomeNotification[] }) {
  const { householdId, viewerId } = model;
  const [overrides, setOverride] = useOptimistic<Overrides, { id: string; state: LeafState }>(
    {},
    (current, { id, state }) => ({ ...current, [id]: state }),
  );
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [descOpen, setDescOpen] = useState<Record<string, boolean>>({});
  const [bursts, setBursts] = useState<Record<string, number>>({});
  const [cheers, setCheers] = useState<Record<string, number>>({});
  const [finale, setFinale] = useState(false);
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const longPress = useLongPress();
  const pending = useRef(new Set<string>());
  const timers = useRef<number[]>([]);
  const nonces = useRef(0);

  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => window.clearTimeout(t));
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [toast]);
  const setError = (text: string) => setToast({ text, error: true });

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  const stateOf = (leaf: HomeItem) => stateIn(overrides, leaf);
  const checkState = (leaf: HomeItem): CheckState => {
    const by = stateOf(leaf).completedBy;
    return !by ? "open" : by === viewerId ? "mine" : "other";
  };

  /** Plays the rewards for checking off `leaf` in `card`. */
  function celebrate(leaf: HomeItem, card: HomeBlock) {
    const next: Overrides = { ...overrides, [leaf.id]: { completedBy: viewerId, complained: false } };
    playCheck();
    const nonce = ++nonces.current;
    setBursts((b) => ({ ...b, [leaf.id]: nonce }));
    later(() => setBursts((b) => (b[leaf.id] === nonce ? omit(b, leaf.id) : b)), 1100);

    const mineCard = model.mine.find((b) => b.key === card.key);
    if (mineCard) {
      const { done, total } = stats(mineCard.items, next);
      if (done === total) {
        setCheers((c) => ({ ...c, [card.key]: nonce }));
        later(() => setCheers((c) => (c[card.key] === nonce ? omit(c, card.key) : c)), 1900);
      }
    }
    const all = model.mine.flatMap((b) => b.items);
    const before = stats(all, overrides);
    const after = stats(all, next);
    if (after.total > 0 && after.done === after.total && before.done < before.total) {
      later(() => {
        setFinale(true);
        playAllDone();
      }, 700);
    }
  }

  function send(id: string, state: LeafState, call: () => Promise<{ error?: string } | undefined>) {
    pending.current.add(id);
    startTransition(async () => {
      setOverride({ id, state });
      const result = await call();
      pending.current.delete(id);
      if (result?.error) setError(result.error);
    });
  }

  function toggle(leaf: HomeItem, card: HomeBlock) {
    if (pending.current.has(leaf.id)) return;
    const by = stateOf(leaf).completedBy;
    if (by && by !== viewerId) {
      setSheet({ kind: "complaint", item: leaf });
      return;
    }
    const check = !by;
    if (check) celebrate(leaf, card);
    const form = new FormData();
    form.set("householdId", householdId);
    form.set("itemId", leaf.id);
    form.set("mode", check ? "check" : "undo");
    send(leaf.id, { completedBy: check ? viewerId : null, complained: false }, () => toggleItemAction(form));
  }

  const complain = (item: HomeItem) => async (reason: string) => {
    setOverride({ id: item.id, state: { completedBy: null, complained: true } });
    const form = new FormData();
    form.set("householdId", householdId);
    form.set("itemId", item.id);
    form.set("reason", reason);
    const result = await complainItemAction(form);
    return result?.error ?? null;
  };

  /** Long press on a task (or a card's header for the whole block) opens the handover sheet. */
  function askHandOver(card: HomeBlock, item: HomeItem | null) {
    const progress = item ? stats([item], overrides) : null;
    const open = !progress || progress.done < progress.total;
    if (!(item ? item.canHandOver && open : card.canHandOver)) {
      setToast({ text: open ? de.errors.not_responsible : de.errors.nothing_open });
      return;
    }
    setSheet({ kind: "handover", card, item });
  }

  const handOver = (card: HomeBlock, item: HomeItem | null) => async (toUserId: string, reason: string) => {
    const form = new FormData();
    form.set("householdId", householdId);
    form.set("roundBlockId", card.roundBlockId);
    form.set("itemId", item?.id ?? "");
    form.set("toUserId", toUserId);
    form.set("reason", reason);
    const result = await handOverInlineAction(form);
    if (result?.error) return result.error;
    setToast({ text: de.handover.done(model.targets.find((t) => t.userId === toUserId)?.name ?? "") });
    return null;
  };

  const reject = (incoming: HomeIncoming) => async (reason: string) => {
    const form = new FormData();
    form.set("householdId", householdId);
    form.set("handoverId", incoming.handoverId);
    form.set("reason", reason);
    const result = await rejectHandoverInlineAction(form);
    if (result?.error) return result.error;
    setToast({ text: de.handover.rejectDone });
    return null;
  };

  const openBlock = useCallback(
    (roundBlockId: string) => {
      const keys = [`mine:${roundBlockId}`, `loose:${roundBlockId}`, `other:${roundBlockId}`];
      const key = keys.find((k) => [...model.mine, ...model.others].some((b) => b.key === k));
      if (!key) return;
      setOpen((o) => ({ ...o, [key]: true }));
      window.requestAnimationFrame(() =>
        document.getElementById(`card-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    },
    [model.mine, model.others],
  );
  const closeFinale = useCallback(() => setFinale(false), []);

  // Top bar: top-level tasks only; a task with subtasks counts once.
  const topItems = model.mine.flatMap((b) => b.items);
  const topDone = topItems.filter((i) => stats([i], overrides).done === stats([i], overrides).total).length;
  const topFlagged = topItems.filter((i) => {
    const s = stats([i], overrides);
    return s.done < s.total && s.flagged > 0;
  }).length;
  const allDone = topItems.length > 0 && topDone === topItems.length;

  // Thin bars of the others: their top-level tasks, done once all their leaves are.
  const leafById = new Map(leavesOf([...model.mine, ...model.others].flatMap((b) => b.items)).map((l) => [l.id, l]));
  const leafDone = (id: string) => {
    const leaf = leafById.get(id);
    return !!leaf && !!stateIn(overrides, leaf).completedBy;
  };
  const peers = model.peers.map((p) => ({
    userId: p.userId,
    name: p.name,
    done: p.tasks.filter((ids) => ids.every(leafDone)).length,
    total: p.tasks.length,
  }));

  const toggleOpen = (key: string) => setOpen((o) => ({ ...o, [key]: !o[key] }));
  const toggleDesc = (id: string) => setDescOpen((d) => ({ ...d, [id]: !d[id] }));
  const commentsBadge = (b: HomeBlock, onMuted: boolean, className: string) => (
    <CommentBadge
      count={b.comments.length}
      label={de.block.commentsOf(b.name, b.comments.length)}
      onClick={() => setSheet({ kind: "comments", key: b.key })}
      onMuted={onMuted}
      className={className}
    />
  );

  function leafRow(leaf: HomeItem, card: HomeBlock, size: "lg" | "md", extra?: ReactNode) {
    const state = checkState(leaf);
    const done = state !== "open";
    const s = stateOf(leaf);
    const label =
      state === "open"
        ? de.item.checkLabel(leaf.name)
        : state === "mine"
          ? de.item.undoLabel(leaf.name)
          : de.item.complainLabel(leaf.name, leaf.doneBy?.name ?? "");
    return (
      <li key={leaf.id}>
        <div className="flex items-start">
          <button
            type="button"
            {...longPress(() => askHandOver(card, leaf))}
            onClick={() => toggle(leaf, card)}
            aria-label={label}
            aria-pressed={state === "other" ? undefined : done}
            className={cx(
              "press-hold -ml-1.5 flex min-w-0 flex-1 items-start rounded-lg pl-1.5 text-left",
              size === "lg" ? "min-h-12 gap-3 py-[9px]" : "min-h-9 gap-2.5 py-2",
            )}
          >
            <CheckCircle
              state={state}
              size={size}
              initial={leaf.doneBy?.name.slice(0, 1).toUpperCase()}
              complained={s.complained}
              burst={bursts[leaf.id]}
            />
            <span className={cx("min-w-0 flex-1", size === "lg" && "pt-[3px]")}>
              <span
                className={cx(
                  "block leading-snug",
                  size === "lg" ? "text-[15px]" : "text-sm",
                  done ? "text-muted line-through decoration-1" : "text-text",
                )}
              >
                {leaf.name}
              </span>
              {state === "other" && leaf.doneBy && (
                <span className="mt-0.5 block text-xs text-accent-strong">
                  {de.item.doneBy(leaf.doneBy.name, leaf.doneBy.time)}
                </span>
              )}
              {leaf.note && <span className="mt-0.5 block text-xs text-muted">{leaf.note}</span>}
            </span>
            {!done && s.complained && <ComplainedTag />}
          </button>
          {leaf.description && (
            <InfoButton open={!!descOpen[leaf.id]} onClick={() => toggleDesc(leaf.id)} small={size === "md"} />
          )}
        </div>
        {leaf.description && descOpen[leaf.id] && <Description indent={size}>{leaf.description}</Description>}
        {extra}
      </li>
    );
  }

  function itemRow(item: HomeItem, card: HomeBlock) {
    const hint = item.hint && (
      <div className="mb-2 ml-[38px] rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn-strong">
        <p>{item.hint.text}</p>
        <div className="mt-1 flex gap-2">
          <button
            type="button"
            className={buttonClass("secondary", true)}
            onClick={() => setSheet({ kind: "handover", card, item, to: item.hint!.toUserId, reason: item.hint!.reason })}
          >
            {de.item.hintAction}
          </button>
          <form action={dismissHintAction}>
            <input type="hidden" name="householdId" value={householdId} />
            <input type="hidden" name="itemId" value={item.id} />
            <button type="submit" className={buttonClass("ghost", true)}>
              {de.item.hintDismiss}
            </button>
          </form>
        </div>
      </div>
    );
    if (item.isLeaf) return leafRow(item, card, "lg", hint);
    const { done, total } = stats(item.subtasks, overrides);
    const complete = total > 0 && done === total;
    return (
      <li key={item.id}>
        <div
          {...longPress(() => askHandOver(card, item))}
          className="press-hold -ml-1.5 flex items-start gap-3 rounded-lg pb-0.5 pl-1.5 pt-2.5"
        >
          <Pie done={done} total={total} />
          <span className="min-w-0 flex-1 pt-[3px]">
            <span
              className={cx(
                "block text-[15px] font-semibold leading-snug",
                complete ? "text-muted line-through decoration-1" : "text-text",
              )}
            >
              {item.name}
            </span>
            {item.note && <span className="mt-0.5 block text-xs text-muted">{item.note}</span>}
          </span>
          <span className="tabular pt-[5px] text-xs font-semibold text-muted">
            {done}/{total}
          </span>
          {item.description && (
            <InfoButton open={!!descOpen[item.id]} onClick={() => toggleDesc(item.id)} className="-mt-[9px]" />
          )}
        </div>
        {item.description && descOpen[item.id] && <Description indent="lg">{item.description}</Description>}
        {hint}
        <ul className="mb-1.5 ml-3 border-l-2 border-border pl-6">
          {item.subtasks.map((sub) => leafRow(sub, card, "md"))}
        </ul>
      </li>
    );
  }

  function myCard(b: HomeBlock) {
    const { done, flagged, total } = stats(b.items, overrides);
    const complete = total > 0 && done === total;
    const isOpen = !!open[b.key];
    const cheer = cheers[b.key];
    return (
      <div
        key={b.key}
        id={`card-${b.key}`}
        className={cx(
          "scroll-mt-20 rounded-[18px] border transition-colors duration-400",
          complete ? "border-accent-muted bg-accent-faint" : "border-border bg-surface",
        )}
      >
        <div className="relative">
          <button
            type="button"
            {...longPress(b.key.startsWith("mine:") ? () => askHandOver(b, null) : null)}
            onClick={() => toggleOpen(b.key)}
            aria-expanded={isOpen}
            aria-label={de.home.blockLabel(b.name, done, total, flagged)}
            className="press-hold flex w-full items-center gap-3.5 rounded-[17px] px-3.5 py-3 text-left"
          >
            <span className="relative h-12 w-12 shrink-0">
              <Ring done={done} flagged={flagged} total={total} />
              <span className="tabular absolute inset-0 flex items-center justify-center text-[13px] font-bold text-accent">
                {done}/{total}
              </span>
              {cheer && <Confetti big key={cheer} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-bold leading-tight">{b.name}</span>
              {b.from && <span className="mt-px block text-xs text-muted">{b.from}</span>}
            </span>
            {cheer && (
              <span key={cheer} className="cheer rounded-[10px] bg-accent-soft px-2 py-1 text-[13px] font-bold text-accent-strong">
                {de.home.cheer}
              </span>
            )}
            <span className="w-10 shrink-0" />
            <ChevronDown open={isOpen} />
          </button>
          {commentsBadge(b, false, "right-[46px]")}
        </div>
        {isOpen && (
          <div className="slide-in mx-3.5 border-t border-border">
            {b.incoming.map((h) => (
              <div key={h.handoverId} className="mt-2.5 flex items-start gap-2.5 rounded-xl bg-accent-soft px-3 py-2.5">
                <SwitchIcon width={17} height={17} strokeWidth={2.2} className="mt-px shrink-0 text-accent" />
                <div className="min-w-0 flex-1 text-sm leading-snug">
                  <p>{h.text}</p>
                  {h.reason && <p className="mt-0.5 text-[13px] text-muted">„{h.reason}“</p>}
                </div>
                <button
                  type="button"
                  onClick={() => setSheet({ kind: "reject", incoming: h })}
                  className="-my-1.5 -mr-1.5 h-9 shrink-0 rounded-lg px-2 text-[13px] font-bold text-accent hover:bg-surface"
                >
                  {de.item.reject}
                </button>
              </div>
            ))}
            <ul className="pb-1.5 pt-1">{b.items.map((item) => itemRow(item, b))}</ul>
          </div>
        )}
      </div>
    );
  }

  function smallLeaf(leaf: HomeItem, card: HomeBlock, sub = false) {
    const state = checkState(leaf);
    const done = state !== "open";
    const s = stateOf(leaf);
    const label =
      state === "open"
        ? de.item.checkLabel(leaf.name)
        : state === "mine"
          ? de.item.undoLabel(leaf.name)
          : de.item.complainLabel(leaf.name, leaf.doneBy?.name ?? "");
    return (
      <li key={leaf.id}>
        <button
          type="button"
          onClick={() => toggle(leaf, card)}
          aria-label={label}
          aria-pressed={state === "other" ? undefined : done}
          className={cx("flex w-full items-center gap-[9px] text-left text-[13px]", sub ? "min-h-8 py-0.5" : "min-h-10 py-1")}
        >
          <CheckCircle
            state={state}
            size="sm"
            initial={leaf.doneBy?.name.slice(0, 1).toUpperCase()}
            complained={s.complained}
            burst={bursts[leaf.id]}
          />
          <span className="min-w-0 flex-1">
            <span className={done ? "text-muted line-through decoration-1" : "text-text"}>{leaf.name}</span>
            {state === "mine" && <span className="text-xs text-accent-strong"> · {de.item.doneByYou}</span>}
          </span>
          {!done && s.complained && <ComplainedTag small />}
        </button>
      </li>
    );
  }

  /**
   * A task with subtasks among the others: the same layout as in the own cards (pie, name, count,
   * subtasks behind a guide line under the pie), only smaller and tighter.
   */
  function smallContainer(item: HomeItem, card: HomeBlock) {
    const { done, total } = stats(item.subtasks, overrides);
    const complete = total > 0 && done === total;
    return (
      <li key={item.id}>
        <div className="flex min-h-9 items-center gap-[9px] pt-0.5 text-[13px]">
          <Pie done={done} total={total} small />
          <span className={cx("min-w-0 flex-1 font-semibold", complete ? "text-muted line-through decoration-1" : "text-text")}>
            {item.name}
          </span>
          <span className="tabular text-xs font-semibold text-muted">
            {done}/{total}
          </span>
        </div>
        <ul className="mb-1 ml-2 border-l-2 border-border pl-[17px]">
          {item.subtasks.map((sub) => smallLeaf(sub, card, true))}
        </ul>
      </li>
    );
  }

  function otherRow(b: HomeBlock, last: boolean) {
    const { done, flagged, total } = stats(b.items, overrides);
    const isOpen = !!open[b.key];
    return (
      <div key={b.key} id={`card-${b.key}`} className={cx("scroll-mt-20", !last && "border-b border-border")}>
        <div className="relative">
          <button
            type="button"
            onClick={() => toggleOpen(b.key)}
            aria-expanded={isOpen}
            aria-label={de.home.blockLabel(de.home.othersRow(b.holder, b.name), done, total, flagged)}
            className="flex min-h-12 w-full items-center gap-2.5 py-1.5 text-left"
          >
            <span className="relative h-[30px] w-[30px] shrink-0">
              <Ring done={done} flagged={flagged} total={total} small />
              <span className="tabular absolute inset-0 flex items-center justify-center text-[9px] font-bold text-muted">
                {done}/{total}
              </span>
            </span>
            <span className="min-w-0 flex-1 text-sm text-muted">
              <b className="font-semibold text-text">{b.holder}</b> · {b.name}
            </span>
            <span className="w-[38px] shrink-0" />
            <ChevronDown open={isOpen} size={16} />
          </button>
          {commentsBadge(b, true, "right-[23px]")}
        </div>
        {isOpen && (
          <ul className="slide-in pb-2 pl-1.5">
            {b.items.map((item) => (item.isLeaf ? smallLeaf(item, b) : smallContainer(item, b)))}
          </ul>
        )}
      </div>
    );
  }

  const sheetBlock = sheet?.kind === "comments" ? [...model.mine, ...model.others].find((b) => b.key === sheet.key) : null;

  return (
    <div className="flex flex-col gap-[18px]">
      <section className="rounded-[18px] border border-border bg-surface px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <h1 className="text-sm font-bold">{model.title}</h1>
          <Countdown endsAt={model.endsAt} renderedAt={model.renderedAt} allDone={allDone} />
        </div>
        <div className="mt-3 flex gap-1.5">
          <div className="flex min-w-0 flex-1 flex-col gap-[9px]">
            <ProgressBar done={topDone} flagged={topFlagged} total={topItems.length} />
            {peers.length > 0 && <PeerBars peers={peers} />}
          </div>
          <div aria-hidden className="finish-line w-3 shrink-0 rounded-[2px]" />
        </div>
      </section>

      <Notifications householdId={householdId} items={notifications} onOpen={openBlock} />

      <section className="flex flex-col gap-2.5">
        <h2 className="text-[15px] font-bold">{de.home.myTasks}</h2>
        {model.paused && <Notice>{de.home.youArePaused}</Notice>}
        {model.mine.length === 0 && !model.paused && <Notice>{de.home.nothingForMe}</Notice>}
        {model.mine.map(myCard)}
      </section>

      {model.others.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[15px] font-bold">{de.home.others}</h2>
          <div className="rounded-2xl bg-surface-muted px-3 py-0.5">
            {model.others.map((b, i) => otherRow(b, i === model.others.length - 1))}
          </div>
        </section>
      )}

      {sheetBlock && (
        <CommentsSheet block={sheetBlock} householdId={householdId} viewerId={viewerId} onClose={() => setSheet(null)} />
      )}
      {sheet?.kind === "handover" && (
        <HandoverSheet
          what={
            sheet.item
              ? sheet.item.isLeaf
                ? de.handover.whatLeaf(sheet.item.name)
                : de.handover.whatItem(sheet.item.name)
              : de.handover.whatBlock(sheet.card.name)
          }
          targets={model.targets}
          defaultTo={sheet.to}
          defaultReason={sheet.reason}
          onSubmit={handOver(sheet.card, sheet.item)}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "reject" && (
        <RejectSheet
          what={sheet.incoming.what}
          info={sheet.incoming.reason ? `${sheet.incoming.text} „${sheet.incoming.reason}“` : sheet.incoming.text}
          onSubmit={reject(sheet.incoming)}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "complaint" && (
        <ComplaintSheet
          itemName={sheet.item.name}
          doneBy={sheet.item.doneBy?.name ?? ""}
          onSubmit={complain(sheet.item)}
          onClose={() => setSheet(null)}
        />
      )}
      {finale && <Finale roundNumber={model.roundNumber} onClose={closeFinale} />}
      {toast && (
        <p
          role={toast.error ? "alert" : "status"}
          className={cx(
            "slide-in pointer-events-none fixed inset-x-4 bottom-24 z-30 mx-auto max-w-md rounded-xl px-4 py-3 text-sm shadow-lg",
            toast.error ? "bg-danger-soft text-danger" : "bg-text text-bg",
          )}
        >
          {toast.text}
        </p>
      )}
    </div>
  );
}

/**
 * My progress: done part in the accent, complained part in yellow; the label
 * inverts over the fill. Nothing to do (0/0) counts as all done.
 */
function ProgressBar({ done, flagged, total }: { done: number; flagged: number; total: number }) {
  const pct = total ? (done / total) * 100 : 100;
  const flagPct = total ? (flagged / total) * 100 : 0;
  const label = de.home.doneCount(done, total);
  return (
    <div
      role="img"
      aria-label={de.home.progressLabel(done, total, flagged)}
      className="relative h-6 overflow-hidden rounded-xl bg-surface-muted"
    >
      <div className="bar-fill absolute inset-y-0 bg-flag" style={{ left: `${pct}%`, width: `${flagPct}%` }} />
      <div aria-hidden className="tabular absolute inset-0 flex items-center justify-center text-xs font-bold text-text">
        {label}
      </div>
      <div className="bar-fill absolute inset-y-0 left-0 bg-accent" style={{ width: `${pct}%` }} />
      <div
        aria-hidden
        className="bar-fill tabular absolute inset-0 flex items-center justify-center text-xs font-bold text-accent-contrast"
        style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}
      >
        {label}
      </div>
    </div>
  );
}

/**
 * The others' progress under my bar: one 2px line each with a dot carrying
 * their initial at its tip; in the accent once they are through.
 */
function PeerBars({ peers }: { peers: { userId: string; name: string; done: number; total: number }[] }) {
  return (
    <div role="group" aria-label={de.home.peersLabel} className="flex flex-col gap-[9px] px-[7px] pb-1.5">
      {peers.map((p) => {
        const pct = p.total ? (p.done / p.total) * 100 : 100;
        const finished = p.done === p.total;
        return (
          <div
            key={p.userId}
            role="img"
            aria-label={de.home.peerProgressLabel(p.name, p.done, p.total)}
            className="relative h-0.5 rounded-[1px] bg-border"
          >
            <div
              className={cx("bar-fill absolute inset-y-0 left-0 rounded-[1px]", finished ? "bg-accent" : "bg-peer")}
              style={{ width: `${pct}%` }}
            />
            <span
              aria-hidden
              className={cx(
                "bar-fill absolute -top-1.5 -ml-[7px] flex h-3.5 w-3.5 items-center justify-center rounded-full text-[8px] font-bold",
                finished ? "bg-accent text-accent-contrast" : "bg-peer text-surface",
              )}
              style={{ left: `${pct}%` }}
            >
              {p.name.slice(0, 1).toUpperCase()}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}
