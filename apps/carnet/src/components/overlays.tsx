/**
 * Things that float: toasts (bottom centre, with "Annuler"), dialogs (native
 * <dialog>) and floating panels (menus, pickers, details).
 *
 * Every floating panel is one primitive, `Floating`: the browser's popover
 * gives the top layer, light dismiss, Escape and focus return; Floating UI
 * places it next to its anchor and keeps it there (scrolling, resizing, the
 * editor's scaled page), flipping and shifting it to stay on screen.
 */

import { cn } from "@carnet/core/cn";
import {
  autoUpdate,
  computePosition,
  flip,
  hide,
  offset,
  type Placement,
  shift,
  size,
} from "@floating-ui/dom";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { t } from "~/i18n";
import { Icon, type IconName } from "./icons";
import styles from "./overlays.module.css";
import { Button } from "./ui";

interface ToastItem {
  id: number;
  message: ReactNode;
  tone: "default" | "error";
  action?: { label: string; run: () => void };
}

let toasts: ToastItem[] = [];
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};
let counter = 0;

export function toast(
  message: ReactNode,
  options: {
    tone?: "default" | "error";
    action?: { label: string; run: () => void };
    duration?: number;
  } = {},
) {
  const id = ++counter;
  toasts = [
    ...toasts.slice(-2),
    { id, message, tone: options.tone ?? "default", action: options.action },
  ];
  emit();
  const duration =
    options.duration ??
    (options.action ? 10_000 : options.tone === "error" ? 8000 : 3500);
  setTimeout(() => dismiss(id), duration);
}

function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function toastError(error: unknown) {
  toast(error instanceof Error ? error.message : String(error), {
    tone: "error",
  });
}

/**
 * Runs a change to the data, which answers at once; when it refuses (a
 * required field left empty, say), the reason shows as a toast.
 */
export function attempt<T>(change: () => T): T | undefined {
  try {
    return change();
  } catch (error) {
    toastError(error);
    return undefined;
  }
}

/** Copies text to the clipboard and says so; false when the clipboard is out of reach. */
export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
    return true;
  } catch {
    toastError(new Error(t("overlays.theClipboardIsntAvailable")));
    return false;
  }
}

/**
 * Says what was just done, with "Annuler" to take it back. Taking it back is
 * a change too: when it is refused, the reason shows.
 */
export function undoToast(message: ReactNode, undo: () => unknown) {
  toast(message, {
    action: { label: t("common.undo"), run: () => attempt(undo) },
  });
}

