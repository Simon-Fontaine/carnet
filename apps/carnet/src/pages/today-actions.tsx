import { useState } from "react";
import { openNewApplication } from "~/components/new-application";
import { attempt, Floating, undoToast, usePopover } from "~/components/overlays";
import { PostponeMenu } from "~/components/postpone-menu";
import { Button, Textarea } from "~/components/ui";
import { t } from "~/i18n";
import {
  followedUp,
  setNextStep,
  undoFollowUp,
  updateActivity,
} from "~/lib/actions";
import { followUpAsk, openAssistant } from "~/lib/assistant";
import type { Activity, Application, NextStep } from "~/lib/types";

export function DueActions({ id, next }: { id: string; next: NextStep }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <PostponeMenu applicationId={id} next={next} align="end" />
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
            const snapshot = followedUp(id);
            undoToast(
              t(
                "Relance notée dans le suivi",
                "Follow-up added to the timeline",
              ),
              () => undoFollowUp(snapshot),
            );
          })
        }
      >
        {t("J'ai relancé", "I followed up")}
      </Button>
    </div>
  );
}

/** Inline outcome entry right on Today, without leaving the page. */
export function CompleteOutcomeButton({ activity }: { activity: Activity }) {
  const pop = usePopover();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [text, setText] = useState(activity.outcome);

  const save = (close: () => void) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    attempt(() => {
      const before = activity.outcome;
      updateActivity(activity.id, { outcome: trimmed });
      close();
      undoToast(t("Suite notée", "Outcome noted"), () =>
        updateActivity(activity.id, { outcome: before }),
      );
    });
  };

  return (
    <span ref={setAnchor} className="inline-flex shrink-0">
      <Button
        size="sm"
        variant="ghost"
        popoverTarget={pop.id}
        aria-expanded={pop.open}
        onClick={() => setText(activity.outcome)}
      >
        {t("Compléter", "Complete")}
      </Button>
      <Floating
        {...pop}
        anchor={anchor}
        placement="bottom-end"
        role="dialog"
        label={t("Suite, résultat", "Outcome")}
        autoFocus
        className="w-[min(22rem,calc(100vw-1.5rem))] rounded-lg border border-line bg-surface p-3 shadow-lg"
      >
        {(close) => (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              save(close);
            }}
          >
            <label
              htmlFor={`${pop.id}-outcome`}
              className="text-sm font-medium text-ink-2"
            >
              {t("Qu'est-ce que ça a donné ?", "What came of it?")}
            </label>
            <Textarea
              id={`${pop.id}-outcome`}
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t(
                "Prochain rendez-vous, contact, retour…",
                "Next appointment, contact, feedback…",
              )}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && text.trim()) {
                  e.preventDefault();
                  save(close);
                }
              }}
            />
            <div className="flex justify-end gap-1.5">
              <Button size="sm" variant="ghost" onClick={close}>
                {t("Annuler", "Cancel")}
              </Button>
              <Button
                size="sm"
                variant="primary"
                type="submit"
                disabled={!text.trim()}
              >
                {t("Enregistrer", "Save")}
              </Button>
            </div>
          </form>
        )}
      </Floating>
    </span>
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
