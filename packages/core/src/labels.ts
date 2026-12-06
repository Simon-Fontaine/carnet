/** Fixed words printed on CVs and letters, per language. */
import { type Lang, NBSP } from "./text.ts";

export const docLabels = {
  fr: {
    summary: "Profil",
    present: "Aujourd'hui",
    colon: `${NBSP}: `,
    listSeparator: `${NBSP}; `,
    portfolio: "Portfolio",
    subject: "Objet",
    greeting: "Madame, Monsieur,",
    closing: "Bien à vous,",
    placeDate: (place: string, date: string) =>
      place ? `${place}, le ${date}` : `Le ${date}`,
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
    placeDate: (place: string, date: string) =>
      place ? `${place}, ${date}` : date,
  },
} satisfies Record<Lang, unknown>;