export function Toaster() {
  const items = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts,
    () => toasts,
  );
  const ref = useRef<HTMLDivElement>(null);
  // Put the toaster in the browser's top layer via `popover="manual"`, and
  // promote it on each new toast so it always sits above open `<dialog>`s.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof el.showPopover !== "function") return;
    if (items.length > 0) {
      if (el.matches(":popover-open")) el.hidePopover();
      el.showPopover();
    } else if (el.matches(":popover-open")) {
      el.hidePopover();
    }
  }, [items]);

  return (
    <div
      ref={ref}
      popover="manual"
      aria-live="polite"
      className={styles.toaster}
    >
      <div className={styles.toastStack}>
        {items.map((item) => (
          <div key={item.id} data-tone={item.tone} className={styles.toast}>
            {item.tone === "error" && <Icon name="warning" />}
            <span className={styles.toastMessage}>{item.message}</span>
            {item.action && (
              <button
                type="button"
                data-tone={item.tone}
                className={styles.toastAction}
                onClick={() => {
                  item.action?.run();
                  dismiss(item.id);
                }}
              >
                {item.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label={t("common.close")}
              className={styles.toastClose}
              onClick={() => dismiss(item.id)}
            >
              <Icon name="x" size="sm" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Lightweight confirmation dialog for cascading or high-impact deletes. */
export function ConfirmDialog({
  open,
  onClose,
  title,
  message,
  confirmLabel,
  danger,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            variant={danger ? "dangerSolid" : "primary"}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className={styles.confirmMessage}>{message}</p>
    </Dialog>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = "md",
  sheet,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: "sm" | "md" | "lg" | "xl";
  /** A long form: on a phone, docked to the bottom edge, full width. */
  sheet?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        // Escape closes a panel open inside the dialog first, not the dialog.
        if (!ref.current?.querySelector(":popover-open")) onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) onClose();
      }}
      data-width={width}
      data-sheet={sheet ? "" : undefined}
      className={styles.dialog}
    >
      {open && (
        <div data-sheet={sheet ? "" : undefined} className={styles.dialogInner}>
          <header className={styles.dialogHeader}>
            <div>
              <h2 id={titleId} className={styles.dialogTitle}>
                {title}
              </h2>
              {description && (
                <p className={styles.dialogDescription}>{description}</p>
              )}
            </div>
            <button
              type="button"
              aria-label={t("common.close")}
              onClick={onClose}
              className={styles.dialogClose}
            >
              <Icon name="x" />
            </button>
          </header>
          <div className={styles.dialogBody}>{children}</div>
          {footer && <footer className={styles.dialogFooter}>{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

export interface PopoverState {
  /** Goes on the trigger's `popoverTarget`: the browser then toggles it. */
  id: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The state of one floating panel, for `Floating` and its trigger. */
export function usePopover(): PopoverState {
  const raw = useId();
  const [open, onOpenChange] = useState(false);
  return { id: `pop${raw.replace(/[^a-zA-Z0-9]/g, "")}`, open, onOpenChange };
}

const focusable =
  'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]';

/** Shows a panel; `source` makes its anchor count as its trigger (a click on it toggles). */
function showFrom(panel: HTMLElement, source: HTMLElement | null) {
  const show = panel.showPopover as (options?: {
    source?: HTMLElement;
  }) => void;
  show.call(panel, source ? { source } : undefined);
}

/** Arrow keys move between the panel's buttons and links (menus). */
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const target = event.target as HTMLElement;
  if (target.closest("input, textarea, select, [contenteditable]")) return;
  const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
  if (!keys.includes(event.key)) return;
  const panel = event.currentTarget;
  const items = [
    ...panel.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]"),
  ].filter((el) => el.closest("[popover]") === panel);
  if (!items.length) return;
  event.preventDefault();
  const index = items.indexOf(document.activeElement as HTMLElement);
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? items.length - 1
        : event.key === "ArrowDown"
          ? (index + 1) % items.length
          : (index - 1 + items.length) % items.length;
  items[next]?.focus();
}

/**
 * A panel floating next to `anchor`, in the browser's top layer: above
 * dialogs, never clipped, closed by a click outside or Escape (the innermost
 * panel first). Its content is only rendered while it is open.
 */
export function Floating({
  id,
  open,
  onOpenChange,
  anchor,
  placement = "bottom-start",
  gap = 6,
  label,
  role,
  autoFocus,
  focusOnOpen = true,
  sync,
  onPointerEnter,
  onPointerLeave,
  className,
  children,
}: Partial<Pick<PopoverState, "id">> &
  Omit<PopoverState, "id"> & {
    /** What it floats next to; it follows it through scrolls and transforms. */
    anchor: RefObject<HTMLElement | null> | HTMLElement | null;
    placement?: Placement;
    gap?: number;
    label?: string;
    role?: "dialog" | "menu";
    /** Focus its first field on opening, even from a click (small forms). */
    autoFocus?: boolean;
    /** Move focus into the panel when opened from the keyboard (disable for hover previews). */
    focusOnOpen?: boolean;
    /** Bumping this re-syncs `:popover-open` with `open` (e.g. pinning an already-hovered popover). */
    sync?: number;
    onPointerEnter?: (event: PointerEvent<HTMLDivElement>) => void;
    onPointerLeave?: (event: PointerEvent<HTMLDivElement>) => void;
    className?: string;
    children: (close: () => void) => ReactNode;
  }) {
  const ref = useRef<HTMLDivElement>(null);
  // Focus waits for the first placement: the panel is hidden until then.
  const focusFirst = useRef(false);
  const focusOnOpenRef = useRef(focusOnOpen);
  focusOnOpenRef.current = focusOnOpen;
  const reference = () =>
    anchor && "current" in anchor ? anchor.current : anchor;

  // The browser follows `open` (and a new anchor shows it again: a click on
  // another trigger of the same panel closes it, then moves it there)…
  // biome-ignore lint/correctness/useExhaustiveDependencies: only `open`, `anchor` and `sync` decide
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const shown = el.matches(":popover-open");
    if (open && !shown) showFrom(el, reference());
    else if (!open && shown) el.hidePopover();
    // A small form: straight to its first field.
    if (open && autoFocus) focusFirst.current = true;
  }, [open, anchor, sync]);

  // …and `open` follows the browser: the trigger, a click outside, Escape.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onToggle = (event: Event) => {
      const opened = (event as ToggleEvent).newState === "open";
      const from = document.activeElement as HTMLElement | null;
      // Opened from the keyboard: straight to the first item, now if the
      // panel is placed, otherwise once it is.
      if (
        focusOnOpenRef.current &&
        opened &&
        from?.matches(":focus-visible") &&
        !el.contains(from)
      ) {
        const first = el.querySelector<HTMLElement>(focusable);
        if (first && el.dataset.placed === "") first.focus();
        else focusFirst.current = true;
      }
      onOpenChange(opened);
    };
    el.addEventListener("toggle", onToggle);
    return () => el.removeEventListener("toggle", onToggle);
  }, [onOpenChange]);

  // Placed next to its anchor for as long as it is open.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `reference` reads `anchor`
  useLayoutEffect(() => {
    const el = ref.current;
    const target = reference();
    if (!open || !el || !target) return;
    const place = () =>
      computePosition(target, el, {
        strategy: "fixed",
        placement,
        middleware: [
          offset(gap),
          flip({ padding: 8 }),
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply: ({ availableHeight }) =>
              el.style.setProperty(
                "--available-height",
                `${Math.max(120, Math.floor(availableHeight))}px`,
              ),
          }),
          hide(),
        ],
      }).then(({ x, y, middlewareData }) => {
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        // Hidden while its anchor is scrolled out of sight.
        const away = Boolean(middlewareData.hide?.referenceHidden);
        el.dataset.placed = away ? "away" : "";
        if (focusFirst.current && !away) {
          focusFirst.current = false;
          el.querySelector<HTMLElement>(focusable)?.focus();
        }
      });
    const stop = autoUpdate(target, el, place);
    return () => {
      stop();
      focusFirst.current = false;
      delete el.dataset.placed;
    };
  }, [open, anchor, placement, gap]);

  // A named panel (a picker, a small form) is a dialog; a list of actions stays plain.
  const named = role ? { role, "aria-label": label } : {};
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: arrow keys between the items
    <div
      ref={ref}
      id={id}
      popover="auto"
      {...named}
      onKeyDown={moveFocus}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className={cn(
        "floating",
        styles.floatingPanel,
        open && styles.floatingOpen,
        className,
      )}
    >
      {open && children(() => onOpenChange(false))}
    </div>
  );
}

export function Popover({
  button,
  children,
  align = "start",
  side = "bottom",
  className,
}: {
  /** Render the trigger; spread `props` on the <button>. */
  button: (props: {
    popoverTarget: string;
    "aria-expanded": boolean;
  }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "start" | "end";
  side?: "bottom" | "top";
  className?: string;
}) {
  const state = usePopover();
  const wrap = useRef<HTMLSpanElement>(null);
  return (
    <span ref={wrap} className={styles.popoverTriggerWrap}>
      {button({ popoverTarget: state.id, "aria-expanded": state.open })}
      <Floating
        {...state}
        anchor={wrap}
        placement={`${side}-${align}`}
        className={cn(styles.popoverPanel, className)}
      >
        {children}
      </Floating>
    </span>
  );
}

export function MenuItem({
  icon,
  children,
  onSelect,
  danger,
  disabled,
  hint,
}: {
  icon?: IconName;
  children: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  hint?: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onSelect}
      data-danger={danger ? "" : undefined}
      className={styles.menuItem}
    >
      {/* One line high: the icon stays beside the label, above its hint. */}
      {icon && (
        <span className={styles.menuIconWrap}>
          <Icon
            name={icon}
            size="sm"
            className={danger ? styles.menuIconDanger : styles.menuIcon}
          />
        </span>
      )}
      <span className={styles.menuItemBody}>
        {children}
        {hint && <span className={styles.menuHint}>{hint}</span>}
      </span>
    </button>
  );
}

export function MenuSeparator() {
  return <div className={styles.menuSeparator} />;
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className={styles.menuLabel}>{children}</div>;
}
