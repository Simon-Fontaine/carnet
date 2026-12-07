/**
 * Chained, idempotent data migrations (`carnet-data` v1 → DATA_VERSION).
 * Runs before Zod validation in `read-data.ts` so live sync folders, IndexedDB
 * snapshots, and older ZIP backups upgrade cleanly without losing data.
 */
import { isSafeLink } from "@carnet/core/format";
import {
  migrateProfile,
  type Profile,
  storedProfileSchema,
} from "@carnet/core/profile";
import { t } from "~/i18n";
import { sha256 } from "./files";
import { parsePhotoDataUrl } from "./photos";
import { buildSnapshot, snapshotIdFor, stripProfilePhoto } from "./snapshots";
import {
  DATA_FORMAT,
  DATA_VERSION,
  type FileOwner,
  type FrozenSnapshot,
} from "./types";

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const DATE_RE = /^~?\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function sanitizeDate(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  // Normalize ISO timestamps (e.g. legacy demo `sentAt: "2026-11-12T09:00:00.000Z"`).
  const candidate = trimmed.includes("T") ? trimmed.slice(0, 10) : trimmed;
  return DATE_RE.test(candidate) ? candidate : "";
}

function sanitizeTime(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return TIME_RE.test(trimmed) ? trimmed : "";
}

function sanitizeOfferUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  const normalized = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;
  return isSafeLink(normalized) ? normalized : "";
}

async function extractPhotoBlob(
  photo: unknown,
  extractedBlobs: Map<string, Blob>,
): Promise<string> {
  if (typeof photo !== "string" || !photo) return "";
  const parsed = parsePhotoDataUrl(photo);
  if (!parsed) return "";
  const sha = await sha256(parsed.bytes);
  if (!extractedBlobs.has(sha)) {
    extractedBlobs.set(
      sha,
      new Blob([parsed.bytes as BlobPart], { type: parsed.mime }),
    );
  }
  return sha;
}

function stripInlinePhoto(raw: Raw): Raw {
  if (!("photo" in raw)) return raw;
  const copy = { ...raw };
  delete copy.photo;
  return copy;
}

export interface DataMigrationResult {
  data: unknown;
  /** Blobs extracted from inline base64 photos during migration, keyed by SHA-256. */
  extractedBlobs: Map<string, Blob>;
  notes: string[];
  migratedFrom?: number;
}

/**
 * Upgrade a raw `carnet-data` payload from v1 → v2 (and extract any inline
 * base64 photos into `extractedBlobs`). Unknown formats or future versions pass
 * through untouched so `readData()` reports the right error.
 */
