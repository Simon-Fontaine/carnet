/** Fixed words printed on CVs and letters, per document language. */
import { type BuiltinLang, type Lang, NBSP, primaryLang } from "./text.ts";

export interface DocLabels {
  summary: string;
  present: string;
  colon: string;
  listSeparator: string;
  portfolio: string;
  subject: string;
  greeting: string;
  closing: string;
  letterKind: string;
  placeDate: (place: string, date: string) => string;
}

export const docLabels: Record<BuiltinLang, DocLabels> = {
  fr: {
    summary: "Profil",
    present: "Aujourd'hui",
    colon: `${NBSP}: `,
    listSeparator: `${NBSP}; `,
    portfolio: "Portfolio",
    subject: "Objet",
    greeting: "Madame, Monsieur,",
    closing: "Bien à vous,",
    letterKind: "Lettre de motivation",
    placeDate: (place, date) => (place ? `${place}, le ${date}` : `Le ${date}`),
  },
  en: {
    summary: "Profile",
    present: "Present",
    colon: ": ",
    listSeparator: "; ",
    portfolio: "Portfolio",
    subject: "Subject",
    greeting: "Dear Sir or Madam,",
    closing: "Kind regards,",
    letterKind: "Cover letter",
    placeDate: (place, date) => (place ? `${place}, ${date}` : date),
  },
  nl: {
    summary: "Profiel",
    present: "Heden",
    colon: ": ",
    listSeparator: "; ",
    portfolio: "Portfolio",
    subject: "Onderwerp",
    greeting: "Geachte mevrouw, geachte heer,",
    closing: "Met vriendelijke groeten,",
    letterKind: "Motivatiebrief",
    placeDate: (place, date) => (place ? `${place}, ${date}` : date),
  },
  de: {
    summary: "Profil",
    present: "Heute",
    colon: ": ",
    listSeparator: "; ",
    portfolio: "Portfolio",
    subject: "Betreff",
    greeting: "Sehr geehrte Damen und Herren,",
    closing: "Mit freundlichen Grüßen,",
    letterKind: "Anschreiben",
    placeDate: (place, date) =>
      place ? `${place}, den ${date}` : date,
  },
};

/** Labels for any content language code (falls back cleanly to English). */
export function labelsFor(lang: Lang): DocLabels {
  const base = primaryLang(lang) as BuiltinLang;
  return docLabels[base] ?? docLabels.en;
}
