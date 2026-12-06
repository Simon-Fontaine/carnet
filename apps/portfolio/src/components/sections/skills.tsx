import { cn } from "@carnet/core/cn";
import type { ReactNode } from "react";
import { Section } from "@/components/section";
import { InlineList, subhead } from "@/components/ui";
import type { Content } from "@/lib/content";

/** Label and value side by side from sm, one above the other below, separated by lines. */
function Rows({
  rows,
  className,
}: {
  rows: { id: string; term: string; details: ReactNode }[];
  className?: string;
}) {
  return (
    <dl className={className}>
      {rows.map((row) => (
        <div
          key={row.id}
          className="grid gap-0.5 border-t-2 py-4 first:border-t-0 first:pt-0 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-6"
        >
          <dt className="font-label">{row.term}</dt>
          <dd className="text-muted-foreground">{row.details}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SkillsSection({ content }: { content: Content }) {
  const { skills, languages, say, t } = content;
  return (
    <Section id="skills" title={t.sections.skills}>
      <div className="max-w-3xl">
        <p className="-mt-3 mb-8 text-muted-foreground">{t.intros.skills}</p>
        <Rows
          rows={skills.map((group) => ({
            id: group.id,
            term: say(group.name),
            details: <InlineList items={group.items.map(say)} />,
          }))}
        />

        <h3 className={cn(subhead, "mt-12")}>{t.sections.languages}</h3>
        <Rows
          className="mt-5"
          rows={languages.map((language) => ({
            id: language.name,
            term: language.name,
            details: language.level,
          }))}
        />
      </div>
    </Section>
  );
}
