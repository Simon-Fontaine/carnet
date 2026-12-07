import { cn } from "@carnet/core/cn";
import type { ReactNode } from "react";
import { Section } from "@/components/section";
import { InlineList, subhead } from "@/components/ui";
import type { Content } from "@/lib/content";
import styles from "./skills.module.css";

/** Label and value side by side from 40rem, one above the other below, separated by lines. */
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
        <div key={row.id} className={styles.row}>
          <dt className={styles.term}>{row.term}</dt>
          <dd className={styles.details}>{row.details}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SkillsSection({ content }: { content: Content }) {
  const { skills, languages, say, t } = content;
  return (
    <Section id="skills" title={t.sections.skills}>
      <div className={styles.wrap}>
        <p className={styles.intro}>{t.intros.skills}</p>
        <Rows
          rows={skills.map((group) => ({
            id: group.id,
            term: say(group.name),
            details: <InlineList items={group.items.map(say)} />,
          }))}
        />

        <h3 className={cn(subhead, styles.languagesHeading)}>
          {t.sections.languages}
        </h3>
        <Rows
          className={styles.languagesRows}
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
