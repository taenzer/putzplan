"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";

/**
 * Touch-first list gestures without a drag handle (like Todoist or Apple
 * Reminders):
 *
 * - tap: the row's own click handler (guarded by `tapAllowed()`),
 * - hold and drag (touch/pen) or just drag (mouse): reorder within the list,
 * - swipe left: request deletion; the row stays open until the caller settles
 *   it (`settleSwipe`) or removes the item (`clearSwipe`).
 *
 * Keyboard: Alt+ArrowUp/ArrowDown moves the focused row, Delete/Backspace
 * requests deletion.
 *
 * Rows of one sortable list share a `list` id and carry
 * `data-sortable-item={list}` on the element that moves; the list wrapper
 * carries `data-sortable-list={list}`. One gesture runs at a time.
 */

export type GestureItem = {
  /** Unique across all lists, e.g. `task:<id>`. */
  key: string;
  /** Rows with the same list id are reordered among each other. */
  list: string;
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
  onDelete: () => void;
  /** E.g. rows that are still being created on the server. */
  disabled?: boolean;
};

type Mode = "pending" | "drag" | "swipe" | "none";

type Gesture = {
  item: GestureItem;
  el: HTMLElement;
  pointerId: number;
  touch: boolean;
  x0: number;
  y0: number;
  lastY: number;
  mode: Mode;
  timer?: number;
  // Drag only:
  centers?: number[];
  scroller?: HTMLElement | null;
  scroll0?: number;
  raf?: number;
};

type Drag = { list: string; from: number; over: number; dy: number; size: number };
type Swipe = { key: string; dx: number; live: boolean };

const HOLD_MS = 400;
const SWIPE_START = 10;
const SCROLL_SLOP = 8;
const SWIPE_DELETE = 72;
const SWIPE_OPEN = 112;
const AUTOSCROLL_EDGE = 80;
const AUTOSCROLL_SPEED = 16;

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return null; // the window scrolls
}

const scrollTop = (scroller: HTMLElement | null | undefined) => (scroller ? scroller.scrollTop : window.scrollY);

export type ListGestures = ReturnType<typeof useListGestures>;

