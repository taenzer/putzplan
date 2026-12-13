"use client";

import {
  startTransition,
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  BackIcon,
  BlockIcon,
  CheckIcon,
  ChevronIcon,
  CloseIcon,
  ExpandIcon,
  ListIcon,
  PencilIcon,
  PlusIcon,
  RepeatIcon,
  TrashIcon,
} from "@/components/icons";
import { keyShortcuts, useListGestures, type GestureItem, type ListGestures } from "@/components/list-gestures";
import { ConfirmDialog, Sheet } from "@/components/sheet";
import { Badge, buttonClass, cx, inputClass } from "@/components/ui";
import { TASK_DESCRIPTION_MAX } from "@/domain/config";
import { de } from "@/i18n/de";
import type { ActionState } from "@/lib/action";
import {
  archiveBlockAction,
  archiveTaskAction,
  createBlockAction,
  createTaskAction,
  moveBlockAction,
  moveTaskAction,
  renameBlockAction,
  updateTaskAction,
} from "../actions";
import type { EditorBlock, EditorTask } from "./editor-model";

/**
 * Block editor for the admin (SPEC §5): blocks as cards, tasks as rows. Tapping
 * a task opens a detail sheet with all its settings and subtasks; the list
 * itself shows no settings. Hold and drag reorders, swiping left deletes
 * (after a confirmation), the pencil next to a title renames, and the
 * floating + button creates a block or a task.
 *
 * Changes are shown optimistically and saved through server actions; the
 * server render that follows replaces the optimistic state.
 */

const INTERVALS = [1, 2, 3, 4, 5, 6, 8, 12];
const BLOCK_NAME_MAX = 60;
const TASK_NAME_MAX = 80;

let tempCounter = 0;
const tempId = () => `tmp-${++tempCounter}`;
/** Optimistically added rows that the server has not confirmed yet. */
const isTemp = (id: string) => id.startsWith("tmp-");

// --- Optimistic state ---------------------------------------------------------

type Op =
  | { type: "moveBlock"; from: number; to: number }
  | { type: "moveTask"; blockId: string; parentId: string | null; from: number; to: number }
  | { type: "renameBlock"; blockId: string; name: string }
  | { type: "updateTask"; taskId: string; name: string; description: string; intervalRounds: number }
  | { type: "addBlock"; id: string; name: string }
  | {
      type: "addTask";
      id: string;
      blockId: string;
      parentId: string | null;
      name: string;
      description: string;
      intervalRounds: number;
    }
  | { type: "removeBlock"; blockId: string }
  | { type: "removeTask"; taskId: string };

/** Moves an entry; entries whose position changes become pending (like on the server). */
function moved<T extends { pending: boolean }>(list: T[], from: number, to: number, mark: boolean): T[] {
  const next = [...list];
  const [entry] = next.splice(from, 1);
  next.splice(to, 0, entry);
  return next.map((x, i) => (mark && list[i] !== x ? { ...x, pending: true } : x));
}

/** Applies `fn` to every task list (top level and subtasks). */
function mapTaskLists(
  blocks: EditorBlock[],
  fn: (tasks: EditorTask[], blockId: string, parentId: string | null) => EditorTask[],
): EditorBlock[] {
  return blocks.map((block) => ({
    ...block,
    tasks: fn(block.tasks, block.id, null).map((t) => ({ ...t, subtasks: fn(t.subtasks, block.id, t.id) })),
  }));
}

function applyOp(blocks: EditorBlock[], op: Op, mark: boolean): EditorBlock[] {
  const touch = <T extends { pending: boolean }>(x: T): T => (mark ? { ...x, pending: true } : x);
  switch (op.type) {
    case "moveBlock":
      return moved(blocks, op.from, op.to, mark);
    case "renameBlock":
      return blocks.map((b) => (b.id === op.blockId ? touch({ ...b, name: op.name }) : b));
    case "addBlock":
      return [...blocks, { id: op.id, name: op.name, pending: mark, tasks: [] }];
    case "removeBlock":
      return blocks.filter((b) => b.id !== op.blockId);
    case "moveTask":
      return mapTaskLists(blocks, (tasks, blockId, parentId) =>
        blockId === op.blockId && parentId === op.parentId ? moved(tasks, op.from, op.to, mark) : tasks,
      );
    case "addTask":
      return mapTaskLists(blocks, (tasks, blockId, parentId) =>
        blockId === op.blockId && parentId === op.parentId
          ? [
              ...tasks,
              {
                id: op.id,
                name: op.name,
                description: op.description,
                intervalRounds: op.intervalRounds,
                pending: mark,
                subtasks: [],
              },
            ]
          : tasks,
      );
    case "updateTask":
      return mapTaskLists(blocks, (tasks) =>
        tasks.map((t) =>
          t.id === op.taskId
            ? touch({ ...t, name: op.name, description: op.description, intervalRounds: op.intervalRounds })
            : t,
        ),
      );
    case "removeTask":
      return mapTaskLists(blocks, (tasks) => tasks.filter((t) => t.id !== op.taskId));
  }
}

