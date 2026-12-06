/** Cover letters: what a new letter takes from its application. */
import { labelsFor } from "@carnet/core/labels";
import { primaryLang } from "@carnet/core/text";
import { t } from "~/i18n";
import type { Application, Lang } from "./types";

/** "Mme Dupont (RH)" → "Madame Dupont,"; otherwise the language's default greeting. */
export function greetingFor(contact: string, lang: Lang): string {
  const name = contact.replace(/\(.*?\)/g, "").trim();
  const base = primaryLang(lang);
  if (base === "fr") {
    const m = /^(mme|madame)\.?\s+(.+)$/i.exec(name);
    if (m) return `Madame ${m[2]},`;
    const h = /^(m\.|monsieur)\s*(.+)$/i.exec(name);
    if (h) return `Monsieur ${h[2]},`;
  } else if (base === "nl") {
    const m = /^(mevr|mevrouw|mw|mme|madame|ms|mrs)\.?\s+(.+)$/i.exec(name);
    if (m) return `Geachte mevrouw ${m[2]},`;
    const h = /^(dhr|de heer|mhr|mr|m\.|monsieur)\.?\s*(.+)$/i.exec(name);
    if (h) return `Geachte heer ${h[2]},`;
  } else if (base === "de") {
    const m = /^(frau|fr|mme|madame|ms|mrs)\.?\s+(.+)$/i.exec(name);
    if (m) return `Sehr geehrte Frau ${m[2]},`;
    const h = /^(herr|hr|mr|m\.|monsieur)\.?\s*(.+)$/i.exec(name);
    if (h) return `Sehr geehrter Herr ${h[2]},`;
  } else if (base === "en") {
    const m = /^(ms|mrs|mme|madame)\.?\s+(.+)$/i.exec(name);
    if (m) return `Dear Ms ${m[2]},`;
    const h = /^(mr|m\.|monsieur)\.?\s*(.+)$/i.exec(name);
    if (h) return `Dear Mr ${h[2]},`;
  }
  return labelsFor(lang).greeting;
}

export function subjectFor(application: Application | null, lang: Lang) {
  const position = application?.position.trim();
  const base = primaryLang(lang);
  if (application?.kind === "spontaneous" || !position) {
    if (base === "fr") return "Candidature spontanée";
    if (base === "nl") return "Spontane sollicitatie";
    if (base === "de") return "Initiativbewerbung";
    return "Unsolicited application";
  }
  if (base === "fr") return `Candidature au poste de ${position}`;
  if (base === "nl") return `Sollicitatie voor de functie van ${position}`;
  if (base === "de") return `Bewerbung als ${position}`;
  return `Application for the ${position} position`;
}

export function recipientFor(application: Application | null, lang: Lang = "fr") {
  if (!application) return "";
  const contact = application.contact.replace(/\(.*?\)/g, "").trim();
  const full =
    primaryLang(lang) === "fr"
      ? contact
          .replace(/^mme\.?\s+/i, "Madame ")
          .replace(/^m\.\s*/i, "Monsieur ")
      : contact;
  return [full, application.company, application.location]
    .filter(Boolean)
    .join("\n");
}

/** The parts of a letter that come from its application. */
export function letterFromApplication(
  application: Application | null,
  lang: Lang,
) {
  return {
    recipient: recipientFor(application, lang),
    subject: subjectFor(application, lang),
    greeting: greetingFor(application?.contact ?? "", lang),
  };
}

/** "CV – Acme", "Lettre – Acme", "Nouveau CV". */
export function docTitle(
  kind: "cv" | "letter",
  application: Application | null,
) {
  const what = kind === "cv" ? "CV" : t("Lettre", "Letter");
  if (application) return `${what} – ${application.company}`;
  return kind === "cv"
    ? t("Nouveau CV", "New CV")
    : t("Nouvelle lettre", "New letter");
}
