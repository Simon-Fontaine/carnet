/**
 * Multi-page CVs and letters: the demo made long, and where each block of a
 * document sits on its A4 sheets, read from the page.
 */
import type { Page } from "@playwright/test";
import type { Paragraph, Store } from "../src/lib/types";

/** The data with every list of entries in the profile repeated `times` more. */
export function lengthen(store: Store, times = 2): Store {
  const s = structuredClone(store);
  for (const section of s.profile.sections) {
    if (section.kind !== "entries") continue;
    const copies: typeof section.entries = [];
    for (let n = 1; n <= times; n++)
      for (const entry of section.entries)
        copies.push({
          ...structuredClone(entry),
          id: `${entry.id}-c${n}`.slice(0, 64),
          highlights: entry.highlights?.map((h) => ({
            ...h,
            id: `${h.id}-c${n}`.slice(0, 64),
          })),
        });
    section.entries.push(...copies);
  }
  return s;
}

/** `count` paragraphs of real-looking prose, for a long letter. */
export function longParagraphs(count: number): Paragraph[] {
  const sentence =
    "Pendant trois ans, j'ai conçu et maintenu des interfaces utilisées chaque jour par des équipes de terrain, en travaillant au plus près des personnes qui s'en servent.";
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}long`,
    text: `${i + 1}. ${sentence} ${sentence} ${sentence}`,
  }));
}

/** A block that stays whole on a page (an entry, a paragraph, a heading). */
export interface Unit {
  block: string;
  /** A heading: it stays with the block after it. */
  keep: boolean;
  /** Index of the sheet it sits on. */
  page: number;
  top: number;
  bottom: number;
  /** It runs into the bottom margin of its sheet. */
  crosses: boolean;
  /** It starts in the top margin of its sheet. */
  aboveTop: boolean;
  /** It was pushed to the top of a new sheet. */
  break: boolean;
}

export interface Geometry {
  padTop: number;
  padBottom: number;
  /** Distance from one sheet to the next. */
  stride: number;
  /** Top of each sheet. */
  sheets: number[];
  units: Unit[];
  /** The "Page k / N" labels under the sheets. */
  labels: string[];
}

/** Where the sheets and blocks are, in CSS px of the document (zoom undone). */
export const geometry = (page: Page): Promise<Geometry> =>
  page.evaluate(() => {
    const paper = document.querySelector<HTMLElement>(".paper");
    const flow = paper?.parentElement;
    if (!paper || !flow) throw new Error("No document on the page.");
    const box = paper.getBoundingClientRect();
    const style = getComputedStyle(paper);
    const ratio = box.width / Number.parseFloat(style.width);
    const y = (v: number) => (v - box.top) / ratio;
    const padTop = Number.parseFloat(style.paddingTop);
    const padBottom = Number.parseFloat(style.paddingBottom);
    const sheets = [...flow.children]
      .filter(
        (el) =>
          el.getAttribute("aria-hidden") === "true" &&
          !el.classList.contains("paper"),
      )
      .map((el) => y(el.getBoundingClientRect().top));
    const stride = sheets.length > 1 ? sheets[1] - sheets[0] : 0;
    const a4 = (297 / 25.4) * 96;
    const units = [...paper.querySelectorAll<HTMLElement>("[data-unit]")].map(
      (el) => {
        const top = y(el.getBoundingClientRect().top);
        // A section spans its entries, which are units of their own: only its
        // heading (its first child) has to fit where it starts.
        const own =
          (el.querySelector("[data-unit]") && el.firstElementChild) || el;
        const bottom = y(own.getBoundingClientRect().bottom);
        const k = stride ? Math.max(0, Math.floor((top + 1) / stride)) : 0;
        return {
          block:
            el.dataset.block ||
            el.querySelector<HTMLElement>("[data-block]")?.dataset.block ||
            el.tagName,
          keep: el.dataset.unit === "keep",
          page: k,
          top,
          bottom,
          crosses: bottom > k * stride + a4 - padBottom + 0.75,
          aboveTop: top < k * stride + padTop - 0.75,
          break: el.hasAttribute("data-break"),
        };
      },
    );
    const labels = [...document.querySelectorAll("div")]
      .map((el) => (el.children.length ? "" : (el.textContent ?? "").trim()))
      .filter((text) => /^Page \d+ \/ \d+$/.test(text));
    return { padTop, padBottom, stride, sheets, units, labels };
  });

/** Blocks cut by the end of a page, or out of place on it; lone headings. */
export function layoutProblems(g: Geometry): string[] {
  const out: string[] = [];
  g.units.forEach((u, i) => {
    const where = `${u.block} (page ${u.page + 1})`;
    if (u.crosses) out.push(`${where} runs into the bottom margin`);
    if (u.aboveTop) out.push(`${where} starts in the top margin`);
    const top = u.page * g.stride + g.padTop;
    if (u.break && g.stride && Math.abs(u.top - top) > 1)
      out.push(`${where} starts at ${u.top.toFixed(1)}, not ${top.toFixed(1)}`);
    const next = g.units[i + 1];
    if (u.keep && next && next.page !== u.page)
      out.push(`${where} is a heading left alone at the end of the page`);
  });
  return out;
}

/** Which page each block is on, to compare two layouts. */
export const pagesOf = (g: Geometry) => g.units.map((u) => u.page).join();