type Located = { block: EditorBlock; task: EditorTask; parent: EditorTask | null };

function locate(blocks: EditorBlock[], taskId: string): Located | null {
  for (const block of blocks) {
    for (const task of block.tasks) {
      if (task.id === taskId) return { block, task, parent: null };
      const sub = task.subtasks.find((s) => s.id === taskId);
      if (sub) return { block, task: sub, parent: task };
    }
  }
  return null;
}

// --- Editor ---------------------------------------------------------------------

type SheetState = { kind: "item"; taskId: string } | { kind: "newTask"; blockId: string | null } | { kind: "newBlock" };
type DeleteTarget = { kind: "block"; blockId: string } | { kind: "task"; taskId: string };

/** Callbacks shared by the rows and the sheet. */
type Api = {
  gestures: ListGestures;
  moveBlock: (from: number, to: number) => void;
  moveTask: (blockId: string, parentId: string | null, siblings: EditorTask[]) => (from: number, to: number) => void;
  requestDelete: (target: DeleteTarget) => void;
  renameBlock: (block: EditorBlock, name: string) => void;
  updateTask: (task: EditorTask, changes: { name?: string; description?: string; intervalRounds?: number }) => void;
  addTask: (blockId: string, parentId: string | null, name: string, intervalRounds: number, description?: string) => void;
  addBlock: (name: string) => void;
  openTask: (taskId: string) => void;
  newTask: (blockId: string | null) => void;
  closeSheet: () => void;
};

const fabStyle: CSSProperties = {
  right: "max(1rem, calc((100vw - 36rem) / 2 + 1rem))",
  bottom: "calc(env(safe-area-inset-bottom) + 5rem)",
};
const menuStyle: CSSProperties = { ...fabStyle, bottom: "calc(env(safe-area-inset-bottom) + 9rem)" };

