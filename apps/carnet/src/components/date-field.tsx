/**
 * Date, month and time fields. Each takes typed text ("12/11", "hier",
 * "14h30") and has a picker under it, a floating panel (overlays.tsx):
 * - DateField: a calendar;
 * - MonthPicker: months and years for CV periods (YYYY-MM, or YYYY alone);
 * - TimeField: half-hour slots.
 */
import { cn } from "@carnet/core/cn";
import { capitalize } from "@carnet/core/text";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { locale, t, type UiLang, uiLang } from "~/i18n";
import {
  describe,
  monthName,
  parseDate,
  parseTime,
  short,
  today,
} from "~/lib/dates";
import { Icon } from "./icons";
import { Floating, type PopoverState, usePopover } from "./overlays";

/**
 * The typed field. Inline, it reads as text among other values
 * (inline-field.tsx) until it is pointed at or focused; otherwise it is an
 * ordinary bordered field.
 */
function fieldClass(inline: boolean | undefined, invalid: boolean) {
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
function triggerClass(inline: boolean | undefined, open: boolean) {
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
function Picker({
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
const months = (short = false) =>
  Array.from({ length: 12 }, (_, i) => capitalize(monthName(i + 1, short)));

/** Monday–Sunday short weekday headers from Intl, for the active locale. */
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const weekdayCache = new Map<string, { id: string; label: string }[]>();
function weekdays(): { id: string; label: string }[] {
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

const pad2 = (n: number) => String(n).padStart(2, "0");

function parseIsoParts(value: string) {
  const m = /^~?(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(value.trim());
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: m[2] ? Number(m[2]) - 1 : null,
    day: m[3] ? Number(m[3]) : null,
  };
}

function buildCalendarDays(year: number, month: number) {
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

function formatMonthDisplay(value: string | undefined, _lang: UiLang) {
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
  const lang = uiLang();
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
  const display = formatMonthDisplay(value, lang);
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

const TIME_SLOTS: string[] = [];
for (let h = 8; h <= 19; h++) {
  TIME_SLOTS.push(`${pad2(h)}:00`);
  if (h < 19) TIME_SLOTS.push(`${pad2(h)}:30`);
}

export function TimeField({
  id,
  value,
  onChange,
  className,
  inline,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  /** Among inline values (inline-field.tsx): text until focused. */
  inline?: boolean;
}) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  const picker = usePopover();
  const open = picker.open;
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focused) setText(value);
  }, [value, focused]);

  const parsed = parseTime(text);
  const invalid = parsed === null && text.trim() !== "";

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
          value={text}
          placeholder={inline && !focused ? t("common.add") : "hh:mm"}
          autoComplete="off"
          aria-invalid={invalid || undefined}
          onFocus={() => setFocused(true)}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            setFocused(false);
            if (parsed !== null) {
              setText(parsed);
              if (parsed !== value) onChange(parsed);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && !open) {
              e.preventDefault();
              picker.onOpenChange(true);
            }
          }}
          className={cn(fieldClass(inline, invalid), "tabular-nums")}
        />
        <button
          type="button"
          aria-label={t("dateField.pickATime")}
          aria-haspopup="dialog"
          aria-expanded={open}
          title={t("dateField.time")}
          popoverTarget={picker.id}
          className={triggerClass(inline, open)}
        >
          <Icon name="clock" size="sm" />
        </button>
      </div>

      <Picker
        state={picker}
        anchor={wrapRef}
        label={t("dateField.pickATime")}
        className="w-46"
      >
        <div className="scrollbar-thin grid max-h-52 grid-cols-2 gap-1 overflow-y-auto pr-0.5">
          {TIME_SLOTS.map((slot) => {
            const active = value === slot;
            return (
              <button
                key={slot}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onChange(slot);
                  setText(slot);
                  picker.onOpenChange(false);
                }}
                className={cn(
                  "h-7 rounded-md text-sm tabular-nums transition-colors",
                  active
                    ? "bg-accent font-semibold text-accent-ink"
                    : "text-ink hover:bg-hover",
                )}
              >
                {slot}
              </button>
            );
          })}
        </div>
        {value && (
          <div className="mt-2 flex justify-end border-t border-line pt-1.5 text-xs">
            <button
              type="button"
              onClick={() => {
                onChange("");
                setText("");
                picker.onOpenChange(false);
              }}
              className="rounded-xs px-2 py-0.5 text-ink-3 transition-colors hover:bg-hover hover:text-ink"
            >
              {t("common.clear")}
            </button>
          </div>
        )}
      </Picker>

      {invalid && !focused && (
        <p role="alert" className="mt-1 text-xs text-red">
          {t("dateField.format1430")}
        </p>
      )}
    </div>
  );
}
