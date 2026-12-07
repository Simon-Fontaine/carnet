/**
 * The visitor's data, in memory and in IndexedDB. Every change goes through
 * `mutate`: untouched top-level slices keep exact reference equality
 * (structural sharing), so `useStoreSelector` subscribers skip re-rendering on
 * unrelated edits. Saving follows in the background, announced to other tabs
 * and copied to the sync folder when there is one (sync.ts).
 *
 * What was saved is read through the same schema as an imported file
 * (read-data.ts), so the app always gets a complete, valid Store.
 */
import { emptyProfile, newId } from "@carnet/core/profile";
import { useCallback, useRef, useSyncExternalStore } from "react";
import { t, uiLang } from "~/i18n";
import { broadcast, idb, onBroadcast } from "./db";
import { putBlobWithSha } from "./files";
import { hydratePhotos } from "./photos";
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
    photoSha: "",
    snapshots: {},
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

export interface StoreStatus {
  /** Validation issues when IndexedDB held unreadable data on load. */
  loadIssues: string[] | null;
  /** Raw IndexedDB payload kept in memory so the visitor can export it safely. */
  rawOnError: unknown;
  /** True after an IndexedDB save failure, cleared on the next successful save. */
  saveError: boolean;
}

const okStatus: StoreStatus = {
  loadIssues: null,
  rawOnError: undefined,
  saveError: false,
};

let state: Store = emptyStore();
let status: StoreStatus = okStatus;
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setSaveError(saveError: boolean) {
  if (status.saveError === saveError) return;
  status = { ...status, saveError };
  emit();
}

/** Called after each save with the saved state (the sync folder listens). */
export const afterSave = new Set<(store: Store) => void>();

export async function loadStore() {
  const saved = await idb.get<unknown>("data", "store");
  const read = saved ? await readData(saved) : null;
  if (read && !read.ok) {
    // Never replace or mutate unreadable IndexedDB data: lock writes and keep
    // the raw payload available for export on the recovery screen.
    console.error(
      "[carnet] the saved data does not read as expected",
      read.issues,
    );
    state = emptyStore();
    status = { loadIssues: read.issues, rawOnError: saved, saveError: false };
    emit();
    return;
  }
  if (read?.ok) {
    for (const [sha, blob] of read.extractedBlobs)
      await putBlobWithSha(sha, blob).catch(() => {});
    if (read.migratedFrom !== undefined) {
      // Keep the untouched pre-migration copy in meta before persisting v2.
      await idb
        .put("meta", `pre-migration-v${read.migratedFrom}`, saved)
        .catch(() => {});
      const upgraded = { ...read.store, updatedAt: now() };
      await idb.put("data", "store", upgraded).catch(() => {});
      state = upgraded;
    } else {
      state = read.store;
    }
  } else {
    state = emptyStore();
  }
  status = okStatus;
  await hydratePhotos(state);
  emit();
}

let writing: Promise<void> = Promise.resolve();
let queued = false;
/** Incremented by `replaceStore` so any earlier queued `save()` is skipped. */
let writeGen = 0;

// Another tab changed or erased the data: sync cleanly after any local write.
onBroadcast((message) => {
  if (message.type === "erased") {
    location.assign("/");
    return;
  }
  if (message.type === "changed" && message.at !== state.updatedAt) {
    const gen = writeGen;
    writing = writing
      .then(async () => {
        if (!queued && gen === writeGen && message.at !== state.updatedAt)
          await loadStore();
      })
      .catch(() => {});
  }
});

function save() {
  if (queued) return;
  queued = true;
  const gen = writeGen;
  writing = writing.then(async () => {
    queued = false;
    if (gen !== writeGen) return;
    const snapshot = state;
    try {
      await idb.put("data", "store", snapshot);
      if (gen !== writeGen) return;
      setSaveError(false);
      broadcast({ type: "changed", at: snapshot.updatedAt });
      for (const listener of afterSave) listener(snapshot);
    } catch (error) {
      console.error("[carnet] save failed", error);
      setSaveError(true);
    }
  });
}

/** Resolves once every change so far is in IndexedDB. */
export function flushed(): Promise<void> {
  return writing;
}

/** Fast deep equality for JSON-shaped store slices so read-only slices keep their reference. */
function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(b)) return false;
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const aKeys = Object.keys(ao);
  const bKeys = Object.keys(bo);
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (!(k in bo) || !deepEqual(ao[k], bo[k])) return false;
  }
  return true;
}

