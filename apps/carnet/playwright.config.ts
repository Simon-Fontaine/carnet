/**
 * End-to-end checks of Carnet's production build (`npm run test:e2e`).
 *
 * `vite preview` serves the build with the headers of vercel.json, CSP
 * included, and Google Chrome drives it. The AI providers are mocked
 * (e2e/mocks.ts) and any other request that would leave the machine fails
 * the test (e2e/fixtures.ts): no key, no data, no cost. Screenshots and PDFs
 * land in e2e/results, which git ignores.
 */
import { defineConfig } from "@playwright/test";

const port = 4312;

export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e/results",
  reporter: "list",
  // The flows time layouts and share the clipboard: one at a time.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${port}`,
    channel: "chrome",
    locale: "fr-BE",
    viewport: { width: 1440, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  },
  webServer: {
    // Its own port, so it can run next to `npm run preview` (4311).
    command: `vite build && vite preview --port ${port} --strictPort --bypass-lock`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
