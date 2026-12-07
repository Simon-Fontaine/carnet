/**
 * Minimal Node 22 ESM loader so `node --test` can import Carnet's Vite-style
 * source files (`~/...` alias, extensionless relative imports, and `.json`
 * files without explicit import attributes) with zero extra dependencies.
 */
import { existsSync, statSync } from "node:fs";
import { dirname, resolve as pathResolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC_DIR = fileURLToPath(new URL("../src/", import.meta.url));
const EXTENSIONS = [".ts", ".tsx", ".js", ".mjs", ".json"];

function findFile(basePath) {
  if (existsSync(basePath) && statSync(basePath).isFile()) return basePath;
  for (const ext of EXTENSIONS) {
    const candidate = `${basePath}${ext}`;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  if (existsSync(basePath) && statSync(basePath).isDirectory()) {
    for (const ext of EXTENSIONS) {
      const index = pathResolve(basePath, `index${ext}`);
      if (existsSync(index) && statSync(index).isFile()) return index;
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  let targetPath = null;

  if (specifier.startsWith("~/")) {
    targetPath = findFile(pathResolve(SRC_DIR, specifier.slice(2)));
  } else if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL?.startsWith("file:")
  ) {
    const parentDir = dirname(fileURLToPath(context.parentURL));
    targetPath = findFile(pathResolve(parentDir, specifier));
  }

  if (targetPath) {
    const url = pathToFileURL(targetPath).href;
    if (targetPath.endsWith(".json")) {
      return {
        url,
        format: "json",
        shortCircuit: true,
        importAttributes: { ...context.importAttributes, type: "json" },
      };
    }
    return nextResolve(url, context);
  }

  return nextResolve(specifier, context);
}