export async function migrateData(raw: unknown): Promise<DataMigrationResult> {
  const extractedBlobs = new Map<string, Blob>();
  const notes: string[] = [];

  if (!isObject(raw) || raw.format !== DATA_FORMAT) {
    return { data: raw, extractedBlobs, notes };
  }
  const version = raw.version;
  if (typeof version !== "number" || version > DATA_VERSION || version < 1) {
    return { data: raw, extractedBlobs, notes };
  }

  // Already on v2: still migrate the embedded profile and hoist any stray inline photo.
  if (version === DATA_VERSION) {
    if (isObject(raw.profile)) {
      const prof = migrateProfile(raw.profile).data;
      if (isObject(prof) && typeof prof.photo === "string" && prof.photo) {
        const photoSha =
          (typeof raw.photoSha === "string" && raw.photoSha) ||
          (await extractPhotoBlob(prof.photo, extractedBlobs));
        return {
          data: {
            ...raw,
            profile: stripInlinePhoto(prof),
            photoSha,
          },
          extractedBlobs,
          notes,
        };
      }
    }
    return { data: raw, extractedBlobs, notes };
  }

  // v1 → v2 migration.
  const rawProfile = isObject(raw.profile)
    ? migrateProfile(raw.profile).data
    : raw.profile;
  const photoSha = isObject(rawProfile)
    ? await extractPhotoBlob(rawProfile.photo, extractedBlobs)
    : "";
  const migratedProfile = isObject(rawProfile)
    ? stripInlinePhoto(rawProfile)
    : rawProfile;

  const rawApps = Array.isArray(raw.applications) ? raw.applications : [];
  const appIds = new Set<string>();
  const applications = rawApps.map((item) => {
    if (!isObject(item)) return item;
    if (typeof item.id === "string") appIds.add(item.id);
    const events = Array.isArray(item.events)
      ? item.events.map((ev) =>
          isObject(ev)
            ? {
                ...ev,
                date: sanitizeDate(ev.date),
                time: sanitizeTime(ev.time),
              }
            : ev,
        )
      : item.events;
    const next = isObject(item.next)
      ? { ...item.next, date: sanitizeDate(item.next.date) }
      : item.next;
    return {
      ...item,
      offerUrl: sanitizeOfferUrl(item.offerUrl),
      appliedOn: sanitizeDate(item.appliedOn),
      next,
      events,
    };
  });

  const rawActivities = Array.isArray(raw.activities) ? raw.activities : [];
  const actIds = new Set<string>();
  const activities = rawActivities.map((item) => {
    if (!isObject(item)) return item;
    if (typeof item.id === "string") actIds.add(item.id);
    return {
      ...item,
      date: sanitizeDate(item.date),
      time: sanitizeTime(item.time),
    };
  });

  const snapshots: Record<string, FrozenSnapshot> = {};
  const rawDocs = Array.isArray(raw.documents) ? raw.documents : [];
  const docIds = new Set<string>();
  const documents = [];

  for (const item of rawDocs) {
    if (!isObject(item)) {
      documents.push(item);
      continue;
    }
    if (typeof item.id === "string") docIds.add(item.id);
    const kind = item.kind === "letter" ? "letter" : "cv";
    const applicationId =
      typeof item.applicationId === "string" && appIds.has(item.applicationId)
        ? item.applicationId
        : null;

    let frozen: {
      snapshotId: string;
      template: { id: string; version: number };
    } | null = null;
    if (isObject(item.frozen) && isObject(item.frozen.profile)) {
      const fpRaw = migrateProfile(item.frozen.profile).data;
      const fpPhotoSha = isObject(fpRaw)
        ? await extractPhotoBlob(fpRaw.photo, extractedBlobs)
        : "";
      const fpClean = isObject(fpRaw) ? stripInlinePhoto(fpRaw) : fpRaw;
      const parsedFp = storedProfileSchema.safeParse(fpClean);
      if (parsedFp.success) {
        const snap = buildSnapshot(
          kind,
          stripProfilePhoto(parsedFp.data as Profile),
          fpPhotoSha,
        );
        const snapshotId = snapshotIdFor(snap);
        snapshots[snapshotId] ??= snap;
        const tpl = isObject(item.frozen.template)
          ? {
              id:
                typeof item.frozen.template.id === "string"
                  ? item.frozen.template.id
                  : "classique",
              version:
                typeof item.frozen.template.version === "number" &&
                item.frozen.template.version >= 1
                  ? Math.floor(item.frozen.template.version)
                  : 1,
            }
          : { id: "classique", version: 1 };
        frozen = { snapshotId, template: tpl };
      } else {
        notes.push(
          t("readData.willShowWithTheCurrent", {
            title: typeof item.title === "string" ? item.title : "",
          }),
        );
      }
    }

    const base: Raw = {
      ...item,
      applicationId,
      sentAt: sanitizeDate(item.sentAt),
      frozen,
    };
    if (kind === "letter") {
      delete base.showPhoto;
      base.date = sanitizeDate(item.date);
    }
    documents.push(base);
  }

  const rawFiles = Array.isArray(raw.files) ? raw.files : [];
  const files = rawFiles.map((item) => {
    if (!isObject(item)) return item;
    const appId =
      typeof item.applicationId === "string" && appIds.has(item.applicationId)
        ? item.applicationId
        : null;
    const actId =
      typeof item.activityId === "string" && actIds.has(item.activityId)
        ? item.activityId
        : null;
    const docId =
      typeof item.documentId === "string" && docIds.has(item.documentId)
        ? item.documentId
        : null;

    let owner: FileOwner;
    if (appId) {
      const role = item.role === "evidence" ? "evidence" : "sent";
      owner =
        role === "sent" && docId
          ? {
              kind: "application",
              applicationId: appId,
              role,
              documentId: docId,
            }
          : { kind: "application", applicationId: appId, role };
    } else if (actId) {
      owner = { kind: "activity", activityId: actId };
    } else if (docId) {
      owner = { kind: "document", documentId: docId };
    } else {
      owner = { kind: "library" };
    }

    const copy: Raw = {
      ...item,
      owner,
      date: sanitizeDate(item.date),
    };
    delete copy.applicationId;
    delete copy.activityId;
    delete copy.documentId;
    delete copy.role;
    return copy;
  });

  const rawSettings = isObject(raw.settings) ? { ...raw.settings } : undefined;
  if (rawSettings && isObject(rawSettings.report)) {
    rawSettings.report = {
      ...rawSettings.report,
      since: sanitizeDate(rawSettings.report.since),
    };
  }

  return {
    data: {
      ...raw,
      version: DATA_VERSION,
      profile: migratedProfile,
      photoSha,
      snapshots,
      ...(rawSettings ? { settings: rawSettings } : {}),
      applications,
      activities,
      documents,
      files,
    },
    extractedBlobs,
    notes,
    migratedFrom: 1,
  };
}
