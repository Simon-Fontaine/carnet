import type { Period } from "@carnet/core/profile";
import { capitalize, type Lang } from "@carnet/core/text";
import type { ReactNode } from "react";

/** Years only: "2026", "2020 – 2025", "2024 – Present". */
function years(period: Period, present: string) {
  const start = period.start.slice(0, 4);
  if (!period.end) return start;
  if (period.end === "present") return `${start} – ${present}`;
  const end = period.end.slice(0, 4);
  return end === start ? start : `${start} – ${end}`;
}

/**
 * The months of a period within one year, under the year: "Février – mai",
 * "July". A longer period has none: its years say enough.
 */
function months(period: Period, lang: Lang) {
  const [year, start] = period.start.split("-").map(Number);
  if (!start || period.end === "present") return undefined;
  const month = (value: number) =>
    new Intl.DateTimeFormat(lang, { month: "long", timeZone: "UTC" }).format(
      new Date(Date.UTC(year, value - 1, 1)),
    );
  if (!period.end || period.end === period.start)
    return capitalize(month(start));
  const [endYear, end] = period.end.split("-").map(Number);
  if (endYear !== year || !end) return undefined;
  return capitalize(`${month(start)} – ${month(end)}`);
}

/**
 * Vertical timeline. The line fills and each marker lights up as the visitor
 * scrolls past it (CSS scroll-driven animations, see globals.css, which uses
 * the `timeline*` classes). Small screens: the line on the left, the date
 * above each entry. From md, the date sits in its own column and stays pinned
 * while its entry is being read; `--axis` is where the line runs.
 */
export function Timeline({ children }: { children: ReactNode }) {
  return (
    <div className="timeline relative [--axis:0.375rem] before:absolute before:top-2 before:bottom-0 before:left-(--axis) before:w-0.5 before:rounded-full before:bg-border md:[--axis:10rem]">
      <span
        className="timeline-fill absolute top-2 bottom-0 left-(--axis) hidden w-0.5 origin-top rounded-full bg-accent"
        aria-hidden="true"
      />
      <ol className="grid gap-12">{children}</ol>
    </div>
  );
}

/**
 * The years are always shown ("2026", "2020 – 2025"), so every entry reads
 * the same way down the line; the months add detail to a short period
 * ("Février – mai"). `present` ends an ongoing one.
 */
export function TimelineItem({
  period,
  lang,
  present,
  children,
}: {
  period?: Period;
  lang: Lang;
  present: string;
  children: ReactNode;
}) {
  const detail = period && months(period, lang);
  return (
    <li className="relative pl-8 md:grid md:grid-cols-[8.5rem_minmax(0,1fr)] md:gap-x-14 md:pl-0">
      <span
        className="timeline-dot absolute top-1.25 left-[calc(var(--axis)-0.375rem)] size-3.5 rounded-full bg-accent ring-4 ring-background"
        aria-hidden="true"
      />
      {/* The year(s) in the display typeface, the months (if any) smaller. */}
      <p className="mb-1.5 flex flex-wrap items-baseline gap-x-2.5 font-display text-lg/6 font-bold tracking-snug md:sticky md:top-[calc(var(--spacing-topbar)+1.5rem)] md:mb-0 md:flex-col md:items-end md:self-start md:pt-0.5 xl:top-8">
        {period && years(period, present)}
        {detail && (
          <span className="font-sans text-meta font-normal tracking-normal text-muted-foreground">
            {detail}
          </span>
        )}
      </p>
      <article className="max-w-2xl">{children}</article>
    </li>
  );
}
