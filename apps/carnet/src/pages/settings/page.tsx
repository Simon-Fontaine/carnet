/** Réglages: your data, the assistant, documents, follow-up delays, interface. */
import { lazy, Suspense, useEffect, useId, useState } from "react";
import { AccentPicker, colourName } from "~/components/accent-picker";
import { ConsentLink } from "~/components/consent";
import { attempt, toastError } from "~/components/overlays";
import { Page } from "~/components/shell";
import { LanguageSwitch, ThemeSwitch } from "~/components/shell-controls";
import { startTour } from "~/components/tour";
import { Button, Card, Input, PageHeader, Spinner } from "~/components/ui";
import { t } from "~/i18n";
import { addAccent, removeAccent, updateSettings } from "~/lib/actions";
import { useStore } from "~/lib/store";
import { useHash } from "~/router";
import styles from "./settings.module.css";
import { DataCard, EraseCard } from "./storage";

const AiSettings = lazy(() => import("~/ai/settings"));

function AccentCard() {
  const store = useStore();
  const { accents, defaultAccent } = store.settings;
  return (
    <Card
      title={t("settings.documentColours")}
      description={t("settings.forANewDocumentsName")}
    >
      <AccentPicker
        label={t("settings.defaultColour")}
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
      <p className={styles.defaultHint}>
        {t("settings.default", { defaultAccent: colourName(defaultAccent) })}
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
    <div className={styles.daysField}>
      <label htmlFor={id} className={styles.daysLabel}>
        {label}
      </label>
      <div className={styles.daysRow}>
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
          className={styles.daysInput}
        />
        <span className={styles.daysUnit}>{unit}</span>
      </div>
      {error && (
        <span id={`${id}-error`} className={styles.errorText}>
          {t("settings.betweenAnd365DaysNot", { min })}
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
      title={t("settings.followingApplications")}
      description={t("settings.anAcknowledgementDoesntCountAs")}
    >
      <div className={styles.delaysGrid}>
        <DaysField
          label={t("settings.showNoResponseAfter")}
          unit={t("settings.days")}
          value={settings.noResponseDays}
          min={7}
          onSave={(noResponseDays) => updateSettings({ noResponseDays })}
        />
        <DaysField
          label={t("settings.suggestAFollowUpAfter")}
          unit={t("settings.daysWithoutNews")}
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
    if (hash) document.getElementById(hash)?.scrollIntoView({ block: "start" });
  }, [hash]);
  return (
    <Page>
      <PageHeader title={t("nav.settings")} />
      <div className={styles.cards}>
        <DataCard />
        <Suspense
          fallback={
            <div className={styles.aiLoading}>
              <Spinner />
            </div>
          }
        >
          <AiSettings />
        </Suspense>
        <AccentCard />
        <DelaysCard />
        <Card title={t("settings.interface")}>
          <div className={styles.interfaceRow}>
            <div className={styles.interfaceControls}>
              <LanguageSwitch />
              <ThemeSwitch />
            </div>
            <div className={styles.interfaceLinks}>
              <Button size="sm" variant="ghost" onClick={startTour}>
                {t("settings.replayTheTour")}
              </Button>
              <ConsentLink className={styles.accentLink} />
            </div>
          </div>
        </Card>
        <EraseCard />
      </div>
    </Page>
  );
}