export function useListGestures() {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [swipe, setSwipe] = useState<Swipe | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const tapBlockedUntil = useRef(0);
  const settleTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    // Once a row is being dragged or swiped, the page must not scroll. This
    // only works with a non-passive listener that exists before the touch
    // starts (iOS Safari), so it is registered for the editor's lifetime.
    const onTouchMove = (event: TouchEvent) => {
      const mode = gesture.current?.mode;
      if ((mode === "drag" || mode === "swipe") && event.cancelable) event.preventDefault();
    };
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      window.removeEventListener("touchmove", onTouchMove);
      const g = gesture.current;
      if (g) {
        clearTimeout(g.timer);
        if (g.raf) cancelAnimationFrame(g.raf);
      }
      clearTimeout(settleTimer.current);
    };
  }, []);

  function blockTap() {
    tapBlockedUntil.current = Date.now() + 500;
  }

  function capture(g: Gesture) {
    try {
      g.el.setPointerCapture(g.pointerId);
    } catch {
      // Pointer capture is an optimisation only.
    }
  }

  function settleSwipe() {
    setSwipe((s) => (s ? { key: s.key, dx: 0, live: false } : s));
    clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => setSwipe((s) => (s && s.dx === 0 ? null : s)), 220);
  }

  function clearSwipe() {
    clearTimeout(settleTimer.current);
    setSwipe(null);
  }

  function updateDrag() {
    const g = gesture.current;
    if (!g || g.mode !== "drag" || !g.centers) return;
    const delta = g.lastY - g.y0 + (scrollTop(g.scroller) - (g.scroll0 ?? 0));
    const from = g.item.index;
    const center = g.centers[from] + delta;
    let over = from;
    for (let i = from + 1; i < g.centers.length; i++) if (center > g.centers[i]) over = i;
    for (let i = from - 1; i >= 0; i--) if (center < g.centers[i]) over = i;
    setDrag((d) => (d ? { ...d, dy: delta, over } : d));
  }

  function autoscroll() {
    const g = gesture.current;
    if (!g || g.mode !== "drag") return;
    const { top, bottom } = g.scroller ? g.scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    const y = g.lastY;
    let speed = 0;
    if (Math.abs(y - g.y0) > SWIPE_START) {
      if (y < top + AUTOSCROLL_EDGE) speed = -Math.ceil(((top + AUTOSCROLL_EDGE - y) / AUTOSCROLL_EDGE) * AUTOSCROLL_SPEED);
      else if (y > bottom - AUTOSCROLL_EDGE)
        speed = Math.ceil(((y - bottom + AUTOSCROLL_EDGE) / AUTOSCROLL_EDGE) * AUTOSCROLL_SPEED);
    }
    if (speed) {
      if (g.scroller) g.scroller.scrollTop += speed;
      else window.scrollBy(0, speed);
      updateDrag();
    }
    g.raf = requestAnimationFrame(autoscroll);
  }

  function beginDrag() {
    const g = gesture.current;
    if (!g || g.mode !== "pending") return;
    const { list, index } = g.item;
    const container = g.el.closest(`[data-sortable-list="${list}"]`);
    const rows = container ? Array.from(container.querySelectorAll<HTMLElement>(`[data-sortable-item="${list}"]`)) : [];
    if (!rows[index]) {
      g.mode = "none";
      return;
    }
    const rects = rows.map((row) => row.getBoundingClientRect());
    const gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0;
    g.mode = "drag";
    g.centers = rects.map((r) => r.top + r.height / 2);
    g.scroller = scrollParent(rows[index]);
    g.scroll0 = scrollTop(g.scroller);
    capture(g);
    blockTap();
    if (g.touch) navigator.vibrate?.(10);
    setDrag({ list, from: index, over: index, dy: 0, size: rects[index].height + gap });
    g.raf = requestAnimationFrame(autoscroll);
    updateDrag();
  }

  function end(event: ReactPointerEvent, cancelled: boolean) {
    const g = gesture.current;
    if (!g || event.pointerId !== g.pointerId) return;
    gesture.current = null;
    clearTimeout(g.timer);
    if (g.raf) cancelAnimationFrame(g.raf);
    if (g.mode === "drag") {
      const delta = g.lastY - g.y0 + (scrollTop(g.scroller) - (g.scroll0 ?? 0));
      const from = g.item.index;
      const center = (g.centers?.[from] ?? 0) + delta;
      let over = from;
      const centers = g.centers ?? [];
      for (let i = from + 1; i < centers.length; i++) if (center > centers[i]) over = i;
      for (let i = from - 1; i >= 0; i--) if (center < centers[i]) over = i;
      setDrag(null);
      if (!cancelled && over !== from) g.item.onMove(from, over);
    } else if (g.mode === "swipe") {
      const dx = event.clientX - g.x0;
      if (!cancelled && dx <= -SWIPE_DELETE) {
        setSwipe({ key: g.item.key, dx: -SWIPE_OPEN, live: false });
        g.item.onDelete();
      } else {
        settleSwipe();
      }
    }
  }

  /** Pointer handlers for the element that receives the gesture. */
  function bind(item: GestureItem) {
    return {
      onPointerDown(event: ReactPointerEvent<HTMLElement>) {
        if (item.disabled || event.button !== 0) return;
        const target = event.target as HTMLElement;
        if (target.closest("input, textarea, select, [data-no-gesture]")) return;
        const previous = gesture.current;
        if (previous) {
          clearTimeout(previous.timer);
          if (previous.raf) cancelAnimationFrame(previous.raf);
          if (previous.mode === "drag") setDrag(null);
        }
        tapBlockedUntil.current = 0;
        const g: Gesture = {
          item,
          el: event.currentTarget,
          pointerId: event.pointerId,
          touch: event.pointerType !== "mouse",
          x0: event.clientX,
          y0: event.clientY,
          lastY: event.clientY,
          mode: "pending",
        };
        // Touch and pen pick a row up after holding still; the mouse simply drags.
        if (g.touch) g.timer = window.setTimeout(beginDrag, HOLD_MS);
        gesture.current = g;
      },
      onPointerMove(event: ReactPointerEvent<HTMLElement>) {
        const g = gesture.current;
        if (!g || event.pointerId !== g.pointerId) return;
        const dx = event.clientX - g.x0;
        const dy = event.clientY - g.y0;
        g.lastY = event.clientY;
        if (g.mode === "pending") {
          if (Math.abs(dx) > SWIPE_START && Math.abs(dx) > Math.abs(dy)) {
            clearTimeout(g.timer);
            if (dx < 0) {
              g.mode = "swipe";
              clearTimeout(settleTimer.current);
              capture(g);
              blockTap();
            } else {
              g.mode = "none";
            }
          } else if (Math.abs(dy) > SCROLL_SLOP) {
            clearTimeout(g.timer);
            if (g.touch) g.mode = "none"; // the page scrolls instead
            else beginDrag();
          }
        }
        if (g.mode === "drag") updateDrag();
        else if (g.mode === "swipe") setSwipe({ key: g.item.key, dx: Math.min(0, dx), live: true });
      },
      onPointerUp(event: ReactPointerEvent<HTMLElement>) {
        end(event, false);
      },
      onPointerCancel(event: ReactPointerEvent<HTMLElement>) {
        end(event, true);
      },
      onContextMenu(event: ReactMouseEvent<HTMLElement>) {
        // Long-pressing must not open the context menu on touch devices.
        if (gesture.current?.touch) event.preventDefault();
      },
    };
  }

  /** Keyboard alternative, for the focusable element of the row. */
  function keys(item: GestureItem) {
    return (event: ReactKeyboardEvent<HTMLElement>) => {
      if (item.disabled || event.target !== event.currentTarget) return;
      if (event.altKey && event.key === "ArrowUp" && item.index > 0) {
        event.preventDefault();
        item.onMove(item.index, item.index - 1);
      } else if (event.altKey && event.key === "ArrowDown" && item.index < item.count - 1) {
        event.preventDefault();
        item.onMove(item.index, item.index + 1);
      } else if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        item.onDelete();
      }
    };
  }

  /** Visual state of a row: the moving element and the sliding foreground. */
  function rowState(item: GestureItem) {
    const active = drag?.list === item.list;
    const dragging = active && drag.from === item.index;
    let shift = 0;
    if (active && drag) {
      if (dragging) shift = drag.dy;
      else if (drag.from < drag.over && item.index > drag.from && item.index <= drag.over) shift = -drag.size;
      else if (drag.from > drag.over && item.index < drag.from && item.index >= drag.over) shift = drag.size;
    }
    const swiping = swipe?.key === item.key;
    const moveStyle: CSSProperties = {
      transform: `translateY(${Math.round(shift)}px) scale(${dragging ? 1.02 : 1})`,
      transition: active && !dragging ? "transform 180ms ease" : "none",
      zIndex: dragging ? 10 : undefined,
      position: "relative",
    };
    const slideStyle: CSSProperties = {
      transform: `translateX(${swiping && swipe ? Math.round(swipe.dx) : 0}px)`,
      transition: swiping && swipe?.live ? "none" : "transform 200ms ease",
    };
    return { dragging, swiping, moveStyle, slideStyle };
  }

  return {
    bind,
    keys,
    rowState,
    settleSwipe,
    clearSwipe,
    tapAllowed: () => Date.now() >= tapBlockedUntil.current,
  };
}

export const keyShortcuts = "Alt+ArrowUp Alt+ArrowDown Delete";
