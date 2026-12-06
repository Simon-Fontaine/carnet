/**
 * Writes profile.schema.json from the zod definition (src/schema.ts).
 * Run with `npm run schema` after changing the format.
 */
import { writeFileSync } from "node:fs";
import { profileJsonSchema } from "../src/schema.ts";

const schema = {
  $id: "https://carnet.simonfontaine.com/profile.schema.json",
  title: "Carnet profile",
  description:
    "A person's career profile, version 1: exported and read by Carnet, read by any site that shows a CV.",
  ...profileJsonSchema(),
};
writeFileSync(
  new URL("../profile.schema.json", import.meta.url),
  `${JSON.stringify(schema, null, 2)}\n`,
);
console.log("profile.schema.json written");
