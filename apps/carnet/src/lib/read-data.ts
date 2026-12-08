/**
 * Reading Carnet's data, from IndexedDB or a `carnet.json` (a backup, the
 * sync folder), through `migrateData` + `dataSchema` (types.ts): v1 payloads
 * upgrade cleanly to v2, unknown fields are dropped, missing ones get defaults,
 * and wrong types or newer versions are refused.
 */
import { issueMessages, issuesOf } from "@carnet/core/profile";
import { t, uiLang } from "~/i18n";
import { migrateData } from "./migrate";
import { pruneSnapshots, stripProfilePhoto } from "./snapshots";
import { DATA_FORMAT, DATA_VERSION, dataSchema, type Store } from "./types";

export type ReadResult =
  | {
      ok: true;
      store: Store;
      /** Blobs extracted from inline base64 photos during v1 → v2 migration. */
      extractedBlobs: Map<string, Blob>;
      notes: string[];
      migratedFrom?: number;
    }
  | { ok: false; issues: string[] };

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Carnet's data from IndexedDB or a file, migrated, checked and complete. */
export async function readData(raw: unknown): Promise<ReadResult> {
  if (!isObject(raw) || raw.format !== DATA_FORMAT)
    return {
      ok: false,
      issues: [t("readData.thisFileIsNotA")],
    };
  if (typeof raw.version === "number" && raw.version > DATA_VERSION)
    return {
      ok: false,
      issues: [t("readData.thisFileComesFromA")],
    };

  const migrated = await migrateData(raw);
  const lang = uiLang();
  const parsed = dataSchema.safeParse(migrated.data, {
    error: issueMessages(lang),
  });
  if (!parsed.success)
    return { ok: false, issues: issuesOf(parsed.error, lang).slice(0, 8) };

  const notes = [...migrated.notes];
  const data = parsed.data;
  const appIds = new Set(data.applications.map((a) => a.id));
  const actIds = new Set(data.activities.map((a) => a.id));
  const docIds = new Set(data.documents.map((d) => d.id));

  // Verify every frozen document points to an existing snapshot and valid application.
  const documents = data.documents.map((doc) => {
    const applicationId =
      doc.applicationId && appIds.has(doc.applicationId)
        ? doc.applicationId
        : null;
    if (!doc.frozen)
      return applicationId === doc.applicationId
        ? doc
        : { ...doc, applicationId };
    if (!data.snapshots[doc.frozen.snapshotId]) {
      notes.push(t("readData.willShowWithTheCurrent", { title: doc.title }));
      return { ...doc, applicationId, frozen: null };
    }
    return applicationId === doc.applicationId
      ? doc
      : { ...doc, applicationId };
  });

  // Preserve files safely if their parent was removed in an external edit.
  const files = data.files.map((file) => {
    if (file.owner.kind === "application") {
      if (!appIds.has(file.owner.applicationId))
        return { ...file, owner: { kind: "library" as const } };
      if (file.owner.documentId && !docIds.has(file.owner.documentId)) {
        const { documentId: _d, ...rest } = file.owner;
        return { ...file, owner: rest };
      }
      return file;
    }
    if (file.owner.kind === "activity" && !actIds.has(file.owner.activityId))
      return { ...file, owner: { kind: "library" as const } };
    if (file.owner.kind === "document" && !docIds.has(file.owner.documentId))
      return { ...file, owner: { kind: "library" as const } };
    return file;
  });

  const snapshots = { ...data.snapshots };
  pruneSnapshots({ documents, snapshots });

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
      profile: stripProfilePhoto(data.profile),
      snapshots,
      settings,
      documents,
      files,
      updatedAt: data.updatedAt || new Date().toISOString(),
    },
    extractedBlobs: migrated.extractedBlobs,
    notes,
    migratedFrom: migrated.migratedFrom,
  };
}
