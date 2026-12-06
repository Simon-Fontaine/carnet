/**
 * Where the public CVs live. They are printed from the CV page (/fr/cv,
 * /en/cv), which renders the profile with the shared template, and committed;
 * scripts/check-cv.ts checks them before every build.
 */
import type { Locale } from "../i18n/config";

/** Folder (inside `public/`) that holds the published CVs. */
export const CV_PUBLIC_DIR = "cv";

/** Base file name of the published CV (the language suffix is added). */
export const PUBLISHED_CV_NAME = "Simon_Fontaine_CV";

/** "Simon_Fontaine_CV_FR.pdf" */
export function cvFileName(locale: Locale) {
  return `${PUBLISHED_CV_NAME}_${locale.toUpperCase()}.pdf`;
}

/** Public URL of the CV PDF for a language, e.g. "/cv/Simon_Fontaine_CV_FR.pdf". */
export function cvHref(locale: Locale) {
  return `/${CV_PUBLIC_DIR}/${cvFileName(locale)}`;
}

/** Public URL of the CV preview page, e.g. "/fr/cv". */
export function cvPageHref(locale: Locale) {
  return `/${locale}/cv`;
}
