/**
 * Glyphs of our own, beside Papicons (papicons.ts), shared by Carnet and the
 * portfolio and drawn by icon.tsx.
 */
import type { Glyph } from "./icon";

/**
 * A disc with rays apart from it: Papicons' sun reads as a gear at small
 * sizes, next to Carnet's settings gear.
 */
export const Sun: Glyph = [
  { d: "M12 7.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9" },
  {
    d: "M12 2.5v1.5M12 20v1.5M2.5 12h1.5M20 12h1.5M5.28 5.28l1.06 1.06M17.66 17.66l1.06 1.06M5.28 18.72l1.06-1.06M17.66 6.34l1.06-1.06",
    stroke: true,
  },
];
