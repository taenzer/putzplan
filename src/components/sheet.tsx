"use client";

import { useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode, type SyntheticEvent } from "react";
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

/** Bottom sheet (mobile) for details and forms. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const modal = useModal(onClose);
  return (
    <dialog {...modal} aria-label={label} className="sheet">
      <div className="px-4 pt-1.5" style={{ paddingBottom: "calc(1.75rem + env(safe-area-inset-bottom))" }}>
        <div aria-hidden className="mx-auto mb-1.5 mt-1 h-1.5 w-10 rounded-full bg-border" />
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
