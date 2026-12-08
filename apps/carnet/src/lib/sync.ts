/**
 * The sync folder (Chrome and Edge, File System Access API): a folder on the
 * visitor's computer, possibly inside OneDrive, Dropbox or iCloud Drive,
 * that receives a copy of everything a moment after each change.
 *
 *   carnet.json                    the data (as in a backup)
 *   fichiers/<sha256><ext>         the files, named by their content
 *   copies/carnet-YYYY-MM-DD.json  the data as it was each day, 30 kept
 *   README.txt
 *
 * The browser remembers the folder but may ask again for permission after a
 * restart; Carnet then offers "Reconnecter" (the browser requires a click).
 * Before writing, Carnet checks that the folder still holds what it last
 * wrote: if another browser or computer changed it, nothing is overwritten
 * and the visitor chooses which version to keep.
 */
import { extensionOf } from "@carnet/core/names";
import { t } from "~/i18n";
import {
  applyIncoming,
  ImportError,
  type Incoming,
  readFolder,
  undoIncoming,
} from "./backup";
import { today } from "./dates";
import { idb } from "./db";
import { getBlob } from "./files";
import { getMeta, loadMeta, setMeta } from "./meta";
import { photoExtForMime, referencedPhotoShas } from "./photos";
import { afterSave, getStore, getStoreStatus, now } from "./store";
import type { Store } from "./types";

type Permission = "granted" | "denied" | "prompt";
type Mode = { mode: "readwrite" };
interface Folder extends FileSystemDirectoryHandle {
  queryPermission?(options: Mode): Promise<Permission>;
  requestPermission?(options: Mode): Promise<Permission>;
}
declare global {
  interface Window {
    showDirectoryPicker?(options?: {
      id?: string;
      mode?: "read" | "readwrite";
      startIn?: string;
    }): Promise<FileSystemDirectoryHandle>;
  }
}

const HANDLE = "sync-folder";
const KEEP_COPIES = 30;
const readwrite: Mode = { mode: "readwrite" };

export const syncSupported = () =>
  typeof window !== "undefined" &&
  typeof window.showDirectoryPicker === "function";

let folder: Folder | null = null;

async function readText(dir: FileSystemDirectoryHandle, name: string) {
  try {
    return await (await (await dir.getFileHandle(name)).getFile()).text();
  } catch (error) {
    if ((error as DOMException)?.name === "NotFoundError") return null;
    throw error;
  }
}

async function writeFile(
  dir: FileSystemDirectoryHandle,
  name: string,
  data: Blob | string,
) {
  const writable = await (
    await dir.getFileHandle(name, { create: true })
  ).createWritable();
  try {
    await writable.write(data);
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => {});
    throw error;
  }
}

/** The `updatedAt` a carnet.json declares; "?" when it can't be read. */
function stampOf(text: string): string {
  try {
    const raw = JSON.parse(text);
    return typeof raw?.updatedAt === "string" ? raw.updatedAt : "?";
  } catch {
    return "?";
  }
}

/** The `version` a carnet.json declares; 0 when it can't be read. */
function versionOf(text: string): number {
  try {
    const raw = JSON.parse(text);
    return typeof raw?.version === "number" ? raw.version : 0;
  } catch {
    return 0;
  }
}

/** Extract referenced 64-hex SHA-256 hashes from raw carnet.json (files + photos). */
function referencedShas(json: string): Set<string> | null {
  try {
    const raw = JSON.parse(json) as {
      files?: unknown;
      photoSha?: unknown;
      snapshots?: Record<string, { photoSha?: unknown }>;
    };
    const shas = new Set<string>();
    const add = (value: unknown) => {
      if (typeof value === "string" && /^[0-9a-f]{64}$/.test(value))
        shas.add(value);
    };
    if (Array.isArray(raw?.files)) {
      for (const entry of raw.files) add((entry as { sha?: unknown })?.sha);
    }
    add(raw?.photoSha);
    if (raw?.snapshots && typeof raw.snapshots === "object") {
      for (const snap of Object.values(raw.snapshots)) add(snap?.photoSha);
    }
    return shas;
  } catch {
    return null;
  }
}

async function readContent(
  dir: FileSystemDirectoryHandle,
  json: string,
): Promise<Incoming> {
  const wanted = referencedShas(json);
  const files: { name: string; data: Uint8Array }[] = [];
  try {
    const sub = await dir.getDirectoryHandle("fichiers");
    for await (const [name, handle] of sub.entries()) {
      if (handle.kind !== "file") continue;
      // Skip orphaned blobs left behind in append-only `fichiers/`.
      const shaPrefix = name.match(/^([0-9a-f]{64})(?:\.|$)/)?.[1];
      if (wanted && shaPrefix && !wanted.has(shaPrefix)) continue;
      files.push({
        name,
        data: new Uint8Array(
          await (
            await (handle as FileSystemFileHandle).getFile()
          ).arrayBuffer(),
        ),
      });
    }
  } catch (error) {
    if ((error as DOMException)?.name !== "NotFoundError") throw error;
  }
  return readFolder(json, files);
}

