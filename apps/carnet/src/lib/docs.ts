/**
 * CVs and letters: new ones, what they print with, their file names.
 * Each document has its own colour; a sent one references a content-addressed
 * snapshot in `store.snapshots` so it prints the same forever without
 * duplicating the profile on every document.
 */
import { type CvView, defaultLayout, resolveCv } from "@carnet/core/cv";
import { labelsFor } from "@carnet/core/labels";
import { type LetterView, resolveLetter } from "@carnet/core/letter";
import { cvFileName, letterFileName } from "@carnet/core/names";
import type { Profile } from "@carnet/core/profile";
import { tr } from "@carnet/core/text";
import { uiLang } from "~/i18n";
import { today } from "./dates";
import { docTitle, letterFromApplication } from "./letter";
import { resolvePhotoUrl } from "./photos";
import { docProfile, freezeDocument, type ProfileSource } from "./snapshots";
import { newId, now } from "./store";
import type { Application, CvDoc, Doc, Lang, LetterDoc, Store } from "./types";

export { docProfile, freezeDocument };

type Source = Pick<Store, "profile" | "photoSha" | "snapshots" | "settings">;

/** The profile and options a document prints with. */
export function docSource(doc: Doc, store: ProfileSource) {
  const { profile, photoSha } = docProfile(doc, store);
  return {
    profile,
    photoSha,
    options: {
      phone: doc.showPhone ? profile.contact.phone : undefined,
      photo:
        doc.kind === "cv" && doc.showPhoto
          ? (resolvePhotoUrl(photoSha) ?? false)
          : false,
      accent: doc.accent,
    },
  };
}

export function cvView(
  doc: CvDoc,
  store: Source,
  lang: Lang = doc.lang,
): CvView {
  const { profile, options } = docSource(doc, store);
  return resolveCv(doc, profile, lang, options);
}

export function letterView(doc: LetterDoc, store: Source): LetterView {
  const { profile, options } = docSource(doc, store);
  return resolveLetter(doc, profile, options);
}

export function newCv({
  profile,
  accent,
  from,
  application,
  lang,
  title,
}: {
  profile: Profile;
  /** The default colour; a copy keeps the colour of its model. */
  accent: string;
  from?: CvDoc | null;
  application?: Application | null;
  lang?: Lang;
  title?: string;
}): CvDoc {
  const stamp = now();
  return {
    id: newId(),
    kind: "cv",
    title: title || docTitle("cv", application ?? null),
    lang: lang ?? application?.lang ?? from?.lang ?? uiLang(),
    applicationId: application?.id ?? null,
    showPhone: from?.showPhone ?? true,
    showPhoto: from?.showPhoto ?? false,
    accent: from?.accent ?? accent,
    sentAt: "",
    frozen: null,
    sections: from
      ? structuredClone(from.sections)
      : defaultLayout(profile).sections,
    text: from ? structuredClone(from.text) : {},
    createdAt: stamp,
    updatedAt: stamp,
  };
}

export function newLetter(
  profile: Profile,
  {
    accent,
    from,
    application,
    lang,
    title,
  }: {
    /** The default colour; a copy keeps the colour of its model. */
    accent: string;
    from?: LetterDoc | null;
    application?: Application | null;
    lang?: Lang;
    title?: string;
  },
): LetterDoc {
  const language = lang ?? application?.lang ?? from?.lang ?? uiLang();
  const prefill = letterFromApplication(application ?? null, language);
  const stamp = now();
  const sameLang = from && from.lang === language;
  return {
    id: newId(),
    kind: "letter",
    title: title?.trim() || docTitle("letter", application ?? null),
    lang: language,
    applicationId: application?.id ?? null,
    showPhone: from?.showPhone ?? true,
    accent: from?.accent ?? accent,
    sentAt: "",
    frozen: null,
    headline: from ? { ...from.headline } : {},
    recipient: application ? prefill.recipient : (from?.recipient ?? ""),
    place: tr(profile.contact.location?.city, language),
    date: today(),
    subject: application || !from ? prefill.subject : from.subject,
    greeting: application || !sameLang ? prefill.greeting : from.greeting,
    paragraphs: from
      ? from.paragraphs.map((p) => ({ id: newId(), text: p.text }))
      : [{ id: newId(), text: "" }],
    closing: sameLang ? from.closing : labelsFor(language).closing,
    signature: "",
    createdAt: stamp,
    updatedAt: stamp,
  };
}

/** The file name a document leaves Carnet with: "Prenom_Nom_CV_FR.pdf". */
export function pdfName(
  doc: Doc,
  profile: Profile,
  application: Application | null,
  lang: Lang = doc.lang,
) {
  return doc.kind === "cv"
    ? cvFileName(profile.name, lang)
    : letterFileName(profile.name, lang, application?.company ?? "");
}
