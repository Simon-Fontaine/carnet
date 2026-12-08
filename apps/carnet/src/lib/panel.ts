/**
 * Resizable & collapsible docked side panels: pure width/state helpers plus a
 * lightweight pointer/keyboard hook backed by localStorage (prefs.ts).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { onPrefChange, readPref, writePref } from "./prefs";

export interface PanelConfig {
  /** localStorage key under which width (and optionally collapsed) is kept. */
  key: string;
  defaultWidth: number;
  min: number;
  max: number;
  /** Optional fraction of viewport width (e.g. 0.5) capping the panel width. */
  maxViewportRatio?: number;
  /** Dragging narrower than this collapses the panel (optional). */
  collapseThreshold?: number;
  /** Initial collapsed state when self-managed and no pref is saved. */
  defaultCollapsed?: boolean;
  /** Persist collapsed state alongside width (false when open/close lives elsewhere). */
  persistCollapsed?: boolean;
}

export interface PanelState {
  width: number;
  collapsed: boolean;
}

export type PanelEdge = "left" | "right";

/** Maximum allowed width given the current viewport. */
export function effectiveMaxWidth(
  min: number,
  max: number,
  viewportWidth?: number,
  maxViewportRatio?: number,
): number {
  if (!viewportWidth || !maxViewportRatio) return max;
  const ratioMax = Math.floor(viewportWidth * maxViewportRatio);
  return Math.max(min, Math.min(max, ratioMax));
}

/** Clamp and round a panel width inside [min, effectiveMax]. */
export function clampPanelWidth(
  width: number,
  min: number,
  max: number,
  viewportWidth?: number,
  maxViewportRatio?: number,
): number {
  if (!Number.isFinite(width)) return min;
  const ceiling = effectiveMaxWidth(min, max, viewportWidth, maxViewportRatio);
  return Math.round(Math.min(ceiling, Math.max(min, width)));
}

/** Parse a saved preference (JSON object or bare width number) safely. */
export function parsePanelState(
  raw: string | null,
  config: Pick<
    PanelConfig,
    "defaultWidth" | "min" | "max" | "defaultCollapsed" | "persistCollapsed"
  >,
): PanelState {
  const fallback: PanelState = {
    width: clampPanelWidth(config.defaultWidth, config.min, config.max),
    collapsed: Boolean(config.defaultCollapsed),
  };
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return {
      width: clampPanelWidth(Number(trimmed), config.min, config.max),
      collapsed: fallback.collapsed,
    };
  }
  try {
    const parsed = JSON.parse(trimmed) as Partial<PanelState>;
    const width =
      typeof parsed.width === "number" && Number.isFinite(parsed.width)
        ? clampPanelWidth(parsed.width, config.min, config.max)
        : fallback.width;
    const collapsed =
      config.persistCollapsed && typeof parsed.collapsed === "boolean"
        ? parsed.collapsed
        : fallback.collapsed;
    return { width, collapsed };
  } catch {
    return fallback;
  }
}

/** Serialize width (and collapsed state when self-managed) for localStorage. */
export function serializePanelState(
  state: PanelState,
  persistCollapsed: boolean,
): string {
  const width = Math.round(state.width);
  if (!persistCollapsed) return String(width);
  return JSON.stringify({ width, collapsed: state.collapsed });
}

/** Compute the next width after a keyboard arrow step. */
export function stepPanelWidth(
  current: number,
  delta: number,
  config: Pick<PanelConfig, "min" | "max" | "maxViewportRatio">,
  viewportWidth?: number,
): number {
  return clampPanelWidth(
    current + delta,
    config.min,
    config.max,
    viewportWidth,
    config.maxViewportRatio,
  );
}

export interface ResizeHandleBindings {
  edge: PanelEdge;
  width: number;
  min: number;
  max: number;
  collapsed: boolean;
  resizing: boolean;
  onPointerStart: (clientX: number, panelRect: DOMRect) => void;
  onPointerMove: (clientX: number) => void;
  onPointerEnd: () => void;
  onStep: (delta: number) => void;
  onSnapMin: () => void;
  onSnapMax: () => void;
  onReset: () => void;
}

