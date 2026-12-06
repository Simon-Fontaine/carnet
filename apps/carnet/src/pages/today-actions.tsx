import { openNewApplication } from "~/components/new-application";
import {
  attempt,
  MenuItem,
  Popover,
  toast,
  undoToast,
} from "~/components/overlays";
import { Button } from "~/components/ui";
import { t } from "~/i18n";
import { followedUp, setNextStep, updateApplication } from "~/lib/actions";
import { followUpAsk, openAssistant } from "~/lib/assistant";
import { addDays, describe, parts, today } from "~/lib/dates";
import type { Application, NextStep } from "~/lib/types";

function nextMonth() {
  const d = new Date();
  return `${d.getFullYear() + (d.getMonth() === 11 ? 1 : 0)}-${String(((d.getMonth() + 1) % 12) + 1).padStart(2, "0")}`;
}

export function movedToLabel(date: string) {
  const p = parts(date);
  const text = describe(date, false);
  if (!p) return "";
  if (p.approx) return t(`Reporté ${text}`, `Moved ${text}`);
  if (!p.day) return t(`Reporté en ${text}`, `Moved to ${text}`);
  return t(`Reporté au ${text}`, `Moved to ${text}`);
}

export function DueActions({ id, next }: { id: string; next: NextStep }) {
  const postpone = (date: string) =>
    attempt(() => {
      setNextStep(id, { ...next, date });
      toast(movedToLabel(date));
    });
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Popover
        align="end"
        button={(props) => (
          <Button size="sm" variant="ghost" {...props}>
            {t("Reporter", "Postpone")}
          </Button>
        )}
      >
        {(close) => (
          <>
            {[
              [t("Dans 3 jours", "In 3 days"), addDays(today(), 3)],
              [t("Dans une semaine", "In a week"), addDays(today(), 7)],
              [t("Dans deux semaines", "In two weeks"), addDays(today(), 14)],
              [t("Le mois prochain", "Next month"), nextMonth()],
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
      <Button
        size="sm"
        icon="check"
        onClick={() =>
          attempt(() => {
            setNextStep(id, null);
            undoToast(t("Étape faite", "Step done"), () =>
              setNextStep(id, next),
            );
          })
        }
      >
        {t("Fait", "Done")}
      </Button>
    </div>
  );
}

export function QuietActions({ application }: { application: Application }) {
  const { id } = application;
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Button
        size="sm"
        variant="ghost"
        icon="sparkles"
        onClick={() => openAssistant(followUpAsk(application))}
      >
        {t("Rédiger une relance", "Draft a follow-up")}
      </Button>
      <Button
        size="sm"
        icon="send"
        onClick={() =>
          attempt(() => {
            followedUp(id);
            toast(
              t(
                "Relance notée dans le suivi",
                "Follow-up added to the timeline",
              ),
              {
                action: {
                  label: t(
                    "Me le rappeler dans 1 semaine",
                    "Remind me in a week",
                  ),
                  run: () =>
                    attempt(() =>
                      updateApplication(id, {
                        next: {
                          date: addDays(today(), 7),
                          note: t("Relancer à nouveau", "Follow up again"),
                        },
                      }),
                    ),
                },
              },
            );
          })
        }
      >
        {t("J'ai relancé", "I followed up")}
      </Button>
    </div>
  );
}

/** Opens the new application form; `step` for one step of a guide among others. */
export function NewApplicationButton({ step }: { step?: boolean }) {
  return (
    <Button
      variant={step ? "secondary" : "primary"}
      size={step ? "sm" : "md"}
      icon={step ? undefined : "plus"}
      onClick={openNewApplication}
    >
      {t("Nouvelle candidature", "New application")}
    </Button>
  );
}
