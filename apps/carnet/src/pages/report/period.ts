import { parts } from "~/lib/dates";
import { defaultPeriod } from "~/lib/report";
import type { Store } from "~/lib/types";

const isDay = (value: string | null): value is string =>
  Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && parts(value));

/** The period in the address (?from=…&to=…), or the default one. */
export function readPeriod(params: URLSearchParams, store: Store) {
  const fallback = defaultPeriod(store);
  const rawFrom = params.get("from");
  const rawTo = params.get("to");
  const from = isDay(rawFrom) ? rawFrom : fallback.from;
  const to = isDay(rawTo) ? rawTo : fallback.to;
  return from <= to ? { from, to } : { from: to, to: from };
}
