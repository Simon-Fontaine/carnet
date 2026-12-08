/**
 * Carnet's data, version 2: one document per visitor, kept in IndexedDB
 * (store.ts) and exported as `carnet.json` (backup.ts). Defined once, as a
 * schema: the types are inferred from it, and everything read goes through
 * `migrateData` + this schema (read-data.ts).
 *
 * Sent documents reference content-addressed entries in `snapshots` (letters
 * keep header-only snapshots), profile photos live by SHA-256 in the `"files"`
 * blob store (`photoSha`), and file ownership is a discriminated union.
 *
 * Dates are strings with a precision: "2026-11-12", "2026-11" (a month) or
 * "2026" (a year), optionally prefixed with "~" for "about" (see dates.ts).
 */
import { DEFAULT_ACCENT, type TextOverride } from "@carnet/core/cv";
import { isSafeLink } from "@carnet/core/format";
import {
  type Profile,
  patterns,
  profileContactSchema,
  profileTextSchema,
  storedProfileSchema,
} from "@carnet/core/profile";
import type { Lang, UiLang } from "@carnet/core/text";
import { z } from "zod";

export type { Lang, Profile, TextOverride, UiLang };

export const DATA_FORMAT = "carnet-data";
export const DATA_VERSION = 2;

/** Canonical slugs for how an application was sent. */
export const channelIds = [
  "company_site",
  "careers_portal",
  "linkedin",
  "indeed",
  "job_board",
  "employment_service",
  "email",
  "temping_agency",
  "agency_site",
  "in_person",
  "other",
] as const;
export type ChannelId = (typeof channelIds)[number];

/** Document colours readable on white: the first favourites. */
export const PRESET_ACCENTS = [
  DEFAULT_ACCENT,
  "#1f4e8c",
  "#1d6b73",
  "#2f6b4f",
  "#8c2f39",
  "#5b3f8c",
];

const s = (max = 20_000) => z.string().max(max).default("");
const hex = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i)
  .toLowerCase();
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/);
const optionalSha = z.union([z.literal(""), sha256Hex]).default("");
const forgivingDate = z
  .union([
    z.literal(""),
    z.string().regex(/^~?\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/),
  ])
  .default("");
const timeHHMM = z
  .union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)])
  .default("");
const safeUrl = z
  .union([
    z.literal(""),
    z
      .string()
      .max(2000)
      .refine((v) => isSafeLink(v)),
  ])
  .default("");
const langCode = z.string().regex(patterns.lang);
const lang = langCode.default("fr");
const textRecord = (max: number) => z.record(langCode, z.string().max(max));

export const applicationKinds = ["offer", "spontaneous", "agency"] as const;
export type ApplicationKind = (typeof applicationKinds)[number];

/** The statuses one can choose (and that are stored). */
export const statuses = [
  "preparing",
  "sent",
  "in_process",
  "on_hold",
  "offer",
  "rejected",
  "withdrawn",
  "undelivered",
] as const;
export type Status = (typeof statuses)[number];

/**
 * What is shown: the stored status, except that an application still "sent"
 * with no answer for too long reads "no response" (see `shownStatus` in
 * insights.ts). "no_response" is never stored.
 */
export type ShownStatus = Status | "no_response";

/** Every shown status, in reading order (lists, report). */
export const shownStatuses: ShownStatus[] = [
  "preparing",
  "sent",
  "in_process",
  "on_hold",
  "offer",
  "rejected",
  "no_response",
  "withdrawn",
  "undelivered",
];

/** Statuses where something may still happen. */
export const openStatuses: ShownStatus[] = [
  "preparing",
  "sent",
  "in_process",
  "on_hold",
  "offer",
];

export const eventKinds = [
  "acknowledged",
  "reply",
  "invitation",
  "interview",
  "test",
  "followup",
  "message",
  "rejection",
  "offer",
  "undelivered",
  "note",
] as const;
export type EventKind = (typeof eventKinds)[number];

/**
 * Events that are an answer from the employer. An acknowledgement of receipt,
 * a reminder one sent or one's own note are not.
 */
export const answerKinds: EventKind[] = [
  "reply",
  "invitation",
  "interview",
  "test",
  "rejection",
  "offer",
];

const event = z.object({
  id,
  date: forgivingDate,
  /** "13:30", or "" */
  time: timeHHMM,
  place: s(300),
  kind: z.enum(eventKinds).default("note"),
  /** One short sentence: the fact. */
  note: s(2000),
});

const nextStep = z.object({ date: forgivingDate, note: s(500) });

/**
 * The offer, read once (by the assistant from its address, or from pasted
 * text) and kept as a short summary the person confirmed.
 */
