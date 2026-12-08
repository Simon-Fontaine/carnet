import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { Revision } from "~/lib/db";
import type { Store } from "~/lib/types";
import { latency, tables } from "./fake-idb";

const {
  afterSave,
  emptyStore,
  flushed,
  getStore,
  getStoreStatus,
  loadStore,
  mutate,
  replaceStore,
  shallowEqual,
} = await import("~/lib/store");
const { getStoreIndexes } = await import("~/lib/indexes");
const { createApplication, createCv } = await import("~/lib/actions");
const { getMeta, loadMeta, setMeta } = await import("~/lib/meta");
const { connectFolder } = await import("~/lib/sync");
const { cachePhotoBlob, hydratePhotos, resolvePhotoUrl } = await import(
  "~/lib/photos"
);
const { deepEqual, rebase } = await import("~/lib/rebase");

describe("store & meta persistence races", () => {
  beforeEach(async () => {
    latency.put = 0;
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
      latency.put = 20;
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

  it("keeps a photo cached while older photos load", async () => {
    const stored = "a".repeat(64);
    const uploaded = "b".repeat(64);
    tables.set("files", new Map([[stored, new Blob(["old"])]]));
    // Loading the stored photo waits on IndexedDB; meanwhile one is uploaded.
    const loading = hydratePhotos({ photoSha: stored, snapshots: {} });
    const url = cachePhotoBlob(uploaded, new Blob(["new"]));
    await loading;
    assert.ok(resolvePhotoUrl(stored));
    assert.equal(resolvePhotoUrl(uploaded), url);
    // The next pass, for the store that uses it, releases the older one.
    await hydratePhotos({ photoSha: uploaded, snapshots: {} });
    assert.equal(resolvePhotoUrl(stored), undefined);
    assert.equal(resolvePhotoUrl(uploaded), url);
  });

  it("keeps a folder out of step when its data can't be taken", async () => {
    const before = getStore();
    const handle = { kind: "directory", name: "Carnet" };
    // Applying fails: here, data that can't be copied.
    const store = { ...emptyStore("fr"), broken: () => {} };
    await assert.rejects(
      connectFolder(
        {
          ok: true,
          handle: handle as unknown as FileSystemDirectoryHandle,
          existing: {
            kind: "data",
            store,
            blobs: new Map(),
            missing: 0,
            notes: [],
          },
          stamp: "2026-12-07T10:00:00.000Z",
        },
        "folder",
      ),
    );
    // Marked in step, the next save would have written over the folder's data.
    assert.equal(getMeta().syncState, "off");
    assert.equal(getMeta().syncStamp, "");
    assert.equal(tables.get("meta")?.has("sync-folder") ?? false, false);
    assert.equal(getStore(), before);
  });

  it("chains loadMeta() after pending setMeta() writes so sync never reads stale meta", async () => {
    setMeta({ syncState: "conflict", syncStamp: "old" });
    await loadMeta();
    assert.equal(getMeta().syncState, "conflict");

    // Simulate slow IDB write on setMeta immediately followed by loadMeta (as in sync.ts).
    latency.put = 25;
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

describe("store structural sharing, shallowEqual & memoized indexes", () => {
  beforeEach(async () => {
    latency.put = 0;
    for (const map of tables.values()) map.clear();
    await loadStore();
  });

  it("preserves references of untouched and read-only top-level slices across mutate()", () => {
    const before = getStore();
    mutate((s) => {
      // Read profile without modifying it, while mutating settings.
      void s.profile.name;
      s.settings.noResponseDays = 21;
    });
    const after = getStore();
    assert.notEqual(after, before);
    assert.notEqual(after.settings, before.settings);
    assert.equal(after.settings.noResponseDays, 21);
    assert.equal(after.profile, before.profile);
    assert.equal(after.applications, before.applications);
    assert.equal(after.activities, before.activities);
    assert.equal(after.documents, before.documents);
    assert.equal(after.files, before.files);
  });

  it("compares flat objects and primitives cleanly with shallowEqual()", () => {
    assert.equal(shallowEqual({ a: 1, b: "x" }, { a: 1, b: "x" }), true);
    assert.equal(shallowEqual({ a: 1, b: "x" }, { a: 1, b: "y" }), false);
    assert.equal(shallowEqual({ a: 1 }, { a: 1, b: 2 }), false);
    assert.equal(shallowEqual(null, null), true);
    assert.equal(shallowEqual(null, {}), false);
    assert.equal(shallowEqual(Number.NaN, Number.NaN), true);
  });

  it("memoizes indexes per store snapshot and maps applications, documents and files in O(1)", () => {
    const now = "2026-12-07T10:00:00.000Z";
    const appId = createApplication({
      company: "Acme",
      position: "Engineer",
      location: "Brussels",
      kind: "offer",
      lang: "en",
    });
    const docId = createCv({
      applicationId: appId,
      lang: "en",
      title: "CV Acme",
    });
    mutate((s) => {
      s.files.push(
        {
          id: "file-doc",
          owner: {
            kind: "application",
            applicationId: appId,
            role: "sent",
            documentId: docId,
          },
          label: "CV",
          date: "2026-12-01",
          sha: "sha-doc",
          name: "cv.pdf",
          size: 1024,
          mime: "application/pdf",
          createdAt: now,
        },
        {
          id: "file-act",
          owner: { kind: "activity", activityId: "act-1" },
          label: "Invite",
          date: "2026-12-02",
          sha: "sha-act",
          name: "invite.pdf",
          size: 512,
          mime: "application/pdf",
          createdAt: now,
        },
        {
          id: "file-lib",
          owner: { kind: "library" },
          label: "Diploma",
          date: "2026-12-03",
          sha: "sha-lib",
          name: "diploma.pdf",
          size: 2048,
          mime: "application/pdf",
          createdAt: now,
        },
      );
    });

    const snap = getStore();
    const idx1 = getStoreIndexes(snap);
    const idx2 = getStoreIndexes(snap);
    assert.equal(idx1, idx2);

    assert.equal(idx1.applicationsById.get(appId)?.company, "Acme");
    assert.equal(idx1.documentsById.get(docId)?.title, "CV Acme");
    assert.equal(idx1.documentsByApplication.get(appId)?.length, 1);
    assert.equal(idx1.filesByApplication.get(appId)?.length, 1);
    assert.equal(idx1.filesByActivity.get("act-1")?.length, 1);
    assert.equal(idx1.filesByDocument.get(docId)?.length, 1);
    assert.equal(idx1.libraryFiles.length, 1);
    assert.equal(idx1.libraryFiles[0]?.id, "file-lib");

    mutate((s) => {
      s.applications[0].company = "Acme Corp";
    });
    const idx3 = getStoreIndexes(getStore());
    assert.notEqual(idx3, idx1);
    assert.equal(idx3.applicationsById.get(appId)?.company, "Acme Corp");
  });
});

describe("two tabs, one data", () => {
  beforeEach(async () => {
    latency.put = 0;
    for (const map of tables.values()) map.clear();
    await loadStore();
    await loadMeta();
  });

  const data = () => tables.get("data") ?? new Map<string, unknown>();
  const saved = () => data().get("store") as Store;
  const apply = (company: string) =>
    createApplication({ company, position: "Dev", kind: "offer", lang: "en" });

  /** Another tab saves its version; this one hasn't heard of it yet. */
  function otherTabSaves(change: (store: Store) => void, epoch?: string) {
    const store = structuredClone(saved());
    change(store);
    const rev = data().get("rev") as Revision | undefined;
    data().set("store", store);
    data().set("rev", {
      epoch: epoch ?? rev?.epoch ?? "",
      n: (rev?.n ?? 0) + 1,
    });
  }

  it("saves its changes over another tab's save, and keeps that save", async () => {
    apply("Here");
    await flushed();
    otherTabSaves((s) => {
      s.applications.push({
        ...s.applications[0],
        id: "there",
        company: "There",
      });
      s.profile.name = "Named there";
    });
    apply("Here again");
    await flushed();
    assert.deepEqual(
      saved().applications.map((a) => a.company),
      ["Here", "There", "Here again"],
    );
    assert.equal(saved().profile.name, "Named there");
    assert.deepEqual(getStore(), saved());
    assert.deepEqual(data().get("rev"), { epoch: "", n: 3 });
  });

  it("drops its changes to data another tab replaced as a whole", async () => {
    apply("Here");
    await flushed();
    otherTabSaves((s) => {
      s.applications = [];
      s.profile.name = "Imported";
    }, "import");
    apply("Made on the data replaced");
    await flushed();
    assert.deepEqual(saved().applications, []);
    assert.equal(saved().profile.name, "Imported");
    assert.deepEqual(getStore(), saved());
  });

  it("keeps the facts another tab saved in meta", async () => {
    setMeta({ syncStamp: "mine" });
    await loadMeta();
    const meta = tables.get("meta");
    meta?.set("meta", {
      ...(meta.get("meta") as object),
      printGuideSeen: true,
    });
    setMeta({ lastBackupAt: "2026-12-08T10:00:00.000Z" });
    await loadMeta();
    assert.equal(getMeta().printGuideSeen, true);
    assert.equal(getMeta().syncStamp, "mine");
    assert.equal(getMeta().lastBackupAt, "2026-12-08T10:00:00.000Z");
  });

  it("puts two tabs' changes together item by item", () => {
    const app = (id: string, company: string) =>
      ({ id, company }) as Store["applications"][number];
    const base = {
      ...emptyStore("en"),
      applications: [
        app("a", "A"),
        app("b", "B"),
        app("c", "C"),
        app("d", "D"),
      ],
    };
    const mine = {
      ...base,
      // Changed, deleted, added here; "d" untouched.
      applications: [
        app("a", "A here"),
        app("b", "B"),
        app("d", "D"),
        app("f", "F"),
      ],
      settings: { ...base.settings, staleDays: 7 },
    };
    const theirs = {
      ...base,
      // Changed there too, changed only there, added; "d" deleted.
      applications: [
        app("a", "A there"),
        app("b", "B there"),
        app("c", "C"),
        app("e", "E"),
      ],
      profile: { ...base.profile, name: "Named there" },
    };
    const out = rebase(base, mine, theirs);
    assert.deepEqual(
      out.applications.map((a) => a.company),
      ["A here", "B there", "E", "F"],
    );
    assert.equal(out.settings.staleDays, 7);
    assert.equal(out.profile.name, "Named there");
    assert.equal(out.activities, theirs.activities);
  });

  it("keeps a snapshot while a document points to it", () => {
    const snapshot = {
      profile: {},
      photoSha: "",
    } as unknown as Store["snapshots"][string];
    const sent = (id: string) =>
      ({
        id,
        frozen: { snapshotId: "s1", template: { id: "t", version: 1 } },
      }) as unknown as Store["documents"][number];
    const base = {
      ...emptyStore("en"),
      documents: [sent("d1")],
      snapshots: { s1: snapshot },
    };
    // There, the only document sent with it was deleted, and it went too…
    const theirs = { ...base, documents: [], snapshots: {} };
    // …while here, another one was sent with the same content.
    const mine = { ...base, documents: [sent("d1"), sent("d2")] };
    const out = rebase(base, mine, theirs);
    assert.deepEqual(
      out.documents.map((d) => d.id),
      ["d2"],
    );
    assert.deepEqual(Object.keys(out.snapshots), ["s1"]);
  });

  it("counts a key holding undefined as absent", () => {
    assert.equal(deepEqual({ a: 1, b: undefined }, { a: 1 }), true);
    assert.equal(deepEqual({ a: undefined }, { a: null }), false);
    assert.equal(deepEqual({ a: 1 }, { a: 1, b: 2 }), false);
  });
});
