/**
 * Languages and translatable text. Carnet's documents and interface exist in
 * French and English; a profile may be written in one or both.
 */

export const langs = ["fr", "en"] as const;
export type Lang = (typeof langs)[number];

export const isLang = (value: unknown): value is Lang =>
  langs.includes(value as Lang);

/**
 * Text that is the same in every language (`"Java"`), or written per
 * language (`{ "fr": "Projets", "en": "Projects" }`). Either language may be
 * missing.
 */
export type Text = string | Partial<Record<Lang, string>>;

/**
 * The text in one language. When it is missing, the other language is used
 * (a French-only profile still prints an English CV, to be adapted there).
 */
export function tr(text: Text | undefined, lang: Lang): string {
  if (text === undefined) return "";
  if (typeof text === "string") return text;
  const own = text[lang];
  if (own !== undefined && own !== "") return own;
  return langs.map((l) => text[l]).find((t) => t) ?? "";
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
  lang === "fr" ? frenchSpacing(text) : text;

/** Whether the text has its own wording in this language. */
export function hasLang(text: Text | undefined, lang: Lang): boolean {
  if (text === undefined) return false;
  return typeof text === "string" ? text !== "" : Boolean(text[lang]);
}

/** Set one language of a text, keeping the others. */
export function withLang(
  text: Text | undefined,
  lang: Lang,
  value: string,
): Text {
  if (typeof text === "string" || text === undefined) {
    const other = lang === "fr" ? "en" : "fr";
    return text
      ? { [other]: text, [lang]: value }
      : ({ [lang]: value } as Text);
  }
  return { ...text, [lang]: value };
}
