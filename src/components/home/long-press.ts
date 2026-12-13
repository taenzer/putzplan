"use client";

import { useCallback, useRef, type MouseEvent, type PointerEvent } from "react";

/** How long to hold before the action fires. */
const HOLD_MS = 480;
/** Moving further than this (e.g. to scroll) cancels the hold. */
const SLOP_PX = 10;

/**
 * Press and hold (touch or mouse) on an element to run an action, e.g. to open
 * the handover sheet for a task. Right-click and the keyboard's context-menu
 * key do the same. The click that ends a hold is swallowed, so the element's
 * normal tap action does not run as well. While held the element carries
 * `data-pressing` (styled by `.press-hold` in globals.css).
 *
 * Returns a function that builds the event handlers for one element.
 */
export function useLongPress() {
  const hold = useRef<{ timer: number; x: number; y: number; el: HTMLElement } | null>(null);
  const fired = useRef(false);

  const cancel = useCallback(() => {
    if (!hold.current) return;
    window.clearTimeout(hold.current.timer);
    delete hold.current.el.dataset.pressing;
    hold.current = null;
  }, []);

  return useCallback(
    (action: (() => void) | null) => {
      if (!action) return {};
      return {
        onPointerDown(event: PointerEvent<HTMLElement>) {
          fired.current = false;
          if (event.button !== 0) return;
          cancel();
          const el = event.currentTarget;
          el.dataset.pressing = "";
          hold.current = {
            el,
            x: event.clientX,
            y: event.clientY,
            timer: window.setTimeout(() => {
              cancel();
              fired.current = true;
              navigator.vibrate?.(12);
              action();
            }, HOLD_MS),
          };
        },
        onPointerMove(event: PointerEvent<HTMLElement>) {
          const h = hold.current;
          if (h && Math.hypot(event.clientX - h.x, event.clientY - h.y) > SLOP_PX) cancel();
        },
        onPointerUp: cancel,
        onPointerCancel: cancel,
        onPointerLeave: cancel,
        onClickCapture(event: MouseEvent<HTMLElement>) {
          if (!fired.current) return;
          fired.current = false;
          event.preventDefault();
          event.stopPropagation();
        },
        onContextMenu(event: MouseEvent<HTMLElement>) {
          event.preventDefault();
          // Android fires this after a touch hold that already ran the action.
          if (fired.current) return;
          cancel();
          action();
        },
      };
    },
    [cancel],
  );
}
