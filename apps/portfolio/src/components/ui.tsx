/** The few patterns the portfolio repeats: page width, links, buttons, lists. */
import { cn } from "@carnet/core/cn";
import { type Glyph, Icon } from "@carnet/core/icon";
import styles from "./ui.module.css";

/** Page width and side margins. */
export const container = styles.container;

/** A heading inside a section ("Langues", "Autres projets"). */
export const subhead = styles.subhead;

/** Underlined text link; the underline takes the accent on hover. */
export const link = styles.link;

type ButtonVariant = "primary" | "secondary" | "ghost";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: styles.buttonPrimary,
  secondary: styles.buttonSecondary,
  ghost: styles.buttonGhost,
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
    styles.button,
    icon ? styles.buttonIcon : styles.buttonDefault,
    buttonVariants[variant],
    className,
  );
}

/** An arrow at the end of a text link, in the accent colour. */
export function LinkIcon({ glyph }: { glyph: Glyph }) {
  return <Icon glyph={glyph} size="em" className={styles.linkIcon} />;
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
        <li key={item} className={styles.inlineItem}>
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
    <ul className={cn(styles.bulletList, className)}>
      {items.map((item) => (
        <li key={item.id} className={styles.bulletItem}>
          {item.text}
        </li>
      ))}
    </ul>
  );
}
