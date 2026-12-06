/** The few patterns the portfolio repeats: page width, links, buttons, lists. */
import { cn } from "@carnet/core/cn";
import { type Glyph, Icon } from "@carnet/core/icon";

/** Page width and side margins. */
export const container = "mx-auto w-full max-w-5xl px-gutter";

/** A heading inside a section ("Langues", "Autres projets"). */
export const subhead = "font-display text-title font-bold tracking-snug";

/** Underlined text link; the underline takes the accent on hover. */
export const link =
  "underline decoration-accent/40 decoration-2 underline-offset-[0.2em] transition-[text-decoration-color] hover:decoration-accent";

type ButtonVariant = "primary" | "secondary" | "ghost";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-foreground hover:bg-accent-hover",
  secondary: "bg-surface hover:bg-surface-hover",
  ghost: "text-muted-foreground hover:bg-surface hover:text-foreground",
};

/**
 * Classes of a button, or of a link that looks like one. `icon`: a round
 * button that holds only an icon (give it an aria-label).
 */
export function buttonClass(
  variant: ButtonVariant,
  { icon = false, className }: { icon?: boolean; className?: string } = {},
) {
  return cn(
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-control font-label text-meta leading-[1.2] whitespace-nowrap transition-[background-color,color,scale] active:scale-97",
    icon ? "w-11" : "px-4.5 py-2",
    buttonVariants[variant],
    className,
  );
}

/** An arrow at the end of a text link, in the accent colour. */
export function LinkIcon({ glyph }: { glyph: Glyph }) {
  return (
    <Icon
      glyph={glyph}
      size="em"
      className="ml-[0.2em] inline-block align-[-0.12em] text-accent"
    />
  );
}

/** A list that reads as a sentence: "TypeScript, Vue.js, Vitest". */
export function InlineList({
  items,
  label,
  className,
}: {
  items: string[];
  label?: string;
  className?: string;
}) {
  return (
    <ul aria-label={label} className={className}>
      {items.map((item) => (
        <li key={item} className="inline not-last:after:content-[',_']">
          {item}
        </li>
      ))}
    </ul>
  );
}

/** Points marked with round accent dots. */
export function BulletList({
  items,
  className,
}: {
  items: { id: string; text: string }[];
  className?: string;
}) {
  return (
    <ul className={cn("grid gap-[0.55rem]", className)}>
      {items.map((item) => (
        <li
          key={item.id}
          className="relative pl-5 before:absolute before:top-[0.62em] before:left-0.5 before:size-1.75 before:rounded-full before:bg-accent"
        >
          {item.text}
        </li>
      ))}
    </ul>
  );
}