export function useResizablePanel(
  config: PanelConfig & {
    /** Called when dragging past `collapseThreshold` on an externally controlled panel. */
    onExternalCollapse?: () => void;
  },
) {
  const {
    key,
    defaultWidth,
    min,
    max,
    maxViewportRatio,
    collapseThreshold,
    defaultCollapsed = false,
    persistCollapsed = false,
    onExternalCollapse,
  } = config;

  const [state, setState] = useState<PanelState>(() =>
    parsePanelState(readPref(key), {
      defaultWidth,
      min,
      max,
      defaultCollapsed,
      persistCollapsed,
    }),
  );
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window === "undefined" ? 1440 : window.innerWidth,
  );
  const [resizing, setResizing] = useState(false);

  const stateRef = useRef(state);
  stateRef.current = state;
  const externalCollapseRef = useRef(onExternalCollapse);
  externalCollapseRef.current = onExternalCollapse;

  // Keep effective width clamped when the browser window resizes.
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Stay in sync across tabs.
  useEffect(
    () =>
      onPrefChange(key, (raw) => {
        setState(
          parsePanelState(raw, {
            defaultWidth,
            min,
            max,
            defaultCollapsed,
            persistCollapsed,
          }),
        );
      }),
    [key, defaultWidth, min, max, defaultCollapsed, persistCollapsed],
  );

  // Clean up global drag state on unmount.
  useEffect(
    () => () => {
      document.documentElement.removeAttribute("data-resizing-panel");
    },
    [],
  );

  const effectiveMax = effectiveMaxWidth(
    min,
    max,
    viewportWidth,
    maxViewportRatio,
  );
  const width = clampPanelWidth(
    state.width,
    min,
    max,
    viewportWidth,
    maxViewportRatio,
  );

  const commit = useCallback(
    (next: PanelState) => {
      stateRef.current = next;
      setState(next);
      writePref(key, serializePanelState(next, persistCollapsed));
    },
    [key, persistCollapsed],
  );

  const setWidth = useCallback(
    (nextWidth: number) => {
      const clamped = clampPanelWidth(
        nextWidth,
        min,
        max,
        window.innerWidth,
        maxViewportRatio,
      );
      commit({ width: clamped, collapsed: false });
    },
    [commit, min, max, maxViewportRatio],
  );

  const setCollapsed = useCallback(
    (collapsed: boolean) => {
      commit({ ...stateRef.current, collapsed });
    },
    [commit],
  );

  const toggleCollapsed = useCallback(() => {
    commit({ ...stateRef.current, collapsed: !stateRef.current.collapsed });
  }, [commit]);

  const resetWidth = useCallback(() => {
    const clamped = clampPanelWidth(
      defaultWidth,
      min,
      max,
      window.innerWidth,
      maxViewportRatio,
    );
    commit({ width: clamped, collapsed: false });
  }, [commit, defaultWidth, min, max, maxViewportRatio]);

  // Active drag tracking.
  const dragRef = useRef<{
    edge: PanelEdge;
    anchorX: number;
    collapsedTriggered: boolean;
  } | null>(null);

  const stopDrag = useCallback(() => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setResizing(false);
    document.documentElement.removeAttribute("data-resizing-panel");
    // Persist the final settled width once dragging finishes.
    writePref(key, serializePanelState(stateRef.current, persistCollapsed));
  }, [key, persistCollapsed]);

  const bindHandle = useCallback(
    (edge: PanelEdge): ResizeHandleBindings => ({
      edge,
      width,
      min,
      max: effectiveMax,
      collapsed: state.collapsed,
      resizing,
      onPointerStart: (_clientX, panelRect) => {
        // Anchor is the panel's stationary outer edge.
        dragRef.current = {
          edge,
          anchorX: edge === "right" ? panelRect.left : panelRect.right,
          collapsedTriggered: false,
        };
        setResizing(true);
        document.documentElement.setAttribute("data-resizing-panel", "");
      },
      onPointerMove: (clientX) => {
        const drag = dragRef.current;
        if (!drag || drag.collapsedTriggered) return;
        const rawWidth =
          drag.edge === "right"
            ? clientX - drag.anchorX
            : drag.anchorX - clientX;

        if (collapseThreshold !== undefined && rawWidth < collapseThreshold) {
          if (persistCollapsed) {
            if (!stateRef.current.collapsed) {
              const next = { ...stateRef.current, collapsed: true };
              stateRef.current = next;
              setState(next);
            }
            return;
          }
          if (externalCollapseRef.current) {
            drag.collapsedTriggered = true;
            stopDrag();
            externalCollapseRef.current();
            return;
          }
        }

        const clamped = clampPanelWidth(
          rawWidth,
          min,
          max,
          window.innerWidth,
          maxViewportRatio,
        );
        const next: PanelState = { width: clamped, collapsed: false };
        stateRef.current = next;
        setState(next);
      },
      onPointerEnd: stopDrag,
      onStep: (delta) => {
        if (stateRef.current.collapsed) {
          commit({ ...stateRef.current, collapsed: false });
          return;
        }
        const next = stepPanelWidth(
          stateRef.current.width,
          delta,
          { min, max, maxViewportRatio },
          window.innerWidth,
        );
        commit({ width: next, collapsed: false });
      },
      onSnapMin: () => commit({ width: min, collapsed: false }),
      onSnapMax: () => commit({ width: effectiveMax, collapsed: false }),
      onReset: resetWidth,
    }),
    [
      width,
      min,
      max,
      effectiveMax,
      maxViewportRatio,
      collapseThreshold,
      persistCollapsed,
      state.collapsed,
      resizing,
      commit,
      resetWidth,
      stopDrag,
    ],
  );

  return {
    width,
    savedWidth: state.width,
    collapsed: state.collapsed,
    resizing,
    min,
    max: effectiveMax,
    setWidth,
    setCollapsed,
    toggleCollapsed,
    resetWidth,
    bindHandle,
  };
}
