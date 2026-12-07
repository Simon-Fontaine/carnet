import { formatPlace } from "@carnet/core/format";
import { entriesOf } from "@carnet/core/profile";
import { ExternalLink, Section, TechList } from "@/components/section";
import { Timeline, TimelineItem } from "@/components/timeline";
import { BulletList } from "@/components/ui";
import type { Content } from "@/lib/content";
import styles from "./entry.module.css";

export function ExperienceSection({ content }: { content: Content }) {
  const { profile, say, t, locale } = content;
  return (
    <Section id="experience" title={t.sections.experience}>
      <Timeline>
        {entriesOf(profile, "experience").map((job) => {
          const organization = say(job.subtitle);
          const summary = say(job.summary);
          return (
            <TimelineItem
              key={job.id}
              period={job.period}
              lang={locale}
              present={t.labels.present}
            >
              <h3 className={styles.title}>{say(job.title)}</h3>
              <p className={styles.meta}>
                <span className={styles.org}>
                  {job.url ? (
                    <ExternalLink href={job.url} newTabLabel={t.labels.newTab}>
                      {organization}
                    </ExternalLink>
                  ) : (
                    organization
                  )}
                </span>
                <span>{formatPlace(job.location, locale)}</span>
              </p>
              {summary && <p className={styles.summary}>{summary}</p>}
              {job.highlights && (
                <BulletList
                  items={job.highlights.map(({ id, text }) => ({
                    id,
                    text: say(text),
                  }))}
                  className={styles.bullets}
                />
              )}
              {job.tags && (
                <TechList
                  items={job.tags}
                  label={t.labels.technologies}
                  className={styles.tech}
                />
              )}
            </TimelineItem>
          );
        })}
      </Timeline>
    </Section>
  );
}
