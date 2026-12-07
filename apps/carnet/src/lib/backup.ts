/**
 * Backups: one ZIP with `carnet.json` and every file under a readable path
 * (candidatures/2026-11-25 Acme/…), so a backup is useful even without
 * Carnet. Reading accepts a backup ZIP, a sync folder's content, a
 * `carnet.json` or a profile alone; everything is validated (read-data.ts)
 * before anything is replaced.
 */
import { ascii, shortOrganisation } from "@carnet/core/names";
import {
  PROFILE_FORMAT,
  type Profile,
  parseProfile,
} from "@carnet/core/profile";
import { t, uiLang } from "~/i18n";
import { today } from "./dates";
import { idb } from "./db";
import {
  collectGarbage,
  downloadBlob,
  getBlob,
  putBlobWithSha,
  sha256,
} from "./files";
import { setMeta } from "./meta";
import {
  cachePhotoBlob,
  parsePhotoDataUrl,
  photoExtForMime,
  referencedPhotoShas,
} from "./photos";
import { readData } from "./read-data";
import { stripProfilePhoto } from "./snapshots";
import { flushed, getStore, now, replaceStore } from "./store";
import {
  type FileRecord,
  fileActivityId,
  fileApplicationId,
  isLibraryFile,
  type Store,
} from "./types";
import { unzip, type ZipEntry, ZipError, zip } from "./zip";

const readme = (date: string) =>
  [
    `Carnet – sauvegarde du ${date}`,
    "",
    "carnet.json : vos données (profil, candidatures, démarches, documents).",
    "Les dossiers contiennent vos fichiers, lisibles sans Carnet.",
    "Pour tout retrouver : Carnet → Réglages → Restaurer une sauvegarde.",
    "",
    `Carnet – backup of ${date}`,
    "",
    "carnet.json: your data (profile, applications, activities, documents).",
    "The folders hold your files, readable without Carnet.",
    "To get everything back: Carnet → Settings → Restore a backup.",
    "",
  ].join("\r\n");

/** Where a file goes in the ZIP: by application, activity or kind. */
function folderOf(file: FileRecord, store: Store) {
  const appId = fileApplicationId(file);
  const application = appId
    ? store.applications.find((a) => a.id === appId)
    : undefined;
  if (application)
    return `${t("backup.applications")}/${
      application.appliedOn || t("backup.inPreparation")
    } ${shortOrganisation(application.company) || "?"}`;
  const actId = fileActivityId(file);
  const activity = actId
    ? store.activities.find((a) => a.id === actId)
    : undefined;
  if (activity)
    return `${t("backup.activities")}/${activity.date} ${ascii(activity.title).slice(0, 40)}`;
  return isLibraryFile(file) ? t("backup.attachments") : "documents";
}

/** Characters Windows refuses in a file name. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what Windows refuses
const unsafe = /[<>:"/\\|?*\u0000-\u001f]/g;

export async function buildBackup(store: Store): Promise<Blob> {
  const encoder = new TextEncoder();
  const entries: ZipEntry[] = [
    {
      name: "carnet.json",
      data: encoder.encode(JSON.stringify(store, null, 2)),
    },
    { name: "README.txt", data: encoder.encode(readme(today())) },
  ];
  const used = new Set<string>();
  for (const file of store.files) {
    const blob = file.sha ? await getBlob(file.sha) : undefined;
    if (!blob) continue;
    const folder = folderOf(file, store).replace(unsafe, "-").trim();
    const base = (file.name || `${file.sha.slice(0, 8)}.pdf`).replace(
      unsafe,
      "-",
    );
    let name = `${folder}/${base}`;
    for (let n = 2; used.has(name.toLowerCase()); n++)
      name = `${folder}/${base.replace(/(\.[^.]+)?$/, ` (${n})$1`)}`;
    used.add(name.toLowerCase());
    entries.push({ name, data: new Uint8Array(await blob.arrayBuffer()) });
  }
  const exportedShas = new Set(store.files.map((f) => f.sha).filter(Boolean));
  for (const sha of referencedPhotoShas(store)) {
    if (exportedShas.has(sha)) continue;
    const blob = await getBlob(sha);
    if (!blob) continue;
    entries.push({
      name: `media/${sha}${photoExtForMime(blob.type)}`,
      data: new Uint8Array(await blob.arrayBuffer()),
    });
  }
  return zip(entries);
}

export const backupName = () => `${t("backup.carnetBackup")}_${today()}.zip`;

/** Download a backup of everything; resets the reminder. */
export async function downloadBackup() {
  await flushed();
  downloadBlob(await buildBackup(getStore()), backupName());
  setMeta({ lastBackupAt: now(), backupSnoozedUntil: "" });
}

