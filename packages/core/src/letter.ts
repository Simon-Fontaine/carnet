/** Cover letters: the content of a letter and what its page shows. */
import {
  type CvOptions,
  DEFAULT_ACCENT,
  type Field,
  type HeaderView,
  headerOf,
  type TextOverride,
} from "./cv.ts";
import { letterDate } from "./format.ts";
import { labelsFor } from "./labels.ts";
import type { Profile } from "./schema.ts";
import { type Lang, tr } from "./text.ts";

export interface Paragraph {
  id: string;
  text: string;
}

export interface LetterContent {
  lang: Lang;
  /** Header headline, when it differs from the profile's. */
  headline: TextOverride;
  /** Lines separated by "\n". */
  recipient: string;
  place: string;
  /** "2026-11-12" */
  date: string;
  subject: string;
  greeting: string;
  paragraphs: Paragraph[];
  closing: string;
  /** Empty: the profile's name. */
  signature: string;
}

export interface LetterView {
  lang: Lang;
  header: HeaderView;
  recipient: string;
  placeDate: string;
  subjectLabel: string;
  subject: string;
  greeting: string;
  paragraphs: Paragraph[];
  closing: string;
  signature: string;
  accent: string;
}

export function resolveLetter(
  letter: LetterContent,
  profile: Profile,
  options: CvOptions = {},
): LetterView {
  const lang = letter.lang;
  const labels = labelsFor(lang);
  const base = tr(profile.headline, lang);
  const own = letter.headline[lang];
  const headline: Field = {
    key: "headline",
    base,
    value: own ?? base,
    adapted: own !== undefined && own !== base,
  };
  return {
    lang,
    header: headerOf(profile, lang, headline, options),
    recipient: letter.recipient,
    placeDate: letter.date
      ? labels.placeDate(letter.place, letterDate(letter.date, lang))
      : letter.place,
    subjectLabel: labels.subject,
    subject: letter.subject,
    greeting: letter.greeting,
    paragraphs: letter.paragraphs,
    closing: letter.closing,
    signature: letter.signature || profile.name,
    accent: options.accent || DEFAULT_ACCENT,
  };
}
