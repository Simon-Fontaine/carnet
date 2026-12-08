import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PROFILE_FORMAT, PROFILE_VERSION } from "@carnet/core/profile";
import { docProfile } from "~/lib/docs";
import { readData } from "~/lib/read-data";
import {
  DATA_FORMAT,
  DATA_VERSION,
  fileActivityId,
  fileApplicationId,
  fileDocumentId,
  isEvidenceFile,
  isLibraryFile,
  isSentFile,
} from "~/lib/types";

// Tiny valid 1x1 PNG data URL for testing photo extraction & deduplication.
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);

function makeV1Fixture() {
  const baseProfile = {
    format: PROFILE_FORMAT,
    version: PROFILE_VERSION,
    languages: ["fr", "en"],
    name: "John Doe",
    headline: { fr: "Développeur", en: "Developer" },
    contact: { email: "john@example.com", phone: "+32 470 00 00 00" },
    photo: TINY_PNG,
    sections: [
      {
        id: "exp",
        kind: "entries",
        title: { fr: "Expérience", en: "Experience" },
        entries: [
          {
            id: "e1",
            title: { fr: "Ingénieur", en: "Engineer" },
            subtitle: "Acme",
            highlights: [{ id: "h1", text: { en: "Built systems" } }],
          },
        ],
      },
    ],
  };

  return {
    format: DATA_FORMAT,
    version: 1,
    profile: baseProfile,
    settings: {
      staleDays: 14,
      noResponseDays: 30,
      accents: ["#111111", "#1f4e8c"],
      defaultAccent: "#1f4e8c",
      report: {
        organisation: "Public Service",
        name: "",
        registration: "",
        since: "2026-09-01T00:00:00.000Z",
        subtitle: "BSc CS",
      },
    },
    applications: [
      {
        id: "app1",
        company: "Acme",
        position: "Engineer",
        location: "Namur",
        contact: "",
        kind: "offer",
        channel: "company_site",
        lang: "en",
        offerUrl: "www.example.com/jobs/1",
        reference: "",
        description: "",
        offer: null,
        status: "sent",
        appliedOn: "2026-11-12",
        next: null,
        notes: "",
        events: [
          {
            id: "ev1",
            date: "2026-11-15",
            time: "14:30",
            place: "",
            kind: "interview",
            note: "Tech screen",
          },
          {
            id: "ev2",
            date: "invalid-date",
            time: "99:99",
            place: "",
            kind: "note",
            note: "Legacy messy event",
          },
        ],
        createdAt: "2026-11-12T08:00:00.000Z",
        updatedAt: "2026-11-12T08:00:00.000Z",
      },
      {
        id: "app2",
        company: "Beta",
        position: "Dev",
        location: "Liège",
        contact: "",
        kind: "offer",
        channel: "linkedin",
        lang: "en",
        offerUrl: "javascript:alert(1)",
        reference: "",
        description: "",
        offer: null,
        status: "sent",
        appliedOn: "2026-11-20",
        next: null,
        notes: "",
        events: [],
        createdAt: "2026-11-20T08:00:00.000Z",
        updatedAt: "2026-11-20T08:00:00.000Z",
      },
    ],
    activities: [
      {
        id: "act1",
        date: "2026-11-10",
        time: "10:00",
        place: "Namur",
        kind: "appointment",
        organisation: "Public Service",
        title: "Check-in",
        detail: "",
        outcome: "",
        createdAt: "2026-11-10T08:00:00.000Z",
        updatedAt: "2026-11-10T08:00:00.000Z",
      },
    ],
    documents: [
      {
        id: "cv1",
        kind: "cv",
        title: "CV – Acme",
        lang: "en",
        applicationId: "app1",
        showPhone: true,
        showPhoto: true,
        accent: "#1f4e8c",
        sentAt: "2026-11-12T09:00:00.000Z",
        frozen: {
          profile: structuredClone(baseProfile),
          template: { id: "classique", version: 1 },
        },
        sections: [{ id: "exp", on: true }],
        text: {},
        createdAt: "2026-11-12T08:00:00.000Z",
        updatedAt: "2026-11-12T08:00:00.000Z",
      },
      {
        id: "cv2",
        kind: "cv",
        title: "CV – Beta",
        lang: "en",
        applicationId: "app2",
        showPhone: true,
        showPhoto: true,
        accent: "#1f4e8c",
        sentAt: "2026-11-20",
        frozen: {
          profile: structuredClone(baseProfile),
          template: { id: "classique", version: 1 },
        },
        sections: [{ id: "exp", on: true }],
        text: {},
        createdAt: "2026-11-20T08:00:00.000Z",
        updatedAt: "2026-11-20T08:00:00.000Z",
      },
      {
        id: "let1",
        kind: "letter",
        title: "Letter – Acme",
        lang: "en",
        applicationId: "app1",
        showPhone: true,
        showPhoto: false,
        accent: "#1f4e8c",
        sentAt: "2026-11-12T09:00:00.000Z",
        frozen: {
          profile: structuredClone(baseProfile),
          template: { id: "classique", version: 1 },
        },
        headline: {},
        recipient: "Acme",
        place: "Namur",
        date: "2026-11-12",
        subject: "Engineer",
        greeting: "Hello,",
        paragraphs: [{ id: "p1", text: "Body." }],
        closing: "Regards,",
        signature: "",
        createdAt: "2026-11-12T08:00:00.000Z",
        updatedAt: "2026-11-12T08:00:00.000Z",
      },
    ],
    files: [
      {
        id: "f1",
        applicationId: "app1",
        activityId: null,
        documentId: "cv1",
        role: "sent",
        label: "CV (EN)",
        name: "John_Doe_CV_EN.pdf",
        sha: SHA_A,
        size: 12000,
        mime: "application/pdf",
        date: "2026-11-12",
        createdAt: "2026-11-12T09:00:00.000Z",
      },
      {
        id: "f2",
        applicationId: "app1",
        activityId: null,
        documentId: null,
        role: "evidence",
        label: "Receipt",
        name: "Receipt.png",
        sha: SHA_B,
        size: 8000,
        mime: "image/png",
        date: "2026-11-12",
        createdAt: "2026-11-12T09:00:00.000Z",
      },
      {
        id: "f3",
        applicationId: null,
        activityId: "act1",
        documentId: null,
        role: "evidence",
        label: "Certificate",
        name: "Certificate.pdf",
        sha: SHA_B,
        size: 8000,
        mime: "application/pdf",
        date: "2026-11-10",
        createdAt: "2026-11-10T09:00:00.000Z",
      },
      {
        id: "f4",
        applicationId: null,
        activityId: null,
        documentId: null,
        role: "library",
        label: "Diploma",
        name: "Diploma.pdf",
        sha: SHA_A,
        size: 12000,
        mime: "application/pdf",
        date: "2026-10-01",
        createdAt: "2026-10-01T09:00:00.000Z",
      },
      {
        id: "f5",
        applicationId: "missing-app",
        activityId: null,
        documentId: null,
        role: "sent",
        label: "Orphaned",
        name: "Orphaned.pdf",
        sha: SHA_A,
        size: 12000,
        mime: "application/pdf",
        date: "2026-10-01",
        createdAt: "2026-10-01T09:00:00.000Z",
      },
    ],
    demo: false,
    startedAt: "2026-10-01T08:00:00.000Z",
    updatedAt: "2026-11-20T09:00:00.000Z",
  };
}

