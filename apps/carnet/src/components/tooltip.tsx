/**
 * Lightweight, top-layer tooltip built on native `popover="manual"` + Floating UI.
 * Never clipped by overflow-contained sidebars; opens on hover (with instant
 * sibling warmup) and keyboard `:focus-visible`, and dismisses on click or Escape.
 */
import { cn } from "@carnet/core/cn";
import {
  autoUpdate,
  computePosition,
  flip,
  type Middleware,
  offset,
  type Placement,
  shift,
} from "@floating-ui/dom";
import {
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import styles from "./tooltip.module.css";

const OPEN_DELAY = 120;
const WARM_WINDOW = 350;
let lastClosedAt = 0;

// Inside a [data-tooltip-edge] rail, right-side tips start past the rail's edge,
// so every icon in it lines its tip up in one column whatever its own width.
const railEdge = (gap: number): Middleware => ({
  name: "railEdge",
  fn({ x, placement, elements }) {
    const rail = (elements.reference as Element).closest("[data-tooltip-edge]");
    if (!rail || !placement.startsWith("right")) return {};
    return { x: Math.max(x, rail.getBoundingClientRect().right + gap) };
  },
});

export function Tooltip({
  label,
  shortcut,
  side = "right",
  gap = 10,
  disabled = false,
  block = false,
  className,
  children,
}: {
  label: string;
  /** Optional keyboard shortcut pill shown beside the label (e.g. "Ctrl K"). */
  shortcut?: string;
  side?: Placement;
  gap?: number;
  /** Render children unwrapped when labels are already visible on screen. */
  disabled?: boolean;
  /** Stretch wrapper to fill a vertical flex column (e.g. sidebar items). */
  block?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const anchorWrap = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const hide = useCallback(
    (warm = false) => {
      clearTimer();
      setOpen((was) => {
        if (was && warm) lastClosedAt = Date.now();
        return false;
      });
    },
    [clearTimer],
  );

  useEffect(() => {
    if (disabled) hide(false);
  }, [disabled, hide]);

  useEffect(() => clearTimer, [clearTimer]);

  // Dismiss on Escape while visible.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, hide]);

  // Show/hide in browser top layer so overflow-clipped sidebars never crop it.
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!el || typeof el.showPopover !== "function") return;
    const shown = el.matches(":popover-open");
    if (open && !shown) el.showPopover();
    else if (!open && shown) el.hidePopover();
  }, [open]);

  // Position against the inner control itself so wrapper margins never skew centering.
  useLayoutEffect(() => {
    const el = tipRef.current;
    const wrap = anchorWrap.current;
    const target = (wrap?.firstElementChild as HTMLElement | null) ?? wrap;
    if (!open || !el || !target) return;
    const place = () =>
      computePosition(target, el, {
        strategy: "fixed",
        placement: side,
        middleware: [
          offset(gap),
          flip({ padding: 8 }),
          railEdge(gap),
          shift({ padding: 8 }),
        ],
      }).then(({ x, y }) => {
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        el.dataset.placed = "";
      });
    const stop = autoUpdate(target, el, place);
    return () => {
      stop();
      delete el.dataset.placed;
    };
  }, [open, side, gap]);

  if (disabled) return <>{children}</>;

  const onPointerEnter = (e: PointerEvent<HTMLSpanElement>) => {
    if (e.pointerType !== "mouse") return;
    clearTimer();
    const delay = Date.now() - lastClosedAt < WARM_WINDOW ? 0 : OPEN_DELAY;
    if (delay === 0) {
      setOpen(true);
    } else {
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setOpen(true);
      }, delay);
    }
  };

  const onPointerLeave = (e: PointerEvent<HTMLSpanElement>) => {
    if (e.pointerType !== "mouse") return;
    hide(true);
  };

  const onFocus = (e: FocusEvent<HTMLSpanElement>) => {
    if (e.target instanceof HTMLElement && e.target.matches(":focus-visible")) {
      clearTimer();
      setOpen(true);
    }
  };

  const onBlur = () => hide(false);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: passive hover/focus wrapper around an interactive control
    <span
      ref={anchorWrap}
      className={cn(
        block ? styles.anchorBlock : styles.anchorInline,
        className,
      )}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onPointerDown={() => hide(false)}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      {children}
      <div
        ref={tipRef}
        popover="manual"
        role="tooltip"
        className={cn(styles.tip, open && styles.tipOpen)}
      >
        {open && (
          <>
            <span>{label}</span>
            {shortcut && <kbd className={styles.kbd}>{shortcut}</kbd>}
          </>
        )}
      </div>
    </span>
  );
}
