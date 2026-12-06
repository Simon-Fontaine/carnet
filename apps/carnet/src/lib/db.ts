/**
 * IndexedDB, promised. One database per origin (so per visitor's browser):
 *
 *   data     "store" → the whole Store (types.ts)
 *   files    SHA-256 → Blob (attachments, sent PDFs, proofs)
 *   chats    document id, or OVERVIEW → a conversation with the assistant
 *   secrets  provider → API key (never exported, never synced)
 *   meta     small facts: sync folder handle, last backup…
 */
import { t } from "~/i18n";

/** The key of the conversation beside every page: no document id has an "@". */
export const OVERVIEW = "@carnet";

export type StoreName = "data" | "files" | "chats" | "secrets" | "meta";

const channel =
  typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel("carnet");

export type ChannelMessage =
  | { type: "changed"; at: string }
  | { type: "meta" }
  | { type: "chats"; id: string }
  | { type: "erased" };

export function broadcast(message: ChannelMessage) {
  channel?.postMessage(message);
}

export function onBroadcast(listener: (message: ChannelMessage) => void) {
  if (!channel) return () => {};
  const handler = (event: MessageEvent) => {
    if (event.data && typeof event.data.type === "string")
      listener(event.data as ChannelMessage);
  };
  channel.addEventListener("message", handler);
  return () => channel.removeEventListener("message", handler);
}

const NAME = "carnet";
const VERSION = 1;
let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of ["data", "files", "chats", "secrets", "meta"])
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab upgrades the database: let it.
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      opening = null;
      reject(request.error);
    };
    request.onblocked = () => {
      opening = null;
      reject(
        new Error(
          t(
            "Carnet est ouvert dans un onglet plus ancien : fermez-le.",
            "Carnet is open in an older tab: close it.",
          ),
        ),
      );
    };
  });
  return opening;
}

function run<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  action: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const request = action(tx.objectStore(store));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error ?? request.error);
        tx.onabort = () =>
          reject(
            tx.error ??
              new Error(
                t(
                  "L'enregistrement a été interrompu.",
                  "The save was interrupted.",
                ),
              ),
          );
      }),
  );
}

export const idb = {
  get: <T>(store: StoreName, key: string) =>
    run<T | undefined>(store, "readonly", (s) => s.get(key)),
  put: (store: StoreName, key: string, value: unknown) =>
    run(store, "readwrite", (s) => s.put(value, key)).then(() => undefined),
  delete: (store: StoreName, key: string) =>
    run(store, "readwrite", (s) => s.delete(key)).then(() => undefined),
  keys: (store: StoreName) =>
    run(store, "readonly", (s) => s.getAllKeys()).then((keys) =>
      keys.map(String),
    ),
  clear: (store: StoreName) =>
    run(store, "readwrite", (s) => s.clear()).then(() => undefined),
};

/** Everything a visitor has in Carnet, gone (Réglages → Tout effacer). */
export async function eraseEverything() {
  for (const name of ["data", "files", "chats", "secrets", "meta"] as const)
    await idb.clear(name);
}
