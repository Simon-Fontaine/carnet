import { cn } from "./cn.ts";

/**
 * One path of a 24 × 24 glyph. It is filled with the current colour, or drawn
 * as a round stroke as heavy as the Papicons shapes when `stroke` is set.
 */
export interface GlyphPath {
  d: string;
  evenOdd?: boolean;
  stroke?: boolean;
}

export type Glyph = readonly GlyphPath[];

/** On the type scale: 12, 14, 16, 20 and 24 px, or the size of the text around it. */
const sizes = {
  xs: "size-3",
  sm: "size-3.5",
  md: "size-4",
  lg: "size-5",
  xl: "size-6",
  em: "size-[1em]",
} as const;

export type IconSize = keyof typeof sizes;

/**
 * The icon component of both apps, for Papicons glyphs (papicons.ts) and the
 * few shapes Papicons doesn't have. Hidden from assistive technology unless it
 * gets a `label`: give one only when the icon carries meaning on its own. An
 * icon-only button or link gets its name from its own `aria-label` instead.
 */
export function Icon({
  glyph,
  size = "md",
  label,
  className,
}: {
  glyph: Glyph;
  size?: IconSize;
  label?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      className={cn("shrink-0", sizes[size], className)}
    >
      {glyph.map(({ d, evenOdd, stroke }) =>
        stroke ? (
          <path
            key={d}
            d={d}
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <path key={d} d={d} fillRule={evenOdd ? "evenodd" : undefined} />
        ),
      )}
    </svg>
  );
}
