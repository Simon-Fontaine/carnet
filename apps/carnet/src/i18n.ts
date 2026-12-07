/**
 * Interface localization backed by typed, lazy-loaded JSON bundles
 * (`src/locales/*.json`) and native `Intl.PluralRules`.
 *
 * Changing the UI language re-renders from the root without unmounting open
 * dialogs or forms. French strings are written with ordinary spaces in
 * `fr.json` and automatically receive French spacing (no-break spaces before
 * `: ; ! ? »` and after `«`). A document has its own content language,
 * independent of the interface's.
 */
import {
  frenchSpacing,
  isUiLang,
  type Lang,
  type UiLang,
} from "@carnet/core/text";
import { useSyncExternalStore } from "react";
import { onPrefChange, writePref } from "./lib/prefs";
import {
  localeLoaders,
  type Messages,
  type PluralKey,
  type PluralMessage,
  type StringKey,
} from "./locales";

export type { Lang, PluralKey, StringKey, UiLang };
export type Params = Record<string, string | number>;

const bcp47: Record<UiLang, string> = {
  fr: "fr-BE",
  en: "en-GB",
};

const cache: Partial<Record<UiLang, Messages>> = {};
const inflight: Partial<Record<UiLang, Promise<Messages>>> = {};
const pluralRules = new Map<string, Intl.PluralRules>();

let current: UiLang =
  typeof document !== "undefined" && isUiLang(document.documentElement.lang)
    ? document.documentElement.lang
    : "fr";
let switchSeq = 0;
const listeners = new Set<() => void>();

export const uiLang = (): UiLang => current;

/** Whether a UI locale bundle is already loaded in memory. */
export const isLocaleLoaded = (lang: UiLang): boolean => Boolean(cache[lang]);

/** The BCP-47 locale for Intl formatting and sorting. */
export const locale = (lang: UiLang = current): string => bcp47[lang];

function pluralRuleFor(lang: UiLang): Intl.PluralRules {
  const tag = locale(lang);
  let rules = pluralRules.get(tag);
  if (!rules) {
    rules = new Intl.PluralRules(tag);
    pluralRules.set(tag, rules);
  }
  return rules;
}

function formatMessage(
  template: string,
  params: Params | undefined,
  lang: UiLang,
): string {
  const filled = params
    ? template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
        const value = params[name];
        return value === undefined ? match : String(value);
      })
    : template;
  return lang === "fr" ? frenchSpacing(filled) : filled;
}

function catalogFor(lang: UiLang): Messages | undefined {
  return cache[lang] ?? cache[current] ?? cache.en ?? cache.fr;
}

/** Ensure a UI locale bundle is loaded in memory. */
export async function loadLocale(lang: UiLang): Promise<void> {
  if (cache[lang]) return;
  let pending = inflight[lang];
  if (!pending) {
    pending = localeLoaders[lang]()
      .then((messages) => {
        cache[lang] = messages;
        return messages;
      })
      .finally(() => {
        delete inflight[lang];
      });
    inflight[lang] = pending;
  }
  await pending;
}

/** Translate a key in the active interface language. */
export function t(key: StringKey, params?: Params): string {
  return tIn(current, key, params);
}

/** Translate a key in a specific UI language (used by reports and AI context). */
export function tIn(lang: UiLang, key: StringKey, params?: Params): string {
  const template = catalogFor(lang)?.[key];
  if (typeof template !== "string") return key;
  return formatMessage(template, params, lang);
}

/** Translate a count-sensitive key using `Intl.PluralRules`. */
export function tPlural(
  key: PluralKey,
  count: number,
  params?: Params,
): string {
  return tPluralIn(current, key, count, params);
}

/** Translate a count-sensitive key in a specific UI language. */
export function tPluralIn(
  lang: UiLang,
  key: PluralKey,
  count: number,
  params?: Params,
): string {
  const entry = catalogFor(lang)?.[key] as PluralMessage | undefined;
  if (!entry) return key;
  const template =
    count === 0 && entry.zero !== undefined
      ? entry.zero
      : (entry[pluralRuleFor(lang).select(count)] ?? entry.other);
  return formatMessage(template, { count, ...params }, lang);
}

function applyLang(next: UiLang) {
  current = next;
  if (typeof document !== "undefined") document.documentElement.lang = next;
  for (const listener of listeners) listener();
}

export async function setUiLang(next: UiLang): Promise<void> {
  const seq = ++switchSeq;
  writePref("carnet-lang", next);
  if (cache[next]) {
    if (next !== current) applyLang(next);
    return;
  }
  await loadLocale(next);
  if (seq !== switchSeq) return;
  applyLang(next);
}

onPrefChange("carnet-lang", (value) => {
  const next: UiLang = isUiLang(value) ? value : "fr";
  if (next === current) return;
  const seq = ++switchSeq;
  if (cache[next]) {
    applyLang(next);
    return;
  }
  void loadLocale(next).then(() => {
    if (seq === switchSeq) applyLang(next);
  });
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
