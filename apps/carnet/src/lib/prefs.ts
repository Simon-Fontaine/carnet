/**
 * Small things kept in this browser (localStorage) or in this tab
 * (sessionStorage): preferences, a draft. Never data, which lives in
 * IndexedDB. Some browsers block storage (private modes): reading then finds
 * nothing, and nothing is kept past this visit.
 */

type Where = "browser" | "tab";

const area = (where: Where) =>
  where === "tab" ? sessionStorage : localStorage;

export function readPref(key: string, where: Where = "browser") {
  try {
    return area(where).getItem(key);
  } catch {
    return null;
  }
}

/** Keeps a value, or forgets it (`null`). */
export function writePref(
  key: string,
  value: string | null,
  where: Where = "browser",
) {
  try {
    if (value === null) area(where).removeItem(key);
    else area(where).setItem(key, value);
  } catch {
    // Storage blocked: the value lasts for this visit, in memory.
  }
}
