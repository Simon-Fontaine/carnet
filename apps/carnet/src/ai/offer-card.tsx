/**
 * The job offer, read by the AI. Shared between the Editor's assistant panel
 * and the Application detail page. Enforces the first-use privacy notice,
 * tracks estimated cost, and requires the person to confirm before saving.
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "~/components/icons";
import { attempt, toast, undoToast } from "~/components/overlays";
import { Button, Card, IconButton, Spinner, Textarea } from "~/components/ui";
import { t, useUiLang } from "~/i18n";
import { saveOffer } from "~/lib/actions";
import { now } from "~/lib/store";
import type { Application, OfferSummary } from "~/lib/types";
import { activities } from "./answer";
import { summarizeOffer, type Target } from "./chat";
import { keyOf, useConnection } from "./connection";
import { Notice } from "./frame";
import type { Activity } from "./llm";
import { readOffer } from "./prompt";
import { costOf, formatCost, providers, type Usage } from "./providers";

export function OfferLists({ offer }: { offer: OfferSummary }) {
  const rows: [string, string[]][] = [
    [t("ai.missions"), offer.missions],
    [t("ai.askedFor"), offer.requirements],
    [t("ai.keywords"), offer.keywords],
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
            offer.language && t("ai.language", { language: offer.language }),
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
  expanded = false,
}: {
  application: Application;
  target: Target;
  /** When shown on the Application detail page, display saved summary open by default. */
  expanded?: boolean;
}) {
  const lang = useUiLang();
  const connection = useConnection();
  const noticed = connection.prefs.noticeSeen;
  const [step, setStep] = useState<
    "idle" | "paste" | "busy" | "review" | "open"
  >(expanded ? "open" : "idle");
  const [activity, setActivity] = useState<Activity | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [candidate, setCandidate] = useState<OfferSummary | null>(null);
  const [usage, setUsage] = useState<Usage | undefined>();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const canRead =
    Boolean(application.offerUrl) && providers[target.provider].readsUrls;

  const read = async (source: { url: string } | { text: string }) => {
    if (!noticed) return;
    const key = keyOf(target.provider);
    if (!key) return;
    setError("");
    setUsage(undefined);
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
      setUsage(result.usage);
      const offer = readOffer(result.input, "url" in source ? "url" : "text");
      if (!offer) {
        setError(result.text.trim() || t("ai.theAiCouldntReadThe"));
        setStep("paste");
        return;
      }
      setCandidate(offer);
      setStep("review");
    } catch (e) {
      if (abort.signal.aborted) return setStep(expanded ? "open" : "idle");
      setError(e instanceof Error ? e.message : String(e));
      setStep("paste");
    } finally {
      setActivity(null);
    }
  };

  const cost = usage ? costOf(target.provider, target.model, usage) : undefined;

  if (
    application.offer &&
    step !== "review" &&
    step !== "paste" &&
    step !== "busy"
  )
    return (
      <div
        className={
          expanded
            ? "text-sm"
            : "rounded-lg border border-line bg-sunken/45 px-3 py-2 text-sm"
        }
      >
        {!expanded && (
          <div className="flex items-center gap-2">
            <Icon name="check" size="sm" className="text-green" />
            <span className="flex-1 text-ink-2">
              {t("ai.offerSummarySaved")}
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setStep(step === "open" ? "idle" : "open")}
            >
              {step === "open" ? t("ai.hide") : t("ai.view")}
            </Button>
          </div>
        )}
        {(expanded || step === "open") && (
          <div
            className={
              expanded
                ? "flex flex-col gap-3"
                : "mt-2 flex flex-col gap-2 border-t border-line pt-2"
            }
          >
            <OfferLists offer={application.offer} />
            {!noticed ? (
              <Notice target={target} />
            ) : (
              <div className="flex flex-wrap gap-2">
                {canRead && (
                  <Button
                    size="sm"
                    onClick={() => read({ url: application.offerUrl })}
                  >
                    {t("ai.readTheOfferAgain")}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setStep("paste")}
                >
                  {t("ai.pasteItsText")}
                </Button>
              </div>
            )}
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

  if (!noticed) return <Notice target={target} />;

  return (
    <div
      className={
        expanded
          ? "text-sm"
          : "rounded-lg border border-line bg-sunken/45 p-3 text-sm"
      }
    >
      {step === "review" && candidate ? (
        <>
          <p className="mb-2 font-medium">{t("ai.isThisSummaryOfThe")}</p>
          <OfferLists offer={candidate} />
          {cost !== undefined && (
            <p className="mt-2 text-xs text-ink-3">
              {providers[target.provider].label} · {formatCost(cost, lang)}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              variant="primary"
              icon="check"
              onClick={() => {
                saveOffer(application.id, { ...candidate, savedAt: now() });
                setStep(expanded ? "open" : "idle");
                toast(t("ai.offerSummarySavedWithThe"));
              }}
            >
              {t("common.save")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setStep(expanded ? "open" : "idle")}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </>
      ) : step === "busy" ? (
        <div className="flex items-center gap-2 text-ink-2">
          <Spinner size={13} />
          <span className="flex-1">
            {activity ? activities[activity]() : t("ai.readingTheOffer")}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => controller.current?.abort()}
          >
            {t("common.stop")}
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
            {t("ai.textOfTheOffer")}
          </label>
          <Textarea
            id="offer-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={30000}
            placeholder={t("ai.pasteTheTextOfThe")}
            className="mt-1 max-h-48 w-full"
          />
          <div className="mt-2 flex gap-2">
            <Button
              size="sm"
              type="submit"
              variant="primary"
              disabled={text.trim().length <= 40}
            >
              {t("ai.summariseTheOffer")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setStep(expanded ? "open" : "idle")}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className="text-ink-2">{t("ai.theOfferHasntBeenRead")}</p>
          {!canRead && application.offerUrl && (
            <p className="mt-1 text-ink-3">
              {t("ai.cantOpenAGivenAddress", {
                label: providers[target.provider].label,
              })}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {canRead && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => read({ url: application.offerUrl })}
              >
                {t("ai.readTheOffer")}
              </Button>
            )}
            <Button
              size="sm"
              variant={canRead ? "ghost" : "primary"}
              onClick={() => setStep("paste")}
            >
              {t("ai.pasteItsText")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Self-contained offer card for `/applications/:id`: displays a saved offer
 * summary (without duplicating markup) and lets the person read, paste or
 * refresh the job offer directly on the Application page when AI is connected.
 */
export function ApplicationOfferCard({
  application,
}: {
  application: Application;
}) {
  const connection = useConnection();
  const active = connection.active;
  const target: Target | null = active ? { ...active, key: "" } : null;

  const canShow =
    Boolean(application.offer) ||
    (Boolean(target) &&
      (application.kind === "offer" || Boolean(application.offerUrl)));
  if (!canShow) return null;

  return (
    <Card
      title={t("application.offerSummary")}
      description={application.offer?.contract || undefined}
      actions={
        application.offer ? (
          <IconButton
            icon="trash"
            size="sm"
            label={t("application.deleteSummary")}
            onClick={() => {
              const before = application.offer;
              attempt(() => {
                saveOffer(application.id, null);
                undoToast(t("application.summaryDeleted"), () =>
                  saveOffer(application.id, before),
                );
              });
            }}
          />
        ) : undefined
      }
    >
      {target ? (
        <OfferCard application={application} target={target} expanded />
      ) : (
        application.offer && <OfferLists offer={application.offer} />
      )}
    </Card>
  );
}
