/**
 * Runs before every build of the portfolio. The public CVs (public/cv) are
 * PDFs printed from the CV page (/fr/cv, /en/cv), so they can fall behind the
 * profile. This script:
 *
 * - fails when a PDF contains a phone link (`tel:`): public CVs never show
 *   the phone number;
 * - warns when a PDF is not one page, or is older than the last change of
 *   profile.json or site.json (git history, else the profile's `updated`).
 *
 * No dependency: PDF streams are inflated with node:zlib.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

const root = new URL("../", import.meta.url);
const file = (path: string) => new URL(path, root);
const locales = ["fr", "en"];
const pdfName = (locale: string) =>
  `public/cv/Simon_Fontaine_CV_${locale.toUpperCase()}.pdf`;

function readPdf(path: string) {
  const buffer = readFileSync(file(path));
  const raw = buffer.toString("latin1");
  let text = raw;
  const start = /stream\r?\n/g;
  for (let m = start.exec(raw); m; m = start.exec(raw)) {
    const from = m.index + m[0].length;
    const to = raw.indexOf("endstream", from);
    if (to < 0) break;
    try {
      text += `\n${inflateSync(buffer.subarray(from, to)).toString("latin1")}`;
    } catch {
      // Not a compressed stream (fonts, images): nothing to read in it.
    }
  }
  const date =
    /\/CreationDate\s*\(D:(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})([+-Z])?(\d{2})?'?(\d{2})?/.exec(
      text,
    );
  let created: Date | undefined;
  if (date) {
    const [, y, mo, d, h, mi, s, sign, oh, om] = date;
    const offset =
      sign && sign !== "Z" ? `${sign}${oh ?? "00"}:${om ?? "00"}` : "Z";
    created = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}${offset}`);
  }
  return {
    pages: (text.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length,
    phoneLinks: (text.match(/tel:/gi) ?? []).length,
    created,
  };
}

/** Last commit that touched a file, when git and its history are available. */
function lastCommit(path: string): Date | undefined {
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%cI", "--", path], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return out ? new Date(out) : undefined;
  } catch {
    return undefined;
  }
}

const profile = JSON.parse(
  readFileSync(file("src/content/profile.json"), "utf8"),
) as { updated?: string; contact?: { phone?: string } };
const changes = [
  profile.updated ? new Date(profile.updated) : undefined,
  lastCommit("src/content/profile.json"),
  lastCommit("src/content/site.json"),
].filter((d): d is Date => d instanceof Date && !Number.isNaN(d.valueOf()));
const lastChange = changes.length
  ? new Date(Math.max(...changes.map((d) => d.valueOf())))
  : undefined;

let failed = false;
for (const locale of locales) {
  const path = pdfName(locale);
  if (!existsSync(file(path))) {
    console.warn(`⚠ ${path} is missing: print it from /${locale}/cv.`);
    continue;
  }
  const pdf = readPdf(path);
  if (pdf.phoneLinks > 0) {
    console.error(
      `✖ ${path} contains a phone link: public CVs never show the phone.`,
    );
    failed = true;
  }
  if (pdf.pages !== 1)
    console.warn(`⚠ ${path} has ${pdf.pages} pages instead of one.`);
  if (pdf.created && lastChange && pdf.created < lastChange)
    console.warn(
      `⚠ ${path} is older than the profile (${lastChange.toISOString()}): print it again from /${locale}/cv.`,
    );
}
if (failed) process.exit(1);
console.log("Public CVs checked.");
