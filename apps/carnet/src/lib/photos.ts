/**
 * Content-addressed profile photos: binary blobs live once in IndexedDB
 * ("files") and in `fichiers/<sha><ext>`, while Carnet keeps only their
 * SHA-256 in JSON. A tiny in-memory Object URL cache lets CvPaper, DocThumb
 * and PhotoField render photos synchronously without embedding base64 in state.
 */
import { useSyncExternalStore } from "react";
import { getBlob } from "./files";
import type { Store } from "./types";

const urls = new Map<string, string>();
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export function photoExtForMime(mime: string): string {
  return MIME_TO_EXT[mime.toLowerCase()] ?? ".jpg";
}

/** Decode a `data:image/(jpeg|png|webp);base64,...` string into raw bytes + MIME. */
export function parsePhotoDataUrl(
  dataUrl: string,
): { bytes: Uint8Array; mime: string } | null {
  const match =
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  const mime = match[1];
  const raw = atob(match[2]);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return { bytes, mime };
}

/** Encode a photo blob back to a `data:` URL (for standalone `profile.json` export). */
export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const mime =
    blob.type && MIME_TO_EXT[blob.type.toLowerCase()]
      ? blob.type.toLowerCase()
      : "image/jpeg";
  return `data:${mime};base64,${btoa(binary)}`;
}

/** Collect every photo SHA referenced by the active profile or frozen CV snapshots. */
export function referencedPhotoShas(
  store: Pick<Store, "photoSha" | "snapshots">,
): Set<string> {
  const shas = new Set<string>();
  if (store.photoSha) shas.add(store.photoSha);
  for (const snap of Object.values(store.snapshots)) {
    if (snap.kind === "cv" && snap.photoSha) shas.add(snap.photoSha);
  }
  return shas;
}

/** Cache a newly uploaded or migrated photo blob immediately for synchronous render. */
export function cachePhotoBlob(sha: string, blob: Blob): string {
  const existing = urls.get(sha);
  if (existing) return existing;
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function")
    return "";
  const url = URL.createObjectURL(blob);
  urls.set(sha, url);
  emit();
  return url;
}

/** Load every photo referenced by `store` from IndexedDB into the URL cache. */
export async function hydratePhotos(
  store: Pick<Store, "photoSha" | "snapshots">,
): Promise<void> {
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function")
    return;
  const needed = referencedPhotoShas(store);
  // A photo cached while this runs (just uploaded) belongs to a newer store.
  const known = new Set(urls.keys());
  let changed = false;
  for (const sha of needed) {
    if (urls.has(sha)) continue;
    const blob = await getBlob(sha).catch(() => undefined);
    if (!blob || urls.has(sha)) continue;
    urls.set(sha, URL.createObjectURL(blob));
    changed = true;
  }
  // Release cached Object URLs no longer referenced by the current store.
  for (const [sha, url] of urls) {
    if (needed.has(sha) || !known.has(sha)) continue;
    URL.revokeObjectURL(url);
    urls.delete(sha);
    changed = true;
  }
  if (changed) emit();
}

/** Synchronous lookup used by `docSource` / `CvPaper` / `DocThumb`. */
export function resolvePhotoUrl(sha: string): string | undefined {
  return sha ? urls.get(sha) : undefined;
}

/** Reactive lookup for components rendering the current profile photo. */
export function usePhotoUrl(sha: string): string | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (sha ? urls.get(sha) : undefined),
  );
}
