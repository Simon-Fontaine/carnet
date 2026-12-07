import { cn } from "@carnet/core/cn";
import { useId } from "react";
import { DateField } from "~/components/date-field";
import { t } from "~/i18n";
import { addDays, short, today } from "~/lib/dates";
import { navigate } from "~/router";
import styles from "./report.module.css";

export function PeriodPicker({
  from,
  to,
  since,
}: {
  from: string;
  to: string;
  since: string;
}) {
  const ids = useId();
  const go = (start: string, end: string) => {
    const [a, b] = start <= end ? [start, end] : [end, start];
    navigate(`/report?from=${a}&to=${b}`, {
      replace: true,
      scroll: false,
    });
  };
  const now = today();
  const month = now.slice(0, 8);
  const lastMonthEnd = addDays(`${month}01`, -1);
  const presets = [
    ...(/^\d{4}-\d{2}-\d{2}$/.test(since)
      ? [
          {
            label: t("report.sinceRegistering", { since: short(since) }),
            from: since,
            to: now,
          },
        ]
      : []),
    { label: t("report.thisMonth"), from: `${month}01`, to: now },
    {
      label: t("report.lastMonth"),
      from: `${lastMonthEnd.slice(0, 8)}01`,
      to: lastMonthEnd,
    },
    {
      label: t("report.theLast3Months"),
      from: addDays(now, -90),
      to: now,
    },
  ];
  return (
    <section>
      <h2 className={styles.sectionTitle}>{t("report.period")}</h2>
      <div className={styles.presets}>
        {presets.map((p) => {
          const active = p.from === from && p.to === to;
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={active}
              onClick={() => go(p.from, p.to)}
              className={cn(styles.preset, active && styles.presetActive)}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <div className={styles.dateInputs}>
        <div>
          <label htmlFor={`${ids}-from`} className={styles.dateLabel}>
            {t("report.from")}
          </label>
          <DateField
            id={`${ids}-from`}
            value={from}
            prefer="past"
            onChange={(v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && go(v, to)}
          />
        </div>
        <div>
          <label htmlFor={`${ids}-to`} className={styles.dateLabel}>
            {t("report.to")}
          </label>
          <DateField
            id={`${ids}-to`}
            value={to}
            prefer="past"
            onChange={(v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && go(from, v)}
          />
        </div>
      </div>
    </section>
  );
}
