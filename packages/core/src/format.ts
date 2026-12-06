/** Dates, places and addresses as printed on documents and on the portfolio. */
import type { Period, Place } from "./schema.ts";
import { capitalize, type Lang, primaryLang, tr } from "./text.ts";

type DateStyle = "numeric" | "long";

function parseDate(value: string) {
  const [year, month] = value.split("-").map(Number);
  return { year, month };
}

function formatDate(value: string, lang: Lang, style: DateStyle) {
  const { year, month } = parseDate(value);
  if (!month) return String(year);
  if (style === "numeric") return `${String(month).padStart(2, "0")}/${year}`;
  return new Intl.DateTimeFormat(lang, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

/**
 * A period for display.
 * - `numeric` (CV):   "02/2026 – 05/2026", "2020 – 2025", "07/2025"
 * - `long` (website): "Février 2026 – mai 2026", "July 2025"
 */
export function formatPeriod(
  period: Period,
  lang: Lang,
  presentLabel: string,
  style: DateStyle = "numeric",
) {
  const start = formatDate(period.start, lang, style);
  if (!period.end || period.end === period.start) return capitalize(start);
  const end =
    period.end === "present"
      ? presentLabel
      : formatDate(period.end, lang, style);
  return capitalize(`${start} – ${end}`);
}

/** "Namur, Belgique"; just the city or the country when the other is missing. */
export function formatPlace(place: Place | undefined, lang: Lang) {
  if (!place) return "";
  return [tr(place.city, lang), tr(place.country, lang)]
    .filter(Boolean)
    .join(", ");
}

/** "https://www.example.com/" → "example.com" */
export function displayUrl(url: string) {
  return url
    .replace(/^(https?:|mailto:|tel:)\/{0,2}/, "")
    .replace(/^www\./, "")
    .replace(/\/$/, "");
}

/**
 * The date of a letter, formatted naturally for its language:
 * "1er décembre 2026", "December 1, 2026", "1 december 2026", "1. Dezember 2026".
 */
export function letterDate(value: string, lang: Lang): string {
  const m = /^~?(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(value);
  if (!m) return "";
  const year = Number(m[1]);
  const month = m[2] ? Number(m[2]) : 0;
  const day = m[3] ? Number(m[3]) : 0;
  if (!month) return String(year);
  const base = primaryLang(lang);
  const date = Date.UTC(year, month - 1, day || 1);
  if (base === "fr" || base === "en" || base === "nl" || base === "de") {
    const name = new Intl.DateTimeFormat(lang, {
      month: "long",
      timeZone: "UTC",
    }).format(Date.UTC(year, month - 1, 1));
    if (!day) return `${name} ${year}`;
    if (base === "en") return `${name} ${day}, ${year}`;
    if (base === "fr") return `${day === 1 ? "1er" : day} ${name} ${year}`;
    if (base === "de") return `${day}. ${name} ${year}`;
    return `${day} ${name} ${year}`;
  }
  try {
    return new Intl.DateTimeFormat(lang, {
      ...(day ? { day: "numeric" } : {}),
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  } catch {
    return `${year}-${String(month).padStart(2, "0")}${day ? `-${String(day).padStart(2, "0")}` : ""}`;
  }
}

/** Only addresses a document may link to: web pages, e-mail, phone. */
export function isSafeLink(url: string) {
  return /^(https?:\/\/|mailto:|tel:)[^\s]+$/i.test(url);
}
