/**
 * Chained profile schema migrations (`carnet-profile` v1 → PROFILE_VERSION).
 * Runs on unknown JSON before `profileSchema.safeParse()` so Carnet, the
 * portfolio, and frozen CV snapshots share one deterministic upgrade path.
 */
import { PROFILE_FORMAT, PROFILE_VERSION } from "./schema.ts";

export interface ProfileMigrationResult {
  data: unknown;
  migratedFrom?: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

/**
 * Upgrade a raw `carnet-profile` object from any older version to
 * `PROFILE_VERSION`. Unknown formats or newer versions pass through untouched
 * so `parseProfile()` reports the right error.
 */
export function migrateProfile(raw: unknown): ProfileMigrationResult {
  if (!isRecord(raw) || raw.format !== PROFILE_FORMAT) return { data: raw };
  const version = raw.version;
  if (typeof version !== "number" || version >= PROFILE_VERSION || version < 1)
    return { data: raw };

  // Future v1 → v2 steps chain here sequentially.
  return { data: raw };
}
