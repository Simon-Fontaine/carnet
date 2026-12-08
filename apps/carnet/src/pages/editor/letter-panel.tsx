/**
 * The letter's "Contenu" panel: compact place/date/colour/application
 * controls on top and the searchable library of paragraphs from earlier letters
 * right below, ready to insert in one click.
 */
import { langName } from "@carnet/core/text";
import { useMemo, useState } from "react";
import { AccentPicker } from "~/components/accent-picker";
import { DateField } from "~/components/date-field";
import { Icon } from "~/components/icons";
import { toast } from "~/components/overlays";
import { Button, Field, IconButton, Input } from "~/components/ui";
import { t, uiLang } from "~/i18n";
import { addAccent } from "~/lib/actions";
import { short } from "~/lib/dates";
import { letterFromApplication } from "~/lib/letter";
import { newId } from "~/lib/store";
import type { Application, LetterDoc } from "~/lib/types";
import type { ReusableParagraph } from "./editor";
import styles from "./panels.module.css";
import { PhoneOption } from "./phone-option";

type Update = (
  change: (doc: LetterDoc) => LetterDoc,
  coalesce?: string,
) => void;

export function insertParagraph(
  doc: LetterDoc,
  text: string,
  afterId?: string | null,
): LetterDoc {
  const paragraphs = [...doc.paragraphs];
  // Replace a single empty paragraph rather than adding after it.
  if (paragraphs.length === 1 && !paragraphs[0].text.trim())
    return { ...doc, paragraphs: [{ id: paragraphs[0].id, text }] };
  const at = afterId
    ? paragraphs.findIndex((p) => p.id === afterId) + 1
    : paragraphs.length;
  paragraphs.splice(at > 0 ? at : paragraphs.length, 0, { id: newId(), text });
  return { ...doc, paragraphs };
}

export function LetterPanel({
  doc,
  favourites,
  hasPhone,
  update,
  readOnly,
  application,
  paragraphs,
  selected,
  onClose,
}: {
  doc: LetterDoc;
  /** The favourite colours (Réglages). */
  favourites: string[];
  /** Whether the profile has a phone number to show. */
  hasPhone: boolean;
  update: Update;
  readOnly: boolean;
  application: Application | null;
  paragraphs: ReusableParagraph[];
  selected: string | null;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const selectedId = selected?.startsWith("p:") ? selected.slice(2) : null;

  const library = useMemo(() => {
    const q = query.trim().toLowerCase();
    return paragraphs
      .filter(
        (p) =>
          !q ||
          p.text.toLowerCase().includes(q) ||
          p.from.toLowerCase().includes(q),
      )
      .sort(
        (a, b) => Number(b.lang === doc.lang) - Number(a.lang === doc.lang),
      );
  }, [paragraphs, query, doc.lang]);

  const used = new Set(doc.paragraphs.map((p) => p.text.trim()));

  return (
    <div className={styles.panel}>
      <header className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>{t("editor.content")}</h2>
        <IconButton
          icon="x"
          size="sm"
          label={t("common.close")}
          onClick={onClose}
        />
      </header>

      <div className={styles.scroll}>
        <div className={styles.letterControls}>
          <div className={styles.twoCol}>
            <Field label={t("common.place")}>
              <Input
                value={doc.place}
                disabled={readOnly}
                onChange={(e) =>
                  update((d) => ({ ...d, place: e.target.value }), "place")
                }
              />
            </Field>
            <Field label={t("common.date")}>
              {readOnly ? (
                <Input value={short(doc.date)} disabled />
              ) : (
                <DateField
                  value={doc.date}
                  prefer="near"
                  onChange={(date) => update((d) => ({ ...d, date }))}
                />
              )}
            </Field>
          </div>

          <div className={styles.phoneWrap}>
            <PhoneOption
              hasPhone={hasPhone}
              checked={doc.showPhone}
              disabled={readOnly}
              onChange={(showPhone) => update((d) => ({ ...d, showPhone }))}
              label={t("editor.phoneInTheHeader")}
            />
          </div>

          {!doc.sentAt && (
            <div className={styles.colourGroup}>
              <span className={styles.colourLabel}>{t("editor.colour")}</span>
              <AccentPicker
                compact
                label={t("editor.documentColour")}
                disabled={readOnly}
                value={doc.accent}
                favourites={favourites}
                onPick={(accent) => update((d) => ({ ...d, accent }), "accent")}
                onAdd={addAccent}
              />
            </div>
          )}

          {application && !readOnly && (
            <div className={styles.appCard}>
              <div className={styles.appCardTitle}>
                {t("editor.for")} <strong>{application.company}</strong>
                {application.position && ` · ${application.position}`}
              </div>
              <button
                type="button"
                className={styles.appCardBtn}
                onClick={() => {
                  update((d) => ({
                    ...d,
                    ...letterFromApplication(application, d.lang),
                  }));
                  toast(t("editor.recipientSubjectAndGreetingTaken"));
                }}
              >
                <Icon name="restore" size="sm" />
                {t("editor.useRecipientSubjectAndGreeting")}
              </button>
            </div>
          )}
        </div>

        <div className={styles.library}>
          <div className={styles.libraryHeader}>
            <h3 className={styles.libraryTitle}>
              {t("editor.paragraphsFromPastLetters")}
            </h3>
            <span className={styles.libraryCount}>{paragraphs.length}</span>
          </div>
          {paragraphs.length > 0 && (
            <div className={styles.searchWrap}>
              <Icon name="search" size="sm" className={styles.searchIcon} />
              <Input
                value={query}
                placeholder={t("editor.searchInternshipExcelMotivation")}
                className={styles.searchInput}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          )}
          <p className={styles.panelSubtitle}>
            {selectedId
              ? t("editor.insertedAfterTheParagraphSelected")
              : t("editor.insertedAtTheEndOf")}
          </p>
          {library.length === 0 && (
            <p className={styles.libraryEmpty}>
              {paragraphs.length
                ? t("editor.noParagraphMatches")
                : t("editor.paragraphsFromYourOtherLetters")}
            </p>
          )}
          {library.map((p) => {
            const already = used.has(p.text);
            return (
              <div key={p.text} className={styles.paraCard}>
                <p className={styles.paraText}>{p.text}</p>
                <div className={styles.paraFooter}>
                  <span className={styles.paraSource}>
                    {p.from}
                    {p.lang !== doc.lang && ` · ${langName(p.lang, uiLang())}`}
                  </span>
                  <Button
                    size="sm"
                    variant={already ? "ghost" : "secondary"}
                    icon={already ? "check" : "plus"}
                    disabled={already || readOnly}
                    onClick={() => {
                      update((d) => insertParagraph(d, p.text, selectedId));
                      toast(t("editor.paragraphAddedAdaptItTo"));
                    }}
                  >
                    {already
                      ? t("editor.alreadyInTheLetter")
                      : t("editor.insert")}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
