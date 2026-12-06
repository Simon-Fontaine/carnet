/** Shared "Reporter / Postpone" menu for an application's next step. */
import { t } from "~/i18n";
import { setNextStep } from "~/lib/actions";
import { addDays, describe, parts, today } from "~/lib/dates";
import type { NextStep } from "~/lib/types";
import { attempt, MenuItem, Popover, undoToast } from "./overlays";
import { Button } from "./ui";

function nextMonth() {
  const d = new Date();
  return `${d.getFullYear() + (d.getMonth() === 11 ? 1 : 0)}-${String(((d.getMonth() + 1) % 12) + 1).padStart(2, "0")}`;
}

export function movedToLabel(date: string) {
  const p = parts(date);
  const text = describe(date, false);
  if (!p) return "";
  if (p.approx) return t("postponeMenu.moved", { text });
  if (!p.day) return t("postponeMenu.movedTo", { text });
  return t("postponeMenu.movedTo2", { text });
}

export function PostponeMenu({
  applicationId,
  next,
  align = "start",
}: {
  applicationId: string;
  next: NextStep;
  align?: "start" | "end";
}) {
  const postpone = (date: string) =>
    attempt(() => {
      const before = next;
      setNextStep(applicationId, { ...next, date });
      undoToast(movedToLabel(date), () => setNextStep(applicationId, before));
    });

  return (
    <Popover
      align={align}
      button={(props) => (
        <Button size="sm" variant="ghost" {...props}>
          {t("postponeMenu.postpone")}
        </Button>
      )}
    >
      {(close) => (
        <>
          {[
            [t("postponeMenu.in3Days"), addDays(today(), 3)],
            [t("postponeMenu.inAWeek"), addDays(today(), 7)],
            [t("postponeMenu.inTwoWeeks"), addDays(today(), 14)],
            [t("postponeMenu.nextMonth"), nextMonth()],
          ].map(([label, date]) => (
            <MenuItem
              key={label}
              onSelect={() => {
                close();
                postpone(date);
              }}
              hint={describe(date, false)}
            >
              {label}
            </MenuItem>
          ))}
        </>
      )}
    </Popover>
  );
}
