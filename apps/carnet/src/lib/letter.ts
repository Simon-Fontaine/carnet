/** Cover letters: what a new letter takes from its application. */
import { docLabels } from "@carnet/core/labels";
import { t } from "~/i18n";
import type { Application, Lang } from "./types";

/** "Mme Dupont (RH)" → "Madame Dupont,"; otherwise the usual greeting. */
export function greetingFor(contact: string, lang: Lang): string {
  const name = contact.replace(/\(.*?\)/g, "").trim();
  if (lang === "fr") {
    const m = /^(mme|madame)\.?\s+(.+)$/i.exec(name);
    if (m) return `Madame ${m[2]},`;
    const h = /^(m\.|monsieur)\s*(.+)$/i.exec(name);
    if (h) return `Monsieur ${h[2]},`;
  } else {
    const m = /^(ms|mrs|mme|madame)\.?\s+(.+)$/i.exec(name);
    if (m) return `Dear Ms ${m[2]},`;
    const h = /^(mr|m\.|monsieur)\.?\s*(.+)$/i.exec(name);
    if (h) return `Dear Mr ${h[2]},`;
  }
  return docLabels[lang].greeting;
}

export function subjectFor(application: Application | null, lang: Lang) {
  const position = application?.position.trim();
  if (application?.kind === "spontaneous" || !position)
    return lang === "fr" ? "Candidature spontanée" : "Unsolicited application";
  return lang === "fr"
    ? `Candidature au poste de ${position}`
    : `Application for the ${position} position`;
}

export function recipientFor(application: Application | null) {
  if (!application) return "";
  const contact = application.contact.replace(/\(.*?\)/g, "").trim();
  const full = contact
    .replace(/^mme\.?\s+/i, "Madame ")
    .replace(/^m\.\s*/i, "Monsieur ");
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
    recipient: recipientFor(application),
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
