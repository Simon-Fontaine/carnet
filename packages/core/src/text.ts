/**
 * Languages and translatable text.
 *
 * Interface languages (`UiLang`) are those with a UI translation bundle.
 * Content languages (`Lang`) can be any valid BCP-47 language tag (e.g. "fr",
 * "en", "nl", "de", "es"), with built-in document templates for `docLangs`.
 */

export const uiLangs = ["fr", "en"] as const;
export type UiLang = (typeof uiLangs)[number];

export const docLangs = ["fr", "en", "nl", "de"] as const;
export type BuiltinLang = (typeof docLangs)[number];

/** Validated BCP-47 primary language tag (e.g. "fr", "en", "nl", "de", "pt-BR"). */
export const LANG_CODE_RE = /^[a-z]{2,3}(-[A-Z]{2})?$/;
export type Lang = string;

export const isUiLang = (value: unknown): value is UiLang =>
  typeof value === "string" && (uiLangs as readonly string[]).includes(value);

export const isLang = (value: unknown): value is Lang =>
  typeof value === "string" && LANG_CODE_RE.test(value);

export const primaryLang = (lang: Lang): string =>
  lang.toLowerCase().split("-")[0];

/**
 * Text that is the same in every language (`"Java"`), or written per
 * language (`{ "fr": "Projets", "en": "Projects", "nl": "Projecten" }`).
 */
export type Text = string | Partial<Record<Lang, string>>;

/**
 * The text in one language. When it is missing, falls back in `preferred`
 * order, then built-in languages, then any non-empty wording present.
 */
export function tr(
  text: Text | undefined,
  lang: Lang,
  preferred?: readonly Lang[],
): string {
  if (text === undefined) return "";
  if (typeof text === "string") return text;
  const own = text[lang];
  if (own !== undefined && own !== "") return own;
  if (preferred) {
    for (const l of preferred) {
      const candidate = text[l];
      if (candidate) return candidate;
    }
  }
  for (const l of docLangs) {
    const candidate = text[l];
    if (candidate) return candidate;
  }
  for (const value of Object.values(text)) if (value) return value;
  return "";
}

/** "novembre 2026" → "Novembre 2026" */
export function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Juillet 2025" → "juillet 2025", when it follows other text. */
export function lowerFirst(text: string) {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

export const NBSP = "\u00a0";

/**
 * French spacing: the space before : ; ! ? » and after « becomes a no-break
 * space, so a line never starts with the mark. Only spaces already there
 * change; none is added, so a time or a URL keeps its colon.
 */
export function frenchSpacing(text: string): string {
  return text.replace(/ +(?=[:;!?»])/g, NBSP).replace(/« +/g, `«${NBSP}`);
}

/** Text as it is shown in its language: French spacing in French. */
export const typeset = (text: string, lang: Lang): string =>
  primaryLang(lang) === "fr" ? frenchSpacing(text) : text;

/** Whether the text has its own wording in this language. */
export function hasLang(text: Text | undefined, lang: Lang): boolean {
  if (text === undefined) return false;
  return typeof text === "string" ? text !== "" : Boolean(text[lang]);
}

/**
 * Set one language of a text, keeping every other language intact.
 * When splitting a shared plain string into a language map, `siblings` are
 * seeded with the previous shared wording so nothing is lost.
 */
export function withLang(
  text: Text | undefined,
  lang: Lang,
  value: string,
  siblings: readonly Lang[] = [],
): Text {
  if (typeof text === "string" || text === undefined) {
    if (!text) return { [lang]: value };
    if (text === value) return text;
    const next: Record<string, string> = {};
    for (const sibling of siblings) if (sibling !== lang) next[sibling] = text;
    next[lang] = value;
    return next;
  }
  return { ...text, [lang]: value };
}

const displayNamesCache = new Map<string, Intl.DisplayNames | null>();

function displayNamesFor(locale: string): Intl.DisplayNames | null {
  if (displayNamesCache.has(locale)) return displayNamesCache.get(locale) ?? null;
  let instance: Intl.DisplayNames | null = null;
  try {
    instance = new Intl.DisplayNames([locale], { type: "language" });
  } catch {
    instance = null;
  }
  displayNamesCache.set(locale, instance);
  return instance;
}

/** Name of a language code in `displayIn` (e.g. langName("nl", "fr") → "néerlandais"). */
export function langName(code: Lang, displayIn: Lang = "en"): string {
  try {
    return displayNamesFor(displayIn)?.of(code) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

/** Capitalized native name of a language (e.g. "Français", "Nederlands", "Deutsch"). */
export function nativeLangName(code: Lang): string {
  return capitalize(langName(code, code));
}