export function BlockManager({
  householdId,
  blocks: serverBlocks,
  marksPending,
}: {
  householdId: string;
  blocks: EditorBlock[];
  /** Whether changes are marked as pending (only once a round exists). */
  marksPending: boolean;
}) {
  const [blocks, addOptimistic] = useOptimistic(serverBlocks, (current: EditorBlock[], op: Op) =>
    applyOp(current, op, marksPending),
  );
  const gestures = useListGestures();
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [confirm, setConfirm] = useState<DeleteTarget | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const fabRef = useRef<HTMLButtonElement>(null);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  function showToast(text: string, error = false) {
    clearTimeout(toastTimer.current);
    setToast({ text, error });
    toastTimer.current = window.setTimeout(() => setToast(null), error ? 6000 : 3500);
  }

  /** Shows `op` right away and runs the server action in a transition. */
  function run(op: Op, call: () => Promise<ActionState>, success?: string) {
    startTransition(async () => {
      addOptimistic(op);
      const result = await call();
      if (result?.error) showToast(result.error, true);
      else if (success) showToast(success);
    });
  }

  const api: Api = {
    gestures,
    moveBlock: (from, to) => {
      const block = blocks[from];
      run({ type: "moveBlock", from, to }, () => moveBlockAction(householdId, block.id, to));
    },
    moveTask: (blockId, parentId, siblings) => (from, to) => {
      const task = siblings[from];
      run({ type: "moveTask", blockId, parentId, from, to }, () => moveTaskAction(householdId, task.id, to));
    },
    requestDelete: (target) => setConfirm(target),
    renameBlock: (block, name) =>
      run({ type: "renameBlock", blockId: block.id, name }, () => renameBlockAction(householdId, block.id, name)),
    updateTask: (task, changes) => {
      const name = changes.name ?? task.name;
      const description = changes.description ?? task.description;
      const intervalRounds = changes.intervalRounds ?? task.intervalRounds;
      if (name === task.name && description === task.description && intervalRounds === task.intervalRounds) return;
      run({ type: "updateTask", taskId: task.id, name, description, intervalRounds }, () =>
        updateTaskAction(householdId, task.id, { name, description, intervalRounds }),
      );
    },
    addTask: (blockId, parentId, name, intervalRounds, description = "") =>
      run(
        { type: "addTask", id: tempId(), blockId, parentId, name, description, intervalRounds },
        () => createTaskAction(householdId, { blockId, parentTaskId: parentId, name, description, intervalRounds }),
        parentId ? undefined : de.config.taskAdded(name),
      ),
    addBlock: (name) =>
      run({ type: "addBlock", id: tempId(), name }, () => createBlockAction(householdId, name), de.config.blockAdded(name)),
    openTask: (taskId) => setSheet({ kind: "item", taskId }),
    newTask: (blockId) => setSheet({ kind: "newTask", blockId }),
    closeSheet: () => setSheet(null),
  };

  function confirmDelete() {
    const target = confirm;
    setConfirm(null);
    gestures.clearSwipe();
    if (!target) return;
    if (target.kind === "block") {
      const block = blocks.find((b) => b.id === target.blockId);
      if (!block) return;
      run(
        { type: "removeBlock", blockId: block.id },
        () => archiveBlockAction(householdId, block.id),
        de.config.blockDeleted(block.name),
      );
    } else {
      const found = locate(blocks, target.taskId);
      if (!found) return;
      run(
        { type: "removeTask", taskId: found.task.id },
        () => archiveTaskAction(householdId, found.task.id),
        de.config.taskDeleted(found.task.name),
      );
    }
  }

  function cancelDelete() {
    setConfirm(null);
    gestures.settleSwipe();
  }

  function closeMenu() {
    setMenuOpen(false);
    fabRef.current?.focus();
  }

  const confirmText = (() => {
    if (!confirm) return null;
    if (confirm.kind === "block") {
      const block = blocks.find((b) => b.id === confirm.blockId);
      return block && { title: de.config.deleteBlockTitle(block.name), body: de.config.deleteBlockBody(block.tasks.length) };
    }
    const found = locate(blocks, confirm.taskId);
    if (!found) return null;
    return {
      title: de.config.deleteTaskTitle(found.task.name),
      body: found.parent ? de.config.deleteSubtaskBody : de.config.deleteTaskBody(found.task.subtasks.length),
    };
  })();

  const sheetItem = sheet?.kind === "item" ? locate(blocks, sheet.taskId) : null;
  const firstBlock = blocks.find((b) => !isTemp(b.id));

  return (
    <div>
      {blocks.length > 0 ? (
        <p className="mb-3 text-xs text-muted">{de.config.gestureHint}</p>
      ) : (
        <p className="text-sm text-muted">{de.config.empty}</p>
      )}

      <div data-sortable-list="blocks" className="space-y-4">
        {blocks.map((block, i) => (
          <BlockCard key={block.id} block={block} index={i} count={blocks.length} api={api} />
        ))}
      </div>

      {/* Keeps the floating button from covering the last row. */}
      <div aria-hidden className="h-20" />

      {menuOpen && (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-label={de.config.closeMenu}
            onClick={() => setMenuOpen(false)}
            className="fade fixed inset-0 z-30 cursor-default bg-black/20"
          />
          <div
            role="menu"
            aria-label={de.config.newMenu}
            onKeyDown={(event) => {
              if (event.key === "Escape") closeMenu();
            }}
            style={menuStyle}
            className="pop fixed z-40 w-56 origin-bottom-right rounded-2xl bg-surface p-1.5 shadow-xl"
          >
            <MenuItem
              icon={<BlockIcon width={17} height={17} strokeWidth={2} />}
              label={de.config.newBlock}
              autoFocus
              onClick={() => {
                setMenuOpen(false);
                setSheet({ kind: "newBlock" });
              }}
            />
            <MenuItem
              icon={<CheckIcon width={17} height={17} strokeWidth={2.2} />}
              label={de.config.newTask}
              accent
              disabled={!firstBlock}
              onClick={() => {
                setMenuOpen(false);
                setSheet({ kind: "newTask", blockId: firstBlock?.id ?? null });
              }}
            />
          </div>
        </>
      )}

      <button
        ref={fabRef}
        type="button"
        aria-label={de.config.newMenu}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
        style={fabStyle}
        className="fixed z-40 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-accent-contrast shadow-lg transition active:scale-95"
      >
        <PlusIcon
          width={26}
          height={26}
          strokeWidth={2.4}
          className={cx("transition-transform duration-200", menuOpen && "rotate-45")}
        />
      </button>

      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 z-40 mx-auto max-w-xl pl-4 pr-22"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 5rem)" }}
      >
        {toast && (
          <p
            className={cx(
              "pop flex min-h-14 items-center rounded-xl px-4 py-2 text-sm shadow-lg",
              toast.error ? "bg-danger text-danger-contrast" : "bg-text text-bg",
            )}
          >
            {toast.text}
          </p>
        )}
      </div>

      {sheet && (sheet.kind !== "item" || sheetItem) && (
        <Sheet
          label={
            sheet.kind === "newBlock"
              ? de.config.newBlock
              : sheet.kind === "newTask"
                ? de.config.newTask
                : (sheetItem?.task.name ?? "")
          }
          onClose={api.closeSheet}
        >
          {sheet.kind === "item" && sheetItem ? (
            <ItemSheet key={sheetItem.task.id} located={sheetItem} api={api} />
          ) : sheet.kind !== "item" ? (
            <CreateSheet
              key={sheet.kind}
              kind={sheet.kind}
              blocks={blocks.filter((b) => !isTemp(b.id))}
              initialBlockId={sheet.kind === "newTask" ? sheet.blockId : null}
              api={api}
            />
          ) : null}
        </Sheet>
      )}

      {confirmText && (
        <ConfirmDialog
          title={confirmText.title}
          body={confirmText.body}
          confirmLabel={de.common.delete}
          danger
          onConfirm={confirmDelete}
          onCancel={cancelDelete}
        />
      )}
    </div>
  );
}

