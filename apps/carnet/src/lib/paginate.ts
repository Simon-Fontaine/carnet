/**
 * Multi-page CVs and letters. A paged document (packages/core/src/paper.tsx)
 * is one flow of text; this places its page breaks, the same on screen and on
 * paper.
 *
 * A page only starts with a block marked `data-unit` (a section, an entry, a
 * skill line, a paragraph…), so no block is ever cut in two. A block that
 * would cross the bottom margin starts the next page, and a "keep" block (a
 * section's heading, the greeting) goes with the first block after it. A
 * block taller than a whole page cannot fit anywhere: it stays where it is,
 * runs over, and the editor asks to shorten it.
 *
 * On screen, a break is a top margin that moves the block to the top of the
 * next sheet, the sheets being drawn `gap` px apart behind the flow. Printed,
 * it is a page break followed by the sheet's top margin (styles.css).
 */
import { type RefObject, useLayoutEffect, useRef, useState } from "react";

export const MM = 96 / 25.4;
export const A4_W = 210 * MM;
export const A4_H = 297 * MM;

export interface Pagination {
  /** Sheets the document takes: one at least. */
  pages: number;
  /** px left above the bottom margin of the last page (for the assistant). */
  left: number;
  /** A block taller than a page runs past a bottom margin. */
  over: boolean;
}

export const onePage: Pagination = { pages: 1, left: 0, over: false };

/**
 * Place the page breaks of a `.paper` element. `gap`: px between two sheets;
 * `max`: lay out only this many pages (a thumbnail shows the first one).
 */
export function paginate(
  paper: HTMLElement,
  gap: number,
  max = Number.POSITIVE_INFINITY,
): Pagination {
  for (const el of paper.querySelectorAll<HTMLElement>("[data-break]")) {
    delete el.dataset.break;
    el.style.removeProperty("--break");
    el.style.removeProperty("--page-top");
  }
  const body = paper.querySelector<HTMLElement>(".paper-body");
  if (!body) return onePage;
  const style = getComputedStyle(paper);
  const padTop = Number.parseFloat(style.paddingTop) || 0;
  const padBottom = Number.parseFloat(style.paddingBottom) || 0;
  const stride = A4_H + gap;
  const room = A4_H - padTop - padBottom;
  // Positions in the page's own px: the editor shows it scaled (the computed
  // width, unlike offsetWidth, is not rounded to a whole pixel).
  const origin = paper.getBoundingClientRect();
  const ratio = origin.width / Number.parseFloat(style.width) || 1;
  const top = (el: Element) =>
    (el.getBoundingClientRect().top - origin.top) / ratio;
  const bottom = (el: Element) =>
    (el.getBoundingClientRect().bottom - origin.top) / ratio;
  const limit = (page: number) => page * stride + A4_H - padBottom + 0.5;

  const units = [...body.querySelectorAll<HTMLElement>("[data-unit]")];
  let page = 0;
  let over = false;
  for (let i = 0; i < units.length && page < max; i++) {
    const unit = units[i];
    const start = top(unit);
    let last = i;
    while (units[last].dataset.unit === "keep" && last + 1 < units.length)
      last++;
    let end = bottom(units[last]);
    // Kept with a block taller than a page: only the heading itself must fit
    // (a section's heading is its first child).
    if (last > i && end - start > room + 0.5)
      end = bottom(
        unit.querySelector("[data-unit]")
          ? (unit.firstElementChild ?? unit)
          : unit,
      );
    if (end <= limit(page)) continue;
    // Taller than a page, or at the top of one already: moving it would not
    // make it fit, so it stays where it is and runs over.
    if (end - start > room + 0.5 || start <= page * stride + padTop + 0.5) {
      over = true;
      continue;
    }
    do page++;
    while (page * stride + padTop < start - 0.5);
    const target = page * stride + padTop;
    // The space above it now, whichever margins make it, plus the move.
    const before = unit.previousElementSibling;
    const space = before ? start - bottom(before) : 0;
    unit.dataset.break = "";
    unit.style.setProperty("--page-top", `${padTop}px`);
    unit.style.setProperty("--break", `${space + target - start}px`);
    const off = target - top(unit);
    if (Math.abs(off) > 0.25)
      unit.style.setProperty("--break", `${space + target - start + off}px`);
  }

  const end = bottom(body);
  const last = Math.max(page, Math.floor((end - 0.5) / stride));
  const left = last * stride + A4_H - padBottom - end;
  return { pages: last + 1, left, over: over || left < -0.5 };
}

/** Two results that read the same (to the half pixel). */
export const same = (a: Pagination, b: Pagination) =>
  a.pages === b.pages && a.over === b.over && Math.abs(a.left - b.left) < 0.5;

/**
 * Paginate the `.paper` inside `root` after each change (`version`) and once
 * the fonts are there; `onPaginate` hears every result.
 */
export function usePagination(
  root: RefObject<HTMLElement | null>,
  version: string,
  gap: number,
  {
    max,
    onPaginate,
  }: { max?: number; onPaginate?: (pagination: Pagination) => void } = {},
): Pagination {
  const [pagination, setPagination] = useState(onePage);
  const listener = useRef(onPaginate);
  listener.current = onPaginate;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` tells when to paginate
  useLayoutEffect(() => {
    let alive = true;
    const run = () => {
      const paper = root.current?.querySelector<HTMLElement>(".paper");
      if (!alive || !paper) return;
      const next = paginate(paper, gap, max);
      setPagination((current) => (same(current, next) ? current : next));
      listener.current?.(next);
    };
    run();
    void document.fonts.ready.then(run);
    return () => {
      alive = false;
    };
  }, [version, gap, max, root]);

  return pagination;
}
