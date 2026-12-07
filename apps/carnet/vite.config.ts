/**
 * Carnet is plain static files: no server ever sees a visitor's data.
 * After the build, the service worker (offline use, see sw.js) gets the list
 * of files to cache, and the profile format's JSON Schema is copied to its $id.
 */
import { createHash } from "node:crypto";
import {
  copyFileSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

function offline(): Plugin {
  return {
    name: "carnet-offline",
    apply: "build",
    writeBundle(options) {
      const dir = options.dir ?? here("dist");
      copyFileSync(
        here("../../packages/core/profile.schema.json"),
        join(dir, "profile.schema.json"),
      );
      const files = readdirSync(dir, { recursive: true })
        .map((f) => String(f).replaceAll("\\", "/"))
        // Not cached in advance: the worker itself, link previews, the
        // public JSON Schema, the landing's screenshots (sw.js keeps those
        // shown), source maps, and the .woff fonts, asked for only by
        // browsers without .woff2 (none that can run Carnet: see build.target).
        .filter(
          (f) =>
            /\.[a-z0-9]+$/i.test(f) &&
            !["sw.js", "og.png", "profile.schema.json"].includes(f) &&
            !f.startsWith("screens/") &&
            !/\.(map|woff)$/.test(f),
        )
        .sort();
      // Hash every precached file's contents so edits to unhashed assets
      // (theme.js, manifest.webmanifest, icons) always rotate the SW cache.
      const hash = createHash("sha256");
      for (const file of files) {
        hash
          .update(file)
          .update("\0")
          .update(readFileSync(join(dir, file)));
      }
      const version = hash.digest("hex").slice(0, 12);
      writeFileSync(
        join(dir, "sw.js"),
        readFileSync(here("sw.js"), "utf8")
          .replace("__VERSION__", version)
          .replace("__FILES__", () =>
            JSON.stringify(files.map((f) => `/${f}`)),
          ),
      );
    },
  };
}

/** The production headers (vercel.json), so that `vite preview` tests the same CSP. */
const vercel = JSON.parse(readFileSync(here("vercel.json"), "utf8")) as {
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const headers = Object.fromEntries(
  vercel.headers[0].headers.map(({ key, value }) => [
    key,
    // Local preview is plain http.
    value.replace("; upgrade-insecure-requests", ""),
  ]),
);

export default defineConfig({
  plugins: [react(), tailwindcss(), offline()],
  resolve: { alias: { "~": here("src") } },
  build: {
    target: "es2023",
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vendor-react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 30,
            },
            {
              name: "vendor-zod",
              test: /node_modules[\\/]zod[\\/]/,
              priority: 25,
            },
            {
              name: "vendor-dnd",
              test: /node_modules[\\/]@dnd-kit[\\/]/,
              priority: 20,
            },
            {
              name: "vendor-floating",
              test: /node_modules[\\/]@floating-ui[\\/]/,
              priority: 20,
            },
            {
              name: "carnet-core",
              test: /packages[\\/]core[\\/]/,
              priority: 15,
            },
          ],
        },
      },
    },
  },
  preview: { headers },
});
