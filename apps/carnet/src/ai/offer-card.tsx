/**
 * The job offer, read by the AI. The person checks its summary before it is
 * saved with the application, where the assistant uses it.
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "~/components/icons";
import { toast } from "~/components/overlays";
import { Button, Spinner, Textarea } from "~/components/ui";
import { t } from "~/i18n";
import { saveOffer } from "~/lib/actions";
import { now } from "~/lib/store";
import type { Application, OfferSummary } from "~/lib/types";
import { activities } from "./answer";
import { summarizeOffer, type Target } from "./chat";
import { keyOf } from "./connection";
import type { Activity } from "./llm";
import { readOffer } from "./prompt";
import { providers } from "./providers";

export function OfferLists({ offer }: { offer: OfferSummary }) {
  const rows: [string, string[]][] = [
    [t("Missions", "Missions"), offer.missions],
    [t("Demandé", "Asked for"), offer.requirements],
    [t("Mots-clés", "Keywords"), offer.keywords],
  ];
  return (
    <dl className="flex flex-col gap-2 text-sm">
      {rows
        .filter(([, items]) => items.length)
        .map(([label, items]) => (
          <div key={label}>
            <dt className="font-medium text-ink-2">{label}</dt>
            <dd>
              <ul className="list-disc pl-4 text-ink">
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </dd>
          </div>
        ))}
      {(offer.contract || offer.language) && (
        <div className="text-ink-3">
          {[
            offer.contract,
            offer.language &&
              t(`Langue : ${offer.language}`, `Language: ${offer.language}`),
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      )}
    </dl>
  );
}

export function OfferCard({
  application,
  target,
}: {
  application: Application;
  target: Target;
}) {
  const [step, setStep] = useState<
    "idle" | "paste" | "busy" | "review" | "open"
  >("idle");
  const [activity, setActivity] = useState<Activity | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [candidate, setCandidate] = useState<OfferSummary | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const canRead =
    Boolean(application.offerUrl) && providers[target.provider].readsUrls;

  const read = async (source: { url: string } | { text: string }) => {
    const key = keyOf(target.provider);
    if (!key) return;
    setError("");
    setStep("busy");
    const abort = new AbortController();
    controller.current = abort;
    try {
      const result = await summarizeOffer(
        { ...target, key },
        source,
        abort.signal,
        setActivity,
      );
      const offer = readOffer(result.input, "url" in source ? "url" : "text");
      if (!offer) {
        setError(
          result.text.trim() ||
            t(
              "L'IA n'a pas pu lire l'offre. Collez son texte.",
              "The AI couldn't read the offer. Paste its text.",
            ),
        );
        setStep("paste");
        return;
      }
      setCandidate(offer);
      setStep("review");
    } catch (e) {
      if (abort.signal.aborted) return setStep("idle");
      setError(e instanceof Error ? e.message : String(e));
      setStep("paste");
    } finally {
      setActivity(null);
    }
  };

  if (
    application.offer &&
    step !== "review" &&
    step !== "paste" &&
    step !== "busy"
  )
    return (
      <div className="rounded-lg border border-line px-3 py-2 text-sm">
        <div className="flex items-center gap-2">
          <Icon name="check" size="sm" className="text-green" />
          <span className="flex-1 text-ink-2">
            {t("Résumé de l'offre enregistré", "Offer summary saved")}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setStep(step === "open" ? "idle" : "open")}
          >
            {step === "open" ? t("Masquer", "Hide") : t("Voir", "View")}
          </Button>
        </div>
        {step === "open" && (
          <div className="mt-2 flex flex-col gap-2 border-t border-line pt-2">
            <OfferLists offer={application.offer} />
            <div className="flex gap-2">
              {canRead && (
                <Button
                  size="sm"
                  onClick={() => read({ url: application.offerUrl })}
                >
                  {t("Relire l'offre", "Read the offer again")}
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setStep("paste")}
              >
                {t("Coller son texte", "Paste its text")}
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  if (
    !application.offer &&
    application.kind !== "offer" &&
    !application.offerUrl
  )
    return null;

  return (
    <div className="rounded-lg border border-line bg-sunken/60 px-3 py-2.5 text-sm">
      {step === "review" && candidate ? (
        <>
          <p className="mb-2 font-medium">
            {t(
              "Le résumé de l'offre est-il juste ?",
              "Is this summary of the offer right?",
            )}
          </p>
          <OfferLists offer={candidate} />
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              variant="primary"
              icon="check"
              onClick={() => {
                saveOffer(application.id, { ...candidate, savedAt: now() });
                setStep("idle");
                toast(
                  t(
                    "Résumé de l'offre enregistré avec la candidature",
                    "Offer summary saved with the application",
                  ),
                );
              }}
            >
              {t("Enregistrer", "Save")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setStep("idle")}>
              {t("Annuler", "Cancel")}
            </Button>
          </div>
        </>
      ) : step === "busy" ? (
        <div className="flex items-center gap-2 text-ink-2">
          <Spinner size={13} />
          <span className="flex-1">
            {activity
              ? activities[activity]()
              : t("Lecture de l'offre…", "Reading the offer…")}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => controller.current?.abort()}
          >
            {t("Arrêter", "Stop")}
          </Button>
        </div>
      ) : step === "paste" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim().length > 40) void read({ text });
          }}
        >
          {error && <p className="mb-2 text-red">{error}</p>}
          <label htmlFor="offer-text" className="font-medium">
            {t("Texte de l'offre", "Text of the offer")}
          </label>
          <Textarea
            id="offer-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={30000}
            placeholder={t(
              "Collez ici le texte de l'offre…",
              "Paste the text of the offer here…",
            )}
            className="mt-1 max-h-48 w-full"
          />
          <div className="mt-2 flex gap-2">
            <Button
              size="sm"
              type="submit"
              variant="primary"
              disabled={text.trim().length <= 40}
            >
              {t("Résumer l'offre", "Summarise the offer")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setStep("idle")}>
              {t("Annuler", "Cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className="text-ink-2">
            {t(
              "L'offre n'est pas encore lue. Une fois son résumé vérifié, l'assistant s'en servira.",
              "The offer hasn't been read yet. Once you've checked its summary, the assistant will use it.",
            )}
          </p>
          {!canRead && application.offerUrl && (
            <p className="mt-1 text-ink-3">
              {t(
                `${providers[target.provider].label} ne sait pas ouvrir une adresse précise : collez le texte de l'offre.`,
                `${providers[target.provider].label} can't open a given address: paste the text of the offer.`,
              )}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {canRead && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => read({ url: application.offerUrl })}
              >
                {t("Lire l'offre", "Read the offer")}
              </Button>
            )}
            <Button
              size="sm"
              variant={canRead ? "ghost" : "primary"}
              onClick={() => setStep("paste")}
            >
              {t("Coller son texte", "Paste its text")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
