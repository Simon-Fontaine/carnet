/**
 * A small IndexedDB in memory, installed on import, so store.ts and meta.ts
 * run in Node: a transaction completes once all its requests are done,
 * including those made in an `onsuccess` (a read, then a write). Writes can
 * be made slow (`latency.put`) to test races.
 */
export const tables = new Map<string, Map<string, unknown>>();
export const latency = { put: 0 };

function table(name: string) {
  let map = tables.get(name);
  if (!map) {
    map = new Map();
    tables.set(name, map);
  }
  return map;
}

const db = {
  objectStoreNames: { contains: (name: string) => tables.has(name) },
  createObjectStore: (name: string) => {
    table(name);
  },
  close: () => {},
  onversionchange: null as (() => void) | null,
  transaction: (name: string) => {
    const rows = table(name);
    let pending = 0;
    const request = <T>(run: () => T, delayMs = 0) => {
      const req = {
        result: undefined as T | undefined,
        error: null,
        onsuccess: null as (() => void) | null,
      };
      pending++;
      const finish = () => {
        req.result = run();
        req.onsuccess?.();
        if (--pending === 0) tx.oncomplete?.();
      };
      if (delayMs > 0) setTimeout(finish, delayMs);
      else queueMicrotask(finish);
      return req;
    };
    const tx = {
      oncomplete: null as (() => void) | null,
      onerror: null as (() => void) | null,
      onabort: null as (() => void) | null,
      error: null as Error | null,
      objectStore: () => ({
        get: (key: string) => request(() => rows.get(key)),
        put: (value: unknown, key: string) =>
          request(() => {
            rows.set(key, structuredClone(value));
            return key;
          }, latency.put),
        delete: (key: string) => request(() => rows.delete(key)),
        getAllKeys: () => request(() => [...rows.keys()]),
        clear: () => request(() => rows.clear()),
      }),
    };
    return tx;
  },
};

Object.defineProperty(globalThis, "indexedDB", {
  value: {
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
  },
  configurable: true,
});
