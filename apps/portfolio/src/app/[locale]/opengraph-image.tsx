import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { displayUrl, formatPlace } from "@carnet/core/format";
import { ImageResponse } from "next/og";
import { defaultLocale, isLocale, locales } from "@/i18n/config";
import { contact, getContent } from "@/lib/content";

// Social preview image (LinkedIn, Slack, …), generated at build time from the content.
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Simon Fontaine";

// Prerender one image per language at build time.
export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

/** A package's folder: npm workspaces install it in this app or at the repository root. */
function packageDir(name: string) {
  for (let dir = process.cwd(); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, "node_modules", name);
    if (existsSync(candidate)) return candidate;
    if (path.dirname(dir) === dir) throw new Error(`${name} is not installed`);
  }
}

// Static files of the display typeface (the image renderer cannot read variable fonts).
const fontFile = (weight: number) =>
  path.join(
    packageDir("@fontsource/bricolage-grotesque"),
    "files",
    `bricolage-grotesque-latin-${weight}-normal.woff`,
  );

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: requested } = await params;
  const locale = isLocale(requested) ? requested : defaultLocale;
  const { profile, site, say, headline } = getContent(locale);
  const { role, specialties } = headline;
  const [regular, bold] = await Promise.all([
    readFile(fontFile(400)),
    readFile(fontFile(700)),
  ]);
  const accent = "#f0925c";

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 80,
        background: "#1c1917",
        color: "#fafaf9",
        fontFamily: "Bricolage Grotesque",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          fontSize: 26,
          color: "#d6d3d1",
        }}
      >
        <div
          style={{
            width: 14,
            height: 14,
            borderRadius: 7,
            background: "#4ade80",
          }}
        />
        {`${say(site.availability)} · ${formatPlace(profile.contact.location, locale)}`}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div
          style={{
            display: "flex",
            fontSize: 96,
            fontWeight: 700,
            letterSpacing: -4,
          }}
        >
          {profile.name}
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            fontSize: 34,
            maxWidth: 1000,
          }}
        >
          <span style={{ color: "#e7e5e4" }}>{role}</span>
          {specialties && (
            <span style={{ color: "#a8a29e" }}>{specialties}</span>
          )}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          borderTop: "2px solid #44403c",
          paddingTop: 32,
          fontSize: 26,
        }}
      >
        <span style={{ color: accent }}>{displayUrl(contact.website)}</span>
        <span style={{ color: "#a8a29e" }}>
          {site.mainStack.slice(0, 5).join(", ")}
        </span>
      </div>
    </div>,
    {
      ...size,
      fonts: [
        {
          name: "Bricolage Grotesque",
          data: regular,
          weight: 400,
          style: "normal",
        },
        {
          name: "Bricolage Grotesque",
          data: bold,
          weight: 700,
          style: "normal",
        },
      ],
    },
  );
}
