/**
 * Reading Carnet's data, from IndexedDB or a `carnet.json` (a backup, the
 * sync folder), through its schema (types.ts): unknown fields are dropped,
 * missing ones get their defaults, wrong types are refused. The profile inside
 * is checked by the shared schema (packages/core).
 */
import {
  issueMessages,
  issuesOf,
  type Profile,
  parseProfile,
} from "@carnet/core/profile";
import { t, uiLang } from "~/i18n";
import { DATA_FORMAT, DATA_VERSION, dataSchema, type Store } from "./types";

export type ReadResult =
  | { ok: true; store: Store; notes: string[] }
  | { ok: false; issues: string[] };

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** A profile from a file, checked; an incomplete one (no name yet) is accepted. */
function checkProfile(value: unknown): Profile | string[] {
  if (!isObject(value))
    return [t("readData.theProfileIsMissing")];
  const named = { ...value, name: value.name || "?" };
  const result = parseProfile(named, uiLang());
  if (!result.ok) return result.issues;
  return {
    ...result.profile,
    name: typeof value.name === "string" ? value.name : "",
  };
}

/** Carnet's data from IndexedDB or a file, checked and complete. */
export function readData(raw: unknown): ReadResult {
  if (!isObject(raw) || raw.format !== DATA_FORMAT)
    return {
      ok: false,
      issues: [
        t("readData.thisFileIsNotA"),
      ],
    };
  if (typeof raw.version === "number" && raw.version > DATA_VERSION)
    return {
      ok: false,
      issues: [
        t("readData.thisFileComesFromA"),
      ],
    };

  const lang = uiLang();
  const parsed = dataSchema.safeParse(raw, { error: issueMessages(lang) });
  if (!parsed.success)
    return { ok: false, issues: issuesOf(parsed.error, lang).slice(0, 8) };
  const profile = checkProfile(parsed.data.profile);
  if (Array.isArray(profile)) return { ok: false, issues: profile };

  const notes: string[] = [];
  const data = parsed.data;
  const documents = data.documents.map((doc) => {
    if (!doc.frozen) return doc;
    const frozenProfile = checkProfile(doc.frozen.profile);
    if (Array.isArray(frozenProfile)) {
      notes.push(
        t("readData.willShowWithTheCurrent", { title: doc.title }),
      );
      return { ...doc, frozen: null };
    }
    return { ...doc, frozen: { ...doc.frozen, profile: frozenProfile } };
  });
  // The favourites hold each colour once, the default among them.
  const { accents, defaultAccent } = data.settings;
  const unique = [...new Set(accents)];
  const settings = {
    ...data.settings,
    accents: unique.includes(defaultAccent)
      ? unique
      : [defaultAccent, ...unique],
  };
  return {
    ok: true,
    store: {
      ...data,
      profile,
      settings,
      documents,
      updatedAt: data.updatedAt || new Date().toISOString(),
    },
    notes,
  };
}
