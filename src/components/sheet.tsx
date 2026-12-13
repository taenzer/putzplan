"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from "react";
import { de } from "@/i18n/de";
import { cx } from "./ui";

/**
 * Opens a native modal `<dialog>` for as long as the component is mounted.
 * The dialog lives in the browser's top layer (above the bottom navigation),
 * traps focus and handles Escape. Focus moves to `[data-autofocus]` if
 * present and returns to the previously focused element afterwards.
 */
function useModal(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => {
      dialog.close();
      previous?.focus();
    };
  }, []);
  return {
    ref,
    onCancel(event: SyntheticEvent) {
      // Escape: let React state decide what closes.
      event.preventDefault();
      onClose();
    },
    onClick(event: MouseEvent) {
      // A click on the dialog element itself is a click on the backdrop.
      if (event.target === event.currentTarget) onClose();
    },
  };
}

/** Duration of the slide after letting go of the handle; matches `dialog.sheet` in globals.css. */
const SLIDE_MS = 220;

/**
 * Drag the sheet down by its handle to close it, like a native bottom sheet.
 * The sheet follows the finger (or mouse); letting go far enough down or with
 * a downward flick closes it, otherwise it snaps back. The backdrop fades
 * along via `--sheet-backdrop`.
 */
function useDragToClose(ref: RefObject<HTMLDialogElement | null>, onClose: () => void) {
  const drag = useRef<{ id: number; startY: number; lastY: number; lastTime: number; velocity: number } | null>(null);

  function offset(event: PointerEvent) {
    return Math.max(0, event.clientY - (drag.current?.startY ?? event.clientY));
  }

  function settle(dialog: HTMLDialogElement, close: boolean) {
    delete dialog.dataset.dragging;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!close) {
      dialog.style.transform = "";
      dialog.style.removeProperty("--sheet-backdrop");
    } else if (reduced) {
      onClose();
    } else {
      dialog.style.transform = "translateY(100%)";
      dialog.style.setProperty("--sheet-backdrop", "0");
      window.setTimeout(onClose, SLIDE_MS);
    }
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      const dialog = ref.current;
      if (!dialog || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { id: event.pointerId, startY: event.clientY, lastY: event.clientY, lastTime: event.timeStamp, velocity: 0 };
      dialog.dataset.dragging = "";
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const dialog = ref.current;
      const d = drag.current;
      if (!dialog || !d || d.id !== event.pointerId) return;
      const elapsed = event.timeStamp - d.lastTime;
      if (elapsed > 0) d.velocity = (event.clientY - d.lastY) / elapsed;
      d.lastY = event.clientY;
      d.lastTime = event.timeStamp;
      const dy = offset(event);
      dialog.style.transform = `translateY(${dy}px)`;
      dialog.style.setProperty("--sheet-backdrop", String(Math.max(0, 1 - dy / dialog.offsetHeight)));
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const dialog = ref.current;
      const d = drag.current;
      if (!dialog || !d || d.id !== event.pointerId) return;
      const dy = offset(event);
      drag.current = null;
      // Far enough (a third of the sheet, at most 160px) or a quick flick down.
      settle(dialog, dy > Math.min(160, dialog.offsetHeight / 3) || (dy > 16 && d.velocity > 0.5));
    },
    onPointerCancel(event: PointerEvent<HTMLElement>) {
      const dialog = ref.current;
      if (!dialog || drag.current?.id !== event.pointerId) return;
      drag.current = null;
      settle(dialog, false);
    },
  };
}

/** Bottom sheet (mobile) for details and forms. Closes by dragging its handle down. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const modal = useModal(onClose);
  const handle = useDragToClose(modal.ref, onClose);
  return (
    <dialog {...modal} aria-label={label} className="sheet">
      {/* Decorative for assistive tech: Escape and the close buttons do the same. */}
      <div
        aria-hidden
        {...handle}
        className="sticky top-0 z-10 flex h-6 cursor-grab touch-none select-none justify-center bg-surface pt-2 active:cursor-grabbing"
      >
        <div className="h-1.5 w-10 rounded-full bg-border" />
      </div>
      <div className="px-4" style={{ paddingBottom: "calc(1.75rem + env(safe-area-inset-bottom))" }}>
        {children}
      </div>
    </dialog>
  );
}

/** Small centred confirmation dialog, e.g. before deleting something. */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
  danger,
}: {
  title: string;
  body?: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  const modal = useModal(onCancel);
  const id = useId();
  return (
    <dialog {...modal} role="alertdialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`} className="alert">
      <div className="p-5">
        <h2 id={`${id}-title`} className="text-lg font-bold">
          {title}
        </h2>
        {body && (
          <p id={`${id}-body`} className="mt-1.5 text-sm text-muted">
            {body}
          </p>
        )}
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            data-autofocus
            onClick={onCancel}
            className="h-11 flex-1 rounded-xl border border-border text-sm font-semibold hover:bg-surface-muted"
          >
            {de.common.cancel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={cx(
              "h-11 flex-1 rounded-xl text-sm font-semibold",
              danger ? "bg-danger text-danger-contrast" : "bg-accent text-accent-contrast",
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
