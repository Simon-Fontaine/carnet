/**
 * The assistant beside every page: whether it is open, and a request a page
 * hands it (Aujourd'hui's "Draft a follow-up"). Its conversation is kept with
 * the others, under OVERVIEW (db.ts). Light on purpose: the assistant itself
 * loads only once opened.
 */
import { useSyncExternalStore } from "react";
import { t } from "~/i18n";
import { readPref, writePref } from "./prefs";
import type { Application } from "./types";

const PREF = "carnet-assistant";

/** Where it sits beside the page (2xl) rather than over it. */
const BESIDE = "(width >= 96rem)";

interface State {
  open: boolean;
  /** A request to send as soon as the assistant can. */
  ask: string | null;
}

// Over the page it never opens by itself; beside it, as it was left.
let state: State = {
  open: readPref(PREF) === "open" && matchMedia(BESIDE).matches,
  ask: null,
};
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  for (const listener of listeners) listener();
}

/** Opened by the person, not as it was left: the focus goes there, once. */
let focusNext = false;

export function openAssistant(ask?: string) {
  writePref(PREF, "open");
  focusNext = !state.open;
  set({ open: true, ask: ask ?? state.ask });
}

export function closeAssistant() {
  writePref(PREF, "closed");
  set({ open: false, ask: null });
}

export function toggleAssistant() {
  if (state.open) closeAssistant();
  else openAssistant();
}

export function takeFocus() {
  const focus = focusNext;
  focusNext = false;
  return focus;
}

/** The waiting request, handed over once. */
export function takeAsk(): string | null {
  const { ask } = state;
  if (ask) set({ ...state, ask: null });
  return ask;
}

export function useAssistant(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

/** What "Draft a follow-up" asks, on Aujourd'hui and among the starters. */
export function followUpAsk(application: Application) {
  const name = application.position
    ? `${application.company} (${application.position})`
    : application.company;
  return t(
    `Rédige-moi un e-mail de relance pour ${name}.`,
    `Draft a follow-up e-mail for ${name}.`,
  );
}
