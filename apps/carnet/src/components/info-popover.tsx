/**
 * Accessible info popover built on the native Popover API + Floating UI:
 * - Hover (mouse / hover-capable devices): smooth preview with a grace bridge
 *   so the pointer can enter the popover to read or follow links.
 * - Click / Keyboard / Touch: pins the popover open until toggled off,
 *   dismissed with Escape, or clicked outside.
 */
import { cn } from "@carnet/core/cn";
import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { IconName } from "./icons";
import styles from "./info-popover.module.css";
import { Floating } from "./overlays";
import overlayStyles from "./overlays.module.css";
import { IconButton } from "./ui";

type Mode = "closed" | "hover" | "pinned";

const ENTER_DELAY = 90;
const LEAVE_DELAY = 180;

export function InfoPopover({
  label,
  title,
  icon = "info",
  align = "end",
  side = "bottom",
  inline = false,
  className,
  children,
}: {
  label: string;
  title?: ReactNode;
  icon?: IconName;
  align?: "start" | "end";
  side?: "bottom" | "top";
  /** Pulls the 28 px hit target vertically flush with single-line row headings. */
  inline?: boolean;
  className?: string;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const rawId = useId();
  const id = `info${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const [mode, setMode] = useState<Mode>("closed");
  const [sync, setSync] = useState(0);
  const modeRef = useRef<Mode>(mode);
  modeRef.current = mode;

  const buttonRef = useRef<HTMLButtonElement>(null);
  const modeAtDown = useRef<Mode>("closed");
  const keepOpenRef = useRef(false);
  const enterTimer = useRef<number | null>(null);
  const leaveTimer = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (enterTimer.current !== null) {
      window.clearTimeout(enterTimer.current);
      enterTimer.current = null;
    }
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const scheduleClose = useCallback(() => {
    clearTimers();
    if (modeRef.current !== "hover") return;
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = null;
      if (modeRef.current === "hover") setMode("closed");
    }, LEAVE_DELAY);
  }, [clearTimers]);

  const onTriggerPointerEnter = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== "mouse") return;
    clearTimers();
    if (modeRef.current !== "closed") return;
    enterTimer.current = window.setTimeout(() => {
      enterTimer.current = null;
      if (modeRef.current === "closed") setMode("hover");
    }, ENTER_DELAY);
  };

  const onTriggerPointerLeave = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== "mouse") return;
    scheduleClose();
  };

  const onPanelPointerEnter = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    clearTimers();
  };

  const onPanelPointerLeave = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    scheduleClose();
  };

  const onTriggerPointerDown = () => {
    clearTimers();
    modeAtDown.current = modeRef.current;
  };

  const onTriggerClick = (e: MouseEvent<HTMLButtonElement>) => {
    clearTimers();
    if (e.detail === 0) {
      setMode((cur) => (cur === "pinned" ? "closed" : "pinned"));
      return;
    }
    const downMode = modeAtDown.current;
    modeAtDown.current = "closed";
    if (downMode === "pinned") {
      setMode("closed");
      return;
    }
    if (downMode === "hover") {
      // Absorb the browser's queued light-dismiss `toggle` from pointerup and re-open pinned.
      keepOpenRef.current = true;
      window.setTimeout(() => {
        keepOpenRef.current = false;
      }, 0);
      setMode("pinned");
      setSync((n) => n + 1);
      return;
    }
    setMode("pinned");
  };

  const onOpenChange = useCallback(
    (next: boolean) => {
      if (!next) {
        if (keepOpenRef.current) {
          keepOpenRef.current = false;
          setSync((n) => n + 1);
          return;
        }
        clearTimers();
        setMode("closed");
      } else if (modeRef.current === "closed") {
        setMode("pinned");
      }
    },
    [clearTimers],
  );

  const open = mode !== "closed";
  const pinned = mode === "pinned";

  return (
    <span className={cn(styles.wrap, inline && styles.inline)}>
      <IconButton
        ref={buttonRef}
        icon={icon}
        size="sm"
        label={label}
        title=""
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-open={open ? "" : undefined}
        data-pinned={pinned ? "" : undefined}
        onPointerEnter={onTriggerPointerEnter}
        onPointerLeave={onTriggerPointerLeave}
        onPointerDown={onTriggerPointerDown}
        onClick={onTriggerClick}
        className={styles.trigger}
      />
      <Floating
        id={id}
        open={open}
        onOpenChange={onOpenChange}
        anchor={buttonRef}
        placement={`${side}-${align}`}
        focusOnOpen={pinned}
        sync={sync}
        onPointerEnter={onPanelPointerEnter}
        onPointerLeave={onPanelPointerLeave}
        className={cn(overlayStyles.popoverPanel, styles.panel, className)}
      >
        {(close) => (
          <>
            {title && <p className={styles.title}>{title}</p>}
            <div className={styles.body}>
              {typeof children === "function" ? children(close) : children}
            </div>
          </>
        )}
      </Floating>
    </span>
  );
}
