/**
 * The colour theme: light, dark or the system's (the default), kept with the
 * preferences. public/theme.js applies it before the first paint; this module
 * then follows the person's choice and the system's changes.
 */
import { useSyncExternalStore } from "react";
import { onPrefChange, readPref, writePref } from "./prefs";

export type Theme = "light" | "dark" | "system";

const KEY = "carnet-theme";
const saved = readPref(KEY);
let current: Theme = saved === "light" || saved === "dark" ? saved : "system";
const listeners = new Set<() => void>();
const system =
  typeof matchMedia === "function"
    ? matchMedia("(prefers-color-scheme: dark)")
    : null;

const dark = () =>
  current === "dark" || (current === "system" && Boolean(system?.matches));

function paint() {
  const isDark = dark();
  document.documentElement.classList.toggle("dark", isDark);
  const colour = isDark ? "#161311" : "#fbf9f5";
  for (const meta of document.querySelectorAll('meta[name="theme-color"]'))
    meta.setAttribute("content", colour);
}

function changed() {
  paint();
  for (const listener of listeners) listener();
}

system?.addEventListener("change", () => {
  if (current === "system") changed();
});

onPrefChange(KEY, (value) => {
  const next: Theme = value === "light" || value === "dark" ? value : "system";
  if (next === current) return;
  current = next;
  changed();
});

export function setTheme(next: Theme) {
  current = next;
  writePref(KEY, next);
  changed();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, () => current);
}

/** Whether the dark colours are on, chosen or from the system. */
export function useDark(): boolean {
  return useSyncExternalStore(subscribe, dark);
}