describe("v1 → v2 data migration", () => {
  it("deduplicates frozen snapshots, extracts inline photos, slims letters, migrates file owners, and sanitizes fields", async () => {
    const res = await readData(makeV1Fixture());
    assert.equal(res.ok, true);
    if (!res.ok) return;

    assert.equal(res.migratedFrom, 1);
    assert.equal(res.store.version, DATA_VERSION);
    assert.equal(res.notes.length, 0);

    // Inline photo was extracted once into blobs and stripped from JSON profile.
    assert.equal(res.extractedBlobs.size, 1);
    assert.match(res.store.photoSha, /^[0-9a-f]{64}$/);
    assert.equal(res.store.profile.photo, undefined);
    assert.ok(res.extractedBlobs.has(res.store.photoSha));

    // 2 sent CVs sharing the same profile collapse to 1 CV snapshot + 1 slim letter snapshot = 2 snapshots total.
    const snaps = Object.values(res.store.snapshots);
    assert.equal(snaps.length, 2);
    const cv1 = res.store.documents.find((d) => d.id === "cv1");
    const cv2 = res.store.documents.find((d) => d.id === "cv2");
    const let1 = res.store.documents.find((d) => d.id === "let1");
    assert.ok(cv1?.frozen && cv2?.frozen && let1?.frozen);
    assert.equal(cv1.frozen.snapshotId, cv2.frozen.snapshotId);
    assert.equal(cv1.sentAt, "2026-11-12");
    assert.equal(let1.sentAt, "2026-11-12");
    assert.equal("showPhoto" in let1, false);

    // Letter snapshot stores header only (no sections or photo).
    const letterSnap = res.store.snapshots[let1.frozen.snapshotId];
    assert.equal(letterSnap.kind, "letter");
    assert.equal(docProfile(let1, res.store).profile.name, "John Doe");
    assert.equal(docProfile(cv1, res.store).photoSha, res.store.photoSha);

    // URLs & dates sanitized cleanly.
    const app1 = res.store.applications.find((a) => a.id === "app1");
    const app2 = res.store.applications.find((a) => a.id === "app2");
    assert.equal(app1?.offerUrl, "https://www.example.com/jobs/1");
    assert.equal(app2?.offerUrl, "");
    assert.equal(app1?.events[1]?.date, "");
    assert.equal(app1?.events[1]?.time, "");
    assert.equal(res.store.settings.report.since, "2026-09-01");

    // FileRecord migrated to discriminated owners without dropping orphaned files.
    const byId = new Map(res.store.files.map((f) => [f.id, f]));
    const f1 = byId.get("f1");
    const f2 = byId.get("f2");
    const f3 = byId.get("f3");
    const f4 = byId.get("f4");
    const f5 = byId.get("f5");
    assert.ok(f1 && f2 && f3 && f4 && f5);
    assert.equal(fileApplicationId(f1), "app1");
    assert.equal(fileDocumentId(f1), "cv1");
    assert.equal(isSentFile(f1), true);
    assert.equal(isEvidenceFile(f2), true);
    assert.equal(fileActivityId(f3), "act1");
    assert.equal(isLibraryFile(f4), true);
    assert.equal(isLibraryFile(f5), true);

    // Idempotency: reading the migrated v2 store again is a no-op.
    const second = await readData(structuredClone(res.store));
    assert.equal(second.ok, true);
    if (!second.ok) return;
    assert.equal(second.migratedFrom, undefined);
    assert.equal(second.extractedBlobs.size, 0);
    assert.deepEqual(second.store, res.store);
  });
});
