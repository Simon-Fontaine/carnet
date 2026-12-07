/**
 * Date field accepting typed text ("12/11", "hier") with a calendar picker.
 */
import { cn } from "@carnet/core/cn";
import { useEffect, useRef, useState } from "react";
import { t } from "~/i18n";
import { describe, parseDate, short, today } from "~/lib/dates";
import {
  buildCalendarDays,
  fieldClass,
  months,
  Picker,
  parseIsoParts,
  triggerClass,
  weekdays,
} from "./date-field-shared";
import { Icon } from "./icons";
import { usePopover } from "./overlays";

export function DateField({
  value,
  onChange,
  prefer = "near",
  placeholder,
  className,
  autoFocus,
  id,
  name,
  required,
  inline,
}: {
  value: string;
  onChange: (value: string) => void;
  prefer?: "past" | "future" | "near";
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  id?: string;
  name?: string;
  required?: boolean;
  /** Among inline values (inline-field.tsx): text until focused. */
  inline?: boolean;
}) {
  const [text, setText] = useState(short(value));
  const [focused, setFocused] = useState(false);
  const picker = usePopover();
  const open = picker.open;
  const wrapRef = useRef<HTMLDivElement>(null);

  const nowIso = today();
  const initialParts = parseIsoParts(value) ?? parseIsoParts(nowIso);
  const [viewYear, setViewYear] = useState(
    initialParts?.year ?? new Date().getFullYear(),
  );
  const [viewMonth, setViewMonth] = useState(
    initialParts?.month ?? new Date().getMonth(),
  );

  useEffect(() => {
    if (!focused) setText(short(value));
  }, [value, focused]);

  const syncView = (iso: string) => {
    const p = parseIsoParts(iso) ?? parseIsoParts(nowIso);
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month ?? new Date().getMonth());
    }
  };

  const parsed = parseDate(text, { prefer });
  const commit = () => {
    if (parsed.ok && parsed.value !== value) onChange(parsed.value);
    if (parsed.ok) setText(short(parsed.value));
  };
  const showHint =
    focused && !open && text.trim() !== "" && text !== short(value);
  const invalid = !parsed.ok && !focused && text.trim() !== "";
  // Inline, an empty date reads like the other empty values until focused.
  const effectivePlaceholder =
    placeholder ??
    (inline && !focused ? t("common.add") : t("dateField.ddMmYyyy"));

  const pickDay = (iso: string) => {
    onChange(iso);
    setText(short(iso));
    picker.onOpenChange(false);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const currentYear = new Date().getFullYear();
  const minYear = Math.min(currentYear - 15, viewYear - 5);
  const maxYear = Math.max(currentYear + 5, viewYear + 2);
  const years: number[] = [];
  for (let y = maxYear; y >= minYear; y--) years.push(y);

  const selectedIso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
  const days = open ? buildCalendarDays(viewYear, viewMonth) : [];

  return (
    <div
      className={cn(
        "group/field",
        inline && "pointer-fine:-mx-2.25",
        className,
      )}
    >
      <div ref={wrapRef} className="relative">
        <input
          id={id}
          name={name}
          required={required}
          autoFocus={autoFocus}
          value={text}
          placeholder={effectivePlaceholder}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={invalid || undefined}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              commit();
              (e.target as HTMLInputElement).blur();
            } else if (e.key === "ArrowDown" && !open) {
              e.preventDefault();
              syncView(value || nowIso);
              picker.onOpenChange(true);
            }
          }}
          className={cn(fieldClass(inline, invalid), "tabular-nums")}
        />
        <button
          type="button"
          popoverTarget={picker.id}
          aria-label={t("dateField.pickFromTheCalendar")}
          aria-haspopup="dialog"
          aria-expanded={open}
          title={t("dateField.calendar")}
          onClick={() => {
            if (!open) syncView(value || nowIso);
          }}
          className={triggerClass(inline, open)}
        >
          <Icon name="calendar" size="sm" />
        </button>

        {showHint && (
          <div
            className={cn(
              "absolute top-full left-0 z-20 mt-1 max-w-full rounded-md px-2 py-0.5 text-sm shadow-sm",
              parsed.ok ? "bg-ink text-bg" : "bg-red text-accent-ink",
            )}
          >
            {parsed.ok
              ? parsed.value
                ? describe(parsed.value)
                : t("dateField.noDate")
              : t("dateField.try1211YesterdayOr", { error: parsed.error })}
          </div>
        )}
      </div>

      <Picker
        state={picker}
        anchor={wrapRef}
        label={t("dateField.calendar")}
        className="w-68"
      >
        <div className="mb-2.5 flex items-center justify-between gap-1">
          <button
            type="button"
            aria-label={t("dateField.previousMonth")}
            onClick={() => shiftMonth(-1)}
            className="flex size-7 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-hover hover:text-ink"
          >
            <Icon name="chevronLeft" size="sm" />
          </button>
          <div className="flex items-center gap-1.5">
            <select
              aria-label={t("dateField.month")}
              value={viewMonth}
              onChange={(e) => setViewMonth(Number(e.target.value))}
              className="h-7 cursor-pointer rounded-md border border-transparent bg-transparent px-1.5 text-sm font-semibold text-ink hover:bg-hover focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
            >
              {months().map((m, i) => (
                <option key={m} value={i}>
                  {m}
                </option>
              ))}
            </select>
            <select
              aria-label={t("dateField.year")}
              value={viewYear}
              onChange={(e) => setViewYear(Number(e.target.value))}
              className="h-7 cursor-pointer rounded-md border border-transparent bg-transparent px-1 text-sm font-semibold text-ink tabular-nums hover:bg-hover focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            aria-label={t("dateField.nextMonth")}
            onClick={() => shiftMonth(1)}
            className="flex size-7 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-hover hover:text-ink"
          >
            <Icon name="chevronRight" size="sm" />
          </button>
        </div>

        <div className="mb-1 grid grid-cols-7 text-center text-xs font-medium text-ink-3">
          {weekdays().map((w) => (
            <span key={w.id} className="py-1">
              {w.label}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-0.5">
          {days.map((d) => {
            const isSelected = d.iso === selectedIso;
            const isToday = d.iso === nowIso;
            return (
              <button
                key={d.iso}
                type="button"
                onClick={() => pickDay(d.iso)}
                aria-pressed={isSelected}
                className={cn(
                  "flex h-8 w-full items-center justify-center rounded-md text-sm tabular-nums transition-colors",
                  isSelected
                    ? "bg-accent font-semibold text-accent-ink"
                    : isToday
                      ? "bg-accent-soft font-semibold text-accent hover:bg-accent-soft/80"
                      : d.inMonth
                        ? "text-ink hover:bg-hover"
                        : "text-ink-3/60 hover:bg-hover hover:text-ink-2",
                )}
              >
                {d.day}
              </button>
            );
          })}
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2 text-xs">
          <button
            type="button"
            onClick={() => pickDay(nowIso)}
            className="rounded-xs px-2 py-1 font-medium text-accent transition-colors hover:bg-accent-soft"
          >
            {t("common.today")}
          </button>
          {!required && value && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setText("");
                picker.onOpenChange(false);
              }}
              className="rounded-xs px-2 py-1 text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              {t("common.clear")}
            </button>
          )}
        </div>
      </Picker>

      {invalid && !parsed.ok && (
        <p role="alert" className="mt-1 text-xs text-red">
          {t("dateField.try1211YesterdayOr", { error: parsed.error })}
        </p>
      )}
    </div>
  );
}
