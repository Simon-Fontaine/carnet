/**
 * The visitor's data, in memory and in IndexedDB. Every change goes through
 * `mutate`: it receives a copy, changes it, and the new state is shown at
 * once, saved in the background, announced to Carnet's other tabs and copied
 * to the sync folder when there is one (sync.ts).
 *
 * What was saved is read through the same schema as an imported file
 * (read-data.ts), so the app always gets a complete, valid Store.
 */
import { emptyProfile, newId } from "@carnet/core/profile";
import { useSyncExternalStore } from "react";
import { uiLang } from "~/i18n";
import { idb } from "./db";
import { readData } from "./read-data";
import {
  DATA_FORMAT,
  DATA_VERSION,
  defaultSettings,
  type Lang,
  type Store,
} from "./types";

export { newId };

export function now() {
  return new Date().toISOString();
}

export function emptyStore(lang: Lang = uiLang()): Store {
  const settings = structuredClone(defaultSettings);
  return {
    format: DATA_FORMAT,
    version: DATA_VERSION,
    profile: emptyProfile(lang),
    settings,
    applications: [],
    activities: [],
    documents: [],
    files: [],
    demo: false,
    startedAt: "",
    updatedAt: now(),
  };
}

let state: Store = emptyStore();
let ready = false;
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const channel =
  typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel("carnet");

/** Called after each save with the saved state (the sync folder listens). */
export const afterSave = new Set<(store: Store) => void>();

export async function loadStore() {
  const saved = await idb.get<unknown>("data", "store");
  const read = saved ? readData(saved) : null;
  if (read && !read.ok)
    // Never replaced by an empty store: what is there stays, as saved.
    console.error(
      "[carnet] the saved data does not read as expected",
      read.issues,
    );
  state = read?.ok ? read.store : saved ? (saved as Store) : emptyStore();
  ready = true;
  emit();
}

// Another tab changed the data: read it again.
channel?.addEventListener("message", (event) => {
  if (event.data?.type === "changed" && event.data.at !== state.updatedAt)
    void loadStore();
});

let writing: Promise<void> = Promise.resolve();
let queued = false;

function save() {
  if (queued) return;
  queued = true;
  writing = writing.then(async () => {
    queued = false;
    const snapshot = state;
    try {
      await idb.put("data", "store", snapshot);
      channel?.postMessage({ type: "changed", at: snapshot.updatedAt });
      for (const listener of afterSave) listener(snapshot);
    } catch (error) {
      console.error("[carnet] save failed", error);
      window.dispatchEvent(
        new CustomEvent("carnet:save-error", { detail: error }),
      );
    }
  });
}

/** Resolves once every change so far is in IndexedDB. */
export function flushed(): Promise<void> {
  return writing;
}

/**
 * Change the data: `change` receives a copy and changes it. What it returns
 * is returned (an id, for instance).
 */
export function mutate<T>(change: (store: Store) => T): T {
  const draft = structuredClone(state);
  const result = change(draft);
  draft.updatedAt = now();
  state = draft;
  emit();
  save();
  return result;
}

/** Replace everything (import, demo, erase), persisting before updating the UI. */
export async function replaceStore(next: Store): Promise<void> {
  const snapshot = { ...next, updatedAt: now() };
  const done = writing.then(async () => {
    await idb.put("data", "store", snapshot);
    state = snapshot;
    emit();
    channel?.postMessage({ type: "changed", at: snapshot.updatedAt });
    for (const listener of afterSave) listener(snapshot);
  });
  writing = done.catch(() => {});
  await done;
}

export function getStore(): Store {
  return state;
}

export function useStore(): Store {
  return useSyncExternalStore(subscribe, () => state);
}

export function useStoreReady(): boolean {
  return useSyncExternalStore(subscribe, () => ready);
}

export function findApplication(store: Store, id: string) {
  const application = store.applications.find((a) => a.id === id);
  if (!application) throw new Error("Application not found.");
  return application;
}

export function findDoc(store: Store, id: string) {
  const doc = store.documents.find((d) => d.id === id);
  if (!doc) throw new Error("Document not found.");
  return doc;
}