// --- List ---------------------------------------------------------------------------

function BlockCard({ block, index, count, api }: { block: EditorBlock; index: number; count: number; api: Api }) {
  const temp = isTemp(block.id);
  const item: GestureItem = {
    key: `block:${block.id}`,
    list: "blocks",
    index,
    count,
    disabled: temp,
    onMove: api.moveBlock,
    onDelete: () => api.requestDelete({ kind: "block", blockId: block.id }),
  };
  const { dragging, swiping, moveStyle, slideStyle } = api.gestures.rowState(item);
  const moveTask = api.moveTask(block.id, null, block.tasks);

  return (
    <div data-sortable-item="blocks" style={moveStyle} className={cx("rounded-2xl", temp && "opacity-60")}>
      <SwipeBackdrop visible={swiping} className="items-start rounded-2xl pt-4" />
      <section
        style={slideStyle}
        className={cx(
          "relative rounded-2xl border border-border bg-surface",
          dragging ? "shadow-xl" : "shadow-sm",
        )}
      >
        <div
          {...api.gestures.bind(item)}
          onKeyDown={api.gestures.keys(item)}
          tabIndex={temp ? -1 : 0}
          role="group"
          aria-label={block.name}
          aria-keyshortcuts={keyShortcuts}
          className={cx(
            "flex min-h-13 touch-pan-y select-none items-center gap-1 rounded-t-2xl py-1 pl-4 pr-2 [-webkit-touch-callout:none]",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            !temp && "cursor-grab active:cursor-grabbing",
          )}
        >
          <EditableTitle
            value={block.name}
            maxLength={BLOCK_NAME_MAX}
            label={de.config.blockName}
            penLabel={de.config.renameBlock}
            disabled={temp}
            onRename={(name) => api.renameBlock(block, name)}
            headingClassName="min-w-0 truncate text-lg font-semibold"
            inputClassName="text-lg font-semibold"
          />
          <span className="flex-1" />
          {block.pending && <Badge tone="warn">{de.config.pending}</Badge>}
        </div>

        <ul data-sortable-list={`tasks:${block.id}`}>
          {block.tasks.map((task, i) => (
            <TaskRow
              key={task.id}
              task={task}
              item={{
                key: `task:${task.id}`,
                list: `tasks:${block.id}`,
                index: i,
                count: block.tasks.length,
                disabled: isTemp(task.id),
                onMove: moveTask,
                onDelete: () => api.requestDelete({ kind: "task", taskId: task.id }),
              }}
              api={api}
            />
          ))}
        </ul>

        <button
          type="button"
          disabled={temp}
          onClick={() => api.newTask(block.id)}
          aria-label={de.config.addTaskTo(block.name)}
          className="flex min-h-12 w-full items-center gap-2 rounded-b-2xl border-t border-border px-4 text-left font-semibold text-accent hover:bg-surface-muted"
        >
          <PlusIcon width={18} height={18} strokeWidth={2.2} />
          {de.config.addTask}
        </button>
      </section>
    </div>
  );
}

