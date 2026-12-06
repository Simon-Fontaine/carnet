/**
 * Common CV/profile section presets shared between the Profile editor and the
 * CV editor's "Add section or entry" dialog.
 */
import type { ProfileText, Section } from "@carnet/core/profile";
import type { BuiltinLang, Lang } from "@carnet/core/text";
import type { StringKey } from "~/i18n";

export interface SectionPreset {
  id: string;
  kind: Section["kind"];
  name: StringKey;
  /** Default document section heading in built-in content languages. */
  titles: Record<BuiltinLang, string>;
  /** Profile editor: label of the "+ Add" button in this section. */
  add?: StringKey;
  /** Profile editor: field labels tailored to this section's entries. */
  labels?: {
    title: StringKey;
    subtitle: StringKey;
    note?: StringKey;
  };
  /** Profile editor: show the source-code repository field on entries. */
  repository?: boolean;
  /** Profile editor: labels for skill groups in this section. */
  group?: { name: StringKey; items: StringKey };
}

export const sectionPresets: SectionPreset[] = [
  {
    id: "experience",
    kind: "entries",
    name: "preset.experience.name",
    titles: {
      fr: "Expérience professionnelle",
      en: "Work Experience",
      nl: "Werkervaring",
      de: "Berufserfahrung",
    },
    add: "preset.experience.add",
    labels: {
      title: "preset.experience.title",
      subtitle: "preset.experience.subtitle",
    },
  },
  {
    id: "education",
    kind: "entries",
    name: "preset.education.name",
    titles: {
      fr: "Formation",
      en: "Education",
      nl: "Opleiding",
      de: "Ausbildung",
    },
    add: "preset.education.add",
    labels: {
      title: "preset.education.title",
      subtitle: "preset.education.subtitle",
    },
  },
  {
    id: "projects",
    kind: "entries",
    name: "preset.projects.name",
    titles: {
      fr: "Projets",
      en: "Projects",
      nl: "Projecten",
      de: "Projekte",
    },
    add: "preset.projects.add",
    labels: {
      title: "preset.projects.title",
      subtitle: "preset.projects.subtitle",
      note: "preset.projects.note",
    },
    repository: true,
  },
  {
    id: "volunteering",
    kind: "entries",
    name: "preset.volunteering.name",
    titles: {
      fr: "Bénévolat",
      en: "Volunteering",
      nl: "Vrijwilligerswerk",
      de: "Ehrenamt",
    },
    add: "preset.volunteering.add",
    labels: {
      title: "preset.volunteering.title",
      subtitle: "preset.volunteering.subtitle",
    },
  },
  {
    id: "certifications",
    kind: "entries",
    name: "preset.certifications.name",
    titles: {
      fr: "Certifications",
      en: "Certifications",
      nl: "Certificaten",
      de: "Zertifikate",
    },
    add: "preset.certifications.add",
    labels: {
      title: "preset.certifications.title",
      subtitle: "preset.certifications.subtitle",
    },
  },
  {
    id: "skills",
    kind: "skills",
    name: "preset.skills.name",
    titles: {
      fr: "Compétences",
      en: "Skills",
      nl: "Vaardigheden",
      de: "Kompetenzen",
    },
    group: {
      name: "preset.skills.groupName",
      items: "preset.skills.groupItems",
    },
  },
  {
    id: "languages",
    kind: "skills",
    name: "preset.languages.name",
    titles: {
      fr: "Langues",
      en: "Languages",
      nl: "Talen",
      de: "Sprachen",
    },
    add: "preset.languages.add",
    group: {
      name: "preset.languages.groupName",
      items: "preset.languages.groupItems",
    },
  },
  {
    id: "interests",
    kind: "text",
    name: "preset.interests.name",
    titles: {
      fr: "Centres d'intérêt",
      en: "Interests",
      nl: "Interesses",
      de: "Interessen",
    },
  },
];

/** Build a localized section title map covering the profile's active languages. */
export function presetTitle(
  preset: SectionPreset,
  languages: readonly Lang[],
): ProfileText {
  const out: Record<string, string> = {};
  for (const lang of languages) {
    const known = preset.titles[lang as BuiltinLang];
    if (known) out[lang] = known;
  }
  return Object.keys(out).length > 0 ? out : { en: preset.titles.en };
}

export const presetOf = (section: Section) =>
  sectionPresets.find(
    (p) =>
      p.kind === section.kind &&
      (section.id === p.id || section.id.startsWith(`${p.id}-`)),
  );
