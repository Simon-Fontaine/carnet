/** Réglages: sticky section rail, calm grouped cards, progressive-disclosure info popovers. */
import { cn } from "@carnet/core/cn";
import { lazy, Suspense, useEffect, useId, useState } from "react";
import { AccentPicker, colourName } from "~/components/accent-picker";
import { ConsentLink } from "~/components/consent";
import { Icon, type IconName } from "~/components/icons";
import { InfoPopover } from "~/components/info-popover";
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

function PreferencesCard() {
  const store = useStore();
  const { accents, defaultAccent, noResponseDays, staleDays } = store.settings;
  return (
    <Card
      id="preferences"
      flush
      title={t("settings.preferences")}
      className={styles.anchor}
    >
      <div className={styles.rowList}>
        <div id="documents" className={styles.settingRowStack}>
          <div className={styles.settingTitleRow}>
            <h3 className={styles.settingTitle}>
              {t("settings.documentColours")}
            </h3>
            <span className={styles.settingSub}>
              · {colourName(defaultAccent)}
            </span>
            <InfoPopover
              inline
              label={t("settings.aboutDocumentColours")}
              align="start"
            >
              <p>{t("settings.forANewDocumentsName")}</p>
            </InfoPopover>
          </div>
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
        </div>

        <div id="delays" className={styles.settingRowStack}>
          <div className={styles.settingTitleRow}>
            <h3 className={styles.settingTitle}>
              {t("settings.followingApplications")}
            </h3>
            <InfoPopover inline label={t("settings.aboutDelays")} align="start">
              <p>{t("settings.anAcknowledgementDoesntCountAs")}</p>
            </InfoPopover>
          </div>
          <div className={styles.delaysGrid}>
            <DaysField
              label={t("settings.showNoResponseAfter")}
              unit={t("settings.days")}
              value={noResponseDays}
              min={7}
              onSave={(days) => updateSettings({ noResponseDays: days })}
            />
            <DaysField
              label={t("settings.suggestAFollowUpAfter")}
              unit={t("settings.daysWithoutNews")}
              value={staleDays}
              min={3}
              onSave={(days) => updateSettings({ staleDays: days })}
            />
          </div>
        </div>

        <div id="interface" className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <h3 className={styles.settingTitle}>{t("settings.interface")}</h3>
            <div className={styles.interfaceLinks}>
              <Button
                size="sm"
                variant="ghost"
                onClick={startTour}
                className={styles.tourBtn}
              >
                {t("settings.replayTheTour")}
              </Button>
              <ConsentLink className={styles.accentLink} />
            </div>
          </div>
          <div className={styles.interfaceControls}>
            <LanguageSwitch />
            <ThemeSwitch />
          </div>
        </div>
      </div>
    </Card>
  );
}

const sections: { id: string; icon: IconName; label: () => string }[] = [
  { id: "backup", icon: "folder", label: () => t("settings.yourData") },
  { id: "assistant", icon: "sparkles", label: () => t("ai.aiAssistant") },
  {
    id: "preferences",
    icon: "sliders",
    label: () => t("settings.preferences"),
  },
  { id: "erase", icon: "trash", label: () => t("settings.eraseEverything") },
];

export default function SettingsPage() {
  const hash = useHash();
  const [active, setActive] = useState(
    sections.some((s) => s.id === hash) ? hash : "backup",
  );

  // /settings#backup, #assistant, #preferences, #erase: straight to that part.
  useEffect(() => {
    if (!hash) return;
    if (sections.some((s) => s.id === hash)) setActive(hash);
    document.getElementById(hash)?.scrollIntoView({ block: "start" });
  }, [hash]);

  // Highlight the section currently scrolled into view on the sticky rail.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const elements = sections
      .map((s) => document.getElementById(s.id))
      .filter((el): el is HTMLElement => el !== null);
    if (!elements.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) setActive(visible[0].target.id);
      },
      { rootMargin: "-15% 0px -65% 0px" },
    );
    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <Page>
      <PageHeader title={t("nav.settings")} />

      <div className={styles.settingsWrap}>
        <nav aria-label={t("settings.sections")} className={styles.mobileJump}>
          {sections.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              onClick={() => setActive(section.id)}
              className={styles.mobileJumpLink}
            >
              {section.label()}
            </a>
          ))}
        </nav>

        <div className={styles.layout}>
          <nav aria-label={t("settings.sections")} className={styles.sideNav}>
            <div className={styles.sideNavSticky}>
              {sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  aria-current={active === section.id ? "location" : undefined}
                  onClick={() => setActive(section.id)}
                  className={cn(
                    styles.sideNavLink,
                    active === section.id && styles.sideNavLinkActive,
                  )}
                >
                  <Icon
                    name={section.icon}
                    size="sm"
                    className={styles.sideNavIcon}
                  />
                  {section.label()}
                </a>
              ))}
            </div>
          </nav>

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
            <PreferencesCard />
            <EraseCard />
          </div>
        </div>
      </div>
    </Page>
  );
}
