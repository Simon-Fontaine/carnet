import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

/**
 * Tiny in-memory IndexedDB stub so store.ts and meta.ts can be exercised
 * deterministically in Node (including artificial write latency to test races).
 */
const tables = new Map<string, Map<string, unknown>>();
let putDelayMs = 0;

function makeIdb() {
  const getTable = (name: string) => {
    let map = tables.get(name);
    if (!map) {
      map = new Map();
      tables.set(name, map);
    }
    return map;
  };
  const db = {
    objectStoreNames: {
      contains: (name: string) => tables.has(name),
    },
    createObjectStore: (name: string) => {
      getTable(name);
    },
    close: () => {},
    onversionchange: null as (() => void) | null,
    transaction: (storeName: string) => {
      const table = getTable(storeName);
      const tx = {
        oncomplete: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onabort: null as (() => void) | null,
        error: null as Error | null,
        objectStore: () => ({
          get: (key: string) => {
            const req = { result: undefined as unknown, error: null };
            queueMicrotask(() => {
              req.result = table.get(key);
              tx.oncomplete?.();
            });
            return req;
          },
          put: (value: unknown, key: string) => {
            const req = { result: key, error: null };
            const finish = () => {
              table.set(key, structuredClone(value));
              tx.oncomplete?.();
            };
            if (putDelayMs > 0) setTimeout(finish, putDelayMs);
            else queueMicrotask(finish);
            return req;
          },
          delete: (key: string) => {
            const req = { result: undefined, error: null };
            queueMicrotask(() => {
              table.delete(key);
              tx.oncomplete?.();
            });
            return req;
          },
          getAllKeys: () => {
            const req = { result: [] as string[], error: null };
            queueMicrotask(() => {
              req.result = [...table.keys()];
              tx.oncomplete?.();
            });
            return req;
          },
          clear: () => {
            const req = { result: undefined, error: null };
            queueMicrotask(() => {
              table.clear();
              tx.oncomplete?.();
            });
            return req;
          },
        }),
      };
      return tx;
    },
  };
  return {
    open: () => {
      const req = {
        result: db,
        error: null,
        onupgradeneeded: null as (() => void) | null,
        onsuccess: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onblocked: null as (() => void) | null,
      };
      queueMicrotask(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

// Install stub before importing modules that touch indexedDB lazily.
Object.defineProperty(globalThis, "indexedDB", {
  value: makeIdb(),
  configurable: true,
});

const {
  afterSave,
  emptyStore,
  flushed,
  getStore,
  getStoreStatus,
  loadStore,
  mutate,
  replaceStore,
} = await import("~/lib/store");
const { getMeta, loadMeta, setMeta } = await import("~/lib/meta");

describe("store & meta persistence races", () => {
  beforeEach(async () => {
    putDelayMs = 0;
    for (const map of tables.values()) map.clear();
    await loadStore();
    await loadMeta();
  });

  it("locks mutations and preserves rawOnError when IndexedDB holds unreadable data", async () => {
    const broken = { format: "carnet-data", version: 99, bogus: true };
    tables.get("data")?.set("store", broken);

    await loadStore();
    const st = getStoreStatus();
    assert.ok(st.loadIssues && st.loadIssues.length > 0);
    assert.deepEqual(st.rawOnError, broken);
    assert.throws(() =>
      mutate((s) => {
        s.profile.name = "Should fail";
      }),
    );
    // Untouched in IndexedDB!
    assert.deepEqual(tables.get("data")?.get("store"), broken);

    // Restoring a valid store unlocks mutations cleanly.
    const valid = emptyStore("en");
    valid.profile.name = "Recovered";
    await replaceStore(valid, { sync: false });
    assert.equal(getStoreStatus().loadIssues, null);
    assert.equal(getStore().profile.name, "Recovered");
  });

  it("cancels an earlier queued save when replaceStore(..., { sync: false }) runs", async () => {
    const base = emptyStore("en");
    base.profile.name = "Initial";
    await replaceStore(base, { sync: false });

    let syncedCalls = 0;
    const listener = () => {
      syncedCalls++;
    };
    afterSave.add(listener);
    try {
      putDelayMs = 20;
      mutate((s) => {
        s.profile.name = "Stale edit";
      });
      const restored = emptyStore("en");
      restored.profile.name = "Folder version";
      await replaceStore(restored, {
        updatedAt: "2026-12-06T12:00:00.000Z",
        sync: false,
      });
      await flushed();
      assert.equal(syncedCalls, 0);
      assert.equal(getStore().profile.name, "Folder version");
      const persisted = tables.get("data")?.get("store") as
        | { profile: { name: string } }
        | undefined;
      assert.equal(persisted?.profile.name, "Folder version");
    } finally {
      afterSave.delete(listener);
    }
  });

  it("chains loadMeta() after pending setMeta() writes so sync never reads stale meta", async () => {
    setMeta({ syncState: "conflict", syncStamp: "old" });
    await loadMeta();
    assert.equal(getMeta().syncState, "conflict");

    // Simulate slow IDB write on setMeta immediately followed by loadMeta (as in sync.ts).
    putDelayMs = 25;
    setMeta({ syncState: "on", syncStamp: "fresh" });
    await loadMeta();
    assert.equal(getMeta().syncState, "on");
    assert.equal(getMeta().syncStamp, "fresh");
  });

  it("auto-migrates a v1 IndexedDB store to v2 and preserves a pre-migration-v1 snapshot in meta", async () => {
    const v1 = {
      format: "carnet-data",
      version: 1,
      profile: {
        format: "carnet-profile",
        version: 1,
        name: "John Doe",
        headline: "Dev",
        contact: {},
        sections: [],
      },
      settings: {},
      applications: [],
      activities: [],
      documents: [],
      files: [],
      demo: false,
      startedAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
    };
    tables.get("data")?.set("store", v1);
    await loadStore();

    assert.equal(getStoreStatus().loadIssues, null);
    assert.equal(getStore().version, 2);
    assert.equal(getStore().profile.name, "John Doe");
    assert.deepEqual(tables.get("meta")?.get("pre-migration-v1"), v1);
    const saved = tables.get("data")?.get("store") as
      | { version: number }
      | undefined;
    assert.equal(saved?.version, 2);
  });
});
