/**
 * Date field accepting typed text ("12/11", "hier") with a calendar picker.
 */
import { cn } from "@carnet/core/cn";
import { useEffect, useRef, useState } from "react";
import { t } from "~/i18n";
import { describe, parseDate, short, today } from "~/lib/dates";
import styles from "./date-field.module.css";
import {
  buildCalendarDays,
  months,
  Picker,
  parseIsoParts,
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
      data-inline={inline ? "" : undefined}
      className={cn(styles.fieldWrap, className)}
    >
      <div ref={wrapRef} className={styles.inputWrap}>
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
          data-inline={inline ? "" : undefined}
          data-invalid={invalid ? "" : undefined}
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
          className={styles.input}
        />
        <button
          type="button"
          popoverTarget={picker.id}
          aria-label={t("dateField.pickFromTheCalendar")}
          aria-haspopup="dialog"
          aria-expanded={open}
          title={t("dateField.calendar")}
          data-inline={inline ? "" : undefined}
          data-open={open ? "" : undefined}
          onClick={() => {
            if (!open) syncView(value || nowIso);
          }}
          className={styles.trigger}
        >
          <Icon name="calendar" size="sm" />
        </button>

        {showHint && (
          <div data-error={!parsed.ok ? "" : undefined} className={styles.hint}>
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
        className={styles.calendarWidth}
      >
        <div className={styles.pickerHeader}>
          <button
            type="button"
            aria-label={t("dateField.previousMonth")}
            onClick={() => shiftMonth(-1)}
            className={styles.navBtn}
          >
            <Icon name="chevronLeft" size="sm" />
          </button>
          <div className={styles.pickerSelects}>
            <select
              aria-label={t("dateField.month")}
              value={viewMonth}
              onChange={(e) => setViewMonth(Number(e.target.value))}
              className={styles.pickerSelect}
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
              className={cn(styles.pickerSelect, styles.pickerYearSelect)}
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
            className={styles.navBtn}
          >
            <Icon name="chevronRight" size="sm" />
          </button>
        </div>

        <div className={styles.weekdays}>
          {weekdays().map((w) => (
            <span key={w.id} className={styles.weekday}>
              {w.label}
            </span>
          ))}
        </div>

        <div className={styles.daysGrid}>
          {days.map((d) => {
            const isSelected = d.iso === selectedIso;
            const isToday = d.iso === nowIso;
            return (
              <button
                key={d.iso}
                type="button"
                onClick={() => pickDay(d.iso)}
                aria-pressed={isSelected}
                data-today={isToday ? "" : undefined}
                data-outside={!d.inMonth ? "" : undefined}
                className={styles.dayBtn}
              >
                {d.day}
              </button>
            );
          })}
        </div>

        <div className={styles.pickerFooter}>
          <button
            type="button"
            onClick={() => pickDay(nowIso)}
            className={styles.todayBtn}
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
              className={styles.clearBtn}
            >
              {t("common.clear")}
            </button>
          )}
        </div>
      </Picker>

      {invalid && !parsed.ok && (
        <p role="alert" className={styles.errorText}>
          {t("dateField.try1211YesterdayOr", { error: parsed.error })}
        </p>
      )}
    </div>
  );
}
