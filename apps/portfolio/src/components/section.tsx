import { cn } from "@carnet/core/cn";
import { Icon } from "@carnet/core/icon";
import { ArrowRightUp } from "@carnet/core/papicons";
import type { ReactNode } from "react";
import { type StepId, sectionIcons } from "./icons";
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
      className="py-[clamp(3rem,7vw,5rem)]"
    >
      <div className={container}>
        <header className="mb-[clamp(1.75rem,4vw,2.75rem)] flex items-center gap-3.5">
          <span
            className="grid size-11 shrink-0 place-items-center rounded-tile bg-accent-soft text-accent"
            aria-hidden="true"
          >
            <Icon glyph={sectionIcons[id]} size="xl" />
          </span>
          <h2
            id={`${id}-title`}
            className="text-[clamp(1.75rem,3.4vw,2.25rem)]"
          >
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
      className={cn("text-meta text-muted-foreground", className)}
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
