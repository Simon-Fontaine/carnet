/**
 * Month and year picker for CV periods (YYYY-MM, or YYYY alone).
 */
import { cn } from "@carnet/core/cn";
import { capitalize } from "@carnet/core/text";
import { useRef, useState } from "react";
import { t } from "~/i18n";
import { monthName } from "~/lib/dates";
import styles from "./date-field.module.css";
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
  const hasClear = Boolean(value && !present && !disabled);

  return (
    <div ref={wrapRef} className={styles.monthWrap}>
      <div className={styles.monthTriggerRow}>
        <button
          id={id}
          type="button"
          disabled={disabled}
          popoverTarget={picker.id}
          aria-haspopup="dialog"
          aria-expanded={open}
          data-open={open ? "" : undefined}
          data-has-clear={hasClear ? "" : undefined}
          onClick={syncYear}
          className={styles.monthTrigger}
        >
          <span
            data-muted={!display || disabled || present ? "" : undefined}
            className={styles.monthDisplay}
          >
            {display || placeholder || t("dateField.pick")}
          </span>
          {(!value || present || disabled) && (
            <Icon name="calendar" size="sm" className={styles.monthIcon} />
          )}
        </button>

        {hasClear && (
          <div className={styles.monthControls}>
            <button
              type="button"
              aria-label={t("dateField.clearDate")}
              title={t("common.clear")}
              onClick={() => choose(undefined)}
              className={styles.monthMiniBtn}
            >
              <Icon name="x" size="xs" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              popoverTarget={picker.id}
              onClick={syncYear}
              className={styles.monthMiniBtn}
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
        className={styles.monthWidth}
      >
        <div className={styles.pickerHeader}>
          <button
            type="button"
            aria-label={t("dateField.previousYear")}
            onClick={() => setViewYear((y) => y - 1)}
            className={styles.navBtn}
          >
            <Icon name="chevronLeft" size="sm" />
          </button>
          <select
            aria-label={t("dateField.year")}
            value={viewYear}
            onChange={(e) => setViewYear(Number(e.target.value))}
            className={cn(styles.pickerSelect, styles.monthYearSelect)}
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
            className={styles.navBtn}
          >
            <Icon name="chevronRight" size="sm" />
          </button>
        </div>

        <div className={styles.monthsGrid}>
          {months(true).map((label, idx) => {
            const isSelected =
              selectedYear === viewYear && selectedMonth === idx;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={isSelected}
                onClick={() => choose(`${viewYear}-${pad2(idx + 1)}`)}
                className={styles.monthBtn}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className={styles.pickerFooter}>
          <button
            type="button"
            onClick={() => choose(String(viewYear))}
            data-active={
              selectedYear === viewYear && selectedMonth === null
                ? ""
                : undefined
            }
            className={styles.yearOnlyBtn}
          >
            {t("dateField.yearOnly", { viewYear })}
          </button>
          {value && (
            <button
              type="button"
              onClick={() => choose(undefined)}
              className={styles.clearBtn}
            >
              {t("common.clear")}
            </button>
          )}
        </div>
      </Picker>
    </div>
  );
}