/** Shallow equality helper for `useStoreSelector` object/array projections. */
export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!Object.is(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(b)) return false;
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const aKeys = Object.keys(ao);
  const bKeys = Object.keys(bo);
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (!(k in bo) || !Object.is(ao[k], bo[k])) return false;
  }
  return true;
}

/**
 * Change the data with copy-on-write structural sharing: untouched (or read-only)
 * top-level slices keep their previous object references so selector subscribers
 * skip re-renders. What `change` returns is returned (an id, for instance).
 */
export function mutate<T>(change: (store: Store) => T): T {
  if (status.loadIssues) throw new Error(t("store.lockedOnLoadError"));
  const base = state;
  const cloned = new Map<PropertyKey, unknown>();
  const replaced = new Map<PropertyKey, unknown>();

  const draft = new Proxy(base, {
    get(target, prop) {
      if (replaced.has(prop)) return replaced.get(prop);
      if (cloned.has(prop)) return cloned.get(prop);
      const val = Reflect.get(target, prop);
      if (val && typeof val === "object") {
        const copy = structuredClone(val);
        cloned.set(prop, copy);
        return copy;
      }
      return val;
    },
    set(_target, prop, value) {
      cloned.delete(prop);
      replaced.set(prop, value);
      return true;
    },
  });

  const result = change(draft);
  const next = { ...base } as Record<PropertyKey, unknown>;

  for (const [prop, value] of replaced) {
    const prev = (base as unknown as Record<PropertyKey, unknown>)[prop];
    next[prop] =
      value && typeof value === "object" && deepEqual(value, prev)
        ? prev
        : value;
  }
  for (const [prop, copy] of cloned) {
    const prev = (base as unknown as Record<PropertyKey, unknown>)[prop];
    if (!deepEqual(copy, prev)) next[prop] = copy;
  }

  next.updatedAt = now();
  state = next as unknown as Store;
  emit();
  save();
  return result;
}

/**
 * Replace everything (import, demo, erase), persisting before updating the UI.
 * Passing `updatedAt` and `sync: false` preserves a folder's stamp without
 * triggering an immediate write-back to the sync folder.
 */
export async function replaceStore(
  next: Store,
  options: { updatedAt?: string; sync?: boolean } = {},
): Promise<void> {
  const gen = ++writeGen;
  queued = false;
  const snapshot = { ...next, updatedAt: options.updatedAt ?? now() };
  const done = writing.then(async () => {
    if (gen !== writeGen) return;
    await idb.put("data", "store", snapshot);
    await hydratePhotos(snapshot);
    state = snapshot;
    status = okStatus;
    emit();
    broadcast({ type: "changed", at: snapshot.updatedAt });
    if (options.sync !== false)
      for (const listener of afterSave) listener(snapshot);
  });
  writing = done.catch(() => {});
  await done;
}

export function getStore(): Store {
  return state;
}

export function getStoreStatus(): StoreStatus {
  return status;
}

export function useStore(): Store {
  return useSyncExternalStore(subscribe, () => state);
}

/**
 * Subscribe to a derived slice of `Store`, re-rendering only when the selected
 * value changes according to `isEqual` (defaults to `Object.is`).
 */
export function useStoreSelector<T>(
  selector: (store: Store) => T,
  isEqual: (a: T, b: T) => boolean = Object.is,
): T {
  const cache = useRef<{ has: boolean; value: T }>({
    has: false,
    value: undefined as T,
  });
  const selectorRef = useRef(selector);
  selectorRef.current = selector;
  const equalRef = useRef(isEqual);
  equalRef.current = isEqual;

  const getSnapshot = useCallback(() => {
    const next = selectorRef.current(state);
    if (cache.current.has && equalRef.current(cache.current.value, next)) {
      return cache.current.value;
    }
    cache.current = { has: true, value: next };
    return next;
  }, []);

  return useSyncExternalStore(subscribe, getSnapshot);
}

export function useStoreStatus(): StoreStatus {
  return useSyncExternalStore(subscribe, () => status);
}

export function findApplication(store: Store, id: string) {
  const application = store.applications.find((a) => a.id === id);
  if (!application) throw new Error(t("store.applicationNotFound"));
  return application;
}

export function findDoc(store: Store, id: string) {
  const doc = store.documents.find((d) => d.id === id);
  if (!doc) throw new Error(t("store.documentNotFound"));
  return doc;
}
