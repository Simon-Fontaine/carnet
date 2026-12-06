/** Réglages: your data, the assistant, documents, follow-up delays, interface. */
import { lazy, Suspense, useEffect, useId, useState } from "react";
import { AccentPicker, colourName } from "~/components/accent-picker";
import { ConsentLink } from "~/components/consent";
import { attempt, toastError } from "~/components/overlays";
import { LanguageSwitch, Page, ThemeSwitch } from "~/components/shell";
import { startTour } from "~/components/tour";
import { Button, Card, Input, PageHeader, Spinner } from "~/components/ui";
import { t } from "~/i18n";
import { addAccent, removeAccent, updateSettings } from "~/lib/actions";
import { useStore } from "~/lib/store";
import { useHash } from "~/router";
import { DataCard, EraseCard } from "./storage";

const AiSettings = lazy(() => import("~/ai/settings"));

function AccentCard() {
  const store = useStore();
  const { accents, defaultAccent } = store.settings;
  return (
    <Card
      title={t("Couleurs des documents", "Document colours")}
      description={t(
        "Celle du nom et des titres d'un nouveau document. Vos favorites reviennent dans l'éditeur.",
        "For a new document's name and headings. Your favourites come back in the editor.",
      )}
    >
      <AccentPicker
        label={t("Couleur par défaut", "Default colour")}
        value={defaultAccent}
        favourites={accents}
        onPick={(hex, final) => {
          if (!final) return;
          attempt(() => {
            if (!accents.includes(hex)) addAccent(hex);
            updateSettings({ defaultAccent: hex });
          });
        }}
        onRemove={removeAccent}
      />
      <p className="mt-1 text-sm text-ink-3">
        {t(
          `Par défaut : ${colourName(defaultAccent)}.`,
          `Default: ${colourName(defaultAccent)}.`,
        )}
      </p>
    </Card>
  );
}

/** A number of days, saved when the field is left; checked first. */
function DaysField({
  label,
  unit,
  value,
  min,
  onSave,
}: {
  label: string;
  /** After the number: "jours", "jours sans nouvelles". */
  unit: string;
  value: number;
  min: number;
  onSave: (days: number) => unknown;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));
  const [error, setError] = useState(false);
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Number(text);
    const valid = Number.isInteger(n) && n >= min && n <= 365;
    setError(!valid);
    if (!valid || n === value) return;
    try {
      onSave(n);
    } catch (error) {
      setText(String(value));
      toastError(error);
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink-2">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={365}
          value={text}
          aria-invalid={error || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && commit()}
          className="w-20 tabular-nums"
        />
        <span className="text-ink-2">{unit}</span>
      </div>
      {error && (
        <span id={`${id}-error`} className="text-sm text-red">
          {t(
            `Entre ${min} et 365 jours : pas encore enregistré.`,
            `Between ${min} and 365 days: not saved yet.`,
          )}
        </span>
      )}
    </div>
  );
}

function DelaysCard() {
  const store = useStore();
  const settings = store.settings;
  return (
    <Card
      title={t("Suivi des candidatures", "Following applications")}
      description={t(
        "Un accusé de réception ne compte pas comme une réponse.",
        "An acknowledgement doesn't count as an answer.",
      )}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <DaysField
          label={t(
            "Afficher « Sans réponse » après",
            'Show "No response" after',
          )}
          unit={t("jours", "days")}
          value={settings.noResponseDays}
          min={7}
          onSave={(noResponseDays) => updateSettings({ noResponseDays })}
        />
        <DaysField
          label={t("Proposer une relance après", "Suggest a follow-up after")}
          unit={t("jours sans nouvelles", "days without news")}
          value={settings.staleDays}
          min={3}
          onSave={(staleDays) => updateSettings({ staleDays })}
        />
      </div>
    </Card>
  );
}

export default function SettingsPage() {
  const hash = useHash();
  // /settings#backup, #assistant: straight to that part.
  useEffect(() => {
    if (hash)
      document.getElementById(hash)?.scrollIntoView({ block: "start" });
  }, [hash]);
  return (
    <Page>
      <PageHeader title={t("Réglages", "Settings")} />
      <div className="flex max-w-240 flex-col gap-6">
        <DataCard />
        <Suspense
          fallback={
            <div className="flex justify-center py-6 text-ink-3">
              <Spinner />
            </div>
          }
        >
          <AiSettings />
        </Suspense>
        <AccentCard />
        <DelaysCard />
        <Card title={t("Interface", "Interface")}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <LanguageSwitch />
              <ThemeSwitch />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button size="sm" variant="ghost" onClick={startTour}>
                {t("Revoir la visite guidée", "Replay the tour")}
              </Button>
              <ConsentLink className="text-sm text-accent underline-offset-2 hover:underline" />
            </div>
          </div>
        </Card>
        <EraseCard />
      </div>
    </Page>
  );
}
