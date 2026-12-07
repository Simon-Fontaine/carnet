/**
 * Accessible drag + keyboard resize handle along a docked side panel's edge.
 * Double-click resets to the panel's default width; arrow keys resize by 16 px
 * (48 px with Shift); Home/End snap to min/max.
 */
import { cn } from "@carnet/core/cn";
import type { KeyboardEvent, PointerEvent } from "react";
import type { ResizeHandleBindings } from "~/lib/panel";
import styles from "./resize-handle.module.css";

const STEP = 16;
const BIG_STEP = 48;

export function ResizeHandle({
  bindings,
  label,
  title,
  className,
}: {
  bindings: ResizeHandleBindings;
  label: string;
  title?: string;
  className?: string;
}) {
  const {
    edge,
    width,
    min,
    max,
    collapsed,
    resizing,
    onPointerStart,
    onPointerMove,
    onPointerEnd,
    onStep,
    onSnapMin,
    onSnapMax,
    onReset,
  } = bindings;

  const onPointerDown = (e: PointerEvent<HTMLHRElement>) => {
    if (e.button !== 0) return;
    const panel = e.currentTarget.parentElement;
    if (!panel) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onPointerStart(e.clientX, panel.getBoundingClientRect());
  };

  const onPointerMoveEvent = (e: PointerEvent<HTMLHRElement>) => {
    onPointerMove(e.clientX);
  };

  const onPointerUpEvent = (e: PointerEvent<HTMLHRElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId);
    onPointerEnd();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLHRElement>) => {
    const step = e.shiftKey ? BIG_STEP : STEP;
    // Right edge: ArrowRight widens; Left edge: ArrowLeft widens.
    const sign = edge === "right" ? 1 : -1;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onStep(step * sign);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onStep(-step * sign);
    } else if (e.key === "Home") {
      e.preventDefault();
      onSnapMin();
    } else if (e.key === "End") {
      e.preventDefault();
      onSnapMax();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onReset();
    }
  };

  return (
    <hr
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={collapsed ? 0 : min}
      aria-valuemax={max}
      aria-valuenow={collapsed ? 0 : width}
      tabIndex={0}
      title={title ?? label}
      data-edge={edge}
      data-resizing={resizing ? "" : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMoveEvent}
      onPointerUp={onPointerUpEvent}
      onPointerCancel={onPointerUpEvent}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
      className={cn(styles.handle, className)}
    />
  );
}
