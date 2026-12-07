/**
 * Reading and writing profiles: validation and the few helpers both apps need.
 * The format itself is in schema.ts.
 */
import type { z } from "zod";
import { migrateProfile } from "./migrate.ts";
import {
  type Entry,
  PROFILE_FORMAT,
  PROFILE_VERSION,
  type Profile,
  patterns,
  profileSchema,
  type Section,
  type SkillGroup,
} from "./schema.ts";
import {
  type Lang,
  primaryLang,
  type Text,
  typeset,
  type UiLang,
} from "./text.ts";

export { migrateProfile } from "./migrate.ts";
export * from "./schema.ts";

export type ParseResult =
  | { ok: true; profile: Profile }
  | { ok: false; issues: string[]; newerVersion?: number };

type Say = (fr: string, en: string) => string;

const kinds: Record<string, [string, string]> = {
  string: ["un texte", "text"],
  number: ["un nombre", "a number"],
  int: ["un nombre entier", "a whole number"],
  boolean: ["vrai ou faux", "true or false"],
  array: ["une liste", "a list"],
  object: ["un objet", "an object"],
};

const formats: [RegExp, [string, string]][] = [
  [
    patterns.url,
    ["adresse web attendue (https://…)", "expected a web address (https://…)"],
  ],
  [
    patterns.date,
    [
      "date attendue, comme 2026 ou 2026-02",
      "expected a date like 2026 or 2026-02",
    ],
  ],
  [
    patterns.id,
    [
      "identifiant invalide (lettres, chiffres, - et _)",
      "invalid id (letters, digits, - and _)",
    ],
  ],
  [
    patterns.lang,
    [
      "code de langue invalide (ex. fr, en, nl, de)",
      "invalid language code (e.g. fr, en, nl, de)",
    ],
  ],
  [
    patterns.photo,
    ["photo JPEG, PNG ou WebP attendue", "expected a JPEG, PNG or WebP photo"],
  ],
];

const quote = (value: unknown, lang: UiLang) =>
  lang === "fr" ? `« ${String(value)} »` : `"${String(value)}"`;

function message(issue: z.core.$ZodRawIssue, say: Say, lang: UiLang): string {
  if (
    (issue.code === "invalid_type" || issue.code === "invalid_union") &&
    issue.input === undefined
  )
    return say("manquant", "missing");
  switch (issue.code) {
    case "invalid_type": {
      const kind = kinds[issue.expected];
      return kind
        ? say(`doit être ${kind[0]}`, `must be ${kind[1]}`)
        : say("type inattendu", "unexpected type");
    }
    case "too_big": {
      const max = Number(issue.maximum);
      if (issue.origin === "string")
        return say(`${max} caractères au plus`, `${max} characters at most`);
      if (issue.origin === "array")
        return say(`${max} éléments au plus`, `${max} items at most`);
      return say(`${max} au plus`, `${max} at most`);
    }
    case "too_small": {
      const min = Number(issue.minimum);
      if (min === 1 && (issue.origin === "string" || issue.origin === "array"))
        return say("ne peut pas être vide", "can't be empty");
      if (issue.origin === "string")
        return say(`au moins ${min} caractères`, `at least ${min} characters`);
      if (issue.origin === "array")
        return say(`au moins ${min} éléments`, `at least ${min} items`);
      return say(`au moins ${min}`, `at least ${min}`);
    }
    case "invalid_format": {
      const known = formats.find(([re]) => String(re) === issue.pattern);
      if (known) return say(...known[1]);
      if (issue.format === "date" || issue.format === "datetime")
        return say("date invalide", "invalid date");
      return say("format invalide", "invalid format");
    }
    case "invalid_value": {
      const values = issue.values.map((v) => quote(v, lang));
      if (values.length === 1)
        return say(`doit être ${values[0]}`, `must be ${values[0]}`);
      const list =
        values.slice(0, 8).join(", ") + (values.length > 8 ? "…" : "");
      return say(
        `doit être l'une de ces valeurs : ${list}`,
        `must be one of: ${list}`,
      );
    }
    case "unrecognized_keys": {
      const keys = issue.keys.map((k) => quote(k, lang)).join(", ");
      return issue.keys.length > 1
        ? say(`champs inconnus ${keys}`, `unknown fields ${keys}`)
        : say(`champ inconnu ${keys}`, `unknown field ${keys}`);
    }
    default:
      return say("valeur invalide", "invalid value");
  }
}

/**
 * Zod's messages, said plainly in French or English. Passed to each parse
 * (`safeParse(value, { error: issueMessages(lang) })`), since zod's own are
 * English and technical.
 */
export function issueMessages(lang: UiLang): z.core.$ZodErrorMap {
  const say: Say = (fr, en) => typeset(lang === "fr" ? fr : en, lang);
  return (issue) => message(issue, say, lang);
}