export class ImportError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(issues[0]);
    this.issues = issues;
  }
}

export type Incoming =
  | {
      kind: "data";
      store: Store;
      /** The files found, by SHA-256. */
      blobs: Map<string, Blob>;
      /** Files the data mentions but that were not found. */
      missing: number;
      notes: string[];
    }
  | { kind: "profile"; profile: Profile };

const notCarnet = () => t("backup.thisFileIsNotA");

function parseJson(data: Uint8Array | string, name: string): unknown {
  try {
    return JSON.parse(
      typeof data === "string" ? data : new TextDecoder().decode(data),
    );
  } catch {
    throw new ImportError([t("backup.isNotValidJson", { name })]);
  }
}

const mimes: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  txt: "text/plain",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** Data plus the files beside it (ZIP entries or a folder's files). */
async function withFiles(
  raw: unknown,
  files: { name: string; data: Uint8Array }[],
): Promise<Incoming> {
  const result = await readData(raw);
  if (!result.ok) throw new ImportError(result.issues);
  const wantedFiles = new Map<string, FileRecord>();
  for (const record of result.store.files)
    if (record.sha) wantedFiles.set(record.sha, record);
  const wantedPhotos = referencedPhotoShas(result.store);
  const blobs = new Map<string, Blob>(result.extractedBlobs);
  for (const file of files) {
    const sha = await sha256(file.data);
    const record = wantedFiles.get(sha);
    const isPhoto = wantedPhotos.has(sha);
    if ((!record && !isPhoto) || blobs.has(sha)) continue;
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    blobs.set(
      sha,
      new Blob([file.data as BlobPart], {
        type: record?.mime || mimes[ext] || "",
      }),
    );
  }
  return {
    kind: "data",
    store: result.store,
    blobs,
    missing: [...wantedFiles.keys()].filter((sha) => !blobs.has(sha)).length,
    notes: result.notes,
  };
}

const isProfile = (value: unknown) =>
  Boolean(value) &&
  typeof value === "object" &&
  (value as Record<string, unknown>).format === PROFILE_FORMAT;

function profileIncoming(raw: unknown): Incoming {
  const result = parseProfile(raw, uiLang());
  if (!result.ok)
    throw new ImportError(
      result.newerVersion ? [t("backup.thisProfileComesFromA")] : result.issues,
    );
  return {
    kind: "profile",
    profile: result.profile,
  };
}

/** The shortest path ending with `name` (a backup zipped again inside a folder). */
function find(entries: ZipEntry[], name: string) {
  return entries
    .filter((e) => e.name === name || e.name.endsWith(`/${name}`))
    .sort((a, b) => a.name.length - b.name.length)[0];
}

/** Read a file chosen by the visitor: a backup ZIP or a JSON. Throws ImportError. */
export async function readIncoming(file: File): Promise<Incoming> {
  if (file.size > 2_000_000_000)
    throw new ImportError([t("backup.thisFileIsTooLarge")]);
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  if (!isZip) {
    if (file.size > 50_000_000) throw new ImportError([notCarnet()]);
    const raw = parseJson(await file.text(), file.name);
    return isProfile(raw) ? profileIncoming(raw) : withFiles(raw, []);
  }
  let entries: ZipEntry[];
  try {
    entries = await unzip(await file.arrayBuffer());
  } catch (error) {
    if (error instanceof ZipError) {
      const messages: Record<typeof error.code, string> = {
        compression: t("backup.thisArchiveUsesACompression"),
        encrypted: t("backup.thisArchiveIsEncrypted"),
        zip64: t("backup.thisArchiveUsesZip64"),
        "too-large": t("backup.thisArchiveIsTooLarge"),
        "not-a-zip": t("backup.thisArchiveIsDamaged"),
        damaged: t("backup.thisArchiveIsDamaged"),
      };
      throw new ImportError([messages[error.code]]);
    }
    throw new ImportError([t("backup.thisArchiveIsDamaged")]);
  }
  const data = find(entries, "carnet.json");
  const profile = find(entries, "profile.json");
  if (!data) {
    if (profile)
      return profileIncoming(parseJson(profile.data, "profile.json"));
    throw new ImportError([notCarnet()]);
  }
  return withFiles(
    parseJson(data.data, "carnet.json"),
    entries.filter((e) => e !== data),
  );
}

/** Read what a sync folder holds (sync.ts lists it). */
export function readFolder(
  json: string,
  files: { name: string; data: Uint8Array }[],
): Promise<Incoming> {
  return withFiles(parseJson(json, "carnet.json"), files);
}

/**
 * Replace the data with what was read. Returns the state it replaced, so the
 * caller can offer to undo (its files stay until Carnet next starts).
 */
export async function applyIncoming(
  incoming: Incoming,
  options: { updatedAt?: string; sync?: boolean } = {},
): Promise<Store> {
  const before = getStore();
  if (incoming.kind === "profile") {
    let photoSha = "";
    if (incoming.profile.photo) {
      const parsed = parsePhotoDataUrl(incoming.profile.photo);
      if (parsed) {
        photoSha = await sha256(parsed.bytes);
        const blob = new Blob([parsed.bytes as BlobPart], {
          type: parsed.mime,
        });
        await putBlobWithSha(photoSha, blob);
        cachePhotoBlob(photoSha, blob);
      }
    }
    await replaceStore(
      {
        ...before,
        profile: { ...stripProfilePhoto(incoming.profile), updated: now() },
        photoSha,
        startedAt: before.startedAt || now(),
        demo: false,
      },
      options,
    );
    return before;
  }
  for (const [sha, blob] of incoming.blobs) await putBlobWithSha(sha, blob);
  const store = structuredClone(incoming.store);
  // A file that wasn't found is "to add" again rather than a broken link.
  for (const record of store.files)
    if (record.sha && !incoming.blobs.has(record.sha)) {
      if (await getBlob(record.sha)) continue;
      record.sha = "";
      record.size = 0;
    }
  if (store.photoSha && !incoming.blobs.has(store.photoSha)) {
    if (!(await getBlob(store.photoSha))) store.photoSha = "";
  }
  await replaceStore(
    { ...store, startedAt: store.startedAt || now() },
    options,
  );
  // Clear cached context fingerprints on stored conversations so the assistant
  // re-reads the restored dataset cleanly on its next turn.
  for (const id of await idb.keys("chats").catch(() => [] as string[])) {
    const chat = await idb
      .get<Record<string, unknown>>("chats", id)
      .catch(() => undefined);
    if (chat && typeof chat === "object")
      await idb.put("chats", id, { ...chat, sent: {} }).catch(() => {});
  }
  return before;
}

/** Put back the state an import replaced, then forget unused files. */
export async function undoIncoming(
  before: Store,
  options: { sync?: boolean } = {},
) {
  await replaceStore(before, {
    updatedAt: before.updatedAt,
    sync: options.sync,
  });
  void collectGarbage(before);
}
