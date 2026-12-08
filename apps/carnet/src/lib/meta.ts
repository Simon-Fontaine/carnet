/**
 * Small facts about this browser's copy of Carnet, kept in IndexedDB beside
 * the data: when it was last backed up, the sync folder, persistence.
 */
import { useSyncExternalStore } from "react";
import { broadcast, idb, onBroadcast } from "./db";

export interface Meta {
  /** Last ZIP export or sync (ISO); empty: never. */
  lastBackupAt: string;
  /** "Remind me later" until this date. */
  backupSnoozedUntil: string;
  /** Name of the sync folder, empty when there is none. */
  syncName: string;
  /**
   * on: copying; permission: the browser needs a click to allow it again;
   * conflict: the folder changed elsewhere (another device or browser).
   */
  syncState: "off" | "on" | "permission" | "conflict" | "error";
  lastSyncAt: string;
  /** `updatedAt` of the data last written to (or read from) the folder. */
  syncStamp: string;
  syncError: string;
  /** navigator.storage.persist(): null before asking. */
  persisted: boolean | null;
  /** The print guide was shown once. */
  printGuideSeen: boolean;
}

const defaults: Meta = {
  lastBackupAt: "",
  backupSnoozedUntil: "",
  syncName: "",
  syncState: "off",
  lastSyncAt: "",
  syncStamp: "",
  syncError: "",
  persisted: null,
  printGuideSeen: false,
};

let meta: Meta = { ...defaults };
let writing: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

async function readMeta(): Promise<void> {
  const saved = await idb.get<Partial<Meta>>("meta", "meta");
  meta = { ...defaults, ...(saved ?? {}) };
  for (const listener of listeners) listener();
}

/**
 * Reload meta from IndexedDB after any pending local write finishes, so
 * callers like `sync.ts` never observe a stale pre-write snapshot.
 */
export function loadMeta(): Promise<void> {
  const done = writing.then(() => readMeta());
  writing = done.catch(() => {});
  return done;
}

onBroadcast((message) => {
  if (message.type === "meta") {
    writing = writing.then(() => readMeta()).catch(() => {});
  }
});

export function getMeta(): Meta {
  return meta;
}

export function setMeta(patch: Partial<Meta>) {
  meta = { ...meta, ...patch };
  for (const listener of listeners) listener();
  // Only what changed here: another tab may have changed the rest since.
  writing = writing
    .then(async () => {
      await idb.update<Partial<Meta>>("meta", "meta", (saved) => ({
        ...defaults,
        ...saved,
        ...patch,
      }));
      broadcast({ type: "meta" });
    })
    .catch((error) => {
      console.error("[carnet] meta save failed", error);
    });
}

export function useMeta(): Meta {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => meta,
  );
}

/** Ask the browser not to clear Carnet's storage when space runs low. */
export async function askPersistence(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  const already = await navigator.storage.persisted();
  const granted = already || (await navigator.storage.persist());
  setMeta({ persisted: granted });
  return granted;
}
