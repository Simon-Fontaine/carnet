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
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="font-semibold">{t("Contenu", "Content")}</h2>
        <IconButton
          icon="x"
          size="sm"
          label={t("Fermer", "Close")}
          onClick={onClose}
        />
      </header>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-3.5 border-b border-line p-4">
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("Lieu", "Place")}>
              <Input
                value={doc.place}
                disabled={readOnly}
                onChange={(e) =>
                  update((d) => ({ ...d, place: e.target.value }), "place")
                }
              />
            </Field>
            <Field label="Date">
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

          <div className="text-sm text-ink-2">
            <PhoneOption
              hasPhone={hasPhone}
              checked={doc.showPhone}
              disabled={readOnly}
              onChange={(showPhone) => update((d) => ({ ...d, showPhone }))}
              label={t("Téléphone dans l'en-tête", "Phone in the header")}
            />
          </div>

          {!doc.sentAt && (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-ink-2">
                {t("Couleur", "Colour")}
              </span>
              <AccentPicker
                compact
                label={t("Couleur du document", "Document colour")}
                disabled={readOnly}
                value={doc.accent}
                favourites={favourites}
                onPick={(accent) => update((d) => ({ ...d, accent }), "accent")}
                onAdd={addAccent}
              />
            </div>
          )}

          {application && !readOnly && (
            <div className="rounded-lg bg-sunken px-3 py-2 text-sm">
              <div className="line-clamp-2 text-ink-2">
                {t("Pour", "For")}{" "}
                <strong className="font-medium text-ink">
                  {application.company}
                </strong>
                {application.position && ` · ${application.position}`}
              </div>
              <button
                type="button"
                className="mt-1 inline-flex items-center gap-1 font-medium text-accent hover:underline"
                onClick={() => {
                  update((d) => ({
                    ...d,
                    ...letterFromApplication(application, d.lang),
                  }));
                  toast(
                    t(
                      "Destinataire, objet et formule repris de la candidature",
                      "Recipient, subject and greeting taken from the application",
                    ),
                  );
                }}
              >
                <Icon name="restore" size="sm" />
                {t(
                  "Reprendre destinataire, objet et formule",
                  "Use recipient, subject and greeting",
                )}
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-ink-2">
              {t(
                "Paragraphes d'autres lettres",
                "Paragraphs from past letters",
              )}
            </h3>
            <span className="text-xs text-ink-3 tabular-nums">
              {paragraphs.length}
            </span>
          </div>
          {paragraphs.length > 0 && (
            <div className="relative">
              <Icon
                name="search"
                size="sm"
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3"
              />
              <Input
                value={query}
                placeholder={t(
                  "Chercher : stage, Excel, motivation…",
                  "Search: internship, Excel, motivation…",
                )}
                className="w-full pl-8"
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          )}
          <p className="text-xs text-ink-3">
            {selectedId
              ? t(
                  "Insérés après le paragraphe sélectionné sur la page.",
                  "Inserted after the paragraph selected on the page.",
                )
              : t(
                  "Insérés à la fin de la lettre.",
                  "Inserted at the end of the letter.",
                )}
          </p>
          {library.length === 0 && (
            <p className="py-4 text-center text-sm text-ink-3">
              {paragraphs.length
                ? t("Aucun paragraphe ne correspond.", "No paragraph matches.")
                : t(
                    "Les paragraphes de vos autres lettres apparaîtront ici.",
                    "Paragraphs from your other letters will show here.",
                  )}
            </p>
          )}
          {library.map((p) => {
            const already = used.has(p.text);
            return (
              <div
                key={p.text}
                className="group rounded-lg border border-line bg-surface p-3 transition-colors hover:border-line-strong"
              >
                <p className="line-clamp-5 text-sm leading-relaxed text-ink-2">
                  {p.text}
                </p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-ink-3">
                    {p.from}
                    {p.lang !== doc.lang &&
                      ` · ${langName(p.lang, uiLang())}`}
                  </span>
                  <Button
                    size="sm"
                    variant={already ? "ghost" : "secondary"}
                    icon={already ? "check" : "plus"}
                    disabled={already || readOnly}
                    onClick={() => {
                      update((d) => insertParagraph(d, p.text, selectedId));
                      toast(
                        t(
                          "Paragraphe ajouté : adaptez-le à cette offre",
                          "Paragraph added: adapt it to this offer",
                        ),
                      );
                    }}
                  >
                    {already
                      ? t("Déjà dans la lettre", "Already in the letter")
                      : t("Insérer", "Insert")}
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
