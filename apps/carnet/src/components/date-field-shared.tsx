/**
 * Shared styling, popover shell and calendar math for DateField, MonthPicker
 * and TimeField.
 */
import { cn } from "@carnet/core/cn";
import { capitalize } from "@carnet/core/text";
import type { ReactNode, RefObject } from "react";
import { locale } from "~/i18n";
import { monthName } from "~/lib/dates";
import { Floating, type PopoverState } from "./overlays";

/**
 * The typed field. Inline, it reads as text among other values
 * (inline-field.tsx) until it is pointed at or focused; otherwise it is an
 * ordinary bordered field.
 */
export function fieldClass(inline: boolean | undefined, invalid: boolean) {
  return cn(
    "h-8 w-full min-w-0 rounded-md border pr-8 text-ink transition-colors duration-150 focus:outline-none focus:ring-2",
    inline
      ? "bg-transparent pl-2 hover:bg-hover focus:bg-surface pointer-coarse:border-line/70 pointer-coarse:bg-sunken/40"
      : "bg-surface pl-2.5 shadow-sm hover:border-line-strong",
    invalid
      ? "border-red focus:ring-red/25"
      : inline
        ? "border-transparent focus:border-accent focus:ring-accent/25"
        : "border-line focus:border-accent focus:ring-accent/25",
  );
}

/** The picker's button at the field's end; inline, it shows on hover or focus. */
export function triggerClass(inline: boolean | undefined, open: boolean) {
  return cn(
    "absolute top-1 right-1 flex size-6 items-center justify-center rounded-xs transition",
    open
      ? "bg-accent-soft text-accent"
      : "text-ink-3 hover:bg-hover hover:text-ink",
    inline &&
      !open &&
      "opacity-0 group-focus-within/field:opacity-100 group-hover/field:opacity-100 pointer-coarse:opacity-100",
  );
}

/** A picker under its field, aligned with the field's left edge. */
export function Picker({
  state,
  anchor,
  label,
  className,
  children,
}: {
  state: PopoverState;
  anchor: RefObject<HTMLElement | null>;
  label: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <Floating
      {...state}
      anchor={anchor}
      role="dialog"
      label={label}
      className={cn(
        "max-w-[calc(100vw-1rem)] rounded-lg border border-line bg-surface p-3 shadow-lg",
        className,
      )}
    >
      {() => children}
    </Floating>
  );
}

/** "Janvier"… for the calendar; short, "Janv."… for the month grid. */
export const months = (short = false) =>
  Array.from({ length: 12 }, (_, i) => capitalize(monthName(i + 1, short)));

/** Monday–Sunday short weekday headers from Intl, for the active locale. */
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const weekdayCache = new Map<string, { id: string; label: string }[]>();
export function weekdays(): { id: string; label: string }[] {
  const loc = locale();
  const cached = weekdayCache.get(loc);
  if (cached) return cached;
  const fmt = new Intl.DateTimeFormat(loc, {
    weekday: "short",
    timeZone: "UTC",
  });
  // 2024-01-01 is a Monday.
  const list = DAY_KEYS.map((id, i) => ({
    id,
    label: capitalize(
      fmt
        .format(Date.UTC(2024, 0, 1 + i))
        .replace(/\.$/, "")
        .slice(0, 2),
    ),
  }));
  weekdayCache.set(loc, list);
  return list;
}

export const pad2 = (n: number) => String(n).padStart(2, "0");

export function parseIsoParts(value: string) {
  const m = /^~?(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(value.trim());
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: m[2] ? Number(m[2]) - 1 : null,
    day: m[3] ? Number(m[3]) : null,
  };
}

export function buildCalendarDays(year: number, month: number) {
  const first = new Date(year, month, 1);
  // Monday-first offset (0 = Mon .. 6 = Sun)
  const startOffset = (first.getDay() + 6) % 7;
  const startDate = new Date(year, month, 1 - startOffset);
  const days: { iso: string; day: number; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + i,
    );
    days.push({
      iso: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
      day: d.getDate(),
      inMonth: d.getMonth() === month && d.getFullYear() === year,
    });
  }
  return days;
}
