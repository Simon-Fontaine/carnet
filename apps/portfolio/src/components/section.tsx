import { cn } from "@carnet/core/cn";
import { Icon } from "@carnet/core/icon";
import { ArrowRightUp } from "@carnet/core/papicons";
import type { ReactNode } from "react";
import { type StepId, sectionIcons } from "./icons";
import styles from "./section.module.css";
import { container, InlineList, LinkIcon, link } from "./ui";

/** A chapter of the page: its icon (the same as in the navigation), title and content. */
export function Section({
  id,
  title,
  children,
}: {
  id: Exclude<StepId, "top">;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
      className={styles.section}
    >
      <div className={container}>
        <header className={styles.header}>
          <span className={styles.badge} aria-hidden="true">
            <Icon glyph={sectionIcons[id]} size="xl" />
          </span>
          <h2 id={`${id}-title`} className={styles.title}>
            {title}
          </h2>
        </header>
        {children}
      </div>
    </section>
  );
}

/** Technologies as a sentence ("TypeScript, Vue.js, …"). */
export function TechList({
  items,
  label,
  className,
}: {
  items: string[];
  label: string;
  className?: string;
}) {
  return (
    <InlineList
      items={items}
      label={label}
      className={cn(styles.techList, className)}
    />
  );
}

/** External link with an arrow, announced as opening in a new tab. */
export function ExternalLink({
  href,
  children,
  newTabLabel,
  className,
}: {
  href: string;
  children: ReactNode;
  newTabLabel: string;
  className?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(link, className)}
    >
      {children}
      <LinkIcon glyph={ArrowRightUp} />
      <span className="sr-only"> {newTabLabel}</span>
    </a>
  );
}
