/**
 * Common CV/profile section presets shared between the Profile editor and the
 * CV editor's "Add section or entry" dialog.
 */
import type { Section } from "@carnet/core/profile";
import type { Pair } from "~/i18n";

export interface SectionPreset {
  id: string;
  kind: Section["kind"];
  name: Pair;
  /** Profile editor: label of the "+ Add" button in this section. */
  add?: Pair;
  /** Profile editor: field labels tailored to this section's entries. */
  labels?: {
    title: Pair;
    subtitle: Pair;
    note?: Pair;
  };
  /** Profile editor: show the source-code repository field on entries. */
  repository?: boolean;
  /** Profile editor: labels for skill groups in this section. */
  group?: { name: Pair; items: Pair };
}

export const sectionPresets: SectionPreset[] = [
  {
    id: "experience",
    kind: "entries",
    name: { fr: "Expérience professionnelle", en: "Work Experience" },
    add: { fr: "Ajouter une expérience", en: "Add an experience" },
    labels: {
      title: { fr: "Poste", en: "Job title" },
      subtitle: { fr: "Employeur", en: "Employer" },
    },
  },
  {
    id: "education",
    kind: "entries",
    name: { fr: "Formation", en: "Education" },
    add: { fr: "Ajouter une formation", en: "Add a course" },
    labels: {
      title: { fr: "Diplôme ou formation", en: "Degree or course" },
      subtitle: { fr: "École ou organisme", en: "School or provider" },
    },
  },
  {
    id: "projects",
    kind: "entries",
    name: { fr: "Projets", en: "Projects" },
    add: { fr: "Ajouter un projet", en: "Add a project" },
    labels: {
      title: { fr: "Nom du projet", en: "Project name" },
      subtitle: {
        fr: "Cadre (entreprise, cours…)",
        en: "Setting (company, course…)",
      },
      note: { fr: "Contexte", en: "Context" },
    },
    repository: true,
  },
  {
    id: "volunteering",
    kind: "entries",
    name: { fr: "Bénévolat", en: "Volunteering" },
    add: { fr: "Ajouter un engagement", en: "Add a role" },
    labels: {
      title: { fr: "Rôle", en: "Role" },
      subtitle: { fr: "Association", en: "Organisation" },
    },
  },
  {
    id: "certifications",
    kind: "entries",
    name: { fr: "Certifications", en: "Certifications" },
    add: { fr: "Ajouter une certification", en: "Add a certification" },
    labels: {
      title: { fr: "Certification", en: "Certification" },
      subtitle: { fr: "Délivrée par", en: "Issued by" },
    },
  },
  {
    id: "skills",
    kind: "skills",
    name: { fr: "Compétences", en: "Skills" },
    group: {
      name: { fr: "Nom du groupe", en: "Group name" },
      items: { fr: "Éléments", en: "Items" },
    },
  },
  {
    id: "languages",
    kind: "skills",
    name: { fr: "Langues", en: "Languages" },
    add: { fr: "Ajouter une langue", en: "Add a language" },
    group: {
      name: { fr: "Langue", en: "Language" },
      items: { fr: "Niveau, certificat…", en: "Level, certificate…" },
    },
  },
  {
    id: "interests",
    kind: "text",
    name: { fr: "Centres d'intérêt", en: "Interests" },
  },
];

export const presetOf = (section: Section) =>
  sectionPresets.find(
    (p) =>
      p.kind === section.kind &&
      (section.id === p.id || section.id.startsWith(`${p.id}-`)),
  );