const readme = [
  "Carnet – dossier de synchronisation",
  "",
  "Carnet copie ici vos données après chaque modification :",
  "carnet.json (vos données), fichiers/ (vos fichiers) et copies/",
  "(vos données telles qu'elles étaient chaque jour, 30 jours).",
  "Ne modifiez pas ces fichiers à la main. Sur un autre ordinateur :",
  "Carnet → Réglages → Choisir un dossier (ce dossier).",
  "",
  "Carnet – sync folder",
  "",
  "Carnet copies your data here after each change: carnet.json (your",
  "data), fichiers/ (your files) and copies/ (your data as it was each",
  "day, 30 days). Don't edit these files by hand. On another computer:",
  "Carnet → Settings → Choose a folder (this folder).",
  "",
].join("\r\n");

function describe(error: unknown): string {
  const name = (error as DOMException)?.name;
  if (name === "NotFoundError") return t("sync.theFolderCantBeFound");
  if (name === "QuotaExceededError") return t("sync.theDiskIsFull");
  if (name === "NoModificationAllowedError" || name === "InvalidStateError")
    return t("sync.aFileInTheFolder");
  return error instanceof Error ? error.message : String(error);
}

async function permission(dir: Folder, ask: boolean): Promise<Permission> {
  if (!dir.queryPermission) return "granted";
  const state = await dir.queryPermission(readwrite);
  if (state === "granted" || !ask || !dir.requestPermission) return state;
  return dir.requestPermission(readwrite);
}

async function prune(copies: FileSystemDirectoryHandle) {
  const names: string[] = [];
  for await (const name of copies.keys())
    if (/^carnet-\d{4}-\d{2}-\d{2}\.json$/.test(name)) names.push(name);
  names.sort();
  for (const name of names.slice(0, Math.max(0, names.length - KEEP_COPIES)))
    await copies.removeEntry(name);
}

async function writeAll(store: Store) {
  if (getStoreStatus().loadIssues) return;
  const dir = folder;
  // Another tab may have written to the folder since: read its stamp too.
  await loadMeta();
  const meta = getMeta();
  if (!dir || meta.syncState === "conflict" || meta.syncState === "off") return;
  try {
    if ((await permission(dir, false)) !== "granted") {
      setMeta({ syncState: "permission" });
      return;
    }
    const current = await readText(dir, "carnet.json");
    const stamp = current === null ? "" : stampOf(current);
    if (
      current !== null &&
      stamp !== meta.syncStamp &&
      stamp !== store.updatedAt
    ) {
      setMeta({ syncState: "conflict" });
      return;
    }
    if (current !== null && stamp === store.updatedAt) {
      setMeta({ syncState: "on", syncError: "", syncStamp: stamp });
      return;
    }
    // Files first: carnet.json never points to a file that isn't there.
    const files = await dir.getDirectoryHandle("fichiers", { create: true });
    const present = new Set<string>();
    for await (const name of files.keys()) present.add(name);
    for (const record of store.files) {
      if (!record.sha) continue;
      const name = `${record.sha}${extensionOf(record.name) || ".bin"}`;
      if (present.has(name)) continue;
      const blob = await getBlob(record.sha);
      if (!blob) continue;
      await writeFile(files, name, blob);
      present.add(name);
    }
    for (const sha of referencedPhotoShas(store)) {
      if ([...present].some((n) => n.startsWith(sha))) continue;
      const blob = await getBlob(sha);
      if (!blob) continue;
      const name = `${sha}${photoExtForMime(blob.type)}`;
      await writeFile(files, name, blob);
      present.add(name);
    }
    const json = JSON.stringify(store, null, 2);
    // The day's first state: a mistake made today can be undone from it.
    const copies = await dir.getDirectoryHandle("copies", { create: true });
    // Before overwriting an older schema version, keep a dedicated non-pruned snapshot.
    const diskVersion = current !== null ? versionOf(current) : 0;
    if (current !== null && diskVersion > 0 && diskVersion < store.version) {
      const preMigration = `carnet-v${diskVersion}-before-v${store.version}-${today()}.json`;
      if ((await readText(copies, preMigration)) === null)
        await writeFile(copies, preMigration, current);
    }
    const copy = `carnet-${today()}.json`;
    if (current !== null && (await readText(copies, copy)) === null) {
      await writeFile(copies, copy, current);
      await prune(copies);
    }
    await writeFile(dir, "carnet.json", json);
    if ((await readText(dir, "README.txt")) === null)
      await writeFile(dir, "README.txt", readme);
    setMeta({
      syncState: "on",
      syncError: "",
      syncStamp: store.updatedAt,
      lastSyncAt: now(),
      lastBackupAt: now(),
    });
  } catch (error) {
    const name = (error as DOMException)?.name;
    if (name === "NotAllowedError" || name === "SecurityError")
      setMeta({ syncState: "permission" });
    else setMeta({ syncState: "error", syncError: describe(error) });
  }
}

let running: Promise<void> | null = null;
let again = false;

/** Copy the current data to the folder now (one copy at a time). */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await writeAll(getStore());
      } while (again);
    } finally {
      running = null;
    }
  })();
  return running;
}