function TaskRow({ task, item, api }: { task: EditorTask; item: GestureItem; api: Api }) {
  const { dragging, swiping, moveStyle, slideStyle } = api.gestures.rowState(item);
  const pending = task.pending || task.subtasks.some((s) => s.pending);
  return (
    <li
      data-sortable-item={item.list}
      {...api.gestures.bind(item)}
      style={moveStyle}
      className={cx(
        "touch-pan-y select-none overflow-hidden border-t border-border [-webkit-touch-callout:none]",
        dragging && "shadow-xl",
        item.disabled && "opacity-60",
      )}
    >
      <SwipeBackdrop visible={swiping} />
      <button
        type="button"
        disabled={item.disabled}
        onClick={() => api.gestures.tapAllowed() && api.openTask(task.id)}
        onKeyDown={api.gestures.keys(item)}
        aria-keyshortcuts={keyShortcuts}
        style={slideStyle}
        className="relative flex min-h-13 w-full items-center gap-2 bg-surface py-2 pl-4 pr-2 text-left hover:bg-surface-muted"
      >
        <span className="min-w-0 flex-1">
          <span className="block">{task.name}</span>
          {task.description && <span className="mt-0.5 block truncate text-xs text-muted">{task.description}</span>}
          {task.subtasks.length > 0 && (
            <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
              <ListIcon width={13} height={13} strokeWidth={2.2} />
              {de.config.subtaskCount(task.subtasks.length)}
            </span>
          )}
        </span>
        {pending && <Badge tone="warn">{de.config.pending}</Badge>}
        <ChevronIcon width={18} height={18} className="shrink-0 text-muted" />
      </button>
    </li>
  );
}

function SwipeBackdrop({ visible, className }: { visible: boolean; className?: string }) {
  return (
    <div
      aria-hidden
      className={cx(
        "absolute inset-0 flex justify-end bg-danger pr-5 text-sm font-semibold text-danger-contrast transition-opacity",
        visible ? "opacity-100" : "opacity-0",
        className ?? "items-center",
      )}
    >
      <span className="flex items-center gap-1.5">
        <TrashIcon width={18} height={18} />
        {de.common.delete}
      </span>
    </div>
  );
}

function MenuItem({
  icon,
  label,
  onClick,
  accent,
  disabled,
  autoFocus,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  accent?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      autoFocus={autoFocus}
      disabled={disabled}
      onClick={onClick}
      className="flex h-12 w-full items-center gap-3 rounded-xl px-2.5 text-left font-semibold hover:bg-surface-muted disabled:opacity-45"
    >
      <span
        aria-hidden
        className={cx(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
          accent ? "bg-accent-soft text-accent-strong" : "bg-surface-muted text-text",
        )}
      >
        {icon}
      </span>
      {label}
    </button>
  );
}

// --- Titles -------------------------------------------------------------------------

/**
 * A title with a pencil toggle next to it. Editing ends with the pencil, Enter
 * or leaving the field (saves) or Escape (discards).
 */
function EditableTitle({
  value,
  maxLength,
  label,
  penLabel,
  onRename,
  headingClassName,
  inputClassName,
  disabled,
}: {
  value: string;
  maxLength: number;
  label: string;
  penLabel: string;
  onRename: (name: string) => void;
  headingClassName: string;
  inputClassName: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  // Guards against saving twice (Enter, then blur when the field unmounts).
  const closed = useRef(true);

  function start() {
    closed.current = false;
    setDraft(value);
  }

  function finish(save: boolean) {
    if (closed.current) return;
    closed.current = true;
    const name = (draft ?? "").trim();
    setDraft(null);
    if (save && name && name !== value) onRename(name);
  }

  const editing = draft !== null;
  return (
    <>
      {editing ? (
        <input
          autoFocus
          value={draft}
          maxLength={maxLength}
          aria-label={label}
          enterKeyHint="done"
          onChange={(event) => setDraft(event.target.value)}
          onFocus={(event) => {
            const end = event.currentTarget.value.length;
            event.currentTarget.setSelectionRange(end, end);
          }}
          onBlur={() => finish(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              finish(true);
            } else if (event.key === "Escape") {
              // Also keeps the surrounding sheet open.
              event.preventDefault();
              finish(false);
            }
          }}
          className={cx(
            "min-w-0 flex-1 select-text rounded-none border-0 border-b-2 border-accent bg-transparent py-1 outline-none",
            inputClassName,
          )}
        />
      ) : (
        <h2 className={headingClassName}>{value}</h2>
      )}
      <button
        type="button"
        data-no-gesture
        disabled={disabled}
        aria-label={penLabel}
        aria-pressed={editing}
        // Keep the focus in the field, so the click (not a blur) ends editing.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => (editing ? finish(true) : start())}
        className={cx(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
          editing ? "bg-accent text-accent-contrast" : "text-muted hover:bg-surface-muted",
        )}
      >
        <PencilIcon width={17} height={17} strokeWidth={2} />
      </button>
    </>
  );
}

