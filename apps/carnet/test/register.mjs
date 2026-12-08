import { register } from "node:module";

register("./loader.mjs", import.meta.url);

// Preload both UI locale bundles so Node unit tests can call `t()` and `tIn()` synchronously.
const { loadLocale } = await import("../src/i18n.ts");
await Promise.all([loadLocale("en"), loadLocale("fr")]);