let timer: ReturnType<typeof setTimeout> | undefined;
afterSave.add(() => {
  const state = getMeta().syncState;
  if (!folder || (state !== "on" && state !== "error")) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    void syncNow();
  }, 1500);
});
if (typeof document !== "undefined")
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && timer) {
      clearTimeout(timer);
      timer = undefined;
      void syncNow();
    }
  });

export type Picked =
  | { ok: true; handle: Folder; existing: Incoming | null; stamp: string }
  | { ok: false; reason: string };

/**
 * Ask for a folder. When it already holds Carnet's data (another browser or
 * computer), `existing` is that data: the caller asks which one to keep.
 * Returns null when the visitor cancels.
 */
export async function pickFolder(): Promise<Picked | null> {
  let handle: Folder;
  try {
    handle = (await window.showDirectoryPicker?.({
      id: "carnet",
      mode: "readwrite",
      startIn: "documents",
    })) as Folder;
  } catch (error) {
    if ((error as DOMException)?.name === "AbortError") return null;
    throw error;
  }
  if (!handle) return null;
  const text = await readText(handle, "carnet.json");
  if (text === null) return { ok: true, handle, existing: null, stamp: "" };
  try {
    return {
      ok: true,
      handle,
      existing: await readContent(handle, text),
      stamp: stampOf(text),
    };
  } catch (error) {
    return {
      ok: false,
      reason:
        error instanceof ImportError
          ? error.issues.join(" ")
          : t("sync.thisFoldersContentCantBe"),
    };
  }
}

/**
 * Sync with a picked folder. "folder" takes the data it holds (restoring
 * it); "browser" writes this browser's data into it. Returns the replaced
 * state when the folder's data was taken.
 */
export async function connectFolder(
  picked: Extract<Picked, { ok: true }>,
  keep: "folder" | "browser",
): Promise<Store | null> {
  // The folder's data first: if it can't be taken, the folder isn't marked
  // in step, or the next save would overwrite the data chosen to keep.
  const replaced =
    keep === "folder" && picked.existing
      ? await applyIncoming(picked.existing, {
          updatedAt: picked.stamp || undefined,
          sync: false,
        })
      : null;
  folder = picked.handle;
  await idb.put("meta", HANDLE, picked.handle);
  setMeta({
    syncName: picked.handle.name,
    syncState: "on",
    syncError: "",
    syncStamp: picked.stamp,
  });
  if (!replaced) await syncNow();
  return replaced;
}

/** At start: find the folder again; the browser may want a click first. */
export async function resumeSync() {
  if (!syncSupported()) return;
  const handle = await idb.get<Folder>("meta", HANDLE).catch(() => undefined);
  if (!handle) {
    if (getMeta().syncState !== "off")
      setMeta({ syncState: "off", syncName: "" });
    return;
  }
  folder = handle;
  const state = await permission(handle, false).catch(() => "denied" as const);
  if (state !== "granted") {
    if (getMeta().syncState !== "conflict")
      setMeta({ syncState: "permission" });
    return;
  }
  if (getMeta().syncState === "conflict") return;
  setMeta({ syncState: "on" });
  void syncNow();
}

/** After a click on "Reconnecter". */
export async function reconnect(): Promise<boolean> {
  if (!folder) return false;
  const state = await permission(folder, true).catch(() => "denied" as const);
  if (state !== "granted") return false;
  setMeta({ syncState: "on", syncError: "" });
  await syncNow();
  return true;
}

/** The folder changed elsewhere: take its version (returns the replaced state). */
export async function takeFolderVersion(): Promise<Store> {
  if (!folder) throw new Error(t("sync.noSyncFolder"));
  if ((await permission(folder, true)) !== "granted")
    throw new Error(t("sync.accessDenied"));
  const text = await readText(folder, "carnet.json");
  if (text === null) throw new ImportError([t("sync.theFolderNoLongerHolds")]);
  const incoming = await readContent(folder, text);
  const stamp = stampOf(text);
  setMeta({ syncStamp: stamp, syncState: "on", syncError: "" });
  return applyIncoming(incoming, { updatedAt: stamp, sync: false });
}

/** Undo restoring from the folder without silently overwriting the folder. */
export async function undoFolderRestore(before: Store) {
  clearTimeout(timer);
  timer = undefined;
  setMeta({ syncState: "conflict" });
  await undoIncoming(before, { sync: false });
}

/** The folder changed elsewhere: write this browser's version over it. */
export async function keepBrowserVersion() {
  if (!folder) return;
  if ((await permission(folder, true)) !== "granted") return;
  const text = await readText(folder, "carnet.json");
  setMeta({
    syncStamp: text === null ? "" : stampOf(text),
    syncState: "on",
    syncError: "",
  });
  await syncNow();
}

/** Stop syncing; the folder and its files stay where they are. */
export async function stopSync() {
  folder = null;
  clearTimeout(timer);
  await idb.delete("meta", HANDLE);
  setMeta({ syncName: "", syncState: "off", syncError: "", syncStamp: "" });
}