const offer = z.object({
  missions: z.array(z.string().max(500)).max(30).default([]),
  requirements: z.array(z.string().max(500)).max(30).default([]),
  keywords: z.array(z.string().max(100)).max(60).default([]),
  /** Language of the offer: "fr", "en", "nl"… */
  language: s(20),
  /** "CDI", "CDD 6 mois", "Stage"… as the offer says it. */
  contract: s(200),
  source: z.enum(["url", "text"]).default("text"),
  savedAt: s(40),
});

const application = z.object({
  id,
  company: s(300),
  position: s(300),
  location: s(300),
  contact: s(300),
  kind: z.enum(applicationKinds).default("offer"),
  channel: s(100),
  lang,
  offerUrl: safeUrl,
  reference: s(200),
  /** One or two plain sentences: what the job is. */
  description: s(5000),
  offer: offer.nullable().default(null),
  status: z.enum(statuses).default("preparing"),
  /** Date sent; empty while preparing. */
  appliedOn: forgivingDate,
  /** What comes next; a step without a date or a note is none. */
  next: nextStep
    .nullable()
    .default(null)
    .transform((next) => (next?.date || next?.note ? next : null)),
  /** Private, never printed. */
  notes: s(20_000),
  events: z.array(event).max(500).default([]),
  createdAt: s(40),
  updatedAt: s(40),
});

export type AppEvent = z.infer<typeof event>;
export type NextStep = z.infer<typeof nextStep>;
export type OfferSummary = z.infer<typeof offer>;
export type Application = z.infer<typeof application>;

export const activityKinds = [
  "appointment",
  "session",
  "test",
  "training",
  "contact",
  "event",
  "admin",
  "other",
] as const;
export type ActivityKind = (typeof activityKinds)[number];

/** Kinds where an outcome is expected once the date has passed. */
export const outcomeExpected: ActivityKind[] = [
  "appointment",
  "session",
  "test",
  "contact",
];

const activity = z.object({
  id,
  date: forgivingDate,
  time: timeHHMM,
  place: s(300),
  kind: z.enum(activityKinds).default("other"),
  organisation: s(300),
  title: s(500),
  detail: s(5000),
  outcome: s(2000),
  createdAt: s(40),
  updatedAt: s(40),
});

export type Activity = z.infer<typeof activity>;

/**
 * Deduplicated snapshots stored once in `store.snapshots` and referenced by
 * sent documents via `frozen.snapshotId`. Letters only freeze their header.
 */
const cvSnapshot = z.object({
  kind: z.literal("cv"),
  profile: storedProfileSchema,
  photoSha: optionalSha,
});

const letterSnapshot = z.object({
  kind: z.literal("letter"),
  languages: z.array(langCode).max(12).optional(),
  name: z.string().max(100),
  headline: profileTextSchema,
  contact: profileContactSchema,
});

export const frozenSnapshotSchema = z.discriminatedUnion("kind", [
  cvSnapshot,
  letterSnapshot,
]);
export type FrozenSnapshot = z.infer<typeof frozenSnapshotSchema>;

/** What a sent document was printed with, so it prints the same forever. */
const frozen = z.object({
  snapshotId: id,
  template: z.object({ id: s(40), version: z.number().int().min(1) }),
});

const docBase = {
  id,
  title: s(300),
  lang,
  applicationId: id.nullable().default(null),
  /** The phone number in the header (never on a public CV). */
  showPhone: z.boolean().default(true),
  /** Colour of the name and the headings: each document keeps its own. */
  accent: hex.default(DEFAULT_ACCENT),
  /** Date the document was sent: once set, it is read-only. */
  sentAt: forgivingDate,
  frozen: frozen.nullable().default(null),
  createdAt: s(40),
  updatedAt: s(40),
};

const cv = z.object({
  ...docBase,
  kind: z.literal("cv"),
  /** The profile's photo in the header (CVs only). */
  showPhoto: z.boolean().default(false),
  /** What the CV keeps of the profile, in order (see packages/core/src/cv.ts). */
  sections: z
    .array(
      z.object({
        id,
        on: z.boolean(),
        entries: z
          .array(
            z.object({
              id,
              bullets: z.array(id).max(100).optional(),
              hide: z
                .array(z.enum(["tags", "summary", "place", "period"]))
                .optional(),
            }),
          )
          .max(100)
          .optional(),
      }),
    )
    .max(30)
    .default([]),
  /** Adapted texts, by field key (see packages/core/src/cv.ts). */
  text: z.record(z.string().max(200), textRecord(20_000)).default({}),
});

const paragraph = z.object({ id, text: s(10_000) });