/** Human-readable problems, one per line: "sections › 2 › title : …". */
export function issuesOf(error: z.ZodError, lang: UiLang): string[] {
  return error.issues.slice(0, 12).map((issue) => {
    const where = issue.path.map(String).join(" › ");
    if (!where) return issue.message;
    return typeset(
      `${where}${lang === "fr" ? " :" : ":"} ${issue.message}`,
      lang,
    );
  });
}

/**
 * Validate a profile read from a file or pasted by someone. A later version
 * than this code knows is refused with a clear reason, never guessed at.
 */
export function parseProfile(value: unknown, lang: UiLang = "en"): ParseResult {
  const newer = newerVersion(value);
  if (newer)
    return {
      ok: false,
      issues: [
        lang === "fr"
          ? typeset(
              `La version ${newer} du format est plus récente que cette application.`,
              lang,
            )
          : `Version ${newer} of the format is newer than this app's.`,
      ],
      newerVersion: newer,
    };
  const { data } = migrateProfile(value);
  const result = profileSchema.safeParse(data, {
    error: issueMessages(lang),
  });
  if (!result.success)
    return { ok: false, issues: issuesOf(result.error, lang) };
  return { ok: true, profile: result.data };
}

function newerVersion(value: unknown): number | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { format, version } = value as Record<string, unknown>;
  return format === PROFILE_FORMAT &&
    typeof version === "number" &&
    version > PROFILE_VERSION
    ? version
    : undefined;
}

/** The profile without what must stay private (the phone number). */
export function publicProfile(profile: Profile): Profile {
  const { phone: _phone, ...contact } = profile.contact;
  return { ...profile, contact };
}

const defaultSections: Record<string, [string, string, string]> = {
  fr: ["Expérience professionnelle", "Formation", "Compétences et langues"],
  en: ["Work Experience", "Education", "Skills and Languages"],
  nl: ["Werkervaring", "Opleiding", "Vaardigheden en talen"],
  de: ["Berufserfahrung", "Ausbildung", "Fähigkeiten und Sprachen"],
};

export function emptyProfile(lang: Lang): Profile {
  const titles = defaultSections[primaryLang(lang)] ?? defaultSections.en;
  const word = (text: string): Text => ({ [lang]: text });
  return {
    format: PROFILE_FORMAT,
    version: PROFILE_VERSION,
    languages: [lang],
    name: "",
    headline: "",
    contact: { links: [] },
    sections: [
      {
        id: "experience",
        kind: "entries",
        title: word(titles[0]),
        entries: [],
      },
      {
        id: "education",
        kind: "entries",
        title: word(titles[1]),
        entries: [],
      },
      {
        id: "skills",
        kind: "skills",
        title: word(titles[2]),
        groups: [],
      },
    ],
  };
}

/**
 * Languages actively maintained in this profile: `profile.languages` when set,
 * otherwise inferred from the language keys used across its localized texts.
 */
export function profileLanguages(
  profile: Profile,
  fallback: Lang = "fr",
): Lang[] {
  if (profile.languages?.length) return [...new Set(profile.languages)];
  const found = new Set<Lang>();
  const visit = (text: Text | undefined) => {
    if (!text || typeof text === "string") return;
    for (const [k, v] of Object.entries(text)) if (v) found.add(k);
  };
  visit(profile.headline);
  visit(profile.summary);
  visit(profile.contact.location?.city);
  visit(profile.contact.location?.country);
  for (const section of profile.sections) {
    visit(section.title);
    if (section.kind === "text") visit(section.text);
    if (section.kind === "skills")
      for (const group of section.groups) {
        visit(group.name);
        group.items.forEach(visit);
      }
    if (section.kind === "entries")
      for (const entry of section.entries) {
        visit(entry.title);
        visit(entry.subtitle);
        visit(entry.note);
        visit(entry.summary);
        visit(entry.location?.city);
        visit(entry.location?.country);
        for (const h of entry.highlights ?? []) visit(h.text);
      }
  }
  return found.size ? [...found] : [fallback];
}

export function findSection(profile: Profile, id: string): Section | undefined {
  return profile.sections.find((s) => s.id === id);
}

export function entriesOf(profile: Profile, id: string): Entry[] {
  const section = findSection(profile, id);
  return section?.kind === "entries" ? section.entries : [];
}

export function groupsOf(profile: Profile, id: string): SkillGroup[] {
  const section = findSection(profile, id);
  return section?.kind === "skills" ? section.groups : [];
}

const ID_HEAD = "abcdefghijklmnopqrstuvwxyz";
const ID_BODY = "abcdefghijklmnopqrstuvwxyz0123456789";

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

/** A new collision-safe id that none of `taken` uses: "k7m2p9q4". */
export function newId(taken: Iterable<string> = []): string {
  const used = new Set(taken);
  for (;;) {
    const bytes = randomBytes(8);
    let id = ID_HEAD[bytes[0] % ID_HEAD.length];
    for (let i = 1; i < bytes.length; i++)
      id += ID_BODY[bytes[i] % ID_BODY.length];
    if (!used.has(id)) return id;
  }
}
