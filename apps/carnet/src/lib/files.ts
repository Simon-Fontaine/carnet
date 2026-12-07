/**
 * Files (attachments, sent PDFs, proofs) live in IndexedDB under their
 * SHA-256, written once and never modified. The store's FileRecords point to
 * them; blobs no record uses are removed when Carnet starts.
 */
import { t } from "~/i18n";
import { idb, OVERVIEW } from "./db";
import { referencedPhotoShas } from "./photos";
import type { FileRecord, Store } from "./types";

const missingFile = () => new Error(t("files.thisFileIsNoLonger"));

export async function sha256(data: ArrayBuffer | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data as BufferSource);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Keep a file whose SHA-256 was already verified (avoids re-hashing on import). */
export async function putBlobWithSha(sha: string, blob: Blob): Promise<void> {
  if (!/^[0-9a-f]{64}$/.test(sha)) return;
  const existing = await idb.get<Blob>("files", sha);
  if (!existing) await idb.put("files", sha, blob);
}

/** Keep a file; returns its hash and size. */
export async function putBlob(
  file: Blob,
): Promise<{ sha: string; size: number }> {
  const data = await file.arrayBuffer();
  const sha = await sha256(data);
  await putBlobWithSha(sha, new Blob([data], { type: file.type }));
  return { sha, size: data.byteLength };
}

export async function getBlob(sha: string): Promise<Blob | undefined> {
  if (!/^[0-9a-f]{64}$/.test(sha)) return undefined;
  return idb.get<Blob>("files", sha);
}

/** Types the browser may show in a tab; anything else is downloaded. */
const viewable = /^(application\/pdf|image\/(png|jpeg|webp|gif)|text\/plain)$/;

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function downloadBlob(blob: Blob, name: string) {
  save(blob, name);
}

export async function downloadFile(record: FileRecord) {
  const blob = await getBlob(record.sha);
  if (!blob) throw missingFile();
  save(blob, record.name);
}

/** Open a PDF or a picture in a new tab; download anything else. */
export async function openFile(record: FileRecord) {
  const blob = await getBlob(record.sha);
  if (!blob) throw missingFile();
  const type = record.mime || blob.type;
  if (!viewable.test(type)) return save(blob, record.name);
  const url = URL.createObjectURL(new Blob([blob], { type }));
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
}

/**
 * At start-up: file contents no record points to any more, and the
 * assistant conversations of deleted documents (an undo, within the
 * session, still finds them).
 */
export async function collectGarbage(store: Store) {
  const used = new Set([
    ...store.files.map((f) => f.sha).filter(Boolean),
    ...referencedPhotoShas(store),
  ]);
  for (const sha of await idb.keys("files"))
    if (!used.has(sha)) await idb.delete("files", sha);
  const kept = new Set([OVERVIEW, ...store.documents.map((d) => d.id)]);
  for (const id of await idb.keys("chats"))
    if (!kept.has(id)) await idb.delete("chats", id);
}
