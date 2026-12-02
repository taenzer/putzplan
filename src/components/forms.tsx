"use client";

import { useActionState, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/lib/action";
import { buttonClass, cx, type ButtonVariant } from "./ui";

export function SubmitButton({
  children,
  variant = "primary",
  small,
  className,
  confirm,
  name,
  value,
}: {
  children: ReactNode;
  variant?: ButtonVariant;
  small?: boolean;
  className?: string;
  /** Asks for confirmation before submitting. */
  confirm?: string;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={buttonClass(variant, small, className)}
      onClick={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      {children}
    </button>
  );
}

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

/**
 * A form bound to a server action with inline error/success messages.
 * `resetOnSuccess` clears the inputs after a successful submit.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [formKey, setFormKey] = useState(0);
  const [lastState, setLastState] = useState<ActionState>(undefined);
  if (state !== lastState) {
    setLastState(state);
    if (resetOnSuccess && state?.ok) setFormKey((k) => k + 1);
  }
  return (
    <form key={formKey} action={formAction} className={cx("space-y-3", className)}>
      {children}
      {state?.error && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.ok && state.message && <p className="text-sm text-done">{state.message}</p>}
    </form>
  );
}

/** Textarea with a live character counter. */
export function CountedTextarea({
  name,
  max = 280,
  placeholder,
  required,
  defaultValue = "",
  rows = 2,
}: {
  name: string;
  max?: number;
  placeholder?: string;
  required?: boolean;
  defaultValue?: string;
  rows?: number;
}) {
  const [value, setValue] = useState(defaultValue);
  return (
    <div>
      <textarea
        name={name}
        maxLength={max}
        required={required}
        rows={rows}
        placeholder={placeholder}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-soft"
      />
      <div className="text-right text-xs text-muted">
        {value.length}/{max}
      </div>
    </div>
  );
}

export function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={buttonClass("secondary", true)}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          window.prompt(label, text);
        }
      }}
    >
      {copied ? done : label}
    </button>
  );
}
