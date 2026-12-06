/**
 * Carnet's pictures (`npm run screens -w carnet`): the same build, server and
 * mocks as the e2e checks (playwright.config.ts), running e2e/screens.ts only.
 */
import { defineConfig } from "@playwright/test";
import config from "./playwright.config";

export default defineConfig(config, {
  testMatch: "screens.ts",
  timeout: 300_000,
});