// --- Sheets ---------------------------------------------------------------------------

function SheetHeader({ children, onClose }: { children?: ReactNode; onClose: () => void }) {
  return (
    <div className="flex min-h-11 items-center gap-1">
      {children}
      <span className="flex-1" />
      <button
        type="button"
        onClick={onClose}
        aria-label={de.common.close}
        className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-surface-muted"
      >
        <CloseIcon width={20} height={20} strokeWidth={2} />
      </button>
    </div>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return <h3 className="mb-2 mt-5 text-xs font-bold uppercase tracking-wide text-muted">{children}</h3>;
}

function SettingIcon({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <span
      aria-hidden
      className={cx(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
        muted ? "bg-surface-muted text-muted" : "bg-accent-soft text-accent-strong",
      )}
    >
      {children}
    </span>
  );
}

/** "Wiederholen" row; the interval choices only appear when expanded. */
function RepeatSetting({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const options = INTERVALS.includes(value) ? INTERVALS : [...INTERVALS, value].sort((a, b) => a - b);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-13 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface-muted"
      >
        <SettingIcon>
          <RepeatIcon width={16} height={16} strokeWidth={2.2} />
        </SettingIcon>
        <span className="flex-1">{de.config.repeat}</span>
        <span className="text-muted">{de.config.intervalLong(value)}</span>
        <ExpandIcon width={18} height={18} className={cx("text-muted transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div id={panelId} className="fade flex flex-wrap gap-1.5 pb-3.5 pl-14 pr-3">
          {options.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={n === value}
              onClick={() => {
                onChange(n);
                setOpen(false);
              }}
              className={cx(
                "h-9 rounded-full border px-3 text-[13px] font-semibold",
                n === value ? "border-accent bg-accent text-accent-contrast" : "border-border bg-surface",
              )}
            >
              {de.config.intervalChip(n)}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** Multi-line description input with a character counter while focused. */
function DescriptionInput({
  value,
  onChange,
  onBlur,
}: {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const counterId = useId();
  return (
    <div className="mt-2">
      <textarea
        value={value}
        rows={3}
        maxLength={TASK_DESCRIPTION_MAX}
        placeholder={de.config.descriptionPlaceholder}
        aria-label={de.config.description}
        aria-describedby={counterId}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          onBlur?.();
        }}
        className={cx(inputClass, "block resize-none text-[15px] leading-snug")}
      />
      <p
        id={counterId}
        aria-live="polite"
        className={cx("mx-0.5 mt-1 text-right text-xs text-muted", !focused && "sr-only")}
      >
        {de.config.descriptionCount(value.length, TASK_DESCRIPTION_MAX)}
      </p>
    </div>
  );
}

/**
 * Description of an existing task. Saved when the field loses focus, and
 * also when the sheet closes while it is still focused (Escape, backdrop),
 * because the field then unmounts without a blur event.
 */
function DescriptionField({ value, onSave }: { value: string; onSave: (description: string) => void }) {
  const [draft, setDraft] = useState(value);
  const state = useRef({ unsaved: null as string | null, save: onSave });

  useEffect(() => {
    state.current.save = onSave;
  });
  useEffect(() => {
    const current = state.current;
    return () => {
      if (current.unsaved !== null) current.save(current.unsaved.trim());
    };
  }, []);

  function commit() {
    const text = state.current.unsaved;
    if (text === null) return;
    state.current.unsaved = null;
    setDraft(text.trim());
    onSave(text.trim());
  }

  return (
    <DescriptionInput
      value={draft}
      onChange={(text) => {
        setDraft(text);
        state.current.unsaved = text;
      }}
      onBlur={commit}
    />
  );
}

function ItemSheet({ located, api }: { located: Located; api: Api }) {
  const { block, task, parent } = located;
  const container = !parent && task.subtasks.length > 0;
  const moveSub = api.moveTask(block.id, task.id, task.subtasks);

  return (
    <>
      <SheetHeader onClose={api.closeSheet}>
        {parent ? (
          <button
            type="button"
            onClick={() => api.openTask(parent.id)}
            className="-ml-1 flex h-10 min-w-0 items-center gap-0.5 rounded-lg pl-0.5 pr-2.5 font-semibold text-accent hover:bg-surface-muted"
          >
            <BackIcon width={20} height={20} strokeWidth={2.2} />
            <span className="truncate">{parent.name}</span>
          </button>
        ) : (
          <span className="truncate pl-0.5 text-sm font-semibold text-muted">{de.config.taskIn(block.name)}</span>
        )}
      </SheetHeader>

      <div className="flex min-h-12 items-center gap-1.5">
        <EditableTitle
          value={task.name}
          maxLength={TASK_NAME_MAX}
          label={parent ? de.config.subtaskName : de.config.taskName}
          penLabel={parent ? de.config.renameSubtask : de.config.renameTask}
          onRename={(name) => api.updateTask(task, { name })}
          headingClassName="min-w-0 text-2xl font-bold leading-tight"
          inputClassName="text-2xl font-bold"
        />
      </div>

      <DescriptionField value={task.description} onSave={(description) => api.updateTask(task, { description })} />

      <div className="mt-4 rounded-xl border border-border">
        {container ? (
          <div className="flex min-h-13 items-center gap-3 px-3">
            <SettingIcon muted>
              <RepeatIcon width={16} height={16} strokeWidth={2.2} />
            </SettingIcon>
            <span className="flex-1">{de.config.repeat}</span>
            <span className="text-sm text-muted">{de.config.repeatPerSubtask}</span>
          </div>
        ) : (
          <RepeatSetting value={task.intervalRounds} onChange={(n) => api.updateTask(task, { intervalRounds: n })} />
        )}
      </div>

      {!parent && (
        <>
          <SectionLabel>{de.config.subtasks}</SectionLabel>
          <div className="rounded-xl border border-border">
            <div data-sortable-list={`subs:${task.id}`}>
              {task.subtasks.map((sub, i) => (
                <SubtaskRow
                  key={sub.id}
                  sub={sub}
                  first={i === 0}
                  item={{
                    key: `task:${sub.id}`,
                    list: `subs:${task.id}`,
                    index: i,
                    count: task.subtasks.length,
                    disabled: isTemp(sub.id),
                    onMove: moveSub,
                    onDelete: () => api.requestDelete({ kind: "task", taskId: sub.id }),
                  }}
                  api={api}
                />
              ))}
            </div>
            <AddSubtask
              alone={task.subtasks.length === 0}
              disabled={isTemp(task.id)}
              onAdd={(name) => api.addTask(block.id, task.id, name, 1)}
            />
          </div>
          {task.subtasks.length === 0 && <p className="mx-0.5 mt-1.5 text-xs text-muted">{de.config.firstSubHint}</p>}
        </>
      )}

      <button type="button" onClick={api.closeSheet} className={buttonClass("primary", false, "mt-6 h-12 w-full text-base")}>
        {de.common.done}
      </button>
    </>
  );
}

function SubtaskRow({ sub, item, first, api }: { sub: EditorTask; item: GestureItem; first: boolean; api: Api }) {
  const { dragging, swiping, moveStyle, slideStyle } = api.gestures.rowState(item);
  return (
    <div
      data-sortable-item={item.list}
      {...api.gestures.bind(item)}
      style={moveStyle}
      className={cx(
        "touch-pan-y select-none overflow-hidden border-b border-border [-webkit-touch-callout:none]",
        first && "rounded-t-xl",
        dragging && "shadow-xl",
        item.disabled && "opacity-60",
      )}
    >
      <SwipeBackdrop visible={swiping} />
      <button
        type="button"
        disabled={item.disabled}
        onClick={() => api.gestures.tapAllowed() && api.openTask(sub.id)}
        onKeyDown={api.gestures.keys(item)}
        aria-keyshortcuts={keyShortcuts}
        style={slideStyle}
        className="relative flex min-h-12 w-full items-center gap-2 bg-surface pl-3.5 pr-2 text-left hover:bg-surface-muted"
      >
        <span className="min-w-0 flex-1">{sub.name}</span>
        {sub.pending && <Badge tone="warn">{de.config.pending}</Badge>}
        {sub.intervalRounds !== 1 && (
          <span className="flex shrink-0 items-center gap-1 text-xs text-muted">
            <RepeatIcon width={13} height={13} strokeWidth={2.2} />
            {de.config.intervalShort(sub.intervalRounds)}
          </span>
        )}
        <ChevronIcon width={18} height={18} className="shrink-0 text-muted" />
      </button>
    </div>
  );
}

function AddSubtask({ onAdd, alone, disabled }: { onAdd: (name: string) => void; alone: boolean; disabled?: boolean }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setName("");
  }

  if (!adding) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setAdding(true)}
        className={cx(
          "flex min-h-12 w-full items-center gap-2 px-3.5 text-left font-semibold text-accent hover:bg-surface-muted",
          alone ? "rounded-xl" : "rounded-b-xl",
        )}
      >
        <PlusIcon width={18} height={18} strokeWidth={2.2} />
        {de.config.newSubtask}
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="fade flex items-center gap-2 p-2">
      <input
        autoFocus
        value={name}
        maxLength={TASK_NAME_MAX}
        placeholder={de.config.subtaskPlaceholder}
        aria-label={de.config.subtaskName}
        enterKeyHint="enter"
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            setAdding(false);
          }
        }}
        className={cx(inputClass, "h-11 min-w-0 flex-1 py-0")}
      />
      <button type="submit" disabled={!name.trim()} className={buttonClass("primary", false, "h-11")}>
        {de.common.add}
      </button>
    </form>
  );
}

