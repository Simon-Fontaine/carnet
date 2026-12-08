/**
 * The profile format, version 1: the contract between Carnet (where a person
 * keeps their profile) and anything that reads an exported profile (this
 * repository's portfolio, for one). Defined once here: the TypeScript types,
 * the validation of every import and the JSON Schema
 * (`profile.schema.json`, `npm run schema`) all come from it.
 *
 * Documented in packages/core/README.md.
 */
import { z } from "zod";
import { LANG_CODE_RE } from "./text.ts";

export const PROFILE_FORMAT = "carnet-profile";
export const PROFILE_VERSION = 1;

/** The formats values must match; profile.ts names them in its messages. */
export const patterns = {
  id: /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/,
  lang: LANG_CODE_RE,
  /** Web pages only: never `javascript:` or `data:`. */
  url: /^https?:\/\/[^\s]+$/i,
  date: /^\d{4}(-(0[1-9]|1[0-2]))?$/,
  photo: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/,
};

const langCode = z
  .string()
  .regex(patterns.lang)
  .describe('BCP-47 language code, e.g. "fr", "en", "nl", "de".');

export const profileTextSchema = z
  .union([z.string().max(4000), z.record(langCode, z.string().max(4000))])
  .describe(
    'The same text in every language ("Java"), or one per language ({ "fr": "Projets", "en": "Projects", "nl": "Projecten" }).',
  );
const text = profileTextSchema;

const id = z
  .string()
  .regex(patterns.id)
  .describe("Stable identifier, unique among its siblings.");

const webUrl = z.string().max(500).regex(patterns.url);

const dateValue = z
  .string()
  .regex(patterns.date)
  .describe('"2026" (a year) or "2026-02" (a month).');

const period = z.strictObject({
  start: dateValue,
  end: z
    .union([dateValue, z.literal("present")])
    .optional()
    .describe('Omit for a single date; "present" for something ongoing.'),
});

const shortText = z.union([
  z.string().max(80),
  z.record(langCode, z.string().max(80)),
]);

const place = z.strictObject({
  city: shortText,
  country: text.optional(),
});

const link = z.strictObject({
  label: z.string().min(1).max(60),
  url: webUrl,
});

const highlight = z.strictObject({ id, text });

const entry = z.strictObject({
  id,
  title: text.describe("Job title, degree, project name…"),
  subtitle: text
    .optional()
    .describe("Organisation or school, shown in italics."),
  note: text
    .optional()
    .describe('Context after the title, e.g. "Projet de fin d\'études".'),
  url: webUrl
    .optional()
    .describe(
      "Linked from the subtitle, or from the title when there is none.",
    ),
  repository: webUrl.optional().describe("Source code, for projects."),
  period: period.optional(),
  location: place.optional(),
  summary: text.optional(),
  tags: z
    .array(z.string().max(60))
    .max(40)
    .optional()
    .describe("Tools or technologies."),
  highlights: z.array(highlight).max(30).optional(),
});

const skillGroup = z.strictObject({
  id,
  name: text,
  items: z.array(text).max(60),
});

const section = z.discriminatedUnion("kind", [
  z.strictObject({
    id,
    kind: z.literal("entries"),
    title: text,
    entries: z.array(entry).max(60),
  }),
  z.strictObject({
    id,
    kind: z.literal("skills"),
    title: text,
    groups: z.array(skillGroup).max(30),
  }),
  z.strictObject({
    id,
    kind: z.literal("text"),
    title: text,
    text,
  }),
]);

export const profileContactSchema = z.strictObject({
  email: z.string().max(200).optional(),
  phone: z
    .string()
    .max(40)
    .optional()
    .describe("Private: left out of public exports."),
  location: place.optional(),
  website: webUrl.optional(),
  links: z.array(link).max(10).optional(),
});

export const profileSchema = z.strictObject({
  $schema: z.string().max(200).optional(),
  format: z.literal(PROFILE_FORMAT),
  version: z.literal(PROFILE_VERSION),
  updated: z
    .string()
    .max(40)
    .optional()
    .describe("When the profile last changed (ISO 8601)."),
  languages: z
    .array(langCode)
    .max(12)
    .optional()
    .describe("Languages actively maintained in this profile."),
  name: z.string().min(1).max(100),
  headline: text,
  summary: text.optional(),
  contact: profileContactSchema,
  photo: z
    .string()
    .max(600_000)
    .regex(patterns.photo)
    .optional()
    .describe("A small square picture, as a data: URL."),
  sections: z.array(section).max(20),
});

/** Profile inside Carnet's local store: allows an empty name before onboarding finishes. */
export const storedProfileSchema = profileSchema.extend({
  name: z.string().max(100),
});

export type ProfileText = z.infer<typeof text>;
export type Period = z.infer<typeof period>;
export type Place = z.infer<typeof place>;
export type Link = z.infer<typeof link>;
export type Highlight = z.infer<typeof highlight>;
export type Entry = z.infer<typeof entry>;
export type SkillGroup = z.infer<typeof skillGroup>;
export type Section = z.infer<typeof section>;
export type EntriesSection = Extract<Section, { kind: "entries" }>;
export type SkillsSection = Extract<Section, { kind: "skills" }>;
export type TextSection = Extract<Section, { kind: "text" }>;
export type Profile = z.infer<typeof profileSchema>;

/** The JSON Schema of the format, for other tools. */
export function profileJsonSchema() {
  return z.toJSONSchema(profileSchema, { target: "draft-2020-12" });
}
