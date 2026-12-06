/**
 * The website's content: Simon's profile, exported from Carnet in the shared
 * format (`profile.json`, see packages/core/README.md), what only the website
 * needs (`site.json`: the personal note, the featured projects and their
 * pictures, the public CV's selection) and the interface text (`ui.ts`).
 *
 * `profile.json` is checked against the format when the site is built: an
 * invalid file, one with a phone number, or one without an e-mail address
 * or a website stops the build.
 */

import type { CvLayout } from "@carnet/core/cv";
import { groupsOf, type Profile, profileSchema } from "@carnet/core/profile";
import { type Text, tr, typeset } from "@carnet/core/text";
import data from "@/content/profile.json";
import siteData from "@/content/site.json";
import { uiText } from "@/content/ui";
import type { Locale } from "@/i18n/config";

/** What only the website shows, next to the profile. */
export interface Site {
  /** A short personal note in the first person, after the summary. */
  about: Text;
  /** One-line availability status (top of the page, social preview image). */
  availability: Text;
  /** A few key technologies, shown on the social preview image. */
  mainStack: string[];
  /** How the website presents each project, by its id in the profile. */
  projects: Record<
    string,
    {
      /**
       * A full write-up (the story beside the facts). The other projects are
       * compact entries below.
       */
      featured?: boolean;
      /** Logo or icon of a compact entry, path relative to `public/`. */
      image?: { src: string; alt: Text };
      /**
       * Screenshots of a featured project, one file per language: 16:10 PNG
       * or WebP in `public/images/projects/`. Without them, it is text only.
       */
      screenshots?: { src: Text; alt: Text }[];
    }
  >;
  /** The public CV: which sections, entries and bullets (see /[locale]/cv). */
  cv: CvLayout;
}

export const profile: Profile = profileSchema.parse(data);
const { email, phone, website } = profile.contact;
if (phone) throw new Error("profile.json must not contain a phone number.");
if (!email || !website)
  throw new Error("profile.json needs an e-mail address and a website.");

/** Where visitors write, and the site's own address. */
export const contact = { email, website };

export const site = siteData as Site;

/** The other profiles the website links to, each with its logo. */
export type Social = "github" | "linkedin";

/** Everything a page shows, in one language. */
export function getContent(locale: Locale) {
  /** A text of the profile as shown: in this language, French spacing in French. */
  const say = (text: Text | undefined) => typeset(tr(text, locale), locale);
  // "Informaticien junior | Développement logiciel, données et systèmes"
  const [role, ...specialties] = say(profile.headline)
    .split("|")
    .map((part) => part.trim());
  const groups = groupsOf(profile, "skills");
  return {
    locale,
    profile,
    site,
    say,
    t: uiText(locale),
    email: contact.email,
    /** The role alone, where the title must be short; then the specialties. */
    headline: { role, specialties: specialties.join(", ") },
    /** The skill groups; spoken languages are listed apart. */
    skills: groups.filter((group) => group.id !== "languages"),
    /** "Anglais – C1, évalué par …" → name and level. */
    languages: (
      groups.find((group) => group.id === "languages")?.items ?? []
    ).map((item) => {
      const [name, ...level] = say(item).split(" – ");
      return { name, level: level.join(" – ") };
    }),
    social: (profile.contact.links ?? []).map((link) => ({
      ...link,
      id: (/linkedin\./i.test(link.url) ? "linkedin" : "github") as Social,
    })),
  };
}

export type Content = ReturnType<typeof getContent>;
