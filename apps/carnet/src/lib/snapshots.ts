/**
 * Content-addressed frozen snapshots for sent documents.
 *
 * Sent CVs and cover letters reference an entry in `store.snapshots` by its
 * deterministic content hash instead of duplicating the full Profile inside
 * every document. Letters only freeze header fields (never sections or photo).
 */
import { TEMPLATE } from "@carnet/core/cv";
import {
  PROFILE_FORMAT,
  PROFILE_VERSION,
  type Profile,
} from "@carnet/core/profile";
import type { Doc, Frozen, FrozenSnapshot, Store } from "./types";

/** Return a copy of `profile` without inline base64 `photo`. */
export function stripProfilePhoto(profile: Profile): Profile {
  if (!("photo" in profile) || profile.photo === undefined) return profile;
  const { photo: _photo, ...rest } = profile;
  return rest;
}

/** Deterministic key-sorted JSON serialization for content hashing. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value))
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

const FNV_PRIME = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

function fnv64(bytes: Uint8Array, offsetBasis: bigint): string {
  let hash = offsetBasis;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash.toString(16).padStart(16, "0");
}

/** Synchronous, deterministic 128-bit content id (`s-<32 hex chars>`). */
export function snapshotIdFor(snapshot: FrozenSnapshot): string {
  const bytes = new TextEncoder().encode(canonicalJson(snapshot));
  // Two independent 64-bit FNV-1a bases yield a 128-bit content hash.
  const hi = fnv64(bytes, 0xcbf29ce484222325n);
  const lo = fnv64(bytes, 0x84222325cbf29ce4n);
  return `s-${hi}${lo}`;
}

export function buildSnapshot(
  kind: Doc["kind"],
  profile: Profile,
  photoSha: string,
): FrozenSnapshot {
  if (kind === "letter") {
    return {
      kind: "letter",
      ...(profile.languages ? { languages: [...profile.languages] } : {}),
      name: profile.name,
      headline: structuredClone(profile.headline),
      contact: structuredClone(profile.contact),
    };
  }
  return {
    kind: "cv",
    profile: stripProfilePhoto(structuredClone(profile)),
    photoSha,
  };
}

/** Insert a deduplicated snapshot into `store.snapshots` and return its Frozen ref. */
export function freezeDocument(
  store: Pick<Store, "profile" | "photoSha" | "snapshots">,
  kind: Doc["kind"],
): Frozen {
  const snapshot = buildSnapshot(kind, store.profile, store.photoSha);
  const snapshotId = snapshotIdFor(snapshot);
  store.snapshots[snapshotId] ??= snapshot;
  return { snapshotId, template: { ...TEMPLATE } };
}

/** Drop snapshots no sent document references any more. */
export function pruneSnapshots(
  store: Pick<Store, "documents" | "snapshots">,
): void {
  const used = new Set<string>();
  for (const doc of store.documents) {
    if (doc.frozen?.snapshotId) used.add(doc.frozen.snapshotId);
  }
  for (const id of Object.keys(store.snapshots)) {
    if (!used.has(id)) delete store.snapshots[id];
  }
}

export type ProfileSource = Pick<Store, "profile" | "photoSha" | "snapshots">;

/** Resolve the profile and photo SHA a document (draft or sent) renders with. */
export function docProfile(
  doc: Pick<Doc, "frozen">,
  store: ProfileSource,
): { profile: Profile; photoSha: string } {
  if (!doc.frozen) return { profile: store.profile, photoSha: store.photoSha };
  const snap = store.snapshots[doc.frozen.snapshotId];
  if (!snap) return { profile: store.profile, photoSha: store.photoSha };
  if (snap.kind === "cv")
    return { profile: snap.profile, photoSha: snap.photoSha };
  return {
    profile: {
      format: PROFILE_FORMAT,
      version: PROFILE_VERSION,
      ...(snap.languages ? { languages: snap.languages } : {}),
      name: snap.name,
      headline: snap.headline,
      contact: snap.contact,
      sections: [],
    },
    photoSha: "",
  };
}
