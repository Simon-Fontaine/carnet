/**
 * The visitor's choice about anonymous analytics, with the same rules as the
 * portfolio (core's consent.ts), and the pages as analytics may see them.
 */
import { consentStore } from "@carnet/core/consent";

export const consent = consentStore("carnet-analytics");

/** Pages as analytics may see them: no identifier, no query, nothing typed. */
const pages = new Set([
  "/",
  "/about",
  "/welcome",
  "/privacy",
  "/applications",
  "/activities",
  "/documents",
  "/profile",
  "/report",
  "/settings",
  "/print/report",
  "/connect/openrouter",
]);

export function publicPath(pathname: string) {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (pages.has(path)) return path;
  const page = /^\/(applications|editor|print)\/[^/]+$/.exec(path);
  return page ? `/${page[1]}/[id]` : "/[not-found]";
}