function CreateSheet({
  kind,
  blocks,
  initialBlockId,
  api,
}: {
  kind: "newTask" | "newBlock";
  blocks: EditorBlock[];
  initialBlockId: string | null;
  api: Api;
}) {
  const isTask = kind === "newTask";
  const [name, setName] = useState("");
  const [blockId, setBlockId] = useState(initialBlockId ?? blocks[0]?.id ?? null);
  const [intervalRounds, setIntervalRounds] = useState(1);
  const [description, setDescription] = useState("");
  const valid = name.trim() !== "" && (!isTask || !!blockId);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    if (isTask && blockId) api.addTask(blockId, null, name.trim(), intervalRounds, description.trim());
    else api.addBlock(name.trim());
    api.closeSheet();
  }

  return (
    <form onSubmit={submit}>
      <SheetHeader onClose={api.closeSheet}>
        <h2 className="text-2xl font-bold">{isTask ? de.config.newTask : de.config.newBlock}</h2>
      </SheetHeader>
      <input
        data-autofocus
        value={name}
        maxLength={isTask ? TASK_NAME_MAX : BLOCK_NAME_MAX}
        placeholder={isTask ? de.config.taskPlaceholder : de.config.blockPlaceholder}
        aria-label={isTask ? de.config.taskName : de.config.blockName}
        enterKeyHint="done"
        onChange={(event) => setName(event.target.value)}
        className={cx(inputClass, "mt-2 h-12")}
      />

      {isTask && (
        <>
          <DescriptionInput value={description} onChange={setDescription} />
          <SectionLabel>{de.config.blockLabel}</SectionLabel>
          <div className="flex flex-wrap gap-1.5">
            {blocks.map((b) => (
              <button
                key={b.id}
                type="button"
                aria-pressed={b.id === blockId}
                onClick={() => setBlockId(b.id)}
                className={cx(
                  "h-9 rounded-full border px-3.5 text-sm font-semibold",
                  b.id === blockId ? "border-accent bg-accent text-accent-contrast" : "border-border bg-surface",
                )}
              >
                {b.name}
              </button>
            ))}
          </div>
          <div className="mt-4 rounded-xl border border-border">
            <RepeatSetting value={intervalRounds} onChange={setIntervalRounds} />
          </div>
        </>
      )}

      <button type="submit" disabled={!valid} className={buttonClass("primary", false, "mt-6 h-12 w-full text-base")}>
        {isTask ? de.config.createTask : de.config.createBlock}
      </button>
    </form>
  );
}
