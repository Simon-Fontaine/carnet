/**
 * File names: every file that leaves Carnet (PDF, attachment, backup) gets a
 * clean, predictable name built from the person's own name.
 *
 *   Prenom_Nom_CV_FR.pdf
 *   Prenom_Nom_Lettre_de_motivation_Acme.pdf / …_Cover_Letter_Acme_Europe.pdf
 *   Prenom_Nom_Evaluation_de_stage.pdf
 *   Prenom_Nom_Releve_recherche_emploi_2026-08-04_2026-12-02.pdf
 */
import { type Lang, primaryLang } from "./text.ts";

/** "Évaluation de stage" → "Evaluation_de_stage": no accents, "_" for spaces. */
export function ascii(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "");
}

const LEGAL_FORMS =
  /(^|\s)(s\.?\s?a\.?|s\.?r\.?l\.?|sprl|scrl|snc|nv|bv|bvba|vzw|a\.?s\.?b\.?l\.?|aisbl|ltd\.?|llc|inc\.?|gmbh|ag|sas|sarl|plc|s\.?p\.?a\.?)(?=\s|$)/gi;
const SMALL_WORDS = new Set([
  "de",
  "du",
  "des",
  "la",
  "le",
  "les",
  "aux",
  "au",
  "et",
  "en",
  "of",
  "the",
  "and",
  "for",
  "van",
  "het",
  "een",
  "voor",
  "der",
  "die",
  "das",
  "und",
  "fur",
  "von",
]);

/**
 * A short, readable organisation name for file names: without legal form,
 * at most about 24 characters, never ending on a small word.
 * "Association Européenne de Soutien aux Jeunes asbl" → "Association_Europeenne".
 */
export function shortOrganisation(name: string) {
  const words = name
    .replace(LEGAL_FORMS, " ")
    .replace(/[()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const kept: string[] = [];
  for (const word of words) {
    if (kept.length && [...kept, word].join(" ").length > 24) break;
    kept.push(word);
  }
  while (
    kept.length > 1 &&
    SMALL_WORDS.has(kept[kept.length - 1].toLowerCase())
  )
    kept.pop();
  return ascii(kept.join(" "));
}

const person = (name: string) => ascii(name) || "Document";

export function cvFileName(name: string, lang: Lang) {
  return `${person(name)}_CV_${lang.toUpperCase()}.pdf`;
}

const letterKindByLang: Record<string, string> = {
  fr: "Lettre_de_motivation",
  en: "Cover_Letter",
  nl: "Motivatiebrief",
  de: "Anschreiben",
};

export function letterFileName(name: string, lang: Lang, organisation = "") {
  const kind = letterKindByLang[primaryLang(lang)] ?? "Cover_Letter";
  const org = organisation ? `_${shortOrganisation(organisation)}` : "";
  return `${person(name)}_${kind}${org}.pdf`;
}

/** "Évaluation de stage" + ".pdf" → "Prenom_Nom_Evaluation_de_stage.pdf". */
export function attachmentFileName(
  name: string,
  label: string,
  extension: string,
) {
  const ext = /^\.[a-z0-9]{1,8}$/i.test(extension)
    ? extension.toLowerCase()
    : "";
  return `${person(name)}_${ascii(label) || "Document"}${ext}`;
}

/** "Prenom_Nom_Releve_recherche_emploi_2026-08-04_2026-12-02.xlsx" */
export function reportFileName(
  name: string,
  kind: string,
  from: string,
  to: string,
  ext: "pdf" | "xlsx",
) {
  return `${person(name)}_${ascii(kind)}_${from}_${to}.${ext}`;
}

/** The name without its extension: also the PDF's title. */
export function stem(fileName: string) {
  return fileName.replace(/\.[a-z0-9]{1,8}$/i, "");
}

/** "Evaluation.PDF" → ".pdf"; "" when the name has no extension. */
export function extensionOf(fileName: string) {
  return /\.[a-z0-9]{1,8}$/i.exec(fileName)?.[0].toLowerCase() ?? "";
}
