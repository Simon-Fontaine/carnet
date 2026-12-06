/**
 * The interface language. Strings sit next to their use as French/English
 * pairs: t("Candidatures", "Applications"). Changing the language re-renders
 * the app from the root without unmounting open dialogs or forms.
 *
 * French strings get French spacing (no-break spaces before : ; ! ? and
 * inside « »), so they are written with ordinary spaces. A document has its
 * own language, independent of the interface's.
 */

import {
  frenchSpacing,
  isUiLang,
  type Lang,
  type UiLang,
} from "@carnet/core/text";
import { useSyncExternalStore } from "react";
import { onPrefChange, writePref } from "./lib/prefs";

export type { Lang, UiLang };

let current: UiLang = document.documentElement.lang === "en" ? "en" : "fr";
const listeners = new Set<() => void>();

export const uiLang = (): UiLang => current;

export function t(fr: string, en: string): string {
  return current === "en" ? en : frenchSpacing(fr);
}

/** A French/English pair picked later (labels kept in tables). */
export type Pair = { fr: string; en: string };
export const pick = (pair: Pair) => t(pair.fr, pair.en);

/** The locale for Intl formatting and sorting. */
export const locale = () => (current === "en" ? "en-GB" : "fr-BE");

export function setUiLang(next: UiLang) {
  current = next;
  writePref("carnet-lang", next);
  document.documentElement.lang = next;
  for (const listener of listeners) listener();
}

onPrefChange("carnet-lang", (value) => {
  const next: UiLang = isUiLang(value) ? value : "fr";
  if (next === current) return;
  current = next;
  document.documentElement.lang = next;
  for (const listener of listeners) listener();
});

export function useUiLang(): UiLang {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
