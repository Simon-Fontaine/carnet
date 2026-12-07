import type { Period } from "@carnet/core/profile";
import { capitalize, type Lang } from "@carnet/core/text";
import type { ReactNode } from "react";
import styles from "./timeline.module.css";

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
 * scrolls past it (CSS scroll-driven animations in timeline.module.css).
 * Small screens: the line on the left, the date above each entry. From 48rem,
 * the date sits in its own column and stays pinned while its entry is read.
 */
export function Timeline({ children }: { children: ReactNode }) {
  return (
    <div className={styles.timeline}>
      <span className={styles.fill} aria-hidden="true" />
      <ol className={styles.list}>{children}</ol>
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
    <li className={styles.item}>
      <span className={styles.dot} aria-hidden="true" />
      {/* The year(s) in the display typeface, the months (if any) smaller. */}
      <p className={styles.period}>
        {period && years(period, present)}
        {detail && <span className={styles.detail}>{detail}</span>}
      </p>
      <article className={styles.body}>{children}</article>
    </li>
  );
}