const letter = z.object({
  ...docBase,
  kind: z.literal("letter"),
  /** Header headline, when it differs from the profile's. */
  headline: textRecord(500).default({}),
  /** Lines separated by "\n". */
  recipient: s(2000),
  place: s(200),
  date: forgivingDate,
  subject: s(500),
  greeting: s(300),
  paragraphs: z.array(paragraph).max(50).default([]),
  closing: s(300),
  signature: s(200),
});

const doc = z.discriminatedUnion("kind", [cv, letter]);

export type Frozen = z.infer<typeof frozen>;
export type CvDoc = z.infer<typeof cv>;
export type Paragraph = z.infer<typeof paragraph>;
export type LetterDoc = z.infer<typeof letter>;
export type Doc = z.infer<typeof doc>;

/** Discriminated ownership prevents illegal FK/role combinations on files. */
export const fileOwnerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("library") }),
  z.object({ kind: z.literal("activity"), activityId: id }),
  z.object({
    kind: z.literal("application"),
    applicationId: id,
    role: z.enum(["sent", "evidence"]),
    documentId: id.optional(),
  }),
  z.object({ kind: z.literal("document"), documentId: id }),
]);
export type FileOwner = z.infer<typeof fileOwnerSchema>;

const file = z.object({
  id,
  owner: fileOwnerSchema,
  /** What it is: "CV (FR)", "Lettre de motivation", "Attestation"… */
  label: s(300),
  /** The clean name it leaves Carnet with: "Prenom_Nom_CV_FR.pdf". */
  name: s(300),
  /**
   * SHA-256 of the content (the key of the file in IndexedDB). Empty while
   * the file is still to add: it was sent, the PDF will be added later.
   */
  sha: optionalSha,
  size: z.number().int().min(0).default(0),
  mime: s(200),
  date: forgivingDate,
  createdAt: s(40),
});

export type FileRecord = z.infer<typeof file>;

export const fileApplicationId = (record: FileRecord): string | null =>
  record.owner.kind === "application" ? record.owner.applicationId : null;

export const fileActivityId = (record: FileRecord): string | null =>
  record.owner.kind === "activity" ? record.owner.activityId : null;

export const fileDocumentId = (record: FileRecord): string | null =>
  record.owner.kind === "application"
    ? (record.owner.documentId ?? null)
    : record.owner.kind === "document"
      ? record.owner.documentId
      : null;

export const isLibraryFile = (record: FileRecord): boolean =>
  record.owner.kind === "library";

export const isSentFile = (record: FileRecord): boolean =>
  (record.owner.kind === "application" && record.owner.role === "sent") ||
  record.owner.kind === "document";

export const isEvidenceFile = (record: FileRecord): boolean =>
  (record.owner.kind === "application" && record.owner.role === "evidence") ||
  record.owner.kind === "activity";

/** The header of the job-search report. */
const reportSettings = z.object({
  /** Optional employment service or agency (e.g. Le Forem, France Travail…). */
  organisation: s(200),
  /** The name on the report; the profile's name when empty. */
  name: s(200),
  registration: s(100),
  /** Start of the default period (registration date, for instance). */
  since: forgivingDate,
  /** Second line, e.g. "Bachelier en informatique (2026)". */
  subtitle: s(300),
});

const settings = z.object({
  /** An application without news for this many days suggests a reminder. */
  staleDays: z.number().int().min(1).max(365).default(14),
  /** A sent application with no answer for more than this many days reads "no response". */
  noResponseDays: z.number().int().min(1).max(365).default(30),
  /** Favourite document colours, offered in the editor. */
  accents: z.array(hex).min(1).max(24).default(PRESET_ACCENTS),
  /** The favourite new documents start with (existing ones keep theirs). */
  defaultAccent: hex.default(DEFAULT_ACCENT),
  report: reportSettings.prefault({}),
});

export const dataSchema = z.object({
  format: z.literal(DATA_FORMAT),
  version: z.literal(DATA_VERSION),
  profile: storedProfileSchema,
  /** SHA-256 of the profile photo in IndexedDB ("files") and `fichiers/`. */
  photoSha: optionalSha,
  /** Content-addressed frozen snapshots referenced by sent documents. */
  snapshots: z.record(id, frozenSnapshotSchema).default({}),
  settings: settings.prefault({}),
  applications: z.array(application).max(5000).default([]),
  activities: z.array(activity).max(5000).default([]),
  documents: z.array(doc).max(2000).default([]),
  files: z.array(file).max(20_000).default([]),
  /** True while the store holds the fictional demo data. */
  demo: z.boolean().default(false),
  /** When the person started (onboarding done); empty before. */
  startedAt: s(40),
  updatedAt: s(40),
});

export type Settings = z.infer<typeof settings>;
export type Store = z.infer<typeof dataSchema>;

/** A new visitor's settings: the schema's defaults. */
export const defaultSettings: Settings = settings.parse({});
