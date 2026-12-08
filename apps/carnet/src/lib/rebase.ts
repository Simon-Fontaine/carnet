/**
 * Two tabs, one data: when another tab saved first, this tab's changes go
 * on top of what it saved (store.ts) instead of overwriting it.
 */
import { pruneSnapshots } from "./snapshots";
import type { Store } from "./types";

/**
 * Fast deep equality for JSON-shaped data. A key holding `undefined` counts
 * as absent, as in JSON.
 */
export function deepEqual(a: unknown, b: unknown): boolean {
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
  let keys = 0;
  for (const k of Object.keys(ao)) {
    if (ao[k] === undefined) continue;
    if (!deepEqual(ao[k], bo[k])) return false;
    keys++;
  }
  for (const k of Object.keys(bo)) if (bo[k] !== undefined) keys--;
  return keys === 0;
}

/**
 * A list, one item at a time: an item changed here is this tab's version
 * (the later one), one changed only there stays theirs, one added on either
 * side is kept (this tab's at the end), one deleted on either side is gone.
 */
function byId<T extends { id: string }>(base: T[], mine: T[], theirs: T[]) {
  if (deepEqual(mine, base)) return theirs;
  if (deepEqual(theirs, base)) return mine;
  const before = new Map(base.map((item) => [item.id, item]));
  const here = new Map(mine.map((item) => [item.id, item]));
  const there = new Set(theirs.map((item) => item.id));
  const out: T[] = [];
  for (const item of theirs) {
    const was = before.get(item.id);
    const ours = here.get(item.id);
    if (was && !ours) continue;
    out.push(ours && !(was && deepEqual(ours, was)) ? ours : item);
  }
  for (const item of mine)
    if (!there.has(item.id) && !before.has(item.id)) out.push(item);
  return out;
}

/**
 * `theirs`, saved by another tab since `base`, with this tab's changes since
 * `base` (`mine`) on top. Applications, activities, documents and files come
 * together one by one (`byId`): two tabs only compete for the same one, and
 * this tab's version wins. So do the profile and the settings, each taken
 * whole. A snapshot stays while a document points to it.
 */
export function rebase(base: Store, mine: Store, theirs: Store): Store {
  const out = { ...theirs };
  const take = <K extends keyof Store>(key: K) => {
    if (!deepEqual(mine[key], base[key])) out[key] = mine[key];
  };
  take("profile");
  take("photoSha");
  take("settings");
  take("demo");
  take("startedAt");
  out.applications = byId(
    base.applications,
    mine.applications,
    theirs.applications,
  );
  out.activities = byId(base.activities, mine.activities, theirs.activities);
  out.documents = byId(base.documents, mine.documents, theirs.documents);
  out.files = byId(base.files, mine.files, theirs.files);
  if (
    out.documents !== theirs.documents ||
    !deepEqual(mine.snapshots, base.snapshots)
  ) {
    out.snapshots = { ...theirs.snapshots, ...mine.snapshots };
    pruneSnapshots(out);
  }
  return out;
}
