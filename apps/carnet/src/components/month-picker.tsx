/**
 * Month and year picker for CV periods (YYYY-MM, or YYYY alone).
 */
import { cn } from "@carnet/core/cn";
import { capitalize } from "@carnet/core/text";
import { useRef, useState } from "react";
import { t } from "~/i18n";
import { monthName } from "~/lib/dates";
import { months, Picker, pad2, parseIsoParts } from "./date-field-shared";
import { Icon } from "./icons";
import { usePopover } from "./overlays";

function formatMonthDisplay(value: string | undefined) {
  if (!value) return "";
  if (value === "present") return t("dateField.present");
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (m) {
    const month = Number(m[2]);
    return month >= 1 && month <= 12
      ? `${capitalize(monthName(month, true))} ${m[1]}`
      : `${m[2]}/${m[1]}`;
  }
  return value;
}

export function MonthPicker({
  id,
  value,
  onChange,
  disabled,
  placeholder,
}: {
  id?: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const picker = usePopover();
  const open = picker.open;
  const wrapRef = useRef<HTMLDivElement>(null);

  const currentYear = new Date().getFullYear();
  const parsed = value && value !== "present" ? parseIsoParts(value) : null;
  const [viewYear, setViewYear] = useState(parsed?.year ?? currentYear);

  // Opens on the chosen year (the trigger toggles the picker itself).
  const syncYear = () => {
    if (!open) setViewYear(parsed?.year ?? currentYear);
  };
  const choose = (next: string | undefined) => {
    onChange(next);
    picker.onOpenChange(false);
  };

  const minYear = Math.min(1960, viewYear - 5);
  const maxYear = Math.max(currentYear + 6, viewYear + 2);
  const years: number[] = [];
  for (let y = maxYear; y >= minYear; y--) years.push(y);

  const present = value === "present";
  const display = formatMonthDisplay(value);
  const selectedYear = parsed?.year ?? null;
  const selectedMonth = parsed?.month ?? null;

  return (
    <div ref={wrapRef} className="relative">
      <div className="flex items-center">
        <button
          id={id}
          type="button"
          disabled={disabled}
          popoverTarget={picker.id}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={syncYear}
          className={cn(
            "flex h-8 w-full min-w-0 items-center justify-between gap-1.5 rounded-md border bg-surface px-2.5 text-left text-base shadow-sm transition-colors duration-150 focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none disabled:bg-sunken disabled:text-ink-3",
            open
              ? "border-accent ring-2 ring-accent/25"
              : "border-line hover:border-line-strong",
            value && !present && !disabled && "pr-13",
          )}
        >
          <span
            className={cn(
              "min-w-0 truncate tabular-nums",
              display ? "text-ink" : "text-ink-3",
              (disabled || present) && "text-ink-3",
            )}
          >
            {display || placeholder || t("dateField.pick")}
          </span>
          {(!value || present || disabled) && (
            <Icon name="calendar" size="sm" className="shrink-0 text-ink-3" />
          )}
        </button>

        {value && !present && !disabled && (
          <div className="absolute top-1 right-1 flex items-center gap-0.5">
            <button
              type="button"
              aria-label={t("dateField.clearDate")}
              title={t("common.clear")}
              onClick={() => choose(undefined)}
              className="flex size-6 items-center justify-center rounded-xs text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              <Icon name="x" size="xs" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              popoverTarget={picker.id}
              onClick={syncYear}
              className="flex size-6 items-center justify-center rounded-xs text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              <Icon name="calendar" size="sm" />
            </button>
          </div>
        )}
      </div>

      <Picker
        state={picker}
        anchor={wrapRef}
        label={t("dateField.pickAMonthOrYear")}
        className="w-64"
      >
        <div className="mb-2.5 flex items-center justify-between gap-1">
          <button
            type="button"
            aria-label={t("dateField.previousYear")}
            onClick={() => setViewYear((y) => y - 1)}
            className="flex size-7 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-hover hover:text-ink"
          >
            <Icon name="chevronLeft" size="sm" />
          </button>
          <select
            aria-label={t("dateField.year")}
            value={viewYear}
            onChange={(e) => setViewYear(Number(e.target.value))}
            className="h-7 cursor-pointer rounded-md border border-transparent bg-transparent px-2 text-sm font-semibold text-ink tabular-nums hover:bg-hover focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label={t("dateField.nextYear")}
            onClick={() => setViewYear((y) => y + 1)}
            className="flex size-7 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-hover hover:text-ink"
          >
            <Icon name="chevronRight" size="sm" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {months(true).map((label, idx) => {
            const isSelected =
              selectedYear === viewYear && selectedMonth === idx;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={isSelected}
                onClick={() => choose(`${viewYear}-${pad2(idx + 1)}`)}
                className={cn(
                  "h-8 rounded-md text-sm font-medium transition-colors",
                  isSelected
                    ? "bg-accent text-accent-ink"
                    : "text-ink hover:bg-hover",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2 text-xs">
          <button
            type="button"
            onClick={() => choose(String(viewYear))}
            className={cn(
              "rounded-xs px-2 py-1 font-medium transition-colors",
              selectedYear === viewYear && selectedMonth === null
                ? "bg-accent-soft text-accent"
                : "text-ink-2 hover:bg-hover hover:text-ink",
            )}
          >
            {t("dateField.yearOnly", { viewYear })}
          </button>
          {value && (
            <button
              type="button"
              onClick={() => choose(undefined)}
              className="rounded-xs px-2 py-1 text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              {t("common.clear")}
            </button>
          )}
        </div>
      </Picker>
    </div>
  );
}
