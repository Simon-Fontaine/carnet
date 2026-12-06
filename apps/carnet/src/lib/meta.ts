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

export async function loadMeta() {
  const saved = await idb.get<Partial<Meta>>("meta", "meta");
  meta = { ...defaults, ...(saved ?? {}) };
  for (const listener of listeners) listener();
}

onBroadcast((message) => {
  if (message.type === "meta") {
    writing = writing.then(() => loadMeta()).catch(() => {});
  }
});

export function getMeta(): Meta {
  return meta;
}

export function setMeta(patch: Partial<Meta>) {
  meta = { ...meta, ...patch };
  const snapshot = meta;
  for (const listener of listeners) listener();
  writing = writing
    .then(async () => {
      await idb.put("meta", "meta", snapshot);
      broadcast({ type: "meta" });
    })
    .catch(() => {});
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
