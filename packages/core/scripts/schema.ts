/**
 * Writes profile.schema.json from the zod definition (src/schema.ts).
 * Run with `npm run schema` after changing the format, or `--check` to verify
 * the committed file matches without rewriting it.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { profileJsonSchema } from "../src/schema.ts";

const schema = {
  $id: "https://carnet.simonfontaine.com/profile.schema.json",
  title: "Carnet profile",
  description:
    "A person's career profile, version 1: exported and read by Carnet, read by any site that shows a CV.",
  ...profileJsonSchema(),
};
const target = new URL("../profile.schema.json", import.meta.url);
const expected = `${JSON.stringify(schema, null, 2)}\n`;

if (process.argv.includes("--check")) {
  let actual = "";
  try {
    actual = readFileSync(target, "utf8");
  } catch {
    console.error("profile.schema.json is missing. Run `npm run schema`.");
    process.exit(1);
  }
  if (actual.replace(/\r\n/g, "\n") !== expected) {
    console.error(
      "profile.schema.json is out of date. Run `npm run schema` to regenerate it.",
    );
    process.exit(1);
  }
  console.log("profile.schema.json is up to date");
} else {
  writeFileSync(target, expected);
  console.log("profile.schema.json written");
}
