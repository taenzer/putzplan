"use client";

import {
  Fragment,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type CSSProperties,
} from "react";
import { AvatarCircle } from "@/components/avatar";
import { SheetHeader } from "@/components/home/bits";
import { CheckIcon, ExpandIcon, PauseIcon, RefreshIcon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { cx } from "@/components/ui";
import { de } from "@/i18n/de";
import type { Avatar } from "@/lib/avatar";
import type { PlanBlockView } from "@/server/queries/household-view";
import { loadPastPlanRoundsAction, loadUpcomingPlanRoundsAction, setRoundPauseAction } from "../actions";
import type { PlanModel, PlanRound, PlanRoundsChunk } from "./model";

/**
 * Client part of the plan page (SPEC §6.3, §15): a grid with one row per
 * round and one column per member, under column heads that stay at the top.
 * It opens with the running round on top and loads more upcoming rounds while
 * scrolling down. Past rounds (with what got done) take a deliberate pull at
 * the top – like pull-to-refresh, or a fresh wheel/trackpad scroll up there –
 * and then load further while scrolling up. Tapping a cell opens a
 * sheet with the member's blocks and tasks in that round and, where allowed,
 * the switch to pause them; tapping an upcoming round's date or pause box
 * opens the pauses of the whole round.
 */

/** Pause target for the whole household. */
const HOUSEHOLD = "household";
/** Column of blocks held by no current member (orphaned, or a former member's). */
const OTHERS = "others";
/** Height of the household header (app/(household)/layout.tsx), below which the column heads stick. */
const HEADER_TOP = "calc(63px + env(safe-area-inset-top))";
const HEADER_PX = 63;
/** How far ahead of the visible area more rounds are loaded. */
const PRELOAD_PX = 600;
/** Pull at the top: distance that loads past rounds, the most it moves, and where it rests while loading. */
const PULL_THRESHOLD = 64;
const PULL_MAX = 110;
const PULL_HOLD = 48;
/** Pull per pixel dragged (touch) or scrolled (wheel) – the resistance. */
const TOUCH_RESISTANCE = 0.5;
const WHEEL_RESISTANCE = 0.35;
/** A wheel gesture ends after this long without wheel events. */
const WHEEL_IDLE_MS = 180;

/** A member, or the column of blocks without a current member (no avatar). */
type Column = { id: string; name: string; avatar: Avatar | null };
/** Open sheet: one member's cell, or the pauses of a whole round. */
type OpenSheet = { roundKey: string; columnId: string | null };
type Direction = "past" | "upcoming";
type PullPhase = "idle" | "pulling" | "armed" | "loading";

/** Moves the rounds down by `px` and opens the pull hint above them by as much. */
function movePull(content: HTMLElement | null, hint: HTMLElement | null, px: number, animate: boolean) {
  if (content) {
    content.style.transition = animate ? "transform 200ms ease-out" : "none";
    content.style.transform = px > 0 ? `translateY(${px}px)` : "";
  }
  if (hint) {
    hint.style.transition = animate ? "height 200ms ease-out" : "none";
    hint.style.height = `${px}px`;
  }
}

/** Whether an element is within `PRELOAD_PX` of the visible area. */
function isNear(element: HTMLElement | null): boolean {
  if (!element) return false;
  const box = element.getBoundingClientRect();
  return box.bottom > -PRELOAD_PX && box.top < window.innerHeight + PRELOAD_PX;
}

export function PlanView({ model }: { model: PlanModel }) {
  const [, startTransition] = useTransition();
  const [overrides, setOverride] = useOptimistic<Record<string, boolean>, { key: string; paused: boolean }>(
    {},
    (current, { key, paused }) => ({ ...current, [key]: paused }),
  );
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Rounds loaded while scrolling: past ones (oldest first) above the running round, upcoming ones below.
  const [past, setPast] = useState<PlanRoundsChunk>({
    rounds: [],
    more: model.hasPast,
  });
  const [upcoming, setUpcoming] = useState<PlanRoundsChunk>(model.upcoming);
  const [failed, setFailed] = useState<Record<Direction, boolean>>({
    past: false,
    upcoming: false,
  });
  /** Bumped when a load settles, so the loaders look again whether more is needed. */
  const [settled, setSettled] = useState(0);
  const loading = useRef<Record<Direction, boolean>>({
    past: false,
    upcoming: false,
  });
  const [near, setNear] = useState<Record<"top" | "bottom", boolean>>({
    top: false,
    bottom: false,
  });
  const topEdge = useRef<HTMLDivElement>(null);
  const bottomEdge = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  /** First row on screen before older rounds are added above it, to keep it in place. */
  const anchor = useRef<{ key: string; top: number } | null>(null);
  const stickAt = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  // Pull at the top for past rounds; the distance is applied to the DOM directly, not rendered.
  const [pull, setPull] = useState<PullPhase>("idle");
  const pullContent = useRef<HTMLDivElement>(null);
  const pullHint = useRef<HTMLDivElement>(null);
  const pullDistance = useRef(0);
  const touch = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const wheel = useRef({ fromBelow: false, sum: 0 });

  const rounds = [...past.rounds, ...(model.running ? [model.running] : []), ...upcoming.rounds];

  // The column heads cast a shadow once they stick below the household header.
  useEffect(() => {
    const marker = stickAt.current;
    if (!marker) return;
    const observer = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting), {
      rootMargin: `-${HEADER_PX + 1}px 0px 0px 0px`,
    });
    observer.observe(marker);
    return () => observer.disconnect();
  }, []);

  // Watches both ends of the list; the loaders below act when one comes near.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) =>
        setNear((current) => {
          const next = { ...current };
          for (const entry of entries) next[entry.target === topEdge.current ? "top" : "bottom"] = entry.isIntersecting;
          return next;
        }),
      { rootMargin: `${PRELOAD_PX}px 0px` },
    );
    if (topEdge.current) observer.observe(topEdge.current);
    if (bottomEdge.current) observer.observe(bottomEdge.current);
    return () => observer.disconnect();
  }, []);

  /** Loads the next page of past rounds (newest first) above the ones shown. */
  function loadOlder() {
    if (!past.more || loading.current.past) return;
    loading.current.past = true;
    setFailed((current) => ({ ...current, past: false }));
    const before = past.rounds[0]?.startsAt ?? model.running?.startsAt ?? upcoming.rounds[0]?.startsAt ?? null;
    loadPastPlanRoundsAction(model.householdId, before)
      .then((chunk) => {
        const first = list.current?.querySelector<HTMLElement>("[data-round]");
        anchor.current = first
          ? {
              key: first.dataset.round!,
              top: first.getBoundingClientRect().top,
            }
          : null;
        setPast((current) => ({
          rounds: [...chunk.rounds.toReversed(), ...current.rounds],
          more: chunk.more,
        }));
        setPull("idle");
      })
      .catch(() => {
        setFailed((current) => ({ ...current, past: true }));
        pullDistance.current = 0;
        movePull(pullContent.current, pullHint.current, 0, true);
        setPull("idle");
      })
      .finally(() => {
        loading.current.past = false;
        setSettled((n) => n + 1);
      });
  }
  const loadOlderOnScroll = useEffectEvent(loadOlder);

  // Once past rounds are shown, older ones follow while scrolling up.
  useEffect(() => {
    if (past.rounds.length === 0 || !near.top || !past.more || failed.past || loading.current.past) return;
    if (isNear(topEdge.current)) loadOlderOnScroll();
  }, [near.top, past, failed.past, settled]);

  // Older rounds were added above: the pull hint closes, and the page scrolls
  // by their height so nothing on screen moves – the newest of them peeks out.
  useLayoutEffect(() => {
    const saved = anchor.current;
    anchor.current = null;
    if (!saved) return;
    pullDistance.current = 0;
    movePull(pullContent.current, pullHint.current, 0, false);
    const row = list.current?.querySelector<HTMLElement>(`[data-round="${CSS.escape(saved.key)}"]`);
    if (row) window.scrollBy(0, row.getBoundingClientRect().top - saved.top);
  }, [past]);

  // The pull gesture. Only past rounds not shown yet can be pulled for, and
  // only by a gesture that starts at the top: the momentum of scrolling up to
  // the running round stops there.
  const canPull = () => past.more && past.rounds.length === 0 && sheet === null && !loading.current.past;
  function pullTo(px: number) {
    pullDistance.current = Math.min(PULL_MAX, Math.max(0, px));
    movePull(pullContent.current, pullHint.current, pullDistance.current, false);
    setPull(pullDistance.current >= PULL_THRESHOLD ? "armed" : "pulling");
  }
  function release() {
    if (pullDistance.current >= PULL_THRESHOLD) {
      pullDistance.current = PULL_HOLD;
      movePull(pullContent.current, pullHint.current, PULL_HOLD, true);
      setPull("loading");
      loadOlder();
    } else {
      pullDistance.current = 0;
      movePull(pullContent.current, pullHint.current, 0, true);
      setPull("idle");
    }
  }
  const onTouchStart = useEffectEvent((event: TouchEvent) => {
    touch.current = null;
    const inSheet = event.target instanceof Element && event.target.closest("dialog");
    if (!canPull() || window.scrollY > 0 || inSheet || event.touches.length !== 1) return;
    touch.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
      active: false,
    };
  });
  const onTouchMove = useEffectEvent((event: TouchEvent) => {
    const start = touch.current;
    if (!start) return;
    const dx = event.touches[0].clientX - start.x;
    const dy = event.touches[0].clientY - start.y;
    if (!start.active) {
      // Scrolling the page or swiping sideways: not a pull.
      if (dy < 0 || window.scrollY > 0 || Math.abs(dx) > dy) {
        if (dy < 0 || window.scrollY > 0) touch.current = null;
        return;
      }
      start.active = true;
    }
    if (event.cancelable) event.preventDefault();
    pullTo(dy * TOUCH_RESISTANCE);
  });
  const onTouchEnd = useEffectEvent(() => {
    const start = touch.current;
    touch.current = null;
    if (start?.active) release();
  });
  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (window.scrollY > 0) wheel.current.fromBelow = true;
    if (window.scrollY > 0 || event.deltaY >= 0 || !canPull() || wheel.current.fromBelow) {
      if (event.deltaY > 0 && pull !== "loading" && pullDistance.current > 0) {
        wheel.current.sum = 0;
        pullTo(0);
        release();
      }
      return;
    }
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    wheel.current.sum -= event.deltaY * unit;
    pullTo(wheel.current.sum * WHEEL_RESISTANCE);
  });
  const onWheelIdle = useEffectEvent(() => {
    wheel.current = { fromBelow: false, sum: 0 };
    if (pull !== "loading" && pullDistance.current > 0) release();
  });
  useEffect(() => {
    let idle = 0;
    const onWheelEvent = (event: WheelEvent) => {
      onWheel(event);
      window.clearTimeout(idle);
      idle = window.setTimeout(() => onWheelIdle(), WHEEL_IDLE_MS);
    };
    const start = (event: TouchEvent) => onTouchStart(event);
    const move = (event: TouchEvent) => onTouchMove(event);
    const end = () => onTouchEnd();
    window.addEventListener("touchstart", start, { passive: true });
    // Not passive: a pull keeps the page from scrolling or bouncing.
    window.addEventListener("touchmove", move, { passive: false });
    window.addEventListener("touchend", end);
    window.addEventListener("touchcancel", end);
    window.addEventListener("wheel", onWheelEvent, { passive: true });
    return () => {
      window.clearTimeout(idle);
      window.removeEventListener("touchstart", start);
      window.removeEventListener("touchmove", move);
      window.removeEventListener("touchend", end);
      window.removeEventListener("touchcancel", end);
      window.removeEventListener("wheel", onWheelEvent);
    };
  }, []);

  // While past rounds can be pulled for, the browser's own pull-to-refresh and bounce stay out of the way.
  const pullable = past.more && past.rounds.length === 0;
  useEffect(() => {
    if (!pullable) return;
    const root = document.documentElement;
    const previous = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = "none";
    return () => {
      root.style.overscrollBehaviorY = previous;
    };
  }, [pullable]);

  // More upcoming rounds at the bottom.
  useEffect(() => {
    if (!near.bottom || !upcoming.more || failed.upcoming || loading.current.upcoming || !isNear(bottomEdge.current)) {
      return;
    }
    loading.current.upcoming = true;
    const from = upcoming.rounds.length;
    loadUpcomingPlanRoundsAction(model.householdId, from)
      .then((chunk) =>
        setUpcoming((current) =>
          current.rounds.length === from ? { rounds: [...current.rounds, ...chunk.rounds], more: chunk.more } : current,
        ),
      )
      .catch(() => setFailed((current) => ({ ...current, upcoming: true })))
      .finally(() => {
        loading.current.upcoming = false;
        setSettled((n) => n + 1);
      });
  }, [near.bottom, upcoming, failed.upcoming, settled, model.householdId]);

  const isPaused = (round: PlanRound, target: string) =>
    overrides[`${round.key}:${target}`] ??
    (target === HOUSEHOLD ? round.householdPause : round.pausedUserIds.includes(target));
  const canPause = (round: PlanRound, target: string) =>
    round.pauseDay !== null && (model.isAdmin || target === model.viewerId);

  const current = new Set(model.people.map((p) => p.id));
  const othersOf = (round: PlanRound) => round.blocks.filter((b) => b.userId === null || !current.has(b.userId));
  const columns: Column[] = [
    ...model.people,
    ...(rounds.some((r) => othersOf(r).length > 0) ? [{ id: OTHERS, name: de.plan.others, avatar: null }] : []),
  ];
  const grid: CSSProperties = {
    gridTemplateColumns: `4.75rem repeat(${columns.length}, minmax(0, 1fr))`,
  };
  const blocksOf = (round: PlanRound, columnId: string) =>
    columnId === OTHERS ? othersOf(round) : round.blocks.filter((b) => b.userId === columnId);
  const holderOf = (block: PlanBlockView) =>
    block.userId && model.formerNames[block.userId]
      ? de.plan.formerMember(model.formerNames[block.userId])
      : de.common.orphaned;
  const roundName = (round: PlanRound) =>
    `${round.title}${round.phase === "running" ? ` (${de.plan.current})` : ""}, ${round.period}`;

  /**
   * Sets a pause. Pausing a round changes who gets what in all rounds after
   * it, so the upcoming rounds are loaded again afterwards.
   */
  function setPause(round: PlanRound, target: string, paused: boolean) {
    setError(null);
    const count = upcoming.rounds.length;
    startTransition(async () => {
      setOverride({ key: `${round.key}:${target}`, paused });
      const result = await setRoundPauseAction(model.householdId, {
        target,
        day: round.pauseDay!,
        paused,
      });
      if (result?.error) {
        setError(result.error);
        return;
      }
      try {
        const fresh = await loadUpcomingPlanRoundsAction(model.householdId, 0, count);
        startTransition(() => setUpcoming(fresh));
      } catch {
        // The rounds stay as they were until the next load.
      }
    });
  }

  function retry(direction: Direction) {
    if (direction === "past") loadOlder();
    else setFailed((current) => ({ ...current, upcoming: false }));
  }

  function open(roundKey: string, columnId: string | null) {
    setError(null);
    setSheet({ roundKey, columnId });
  }
  const close = () => setSheet(null);
  const sheetRound = sheet && rounds.find((r) => r.key === sheet.roundKey);
  const sheetColumn = sheet?.columnId ? columns.find((c) => c.id === sheet.columnId) : undefined;

  return (
    <div>
      <div ref={stickAt} aria-hidden />
      {/* Column heads: a row like the rounds below, in the style of the date tiles. */}
      <div
        aria-hidden
        className={cx(
          "sticky z-10 -mx-4 mb-1.5 grid gap-1 bg-bg/95 px-4 pt-1.5 backdrop-blur transition-shadow",
          stuck && "shadow-[0_10px_14px_-12px_rgb(0_0_0/0.3)]",
        )}
        style={{ ...grid, top: HEADER_TOP }}
      >
        <span className="flex gap-1">
          {[de.plan.from, de.plan.to].map((label) => (
            <span
              key={label}
              className="flex min-w-0 flex-1 items-center justify-center rounded-lg bg-plan-date text-[11px] font-medium text-muted"
            >
              {label}
            </span>
          ))}
        </span>
        {columns.map((column) => (
          <span
            key={column.id}
            className="flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg bg-plan-date px-1 py-1"
          >
            {column.avatar ? (
              <AvatarCircle
                avatar={column.avatar}
                size={24}
                className={column.id === model.viewerId ? "ring-2 ring-accent ring-offset-1 ring-offset-plan-date" : undefined}
              />
            ) : (
              <span
                aria-hidden
                className="flex h-6 w-6 items-center justify-center rounded-full bg-warn-soft text-[11px] font-bold text-warn"
              >
                ?
              </span>
            )}
            <span
              className={cx(
                "max-w-full truncate text-[11px] font-semibold",
                column.id === model.viewerId ? "text-accent-strong" : "text-text",
              )}
            >
              {column.name}
            </span>
          </span>
        ))}
        {/* Same hairline as the month separators; a border, so it snaps to whole device pixels. */}
        <span className="col-span-full mt-1 border-t border-border" />
      </div>

      {pullable && (
        // For keyboards and screen readers, which cannot pull: hidden until focused.
        <button
          type="button"
          onClick={loadOlder}
          className="sr-only focus-visible:not-sr-only focus-visible:mb-1.5 focus-visible:block focus-visible:w-full focus-visible:rounded-lg focus-visible:py-2 focus-visible:text-xs focus-visible:font-semibold focus-visible:text-accent-strong"
        >
          {de.plan.showPast}
        </button>
      )}
      <div className="relative">
        <div
          ref={pullHint}
          aria-hidden
          className="absolute inset-x-0 top-0 flex h-0 items-center justify-center overflow-hidden"
        >
          <PullHint phase={pull} />
        </div>
        <div ref={pullContent}>
          <div ref={topEdge} aria-hidden />
          {failed.past && <ListEdge more failed loadingText={de.plan.loadingPast} onRetry={() => retry("past")} />}

          <div ref={list} className="space-y-1">
            {rounds.map((round, index) => {
              const householdOn = isPaused(round, HOUSEHOLD);
              // Everyone paused counts as a household pause (SPEC §6.3).
              const everyoneOff = round.memberIds.length > 0 && round.memberIds.every((id) => isPaused(round, id));
              const roundOff = householdOn || everyoneOff || (round.paused && round.pauseDay === null);
              const offNote = de.plan.roundPausedNote(householdOn || (round.pauseDay === null && round.householdPause));
              const newMonth = index > 0 && rounds[index - 1].month.key !== round.month.key;
              return (
                <Fragment key={round.key}>
                  {newMonth && (
                    <div
                      role="separator"
                      aria-label={round.month.label}
                      className="flex items-center gap-2 pb-0.5 pt-2.5"
                    >
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                        {round.month.label}
                      </span>
                      <span aria-hidden className="flex-1 border-t border-border" />
                    </div>
                  )}
                  <div data-round={round.key} className="grid gap-1" style={grid}>
                    <DateTile
                      round={round}
                      off={roundOff}
                      label={roundName(round)}
                      onClick={model.isAdmin && round.pauseDay !== null ? () => open(round.key, null) : undefined}
                    />

                    {roundOff ? (
                      round.pauseDay !== null ? (
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          aria-label={`${roundName(round)}: ${de.plan.pause}, ${offNote}`}
                          onClick={() => open(round.key, null)}
                          className="hatched flex min-h-12 items-center justify-center rounded-lg border border-border bg-plan-cell px-2 transition hover:border-muted/40 active:scale-[0.99]"
                          style={{ gridColumn: `span ${columns.length}` }}
                        >
                          <PauseLabel note={offNote} />
                        </button>
                      ) : (
                        <div
                          aria-label={`${roundName(round)}: ${de.plan.pause}, ${offNote}`}
                          className="hatched flex min-h-12 items-center justify-center rounded-lg border border-border bg-plan-cell px-2"
                          style={{ gridColumn: `span ${columns.length}` }}
                        >
                          <PauseLabel note={offNote} />
                        </div>
                      )
                    ) : (
                      columns.map((column) => {
                        const others = column.id === OTHERS;
                        const blocks = blocksOf(round, column.id);
                        const paused = !others && isPaused(round, column.id);
                        const notYet =
                          !others && !paused && blocks.length === 0 && !round.memberIds.includes(column.id);
                        const state = paused
                          ? de.plan.memberPaused
                          : blocks.length > 0
                            ? blocks
                                .map((b) =>
                                  round.phase === "past" ? de.plan.blockState(b.name, b.done, b.total) : b.name,
                                )
                                .join(", ")
                            : notYet
                              ? de.plan.notYet
                              : de.plan.free;
                        return (
                          <button
                            key={column.id}
                            type="button"
                            aria-haspopup="dialog"
                            aria-label={de.plan.cellLabel(column.name, roundName(round), state)}
                            onClick={() => open(round.key, column.id)}
                            className={cx(
                              "flex min-h-12 min-w-0 flex-col justify-center gap-0.5 rounded-lg border border-border bg-plan-cell p-1 text-center transition hover:border-muted/40 active:scale-[0.97]",
                              paused && "hatched",
                            )}
                          >
                            {paused ? (
                              <PauseLabel />
                            ) : blocks.length > 0 ? (
                              blocks.map((block) => (
                                <BlockChip key={block.id} block={block} past={round.phase === "past"} />
                              ))
                            ) : (
                              <span className="text-[11px] text-muted">{notYet ? de.plan.notYetShort : state}</span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </Fragment>
              );
            })}
          </div>

          <ListEdge
            more={upcoming.more}
            failed={failed.upcoming}
            loadingText={de.plan.loadingUpcoming}
            endText={de.plan.endOfPlan}
            onRetry={() => retry("upcoming")}
          />
          <div ref={bottomEdge} aria-hidden />
        </div>
      </div>

      {sheetRound && sheetColumn && (
        <Sheet label={`${sheetColumn.name}, ${sheetRound.title}`} onClose={close}>
          <SheetHeader title={sheetColumn.name} sub={`${sheetRound.title}, ${sheetRound.period}`} onClose={close} />
          {sheetColumn.id !== OTHERS && canPause(sheetRound, sheetColumn.id) && (
            <div className="mb-4 rounded-xl border border-border">
              <SwitchRow
                label={de.plan.pauseSwitch}
                note={isPaused(sheetRound, HOUSEHOLD) ? de.plan.pauseSwitchHousehold : de.plan.pauseSwitchNote}
                checked={isPaused(sheetRound, HOUSEHOLD) || isPaused(sheetRound, sheetColumn.id)}
                disabled={isPaused(sheetRound, HOUSEHOLD)}
                onToggle={() => setPause(sheetRound, sheetColumn.id, !isPaused(sheetRound, sheetColumn.id))}
              />
            </div>
          )}
          <DetailBlocks
            round={sheetRound}
            blocks={blocksOf(sheetRound, sheetColumn.id)}
            holderOf={sheetColumn.id === OTHERS ? holderOf : undefined}
            paused={
              sheetColumn.id !== OTHERS && (isPaused(sheetRound, HOUSEHOLD) || isPaused(sheetRound, sheetColumn.id))
            }
          />
          <ErrorNote error={error} />
        </Sheet>
      )}

      {sheetRound && sheet && !sheet.columnId && sheetRound.pauseDay && (
        <Sheet label={sheetRound.title} onClose={close}>
          <SheetHeader title={sheetRound.title} sub={sheetRound.period} onClose={close} />
          {model.isAdmin && (
            <div className="mb-4 rounded-xl border border-border">
              <SwitchRow
                label={de.plan.roundSwitch}
                note={de.plan.roundSwitchNote}
                checked={isPaused(sheetRound, HOUSEHOLD)}
                onToggle={() => setPause(sheetRound, HOUSEHOLD, !isPaused(sheetRound, HOUSEHOLD))}
              />
            </div>
          )}
          <h3 className="mb-1.5 text-sm font-semibold text-muted">{de.plan.whoPauses}</h3>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {model.people
              .filter((person) => canPause(sheetRound, person.id))
              .map((person) => (
                <li key={person.id}>
                  <SwitchRow
                    label={person.name}
                    checked={isPaused(sheetRound, HOUSEHOLD) || isPaused(sheetRound, person.id)}
                    disabled={isPaused(sheetRound, HOUSEHOLD)}
                    onToggle={() => setPause(sheetRound, person.id, !isPaused(sheetRound, person.id))}
                  />
                </li>
              ))}
          </ul>
          <ErrorNote error={error} />
        </Sheet>
      )}
    </div>
  );
}

/** What the pull at the top does: pull further, release to load, loading. */
function PullHint({ phase }: { phase: PullPhase }) {
  return (
    <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
      {phase === "loading" ? (
        <RefreshIcon width={14} height={14} className="animate-spin" />
      ) : (
        <ExpandIcon
          width={14}
          height={14}
          className={cx("transition-transform duration-200", phase === "armed" && "rotate-180")}
        />
      )}
      {phase === "loading" ? de.plan.loadingPast : phase === "armed" ? de.plan.releaseForPast : de.plan.pullForPast}
    </span>
  );
}

/**
 * End of the list in one direction: loading more, a retry after an error, or
 * where the plan ends (nothing when there is no `endText`).
 */
function ListEdge({
  more,
  failed,
  loadingText,
  endText,
  onRetry,
}: {
  more: boolean;
  failed: boolean;
  loadingText: string;
  endText?: string;
  onRetry: () => void;
}) {
  if (!more && !endText) return null;
  return (
    <p
      className="flex min-h-9 items-center justify-center gap-2 py-1.5 text-center text-xs text-muted"
      aria-live="polite"
    >
      {!more ? (
        endText
      ) : failed ? (
        <>
          {de.plan.loadFailed}
          <button type="button" onClick={onRetry} className="font-semibold text-accent-strong underline">
            {de.plan.retry}
          </button>
        </>
      ) : (
        loadingText
      )}
    </p>
  );
}

/**
 * A block in a cell. In past rounds it shows what got done: a check when
 * complete, otherwise done/total (amber, red when nothing was done). Green
 * means "done" only; the viewer's column is marked in its head alone.
 */
function BlockChip({ block, past }: { block: PlanBlockView; past: boolean }) {
  const base = "flex min-w-0 items-center justify-center gap-0.5 rounded-md px-1 text-[11px] font-medium leading-5";
  if (!past) {
    return (
      <span className={cx(base, "bg-surface-muted text-text")}>
        <span className="truncate">{block.name}</span>
      </span>
    );
  }
  const complete = block.done >= block.total;
  return (
    <span
      className={cx(
        base,
        complete
          ? "bg-accent-soft text-accent-strong"
          : block.done === 0
            ? "bg-danger-soft text-danger"
            : "bg-warn-soft text-warn",
      )}
    >
      {complete && <CheckIcon width={11} height={11} strokeWidth={3} className="shrink-0" />}
      <span className="truncate">{block.name}</span>
      {!complete && <span className="tabular shrink-0">{de.plan.progress(block.done, block.total)}</span>}
    </span>
  );
}

/**
 * The round as two calendar tiles, first and last day (day of month over the
 * short month).
 * The running round is filled in the accent, a paused one hatched, past ones
 * are muted. For the admin it opens an upcoming round's pauses.
 */
function DateTile({
  round,
  off,
  label,
  onClick,
}: {
  round: PlanRound;
  off: boolean;
  label: string;
  onClick?: () => void;
}) {
  const className = cx("flex min-h-12 gap-1", onClick && "transition hover:brightness-95 active:scale-[0.97]");
  const content = round.tiles.map((tile, i) => (
    <span
      key={i}
      className={cx(
        "flex min-w-0 flex-1 flex-col items-center justify-center rounded-lg leading-none",
        round.phase === "running"
          ? "bg-accent text-accent-contrast"
          : off
            ? "hatched bg-plan-date text-muted"
            : round.phase === "past"
              ? "bg-plan-date text-muted"
              : "bg-plan-date text-text",
      )}
    >
      <span className="tabular text-[15px] font-bold tracking-tight">{tile.day}</span>
      <span className={cx("mt-1 text-[11px] font-medium", round.phase !== "running" && "text-muted")}>
        {tile.month}
      </span>
    </span>
  ));
  return onClick ? (
    <button type="button" aria-haspopup="dialog" aria-label={label} onClick={onClick} className={className}>
      {content}
    </button>
  ) : (
    <div role="img" aria-label={label} className={className}>
      {content}
    </div>
  );
}

/** "Pause" with its icon on a small plate, readable on the hatched background. */
function PauseLabel({ note }: { note?: string }) {
  return (
    <span className="mx-auto inline-flex max-w-full items-center gap-1 rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-muted">
      <PauseIcon width={13} height={13} strokeWidth={2.2} className="shrink-0" />
      <span className="truncate">
        {de.plan.pause}
        {note && <span className="font-normal"> · {note}</span>}
      </span>
    </span>
  );
}

function ErrorNote({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
      {error}
    </p>
  ) : null;
}

/**
 * Blocks of one person in one round with their tasks (cell sheet): what got
 * done in past and running rounds, what is expected in upcoming ones.
 */
function DetailBlocks({
  round,
  blocks,
  paused,
  holderOf,
}: {
  round: PlanRound;
  blocks: PlanBlockView[];
  paused: boolean;
  /** Who held a block, for the column of blocks without a current member. */
  holderOf?: (block: PlanBlockView) => string;
}) {
  const past = round.phase === "past";
  const showState = round.phase !== "upcoming";
  if (paused || blocks.length === 0) {
    const text = paused
      ? past
        ? de.plan.memberPausedPast
        : de.plan.memberPausedLong
      : past
        ? de.plan.freePast
        : de.plan.freeLong;
    return <p className="py-2 text-sm text-muted">{text}</p>;
  }
  return (
    <div className="space-y-4">
      {blocks.map((block) => (
        <section key={block.id}>
          <h3 className="flex items-baseline justify-between gap-2 font-semibold">
            {block.name}
            {showState && (
              <span
                className={cx(
                  "tabular text-sm font-normal",
                  past && block.done < block.total ? (block.done === 0 ? "text-danger" : "text-warn") : "text-muted",
                )}
              >
                {de.plan.progress(block.done, block.total)}
              </span>
            )}
          </h3>
          {holderOf && <p className="text-xs text-muted">{holderOf(block)}</p>}
          <ul className="mt-1">
            {block.tasks.map((task, i) => (
              <li key={i} className="py-1">
                <TaskLine name={task.name} description={task.description} done={task.done} showState={showState} />
                {task.subtasks.length > 0 && (
                  <ul className="ml-[9px] mt-1 border-l-2 border-border pl-4">
                    {task.subtasks.map((subtask, j) => (
                      <li key={j} className="py-1">
                        <TaskLine
                          name={subtask.name}
                          description={subtask.description}
                          done={subtask.done}
                          showState={showState}
                          small
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {round.phase === "upcoming" && <p className="text-xs text-muted">{de.plan.expected}</p>}
    </div>
  );
}

function TaskLine({
  name,
  description,
  done,
  showState,
  small,
}: {
  name: string;
  description: string | null;
  done: boolean;
  showState: boolean;
  small?: boolean;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span
        aria-hidden
        className={cx(
          "mt-[3px] flex shrink-0 items-center justify-center rounded-full",
          small ? "h-4 w-4" : "h-5 w-5",
          showState && done ? "bg-accent text-accent-contrast" : "border-2 border-border",
        )}
      >
        {showState && done && <CheckIcon width={small ? 11 : 13} height={small ? 11 : 13} strokeWidth={3} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cx(small ? "text-sm" : "font-medium", showState && done && "text-muted line-through")}>{name}</p>
        {description && <p className="whitespace-pre-line break-words text-[13px] text-muted">{description}</p>}
      </div>
    </div>
  );
}

function SwitchRow({
  label,
  note,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  note?: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className="flex min-h-13 w-full items-center gap-3 px-3 py-2 text-left disabled:opacity-60"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {note && <span className="block text-xs text-muted">{note}</span>}
      </span>
      <span
        aria-hidden
        className={cx("relative h-7 w-12 shrink-0 rounded-full transition-colors", checked ? "bg-accent" : "bg-border")}
      >
        <span
          className={cx(
            "absolute top-0.5 h-6 w-6 rounded-full bg-surface shadow-sm transition-[left]",
            checked ? "left-[22px]" : "left-0.5",
          )}
        />
      </span>
    </button>
  );
}
