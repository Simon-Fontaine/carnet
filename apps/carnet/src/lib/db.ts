/**
 * IndexedDB, promised. One database per origin (so per visitor's browser):
 *
 *   data     "store" → the whole Store (types.ts); "rev" → its Revision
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
  typeof window === "undefined" || typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel("carnet");

/**
 * Which save of the data IndexedDB holds: `n` counts the saves, `epoch`
 * changes when the data is replaced as a whole (an import, the demo, a sync
 * folder's version). A tab saves only over the revision it last read
 * (store.ts), so it never overwrites another tab's save unseen.
 */
export interface Revision {
  epoch: string;
  n: number;
}

export const sameRevision = (a?: Revision, b?: Revision) =>
  a?.epoch === b?.epoch && a?.n === b?.n;

export type ChannelMessage =
  | { type: "changed"; rev: Revision }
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
      reject(new Error(t("db.carnetIsOpenInAn")));
    };
  });
  return opening;
}

/** One transaction: `action` makes its requests and returns how to read its result. */
function transact<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  action: (s: IDBObjectStore) => () => T,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const result = action(tx.objectStore(store));
        tx.oncomplete = () => resolve(result());
        tx.onerror = (event) =>
          reject(tx.error ?? (event.target as IDBRequest | null)?.error);
        tx.onabort = () =>
          reject(tx.error ?? new Error(t("db.theSaveWasInterrupted")));
      }),
  );
}

function run<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  action: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return transact(store, mode, (s) => {
    const request = action(s);
    return () => request.result;
  });
}

export const idb = {
  get: <T>(store: StoreName, key: string) =>
    run<T | undefined>(store, "readonly", (s) => s.get(key)),
  put: (store: StoreName, key: string, value: unknown) =>
    run(store, "readwrite", (s) => s.put(value, key)).then(() => undefined),
  /** Read and rewrite a value with no other write in between (another tab's). */
  update: <T>(
    store: StoreName,
    key: string,
    change: (value: T | undefined) => T,
  ) =>
    transact(store, "readwrite", (s) => {
      const request = s.get(key);
      request.onsuccess = () => {
        s.put(change(request.result), key);
      };
      return () => undefined;
    }),
  delete: (store: StoreName, key: string) =>
    run(store, "readwrite", (s) => s.delete(key)).then(() => undefined),
  keys: (store: StoreName) =>
    run(store, "readonly", (s) => s.getAllKeys()).then((keys) =>
      keys.map(String),
    ),
  clear: (store: StoreName) =>
    run(store, "readwrite", (s) => s.clear()).then(() => undefined),
};

/** The data and its revision, read together. */
export const getData = () =>
  transact("data", "readonly", (s) => {
    const value = s.get("store");
    const rev = s.get("rev");
    return () => ({
      value: value.result as unknown,
      rev: rev.result as Revision | undefined,
    });
  });

/**
 * Save the data as revision `next`. With `over`, only if the saved revision
 * is still that one (none yet: undefined): false when another tab saved first.
 */
export const putData = (
  value: unknown,
  next: Revision,
  check?: { over: Revision | undefined },
) =>
  transact("data", "readwrite", (s) => {
    let written = false;
    const write = () => {
      s.put(value, "store");
      s.put(next, "rev");
      written = true;
    };
    if (!check) write();
    else {
      const saved = s.get("rev");
      saved.onsuccess = () => {
        if (sameRevision(saved.result, check.over)) write();
      };
    }
    return () => written;
  });

/** Everything a visitor has in Carnet, gone (Réglages → Tout effacer). */
export async function eraseEverything() {
  for (const name of ["data", "files", "chats", "secrets", "meta"] as const)
    await idb.clear(name);
}
